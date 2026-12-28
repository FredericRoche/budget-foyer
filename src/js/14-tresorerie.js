/* ================= Trésorerie prévisionnelle (12 mois, au jour le jour) =================
   Compte suivi : le compte de trésorerie (compte courant). Flux projetés :
   - échéances datées (loyer, pensions, impôts, travaux, voiture, cessions…) ;
   - budget courant restant, réparti selon son mode de paiement : prélèvements et
     virements étalés dans le mois ; achats par cartes LCL débités le dernier jour
     ouvré ; achats Amex débités au jour habituel du mois suivant ;
   - encours connus des cartes (achats importés, non encore débités).
   Une ligne de budget liée à une échéance n'est pas comptée deux fois.
   Trois visions séparées : la marche courante (cette simulation), l'épargne (simulerEpargne) et les
   projets. Les flux de capital (cessions de titres, paiements des projets) vont à l'épargne, même s'ils
   transitent par le compte joint ; « tout » les réunit pour retrouver le compte joint réel. */
function jourPrelevementAmex(compteId){
  const vus = vivants("operations").filter(x => (!compteId || x.compte === compteId) && x.montant < 0 && /AMERICAN EXPRESS/i.test(x.libelle))
    .sort((a, b) => a.date < b.date ? 1 : -1).slice(0, 3).map(x => +x.date.slice(8, 10)).sort((a, b) => a - b);
  return LIVRE.parametres.amexJourPrelevement || (vus.length ? vus[Math.floor(vus.length / 2)] : 27);
}
const estCapital = e => !!e.projet || !!e.capital || e.categorie === "Patrimoine";
/* Flux de capital payé par le compte courant (case de l'échéance, ex. avance d'impôt par le PAS) : vrai débit du
   compte, donc compté dans sa trésorerie (courbe, découvert, excédent), mais ni dans l'épargne ni dans le résultat courant. */
const payeParCourant = e => estCapital(e) && !!e.resteCourant && !e.projet;
/* Épargne mobilisable : livrets, assurances-vie, épargne retraite (le PER sert de réserve d'appoint
   quand les revenus ne suffisent pas) et PEA ; réglable compte par compte (Réglages › Comptes).
   Valeurs brutes : la fiscalité latente n'est pas déduite. */
const estMobilisable = c => c.actif !== false && (c.mobilisable ?? ["livret", "assurance_vie", "retraite", "pea"].includes(c.type));

/* Échéance « enveloppe » d'un projet (travaux…) : son montant est un plafond global. Reste à payer =
   enveloppe − paiements déjà faits sur le projet − factures saisies pas encore au relevé (débitées à part, à leur date)
   − autres paiements prévus du projet (jamais négatif). */
function montantEcheance(e, d, change){
  // Pension, loyer… : montant à la date du versement, avec les hypothèses de son année (14b-hypotheses)
  if (d && (e.reval || e.calcul) && e.recurrence && e.recurrence !== "unique"){
    const base = e.calcul ? montantCalcule(e.calcul, lireHypothese, d.slice(0, 7)) ?? e.montant : e.montant;
    return arrondiCent(base * indiceRevalorisation(e, d, change));
  }
  if (!e.enveloppe || !e.projet || !(e.montant < 0)) return e.montant;
  const ech = vivants("echeances").filter(x => x.projet === e.projet && x.active !== false);
  const paye = -somme(operationsDuProjet(e.projet, ech), o => o.montant) + somme(facturesEnAttente(e.projet), j => j.montant || 0);
  const autres = -somme(ech.filter(x => x !== e && x.id !== e.id && !x.enveloppe), x => somme(occurrences(x, ajouterJours(aujourdhui(), 1), "2100-12-31"), () => x.montant));
  return -Math.max(0, -e.montant - paye - Math.max(0, autres));
}
function libelleFacture(j, nom){
  const f = (j.commercant && obtenir("commercants", j.commercant)?.nom) || j.commercantNom || "fournisseur";
  return "Facture " + f + (j.numero ? " n° " + j.numero : "") + (j.datePaiement ? " (payée le " + dateCourte(j.datePaiement) + ", attend le relevé)" : " (à payer)") + " · projet " + nom;
}
function occurrences(e, debut, fin){
  const r = []; const d0 = e.debut || debut;
  if (e.recurrence === "unique" || !e.recurrence){ if (d0 >= debut && d0 <= fin) r.push(d0); return r; }
  const pas = {mensuelle: 1, trimestrielle: 3, semestrielle: 6, annuelle: 12}[e.recurrence] || 1;
  let d = d0;
  while (d < debut) d = ajouterMois(d, pas);
  while (d <= fin && (!e.fin || d <= e.fin)){ r.push(d); d = ajouterMois(d, pas); }
  return r;
}
/* Jour habituel du mois où une dépense passe par le compte : tiré de ses opérations des 12 derniers mois,
   par sous-catégorie (3 au moins, dont les trois quarts à 4 jours près du jour retenu) ; sinon null,
   et la dépense reste étalée sur le mois. Se met à jour à chaque import. */
