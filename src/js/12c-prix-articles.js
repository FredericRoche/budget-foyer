/* ================= Prix des articles =================
   Demande du 17/12/2026 : après la ventilation des tickets, retrouver le prix payé pour un article (« le dernier prix
   du litre de lait »), pour vérifier une caisse ou suivre un prix. La ventilation ne garde que des parts par
   sous-catégorie ; le détail vient donc des pièces elles-mêmes :
   - les articles retenus à la ventilation (j.articles : montants corrigés, lignes ajoutées d'après la photo) ;
   - à défaut, les lignes lues dans le texte du ticket (relu sur le PC s'il l'a été), comme pour ventiler.
   Seuls les tickets de caisse sont lus (voir achatsArticles) : une facture (énergie, artisan) a des lignes qui ne sont pas des articles.
   Le prix au litre ou au kilo demande la contenance d'un article, qu'un libellé de caisse tronqué ne dit presque
   jamais : elle se donne une fois par libellé (réglage « contenancesArticles ») et sert ensuite à tous ses achats.
   Le poids lu sur la ligne (« 0,898 kg ») donne directement le prix au kilo. */

const UNITES_CONTENANCE = {L: "litre", kg: "kilo", u: "unité"};

/* Achats d'articles, du plus récent au plus ancien : {j, date, magasin, libelle, cle, montant, quantite, poids,
   prixUnitaire, unite, lu} (lu : tiré du texte, pas validé à la ventilation). */
function achatsArticles(){
  const contenances = LIVRE.parametres.contenancesArticles || {};
  const vus = new Set(), r = [];
  // Pièces lues (correction du même jour, sur les vraies données) : un ticket Intermarché déposé en PDF porte
  // « TICKET A CONSERVER » et peut être typé facturette ou facture ; il était écarté. Sont donc lues aussi les pièces
  // ventilées (sur la pièce ou sur l'opération) et celles dont toutes les lignes portent un code de TVA (« 6,62 EUR A »),
  // ce qu'une facture d'énergie ou d'artisan n'a pas.
  const ventilee = j => (j.ventilationPrevue || []).length || (j.operations || []).some(id => (obtenir("operations", id)?.ventilation || []).length);
  const codee = j => { const l = lignesArticles(j.texteRelu || j.texteOCR || "", Math.abs(j.montant || 0)); return l.length >= (j.type === "facture" ? 2 : 1) && l.every(x => x.code); };   // une facture : deux articles au moins
  const pieces = vivants("justificatifs").filter(j => j.type !== "notefrais" && j.type !== "engagement" && j.type !== "devis"
      && (j.type === "ticket" || (j.articles || []).length || ventilee(j) || codee(j)))
    .sort((a, b) => ((b.articles || []).length ? 1 : 0) - ((a.articles || []).length ? 1 : 0));   // pièce validée d'abord
  for (const j of pieces){
    const total = Math.abs(j.montant || 0);
    const retenus = (j.articles || []).length > 0;
    const lignes = retenus ? j.articles : lignesArticles(j.texteRelu || j.texteOCR || "", total);
    if (!lignes.length) continue;
    const magasin = (j.commercant && obtenir("commercants", j.commercant)?.nom) || j.commercantNom || j.enseigne || j.raisonSociale || "";
    // Même ticket gardé deux fois (photo du téléphone et PDF déposé) : compté une fois
    const sig = (j.date || "") + "|" + Math.round(total * 100) + "|" + lignes.map(l => cleArticle(l.libelle) + ":" + l.montant).join(",");
    if (vus.has(sig)) continue; vus.add(sig);
    // Article annulé en caisse : la ligne négative retire une ligne positive du même article et du même montant
    const restantes = lignes.map(l => Object.assign({}, l));
    for (const n of restantes.filter(l => l.montant < 0)){
      const i = restantes.findIndex(l => l.montant > 0 && !l.annule && cleArticle(l.libelle) === cleArticle(n.libelle) && Math.abs(l.montant + n.montant) < 0.005);
      if (i >= 0) restantes[i].annule = true;
    }
    for (const l of restantes){
      if (!(l.montant > 0) || l.annule) continue;
      const cle = cleArticle(l.libelle); if (!cle) continue;
      const a = {j, date: j.date || "", magasin, libelle: l.libelle, cle, montant: l.montant, quantite: l.quantite || 1, poids: l.poids || 0, lu: !retenus};
      Object.assign(a, prixUnitaire(a, contenances[cle]));
      r.push(a);
    }
  }
  return r.sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
}

/* Prix ramené à l'unité : poids lu sur la ligne, sinon contenance donnée pour ce libellé, sinon prix pièce
   quand la ligne en compte plusieurs. */
