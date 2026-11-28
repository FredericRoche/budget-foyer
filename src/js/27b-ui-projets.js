/* ================= Épargne et projets : hors marche courante du foyer =================
   Trois visions : la marche courante (écran Trésorerie), l'épargne (ses comptes, leurs revenus, les
   cessions de titres, et ce qu'elle finance) et les projets (travaux, voiture…). Un projet regroupe des échéances
   (paiements prévus) et des opérations (paiements faits). Une opération lui appartient si elle
   porte son nom (panneau de détail), ou si elle a la catégorie et la sous-catégorie d'une de ses
   échéances et la nature « Exceptionnelle ». */
function nomsProjets(){ return [...new Set(vivants("echeances").map(e => e.projet).filter(Boolean))].sort(); }
/* Rattachement d'office : nature « Exceptionnelle » et catégorie (avec sa sous-catégorie si elle est
   précisée) d'une échéance du projet ou de sa liste « rattache » ; le champ « Projet » d'une opération
   l'emporte toujours (vide = règle d'office). */
function operationsDuProjet(nom, echeances){
  const regles = echeances.flatMap(e => [...(e.rattache || []), e.categorie ? {categorie: e.categorie, sousCategorie: e.sousCategorie} : null]).filter(Boolean);
  const vaAuProjet = o => regles.some(r => r.categorie === o.categorie && (!r.sousCategorie || r.sousCategorie === o.sousCategorie));
  return vivants("operations").filter(o => o.projet === nom || (!o.projet && o.nature === "Exceptionnelle" && o.montant < 0 && vaAuProjet(o)));
}
/* Prochain paiement net : les échéances d'une même date se compensent (reprise du véhicule au jour du solde). */
function prochainPaiement(prevu){
  const parDate = new Map(); for (const p of prevu) parDate.set(p.date, (parDate.get(p.date) || 0) + p.montant);
  const d = [...parDate.keys()].sort().find(k => parDate.get(k) < -0.005);
  return d ? {date: d, montant: parDate.get(d)} : null;
}
function etatProjet(nom){
  const ech = vivants("echeances").filter(e => e.projet === nom && e.active !== false);
  const prevu = ech.flatMap(e => occurrences(e, ajouterJours(aujourdhui(), 1), "2100-12-31").map(d => ({date: d, montant: montantEcheance(e), echeance: e}))).sort((a, b) => a.date < b.date ? -1 : 1);
  const ops = operationsDuProjet(nom, ech);
  const factures = facturesDuProjet(nom);
  const aPayer = factures.filter(j => statutFacture(j) === "a_payer"), payees = factures.filter(j => statutFacture(j) === "payee");
  const paye = -somme(ops, o => o.montant), reste = -somme(prevu, x => x.montant);
  const emis = somme(payees, j => j.montant || 0), du = somme(aPayer, j => j.montant || 0);
  const devis = suiviDevis(nom);
  return {nom, ech, prevu, ops, factures, aPayer, payees, paye, emis, du, reste, total: paye + emis + du + reste, devis,
    engage: somme(devis.filter(d => d.signe), d => d.devis.montant || 0), aFacturer: somme(devis, d => d.reste)};
}
async function marquerDevisSigne(j){
  const date = champDate({value: j.dateSignature || aujourdhui()});
  const f = (j.commercant && obtenir("commercants", j.commercant)?.nom) || j.commercantNom || "fournisseur";
  const ok = await dialogue({titre: "Devis signé", corps: h("div", null,
    h("p", {class: "note", style: {marginTop: 0}}, f + (j.numero ? ", devis n° " + j.numero : "") + " du " + dateFr(j.date) + " : " + euros(j.montant) + "."),
    champ("Signé le", date), h("p", {class: "note"}, "Le devis devient un engagement : ses factures (même fournisseur) viendront en déduction de son reste à facturer.")),
    actions: [j.dateSignature ? {libelle: "Remettre à l'étude", classe: "discret", action: () => { enregistrer("justificatifs", Object.assign(j, {dateSignature: ""})); return true; }} : null,
      {libelle: "Annuler", classe: "discret", valeur: false},
      {libelle: "Enregistrer", classe: "primaire", action: () => { if (!dateSaisieOk(date, "Signé le")) return false; enregistrer("justificatifs", Object.assign(j, {dateSignature: date.value})); return true; }}].filter(Boolean)});
  if (ok) rafraichirEcran();
}
/* « Marquer comme payée… » : date du paiement, moyen (virement ou chèque) et compte ; le relevé confirmera. */
async function marquerFacturePayee(j){
  const date = champDate({value: j.datePaiement || aujourdhui()});
  const choix = comptesDeType("courant").flatMap(c => [["CPT:" + c.id, "Virement · " + c.nom], ["CHQ:" + c.id, "Chèque · " + c.nom]]);
  const defaut = /^(CPT|CHQ):/.test(j.carte || "") ? j.carte : "CPT:" + (LIVRE.parametres.compteTresorerie || comptesDeType("courant")[0]?.id || "");
  const moyen = selection(choix, defaut);
  const cheque = h("input", {type: "text", inputmode: "numeric", value: j.cheque || "", placeholder: "n° du chèque"});
  const ligneChq = champ("N° de chèque", cheque); ligneChq.hidden = !moyen.value.startsWith("CHQ:");
  moyen.addEventListener("change", () => { ligneChq.hidden = !moyen.value.startsWith("CHQ:"); });
  const f = (j.commercant && obtenir("commercants", j.commercant)?.nom) || j.commercantNom || "fournisseur";
  const ok = await dialogue({titre: "Marquer comme payée", corps: h("div", null,
    h("p", {class: "note", style: {marginTop: 0}}, f + (j.numero ? ", facture n° " + j.numero : "") + " du " + dateFr(j.date) + " : " + euros(j.montant) + "."),
    champ("Payée le", date), champ("Moyen et compte", moyen), ligneChq,
    h("p", {class: "note"}, "Elle quitte les factures à payer et attend le relevé ; le rapprochement cherchera ce débit sur ce compte, quelques jours après cette date.")),
    actions: [j.datePaiement ? {libelle: "Remettre à payer", classe: "discret", action: () => { enregistrer("justificatifs", Object.assign(j, {datePaiement: ""})); return true; }} : null,
      {libelle: "Annuler", classe: "discret", valeur: false},
      {libelle: "Enregistrer", classe: "primaire", action: () => {
        if (!dateSaisieOk(date, "Payée le")) return false;
        enregistrer("justificatifs", Object.assign(j, {datePaiement: date.value, carte: moyen.value, cheque: moyen.value.startsWith("CHQ:") ? cheque.value.replace(/\D/g, "") : ""}));
        return true;
      }}].filter(Boolean)});
  if (ok){ rapprocherTout(); rafraichirEcran(); }
}