const distanceJours = (a, b) => { const d = Math.abs(a - b); return Math.min(d, 31 - d); };
function jourDominant(jours){
  if (jours.length < 3) return null;
  let j = null, meilleur = Infinity;
  for (const x of jours){ const s = somme(jours, y => distanceJours(x, y)); if (s < meilleur){ meilleur = s; j = x; } }
  return jours.filter(y => distanceJours(j, y) <= 4).length >= jours.length * 0.75 ? j : null;
}
function joursHabituels(compteId, depart){
  const debut = ajouterJours(depart, -365), par = new Map();
  for (const o of vivants("operations")){
    if (o.compte !== compteId || o.montant >= 0 || o.date <= debut || o.date > depart || !o.categorie || o.categorie === "Transfert") continue;
    const k = cleLigne(o.categorie, o.sousCategorie || "");
    if (!par.has(k)) par.set(k, []);
    par.get(k).push(+o.date.slice(8, 10));
  }
  const r = new Map();
  for (const [k, js] of par){ const j = jourDominant(js); if (j) r.set(k, j); }
  return r;
}
/* Encours d'une carte : achats sans date de débit. Une carte à débit différé est prélevée au plus tard le
   mois suivant : un achat de plus de 62 jours sans date de débit est une donnée incomplète (débit jamais
   rattaché), pas un débit à venir. Il est écarté de la projection et signalé dans l'écran Trésorerie. */
const ANCIENNETE_ENCOURS = 62;
function encoursCarte(c, date){
  const tous = vivants("operations").filter(x => x.compte === c.id && !x.dateDebit && !(x.lien && x.montant > 0) && x.date <= date);
  const limite = ajouterJours(date, -ANCIENNETE_ENCOURS);
  return {recents: tous.filter(x => x.date > limite), anciens: tous.filter(x => x.date <= limite)};
}
/* Encours par carte (22/12/2026) : ce que la banque connaît (achats importés non débités, le chiffre de l'encours affiché
   par la banque à la date de l'export), ce qui est saisi et pas encore au relevé, et la somme des deux.
   dejaReleve : pièces dont le débit est déjà arrivé (piecesDejaAuReleve), à ne pas ajouter. */
function encoursParCarte(dejaReleve){
  const recues = new Map(fraicheurReleves().map(x => [x.compte.id, x.date]));
  return vivants("comptes").filter(c => c.type === "carte" && c.actif !== false).map(c => {
    const ops = encoursCarte(c, aujourdhui()).recents;
    const s = c.carte && c.carte !== "LCL-NV" ? encoursSaisis(j => j.carte === c.carte && !dejaReleve.has(j.id)) : {n: 0, montant: 0};
    const banque = Math.round(-somme(ops, o => o.montant) * 100) / 100, saisi = Math.round(s.montant * 100) / 100;
    return {compte: c, banque, saisi, n: s.n, total: Math.round((banque + saisi) * 100) / 100, depuis: ops.map(o => o.date).sort()[0] || "", recu: recues.get(c.id) || ""};
  }).filter(x => Math.abs(x.banque) > 0.004 || x.n);
}
/* Flux passés du compte suivi, mois par mois, d'après les opérations importées (relevés) : entrées et sorties
   (dont débits des cartes), virements entre comptes à part (net), plus bas et solde de fin. Les soldes partent
   du solde connu à la date d'arrivée et remontent le temps opération par opération : le tableau s'enchaîne
   (fin d'un mois = début du suivant) et retombe sur le solde affiché ailleurs. */
