/* ================= Justificatifs : rapprochement et boîte de saisies ================= */
/* Fiche sans catégorie par défaut (créée à la validation d'une pièce, ou restée « Sans catégorie ») : elle prend
   celle de la pièce validée, et son lieu s'il manque ; une fiche déjà classée n'est jamais changée. Pas pour une
   note de frais (la fiche est l'employeur). Rend vrai si la fiche a changé. */
function categorieFicheDepuisPiece(fiche, x){
  if (!fiche || fiche.categorie || !x.categorie || x.categorie === "À préciser" || estNoteFrais(x)) return false;
  Object.assign(fiche, {categorie: x.categorie, sousCategorie: x.sousCategorie || ""}, fiche.lieu ? {} : {lieu: x.lieu || ""});
  return true;
}
declarerEcran("justificatifs", {titre: "Justificatifs", rendre(c, etat){
  const tous = vivants("justificatifs").sort((a, b) => a.date < b.date ? 1 : -1);
  const aRapprocher = tous.filter(pieceOuverte);
  const nbValider = aRapprocher.filter(j => j.aValider).length;
  // File de travail : saisies à valider, sinon justificatifs ayant au moins une opération candidate à trancher
  const attente = nbValider ? aRapprocher.filter(j => j.aValider) : aRapprocher.filter(j => !j.reporte && candidats([j]).length);
  // Fiche refermée : on ne la rouvre pas d'office ; les autres restent proposées
  // Après « Fermer », l'écran reste sur la liste (plus d'ouverture d'office) jusqu'à ce qu'une ligne soit choisie
  let j = etat.choisi ? obtenir("justificatifs", etat.choisi) : etat.listeSeule ? null : attente.find(x => x.id !== etat.ferme);
  c.appendChild(entete("Justificatifs", (nbValider ? nbValider + " pièce(s) à valider (téléphone ou dépôt) · " : "") + aRapprocher.length + " à rapprocher · " + tous.length + " au total",
    [h("button", {onclick: async () => { const f = await choisirFichier("image/*,application/pdf", true); if (f?.length){ for (const x of f) await importerJustificatifPc(await lireFichier(x)); rafraichirEcran(); } }}, "Ajouter des tickets ou factures…"),
     h("button", {onclick: async () => { const nj = await creerJustificatif({type: "facture", date: aujourdhui(), montant: 0, origine: "pc", sansPiece: true}); etat.choisi = nj.id; message("Saisie sans pièce : complétez-la, puis « Enregistrer la saisie ». La pièce se joindra à réception."); rafraichirEcran(); }}, "Saisie sans pièce"),
     h("button", {class: "discret", onclick: () => { const n = rapprocherTout(); message(n + " rapprochement(s) fait(s) d'office ; les cas qui demandent votre accord sont proposés, avec leur motif."); rafraichirEcran(); }}, "Relancer le rapprochement"),
     h("button", {class: "discret", onclick: () => dialogueFiabiliteLecture()}, "Fiabilité de la lecture…"),
     h("button", {class: "discret", onclick: () => dialogueExporterPieces()}, "Exporter des pièces…")]));
  const anomalies = anomaliesRapprochement(), raisonDe = new Map(anomalies.filter(a => a.j && a.genre !== "fournisseur non reconnu").map(a => [a.j.id, a.raison]));
  const depuis = debutAnomalies();
  const champDepuis = champDate({value: depuis, onchange: e => { if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)){ modifierParametres({anomaliesDepuis: e.target.value}); rafraichirEcran(); } }});
  // Replié d'office pendant une saisie à valider ou une pièce ouverte : la file de travail passe avant
  const ouvert = etat.anomaliesOuvertes ?? !(nbValider || j);
  const parGenre = regrouper(anomalies, a => a.genre);
  const blocAnomalies = h("section", {class: "encadre", style: {margin: ".6rem 0"}}, h("h3", null, "Anomalies à traiter à la main : " + anomalies.length + " ",
      anomalies.length ? h("button", {class: "mini discret", onclick: () => { etat.anomaliesOuvertes = !ouvert; rafraichirEcran(); }}, ouvert ? "Replier" : "Déplier") : null),
    h("p", {class: "note"}, (anomalies.length ? [...parGenre].map(([g, l]) => l.length + " " + g).join(" · ") + ". " : "Aucune. ") + "Contrôle à partir du ", champDepuis,
      " (avant, les pièces n'étaient pas saisies au fil de l'eau). Les pièces dont le relevé n'est pas encore importé n'y figurent pas."),
    ouvert && anomalies.length ? tableau([{titre: "Date"}, {titre: "Anomalie"}, {titre: "Fournisseur ou libellé"}, {titre: "Montant", num: true}, {titre: "Piste"}, {titre: ""}], anomalies, {classe: "serre", limite: 60, ligne: a =>
      h("tr", {class: "cliquable" + (a.j && a.j === j ? " choisie" : ""), onclick: () => { if (a.j){ etat.choisi = a.j.id; rafraichirEcran(); window.scrollTo(0, 0); } else aller("operations", {compte: a.op.compte, mois: a.op.date.slice(0, 7), choisie: a.op.id}); }},
        h("td", null, dateFr(a.date)), h("td", null, a.genre), h("td", null, a.nom), h("td", {class: "num"}, euros(a.montant)), h("td", {class: "petit"}, a.raison),
        h("td", null, a.aReprendre ? h("button", {class: "mini primaire", title: "La pièce prend le montant de ce débit et lui est rattachée", onclick: async e => { e.stopPropagation();
            if (await confirmer("Donner à la pièce « " + a.nom + " » (" + dateFr(a.j.date) + (a.j.natureExacte ? ", " + a.j.natureExacte : "") + ") le montant du débit de " + euros(-a.aReprendre.montant) + " du " + dateFr(a.aReprendre.date) + " sur " + libelleCompte(a.aReprendre.compte) + ", et l'y rattacher ?", "Reprendre ce montant")){ a.j.montant = Math.abs(a.aReprendre.montant); lierPieceSaisie(a.j, a.aReprendre); message("Montant repris, pièce rattachée."); rafraichirEcran(); } }}, "Reprendre ce montant") : null,
          a.debit ? h("button", {class: "mini primaire", title: "Rattacher cette pièce à ce débit ; son moyen de paiement devient celui du relevé", onclick: async e => { e.stopPropagation();
            const ch = changementsRapprochement([a.j], a.debit);
            if (await confirmer("Rattacher la pièce « " + a.nom + " » de " + euros(a.j.montant) + " (" + dateFr(a.j.date) + ", " + (a.j.carte ? libelleMoyen(a.j.carte) : "sans moyen de paiement") + ") au débit « " + a.debit.libelle + " » du " + dateFr(a.debit.date) + " sur " + libelleCompte(a.debit.compte) + " ?" + (ch.length ? " L'opération changera : " + ch.join(" ; ") + "." : ""), "Rattacher")){ lierPieceSaisie(a.j, a.debit); message("Pièce rattachée."); rafraichirEcran(); } }}, "Rattacher à ce débit") : null,
          a.piece ? h("button", {class: "mini primaire", title: "Rattacher cette pièce à ce débit malgré l'écart de montant", onclick: async e => { e.stopPropagation();
            const ecart = Math.abs(a.op.montant) - a.piece.montant;
            if (await confirmer("Rapprocher la pièce « " + (a.piece.commercantNom || a.piece.raisonSociale || "?") + " » de " + euros(a.piece.montant) + " (" + dateFr(a.piece.date) + ") du débit « " + a.nom + " » de " + euros(-a.op.montant) + " (" + dateFr(a.op.date) + ") ? Écart de " + eurosSigne(ecart) + " : le relevé fait foi pour les comptes, la pièce garde son montant." + ((a.piece.ventilationPrevue || []).length && estArrondiSolidaire(-a.op.montant, a.piece.montant) ? " La ventilation du ticket est gardée, l'écart compté en don (arrondi solidaire)." : ""), "Rapprocher")){ rapprocherAvecEcart(a.piece, a.op); message("Rapproché, écart de " + eurosSigne(ecart) + " noté sur la pièce."); rafraichirEcran(); } }}, "Rapprocher quand même") : null,
          a.op ? h("button", {class: "mini discret", title: "Ne plus signaler ce débit (péage, abonnement, achat sans ticket…)", onclick: e => { e.stopPropagation(); enregistrer("operations", Object.assign(a.op, {sansPiece: true})); rafraichirEcran(); }}, "Pas de pièce") : null,
          a.op && a.op.commercant ? h("button", {class: "mini discret", title: "Ne plus signaler les débits de ce fournisseur (péages, abonnements…) ; réversible dans sa fiche", onclick: e => { e.stopPropagation(); const f = obtenir("commercants", a.op.commercant); if (f){ enregistrer("commercants", Object.assign(f, {sansPiece: true})); rafraichirEcran(); } }}, "Jamais pour ce fournisseur") : null))}) : null);
  const sures = propositionsSures();
  if (sures.length) c.appendChild(h("div", {class: "outils", style: {margin: ".4rem 0"}}, h("span", {class: "discret"}, sures.length + " rapprochement(s) sûr(s) attendent votre accord (ils changeraient fournisseur ou catégorie). "),
    h("button", {class: "mini primaire", onclick: () => validerPropositionsSures(sures)}, "Les relire et valider…")));
  if (!j && etat.listeSeule && attente.length){
    c.appendChild(h("div", {class: "outils", style: {margin: ".4rem 0"}}, h("span", {class: "discret"}, attente.length + " pièce(s) " + (nbValider ? "à valider" : "avec une opération candidate à trancher") + ". Cliquez sur une ligne pour l'ouvrir, ou "),
      h("button", {class: "mini", onclick: () => { etat.listeSeule = false; etat.ferme = null; rafraichirEcran(); }}, "Reprendre la file")));
  } else if (!j){
    c.appendChild(h("p", {class: "vide"}, aRapprocher.length ? "Rien à valider ni à trancher : " + aRapprocher.length + " justificatif(s) attendent leur opération au relevé. Cliquez sur une ligne pour l'ouvrir." : "Aucun justificatif à rapprocher."));
  } else c.appendChild(ecranRapprochement(j, etat, attente));
  c.appendChild(blocAnomalies);
  // Recherche dans la liste (demande du 30/11/2026) : fournisseur, raison sociale ou enseigne lues, nature exacte,
  // texte lu, montant (« 5,99 », « 5.99 » ou « 5 »), date ; même comportement que l'écran Opérations
  const recherche = h("input", {type: "search", placeholder: "Rechercher (fournisseur, nature, texte lu, montant, date…)", value: etat.recherche || "", style: {width: "22rem"}});
  let minuterie = 0;
  recherche.addEventListener("input", () => { clearTimeout(minuterie); minuterie = setTimeout(() => { etat.recherche = recherche.value; rafraichirEcran(); setTimeout(() => { const r = document.querySelector("#contenu input[type=search]"); if (r){ r.focus(); r.setSelectionRange(r.value.length, r.value.length); } }, 0); }, 250); });
  const visibles = filtrerJustificatifs(tous, etat.recherche);
  c.appendChild(h("div", {class: "outils", style: {marginTop: "1rem", justifyContent: "space-between"}}, h("h2", {style: {margin: 0}}, "Tous les justificatifs" + (etat.recherche ? " · " + visibles.length + " trouvé(s)" : "")), recherche));
  c.appendChild(tableau([{titre: "Date", cle: x => x.date}, {titre: "Type"}, {titre: "Fournisseur", cle: x => x.commercantNom || ""}, {titre: "Nature exacte"}, {titre: "Montant", num: true, cle: x => x.montant},
    {titre: "Origine"}, {titre: "Statut", cle: x => x.statut}], visibles, {vide: "Aucun justificatif ne correspond.", classe: "serre", limite: 200, ligne: x => h("tr", {class: "cliquable" + (x === j ? " choisie" : ""), onclick: () => { etat.choisi = x.id; rafraichirEcran(); window.scrollTo(0, 0); }},
      h("td", null, dateFr(x.date)), h("td", null, TYPES_JUSTIF[x.type] || ""), h("td", null, (x.commercant && obtenir("commercants", x.commercant)?.nom) || x.commercantNom || x.raisonSociale || "—"), h("td", null, x.natureExacte || ""), h("td", {class: "num"}, euros(x.montant)),
      h("td", null, x.origine === "mobile" ? "téléphone" : x.origine === "depot" ? "dépôt" : x.sansPiece ? "PC, sans pièce" : "PC"), h("td", null, x.statut === "engagement" ? h("span", {class: "discret"}, x.dateSignature ? "devis signé le " + dateCourte(x.dateSignature) : "devis à l'étude") : x.statut === "rapproche" ? h("span", {class: "pos"}, "rapproché") : pieceClose(x) ? h("span", {class: "discret", title: "Antérieure au début du contrôle des anomalies : considérée comme réglée"}, "close") : h("span", {class: "neg"}, x.aValider ? "à valider" : estNoteFrais(x) ? "remboursement attendu" : raisonDe.has(x.id) ? "anomalie" : x.datePaiement ? "payée le " + dateCourte(x.datePaiement) + ", attend le relevé" : projetDePiece(x) ? "à payer" : "attend le relevé")))}));
}});

