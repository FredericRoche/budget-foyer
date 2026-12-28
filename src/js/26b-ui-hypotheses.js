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
    return {compte: c, solde, taux, parDefaut: valeurSerie(serieRendement(c), moisDuJour()) === null, produit: Math.round(solde * taux) / 100};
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
/* Taux posé à partir d'un mois. Sans série, la valeur d'avant était le taux par défaut : elle est gardée (null). Une case
   vidée retire la valeur de cette période. Rend la nouvelle série, ou undefined si le texte est illisible. */
function serieAvecTaux(serie, texte, p, min, max){
  const v = lireTaux(texte, min, max);
  return v === undefined ? undefined : poserValeur(Object.keys(serie).length ? serie : {0: null}, p, v);
}
function fixerTauxCompte(c, texte, p = moisDuJour()){
  const s = serieAvecTaux(serieRendement(c), texte, p, -50, 50), avant = tauxRendement(c, p);
  if (s === undefined) return false;
  c.serieRendement = s;
  const v = valeurSerie(s, moisDuJour()); if (v === null) delete c.rendement; else c.rendement = v;
  enregistrer("comptes", c);
  if (tauxRendement(c, p) !== avant) journaliser({genre: "taux", libelle: "Rendement de " + c.nom, periode: p, unite: "%", avant, apres: tauxRendement(c, p), source: ""});
  return true;
}
function fixerTauxGeneral(cle, libelle, lire, texte, p){
  const s = serieAvecTaux(serieTaux(cle), texte, p, 0, 20), avant = lire(p);
  if (s === undefined) return false;
  modifierParametres({[cle]: valeurSerie(s, moisDuJour()), seriesTaux: Object.assign({}, LIVRE.parametres.seriesTaux, {[cle]: s})});
  if (lire(p) !== avant) journaliser({genre: "taux", libelle, periode: p, unite: "%", avant, apres: lire(p), source: ""});
  return true;
}
const fixerTauxNouveaux = (texte, p = moisDuJour()) => fixerTauxGeneral("tauxNouveauxPlacements", "Rendement des sommes nouvelles", tauxNouveauxPlacements, texte, p);
const fixerTauxReserve = (texte, p = moisDuJour()) => fixerTauxGeneral("tauxReserveImpots", "Rendement de la réserve d'impôt", tauxReserveImpots, texte, p);

/* Débuts de période proposés : ceux de la série, et le mois habituel de chaque année à venir. */
function debutsPeriodes(serie, mois, nb = 6){
  const m = moisDuJour(), a = +m.slice(0, 4), premier = pad2(mois) <= m.slice(5) ? a : a - 1, r = new Set(Object.keys(serie).filter(k => k !== "0"));
  for (let i = 0; i <= nb; i++) r.add(premier + i + "-" + pad2(mois));
  return [...r].sort();
}
/* Période montrée d'abord : celle en cours, ou la suivante si elle commence dans le mois qui vient. */
function periodeParDefaut(debuts){
  const m = ajouterJours(aujourdhui(), 31).slice(0, 7);
  return debuts.filter(d => d <= m).pop() || debuts[0];
}
async function demanderMois(){
  const mois = selection(MOIS_LONG.map((n, i) => [pad2(i + 1), n]), moisDuJour().slice(5)), an = h("input", {type: "number", value: moisDuJour().slice(0, 4), min: 2000, max: 2100});
  return dialogue({titre: "Autre mois de départ", corps: h("div", {class: "grille-champs"}, champ("Mois", mois), champ("Année", an)), actions: [{libelle: "Annuler", classe: "discret", valeur: null},
    {libelle: "Choisir", classe: "primaire", action: () => { if (!(+an.value >= 2000 && +an.value <= 2100)){ message("Année à saisir sur quatre chiffres.", true); return false; } return an.value + "-" + mois.value; }}]});
}
/* Une valeur et sa période : la liste choisit la période montrée, la case modifie cette période seulement.
   o : {cle, serie, mois, lire(p), changer(p, texte), unite, largeur, libelle}. « changer » rend false si illisible. */
