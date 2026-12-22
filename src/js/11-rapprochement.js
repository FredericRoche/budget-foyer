/* ================= Justificatifs et rapprochement =================
   Un justificatif (ticket de caisse, facture, facturette CB) est rapproché de
   l'opération bancaire de même montant, dans une fenêtre de dates qui dépend de
   son type. Un cas sans ambiguïté qui ne change ni le fournisseur ni la catégorie de l'opération est rapproché
   d'office (réversible) ; s'il les changerait, il est seulement proposé en tête, à confirmer d'un clic ; les autres
   attendent dans « À traiter ». Facture et facturette d'un même achat se
   rattachent à la même opération sans double compte. Plusieurs tickets réglés en
   un seul paiement forment un « achat groupé » et ventilent l'opération.
   Une note de frais est une créance : elle se rapproche du virement reçu (crédit de
   même montant), pas d'un débit, et n'entre ni dans les dépenses en attente ni dans
   les en-cours de cartes. */

const TYPES_JUSTIF = {ticket: "Ticket de caisse", facture: "Facture", devis: "Devis, acompte", engagement: "Devis (engagement, pas un paiement)", facturette: "Facturette CB", notefrais: "Note de frais (à rembourser)", autre: "Autre"};
const estNoteFrais = j => j && j.type === "notefrais";
/* Note de frais : remboursement attendu de quelques jours avant (date de la dernière dépense) à 120 jours après. */
const FENETRE_NOTE_FRAIS = [7, 120];

function fenetre(j){
  const p = LIVRE.parametres;
  if (estNoteFrais(j)) return FENETRE_NOTE_FRAIS;
  // Ticket ou facturette : le paiement ne précède jamais la pièce, rien n'est cherché avant sa date (05/12/2026 : un
  // pain du jour se voyait proposer celui, même montant, même boulangerie, d'une semaine plus tôt)
  return j.type === "facture" || j.type === "devis" ? [p.tolFactureAvant, p.tolFactureApres] : [0, p.tolTicketApres];
}
function compteCompatible(j, compte){
  if (!j.carte) return true;
  // Note de frais : seul un compte de réception désigné (« Virement · compte ») restreint la recherche
  if (estNoteFrais(j)) return !j.carte.startsWith("CPT:") || compte.id === j.carte.slice(4);
  if (j.carte === "ESPECES") return compte.type === "especes";
  if (j.carte.startsWith("CPT:") || j.carte.startsWith("CHQ:")) return compte.id === j.carte.slice(4);
  if (j.carte === "AMEX") return compte.carte === "AMEX";
  if (/^X\d+/.test(j.carte)) return compte.carte === j.carte || compte.carte === "LCL-NV";
  return true;
}
function correspondCarte4(j, compte){
  return j.carte4 && compte.carte && /^X\d+/.test(compte.carte) && j.carte4.endsWith(compte.carte.slice(1));
}
function montantJustif(js){ return somme(js, j => versCentimes(j.montant)); }

/* Candidats pour un justificatif ou un groupe de justificatifs (même paiement). */
/* Les 4 derniers chiffres lus sur une facturette désignent la carte, s'ils correspondent à une carte connue. */
function carteDesChiffres(carte4){
  const d = String(carte4 || "").replace(/\D/g, "").slice(-4);
  if (!d) return "";
  const c = vivants("comptes").find(x => x.type === "carte" && (x.chiffres || []).includes(d))
    || vivants("comptes").find(x => x.type === "carte" && /^X\d+/.test(x.carte || "") && d.endsWith(x.carte.slice(1)));
  return c ? c.carte : "";
}
/* Les 4 derniers chiffres d'une facturette validée avec une carte sont retenus pour cette carte. */
function apprendreChiffresCarte(carte4, carte){
  const d = String(carte4 || "").replace(/\D/g, "").slice(-4);
  const c = d.length === 4 && carte ? vivants("comptes").find(x => x.type === "carte" && x.carte === carte) : null;
  if (!c || (c.chiffres || []).includes(d)) return false;
  c.chiffres = [...(c.chiffres || []), d]; enregistrer("comptes", c); return true;
}
function candidats(js){
  const j = Object.assign({}, js[0]); const cents = montantJustif(js);
  if (!j.carte && j.carte4) j.carte = carteDesChiffres(j.carte4);
  // Facture marquée payée : on cherche le débit autour de la date du paiement (−2 / +10 jours), pas de la facture
  const ref = j.datePaiement || j.date;
  const [avant, apres] = j.datePaiement ? [2, 10] : js.parDatePhoto ? [7, 3] : fenetre(j);
  const nomJ = js.map(x => [x.commercantNom, x.raisonSociale].filter(Boolean).join(" ")).join(" ");
  const credit = estNoteFrais(j);   // remboursement attendu : on cherche un crédit
  const r = [];
  for (const op of vivants("operations")){
    if ((credit ? op.montant <= 0 : op.montant >= 0) || Math.abs(versCentimes(op.montant)) !== cents) continue;
    const dj = ecartJours(ref, op.date);
    if (dj < -avant || dj > apres) continue;
    const compte = obtenir("comptes", op.compte); if (!compte || !compteCompatible(j, compte)) continue;
    // Numéro de chèque exigé quand l'opération en porte un ; un chèque importé sans son numéro (avant le 05/11/2026) se rapproche au montant
    const numerosOp = String(op.libelle + " " + (op.detail || "") + " " + (op.cheque || "")).replace(/\D/g, " ").split(" ").filter(n => n.length >= 5);
    if (j.cheque && (numerosOp.length || !/^cheque/i.test(norm(op.type || ""))) && !numerosOp.some(n => n === j.cheque || n.endsWith(j.cheque))) continue;
    const dejaTypes = (op.justificatifs || []).map(id => obtenir("justificatifs", id)).filter(x => x && !js.includes(x)).map(x => x.type);
    if (js.some(x => dejaTypes.includes(x.type))) continue;
    const cOp = op.commercant ? obtenir("commercants", op.commercant) : null;
    const sim = Math.max(similarite(nomJ, op.libelle), cOp ? similarite(nomJ, cOp.nom + " " + (cOp.alias || []).join(" ")) : 0,
      js.some(x => x.commercant && x.commercant === op.commercant) ? 1 : 0);
    // Facture ou devis prélevé après son émission (04/12/2026) : un prélèvement à 10 jours, montant exact, même
    // fournisseur, candidat unique, ne valait que 50 % (6 points par jour, barème des tickets). Après l'émission,
    // 5 jours sans pénalité puis 2 points par jour ; sans nom proche, au-delà de 5 jours, jamais sûr (59 au plus).
    const facture = !j.datePaiement && !credit && (j.type === "facture" || j.type === "devis") && dj > 0;
    let score = 100 - (facture ? 2 * Math.max(0, dj - 5) : 6 * Math.abs(dj)) - (dj < 0 ? 4 : 0) + Math.round(25 * sim) - 15;
    if (facture && sim < 0.4 && dj > 5) score = Math.min(score, 59);
    if (correspondCarte4(j, compte)) score += 15;
    if (dejaTypes.length) score += 5;     // l'autre pièce du même achat est déjà là
    r.push({op, score: Math.max(0, Math.min(100, score)), ecart: dj, sim});
  }
  // Date mal lue sur un ticket photographié (constat du 30/11/2026 : erreurs fréquentes de lecture sur le téléphone,
  // « 05/02 » pour « 25/11 ») : rien autour de la date lue, mais une photo prise loin de cette date. On cherche alors
  // autour de la date de la photo (l'achat la précède de peu). Ces candidats ne sont jamais « sûrs » : score plafonné,
  // proposés à confirmer ; au rapprochement, la date de la pièce est corrigée (lier).
  if (!r.length && !js.parDatePhoto && j.photoLe && !j.datePaiement && alerteDateLue(j.date, j.photoLe) && Math.abs(ecartJours(j.date, j.photoLe)) > 3)
    return candidats(Object.assign(js.map(x => Object.assign({}, x, {date: x.photoLe || x.date})), {parDatePhoto: true}))
      .map(c => Object.assign(c, {score: Math.min(c.score, 55), parDatePhoto: true, dateLue: j.date}));
  return r.sort((a, b) => b.score - a.score);
}
/* Combinaisons de 2 ou 3 justificatifs du même jour et de la même carte dont la somme égale une opération. */
function achatsGroupes(libres){
  const r = [];
  const parJour = regrouper(libres.filter(j => j.type !== "facture" && !estNoteFrais(j)), j => j.date + "|" + (j.carte || ""));
  for (const liste of parJour.values()){
    if (liste.length < 2) continue;
    const combos = [];
    for (let a = 0; a < liste.length; a++) for (let b = a + 1; b < liste.length; b++){
      combos.push([liste[a], liste[b]]);
      for (let c = b + 1; c < liste.length; c++) combos.push([liste[a], liste[b], liste[c]]);
    }
    for (const js of combos){ const c = candidats(js); if (c.length) r.push({justifs: js, candidats: c}); }
  }
  return r;
}

