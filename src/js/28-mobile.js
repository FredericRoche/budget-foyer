/* ================= Mode saisie mobile (écriture seule) =================
   Le téléphone ne détient que la clé publique du foyer et la clé de l'extrait des
   commerçants. Il photographie, lit le ticket sur place, fait valider, chiffre et
   dépose dans « boite/ » du OneDrive. Hors réseau, la saisie attend et part seule. */

const MOBILE = {config: null, extrait: null, saisie: null, envoiEnCours: false};

async function configMobile(){ if (!MOBILE.config) MOBILE.config = await reglage("mobile_config", null); return MOBILE.config; }
async function traiterAppairage(texte){
  const m = (texte || location.hash).match(/#appairage=([A-Za-z0-9_-]+)/);
  if (!m) return false;
  try {
    const charge = JSON.parse(dec.decode(depuisB64url(m[1])));
    if (!charge.pub || !charge.ext) throw new Error("lien incomplet");
    await definirReglage("mobile_config", charge); MOBILE.config = charge;
    if (charge.client) await definirReglage("graph_client", charge.client);
    await definirReglage("mode", "saisie");
    history.replaceState(null, "", location.pathname);
    return true;
  } catch (e){ alert("Lien d'appairage illisible : " + e.message); return false; }
}
function lienAppairageMobile(){ return location.origin + location.pathname + "#appairage=" + versB64url(enc.encode(JSON.stringify(MOBILE.config))); }
const ecranAccueilIos = () => navigator.standalone === true;
/* Icône de l'écran d'accueil sans appairage : on colle le lien copié depuis Safari. */
function ecranAppairageColle(){
  $("verrou").hidden = true; $("appli").hidden = true; $("nav-basse").hidden = true;
  const z = vider($("saisie")); z.hidden = false;
  const champ = h("textarea", {rows: 3, placeholder: "Touchez longuement ici, puis « Coller »", style: {width: "100%"}});
  z.append(h("div", {class: "barre-tel"}, h("span", null, "Budget du foyer"), h("span", null, "Appairage")),
    h("div", {class: "corps-tel"}, h("p", null, "Collez le lien d'appairage copié dans Safari (bouton « Copier le lien d'appairage »)."), champ,
      h("button", {class: "primaire gros", onclick: async () => {
        if (await traiterAppairage(champ.value.trim())) demarrerSaisieMobile();
        else message("Lien non reconnu : recopiez-le depuis Safari.", true);
      }}, "Appairer cette icône"),
      h("p", {class: "legende-tel"}, "Le lien ne contient aucun mot de passe : seulement la clé publique du foyer et celle de la liste des fournisseurs.")));
}
async function basculerSaisieMobile(){
  if (!(await configMobile())){ message("Ce téléphone n'est pas appairé : ouvrez le lien (ou le QR code) affiché par le PC, Réglages › Téléphones.", true); return; }
  await definirReglage("mode", "saisie"); demarrerSaisieMobile();
}

async function demarrerSaisieMobile(){
  $("verrou").hidden = true; $("appli").hidden = true; $("nav-basse").hidden = true;
  const z = vider($("saisie")); z.hidden = false;
  const cfg = await configMobile();
  const clientId = cfg?.client || await reglage("graph_client", CLIENT_GRAPH_DEFAUT);
  z.appendChild(h("div", {class: "barre-tel"}, h("span", null, "Budget du foyer"), h("span", null, cfg?.foyer || "Saisie")));
  const corps = h("div", {class: "corps-tel"}); z.appendChild(corps);
  if (!clientId){ corps.appendChild(h("p", {class: "neg"}, "Identifiant d'application Microsoft absent du lien d'appairage. Renseignez-le sur le PC (Réglages › Téléphones), puis réappairez.")); return; }
  try { await adaptateurGraph.initialiser(clientId); } catch (e){ corps.appendChild(h("p", {class: "neg"}, e.message)); return; }
  if (!adaptateurGraph.connecte()){
    corps.append(h("p", null, "Connectez ce téléphone au OneDrive du foyer (une fois ; ensuite un simple clic de temps en temps)."),
      h("button", {class: "primaire gros", onclick: () => adaptateurGraph.connecter()}, "Se connecter à OneDrive"),
      h("p", {class: "legende-tel"}, "L'application n'accède qu'à son propre dossier « Applications » du OneDrive."));
    return;
  }
  chargerExtrait().catch(() => {});
  envoyerFile().catch(() => {});
  accueilMobile(corps);
}
async function chargerExtrait(){
  const cle = await cleExtrait(MOBILE.config.ext);
  let octets = null;
  try { const v = await adaptateurGraph.lire("extrait-commercants.chiffre"); if (v){ octets = v.octets; await idbEcrire("fichiers", "extrait", octets); } }
  catch (e){ octets = await idbLire("fichiers", "extrait"); }
  if (!octets) octets = await idbLire("fichiers", "extrait");
  if (!octets) return;
  const o = JSON.parse(dec.decode(octets));
  MOBILE.extrait = JSON.parse(dec.decode(await decompresser(await aesDechiffrer(cle, o))));
}

async function historiqueMobile(){ if (DEMO) return MOBILE.historiqueDemo || []; return (await reglage("mobile_historique", [])) || []; }
/* Démonstration de l'écran du téléphone, sans compte Microsoft : dépôt dans la boîte simulée. */
async function demonstrationMobile(){
  MOBILE.config = {pub: LIVRE.cles.boitePublique, ext: LIVRE.cles.extrait, foyer: LIVRE.parametres.nomFoyer};
  MOBILE.extrait = construireExtrait();
  $("appli").hidden = true; $("nav-basse").hidden = true; $("verrou").hidden = true;
  const z = vider($("saisie")); z.hidden = false;
  z.appendChild(h("div", {class: "barre-tel"}, h("span", null, "Budget du foyer"), h("button", {class: "mini", onclick: () => { z.hidden = true; entrerDansAppli(); actualiserBoite(); }}, "Revenir au PC")));
  const corps = h("div", {class: "corps-tel"}); z.appendChild(corps);
  accueilMobile(corps);
}
async function accueilMobile(corps){
  vider(corps); scrollTo(0, 0);
  const file = DEMO ? [] : (await idbCles("file")).filter(k => String(k).startsWith("envoi:"));
  corps.append(h("button", {class: "primaire gros", onclick: () => photographier(corps, null)}, "📷 Photographier un ticket"),
    h("button", {class: "gros", onclick: () => formulaireMobile(corps, nouvelleSaisieMobile(), null)}, "Saisir sans ticket"));
  if (file.length) corps.appendChild(h("div", {class: "bandeau info"}, file.length + " saisie(s) en attente d'envoi. ", h("button", {class: "mini", onclick: () => envoyerFile().then(() => accueilMobile(corps))}, "Envoyer maintenant"),
    MOBILE.erreurEnvoi ? h("div", {class: "legende-tel neg", style: {marginTop: ".4rem"}}, "Dernier essai refusé : " + MOBILE.erreurEnvoi) : null));
  corps.appendChild(h("h2", {style: {marginTop: "1rem"}}, "Mes dernières saisies"));
  const ul = h("ul", {class: "recentes"});
  for (const x of (await historiqueMobile()).slice(0, 12)) ul.appendChild(h("li", null, h("span", null, dateCourte(x.date) + " · " + x.commercant), h("span", {class: "num"}, euros(x.montant) + (x.envoye ? " ✓" : " ⏳"))));
  if (!ul.children.length) ul.appendChild(h("li", null, h("span", {class: "discret"}, "Aucune pour l'instant.")));
  corps.append(ul, h("p", {class: "legende-tel", style: {marginTop: ".6rem"}}, "✓ déposée dans OneDrive · ⏳ en attente d'envoi, partira seule. Ce téléphone ne peut pas relire les comptes."));
  if (!DEMO && !ecranAccueilIos() && /iPhone|iPad/.test(navigator.userAgent)) corps.append(h("div", {class: "bandeau calme", style: {marginTop: "1rem"}},
    h("strong", null, "Installer sur l'écran d'accueil"), h("ol", {style: {paddingLeft: "1.2rem", margin: ".4rem 0"}},
      h("li", null, "Touchez « Copier le lien d'appairage »."), h("li", null, "Partager › « Sur l'écran d'accueil » › Ajouter."),
      h("li", null, "Ouvrez l'icône, collez le lien, puis connectez-vous une fois à Microsoft.")),
    h("button", {class: "mini", onclick: () => navigator.clipboard.writeText(lienAppairageMobile()).then(() => message("Lien copié.")).catch(e => message(e.message, true))}, "Copier le lien d'appairage")));
}
function nouvelleSaisieMobile(){ return {id: "s-" + idAleatoire(8), creeLe: Date.now(), auteur: nomAppareil() || "téléphone", tickets: [], categorie: "", sousCategorie: "", lieu: "", carte: ""}; }

/* « Photographier la suite du ticket » (21/12/2026) : ticket trop long pour une photo. Chaque photo est un morceau, lu
   à part ; les morceaux déjà lus (t.lus) sont gardés en mémoire, seul le nouveau est lu. */
function photographier(corps, saisie, suite){
  const entree = h("input", {type: "file", accept: "image/*", capture: "environment", style: {display: "none"}});
  entree.addEventListener("change", async () => {
    const f = entree.files[0]; entree.remove(); if (!f) return;
    vider(corps);
    const barre = h("span"); const info = h("p", null, suite ? "Lecture de la suite du ticket (morceau " + ((suite.lus ? suite.lus.length : 1) + 1) + ")…" : "Lecture du ticket sur le téléphone…");
    corps.append(h("img", {class: "apercu-photo", src: URL.createObjectURL(f), alt: "Ticket"}), info, h("div", {class: "progression"}, barre));
    let t;
    const prog = p => { barre.style.width = Math.round(p * 100) + "%"; };
    try {
      if (suite){
        // Premier morceau : le texte déjà lu et l'image de la première photo ; puis le nouveau morceau, lu à part
        const lus = suite.lus || [{texte: suite.texte || "", totaux: suite.confiance?.montant === "sûr" && suite.montant > 0 ? [suite.montant] : [], image: await imageMorceau(suite.fichier)}];
        lus.push(await lireMorceau(f, prog));
        t = Object.assign(await assemblerMorceaux(lus), {lus, photoLe: suite.photoLe});
      } else t = Object.assign(await lireTicket(f, prog), {fichier: f});
    }
    catch (e){
      info.textContent = "Lecture impossible (" + e.message + ") : saisissez les champs à la main.";
      t = suite || {photo: {mime: "image/jpeg", octets: new Uint8Array(await f.arrayBuffer())}, confiance: {}};
    }
    if (suite){ formulaireMobile(corps, saisie || nouvelleSaisieMobile(), t); return; }
    // Jour de la photo (fichier pris à l'appareil : aujourd'hui ; choisi dans la photothèque : sa date) : sert à contrôler la date lue
    t.photoLe = f.lastModified ? isoDe(new Date(f.lastModified)) : aujourdhui();
    formulaireMobile(corps, saisie || nouvelleSaisieMobile(), t);
  });
  document.body.appendChild(entree); entree.click();
}

/* Fournisseurs dont le nom ou un alias contient tous les mots tapés (ordre libre), les noms commençant par le premier mot d'abord. */
function rechercherFournisseurs(mots, fiches){
  const r = [];
  for (const f of fiches){
    const textes = [f.nom, ...(f.alias || [])].map(x => norm(x || "").toLowerCase());
    if (!textes.some(x => mots.every(m => x.includes(m)))) continue;
    r.push({f, debut: textes[0].split(/[^a-z0-9]+/).some(w => w.startsWith(mots[0])) ? 0 : 1});
  }
  return r.sort((a, b) => a.debut - b.debut || a.f.nom.localeCompare(b.f.nom, "fr")).slice(0, 8).map(x => x.f);
}
function commercantsExtrait(){ return (MOBILE.extrait?.commercants || []).map(c => Object.assign({}, c, {alias: c.alias || []})); }
async function formulaireMobile(corps, saisie, t){
  vider(corps); scrollTo(0, 0);
  if (!MOBILE.extrait && !DEMO) await chargerExtrait().catch(() => {});
  const ex = MOBILE.extrait;
  const fiche = t ? commercantPourTicket(t, commercantsExtrait()) : null;
  const dernier = await reglage("mobile_dernier", {});
  const montant = h("input", {type: "text", inputmode: "decimal", class: "montant", value: t?.montant ? nombre(t.montant) : ""});
  // Date lue qui s'écarte de plus de trois jours du jour de la photo : la date de la photo est retenue d'office (décision du
  // 30/11/2026 : les tickets sont photographiés au fil de l'eau et la lecture des dates se trompe souvent, « 05/02 » pour
  // « 25/11 ») ; la date lue reste proposée d'un clic, pour un vieux ticket photographié après coup.
  if (t && !t.dateLue && t.date && t.photoLe && alerteDateLue(t.date, t.photoLe)) Object.assign(t, {dateLue: t.date, date: t.photoLe});
  const date = champDate({value: t?.date || aujourdhui()});
  // Montant contredit par le détail du ticket (articles, HT + TVA) : signalé avant l'envoi, corrigé d'un toucher
  const alerteMontant = h("div", {class: "legende-tel neg", style: {margin: ".2rem 0 0"}});
  const majAlerteMontant = () => { vider(alerteMontant); const c = totalContredit(t?.texte, lireMontant(montant.value));
    if (c) alerteMontant.append("Le détail du ticket donne " + euros(c) + ". ", h("button", {type: "button", class: "lien", onclick: () => { montant.value = nombre(c); majAlerteMontant(); }}, "Mettre " + euros(c))); };
  montant.addEventListener("blur", majAlerteMontant); montant.addEventListener("change", majAlerteMontant);
  majAlerteMontant();
  const alerteDate = h("div", {class: "legende-tel neg", style: {margin: ".2rem 0 0"}});
  const majAlerteDate = () => {
    vider(alerteDate);
    if (t?.dateLue && date.value === t.photoLe){
      alerteDate.append("Date lue sur le ticket : " + dateFr(t.dateLue) + ", remplacée par celle de la photo. ", h("button", {type: "button", class: "lien", onclick: () => { date.value = t.dateLue; majAlerteDate(); }}, "Garder la date lue"));
      return;
    }
    const msg = t?.photoLe ? alerteDateLue(date.value, t.photoLe) : "";
    if (msg) alerteDate.append(msg + " ", h("button", {type: "button", class: "lien", onclick: () => { date.value = t.photoLe; majAlerteDate(); }}, "Mettre le " + dateFr(t.photoLe)));
  };
  date.addEventListener("blur", majAlerteDate); date.addEventListener("change", majAlerteDate);
  majAlerteDate();
  const cartes = ex?.cartes || [];
  const chiffres = String(t?.carte4 || "").replace(/\D/g, "");
  const carteLue = chiffres ? (cartes.find(x => (x.chiffres || []).includes(chiffres.slice(-4)))
    || cartes.find(x => { const d = String(x.carte).replace(/\D/g, ""); return d.length >= 3 && chiffres.endsWith(d); })) : null;
  // Ticket qui nomme Amex (« CARTE AMEX », « AMERICAN EXPRESS ») : la carte Amex passe avant la dernière carte utilisée
  const amexLue = /AMERICAN EXPRESS|\bAMEX\b/i.test(t?.texte || "") ? cartes.find(x => x.carte === "AMEX") : null;
  const carte = selection([...cartes.map(x => [x.carte, x.nom]), ["ESPECES", "Espèces"], ["", "Autre"]], saisie.carte || carteLue?.carte || amexLue?.carte || dernier.carte || cartes[0]?.carte || "");
  const nomPropose = fiche ? fiche.nom : t ? nomDepuisCle(cleLibelle(t.enseigne || t.raisonSociale || "")) : "";
  const cm = h("input", {type: "text", value: nomPropose, autocomplete: "off", autocorrect: "off", spellcheck: "false", placeholder: "tapez une partie du nom"});
  const liste = h("div", {class: "liste-fournisseurs"});
  const majListe = () => {
    vider(liste);
    const mots = norm(cm.value).toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 2);
    if (!mots.length) return;
    const trouves = rechercherFournisseurs(mots, commercantsExtrait());
    if (trouves.length === 1 && norm(trouves[0].nom).toLowerCase() === norm(cm.value).toLowerCase()) return;
    for (const f of trouves) liste.appendChild(h("button", {type: "button", onclick: () => { cm.value = f.nom; vider(liste); majSugg(); }},
      h("span", null, f.nom), f.categorie ? h("small", null, f.sousCategorie || f.categorie) : null));
    // En dernier recours seulement : un nouveau fournisseur, provisoire jusqu'à la validation sur le PC
    liste.appendChild(h("button", {type: "button", class: "nouveau", onclick: () => { cm.value = cm.value.trim(); vider(liste); liste.appendChild(h("div", {class: "legende-tel"}, "Nouveau fournisseur, provisoire : à confirmer sur le PC.")); }},
      h("span", null, "＋ Nouveau fournisseur : « " + cm.value.trim() + " »")));
  };
  cm.addEventListener("input", majListe);
  const nat = h("input", {type: "text", placeholder: "ce qui a été acheté, pour quoi"});
  const sugg = h("div", {class: "suggestions"});
  const majSugg = () => {
    vider(sugg);
    const f = commercantsExtrait().find(x => norm(x.nom) === norm(cm.value));
    for (const n of (f?.natures || []).slice(0, 4)) sugg.appendChild(h("button", {onclick: () => { nat.value = n; }}, n));
    if (f?.categorie && !saisie.categorieChoisie){ saisie.categorie = f.categorie; saisie.sousCategorie = f.sousCategorie; if (f.lieu) saisie.lieu = f.lieu; rendrePuces(); }
  };
  cm.addEventListener("change", majSugg);
  const puces = h("div", {class: "puces"}); const pucesLieu = h("div", {class: "puces"});
  const frequentes = (await reglage("mobile_categories", null)) || [["Alimentation", "Courses"], ["Alimentation", "Restaurants et cafés"], ["Santé", "Soins et pharmacie"], ["Maison", "Équipement, électroménager"],
    ["Habillement", "Vêtements, chaussures"], ["Soins personnels", "Beauté, parfumerie, coiffeur"], ["Famille", "Cadeaux"]];
  const lieux = ex?.lieux || ["Autres"];
  if (!saisie.lieu) saisie.lieu = dernier.lieu || "";
  const rendrePuces = () => {
    vider(puces);
    const liste2 = frequentes.slice();
    if (saisie.categorie && !liste2.some(([c, s]) => c === saisie.categorie && s === saisie.sousCategorie)) liste2.unshift([saisie.categorie, saisie.sousCategorie]);
    for (const [c, s] of liste2.slice(0, 8)) puces.appendChild(h("button", {class: c === saisie.categorie && s === saisie.sousCategorie ? "choisi" : "", onclick: () => { saisie.categorie = c; saisie.sousCategorie = s; saisie.categorieChoisie = true; rendrePuces(); }}, s.length < 22 ? s : c));
    const autre = h("select", {style: {width: "auto", minHeight: "42px"}, onchange: e => { const [c, s] = e.target.value.split("|"); if (c){ saisie.categorie = c; saisie.sousCategorie = s; saisie.categorieChoisie = true; rendrePuces(); } }},
      h("option", {value: ""}, "Autre…"), Object.entries(ex?.categories || CATEGORIES_DEFAUT).flatMap(([c, ss]) => ss.map(s => h("option", {value: c + "|" + s}, c + " › " + s))));
    puces.appendChild(autre);
    vider(pucesLieu);
    for (const l of lieux) pucesLieu.appendChild(h("button", {class: l === saisie.lieu ? "choisi" : "", onclick: () => { saisie.lieu = l; rendrePuces(); }}, l));
  };
  rendrePuces(); majSugg();
  const lu = t && (t.raisonSociale || t.type) ? h("div", {class: "legende-tel", style: {margin: ".2rem 0 0"}}, "lu sur le ticket : " + (t.raisonSociale ? "« " + t.raisonSociale + " » · " : "") + (TYPES_JUSTIF[t.type] || "")) : null;
  const ticket = () => ({montant: montant.value, date: date.value, heure: t?.heure || "", photoLe: t?.photoLe || "", commercant: cm.value.trim(), commercantCorrige: !!fiche && norm(cm.value) !== norm(fiche.nom) || (!fiche && !!cm.value),
    raisonSociale: t?.raisonSociale || "", natureExacte: nat.value.trim(), type: t?.type || "ticket", carte4: t?.carte4 || "", siret: t?.siret || "", texte: (t?.texte || "").slice(0, (t?.morceaux || []).length > 1 ? 12000 : 4000),
    morceaux: (t?.morceaux || []).length > 1 ? t.morceaux : undefined,
    photo: t?.photo ? {mime: t.photo.mime, b64: versB64(t.photo.octets)} : null});
  const valider = () => {
    const m = lireMontant(montant.value);
    if (isNaN(m) || m <= 0){ message("Montant à vérifier.", true); return false; }
    if (!cm.value.trim()){ message("Indiquez le fournisseur.", true); return false; }
    return true;
  };
  corps.append(
    !ex ? h("div", {class: "bandeau info"}, "Liste des fournisseurs et des cartes pas encore reçue du PC : saisissez le nom à la main, il sera rapproché sur le PC.") : null,
    saisie.tickets.length ? h("div", {class: "bandeau calme"}, "Paiement groupé : ticket " + (saisie.tickets.length + 1) + " (déjà : " + saisie.tickets.map(x => euros(lireMontant(x.montant))).join(" + ") + ")") : null,
    t?.photo ? h("img", {class: "apercu-photo", src: URL.createObjectURL(new Blob([t.photo.octets], {type: t.photo.mime})), alt: "Ticket", style: {maxHeight: "18vh"}}) : null,
    // Ticket trop long pour une photo : la suite se photographie avant de remplir la fiche (la lecture est refaite)
    t?.photo && (t.fichier || t.lus) ? h("div", {class: "bloc"}, h("button", {type: "button", class: "gros", onclick: () => photographier(corps, saisie, t)},
      "📷 Photographier la suite du ticket"), h("div", {class: "legende-tel"}, (t.lus ? "Ticket en " + t.lus.length + " morceaux. " : "Ticket trop long ? ")
      + "Photographiez-le du haut vers le bas, en gardant une ou deux lignes de la photo précédente ; à faire avant de remplir la fiche.")) : null,
    h("div", {class: "bloc"}, h("label", null, "Montant", t?.montant ? h("span", {class: "propose"}, "proposé") : null), montant, alerteMontant),
    h("div", {class: "bloc deux", style: {gap: ".6rem"}}, h("div", null, h("label", null, "Date", t?.date ? h("span", {class: "propose"}, "proposé") : null), date), h("div", null, h("label", null, "Payé avec"), carte)), alerteDate,
    h("div", {class: "bloc"}, h("label", null, "Fournisseur", fiche ? h("span", {class: "propose"}, "reconnu") : t ? h("span", {class: "propose"}, "proposé") : null), cm, liste, lu),
    h("div", {class: "bloc"}, h("label", null, "Nature exacte de la dépense"), nat, sugg),
    h("label", null, "Catégorie"), puces, h("label", null, "Lieu"), pucesLieu,
    h("button", {class: "primaire gros", onclick: async () => {
      if (!valider()) return;
      saisie.tickets.push(ticket()); saisie.carte = carte.value; saisie.date = saisie.tickets[0].date;
      await deposerSaisie(saisie);
      if (!DEMO) await definirReglage("mobile_dernier", {carte: carte.value, lieu: saisie.lieu});
      if (saisie.categorie && !DEMO){
        const f2 = frequentes.filter(([c, s]) => !(c === saisie.categorie && s === saisie.sousCategorie)); f2.unshift([saisie.categorie, saisie.sousCategorie]);
        await definirReglage("mobile_categories", f2.slice(0, 7));
      }
      message("Saisie enregistrée" + (navigator.onLine ? " et envoyée." : " ; elle partira au retour du réseau."));
      accueilMobile(corps);
    }}, "Envoyer"),
    h("button", {class: "gros", onclick: () => { if (!valider()) return; saisie.tickets.push(ticket()); saisie.carte = carte.value; photographier(corps, saisie); }}, "Ajouter un second ticket au même paiement"),
    h("button", {class: "gros discret", onclick: () => accueilMobile(corps)}, "Abandonner"));
}