/* Validation en lot des rapprochements sûrs : chaque ligne montre la pièce, l'opération et ce qui changerait ;
   on décoche ceux qu'on veut regarder à part. Rien n'est fait sans « Valider ». */
async function validerPropositionsSures(sures){
  const cases = sures.map(() => h("input", {type: "checkbox", checked: true}));
  const nomPiece = j => (j.commercant && obtenir("commercants", j.commercant)?.nom) || j.commercantNom || j.raisonSociale || "—";
  const corps = h("div", null, h("p", {class: "note"}, "Montant exact et opération unique pour chacun. Décochez ceux à examiner un par un."),
    h("table", {class: "serre", style: {width: "100%"}}, h("tbody", null, sures.map((s, i) => h("tr", null, h("td", null, cases[i]),
      h("td", null, dateCourte(s.js[0].date) + " · " + s.js.map(nomPiece).join(" + ")), h("td", null, h("span", {class: "libbanque"}, s.op.libelle)),
      h("td", {class: "num"}, euros(s.op.montant)), h("td", {class: "petit"}, s.changements.join(" ; ") || "—"))))));
  const ok = await dialogue({titre: "Rapprochements sûrs à valider (" + sures.length + ")", large: true, corps,
    actions: [{libelle: "Annuler", classe: "discret", valeur: false}, {libelle: "Valider les cochés", classe: "primaire", valeur: true}]});
  if (!ok) return;
  let n = 0;
  sures.forEach((s, i) => { if (cases[i].checked && obtenir("operations", s.op.id) && s.js.every(j => j.statut === "a_rapprocher")){ lier(s.js, s.op, false); n++; } });
  message(n + " rapprochement(s) validé(s).");
  rafraichirEcran();
}

/* Pièces déjà enregistrées qui pourraient être la même : même montant à 45 jours près, ou même fournisseur
   à 45 jours près, ou même numéro de facture. Sert à la validation d'une pièce lue automatiquement. */
function piecesVoisines(j){
  return vivants("justificatifs").filter(x => x.id !== j.id && x.groupe !== j.id && !x.aValider && x.date && j.date && Math.abs(ecartJours(x.date, j.date)) <= 45
    && ((j.montant && Math.abs((x.montant || 0) - j.montant) < 0.01) || (j.commercant && x.commercant === j.commercant) || (j.numero && x.numero === j.numero))).slice(0, 3);
}
/* Corrections en cours d'une fiche, pas encore enregistrées : gardées d'un écran à l'autre (constat du 04/12/2026 :
   la date corrigée disparaissait quand on allait vérifier un fournisseur, et la pièce était validée avec la date mal
   lue). Jamais écrites dans le livre : effacées à l'enregistrement ou par « Fermer ✕ ».
   Gardées aussi dans la mémoire de session du navigateur (demande de l'auteur, 21/12/2026) : le rechargement qui
   installe une nouvelle version les effaçait. Elles y sont en clair, hors du livre chiffré, jusqu'à la fermeture de
   la fenêtre de l'application ; réserve exposée à l'auteur, qui a choisi de les garder. */
