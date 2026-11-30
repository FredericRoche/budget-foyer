/* ================= Réattribution des achats « sans titulaire » d'après les relevés PDF LCL =================
   Demande du 30/11/2026. Les achats carte venus de l'export du compte joint ne disent pas quelle carte a payé :
   ils sont rangés sur « Cartes LCL (sans titulaire) ». Le relevé mensuel PDF, lui, détaille les paiements carte
   par carte (numéro et titulaire). Relire les relevés déjà importés suffit à ranger chaque achat sur sa carte,
   donc par personne, sans réimport : cette fonction ne crée aucune opération, n'en supprime aucune et ne touche
   ni aux soldes ni aux clôtures. Elle ne change que le compte des achats retrouvés.
   Règles :
   - un achat du relevé déjà présent sur sa carte (même date, même montant) est laissé tel quel ;
   - sinon, un achat « sans titulaire » de même date et de même montant passe sur la carte du relevé ;
   - si plusieurs cartes réclament la même date et le même montant (deux tickets de métro, deux consultations
     payés chacun avec sa carte), chaque carte reçoit autant d'achats qu'elle a de lignes, dès que les achats
     sans titulaire suffisent : identiques, peu importe lequel va où (accord du 30/11/2026) ; s'ils ne suffisent
     pas, rien ne bouge (cas ambigu) ;
   - une carte du relevé inconnue de l'application (ancienne carte remplacée) est créée, inactive, avec son
     titulaire, rattaché au titulaire déjà employé dans les comptes quand le prénom correspond ;
   - une même section (carte, mois) lue dans deux relevés n'est comptée qu'une fois.
   Essai sur deux ans de relevés réels (30/11/2026) : environ 98 % des achats sans titulaire retrouvés à la date
   exacte ; une tolérance d'un à trois jours n'en ajoutait aucun : elle n'est pas employée. */

/* Titulaire lu sur le relevé (« MARIE ESSAI ») rapproché d'un titulaire déjà saisi (« Marie ») par le prénom */
function titulaireDeCarte(nomReleve){
  const prenom = norm(String(nomReleve || "").trim().split(/\s+/)[0] || "");
  const connus = [...new Set(vivants("comptes").map(c => c.titulaire).filter(Boolean))];
  const t = connus.find(x => norm(x) === prenom || norm(x).split(/\s+/)[0] === prenom);
  if (t) return t;
  const p = String(nomReleve || "").trim().split(/\s+/)[0] || "";
  return p.toLowerCase().replace(/(^|[-\s])\p{L}/gu, m => m.toUpperCase());
}

/* lus : fichiers lus par lireFichier (relevés LCL ou détails de cartes en PDF). Ne modifie rien. */
function preparerReattribution(lus){
  const nv = vivants("comptes").find(c => c.carte === "LCL-NV");
  const res = {fichiers: 0, ignores: [], cartes: [], deplacements: [], dejaSurCarte: 0, ambigus: 0, sansOperation: 0, sectionsEnDouble: 0, restants: 0};
  const sections = new Map();
  for (const lu of lus){
    if (!lu || !Array.isArray(lu.cartes) || !lu.cartes.length){ res.ignores.push(lu?.nom || "?"); continue; }
    res.fichiers++;
    for (const c of lu.cartes){
      const k = c.carte + "|" + c.mois;
      if (sections.has(k)){ res.sectionsEnDouble++; continue; }
      sections.set(k, c);
    }
  }
  // Une entrée par carte : compte existant, ou compte à créer
  const parCarte = new Map();
  for (const c of sections.values()){
    if (!parCarte.has(c.carte)){
      const compte = trouverCompte({carte: c.carte, banque: "LCL"});
      parCarte.set(c.carte, {carte: c.carte, numero: c.numero, titulaireReleve: c.titulaire, titulaire: compte?.titulaire || titulaireDeCarte(c.titulaire),
        compte, aCreer: !compte, lignes: [], deplaces: 0, mois: new Set()});
    }
    const e = parCarte.get(c.carte);
    e.lignes.push(...c.lignes); e.mois.add(c.mois);
  }
  res.cartes = [...parCarte.values()].sort((a, b) => a.carte < b.carte ? -1 : 1);
  if (!nv) return res;
  const cle = o => o.date + "|" + versCentimes(o.montant);
  // 1. Achats déjà sur leur carte : consommés
  const enAttente = [];
  for (const e of res.cartes){
    const propres = new Map();
    if (e.compte) for (const o of vivants("operations").filter(o => o.compte === e.compte.id)) propres.set(cle(o), (propres.get(cle(o)) || 0) + 1);
    for (const l of e.lignes){
      const n = propres.get(cle(l)) || 0;
      if (n > 0){ propres.set(cle(l), n - 1); res.dejaSurCarte++; } else enAttente.push({l, e});
    }
  }
  // 2. Achats sans titulaire de même date et montant
  const sansTit = new Map();
  for (const o of vivants("operations").filter(o => o.compte === nv.id)){ if (!sansTit.has(cle(o))) sansTit.set(cle(o), []); sansTit.get(cle(o)).push(o); }
  // Lignes en attente groupées par date et montant : plusieurs cartes sur une même clé ne sont servies que si les
  // achats sans titulaire couvrent toutes leurs lignes
  const groupes = new Map();
  for (const x of enAttente){ const k = cle(x.l); if (!groupes.has(k)) groupes.set(k, []); groupes.get(k).push(x); }
  for (const [k, xs] of groupes){
    const cands = (sansTit.get(k) || []).slice();
    const plusieursCartes = new Set(xs.map(x => x.e.carte)).size > 1;
    if (plusieursCartes && cands.length < xs.length){ if (cands.length) res.ambigus += xs.length; else res.sansOperation += xs.length; continue; }
    for (const {e} of xs){
      const o = cands.shift();
      if (!o){ res.sansOperation++; continue; }
      res.deplacements.push({op: o, entree: e}); e.deplaces++;
    }
  }
  res.restants = vivants("operations").filter(o => o.compte === nv.id).length - res.deplacements.length;
  return res;
}

