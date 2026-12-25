/* ================= Opérations ================= */
function filtrerOperations(etat){
  const q = norm(etat.recherche || "");
  const [cat, sous] = (etat.categorie || "").split("|");
  return vivants("operations").filter(o => {
    if (etat.compte && o.compte !== etat.compte) return false;
    if (etat.mois && !o.date.startsWith(etat.mois)) return false;
    if (etat.nonDebitees && (o.dateDebit || obtenir("comptes", o.compte)?.type !== "carte")) return false;
    if (etat.facture && o.facture !== etat.facture) return false;
    if (cat && !partsDe(o).some(p => p.categorie === cat && (!sous || p.sousCategorie === sous))) return false;
    if (etat.ticket){ const e = etatTicket(o); if (etat.ticket === "detaille" ? !e : e !== etat.ticket) return false; }
    if (q){
      const c = o.commercant ? obtenir("commercants", o.commercant) : null;
      // Nature exacte des parts ventilées comprise (17/12/2026 : « lait » ne trouvait pas un ticket ventilé)
      const t = norm([o.libelle, o.natureExacte, ...(o.ventilation || []).map(p => p.natureExacte || ""), c?.nom, o.categorie, o.sousCategorie, euros(o.montant), String(Math.abs(o.montant)).replace(".", ","), o.lieu].join(" "));
      if (!q.split(/\s+/).every(m => t.includes(m))) return false;
    }
    return true;
  }).sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
}

