/* ================= Historique des hypothèses : journal et photos annuelles (28/12/2026) =================
   Demande de l'auteur : garder la trace des hypothèses, période par période.
   - journalHypotheses : une ligne par changement (valeur commune, taux, seuil, échéance), écrite d'office ;
   - photosHypotheses : hypothèses et résultat prévu d'une année, figés à une date. Rien n'y est recalculé ensuite :
     c'est ce qui permet de dire, plus tard, si un écart vient d'une hypothèse ou des dépenses. */
function journaliser(x){
  return enregistrer("journalHypotheses", Object.assign({quand: new Date().toISOString()}, x));
}
const texteStatutEcheance = e => e.active === false ? "inactive" : e.aConfirmer ? "à confirmer" : e.aReviser ? "à réviser" : "confirmée";
function etatEcheance(e){
  return e && e.libelle ? {montant: euros(e.montant || 0), debut: dateFr(e.debut), fin: e.fin ? dateFr(e.fin) : "sans fin", statut: texteStatutEcheance(e)} : null;
}
/* Une ligne de journal si l'échéance a changé (montant, dates, statut), a été créée ou supprimée. */
function journaliserEcheance(e, avant, source){
  const apres = e.supprime ? null : etatEcheance(e);
  if (!avant && !apres) return null;
  const cles = ["montant", "debut", "fin", "statut"].filter(k => !avant || !apres || avant[k] !== apres[k]);
  if (avant && apres && !cles.length) return null;
  const dire = x => x ? cles.map(k => k === "debut" ? "dès le " + x[k] : k === "fin" ? (x[k] === "sans fin" ? x[k] : "jusqu'au " + x[k]) : x[k]).join(", ") : "—";
  return journaliser({genre: "echeance", libelle: e.libelle, avant: avant ? dire(avant) : "(nouvelle échéance)", apres: apres ? dire(apres) : "(supprimée)", source: source || ""});
}
function confirmerEcheance(e){ const avant = etatEcheance(e); enregistrer("echeances", Object.assign(e, {aConfirmer: false})); journaliserEcheance(e, avant); }
const lignesJournal = () => vivants("journalHypotheses").sort((a, b) => a.quand < b.quand ? 1 : -1);

/* État prévu d'une année : hypothèses en vigueur cette année-là, échéances de l'année, revenus, charges, résultat. */
function etatPrevisionnel(an){
  const budget = budgetActif(an);
  if (!budget) return null;
  const d = donneesImpressionBudget(budget, an, 1, 12, ""), r = lignesResultat(d, 12), p = LIVRE.parametres;
  // Valeur en fin d'année, et texte des périodes qui touchent l'année (« 10,00, puis 12,00 dès sept. 2027 »)
  const ligne = (cle, libelle, unite, lire) => {
    const morceaux = []; let v = null;
    for (let m = 1; m <= 12; m++){ const x = lire(an + "-" + pad2(m)); if (m === 1 || x !== v) morceaux.push(x === null ? "—" : nombreExact(x) + (m > 1 ? " dès " + nomMois(an + "-" + pad2(m)) : "")); v = x; }
    return {cle, libelle, unite, valeur: v, texte: morceaux.join(", puis ") + " " + unite};
  };
  const hyp = [...vivants("hypotheses").map(x => ligne(x.cle, x.libelle, x.unite, m => lireHypothese(x.cle, m))),
    ligne("_nouveaux", "Rendement des sommes nouvelles", "%", tauxNouveauxPlacements), ligne("_reserve", "Rendement de la réserve d'impôt", "%", tauxReserveImpots),
    ...vivants("comptes").filter(estMobilisable).map(c => ligne("cpt:" + c.id, "Rendement de " + c.nom, "%", m => tauxRendement(c, m))),
    ligne("_seuilBas", "Seuil bas du compte courant", "€", () => p.seuilBas || 0), ligne("_seuilHaut", "Seuil haut du compte courant", "€", () => p.seuilHaut || 0)];
  const ech = [];
  for (const e of vivants("echeances")) if (e.active !== false){
    const ds = occurrences(e, an + "-01-01", an + "-12-31");
    if (ds.length) ech.push({libelle: e.libelle, total: arrondiCent(somme(ds, x => montantEcheance(e, x))), statut: texteStatutEcheance(e)});
  }
  const charges = new Map(), faites = new Map();
  for (const n of d.natures) for (const k of n.categories){ charges.set(k.categorie, (charges.get(k.categorie) || 0) + k.budget); faites.set(k.categorie, (faites.get(k.categorie) || 0) + k.realise); }
  return {annee: an, budget: budget.nom, hypotheses: hyp, echeances: ech,
    revenus: d.revenus.map(x => ({poste: x.poste || x.categorie, prevu: Math.round(x.prevu), realise: Math.round(x.realise)})),
    charges: [...charges].map(([categorie, prevu]) => ({poste: categorie, prevu: Math.round(prevu), realise: Math.round(faites.get(categorie))})),
    resultat: {recurrents: Math.round(r.recurrents), charges: Math.round(d.budget), courant: Math.round(r.courant), ponctuels: Math.round(d.revenusPonctuels), solde: Math.round(r.soldeFinal)}};
}
function prendrePhoto(an, libelle){
  const e = etatPrevisionnel(an);
  if (!e) return null;
  const garder = l => l.map(({poste, prevu}) => ({poste, prevu}));   // le réalisé se relit dans les opérations
  return enregistrer("photosHypotheses", Object.assign(e, {libelle, quand: new Date().toISOString(), version: VERSION_APP, revenus: garder(e.revenus), charges: garder(e.charges)}));
}
/* Photo et prévision d'aujourd'hui, ligne à ligne ; absent d'un côté = null. */
function comparerPhoto(photo){
  const a = etatPrevisionnel(photo.annee); if (!a) return null;
  const croiser = (l1, l2, cle, v) => [...new Set([...l1, ...l2].map(x => x[cle]))].map(k => {
    const x = l1.find(y => y[cle] === k), y = l2.find(z => z[cle] === k);
    return {cle: k, libelle: (y || x).libelle || k, unite: (y || x).unite, photo: x ? x[v] : null, actuel: y ? y[v] : null, realise: y ? y.realise : undefined};
  });
  return {actuel: a, hypotheses: croiser(photo.hypotheses, a.hypotheses, "cle", "texte"), echeances: croiser(photo.echeances, a.echeances, "libelle", "total"),
    revenus: croiser(photo.revenus, a.revenus, "poste", "prevu"), charges: croiser(photo.charges, a.charges, "poste", "prevu")};
}
