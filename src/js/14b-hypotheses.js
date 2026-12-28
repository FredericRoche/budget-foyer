/* ================= Hypothèses communes et montants calculés (28/12/2026) =================
   Deuxième étape de la fiche de données : un montant peut dépendre d'une hypothèse commune (prix d'une action,
   taux de prélèvement à la source…). L'échéance garde son montant enregistré, que tous les écrans lisent comme
   avant ; sa formule (« calcul ») sert à le refaire quand l'hypothèse change. Ainsi, aucune projection ne dépend
   d'un calcul fait à la volée, et une échéance sans formule se comporte exactement comme avant.
   - hypotheses : {cle, libelle, valeur, unite ("€" ou "%"), source, date, aConfirmer} ; l'identifiant vient de la
     clé, pour que deux postes qui créent la même hypothèse n'en fassent pas deux ;
   - echeance.calcul : {type: "cession", titres, diviseur?, prix: cle, dejaCompte?} ; dejaCompte : prix unitaire auquel
     les titres figurent déjà dans l'épargne (cession faite à l'intérieur d'un PEA) : seul l'écart est alors un flux,
     sinon la vente compterait une seconde fois des titres déjà valorisés ; ou
     {type: "pension", brut, regime: "base" | "complementaire", taux: cle, net?, imposable?} (net et imposable :
     montants notifiés par la caisse, qui l'emportent sur l'estimation) ;
   - echeance.depend : {cle: valeur retenue lors du calcul} pour un montant calculé ailleurs (impôt établi dans un
     classeur) : l'application ne le refait pas, elle signale qu'il est à recalculer. */
const idHypothese = cle => "hyp-" + cle;
const lireHypothese = cle => { const x = obtenir("hypotheses", idHypothese(cle)); return x && typeof x.valeur === "number" ? x.valeur : null; };
const arrondiCent = v => Math.round((v + Number.EPSILON) * 100) / 100;
/* Prélèvements sociaux sur les pensions, en part du brut, au taux plein : CSG 8,3 % (dont 5,9 déductibles), CRDS 0,5,
   CASA 0,3 ; un point de cotisation maladie, déductible, sur les régimes complémentaires de salariés. L'impôt à la
   source se calcule sur le net imposable (net + CSG non déductible + CRDS + CASA), pas sur le net versé. */
const PRELEVEMENTS_PENSION = {base: {total: 0.091, nonDeductible: 0.032}, complementaire: {total: 0.101, nonDeductible: 0.032}};
const REGIMES_PENSION = {base: "régime de base (9,1 % de prélèvements sociaux)", complementaire: "complémentaire Agirc-Arrco (10,1 %)"};
function detailPension(c, taux){
  const p = PRELEVEMENTS_PENSION[c.regime] || PRELEVEMENTS_PENSION.base;
  const net = typeof c.net === "number" ? c.net : arrondiCent(c.brut * (1 - p.total));
  const imposable = typeof c.imposable === "number" ? c.imposable : arrondiCent(net + c.brut * p.nonDeductible);
  const impot = arrondiCent(imposable * taux / 100);
  return {brut: c.brut, net, imposable, impot, verse: arrondiCent(net - impot)};
}
/* Montant d'après la formule ; null si une hypothèse manque (le montant enregistré est alors laissé). */
function montantCalcule(c, lire = lireHypothese){
  if (!c) return null;
  const v = lire(c.type === "cession" ? c.prix : c.taux);
  if (typeof v !== "number" || !isFinite(v)) return null;
  if (c.type === "cession") return arrondiCent(c.titres * (v - (c.dejaCompte || 0)) / (c.diviseur || 1));
  if (c.type === "pension") return detailPension(c, v).verse;
  return null;
}
function texteCalcul(c){
  const h1 = obtenir("hypotheses", idHypothese(c.type === "cession" ? c.prix : c.taux));
  if (!h1) return "Formule sans son hypothèse (« " + (c.prix || c.taux) + " ») : montant laissé tel quel.";
  if (c.type === "cession") return nombre(c.titres, c.titres % 1 ? 1 : 0) + " titres" + (c.diviseur > 1 ? " ÷ " + c.diviseur : "") + " × " + nombre(h1.valeur, 2) + " € (" + h1.libelle + ")"
    + (c.dejaCompte ? " = " + euros(arrondiCent(c.titres * h1.valeur / (c.diviseur || 1))) + ", déjà dans l'épargne à " + nombre(c.dejaCompte, 2) + " € par titre : seul l'écart est porté ici" : "");
  const d = detailPension(c, h1.valeur);
  return euros(d.brut) + " bruts → " + euros(d.net) + " nets avant impôt" + (typeof c.net === "number" ? " (notifié)" : "") + " − " + euros(d.impot) + " d'impôt à la source (" + nombre(h1.valeur, 2) + " % de " + euros(d.imposable) + " imposables)";
}
/* Revalorisation annuelle d'une échéance qui se répète (pension, loyer) : reval = {cle, des}. « des » est la date du
   premier versement revalorisé ; la hausse suivante vient un an plus tard, et ainsi de suite. L'hypothèse porte un taux
   par défaut et, dans « annees », les taux déjà connus : {2027: 1.8}. Le montant enregistré reste celui d'aujourd'hui ;
   la hausse s'applique versement par versement (montantEcheance). */
