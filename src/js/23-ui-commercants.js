/* ================= Fournisseurs (fiches « commercants ») ================= */
/* Classement constaté sur les opérations d'une fiche (le plus fréquent), quand la fiche n'a pas encore
   de défaut : une fiche n'en reçoit un qu'à partir de deux achats concordants. */
function classementConstate(x){
  const n = new Map();
  for (const o of vivants("operations").filter(o => o.commercant === x.id && o.categorie && o.categorie !== "À préciser")){
    const k = [o.categorie, o.sousCategorie || "", o.nature || "", o.lieu || ""].join("|"); n.set(k, (n.get(k) || 0) + 1);
  }
  const [k, nb] = [...n].sort((a, b) => b[1] - a[1])[0] || [];
  if (!k) return null;
  const [categorie, sousCategorie, nature, lieu] = k.split("|");
  return {categorie, sousCategorie, nature, lieu, nb};
}
/* Doublons probables : une fiche par enseigne, sous le nom tapé spontanément. Deux fiches se ressemblent
   si les mots significatifs de l'une sont tous dans l'autre (« Enseigne » / « Enseigne rue X »,
   « Jean Martin » / « M Martin Jean »), si elles partagent un alias, ou si leur premier mot
   significatif est le même. Deux fiches d'une même enseigne à des lieux différents restent
   distinctes : c'est l'analytique. */
const MOTS_GENERIQUES_DOUBLONS = new Set(("le la les l au aux du de des d et en sur chez the m mme mr monsieur madame sarl sas sasu sa eurl sci snc ste societe ets etablissements cb carte " +
  "boulangerie patisserie restaurant brasserie bar cafe hotel pharmacie garage cave boucherie charcuterie librairie maison auberge relais station magasin superette epicerie traiteur " +
  "rue avenue bd boulevard place caisse grand grande petit petite marche centre saint sainte nouveau nouvelle").split(" "));
const ENSEIGNES_ABREGEES = {fp: "franprix", mp: "monoprix"};
function motsSignificatifs(nom){
  const mots = norm(nom).replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  if (mots.length && ENSEIGNES_ABREGEES[mots[0]]) mots[0] = ENSEIGNES_ABREGEES[mots[0]];
  return mots.filter(m => m.length >= 3 && !MOTS_GENERIQUES_DOUBLONS.has(m) && !/^\d+$/.test(m));
}
function doublonsProbables(fiches, ignores){
  const ign = new Set(ignores || []);
  // Mots trop répandus parmi les fiches (noms de ville, d'arrondissement…) : ils ne distinguent rien. Seuil relatif,
  // au moins 6 fiches. Avant le 05/11/2026, ces mots reliaient de proche en proche des centaines de fiches.
  const df = new Map();
  const motsDe = fiches.map(x => [...new Set(motsSignificatifs(x.nom))]);
  for (const ms of motsDe) for (const m of ms) df.set(m, (df.get(m) || 0) + 1);
  const seuil = Math.max(6, Math.round(fiches.length * 0.02));
  const lieuxMots = new Set(fiches.flatMap(x => x.lieu ? motsSignificatifs(x.lieu) : []));
  const infos = fiches.map((x, i) => ({x, mots: motsDe[i].filter(m => (df.get(m) || 0) < seuil && !lieuxMots.has(m)), alias: new Set((x.alias || []).filter(a => a && a.length >= 4))}));
  // Paires seulement (pas de regroupement de proche en proche) : chaque proposition se lit et se tranche seule
  const paires = [];
  for (let i = 0; i < infos.length; i++) for (let j = i + 1; j < infos.length; j++){
    const a = infos[i], b = infos[j];
    if (a.x.lieu && b.x.lieu && a.x.lieu !== b.x.lieu) continue;
    const aliasCommun = [...a.alias].some(x => b.alias.has(x));
    let ok = aliasCommun, force = aliasCommun ? 3 : 0;
    if (!ok && a.mots.length && b.mots.length){
      const [p, g] = a.mots.length <= b.mots.length ? [a.mots, b.mots] : [b.mots, a.mots];
      if (p.every(m => g.includes(m))){ ok = true; force = 2; }
      else if (a.mots[0] === b.mots[0] && a.mots[0].length >= 4){ ok = true; force = 1; }
    }
    if (ok) paires.push({g: [a.x, b.x].sort((u, v) => u.nom.localeCompare(v.nom, "fr")), force});
  }
  return paires.filter(p => !ign.has(p.g.map(x => x.id).sort().join("|"))).sort((u, v) => v.force - u.force || u.g[0].nom.localeCompare(v.g[0].nom, "fr")).map(p => p.g);
}
async function fusionnerGroupe(groupe, nbAchats){
  const parDefaut = [...groupe].sort((a, b) => (nbAchats.get(b.id) || 0) - (nbAchats.get(a.id) || 0) || a.nom.length - b.nom.length)[0];
  const garde = selection(groupe.map(x => [x.id, x.nom + " (" + (nbAchats.get(x.id) || 0) + " achat" + ((nbAchats.get(x.id) || 0) > 1 ? "s" : "") + ")"]), parDefaut.id);
  const cases = groupe.map(x => ({x, c: h("input", {type: "checkbox", checked: true, id: "fus-" + x.id})}));
  const ok = await dialogue({titre: "Fusionner des fiches", corps: h("div", null, champ("Fiche gardée (son nom reste)", garde),
    h("p", {class: "note"}, "Fiches absorbées (alias, historique et justificatifs passent dans la fiche gardée) :"),
    cases.map(({x, c}) => h("div", {class: "case"}, c, h("label", {for: "fus-" + x.id}, x.nom + (x.lieu ? " · " + x.lieu : ""))))),
    actions: [{libelle: "Annuler", classe: "discret", valeur: false}, {libelle: "Fusionner", classe: "primaire", valeur: true}]});
  if (!ok) return;
  const g = obtenir("commercants", garde.value); let n = 0;
  for (const {x, c} of cases) if (c.checked && x.id !== g.id){ fusionnerCommercants(g, obtenir("commercants", x.id)); n++; }
  message(n ? n + " fiche(s) fusionnée(s) dans « " + g.nom + " »." : "Rien à fusionner."); rafraichirEcran();
}
async function nouveauFournisseur(etat){
  const nom = await demander("Nouveau fournisseur", "Nom d'usage (le nom de l'enseigne, tel qu'on le dit)", "");
  if (!nom || !nom.trim()) return;
  const existe = vivants("commercants").find(x => norm(x.nom) === norm(nom.trim()));
  if (existe){ message("« " + existe.nom + " » existe déjà."); etat.choisi = existe.id; rafraichirEcran(); return; }
  const x = enregistrer("commercants", {nom: nom.trim(), alias: [], stats: {}, natures: {}, titulaires: {}});
  invaliderIndex(); etat.choisi = x.id; rafraichirEcran();
}

