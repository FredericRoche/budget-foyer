/* ================= Tableau de bord ================= */
function moisCourant(etat){ return etat.mois || aujourdhui().slice(0, 7); }
function selecteurMois(etat, apres){
  const m = moisCourant(etat);
  const prec = ajouterMois(m + "-01", -1).slice(0, 7), suiv = ajouterMois(m + "-01", 1).slice(0, 7);
  return h("div", {class: "segments"},
    h("button", {onclick: () => { etat.mois = prec; apres(); }}, "‹ " + MOIS_COURT[+prec.slice(5) - 1]),
    h("button", {class: "choisi"}, MOIS_LONG[+m.slice(5) - 1] + " " + m.slice(0, 4)),
    h("button", {onclick: () => { etat.mois = suiv; apres(); }}, MOIS_COURT[+suiv.slice(5) - 1] + " ›"));
}

declarerEcran("accueil", {titre: "Tableau de bord", rendre(c, etat){
  const m = moisCourant(etat); const an = +m.slice(0, 4), mo = +m.slice(5, 7);
  const budget = budgetActif(an);
  const dernierImport = vivants("imports").sort((a, b) => a.date < b.date ? 1 : -1)[0];
  const annee = etat.vue === "annee";
  c.appendChild(entete("Tableau de bord", (annee ? "Année " + an : moisFr(m)) + (dernierImport ? " · dernier import le " + dateFr(dernierImport.date.slice(0, 10)) : " · aucun relevé importé"),
    [segments([["mois", "Mois"], ["annee", "Année"]], annee ? "annee" : "mois", v => { etat.vue = v; rafraichirEcran(); }), selecteurMois(etat, rafraichirEcran),
     annee && budget ? h("button", {class: "discret", onclick: () => imprimerSynthese(budget, an)}, "Synthèse imprimable") : null]));

  let lignes = budget ? tableauBudget(budget, an, mo, mo, "") : [];
  // Marche courante seulement : les dépenses de projets (financées par l'épargne) sont suivies dans Projets
  const regP = reglesProjets();
  const borneB = d => (budget?.debut && budget.debut > d) ? budget.debut : d;
  const finMo = finDeMois(an + "-" + pad2(mo) + "-01");
  const tb = somme(lignes.filter(l => l.ligne), l => l.budget), tr = somme(lignes, l => l.realise) - depensesProjets(borneB(an + "-" + pad2(mo) + "-01"), finMo, regP);
  // Dépenses du mois saisies (tickets, factures, chèques) dont l'opération n'est pas encore au relevé,
  // retenues selon la même règle que le réalisé (hors « Hors budget » et revenus)
  // Une pièce dont le débit est déjà arrivé n'est plus en attente : l'ajouter compterait l'achat deux fois (22/12/2026)
  const dejaReleve = piecesDejaAuReleve();
  const piecesAnnee = vivants("justificatifs").filter(j => pieceOuverte(j) && !dejaReleve.has(j.id) && j.carte !== "ESPECES" && !estNoteFrais(j) && dateDepense(j) >= borneB(an + "-01-01") && dateDepense(j) <= finMo && !estDepenseProjet(j, regP, true)
    && (n => !NATURES_HORS_RESULTAT.includes(n) && n !== "Revenu")((budget?.lignes || []).find(x => x.categorie === j.categorie && (x.sousCategorie || "") === (j.sousCategorie || ""))?.nature || natureParDefaut(j.categorie)));
  // Ticket ventilé avant le relevé : ses parts « Hors budget » (avances pour un proche) ne sont pas des charges
  const partCourante = j => (j.montant || 0) - somme((j.ventilationPrevue || []).filter(p => horsResultat(p)), p => Math.abs(p.montant || 0));
  const piecesEnAttente = piecesAnnee.filter(j => dateDepense(j).slice(0, 7) === an + "-" + pad2(mo));
  // Pilotage au jour le jour (22/12/2026) : « Dépensé » et « Reste à dépenser » comptent les achats dès leur saisie,
  // sans attendre l'import hebdomadaire ; la part qui attend le relevé est dite sous le chiffre.
  const taEnAttente = somme(piecesEnAttente, partCourante), td = tr + taEnAttente;
  const cumulB = budget ? somme(tableauBudget(budget, an, 1, mo, ""), l => l.budget) : 0;
  const cumulR = budget ? somme(tableauBudget(budget, an, 1, mo, ""), l => l.realise) - depensesProjets(borneB(an + "-01-01"), finMo, regP) : 0;
  const cumulD = cumulR + somme(piecesAnnee, partCourante);
  const sim = simulerTresorerie(); const ana = ETAT_TRESO_CACHE || analyseTresorerie(sim);
  const bil = bilan(aujourdhui()); const bil0 = bilan(an + "-01-01");
  const ind = h("div", {class: "indicateurs"});
  if (annee && budget){
    const dA = donneesImpressionBudget(budget, an, 1, 12, ""), rA = lignesResultat(dA, 12);
    ind.appendChild(h("div", {class: "indicateur"}, h("div", {class: "lib"}, "Charges " + an), h("div", {class: "val"}, euros(dA.budget, 0)),
      h("div", {class: "det"}, "réalisé au " + dateCourte(finDeMois(m + "-01")) + " : " + euros(cumulR, 0) + " pour " + euros(cumulB, 0) + " budgétés"),
      h("div", {class: "jauge"}, h("span", {class: cumulR > cumulB ? "depasse" : "", style: {width: Math.min(100, cumulB ? cumulR / cumulB * 100 : 0) + "%"}}))));
    ind.appendChild(h("div", {class: "indicateur" + (rA.courant < 0 ? " attention" : "")}, h("div", {class: "lib"}, "Résultat courant " + an),
      h("div", {class: "val" + (rA.courant < 0 ? " neg" : "")}, eurosSigne(Math.round(rA.courant))),
      h("div", {class: "det"}, eurosSigne(Math.round(rA.courant / 12)) + " par mois · solde de l'année " + eurosSigne(Math.round(rA.soldeFinal)))));
  } else {
  ind.appendChild(h("div", {class: "indicateur"}, h("div", {class: "lib"}, "Dépensé en " + MOIS_LONG[mo - 1]),
    h("div", {class: "val"}, euros(td, 0)), h("div", {class: "det"}, budget ? "pour un budget de " + euros(tb, 0) + " · hors projets" : "aucun budget pour " + an),
    taEnAttente > 0.5 ? h("div", {class: "det discret"}, "dont " + euros(taEnAttente, 0) + " saisis, pas encore au relevé") : null,
    h("div", {class: "jauge"}, h("span", {class: td > tb ? "depasse" : "", style: {width: Math.min(100, tb ? td / tb * 100 : 0) + "%"}}))));
  ind.appendChild(h("div", {class: "indicateur"}, h("div", {class: "lib"}, "Reste à dépenser"),
    h("div", {class: "val" + (tb - td < 0 ? " neg" : "")}, euros(tb - td, 0)),
    h("div", {class: "det"}, "cumul " + an + " : ", h("span", {class: cumulB - cumulD >= 0 ? "pos" : "neg"}, euros(Math.abs(cumulB - cumulD), 0)), cumulB - cumulD >= 0 ? " sous le budget" : " au-dessus du budget")));
  }
  ind.appendChild(h("div", {class: "indicateur" + (ana?.premierBas ? " alerte" : "")}, h("div", {class: "lib"}, "Trésorerie au plus bas (12 mois)"),
    h("div", {class: "val"}, ana ? euros(ana.min.solde, 0) : "—"), h("div", {class: "det"}, ana ? "le " + dateFr(ana.min.date) + " · seuil " + euros(LIVRE.parametres.seuilBas, 0) : "pas de compte de trésorerie")));
  const vc = variationComparable(bil, bil0); const varNet = vc.variation;
  ind.appendChild(h("div", {class: "indicateur"}, h("div", {class: "lib"}, libellePatrimoine(bil)),
    h("div", {class: "val"}, bil.total >= 1e6 ? nombre(bil.total / 1e6) + " M€" : euros(bil.total, 0)),
    h("div", {class: "det"}, h("span", {class: varNet < 0 ? "neg" : "pos"}, eurosSigne(Math.round(varNet))), " depuis le 1er janvier" + (vc.exclus ? " (périmètre comparable)" : ""))));
  c.appendChild(ind);

  const a = compteATraiter();
  const grille = h("div", {class: "large-etroit"});
  const carteTreso = h("section", {class: "carte"}, h("h2", null, "Trésorerie de " + (sim ? sim.compte.nom : "—") + ", 12 mois"));
  if (sim) carteTreso.append(grapheTresorerie(sim, ana, 230, true), h("div", {class: "legende"},
    h("span", null, h("i", {style: {background: COULEURS.vert}}), "solde projeté"), h("span", null, h("i", {style: {background: COULEURS.garnet, height: "2px"}}), "seuil bas"),
    h("span", null, h("i", {style: {background: "repeating-linear-gradient(90deg,#6F8678 0 4px,transparent 4px 7px)", height: "2px"}}), "seuil haut")));
  else carteTreso.appendChild(h("p", {class: "vide"}, "Indiquez le compte de trésorerie dans les Réglages."));
  // Encart « Ce mois-ci » : quelques repères de trésorerie du compte suivi, sans doubler l'écran Trésorerie
  if (sim){
    const auj = aujourdhui(), fm = finDeMois(auj);
    const jm = sim.jours.filter(j => j.date <= fm);
    const finSolde = jm.length ? jm[jm.length - 1].solde : sim.soldeDepart;
    const bas = jm.reduce((m, j) => j.solde < m.solde ? j : m, {solde: sim.soldeDepart ?? 0, date: auj});
    const prochain = sim.evenements.find(e => e.montant < 0 && e.date <= ajouterJours(auj, 31));
    const directs = somme(encoursSaisis(j => !dejaReleve.has(j.id) && !paiementAVenir(j)).lignes.filter(l => /^(Virements|Chèques)/.test(l.moyen)), l => l.montant);
    const imp = vivants("imports").sort((a, b) => a.date < b.date ? 1 : -1)[0];
    const lignesM = [
      ["Solde connu" + (imp ? " (relevé importé le " + dateCourte(imp.date.slice(0, 10)) + ")" : ""), sim.soldeDepart],
      [(m => (/^[aeiou]/.test(m) ? "Fin d'" : "Fin de ") + m)(MOIS_LONG[+auj.slice(5, 7) - 1]) + ", prévu", finSolde],
      ["Point bas du mois (" + dateCourte(bas.date) + ")", bas.solde],
      prochain ? ["Prochain gros débit : " + prochain.libelle + " (" + dateCourte(prochain.date) + ")", prochain.montant] : null,
      directs > 0.5 ? ["Virements et chèques émis, pas encore au relevé", -directs] : null].filter(Boolean);
    carteTreso.append(h("h3", {style: {marginTop: ".8rem"}}, "Ce mois-ci"),
      h("table", {class: "serre", style: {width: "100%"}}, h("tbody", null, lignesM.map(([lib, v]) => h("tr", null, h("td", null, lib),
        h("td", {class: "num" + (v != null && v < 0 ? " neg" : "")}, v == null ? "—" : euros(v, 0)))))),
      h("p", {class: "note"}, "Détail jour par jour, seuils et virements à prévoir : écran Trésorerie."));
    // Encours des cartes (demande du 22/12/2026) : au centime, pour se comparer d'un coup d'œil à l'encours affiché par la banque
    const ec = encoursParCarte(dejaReleve);
    if (ec.length) carteTreso.append(h("h3", {style: {marginTop: ".8rem"}}, "Encours des cartes"),
      tableau([{titre: "Carte"}, {titre: "En banque", num: true}, {titre: "Saisi, pas encore en banque", num: true}, {titre: "Total", num: true}],
        ec.concat([{total: somme(ec, x => x.total), banque: somme(ec, x => x.banque), saisi: somme(ec, x => x.saisi), somme: true}]), {classe: "serre", ligne: x =>
        h("tr", {class: x.somme ? "total" : "cliquable", onclick: x.somme ? null : () => aller("operations", {compte: x.compte.id, nonDebitees: true, mois: ""})},
          h("td", null, x.somme ? "Total" : x.compte.nom, x.recu ? h("div", {class: "petit discret"}, (x.depuis ? "achats du " + dateCourte(x.depuis) + " au " : "reçu jusqu'au ") + dateCourte(x.recu)) : null),
          h("td", {class: "num"}, euros(x.banque)), h("td", {class: "num"}, x.saisi ? euros(x.saisi) : "—"), h("td", {class: "num"}, h("strong", null, euros(x.total))))}),
      h("p", {class: "note"}, "Achats pas encore débités du compte, à comparer à l'encours affiché par la banque. L'encours court depuis le dernier arrêté de la carte : il ne se confond pas avec les dépenses du mois."));
  }
  const li = (n, texte, ecran, bouton) => n ? h("li", null, h("span", null, h("span", {class: "compte-traiter"}, String(n)), " " + texte), h("button", {class: "mini", onclick: () => aller(ecran)}, bouton)) : null;
  const autos = vivants("justificatifs").filter(j => j.auto && !j.vu).length;
  const listeT = h("ul", {class: "liste-traiter"}, li(a.ops, "opération(s) à classer", "traiter", "Classer"), li(a.js, "justificatif(s) à rapprocher", "justificatifs", "Ouvrir"),
    li(BOITE_CACHE.length, "saisie(s) dans la boîte du téléphone", "boite", "Fusionner"), li(a.factures, "écart(s) de facture de cartes", "traiter", "Voir"),
    li(a.echeances, "échéance(s) à confirmer", "tresorerie", "Voir"), li(ana?.premierBas ? 1 : 0, "alerte de trésorerie", "tresorerie", "Voir"));
  if (!listeT.children.length) listeT.appendChild(h("li", null, h("span", {class: "discret"}, "Rien en attente.")));
  // Dépenses saisies (justificatifs) pas encore au relevé, par moyen de paiement
  const enc = encoursSaisis(j => !dejaReleve.has(j.id)), passees = encoursSaisis(j => dejaReleve.has(j.id));
  const frais = fraicheurReleves();
  const blocEnc = enc.lignes.length ? h("div", null, h("h3", null, "Dépenses saisies, pas encore au relevé"),
    tableau([{titre: "Payé avec"}, {titre: "Nombre", num: true}, {titre: "Montant", num: true}, {titre: "Depuis le"}], enc.lignes.concat([{moyen: "Total", n: enc.n, montant: enc.montant, total: true}]), {classe: "serre", ligne: x =>
      h("tr", {class: (x.total ? "total" : "cliquable"), onclick: x.total ? null : () => aller("justificatifs")}, h("td", null, x.moyen), h("td", {class: "num"}, String(x.n)), h("td", {class: "num"}, euros(x.montant, 0)), h("td", null, x.depuis ? dateFr(x.depuis) : ""))}),
    h("p", {class: "note"}, "Factures et tickets saisis dont l'opération n'est pas encore dans un relevé importé. Les prélèvements, eux, n'apparaissent qu'au relevé.")) : null;
  // Pièces dont le débit est déjà arrivé, ou dont le relevé est passé sans lui : à régler à la main, non ajoutées au « Dépensé »
  const blocPassees = passees.n ? h("p", null, h("strong", null, passees.n + " pièce(s), " + euros(passees.montant, 0)), " : relevé déjà reçu, à valider ou à rapprocher à la main (montant, carte ou date à vérifier). Non ajoutées au « Dépensé ». ",
    h("button", {class: "mini", onclick: () => aller("justificatifs")}, "Voir")) : null;
  const blocFrais = frais.length ? h("p", {class: "note"}, "Dernière opération reçue : " + frais.map(x => x.compte.nom + " " + dateCourte(x.date)).join(" · ") + ".") : null;
  // Avances remboursables (21/12/2026) : ce que chaque proche doit encore
  const av = avancesARembourser();
  const blocAv = av.length ? h("div", null, h("h3", null, "Avances à rembourser"),
    // Une ligne par personne : la carte « À traiter » est étroite, un tableau à quatre colonnes y débordait
    ...av.map(x => h("div", {style: {margin: ".3rem 0"}}, h("strong", null, x.personne), " : " + (x.du < -0.004 ? "trop remboursé de " : "reste dû "),
      h("strong", {class: x.du < -0.004 ? "neg" : ""}, euros(Math.abs(x.du))), h("span", {class: "petit discret"}, " (achats " + euros(x.achats) + ", remboursé " + euros(x.rembourse) + ")"),
      // Détail ligne à ligne : chaque achat (articles de la part) et chaque remboursement, pièce ou opération
      h("details", null, h("summary", {class: "petit"}, "Détail (" + x.lignes.length + ")"),
        // Liste plutôt que tableau : la carte « À traiter » est étroite
        ...x.lignes.map(l => h("div", {style: {padding: ".3rem 0", borderBottom: "1px solid var(--filet-clair)"}},
          h("div", {style: {display: "flex", justifyContent: "space-between", gap: ".5rem"}}, h("span", null, dateCourte(l.date) + " · " + l.fournisseur),
            h("strong", {class: l.montant > 0 ? "pos" : ""}, (l.montant > 0 ? "+" : "") + euros(Math.abs(l.montant)))),
          h("div", {class: "petit discret"}, (l.detail || (l.montant > 0 ? "remboursement" : "")) + " · " + l.etat
            + (l.total && Math.abs(l.total - l.montant) > 0.004 ? ", ticket de " + euros(Math.abs(l.total)) : ""))))))),
    h("p", {class: "note"}, "Achats classés ou ventilés en « " + CATEGORIE_AVANCES + " », moins les remboursements classés de même (en liquide : opération positive sur le compte Espèces). Hors budget : ils ne comptent ni dans le réalisé ni dans les statistiques.")) : null;
  grille.append(carteTreso, h("section", {class: "carte"}, h("h2", null, "À traiter"), listeT,
    autos ? h("p", {class: "note"}, autos + " rapprochement(s) fait(s) depuis le dernier passage, à contrôler et réversibles (« À traiter »)."): null, blocEnc, blocPassees, blocFrais, blocAv));
  c.appendChild(grille);

  // Revenus et résultat de l'année : mêmes chiffres que la version imprimable du budget
  if (budget){
    const d = donneesImpressionBudget(budget, an, 1, 12, "");
    // Charges courantes : même règle que la case « Charges » (dépenses de projets retirées, financées par l'épargne)
    const projetsAn = depensesProjets(borneB(an + "-01-01"), an + "-12-31", regP), realiseCourant = d.realise - projetsAn;
    const recurrents = d.revenusPrevus - d.revenusPonctuels, solde = recurrents - d.annuel;
    const nature = r => r.ponctuel && Math.abs(r.ponctuel - r.prevu) < 0.5 ? "ponctuel" : "récurrent";
    const res = (lib, v, cls) => h("tr", {class: cls || ""}, h("td", null, lib), h("td", {class: "num" + (v < 0 ? " neg" : "")}, typeof v === "number" ? eurosSigne(Math.round(v)) : v));
    const carteRev = h("section", {class: "carte"}, h("h2", null, "Revenus et résultat " + an),
      h("div", {class: "deux-colonnes"},
        tableau([{titre: "Revenu"}, {titre: "Nature"}, {titre: "Prévu " + an, num: true}, {titre: "Encaissé", num: true}], d.revenus, {classe: "serre", vide: "Aucun revenu prévu.", ligne: r => h("tr", null,
          h("td", null, r.poste || r.categorie, r.aConfirmer ? h("span", {class: "petit discret"}, " (à confirmer)") : null, r.calcule ? h("span", {class: "petit discret"}, " (estimé)") : null),
          h("td", {class: "discret"}, nature(r)), h("td", {class: "num"}, euros(r.prevu, 0)), h("td", {class: "num"}, r.realise ? euros(r.realise, 0) : "—"))}),
        h("div", {class: "tableau"}, h("table", {class: "serre"}, h("tbody", null,
          lignesResultat(d, 12).lignes.map(x => res(x.lib, x.v, x.total ? "total" : "")))))),
      h("p", {class: "note"}, "Encaissé à ce jour : " + euros(d.revenusRealises, 0) + " de revenus pour " + euros(realiseCourant, 0) + " de charges courantes"
        + (projetsAn > 0.5 ? " (hors " + euros(projetsAn, 0) + " de dépenses de projets, suivies dans Projets)" : "") + ". Produits de l'épargne estimés aux taux des comptes (Hypothèses). Détail et impression : écran Budget, « Version imprimable »."));
    c.appendChild(carteRev);
  }

  const deux = h("div", {class: "deux"});
  if (annee && budget){
    const aDate = tableauBudget(budget, an, 1, mo, ""), anL = tableauBudget(budget, an, 1, 12, "");
    const cats = [...new Set(anL.map(l => l.categorie))].map(cat => ({categorie: cat, annuel: somme(anL.filter(l => l.categorie === cat), l => l.annuel),
      budget: somme(aDate.filter(l => l.categorie === cat), l => l.budget), realise: somme(aDate.filter(l => l.categorie === cat), l => l.realise)}))
      .filter(x => Math.abs(x.annuel) > 0.5 || Math.abs(x.realise) > 0.5).sort((a, b) => b.annuel - a.annuel);
    // Dépenses de projets (financées par l'épargne) : montrées dans le réalisé, mais hors marche courante, donc hors écart
    const projCat = new Map();
    for (const p of partsPeriode(borneB(an + "-01-01"), finMo, q => !horsResultat(q) && q.nature !== "Revenu" && estDepenseProjet(q, regP))) projCat.set(p.categorie, (projCat.get(p.categorie) || 0) - p.montant);
    for (const x of cats) x.projet = projCat.get(x.categorie) || 0;
    const mentionProjet = x => x.projet < 0.5 ? null : h("span", {class: "petit discret"}, Math.abs(x.projet - x.realise) < 0.5 ? " (projet, hors marche courante)" : " (dont " + euros(x.projet, 0) + " de projet)");
    deux.appendChild(h("section", {class: "carte"}, h("h2", null, "Charges par catégorie, " + an),
      tableau([{titre: "Catégorie"}, {titre: "Budget " + an, num: true}, {titre: "Budget au " + dateCourte(finDeMois(m + "-01")), num: true}, {titre: "Réalisé", num: true}, {titre: "Écart", num: true}], cats, {classe: "serre", ligne: x => h("tr", null,
        h("td", null, x.categorie, mentionProjet(x)), h("td", {class: "num"}, euros(x.annuel, 0)), h("td", {class: "num"}, euros(x.budget, 0)), h("td", {class: "num"}, euros(x.realise, 0)),
        Math.abs(x.projet - x.realise) < 0.5 && x.projet >= 0.5 ? h("td", {class: "num discret"}, "—")
          : h("td", {class: "num " + (x.budget - (x.realise - x.projet) < 0 ? "neg" : "pos")}, eurosSigne(Math.round(x.budget - (x.realise - x.projet)))))}),
      cats.some(x => x.projet >= 0.5) ? h("p", {class: "note"}, "Les dépenses de projets figurent dans le réalisé mais pas dans l'écart : financées par l'épargne, elles sont suivies dans Projets.") : null));
  } else {
  // Mois en cours (demande du 08/12/2026) : comparer le réalisé du 1er au jour à ce qui était prévu à ce jour, pas au mois
  // entier. Réalisé : opérations, plus les tickets et factures saisis pas encore au relevé (dans leur catégorie, ou leur
  // ventilation prévue). Budget à date : une ligne qui a un jour de prélèvement (fixé ou habituel) compte en entier
  // une fois ce jour passé, ou dès qu'une dépense y est passée ; les autres au prorata des jours écoulés.
  // Une pièce saisie dont le paiement est encore à venir (« Payée le » après ce jour) n'est pas du réalisé à date : son
  // budget attend le même jour, la compter dès la saisie donnait un faux écart (loyer du 5 vu le 01/01/2027).
  const auj = aujourdhui(), enCours = m === auj.slice(0, 7);
  if (enCours){
    const habituels = sim?.compte ? joursHabituels(sim.compte.id, auj) : new Map();
    const jourAuj = +auj.slice(8, 10), nbJ = +finMo.slice(8, 10);
    lignes = lignes.map(l => {
      if (!l.ligne || l.realise > 0.5) return Object.assign({}, l);
      const jour = l.ligne.jour || habituels.get(cleLigne(l.categorie, l.sousCategorie));
      return Object.assign({}, l, {budget: jour ? (jour <= jourAuj ? l.budget : 0) : l.budget * jourAuj / nbJ});
    });
    const parCle = new Map(lignes.map(l => [cleLigne(l.categorie, l.sousCategorie), l]));
    for (const j of piecesEnAttente.filter(x => dateDepense(x) <= auj)){
      const parts = (j.ventilationPrevue || []).length ? j.ventilationPrevue.map(v => ({categorie: v.categorie, sousCategorie: v.sousCategorie, montant: -v.montant}))
        : [{categorie: j.categorie || "Sans catégorie", sousCategorie: j.sousCategorie || "", montant: j.montant || 0}];
      for (const p of parts){
        const k = cleLigne(p.categorie, p.sousCategorie);
        if (!parCle.has(k)){ const x = {ligne: null, categorie: p.categorie, sousCategorie: p.sousCategorie, budget: 0, realise: 0, horsBudget: true}; parCle.set(k, x); lignes.push(x); }
        const x = parCle.get(k); x.realise += p.montant; x.saisi = (x.saisi || 0) + p.montant;
      }
    }
  }
  // Budget moins détaillé que le classement (ex. « Courses non détaillées » au budget, achats ventilés par sous-catégorie
  // dans le réalisé) : comparer ligne à ligne donnerait de faux écarts (budget sans réalisé, réalisé sans budget).
  // Une catégorie qui a des lignes de budget et du réalisé hors de ces lignes est donc comparée en bloc.
  const enBloc = new Set(lignes.filter(l => l.horsBudget && l.realise > 0.5).map(l => l.categorie)
    .filter(cat => lignes.some(l => l.categorie === cat && !l.horsBudget && l.budget > 0)));
  const lignesEcarts = lignes.filter(l => !enBloc.has(l.categorie)).concat([...enBloc].map(cat => {
    const ls = lignes.filter(l => l.categorie === cat);
    return {categorie: cat, sousCategorie: null, budget: somme(ls, l => l.budget), realise: somme(ls, l => l.realise), saisi: somme(ls, l => l.saisi || 0), sousLignes: ls.length};
  }));
  const ecarts = lignesEcarts.filter(l => l.budget > 0.5 || l.realise > 0.5).map(l => Object.assign({}, l, {ecart: l.budget - l.realise})).sort((x, y) => Math.abs(y.ecart) - Math.abs(x.ecart)).slice(0, 6);
  const saisiEcarts = somme(ecarts, l => l.saisi || 0);
  deux.appendChild(h("section", {class: "carte"}, h("h2", null, "Plus forts écarts du mois" + (enCours ? ", au " + dateCourte(auj) : "")),
    tableau([{titre: "Poste"}, {titre: enCours ? "Budget à date" : "Budget", num: true}, {titre: "Réalisé", num: true}, {titre: "Écart", num: true}], ecarts, {ligne: l => h("tr", {class: "cliquable", onclick: () => l.sousCategorie === null ? aller("budget", {}) : aller("operations", {categorie: l.categorie + "|" + l.sousCategorie, mois: m})},
      h("td", null, l.sousCategorie === null ? l.categorie : l.categorie + " › " + l.sousCategorie,
        l.sousCategorie === null ? h("span", {class: "petit discret"}, " (" + l.sousLignes + " sous-catégories, budget moins détaillé que le classement)") : null, l.horsBudget ? h("span", {class: "petit discret"}, " (hors budget)") : null), h("td", {class: "num"}, euros(l.budget, 0)), h("td", {class: "num"}, euros(l.realise, 0), (l.saisi || 0) > 0.5 ? h("div", {class: "petit discret"}, "dont " + euros(l.saisi, 0) + " saisis") : null),
      h("td", {class: "num " + (l.ecart < 0 ? "neg" : "pos")}, eurosSigne(Math.round(l.ecart)))), vide: "Aucune dépense ce mois-ci."}),
    enCours ? h("p", {class: "note"}, "Mois en cours : budget prévu au " + dateCourte(auj) + " (une ligne à jour de prélèvement compte une fois ce jour passé, les autres au prorata des jours écoulés) ; réalisé = opérations"
      + (saisiEcarts > 0.5 ? " + tickets et factures saisis, pas encore au relevé" : "") + " ; un paiement à venir compte à sa date.") : null));
  }
  const lieux = LIVRE.parametres.lieux;
  const [p1, p2] = annee ? [1, 12] : [mo, mo];
  const parLieu = lieux.map(lx => ({lieu: lx, budget: budget ? somme(tableauBudget(budget, an, p1, p2, lx).filter(l => l.ligne), l => l.budget) : 0, realise: budget ? somme(tableauBudget(budget, an, p1, p2, lx), l => l.realise) : 0}));
  deux.appendChild(h("section", {class: "carte"}, h("h2", null, (annee ? "Répartition de l'année : " : "Répartition du mois : ") + lieux.join(", ")), grapheLieux(parLieu), h("p", {class: "note"}, "Budget en clair, réalisé en foncé (garnet en cas de dépassement).")));
  c.appendChild(deux);
}});

