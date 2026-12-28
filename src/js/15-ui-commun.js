/* ================= Interface : éléments communs ================= */

/* ---------- Messages ---------- */
function message(texte, alerte){
  const m = h("div", {class: "message" + (alerte ? " alerte" : "")}, texte);
  $("messages").appendChild(m);
  setTimeout(() => m.remove(), alerte ? 9000 : 5000);
}

/* ---------- Dialogue (fenêtre modale) ----------
   dialogue({titre, corps: Node|[Node], actions: [{libelle, classe, action: () => true|false|Promise}], large})
   Une action qui renvoie false garde la fenêtre ouverte. */
let fermerDialogueCourant = null;
function dialogue(o){
  return new Promise(resoudre => {
    const d = vider($("dialogue")); d.className = "dialogue" + (o.large ? " large" : "");
    d.appendChild(h("h2", null, o.titre));
    ajouterEnfants(d, [o.corps]);
    const actions = h("div", {class: "actions"});
    const fermer = v => { $("voile").hidden = true; fermerDialogueCourant = null; resoudre(v); };
    for (const a of o.actions || [{libelle: "Fermer"}]){
      actions.appendChild(h("button", {class: a.classe || "", onclick: async () => {
        try {
          // Une action qui renvoie false garde la fenêtre ouverte (saisie incomplète) ; un bouton sans action
          // la ferme toujours, avec sa valeur (false ou null pour « Annuler », respectés tels quels :
          // « ?? » changerait le null de demander() en true).
          const valeur = "valeur" in a ? a.valeur : true;
          if (!a.action) return fermer(valeur);
          const r = await a.action();
          if (r !== false) fermer(r === undefined ? valeur : r);
        } catch (e){ message(e.message, true); }
      }}, a.libelle));
    }
    d.appendChild(actions);
    $("voile").hidden = false;
    fermerDialogueCourant = () => fermer(null);
    const premier = d.querySelector("input, select, textarea, button.primaire"); if (premier) setTimeout(() => premier.focus(), 30);
  });
}
document.addEventListener("keydown", e => { if (e.key === "Escape" && fermerDialogueCourant) fermerDialogueCourant(); });
async function confirmer(texte, libelleOui, danger){
  return !!(await dialogue({titre: "Confirmation", corps: h("p", null, texte),
    actions: [{libelle: "Annuler", classe: "discret", valeur: false}, {libelle: libelleOui || "Confirmer", classe: danger ? "danger" : "primaire", valeur: true}]}));
}
async function demander(titre, libelle, valeur, type){
  const champ = h("input", {type: type || "text", value: valeur || ""});
  const r = await dialogue({titre, corps: h("div", {class: "champ"}, h("label", null, libelle), champ),
    actions: [{libelle: "Annuler", classe: "discret", valeur: null}, {libelle: "Valider", classe: "primaire", action: () => champ.value}]});
  return r;
}