declarerEcran("operations", {titre: "Opérations", rendre(c, etat){
  const ops = filtrerOperations(etat);
  const recherche = h("input", {type: "search", placeholder: "Rechercher (libellé, fournisseur, nature, montant…)", value: etat.recherche || "", style: {width: "17rem"}});
  let minuterie = 0;
  recherche.addEventListener("input", () => { clearTimeout(minuterie); minuterie = setTimeout(() => { etat.recherche = recherche.value; rafraichirEcran(); setTimeout(() => { const r = document.querySelector("#contenu input[type=search]"); if (r){ r.focus(); r.setSelectionRange(r.value.length, r.value.length); } }, 0); }, 250); });
  const comptes = selection([["", "Tous les comptes"], ...vivants("comptes").map(x => [x.id, x.nom])], etat.compte || "", {onchange: e => { etat.compte = e.target.value; rafraichirEcran(); }});
  const moisListe = [...new Set(vivants("operations").map(o => o.date.slice(0, 7)))].sort().reverse();
  const mois = selection([["", "Toutes les dates"], ...moisListe.map(m => [m, moisFr(m)])], etat.mois || "", {onchange: e => { etat.mois = e.target.value; rafraichirEcran(); }});
  const cats = selection([["", "Toutes catégories"], ...listeCategories().map(([a, b]) => [a + "|" + b, a + " › " + b])], etat.categorie || "", {onchange: e => { etat.categorie = e.target.value; rafraichirEcran(); }});
  // Tickets : ne garder que les achats dont le ticket détaillé (lignes ou récapitulatif de TVA) a été saisi,
  // pas la seule facturette de carte (demande du 29/11/2026, pour ventiler depuis le ticket)
  const tickets = selection([["", "Tous les justificatifs"], ["detaille", "Ticket détaillé"], ["a_ventiler", "Ticket détaillé, à ventiler"], ["ventile", "Ticket détaillé, ventilé"]],
    etat.ticket || "", {onchange: e => { etat.ticket = e.target.value; rafraichirEcran(); }});
  c.appendChild(entete("Opérations", ops.length + " opération(s)" + (etat.facture ? " de la facture choisie" : "") + " · total " + euros(somme(ops, o => o.montant)),
    [recherche, comptes, mois, cats, tickets, segments([[false, "Toutes"], [true, "Non encore débitées"]], !!etat.nonDebitees, v => { etat.nonDebitees = v; rafraichirEcran(); }),
      etat.facture ? h("button", {class: "discret", onclick: () => { etat.facture = null; rafraichirEcran(); }}, "Toutes les factures") : null,
      etat.categorie ? h("button", {class: "discret", title: "Les fiches fournisseur de ce poste, pour les reclasser une à une", onclick: () => aller("commercants", {poste: etat.categorie, recherche: "", choisi: null})}, "Fiches de ce poste…") : null,
      h("button", {class: "discret", onclick: () => nouvelleOperation()}, "Ajouter…"),
      h("button", {class: "discret", title: "Comparer le solde du compte Espèces à l'argent que vous avez", onclick: () => compterCaisse()}, "Compter ma caisse"),
      h("button", {class: "discret", onclick: () => exporterOperations(ops)}, "Exporter en Excel")]));
  const choisie = etat.choisie ? obtenir("operations", etat.choisie) : null;
  const grille = h("div", {class: choisie ? "avec-panneau" : ""});
  grille.appendChild(tableau([{titre: "Achat", cle: o => o.date}, {titre: "Débité le", cle: o => o.dateDebit || "9"}, {titre: "Compte", cle: o => libelleCompte(o.compte)},
    {titre: "Fournisseur", cle: o => o.commercant ? obtenir("commercants", o.commercant)?.nom : o.libelle}, {titre: "Nature exacte", cle: o => o.natureExacte || ""},
    {titre: "Montant", num: true, cle: o => o.montant}, {titre: "Catégorie", cle: o => categorieComplete(o)}, {titre: "Lieu", cle: o => o.lieu || ""}, {titre: "📎"}], ops, {
    classe: "serre", vide: "Aucune opération ne correspond.",
    ligne: o => {
      const cm = o.commercant ? obtenir("commercants", o.commercant) : null;
      const compte = obtenir("comptes", o.compte);
      return h("tr", {class: "cliquable" + (choisie === o ? " choisie" : ""), onclick: () => { etat.choisie = o.id; rafraichirEcran(); }},
        h("td", null, dateFr(o.date)), h("td", {class: !o.dateDebit ? "discret" : ""}, o.dateDebit ? dateFr(o.dateDebit) : (compte?.type === "carte" ? h("em", null, "à venir") : "")),
        h("td", null, compte ? (compte.carte && compte.carte !== "LCL-NV" ? compte.carte : compte.nom) : "—"),
        h("td", null, cm ? cm.nom : o.libelle, cm ? h("span", {class: "libbanque", title: o.libelle}, o.libelle) : null),
        h("td", {class: o.natureExacte ? "" : "discret"}, o.natureExacte || "—", o.ventilation ? h("span", {class: "libbanque"}, "ventilée en " + o.ventilation.length) : null),
        montantCellule(o.montant), h("td", null, categorieComplete(o), o.statut !== "classe" ? h("span", {class: "libbanque"}, o.statut === "propose" ? "proposé" : "à préciser") : null),
        h("td", null, etiquetteLieu(o.lieu)), h("td", null, (o.justificatifs || []).length ? "📎" + ((o.justificatifs || []).length > 1 ? " " + o.justificatifs.length : "") : ""));
    }}));
  if (choisie) grille.appendChild(panneauOperation(choisie, etat));
  c.appendChild(grille);
}});