/* Ventilation du ticket gardée malgré un écart accepté avec le débit (22/12/2026 : elle était perdue). Débit rond, de moins
   d'un euro au-dessus du ticket : l'écart est l'arrondi solidaire, en don. Sinon il va à la part la plus forte, si elle
   garde son sens. Rend null si la ventilation ne correspond pas au montant de la pièce. */
const estArrondiSolidaire = (debit, ticket) => { const d = versCentimes(debit), e = d - versCentimes(ticket); return d % 100 === 0 && e > 0 && e < 100; };
function ventilationAvecEcart(vp, op, j){
  const cents = somme(vp, x => versCentimes(x.montant)), ecart = versCentimes(op.montant) - cents;
  if (cents !== -versCentimes(j.montant) || !ecart) return null;
  const parts = vp.map(x => Object.assign({}, x, {lieu: x.lieu || op.lieu || ""}));
  if (estArrondiSolidaire(-op.montant, j.montant)) parts.push({montant: ecart / 100, categorie: "Dons", sousCategorie: sousCategorieDuLivre("Dons", "Arrondi solidaire"),
    nature: natureParDefaut("Dons"), lieu: op.lieu || "", natureExacte: "Arrondi solidaire"});
  else {
    const p = parts.reduce((m, x) => x.montant < m.montant ? x : m, parts[0]), n = versCentimes(p.montant) + ecart;
    if (n >= 0) return null;
    p.montant = n / 100;
  }
  return parts;
}
function lier(js, op, auto){
  // Date lue fausse (photo prise près du débit, date lue loin des deux) : la pièce prend la date de l'opération
  for (const j of js) if (j.photoLe && alerteDateLue(j.date, j.photoLe) && Math.abs(ecartJours(j.photoLe, op.date)) <= 7 && Math.abs(ecartJours(j.date, op.date)) > 7)
    Object.assign(j, {dateLue: j.date, date: op.date});
  op.justificatifs = [...new Set([...(op.justificatifs || []), ...js.map(j => j.id)])];
  const j0 = js[0];
  // Ventilation préparée sur la pièce à la reprise du ticket (12b) : reportée sur l'opération, si elle n'en a pas et
  // si les montants concordent
  const vp = js.length === 1 && j0.ventilationPrevue;
  if (vp && !(op.ventilation || []).length && Math.abs(somme(vp, x => x.montant) - op.montant) < 0.005)
    op.ventilation = vp.map(x => Object.assign({}, x, {lieu: x.lieu || op.lieu || ""}));
  else if (vp && !(op.ventilation || []).length && j0.ecartMontant) op.ventilation = ventilationAvecEcart(vp, op, j0) || op.ventilation;
  if (js.length > 1){
    op.ventilation = js.map(j => ({montant: -Math.abs(j.montant), natureExacte: j.natureExacte || "", categorie: j.categorie || op.categorie,
      sousCategorie: j.sousCategorie || op.sousCategorie, lieu: j.lieu || op.lieu, justificatif: j.id, commercantNom: j.commercantNom || ""}));
    op.natureExacte = js.map(j => j.natureExacte).filter(Boolean).join(" ; ");
  } else if (j0.natureExacte && !op.natureExacte) op.natureExacte = j0.natureExacte;
  if (js.length === 1 && j0.commercant && op.commercant !== j0.commercant){
    // Le libellé bancaire devient un alias du commerçant du ticket, si sa fiche n'avait encore rien appris.
    const d = op.commercant ? obtenir("commercants", op.commercant) : null;
    const c = obtenir("commercants", j0.commercant);
    if (c && d && !d.fixe && !Object.keys(d.stats || {}).length) fusionnerCommercants(c, d);
    if (c) op.commercant = c.id;
  }
  if (j0.categorie && js.every(j => j.categorie === j0.categorie) && j0.categorie !== "À préciser"){
    const corrige = op.categorie !== j0.categorie || (j0.sousCategorie && op.sousCategorie !== j0.sousCategorie);
    // D'office : le classement remplacé est gardé, « Défaire » le rend
    if (auto && corrige) op.classementAvant = {piece: j0.id, categorie: op.categorie, sousCategorie: op.sousCategorie, nature: op.nature, lieu: op.lieu || "", statut: op.statut, verrou: !!op.verrou};
    // Catégorie changée : la nature suit la nouvelle catégorie (un virement « Revenu » devenu Transfert passe hors budget)
    Object.assign(op, {categorie: j0.categorie, sousCategorie: j0.sousCategorie || op.sousCategorie, nature: j0.nature || (op.categorie === j0.categorie && op.nature) || natureParDefaut(j0.categorie)});
    if (j0.lieu) op.lieu = j0.lieu;
    // Fournisseur encore sans catégorie : il prend celle de la pièce ; déjà classé : un achat ponctuel n'y change rien
    const sansHabitude = !(op.commercant && obtenir("commercants", op.commercant)?.categorie);
    validerClassement(op, corrige && !auto && sansHabitude, !sansHabitude);
  } else enregistrer("operations", op);
  for (const j of js) enregistrer("justificatifs", Object.assign(j, {operations: [op.id], statut: "rapproche", auto: !!auto, rapprocheLe: new Date().toISOString(), propositions: null}));
}
function delier(j){
  for (const id of j.operations || []){
    const op = obtenir("operations", id); if (!op) continue;
    // Opération en espèces née de cette pièce : elle disparaît avec le rapprochement (sinon double compte)
    if (op.empreinte === "especes|" + j.id){ supprimer("operations", op.id); continue; }
    op.justificatifs = (op.justificatifs || []).filter(x => x !== j.id);
    if (op.ventilation) op.ventilation = op.ventilation.filter(v => v.justificatif !== j.id);
    if (op.ventilation && op.ventilation.length < 2) delete op.ventilation;
    // Classement remplacé d'office par la pièce : rendu, sauf si l'opération a été reclassée depuis
    const av = op.classementAvant;
    if (av && av.piece === j.id){
      if (op.categorie === j.categorie && (!j.sousCategorie || op.sousCategorie === j.sousCategorie))
        Object.assign(op, {categorie: av.categorie, sousCategorie: av.sousCategorie, nature: av.nature, lieu: av.lieu, statut: av.statut, verrou: av.verrou});
      delete op.classementAvant;
    }
    enregistrer("operations", op);
  }
  enregistrer("justificatifs", Object.assign(j, {operations: [], statut: "a_rapprocher", auto: false, rapprocheLe: null, refuse: true}));
}