/* ---------- Champs ---------- */
function champ(libelle, controle, aide){ return h("div", {class: "champ"}, h("label", null, libelle), controle, aide ? h("div", {class: "note"}, aide) : null); }
function selection(options, valeur, attrs){
  const s = h("select", attrs || null);
  for (const o of options){
    const [v, t] = Array.isArray(o) ? o : [o, o];
    s.appendChild(h("option", {value: v, selected: v === valeur}, t));
  }
  if (valeur && !options.some(o => (Array.isArray(o) ? o[0] : o) === valeur)) s.appendChild(h("option", {value: valeur, selected: true}, valeur));
  return s;
}
/* Liste « Catégorie › sous-catégorie », valeur codée « cat|sous » */
function selectionCategorie(cat, sous, attrs){
  const s = h("select", attrs || null);
  s.appendChild(h("option", {value: "À préciser|À préciser"}, "À préciser"));
  for (const [c, liste] of Object.entries(LIVRE.parametres.categories)){
    if (c === "À préciser") continue;
    const g = h("optgroup", {label: c});
    for (const ss of liste) g.appendChild(h("option", {value: c + "|" + ss, selected: c === cat && ss === sous}, c + " › " + ss));
    s.appendChild(g);
  }
  if (cat && cat !== "À préciser" && !(LIVRE.parametres.categories[cat] || []).includes(sous)) s.appendChild(h("option", {value: cat + "|" + (sous || ""), selected: true}, cat + (sous ? " › " + sous : "")));
  s.appendChild(h("option", {value: "__nouvelle__"}, "Nouvelle catégorie…"));
  s.addEventListener("change", async () => {
    if (s.value !== "__nouvelle__") return;
    const retablir = () => { s.value = (cat || "À préciser") + "|" + (sous || "À préciser"); };
    const r = await dialogueAjouterSousCategorie(cat); if (!r){ retablir(); return; }
    const o = h("option", {value: r.cat + "|" + r.sous, selected: true}, r.cat + " › " + r.sous); s.insertBefore(o, s.lastChild); s.value = o.value;
    s.dispatchEvent(new Event("change"));
  });
  return s;
}
/* Liste des catégories existantes, plus « Nouvelle catégorie… » qui fait paraître un champ de saisie :
   une sous-catégorie se range sous une catégorie choisie, sans saisie libre ambiguë. */
function choixCategorie(defaut){
  const cats = Object.keys(LIVRE.parametres.categories).filter(c => c !== "À préciser");
  const liste = selection([...cats, ["__nouvelle__", "Nouvelle catégorie…"]], cats.includes(defaut) ? defaut : cats[0] || "__nouvelle__");
  const nom = h("input", {type: "text"});
  const blocNom = champ("Nom de la nouvelle catégorie", nom, "Catégorie de premier niveau. Pour ranger sous une catégorie existante, la choisir dans la liste.");
  const voir = () => { blocNom.hidden = liste.value !== "__nouvelle__"; if (!blocNom.hidden) nom.focus(); };
  liste.addEventListener("change", voir); blocNom.hidden = liste.value !== "__nouvelle__";
  return {elements: [champ("Catégorie", liste), blocNom], valeur: () => liste.value === "__nouvelle__" ? nom.value.trim() : liste.value};
}
/* Ajoute une sous-catégorie ; rend {cat, sous}, ou null si annulé. */
async function dialogueAjouterSousCategorie(defaut){
  const ch = choixCategorie(defaut);
  const sous = h("input", {type: "text"});
  const r = await dialogue({titre: "Ajouter une sous-catégorie", corps: h("div", null, ...ch.elements, champ("Sous-catégorie", sous)),
    actions: [{libelle: "Annuler", classe: "discret", valeur: null}, {libelle: "Ajouter", classe: "primaire", action: () => {
      const cat = ch.valeur(), s = sous.value.trim();
      if (!cat || !s){ message("Indiquez la catégorie et la sous-catégorie.", true); return false; }
      if (nomCategorieFautif(cat)){ message("« " + cat + " » ne peut pas servir de nom de catégorie.", true); return false; }
      return {cat, sous: s};
    }}]});
  if (!r) return null;
  ajouterCategorie(r.cat, r.sous);
  return r;
}
const valeurCategorie = sel => { const [c, s] = sel.value.split("|"); return {categorie: c, sousCategorie: s || ""}; };
function selectionLieu(valeur, attrs){ return selection([["", "—"], ...LIVRE.parametres.lieux.map(l => [l, l])], valeur || "", attrs); }
function selectionNature(valeur, attrs){ return selection(LIVRE.parametres.natures, valeur || "Courante", attrs); }
function segments(options, valeur, auChoix){
  const g = h("div", {class: "segments"});
  for (const o of options){
    const [v, t] = Array.isArray(o) ? o : [o, o];
    g.appendChild(h("button", {class: v === valeur ? "choisi" : "", onclick: () => { for (const b of g.children) b.classList.remove("choisi"); g.children[options.indexOf(o)].classList.add("choisi"); auChoix(v); }}, t));
  }
  return g;
}
function etiquetteLieu(lieu){ return lieu ? h("span", {class: classeLieu(lieu)}, lieu) : "—"; }
function marqueOrigine(op){
  const o = op.origine;
  if (o === "regle") return h("span", {class: "marque-src regle"}, "règle");
  if (o === "commercant") return h("span", {class: "marque-src regle"}, "fournisseur");
  if (o === "historique") return h("span", {class: "marque-src histo"}, "historique");
  if (o === "mcc" || o === "banque") return h("span", {class: "marque-src histo"}, o === "mcc" ? "code commerçant" : "banque");
  if (o === "reprise") return h("span", {class: "marque-src"}, "reprise");
  if (o === "facture" || o === "especes") return h("span", {class: "marque-src regle"}, o);
  return h("span", {class: "marque-src aprec"}, "inconnu");
}
function montantCellule(v, attrs, dec){ return h("td", Object.assign({class: "num" + (v < 0 ? " neg" : v > 0 ? " pos" : "")}, attrs || {}), v > 0 ? "+" + euros(v, dec) : euros(v, dec)); }

