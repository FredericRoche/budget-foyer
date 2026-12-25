/* ================= Budget, réalisé, bilan, résultat =================
   Réalisé : opérations ventilées comptées à leur date d'ACHAT (débit différé ignoré),
   hors transferts et opérations « Hors budget ». Dépense = montant positif. */

function budgetActif(annee){
  const liste = vivants("budgets").filter(b => !b.fige && (!annee || b.annee === annee));
  return liste.find(b => b.actif) || liste[0] || vivants("budgets").find(b => !annee || b.annee === annee) || null;
}
function anneesBudget(){ return [...new Set(vivants("budgets").map(b => b.annee))].sort(); }
/* Poids mensuels d'une ligne : 1/12 par défaut, sinon profil saisi (12 poids). */
function poidsMois(ligne){
  if (Array.isArray(ligne.profil) && ligne.profil.length === 12){ const t = somme(ligne.profil); if (t) return ligne.profil.map(x => x / t); }
  return Array(12).fill(1 / 12);
}
function budgetDuMois(ligne, mois){ return ligne.annuel * poidsMois(ligne)[mois - 1]; }
/* Catégories « sans lieu » (demande du 30/11/2026) : une dépense qui ne dépend pas de la maison (soins, impôts,
   frais bancaires, abonnements, cadeaux) compte en entier dans « Autres », quel que soit le lieu saisi sur
   l'opération ou la répartition de sa ligne de budget. Les colonnes par lieu ne montrent ainsi que ce qui
   coûte à chaque maison. Les données ne changent pas : seule la lecture par lieu en tient compte. Réglage
   « categoriesSansLieu » (Réglages › Catégories et lieux) ; à défaut, la liste ci-dessous. Une entrée vise une
   catégorie entière (« Santé ») ou une seule sous-catégorie (« Impôts › Impôt sur le revenu ») : la taxe foncière
   et la taxe d'habitation dépendent de la maison et gardent leur lieu (remarque de l'auteur, même jour). */
const CATEGORIES_SANS_LIEU_DEFAUT = ["Santé", "Banque", "Abonnements", "Cadeaux", "Impôts › Impôt sur le revenu"];
function categoriesSansLieu(){ const l = typeof LIVRE !== "undefined" && LIVRE?.parametres?.categoriesSansLieu; return Array.isArray(l) ? l : CATEGORIES_SANS_LIEU_DEFAUT; }
const estSansLieu = (c, s) => categoriesSansLieu().some(x => norm(x) === norm(c || "") || norm(x) === norm((c || "") + " › " + (s || "")));
function partLieu(ligne, lieu){
  if (!lieu) return 1;
  if (estSansLieu(ligne.categorie, ligne.sousCategorie)) return lieu === "Autres" ? 1 : 0;
  const r = ligne.repartition; if (!r) return lieu === "Autres" ? 1 : 0;
  return r[lieu] || 0;
}
const cleLigne = (c, s) => norm(c) + "|" + norm(s);

/* Parts d'opérations (ventilations dépliées) dans une période. */
/* Dépense d'un projet (travaux, voiture…) : champ « Projet » renseigné, ou catégorie d'une échéance de projet
   (ou de sa liste « rattache ») avec la nature « Exceptionnelle ». Pour une pièce pas encore au relevé
   (sans nature), la catégorie suffit (parCategorie). Même règle que l'écran Projets. */
function reglesProjets(){
  return vivants("echeances").filter(e => e.projet && e.active !== false)
    .flatMap(e => [...(e.rattache || []), e.categorie ? {categorie: e.categorie, sousCategorie: e.sousCategorie} : null].filter(Boolean));
}
function estDepenseProjet(o, regles, parCategorie){
  if (o.projet) return true;
  const cat = (regles || reglesProjets()).some(r => r.categorie === o.categorie && (!r.sousCategorie || r.sousCategorie === o.sousCategorie));
  return cat && (parCategorie || o.nature === "Exceptionnelle");
}
/* Facture d'un projet : pièce (hors note de frais et saisie à valider) qui porte le nom du projet, ou la catégorie
   (et la sous-catégorie si elle est précisée) d'une échéance du projet ou de sa liste « rattache ». */
