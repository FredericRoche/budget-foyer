/* ================= Hypothèses communes et montants calculés (28/12/2026) =================
   Deuxième étape de la fiche de données : un montant peut dépendre d'une hypothèse commune (prix d'une action,
   taux de prélèvement à la source…). L'échéance garde son montant enregistré, que tous les écrans lisent comme
   avant ; sa formule (« calcul ») sert à le refaire quand l'hypothèse change. Ainsi, aucune projection ne dépend
   d'un calcul fait à la volée, et une échéance sans formule se comporte exactement comme avant.
   - hypotheses : {cle, libelle, serie, valeur, unite ("€" ou "%"), source, date, aConfirmer} ; l'identifiant vient de la
     clé, pour que deux postes qui créent la même hypothèse n'en fassent pas deux ;
   - echeance.calcul : {type: "cession", titres, diviseur?, prix: cle, dejaCompte?} ; dejaCompte : prix unitaire auquel
     les titres figurent déjà dans l'épargne (cession faite à l'intérieur d'un PEA) : seul l'écart est alors un flux,
     sinon la vente compterait une seconde fois des titres déjà valorisés ; ou
     {type: "pension", brut, regime: "base" | "complementaire", taux: cle, net?, imposable?} (net et imposable :
     montants notifiés par la caisse, qui l'emportent sur l'estimation) ;
   - echeance.depend : {cle: valeur retenue lors du calcul} pour un montant calculé ailleurs (impôt établi dans un
     classeur) : l'application ne le refait pas, elle signale qu'il est à recalculer. */
const idHypothese = cle => "hyp-" + cle;
/* Valeurs par période (28/12/2026) : une série {"0": valeur de départ, "2027-01": …, "2027-09": …}. La clé est le mois
   où la valeur entre en vigueur ; elle vaut jusqu'à la suivante. Rien n'impose l'année civile : l'impôt à la source
   change en septembre, l'Agirc-Arrco en novembre, les régimes de base en janvier. Modifier une période ne touche pas
   les précédentes : l'historique reste. « valeur » garde celle du mois en cours pour une version plus ancienne de
   l'application. Une ancienne hypothèse sans série en reçoit une à la lecture. */
const moisDuJour = () => aujourdhui().slice(0, 7);
const cleMois = p => /^\d{4}$/.test(String(p)) ? p + "-12" : String(p).slice(0, 7);   // une année seule se lit en fin d'année
const moisPlus = (p, n) => ajouterMois(p + "-01", n).slice(0, 7);
function serieDe(x){
  if (!x) return {};
  if (x.serie) return x.serie;
  const s = typeof x.valeur === "number" ? {0: x.valeur} : {}, connues = Object.keys(x.annees || {}).map(Number);
  for (const a of connues) s[a + "-01"] = x.annees[a];
  if (connues.length && typeof x.valeur === "number") s[Math.max(...connues) + 1 + "-01"] = x.valeur;
  return s;
}
function valeurSerie(serie, p){
  const m = cleMois(p); let k = null;
  for (const c of Object.keys(serie)) if ((c === "0" || c <= m) && (k === null || k === "0" || (c !== "0" && c > k))) k = c;
  return k !== null && typeof serie[k] === "number" ? serie[k] : null;
}
/* Série avec une valeur posée à partir d'un mois ; null la retire (la précédente reprend alors). */
function poserValeur(serie, p, v){
  const s = Object.assign({}, serie);
  if (v === null) delete s[p]; else s[Object.keys(s).length ? p : 0] = v;
  return s;
}
const nomMois = p => p.slice(5) === "01" ? p.slice(0, 4) : MOIS_COURT[+p.slice(5) - 1] + " " + p.slice(0, 4);
/* « 2027 », « 2027 à 2028 », « sept. 2027 → août 2028 » ; sans fin : « dès sept. 2027 » */
function nomPeriode(debut, suivante){
  if (!suivante) return "dès " + nomMois(debut);
  const fin = moisPlus(suivante, -1);
  if (debut.slice(5) === "01" && fin.slice(5) === "12") return debut.slice(0, 4) === fin.slice(0, 4) ? debut.slice(0, 4) : debut.slice(0, 4) + " à " + fin.slice(0, 4);
  return MOIS_COURT[+debut.slice(5) - 1] + " " + debut.slice(0, 4) + " → " + MOIS_COURT[+fin.slice(5) - 1] + " " + fin.slice(0, 4);
}
const clesSerie = serie => Object.keys(serie).sort((a, b) => a === "0" ? -1 : b === "0" ? 1 : a < b ? -1 : 1);
// Deux décimales, trois si la valeur en a besoin (2,125 %)
const nombreExact = v => v.toLocaleString("fr-FR", {minimumFractionDigits: 2, maximumFractionDigits: 3});
function texteSerie(serie, dire = nombreExact){
  const k = clesSerie(serie);
  if (!k.length || (k.length === 1 && k[0] === "0")) return "";
  return k.map((a, i) => (a === "0" ? "avant " + nomMois(k[1]) : nomPeriode(a, k[i + 1])) + " : " + dire(serie[a])).join(" ; ");
}
const lireHypothese = (cle, p = moisDuJour()) => valeurSerie(serieDe(obtenir("hypotheses", idHypothese(cle))), p);
/* Mois où l'hypothèse change d'habitude : réglé, sinon déduit de son usage (septembre pour l'impôt à la source d'une
   pension, mois du premier versement pour une revalorisation), janvier à défaut. */
