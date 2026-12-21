/* ================= Lot de corrections (fichier « budget-foyer-corrections ») =================
   Corrections préparées hors de l'application (par exemple après un contrôle de cohérence de l'export),
   appliquées en une fois APRÈS aperçu et clic : rien ne s'applique à la lecture du fichier. Les fiches sont
   désignées par leur nom exact ; une fiche introuvable rend l'action « ignorée », sans erreur.
   Actions :
   - renommerFiche {de, vers, categorie?, sousCategorie?}
   - creerFiche {nom, depuis, natureJustificatifs} : crée la fiche et y rattache les justificatifs de « depuis »
     dont la nature exacte contient le texte donné
   - fusionnerFiches {garder, absorber: [noms], nom?, homonymes?} : opérations, justificatifs et alias rejoignent
     « garder » ; homonymes: true absorbe aussi les autres fiches qui portent le même nom (désignables autrement)
   - deplacerSousCategorie {de: [cat, sous], vers: [cat, sous]} : liste des réglages et tous les enregistrements
   - reclasser {fournisseur, de: [cat, sous], vers: [cat, sous], ficheParDefaut?, montant?, du?, au?} : opérations de ce fournisseur
     (montant, du, au : seulement les débits de ce montant, entre ces dates ; par exemple, chez un fournisseur dont le libellé
     bancaire ne distingue rien, les achats dans les jeux d'un certain prix ; 30/11/2026)
     (de: ["", ""] vise ses opérations encore sans catégorie)
   - categorieFiche {fiche, categorie, sousCategorie} : classement par défaut fixé, sans toucher au passé
   - natureCategorie {categorie, sousCategorie?, nature} : nature (Courante, Exceptionnelle, Hors budget…) de toutes
     les opérations, et parts ventilées, de cette catégorie
   - ligneBudget {annee, categorie, sousCategorie, annuel?, profil?, nature?, supprimer?} : une ligne du budget actif
     de l'année, modifiée sur place (les autres réglages restent : répartition par lieu, paiement, jour, type de
     site), créée si elle n'existe pas, ou supprimée. Plusieurs lignes de même catégorie (après une fusion de
     sous-catégories) sont réunies en une seule. Demande du 29/11/2026 : reporter une revue du budget ligne à
     ligne, sans jamais réécrire le budget (règle du 05/11/2026).
   - ligneBudget avec reunir: true : réunit seulement les lignes en double de la sous-catégorie (après une fusion de
     sous-catégories), sans créer de ligne ni changer le montant total ; sans effet s'il n'y en a qu'une (30/11/2026)
   - ventilationFiche {fiche, parts: [{montant, categorie, sousCategorie, lieu}], reste: {categorie, sousCategorie, lieu}}
     (ou supprimer: true) : ventilation type de la fiche, en montants fixes, pour ses prochains débits (07b ; 30/11/2026)
   - ventilerOperations {fournisseur, du, au, parts, reste, remplacer?} : la même découpe appliquée aux débits déjà
     importés de la fiche entre deux dates (ceux déjà ventilés restent, sauf remplacer: true)
   - classerOperation {fournisseur, date, montant, categorie?, sousCategorie?, lieu?, fiche?, natureExacte?} : classement,
     lieu, fiche (créée si besoin) ou nature exacte d'une seule opération, désignée comme pour natureOperation (deux avis
     d'impôt du même jour qui visent deux biens ; une opération rattachée à la mauvaise fiche par son libellé)
   - ligneBudget accepte aussi lieu (« Ville » : ligne entière à ce lieu) ou repartition ({lieu: part})
   - fichesDistinctes {fiches: [nomA, nomB]} : la paire n'est plus proposée en « doublons probables » (bouton
     « Distinctes » de l'écran Fournisseurs, en lot ; 30/11/2026)
   - natureOperation {fournisseur, date, montant, nature} : nature d'une seule opération, désignée par sa fiche,
     sa date d'achat et son montant (constat du 29/11/2026 : « reclasser » avait remis en Courante des achats
     ponctuels ; il garde désormais Ponctuelle et Exceptionnelle).
   - ventilerTicket {fournisseur, date, montant, lignes: [{libelle, montant, categorie, sousCategorie}], reste?} : un
     ticket transcrit hors de l'application (21/12/2026 : ticket long mal lu, lu par Claude sur la photo) ; la pièce
     désignée par sa fiche (ou le nom saisi sur le téléphone), sa date et son montant reçoit ses articles et sa
     ventilation (sur l'opération si elle est rapprochée, sinon prévue sur la pièce). Les lignes doivent faire le
     total au centime, sauf si « reste » {categorie, sousCategorie} reçoit l'écart. */