/* Le rapprochement modifierait-il l'opération ? Ventilation (plusieurs pièces), fournisseur établi différent,
   catégorie établie différente : oui. Compléter n'est pas modifier (précision de Frédéric, 05/11/2026) :
   - une opération pas encore classée (« À préciser ») ou seulement devinée (« proposé ») prend la catégorie
     saisie sur la pièce ;
   - une fiche née de l'import du libellé bancaire, qui n'a encore rien appris (ni classement validé, ni
     verrou), cède la place au fournisseur de la pièce (le libellé devient son alias, comme sur confirmation). */
const ficheProvisoire = id => { const d = id ? obtenir("commercants", id) : null; return !!d && !d.fixe && !Object.keys(d.stats || {}).length; };
/* La pièce validée prime sur un classement deviné (décision de Frédéric, 22/12/2026) : l'application traitait le
   classement qu'elle déduit de l'historique du fournisseur comme s'il venait de lui, et un ticket exact attendait son
   accord pour une simple sous-catégorie. Désormais, même fournisseur, moyen de paiement connu et débit unique :
   la catégorie de la pièce est prise d'office. L'accord reste demandé si l'opération a été validée (verrou), classée par
   une règle ou un avis d'impôt, ventilée, ou si c'est un transfert ou un revenu.
   Renvoie le motif qui retient le rapprochement, en clair, ou "" si rien ne le retient. unique : un seul débit convient. */
function motifAccord(js, op, unique){
  if (js.length > 1) return "un seul paiement à répartir entre " + js.length + " pièces";
  const j = js[0], nomC = id => obtenir("commercants", id)?.nom || "—", cat = x => [x.categorie, x.sousCategorie].filter(Boolean).join(" › ");
  if (j.commercant && op.commercant && j.commercant !== op.commercant && !ficheProvisoire(op.commercant))
    return "fournisseur différent : l'opération porte « " + nomC(op.commercant) + " », la pièce « " + nomC(j.commercant) + " »";
  const classeeOp = op.verrou || (op.categorie && op.categorie !== "À préciser" && !["propose", "a_preciser"].includes(op.statut));
  if (!classeeOp || !j.categorie || j.categorie === "À préciser" || (j.categorie === op.categorie && (!j.sousCategorie || j.sousCategorie === op.sousCategorie))) return "";
  const pourquoi = op.verrou ? "classement déjà validé"
    : op.origine === "regle" ? "classée par une de vos règles"
    : op.avisImpot ? "classée d'après un avis d'impôt"
    : (op.ventilation || []).length ? "opération ventilée"
    : ["Transfert", "Revenus"].includes(op.categorie) ? "transfert ou revenu"
    : !j.commercant || j.commercant !== op.commercant ? "fournisseur à confirmer"
    : !j.carte && !j.carte4 ? "moyen de paiement non précisé sur la pièce"
    : !unique ? "plusieurs débits possibles" : "";
  return pourquoi ? "catégorie différente : l'opération est en « " + cat(op) + " », la pièce en « " + cat(j) + " » (" + pourquoi + ")" : "";
}
const rapprochementModifie = (js, op, unique) => !!motifAccord(js, op, unique);
/* Un candidat est sûr s'il est seul et assez proche, ou nettement en tête. */
const candidatSur = c => (c.length === 1 && c[0].score >= 60) || (c.length > 1 && c[0].score >= 85 && c[1].score < c[0].score - 25);
/* Ce qui retient le rapprochement d'office avec le premier candidat (affiché sous l'opération candidate). */
function motifAttente(js, c){
  if (!c.length) return "";
  if (js.some(j => j.aValider)) return "saisie à valider d'abord";
  if (js.some(j => j.refuse)) return "rapprochement déjà défait une fois : jamais refait d'office";
  if (c[0].parDatePhoto) return "date de la pièce sans doute mal lue";
  if (js.length > 1 ? !(c.length === 1 && c[0].score >= 60) : !candidatSur(c)) return c.length > 1 ? "plusieurs débits possibles" : "date ou nom trop éloignés pour être sûr";
  return motifAccord(js, c[0].op, c.length === 1);
}
/* Propositions sûres (montant exact, candidat unique ou nettement en tête) qui attendent une confirmation
   parce qu'elles changeraient fournisseur ou catégorie, ou ventileraient : à valider en lot, après relecture. */
function propositionsSures(){
  const vus = new Set(), r = [];
  for (const j of vivants("justificatifs").filter(x => pieceOuverte(x) && !x.aValider && !x.refuse)){
    const p = (j.propositions || [])[0];
    if (!p || !p.sur) continue;
    const ids = p.groupe || [j.id], cle = ids.slice().sort().join("|");
    if (vus.has(cle)) continue; vus.add(cle);
    const op = obtenir("operations", p.op);
    const js = ids.map(id => obtenir("justificatifs", id)).filter(x => x && x.statut === "a_rapprocher");
    if (!op || js.length !== ids.length) continue;
    r.push({js, op, changements: changementsRapprochement(js, op)});
  }
  return r;
}
function changementsRapprochement(js, op){
  const r = [], nomC = id => obtenir("commercants", id)?.nom || "—";
  if (js.length > 1) r.push("ventilée sur " + js.length + " pièces");
  const j = js[0];
  if (js.length === 1 && j.commercant && op.commercant && j.commercant !== op.commercant) r.push("fournisseur : " + nomC(op.commercant) + " → " + nomC(j.commercant));
  if (js.length === 1 && j.categorie && j.categorie !== "À préciser" && (j.categorie !== op.categorie || (j.sousCategorie && j.sousCategorie !== op.sousCategorie)))
    r.push("catégorie : " + [op.categorie, op.sousCategorie].filter(Boolean).join(" › ") + " → " + [j.categorie, j.sousCategorie].filter(Boolean).join(" › "));
  return r;
}
/* Passe automatique, après chaque import ou fusion de la boîte. Décision de Frédéric (04/11/2026) : l'application
   ne change rien d'elle-même sur une déduction. Un cas sûr qui ne modifie pas l'opération, ou qui ne fait que remplacer
   un classement deviné par celui de la pièce validée (22/12/2026, motifAccord), est rapproché d'office ;
   sinon il est proposé en tête (« sur »), à confirmer. Renvoie le nombre de rapprochements faits d'office. */
