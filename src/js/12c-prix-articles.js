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
  const contenances = LIVRE.parametres.contenancesArticles || {}, produits = LIVRE.parametres.produitsArticles || {};
  const vus = new Set(), r = [];
  // Pièces lues (correction du même jour, sur les vraies données) : un ticket de supermarché déposé en PDF porte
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
    const fiche = j.commercant ? obtenir("commercants", j.commercant) : null;
    const parts = partsDeLaPiece(j);
    for (const l of restantes){
      if (!(l.montant > 0) || l.annule) continue;
      const cle = cleArticle(l.libelle); if (!cle) continue;
      if (!retenus && ligneParasite(l)) continue;
      const a = {j, date: j.date || "", magasin, libelle: l.libelle, cle, montant: l.montant, quantite: l.quantite || 1, poids: l.poids || 0, lu: !retenus,
        produit: produits[cle] || ""};
      Object.assign(a, rayonArticle(l.libelle, parts, fiche), prixUnitaire(a, contenances[cle]));
      r.push(a);
    }
  }
  return r.sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
}

/* Nettoyage (17/12/2026, constaté sur les vraies données) : des lignes du pied de ticket, mal lues, passaient pour
   des articles (« Dont TVF » pour « Dont TVA », « Eng CE », « Vers. Caté. Cert Sign » à 0,01 €). Écartées quand
   elles viennent du texte lu ; un article validé à la ventilation est toujours gardé. */
const RE_LIGNE_PARASITE = /\bDONT\b|\bTV[AFEIT1]\b|\bT\.?V\.?A\b|\bENG\b|\bCERT\b|\bSIGN|\bCATE\b|\bTOT(AL)?\b|\bSOUS.?TOT|\bESPECES\b|\bRENDU\b|\bVERS(EMENT)?\b|\bCB\b|\bVISA\b|\bAMEX\b|\bPOINTS?\b|\bSOLDE\b/;
function ligneParasite(l){
  const t = norm(l.libelle).toUpperCase().replace(/[^A-Z0-9 ]+/g, " ");
  return l.montant < 0.05 || RE_LIGNE_PARASITE.test(t) || (t.match(/[A-Z]/g) || []).length < 3;
}

/* Rayon d'un article : lexique (appris, puis par défaut) ; sinon la part de la ventilation qui cite ce libellé ;
   sinon la catégorie du fournisseur (un reçu de taxi reste en transport, une papeterie hors alimentation). */
