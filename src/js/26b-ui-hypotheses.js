/* ================= Hypothèses : la fiche de données des projections (28/12/2026) =================
   Demande de l'auteur : comme la feuille d'hypothèses d'un modèle Excel, un seul endroit où lire, contrôler et
   modifier ce sur quoi reposent la trésorerie, l'épargne et le résultat prévisionnel. Les valeurs communes (prix,
   taux d'impôt) refont les montants des échéances qui en dépendent (14b-hypotheses), après aperçu. Pour le reste, rien n'y est recopié : chaque ligne lit et écrit la donnée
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
/* Taux saisi en pour cent : nombre, null si vide (retour au défaut), undefined si illisible ou hors bornes.
   Lu comme un nombre décimal, pas comme un montant : lireMontant prend « 3,125 » pour 3 125. */
function lireDecimal(texte){
  const t = String(texte ?? "").replace(/[\s\u00a0\u202f%€]/g, "").replace(/\u2212/g, "-").replace(",", ".");
  return /^-?(\d+\.?\d*|\.\d+)$/.test(t) ? parseFloat(t) : NaN;
}
function lireTaux(texte, min, max){
  if (!String(texte).replace("%", "").trim()) return null;
  const v = lireDecimal(texte);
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
function fixerTauxReserve(texte){
  const v = lireTaux(texte, 0, 20);
  if (v === undefined) return false;
  modifierParametres({tauxReserveImpots: v}); return true;
}
const UNITES_HYPOTHESE = {"€": "€", "%": "%"};
const valeurHypothese = x => nombre(x.valeur, 2) + " " + x.unite;

/* « 2027 : 1,8 ; 2028 : 1,1 » → {2027: 1.8, 2028: 1.1} ; vide → null ; undefined si un morceau est illisible. */
function lireTauxParAnnee(texte){
  const r = {};
  for (const m of String(texte || "").split(/[;\n]/).map(x => x.trim()).filter(Boolean)){
    const x = /^(20\d{2})\s*[:=]\s*(.+)$/.exec(m), v = x ? lireTaux(x[2], -20, 30) : undefined;
    if (v === undefined || v === null) return undefined;
    r[x[1]] = v;
  }
  return Object.keys(r).length ? r : null;
}
const texteTauxParAnnee = a => Object.keys(a || {}).sort().map(k => k + " : " + nombre(a[k], 2)).join(" ; ");

/* Changer une valeur commune : l'effet est montré avant d'être appliqué. Rend true si la valeur a été changée. */
async function changerHypothese(x, texte){
  const v = lireDecimal(texte);
  if (isNaN(v) || v < 0 || (x.unite === "%" && v > 100)){ message("Valeur illisible : rien n'a été modifié.", true); return false; }
  if (Math.abs(v - x.valeur) < 1e-9) return false;
  const effet = effetHypothese(x.cle, v);
  const source = h("input", {type: "text", value: "", placeholder: x.source || "notification, courriel, décision…"});
  const ok = await dialogue({titre: x.libelle + " : de " + valeurHypothese(x) + " à " + nombre(v, 2) + " " + x.unite, large: true, corps: h("div", null,
    effet.recalculees.length ? tableau([{titre: "Montants recalculés"}, {titre: "Récurrence"}, {titre: "Avant", num: true}, {titre: "Après", num: true}, {titre: "Écart", num: true}], effet.recalculees, {classe: "serre", ligne: r =>
      h("tr", null, h("td", null, r.echeance.libelle), h("td", null, r.echeance.recurrence || "unique"), h("td", {class: "num"}, euros(r.avant)), h("td", {class: "num"}, euros(r.apres)), montantCellule(arrondiCent(r.apres - r.avant)))})
      : effet.indexees.length ? null : h("p", null, "Aucun montant n'est recalculé."),
    effet.indexees.length ? tableau([{titre: "Versement revalorisé, au " + dateFr(effet.indexees[0].date)}, {titre: "Avant", num: true}, {titre: "Après", num: true}, {titre: "Écart", num: true}], effet.indexees, {classe: "serre", ligne: r =>
      h("tr", null, h("td", null, r.echeance.libelle), h("td", {class: "num"}, euros(r.avant)), h("td", {class: "num"}, euros(r.apres)), montantCellule(arrondiCent(r.apres - r.avant)))}) : null,
    effet.aRefaire.length ? h("div", {class: "bandeau alerte", style: {marginTop: ".8rem"}}, "Calculés hors de l'application, ils ne changeront pas et seront marqués « à recalculer » : " + effet.aRefaire.map(e => e.libelle).join(" ; ") + ".") : null,
    champ("Source de la nouvelle valeur", source, "Laissée vide, l'ancienne source est conservée avec la mention de l'ancienne valeur.")),
    actions: [{libelle: "Annuler", classe: "discret", valeur: false}, {libelle: "Appliquer", classe: "primaire", valeur: true}]});
  if (!ok) return false;
  const n = fixerHypothese(x.cle, {valeur: v, date: aujourdhui(), source: source.value.trim() || (x.source ? x.source + " " : "") + "(valeur précédente : " + valeurHypothese(x) + ")"});
  message("Enregistré : " + n + " échéance(s) recalculée(s).");
  return true;
}
async function editerHypothese(x){
  const lib = h("input", {type: "text", value: x?.libelle || ""}), val = h("input", {type: "text", inputmode: "decimal", value: x ? nombre(x.valeur, 2) : ""});
  const unite = selection(Object.entries(UNITES_HYPOTHESE), x?.unite || "€"), source = h("textarea", {rows: 3, style: {width: "100%"}}); source.value = x?.source || "";
  const conf = h("input", {type: "checkbox", checked: !!x?.aConfirmer, id: "hyp-conf"});
  const annees = h("input", {type: "text", value: texteTauxParAnnee(x?.annees), placeholder: "2027 : 1,8 ; 2028 : 1,1"});
  const usages = x ? vivants("echeances").filter(e => hypothesesUtilisees(e).includes(x.cle)) : [];
  const ok = await dialogue({titre: x ? "Modifier l'hypothèse" : "Nouvelle valeur commune", corps: h("div", null, champ("Libellé", lib),
    x ? h("p", {class: "note"}, "La valeur (" + valeurHypothese(x) + ") se change dans le tableau, avec l'aperçu de son effet." + (usages.length ? " Utilisée par " + usages.length + " échéance(s)." : "")) : h("div", {class: "grille-champs"}, champ("Valeur", val), champ("Unité", unite)),
    !x || x.unite === "%" ? champ("Taux connus par année (revalorisations seulement)", annees, "Chaque année publiée remplace la valeur du tableau, qui vaut pour les années suivantes.") : null,
    champ("Source", source), h("div", {class: "case"}, conf, h("label", {for: "hyp-conf"}, "À confirmer"))),
    actions: [x && !usages.length ? {libelle: "Supprimer", classe: "danger", action: () => { supprimer("hypotheses", x.id); return true; }} : null, {libelle: "Annuler", classe: "discret", valeur: false},
      {libelle: "Enregistrer", classe: "primaire", action: () => {
        const v = x ? x.valeur : lireDecimal(val.value);
        if (!lib.value.trim() || isNaN(v) || v < 0){ message("Libellé et valeur requis.", true); return false; }
        const ta = lireTauxParAnnee(annees.value);
        if (ta === undefined){ message("Taux par année illisibles : écrire « 2027 : 1,8 ; 2028 : 1,1 ».", true); return false; }
        fixerHypothese(x ? x.cle : "h" + idAleatoire(8), Object.assign({libelle: lib.value.trim(), source: source.value.trim(), aConfirmer: conf.checked, annees: ta}, x ? {} : {valeur: v, unite: unite.value, date: aujourdhui()}));
        return true;
      }}].filter(Boolean)});
  if (ok) rafraichirEcran();
}
/* Formule d'une échéance : aucune, cession (titres × prix) ou pension (brut, prélèvements, impôt à la source). */
async function editerFormule(e){
  const c = e.calcul || {}, communes = u => vivants("hypotheses").filter(x => x.unite === u).map(x => [x.cle, x.libelle + " (" + valeurHypothese(x) + ")"]);
  const type = selection([["", "aucune : montant saisi"], ["cession", "cession : titres × prix"], ["pension", "pension : brut → versé"]], c.type || "");
  const dec = v => h("input", {type: "text", inputmode: "decimal", value: typeof v === "number" ? String(v).replace(".", ",") : ""});
  const titres = dec(c.titres), diviseur = dec(c.diviseur || 1), prix = selection(communes("€"), c.prix || ""), deja = dec(c.dejaCompte);
  const brut = dec(c.brut), net = dec(c.net), imposable = dec(c.imposable), taux = selection(communes("%"), c.taux || ""), regime = selection(Object.entries(REGIMES_PENSION), c.regime || "base");
  const zc = h("div", {class: "grille-champs"}, champ("Nombre de titres", titres), champ("Divisé en", diviseur, "3 pour un paiement par tiers."), champ("Prix", prix),
    champ("Déjà compté dans l'épargne à (facultatif)", deja, "Prix par titre du dernier relevé, pour une vente à l'intérieur d'un PEA : seul l'écart compte."));
  const zp = h("div", {class: "grille-champs"}, champ("Brut mensuel", brut), champ("Régime", regime), champ("Taux d'impôt à la source", taux),
    champ("Net avant impôt notifié (facultatif)", net, "Vide : estimé d'après le brut."), champ("Net imposable notifié (facultatif)", imposable));
  const repete = !!e.recurrence && e.recurrence !== "unique";
  const reval = selection([["", "aucune"], ...communes("%")], e.reval?.cle || ""), des = champDate({value: e.reval?.des || ""});
  const zr = h("div", {class: "grille-champs"}, champ("Revalorisation annuelle", reval), champ("Premier versement revalorisé", des, "Puis une hausse par an, à la même date."));
  const reviser = h("input", {type: "checkbox", checked: !!e.aReviser, id: "ech-reviser"});
  const apercu = h("p", {class: "note"});
  const lire = () => {
    if (type.value === "cession"){ const n = lireDecimal(titres.value), d = lireDecimal(diviseur.value || "1"), k = deja.value.trim() ? lireDecimal(deja.value) : 0; return k >= 0 && n > 0 && d > 0 && prix.value ? Object.assign({type: "cession", titres: n, prix: prix.value}, d !== 1 ? {diviseur: d} : {}, k ? {dejaCompte: k} : {}) : undefined; }
    if (type.value === "pension"){
      const b = lireDecimal(brut.value), f = {}; if (!(b > 0) || !taux.value) return undefined;
      for (const [k, z] of [["net", net], ["imposable", imposable]]) if (z.value.trim()){ const v = lireDecimal(z.value); if (!(v > 0)) return undefined; f[k] = v; }
      return Object.assign({type: "pension", brut: b, regime: regime.value, taux: taux.value}, f);
    }
    return null;
  };
  const maj = () => { zc.hidden = type.value !== "cession"; zp.hidden = type.value !== "pension"; const f = lire();
    apercu.textContent = f ? texteCalcul(f) + " = " + euros(montantCalcule(f)) + " (actuellement " + euros(e.montant) + ")" : f === null ? "Le montant de " + euros(e.montant) + " reste tel quel et se modifie dans l'échéance." : "Complétez les champs."; };
  const corps = h("div", null, h("p", {class: "note", style: {marginTop: 0}}, e.libelle), champ("Formule", type), zc, zp, apercu, repete ? zr : null,
    h("div", {class: "case"}, reviser, h("label", {for: "ech-reviser"}, "À réviser : montant notifié, mais un nouveau calcul est annoncé")));
  corps.addEventListener("input", maj); corps.addEventListener("change", maj); maj();
  const ok = await dialogue({titre: "Formule du montant", large: true, corps, actions: [{libelle: "Annuler", classe: "discret", valeur: false}, {libelle: "Enregistrer", classe: "primaire", action: () => {
    const f = lire(); if (f === undefined){ message("Champs incomplets ou illisibles.", true); return false; }
    if (repete && reval.value && !dateSaisieOk(des, "Premier versement revalorisé")) return false;
    if (f){ e.calcul = f; e.montant = montantCalcule(f); } else delete e.calcul;
    if (repete && reval.value) e.reval = {cle: reval.value, des: des.value}; else delete e.reval;
    e.aReviser = reviser.checked;
    enregistrer("echeances", e); return true; }}]});
  if (ok) rafraichirEcran();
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

  /* Valeurs communes : une seule saisie pour toutes les échéances qui en dépendent */
  const communes = vivants("hypotheses").sort((a, b) => a.libelle.localeCompare(b.libelle, "fr"));
  const perimees = vivants("echeances").filter(e => echeanceAVenir(e) && dependancesPerimees(e).length);
  if (perimees.length) c.appendChild(h("div", {class: "bandeau alerte"}, perimees.length + " montant(s) à recalculer hors de l'application, une hypothèse ayant changé : " + perimees.map(e => e.libelle).join(" ; ") + "."));
  carte("Valeurs communes", tableau([{titre: "Hypothèse"}, {titre: "Valeur", num: true}, {titre: "Utilisée par"}, {titre: "Au"}, {titre: "Statut"}, {titre: ""}], communes,
    {classe: "serre", vide: "Aucune valeur commune : ajoutez un prix de cession ou un taux d'impôt, puis reliez-y des échéances par « Formule ».", ligne: x => {
      const n = vivants("echeances").filter(e => e.active !== false && hypothesesUtilisees(e).includes(x.cle)).length;
      return h("tr", {class: x.aConfirmer ? "choisie" : ""}, h("td", null, x.libelle, x.annees ? h("div", {class: "petit"}, "Taux connus : " + texteTauxParAnnee(x.annees) + " ; ensuite, la valeur ci-contre") : null, h("div", {class: x.source ? "petit discret" : "petit neg"}, x.source || "source non indiquée")),
        h("td", {class: "num"}, h("input", {type: "text", inputmode: "decimal", value: nombre(x.valeur, 2), "aria-label": x.libelle, title: x.libelle, style: {width: "6rem", textAlign: "right"}, onchange: async ev => { await changerHypothese(x, ev.target.value); rafraichirEcran(); }}), " " + x.unite),
        h("td", null, n + " échéance(s)"), h("td", null, x.date ? dateFr(x.date) : "—"), h("td", null, x.aConfirmer ? h("span", {class: "neg"}, "à confirmer") : "confirmée"),
        h("td", null, h("button", {class: "mini discret", onclick: () => editerHypothese(x)}, "Modifier"))); }}),
    h("div", {class: "outils", style: {marginTop: ".5rem"}}, h("button", {class: "mini discret", onclick: () => editerHypothese(null)}, "Nouvelle valeur commune")));

  /* Placements */
  const pl = hypothesesPlacements();
  const defautNouveaux = typeof p.tauxNouveauxPlacements !== "number";
  carte("Rendement des placements",
    tableau([{titre: "Placement"}, {titre: "Solde connu", num: true}, {titre: "Taux annuel brut", num: true}, {titre: "Produit sur un an", num: true}, {titre: "Origine du taux"}],
      [{nouveaux: true}, {reserve: true}, ...pl], {classe: "serre", ligne: x => x.reserve
        ? h("tr", null, h("td", null, h("strong", null, "Réserve d'impôt"), h("div", {class: "petit discret"}, "part des sommes nouvelles qui attend l'impôt des cessions")),
          h("td", {class: "num discret"}, euros(somme(impotsAReserver(aujourdhui(), ajouterMois(aujourdhui(), 24)), y => y.montant), 0) + " à payer"),
          h("td", {class: "num"}, saisie(nombre(tauxReserveImpots(), 2), "4.5rem", "Taux de la réserve d'impôt, en % par an", fixerTauxReserve), " %"), h("td", {class: "num discret"}, "au jour le jour"),
          h("td", null, typeof p.tauxReserveImpots !== "number" ? h("span", {class: "discret"}, "comme les sommes nouvelles") : "saisie"))
        : x.nouveaux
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
        h("td", null, e.libelle, e.projet ? h("span", {class: "libbanque"}, "projet " + e.projet + (e.enveloppe ? ", enveloppe globale" : "")) : null, e.calcul ? h("div", {class: "petit"}, texteCalcul(e.calcul)) : null,
          e.reval ? h("div", {class: "petit"}, texteRevalorisation(e)) : null,
          ...dependancesPerimees(e).map(d => h("div", {class: "petit neg"}, "à recalculer : " + (obtenir("hypotheses", idHypothese(d.cle))?.libelle || d.cle) + ", " + nombre(d.avant, 2) + " lors du calcul, " + nombre(d.apres, 2) + " aujourd'hui")),
          e.note ? h("div", {class: "petit discret"}, e.note) : h("div", {class: "petit neg"}, "source non indiquée")),
        montantCellule(e.montant), h("td", null, e.recurrence || "unique"), h("td", null, dateFr(e.debut)), h("td", null, e.fin ? dateFr(e.fin) : "—"),
        h("td", null, e.aConfirmer ? h("span", {class: "neg"}, "à confirmer") : e.aReviser ? h("span", {class: "neg"}, "à réviser") : "confirmée"), h("td", null, h("button", {class: "mini discret", onclick: () => editerEcheance(e)}, "Modifier"), " ",
          e.projet || cle === "impots" ? null : h("button", {class: "mini discret", title: "Relier ce montant à une valeur commune", onclick: () => editerFormule(e)}, "Formule"),
          dependancesPerimees(e).length ? h("button", {class: "mini discret", title: "Le montant tient déjà compte des valeurs actuelles", onclick: () => { enregistrer("echeances", noterDependancesAJour(e)); rafraichirEcran(); }}, "Montant à jour") : null))}));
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