function projetDePiece(j){
  if (!j || j.aValider || estNoteFrais(j)) return null;
  if (j.projet) return j.projet;
  for (const e of vivants("echeances").filter(x => x.projet && x.active !== false))
    for (const r of [...(e.rattache || []), e.categorie ? {categorie: e.categorie, sousCategorie: e.sousCategorie} : null].filter(Boolean))
      if (r.categorie === j.categorie && (!r.sousCategorie || r.sousCategorie === j.sousCategorie)) return e.projet;
  return null;
}
function facturesDuProjet(nom){ return vivants("justificatifs").filter(j => j.type !== "engagement" && projetDePiece(j) === nom); }
/* Devis d'un projet (type « engagement ») : à l'étude, puis signé (date de signature) ; un devis signé est un engagement.
   Pour son fournisseur : facturé = factures du projet ; payé = paiements du projet (relevé) et factures payées en attente du relevé.
   Reste sur devis = devis signé − le plus grand des deux (un acompte réglé sur devis, sans facture, vient en déduction). */
function devisDuProjet(nom){ return vivants("justificatifs").filter(j => j.type === "engagement" && projetDePiece(j) === nom); }
const cleFournisseur = j => j.commercant || norm(j.commercantNom || j.raisonSociale || "").toLowerCase();
function suiviDevis(nom){
  const factures = facturesDuProjet(nom);
  const ech = vivants("echeances").filter(e => e.projet === nom && e.active !== false);
  const ops = typeof operationsDuProjet === "function" ? operationsDuProjet(nom, ech) : [];
  const devis = devisDuProjet(nom);
  // Un fournisseur à plusieurs devis : ses paiements et factures s'imputent aux devis signés dans l'ordre des dates.
  // Fournisseurs associés (cotraitants d'une même mission) : leurs flux comptent aussi, à partir de la date du plus ancien devis du groupe.
  const parF = regrouper(devis, cleFournisseur);
  const r = [];
  for (const [cle, ds] of parF){
    const associes = new Set(ds.flatMap(d => d.fournisseursAssocies || []));
    const depuis = ds.reduce((m, d) => !m || d.date < m ? d.date : m, "");
    const cleOp = o => o.commercant || "";
    const memeF = x => (cle && cleFournisseur(x) === cle) || (associes.has(x.commercant) && (x.date || "") >= depuis);
    const opF = o => (o.commercant && devis.some(d => d.commercant === o.commercant && cleFournisseur(d) === cle)) || (associes.has(cleOp(o)) && o.date >= depuis)
      || (o.justificatifs || []).some(id => { const j = obtenir("justificatifs", id); return j && memeF(j); });
    const facture = somme(factures.filter(memeF), f => f.montant || 0);
    const paye = -somme(ops.filter(opF), o => o.montant) + somme(factures.filter(f => memeF(f) && statutFacture(f) === "payee"), f => f.montant || 0);
    let impute = Math.max(facture, paye);
    for (const d of ds.sort((a, b) => (a.dateSignature || "9") < (b.dateSignature || "9") ? -1 : a.date < b.date ? -1 : 1)){
      const part = d.dateSignature ? Math.min(d.montant || 0, impute) : 0; impute -= part;
      r.push({devis: d, signe: !!d.dateSignature, facture: ds.length === 1 ? facture : null, paye: ds.length === 1 ? paye : null, impute: part, reste: d.dateSignature ? Math.max(0, (d.montant || 0) - part) : 0});
    }
  }
  return r;
}
/* Trois états d'une facture : à payer ; payée (virement émis ou chèque remis à la date saisie), en attente du relevé ;
   rapprochée (son paiement est au relevé). Une pièce antérieure au début du contrôle, jamais rapprochée, est close (réglée). */