/* Pièce visée par ventilerTicket : une seule, sinon rien. */
function pieceDuTicket(a){
  const f = ficheNommeeReelle(a.fournisseur);
  return vivants("justificatifs").filter(j => j.date === a.date && Math.abs((j.montant || 0) - Math.abs(a.montant)) < 0.011
    && (f ? j.commercant === f.id || (!j.commercant && norm(j.commercantNom || "") === norm(f.nom)) : norm(j.commercantNom || "") === norm(a.fournisseur)));
}
/* Lignes, écart et parts d'un ticket transcrit. */
function ventilationDuTicket(a, j){
  const lignes = (a.lignes || []).map(l => ({libelle: String(l.libelle || "").trim(), montant: Math.round((+l.montant || 0) * 100) / 100, categorie: l.categorie, sousCategorie: l.sousCategorie || "", source: "ajout",
    quantite: l.quantite, poids: l.poids})).filter(l => l.montant && l.categorie);
  const total = Math.abs(a.montant), lu = Math.round(lignes.reduce((s, l) => s + l.montant, 0) * 100) / 100, ecart = Math.round((total - lu) * 100) / 100;
  const op = (j.operations || []).length === 1 ? obtenir("operations", j.operations[0]) : null;
  const base = op || {montant: -total, categorie: j.categorie || "À préciser", sousCategorie: j.sousCategorie || "", lieu: j.lieu || ""};
  const parts = partsDepuisLignes(base, lignes, a.reste ? ecart : 0, a.reste);
  return {lignes, total, lu, ecart, op, parts};
}
// Nature après un reclassement : celle que la catégorie impose (Hors budget, projet…), sinon celle choisie à la main
function natureApresReclassement(o, cat){
  const d = natureParDefaut(cat);
  return d === "Courante" && ["Ponctuelle", "Exceptionnelle"].includes(o.nature) ? o.nature : d;
}
// Débits d'une fiche entre deux dates, à découper selon les parts fixes du lot (07b)
const opsAVentiler = (a, ops) => ops.filter(o => o.date >= a.du && o.date <= a.au && o.montant < 0 && (a.remplacer || !(o.ventilation || []).length)
  && ventilationSelonType(o, {parts: a.parts, reste: a.reste}));
const opsNatureOperation = (a, f) => opsDeFiche(f).filter(o => o.date === a.date && Math.abs(Math.abs(o.montant) - Math.abs(a.montant)) < 0.005 && (o.montant < 0) === (a.montant < 0));
function lignesBudgetDe(b, cat, sous){ return (b?.lignes || []).filter(l => l.categorie === cat && (l.sousCategorie || "") === (sous || "")); }
function texteLigneBudget(a){
  return a.annee + " · " + a.categorie + " › " + (a.sousCategorie || "") + " : " + (a.supprimer ? "supprimée" : (a.annuel != null ? euros(a.annuel, 0) + " par an" : "") + (a.profil ? " (profil " + a.profil.join(" ") + ")" : "") + (a.nature ? " · " + a.nature : "") + (a.lieu ? " · lieu " + a.lieu : "") + (a.repartition ? " · répartition " + Object.entries(a.repartition).map(([k, v]) => k + " " + Math.round(v * 100) + " %").join(", ") : ""));
}
const partsNatureAChanger = a => vivants("operations").flatMap(o => {
  const r = [];
  const vise = (cat, sous) => cat === a.categorie && (!a.sousCategorie || (sous || "") === a.sousCategorie);
  if (o.ventilation && o.ventilation.length) o.ventilation.forEach((v, i) => { if (vise(v.categorie || o.categorie, v.sousCategorie || o.sousCategorie) && (v.nature || o.nature) !== a.nature) r.push({o, i}); });
  else if (vise(o.categorie, o.sousCategorie) && o.nature !== a.nature) r.push({o, i: -1});
  return r;
});

