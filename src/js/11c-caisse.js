/* ================= Caisse : retraits portés au compte Espèces, comptage (25/12/2026) =================
   Constat : un retrait au distributeur était une dépense « Espèces › Retraits » du compte bancaire et n'entrait
   jamais au compte Espèces, dont le solde ne voulait rien dire ; un achat en liquide saisi comptait en plus du retrait.
   Un retrait devient un transfert, avec son entrée au compte Espèces ; seuls comptent en dépenses les achats en
   liquide saisis et l'écart constaté en comptant la caisse, qui garde la ligne de budget « Espèces › Retraits ».
   Les retraits antérieurs à DEBUT_CAISSE restent des dépenses. */
const DEBUT_CAISSE = "2026-12-01";
const CAT_RETRAIT = {categorie: "Espèces", sousCategorie: "Retraits"};
const estCatRetrait = o => o.categorie === CAT_RETRAIT.categorie && o.sousCategorie === CAT_RETRAIT.sousCategorie;
/* Retrait bancaire pas encore porté : classé « Espèces › Retraits » (règle, code MCC ou catégorie de la banque), ou
   mis à la main en virement entre comptes avec un libellé de retrait. */
function estRetraitAPorter(o){
  if (o.montant >= 0 || o.date < DEBUT_CAISSE || o.lien || o.horsCaisse || (o.ventilation || []).length) return false;
  if (!["courant", "carte"].includes(obtenir("comptes", o.compte)?.type)) return false;
  return estCatRetrait(o) || (o.categorie === "Transfert" && o.sousCategorie === "Virement entre comptes" && /\bRETRAIT\b/.test(norm(o.libelle || "").toUpperCase()));
}
/* Retraits portés dont la ligne bancaire a disparu (doublon supprimé à la clôture) ou a été remise en dépense à la
   main : l'entrée créée d'office s'en va, et le retrait n'est plus porté. Une entrée saisie à la main est gardée. */
function defaireRetraitsPortes(){
  let n = 0;
  for (const e of vivants("operations").filter(o => o.retraitDe)){
    const s = obtenir("operations", e.retraitDe);
    if (s && s.lien === e.id && s.categorie === "Transfert") continue;
    if (s && s.lien === e.id) enregistrer("operations", Object.assign(s, {lien: null, horsCaisse: true}));
    if (e.origine === "retrait") supprimer("operations", e.id);
    else enregistrer("operations", Object.assign(e, {lien: null, retraitDe: null}));
    n++;
  }
  return n;
}
/* Porte chaque retrait au compte Espèces et renvoie leur nombre. Une entrée déjà saisie à la main (même montant, à
   7 jours près) est reprise au lieu d'être doublée ; jamais un remboursement reçu en liquide, classé ailleurs.
   L'identifiant de l'entrée vient de celui du retrait : deux appareils ne la créent pas deux fois. */
function porterRetraits(){
  defaireRetraitsPortes();
  const retraits = vivants("operations").filter(estRetraitAPorter).sort((a, b) => a.date < b.date ? -1 : 1);
  if (!retraits.length) return 0;
  const caisse = compteEspeces();
  for (const o of retraits){
    const main = vivants("operations").filter(x => x.compte === caisse.id && !x.lien && !x.comptage && versCentimes(x.montant) === -versCentimes(o.montant) && Math.abs(ecartJours(o.date, x.date)) <= 7
        && (x.categorie === "Transfert" || estCatRetrait(x) || ((!x.categorie || x.categorie === "À préciser") && /retrait/i.test(x.libelle || ""))))
      .sort((a, b) => Math.abs(ecartJours(o.date, a.date)) - Math.abs(ecartJours(o.date, b.date)))[0];
    const commun = {categorie: "Transfert", sousCategorie: "Virement entre comptes", nature: "Hors budget", statut: "classe", verrou: true};
    const e = enregistrer("operations", Object.assign(main || {id: "ope-caisse-" + o.id, compte: caisse.id, date: o.date, dateDebit: o.date, montant: -o.montant,
      libelle: "Retrait d'espèces", natureExacte: "", lieu: "", origine: "retrait", justificatifs: []}, commun, {lien: o.id, retraitDe: o.id}));
    enregistrer("operations", Object.assign(o, commun, {lien: e.id}));
  }
  return retraits.length;
}
const texteRetraitsPortes = n => n + (n > 1 ? " retraits portés" : " retrait porté") + " au compte Espèces.";