function fluxPasses(compte, nbMois = 12, jusquA = aujourdhui()){
  if (!compte) return [];
  const ops = vivants("operations").filter(o => o.compte === compte.id && o.date <= jusquA);
  const r = [];
  for (let i = nbMois - 1; i >= 0; i--){
    const mois = ajouterMois(debutDeMois(jusquA), -i), fin = finDeMois(mois) < jusquA ? finDeMois(mois) : jusquA;
    const duMois = ops.filter(o => o.date >= mois && o.date <= fin).sort((a, b) => a.date < b.date ? -1 : 1);
    const m = {mois, ops: duMois, debut: null, fin: null, bas: null, entrees: 0, sorties: 0, cartes: 0, transferts: 0, nb: duMois.length};
    for (const o of duMois) for (const p of partsDe(o)){
      if (p.categorie === "Transfert" && p.sousCategorie === "Virement entre comptes") m.transferts += p.montant;
      else if (p.montant > 0) m.entrees += p.montant;
      else { m.sorties -= p.montant; if (p.categorie === "Transfert" && /^(Facture cartes|Paiement Amex)$/.test(p.sousCategorie || "")) m.cartes -= p.montant; }
    }
    r.push(m);
  }
  // Soldes à rebours depuis le solde connu
  let solde = soldeCompte(compte, jusquA);
  for (let i = r.length - 1; i >= 0 && solde !== null; i--){
    const m = r[i]; m.fin = solde;
    m.debut = solde - somme(m.ops, o => o.montant);
    let s = m.debut, bas = m.debut;
    for (let k = 0; k < m.ops.length; k++){ s += m.ops[k].montant; if (k === m.ops.length - 1 || m.ops[k + 1].date !== m.ops[k].date) bas = Math.min(bas, s); }
    m.bas = bas; solde = m.debut;
  }
  const premier = r.findIndex(m => m.nb);
  return (premier < 0 ? [] : r.slice(premier)).map(m => { delete m.ops; return m; });
}
/* Période de projection choisie à l'écran, mémorisée sur l'appareil : les 12 prochains mois (défaut), une année
   civile ou deux dates. La simulation part toujours du solde connu d'aujourd'hui et court jusqu'à la fin de la
   période ; seule la fenêtre choisie est montrée (son solde d'ouverture est donc projeté). */