function moisHabituel(x){
  if (x.mois) return x.mois;
  const e = vivants("echeances");
  if (e.some(y => y.calcul?.type === "pension" && y.calcul.taux === x.cle)) return 9;
  const des = e.filter(y => y.reval?.cle === x.cle && y.reval.des).map(y => +y.reval.des.slice(5, 7));
  return des.length ? Math.min(...des) : 1;
}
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
function montantCalcule(c, lire = lireHypothese, p = moisDuJour()){
  if (!c) return null;
  const v = lire(c.type === "cession" ? c.prix : c.taux, p);
  if (typeof v !== "number" || !isFinite(v)) return null;
  if (c.type === "cession") return arrondiCent(c.titres * (v - (c.dejaCompte || 0)) / (c.diviseur || 1));
  if (c.type === "pension") return detailPension(c, v).verse;
  return null;
}
/* Mois dont les hypothèses donnent le montant enregistré : celui du versement unique, sinon le mois en cours (ou celui
   du premier versement s'il est à venir). Les autres se calculent versement par versement (montantEcheance). */
const moisDe = e => { const m = (e.debut || "").slice(0, 7) || moisDuJour(); return !e.recurrence || e.recurrence === "unique" || m > moisDuJour() ? m : moisDuJour(); };
function texteCalcul(c, p){
  const h1 = obtenir("hypotheses", idHypothese(c.type === "cession" ? c.prix : c.taux));
  if (!h1) return "Formule sans son hypothèse (« " + (c.prix || c.taux) + " ») : montant laissé tel quel.";
  const v = lireHypothese(h1.cle, p) ?? 0;
  if (c.type === "cession") return nombre(c.titres, c.titres % 1 ? 1 : 0) + " titres" + (c.diviseur > 1 ? " ÷ " + c.diviseur : "") + " × " + nombre(v, 2) + " € (" + h1.libelle + ")"
    + (c.dejaCompte ? " = " + euros(arrondiCent(c.titres * v / (c.diviseur || 1))) + ", déjà dans l'épargne à " + nombre(c.dejaCompte, 2) + " € par titre : seul l'écart est porté ici" : "");
  const d = detailPension(c, v);
  return euros(d.brut) + " bruts → " + euros(d.net) + " nets avant impôt" + (typeof c.net === "number" ? " (notifié)" : "") + " − " + euros(d.impot) + " d'impôt à la source (" + nombre(v, 2) + " % de " + euros(d.imposable) + " imposables)";
}
/* Revalorisation annuelle d'une échéance qui se répète (pension, loyer) : reval = {cle, des}. « des » est la date du
   premier versement revalorisé ; la hausse suivante vient un an plus tard, au taux de son année, et ainsi de suite. Le
   montant enregistré reste celui d'aujourd'hui ; la hausse s'applique versement par versement (montantEcheance). */