function rapprocherTout(){
  // Une saisie du téléphone n'est rapprochée qu'une fois validée sur le PC
  const libres = vivants("justificatifs").filter(j => (j.statut === "a_rapprocher" || !j.statut) && !j.aValider);
  let auto = 0;
  // 1. Groupes déclarés au téléphone (« second ticket au même paiement »)
  const groupes = regrouper(libres.filter(j => j.groupe), j => j.groupe);
  for (const js of groupes.values()){
    if (js.length < 2) continue;
    const c = candidats(js);
    const sur = c.length === 1 && c[0].score >= 60 && !js.some(j => j.refuse);
    if (sur && !rapprochementModifie(js, c[0].op, true)){ lier(js, c[0].op, true); auto++; continue; }
    for (const j of js) enregistrer("justificatifs", Object.assign(j, {propositions: c.slice(0, 4).map((x, i) => ({op: x.op.id, score: x.score, groupe: js.map(y => y.id), sur: sur && i === 0}))}));
  }
  // 2. Justificatifs seuls
  for (const j of libres.filter(j => !j.groupe || (groupes.get(j.groupe) || []).length < 2)){
    if (j.statut === "rapproche") continue;
    const c = candidats([j]);
    const sur = candidatSur(c);
    if (sur && !j.refuse && !rapprochementModifie([j], c[0].op, c.length === 1)){ lier([j], c[0].op, true); auto++; continue; }
    enregistrer("justificatifs", Object.assign(j, {propositions: c.slice(0, 4).map((x, i) => ({op: x.op.id, score: x.score, sur: sur && !j.refuse && i === 0}))}));
  }
  // 3. Achats groupés devinés (jamais appliqués d'office)
  const restants = vivants("justificatifs").filter(j => j.statut === "a_rapprocher" && !(j.propositions || []).length);
  for (const g of achatsGroupes(restants)){
    for (const j of g.justifs) enregistrer("justificatifs", Object.assign(j, {propositions: g.candidats.slice(0, 2).map(x => ({op: x.op.id, score: Math.max(0, x.score - 5), groupe: g.justifs.map(y => y.id)}))}));
  }
  return auto;
}

/* Anomalies de rapprochement : ce qui est à traiter à la main (définition de Frédéric, 05/11/2026).
   - « pièce sans débit » : pièce à rapprocher dont la période est déjà couverte par le relevé de son moyen
     de paiement (le dernier relevé va au-delà de la fenêtre de la pièce) ;
   - « pièce à compléter » : montant nul, ou moyen de paiement manquant ;
   - « pièce à rattacher » : débit de même montant sur une autre carte, ou daté de la veille du ticket ;
   - « montant différent » : même cas, mais un débit voisin existe (devise, pourboire, saisie) ;
   - « débit sans pièce » : achat carte postérieur à la première pièce saisie, sans
     pièce et non écarté (« pas de pièce pour celui-ci ») ;
   - « fournisseur non reconnu » : pièce sans fiche, ou fiche seulement devinée dans le texte.
   Chaque anomalie porte une piste. Les pièces dont le relevé n'est pas encore arrivé n'en sont pas.
   Rien avant la date de début du contrôle (réglable ; 1er octobre 2026 : avant, les pièces n'étaient pas
   saisies au fil de l'eau). */
const debutAnomalies = () => LIVRE.parametres.anomaliesDepuis || "2026-10-01";
/* Pièce antérieure au début du contrôle, jamais rapprochée : close (comptée comme réglée, hors compteurs, hors
   dépenses en attente). Rien n'est écrit : changer la date de début la rouvre. Saisie à valider et note de frais
   (remboursement attendu) restent ouvertes. */
// Une pièce photographiée après le début du contrôle n'est pas close, même si sa date lue est ancienne (date mal lue)
/* Ticket saisi après le début du contrôle mais daté d'avant (04/12/2026) : un ticket du 28/11 lu « 13/01/2026 »,
   sans date de photo, était close d'office et restait invisible. Un ticket (ou toute pièce du téléphone) se saisit
   au fil de l'eau : une date antérieure au contrôle y est douteuse. Elle n'est jamais close, et l'anomalie la
   signale (« date à vérifier »). Les factures saisies sur le PC ou déposées gardent la règle : on y range des
   archives anciennes, réglées avant le contrôle. */
const dateAvantControle = j => !!j.cree && j.cree.slice(0, 10) >= debutAnomalies() && (j.date || "") < debutAnomalies()
  && (j.type === "ticket" || j.type === "facturette" || j.origine === "mobile");
const pieceClose = j => j.statut === "a_rapprocher" && !j.aValider && !estNoteFrais(j) && (j.date || "") < debutAnomalies() && !((j.photoLe || "") >= debutAnomalies()) && !dateAvantControle(j);
const pieceOuverte = j => j.statut === "a_rapprocher" && !pieceClose(j);
/* Débit de même montant que la recherche ordinaire écarte (22/12/2026) : il est sur un autre moyen de paiement que celui
   saisi, ou un ticket est daté du lendemain du débit (trois jours s'il s'agit du même fournisseur). Proposé, jamais
   rapproché d'office. avantReleve : le relevé de la carte saisie n'est pas encore là ; seul compte alors un débit du
   même fournisseur sur une autre carte, non écarté par « Pas de pièce ». */
function debitARattacher(j, compat, pris, avantReleve){
  const [avant, apres] = fenetre(j), cents = versCentimes(j.montant);
  if (!cents) return null;
  const nomP = [j.commercantNom, j.raisonSociale, j.commercant && obtenir("commercants", j.commercant)?.nom].filter(Boolean).join(" ");
  const l = [];
  for (const op of vivants("operations")){
    if (op.montant >= 0 || -versCentimes(op.montant) !== cents || pris.has(op.id)) continue;
    const d = ecartJours(j.date, op.date); if (d > apres || d < -Math.max(avant, 3)) continue;
    if ((op.justificatifs || []).some(id => obtenir("justificatifs", id)?.type === j.type)) continue;
    const c = obtenir("comptes", op.compte); if (!c || c.type === "especes") continue;
    const autre = !compat.some(x => x.id === op.compte), tot = d < -avant;
    const meme = (j.commercant && j.commercant === op.commercant) || similarite(nomP, [(op.commercant && obtenir("commercants", op.commercant)?.nom) || "", op.libelle].join(" ")) >= 0.5;
    if ((!autre && !tot) || (tot && d < -1 && !meme) || (avantReleve && (!autre || !meme || op.sansPiece))) continue;
    l.push({op, meme, autre, tot, cle: (meme ? 0 : 1000) + Math.abs(d)});
  }
  const x = l.sort((a, b) => a.cle - b.cle)[0];
  if (!x) return null;
  return {op: x.op, raison: "même montant" + (x.meme ? ", même fournisseur" : "") + ", le " + dateFr(x.op.date) + " sur " + libelleCompte(x.op.compte)
    + (x.meme ? "" : " (" + x.op.libelle + ")") + [x.autre ? " : la carte de la pièce est-elle la bonne ?" : "", x.tot ? " ; débit antérieur au ticket : la date est-elle la bonne ?" : ""].join("")};
}
/* Pièce incomplète (22/12/2026) : à 0 €, ou sans moyen de paiement, elle ne peut rien trouver au relevé, et n'était
   signalée qu'au bout de la fenêtre des factures (60 jours). Montant nul, ou ticket sans moyen de paiement : signalé
   aussitôt. Facture sans moyen de paiement : après le délai réglé (10 jours), le temps de la payer ; jamais si elle est
   « à payer » dans un projet, ou marquée payée. À 0 €, le débit du même fournisseur à trois jours près, encore sans
   pièce, est proposé : la saisie faite faute de ticket reprend alors le montant du relevé. */