const CLE_PERIODE = "bf_periode_projection", HORIZON_MAX_ANS = 5;
function periodeProjection(){
  const auj = aujourdhui(); let p = null;
  try { p = JSON.parse(localStorage.getItem(CLE_PERIODE) || "null"); } catch (e) {}
  return normaliserPeriode(p, auj);
}
function normaliserPeriode(p, auj){
  const defaut = {choix: "12", debut: auj, fin: ajouterJours(auj, 365), libelle: "12 prochains mois", court: "12 mois", fenetre: false};
  if (!p || !p.debut || !p.fin || p.fin <= auj || p.debut > p.fin) return defaut;
  const debut = p.debut < auj ? auj : p.debut, fin = p.fin < ajouterMois(auj, 12 * HORIZON_MAX_ANS) ? p.fin : ajouterMois(auj, 12 * HORIZON_MAX_ANS);
  const annee = /^\d{4}$/.test(p.choix || "") ? p.choix : null;
  return {choix: p.choix || "libre", debut, fin, fenetre: debut > auj,
    libelle: annee ? "Année " + annee + (debut > annee + "-01-01" ? " (à partir du " + dateFr(debut) + ")" : "") : "Du " + dateFr(debut) + " au " + dateFr(fin),
    court: annee || "période"};
}
function choisirPeriodeProjection(p){ try { if (p) localStorage.setItem(CLE_PERIODE, JSON.stringify(p)); else localStorage.removeItem(CLE_PERIODE); } catch (e) {} }
/* Ne garde d'une simulation que les jours et les mouvements de la fenêtre ; soldeOuverture = solde projeté la veille. */
function fenetreSimulation(sim, debut){
  if (!sim || !debut || debut <= sim.depart) return sim;
  const jours = sim.jours.filter(j => j.date >= debut);
  return Object.assign({}, sim, {jours, evenements: sim.evenements.filter(e => e.date >= debut), debutFenetre: debut,
    soldeOuverture: jours.length ? jours[0].solde - jours[0].flux : null});
}
function simulerTresorerie(options){
  const o = Object.assign({jours: 365, depart: aujourdhui(), supplements: [], perimetre: "courant"}, options);
  if (o.fin) o.jours = Math.max(1, ecartJours(o.depart, o.fin));
  const compte = obtenir("comptes", LIVRE.parametres.compteTresorerie) || comptesDeType("courant")[0];
  if (!compte) return null;
  const fin = ajouterJours(o.depart, o.jours);
  const soldeDepart = soldeCompte(compte, o.depart);
  const flux = new Map(); const evenements = [];
  const ajouter = (date, montant, libelle, genre, gros, recurrent) => {
    if (date <= o.depart || date > fin) return;
    flux.set(date, (flux.get(date) || 0) + montant);
    if (gros) evenements.push({date, montant, libelle, genre, recurrent: !!recurrent});
  };
  // 1. Échéances
  const lignesLiees = new Set();
  for (const e of vivants("echeances").filter(x => x.active !== false && (!x.compte || x.compte === compte.id))){
    if (e.ligneBudget) lignesLiees.add(e.ligneBudget);
    if (o.perimetre === "courant" && estCapital(e) && !payeParCourant(e)) continue;
    for (const d of occurrences(e, ajouterJours(o.depart, 1), fin)) ajouter(d, montantEcheance(e, d), e.libelle, "echeance", Math.abs(e.montant) >= 1000 || e.recurrence === "unique", e.recurrence && e.recurrence !== "unique");
  }
  // Factures de projet pas encore au relevé : hors marche courante, comme les échéances de projet
  if (o.perimetre !== "courant") for (const nom of nomsProjets()) for (const j of facturesEnAttente(nom))
    ajouter(dateDebitFacture(j, o.depart), -(j.montant || 0), libelleFacture(j, nom), "echeance", true);
  for (const s of o.supplements) ajouter(s.date, s.montant, s.libelle, "simulation", true);
  // Intérêts des livrets de l'année écoulée, virés au compte courant en janvier
  for (let an = +o.depart.slice(0, 4) + 1; an <= +fin.slice(0, 4); an++){
    const interetsLivrets = produitsEpargne(o.depart, an - 1).livrets;
    if (interetsLivrets) ajouter(an + "-01-" + pad2(JOUR_VIREMENT_LIVRETS), interetsLivrets, "Intérêts " + (an - 1) + " des livrets, virés depuis l'épargne", "echeance", true);
  }
  // 2. Encours connus des cartes rattachées à ce compte
  const amexJour = jourPrelevementAmex(compte.id);
  for (const c of vivants("comptes").filter(c => c.type === "carte" && (c.compteDebit === compte.id || !c.compteDebit))){
    const encours = encoursCarte(c, o.depart).recents;
    if (!encours.length) continue;
    const total = somme(encours, x => x.montant);
    const date = c.carte === "AMEX" ? prochainJour(o.depart, amexJour) : dernierJourOuvre(o.depart);
    ajouter(date > o.depart ? date : dernierJourOuvre(ajouterMois(o.depart, 1)), total, "Débit différé " + c.nom + " (encours connu)", "carte", true);
  }
  // 3. Budget courant restant, mois par mois ; la part payée par le compte tombe à son jour habituel quand il est connu
  const budgetsParAnnee = {};
  const habituels = joursHabituels(compte.id, o.depart);
  let mois = debutDeMois(o.depart);
  while (mois <= fin){
    const an = +mois.slice(0, 4), m = +mois.slice(5, 7);
    // Année sans budget : on prolonge le dernier budget connu (signalé dans l'écran de trésorerie).
    const b = budgetsParAnnee[an] !== undefined ? budgetsParAnnee[an] : (budgetsParAnnee[an] = budgetActif(an) || dernierBudgetAvant(an));
    if (b){
      const finMois = finDeMois(mois);
      const realise = mois === debutDeMois(o.depart) ? realiseParLigne(mois, o.depart) : new Map();
      let compteMois = 0, cartesMois = 0, amexMois = 0;
      for (const l of b.lignes){
        if (lignesLiees.has(l.id) || l.nature === "Exceptionnelle") continue;
        const reste = Math.max(0, budgetDuMois(l, m) - (realise.get(cleLigne(l.categorie, l.sousCategorie)) || 0));
        const p = l.paiement || {compte: 1, cartes: 0, amex: 0};
        const partCompte = reste * (p.compte || 0);
        const jour = l.jour || habituels.get(cleLigne(l.categorie, l.sousCategorie));
        const date = jour ? mois.slice(0, 8) + pad2(Math.min(jour, +finMois.slice(8))) : null;
        if (date && date > o.depart && partCompte) ajouter(date, -partCompte, (l.sousCategorie || l.categorie) + " (budget, vers le " + jour + ")", "budget", partCompte >= 1000, true);
        else compteMois += partCompte;
        cartesMois += reste * (p.cartes || 0); amexMois += reste * (p.amex || 0);
      }
      // prélèvements et virements étalés sur les jours restants du mois
      const premierJour = mois === debutDeMois(o.depart) ? ajouterJours(o.depart, 1) : mois;
      const nbJours = ecartJours(premierJour, finMois) + 1;
      if (nbJours > 0) for (let d = premierJour; d <= finMois; d = ajouterJours(d, 1)) ajouter(d, -compteMois / nbJours, "budget courant", "budget", false);
      if (cartesMois) ajouter(dernierJourOuvre(mois), -cartesMois, "Cartes LCL (budget du mois)", "carte", false);
      if (amexMois) ajouter(prochainJour(finMois, amexJour), -amexMois, "Amex (budget du mois)", "carte", false);
    }
    mois = ajouterMois(mois, 1);
  }
  // 4. Cumul jour par jour
  const jours = []; let solde = soldeDepart ?? 0;
  for (let d = ajouterJours(o.depart, 1); d <= fin; d = ajouterJours(d, 1)){
    const f = flux.get(d) || 0; solde += f;
    jours.push({date: d, flux: f, solde});
  }
  return {compte, depart: o.depart, soldeDepart, soldeConnu: soldeDepart !== null, jours, perimetre: o.perimetre, evenements: evenements.sort((a, b) => a.date < b.date ? -1 : 1)};
}
/* Approvisionnements du compte courant par l'épargne : à chaque passage sous le seuil bas de la
   marche courante, le virement qui l'y ramène (arrondi à la centaine supérieure). */