function panneauOperation(o, etat){
  const compte = obtenir("comptes", o.compte);
  const cm = o.commercant ? obtenir("commercants", o.commercant) : null;
  const nomCm = h("input", {type: "text", value: cm ? cm.nom : nomDepuisCle(cleLibelle(o.libelle))});
  const nature = h("input", {type: "text", value: o.natureExacte || "", placeholder: "ce qui a été acheté, pour quoi"});
  const sugg = h("div", {class: "suggestions"});
  for (const [n] of Object.entries(cm?.natures || {}).sort((a, b) => b[1] - a[1]).slice(0, 4)) sugg.appendChild(h("button", {onclick: () => { nature.value = n; }}, n));
  const selCat = selectionCategorie(o.categorie, o.sousCategorie);
  const selNat = selectionNature(o.nature);
  // Catégorie de projet : nature fixée (« Exceptionnelle »), plus à choisir (09/12/2026)
  const noteNat = h("div", {class: "petit discret"});
  const majNature = () => { const v = valeurCategorie(selCat), i = natureImposee(v.categorie, v.sousCategorie);
    if (i) selNat.value = i; else if (selNat.disabled) selNat.value = natureParDefaut(v.categorie, v.sousCategorie); selNat.disabled = !!i; noteNat.textContent = i ? "fixée par le projet" : ""; };
  selCat.addEventListener("change", majNature); majNature();
  const selLieu = selectionLieu(o.lieu);
  const selProjet = selection([["", "—"], ...nomsProjets().map(n => [n, n])], o.projet || "");
  const js = (o.justificatifs || []).map(id => obtenir("justificatifs", id)).filter(Boolean);
  const raisons = [...new Set(js.map(j => j.raisonSociale).filter(Boolean))];
  const p = h("aside", {class: "panneau"}, h("div", {class: "outils", style: {justifyContent: "space-between"}}, h("h2", {style: {margin: 0}}, "Détail de l'opération"),
    h("button", {class: "mini discret", onclick: () => { etat.choisie = null; rafraichirEcran(); }}, "✕")),
    h("dl", null, h("dt", null, "Achat"), h("dd", null, dateFr(o.date) + " · " + (compte?.nom || "—") + (compte?.titulaire ? " (" + compte.titulaire + ")" : "")),
      compte?.type === "carte" ? [h("dt", null, "Débit"), h("dd", null, o.dateDebit ? dateFr(o.dateDebit) + " sur " + libelleCompte(compte.compteDebit) : "à venir (débit différé)")] : null,
      h("dt", null, "Libellé bancaire"), h("dd", null, o.libelle), h("dt", null, "Montant"), h("dd", null, euros(o.montant)),
      o.lien ? [h("dt", null, "Transfert"), h("dd", null, "lié à " + libelleCompte(obtenir("operations", o.lien)?.compte))] : null),
    raisons.length ? [h("label", {style: {marginTop: ".6rem"}}, "Raison sociale lue (justificatifs)"), h("div", {class: "petit discret"}, raisons.join(" · "))] : null,
    h("label", {style: {marginTop: ".5rem"}}, "Fournisseur (nom d'usage)"), nomCm,
    h("label", {style: {marginTop: ".5rem"}}, "Nature exacte de la dépense"), nature, sugg,
    h("dl", {style: {marginTop: ".7rem"}}, h("dt", null, "Catégorie"), h("dd", null, selCat), h("dt", null, "Nature"), h("dd", null, selNat, noteNat), h("dt", null, "Lieu"), h("dd", null, selLieu), nomsProjets().length ? [h("dt", null, "Projet"), h("dd", null, selProjet)] : null,
      o.ventilation ? [h("dt", null, "Ventilation"), h("dd", null, o.ventilation.map(v => euros(v.montant) + " " + v.sousCategorie + (v.natureExacte ? " (" + v.natureExacte + ")" : "")).join(" · "))] : null,
      h("dt", null, "Justificatifs"), h("dd", null, js.length ? js.map(j => h("button", {class: "lien", onclick: () => voirPiece(j)}, "📎 " + (TYPES_JUSTIF[j.type] || "pièce") + " ")) : h("span", {class: "discret"}, "aucun"),
        h("br"), h("button", {class: "mini discret", style: {marginTop: ".3rem"}, onclick: () => ajouterPieceAOperation(o)}, "Joindre une pièce…"),
        o.montant < 0 ? h("button", {class: "mini discret", style: {marginTop: ".3rem", marginLeft: ".3rem"}, onclick: () => choisirPieceSaisie(o)}, "Choisir une pièce saisie…") : null,
        // « Pas de pièce » (22/12/2026) : n'existait que dans la liste des anomalies ; ici aussi, et réversible
        o.montant < 0 && !js.length ? (o.sansPiece ? h("div", {class: "petit discret", style: {marginTop: ".3rem"}}, "Marqué « Pas de pièce » : plus signalé. ",
            h("button", {class: "lien", onclick: () => { enregistrer("operations", Object.assign(o, {sansPiece: false})); rafraichirEcran(); }}, "Signaler à nouveau"))
          : compte?.type === "carte" ? h("button", {class: "mini discret", style: {marginTop: ".3rem", marginLeft: ".3rem"}, title: "Aucun ticket à joindre : ce débit n'est plus signalé dans les anomalies", onclick: () => { enregistrer("operations", Object.assign(o, {sansPiece: true})); message("Ce débit ne sera plus signalé."); rafraichirEcran(); }}, "Pas de pièce") : null) : null),
      h("dt", null, "Origine"), h("dd", null, marqueOrigine(o), o.import ? " " + (obtenir("imports", o.import)?.fichier || "") : "")));
  p.appendChild(h("div", {class: "outils", style: {marginTop: ".8rem"}},
    h("button", {class: "primaire mini", onclick: () => {
      const v = valeurCategorie(selCat);
      const corrige = v.categorie !== o.categorie || v.sousCategorie !== o.sousCategorie || selLieu.value !== (o.lieu || "") || (natureImposee(v.categorie, v.sousCategorie) || selNat.value) !== o.nature;
      Object.assign(o, v, {nature: natureImposee(v.categorie, v.sousCategorie) || selNat.value, lieu: selLieu.value, natureExacte: nature.value.trim(), projet: selProjet.value || null});
      // Nom d'usage du commerçant : renomme la fiche (ou la crée) et la rattache
      let fiche = cm;
      const nom = nomCm.value.trim();
      if (nom && (!fiche || norm(fiche.nom) !== norm(nom))){
        const autre = vivants("commercants").find(x => norm(x.nom) === norm(nom));
        if (autre && fiche && autre.id !== fiche.id) fusionnerCommercants(autre, fiche), fiche = autre;
        else if (autre) fiche = autre;
        else if (fiche) fiche.nom = nom, enregistrer("commercants", fiche);
        else fiche = enregistrer("commercants", {nom, alias: [cleLibelle(o.libelle)], stats: {}, natures: {}});
        invaliderIndex();
        o.commercant = fiche.id;
      }
      if (o.categorie !== "À préciser") validerClassement(o, corrige); else enregistrer("operations", o);
      defaireRetraitsPortes();   // retrait remis en dépense : son entrée au compte Espèces s'en va
      message("Opération enregistrée" + (corrige && fiche ? " ; classement retenu pour « " + fiche.nom + " »" : "") + ".");
      rafraichirEcran();
    }}, "Enregistrer"),
    h("button", {class: "mini discret", onclick: () => ventilerOperation(o)}, "Ventiler…"),
    cm ? h("button", {class: "mini discret", onclick: () => aller("commercants", {choisi: cm.id})}, "Fiche fournisseur") : null,
    !o.import && !o.empreinte?.startsWith("facture") ? h("button", {class: "mini danger", onclick: async () => { if (await confirmer("Supprimer cette opération saisie à la main ?", "Supprimer", true)){ supprimer("operations", o.id); etat.choisie = null; rafraichirEcran(); } }}, "Supprimer")
      // Opération importée en double (même opération venue de deux exports) : seule la jumelle se supprime
      : o.import && !(o.justificatifs || []).length && jumelleImportee(o) ? h("button", {class: "mini danger", onclick: async () => { if (await confirmer("Une opération identique (même compte, même date, même montant, libellé de même début) existe déjà : supprimer celle-ci, importée en double ?", "Supprimer le doublon", true)){ supprimer("operations", o.id); etat.choisie = null; rafraichirEcran(); } }}, "Supprimer ce doublon") : null));
  return p;
}