// Case d'indicateur ; avec « clic », elle devient un bouton qui ouvre ou referme son détail.
const carteInd = (lib, val, det, neg, clic, actif) => h(clic ? "button" : "div", {class: "indicateur" + (clic ? " cliquable" : "") + (actif ? " choisi" : ""), type: clic ? "button" : null,
  onclick: clic || null, "aria-expanded": clic ? String(!!actif) : null, title: clic ? (actif ? "Refermer le détail" : "Voir le détail") : null},
  h("div", {class: "lib"}, lib), h("div", {class: "val" + (neg ? " neg" : "")}, val), h("div", {class: "det"}, det));

/* ---------- Détail de l'épargne : se recalcule à chaque import (valorisations datées) ---------- */
const GROUPES_EPARGNE = [["Épargne réglementée", ["livret"]], ["Assurance-vie", ["assurance_vie", "prevoyance"]], ["Épargne retraite", ["retraite"]], ["PEA", ["pea"]]];
// Comptes mobilisables regroupés par nature : valorisation retenue, précédente, variation et part de chacun.
function detailComptesEpargne(ep){
  const total = ep.soldeDepart || 0;
  const ligne = x => {
    const v = derniereValorisation(x.compte.id, ep.depart);
    const avant = v ? vivants("valorisations").filter(w => w.compte === x.compte.id && w.date < v.date).sort((a, b) => a.date < b.date ? 1 : -1)[0] : null;
    return {compte: x.compte, solde: x.solde, date: v?.date || null, precedente: avant || null, variation: avant ? x.solde - avant.valeur : null,
      part: total ? x.solde / total : 0, ancien: !v || ecartJours(v.date, ep.depart) > 120};
  };
  const lignes = ep.comptes.map(ligne);
  const groupes = GROUPES_EPARGNE.map(([nom, types]) => ({nom, lignes: lignes.filter(l => types.includes(l.compte.type)).sort((a, b) => b.solde - a.solde)}));
  const autres = lignes.filter(l => !GROUPES_EPARGNE.some(g => g[1].includes(l.compte.type)));
  if (autres.length) groupes.push({nom: "Autres placements mobilisables", lignes: autres.sort((a, b) => b.solde - a.solde)});
  return groupes.filter(g => g.lignes.length).map(g => Object.assign(g, {total: somme(g.lignes, l => l.solde)}));
}
// Fenêtre de l'épargne : jours et mouvements de la période, rendement de la période seulement.
function fenetreEpargne(ep, debut){
  const f = fenetreSimulation(ep, debut);
  if (f === ep) return ep;
  return Object.assign(f, {rendement: Math.round(somme(f.evenements.filter(e => e.genre === "rendement"), e => e.montant) * 100) / 100,
    approvisionnements: (ep.approvisionnements || []).filter(a => a.date >= debut)});
}
// De l'épargne du début de la période à celle de la fin : un total par genre de mouvement.
function decompositionEpargne(ep){
  const s = f => somme(ep.evenements.filter(f), e => e.montant);
  return {depart: ep.soldeOuverture ?? ep.soldeDepart, date: ep.jours.length ? ep.jours[ep.jours.length - 1].date : ep.depart, cessions: s(e => e.genre === "capital" && e.montant > 0), autresCapital: s(e => e.genre === "capital" && e.montant < 0),
    projets: s(e => e.genre === "projet"), courant: s(e => e.genre === "courant"), rendement: s(e => e.genre === "rendement"),
    fin: ep.jours.length ? ep.jours[ep.jours.length - 1].solde : ep.soldeDepart};
}
// Financements par destination : chaque projet (net des reprises), puis le compte courant.
function financementsParDestination(ep){
  const m = new Map();
  for (const e of ep.evenements.filter(x => x.genre === "projet" || x.genre === "courant")){
    const cle = e.genre === "courant" ? "Compte courant" : "Projet " + (e.echeance?.projet || "sans nom");
    const g = m.get(cle) || {destination: cle, sorties: 0, entrees: 0, nombre: 0, premiere: e.date, derniere: e.date};
    if (e.montant < 0) g.sorties -= e.montant; else g.entrees += e.montant;
    g.nombre++; g.derniere = e.date; m.set(cle, g);
  }
  return [...m.values()].sort((a, b) => (a.destination === "Compte courant") - (b.destination === "Compte courant") || b.sorties - a.sorties);
}