function prixUnitaire(a, contenance){
  if (a.poids > 0) return {prixUnitaire: a.montant / a.poids, unite: "kg"};
  if (contenance && contenance.valeur > 0) return {prixUnitaire: a.montant / (a.quantite * contenance.valeur), unite: contenance.unite};
  if (a.quantite > 1) return {prixUnitaire: a.montant / a.quantite, unite: "u"};
  return {prixUnitaire: 0, unite: ""};
}
const textePrixUnitaire = a => a.prixUnitaire ? euros(a.prixUnitaire) + " / " + (a.unite === "u" ? "unité" : a.unite) : "";

/* Recherche : tous les mots, dans le libellé ou le magasin (« lait », « lait inter »). */
function filtrerAchats(achats, recherche, magasin){
  const mots = norm(recherche || "").split(/\s+/).filter(Boolean);
  return achats.filter(a => (!magasin || a.magasin === magasin) && mots.every(m => norm(a.libelle + " " + a.magasin).includes(m)));
}

/* Articles : un par libellé, avec le dernier achat et le prix précédent (l'achat précédent du même libellé). */
function articlesDesAchats(achats){
  const m = new Map();
  for (const a of achats){   // achats du plus récent au plus ancien
    const x = m.get(a.cle);
    if (!x) m.set(a.cle, {cle: a.cle, libelle: a.libelle, dernier: a, precedent: null, n: 1, magasins: new Set([a.magasin])});
    else { x.n++; x.magasins.add(a.magasin); if (!x.precedent) x.precedent = a; }
  }
  return [...m.values()];
}

/* Écart du dernier prix sur le précédent, à l'unité si possible, sinon à la ligne (même quantité). */
function ecartPrix(x){
  const d = x.dernier, p = x.precedent; if (!p) return null;
  if (d.prixUnitaire && p.prixUnitaire && d.unite === p.unite) return (d.prixUnitaire - p.prixUnitaire) / p.prixUnitaire;
  if (d.quantite === p.quantite && !d.poids && !p.poids) return (d.montant - p.montant) / p.montant;
  return null;
}

async function dialogueContenance(cle, libelle){
  const c = (LIVRE.parametres.contenancesArticles || {})[cle] || {};
  const v = h("input", {type: "text", value: c.valeur ? String(c.valeur).replace(".", ",") : "", placeholder: "6", style: {width: "6rem"}});
  const u = selection(Object.entries(UNITES_CONTENANCE).map(([k, t]) => [k, t + (k === "u" ? "s (œufs, pots…)" : "s")]), c.unite || "L");
  const corps = h("div", null,
    h("p", null, "Contenance d'un article « " + libelle + " », tel qu'il est compté sur une ligne du ticket (un pack de 6 bouteilles d'un litre : 6 litres). Elle vaut pour tous les achats de ce libellé."),
    h("div", {class: "outils"}, v, u),
    h("p", {class: "note"}, "Laissez vide pour l'effacer."));
  const r = await dialogue({titre: "Contenance", corps, actions: [{libelle: "Annuler", classe: "discret", valeur: false},
    {libelle: "Enregistrer", classe: "primaire", action: () => {
      const n = lireMontant(v.value);
      if (v.value.trim() && !(n > 0)){ message("Contenance à saisir en nombre (6, 1,5, 0,75).", true); return false; }
      return {valeur: n > 0 ? n : 0, unite: u.value};
    }}]});
  if (!r) return;
  const tout = Object.assign({}, LIVRE.parametres.contenancesArticles || {});
  if (r.valeur) tout[cle] = r; else delete tout[cle];
  modifierParametres({contenancesArticles: tout});
  rafraichirEcran();
}

function exporterAchatsArticles(achats){
  telecharger(ecrireClasseur([{nom: "Prix des articles", colonnes: [{titre: "Date", type: "date", largeur: 12}, {titre: "Magasin", largeur: 26}, {titre: "Article (libellé du ticket)", largeur: 34},
      {titre: "Quantité", type: "nombre", largeur: 9}, {titre: "Poids (kg)", type: "nombre", largeur: 10}, {titre: "Montant", type: "euros", largeur: 11},
      {titre: "Prix à l'unité", type: "euros", largeur: 12}, {titre: "Unité", largeur: 8}, {titre: "Source", largeur: 22}],
    lignes: achats.map(a => [a.date, a.magasin, a.libelle, a.quantite, a.poids || "", a.montant, a.prixUnitaire ? Math.round(a.prixUnitaire * 1000) / 1000 : "",
      a.prixUnitaire ? (a.unite === "u" ? "unité" : a.unite) : "", a.lu ? "texte lu du ticket" : "validé à la ventilation"])}]),
    "prix-articles-" + aujourdhui() + ".xlsx");
  message(achats.length + " achat(s) exporté(s).");
}