class BrouillonsSession extends Map {
  constructor(cle){
    super(); this.cle = cle;
    try { for (const [k, v] of JSON.parse(sessionStorage.getItem(cle) || "[]")) super.set(k, v); } catch (e) {}
  }
  ecrire(){ try { if (this.size) sessionStorage.setItem(this.cle, JSON.stringify([...this])); else sessionStorage.removeItem(this.cle); } catch (e) {} }
  set(k, v){ super.set(k, v); if (this.cle) this.ecrire(); return this; }
  delete(k){ const r = super.delete(k); if (r) this.ecrire(); return r; }
}
const BROUILLONS_JUSTIF = new BrouillonsSession("bf_brouillons_justif");
function ecranRapprochement(j, etat, attente){
  const groupe = j.groupe ? vivants("justificatifs").filter(x => x.groupe === j.groupe) : [j];
  const idx = attente.indexOf(j);
  const bloc = h("div");
  // Date de l'en-tête : suit la date corrigée dans la saisie, avant même l'enregistrement
  const dateEntete = h("span", null, dateFr(j.date));
  bloc.appendChild(h("div", {class: "outils", style: {justifyContent: "space-between", marginBottom: ".6rem"}},
    h("div", null, h("strong", null, (groupe.length > 1 ? "Achat groupé · " : "") + (j.origine === "mobile" ? "Saisie du téléphone" : j.origine === "depot" ? "Pièce du dossier de dépôt" : j.sansPiece ? "Saisie sans pièce" : "Pièce ajoutée sur le PC") + " du ", dateEntete),
      j.statut === "rapproche" ? h("span", {class: "pos"}, " · rapproché") : null, j.aValider ? h("span", {class: "neg"}, " · à valider : vérifiez et corrigez, puis « Valider la saisie »") : null,
      j.aValider ? piecesVoisines(j).map(x => h("div", {class: "note"}, "Peut-être déjà saisie : " + (x.commercantNom || x.raisonSociale || "fournisseur ?") + ", " + euros(x.montant) + " du " + dateFr(x.date)
        + (x.natureExacte ? " (« " + x.natureExacte + " »)" : "") + ". Si c'est la même pièce, supprimez celle-ci.")) : null),
    idx >= 0 ? h("div", {class: "outils"}, h("button", {class: "discret", disabled: idx <= 0, onclick: () => { etat.choisi = attente[idx - 1].id; rafraichirEcran(); }}, "‹ Précédent"),
      h("span", {class: "discret"}, (idx + 1) + " sur " + attente.length),
      h("button", {class: "discret", disabled: idx >= attente.length - 1, onclick: () => { etat.choisi = attente[idx + 1].id; rafraichirEcran(); }}, "Suivant ›")) : null,
    h("button", {class: "discret", title: "Refermer la fiche sans rien enregistrer (les corrections en cours sont abandonnées)", onclick: () => { for (const x of groupe) BROUILLONS_JUSTIF.delete(x.id); etat.choisi = null; etat.ferme = j.id; etat.listeSeule = true; rafraichirEcran(); }}, "Fermer ✕")));
  const grille = h("div", {class: "trois rappro"});
  // 1. Pièces
  const pieces = h("section", null, h("h2", null, groupe.length > 1 ? "Tickets" : "Pièce"));
  for (const x of groupe){
    const cadre = h("div", {class: "ticket", style: {marginBottom: ".6rem"}}, h("span", {class: "discret"}, "chargement…"));
    pieces.appendChild(cadre);
    lirePiece(x.id).then(p => { vider(cadre); if (!p) cadre.append(h("span", {class: "discret"}, x.sansPiece ? "pièce attendue" : "pièce absente sur cet appareil"), h("br"),
        h("button", {class: "mini", style: {marginTop: ".4rem"}, onclick: async () => {
          const f = await choisirFichier("image/*,application/pdf", false); if (!f) return;
          const lu = await lireFichier(f);
          await enregistrerPiece(x.id, lu.octets, lu.genre === "image" ? lu.mime : "application/pdf");
          const t = lu.texte ? extraireTicket(lu.texte) : null;
          Object.assign(x, {sansPiece: false}, t?.numero && !x.numero ? {numero: t.numero} : {}, t?.texte && !x.texteOCR ? {texteOCR: t.texte} : {});
          enregistrer("justificatifs", x); message("Pièce jointe" + (t?.numero ? " (facture n° " + t.numero + ")" : "") + "."); rafraichirEcran();
        }}, "Joindre la pièce…"));
      else if (p.mime === "application/pdf") cadre.appendChild(h("a", {href: URL.createObjectURL(new Blob([p.octets], {type: p.mime})), target: "_blank", rel: "noopener"}, "Ouvrir le PDF"));
      else cadre.appendChild(h("img", {src: URL.createObjectURL(new Blob([p.octets], {type: p.mime})), alt: "Ticket"})); }).catch(() => { vider(cadre).appendChild(h("span", {class: "discret"}, "pièce illisible")); });
  }
  grille.appendChild(pieces);
  // 2. Lecture et saisie
  const saisie = h("section", null, h("h2", null, "Lecture et saisie"));
  const champsParJ = [];
  let repris = false;
  groupe.forEach((x, k) => {
    if (groupe.length > 1) saisie.appendChild(h("h3", null, "Ticket " + (k + 1)));
    const type = selection(Object.entries(TYPES_JUSTIF), x.type);
    const montant = h("input", {type: "text", value: nombre(x.montant)});
    const date = champDate({value: x.date});
    // Fournisseur : liste déroulante des fournisseurs enregistrés (par catégorie), ou « Nouveau fournisseur… »
    const cm = h("input", {type: "text", value: x.commercantNom || "", autocomplete: "off", placeholder: "nom du nouveau fournisseur"});
    const fiches = vivants("commercants").filter(f => f.nom).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
    const connu = (x.commercant && obtenir("commercants", x.commercant)) || fiches.find(f => norm(f.nom) === norm(x.commercantNom || ""));
    const selF = h("select", null, h("option", {value: ""}, "— choisir un fournisseur —"),
      [...new Set(fiches.map(f => f.categorie || "Sans catégorie"))].sort((a, b) => a.localeCompare(b, "fr")).map(g => h("optgroup", {label: g},
        fiches.filter(f => (f.categorie || "Sans catégorie") === g).map(f => h("option", {value: f.id, selected: connu?.id === f.id}, f.nom)))),
      h("option", {value: "__nouveau__", selected: !connu && !!x.commercantNom}, "Nouveau fournisseur…"));
    cm.hidden = !!connu || !x.commercantNom;
    const listeF = selF;
    const nat = h("input", {type: "text", value: x.natureExacte || "", placeholder: "ce qui a été acheté"});
    const num = h("input", {type: "text", value: x.numero || "", placeholder: "n° de facture", style: {width: "12rem"}});
    const fiche = x.commercant ? obtenir("commercants", x.commercant) : null;
    const sugg = h("div", {class: "suggestions", style: {margin: ".2rem 0 .3rem 8rem"}});
    for (const [n] of Object.entries(fiche?.natures || {}).sort((a, b) => b[1] - a[1]).slice(0, 4)) sugg.appendChild(h("button", {onclick: () => { nat.value = n; }}, n));
    const cat = selectionCategorie(x.categorie || fiche?.categorie || "", x.sousCategorie || fiche?.sousCategorie || "");
    const lieu = selectionLieu(x.lieu || fiche?.lieu || "");
    selF.addEventListener("change", () => {
      if (selF.value === "__nouveau__"){ cm.hidden = false; cm.value = ""; cm.focus(); return; }
      const f = obtenir("commercants", selF.value); cm.hidden = true; cm.value = f ? f.nom : "";
      if (f?.categorie && cat.value.startsWith("À préciser")){ const v = f.categorie + "|" + (f.sousCategorie || ""); if ([...cat.options].some(o => o.value === v)) cat.value = v; }
      if (f?.lieu && !lieu.value) lieu.value = f.lieu;
    });
    const carte = selection([["", "—"], ...vivants("comptes").filter(c => c.type === "carte" && c.carte !== "LCL-NV").map(c => [c.carte, c.nom]),
      ...comptesDeType("courant").flatMap(c => [["CPT:" + c.id, "Virement ou prélèvement · " + c.nom], ["CHQ:" + c.id, "Chèque · " + c.nom]]), ["ESPECES", "Espèces"]], x.carte || "");
    const cheque = h("input", {type: "text", inputmode: "numeric", value: x.cheque || "", placeholder: "n° du chèque", style: {width: "9rem"}});
    const ligneCheque = h("div", {class: "champ-ocr", hidden: !String(x.carte || "").startsWith("CHQ:")}, h("label", null, "N° de chèque"), cheque, h("span", {class: "confiance"}, "pour le rapprochement"));
    // Virement émis ou chèque remis : date du paiement (la facture n'est plus « à payer » ; le relevé confirmera)
    const signeLe = champDate({value: x.dateSignature || ""});
    const ligneSigne = h("div", {class: "champ-ocr", hidden: x.type !== "engagement"}, h("label", null, "Signé le"), signeLe, h("span", {class: "confiance"}, "vide = devis à l'étude ; signé = engagement suivi dans Projets"));
    // Fournisseurs associés : cotraitants d'une même mission (architecte associé…) dont les factures et paiements s'imputent au devis
    const associes = new Set(x.fournisseursAssocies || []);
    const pastilles = h("span", {class: "pile"});
    const ajoutAssocie = selection([["", "Ajouter un fournisseur associé…"], ...vivants("commercants").filter(c => c.id !== x.commercant).sort((a, b) => (a.nom || "").localeCompare(b.nom || "", "fr")).map(c => [c.id, c.nom])], "");
    const dessinerAssocies = () => { vider(pastilles); for (const id of associes) pastilles.appendChild(h("span", {class: "petit", style: {marginRight: ".6rem"}}, obtenir("commercants", id)?.nom || "?", " ",
      h("button", {class: "mini discret", title: "Retirer", onclick: () => { associes.delete(id); dessinerAssocies(); }}, "×"))); pastilles.appendChild(ajoutAssocie); };
    ajoutAssocie.addEventListener("change", () => { if (ajoutAssocie.value){ associes.add(ajoutAssocie.value); ajoutAssocie.value = ""; dessinerAssocies(); } });
    dessinerAssocies();
    const ligneAssocies = h("div", {class: "champ-ocr", hidden: x.type !== "engagement"}, h("label", null, "Fournisseurs associés"), pastilles, h("span", {class: "confiance"}, "leurs factures et paiements, depuis la date du devis, s'imputent à ce devis"));
    type.addEventListener("change", () => { ligneSigne.hidden = type.value !== "engagement"; ligneAssocies.hidden = type.value !== "engagement"; });
    const payeeLe = champDate({value: x.datePaiement || ""});
    const direct = v => /^(CPT|CHQ):/.test(v || "");
    const lignePayee = h("div", {class: "champ-ocr", hidden: !direct(x.carte) || estNoteFrais(x)}, h("label", null, "Payée le"), payeeLe, h("span", {class: "confiance"}, "vide = à payer ; la dépense compte ce mois-là"));
    carte.addEventListener("change", () => { ligneCheque.hidden = !carte.value.startsWith("CHQ:"); lignePayee.hidden = !direct(carte.value) || estNoteFrais({type: type.value}); });
    const ligneOcr = (lib, ctl, conf) => h("div", {class: "champ-ocr"}, h("label", null, lib), ctl, h("span", {class: "confiance"}, conf || ""));
    // Note de frais : le moyen de paiement devient le compte sur lequel le remboursement est attendu
    const libPaye = () => estNoteFrais({type: type.value}) ? "Remboursé sur" : "Payé avec";
    const ligneCarte = ligneOcr(libPaye(), carte, [x.carte4 ? "carte ****" + x.carte4 : "", ticketNommeAmex(x) && x.carte !== "AMEX" ? "le ticket nomme American Express" : ""].filter(Boolean).join(" · "));
    type.addEventListener("change", () => { ligneCarte.querySelector("label").textContent = libPaye(); });
    // Avis sur la date, recalculé à chaque correction du champ (constaté le 30/11/2026 : une date d'arrêté de comptes
    // lue à la place de la date du document laissait « plus de 9 mois avant la saisie » après correction)
    const avisDate = iso => iso && iso < ajouterJours((x.cree || aujourdhui()).slice(0, 10), -270) ? h("span", {class: "neg"}, "plus de 9 mois avant la saisie : à vérifier")
        : alerteDateLue(iso, x.photoLe) ? h("span", {class: "neg"}, alerteDateLue(iso, x.photoLe)) : x.heure ? "heure " + x.heure : "";
    const ligneDate = ligneOcr("Date", date, avisDate(x.date));
    date.addEventListener("change", () => { const iso = date.value; if (!iso) return; vider(ligneDate.querySelector(".confiance")).append(avisDate(iso));
      if (k === 0) dateEntete.textContent = dateFr(iso); });
    // Montant contredit par le détail du ticket : signalé, et corrigé d'un clic
    const ligneMontant = ligneOcr("Montant", montant, "");
    const majMontant = () => { const z = vider(ligneMontant.querySelector(".confiance")), c = totalContredit(x.texteRelu || x.texteOCR, lireMontant(montant.value));
      if (!c) return z.append(x.origine === "mobile" || x.sansPiece ? "saisi" : "lu");
      z.append(h("span", {class: "neg"}, "le détail du ticket donne " + euros(c) + " "), h("button", {type: "button", class: "mini", onclick: () => { montant.value = nombre(c); for (const e of ["input", "change"]) montant.dispatchEvent(new Event(e)); }}, "Mettre " + euros(c))); };
    montant.addEventListener("change", majMontant);
    saisie.append(ligneOcr("Type", type, "reconnu"), ligneMontant, ligneDate, ligneOcr("N° de facture", num, x.numero ? "lu" : ""),
      ligneOcr("Raison sociale lue", h("input", {type: "text", value: x.raisonSociale || "", readonly: true}), "lu, conservé"),
      ligneOcr("Fournisseur", h("span", {class: "pile"}, listeF, cm), connu && x.fournisseurDevine ? h("span", {class: "neg"}, "deviné dans le texte de la pièce : à confirmer") : connu ? "fichier des fournisseurs" : x.commercantNom ? (x.origine === "mobile" ? "provisoire, saisi sur le téléphone : à confirmer" : "nouveau, lu sur la pièce") : ""), ligneOcr("Nature exacte", nat, ""), sugg,
      // Pièce ventilée : les parts prennent la place de la catégorie, qu'elles remplacent (demande du 03/12/2026 : la
      // ventilation doit se voir au moment de valider, pas dans un encadré sous les boutons)
      (x.ventilationPrevue || []).length ? ligneOcr("Ventilation", h("div", null, (cat.hidden = true, cat),
          h("table", {class: "serre", style: {width: "100%"}}, h("tbody", null, x.ventilationPrevue.map(v => h("tr", null,
            h("td", {class: "num", style: {whiteSpace: "nowrap"}}, euros(Math.abs(v.montant))), h("td", null, v.categorie + " › " + (v.sousCategorie || "")), h("td", {class: "petit discret"}, v.natureExacte || ""))))),
          h("div", {class: "petit discret"}, x.ventilationPrevue.length + " parts, reportées sur l'opération au rapprochement")), "")
        : ligneOcr("Catégorie", cat, fiche?.categorie ? "par défaut du fournisseur" : ""), ligneOcr("Lieu", lieu, ""), ligneCarte, ligneCheque, lignePayee, ligneSigne, ligneAssocies);
    champsParJ.push({x, type, montant, date, cm, selF, nat, cat, lieu, carte, cheque, num, payeeLe, signeLe, associes});
    // Corrections en cours : reprises si l'on revient sur la fiche, notées à chaque frappe
    const ctl = {type, montant, date, selF, cm, nat, cat, lieu, carte, cheque, num, payeeLe, signeLe};
    const br = BROUILLONS_JUSTIF.get(x.id);
    if (br){
      for (const [k, v] of Object.entries(br)) if (ctl[k]) ctl[k].value = v;
      cm.hidden = selF.value !== "__nouveau__";
      for (const c of [date, carte, type]) c.dispatchEvent(new Event("change"));
      repris = true;
    }
    majMontant();
    const noter = () => {
      const avant = BROUILLONS_JUSTIF.get(x.id) || {};
      const v = Object.fromEntries(Object.entries(ctl).map(([k, c]) => [k, c.value]));
      for (const k of ["date", "payeeLe", "signeLe"]) if (!v[k] && avant[k]) v[k] = avant[k];   // date en cours de frappe : la précédente reste
      BROUILLONS_JUSTIF.set(x.id, v);
    };
    for (const c of Object.values(ctl)){ c.addEventListener("input", noter); c.addEventListener("change", noter); }
    sugg.addEventListener("click", () => setTimeout(noter));
  });
  if (repris) saisie.insertBefore(h("p", {class: "note neg"}, "Corrections non enregistrées reprises (date, fournisseur…) : vérifiez-les, puis « " + (j.aValider ? "Valider la saisie" : "Enregistrer la saisie") + " »."), saisie.children[1] || null);
  const enregistrerSaisie = () => {
    const aliasAProposer = [], aRanger = [];
    for (const f of champsParJ){
      const ancienNom = f.x.commercantNom;
      if (!dateSaisieOk(f.date, "Date")) return false;
      if (/^(CPT|CHQ):/.test(f.carte.value) && !dateSaisieOk(f.payeeLe, "Payée le", true)) return false;
      if (f.type.value === "engagement" && !dateSaisieOk(f.signeLe, "Signé le", true)) return false;
      // Devis : un engagement, jamais un paiement ; il quitte le rapprochement (et le retrouve s'il redevient une pièce de paiement)
      if (f.type.value === "engagement"){ if ((f.x.operations || []).length) delier(f.x); Object.assign(f.x, {statut: "engagement", operations: [], dateSignature: f.signeLe.value || "", fournisseursAssocies: [...f.associes]}); }
      else if (f.x.statut === "engagement") Object.assign(f.x, {statut: "a_rapprocher", dateSignature: ""});
      Object.assign(f.x, {type: f.type.value, montant: Math.abs(lireMontant(f.montant.value) || 0), date: f.date.value, commercantNom: f.cm.value.trim(), natureExacte: f.nat.value.trim(),
        lieu: f.lieu.value, numero: cleNumero(f.num.value), fournisseurProvisoire: false, aValider: false, carte: f.carte.value, cheque: f.carte.value.startsWith("CHQ:") ? f.cheque.value.replace(/\D/g, "") : "", datePaiement: /^(CPT|CHQ):/.test(f.carte.value) ? f.payeeLe.value || "" : ""}, valeurCategorie(f.cat));
      if (f.x.categorie === "À préciser") f.x.categorie = "";
      // Le fournisseur est créé (ou rattaché) à la validation, y compris un nom resté provisoire
      // Fiche choisie dans la liste : prise telle quelle. « Nouveau fournisseur… » : fiche de ce nom, sinon une
      // fiche NEUVE ; jamais le renommage de la fiche attachée jusque-là (le 04/11, une fiche proposée à tort pour
      // une note de frais avait ainsi pris le nom de l'employeur). Renommer une fiche se fait dans Fournisseurs.
      const choisie = f.selF.value && f.selF.value !== "__nouveau__" ? obtenir("commercants", f.selF.value) : null;
      if (choisie){ f.x.commercantNom = choisie.nom; }
      if (f.x.commercantNom && (f.x.commercantNom !== ancienNom || !f.x.commercant || (choisie && choisie.id !== f.x.commercant) || f.selF.value === "__nouveau__")){
        let fiche = choisie || vivants("commercants").find(c => norm(c.nom) === norm(f.x.commercantNom));
        if (!fiche) fiche = enregistrer("commercants", {nom: f.x.commercantNom, alias: [], stats: {}, natures: {}});
        f.x.commercant = fiche.id; invaliderIndex();
      }
      // Nom lu sur la pièce, nouveau pour la fiche : proposé comme alias, jamais ajouté sans accord
      const ficheFinale = f.x.commercant ? obtenir("commercants", f.x.commercant) : null;
      if (categorieFicheDepuisPiece(ficheFinale, f.x)){ enregistrer("commercants", ficheFinale); invaliderIndex(); }
      if (ficheFinale && f.x.raisonSociale && nomPlausible(f.x.raisonSociale) && !estBanqueTerminal(f.x.raisonSociale) && cleLibelle(f.x.raisonSociale)
        && !(ficheFinale.alias || []).includes(cleLibelle(f.x.raisonSociale)) && norm(ficheFinale.nom) !== norm(f.x.raisonSociale) && !f.x.aliasRefuse)
        aliasAProposer.push({fiche: ficheFinale, nom: f.x.raisonSociale, x: f.x});
      f.x.fournisseurDevine = false;
      enregistrer("justificatifs", f.x);
      BROUILLONS_JUSTIF.delete(f.x.id);
      if (f.x.fichierArchive) aRanger.push(f.x);   // nom de la convention et dossier qui revient (rien à faire s'ils sont déjà bons)
      if (apprendreChiffresCarte(f.x.carte4, f.x.carte)) message("Mémorisé : carte ****" + String(f.x.carte4).slice(-4) + " = " + libelleMoyen(f.x.carte) + ".");
      if (f.x.carte === "ESPECES" && !estNoteFrais(f.x) && !(f.x.operations || []).length) creerOperationEspeces(f.x);
    }
    // Questions posées après l'enregistrement (la saisie est déjà sauvée, quelle que soit la réponse)
    (async () => {
      // Fichier rangé : renommé selon la convention, et déplacé si la catégorie ou le type le demande
      for (const x of aRanger){
        const r = await reclasserFichierPiece(x);
        if (r?.chemin) message("Fichier rangé : " + r.chemin + ".");
        else if (r?.erreur) message("Fichier non déplacé : " + r.erreur + ". À ranger à la main.", true);
      }
      for (const p of aliasAProposer){
        if (await confirmer("Ajouter « " + p.nom + " » (raison sociale lue sur la pièce) aux alias de la fiche « " + p.fiche.nom + " » ? La fiche garde son nom « " + p.fiche.nom + " » ; les prochaines pièces portant cette raison sociale y seront rattachées sans question.", "Ajouter l'alias")){
          if (ajouterAlias(p.fiche, p.nom)) message("Retenu : « " + p.nom + " » = " + p.fiche.nom + ".");
        } else enregistrer("justificatifs", Object.assign(p.x, {aliasRefuse: true}));
      }
    })();
  };
  saisie.appendChild(h("div", {class: "outils", style: {marginTop: ".6rem"}}, h("button", {class: "mini" + (j.aValider ? " primaire" : ""), onclick: () => { const v = groupe.some(x => x.aValider); if (enregistrerSaisie() === false) return;
      if (v){ const n = rapprocherTout(); message("Saisie validée" + ((j.ventilationPrevue || []).length ? ", ventilée en " + j.ventilationPrevue.length + " parts" : "") + (n ?" ; " + n + " rapprochement(s) fait(s) d'office." : "."));
        // Saisie suivante à valider, sinon justificatif suivant
        const suivant = attente.find(x => x.aValider && !groupe.includes(x)) || attente[idx + 1]; etat.choisi = suivant ? suivant.id : null;
      } else if (groupe.some(x => x.statut === "a_rapprocher")){
        // Une correction (moyen de paiement, montant, date) peut faire trouver le débit : rapprochement relancé (25/11/2026)
        const n = rapprocherTout(); const reste = groupe.some(x => obtenir("justificatifs", x.id)?.statut === "a_rapprocher");
        message("Saisie enregistrée" + (!reste ? " et rapprochée." : (obtenir("justificatifs", j.id)?.propositions || []).length ? " ; débit trouvé, à confirmer ci-contre." : ".") + (n > 1 ? " " + n + " rapprochement(s) fait(s) d'office." : ""));
        etat.choisi = reste ? j.id : null;
      } else { message("Saisie enregistrée."); etat.choisi = null; } rafraichirEcran(); }}, j.aValider ? "Valider la saisie" : "Enregistrer la saisie"),
    // Ventiler dès la reprise du ticket (30/11/2026) : la ventilation est gardée sur la pièce et reportée sur l'opération
    // au rapprochement ; une fois rapprochée, la pièce se ventile depuis l'opération (écran Opérations, « Ventiler… »)
    // Pièce à valider (constat du 03/12/2026) : l'enregistrement préalable la sortait de la file « à valider », et l'écran
    // passait à la saisie suivante après la ventilation ; elle reste à valider et à l'écran, jusqu'à « Valider la saisie »
    // Montant encore nul (pièce illisible, montant saisi à la main, constat du 21/12/2026) : le bouton manquait, la
    // condition lisant le montant enregistré et non celui de la fiche ; il est vérifié après l'enregistrement
    j.statut === "a_rapprocher" && !estNoteFrais(j) && j.type !== "devis" && (j.texteOCR || !j.sansPiece) ? h("button", {class: "mini", onclick: async () => {
      const resteAValider = groupe.filter(x => x.aValider);
      if (enregistrerSaisie() === false) return;
      if (!(obtenir("justificatifs", j.id)?.montant > 0)){ for (const x of resteAValider) enregistrer("justificatifs", Object.assign(x, {aValider: true})); rafraichirEcran(); return message("Indiquez d'abord le montant du ticket.", true); }
      for (const x of resteAValider) enregistrer("justificatifs", Object.assign(x, {aValider: true}));
      etat.choisi = j.id;
      const x = obtenir("justificatifs", j.id);
      await ventilerDepuisTicket({montant: -Math.abs(x.montant), categorie: x.categorie || "À préciser", sousCategorie: x.sousCategorie || "", lieu: x.lieu || "", nature: x.nature || natureParDefaut(x.categorie)}, {justificatif: x});
    }}, (j.ventilationPrevue || []).length ? "Ventilation prévue : " + j.ventilationPrevue.length + " parts (modifier…)" : "Ventiler le ticket…") : null,
    h("button", {class: "mini danger", onclick: async () => { if (await confirmer("Supprimer ce justificatif ?", "Supprimer", true)){ for (const x of groupe){ delier(x); supprimer("justificatifs", x.id); } etat.choisi = null; rafraichirEcran(); } }}, "Supprimer")));
  if (j.texteOCR) saisie.appendChild(h("details", {style: {marginTop: ".5rem"}}, h("summary", {class: "petit"}, "Texte lu sur la pièce"), h("div", {class: "texte-brut"}, j.texteOCR)));
  grille.appendChild(saisie);
  // 3. Candidats
  const cand = h("section", null, h("h2", null, j.statut === "engagement" ? "Suivi du devis" : "Opérations candidates"));
  if (j.statut === "engagement"){
    const p = projetDePiece(j); const s = p ? suiviDevis(p).find(x => x.devis.id === j.id) : null;
    cand.append(h("p", null, j.dateSignature ? "Devis signé le " + dateFr(j.dateSignature) + " : un engagement, pas un paiement." : "Devis à l'étude : ni engagement, ni paiement."),
      s && s.signe ? h("p", null, "Facturé " + euros(s.facture || 0, 0) + " · payé " + euros(s.paye || 0, 0) + " · reste " + euros(s.reste, 0) + " (Projets › " + p + ")") : null,
      p ? h("button", {class: "discret", onclick: () => aller("projets", {projet: p})}, "Voir le projet") : h("p", {class: "note"}, "Aucun projet ne porte sa catégorie : choisissez la catégorie du projet pour le suivre dans Projets."));
  } else if (j.statut === "rapproche"){
    const op = obtenir("operations", (j.operations || [])[0]);
    cand.append(h("p", null, "Rapproché de : ", op ? libelleCompte(op.compte) + " · " + dateFr(op.date) + " · " + op.libelle + " · " + euros(op.montant) : "—"),
      j.auto ? h("p", {class: "note"}, "Rapprochement fait d'office" + (j.rapprocheLe ? " le " + dateFr(j.rapprocheLe.slice(0, 10)) : "") + " : à défaire s'il ne correspond pas au relevé.") : null,
      h("button", {class: "discret", onclick: () => { for (const x of groupe) delier(x); rafraichirEcran(); }}, "Défaire le rapprochement"));
  } else {
    // Liste redessinée à chaque correction du montant, de la date, du type ou du moyen de paiement, sur un aperçu
    // des pièces portant les valeurs saisies (constaté le 30/11/2026 : elle cherchait encore le montant lu après correction)
    const zone = h("div"); cand.appendChild(zone);
    const apercu = () => champsParJ.map(f => {
      const m = lireMontant(f.montant.value), d = f.date.value;
      return Object.assign({}, f.x, {montant: m ? Math.abs(m) : f.x.montant, date: d || f.x.date, type: f.type.value, carte: f.carte.value,
        cheque: f.carte.value.startsWith("CHQ:") ? f.cheque.value.replace(/\D/g, "") : "", datePaiement: /^(CPT|CHQ):/.test(f.carte.value) ? f.payeeLe.value || "" : ""});
    });
    const dessiner = () => { vider(zone); dessinerCandidats(zone, apercu()); };
    for (const f of champsParJ) for (const el of [f.montant, f.date, f.type, f.carte, f.cheque, f.payeeLe]) el.addEventListener("change", dessiner);
    dessiner();
  }
  function dessinerCandidats(cand, vus){
    const jv = vus[0];
    const liste = candidats(vus);
    const propositionsGroupe = (j.propositions || []).filter(p => p.groupe && p.groupe.length > 1 && !j.groupe);
    for (const p of propositionsGroupe){
      const op = obtenir("operations", p.op); if (!op) continue;
      const js2 = p.groupe.map(id => obtenir("justificatifs", id)).filter(Boolean);
      cand.appendChild(h("div", {class: "candidat meilleur"}, h("div", null, h("strong", null, "Achat groupé"), " · " + js2.map(x => nombre(x.montant)).join(" + ") + " = ", h("strong", null, euros(-op.montant)),
        h("br"), h("span", {class: "petit"}, libelleCompte(op.compte) + " · " + dateCourte(op.date) + " · " + op.libelle), h("br"), h("span", {class: "petit discret"}, "même jour · même carte · un seul paiement")),
        h("div", {style: {textAlign: "right"}}, h("div", {class: "score"}, p.score + " %"), h("button", {class: "mini primaire", onclick: () => { if (enregistrerSaisie() === false) return; lier(js2, op, false); rafraichirEcran(); }}, "Rapprocher"))));
    }
    const nf = estNoteFrais(jv), motif = motifAttente(vus, liste);
    liste.forEach((x, i) => {
      cand.appendChild(h("div", {class: "candidat" + (i === 0 && !propositionsGroupe.length ? " meilleur" : "")}, h("div", null, libelleCompte(x.op.compte) + " · " + dateCourte(x.op.date) + " · " + x.op.libelle, h("br"),
        h("span", {class: "petit"}, euros(x.op.montant) + (x.parDatePhoto ?" · trouvé par la date de la photo (date lue " + dateFr(x.dateLue) + ", sans doute mal lue : corrigée au rapprochement)" : " · écart de date " + (x.ecart > 0 ? "+" : "") + x.ecart + " j") + (x.sim > 0.4 ? " · nom proche" : "")),
          i === 0 && !nf && !propositionsGroupe.length ? h("div", {class: "petit discret motif-attente"}, motif ? "En attente de votre accord : " + motif + "." : "Rien ne le retient : il sera fait d'office au prochain passage (« Relancer le rapprochement » ou prochain import).") : null),
        h("div", {style: {textAlign: "right"}}, h("div", {class: "score"}, x.score + " %"), h("button", {class: "mini" + (i === 0 ? " primaire" : ""), onclick: () => { if (enregistrerSaisie() === false) return; lier(groupe, x.op, false); rafraichirEcran(); }}, "Rapprocher"))));
    });
    if (!liste.length && !propositionsGroupe.length) cand.appendChild(h("p", {class: "vide"}, nf
      ? "Aucun virement reçu de " + euros(somme(vus, x => x.montant)) + " dans la fenêtre de dates : le remboursement n'est pas encore arrivé, ou le relevé n'est pas importé."
      : "Aucune opération de " + euros(somme(vus, x => x.montant)) + " dans la fenêtre de dates. Le relevé n'est peut-être pas encore importé."));
    const [av, ap] = fenetre(jv);
    // La fenêtre dite est celle que suit candidats() (11-rapprochement) : paiement noté, date mal lue
    const facture = jv.type === "facture" || jv.type === "devis", photo = String(jv.photoLe || "").slice(0, 10);
    const fenetreDite = jv.datePaiement ? "date du paiement (" + dateFr(jv.datePaiement) + ") −2 / +10 jours (facture marquée payée)"
      : "date " + (av ? "−" + av : "0") + " / +" + ap + " jours" + (av ? "" : ", jamais avant la pièce") + " (" + (facture ? "facture ou devis" : "ticket ou facturette") + ")"
        + (photo && alerteDateLue(jv.date, photo) && Math.abs(ecartJours(jv.date, photo)) > 3 ? " ; rien autour de la date lue : recherche autour de la photo du " + dateFr(photo) + " (−7 / +3 jours), proposé à confirmer" : "");
    cand.appendChild(h("p", {class: "note"}, nf
      ? "Note de frais : on attend un crédit (virement de remboursement) du montant exact, date −" + av + " / +" + ap + " jours. Les dépenses avancées restent rapprochées de leurs propres débits. Un seul candidat sûr : proposé en tête, à confirmer (le virement change de catégorie)."
      : "Recherche : montant exact (seul ou en somme), carte cohérente, " + fenetreDite + ". Un seul candidat sûr : rapproché d'office s'il ne change ni le fournisseur ni un classement déjà validé, sinon proposé en tête."));
    cand.appendChild(h("div", {class: "outils", style: {marginTop: ".6rem"}},
      nf ? null : h("button", {class: "discret", onclick: () => { if (enregistrerSaisie() === false) return; for (const x of groupe) x.carte = "ESPECES"; groupe.forEach(x => { if (!(x.operations || []).length) creerOperationEspeces(x); }); rafraichirEcran(); }}, "Aucune : paiement en espèces"),
      h("button", {class: "discret", onclick: () => { if (enregistrerSaisie() === false) return; for (const x of groupe) enregistrer("justificatifs", Object.assign(x, {reporte: aujourdhui()})); const suivant = attente[idx + 1]; etat.choisi = suivant ? suivant.id : null; rafraichirEcran(); }}, "Reporter")));
  }
  grille.appendChild(cand);
  bloc.appendChild(grille);
  // Note de frais détaillée : dépenses avancées retrouvées au relevé, à classer avec la note (la saisie est enregistrée d'abord), sur toute la largeur
  if (groupe.length === 1 && estNoteFrais(j)){ const d = blocDetailNoteFrais(j, enregistrerSaisie); if (d) bloc.appendChild(d); }
  return bloc;
}