/* ---------- Tableau triable ---------- */
/* ---------- Champ de date jj/mm/aaaa ----------
   Le champ de date natif suit la langue du navigateur et peut afficher mm/jj/aaaa : on le remplace par un
   champ texte français. Sa propriété value se lit et s'écrit en ISO (aaaa-mm-jj), comme celle du champ natif ;
   une saisie illisible se lit "" et le champ est signalé. Accepte 18/10/2026, 18.10.26, 18 10 2026, 18102026. */
const dateValide = iso => !!iso && isoDe(dateDe(iso)) === iso;
function lireDateFr(txt){
  const s = String(txt || "").trim(); if (!s) return "";
  let m = s.match(/^(\d{1,2})[\/.\-\s]+(\d{1,2})[\/.\-\s]+(\d{2}|\d{4})$/) || s.match(/^(\d{2})(\d{2})(\d{4}|\d{2})$/);
  if (m){ const a = m[3].length === 2 ? "20" + m[3] : m[3]; const iso = a + "-" + pad2(+m[2]) + "-" + pad2(+m[1]); return dateValide(iso) ? iso : null; }
  m = s.match(/^\d{4}-\d{2}-\d{2}$/);
  return m && dateValide(s) ? s : null;
}
// Contrôle avant enregistrement : date obligatoire (ou facultative) et lisible ; message et refus sinon.
function dateSaisieOk(el, nom, facultative){
  const brut = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").get.call(el).trim();
  if (!brut && facultative) return true;
  if (!brut || !lireDateFr(brut)){ el.classList.add("invalide"); el.focus(); message((nom || "Date") + " : " + (brut ? "date illisible" : "date à saisir") + " (jj/mm/aaaa).", true); return false; }
  return true;
}
/* Impression d'un document préparé dans #impression. Le titre de la page devient le nom proposé quand on choisit
   « Enregistrer au format PDF » : « AAAA Budget du foyer - Objet - JJ-MM », convention de nommage du foyer
   (demande du 28/11/2026, pour ranger les documents édités). Titre et zone rendus après l'impression. */