// Sans bien immobilier valorisé, le patrimoine affiché n'est que financier : on le dit.
function libellePatrimoine(bil){
  const immo = bil.rubriques.some(r => r.lignes.some(l => l.compte.type === "immobilier" && l.valeur));
  return immo ? "Patrimoine net" : "Patrimoine financier net";
}
/* ---------- Synthèse annuelle imprimable : pour des conseils, sans le détail ----------
   Charges par catégorie, revenus regroupés, résultat, épargne et patrimoine ; aucun fournisseur, sous-catégorie ni numéro de compte. */
function imprimerSynthese(budget, an){
  const d = donneesImpressionBudget(budget, an, 1, 12, ""), r = lignesResultat(d, 12), e0 = v => euros(v, 0);
  const z = vider(document.getElementById("impression") || document.body.appendChild(h("div", {id: "impression"})));
  z.appendChild(h("header", {class: "imp-tete"}, h("div", {class: "imp-foyer"}, LIVRE.parametres.nomFoyer || "Budget du foyer"), h("h1", null, "Synthèse " + an),
    h("div", {class: "imp-soustitre"}, "Revenus, charges, épargne et patrimoine · édité le " + dateFr(aujourdhui()) + " · montants annuels, estimations à la date d'édition")));
  z.appendChild(h("div", {class: "imp-chiffres"}, [["Revenus récurrents", e0(r.recurrents)], ["Charges", e0(d.budget)], ["Résultat courant", eurosSigne(Math.round(r.courant))], ["Par mois", eurosSigne(Math.round(r.courant / 12))]]
    .map(([l, v], i) => h("div", {class: i === 2 && r.courant < 0 ? "deficit" : ""}, h("div", {class: "lib"}, l), h("div", {class: "val"}, v)))));
  // Revenus regroupés
  const grp = new Map();
  for (const x of d.revenus){
    const g = x.categorie === "Produits de l'épargne" ? "Produits de l'épargne (estimés)" : x.ponctuel && Math.abs(x.ponctuel - x.prevu) < 0.5 ? "Revenus ponctuels" : /pension|retraite/i.test(x.poste) ? "Pensions de retraite" : "Autres revenus récurrents";
    grp.set(g, (grp.get(g) || 0) + x.prevu);
  }
  z.appendChild(h("h2", null, "Revenus"));
  z.appendChild(h("table", {class: "imp-budget imp-resultat"}, h("tbody", null, [...grp].sort((a, b) => b[1] - a[1]).map(([g, v]) => h("tr", null, h("td", null, g), h("td", {class: "num"}, e0(v)))),
    h("tr", {class: "imp-total"}, h("td", null, "Total des revenus"), h("td", {class: "num"}, e0(d.revenusPrevus))))));
  // Charges par catégorie
  const cats = new Map();
  for (const n of d.natures) for (const ca of n.categories) cats.set(ca.categorie, (cats.get(ca.categorie) || 0) + ca.annuel);
  // Les catégories de moins de 1 % des charges sont regroupées : une synthèse ne détaille pas les petits postes
  const seuil = 0.01 * (d.budget || 0); let petits = 0;
  for (const [cat, v] of [...cats]) if (Math.abs(v) < seuil || cat === "Divers"){ petits += v; cats.delete(cat); }
  const lc = [...cats].filter(x => Math.abs(x[1]) > 0.5).sort((a, b) => b[1] - a[1]);
  if (Math.abs(petits) > 0.5) lc.push(["Divers et petites dépenses", petits]);
  z.appendChild(h("h2", null, "Charges par catégorie"));
  z.appendChild(h("table", {class: "imp-budget"}, h("thead", null, h("tr", null, h("th", null, "Catégorie"), h("th", {class: "num"}, "Budget " + an), h("th", {class: "num"}, "Part"))),
    h("tbody", null, lc.map(([cat, v]) => h("tr", null, h("td", null, cat), h("td", {class: "num"}, e0(v)), h("td", {class: "num discret"}, Math.round(v / (d.budget || 1) * 100) + " %"))),
      h("tr", {class: "imp-total"}, h("td", null, "Total des charges"), h("td", {class: "num"}, e0(d.budget)), h("td")))));
  if (d.parLieu.length > 1) z.appendChild(h("p", {class: "imp-note"}, "Par lieu : " + d.parLieu.map(x => x.lieu + " " + e0(x.annuel) + " (" + Math.round(x.annuel / (d.annuel || 1) * 100) + " %)").join(", ") + "."));
  z.appendChild(h("h2", null, "Résultat"));
  z.appendChild(h("table", {class: "imp-budget imp-resultat"}, h("tbody", null, r.lignes.map(x => h("tr", {class: x.total ? "imp-total" : ""}, h("td", null, x.lib), h("td", {class: "num" + (x.v < 0 ? " neg" : "")}, eurosSigne(Math.round(x.v))))))));
  // Épargne et patrimoine
  const ep = simulerEpargne(), dec = decompositionEpargne(ep), bil = bilan(aujourdhui());
  z.appendChild(h("h2", null, "Épargne disponible et patrimoine"));
  const lignesEp = [["Épargne disponible au " + dateFr(ep.depart), dec.depart, true], ["Cessions de titres prévues (12 mois)", dec.cessions], ["Projets (nets des reprises)", dec.projets],
    ["Prélèvements pour le compte courant", dec.courant], ["Rendement estimé des placements", dec.rendement], ["Épargne disponible dans 12 mois", dec.fin, true]].filter(x => x[2] || Math.abs(x[1]) > 0.5);
  z.appendChild(h("table", {class: "imp-budget imp-resultat"}, h("tbody", null, lignesEp.map(([l, v, tot]) => h("tr", {class: tot ? "imp-total" : ""}, h("td", null, l), h("td", {class: "num"}, tot ? e0(v) : eurosSigne(Math.round(v))))))));
  z.appendChild(h("table", {class: "imp-budget imp-resultat"}, h("tbody", null,
    bil.rubriques.map(rb => { const v = somme(rb.lignes.filter(l => l.valeur !== null), l => l.valeur); return Math.abs(v) > 0.5 ? h("tr", null, h("td", null, rb.titre), h("td", {class: "num"}, e0(v))) : null; }),
    h("tr", {class: "imp-total"}, h("td", null, libellePatrimoine(bil) + " au " + dateFr(bil.date)), h("td", {class: "num"}, e0(bil.total))))));
  z.appendChild(h("p", {class: "imp-note"}, "Valeurs brutes, sans fiscalité latente. Revenus : pensions et autres revenus prévus ; produits de l'épargne estimés aux taux retenus, comptés à l'exercice. "
    + "Charges : budget de l'année. Épargne disponible : livrets, assurances-vie, épargne retraite et PEA, à leur dernière valorisation. Patrimoine : dernières valeurs connues de tous les comptes" + (libellePatrimoine(bil) === "Patrimoine net" ? "." : ", hors biens immobiliers.")));
  lancerImpression(z, an, "Synthèse " + an);
}