async function voirPiece(j){
  const piece = await lirePiece(j.id).catch(e => { message(e.message, true); return null; });
  const corps = h("div");
  if (piece){
    const url = URL.createObjectURL(new Blob([piece.octets], {type: piece.mime}));
    corps.appendChild(piece.mime === "application/pdf" ? h("p", null, h("a", {href: url, target: "_blank", rel: "noopener"}, "Ouvrir le PDF")) : h("div", {class: "ticket"}, h("img", {src: url, alt: "Justificatif"})));
  } else corps.appendChild(h("p", {class: "vide"}, "Pièce introuvable sur cet appareil."));
  corps.appendChild(h("p", {class: "note"}, (TYPES_JUSTIF[j.type] || "") + " · " + dateFr(j.date) + " · " + euros(j.montant) + (j.raisonSociale ? " · lu : « " + j.raisonSociale + " »" : "")));
  if (j.texteOCR) corps.appendChild(h("details", null, h("summary", null, "Texte lu"), h("div", {class: "texte-brut"}, j.texteOCR)));
  await dialogue({titre: j.commercantNom || "Justificatif", corps, large: true});
}
/* Rapprocher depuis l'opération une pièce déjà saisie (ticket du téléphone, facture), même si son moyen de paiement
   est faux : la liste montre les pièces ouvertes de même montant, ou du même fournisseur à un écart près. */