function statutFacture(j){
  if (j.statut === "rapproche") return "rapprochee";
  if (j.datePaiement) return "payee";
  return pieceClose(j) ? "close" : "a_payer";
}
/* Délai de paiement lu sur la facture (« délai de paiement est de 1 mois », « à 30 jours », « à réception »), en jours ; 30 à défaut. */
function delaiPaiement(j){
  const t = norm(j.texteOCR || "").toLowerCase();
  if (/payable (des|a) (la )?reception|a reception de (la )?facture/.test(t)) return 0;
  const m = t.match(/delai de (?:paiement|reglement)[^.]{0,30}?(\d{1,3}) (jours|mois)/) || t.match(/(?:paiement|reglement|payable) a (\d{1,3}) (jours|mois)/);
  return m ? (m[2] === "mois" ? 30 * +m[1] : +m[1]) : 30;
}
function echeancePaiement(j){ return ajouterJours(j.date || aujourdhui(), delaiPaiement(j)); }
/* Factures de projet pas encore au relevé (à payer ou payées) : débits à venir, déduits de l'enveloppe du projet. */
function facturesEnAttente(nom){ return facturesDuProjet(nom).filter(j => ["a_payer", "payee"].includes(statutFacture(j))); }
/* Date du débit attendu : celle du paiement saisi, sinon l'échéance ; au plus tôt le lendemain du départ d'une simulation. */
function dateDebitFacture(j, depart){ const d = j.datePaiement || echeancePaiement(j); return d > depart ? d : ajouterJours(depart, 1); }

/* Date à laquelle une pièce compte dans les dépenses tant que son débit n'est pas au relevé (23/12/2026) : celle du
   virement ou du prélèvement saisi (« Payée le »), sinon la sienne. Un avis reçu en décembre et prélevé en janvier compte
   en janvier, comme son débit ; un achat par carte n'a pas de « Payée le » et reste à sa date d'achat. */
function dateDepense(j){ return j.datePaiement || j.date || ""; }
/* Virement, prélèvement ou chèque dont la date est encore à venir : saisi, mais pas émis. */
function paiementAVenir(j){ return !!j.datePaiement && j.datePaiement > aujourdhui(); }

/* Dépenses de projets d'une période (montant positif), hors « Hors budget » et revenus. */
function depensesProjets(debut, fin, regles){
  return -somme(partsPeriode(debut, fin, p => !horsResultat(p) && p.nature !== "Revenu" && estDepenseProjet(p, regles)), p => p.montant);
}
/* Avances remboursables : par personne (sous-catégorie), achats faits pour elle moins ses remboursements, depuis
   l'origine. Comptées sur les opérations (ventilées ou non) et sur les pièces saisies pas encore au relevé (leur
   ventilation prévue, sinon leur catégorie), pour que le dû soit connu dès le ticket. */