/* ---------- Boîte de saisies ---------- */
declarerEcran("boite", {titre: "Boîte de saisies", rendre(c){
  c.appendChild(entete("Boîte de saisies", "Dépôts chiffrés du téléphone, lus par ce PC. Reprises, elles arrivent dans Justificatifs « à valider », où tout se corrige ; le dépôt part dans « boite/traitees », d'où il est retiré 30 jours plus tard (la photo reste dans la pièce jointe).",
    [h("button", {class: "discret", onclick: async () => { await actualiserBoite(); message(BOITE_CACHE.length + " saisie(s) en attente."); rafraichirEcran(); }}, "Relire la boîte"),
     BOITE_CACHE.length ? h("button", {class: "primaire", onclick: async (e) => {
       e.target.disabled = true;
       try { const r = await fusionnerBoite(BOITE_CACHE); BOITE_CACHE = []; message(r.justificatifs + " saisie(s) reprise(s), à valider dans Justificatifs."); await actualiserBoite(); aller("justificatifs"); return; }
       catch (err){ message(err.message, true); }
       await actualiserBoite(); rafraichirEcran();
     }}, "Reprendre pour validation") : null]));
  if (SESSION.adaptateur?.nom === "local") c.appendChild(h("div", {class: "bandeau info"}, "Le stockage « ce navigateur seulement » ne reçoit pas les saisies du téléphone : choisissez le dossier OneDrive dans les Réglages."));
  c.appendChild(tableau([{titre: "Déposée le"}, {titre: "Date"}, {titre: "Fournisseur"}, {titre: "Nature exacte"}, {titre: "Montant", num: true}, {titre: "Catégorie"}, {titre: "Payé avec"}, {titre: "Tickets", num: true}], BOITE_CACHE, {
    vide: "La boîte est vide.", ligne: e => {
      if (e.erreur) return h("tr", null, h("td", {colspan: 8, class: "neg"}, e.nom + " : illisible (" + e.erreur + ")"));
      const s2 = e.saisie; const t = s2.tickets || [];
      return h("tr", null, h("td", null, s2.creeLe ? new Date(s2.creeLe).toLocaleString("fr-FR", {day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit"}) : ""),
        h("td", null, dateCourte(t[0]?.date || s2.date)), h("td", null, t.map(x => x.commercant || x.raisonSociale).join(" + ")), h("td", null, t.map(x => x.natureExacte).filter(Boolean).join(" ; ")),
        h("td", {class: "num"}, euros(somme(t, x => Math.abs(lireMontant(x.montant)) || 0))), h("td", null, s2.categorie ? s2.categorie + " › " + s2.sousCategorie : "—"),
        h("td", null, s2.carte === "ESPECES" ? "Espèces" : s2.carte || "—"), h("td", {class: "num"}, String(t.length)));
    }}));
  c.appendChild(h("p", {class: "note"}, "Une facture sans moyen de paiement (« Payé avec ») est signalée dans les anomalies après " + (LIVRE.parametres.delaiSansOperation ?? 10) + " jours, un ticket tout de suite. Délai modifiable dans les Réglages."));
}});

/* ---------- Fiabilité de la lecture des tickets ----------
   La lecture (extraireTicket) est rejouée sur le texte lu de chaque pièce et comparée à ce qui a été validé :
   montant au centime, date, fournisseur reconnu. Les écarts se téléchargent (texte lu, valeurs validées) pour analyse.
   La date n'est jugée que sur les pièces de moins de 390 jours : la lecture écarte les dates de plus de 400 jours
   et date les tickets sans année par rapport à aujourd'hui, si bien qu'une pièce plus ancienne serait comptée fausse à tort
   (dateOk vaut alors null). */
function bilanLecture(){
  const r = [];
  for (const j of vivants("justificatifs")){
    if (!j.texteOCR || estNoteFrais(j) || !(j.montant > 0) || j.aValider) continue;
    const t = extraireTicket(j.texteOCR);
    const fiche = j.commercant ? obtenir("commercants", j.commercant) : null;
    const reconnu = commercantPourTicket(t);
    const dateOk = !j.date || j.date < ajouterJours(aujourdhui(), -390) ? null : t.date === j.date;
    r.push({j, t, fiche, reconnu, montantOk: t.montant != null && versCentimes(t.montant) === versCentimes(j.montant), dateOk, fournisseurOk: !fiche || (reconnu && reconnu.id === fiche.id)});
  }
  return r.sort((a, b) => (a.j.date || "") < (b.j.date || "") ? 1 : -1);
}
async function dialogueFiabiliteLecture(){
  const r = bilanLecture();
  if (!r.length) return message("Aucune pièce avec un texte lu à contrôler.");
  const pct = n => Math.round(n / r.length * 100) + " %";
  const nm = r.filter(x => x.montantOk).length, nf = r.filter(x => x.fournisseurOk).length;
  const rd = r.filter(x => x.dateOk !== null), nd = rd.filter(x => x.dateOk).length;
  const ecarts = r.filter(x => !x.montantOk || x.dateOk === false || !x.fournisseurOk);
  const nomF = f => f ? f.nom : "—";
  await dialogue({titre: "Fiabilité de la lecture des tickets", corps: h("div", null,
    h("p", null, r.length + " pièce(s) lue(s) : montant juste " + nm + " (" + pct(nm) + "), fournisseur reconnu " + nf + " (" + pct(nf) + ")"
      + (rd.length ? ", date juste " + nd + " sur " + rd.length + " (" + Math.round(nd / rd.length * 100) + " %, pièces de moins d'un an)" : "") + "."),
    h("p", {class: "note"}, "La lecture est rejouée aujourd'hui sur le texte lu de chaque pièce, avec les fiches et alias actuels, et comparée à ce que vous avez validé."),
    ecarts.length ? tableau([{titre: "Date"}, {titre: "Validé"}, {titre: "Montant lu", num: true}, {titre: "Date lue"}, {titre: "Fournisseur reconnu"}], ecarts, {classe: "serre", limite: 40, ligne: x => h("tr", null,
      h("td", null, dateFr(x.j.date)), h("td", null, nomF(x.fiche) + " · " + euros(x.j.montant)),
      h("td", {class: "num" + (x.montantOk ? "" : " neg")}, x.t.montant == null ? "—" : euros(x.t.montant)),
      h("td", {class: x.dateOk === false ? "neg" : ""}, x.dateOk === null ? "" : x.t.date ? dateFr(x.t.date) : "non lue"), h("td", {class: x.fournisseurOk ? "" : "neg"}, nomF(x.reconnu)))}) : null),
    actions: [{libelle: "Fermer", classe: "discret", valeur: null},
      {libelle: "Avec les photos des écarts", classe: "discret", action: () => { exporterAnalyseLecture(r, true); return null; }},
      {libelle: "Télécharger pour analyse", classe: "primaire", action: () => { exporterAnalyseLecture(r, false); return null; }}]});
}
/* Fichier d'analyse : texte lu et valeurs validées ; avec les photos (telles qu'enregistrées, 1 600 px) des pièces
   du téléphone mal lues, pour éprouver la préparation de l'image. */
async function exporterAnalyseLecture(r, avecPhotos){
  const pieces = [];
  for (const x of r){
    const p = {id: x.j.id, date: x.j.date, origine: x.j.origine || "", type: x.j.type, texte: x.j.texteOCR,
      montantValide: x.j.montant, montantLu: x.t.montant, dateLue: x.t.date, photoLe: x.j.photoLe || "", fournisseurValide: x.fiche ? {nom: x.fiche.nom, alias: x.fiche.alias || []} : null, fournisseurReconnu: x.reconnu ? x.reconnu.nom : null,
      enseigneLue: x.t.enseigne, raisonSocialeLue: x.t.raisonSociale};
    if (avecPhotos && x.j.origine === "mobile" && (!x.montantOk || x.dateOk === false || !x.fournisseurOk)){
      const ph = await lirePiece(x.j.id).catch(() => null);
      if (ph && /^image\//.test(ph.mime)) p.photo = {mime: ph.mime, b64: versB64(ph.octets)};
    }
    pieces.push(p);
  }
  telecharger(new Blob([JSON.stringify({genre: "analyse_lecture", le: aujourdhui(), pieces}, null, 1)], {type: "application/json"}),
    "analyse-lecture-" + aujourdhui() + (avecPhotos ? "-photos" : "") + ".json");
  message("Fichier d'analyse téléchargé" + (avecPhotos ? " (" + pieces.filter(p => p.photo).length + " photo(s))." : "."));
}

/* ---------- Export de pièces en clair (demande du 29/11/2026) ----------
   Les photos et textes lus sont chiffrés dans le livre : pour les montrer à un tiers ou caler la lecture des tickets
   (ventilation depuis un ticket de supermarché), on choisit un fournisseur et une période, et l'on obtient un zip :
   chaque pièce (photo ou PDF) et son texte lu côte à côte, sous un nom parlant, plus « pieces.json » qui reprend
   le format du fichier d'analyse de lecture. Rien n'est chiffré dans ce zip ; le dialogue le dit. */
function piecesAExporter(ficheId, debut, fin){
  return vivants("justificatifs").filter(j => (!ficheId || j.commercant === ficheId) && j.date && (!debut || j.date >= debut) && (!fin || j.date <= fin))
    .sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.montant || 0) - (b.montant || 0));
}
const EXT_PIECE = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "application/pdf": "pdf"};
/* Nom d'une pièce dans le zip : « 2026-11-21 Fournisseur 84,30 € » ; un suffixe départage deux pièces homonymes */
function nomsPieces(js){
  const vus = new Map();
  return js.map(j => {
    const fiche = j.commercant ? obtenir("commercants", j.commercant) : null;
    const base = (j.date + " " + (fiche?.nom || j.commercantNom || "Sans fournisseur") + " " + nombre(j.montant || 0) + " €").replace(/[\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").trim();
    const n = (vus.get(base) || 0) + 1; vus.set(base, n);
    return n > 1 ? base + " (" + n + ")" : base;
  });
}
function texteDePiece(j){
  const fiche = j.commercant ? obtenir("commercants", j.commercant) : null;
  const op = vivants("operations").find(o => (o.justificatifs || []).includes(j.id));
  const parts = op ? partsDe(op).map(p => "  " + euros(p.montant) + " · " + categorieComplete(p) + " · " + (p.nature || "")).join("\n") : "";
  return ["Fournisseur : " + (fiche?.nom || j.commercantNom || "—"), "Date : " + dateFr(j.date), "Montant : " + euros(j.montant || 0),
    "Type : " + (TYPES_JUSTIF[j.type] || j.type || ""), "Classement : " + categorieComplete(j),
    op ? "Opération : " + dateFr(op.date) + " · " + op.libelle + " · " + euros(op.montant) + (op.ventilation ? "\nVentilation :\n" + parts : "") : "Opération : non rapprochée",
    "", "--- Texte lu ---", j.texteOCR || "(aucun texte lu)"].join("\n");
}
async function exporterPieces(ficheId, debut, fin, avecPhotos){
  const js = piecesAExporter(ficheId, debut, fin), noms = nomsPieces(js);
  const entrees = [], liste = []; let photos = 0;
  for (const [i, j] of js.entries()){
    entrees.push({nom: noms[i] + ".txt", contenu: texteDePiece(j)});
    let fichier = "";
    if (avecPhotos && !j.sansPiece){
      const p = await lirePiece(j.id).catch(() => null);
      if (p){ fichier = noms[i] + "." + (EXT_PIECE[p.mime] || "bin"); entrees.push({nom: fichier, contenu: new Uint8Array(p.octets)}); photos++; }
    }
    const fiche = j.commercant ? obtenir("commercants", j.commercant) : null;
    liste.push({id: j.id, date: j.date, origine: j.origine || "", type: j.type, texte: j.texteOCR || "", montantValide: j.montant,
      fournisseurValide: fiche ? {nom: fiche.nom, alias: fiche.alias || []} : null, categorie: j.categorie || "", sousCategorie: j.sousCategorie || "", fichier,
      // Ticket en morceaux (21/12/2026) : hauteurs des morceaux dans la photo empilée, et texte de la dernière relecture
      morceaux: j.morceaux || undefined, texteRelu: j.texteRelu || undefined});
  }
  entrees.push({nom: "pieces.json", contenu: JSON.stringify({genre: "analyse_lecture", le: aujourdhui(), debut, fin, pieces: liste}, null, 1)});
  return {zip: zipSansCompression(entrees, "application/zip"), n: js.length, photos};
}
async function dialogueExporterPieces(){
  const compte = new Map(); for (const j of vivants("justificatifs")) if (j.commercant) compte.set(j.commercant, (compte.get(j.commercant) || 0) + 1);
  const fiches = [...compte].map(([id, n]) => [obtenir("commercants", id), n]).filter(([f]) => f).sort((a, b) => a[0].nom.localeCompare(b[0].nom, "fr"));
  const four = selection([["", "Tous les fournisseurs"], ...fiches.map(([f, n]) => [f.id, f.nom + " (" + n + ")"])], "");
  const auj = aujourdhui();
  const du = champDate({value: auj.slice(0, 4) + "-01-01"}), au = champDate({value: auj});
  const photos = h("input", {type: "checkbox", checked: true});
  const compteur = h("p", {class: "note"});
  const maj = () => { const n = piecesAExporter(four.value, du.value, au.value).length; compteur.textContent = n + " pièce(s) dans la sélection."; };
  for (const x of [four, du, au]) x.addEventListener("change", maj);
  for (const x of [du, au]) x.addEventListener("blur", maj);
  maj();
  const ok = await dialogue({titre: "Exporter des pièces", corps: h("div", null,
      champ("Fournisseur", four), champ("Du", du), champ("Au", au), h("label", null, photos, " avec les photos et PDF"), compteur,
      h("p", {class: "note"}, "Un zip : chaque pièce et son texte lu, sous un nom « date fournisseur montant ». Attention : ce fichier n'est pas chiffré.")),
    actions: [{libelle: "Annuler", classe: "discret", valeur: false}, {libelle: "Exporter", classe: "primaire", action: () => {
      if (!du.value || !au.value){ message("Indiquez les deux dates (jj/mm/aaaa).", true); return false; }
      if (!piecesAExporter(four.value, du.value, au.value).length){ message("Aucune pièce dans cette sélection.", true); return false; }
      return true;
    }}]});
  if (!ok) return;
  const fiche = four.value ? obtenir("commercants", four.value) : null;
  const r = await exporterPieces(four.value, du.value, au.value, photos.checked);
  const j = aujourdhui();
  telecharger(r.zip, (j.slice(0, 4) + " Budget du foyer - Pièces " + (fiche ? fiche.nom : "tous fournisseurs") + " du " + dateFr(du.value) + " au " + dateFr(au.value) + " - " + j.slice(8, 10) + "-" + j.slice(5, 7)).replace(/[\/:*?"<>|]+/g, "-") + ".zip");
  message(r.n + " pièce(s) exportée(s)" + (photos.checked ? ", dont " + r.photos + " avec photo ou PDF." : ", textes seuls."));
}

/* Filtre de la liste des justificatifs : tous les mots doivent se trouver dans la fiche (fournisseur, raison sociale,
   enseigne, nature exacte, texte lu, numéro de pièce, montant écrit de plusieurs façons, date). */
function filtrerJustificatifs(liste, recherche){
  const mots = norm(recherche || "").split(/\s+/).filter(Boolean);
  if (!mots.length) return liste;
  return liste.filter(x => {
    const m = Math.abs(x.montant || 0);
    const t = norm([(x.commercant && obtenir("commercants", x.commercant)?.nom) || "", x.commercantNom, x.raisonSociale, x.enseigne, x.natureExacte, x.numero, x.texteOCR,
      TYPES_JUSTIF[x.type] || "", euros(x.montant), String(m), String(m).replace(".", ","), m.toFixed(2), m.toFixed(2).replace(".", ","), x.date, x.date ? dateFr(x.date) : ""].join(" "));
    return mots.every(w => t.includes(w));
  });
}