function approvisionnementsCourant(sim){
  const seuil = LIVRE.parametres.seuilBas || 0; let apport = 0; const r = [];
  for (const j of sim?.jours || []){ const manque = seuil - (j.solde + apport); if (manque > 0){ const m = Math.ceil(manque / 100) * 100; r.push({date: j.date, montant: m}); apport += m; } }
  return r;
}
const estVirementDepuisEpargne = (e, compte) => e.categorie === "Transfert" && e.montant > 0 && (!e.compte || e.compte === compte?.id);
/* Trésorerie de l'épargne : épargne mobilisable au départ (ses revenus y restent), plus les cessions de
   titres, moins le financement des projets et les approvisionnements du compte courant, prévus en
   échéance ou rendus nécessaires par la marche courante. */
/* Rendement estimé des placements (% par an, brut) : taux du compte, sinon taux par défaut de son type.
   Les sommes nouvelles (cessions, moins les financements) rapportent le taux des nouveaux placements. */
const RENDEMENT_DEFAUT = {livret: 1.5, assurance_vie: 2, retraite: 2, prevoyance: 2};
/* Taux par période (séries de 14b-hypotheses) ; sans série, l'ancien taux unique vaut pour toutes. tauxMoyen : taux d'une année entière, moyenne de ses mois s'il a changé en route. */
const serieRendement = c => c.serieRendement || (typeof c.rendement === "number" ? {0: c.rendement} : {});
const tauxRendement = (c, p = moisDuJour()) => valeurSerie(serieRendement(c), p) ?? (RENDEMENT_DEFAUT[c.type] || 0);
const serieTaux = cle => LIVRE.parametres.seriesTaux?.[cle] || (typeof LIVRE.parametres[cle] === "number" ? {0: LIVRE.parametres[cle]} : {});
const tauxNouveauxPlacements = (p = moisDuJour()) => valeurSerie(serieTaux("tauxNouveauxPlacements"), p) ?? 2;
function tauxMoyen(lire, an){
  const t = Array.from({length: 12}, (_, i) => lire(an + "-" + pad2(i + 1)));
  return t.every(x => x === t[0]) ? t[0] : somme(t) / 12;
}
/* Produits de l'épargne qui alimentent la marche courante :
   - intérêts des livrets (Livret A, LDDS…) de l'année écoulée, virés au compte courant le 15 janvier ;
   - rendement des assurances-vie, tenu pour disponible (il reste sur le contrat, mais finance le déficit avant le capital). */