function avancesARembourser(){
  const m = new Map();
  // Détail ligne à ligne (demande du 21/12/2026) : date, fournisseur, articles, montant, pièce ou opération
  const ajouter = (sous, montant, date, ligne) => {
    const g = m.get(sous) || m.set(sous, {personne: sous, achats: 0, rembourse: 0, du: 0, dernier: "", lignes: []}).get(sous);
    if (montant < 0) g.achats -= montant; else g.rembourse += montant;
    g.du -= montant; if (date > g.dernier) g.dernier = date;
    g.lignes.push(Object.assign({date, montant: Math.round(montant * 100) / 100}, ligne));
  };
  const nomFiche = x => (x.commercant && obtenir("commercants", x.commercant)?.nom) || x.commercantNom || x.libelle || "";
  for (const op of vivants("operations")) for (const p of partsDe(op)) if (p.categorie === CATEGORIE_AVANCES)
    ajouter(p.sousCategorie || "—", p.montant, op.date || "", {fournisseur: nomFiche(op), detail: p.natureExacte || op.natureExacte || "", etat: "opération", total: op.montant});
  for (const j of vivants("justificatifs")){
    if (!pieceOuverte(j) || estNoteFrais(j) || (j.operations || []).length) continue;
    const parts = (j.ventilationPrevue || []).length ? j.ventilationPrevue : [{categorie: j.categorie, sousCategorie: j.sousCategorie, montant: -Math.abs(j.montant || 0)}];
    for (const p of parts) if (p.categorie === CATEGORIE_AVANCES) ajouter(p.sousCategorie || "—", -Math.abs(p.montant || 0), j.date || "",
      {fournisseur: nomFiche(j), detail: p.natureExacte || j.natureExacte || "", etat: "pièce, attend le relevé", total: -Math.abs(j.montant || 0)});
  }
  return [...m.values()].map(g => Object.assign(g, {lignes: g.lignes.sort((a, b) => a.date < b.date ? 1 : -1), achats: Math.round(g.achats * 100) / 100, rembourse: Math.round(g.rembourse * 100) / 100, du: Math.round(g.du * 100) / 100}))
    .filter(g => g.achats || g.rembourse).sort((a, b) => b.du - a.du);
}
function partsPeriode(debut, fin, filtre){
  const r = [];
  for (const op of vivants("operations")){
    if (op.date < debut || op.date > fin) continue;
    for (const p of partsDe(op)) if (!filtre || filtre(p)) r.push(p);
  }
  return r;
}
/* Réalisé par ligne de budget (clé catégorie|sous-catégorie) et par lieu. Une opération qui porte un lieu précis
   le garde ; une opération sans lieu précis (vide ou « Autres ») est répartie comme sa ligne de budget
   (assurance habitation 50/50, etc.), ou reste dans « Autres » si la ligne n'est pas répartie. */
function realiseParLigne(debut, fin, lieu, budget){
  const m = new Map();
  const reps = new Map(); for (const l of budget?.lignes || []) if (l.repartition) reps.set(cleLigne(l.categorie, l.sousCategorie), l.repartition);
  for (const p of partsPeriode(debut, fin, p => !horsResultat(p) && p.nature !== "Revenu")){
    const k = cleLigne(p.categorie, p.sousCategorie);
    let part = 1;
    if (lieu && estSansLieu(p.categorie, p.sousCategorie)) part = lieu === "Autres" ? 1 : 0;
    else if (lieu){
      const pl = p.lieu || "Autres";
      if (pl !== "Autres") part = pl === lieu ? 1 : 0;
      else { const r = reps.get(k); part = r ? (r[lieu] || 0) : (lieu === "Autres" ? 1 : 0); }
    }
    if (part) m.set(k, (m.get(k) || 0) - p.montant * part);
  }
  return m;
}
/* Place d'une ligne dans la synthèse par site : « logement », « site » (autre coût propre au site : stationnement…)
   ou « foyer » (dépense qui suit le foyer partout, hors synthèse). Choix fait sur la ligne de budget ; à défaut,
   l'ancienne case « Coût du logement », sinon la catégorie (Logement → logement, le reste → foyer). */
