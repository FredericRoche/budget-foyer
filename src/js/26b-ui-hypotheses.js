/* ================= Hypothèses : la fiche de données des projections (28/12/2026) =================
   Demande de l'auteur : comme la feuille d'hypothèses d'un modèle Excel, un seul endroit où lire, contrôler et
   modifier ce sur quoi reposent la trésorerie, l'épargne et le résultat prévisionnel. Première étape : l'écran
   rassemble l'existant sans changer un calcul. Rien n'y est recopié : chaque ligne lit et écrit la donnée
   d'origine (paramètre, compte ou échéance), si bien qu'il ne peut pas y avoir deux valeurs. */

/* Une échéance compte encore dans les projections si elle est active et qu'il lui reste au moins un versement :
   la date de fin ne suffit pas (pension du 9 finissant le 31 : après le 9 du dernier mois, plus rien ne vient). */
function echeanceAVenir(e, date = aujourdhui()){
  if (e.active === false) return false;
  if ((e.debut || "") > date) return !e.fin || e.fin >= e.debut;
  if (!e.recurrence || e.recurrence === "unique") return false;
  return !e.fin || occurrences(e, ajouterJours(date, 1), e.fin).length > 0;
}
/* Rubrique d'une échéance : chacune tombe dans une seule, la première qui convient. */
const RUBRIQUES_HYPOTHESES = [["projets", "Projets"], ["impots", "Impôts"], ["cessions", "Cessions et autres mouvements de capital"], ["revenus", "Pensions et autres revenus"], ["charges", "Autres échéances"]];
function rubriqueHypothese(e){
  if (e.projet) return "projets";
  if (e.categorie === "Impôts") return "impots";
  if (estCapital(e)) return "cessions";
  return e.montant > 0 && e.categorie !== "Transfert" ? "revenus" : "charges";
}
/* Comptes dont le taux entre dans une projection : les placements mobilisables, avec leur solde connu. */
function hypothesesPlacements(date = aujourdhui()){
  return vivants("comptes").filter(estMobilisable).map(c => {
    const solde = soldeCompte(c, date) || 0, taux = tauxRendement(c);
    return {compte: c, solde, taux, parDefaut: typeof c.rendement !== "number", produit: Math.round(solde * taux) / 100};
  }).sort((a, b) => b.solde - a.solde);
}
function hypothesesEcheances(date = aujourdhui()){
  const r = Object.fromEntries(RUBRIQUES_HYPOTHESES.map(([k]) => [k, []]));
  for (const e of vivants("echeances")) if (echeanceAVenir(e, date)) r[rubriqueHypothese(e)].push(e);
  for (const k of Object.keys(r)) r[k].sort((a, b) => (a.debut || "") < (b.debut || "") ? -1 : 1);
  return r;
}
/* Taux saisi en pour cent : nombre, null si vide (retour au défaut), undefined si illisible ou hors bornes. */
function lireTaux(texte, min, max){
  const t = String(texte).replace("%", "").trim();
  if (!t) return null;
  const v = lireMontant(t);
  return isNaN(v) || v < min || v > max ? undefined : v;
}
function fixerTauxCompte(c, texte){
  const v = lireTaux(texte, -50, 50);
  if (v === undefined) return false;
  if (v === null) delete c.rendement; else c.rendement = v;
  enregistrer("comptes", c); return true;
}
function fixerTauxNouveaux(texte){
  const v = lireTaux(texte, 0, 20);
  if (v === undefined) return false;
  modifierParametres({tauxNouveauxPlacements: v}); return true;
}
/* Renvoi depuis un autre écran : la valeur y reste visible, elle se modifie ici. */
const lienHypotheses = texte => h("button", {class: "lien", title: "Modifier dans Hypothèses", onclick: () => aller("hypotheses")}, texte);