const JOUR_VIREMENT_LIVRETS = 15;
function produitsEpargne(date, an = +date.slice(0, 4)){
  const mob = vivants("comptes").filter(estMobilisable);
  const prod = types => somme(mob.filter(c => types.includes(c.type)), c => (soldeCompte(c, date) || 0) * tauxMoyen(p => tauxRendement(c, p), an) / 100);
  return {livrets: Math.round(prod(["livret"])), assurancesVie: Math.round(prod(["assurance_vie", "prevoyance"]))};
}
function simulerEpargne(options){
  const o = Object.assign({jours: 365, depart: aujourdhui(), rendement: true}, options);
  if (o.fin) o.jours = Math.max(1, ecartJours(o.depart, o.fin));
  const fin = ajouterJours(o.depart, o.jours);
  const comptes = vivants("comptes").filter(estMobilisable).map(c => ({compte: c, solde: soldeCompte(c, o.depart) || 0, taux: tauxRendement(c)}));
  const soldeDepart = somme(comptes, x => x.solde);
  const courant = simulerTresorerie({depart: o.depart, jours: o.jours});
  const flux = new Map(), evenements = [];
  const ajouter = (d, m, libelle, genre, echeance) => { flux.set(d, (flux.get(d) || 0) + m); evenements.push({date: d, montant: m, libelle, genre, echeance}); };
  for (const e of vivants("echeances").filter(x => x.active !== false))
    for (const d of occurrences(e, ajouterJours(o.depart, 1), fin)){
      if (payeParCourant(e)) continue;
      if (estCapital(e)) ajouter(d, montantEcheance(e, d), e.libelle + (e.projet ? " (projet " + e.projet + ")" : ""), e.projet ? "projet" : "capital", e);
      else if (courant && estVirementDepuisEpargne(e, courant.compte)) ajouter(d, -e.montant, e.libelle + " (vers " + courant.compte.nom + ")", "courant", e);
    }
  for (const nom of nomsProjets()) for (const j of facturesEnAttente(nom)){
    const d = dateDebitFacture(j, o.depart); if (d <= fin) ajouter(d, -(j.montant || 0), libelleFacture(j, nom), "projet", null);
  }
  if (courant) for (let an = +o.depart.slice(0, 4) + 1; an <= +fin.slice(0, 4); an++){
    const interetsLivrets = produitsEpargne(o.depart, an - 1).livrets;
    const d = an + "-01-" + pad2(JOUR_VIREMENT_LIVRETS); if (interetsLivrets && d > o.depart && d <= fin) ajouter(d, -interetsLivrets, "Intérêts " + (an - 1) + " des livrets, virés vers " + courant.compte.nom, "courant", null);
  }
  const appro = approvisionnementsCourant(courant);
  for (const a of appro) ajouter(a.date, -a.montant, "Approvisionnement du compte courant (déficit de la marche courante)", "courant", null);
  // Rendement estimé, crédité en fin de mois (au prorata pour le premier mois) : comptes au départ à leur taux, sommes nouvelles au taux des nouveaux placements
  // (intérêts au jour le jour, crédités en fin de mois)
  // Les taux sont ceux du mois de chaque jour
  let moisTaux = "", baseJour = 0, tauxNouveau = 0, tauxReserve = 0;
  // Part des sommes nouvelles qui attend l'impôt : à son propre taux (14b-hypotheses)
  const aReserver = impotsAReserver(o.depart, fin);
  let reserve = somme(aReserver, x => x.montant), iReserve = 0;
  const jours = []; let solde = soldeDepart, rendement = 0, couru = 0, couruNouveau = 0;
  for (let d = ajouterJours(o.depart, 1); d <= fin; d = ajouterJours(d, 1)){
    let f = flux.get(d) || 0; solde += f;
    if (o.rendement){
      const m = d.slice(0, 7);
      if (m !== moisTaux){ moisTaux = m; baseJour = somme(comptes, x => x.solde * tauxRendement(x.compte, m) / 100 / 365); tauxNouveau = tauxNouveauxPlacements(m) / 100 / 365; tauxReserve = tauxReserveImpots(m) / 100 / 365; }
      while (iReserve < aReserver.length && aReserver[iReserve].date <= d) reserve -= aReserver[iReserve++].montant;
      const nouvelles = solde - soldeDepart - rendement, enAttente = Math.max(0, Math.min(reserve, nouvelles));
      const n = tauxReserve === tauxNouveau ? nouvelles * tauxNouveau : (nouvelles - enAttente) * tauxNouveau + enAttente * tauxReserve;
      couru += baseJour + n; couruNouveau += n;
      if (d === finDeMois(d) || d === fin){
        const r = Math.round(couru * 100) / 100, rn = Math.round(couruNouveau * 100) / 100; couru = 0; couruNouveau = 0;
        // « nouveau » : part due aux sommes nouvelles (cessions placées, moins les financements et prélèvements)
        if (r){ solde += r; f += r; rendement += r; evenements.push({date: d, montant: r, nouveau: rn, libelle: "Rendement estimé des placements", genre: "rendement"}); }
      }
    }
    jours.push({date: d, flux: f, solde});
  }
  return {titre: "Épargne disponible", depart: o.depart, soldeDepart, comptes, jours, rendement, approvisionnements: appro, evenements: evenements.sort((a, b) => a.date < b.date ? -1 : 1)};
}
function dernierBudgetAvant(an){
  const annees = anneesBudget().filter(a => a < an);
  return annees.length ? budgetActif(annees[annees.length - 1]) : null;
}
function prochainJour(apres, jour){
  let d = apres.slice(0, 8) + pad2(Math.min(jour, +finDeMois(apres).slice(8)));
  if (d <= apres) d = ajouterMois(d.slice(0, 8) + "01", 1).slice(0, 8) + pad2(jour);
  return d;
}
function analyseTresorerie(sim){
  if (!sim || !sim.jours.length) return null;
  const p = LIVRE.parametres;
  const min = sim.jours.reduce((a, j) => j.solde < a.solde ? j : a, sim.jours[0]);
  const premierBas = sim.jours.find(j => j.solde < p.seuilBas);
  const hauts = sim.jours.filter(j => j.solde > p.seuilHaut);
  let virement = 0, avant = null;
  if (premierBas){ virement = Math.ceil((p.seuilBas - min.solde + 5000) / 5000) * 5000; avant = ajouterJours(premierBas.date, -1); }
  // Excédent durable : au-dessus du seuil haut pendant 30 jours consécutifs ou plus. Montant à placer : ce qui peut
  // quitter le compte sans qu'il repasse sous le seuil haut jusqu'à la fin de la période. Arrondi aux 5 000 € inférieurs.
  let serie = 0, excedent = null;
  for (const j of sim.jours){ if (j.solde > p.seuilHaut){ serie++; if (serie >= 30 && !excedent) excedent = {depuis: ajouterJours(j.date, -29), montant: 0}; } else serie = 0; }
  if (excedent){
    const plancher = Math.min(...sim.jours.filter(x => x.date >= excedent.depuis).map(x => x.solde));
    excedent.montant = Math.max(0, Math.floor((plancher - p.seuilHaut) / 5000) * 5000);
    excedent.jusquA = sim.jours[sim.jours.length - 1].date;
  }
  const parMois = new Map();
  for (const j of sim.jours){
    const k = j.date.slice(0, 7);
    if (!parMois.has(k)) parMois.set(k, {mois: k, debut: j.solde - j.flux, entrees: 0, sorties: 0, bas: Infinity, haut: -Infinity, fin: 0});
    const m = parMois.get(k);
    if (j.flux > 0) m.entrees += j.flux; else m.sorties -= j.flux;
    m.bas = Math.min(m.bas, j.solde); m.haut = Math.max(m.haut, j.solde); m.fin = j.solde;
  }
  return {min, premierBas, virement, avant, excedent, auDessus: hauts.length, mois: [...parMois.values()]};
}