const TYPES_SITE = [["logement", "Coût du logement"], ["site", "Autre coût propre au site"], ["foyer", "Dépense du foyer, hors synthèse"]];
function typeSiteLigne(ligne, categorie){
  if (ligne && TYPES_SITE.some(([k]) => k === ligne.site)) return ligne.site;
  if (ligne && ligne.logement !== undefined && ligne.logement !== null) return ligne.logement ? "logement" : "foyer";
  return norm(categorie || ligne?.categorie || "") === "logement" ? "logement" : "foyer";
}
function typeSite(l){ return typeSiteLigne(l.ligne, l.categorie); }
function estLogement(l){ return typeSite(l) === "logement"; }
/* Tableau budget/réalisé du mois (ou d'une période de mois) pour un lieu. */
function tableauBudget(budget, annee, moisDebut, moisFin, lieu){
  // Un budget peut ne couvrir qu'une partie de l'année (« debut ») : le réalisé est alors compté à partir de cette date.
  const borne = d => (budget?.debut && budget.debut > d) ? budget.debut : d;
  const debut = borne(`${annee}-${pad2(moisDebut)}-01`), fin = finDeMois(`${annee}-${pad2(moisFin)}-01`);
  const realise = debut <= fin ? realiseParLigne(debut, fin, lieu, budget) : new Map();
  const realiseAnnee = realiseParLigne(borne(`${annee}-01-01`), fin, lieu, budget);
  const lignes = [];
  const vues = new Map();
  for (const l of budget?.lignes || []){
    const k = cleLigne(l.categorie, l.sousCategorie);
    const part = partLieu(l, lieu);
    let b = 0; for (let mo = moisDebut; mo <= moisFin; mo++) b += budgetDuMois(l, mo) * part;
    const deja = vues.get(k);
    if (deja){ deja.budget += b; deja.annuel += l.annuel * part; deja.lignesFusionnees = (deja.lignesFusionnees || 1) + 1; continue; }
    const x = {ligne: l, nature: l.nature, categorie: l.categorie, sousCategorie: l.sousCategorie, budget: b, realise: realise.get(k) || 0,
      cumul: realiseAnnee.get(k) || 0, annuel: l.annuel * part};
    vues.set(k, x); lignes.push(x);
  }
  // Dépenses sans ligne de budget
  for (const [k, v] of realise){
    if (vues.has(k) || Math.abs(v) < 0.005) continue;
    const [c, s] = k.split("|");
    const ex = partsPeriode(debut, fin, p => cleLigne(p.categorie, p.sousCategorie) === k)[0];
    lignes.push({ligne: null, nature: ex?.nature || "Courante", categorie: ex?.categorie || c, sousCategorie: ex?.sousCategorie || s, budget: 0, realise: v, cumul: realiseAnnee.get(k) || v, annuel: 0, horsBudget: true});
  }
  return lignes;
}
function ordreNatures(){ return LIVRE.parametres.natures.filter(n => !NATURES_HORS_RESULTAT.includes(n) && n !== "Revenu"); }

/* ---------- Bilan ---------- */
/* Solde d'un compte bancaire à une date : dernier solde relevé connu (≤ date) + opérations postérieures. */
function soldeCompte(compte, date){
  if (compte.type === "carte"){
    // Encours : achats non encore débités à cette date (dette)
    return somme(vivants("operations").filter(o => o.compte === compte.id && o.date <= date && (!o.dateDebit || o.dateDebit > date) && !(o.lien && o.montant > 0)), o => o.montant);
  }
  if (["courant", "especes"].includes(compte.type)){
    const ref = soldeDeReference(compte, date);
    if (!ref){
      if (compte.type === "especes") return somme(vivants("operations").filter(o => o.compte === compte.id && o.date <= date && o.montant > 0), o => o.montant)
        + somme(vivants("operations").filter(o => o.compte === compte.id && o.date <= date && o.montant < 0), o => o.montant);
      return null;
    }
    // Après le dernier relevé : opérations du compte (hors lignes carte, comptées sur les comptes carte) jusqu'à la date
    // Un solde de début de période (« debut ») précède les opérations de son jour : elles s'y ajoutent
    const apres = vivants("operations").filter(o => o.compte === compte.id && (o.date > ref.date || (ref.debut && o.date === ref.date)) && o.date <= date);
    return ref.solde + somme(apres, o => o.montant);
  }
  const v = derniereValorisation(compte.id, date);
  return v ? v.valeur : null;
}
/* Solde enregistré (relevé ou export) sur lequel repose le solde d'un compte courant à une date ; une opération
   l'a déjà dans ses chiffres si elle est datée d'avant (ou du jour même, sauf pour un solde de début de période). */