function lancerImpression(z, annee, objet){
  const avant = document.title, j = aujourdhui();
  document.title = (annee + " Budget du foyer - " + objet + " - " + j.slice(8, 10) + "-" + j.slice(5, 7)).replace(/[\\/:*?"<>|]+/g, "-");
  const fin = () => { vider(z); document.title = avant; window.removeEventListener("afterprint", fin); };
  window.addEventListener("afterprint", fin);
  window.print();
}
function champDate(attrs){
  const a = Object.assign({}, attrs); const initiale = a.value || ""; delete a.value; delete a.type;
  // Pavé « decimal » plutôt que « numeric » : sur l'iPhone, il ajoute la virgule, qui tient lieu de barre (05/12/2026)
  const el = h("input", Object.assign({type: "text", inputmode: "decimal", placeholder: "jj/mm/aaaa", autocomplete: "off", maxlength: 10, class: "champ-date"}, a));
  const natif = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  Object.defineProperty(el, "value", {configurable: true, get(){ return lireDateFr(natif.get.call(el)) || ""; }, set(v){ natif.set.call(el, v ? dateFr(v) : ""); }});
  el.value = initiale;
  const verifier = () => { const brut = natif.get.call(el), iso = lireDateFr(brut); el.classList.toggle("invalide", iso === null); el.title = iso === null ? "Date illisible : jj/mm/aaaa" : ""; if (iso) natif.set.call(el, dateFr(iso)); };
  el.addEventListener("blur", verifier);
  el.addEventListener("keydown", e => { if (e.key === "Enter") verifier(); });
  // Pavé numérique de l'iPhone sans « / » (constat du 04/12/2026 : date mal lue impossible à corriger sur le
  // téléphone) : les barres se posent seules pendant la frappe des chiffres (28112026 → 28/11/2026). Une barre tapée
  // à la main (PC) n'est pas touchée, ni l'effacement.
  const masque = d => d.length <= 2 ? d : d.length <= 4 ? d.slice(0, 2) + "/" + d.slice(2) : d.slice(0, 2) + "/" + d.slice(2, 4) + "/" + d.slice(4, 8);
  el.addEventListener("input", e => {
    // Virgule, point, tiret ou espace tapés comme séparateur : changés en barre
    if (/[.,\- ]/.test(natif.get.call(el))) natif.set.call(el, natif.get.call(el).replace(/[.,\- ]/g, "/"));
    const brut = natif.get.call(el), chiffres = brut.replace(/\D/g, "");
    if (chiffres.length > 8) return;
    if (/^\d{3,8}$/.test(brut)){ natif.set.call(el, masque(brut)); return; }   // chiffres seuls (collés ou tapés d'un bloc)
    if (!e.data || !/^\d+$/.test(e.data)) return;
    const avant = brut.slice(0, brut.length - e.data.length);
    if (avant !== masque(avant.replace(/\D/g, ""))) return;
    natif.set.call(el, masque(chiffres));
  });
  // Écran tactile : toucher le champ sélectionne la date entière, que la frappe remplace d'un coup
  if (matchMedia("(pointer: coarse)").matches) el.addEventListener("focus", () => setTimeout(() => el.select(), 0));
  return el;
}
function tableau(colonnes, lignes, options){
  const o = options || {};
  let tri = o.tri || null, sens = o.sens || 1;
  const t = h("table", {class: o.classe || ""}); const thead = h("thead"); const tbody = h("tbody");
  const rendre = () => {
    vider(thead); vider(tbody);
    const tr = h("tr");
    colonnes.forEach((c, i) => {
      const th = h("th", {class: (c.num ? "num " : "") + (c.cle ? "triable" : "") + (tri === i ? (sens > 0 ? " asc" : " desc") : "")}, c.titre);
      if (c.cle) th.addEventListener("click", () => { if (tri === i) sens = -sens; else { tri = i; sens = 1; } rendre(); });
      tr.appendChild(th);
    });
    thead.appendChild(tr);
    let ls = lignes.slice();
    if (tri !== null && colonnes[tri].cle){
      const k = colonnes[tri].cle;
      ls.sort((a, b) => { const x = k(a), y = k(b); return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "fr", {numeric: true})) * sens; });
    }
    const limite = o.limite || 600;
    for (const l of ls.slice(0, limite)) tbody.appendChild(o.ligne(l));
    if (ls.length > limite) tbody.appendChild(h("tr", null, h("td", {colspan: colonnes.length, class: "discret"}, (ls.length - limite) + " ligne(s) de plus : affinez la recherche.")));
    if (!ls.length) tbody.appendChild(h("tr", null, h("td", {colspan: colonnes.length, class: "vide"}, o.vide || "Rien à afficher.")));
  };
  rendre();
  t.append(thead, tbody);
  return h("div", {class: "tableau"}, t);
}