function vueDetailEpargne(ep, quoi){
  const s = h("section", {class: "carte detail-epargne"});
  if (quoi === "comptes"){
    const groupes = detailComptesEpargne(ep);
    const partMax = Math.max(0.0001, ...groupes.flatMap(x => x.lignes).map(z => z.part));
    s.appendChild(h("h2", null, "Épargne disponible au " + dateFr(ep.depart) + ", compte par compte"));
    const tb = h("tbody");
    for (const g of groupes){
      tb.appendChild(h("tr", {class: "sous-titre"}, h("td", {colspan: 8}, g.nom)));
      for (const l of g.lignes) tb.appendChild(h("tr", null,
        h("td", null, l.compte.nom, h("div", {class: "petit discret"}, [TYPES_COMPTE[l.compte.type], l.compte.banque, l.compte.titulaire].filter(Boolean).join(" · "))),
        h("td", {class: l.ancien ? "neg" : ""}, l.date ? dateFr(l.date) : "aucune", l.ancien ? h("div", {class: "petit"}, "à actualiser") : null),
        h("td", {class: "num"}, euros(l.solde, 0)),
        h("td", {class: "num discret"}, l.precedente ? euros(l.precedente.valeur, 0) : "—"),
        l.variation === null ? h("td", {class: "num discret"}, "") : montantCellule(Math.round(l.variation), null, 0),
        h("td", {class: "num"}, (Math.round(l.part * 1000) / 10).toLocaleString("fr-FR") + " %"),
        h("td", {class: "num discret"}, tauxRendement(l.compte) ? nombre(tauxRendement(l.compte), 2) + " %" + (typeof l.compte.rendement === "number" ? "" : "*") : "—"),
        h("td", null, h("span", {class: "barre-part"}, h("i", {style: {width: Math.min(100, l.part / partMax * 100) + "%"}})))));
      tb.appendChild(h("tr", {class: "total"}, h("td", {colspan: 2}, "Total " + g.nom.toLowerCase()), h("td", {class: "num"}, euros(g.total, 0)), h("td"), h("td"),
        h("td", {class: "num"}, (Math.round(g.total / (ep.soldeDepart || 1) * 1000) / 10).toLocaleString("fr-FR") + " %"), h("td"), h("td")));
    }
    tb.appendChild(h("tr", {class: "total"}, h("td", {colspan: 2}, "Épargne disponible"), h("td", {class: "num"}, euros(ep.soldeDepart, 0)), h("td"), h("td"), h("td", {class: "num"}, "100 %"), h("td"), h("td")));
    s.appendChild(h("div", {class: "tableau"}, h("table", {class: "serre"}, h("thead", null, h("tr", null, h("th", null, "Compte"), h("th", null, "Valorisation du"),
      h("th", {class: "num"}, "Valeur"), h("th", {class: "num"}, "Précédente"), h("th", {class: "num"}, "Variation"), h("th", {class: "num"}, "Part"), h("th", {class: "num"}, "Rendement"), h("th", null, ""))), tb)));
    s.appendChild(h("p", {class: "note"}, "Valeurs brutes, à la dernière valorisation connue (relevé importé ou saisie dans Bilan) : chaque import de relevé met ce tableau à jour. "
      + "« À actualiser » au-delà de quatre mois. Rendement : taux annuel estimé, brut (* taux par défaut du type de compte, à préciser dans Réglages). Les comptes-titres et les comptes marqués non mobilisables (Réglages) n'y figurent pas."));
  } else if (quoi === "cessions"){
    const ev = ep.evenements.filter(e => e.genre === "capital");
    s.appendChild(h("h2", null, "Cessions de titres et autres mouvements de capital (" + periodeProjection().court + ")"));
    s.appendChild(tableau([{titre: "Date"}, {titre: "Mouvement"}, {titre: "Compte crédité"}, {titre: "Montant", num: true}, {titre: ""}], ev, {classe: "serre", vide: "Aucune cession prévue sur la période.", ligne: e => h("tr", {class: e.echeance?.aConfirmer ? "choisie" : ""},
      h("td", null, dateFr(e.date)), h("td", null, e.libelle, e.echeance?.note ? h("div", {class: "petit discret"}, e.echeance.note) : null), h("td", null, e.echeance?.compte ? libelleCompte(e.echeance.compte) : ""),
      montantCellule(e.montant, null, 0), h("td", null, e.echeance ? h("button", {class: "mini discret", onclick: () => editerEcheance(e.echeance)}, "Modifier") : null))}));
    s.appendChild(h("p", {class: "note"}, "Total des encaissements : " + euros(somme(ev.filter(e => e.montant > 0), e => e.montant), 0) + ". Montants des échéances : prix et volumes restent à confirmer jusqu'à la cession."));
  } else if (quoi === "financements"){
    const parDest = financementsParDestination(ep);
    s.appendChild(h("h2", null, "Ce que l'épargne finance (" + periodeProjection().court + ")"));
    s.appendChild(tableau([{titre: "Destination"}, {titre: "Mouvements", num: true}, {titre: "Du"}, {titre: "Au"}, {titre: "Versé", num: true}, {titre: "Reçu en retour", num: true}, {titre: "Net", num: true}], parDest, {classe: "serre", vide: "Aucun financement prévu.", ligne: g => h("tr", null,
      h("td", null, g.destination), h("td", {class: "num"}, String(g.nombre)), h("td", null, dateFr(g.premiere)), h("td", null, dateFr(g.derniere)),
      h("td", {class: "num"}, euros(g.sorties, 0)), h("td", {class: "num"}, g.entrees ? euros(g.entrees, 0) : ""), h("td", {class: "num"}, euros(g.sorties - g.entrees, 0)))}));
    const ev = ep.evenements.filter(e => e.genre === "projet" || e.genre === "courant");
    if (ev.length) s.appendChild(tableau([{titre: "Date"}, {titre: "Mouvement"}, {titre: "Montant", num: true}], ev, {classe: "serre", ligne: e => h("tr", null, h("td", null, dateFr(e.date)), h("td", null, e.libelle), montantCellule(e.montant, null, 0))}));
    if (!ev.some(e => e.genre === "courant")) s.appendChild(h("p", {class: "note"}, "Aucun approvisionnement du compte courant n'est nécessaire sur la période : ses encaissements prévus (cessions versées au compte joint, paie de sortie…) couvrent le déficit de la marche courante. Voir Trésorerie."));
  } else if (quoi === "fin"){
    const d = decompositionEpargne(ep);
    s.appendChild(h("h2", null, ep.debutFenetre ? "De l'épargne du " + dateFr(ep.debutFenetre) + " à celle du " + dateFr(d.date) : "De l'épargne d'aujourd'hui à celle du " + dateFr(d.date)));
    const lignes = [[ep.debutFenetre ? "Épargne projetée au début de la période" : "Épargne disponible aujourd'hui", d.depart, true], ["Cessions de titres", d.cessions], ["Autres mouvements de capital", d.autresCapital],
      ["Projets (nets des reprises)", d.projets], ["Approvisionnements du compte courant", d.courant], ["Rendement estimé des placements", d.rendement], ["Épargne au " + dateFr(d.date), d.fin, true]].filter(x => x[2] || Math.abs(x[1]) > 0.5);
    s.appendChild(h("div", {class: "tableau"}, h("table", {class: "serre"}, h("tbody", null, lignes.map(([lib, v, tot]) => h("tr", {class: tot ? "total" : ""}, h("td", null, lib), tot ? h("td", {class: "num"}, euros(v, 0)) : montantCellule(v, null, 0)))))));
    const mois = [];
    for (const j of ep.jours){ const k = j.date.slice(0, 7); let m = mois[mois.length - 1]; if (!m || m.mois !== k){ m = {mois: k, entrees: 0, sorties: 0, fin: 0}; mois.push(m); } if (j.flux > 0) m.entrees += j.flux; else m.sorties -= j.flux; m.fin = j.solde; }
    s.appendChild(h("h3", null, "Mois par mois"));
    s.appendChild(tableau([{titre: "Mois"}, {titre: "Entrées", num: true}, {titre: "Sorties", num: true}, {titre: "Épargne en fin de mois", num: true}], mois, {classe: "serre", ligne: m => h("tr", null,
      h("td", null, MOIS_LONG[+m.mois.slice(5) - 1] + " " + m.mois.slice(0, 4)), h("td", {class: "num"}, m.entrees ? euros(m.entrees, 0) : ""), h("td", {class: "num"}, m.sorties ? euros(m.sorties, 0) : ""), h("td", {class: "num" + (m.fin < 0 ? " neg" : "")}, euros(m.fin, 0)))}));
    const tn = h("input", {type: "text", inputmode: "decimal", value: nombre(tauxNouveauxPlacements(), 2), style: {width: "4.5rem"}, onchange: e => {
      const v = lireMontant(e.target.value); if (isNaN(v) || v < 0 || v > 20){ message("Taux illisible.", true); return; } modifierParametres({tauxNouveauxPlacements: v}); rafraichirEcran(); }});
    s.appendChild(h("p", {class: "note"}, "Rendement estimé, brut et crédité en fin de mois : chaque compte à son taux (colonne « Rendement » du détail des comptes, modifiable dans Réglages), "
      + "et les sommes nouvelles (cessions, moins les financements) au taux des nouveaux placements : ", tn, " % par an. Les relevés importés remplacent ensuite l'estimation par la valeur réelle."));
  }
  return s;
}