/* Application : comptes des anciennes cartes créés, puis achats déplacés. Renvoie le nombre d'achats déplacés. */
function appliquerReattribution(prep){
  const nv = vivants("comptes").find(c => c.carte === "LCL-NV");
  for (const e of prep.cartes.filter(e => e.aCreer && e.deplaces)){
    e.compte = trouverCompte({carte: e.carte, banque: "LCL"}) || enregistrer("comptes", {nom: "Carte LCL " + e.carte + " (ancienne)", type: "carte", banque: "LCL", carte: e.carte,
      numero: nv?.numero || "", titulaire: e.titulaire, compteDebit: nv?.compteDebit || "", actif: false,
      note: "Carte remplacée, créée le " + aujourdhui() + " par la réattribution des achats sans titulaire (relevés PDF, carte n° " + e.numero + ")."});
    e.aCreer = false;
  }
  // Empreinte recalculée sur le nouveau compte, rang compris, pour que les imports suivants la reconnaissent
  const idx = indexEmpreintes();
  let n = 0;
  for (const {op, entree} of prep.deplacements){
    if (!entree.compte || op.compte !== nv?.id) continue;
    const base = [entree.compte.id, op.date, versCentimes(op.montant), cleEmpreinte(op.libelle)].join("|");
    let r = 1; while (idx.has(base + "|" + r)) r++;
    const emp = base + "|" + r; idx.set(emp, op);
    // reattribue : l'achat a été apparié à sa propre ligne du relevé ; le contrôle des doublons ne le signale plus
    enregistrer("operations", Object.assign(op, {compte: entree.compte.id, empreinte: emp, reattribue: aujourdhui()}));
    n++;
  }
  invaliderIndex();
  return n;
}

/* Écran Importer : choix des relevés, aperçu, application sur clic */
async function reattribuerCartesDepuisReleves(){
  if (!vivants("comptes").some(c => c.carte === "LCL-NV")) return message("Aucun compte « Cartes LCL (sans titulaire) » : rien à réattribuer.");
  const fichiers = await choisirFichier(".pdf", true);
  if (!fichiers || !fichiers.length) return;
  message("Lecture de " + fichiers.length + " relevé(s)…");
  const lus = [];
  for (const f of fichiers){
    try { lus.push(await lireFichier(f)); }
    catch (e){ lus.push({nom: f.name, erreur: e instanceof PdfProtege ? "PDF protégé" : e.message}); }
  }
  const p = preparerReattribution(lus);
  const corps = h("div");
  corps.append(h("p", null, p.fichiers + " relevé(s) lu(s)" + (p.ignores.length ? " ; sans détail des cartes, ignoré(s) : " + p.ignores.join(", ") : "") + "."),
    h("p", {class: "note"}, "Rien n'est créé ni supprimé : seuls les achats de « Cartes LCL (sans titulaire) » retrouvés sur un relevé (même date, même montant) passent sur leur carte. Classement, ventilation et justificatifs restent attachés à l'achat."));
  corps.appendChild(tableau([{titre: "Carte"}, {titre: "Titulaire"}, {titre: "Compte"}, {titre: "Mois lus", num: true}, {titre: "Achats à déplacer", num: true}], p.cartes, {classe: "serre", ligne: e =>
    h("tr", null, h("td", null, e.carte), h("td", null, e.titulaire), h("td", null, e.compte ? e.compte.nom : e.deplaces ? "à créer (ancienne carte, inactive)" : "—"),
      h("td", {class: "num"}, String(e.mois.size)), h("td", {class: "num"}, String(e.deplaces)))}));
  corps.append(h("p", {class: "note"}, [
    p.deplacements.length + " achat(s) à déplacer",
    p.dejaSurCarte + " déjà sur leur carte",
    p.ambigus ? p.ambigus + " ambigu(s) laissé(s) (même date et même montant sur plusieurs cartes, achats en nombre insuffisant)" : "",
    p.sansOperation ? p.sansOperation + " ligne(s) du relevé sans achat correspondant (non créées)" : "",
    p.sectionsEnDouble ? p.sectionsEnDouble + " section(s) lue(s) dans deux relevés, comptée(s) une fois" : "",
    p.restants + " achat(s) resteront sans titulaire"].filter(Boolean).join(" · ") + "."));
  const ok = await dialogue({titre: "Réattribuer les achats sans titulaire", corps, large: true, actions: [{libelle: "Annuler", classe: "discret", valeur: false},
    ...(p.deplacements.length ? [{libelle: "Réattribuer " + p.deplacements.length + " achat(s)", classe: "primaire", valeur: true}] : [])]});
  if (!ok) return;
  const n = appliquerReattribution(p);
  message(n + " achat(s) rangé(s) sur leur carte.");
  rafraichirEcran();
}