function pieceIncomplete(j, pris){
  if (!versCentimes(j.montant)){
    const op = vivants("operations").filter(o => o.montant < 0 && j.commercant && o.commercant === j.commercant && !(o.justificatifs || []).length && !pris.has(o.id) && Math.abs(ecartJours(j.date, o.date)) <= 3)
      .sort((a, b) => Math.abs(ecartJours(j.date, a.date)) - Math.abs(ecartJours(j.date, b.date)))[0] || null;
    return {op, raison: "montant à compléter" + (op ? " ; au relevé, même fournisseur : " + euros(-op.montant) + " le " + dateFr(op.date) + " sur " + libelleCompte(op.compte) : " : à 0 €, aucun débit ne peut être trouvé")};
  }
  if (j.carte || j.carte4 || (j.propositions || []).length || j.datePaiement) return null;
  if ((j.type === "facture" || j.type === "devis") && (projetDePiece(j) || ecartJours((j.cree || j.date).slice(0, 10), aujourdhui()) < (LIVRE.parametres.delaiSansOperation ?? 10))) return null;
  return {op: null, raison: "moyen de paiement à préciser (« Payé avec »)"};
}
function anomaliesRapprochement(){
  const comptes = vivants("comptes");
  const derniere = new Map();
  for (const o of vivants("operations")) if (o.date > (derniere.get(o.compte) || "")) derniere.set(o.compte, o.date);
  const r = [], nomJ = j => (j.commercant && obtenir("commercants", j.commercant)?.nom) || j.commercantNom || j.raisonSociale || "—";
  const pieces = vivants("justificatifs").filter(x => !x.aValider && !estNoteFrais(x));
  const trouves = new Set();   // débits exacts déjà annoncés du côté de leur pièce
  for (const j of pieces.filter(x => x.statut === "a_rapprocher" && x.carte !== "ESPECES")){
    const inc = pieceIncomplete(j, trouves);
    if (inc){ if (inc.op) trouves.add(inc.op.id); r.push({genre: "pièce à compléter", j, date: j.date, nom: nomJ(j), montant: j.montant ? -Math.abs(j.montant) : 0, aReprendre: inc.op, raison: inc.raison}); continue; }
    const jj = Object.assign({}, j); if (!jj.carte && jj.carte4) jj.carte = carteDesChiffres(jj.carte4);
    const [avant, apres] = fenetre(jj);
    const compat = comptes.filter(c => c.type !== "especes" && compteCompatible(jj, c) && derniere.has(c.id));
    const couvert = compat.reduce((m, c) => derniere.get(c.id) > m ? derniere.get(c.id) : m, "");
    if (compat.length && couvert < ajouterJours(j.date, apres)){   // relevé pas encore arrivé
      // … sauf si le débit est déjà là sur une autre carte, chez le même fournisseur : la pièce porte la mauvaise carte
      const d = !(j.propositions || []).length && debitARattacher(jj, compat, trouves, true);
      if (d){ trouves.add(d.op.id); r.push({genre: "pièce à rattacher", j, date: j.date, nom: nomJ(j), montant: -Math.abs(j.montant), debit: d.op, raison: d.raison}); }
      continue;
    }
    const cents = versCentimes(j.montant);
    const dansFenetre = o => { const d = ecartJours(j.date, o.date); return d >= -avant && d <= apres; };
    const libre = o => !(o.justificatifs || []).some(id => obtenir("justificatifs", id)?.type === j.type);
    let genre = "pièce sans débit", raison;
    if ((j.propositions || []).length) raison = "rapprochement proposé, à confirmer";
    else if (!compat.length) raison = "moyen de paiement inconnu ou sans relevé importé : préciser la carte";
    else {
      // Débit exact sur le bon moyen de paiement : la pièce a été corrigée après le dernier rapprochement (25/11/2026)
      const exact = vivants("operations").find(o => o.montant < 0 && -versCentimes(o.montant) === cents && dansFenetre(o) && libre(o) && compat.some(c => c.id === o.compte));
      if (exact){ r.push({genre, j, date: j.date, nom: nomJ(j), montant: -Math.abs(j.montant), debitTrouve: exact,
        raison: "débit trouvé : " + dateFr(exact.date) + " · " + exact.libelle + " · " + euros(exact.montant) + " ; ouvrir la pièce pour rapprocher, ou « Relancer le rapprochement »"}); trouves.add(exact.id); continue; }
      const d = debitARattacher(jj, compat, trouves, false);
      if (d){ trouves.add(d.op.id); r.push({genre: "pièce à rattacher", j, date: j.date, nom: nomJ(j), montant: -Math.abs(j.montant), debit: d.op, raison: d.raison}); continue; }
      const voisin = vivants("operations").find(o => o.montant < 0 && compat.some(c => c.id === o.compte) && dansFenetre(o) && libre(o)
        && Math.abs(-versCentimes(o.montant) - cents) <= Math.max(10, cents * 0.03) && -versCentimes(o.montant) !== cents);
      if (voisin) genre = "montant différent";
      raison = voisin ? "au relevé : " + euros(voisin.montant) + " le " + dateFr(voisin.date) + " (devise, pourboire, erreur de saisie ?)"
        : "aucun débit de ce montant au relevé (" + libelleMoyen(jj.carte) + ") : espèces, autre moyen, date ou montant mal lus ?";
      if (ticketNommeAmex(j) && jj.carte !== "AMEX") raison += " ; le ticket nomme American Express";
    }
    const calcule = totalContredit(j.texteRelu || j.texteOCR, j.montant);
    if (calcule) raison += " ; le détail du ticket donne " + euros(calcule) + " : montant à vérifier";
    if (alerteDateLue(j.date, j.photoLe)) raison += " ; " + alerteDateLue(j.date, j.photoLe);
    else if (dateAvantControle(j)) raison += " ; saisie le " + dateFr(j.cree.slice(0, 10)) + ", date lue antérieure au début du contrôle : date à vérifier";
    r.push({genre, j, date: j.date, nom: nomJ(j), montant: -Math.abs(j.montant), raison});
  }
  // Fournisseur non reconnu (pièces rapprochées ou non)
  for (const j of pieces.filter(x => (!x.commercant || x.fournisseurDevine) && (x.statut === "a_rapprocher" || x.date >= debutAnomalies()))){
    if (r.some(a => a.j === j)) { r.find(a => a.j === j).raison += " ; fournisseur non reconnu"; continue; }
    r.push({genre: "fournisseur non reconnu", j, date: j.date, nom: nomJ(j), montant: -Math.abs(j.montant),
      raison: j.fournisseurDevine ? "fournisseur deviné dans le texte : à confirmer" : "aucune fiche fournisseur : choisir ou créer la fiche"});
  }
  // Débits carte sans pièce, depuis que des pièces sont saisies
  const premiere = pieces.filter(x => x.type !== "facture" && x.type !== "devis").reduce((m, x) => !m || x.date < m ? x.date : m, "");
  if (premiere){
    const depuis = [premiere, debutAnomalies()].sort()[1];
    const cartes = new Set(comptes.filter(c => c.type === "carte").map(c => c.id));
    const debits = [];
    for (const o of vivants("operations").filter(o => cartes.has(o.compte) && o.montant < 0 && o.date >= depuis && !(o.justificatifs || []).length && !o.sansPiece && !o.ndf && !(o.commercant && obtenir("commercants", o.commercant)?.sansPiece))){
      if (trouves.has(o.id) || pieces.some(j => j.statut === "a_rapprocher" && (j.propositions || []).some(p => p.op === o.id))) continue;
      debits.push(o);
    }
    // Pièces voisines : chaque pièce va à un seul débit, les paires les plus proches d'abord
    const paires = debits.flatMap(o => piecesPourDebit(o, pieces).map(x => ({o, j: x.j, cle: x.cle}))).sort((a, b) => a.cle - b.cle);
    const pieceDe = new Map(), prises = new Set();
    for (const x of paires) if (!pieceDe.has(x.o.id) && !prises.has(x.j.id)){ pieceDe.set(x.o.id, x.j); prises.add(x.j.id); }
    for (const o of debits){
      const nomO = (o.commercant && obtenir("commercants", o.commercant)?.nom) || o.libelle;
      const pv = pieceDe.get(o.id);
      r.push({genre: pv ? "montant différent" : "débit sans pièce", op: o, date: o.date, nom: nomO, montant: o.montant, piece: pv || null,
        raison: pv ? "pièce voisine : " + nomJ(pv) + ", " + euros(pv.montant) + " du " + dateFr(pv.date) + " (écart " + eurosSigne(Math.abs(o.montant) - pv.montant) + ")"
          : "au relevé de " + libelleCompte(o.compte) + ", aucune pièce : ticket à saisir, ou rien à joindre"});
    }
  }
  // Une pièce appariée à un débit n'est pas signalée une seconde fois de son côté
  const appariees = new Set(r.filter(a => a.piece).map(a => a.piece.id));
  // Pièce à date douteuse (antérieure au contrôle) : gardée, et rangée à sa date de saisie
  const tri = a => a.j && a.date < debutAnomalies() ? a.j.cree.slice(0, 10) : a.date;
  return r.filter(a => (a.date >= debutAnomalies() || (a.j && dateAvantControle(a.j))) && !(a.j && appariees.has(a.j.id) && a.genre !== "fournisseur non reconnu")).sort((a, b) => tri(a) < tri(b) ? 1 : -1);
}
/* Pièce encore ouverte qui paraît être celle d'un débit, à un écart de montant près : même fournisseur (fiche
   ou nom proche) et écart d'au plus 25 %, ou montant à 3 % près ; date à 3 jours près (facture : jusqu'à 30
   jours avant le débit). Une pièce ne va qu'à un débit : la paire la plus proche. Jamais rapprochée d'office : proposée avec l'écart (« Rapprocher quand même »). */