function tauxRevalorisation(cle, p, change){
  return valeurSerie(change && change.cle === cle ? change.serie : serieDe(obtenir("hypotheses", idHypothese(cle))), p) || 0;
}
function indiceRevalorisation(e, d, change){
  if (!e.reval || !e.reval.des || !d) return 1;
  let f = 1;
  for (let k = 0, r = e.reval.des; r <= d && k < 60; r = ajouterMois(e.reval.des, 12 * ++k)) f *= 1 + tauxRevalorisation(e.reval.cle, r, change) / 100;
  return f;
}
function texteRevalorisation(e){
  const x = e.reval && obtenir("hypotheses", idHypothese(e.reval.cle));
  return x ? "Revalorisée chaque année à partir du " + dateFr(e.reval.des) + " : " + x.libelle + " (" + nombre(tauxRevalorisation(e.reval.cle, e.reval.des), 2) + " % la première fois)" : "";
}
const hypothesesUtilisees = e => [...(e.reval ? [e.reval.cle] : []), ...(e.calcul ? [e.calcul.prix || e.calcul.taux] : []), ...Object.keys(e.depend || {})];
/* Mois auquel se lit une dépendance : l'impôt payé l'année N porte sur les cessions de l'année N − 1. */
function moisDependance(e, cle){
  const m = (e.debut || "").slice(0, 7) || moisDuJour();
  return e.categorie === "Impôts" && obtenir("hypotheses", idHypothese(cle))?.unite === "€" ? (+m.slice(0, 4) - 1) + "-12" : m;
}
/* Dépendances dont la valeur a changé depuis le calcul fait ailleurs. */
function dependancesPerimees(e, lire = lireHypothese){
  return Object.entries(e.depend || {}).map(([cle, avant]) => ({cle, avant, apres: lire(cle, moisDependance(e, cle))})).filter(x => typeof x.apres === "number" && Math.abs(x.apres - x.avant) > 1e-9);
}
/* Effet d'une valeur posée à partir d'un mois (null : retirée), sans rien enregistrer : montants recalculés, versements
   revalorisés (comparés deux ans plus tard) et montants à refaire ailleurs. */
function effetHypothese(cle, valeur, p = moisDuJour()){
  const change = {cle, serie: poserValeur(serieDe(obtenir("hypotheses", idHypothese(cle))), p, valeur)};
  const lire = (k, a) => k === cle ? valeurSerie(change.serie, a) : lireHypothese(k, a);
  const liees = vivants("echeances").filter(e => e.active !== false && hypothesesUtilisees(e).includes(cle));
  const d = [ajouterMois(aujourdhui(), 24), ajouterMois(p + "-28", 13)].sort()[1];
  return {
    recalculees: liees.filter(e => e.calcul).map(e => {
      const a = e.recurrence && e.recurrence !== "unique" && p > moisDe(e) ? p : moisDe(e);
      return {echeance: e, mois: a, avant: montantCalcule(e.calcul, lireHypothese, a) ?? e.montant, apres: montantCalcule(e.calcul, lire, a)};
    }).filter(x => x.apres !== null && Math.abs(x.apres - x.avant) > 0.004),
    indexees: liees.filter(e => e.reval?.cle === cle).map(e => ({echeance: e, date: d, avant: montantEcheance(e, d), apres: montantEcheance(e, d, change)})),
    aRefaire: liees.filter(e => dependancesPerimees(e, lire).some(x => x.cle === cle))
  };
}
/* Refait tous les montants à formule. Rend le nombre d'échéances modifiées. */
function recalculerEcheances(){
  let n = 0;
  for (const e of vivants("echeances")){
    const m = montantCalcule(e.calcul, lireHypothese, moisDe(e));
    if (m !== null && Math.abs(m - e.montant) > 0.004){ enregistrer("echeances", Object.assign(e, {montant: m})); n++; }
  }
  return n;
}
/* Crée ou modifie une valeur commune. « valeur » s'applique à partir du mois « p » (le mois en cours par défaut) ;
   les périodes d'avant gardent la leur. Le changement est porté au journal. */
