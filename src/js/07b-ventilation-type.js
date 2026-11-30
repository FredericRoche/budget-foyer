/* ================= Ventilation type d'une fiche fournisseur =================
   Demande du 30/11/2026. Un même prélèvement mensuel paie parfois plusieurs contrats (l'assureur prélève en une
   fois les contrats habitation de deux maisons). Une clé en pourcentage suit mal les échéanciers ; la fiche porte
   donc des parts en MONTANT FIXE (la cotisation mensuelle d'un contrat, lue sur l'avis de mensualisation), et le
   reste du débit va sur une autre ligne. Exemple : « 40 € au contrat de la ville A, le reste à la ville B ».
   Chaque nouveau débit de la fiche est ventilé ainsi au classement automatique ; les montants se mettent à jour
   à chaque nouvel avis (fiche, ou action de lot « ventilationFiche »). Un débit trop faible pour couvrir les parts
   fixes reste entier (régularisation, dernier prélèvement d'un contrat).
   Forme : fiche.ventilationType = {parts: [{montant, categorie, sousCategorie, lieu, nature?}], reste: {categorie,
   sousCategorie, lieu, nature?}}. */

function ventilationSelonType(op, vt){
  if (!vt || !(op.montant < 0) || !Array.isArray(vt.parts) || !vt.parts.length || !vt.reste || !vt.reste.categorie) return null;
  const fixesC = somme(vt.parts, p => Math.round((+p.montant || 0) * 100));
  const totalC = Math.round(-op.montant * 100);
  if (fixesC <= 0 || fixesC >= totalC) return null;
  const part = (p, centimes) => ({montant: -centimes / 100, categorie: p.categorie, sousCategorie: p.sousCategorie || "", lieu: p.lieu || "",
    nature: p.nature || natureParDefaut(p.categorie)});
  return [...vt.parts.map(p => part(p, Math.round((+p.montant || 0) * 100))), part(vt.reste, totalC - fixesC)];
}
/* Applique la ventilation type de la fiche à une opération qui n'est pas encore ventilée. Rend true si appliquée. */
function appliquerVentilationType(op){
  if (op.ventilation && op.ventilation.length) return false;
  const f = op.commercant ? obtenir("commercants", op.commercant) : null;
  const v = ventilationSelonType(op, f?.ventilationType);
  if (!v) return false;
  op.ventilation = v;
  return true;
}
function texteVentilationType(vt){
  if (!vt || !vt.parts?.length) return "aucune";
  const lib = p => p.categorie + " › " + (p.sousCategorie || "") + (p.lieu ? " (" + p.lieu + ")" : "");
  return vt.parts.map(p => euros(+p.montant) + " à " + lib(p)).join(" ; ") + " ; le reste à " + lib(vt.reste);
}
/* Fiche fournisseur : saisie de la ventilation type (une ou deux parts fixes, puis le reste) */
async function dialogueVentilationType(x){
  const vt = x.ventilationType || {parts: [], reste: {categorie: x.categorie || "", sousCategorie: x.sousCategorie || "", lieu: x.lieu || ""}};
  const lignes = [0, 1].map(i => {
    const p = vt.parts[i] || {};
    return {montant: h("input", {type: "text", value: p.montant ? nombre(p.montant, 2) : "", placeholder: "montant", style: {width: "7rem"}}),
      cat: selectionCategorie(p.categorie || "", p.sousCategorie || ""), lieu: selectionLieu(p.lieu || "")};
  });
  const reste = {cat: selectionCategorie(vt.reste.categorie || "", vt.reste.sousCategorie || ""), lieu: selectionLieu(vt.reste.lieu || "")};
  const corps = h("div", null,
    h("p", {class: "note"}, "Chaque débit de « " + x.nom + " » est découpé : les parts en montant fixe (cotisation mensuelle d'un contrat), puis le reste. Laissez un montant vide pour ne pas utiliser la ligne. Un débit plus faible que les parts fixes reste entier."),
    ...lignes.map((l, i) => h("div", {class: "outils", style: {marginBottom: ".4rem"}}, h("strong", null, "Part fixe " + (i + 1)), l.montant, l.cat, l.lieu)),
    h("div", {class: "outils"}, h("strong", null, "Le reste"), reste.cat, reste.lieu));
  const r = await dialogue({titre: "Ventilation type", corps, large: true, actions: [{libelle: "Annuler", classe: "discret", valeur: false},
    x.ventilationType ? {libelle: "Retirer", classe: "discret", valeur: "retirer"} : null,
    {libelle: "Enregistrer", classe: "primaire", valeur: true}].filter(Boolean)});
  if (!r) return false;
  if (r === "retirer"){ delete x.ventilationType; enregistrer("commercants", x); return true; }
  const parts = lignes.map(l => ({montant: lireMontant(l.montant.value), ...valeurCategorie(l.cat), lieu: l.lieu.value})).filter(p => p.montant > 0);
  if (!parts.length){ message("Indiquez au moins un montant fixe.", true); return false; }
  x.ventilationType = {parts, reste: {...valeurCategorie(reste.cat), lieu: reste.lieu.value}};
  enregistrer("commercants", x);
  return true;
}