/* Comptage : l'écart entre le portefeuille et le solde théorique est passé en une opération. « avant » : argent déjà
   là avant le suivi, hors budget ; sinon dépenses en liquide non saisies (ou un trop-compté, en sens inverse). */
function enregistrerComptage(compte, date, compteReel, avant){
  const theorique = soldeCompte(compte, date) || 0;
  const ecart = (versCentimes(compteReel) - versCentimes(theorique)) / 100;
  let op = null;
  if (ecart) op = enregistrer("operations", Object.assign({compte: compte.id, date, dateDebit: date, montant: ecart, libelle: "Comptage de la caisse",
    natureExacte: avant ? "Argent déjà en caisse" : ecart < 0 ? "Dépenses en liquide non saisies" : "Écart de caisse", lieu: LIVRE.parametres.lieux.includes("Autres") ? "Autres" : "",
    nature: avant ? "Hors budget" : "Courante", origine: "manuel", statut: "classe", verrou: true, comptage: true, justificatifs: []}, CAT_RETRAIT));
  modifierParametres({comptageCaisse: {date, montant: compteReel}});
  return op;
}
async function compterCaisse(){
  const portes = porterRetraits();
  const caisse = compteEspeces(), date = aujourdhui(), theorique = soldeCompte(caisse, date) || 0, dernier = LIVRE.parametres.comptageCaisse;
  const saisi = h("input", {type: "text", inputmode: "decimal", placeholder: "ex. 35,50"});
  const motif = selection([["depenses", "Dépenses en liquide non saisies"], ["avant", "Argent déjà là (hors budget)"]], "depenses", {onchange: () => { choisi = true; }});
  const effet = h("p", {class: "note"}); const champMotif = champ("L'écart correspond à", motif);
  let choisi = false;
  const maj = () => {
    const m = lireMontant(saisi.value), ok = saisi.value.trim() !== "" && !isNaN(m) && m >= 0;
    const ecart = ok ? (versCentimes(m) - versCentimes(theorique)) / 100 : 0;
    champMotif.hidden = !ecart;
    // Premier comptage, plus d'argent que prévu : il était là avant le suivi
    if (!choisi) motif.value = !dernier && ecart > 0 ? "avant" : "depenses";
    effet.textContent = !ok ? "" : ecart ? "Écart : " + eurosSigne(ecart) + ", passé en une opération « Espèces › Retraits »." : "Le compte est juste : rien à passer.";
  };
  saisi.addEventListener("input", maj); maj();
  const ok = await dialogue({titre: "Compter ma caisse", corps: h("div", null, portes ? h("p", {class: "note"}, texteRetraitsPortes(portes)) : null,
      h("p", null, "Solde théorique au " + dateFr(date) + " : ", h("strong", null, euros(theorique))),
      h("div", {class: "grille-champs"}, champ("Argent compté", saisi), champMotif), effet,
      h("p", {class: "note"}, (dernier ? "Dernier comptage : " + euros(dernier.montant) + " le " + dateFr(dernier.date) + ". " : "") + "Saisissez d'abord les achats en liquide que vous voulez garder en détail.")),
    actions: [{libelle: "Annuler", classe: "discret", valeur: false}, {libelle: "Enregistrer", classe: "primaire", action: () => {
      const m = lireMontant(saisi.value);
      if (saisi.value.trim() === "" || isNaN(m) || m < 0){ message("Montant illisible.", true); return false; }
      const op = enregistrerComptage(caisse, date, m, motif.value === "avant");
      message(op ? "Écart de " + eurosSigne(op.montant) + " enregistré ; la caisse est à " + euros(m) + "." : "Le compte est juste : " + euros(m) + "."); return true;
    }}]});
  if (ok || portes) rafraichirEcran();
}