/* ---------- Navigation ---------- */
const ECRANS = {};          // nom → {titre, rendre(conteneur), rubrique, mobile}
let ECRAN_COURANT = "accueil";
let ETAT_ECRAN = {};        // état persistant par écran (filtres, sélection)
function declarerEcran(nom, def){ ECRANS[nom] = def; }
function aller(nom, etat){
  if (!ECRANS[nom]) nom = "accueil";
  $("saisie").hidden = true; $("appli").hidden = false;
  ECRAN_COURANT = nom;
  if (etat) ETAT_ECRAN[nom] = Object.assign(ETAT_ECRAN[nom] || {}, etat);
  if (location.hash !== "#" + nom) history.replaceState(null, "", "#" + nom);
  rafraichirEcran(); window.scrollTo(0, 0);
}
function rafraichirEcran(){
  if (SESSION.etat !== "ouvert" || !LIVRE) return;
  construireNavigation();
  afficherBandeaux();
  const c = vider($("contenu"));
  try { ECRANS[ECRAN_COURANT].rendre(c, ETAT_ECRAN[ECRAN_COURANT] || (ETAT_ECRAN[ECRAN_COURANT] = {})); }
  catch (e){ console.error(e); c.appendChild(h("div", {class: "bandeau alerte"}, "Erreur d'affichage : " + e.message)); }
}
function entete(titre, contexte, outils){
  return h("div", {class: "entete"}, h("div", null, h("h1", null, titre), contexte ? h("div", {class: "contexte"}, contexte) : null),
    outils ? h("div", {class: "outils"}, outils) : null);
}
/* Une échéance désactivée (remplacée par une autre) n'a plus rien à confirmer. */
function echeanceAConfirmer(e){ return !!e.aConfirmer && e.active !== false; }
function compteATraiter(){
  const ops = vivants("operations").filter(o => (o.statut === "a_preciser" || o.statut === "propose") && o.date >= debutAnomalies()).length;
  const js = vivants("justificatifs").filter(pieceOuverte).length;
  const factures = vivants("factures").filter(f => Math.abs(f.ecart || 0) >= 0.01 && !f.ecartVu).length;
  const echeances = vivants("echeances").filter(echeanceAConfirmer).length;
  return {ops, js, factures, echeances, total: ops + js + factures + echeances};
}
function construireNavigation(){
  const n = vider($("nav-laterale"));
  n.appendChild(h("div", {class: "marque"}, h("div", {class: "titre"}, "Budget du foyer"), h("div", {class: "sous"}, LIVRE.parametres.nomFoyer)));
  const a = compteATraiter();
  const ana = ETAT_TRESO_CACHE;
  const lien = (nom, texte, pastille, alerte) => h("a", {class: ECRAN_COURANT === nom ? "actif" : "", onclick: () => aller(nom)}, texte,
    pastille ? h("span", {class: "pastille" + (alerte ? " alerte" : "")}, pastille) : null);
  n.append(lien("accueil", "Tableau de bord"), lien("traiter", "À traiter", a.total || null),
    h("div", {class: "rubrique"}, "Comptes"), lien("operations", "Opérations"), lien("import", "Importer"),
    lien("justificatifs", "Justificatifs", vivants("justificatifs").filter(pieceOuverte).length || null),
    lien("boite", "Boîte de saisies", BOITE_CACHE.length || null), lien("commercants", "Fournisseurs"),
    lien("controles", "Contrôles", nombreAlertesControles() || null, true),
    h("div", {class: "rubrique"}, "Restitution"), lien("budget", "Budget et réalisé"), lien("sites", "Coût par site"), lien("prix", "Prix des articles"), lien("patrimoine", "Bilan et résultat"),
    lien("tresorerie", "Trésorerie", ana?.premierBas ? "!" : null, true),
    lien("epargne", "Épargne"), lien("projets", "Projets"), lien("hypotheses", "Hypothèses"),
    h("div", {class: "rubrique"}, "Reporting"), lien("reporting", "Documents"), lien("realise", "Réalisé de l'année"),
    h("div", {class: "rubrique"}, "Appareil"), lien("reglages", "Réglages"),
    h("div", {class: "pied-nav", id: "etat-synchro"}));
  majEtatSynchro();
  const b = vider($("nav-basse")); b.hidden = false;
  const lb = (nom, icone, texte) => h("a", {class: ECRAN_COURANT === nom ? "actif" : "", onclick: () => aller(nom)}, h("b", null, icone), texte);
  b.append(lb("accueil", "⌂", "Accueil"), lb("traiter", String(a.total || "✓"), "À traiter"), lb("operations", "≡", "Opérations"), lb("budget", "▤", "Budget"), lb("tresorerie", "≈", "Trésorerie"));
}
function majEtatSynchro(){
  const e = $("etat-synchro"); if (!e) return;
  vider(e);
  const ad = SESSION.adaptateur;
  const classe = SESSION.erreur ? "erreur" : (SESSION.enCours || LIVRE_MODIFIE) ? "attente" : "";
  e.append(h("span", {class: "point " + classe}),
    SESSION.erreur ? SESSION.erreur : SESSION.enCours ? "Synchronisation…" : LIVRE_MODIFIE ? "Modifications en attente" :
      (ad ? ad.libelle : "") + (SESSION.derniereSynchro ? " · " + SESSION.derniereSynchro.toLocaleTimeString("fr-FR", {hour: "2-digit", minute: "2-digit"}) : ""),
    h("br"), nomAppareil() || "", h("br"),
    // Version en clair (17/12/2026) : dire d'un coup d'œil si la page affichée est la dernière publiée
    h("span", {class: "petit", title: "Version de l'application affichée"}, "Version du " + VERSION_APP.replace(/^(\d{4})-(\d{2})-(\d{2})\.(\d{2})(\d{2})$/, "$3/$2, $4 h $5")), h("br"),
    h("button", {class: "mini discret", style: {marginTop: ".45rem"}, onclick: verrouiller}, "Verrouiller"));
}
async function verrouiller(){
  if (LIVRE_MODIFIE) await enregistrerMaintenant().catch(() => {});
  fermerLivre(); afficherVerrou("Livre verrouillé.");
}