// Nom exact d'abord ; sinon sans tenir compte de la casse, des accents, des espaces ni de la ponctuation
const cleNomFiche = s => norm(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
const ficheNommeeReelle = nom => vivants("commercants").find(c => c.nom === nom) || vivants("commercants").find(c => cleNomFiche(c.nom) === cleNomFiche(nom)) || null;
const ficheNommee = ficheNommeeReelle;
const opsDeFiche = f => f ? vivants("operations").filter(o => o.commercant === f.id) : [];
const justifsDeFiche = f => f ? vivants("justificatifs").filter(j => j.commercant === f.id) : [];
const homonymesDe = g => g ? vivants("commercants").filter(c => c !== g && cleNomFiche(c.nom) === cleNomFiche(g.nom)) : [];
const absorbeesDe = (a, g, fiche) => [...new Set((a.absorber || []).map(fiche).concat(a.homonymes ? homonymesDe(g) : []))].filter(f => f && f !== g);
const deCategorie = (o, de) => (o.categorie || "") === (de[0] || "") && (o.sousCategorie || "") === (de[1] || "");
// Filtres facultatifs de « reclasser » : montant (valeur absolue, au centime) et période
const filtreReclasser = a => o => (a.montant == null || Math.abs(Math.abs(o.montant) - Math.abs(a.montant)) < 0.005) && (!a.du || o.date >= a.du) && (!a.au || o.date <= a.au);

function lireCorrections(nom, o){
  const actions = (o.actions || []).filter(a => a && a.type);
  if (!actions.length) return {genre: "inconnu", nom, raison: "lot de corrections vide"};
  return {genre: "corrections", nom, actions, titre: o.titre || "", date: aujourdhui()};
}
/* Aperçu : une ligne par action, avec ce qu'elle toucherait aujourd'hui. */
function preparerCorrections(lu){
  // Les actions s'enchaînent : un renommage ou une création compte pour les actions suivantes de l'aperçu
  const renomme = new Map(), cree = new Set(), absorbees = new Map();
  const opsV = f => f ? opsDeFiche(f).concat(...(absorbees.get(f.id) || []).map(opsDeFiche)) : [];
  const ficheNommee = nom => {
    for (const [ancien, nouveau] of renomme) if (norm(nouveau) === norm(nom)) return ficheNommeeReelle(ancien);
    if ([...renomme.keys()].some(k => norm(k) === norm(nom))) return null;
    return ficheNommeeReelle(nom);
  };
  const lignes = lu.actions.map(a => {
    try {
      if (a.type === "renommerFiche"){
        const f = ficheNommee(a.de);
        if (f) renomme.set(a.de, a.vers);
        return f ? {ok: true, n: opsDeFiche(f).length, texte: "Fiche « " + a.de + " » renommée « " + a.vers + " » (" + opsDeFiche(f).length + " opération(s))" + (a.categorie ? ", classement par défaut " + a.categorie + " › " + (a.sousCategorie || "") : "")}
          : {ok: false, texte: "Fiche « " + a.de + " » introuvable : ignorée"};
      }
      if (a.type === "creerFiche"){
        const d = ficheNommee(a.depuis);
        const js = justifsDeFiche(d).filter(j => norm(j.natureExacte || "").includes(norm(a.natureJustificatifs || "")));
        const existe = !!ficheNommee(a.nom) || cree.has(norm(a.nom)); cree.add(norm(a.nom));
        return {ok: !existe || !!js.length, n: js.length, texte: "Fiche « " + a.nom + " » " + (existe ? "(existe déjà)" : "créée") + " ; " + js.length + " justificatif(s) de « " + a.depuis + " » (« " + a.natureJustificatifs + " ») y passent"};
      }
      if (a.type === "fusionnerFiches"){
        const g = ficheNommee(a.garder), abs = absorbeesDe(a, g, ficheNommee);
        if (!g) return {ok: false, texte: "Fiche « " + a.garder + " » introuvable : fusion ignorée"};
        const n = somme(abs, f => opsDeFiche(f).length);
        absorbees.set(g.id, (absorbees.get(g.id) || []).concat(abs));
        if (a.nom && a.nom !== g.nom) renomme.set(g.nom, a.nom);
        return {ok: !!abs.length, n, texte: "Fusion dans « " + (a.nom || g.nom) + " » de " + (abs.length ? abs.map(f => "« " + f.nom + " »").join(", ") : "aucune fiche trouvée") + " (" + n + " opération(s) déplacée(s))"};
      }
      if (a.type === "deplacerSousCategorie"){
        const n = vivants("operations").filter(o => o.categorie === a.de[0] && (o.sousCategorie || "") === a.de[1]).length;
        return {ok: true, n, texte: a.de.join(" › ") + " → " + a.vers.join(" › ") + " (" + n + " opération(s), réglages et budgets compris)"};
      }
      if (a.type === "reclasser"){
        const f = ficheNommee(a.fournisseur);
        const ops = opsV(f).filter(o => deCategorie(o, a.de) && filtreReclasser(a)(o));
        return f ? {ok: true, n: ops.length, texte: "« " + a.fournisseur + " » : " + ops.length + " opération(s) " + (a.de[0] ? "de " + a.de.join(" › ") : "sans catégorie") + (a.montant != null ? " à " + euros(Math.abs(a.montant)) : "") + (a.du || a.au ? " du " + (a.du ? dateFr(a.du) : "début") + " au " + (a.au ? dateFr(a.au) : "aujourd'hui") : "") + " vers " + a.vers.join(" › ") + (a.ficheParDefaut ? " (et classement par défaut de la fiche)" : "")}
          : {ok: false, texte: "Fiche « " + a.fournisseur + " » introuvable : ignorée"};
      }
      if (a.type === "categorieFiche"){
        const f = ficheNommee(a.fiche);
        return f ? {ok: true, n: 0, texte: "« " + a.fiche + " » : classement par défaut " + a.categorie + " › " + (a.sousCategorie || "") + " (opérations passées inchangées)"}
          : {ok: false, texte: "Fiche « " + a.fiche + " » introuvable : ignorée"};
      }
      if (a.type === "ligneBudget"){
        const b = budgetActif(a.annee);
        if (!b) return {ok: false, texte: "Aucun budget " + a.annee + " : ligne ignorée"};
        // Une sous-catégorie déplacée plus haut dans le lot compte comme la ligne visée
        const n = lignesBudgetDe(b, a.categorie, a.sousCategorie).length + lu.actions.filter(x => x.type === "deplacerSousCategorie" && x.vers[0] === a.categorie && x.vers[1] === a.sousCategorie)
          .reduce((s, x) => s + lignesBudgetDe(b, x.de[0], x.de[1]).length, 0);
        if (a.reunir) return {ok: true, n: n > 1 ? n : 0, texte: "Budget " + a.annee + " · " + a.categorie + " › " + (a.sousCategorie || "") + (n > 1 ? " : " + n + " lignes réunies en une (montants additionnés)" : " : une seule ligne ou aucune, rien à réunir")};
        const etat = a.supprimer ? (n ? "" : " (déjà absente)") : n > 1 ? " (" + n + " lignes réunies)" : n ? " (modifiée)" : " (créée)";
        return {ok: true, n: n || (a.supprimer ? 0 : 1), texte: "Budget " + texteLigneBudget(a) + etat};
      }
      if (a.type === "fichesDistinctes"){
        const fs = (a.fiches || []).map(ficheNommee);
        return fs.length === 2 && fs.every(Boolean) && fs[0] !== fs[1] ? {ok: true, n: 0, texte: "« " + a.fiches.join(" » et « ") + " » : distinctes, plus proposées en doublon"}
          : {ok: false, texte: "Paire « " + (a.fiches || []).join(" » / « ") + " » : fiche introuvable ou fusionnée, ignorée"};
      }
      if (a.type === "ventilationFiche"){
        const f = ficheNommee(a.fiche);
        return f ? {ok: true, n: 0, texte: "« " + a.fiche + " » : ventilation type " + (a.supprimer ? "retirée" : texteVentilationType({parts: a.parts, reste: a.reste})) + " (prochains débits)"}
          : {ok: false, texte: "Fiche « " + a.fiche + " » introuvable : ignorée"};
      }
      if (a.type === "ventilerOperations"){
        const f = ficheNommee(a.fournisseur), ops = f ? opsAVentiler(a, opsV(f)) : [];
        return f ? {ok: true, n: ops.length, texte: "« " + a.fournisseur + " » du " + dateFr(a.du) + " au " + dateFr(a.au) + " : " + ops.length + " débit(s) ventilé(s), " + texteVentilationType({parts: a.parts, reste: a.reste})}
          : {ok: false, texte: "Fiche « " + a.fournisseur + " » introuvable : ignorée"};
      }
      if (a.type === "classerOperation"){
        const f = ficheNommee(a.fournisseur), ops = f ? opsNatureOperation(a, f) : [];
        const vers = [a.fiche ? "fiche « " + a.fiche + " »" + (ficheNommee(a.fiche) ? "" : " (créée)") : "", a.categorie ? a.categorie + " › " + (a.sousCategorie || "") : "", a.lieu !== undefined ? "lieu " + (a.lieu || "—") : "", a.natureExacte ? "« " + a.natureExacte + " »" : ""].filter(Boolean).join(", ");
        return {ok: ops.length === 1, n: ops.length, texte: "« " + a.fournisseur + " » " + a.date + ", " + euros(a.montant) + " : " + (ops.length === 1 ? vers : ops.length ? ops.length + " opérations possibles : ignorée" : "opération introuvable : ignorée")};
      }
      if (a.type === "natureOperation"){
        const f = ficheNommee(a.fournisseur), ops = f ? opsNatureOperation(a, f) : [];
        return {ok: ops.length === 1, n: ops.length, texte: "« " + a.fournisseur + " » " + a.date + ", " + euros(a.montant) + " : " + (ops.length === 1 ? "nature « " + ops[0].nature + " » → « " + a.nature + " »" : ops.length ? ops.length + " opérations possibles : ignorée" : "opération introuvable : ignorée")};
      }
      if (a.type === "ventilerTicket"){
        const js = pieceDuTicket(a);
        if (js.length !== 1) return {ok: false, texte: "Ticket « " + a.fournisseur + " » du " + dateFr(a.date) + ", " + euros(Math.abs(a.montant)) + " : " + (js.length ? js.length + " pièces possibles" : "pièce introuvable") + ", ignoré"};
        const v = ventilationDuTicket(a, js[0]);
        if (Math.abs(v.ecart) > 0.01 && !a.reste) return {ok: false, texte: "Ticket « " + a.fournisseur + " » du " + dateFr(a.date) + " : lignes " + euros(v.lu) + " pour un total de " + euros(v.total) + ", ignoré"};
        return {ok: true, n: 1, texte: "Ticket « " + a.fournisseur + " » du " + dateFr(a.date) + ", " + euros(v.total) + " : " + v.lignes.length + " article(s), " + v.parts.length + " part(s) "
          + (v.op ? "sur l'opération" : "prévues sur la pièce") + " · " + v.parts.map(x => euros(-x.montant) + " " + x.categorie + " › " + x.sousCategorie).join(" ; ")};
      }
      if (a.type === "natureCategorie"){
        const n = partsNatureAChanger(a).length;
        return {ok: true, n, texte: [a.categorie, a.sousCategorie].filter(Boolean).join(" › ") + " : nature « " + a.nature + " » pour " + n + " opération(s) ou part(s)"};
      }
      return {ok: false, texte: "Action inconnue « " + a.type + " » : ignorée"};
    } catch (e){ return {ok: false, texte: "Action « " + a.type + " » illisible : " + e.message}; }
  });
  return {lignes, controles: lignes, nouvelles: [], nb: somme(lignes.filter(l => l.ok), l => l.n || 0)};
}
/* Application, dans l'ordre du fichier. Renvoie le nombre d'actions appliquées. */
function appliquerCorrections(lu){
  let faites = 0;
  for (const a of lu.actions){
    if (a.type === "renommerFiche"){
      const f = ficheNommee(a.de); if (!f) continue;
      f.nom = a.vers;
      if (a.categorie) Object.assign(f, {categorie: a.categorie, sousCategorie: a.sousCategorie || "", fixe: true});
      enregistrer("commercants", f);
      for (const j of justifsDeFiche(f)) enregistrer("justificatifs", Object.assign(j, {commercantNom: f.nom}));
      faites++;
    } else if (a.type === "creerFiche"){
      const d = ficheNommee(a.depuis);
      const f = ficheNommee(a.nom) || enregistrer("commercants", {nom: a.nom, alias: [], stats: {}, natures: {}});
      for (const j of justifsDeFiche(d).filter(j => norm(j.natureExacte || "").includes(norm(a.natureJustificatifs || ""))))
        enregistrer("justificatifs", Object.assign(j, {commercant: f.id, commercantNom: f.nom}));
      faites++;
    } else if (a.type === "fusionnerFiches"){
      const g = ficheNommee(a.garder); if (!g) continue;
      for (const f of absorbeesDe(a, g, ficheNommee)) fusionnerCommercants(g, f);
      if (a.nom && a.nom !== g.nom){ g.nom = a.nom; enregistrer("commercants", g); for (const j of justifsDeFiche(g)) enregistrer("justificatifs", Object.assign(j, {commercantNom: g.nom})); }
      faites++;
    } else if (a.type === "deplacerSousCategorie"){
      ajouterCategorieSilencieuse(a.vers[0], a.vers[1]);
      deplacerSousCategorie(a.de[0], a.de[1], a.vers[0], a.vers[1]);
      faites++;
    } else if (a.type === "reclasser"){
      const f = ficheNommee(a.fournisseur); if (!f) continue;
      ajouterCategorieSilencieuse(a.vers[0], a.vers[1]);
      for (const o of opsDeFiche(f).filter(o => deCategorie(o, a.de) && filtreReclasser(a)(o)))
        enregistrer("operations", Object.assign(o, {categorie: a.vers[0], sousCategorie: a.vers[1], nature: natureApresReclassement(o, a.vers[0]), statut: "classe", verrou: true}));
      if (a.ficheParDefaut){ Object.assign(f, {categorie: a.vers[0], sousCategorie: a.vers[1], fixe: true}); enregistrer("commercants", f); }
      faites++;
    } else if (a.type === "fichesDistinctes"){
      const fs = (a.fiches || []).map(ficheNommee);
      if (fs.length !== 2 || !fs.every(Boolean) || fs[0] === fs[1]) continue;
      const k = fs.map(x => x.id).sort().join("|");
      if (!(LIVRE.parametres.doublonsIgnores || []).includes(k)) modifierParametres({doublonsIgnores: [...(LIVRE.parametres.doublonsIgnores || []), k]});
      faites++;
    } else if (a.type === "ventilationFiche"){
      const f = ficheNommee(a.fiche); if (!f) continue;
      if (a.supprimer) delete f.ventilationType;
      else { for (const p of [...a.parts, a.reste]) ajouterCategorieSilencieuse(p.categorie, p.sousCategorie || ""); f.ventilationType = {parts: a.parts, reste: a.reste}; }
      enregistrer("commercants", f); faites++;
    } else if (a.type === "ventilerOperations"){
      const f = ficheNommee(a.fournisseur); if (!f) continue;
      for (const p of [...a.parts, a.reste]) ajouterCategorieSilencieuse(p.categorie, p.sousCategorie || "");
      for (const o of opsAVentiler(a, opsDeFiche(f))) enregistrer("operations", Object.assign(o, {ventilation: ventilationSelonType(o, {parts: a.parts, reste: a.reste}), statut: "classe", verrou: true}));
      faites++;
    } else if (a.type === "classerOperation"){
      const f = ficheNommee(a.fournisseur), ops = f ? opsNatureOperation(a, f) : [];
      if (ops.length !== 1) continue;
      if (a.categorie){ ajouterCategorieSilencieuse(a.categorie, a.sousCategorie || ""); Object.assign(ops[0], {categorie: a.categorie, sousCategorie: a.sousCategorie || ""}); }
      if (a.lieu !== undefined) ops[0].lieu = a.lieu;
      if (a.natureExacte) ops[0].natureExacte = a.natureExacte;
      if (a.fiche){ const g = ficheNommee(a.fiche) || enregistrer("commercants", {nom: a.fiche, alias: [], stats: {}, natures: {}}); ops[0].commercant = g.id; invaliderIndex(); }
      enregistrer("operations", Object.assign(ops[0], {statut: "classe", verrou: true})); faites++;
    } else if (a.type === "ventilerTicket"){
      const js = pieceDuTicket(a); if (js.length !== 1) continue;
      const j = js[0], v = ventilationDuTicket(a, j);
      if (Math.abs(v.ecart) > 0.01 && !a.reste) continue;
      for (const x of v.parts) ajouterCategorieSilencieuse(x.categorie, x.sousCategorie);
      retenirArticles(j, v.lignes);
      const une = v.parts.length === 1 ? {categorie: v.parts[0].categorie, sousCategorie: v.parts[0].sousCategorie} : null;
      if (v.op){
        if (une){ delete v.op.ventilation; Object.assign(v.op, une); } else v.op.ventilation = v.parts;
        enregistrer("operations", Object.assign(v.op, {statut: "classe", verrou: true}));
      } else {
        if (une){ delete j.ventilationPrevue; Object.assign(j, une); } else j.ventilationPrevue = v.parts;
        enregistrer("justificatifs", j);
      }
      faites++;
    } else if (a.type === "natureOperation"){
      const f = ficheNommee(a.fournisseur), ops = f ? opsNatureOperation(a, f) : [];
      if (ops.length !== 1) continue;
      enregistrer("operations", Object.assign(ops[0], {nature: a.nature})); faites++;
    } else if (a.type === "ligneBudget"){
      const b = budgetActif(a.annee); if (!b) continue;
      const ls = lignesBudgetDe(b, a.categorie, a.sousCategorie);
      if (a.supprimer){ b.lignes = b.lignes.filter(l => !ls.includes(l)); enregistrer("budgets", b); faites++; continue; }
      if (a.reunir){
        if (ls.length < 2) continue;
        ls[0].annuel = somme(ls, x => x.annuel || 0); b.lignes = b.lignes.filter(x => !ls.slice(1).includes(x));
        enregistrer("budgets", b); faites++; continue;
      }
      let l = ls[0];
      if (!l){
        ajouterCategorieSilencieuse(a.categorie, a.sousCategorie || "");
        l = {id: "lb-" + idAleatoire(8), categorie: a.categorie, sousCategorie: a.sousCategorie || "", nature: a.nature || natureParDefaut(a.categorie), annuel: 0};
        b.lignes.push(l);
      }
      // Lignes en double (sous-catégories fusionnées) : la première garde ses réglages, les autres disparaissent
      if (ls.length > 1){
        if (a.annuel == null) l.annuel = somme(ls, x => x.annuel || 0);
        b.lignes = b.lignes.filter(x => !ls.slice(1).includes(x));
      }
      if (a.annuel != null) l.annuel = a.annuel;
      if (a.profil) l.profil = a.profil;
      if (a.nature) l.nature = a.nature;
      if (a.lieu) l.repartition = {[a.lieu]: 1};
      if (a.repartition) l.repartition = a.repartition;
      enregistrer("budgets", b); faites++;
    } else if (a.type === "natureCategorie"){
      for (const {o, i} of partsNatureAChanger(a)){
        if (i >= 0) o.ventilation[i].nature = a.nature; else o.nature = a.nature;
        enregistrer("operations", o);
      }
      faites++;
    } else if (a.type === "categorieFiche"){
      const f = ficheNommee(a.fiche); if (!f) continue;
      ajouterCategorieSilencieuse(a.categorie, a.sousCategorie || "");
      Object.assign(f, {categorie: a.categorie, sousCategorie: a.sousCategorie || "", fixe: true}); enregistrer("commercants", f);
      faites++;
    }
  }
  invaliderIndex();
  return faites;
}