declarerEcran("epargne", {titre: "Épargne", rendre(c, etat){
  const per = periodeProjection();
  const ep = fenetreEpargne(simulerEpargne({fin: per.fin}), per.debut);
  c.appendChild(entete("Épargne", "Livrets, assurances-vie et PER (leurs revenus y restent ; valeurs brutes, sans fiscalité latente) · cessions de titres · financement des projets et du compte courant · " + per.libelle,
    [selecteurPeriode()]));
  const min = ep.jours.length ? ep.jours.reduce((a, j) => j.solde < a.solde ? j : a, ep.jours[0]) : null;
  const fin = ep.jours.length ? ep.jours[ep.jours.length - 1].solde : ep.soldeDepart;
  const parGenre = g => -somme(ep.evenements.filter(e => e.genre === g && e.montant < 0), e => e.montant);
  const ind = h("div", {class: "indicateurs"});
  const bascule = q => () => { etat.detail = etat.detail === q ? null : q; rafraichirEcran(); };
  ind.append(carteInd("Épargne disponible aujourd'hui", euros(ep.soldeDepart, 0), ep.comptes.length + " compte(s) mobilisable(s)", false, bascule("comptes"), etat.detail === "comptes"),
    carteInd("Cessions de titres (" + per.court + ")", euros(somme(ep.evenements.filter(e => e.genre === "capital" && e.montant > 0), e => e.montant), 0), "encaissements prévus", false, bascule("cessions"), etat.detail === "cessions"),
    carteInd("Financements (" + per.court + ")", euros(parGenre("projet") + parGenre("courant"), 0), "projets " + euros(parGenre("projet"), 0) + " · compte courant " + euros(parGenre("courant"), 0), false, bascule("financements"), etat.detail === "financements"),
    carteInd(per.fenetre || per.choix !== "12" ? "Épargne au " + dateFr(per.fin) : "Épargne dans 12 mois", euros(fin, 0), (ep.rendement ? "dont rendement estimé " + euros(ep.rendement, 0) + " · " : "") + (min ? "au plus bas " + euros(min.solde, 0) + " le " + dateFr(min.date) : ""), fin < 0 || (min && min.solde < 0), bascule("fin"), etat.detail === "fin"));
  c.appendChild(ind);
  if (etat.detail) c.appendChild(vueDetailEpargne(ep, etat.detail));
  if (min && min.solde < 0) c.appendChild(h("div", {class: "bandeau alerte"}, "L'épargne disponible passe sous zéro le " + dateFr(ep.jours.find(j => j.solde < 0).date)
    + " : il manque " + euros(-min.solde, 0) + " (avancer une cession, décaler un paiement de projet, ou mobiliser un autre placement)."));
  if (!ep.comptes.length) c.appendChild(h("div", {class: "bandeau info"}, "Aucune épargne mobilisable connue : importez les relevés des livrets, assurances-vie et PER (ou saisissez une valorisation dans Bilan), sinon l'épargne part de 0 €."));
  c.appendChild(h("section", {class: "carte"}, h("div", {class: "petit discret"}, (ep.debutFenetre ? "Épargne projetée au " + dateFr(ajouterJours(ep.debutFenetre, -1)) + " au soir : " + euros(ep.soldeOuverture, 0) + " ; aujourd'hui : " : "Au départ : ") + euros(ep.soldeDepart, 0) + " sur " + ep.comptes.length + " compte(s). Cliquez sur une case ci-dessus pour son détail."),
    grapheTresorerie(ep, null, 260, false, {seuilBas: 0, seuilHaut: Infinity}),
    h("div", {class: "legende"}, h("span", null, h("i", {style: {background: COULEURS.vert}}), "épargne disponible"), h("span", null, h("i", {style: {background: COULEURS.garnet, height: "2px"}}), "zéro"),
      h("span", null, h("i", {style: {background: COULEURS.or}}), "mouvements de plus de 10 000 €"))));
  c.appendChild(h("h2", null, "Mouvements prévus (" + per.court + ")"));
  c.appendChild(tableau([{titre: "Date"}, {titre: "Mouvement"}, {titre: "Vers / depuis"}, {titre: "Montant", num: true}, {titre: "Épargne après", num: true}, {titre: ""}], ep.evenements.filter(e => e.genre !== "rendement"), {classe: "serre", vide: "Aucun mouvement prévu.", ligne: ev => {
    const jour = ep.jours.find(j => j.date === ev.date);
    return h("tr", {class: ev.echeance?.aConfirmer ? "choisie" : ""}, h("td", null, dateFr(ev.date)), h("td", null, ev.libelle, ev.echeance?.note ? h("div", {class: "petit discret"}, ev.echeance.note) : null),
      h("td", null, {projet: "projet", capital: "cession", courant: "compte courant"}[ev.genre]), montantCellule(ev.montant), h("td", {class: "num" + (jour && jour.solde < 0 ? " neg" : "")}, jour ? euros(jour.solde, 0) : ""),
      h("td", null, ev.echeance ? h("button", {class: "mini discret", onclick: () => editerEcheance(ev.echeance)}, "Modifier") : h("button", {class: "mini discret", onclick: () => aller("tresorerie")}, "Voir")));
  }}));
  c.appendChild(h("p", {class: "note"}, "Les cessions encaissées sur le compte joint et les paiements des projets qui en partent sont comptés ici : ils ne relèvent pas de la marche courante. "
    + "Les approvisionnements du compte courant sont ceux qui le maintiennent au-dessus du seuil bas (" + euros(LIVRE.parametres.seuilBas || 0, 0) + "). Les revenus de l'épargne restent dans l'épargne, jusqu'à un virement décidé."));
  const tout = fenetreSimulation(simulerTresorerie({perimetre: "tout", fin: per.fin}), per.debut); const anaTout = analyseTresorerie(tout);
  if (tout && anaTout) c.appendChild(h("p", {class: "note"}, "Contrôle — " + tout.compte.nom + " réel, si cessions et projets y passent sans virement vers ou depuis l'épargne : au plus bas "
    + euros(anaTout.min.solde, 0) + " le " + dateFr(anaTout.min.date) + ", " + euros(tout.jours[tout.jours.length - 1].solde, 0) + " au " + dateFr(tout.jours[tout.jours.length - 1].date) + "."));
}});