function partsDeLaPiece(j){
  if ((j.ventilationPrevue || []).length) return j.ventilationPrevue;
  for (const id of j.operations || []){ const o = obtenir("operations", id); if (o) return o.ventilation || [{categorie: o.categorie, sousCategorie: o.sousCategorie, natureExacte: ""}]; }
  return [{categorie: j.categorie, sousCategorie: j.sousCategorie, natureExacte: ""}].filter(x => x.categorie);
}
function rayonArticle(libelle, parts, fiche){
  const c = categorieArticle(libelle);
  if (c) return {categorie: c.categorie, sousCategorie: c.sousCategorie};
  const lib = String(libelle).toLowerCase();
  const p = parts.find(x => x.natureExacte && x.natureExacte.split(", ").includes(lib)) || (parts.length === 1 ? parts[0] : null);
  if (p && p.categorie && p.categorie !== "À préciser") return {categorie: p.categorie, sousCategorie: p.sousCategorie || ""};
  if (fiche?.categorie) return {categorie: fiche.categorie, sousCategorie: fiche.sousCategorie || ""};
  return {categorie: "", sousCategorie: ""};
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
function filtrerAchats(achats, recherche, magasin, rayon){
  const mots = norm(recherche || "").split(/\s+/).filter(Boolean);
  return achats.filter(a => (!magasin || a.magasin === magasin) && (!rayon || (rayon === "-" ? !a.categorie : a.categorie === rayon))
    && mots.every(m => norm(a.libelle + " " + a.magasin + " " + (a.produit || "")).includes(m)));
}

/* Comparaison entre magasins (demande du 17/12/2026 : le lait d'une enseigne à l'autre) : un
   produit réunit les libellés de caisse qu'on lui rattache (« Produit et contenance… ») ; à défaut, le libellé seul.
   Par produit et par magasin : nombre d'achats, dernier prix, moyenne, plus bas et plus haut, au litre ou au kilo
   quand tous les achats du groupe ont la même unité, sinon au prix de la ligne. */
function comparaisonMagasins(achats){
  const parProduit = new Map();
  for (const a of achats){
    const k = a.produit || a.libelle;
    if (!parProduit.has(k)) parProduit.set(k, {produit: k, nomme: !!a.produit, achats: []});
    parProduit.get(k).achats.push(a);
  }
  return [...parProduit.values()].map(g => {
    const unites = new Set(g.achats.map(a => a.prixUnitaire ? a.unite : ""));
    const unite = unites.size === 1 ? [...unites][0] : "";
    const prix = a => unite ? a.prixUnitaire : a.montant;
    const magasins = new Map();
    for (const a of g.achats){   // du plus récent au plus ancien
      if (!magasins.has(a.magasin)) magasins.set(a.magasin, {magasin: a.magasin, dernier: a, valeurs: []});
      magasins.get(a.magasin).valeurs.push(prix(a));
    }
    const lignes = [...magasins.values()].map(m => ({magasin: m.magasin, n: m.valeurs.length, dernier: prix(m.dernier), date: m.dernier.date,
      moyen: m.valeurs.reduce((s, v) => s + v, 0) / m.valeurs.length, min: Math.min(...m.valeurs), max: Math.max(...m.valeurs)}))
      .sort((a, b) => a.dernier - b.dernier);
    return {produit: g.produit, nomme: g.nomme, unite, n: g.achats.length, lignes};
  }).filter(g => g.lignes.length > 1 || g.nomme).sort((a, b) => b.lignes.length - a.lignes.length || b.n - a.n);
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

function lireContenance(texte){
  const t = String(texte || "").trim().replace(/\s+/g, "").replace(",", ".");
  return /^\d*\.?\d+$/.test(t) ? parseFloat(t) : NaN;
}
async function dialogueContenance(cle, libelle){
  const c = (LIVRE.parametres.contenancesArticles || {})[cle] || {};
  const produits = LIVRE.parametres.produitsArticles || {};
  const listeId = "liste-produits-articles";
  // Champs sans exemple grisé (17/12/2026 : « Lait demi-écrémé » et « 6 » en grisé passaient pour des valeurs déjà
  // saisies ; un « Enregistrer » n'aurait alors rien enregistré) ; les exemples sont dans l'aide sous chaque champ
  const pr = h("input", {type: "text", value: produits[cle] || "", placeholder: "à saisir", list: listeId, style: {width: "18rem"}});
  const liste = h("datalist", {id: listeId}, [...new Set(Object.values(produits))].sort((a, b) => a.localeCompare(b, "fr")).map(x => h("option", {value: x})));
  const v = h("input", {type: "text", value: c.valeur ? String(c.valeur).replace(".", ",") : "", placeholder: "à saisir", style: {width: "7rem"}});
  const u = selection(Object.entries(UNITES_CONTENANCE).map(([k, t]) => [k, t + (k === "u" ? "s (œufs, pots…)" : "s")]), c.unite || "L", {style: {width: "12rem", display: "inline-block", marginLeft: ".5rem"}});
  const corps = h("div", null,
    h("p", null, "Libellé de caisse : « " + libelle + " »."),
    champ("Nom du produit", h("div", null, pr, liste), "Le même nom pour les libellés du même produit dans plusieurs magasins, pour comparer leurs prix. Exemple : « Lait écrémé ». Les noms déjà donnés sont proposés à la frappe."),
    champ("Contenance d'un article", h("div", {style: {display: "flex", alignItems: "center"}}, v, u), "Ce que compte une ligne du ticket : un pack de 6 bouteilles d'un litre fait 6 litres. Elle vaut pour tous les achats de ce libellé."),
    h("p", {class: "note"}, "Un champ vidé efface la valeur enregistrée."));
  const r = await dialogue({titre: "Produit et contenance", corps, actions: [{libelle: "Annuler", classe: "discret", valeur: false},
    {libelle: "Enregistrer", classe: "primaire", action: () => {
      // Nombre décimal, pas un montant (17/12/2026) : lireMontant prend « 0,175 » pour 175 (virgule suivie de trois
      // chiffres = séparateur de milliers) ; un tube de 175 g devenait 175 kg
      const n = lireContenance(v.value);
      if (v.value.trim() && !(n > 0)){ message("Contenance à saisir en nombre (6, 1,5, 0,75).", true); return false; }
      if (!v.value.trim() && !pr.value.trim() && !c.valeur && !produits[cle]){ message("Rien n'est saisi : indiquez le nom du produit, la contenance, ou les deux.", true); return false; }
      return {valeur: n > 0 ? n : 0, unite: u.value, produit: pr.value.trim()};
    }}]});
  if (!r) return;
  const tout = Object.assign({}, LIVRE.parametres.contenancesArticles || {}), noms = Object.assign({}, produits);
  if (r.valeur) tout[cle] = {valeur: r.valeur, unite: r.unite}; else delete tout[cle];
  if (r.produit) noms[cle] = r.produit; else delete noms[cle];
  modifierParametres({contenancesArticles: tout, produitsArticles: noms});
  rafraichirEcran();
}

function exporterAchatsArticles(achats){
  telecharger(ecrireClasseur([{nom: "Prix des articles", colonnes: [{titre: "Date", type: "date", largeur: 12}, {titre: "Magasin", largeur: 26}, {titre: "Article (libellé du ticket)", largeur: 34}, {titre: "Produit", largeur: 22}, {titre: "Catégorie", largeur: 18}, {titre: "Sous-catégorie", largeur: 26},
      {titre: "Quantité", type: "nombre", largeur: 9}, {titre: "Poids (kg)", type: "nombre", largeur: 10}, {titre: "Montant", type: "euros", largeur: 11},
      {titre: "Prix à l'unité", type: "euros", largeur: 12}, {titre: "Unité", largeur: 8}, {titre: "Source", largeur: 22}],
    lignes: achats.map(a => [a.date, a.magasin, a.libelle, a.produit || "", a.categorie || "", a.sousCategorie || "", a.quantite, a.poids || "", a.montant, a.prixUnitaire ? Math.round(a.prixUnitaire * 1000) / 1000 : "",
      a.prixUnitaire ? (a.unite === "u" ? "unité" : a.unite) : "", a.lu ? "texte lu du ticket" : "validé à la ventilation"])}]),
    "prix-articles-" + aujourdhui() + ".xlsx");
  message(achats.length + " achat(s) exporté(s).");
}