function piecesPourDebit(o, pieces){
  const nomO = [(o.commercant && obtenir("commercants", o.commercant)?.nom) || "", o.libelle].join(" ");
  const m = Math.abs(o.montant);
  const ok = pieces.filter(j => pieceOuverte(j) && !j.aValider && j.carte !== "ESPECES" && !(j.operations || []).length).map(j => {
    const d = ecartJours(j.date, o.date), facture = j.type === "facture" || j.type === "devis";
    if (facture ? (d < -7 || d > 30) : Math.abs(d) > 3) return null;
    const meme = (j.commercant && j.commercant === o.commercant) || similarite([j.commercantNom, j.raisonSociale, j.commercant && obtenir("commercants", j.commercant)?.nom].filter(Boolean).join(" "), nomO) >= 0.5;
    const ecart = Math.abs(m - j.montant);
    if (!(meme ? ecart <= m * 0.25 : ecart <= Math.max(0.1, m * 0.03)) || ecart < 0.005) return null;
    return {j, cle: (meme ? 0 : 1000) + Math.abs(d) * 10 + ecart};
  }).filter(Boolean);
  return ok;
}
/* Rapprochement malgré un écart de montant, sur décision de l'utilisateur : l'écart est noté sur la pièce. */
/* Le texte lu sur la pièce nomme Amex (facturette « AMERICAN EXPRESS », « CARTE AMEX ») */
const ticketNommeAmex = j => /AMERICAN\s*EXPRESS|\bAMEX\b/i.test(j?.texteOCR || "");
/* Pièces déjà saisies qui peuvent être celles d'une opération, quel que soit leur moyen de paiement (choix depuis
   l'opération, 25/11/2026) : pièces ouvertes, montant exact à 15 jours près, ou même fournisseur à 25 % près et
   7 jours ; les plus proches d'abord. */
function piecesSaisiesPour(o){
  const m = Math.abs(versCentimes(o.montant));
  return vivants("justificatifs").filter(j => j.statut === "a_rapprocher" && !j.aValider && !(j.operations || []).length && j.type !== "engagement").map(j => {
    const d = Math.abs(ecartJours(j.date, o.date)), ecart = Math.abs(m - versCentimes(j.montant));
    const meme = j.commercant && j.commercant === o.commercant;
    if (!(ecart === 0 ? d <= 15 : meme && d <= 7 && ecart <= m * 0.25)) return null;
    return {j, ecart: ecart / 100, cle: ecart + d * 10};
  }).filter(Boolean).sort((a, b) => a.cle - b.cle);
}
/* Rapproche une pièce choisie depuis l'opération : le moyen de paiement de la pièce devient celui du relevé
   (c'était l'erreur de saisie), l'écart de montant éventuel est noté. */
function lierPieceSaisie(j, o){
  const c = obtenir("comptes", o.compte);
  if (c && c.carte && c.carte !== "LCL-NV" && (/^X\d+/.test(c.carte) || c.carte === "AMEX")) j.carte = c.carte;
  if (versCentimes(Math.abs(o.montant)) !== versCentimes(j.montant)) rapprocherAvecEcart(j, o); else lier([j], o, false);
  enregistrer("justificatifs", j);
}
function rapprocherAvecEcart(j, op){
  j.ecartMontant = Math.round((Math.abs(op.montant) - j.montant) * 100) / 100;
  lier([j], op, false);
}
/* Prélèvements d'impôt classés d'après les avis importés : un débit du Trésor public (libellé DGFiP, « DIRECTION
   GENERALE DES FINANCES », « IMPOT », « TRESOR PUBLIC ») de même montant qu'une échéance d'avis, à 6 jours près,
   prend la catégorie Impôts › (impôt sur le revenu, taxe foncière, taxe d'habitation). Seulement une opération
   pas encore classée ou devinée : compléter n'est pas modifier. Chaque échéance ne sert qu'une fois. */