async function choisirPieceSaisie(o){
  const liste = piecesSaisiesPour(o);
  if (!liste.length){ message("Aucune pièce saisie de " + euros(Math.abs(o.montant)) + " à 15 jours près (ni du même fournisseur à un écart près).", true); return; }
  const corps = h("div", null, h("p", null, "Opération du " + dateFr(o.date) + " · " + o.libelle + " · " + euros(o.montant)));
  liste.forEach((x, i) => corps.appendChild(h("label", {class: "candidat" + (i === 0 ? " meilleur" : ""), style: {display: "flex", gap: ".6rem", alignItems: "baseline"}},
    h("input", {type: "radio", name: "piece-saisie", value: x.j.id, checked: i === 0}),
    h("span", null, dateFr(x.j.date) + " · " + ((x.j.commercant && obtenir("commercants", x.j.commercant)?.nom) || x.j.commercantNom || "—") + " · " + euros(x.j.montant)
      + (x.j.natureExacte ? " · " + x.j.natureExacte : "") + " · payé avec " + (x.j.carte ? libelleMoyen(x.j.carte) : "—")
      + (x.ecart ? " · écart " + euros(x.ecart) : "")))));
  corps.appendChild(h("p", {class: "note"}, "Le moyen de paiement de la pièce prendra celui du relevé ; un écart de montant sera noté sur la pièce."));
  const ok = await dialogue({titre: "Choisir une pièce saisie", corps, large: true, actions: [{libelle: "Annuler", classe: "discret", valeur: false},
    {libelle: "Rapprocher", classe: "primaire", action: () => {
      const id = corps.querySelector("input[name=piece-saisie]:checked")?.value; const j = id && obtenir("justificatifs", id);
      if (!j) return false;
      lierPieceSaisie(j, o); message("Pièce rapprochée."); return true;
    }}]});
  if (ok) rafraichirEcran();
}
async function ajouterPieceAOperation(o){
  const f = await choisirFichier("image/*,application/pdf"); if (!f) return;
  const octets = new Uint8Array(await f.arrayBuffer());
  const mime = f.type || (f.name.endsWith(".pdf") ? "application/pdf" : "image/jpeg");
  const j = await creerJustificatif({type: mime === "application/pdf" ? "facture" : "ticket", date: o.date, montant: Math.abs(o.montant), commercantNom: obtenir("commercants", o.commercant)?.nom || "", origine: "pc"}, {octets, mime});
  lier([j], o, false); message("Pièce jointe."); rafraichirEcran();
}
function choisirFichier(accept, multiple){
  return new Promise(ok => { const i = h("input", {type: "file", accept, multiple: !!multiple, style: {display: "none"}}); i.addEventListener("change", () => { ok(multiple ? [...i.files] : i.files[0] || null); i.remove(); }); document.body.appendChild(i); i.click(); });
}
async function ventilerOperation(o){
  /* Chaque part porte sa nature (29/11/2026 : l'entretien d'une piscine, ventilé hors d'une facture de rénovation,
     gardait la nature « Exceptionnelle » de l'opération). Elle suit la catégorie choisie, et peut être changée. */
  const parts = (o.ventilation || [{montant: o.montant, categorie: o.categorie, sousCategorie: o.sousCategorie, lieu: o.lieu, natureExacte: o.natureExacte}])
    .map(x => Object.assign({}, x, {nature: x.nature || o.nature || natureParDefaut(x.categorie || o.categorie)}));
  const corps = h("div"); const liste = h("div"); const reste = h("p", {class: "note"});
  const rendre = () => {
    vider(liste);
    parts.forEach((p, i) => {
      const m = h("input", {type: "text", value: nombre(Math.abs(p.montant)), style: {width: "7rem"}, oninput: e => { p.montant = -Math.abs(lireMontant(e.target.value) || 0); maj(); }});
      const na = selectionNature(p.nature, {onchange: e => { p.nature = e.target.value; }});
      const sc = selectionCategorie(p.categorie, p.sousCategorie, {onchange: e => { Object.assign(p, valeurCategorie(e.target)); p.nature = natureParDefaut(p.categorie, p.sousCategorie); na.value = p.nature; }});
      const nx = h("input", {type: "text", value: p.natureExacte || "", placeholder: "nature exacte", oninput: e => { p.natureExacte = e.target.value; }});
      const lx = selectionLieu(p.lieu, {onchange: e => { p.lieu = e.target.value; }});
      liste.appendChild(h("div", {class: "outils", style: {marginBottom: ".4rem"}}, m, sc, na, lx, nx, h("button", {class: "mini danger", onclick: () => { parts.splice(i, 1); rendre(); }}, "✕")));
    });
    maj();
  };
  const maj = () => { const r = o.montant - somme(parts, p => p.montant); reste.textContent = Math.abs(r) < 0.005 ? "Ventilation complète." : "Reste à ventiler : " + euros(r); reste.className = "note" + (Math.abs(r) < 0.005 ? "" : " neg"); };
  corps.append(h("p", null, "Opération de " + euros(o.montant) + " : répartissez-la entre plusieurs postes."), liste,
    h("button", {class: "mini", onclick: () => { parts.push({montant: 0, categorie: o.categorie, sousCategorie: o.sousCategorie, lieu: o.lieu, nature: o.nature || natureParDefaut(o.categorie)}); rendre(); }}, "Ajouter une part"), reste);
  rendre();
  // Ticket lu rattaché : proposition ligne par ligne (12b-ventilation-ticket), dans sa propre fenêtre
  const ticket = o.montant < 0 && typeof ticketDeOperation === "function" ? ticketDeOperation(o) : null;
  const ok = await dialogue({titre: "Ventiler l'opération", corps, large: true, actions: [{libelle: "Annuler", classe: "discret", valeur: false},
    ...(ticket ? [{libelle: "Depuis le ticket…", classe: "discret", valeur: "ticket"}] : []),
    {libelle: "Retirer la ventilation", classe: "discret", action: () => { delete o.ventilation; enregistrer("operations", o); return true; }},
    {libelle: "Enregistrer", classe: "primaire", action: () => {
      if (Math.abs(o.montant - somme(parts, p => p.montant)) >= 0.005){ message("La somme des parts doit égaler le montant.", true); return false; }
      for (const p of parts){ const i = natureImposee(p.categorie, p.sousCategorie); if (i) p.nature = i; }
      o.ventilation = parts.length > 1 ? parts : undefined; if (!o.ventilation) delete o.ventilation; enregistrer("operations", o); return true;
    }}]});
  if (ok === "ticket") return ventilerDepuisTicket(o);
  if (ok) rafraichirEcran();
}
async function nouvelleOperation(){
  const comptes = vivants("comptes").filter(c => ["courant", "carte", "especes"].includes(c.type));
  if (!comptes.length) compteEspeces();
  const compte = selection(vivants("comptes").filter(c => ["courant", "carte", "especes"].includes(c.type)).map(c => [c.id, c.nom]), compteEspeces().id);
  const date = champDate({value: aujourdhui()});
  const montant = h("input", {type: "text", placeholder: "-12,50 pour une dépense"});
  const libelle = h("input", {type: "text"}); const nat = h("input", {type: "text"});
  const cat = selectionCategorie("", ""); const lieu = selectionLieu("");
  const ok = await dialogue({titre: "Nouvelle opération", corps: h("div", {class: "grille-champs"}, champ("Compte", compte), champ("Date", date), champ("Montant (négatif = dépense)", montant),
    champ("Fournisseur ou libellé", libelle), champ("Nature exacte", nat), champ("Catégorie", cat), champ("Lieu", lieu)),
    actions: [{libelle: "Annuler", classe: "discret", valeur: false}, {libelle: "Enregistrer", classe: "primaire", action: () => {
      const m = lireMontant(montant.value); if (isNaN(m) || !m){ message("Montant illisible.", true); return false; }
      if (!dateSaisieOk(date, "Date")) return false;
      const op = Object.assign({compte: compte.value, date: date.value, dateDebit: date.value, montant: m, libelle: libelle.value.trim() || "Saisie manuelle", natureExacte: nat.value.trim(),
        lieu: lieu.value, origine: "manuel", justificatifs: []}, valeurCategorie(cat));
      op.nature = natureParDefaut(op.categorie); if (m > 0 && op.categorie === "À préciser") op.nature = "Revenu";
      const c = assurerCommercant(op.libelle); if (c) op.commercant = c.id;
      op.statut = op.categorie === "À préciser" ? "a_preciser" : "classe";
      const e = enregistrer("operations", op); if (op.statut === "classe") apprendre(e); return true;
    }}]});
  if (ok) rafraichirEcran();
}
/* État d'une pièce, en clair (export) : le même vocabulaire que la liste de l'écran Justificatifs. */
function statutPiece(x){
  if (x.aValider) return "à valider";
  if (x.statut === "engagement") return x.dateSignature ? "devis signé le " + dateFr(x.dateSignature) : "devis à l'étude";
  if (x.statut === "rapproche") return "rapprochée";
  if (pieceClose(x)) return "close (avant le contrôle)";
  if (estNoteFrais(x)) return "remboursement attendu";
  if (x.datePaiement) return "payée le " + dateFr(x.datePaiement) + ", attend le relevé";
  if (projetDePiece(x)) return "à payer";
  return "à rapprocher";
}
/* Feuille « Justificatifs » de l'export : toutes les pièces, rapprochées ou non (les non rapprochées n'ont
   pas d'opération, donc pas de ligne dans la feuille « Opérations »). */