async function deposerSaisie(saisie){
  const paquet = await chiffrerPourBoite(saisie, MOBILE.config.pub);
  if (DEMO){ await SESSION.adaptateur.ecrire("boite/" + Date.now() + "-demo.chiffre", paquet); MOBILE.historiqueDemo = [{date: saisie.date, commercant: saisie.tickets.map(x => x.commercant).join(" + "), montant: somme(saisie.tickets, x => lireMontant(x.montant) || 0), envoye: true}, ...(MOBILE.historiqueDemo || [])]; return; }
  await idbEcrire("file", "envoi:" + saisie.id, paquet);
  const hist = await historiqueMobile();
  hist.unshift({id: saisie.id, date: saisie.date, commercant: saisie.tickets.map(x => x.commercant).join(" + "), montant: somme(saisie.tickets, x => lireMontant(x.montant) || 0), envoye: false});
  await definirReglage("mobile_historique", hist.slice(0, 40));
  await envoyerFile();
}
async function envoyerFile(){
  if (MOBILE.envoiEnCours || !navigator.onLine || !adaptateurGraph.connecte()) return;
  MOBILE.envoiEnCours = true;
  try {
    const cles = (await idbCles("file")).filter(k => String(k).startsWith("envoi:"));
    const hist = await historiqueMobile();
    for (const k of cles){
      const paquet = await idbLire("file", k);
      const id = String(k).slice(6);
      const nom = "boite/" + new Date().toISOString().replace(/[:.]/g, "-") + "-" + appareil() + "-" + id + ".chiffre";
      await adaptateurGraph.ecrireNouveau(nom, paquet);
      await idbSuppr("file", k);
      const x = hist.find(y => y.id === id); if (x) x.envoye = true;
    }
    await definirReglage("mobile_historique", hist);
    MOBILE.erreurEnvoi = "";
  } catch (e){ console.warn(e); MOBILE.erreurEnvoi = (e && e.message) || String(e); }
  finally { MOBILE.envoiEnCours = false; }
}
addEventListener("online", () => { if (!$("saisie").hidden) envoyerFile().catch(() => {}); });