function classerParAvisImpot(){
  const avis = vivants("documents").filter(d => d.genre === "avis_impot" && (d.echeances || []).length);
  if (!avis.length) return 0;
  const sousCat = quoi => { const l = LIVRE.parametres.categories["Impôts"] || [];
    return l.find(s => /revenu/i.test(s) && /revenu/i.test(quoi)) || l.find(s => /fonci/i.test(s) && /fonci/i.test(quoi)) || l.find(s => /habitation/i.test(s) && /habitation/i.test(quoi)) || quoi; };
  const fisc = o => /DIRECTION GENERALE DE|DGFIP|FINANCES PUBLIQ|TRESOR PUBLIC|\bIMPOTS?\b/i.test(norm(o.libelle + " " + (o.detail || "")));
  const ops = vivants("operations").filter(o => o.montant < 0 && fisc(o));
  const prises = new Set(ops.filter(o => o.avisImpot).map(o => o.avisImpot));
  let n = 0;
  for (const d of avis) d.echeances.forEach((e, i) => {
    const cle = d.id + "#" + i; if (prises.has(cle)) return;
    const o = ops.filter(x => !x.avisImpot && versCentimes(-x.montant) === versCentimes(e.montant) && Math.abs(ecartJours(e.date, x.date)) <= 6)
      .sort((a, b) => Math.abs(ecartJours(e.date, a.date)) - Math.abs(ecartJours(e.date, b.date)))[0];
    if (!o) return;
    o.avisImpot = cle; prises.add(cle);
    if (o.verrou || !["a_preciser", "propose"].includes(o.statut || "a_preciser")){ enregistrer("operations", o); return; }
    const sc = sousCat(d.quoi || d.titre || "");
    ajouterCategorieSilencieuse("Impôts", sc);
    enregistrer("operations", Object.assign(o, {categorie: "Impôts", sousCategorie: sc, nature: natureParDefaut("Impôts"), statut: "classe",
      natureExacte: o.natureExacte || (d.titre || "").replace(/ · .*$/, "") + " (avis)"}));
    n++;
  });
  return n;
}
/* En-cours : justificatifs à rapprocher (hors espèces), regroupés par moyen de paiement. */
function libelleMoyen(carte){
  if (!carte) return "Non précisé";
  if (carte === "AMEX") return "Amex";
  if (carte.startsWith("CPT:")) return "Virements · " + libelleCompte(carte.slice(4));
  if (carte.startsWith("CHQ:")) return "Chèques · " + libelleCompte(carte.slice(4));
  const c = vivants("comptes").find(x => x.carte === carte);
  return c ? c.nom : "Carte " + carte;
}
function encoursSaisis(filtre){
  const m = new Map();
  // Facture de projet encore à payer : rien n'est émis, elle n'est pas un en-cours (le moyen choisi n'est qu'une intention)
  for (const j of vivants("justificatifs").filter(x => pieceOuverte(x) && x.carte !== "ESPECES" && !estNoteFrais(x) && !(projetDePiece(x) && statutFacture(x) === "a_payer") && (!filtre || filtre(x)))){
    const k = libelleMoyen(j.carte); const g = m.get(k) || m.set(k, {moyen: k, n: 0, montant: 0, depuis: j.date}).get(k);
    g.n++; g.montant += j.montant || 0; if (j.date && j.date < g.depuis) g.depuis = j.date;
  }
  const lignes = [...m.values()].sort((a, b) => b.montant - a.montant);
  return {lignes, n: somme(lignes, x => x.n), montant: somme(lignes, x => x.montant)};
}
/* Pièces ouvertes dont le débit est déjà arrivé, ou aurait dû arriver (22/12/2026) : elles ne sont plus « pas encore au
   relevé » mais à valider ou à rapprocher à la main, et les ajouter au réalisé compterait l'achat deux fois.
   Renvoie une Map id de pièce → "debit" ou "passe" :
   - « debit » : un débit sans pièce lui ressemble (montant exact, quel que soit le moyen de paiement ; ou même
     fournisseur à 25 % près), à 3 jours près (facture : de 7 jours avant à 30 jours après). Un débit ne sert qu'à une pièce ;
   - « passe » : les opérations reçues sur son moyen de paiement dépassent sa fenêtre (une facture réglée par carte est
     débitée comme un ticket). Rien n'est écrit : le rapprochement reste décidé ailleurs. */