function champPeriode(o, etat){
  const choisies = etat.periodes || (etat.periodes = {}), debuts = debutsPeriodes(o.serie, o.mois);
  let p = choisies[o.cle] || periodeParDefaut(debuts);
  if (!debuts.includes(p)){ debuts.push(p); debuts.sort(); }
  const montrer = () => { const v = o.lire(p); return v === null ? "" : nombreExact(v); };
  const valeur = h("input", {type: "text", inputmode: "decimal", value: montrer(), "aria-label": o.libelle, title: o.libelle, style: {width: o.largeur || "4.5rem", textAlign: "right"}, onchange: async ev => {
    choisies[o.cle] = p; if (await o.changer(p, ev.target.value) === false) message("Valeur illisible : rien n'a été modifié.", true); rafraichirEcran(); }});
  const liste = selection([...debuts.map((d, i) => [d, nomPeriode(d, debuts[i + 1]) + (o.serie[d] !== undefined ? " •" : "")]), ["autre", "Autre mois…"]], p, {title: "Période de la valeur (• : fixée pour cette période)", "aria-label": "Période, " + o.libelle, style: {width: "auto", marginRight: ".4rem"}, onchange: async ev => {
    if (ev.target.value === "autre"){ const m = await demanderMois(); if (m) choisies[o.cle] = m; rafraichirEcran(); return; }
    p = choisies[o.cle] = ev.target.value; valeur.value = montrer(); }});
  return h("span", {style: {whiteSpace: "nowrap"}}, liste, valeur, " " + o.unite);
}
const historiqueSerie = serie => { const t = texteSerie(serie, v => v === null ? "par défaut" : nombreExact(v)); return t ? h("div", {class: "petit"}, t) : null; };
const UNITES_HYPOTHESE = {"€": "€", "%": "%"};
const valeurHypothese = (x, p) => { const v = lireHypothese(x.cle, p); return v === null ? "—" : nombreExact(v) + " " + x.unite; };