/* Fiches dont des opérations (ou des parts ventilées) sont classées dans un poste « Catégorie|Sous-catégorie » :
   pour trier un poste fourre-tout (« non spécifié », « non détaillé ») fiche par fiche et donner à chacune sa
   ligne précise (demande du 09/12/2026). Même règle que le filtre de l'écran Opérations. Les opérations sans
   fiche sont comptées à part : seul l'écran Opérations peut les reclasser. */
function fichesDuPoste(cle, annee){
  const [cat, sous] = (cle || "").split("|"), parFiche = new Map(), sansFiche = {nb: 0, montant: 0};
  if (!cat) return {parFiche, sansFiche};
  for (const o of vivants("operations")){
    if (annee && !o.date.startsWith(annee)) continue;
    const parts = partsDe(o).filter(p => p.categorie === cat && (!sous || p.sousCategorie === sous));
    if (!parts.length) continue;
    const m = somme(parts, p => p.montant), r = o.commercant ? (parFiche.get(o.commercant) || parFiche.set(o.commercant, {nb: 0, montant: 0}).get(o.commercant)) : sansFiche;
    r.nb++; r.montant += m;
  }
  return {parFiche, sansFiche};
}

declarerEcran("commercants", {titre: "Fournisseurs", rendre(c, etat){
  const q = norm(etat.recherche || "");
  // Année d'activité (demande du 09/12/2026) : ne garder que les fiches qui ont acheté cette année-là ; les achats
  // et le poste sont alors comptés sur cette seule année
  const annees = [...new Set(vivants("operations").map(o => o.date.slice(0, 4)))].sort().reverse();
  if (etat.annee && !annees.includes(etat.annee)) etat.annee = "";
  const nbAchats = new Map(); for (const o of vivants("operations")) if (o.commercant && (!etat.annee || o.date.startsWith(etat.annee))) nbAchats.set(o.commercant, (nbAchats.get(o.commercant) || 0) + 1);
  const poste = etat.poste ? fichesDuPoste(etat.poste, etat.annee) : null;
  const liste = vivants("commercants").filter(x => (!q || norm(x.nom + " " + (x.alias || []).join(" ")).includes(q)) && (!etat.aVerifier || !x.verifie) && (!etat.deuxPlus || (nbAchats.get(x.id) || 0) >= 2) && (!poste || poste.parFiche.has(x.id)) && (!etat.annee || nbAchats.has(x.id)));
  const choixAnnee = selection([["", "Toutes années"], ...annees.map(a => [a, "Actifs en " + a])], etat.annee || "",
    {title: "Ne montrer que les fiches qui ont des achats cette année-là", onchange: e => { etat.annee = e.target.value; rafraichirEcran(); }});
  const choixPoste = selection([["", "Tous les postes"], ...listeCategories().map(([a, b]) => [a + "|" + b, a + " › " + b])], etat.poste || "",
    {title: "Ne montrer que les fiches dont des opérations sont classées dans ce poste", onchange: e => { etat.poste = e.target.value; rafraichirEcran(); }});
  const nbVerifies = vivants("commercants").filter(x => x.verifie).length;
  const recherche = h("input", {type: "search", placeholder: "Rechercher un fournisseur, un alias…", value: etat.recherche || "", style: {width: "16rem"}});
  let t = 0; recherche.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { etat.recherche = recherche.value; rafraichirEcran(); const r = document.querySelector("#contenu input[type=search]"); if (r){ r.focus(); r.setSelectionRange(r.value.length, r.value.length); } }, 250); });
  const filtre = h("label", {class: "case", style: {margin: 0}}, h("input", {type: "checkbox", checked: !!etat.aVerifier, onchange: e => { etat.aVerifier = e.target.checked; rafraichirEcran(); }}), " à vérifier seulement");
  const filtre2 = h("label", {class: "case", style: {margin: 0}}, h("input", {type: "checkbox", checked: !!etat.deuxPlus, onchange: e => { etat.deuxPlus = e.target.checked; rafraichirEcran(); }}), " 2 achats et plus");
  c.appendChild(entete("Fournisseurs", "Fichier appris de vos validations et corrections · " + vivants("commercants").length + " fournisseurs, dont " + nbVerifies + " vérifiés", [recherche, choixPoste, choixAnnee, filtre, filtre2,
    h("button", {class: "discret", onclick: () => nouveauFournisseur(etat)}, "Nouveau fournisseur…"),
    h("button", {class: "discret", onclick: () => fusionDialogue()}, "Fusionner deux fiches…"),
    h("button", {class: "discret", onclick: () => dialogueClasserFiches()}, "Classer d'après les opérations…"),
    h("button", {class: "discret", onclick: () => exporterFournisseurs()}, "Exporter en Excel"),
    h("button", {class: "discret", onclick: () => publierExtraitCommercants().then(() => message("Extrait publié pour le téléphone.")).catch(e => message(e.message, true))}, "Publier l'extrait pour le téléphone")]));
  const doublons = doublonsProbables(vivants("commercants"), LIVRE.parametres.doublonsIgnores);
  if (doublons.length){
    const d = h("details", {class: "carte", style: {marginBottom: "1rem"}}, h("summary", {style: {cursor: "pointer"}}, h("strong", null, "Doublons probables (" + doublons.length + ")"),
      h("span", {class: "petit discret"}, " — fiches qui semblent désigner la même enseigne")),
      tableau([{titre: "Fiches qui se ressemblent"}, {titre: "Achats", num: true}, {titre: ""}], doublons, {classe: "serre", limite: 100, ligne: gr => h("tr", null,
        h("td", null, gr.map(x => h("div", null, x.nom, x.lieu ? h("span", {class: "libbanque"}, x.lieu) : null))),
        h("td", {class: "num"}, gr.map(x => h("div", null, String(nbAchats.get(x.id) || 0)))),
        h("td", null, h("button", {class: "mini primaire", onclick: () => fusionnerGroupe(gr, nbAchats)}, "Fusionner…"), " ",
          h("button", {class: "mini discret", title: "Ne plus proposer ce groupe", onclick: () => { modifierParametres({doublonsIgnores: [...(LIVRE.parametres.doublonsIgnores || []), gr.map(x => x.id).sort().join("|")]}); rafraichirEcran(); }}, "Distinctes")))}));
    try { d.open = localStorage.getItem("doublonsOuverts") === "1"; } catch (e) {}
    d.addEventListener("toggle", () => { try { localStorage.setItem("doublonsOuverts", d.open ? "1" : "0"); } catch (e) {} });
    c.appendChild(d);
  }
  if (poste){
    const [pc, ps] = etat.poste.split("|");
    c.appendChild(h("p", {class: "note"}, liste.length + " fiche(s) ont des opérations en " + pc + " › " + ps + (etat.annee ? " en " + etat.annee : "") + ". Ouvrez chacune, choisissez sa « Catégorie par défaut » précise, puis « Enregistrer (vérifié) » : ses opérations suivent (les déjà validées sur votre accord). Un commerce mixte se laisse dans ce poste et se ventile au ticket.",
      poste.sansFiche.nb ? [" ", poste.sansFiche.nb + " opération(s) de ce poste n'ont pas de fiche : ", h("button", {class: "mini discret", onclick: () => aller("operations", {categorie: etat.poste, recherche: "", compte: "", mois: ""})}, "les voir dans Opérations")] : null));
  }
  const choisi = etat.choisi ? obtenir("commercants", etat.choisi) : null;
  const g = h("div", {class: choisi ? "avec-panneau" : ""});
  g.appendChild(tableau([{titre: "Fournisseur", cle: x => x.nom}, {titre: "Alias reconnus"}, {titre: "Classement par défaut", cle: x => x.categorie || ""}, {titre: "Lieu", cle: x => x.lieu || ""},
    {titre: etat.annee ? "Achats " + etat.annee : "Achats", num: true, cle: x => nbAchats.get(x.id) || 0}, ...(poste ? [{titre: "Dans le poste", num: true, cle: x => -poste.parFiche.get(x.id).montant}] : [])],
    liste, {classe: "serre", tri: poste ? 5 : 4, sens: -1, limite: 400, ligne: x => {
      const rep = x.variable ? repartitionCommercant(x) : null;
      return h("tr", {class: "cliquable" + (x === choisi ? " choisie" : ""), onclick: () => { etat.choisi = x.id; rafraichirEcran(); }},
        h("td", null, x.verifie ? h("span", {class: "pos", title: "vérifié"}, "✓ ") : null, x.nom, x.fixe ? h("span", {class: "libbanque"}, "fixé à la main") : null), h("td", {class: "petit"}, (x.alias || []).slice(0, 3).join(" · ") + ((x.alias || []).length > 3 ? " …" : "")),
        h("td", null, x.categorie ? x.categorie + " › " + x.sousCategorie : rep ? h("em", null, "variable : " + rep.map(r => r.categorie + " " + Math.round(r.part * 100) + " %").join(", ")) : (k => k ? h("span", {class: "discret"}, "d'après " + k.nb + " opération" + (k.nb > 1 ? "s" : "") + " : " + k.categorie + " › " + k.sousCategorie) : h("span", {class: "discret"}, "—"))(classementConstate(x))),
        h("td", null, etiquetteLieu(x.lieu)), h("td", {class: "num"}, String(nbAchats.get(x.id) || 0)),
        poste ? (r => h("td", {class: "num"}, r.nb + " · " + euros(r.montant)))(poste.parFiche.get(x.id)) : null);
    }}));
  if (choisi) g.appendChild(panneauCommercant(choisi, etat, nbAchats.get(choisi.id) || 0));
  c.appendChild(g);
}});