declarerEcran("hypotheses", {titre: "Hypothèses", rendre(c){
  const p = LIVRE.parametres;
  const saisie = (valeur, largeur, aide, fixer) => h("input", {type: "text", inputmode: "decimal", value: valeur, "aria-label": aide, title: aide, style: {width: largeur, textAlign: "right"}, onchange: ev => {
    if (!fixer(ev.target.value)) message("Valeur illisible : rien n'a été modifié.", true); else message("Enregistré.");
    rafraichirEcran(); }});
  const origine = defaut => defaut ? h("span", {class: "discret"}, "valeur par défaut") : "saisie";
  const carte = (titre, ...contenu) => c.appendChild(h("section", {class: "carte", style: {marginBottom: "1rem"}}, h("h2", null, titre), ...contenu));
  const parRubrique = hypothesesEcheances(), enSuspens = Object.values(parRubrique).flat().filter(echeanceAConfirmer).length;
  c.appendChild(entete("Hypothèses", "Tout ce sur quoi reposent la trésorerie, l'épargne et le résultat prévisionnels · une valeur modifiée ici l'est partout" + (enSuspens ? " · " + enSuspens + " échéance(s) à confirmer" : ""),
    [h("button", {class: "discret", onclick: () => editerEcheance(null)}, "Nouvelle échéance")]));

  /* Placements */
  const pl = hypothesesPlacements();
  const defautNouveaux = typeof p.tauxNouveauxPlacements !== "number";
  carte("Rendement des placements",
    tableau([{titre: "Placement"}, {titre: "Solde connu", num: true}, {titre: "Taux annuel brut", num: true}, {titre: "Produit sur un an", num: true}, {titre: "Origine du taux"}],
      [{nouveaux: true}, ...pl], {classe: "serre", ligne: x => x.nouveaux
        ? h("tr", null, h("td", null, h("strong", null, "Sommes nouvelles"), h("div", {class: "petit discret"}, "cessions, moins ce que l'épargne finance")), h("td", {class: "num discret"}, "—"),
          h("td", {class: "num"}, saisie(nombre(tauxNouveauxPlacements(), 2), "4.5rem", "Taux des sommes nouvelles, en % par an", fixerTauxNouveaux), " %"), h("td", {class: "num discret"}, "au jour le jour"), h("td", null, origine(defautNouveaux)))
        : h("tr", null, h("td", null, x.compte.nom, h("div", {class: "petit discret"}, [TYPES_COMPTE[x.compte.type], x.compte.titulaire].filter(Boolean).join(" · "))), h("td", {class: "num"}, euros(x.solde, 0)),
          h("td", {class: "num"}, saisie(nombre(x.taux, 2), "4.5rem", "Taux de " + x.compte.nom + ", en % par an", t => fixerTauxCompte(x.compte, t)), " %"), h("td", {class: "num"}, euros(x.produit, 0)), h("td", null, origine(x.parDefaut)))}),
    h("p", {class: "note"}, "Taux bruts, avant frais et impôts. Une case vidée revient au taux par défaut. Les placements marqués non mobilisables (Réglages › Comptes) n'entrent dans aucune projection et n'apparaissent pas ici."));

  /* Trésorerie */
  const seuil = cle => t => { const v = lireMontant(t); if (isNaN(v)) return false; modifierParametres({[cle]: v}); return true; };
  const suivi = obtenir("comptes", p.compteTresorerie) || comptesDeType("courant")[0];
  const lignesT = [
    ["Seuil bas du compte courant", h("span", null, saisie(nombre(p.seuilBas, 0), "7.5rem", "Seuil bas", seuil("seuilBas")), " €"), "En dessous : alerte de découvert et approvisionnement par l'épargne."],
    ["Seuil haut du compte courant", h("span", null, saisie(nombre(p.seuilHaut, 0), "7.5rem", "Seuil haut", seuil("seuilHaut")), " €"), "Au-dessus pendant 30 jours de suite : excédent à placer."],
    ["Compte suivi", suivi ? suivi.nom : "aucun", "Se choisit dans Réglages › Comptes."],
    ["Prélèvement de la carte Amex", "le " + jourPrelevementAmex(suivi?.id) + " du mois", p.amexJourPrelevement ? "Valeur enregistrée." : "Déduit des derniers prélèvements relevés."],
    ["Virement des intérêts des livrets", "le " + JOUR_VIREMENT_LIVRETS + " janvier", "Intérêts de l'année écoulée, versés au compte courant. Fixé dans l'application."]];
  carte("Trésorerie", tableau([{titre: "Hypothèse"}, {titre: "Valeur", num: true}, {titre: "Effet ou origine"}], lignesT, {classe: "serre", ligne: x => h("tr", null, h("td", null, x[0]), h("td", {class: "num"}, x[1]), h("td", {class: "discret"}, x[2]))}));

  /* Échéances, par rubrique : montant, dates, statut et source (la note) */
  for (const [cle, titre] of RUBRIQUES_HYPOTHESES){
    const liste = parRubrique[cle];
    if (!liste.length) continue;
    carte(titre + " (" + liste.length + ")", tableau([{titre: "Hypothèse", cle: e => e.libelle}, {titre: "Montant", num: true, cle: e => e.montant}, {titre: "Récurrence"}, {titre: "À partir du", cle: e => e.debut || ""}, {titre: "Jusqu'au"}, {titre: "Statut"}, {titre: ""}],
      liste, {classe: "serre", ligne: e => h("tr", {class: e.aConfirmer ? "choisie" : ""},
        h("td", null, e.libelle, e.projet ? h("span", {class: "libbanque"}, "projet " + e.projet + (e.enveloppe ? ", enveloppe globale" : "")) : null, e.note ? h("div", {class: "petit discret"}, e.note) : h("div", {class: "petit neg"}, "source non indiquée")),
        montantCellule(e.montant), h("td", null, e.recurrence || "unique"), h("td", null, dateFr(e.debut)), h("td", null, e.fin ? dateFr(e.fin) : "—"),
        h("td", null, e.aConfirmer ? h("span", {class: "neg"}, "à confirmer") : "confirmée"), h("td", null, h("button", {class: "mini discret", onclick: () => editerEcheance(e)}, "Modifier")))}));
  }

  /* Charges courantes : le budget actif de chaque année, qui se modifie ligne à ligne dans son écran */
  const an = +aujourdhui().slice(0, 4), budgets = anneesBudget().filter(a => a >= an).map(budgetActif).filter(Boolean);
  if (budgets.length) carte("Charges courantes", tableau([{titre: "Budget"}, {titre: "Année"}, {titre: "Lignes", num: true}, {titre: "Total annuel", num: true}, {titre: ""}], budgets, {classe: "serre", ligne: b =>
    h("tr", null, h("td", null, b.nom), h("td", null, String(b.annee)), h("td", {class: "num"}, String((b.lignes || []).length)), h("td", {class: "num"}, euros(somme(b.lignes || [], l => l.annuel || 0), 0)),
      h("td", null, h("button", {class: "mini discret", onclick: () => aller("budget")}, "Voir le budget")))}));
  const inactives = vivants("echeances").filter(e => e.active === false).length;
  c.appendChild(h("p", {class: "note"}, "Les échéances passées" + (inactives ? " et les " + inactives + " échéance(s) inactive(s)" : "") + " ne comptent plus dans les projections : elles restent visibles dans ",
    h("button", {class: "lien", onclick: () => aller("tresorerie")}, "Trésorerie"), ". Le texte sous chaque ligne en donne la source ; il se modifie avec le reste de l'échéance."));
}});
