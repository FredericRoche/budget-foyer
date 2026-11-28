/* ================= Reporting : les documents à éditer, en un seul endroit =================
   Demandé le 28/11/2026 : les restitutions étaient dispersées (tableau de bord, Budget et réalisé, Coût par site,
   Bilan, Projets), chacune avec sa façon de choisir la période. Ici, une période, un lieu et un projet choisis une
   fois, puis la liste des documents. Les exports de contrôle (Opérations, Fournisseurs, Justificatifs, Réglages)
   restent sur leurs écrans : ce sont des outils de travail, pas des restitutions. */
declarerEcran("reporting", {titre: "Documents", rendre(c, etat){
  const m = moisCourant(etat), an = +m.slice(0, 4), mo = +m.slice(5, 7), periode = etat.periode || "annee";
  const [d1, d2] = periode === "mois" ? [mo, mo] : periode === "cumul" ? [1, mo] : [1, 12];
  const lieu = etat.lieu || "", projets = nomsProjets(), projet = projets.includes(etat.projet) ? etat.projet : "";
  const budget = budgetActif(an);
  const finPer = finDeMois(an + "-" + pad2(d2) + "-01"), dateBilan = finPer < aujourdhui() ? finPer : aujourdhui();
  c.appendChild(entete("Documents", "Restitutions à imprimer ou à exporter · période, lieu et projet choisis une fois pour tous", []));
  const lieuSel = selection([["", "Tous les lieux"], ...LIVRE.parametres.lieux.map(l => [l, l])], lieu, {onchange: e => { etat.lieu = e.target.value; rafraichirEcran(); }});
  const projSel = selection([["", "Tous les projets"], ...projets.map(p => [p, p])], projet, {onchange: e => { etat.projet = e.target.value; rafraichirEcran(); }});
  c.appendChild(h("div", {class: "carte", style: {display: "flex", gap: "1.2rem", flexWrap: "wrap", alignItems: "center"}},
    h("label", null, "Période ", choixPeriode(etat, rafraichirEcran)), h("label", null, "Lieu ", lieuSel), projets.length ? h("label", null, "Projet ", projSel) : null));
  const per = libellePeriode(an, d1, d2, periode);
  const sansBudget = "aucun budget pour " + an;
  const docs = [
    {titre: "Réalisé de l'année", quoi: "Produits, charges courantes et projets par catégorie et sous-catégorie, par lieu, comparés à l'année précédente (à période égale tant que l'année n'est pas finie) ; annexe des douze mois par sous-catégorie. Le document de clôture.",
      portee: "année " + an + " entière", format: "PDF", faire: () => imprimerRealise(String(an)), ecran: () => { (ETAT_ECRAN.realise = ETAT_ECRAN.realise || {}).an = String(an); aller("realise"); }},
    {titre: "Budget et réalisé", quoi: "Chiffres de tête, charges par lieu et par nature › catégorie › sous-catégorie, revenus, résultat ; annexe mois par mois.",
      portee: per + (lieu ? " · " + lieu : ""), format: "PDF", manque: !budget && sansBudget, faire: () => imprimerBudget(budget, an, d1, d2, lieu, periode)},
    {titre: "Coût par site", quoi: "Chaque lieu poste par poste : coût du logement, autres coûts propres au site, budget et réalisé.",
      portee: per, format: "PDF", manque: !budget && sansBudget, faire: () => imprimerCoutParSite(budget, an, d1, d2, periode)},
    {titre: projet ? "État du projet « " + projet + " »" : "État des projets", quoi: "Devis (signature, facturé, payé, reste), factures reçues et leur état, paiements au relevé, récapitulatif par poste. Pour croiser le suivi avec les architectes.",
      portee: "état au " + dateFr(aujourdhui()), format: "PDF", manque: !projets.length && "aucun projet", faire: () => imprimerEtatProjets(projet)},
    {titre: "Synthèse pour les conseils", quoi: "Revenus regroupés, charges par catégorie (petits postes regroupés), résultat, épargne et patrimoine ; ni fournisseur ni numéro de compte.",
      portee: "année " + an + " (budget)", format: "PDF", manque: !budget && sansBudget, faire: () => imprimerSynthese(budget, an)},
    {titre: "Bilan et compte de résultat", quoi: "Actif, passif et résultat du 1er janvier à la date du bilan, avec l'ouverture de l'exercice.",
      portee: "au " + dateFr(dateBilan), format: "Excel", faire: () => exporterPatrimoine(bilan(dateBilan), bilan(ajouterJours(an + "-01-01", -1)), dateBilan)},
    {titre: "Budget et réalisé, détail", quoi: "Toutes les lignes de budget avec leur réalisé, mois par mois, pour retravailler les chiffres.",
      portee: "année " + an + (lieu ? " · " + lieu : ""), format: "Excel", manque: !budget && sansBudget, faire: () => exporterBudget(budget, an, lieu)}];
  c.appendChild(h("section", {class: "carte"}, tableau([{titre: "Document"}, {titre: "Contenu"}, {titre: "Portée"}, {titre: ""}], docs, {ligne: d => h("tr", null,
    h("td", null, h("strong", null, d.titre), h("div", {class: "petit discret"}, d.format)), h("td", {class: "petit"}, d.quoi), h("td", {class: "petit"}, d.manque ? h("span", {class: "discret"}, d.manque) : d.portee),
    h("td", {style: {whiteSpace: "nowrap"}}, h("button", {class: "mini", disabled: !!d.manque, onclick: () => d.faire()}, d.format === "Excel" ? "Exporter" : "Éditer"),
      d.ecran ? h("button", {class: "mini discret", onclick: () => d.ecran()}, "Voir à l'écran") : null))})));
  c.appendChild(h("p", {class: "note"}, "Les documents PDF s'ouvrent dans la fenêtre d'impression : choisir « Enregistrer au format PDF » pour un fichier. "
    + "Les exports de contrôle restent sur leurs écrans : Opérations, Fournisseurs, Justificatifs (fiabilité de la lecture), Réglages (sauvegarde)."));
}});