function soldeDeReference(compte, date){
  return vivants("soldes").filter(s => s.compte === compte.id && s.date <= date).sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : (a.debut ? 1 : -1))[0] || null;
}
function comprisDansSolde(ref, d){
  return !!ref && (d < ref.date || (d === ref.date && !ref.debut));
}
function derniereValorisation(compteId, date){
  return vivants("valorisations").filter(v => v.compte === compteId && v.date <= date).sort((a, b) => a.date < b.date ? 1 : -1)[0] || null;
}
function sourceSolde(compte, date){
  if (compte.type === "carte") return "achats non débités";
  if (compte.type === "especes") return "solde théorique";
  if (["courant", "especes"].includes(compte.type)){
    const s = vivants("soldes").filter(x => x.compte === compte.id && x.date <= date).sort((a, b) => a.date < b.date ? 1 : -1)[0];
    return s ? "relevé du " + dateFr(s.date) + (s.date < date ? " + opérations" : "") : "aucun relevé";
  }
  const v = derniereValorisation(compte.id, date);
  return v ? (v.source ? "relevé" : "saisie") + " du " + dateFr(v.date) : "aucune valorisation";
}
function bilan(date){
  const rubriques = [];
  let total = 0;
  for (const [titre, types] of RUBRIQUES_BILAN){
    const lignes = [];
    for (const c of vivants("comptes").filter(c => types.includes(c.type) && c.actif !== false)){
      const v = soldeCompte(c, date);
      if (v === null && c.type !== "carte") { lignes.push({compte: c, valeur: null, source: sourceSolde(c, date)}); continue; }
      const val = c.type === "dette" ? -Math.abs(v || 0) : (v || 0);
      if (c.type === "carte" && Math.abs(val) < 0.005) continue;
      lignes.push({compte: c, valeur: val, source: sourceSolde(c, date)}); total += val;
    }
    if (lignes.length) rubriques.push({titre, lignes});
  }
  return {date, rubriques, total};
}

/* Variation du patrimoine net à périmètre comparable : seuls les postes valorisés aux deux dates. */
function variationComparable(b1, b0){
  const v0 = new Map(); for (const r of b0.rubriques) for (const l of r.lignes) if (l.valeur !== null) v0.set(l.compte.id, l.valeur);
  let d = 0, exclus = 0;
  for (const r of b1.rubriques) for (const l of r.lignes){
    if (l.valeur === null) continue;
    if (v0.has(l.compte.id)) d += l.valeur - v0.get(l.compte.id);
    else if (l.compte.type === "carte") d += l.valeur;
    else exclus++;
  }
  return {variation: d, exclus};
}

/* ---------- Compte de résultat ---------- */
function resultat(debut, fin){
  const parNature = new Map(); const memo = {epargne: 0, cessions: 0};
  for (const p of partsPeriode(debut, fin)){
    if (p.categorie === "Épargne") { memo.epargne += -p.montant; continue; }
    if (p.categorie === "Patrimoine") { memo.cessions += p.montant; continue; }
    if (horsResultat(p)) continue;
    const n = p.nature === "Revenu" || p.montant > 0 && p.categorie === "Revenus" ? "Revenu" : p.nature || "Courante";
    if (!parNature.has(n)) parNature.set(n, new Map());
    const m = parNature.get(n); const k = n === "Revenu" ? p.sousCategorie || p.categorie : p.categorie;
    m.set(k, (m.get(k) || 0) + p.montant);
  }
  return {parNature, memo, total: somme([...parNature.values()].flatMap(m => [...m.values()]))};
}
/* Variation de valeur des placements non expliquée par les versements (plus-values latentes). */
function plusValuesLatentes(debut, fin){
  /* Variation de valeur des placements valorisés aux deux dates, moins les versements d'épargne de la période, plus
     les cessions (conversion d'actif) : le titre cédé quitte les placements et le prix entre sur un compte sans
     passer par le résultat ; sans cette reprise, chaque cession créait un faux écart de son montant au contrôle. */
  let variation = 0;
  for (const c of vivants("comptes").filter(c => ["livret", "assurance_vie", "retraite", "prevoyance", "pea", "titres", "immobilier"].includes(c.type))){
    const v0 = derniereValorisation(c.id, ajouterJours(debut, -1)), v1 = derniereValorisation(c.id, fin);
    if (v0 && v1) variation += v1.valeur - v0.valeur;
  }
  const versements = somme(partsPeriode(debut, fin, p => p.categorie === "Épargne"), p => -p.montant);
  const cessions = somme(partsPeriode(debut, fin, p => p.categorie === "Patrimoine"), p => p.montant);
  return variation - versements + cessions;
}