function piecesDejaAuReleve(){
  const pieces = vivants("justificatifs").filter(j => pieceOuverte(j) && j.carte !== "ESPECES" && !estNoteFrais(j) && !(j.operations || []).length);
  const r = new Map(); if (!pieces.length) return r;
  const comptes = vivants("comptes").filter(c => c.type === "courant" || c.type === "carte");
  const derniere = new Map(comptes.map(c => [c.id, ""]));
  const plusAncienne = pieces.reduce((m, j) => (j.date || "") && j.date < m ? j.date : m, "9999-12-31");
  const debits = [];
  for (const o of vivants("operations")){
    if (!derniere.has(o.compte)) continue;
    if (o.date > derniere.get(o.compte)) derniere.set(o.compte, o.date);
    if (o.montant < 0 && !(o.justificatifs || []).length && o.categorie !== "Transfert" && o.date >= ajouterJours(plusAncienne, -7)) debits.push(o);
  }
  const paires = [];
  for (const j of pieces) if (j.date && j.montant > 0) for (const o of debits){
    const d = ecartJours(j.date, o.date), facture = j.type === "facture" || j.type === "devis";
    if (facture ? (d < -7 || d > 30) : Math.abs(d) > 3) continue;
    const ecart = Math.abs(versCentimes(-o.montant) - versCentimes(j.montant)), meme = !!j.commercant && j.commercant === o.commercant;
    if (ecart && !(meme && ecart <= versCentimes(-o.montant) * 0.25)) continue;
    paires.push({j, o, cle: (ecart ? 1e6 : 0) + (meme ? 0 : 1e5) + Math.abs(d) * 1000 + Math.min(ecart, 999)});
  }
  const pris = new Set();
  for (const p of paires.sort((a, b) => a.cle - b.cle)) if (!r.has(p.j.id) && !pris.has(p.o.id)){ r.set(p.j.id, "debit"); pris.add(p.o.id); }
  for (const j of pieces){
    if (r.has(j.id) || !j.date) continue;
    const jj = !j.carte && j.carte4 ? Object.assign({}, j, {carte: carteDesChiffres(j.carte4)}) : j;
    const compat = comptes.filter(c => derniere.get(c.id) && compteCompatible(jj, c) && c.carte !== "LCL-NV");
    const recu = compat.reduce((m, c) => derniere.get(c.id) > m ? derniere.get(c.id) : m, "");
    const parCarte = jj.carte === "AMEX" || /^X\d+/.test(jj.carte || "");
    if (recu && recu >= ajouterJours(j.datePaiement || j.date, parCarte ? LIVRE.parametres.tolTicketApres : fenetre(jj)[1])) r.set(j.id, "passe");
  }
  return r;
}
/* Dernière opération reçue par compte courant et par carte : jusqu'où vont les chiffres venus des relevés. */
function fraicheurReleves(){
  const lim = ajouterJours(aujourdhui(), -ANCIENNETE_ENCOURS), m = new Map();
  for (const o of vivants("operations")) if (o.date >= lim && o.date <= aujourdhui() && o.date > (m.get(o.compte) || "")) m.set(o.compte, o.date);
  return vivants("comptes").filter(c => (c.type === "courant" || c.type === "carte") && c.actif !== false && c.carte !== "LCL-NV" && m.has(c.id))
    .map(c => ({compte: c, date: m.get(c.id)}));
}
/* Justificatif déjà enregistré pour le même achat : même montant, même date, même fournisseur (ou même raison sociale lue). */
function justificatifDejaLa(x){
  const memeFournisseur = j => (x.commercant && j.commercant === x.commercant) || (x.raisonSociale && norm(j.raisonSociale || "") === norm(x.raisonSociale));
  // Le numéro de facture fait foi : même numéro et même fournisseur = même pièce ; numéros différents = pièces distinctes
  const parNumero = x.numero ? vivants("justificatifs").find(j => j.numero && j.numero === x.numero && memeFournisseur(j)) : null;
  if (parNumero || !x.montant || !x.date) return parNumero || null;
  // Numéro absent d'un côté (pièce saisie sans numéro, ou numéro non lu) : même fournisseur, même montant, même jour
  return vivants("justificatifs").find(j => (!x.numero || !j.numero) && Math.abs((j.montant || 0) - x.montant) < 0.005 && j.date === x.date && memeFournisseur(j)) || null;
}
/* ---------- Création d'un justificatif (PC ou boîte) ---------- */
async function creerJustificatif(donnees, piece){
  const j = enregistrer("justificatifs", Object.assign({statut: "a_rapprocher", operations: [], cree: new Date().toISOString()}, donnees));
  if (piece) await enregistrerPiece(j.id, piece.octets, piece.mime);
  // Fournisseur : rattaché s'il est déjà enregistré ; sinon le nom reste provisoire, et la fiche n'est créée
  // qu'à la validation sur le PC (« Enregistrer la saisie »). Une saisie du téléphone ne modifie aucune fiche.
  if (j.commercantNom || j.raisonSociale){
    const mobile = j.origine === "mobile";
    const sur = (j.raisonSociale && trouverCommercant(j.raisonSociale)) || (j.commercantNom && vivants("commercants").find(x => norm(x.nom) === norm(j.commercantNom)));
    const c = sur || commercantPourTicket({raisonSociale: j.raisonSociale, enseigne: j.commercantNom, texte: j.texteOCR, type: j.type});
    if (c && !sur && !commercantSur({raisonSociale: j.raisonSociale, enseigne: j.commercantNom})) j.fournisseurDevine = true;
    if (c){
      // Aucune fiche n'est modifiée d'office (ni alias ni nature) : cela se fait à la validation, avec votre accord
      if (!mobile && !j.fournisseurDevine && j.natureExacte){ c.natures = c.natures || {}; c.natures[j.natureExacte] = (c.natures[j.natureExacte] || 0) + 1; enregistrer("commercants", c); invaliderIndex(); }
      Object.assign(j, {commercant: c.id, commercantNom: c.nom, fournisseurProvisoire: false});
      if (!j.categorie && c.categorie) Object.assign(j, {categorie: c.categorie, sousCategorie: c.sousCategorie || "", lieu: j.lieu || c.lieu || ""});
    } else j.fournisseurProvisoire = true;
    enregistrer("justificatifs", j);
  }
  if (j.carte === "ESPECES" && !j.aValider && !estNoteFrais(j)) creerOperationEspeces(j);
  return j;
}
function compteEspeces(){
  let c = vivants("comptes").find(x => x.type === "especes");
  if (!c) c = enregistrer("comptes", {nom: "Espèces", type: "especes", banque: "", actif: true});
  return c;
}
/* Réparation (05/11/2026) : opérations en espèces dont la pièce d'origine n'y est plus rattachée (rapprochement
   défait avant ce correctif, ou pièce supprimée) : supprimées. */
function reparerEspecesOrphelines(){
  let n = 0;
  for (const o of vivants("operations").filter(o => (o.empreinte || "").startsWith("especes|"))){
    const j = obtenir("justificatifs", o.empreinte.slice(8));
    if (!j || !(j.operations || []).includes(o.id)){ supprimer("operations", o.id); n++; }
  }
  return n;
}
function creerOperationEspeces(j){
  const compte = compteEspeces();
  const op = {compte: compte.id, date: j.date, dateDebit: j.date, montant: -Math.abs(j.montant), libelle: j.commercantNom || j.raisonSociale || "Espèces",
    natureExacte: j.natureExacte || "", commercant: j.commercant || null, categorie: j.categorie || "À préciser", sousCategorie: j.sousCategorie || "",
    nature: j.nature || natureParDefaut(j.categorie), lieu: j.lieu || "", origine: "especes", statut: j.categorie ? "classe" : "a_preciser",
    justificatifs: [j.id], empreinte: "especes|" + j.id};
  const o = enregistrer("operations", op);
  enregistrer("justificatifs", Object.assign(j, {operations: [o.id], statut: "rapproche", auto: true, rapprocheLe: new Date().toISOString()}));
  if (op.categorie !== "À préciser") apprendre(o);
}

/* ---------- Fusion de la boîte de saisies du téléphone ---------- */
async function fusionnerBoite(elements){
  let n = 0;
  for (const e of elements){
    if (!e.saisie) continue;
    const s = e.saisie;
    // Déjà reprise (essai précédent interrompu) : on ne fait que ranger le dépôt
    if (vivants("justificatifs").some(j => j.saisie === e.nom)){ await SESSION.adaptateur.deplacer(e.chemin, "boite/traitees"); continue; }
    const groupe = (s.tickets || []).length > 1 ? "g-" + idAleatoire(6) : null;
    for (const t of s.tickets || []){
      const piece = t.photo ? {octets: depuisB64(t.photo.b64), mime: t.photo.mime} : null;
      await creerJustificatif({type: t.type || "ticket", date: t.date || s.date, heure: t.heure || "", montant: Math.abs(lireMontant(t.montant)),
        raisonSociale: t.raisonSociale || "", commercantNom: t.commercant || "", commercantCorrige: !!t.commercantCorrige, natureExacte: t.natureExacte || "",
        categorie: s.categorie || "", sousCategorie: s.sousCategorie || "", lieu: s.lieu || "", carte: s.carte || "", carte4: t.carte4 || "", siret: t.siret || "",
        texteOCR: t.texte || "", origine: "mobile", auteur: s.auteur || "", saisie: e.nom, groupe, aValider: true,
        photoLe: t.photoLe || (s.creeLe ? isoDe(new Date(s.creeLe)) : ""), morceaux: (t.morceaux || []).length > 1 ? t.morceaux : undefined}, piece);
      n++;
    }
    await SESSION.adaptateur.deplacer(e.chemin, "boite/traitees");
  }
  const auto = rapprocherTout();
  return {justificatifs: n, auto};
}