/* Bloc « Dépenses » de la fiche (demande du 19/12/2026 : l'historique ne donnait qu'un nombre d'achats).
   Toutes les opérations rattachées à la fiche, remboursements déduits : par année (nombre, total, moyenne,
   plus forte, rythme), par carte, et une barre par mois sur les douze derniers mois. */
function statistiquesCommercant(id, auj, opsDeLaFiche){
  const ops = (opsDeLaFiche || vivants("operations").filter(o => o.commercant === id)).slice().sort((a, b) => a.date < b.date ? -1 : 1);
  if (!ops.length) return null;
  const annees = new Map(), cartes = new Map(), mois = new Map(), achatsMois = new Map();
  for (const o of ops){
    const a = o.date.slice(0, 4), c = versCentimes(-o.montant);
    const s = annees.get(a) || {n: 0, total: 0, max: 0, premier: o.date, dernier: o.date};
    if (c > 0){ s.n++; s.max = Math.max(s.max, c); }
    s.total += c; s.dernier = o.date; annees.set(a, s);
    const k = cartes.get(o.compte) || {n: 0, total: 0}; if (c > 0) k.n++; k.total += c; cartes.set(o.compte, k);
    mois.set(o.date.slice(0, 7), (mois.get(o.date.slice(0, 7)) || 0) + c);
    if (c > 0) achatsMois.set(o.date.slice(0, 7), (achatsMois.get(o.date.slice(0, 7)) || 0) + 1);
  }
  const premier = ops[0].date, dernier = ops[ops.length - 1].date;
  // Rythme : achats par mois sur la période couverte dans l'année (du premier achat connu, ou du 1er janvier, jusqu'au 31 décembre ou à aujourd'hui)
  const moisEntre = (d, f) => Math.max(1, (Number(f.slice(0, 4)) - Number(d.slice(0, 4))) * 12 + Number(f.slice(5, 7)) - Number(d.slice(5, 7)) + 1);
  const lignes = [...annees].sort((a, b) => b[0].localeCompare(a[0])).map(([a, s]) => {
    const debut = premier.startsWith(a) ? premier : a + "-01-01", fin = auj.startsWith(a) ? auj : a + "-12-31";
    return {annee: a, n: s.n, total: s.total / 100, moyenne: s.n ? s.total / s.n / 100 : 0, max: s.max / 100, parMois: s.n / moisEntre(debut, fin)};
  });
  const douze = [];
  for (let i = 11; i >= 0; i--){ const d = new Date(Number(auj.slice(0, 4)), Number(auj.slice(5, 7)) - 1 - i, 1); const m = isoDe(d).slice(0, 7); douze.push({mois: m, total: (mois.get(m) || 0) / 100}); }
  const parMois = [...mois].sort((a, b) => a[0].localeCompare(b[0])).map(([m, c]) => ({mois: m, n: achatsMois.get(m) || 0, total: c / 100}));
  return {premier, dernier, n: ops.filter(o => o.montant < 0).length, parMois, rythme: ops.filter(o => o.montant < 0).length / moisEntre(premier, auj < dernier ? dernier : auj), total: ops.reduce((t, o) => t + versCentimes(-o.montant), 0) / 100, annees: lignes,
    cartes: [...cartes].sort((a, b) => b[1].total - a[1].total).map(([c, k]) => ({compte: c, nom: libelleCompte(c), titulaire: obtenir("comptes", c)?.titulaire || "", n: k.n, total: k.total / 100})), douze};
}
function blocDepensesCommercant(id){
  const s = statistiquesCommercant(id, aujourdhui());
  if (!s) return null;
  const rythme = v => v >= 1 ? (v >= 10 ? String(Math.round(v)) : v.toFixed(1).replace(".", ",").replace(/,0$/, "")) + "/mois" : v > 0 ? "1/" + Math.round(1 / v) + " mois" : "—";
  const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
  const plusFort = Math.max(...s.douze.map(m => m.total), 0);
  return h("section", {class: "depenses-fiche"},
    h("h3", null, "Dépenses"),
    h("p", {class: "petit"}, s.n + " achat" + (s.n > 1 ? "s" : "") + " pour " + euros(s.total) + ", du " + dateFr(s.premier) + " au " + dateFr(s.dernier) + "."),
    h("table", {class: "serre"}, h("thead", null, h("tr", null, h("th", null, "Année"), h("th", {class: "num"}, "Achats"), h("th", {class: "num"}, "Total"), h("th", {class: "num", title: "Dépense moyenne par achat"}, "Moy."), h("th", {class: "num", title: "Achats par mois, sur la période couverte dans l'année"}, "Rythme"))),
      h("tbody", null, s.annees.map(a => h("tr", null, h("td", null, a.annee), h("td", {class: "num"}, String(a.n)), h("td", {class: "num"}, euros(a.total, 0)), h("td", {class: "num", title: "Plus forte dépense : " + euros(a.max)}, euros(a.moyenne, 0)), h("td", {class: "num"}, rythme(a.parMois)))))),
    s.cartes.length > 1 || s.cartes[0]?.titulaire ? h("table", {class: "serre"}, h("thead", null, h("tr", null, h("th", null, "Payé avec"), h("th", {class: "num"}, "Achats"), h("th", {class: "num"}, "Total"))),
      h("tbody", null, s.cartes.map(k => h("tr", null, h("td", null, k.nom, k.titulaire ? h("span", {class: "discret"}, " · " + k.titulaire) : null), h("td", {class: "num"}, String(k.n)), h("td", {class: "num"}, euros(k.total, 0)))))) : null,
    h("div", {class: "mois-fiche", title: "Dépense par mois, douze derniers mois"}, s.douze.map(m => h("div", {class: "colonne", title: MOIS[Number(m.mois.slice(5, 7)) - 1] + " " + m.mois.slice(0, 4) + " : " + euros(m.total)},
      h("i", {style: {height: (plusFort > 0 && m.total > 0 ? Math.max(4, m.total / plusFort * 100) : 0) + "%"}}), h("span", null, MOIS[Number(m.mois.slice(5, 7)) - 1].slice(0, 1).toUpperCase())))));
}
function panneauCommercant(x, etat, n){
  const nom = h("input", {type: "text", value: x.nom});
  const vu = !x.categorie && !x.variable ? classementConstate(x) : null;   // fiche sans défaut : on propose le classement de ses opérations
  const cat = selectionCategorie(x.categorie || vu?.categorie || "", x.sousCategorie || vu?.sousCategorie || "");
  const nature = selectionNature(x.nature || vu?.nature || "Courante");
  const majNature = () => { const v = valeurCategorie(cat), i = natureImposee(v.categorie, v.sousCategorie); if (i) nature.value = i; else if (nature.disabled) nature.value = natureParDefaut(v.categorie, v.sousCategorie); nature.disabled = !!i; };
  cat.addEventListener("change", majNature); majNature();
  const lieu = selectionLieu(x.lieu || vu?.lieu || "");
  const aliasListe = h("div");
  const rendreAlias = () => { vider(aliasListe); for (const a of x.alias || []) aliasListe.appendChild(h("div", {class: "petit"}, a, " ", h("button", {class: "mini discret", onclick: () => { x.alias = x.alias.filter(b => b !== a); enregistrer("commercants", x); invaliderIndex(); rendreAlias(); }}, "✕"))); };
  rendreAlias();
  const natures = Object.entries(x.natures || {}).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const titulaires = Object.entries(x.titulaires || {}).sort((a, b) => b[1] - a[1]);
  return h("aside", {class: "panneau"}, h("div", {class: "outils", style: {justifyContent: "space-between"}}, h("h2", {style: {margin: 0}}, x.nom), h("button", {class: "mini discret", onclick: () => { etat.choisi = null; rafraichirEcran(); }}, "✕")),
    champ("Nom d'usage", nom),
    h("label", null, "Alias (raisons sociales, libellés)"), aliasListe, h("button", {class: "mini discret", style: {margin: ".3rem 0 .6rem"}, onclick: async () => { const a = await demander("Ajouter un alias", "Libellé bancaire ou raison sociale", ""); if (a){ ajouterAlias(x, a); rendreAlias(); } }}, "Ajouter un alias"),
    champ("Catégorie par défaut", cat), champ("Nature", nature), champ("Lieu", lieu),
    h("p", {class: "petit"}, "Ventilation type : " + texteVentilationType(x.ventilationType), " ",
      h("button", {class: "mini discret", onclick: async () => { if (await dialogueVentilationType(x)){ message("Ventilation type enregistrée : elle s'applique aux prochains débits."); rafraichirEcran(); } }}, "Modifier…")),
    h("div", {class: "case"}, h("input", {type: "checkbox", id: "f-sanspiece", checked: !!x.sansPiece, onchange: e => { x.sansPiece = e.target.checked; enregistrer("commercants", x); }}),
      h("label", {for: "f-sanspiece"}, "Pas de pièce attendue (péage, abonnement…) : ses débits ne sont pas signalés en anomalie")),
    h("dl", null, h("dt", null, "Achats"), h("dd", null, String(n)),
      titulaires.length ? [h("dt", null, "Titulaire usuel"), h("dd", null, titulaires.map(([t, k]) => t + " (" + k + ")").join(" · "))] : null,
      natures.length ? [h("dt", null, "Natures employées"), h("dd", null, natures.map(([t, k]) => t + " (" + k + ")").join(" · "))] : null,
      x.siret ? [h("dt", null, "SIRET"), h("dd", null, x.siret)] : null),
    blocDepensesCommercant(x.id),
    h("div", {class: "outils", style: {marginTop: ".8rem"}},
      h("button", {class: "primaire mini", onclick: async () => {
        const v = valeurCategorie(cat);
        Object.assign(x, {nom: nom.value.trim() || x.nom, nature: natureImposee(v.categorie, v.sousCategorie) || nature.value, lieu: lieu.value, verifie: true}, v.categorie === "À préciser" ? {categorie: "", sousCategorie: "", fixe: false} : Object.assign(v, {fixe: true}));
        enregistrer("commercants", x);
        if (x.fixe){
          let k = 0;
          for (const op of vivants("operations").filter(o => o.commercant === x.id && !o.verrou)){ classerAutomatiquement(op); enregistrer("operations", op); k++; }
          // Opérations déjà validées (reprise du classeur, corrections) classées autrement : sur demande seulement
          const autres = vivants("operations").filter(o => o.commercant === x.id && o.verrou && !o.ventilation && (o.categorie !== x.categorie || o.sousCategorie !== x.sousCategorie || (x.lieu && o.lieu !== x.lieu) || (natureImposee(x.categorie, x.sousCategorie) && o.nature !== x.nature)));
          if (autres.length && await dialogue({titre: "Opérations déjà validées", corps: h("p", null, autres.length + " opération(s) validée(s) de « " + x.nom + " » sont classées autrement (par exemple " + autres[0].categorie + " › " + autres[0].sousCategorie + "). Les reclasser en " + x.categorie + " › " + x.sousCategorie + (x.lieu ? ", " + x.lieu : "") + " ?"),
              actions: [{libelle: "Laisser telles quelles", classe: "discret", valeur: false}, {libelle: "Reclasser", classe: "primaire", valeur: true}]})){
            for (const op of autres) enregistrer("operations", Object.assign(op, {categorie: x.categorie, sousCategorie: x.sousCategorie, nature: x.nature || op.nature}, x.lieu ? {lieu: x.lieu} : {}));
            k += autres.length;
          }
          if (k) message(k + " opération(s) reclassée(s).");
        }
        rafraichirEcran();
      }}, "Enregistrer (vérifié)"),
      h("button", {class: "mini discret", onclick: () => aller("operations", {recherche: x.nom, compte: "", mois: ""})}, "Historique des achats")),
    h("p", {class: "note"}, "Le nom, les alias, la catégorie et les natures partent aussi, chiffrés, vers le téléphone en saisie seule ; aucun montant."));
}
async function fusionDialogue(){
  const options = vivants("commercants").sort((a, b) => a.nom.localeCompare(b.nom, "fr")).map(x => [x.id, x.nom]);
  const a = selection(options, ""), b = selection(options, "");
  const ok = await dialogue({titre: "Fusionner deux fiches", corps: h("div", null, champ("Fiche gardée", a), champ("Fiche absorbée (ses alias et son historique passent dans la première)", b)),
    actions: [{libelle: "Annuler", classe: "discret", valeur: false}, {libelle: "Fusionner", classe: "primaire", valeur: true}]});
  if (!ok || a.value === b.value) return;
  fusionnerCommercants(obtenir("commercants", a.value), obtenir("commercants", b.value)); message("Fiches fusionnées."); rafraichirEcran();
}