function tauxRevalorisation(cle, an, change){
  const x = change && change.cle === cle ? change : obtenir("hypotheses", idHypothese(cle));
  if (!x) return 0;
  const connu = x.annees ? x.annees[an] : undefined;
  return typeof connu === "number" ? connu : typeof x.valeur === "number" ? x.valeur : 0;
}
function indiceRevalorisation(e, d, change){
  if (!e.reval || !e.reval.des || !d) return 1;
  let f = 1;
  for (let k = 0, r = e.reval.des; r <= d && k < 60; r = ajouterMois(e.reval.des, 12 * ++k)) f *= 1 + tauxRevalorisation(e.reval.cle, +r.slice(0, 4), change) / 100;
  return f;
}
function texteRevalorisation(e){
  const x = e.reval && obtenir("hypotheses", idHypothese(e.reval.cle));
  return x ? "Revalorisée chaque année à partir du " + dateFr(e.reval.des) + " : " + x.libelle + " (" + nombre(tauxRevalorisation(e.reval.cle, +e.reval.des.slice(0, 4)), 2) + " % la première fois)" : "";
}
const hypothesesUtilisees = e => [...(e.reval ? [e.reval.cle] : []), ...(e.calcul ? [e.calcul.prix || e.calcul.taux] : []), ...Object.keys(e.depend || {})];
/* Dépendances dont la valeur a changé depuis le calcul fait ailleurs. */
function dependancesPerimees(e, lire = lireHypothese){
  return Object.entries(e.depend || {}).map(([cle, avant]) => ({cle, avant, apres: lire(cle)})).filter(x => typeof x.apres === "number" && Math.abs(x.apres - x.avant) > 1e-9);
}
/* Effet d'un changement, sans rien enregistrer : montants recalculés, versements revalorisés (comparés deux ans plus
   tard) et montants à refaire ailleurs. */
function effetHypothese(cle, valeur, annees){
  const lire = k => k === cle ? valeur : lireHypothese(k);
  const liees = vivants("echeances").filter(e => e.active !== false && hypothesesUtilisees(e).includes(cle));
  return {
    recalculees: liees.filter(e => e.calcul).map(e => ({echeance: e, avant: e.montant, apres: montantCalcule(e.calcul, lire)})).filter(x => x.apres !== null && Math.abs(x.apres - x.avant) > 0.004),
    indexees: liees.filter(e => e.reval?.cle === cle).map(e => {
      const x = obtenir("hypotheses", idHypothese(cle)), d = ajouterMois(aujourdhui(), 24);
      return {echeance: e, date: d, avant: montantEcheance(e, d), apres: arrondiCent(e.montant * indiceRevalorisation(e, d, {cle, valeur, annees: annees || x?.annees}))};
    }),
    aRefaire: liees.filter(e => dependancesPerimees(e, lire).some(d => d.cle === cle))
  };
}
/* Refait tous les montants à formule. Rend le nombre d'échéances modifiées. */
function recalculerEcheances(){
  let n = 0;
  for (const e of vivants("echeances")){
    const m = montantCalcule(e.calcul);
    if (m !== null && Math.abs(m - e.montant) > 0.004){ enregistrer("echeances", Object.assign(e, {montant: m})); n++; }
  }
  return n;
}
function fixerHypothese(cle, champs){
  const x = obtenir("hypotheses", idHypothese(cle)) || {id: idHypothese(cle), cle, libelle: cle, unite: "€"};
  enregistrer("hypotheses", Object.assign(x, champs));
  return recalculerEcheances();
}
/* Le montant vient d'être refait ailleurs : les valeurs actuelles des hypothèses deviennent la référence. */
function noterDependancesAJour(e){
  for (const cle of Object.keys(e.depend || {})){ const v = lireHypothese(cle); if (v !== null) e.depend[cle] = v; }
  return e;
}
/* Relie des échéances existantes à leurs hypothèses (section « lier » d'un plan) : n'en crée aucune, et signale
   celles qu'il ne trouve pas. */
function lierEcheances(liste){
  const r = {reliees: 0, introuvables: [], ecart: 0};
  for (const x of liste || []){
    const e = vivants("echeances").find(y => y.libelle === x.libelle && y.debut === x.debut);
    if (!e){ r.introuvables.push(x.libelle); continue; }
    if (x.calcul) e.calcul = x.calcul;
    if (x.depend) e.depend = x.depend;
    if (x.reval) e.reval = x.reval;
    if (typeof x.aReviser === "boolean") e.aReviser = x.aReviser;
    const m = montantCalcule(e.calcul);
    if (m !== null){ r.ecart += m - e.montant; e.montant = m; }
    enregistrer("echeances", e); r.reliees++;
  }
  r.ecart = arrondiCent(r.ecart);
  return r;
}

/* ---------- Réserve d'impôt ----------
   Une partie du prix des cessions n'est qu'en attente : l'impôt dû dessus. Elle se place à court terme, à son propre
   taux. Réserve d'un jour donné : impôts de capital restant à payer par l'épargne, sans dépasser les sommes nouvelles
   présentes ce jour-là (avant la cession, rien n'est réservé). Taux non réglé : celui des sommes nouvelles, et le
   calcul est alors celui d'avant. */
const tauxReserveImpots = () => (typeof LIVRE.parametres.tauxReserveImpots === "number" ? LIVRE.parametres.tauxReserveImpots : tauxNouveauxPlacements());
function impotsAReserver(depart, fin){
  const r = [];
  for (const e of vivants("echeances")) if (e.active !== false && e.categorie === "Impôts" && !e.projet && estCapital(e) && !payeParCourant(e) && e.montant < 0)
    for (const d of occurrences(e, ajouterJours(depart, 1), e.fin || ajouterMois(fin, 24))) r.push({date: d, montant: -e.montant});
  return r.sort((a, b) => a.date < b.date ? -1 : 1);
}