function fixerHypothese(cle, champs, p = moisDuJour()){
  const existant = obtenir("hypotheses", idHypothese(cle)), x = existant || {id: idHypothese(cle), cle, libelle: cle, unite: "€"};
  const {valeur, annees, ...reste} = champs, avant = existant ? lireHypothese(cle, p) : null;
  let serie = serieDe(x);
  if (annees) serie = serieDe({valeur: typeof valeur === "number" ? valeur : x.valeur, annees});
  else if (valeur !== undefined) serie = poserValeur(serie, p, valeur);
  delete x.annees;
  Object.assign(x, reste, {serie});
  x.valeur = valeurSerie(serie, moisDuJour());
  enregistrer("hypotheses", x);
  const apres = lireHypothese(cle, p);
  if (apres !== avant || annees) journaliser({genre: "hypothese", cle, libelle: x.libelle, periode: existant ? p : null, unite: x.unite, avant, apres, source: champs.source || ""});
  return recalculerEcheances();
}
/* Le montant vient d'être refait ailleurs : les valeurs actuelles des hypothèses deviennent la référence. */
function noterDependancesAJour(e){
  for (const cle of Object.keys(e.depend || {})){ const v = lireHypothese(cle, moisDependance(e, cle)); if (v !== null) e.depend[cle] = v; }
  return e;
}
/* Relie des échéances existantes à leurs hypothèses (section « lier » d'un plan) : n'en crée aucune, et signale
   celles qu'il ne trouve pas. */
function lierEcheances(liste){
  const r = {reliees: 0, introuvables: [], ecart: 0};
  for (const x of liste || []){
    const e = vivants("echeances").find(y => y.libelle === x.libelle && y.debut === x.debut);
    if (!e){ r.introuvables.push(x.libelle); continue; }
    const avant = etatEcheance(e);
    if (x.calcul) e.calcul = x.calcul;
    if (x.depend) e.depend = x.depend;
    if (x.reval) e.reval = x.reval;
    if (typeof x.aReviser === "boolean") e.aReviser = x.aReviser;
    const m = montantCalcule(e.calcul, lireHypothese, moisDe(e));
    if (m !== null){ r.ecart += m - e.montant; e.montant = m; }
    enregistrer("echeances", e); journaliserEcheance(e, avant, "plan importé"); r.reliees++;
  }
  r.ecart = arrondiCent(r.ecart);
  return r;
}

/* ---------- Réserve d'impôt ----------
   Une partie du prix des cessions n'est qu'en attente : l'impôt dû dessus. Elle se place à court terme, à son propre
   taux. Réserve d'un jour donné : impôts de capital restant à payer par l'épargne, sans dépasser les sommes nouvelles
   présentes ce jour-là (avant la cession, rien n'est réservé). Taux non réglé : celui des sommes nouvelles, et le
   calcul est alors celui d'avant. */
const tauxReserveImpots = (p = moisDuJour()) => valeurSerie(serieTaux("tauxReserveImpots"), p) ?? tauxNouveauxPlacements(p);
function impotsAReserver(depart, fin){
  const r = [];
  for (const e of vivants("echeances")) if (e.active !== false && e.categorie === "Impôts" && !e.projet && estCapital(e) && !payeParCourant(e) && e.montant < 0)
    for (const d of occurrences(e, ajouterJours(depart, 1), e.fin || ajouterMois(fin, 24))) r.push({date: d, montant: -e.montant});
  return r.sort((a, b) => a.date < b.date ? -1 : 1);
}