/* Fiches sans classement par défaut dont les opérations classées concordent toutes (même catégorie et
   sous-catégorie, au moins deux, aucune ventilée) : le défaut automatique exige aussi le même lieu et la
   même nature, si bien qu'une fiche partagée entre deux lieux n'en reçoit jamais. Proposées, jamais
   appliquées d'office ; lieu et nature ne sont repris que s'ils concordent eux aussi. */
function fichesAClasser(){
  const ops = new Map();
  for (const o of vivants("operations")) if (o.commercant) (ops.get(o.commercant) || ops.set(o.commercant, []).get(o.commercant)).push(o);
  const unique = l => new Set(l).size === 1 ? l[0] : "";
  const r = [];
  for (const c of vivants("commercants")){
    if (c.categorie) continue;
    const toutes = ops.get(c.id) || [];
    const classees = toutes.filter(o => o.categorie && o.categorie !== "À préciser");
    if (classees.length < 2 || classees.some(o => (o.ventilation || []).length)) continue;
    const categorie = unique(classees.map(o => o.categorie)), sousCategorie = unique(classees.map(o => o.sousCategorie || ""));
    if (!categorie || new Set(classees.map(o => o.sousCategorie || "")).size > 1) continue;
    r.push({fiche: c, categorie, sousCategorie, nature: unique(classees.map(o => o.nature || "")), lieu: unique(classees.map(o => o.lieu || "")),
      nb: classees.length, sansCategorie: toutes.length - classees.length});
  }
  return r.sort((a, b) => b.nb - a.nb || a.fiche.nom.localeCompare(b.fiche.nom, "fr"));
}
function appliquerClassementFiches(choix){
  for (const x of choix){
    Object.assign(x.fiche, {categorie: x.categorie, sousCategorie: x.sousCategorie, nature: x.nature, lieu: x.lieu, variable: false, fixe: true});
    enregistrer("commercants", x.fiche);
  }
  invaliderIndex();
  return choix.length;
}
async function dialogueClasserFiches(){
  const props = fichesAClasser();
  if (!props.length){ message("Aucune fiche à proposer : chaque fiche sans classement a moins de deux opérations classées, ou des opérations classées différemment."); return; }
  const cases = props.map(() => h("input", {type: "checkbox", checked: true}));
  const corps = h("div", null,
    h("p", null, props.length + " fiche(s) sans classement par défaut dont toutes les opérations classées le sont de la même façon. Cochées, elles reçoivent ce classement pour les achats à venir ; les opérations passées ne changent pas."),
    tableau([{titre: ""}, {titre: "Fournisseur"}, {titre: "Classement constaté"}, {titre: "Lieu"}, {titre: "Opérations", num: true}], props, {classe: "serre", ligne: (x, i) => h("tr", null,
      h("td", null, cases[props.indexOf(x)]), h("td", null, x.fiche.nom), h("td", null, x.categorie + (x.sousCategorie ? " › " + x.sousCategorie : "")),
      h("td", null, x.lieu || h("span", {class: "discret"}, "variable")), h("td", {class: "num"}, x.nb + (x.sansCategorie ? " (+" + x.sansCategorie + " sans catégorie)" : "")))}));
  const ok = await dialogue({titre: "Classer les fiches d'après leurs opérations", large: true, corps,
    actions: [{libelle: "Annuler", classe: "discret", valeur: false}, {libelle: "Tout décocher", classe: "discret", action: () => { cases.forEach(c => { c.checked = false; }); return false; }},
      {libelle: "Appliquer aux fiches cochées", classe: "primaire", valeur: true}]});
  if (!ok) return;
  const n = appliquerClassementFiches(props.filter((x, i) => cases[i].checked));
  message(n + " fiche(s) classée(s)."); rafraichirEcran();
}