function feuilleJustificatifs(){
  const pieces = vivants("justificatifs").slice().sort((a, b) => (a.date || "") < (b.date || "") ? 1 : -1);
  return {nom: "Justificatifs", colonnes: [{titre: "Date", type: "date", largeur: 12}, {titre: "Type", largeur: 18}, {titre: "Fournisseur", largeur: 24},
    {titre: "Nature exacte", largeur: 30}, {titre: "N° de pièce", largeur: 16}, {titre: "Montant", type: "euros", largeur: 13}, {titre: "Catégorie", largeur: 20},
    {titre: "Sous-catégorie", largeur: 26}, {titre: "Lieu", largeur: 10}, {titre: "Payé avec", largeur: 22}, {titre: "Payée le", type: "date", largeur: 12},
    {titre: "Origine", largeur: 10}, {titre: "État", largeur: 26}, {titre: "Opération rapprochée", largeur: 50}],
    lignes: pieces.map(x => [x.date || "", TYPES_JUSTIF[x.type] || x.type || "", obtenir("commercants", x.commercant)?.nom || x.commercantNom || "",
      x.natureExacte || "", x.numero || "", x.montant || 0, x.categorie || "", x.sousCategorie || "", x.lieu || "", x.carte ? libelleMoyen(x.carte) : "",
      x.datePaiement || "", x.origine === "mobile" ? "téléphone" : x.origine === "depot" ? "dépôt" : x.sansPiece ? "sans pièce" : "PC", statutPiece(x),
      (x.operations || []).map(id => obtenir("operations", id)).filter(Boolean).map(o => dateFr(o.date) + " · " + libelleCompte(o.compte) + " · " + o.libelle + " · " + nombre(o.montant)).join(" ; ")])};
}
/* Feuille « Budgets » de l'export en clair (29/11/2026 : l'écran annonçait « opérations, budget et bilan », le
   classeur n'avait que les opérations et les justificatifs) : une ligne par ligne de budget, tous budgets confondus,
   avec l'annuel, la répartition par mois, par lieu et par moyen de paiement, et le jour de prélèvement. */