/* Changer une valeur commune : l'effet est montré avant d'être appliqué. Rend true si la valeur a été changée. */
async function changerHypothese(x, p, texte){
  const serie = serieDe(x), retirer = !String(texte).trim() && serie[p] !== undefined, v = retirer ? null : lireDecimal(texte);
  if (!retirer && (isNaN(v) || v < 0 || (x.unite === "%" && v > 100))) return false;
  if (!retirer && Math.abs(v - (lireHypothese(x.cle, p) ?? NaN)) < 1e-9) return true;
  const effet = effetHypothese(x.cle, v, p), suite = clesSerie(poserValeur(serie, p, 0)), portee = nomPeriode(p, suite[suite.indexOf(p) + 1]);
  const source = h("input", {type: "text", value: "", placeholder: x.source || "notification, courriel, décision…"});
  const ok = await dialogue({titre: x.libelle + ", " + portee + " : de " + valeurHypothese(x, p) + " à " + (retirer ? "la valeur précédente" : nombreExact(v) + " " + x.unite), large: true, corps: h("div", null,
    effet.recalculees.length ? tableau([{titre: "Montants recalculés"}, {titre: "Récurrence"}, {titre: "Avant", num: true}, {titre: "Après", num: true}, {titre: "Écart", num: true}], effet.recalculees, {classe: "serre", ligne: r =>
      h("tr", null, h("td", null, r.echeance.libelle, r.echeance.recurrence && r.echeance.recurrence !== "unique" ? h("div", {class: "petit discret"}, "versement de " + nomMois(r.mois)) : null), h("td", null, r.echeance.recurrence || "unique"), h("td", {class: "num"}, euros(r.avant)), h("td", {class: "num"}, euros(r.apres)), montantCellule(arrondiCent(r.apres - r.avant)))})
      : effet.indexees.length ? null : h("p", null, "Aucun montant n'est recalculé."),
    effet.indexees.length ? tableau([{titre: "Versement revalorisé, au " + dateFr(effet.indexees[0].date)}, {titre: "Avant", num: true}, {titre: "Après", num: true}, {titre: "Écart", num: true}], effet.indexees, {classe: "serre", ligne: r =>
      h("tr", null, h("td", null, r.echeance.libelle), h("td", {class: "num"}, euros(r.avant)), h("td", {class: "num"}, euros(r.apres)), montantCellule(arrondiCent(r.apres - r.avant)))}) : null,
    effet.aRefaire.length ? h("div", {class: "bandeau alerte", style: {marginTop: ".8rem"}}, "Calculés hors de l'application, ils ne changeront pas et seront marqués « à recalculer » : " + effet.aRefaire.map(e => e.libelle).join(" ; ") + ".") : null,
    champ("Source de la nouvelle valeur", source, "Les autres périodes gardent leur valeur, et l'ancienne reste au journal. Laissée vide, la source actuelle est conservée.")),
    actions: [{libelle: "Annuler", classe: "discret", valeur: false}, {libelle: "Appliquer", classe: "primaire", valeur: true}]});
  if (!ok) return true;
  fixerHypothese(x.cle, Object.assign({valeur: v, date: aujourdhui()}, source.value.trim() ? {source: source.value.trim()} : {}), p);
  message("Enregistré : " + effet.recalculees.length + " échéance(s) recalculée(s).");
  return true;
}
async function editerHypothese(x){
  const lib = h("input", {type: "text", value: x?.libelle || ""}), val = h("input", {type: "text", inputmode: "decimal", value: ""});
  const unite = selection(Object.entries(UNITES_HYPOTHESE), x?.unite || "€"), source = h("textarea", {rows: 3, style: {width: "100%"}}); source.value = x?.source || "";
  const conf = h("input", {type: "checkbox", checked: !!x?.aConfirmer, id: "hyp-conf"});
  const mois = selection([["", "déduit de son usage" + (x ? " (" + MOIS_LONG[moisHabituel(Object.assign({}, x, {mois: null})) - 1] + ")" : "")], ...MOIS_LONG.map((n, i) => [String(i + 1), n])], x?.mois ? String(x.mois) : "");
  const usages = x ? vivants("echeances").filter(e => hypothesesUtilisees(e).includes(x.cle)) : [];
  const ok = await dialogue({titre: x ? "Modifier l'hypothèse" : "Nouvelle valeur commune", corps: h("div", null, champ("Libellé", lib),
    x ? h("p", {class: "note"}, "La valeur (" + valeurHypothese(x) + ") se change dans le tableau, avec l'aperçu de son effet." + (usages.length ? " Utilisée par " + usages.length + " échéance(s)." : "")) : h("div", {class: "grille-champs"}, champ("Valeur", val), champ("Unité", unite)),
    champ("Mois où elle change d'habitude", mois, "Il sert à proposer les périodes : septembre pour l'impôt à la source, novembre pour l'Agirc-Arrco, janvier pour les régimes de base."),
    champ("Source", source), h("div", {class: "case"}, conf, h("label", {for: "hyp-conf"}, "À confirmer"))),
    actions: [x && !usages.length ? {libelle: "Supprimer", classe: "danger", action: () => { supprimer("hypotheses", x.id); return true; }} : null, {libelle: "Annuler", classe: "discret", valeur: false},
      {libelle: "Enregistrer", classe: "primaire", action: () => {
        const v = x ? 0 : lireDecimal(val.value);
        if (!lib.value.trim() || isNaN(v) || v < 0){ message("Libellé et valeur requis.", true); return false; }
        fixerHypothese(x ? x.cle : "h" + idAleatoire(8), Object.assign({libelle: lib.value.trim(), source: source.value.trim(), aConfirmer: conf.checked, mois: +mois.value || null}, x ? {} : {valeur: v, unite: unite.value, date: aujourdhui()}));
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
    apercu.textContent = f ? texteCalcul(f, moisDe(e)) + " = " + euros(montantCalcule(f, lireHypothese, moisDe(e))) + " (actuellement " + euros(e.montant) + ")" : f === null ? "Le montant de " + euros(e.montant) + " reste tel quel et se modifie dans l'échéance." : "Complétez les champs."; };
  const corps = h("div", null, h("p", {class: "note", style: {marginTop: 0}}, e.libelle), champ("Formule", type), zc, zp, apercu, repete ? zr : null,
    h("div", {class: "case"}, reviser, h("label", {for: "ech-reviser"}, "À réviser : montant notifié, mais un nouveau calcul est annoncé")));
  corps.addEventListener("input", maj); corps.addEventListener("change", maj); maj();
  const ok = await dialogue({titre: "Formule du montant", large: true, corps, actions: [{libelle: "Annuler", classe: "discret", valeur: false}, {libelle: "Enregistrer", classe: "primaire", action: () => {
    const f = lire(); if (f === undefined){ message("Champs incomplets ou illisibles.", true); return false; }
    if (repete && reval.value && !dateSaisieOk(des, "Premier versement revalorisé")) return false;
    const avant = etatEcheance(e);
    if (f){ e.calcul = f; e.montant = montantCalcule(f, lireHypothese, moisDe(e)); } else delete e.calcul;
    if (repete && reval.value) e.reval = {cle: reval.value, des: des.value}; else delete e.reval;
    e.aReviser = reviser.checked;
    enregistrer("echeances", e); journaliserEcheance(e, avant, f ? texteCalcul(f, moisDe(e)) : ""); return true; }}]});
  if (ok) rafraichirEcran();
}

/* Changements à venir d'une pension à formule : « puis 3 312,45 € dès sept. 2027 ». */
function texteSuite(e){
  if (!e.calcul || !e.recurrence || e.recurrence === "unique") return null;
  const x = obtenir("hypotheses", idHypothese(e.calcul.taux || e.calcul.prix)), t = clesSerie(serieDe(x)).filter(k => k !== "0" && k > moisDe(e) && (!e.fin || k <= e.fin.slice(0, 7))).map(k => euros(montantCalcule(e.calcul, lireHypothese, k)) + " dès " + nomMois(k));
  return t.length ? h("div", {class: "petit"}, "Puis, hors revalorisation : " + t.join(" ; ")) : null;
}

/* Renvoi depuis un autre écran : la valeur y reste visible, elle se modifie ici. */
const lienHypotheses = texte => h("button", {class: "lien", title: "Modifier dans Hypothèses", onclick: () => aller("hypotheses")}, texte);

declarerEcran("hypotheses", {titre: "Hypothèses", rendre(c, etat){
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
      return h("tr", {class: x.aConfirmer ? "choisie" : ""}, h("td", null, x.libelle, historiqueSerie(serieDe(x)), h("div", {class: x.source ? "petit discret" : "petit neg"}, x.source || "source non indiquée")),
        h("td", {class: "num"}, champPeriode({cle: x.cle, serie: serieDe(x), mois: moisHabituel(x), lire: m => lireHypothese(x.cle, m), changer: (m, t) => changerHypothese(x, m, t), unite: x.unite, largeur: "5.5rem", libelle: x.libelle}, etat)),
        h("td", null, n + " échéance(s)"), h("td", null, x.date ? dateFr(x.date) : "—"), h("td", null, x.aConfirmer ? h("span", {class: "neg"}, "à confirmer") : "confirmée"),
        h("td", null, h("button", {class: "mini discret", onclick: () => editerHypothese(x)}, "Modifier"))); }}),
    h("div", {class: "outils", style: {marginTop: ".5rem"}}, h("button", {class: "mini discret", onclick: () => editerHypothese(null)}, "Nouvelle valeur commune")));

  /* Placements */
  const pl = hypothesesPlacements();
  const sN = serieTaux("tauxNouveauxPlacements"), sR = serieTaux("tauxReserveImpots"), regle = serie => Object.values(serie).some(v => typeof v === "number");
  carte("Rendement des placements",
    tableau([{titre: "Placement"}, {titre: "Solde connu", num: true}, {titre: "Taux annuel brut", num: true}, {titre: "Produit sur un an", num: true}, {titre: "Origine du taux"}],
      [{nouveaux: true}, {reserve: true}, ...pl], {classe: "serre", ligne: x => x.reserve
        ? h("tr", null, h("td", null, h("strong", null, "Réserve d'impôt"), h("div", {class: "petit discret"}, "part des sommes nouvelles qui attend l'impôt des cessions"), historiqueSerie(sR)),
          h("td", {class: "num discret"}, euros(somme(impotsAReserver(aujourdhui(), ajouterMois(aujourdhui(), 24)), y => y.montant), 0) + " à payer"),
          h("td", {class: "num"}, champPeriode({cle: "_reserve", serie: sR, mois: 1, lire: tauxReserveImpots, changer: (m, t) => fixerTauxReserve(t, m), unite: "%", libelle: "Taux de la réserve d'impôt, en % par an"}, etat)), h("td", {class: "num discret"}, "au jour le jour"),
          h("td", null, !regle(sR) ? h("span", {class: "discret"}, "comme les sommes nouvelles") : "saisie"))
        : x.nouveaux
        ? h("tr", null, h("td", null, h("strong", null, "Sommes nouvelles"), h("div", {class: "petit discret"}, "cessions, moins ce que l'épargne finance"), historiqueSerie(sN)), h("td", {class: "num discret"}, "—"),
          h("td", {class: "num"}, champPeriode({cle: "_nouveaux", serie: sN, mois: 1, lire: tauxNouveauxPlacements, changer: (m, t) => fixerTauxNouveaux(t, m), unite: "%", libelle: "Taux des sommes nouvelles, en % par an"}, etat)), h("td", {class: "num discret"}, "au jour le jour"), h("td", null, origine(!regle(sN))))
        : h("tr", null, h("td", null, x.compte.nom, h("div", {class: "petit discret"}, [TYPES_COMPTE[x.compte.type], x.compte.titulaire].filter(Boolean).join(" · ")), historiqueSerie(serieRendement(x.compte))), h("td", {class: "num"}, euros(x.solde, 0)),
          h("td", {class: "num"}, champPeriode({cle: "cpt:" + x.compte.id, serie: serieRendement(x.compte), mois: 1, lire: m => tauxRendement(x.compte, m), changer: (m, t) => fixerTauxCompte(x.compte, t, m), unite: "%", libelle: "Taux de " + x.compte.nom + ", en % par an"}, etat)), h("td", {class: "num"}, euros(x.produit, 0)), h("td", null, origine(x.parDefaut)))}),
    h("p", {class: "note"}, "Taux bruts, avant frais et impôts. La liste choisit la période (• : valeur fixée pour elle) ; modifier 2028 ne touche pas 2027. Une case vidée revient à la valeur précédente. « Produit sur un an » : au taux du mois en cours. Les placements marqués non mobilisables (Réglages › Comptes) n'entrent dans aucune projection et n'apparaissent pas ici."));

  /* Trésorerie */
  const seuil = cle => t => { const v = lireMontant(t); if (isNaN(v)) return false; journaliser({genre: "seuil", libelle: cle === "seuilBas" ? "Seuil bas du compte courant" : "Seuil haut du compte courant", unite: "€", avant: p[cle] || 0, apres: v, source: ""}); modifierParametres({[cle]: v}); return true; };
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
        h("td", null, e.libelle, e.projet ? h("span", {class: "libbanque"}, "projet " + e.projet + (e.enveloppe ? ", enveloppe globale" : "")) : null, e.calcul ? h("div", {class: "petit"}, texteCalcul(e.calcul, moisDe(e))) : null, texteSuite(e),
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
  sectionPhotos(carte, etat, an);
  sectionJournal(carte, etat);
  const inactives = vivants("echeances").filter(e => e.active === false).length;
  c.appendChild(h("p", {class: "note"}, "Les échéances passées" + (inactives ? " et les " + inactives + " échéance(s) inactive(s)" : "") + " ne comptent plus dans les projections : elles restent visibles dans ",
    h("button", {class: "lien", onclick: () => aller("tresorerie")}, "Trésorerie"), ". Le texte sous chaque ligne en donne la source ; il se modifie avec le reste de l'échéance."));
}});

/* ---------- Photos annuelles ---------- */
function sectionPhotos(carte, etat, an){
  const annees = anneesBudget().filter(a => a >= an - 1), photos = vivants("photosHypotheses").sort((a, b) => a.quand < b.quand ? 1 : -1);
  const choix = selection(annees.map(a => [String(a), String(a)]), String(annees.includes(an + 1) && +aujourdhui().slice(5, 7) === 12 ? an + 1 : an), {style: {width: "auto"}});
  const prendre = async () => {
    const lib = h("input", {type: "text", value: "Budget " + choix.value + " arrêté"});
    const ok = await dialogue({titre: "Photo de " + choix.value, corps: h("div", null, champ("Nom de la photo", lib), h("p", {class: "note"}, "Garde les hypothèses de l'année, ses échéances, ses revenus, ses charges et son résultat prévus aujourd'hui. Elle ne changera plus.")),
      actions: [{libelle: "Annuler", classe: "discret", valeur: false}, {libelle: "Prendre la photo", classe: "primaire", valeur: true}]});
    if (!ok) return;
    const x = prendrePhoto(+choix.value, lib.value.trim() || "Photo " + choix.value);
    if (x){ etat.photo = x.id; message("Photo enregistrée."); } else message("Aucun budget actif pour " + choix.value + ".", true);
    rafraichirEcran();
  };
  const ouverte = photos.find(x => x.id === etat.photo);
  carte("Photos annuelles", h("p", {class: "note", style: {marginTop: 0}}, "Une photo fige les hypothèses et le résultat prévu d'une année, pour les comparer plus tard à la prévision du moment et au réalisé."),
    annees.length ? h("div", {class: "outils", style: {marginBottom: ".6rem"}}, h("label", {style: {margin: 0}}, "Année ", choix), h("button", {class: "mini primaire", onclick: prendre}, "Prendre la photo")) : h("p", {class: "vide"}, "Créez d'abord un budget."),
    photos.length ? tableau([{titre: "Photo"}, {titre: "Année"}, {titre: "Prise le"}, {titre: "Résultat courant prévu", num: true}, {titre: "Solde prévu", num: true}, {titre: ""}], photos, {classe: "serre", ligne: x => h("tr", {class: x === ouverte ? "choisie" : ""}, h("td", null, x.libelle), h("td", null, String(x.annee)), h("td", null, dateFr(x.quand.slice(0, 10))),
      montantCellule(x.resultat.courant, null, 0), montantCellule(x.resultat.solde, null, 0), h("td", null, h("button", {class: "mini discret", onclick: () => { etat.photo = x === ouverte ? null : x.id; rafraichirEcran(); }}, x === ouverte ? "Refermer" : "Comparer"), " ",
        h("button", {class: "mini discret", onclick: async () => { if (await confirmer("Supprimer la photo « " + x.libelle + " » ?", "Supprimer")){ supprimer("photosHypotheses", x.id); rafraichirEcran(); } }}, "Supprimer")))}) : null,
    ouverte ? vueComparaison(ouverte) : null);
}
function vueComparaison(photo){
  const k = comparerPhoto(photo);
  if (!k) return h("p", {class: "vide"}, "Le budget de " + photo.annee + " n'existe plus : la photo reste enregistrée, sans comparaison possible.");
  const e0 = v => v === null || v === undefined ? "—" : euros(v, 0), ecart = x => (x.actuel || 0) - (x.photo || 0);
  const montants = (titre, lignes, realise) => lignes.length ? tableau([{titre}, {titre: "Photo", num: true}, {titre: "Prévu aujourd'hui", num: true}, {titre: "Écart", num: true}, ...(realise ? [{titre: "Réalisé", num: true}] : [])], lignes, {classe: "serre", ligne: x =>
    h("tr", {class: x.total ? "total" : ""}, h("td", null, x.libelle), h("td", {class: "num"}, e0(x.photo)), h("td", {class: "num"}, e0(x.actuel)), Math.abs(ecart(x)) < 0.5 ? h("td", {class: "num discret"}, "—") : montantCellule(ecart(x), null, 0), realise ? h("td", {class: "num"}, e0(x.realise)) : null)}) : null;
  const r = photo.resultat, a = k.actuel.resultat, hyp = k.hypotheses.filter(x => x.photo !== x.actuel), ech = k.echeances.filter(x => Math.abs(ecart(x)) >= 0.5);
  const bloc = (t, z) => [h("h3", {style: {marginTop: "1rem"}}, t), z];
  return h("div", {style: {marginTop: "1rem"}}, h("h3", null, "« " + photo.libelle + " » comparée à aujourd'hui"),
    montants("Résultat " + photo.annee, [["Revenus récurrents", "recurrents"], ["Charges budgétées", "charges"], ["Résultat courant", "courant", true], ["Revenus ponctuels", "ponctuels"], ["Solde de la période", "solde", true]].map(([libelle, c, total]) => ({libelle, photo: r[c], actuel: a[c], total}))),
    ...bloc("Hypothèses changées depuis", hyp.length ? tableau([{titre: "Hypothèse"}, {titre: "Photo"}, {titre: "Aujourd'hui"}], hyp, {classe: "serre", ligne: x => h("tr", null, h("td", null, x.libelle), h("td", null, x.photo || "—"), h("td", null, x.actuel || "—"))}) : h("p", {class: "note"}, "Aucune.")),
    ...bloc("Échéances changées depuis", ech.length ? montants("Total de l'année", ech) : h("p", {class: "note"}, "Aucune.")),
    ...bloc("Revenus", montants("Poste", k.revenus, true)), ...bloc("Charges", montants("Catégorie", k.charges, true)));
}

/* ---------- Journal des modifications ---------- */
function sectionJournal(carte, etat){
  const tout = lignesJournal(), dire = (x, v) => v === null || v === undefined ? "—" : typeof v === "number" ? nombreExact(v) + (x.unite ? " " + x.unite : "") : v;
  carte("Journal des modifications (" + tout.length + ")", tableau([{titre: "Quand"}, {titre: "Hypothèse"}, {titre: "À partir de"}, {titre: "Avant"}, {titre: "Après"}, {titre: "Source"}], etat.toutLeJournal ? tout : tout.slice(0, 15), {classe: "serre", vide: "Aucune modification depuis la mise en place du journal, le 28/12/2026.", ligne: x => {
    const d = new Date(x.quand);
    return h("tr", null, h("td", null, d.toLocaleDateString("fr-FR") + " " + d.toLocaleTimeString("fr-FR", {hour: "2-digit", minute: "2-digit"})), h("td", null, x.libelle), h("td", null, x.periode ? nomMois(x.periode) : "—"), h("td", null, dire(x, x.avant)), h("td", null, dire(x, x.apres)), h("td", {class: "petit discret"}, x.source || "")); }}),
    tout.length > 15 ? h("button", {class: "mini discret", style: {marginTop: ".5rem"}, onclick: () => { etat.toutLeJournal = !etat.toutLeJournal; rafraichirEcran(); }}, etat.toutLeJournal ? "Réduire" : "Tout voir (" + tout.length + ")") : null);
}