declarerEcran("projets", {titre: "Projets", rendre(c, etat){
  const noms = nomsProjets();
  c.appendChild(entete("Projets", "Hors marche courante du foyer · financés par l'épargne (écran Épargne)",
    [h("button", {class: "discret", onclick: () => imprimerEtatProjets(etat.projet || "")}, "État imprimable"),
     h("button", {class: "discret", onclick: () => editerEcheance(null)}, "Nouvelle échéance de projet")]));
  if (!noms.length){ c.appendChild(h("p", {class: "vide"}, "Aucun projet : dans Trésorerie, modifiez une échéance (travaux, voiture…) et donnez-lui un nom de projet.")); return; }
  const etats = noms.map(etatProjet);
  const proch = etats.map(x => Object.assign({projet: x.nom}, prochainPaiement(x.prevu) || {date: "9999"})).filter(x => x.montant).sort((a, b) => a.date < b.date ? -1 : 1)[0];
  const ind = h("div", {class: "indicateurs"});
  const emisT = somme(etats, x => x.emis), duT = somme(etats, x => x.du);
  ind.append(carteInd("Coût total des projets", euros(somme(etats, x => x.total), 0), noms.length + " projet(s)"),
    carteInd("Déjà payé", euros(somme(etats, x => x.paye) + emisT, 0), somme(etats, x => x.ops.length) + " opération(s)" + (emisT > 0.5 ? " · dont " + euros(emisT, 0) + " pas encore au relevé" : "")),
    carteInd("Reste à payer", euros(somme(etats, x => x.reste) + duT, 0), duT > 0.5 ? "dont " + euros(duT, 0) + " de factures reçues" : "selon les échéances", somme(etats, x => x.aPayer.filter(j => echeancePaiement(j) < aujourdhui()).length) > 0),
    carteInd("Prochain paiement", proch ? euros(-proch.montant, 0) : "—", proch ? dateFr(proch.date) + " · " + proch.projet : ""));
  c.appendChild(ind);
  c.appendChild(tableau([{titre: "Projet"}, {titre: "Coût total", num: true}, {titre: "Payé", num: true}, {titre: "Reste", num: true}, {titre: "Avancement"}, {titre: "Prochain paiement"}], etats, {ligne: x => {
    const pr = prochainPaiement(x.prevu); const pct = x.total ? Math.round((x.paye + x.emis) / x.total * 100) : 0;
    return h("tr", {class: "cliquable" + (etat.projet === x.nom ? " choisie" : ""), onclick: () => { etat.projet = x.nom; rafraichirEcran(); }},
      h("td", null, h("strong", null, x.nom)), h("td", {class: "num"}, euros(x.total, 0)), h("td", {class: "num"}, euros(x.paye + x.emis, 0)), h("td", {class: "num"}, euros(x.reste + x.du, 0)),
      h("td", null, h("div", {class: "jauge"}, h("span", {style: {width: Math.min(100, pct) + "%"}})), h("span", {class: "petit discret"}, pct + " %")),
      h("td", null, pr ? dateFr(pr.date) + " · " + euros(-pr.montant, 0) : "—"));
  }}));
  const x = etats.find(e => e.nom === etat.projet) || etats[0];
  const g = h("div", {class: "deux"});
  g.appendChild(h("section", null, h("h2", null, "Échéancier : " + x.nom),
    tableau([{titre: "Date"}, {titre: "Paiement"}, {titre: "Montant", num: true}, {titre: ""}], x.prevu, {classe: "serre", vide: "Aucun paiement prévu.", ligne: pv =>
      h("tr", {class: pv.echeance.aConfirmer ? "choisie" : ""}, h("td", null, dateFr(pv.date)), h("td", null, pv.echeance.libelle, pv.echeance.note ? h("div", {class: "petit discret"}, pv.echeance.note) : null), montantCellule(pv.montant),
        h("td", null, h("button", {class: "mini discret", onclick: () => editerEcheance(pv.echeance)}, "Modifier")))}),
    h("p", {class: "note"}, "Un appel de fonds se saisit comme une échéance unique portant le nom du projet ; dates et montants restent modifiables jusqu'au paiement.")));
  g.appendChild(h("section", null, h("h2", null, "Paiements faits : " + x.nom),
    tableau([{titre: "Date"}, {titre: "Libellé"}, {titre: "Compte"}, {titre: "Montant", num: true}], x.ops.sort((a, b) => a.date < b.date ? 1 : -1), {classe: "serre", vide: "Aucun paiement rattaché pour l'instant.", ligne: o =>
      h("tr", {class: "cliquable", onclick: () => aller("operations", {choisie: o.id, mois: ""})}, h("td", null, dateFr(o.date)), h("td", null, obtenir("commercants", o.commercant)?.nom || o.libelle), h("td", null, libelleCompte(o.compte)), montantCellule(o.montant))}),
    h("p", {class: "note"}, "Rattachement : champ « Projet » du détail d'une opération, ou d'office pour une dépense « Exceptionnelle » de la catégorie d'une échéance du projet (ou des catégories qui lui sont rattachées).")));
  c.appendChild(g);
  // Factures reçues pas encore au relevé : à payer (échéance, retard) puis payées (virement émis, chèque remis)
  const auj = aujourdhui();
  const enAttente = [...x.aPayer.sort((a, b) => echeancePaiement(a) < echeancePaiement(b) ? -1 : 1), ...x.payees.sort((a, b) => a.datePaiement < b.datePaiement ? -1 : 1)];
  const nomF = j => (j.commercant && obtenir("commercants", j.commercant)?.nom) || j.commercantNom || j.raisonSociale || "—";
  c.appendChild(h("section", null, h("h2", null, "Factures pas encore au relevé : " + x.nom),
    tableau([{titre: "Facture du"}, {titre: "Fournisseur"}, {titre: "N°"}, {titre: "Montant", num: true}, {titre: "État"}, {titre: ""}], enAttente, {classe: "serre", vide: "Aucune facture en attente : toutes les factures saisies sont au relevé.", ligne: j => {
      const ech = echeancePaiement(j), retard = !j.datePaiement && ech < auj ? ecartJours(ech, auj) : 0;
      return h("tr", {class: j.datePaiement ? "" : "choisie"}, h("td", null, dateFr(j.date)), h("td", null, nomF(j), j.natureExacte ? h("div", {class: "petit discret"}, j.natureExacte) : null), h("td", null, j.numero || ""),
        montantCellule(-(j.montant || 0)),
        h("td", null, j.datePaiement ? h("span", {class: "pos"}, "payée le " + dateFr(j.datePaiement) + " (" + libelleMoyen(j.carte).replace(/^Virements/, "virement").replace(/^Chèques/, "chèque") + "), attend le relevé")
          : h("span", {class: retard ? "neg" : ""}, "à payer avant le " + dateFr(ech) + (retard ? " — en retard de " + retard + " j" : ""))),
        h("td", null, h("button", {class: "mini" + (j.datePaiement ? " discret" : ""), onclick: () => marquerFacturePayee(j)}, j.datePaiement ? "Modifier…" : "Marquer comme payée…"), " ",
          h("button", {class: "mini discret", onclick: () => aller("justificatifs", {choisi: j.id})}, "Ouvrir")));
    }}),
    h("p", {class: "note"}, "Factures saisies dans Justificatifs et rattachées au projet (catégorie d'une de ses échéances). Une facture payée attend son débit au relevé, qui la rapproche ; d'ici là elle est déduite de l'enveloppe et comptée en trésorerie à la date du paiement. "
      + "Échéance : date de la facture plus le délai lu sur la pièce (30 jours à défaut).")));
  // Devis du projet : à l'étude, puis signés (engagements), avec leur facturé et leur reste à facturer
  if (x.devis.length) c.appendChild(h("section", null, h("h2", null, "Devis : " + x.nom),
    tableau([{titre: "Devis du"}, {titre: "Fournisseur"}, {titre: "N°"}, {titre: "Montant", num: true}, {titre: "État"}, {titre: "Facturé", num: true}, {titre: "Payé", num: true}, {titre: "Reste sur devis", num: true}, {titre: ""}],
      x.devis.sort((a, b) => (a.signe - b.signe) || (a.devis.date < b.devis.date ? -1 : 1)), {classe: "serre", ligne: s => h("tr", {class: s.signe ? "" : "choisie"},
        h("td", null, dateFr(s.devis.date)), h("td", null, nomF(s.devis), (s.devis.fournisseursAssocies || []).length ? h("div", {class: "petit"}, "avec " + s.devis.fournisseursAssocies.map(id => obtenir("commercants", id)?.nom || "?").join(", ")) : null,
          s.devis.natureExacte ? h("div", {class: "petit discret"}, s.devis.natureExacte) : null), h("td", null, s.devis.numero || ""),
        h("td", {class: "num"}, euros(s.devis.montant || 0, 0)), h("td", null, s.signe ? h("span", {class: "pos"}, "signé le " + dateFr(s.devis.dateSignature)) : "à l'étude"),
        h("td", {class: "num"}, s.facture ? euros(s.facture, 0) : ""), h("td", {class: "num"}, s.paye ? euros(s.paye, 0) : ""), h("td", {class: "num"}, s.signe ? euros(s.reste, 0) : ""),
        h("td", null, h("button", {class: "mini" + (s.signe ? " discret" : ""), onclick: () => marquerDevisSigne(s.devis)}, s.signe ? "Modifier…" : "Marquer comme signé…"), " ",
          h("button", {class: "mini discret", onclick: () => aller("justificatifs", {choisi: s.devis.id})}, "Ouvrir")))}),
    h("p", {class: "note"}, "Devis saisis dans Justificatifs avec le type « Devis (engagement) » et la catégorie du projet. Signé, il compte comme engagé ; ce qui est payé (acompte réglé sur devis) ou facturé par le même fournisseur, le plus grand des deux, réduit son reste. Le devis est reconnu à la lecture (titre « Devis ») ; "
      + "Les options d'un devis (garde-meubles au mois, relivraison…) s'ajoutent à son montant si elles sont retenues. Un devis ne change pas la trésorerie : l'enveloppe du projet le couvre déjà.")));
  // Par poste : sous-catégorie des échéances (prévu), des paiements (payé), des factures reçues pas encore au relevé et des devis
  const postes = new Map(), poste = k => postes.get(k) || postes.set(k, {poste: k, prevu: 0, paye: 0, emis: 0, du: 0, n: 0, engage: 0, aFacturer: 0}).get(k);
  for (const s of x.devis.filter(s => s.signe)){ const q = poste(s.devis.sousCategorie || "Sans poste"); q.engage += s.devis.montant || 0; q.aFacturer += s.reste; }
  for (const pv of x.prevu) poste(pv.echeance.sousCategorie || "Enveloppe non ventilée").prevu -= pv.montant;
  for (const o of x.ops){ const q = poste(o.sousCategorie || "Sans poste"); q.paye -= o.montant; q.n++; }
  for (const j of x.payees) poste(j.sousCategorie || "Sans poste").emis += j.montant || 0;
  for (const j of x.aPayer) poste(j.sousCategorie || "Sans poste").du += j.montant || 0;
  const tot = q => q.paye + q.emis + q.du + q.prevu;
  const lp = [...postes.values()].sort((a, b) => tot(b) - tot(a));
  const vide0 = v => v > 0.5 || v < -0.5 ? euros(v, 0) : "";
  c.appendChild(h("section", null, h("h2", null, "Par poste : " + x.nom),
    tableau([{titre: "Poste"}, {titre: "Devis signés", num: true}, {titre: "Payé (relevé)", num: true}, {titre: "Payé, pas au relevé", num: true}, {titre: "Factures à payer", num: true}, {titre: "Reste sur devis", num: true}, {titre: "Reste prévu", num: true}, {titre: "Total", num: true}], lp, {classe: "serre", vide: "Aucun poste.", ligne: q =>
      h("tr", null, h("td", null, q.poste), h("td", {class: "num"}, vide0(q.engage)), h("td", {class: "num", title: q.n ? q.n + " paiement(s)" : ""}, euros(q.paye, 0)), h("td", {class: "num"}, vide0(q.emis)), h("td", {class: "num"}, vide0(q.du)),
        h("td", {class: "num"}, vide0(q.aFacturer)), h("td", {class: "num"}, vide0(q.prevu)), h("td", {class: "num"}, euros(tot(q), 0)))}),
    h("p", {class: "note"}, "Poste = sous-catégorie des paiements, des factures, des devis et des échéances. Total = payé + factures reçues + reste prévu ; le reste sur devis est déjà compris dans le reste prévu de l'enveloppe. L'enveloppe du projet est diminuée des paiements et des factures reçues ; une échéance datée (lot, appel de fonds) ne l'est pas : saisir la facture d'un lot déjà prévu par une échéance le compterait deux fois, réduisez alors l'échéance. "
      + "Pour suivre un budget par poste, saisissez une échéance par lot (même projet, sous-catégorie du lot) et réduisez d'autant l'enveloppe non ventilée.")));
}});