function feuilleBudgets(){
  const lieux = LIVRE.parametres.lieux || [];
  const pct = (o, k) => o && o[k] != null ? Math.round(o[k] * 100) / 100 : null;
  const budgets = vivants("budgets").slice().sort((a, b) => a.annee - b.annee || String(a.nom).localeCompare(String(b.nom), "fr"));
  const lignes = budgets.flatMap(b => (b.lignes || []).map(l => [b.annee, b.nom || "", b.fige ? "figé" : b.actif ? "actif" : "",
    l.nature || "", l.categorie || "", l.sousCategorie || "", Math.round((l.annuel || 0) * 100) / 100,
    ...Array.from({length: 12}, (_, i) => Math.round(budgetDuMois(l, i + 1) * 100) / 100),
    ...lieux.map(x => l.repartition ? pct(l.repartition, x) : (x === "Autres" ? 1 : null)),
    pct(l.paiement, "compte"), pct(l.paiement, "cartes"), pct(l.paiement, "amex"), l.jour || null, l.site || (l.logement ? "logement" : "")]));
  return {nom: "Budgets", colonnes: [{titre: "Année", type: "nombre", largeur: 7}, {titre: "Budget", largeur: 28}, {titre: "État", largeur: 7}, {titre: "Nature", largeur: 14},
    {titre: "Catégorie", largeur: 20}, {titre: "Sous-catégorie", largeur: 30}, {titre: "Annuel", type: "euros", largeur: 12},
    ...MOIS_COURT.map(m => ({titre: m, type: "euros", largeur: 10})),
    ...lieux.map(x => ({titre: "Part " + x, type: "pourcent", largeur: 9})),
    {titre: "Part compte", type: "pourcent", largeur: 9}, {titre: "Part cartes", type: "pourcent", largeur: 9}, {titre: "Part Amex", type: "pourcent", largeur: 9},
    {titre: "Jour", type: "nombre", largeur: 6}, {titre: "Type de site", largeur: 12}], lignes};
}
/* Feuille « Bilan » : postes du patrimoine au jour de l'export et au 31 décembre précédent */
function feuilleBilan(){
  const auj = aujourdhui(), b1 = bilan(auj), b0 = bilan(ajouterJours(auj.slice(0, 4) + "-01-01", -1));
  const v0 = new Map(); for (const r of b0.rubriques) for (const l of r.lignes) v0.set(l.compte.id, l.valeur);
  return {nom: "Bilan", colonnes: [{titre: "Rubrique", largeur: 24}, {titre: "Poste", largeur: 34}, {titre: "Source", largeur: 26}, {titre: "Au " + dateFr(auj), type: "euros", largeur: 16}, {titre: "Au " + dateFr(b0.date), type: "euros", largeur: 16}],
    lignes: b1.rubriques.flatMap(r => r.lignes.map(l => [r.titre, l.compte.nom, l.source, l.valeur, v0.get(l.compte.id) ?? null]))};
}
/* Export en clair complet (Réglages) : opérations, justificatifs, budgets et bilan */
function exporterToutEnClair(){
  const ops = vivants("operations").sort((a, b) => a.date < b.date ? -1 : 1);
  exporterOperations(ops, [feuilleBudgets(), feuilleBilan()], "donnees-en-clair-");
}
function exporterOperations(ops, feuillesEnPlus, prefixe){
  telecharger(ecrireClasseur([{nom: "Opérations", colonnes: [{titre: "Date d'achat", type: "date", largeur: 12}, {titre: "Débité le", type: "date", largeur: 12}, {titre: "Compte", largeur: 22},
    {titre: "Libellé bancaire", largeur: 40}, {titre: "Fournisseur", largeur: 24}, {titre: "Nature exacte", largeur: 30}, {titre: "Montant", type: "euros", largeur: 13},
    {titre: "Catégorie", largeur: 20}, {titre: "Sous-catégorie", largeur: 26}, {titre: "Nature", largeur: 14}, {titre: "Lieu", largeur: 10}, {titre: "Justificatifs", type: "nombre", largeur: 8}],
    lignes: ops.flatMap(o => partsDe(o).map(p => [o.date, o.dateDebit || "", libelleCompte(o.compte), o.libelle, obtenir("commercants", o.commercant)?.nom || "",
      p.natureExacte || o.natureExacte || "", p.montant, p.categorie || "", p.sousCategorie || "", p.nature || "", p.lieu || "", (o.justificatifs || []).length]))}, feuilleJustificatifs(), ...(feuillesEnPlus || [])]),
    (prefixe || "operations-") + aujourdhui() + ".xlsx");
}