/* Export des fiches pour un travail sur papier : nom d'usage, alias (libellés bancaires appris), raisons sociales et
   enseignes lues sur les pièces, classement, volume. La liste est née des relevés bancaires : on y rapproche nom
   commercial, enseigne et dénomination sociale ; les corrections reviennent ensuite par un lot de corrections
   (renommer, fusionner, alias), préparé à partir de cette liste. */
function exporterFournisseurs(){
  const achats = new Map(), montants = new Map(), premiers = new Map(), derniers = new Map(), libelles = new Map(), opsPar = new Map();
  for (const o of vivants("operations")) if (o.commercant){
    const k = o.commercant;
    if (!opsPar.has(k)) opsPar.set(k, []); opsPar.get(k).push(o);
    achats.set(k, (achats.get(k) || 0) + 1); montants.set(k, (montants.get(k) || 0) + o.montant);
    if (!premiers.has(k) || o.date < premiers.get(k)) premiers.set(k, o.date);
    if (!derniers.has(k) || o.date > derniers.get(k)) derniers.set(k, o.date);
    if (o.libelle){ const m = libelles.get(k) || new Map(); m.set(o.libelle, (m.get(o.libelle) || 0) + 1); libelles.set(k, m); }
  }
  const lus = new Map();
  for (const j of vivants("justificatifs")) if (j.commercant){
    const s = lus.get(j.commercant) || new Set();
    for (const x of [j.raisonSociale, j.enseigne]) if (x && x.trim()) s.add(x.trim());
    lus.set(j.commercant, s);
  }
  const fiches = vivants("commercants").sort((a, b) => (achats.get(b.id) || 0) - (achats.get(a.id) || 0) || a.nom.localeCompare(b.nom, "fr"));
  // Statistiques de dépense (19/12/2026), les mêmes que le bloc « Dépenses » de la fiche, en feuilles à plat pour les tableaux croisés
  const auj = aujourdhui(), stats = new Map(fiches.filter(f => opsPar.has(f.id)).map(f => [f.id, statistiquesCommercant(f.id, auj, opsPar.get(f.id))]));
  const arrondi = v => Math.round(v * 100) / 100, dixieme = v => Math.round(v * 10) / 10;
  const parAnnee = [], parCarte = [], parMois = [];
  for (const f of fiches){ const s = stats.get(f.id); if (!s) continue;
    for (const a of s.annees) parAnnee.push([f.nom, f.categorie || "", f.lieu || "", Number(a.annee), a.n, arrondi(a.total), arrondi(a.moyenne), arrondi(a.max), dixieme(a.parMois)]);
    for (const k of s.cartes) parCarte.push([f.nom, k.nom, k.titulaire, k.n, arrondi(k.total)]);
    for (const m of s.parMois) parMois.push([f.nom, f.categorie || "", f.lieu || "", Number(m.mois.slice(0, 4)), m.mois, m.n, arrondi(m.total)]); }
  const libellesDe = id => [...(libelles.get(id) || new Map())].sort((a, b) => b[1] - a[1]).slice(0, 5).map(x => x[0]).join(" | ");
  telecharger(ecrireClasseur([{nom: "Fournisseurs", colonnes: [{titre: "Nom d'usage", largeur: 30}, {titre: "Alias reconnus", largeur: 45}, {titre: "Libellés bancaires (les plus fréquents)", largeur: 50},
      {titre: "Raisons sociales et enseignes lues sur les pièces", largeur: 40}, {titre: "SIRET", largeur: 16}, {titre: "Catégorie", largeur: 20}, {titre: "Sous-catégorie", largeur: 24},
      {titre: "Nature", largeur: 14}, {titre: "Lieu", largeur: 10}, {titre: "Achats", type: "nombre", largeur: 8}, {titre: "Montant total", type: "euros", largeur: 13},
      {titre: "Dépense moyenne", type: "euros", largeur: 12}, {titre: "Plus forte dépense", type: "euros", largeur: 12}, {titre: "Achats par mois", type: "nombre", largeur: 10},
      {titre: "Premier achat", type: "date", largeur: 12}, {titre: "Dernier achat", type: "date", largeur: 12}, {titre: "Vérifiée", largeur: 9}, {titre: "Pas de pièce attendue", largeur: 10},
      {titre: "Nom à retenir (à remplir)", largeur: 30}, {titre: "À fusionner avec (à remplir)", largeur: 30}, {titre: "Remarque (à remplir)", largeur: 30}],
    lignes: fiches.map(f => [f.nom, (f.alias || []).join(" | "), libellesDe(f.id), [...(lus.get(f.id) || [])].join(" | "), f.siret || "", f.categorie || "", f.sousCategorie || "",
      f.nature || "", f.lieu || "", achats.get(f.id) || 0, Math.round((montants.get(f.id) || 0) * 100) / 100,
      stats.get(f.id)?.n ? arrondi(stats.get(f.id).total / stats.get(f.id).n) : "", stats.has(f.id) ? arrondi(Math.max(0, ...stats.get(f.id).annees.map(a => a.max))) || "" : "", stats.get(f.id)?.n ? dixieme(stats.get(f.id).rythme) : "",
      premiers.get(f.id) || "", derniers.get(f.id) || "",
      f.verifie ? "oui" : "", f.sansPiece ? "oui" : "", "", "", ""])},
    {nom: "Par année", colonnes: [{titre: "Fournisseur", largeur: 30}, {titre: "Catégorie", largeur: 20}, {titre: "Lieu", largeur: 10}, {titre: "Année", largeur: 8},
      {titre: "Achats", type: "nombre", largeur: 8}, {titre: "Dépense", type: "euros", largeur: 13}, {titre: "Moyenne", type: "euros", largeur: 12}, {titre: "Plus forte", type: "euros", largeur: 12}, {titre: "Achats par mois", type: "nombre", largeur: 10}], lignes: parAnnee},
    {nom: "Par carte", colonnes: [{titre: "Fournisseur", largeur: 30}, {titre: "Payé avec", largeur: 30}, {titre: "Titulaire", largeur: 16}, {titre: "Achats", type: "nombre", largeur: 8}, {titre: "Dépense", type: "euros", largeur: 13}], lignes: parCarte},
    {nom: "Par mois", colonnes: [{titre: "Fournisseur", largeur: 30}, {titre: "Catégorie", largeur: 20}, {titre: "Lieu", largeur: 10}, {titre: "Année", largeur: 8}, {titre: "Mois", largeur: 9},
      {titre: "Achats", type: "nombre", largeur: 8}, {titre: "Dépense", type: "euros", largeur: 13}], lignes: parMois}]),
    "fournisseurs-" + aujourdhui() + ".xlsx");
  message(fiches.length + " fiches exportées.");
}