/* ---------- État des projets, imprimable (demande du 28/11/2026) ----------
   Pour rendre compte aux architectes et croiser leur suivi avec le nôtre : par projet, devis (montant, signature,
   facturé, payé, reste), factures reçues (n°, date, montant, état et date de paiement), paiements au relevé, et
   récapitulatif par poste. nom vide = tous les projets. */
function imprimerEtatProjets(nom){
  const noms = nom ? [nom] : nomsProjets(), e0 = v => euros(v, 0), vide0 = v => Math.abs(v) > 0.5 ? e0(v) : "";
  const nomF = j => (j.commercant && obtenir("commercants", j.commercant)?.nom) || j.commercantNom || j.raisonSociale || "—";
  const z = vider(document.getElementById("impression") || document.body.appendChild(h("div", {id: "impression"})));
  z.appendChild(h("header", {class: "imp-tete"}, h("div", {class: "imp-foyer"}, LIVRE.parametres.nomFoyer || "Budget du foyer"),
    h("h1", null, nom ? "État du projet « " + nom + " »" : "État des projets"),
    h("div", {class: "imp-soustitre"}, "Devis, factures et paiements · état au " + dateFr(aujourdhui()) + " · paiements au relevé jusqu'au dernier import")));
  noms.forEach((n, i) => {
    const x = etatProjet(n);
    const sec = h("section", {style: i ? {breakBefore: "page"} : null});
    if (!nom) sec.appendChild(h("h2", null, n));
    sec.appendChild(h("div", {class: "imp-chiffres"}, [["Devis signés", e0(x.engage)], ["Facturé", e0(somme(x.factures, j => j.montant || 0))], ["Payé", e0(x.paye + x.emis)], ["Reste sur devis", e0(x.aFacturer)]]
      .map(([l, v]) => h("div", null, h("div", {class: "lib"}, l), h("div", {class: "val"}, v)))));
    if (x.devis.length){
      sec.appendChild(h("h2", null, "Devis"));
      const ds = x.devis.slice().sort((a, b) => (b.signe - a.signe) || (a.devis.date < b.devis.date ? -1 : 1));
      sec.appendChild(h("table", {class: "imp-budget"}, h("thead", null, h("tr", null, ["Fournisseur", "N°", "Du", "Poste", "Montant", "État", "Facturé", "Payé", "Reste"].map((t, k) => h("th", {class: k >= 4 && k !== 5 ? "num" : ""}, t)))),
        h("tbody", null, ds.map(s => h("tr", null, h("td", null, nomF(s.devis), s.devis.natureExacte ? h("div", {class: "petit"}, s.devis.natureExacte) : null), h("td", null, s.devis.numero || ""), h("td", null, dateFr(s.devis.date)),
          h("td", null, s.devis.sousCategorie || ""), h("td", {class: "num"}, e0(s.devis.montant || 0)), h("td", null, s.signe ? "signé le " + dateFr(s.devis.dateSignature) : "à l'étude"),
          h("td", {class: "num"}, s.facture ? e0(s.facture) : ""), h("td", {class: "num"}, s.paye ? e0(s.paye) : ""), h("td", {class: "num"}, s.signe ? e0(s.reste) : ""))),
          h("tr", {class: "imp-total"}, h("td", {colspan: 4}, "Total des devis signés"), h("td", {class: "num"}, e0(x.engage)), h("td"), h("td"), h("td"), h("td", {class: "num"}, e0(x.aFacturer))))));
      if (ds.some(s => s.facture === null)) sec.appendChild(h("p", {class: "imp-note"}, "Un fournisseur à plusieurs devis : son facturé et son payé s'imputent aux devis signés par ordre de date (colonnes laissées vides, reste calculé)."));
    }
    const etatF = j => ({rapprochee: "payée (au relevé)", payee: "payée le " + dateFr(j.datePaiement) + ", attend le relevé", close: "réglée (avant le suivi)", a_payer: "à payer avant le " + dateFr(echeancePaiement(j))})[statutFacture(j)] || "";
    sec.appendChild(h("h2", null, "Factures reçues"));
    const fs = x.factures.slice().sort((a, b) => a.date < b.date ? -1 : 1);
    sec.appendChild(fs.length ? h("table", {class: "imp-budget"}, h("thead", null, h("tr", null, ["Fournisseur", "N°", "Du", "Poste", "Montant", "État"].map((t, k) => h("th", {class: k === 4 ? "num" : ""}, t)))),
      h("tbody", null, fs.map(j => h("tr", null, h("td", null, nomF(j), j.natureExacte ? h("div", {class: "petit"}, j.natureExacte) : null), h("td", null, j.numero || ""), h("td", null, dateFr(j.date)), h("td", null, j.sousCategorie || ""),
        h("td", {class: "num"}, e0(j.montant || 0)), h("td", null, etatF(j)))),
        h("tr", {class: "imp-total"}, h("td", {colspan: 4}, "Total facturé"), h("td", {class: "num"}, e0(somme(fs, j => j.montant || 0))), h("td")))) : h("p", {class: "imp-note"}, "Aucune facture saisie."));
    sec.appendChild(h("h2", null, "Paiements au relevé"));
    const ops = x.ops.slice().sort((a, b) => a.date < b.date ? -1 : 1);
    sec.appendChild(ops.length ? h("table", {class: "imp-budget"}, h("thead", null, h("tr", null, ["Date", "Bénéficiaire", "Poste", "Compte", "Montant"].map((t, k) => h("th", {class: k === 4 ? "num" : ""}, t)))),
      h("tbody", null, ops.map(o => h("tr", null, h("td", null, dateFr(o.date)), h("td", null, obtenir("commercants", o.commercant)?.nom || o.libelle), h("td", null, o.sousCategorie || ""), h("td", null, libelleCompte(o.compte)), h("td", {class: "num"}, e0(-o.montant)))),
        h("tr", {class: "imp-total"}, h("td", {colspan: 4}, "Total payé au relevé"), h("td", {class: "num"}, e0(x.paye))))) : h("p", {class: "imp-note"}, "Aucun paiement au relevé."));
    // Par poste, comme à l'écran
    const postes = new Map(), poste = k => postes.get(k) || postes.set(k, {poste: k, engage: 0, facture: 0, paye: 0, aFacturer: 0}).get(k);
    for (const s of x.devis.filter(s => s.signe)){ const q = poste(s.devis.sousCategorie || "Sans poste"); q.engage += s.devis.montant || 0; q.aFacturer += s.reste; }
    for (const j of x.factures) poste(j.sousCategorie || "Sans poste").facture += j.montant || 0;
    for (const o of x.ops) poste(o.sousCategorie || "Sans poste").paye -= o.montant;
    for (const j of x.payees) poste(j.sousCategorie || "Sans poste").paye += j.montant || 0;
    if (postes.size > 1){
      sec.appendChild(h("h2", null, "Par poste"));
      sec.appendChild(h("table", {class: "imp-budget"}, h("thead", null, h("tr", null, ["Poste", "Devis signés", "Facturé", "Payé", "Reste sur devis"].map((t, k) => h("th", {class: k ? "num" : ""}, t)))),
        h("tbody", null, [...postes.values()].sort((a, b) => b.engage + b.facture - a.engage - a.facture).map(q => h("tr", null, h("td", null, q.poste), h("td", {class: "num"}, vide0(q.engage)), h("td", {class: "num"}, vide0(q.facture)), h("td", {class: "num"}, vide0(q.paye)), h("td", {class: "num"}, vide0(q.aFacturer)))))));
    }
    sec.appendChild(h("p", {class: "imp-note"}, "Devis : pièces de type « Devis (engagement) » du projet ; signé = engagement. Facturé : factures saisies du projet. Payé : paiements au relevé et factures payées qui attendent leur débit. "
      + "Reste sur devis = devis signé moins le plus grand du facturé et du payé pour ce fournisseur."));
    z.appendChild(sec);
  });
  const fin = () => { vider(z); window.removeEventListener("afterprint", fin); };
  window.addEventListener("afterprint", fin);
  window.print();
}