/* ---------- Bandeaux d'alerte ---------- */
let ETAT_TRESO_CACHE = null;
let BOITE_CACHE = [];
function afficherBandeaux(){
  const b = vider($("bandeaux"));
  if (DEMO) b.appendChild(h("div", {class: "bandeau calme"}, h("span", null, h("strong", null, "Démonstration"), " : foyer, comptes et montants fictifs ; rien n'est enregistré."), h("span", null, h("button", {class: "mini", onclick: () => demonstrationMobile()}, "Voir l'écran du téléphone"), " ", h("a", {href: location.pathname}, "Quitter la démonstration"))));
  const sim = simulerTresorerie(); const ana = analyseTresorerie(sim); ETAT_TRESO_CACHE = ana;
  if (ana?.premierBas){
    b.appendChild(h("div", {class: "bandeau alerte"},
      h("span", null, h("strong", null, "Découvert prévu le " + dateFr(ana.premierBas.date)), " sur " + sim.compte.nom + " (solde projeté au plus bas : " + euros(ana.min.solde, 0) + " le " + dateFr(ana.min.date) + "). Virement à prévoir : ",
        h("strong", null, euros(ana.virement, 0)), " avant le " + dateFr(ana.avant) + "."),
      h("button", {class: "mini", onclick: () => aller("tresorerie")}, "Voir la trésorerie")));
  } else if (ana?.excedent && ana.excedent.montant > 0){
    b.appendChild(h("div", {class: "bandeau info"}, h("span", null, "Excédent de trésorerie durable à partir du " + dateFr(ana.excedent.depuis) + " : environ ",
      h("strong", null, euros(ana.excedent.montant, 0)), " au-dessus du seuil haut, à placer."), h("button", {class: "mini", onclick: () => aller("tresorerie")}, "Voir")));
  }
  if (sim && !sim.soldeConnu) b.appendChild(h("div", {class: "bandeau info"}, "Trésorerie : aucun solde connu pour " + sim.compte.nom + ". Importez un relevé CSV du compte."));
}
