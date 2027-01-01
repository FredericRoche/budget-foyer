/* ================= Lecture des tickets (OCR local, Tesseract.js) =================
   Tout se passe dans le navigateur : moteur, modèle français et image restent
   sur l'appareil. L'extraction propose ; l'utilisateur valide ou corrige. */

let MOTEUR_OCR = null;
async function chargerOcr(progression){
  if (MOTEUR_OCR) return MOTEUR_OCR;
  if (!window.Tesseract) await chargerScript("vendor/tesseract/tesseract.min.js");
  const base = new URL("vendor/tesseract/", location.href).href;
  const options = {workerPath: base + "worker.min.js", corePath: base, langPath: base, gzip: true, cacheMethod: "none",
    logger: m => { if (progression && m.status === "recognizing text") progression(m.progress); }};
  // Le moteur pèse plusieurs mégaoctets : une seconde tentative couvre une coupure réseau passagère.
  try { MOTEUR_OCR = await Tesseract.createWorker("fra", 1, options); }
  catch (e){ await attendre(800); MOTEUR_OCR = await Tesseract.createWorker("fra", 1, options); }
  return MOTEUR_OCR;
}
function chargerScript(src){
  return new Promise((ok, ko) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => ko(new Error("chargement de " + src)); document.head.appendChild(s); });
}
/* Le ticket dans la photo : plus grande zone claire et peu colorée (le papier), repérée sur une vignette.
   Rien si elle est trop petite ou couvre presque toute l'image (ticket déjà bien cadré). */
function cadrerPapier(src){
  const w = 80, h = Math.max(1, Math.round(src.height * w / src.width));
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const ctx = c.getContext("2d"); ctx.imageSmoothingQuality = "high"; ctx.drawImage(src, 0, 0, w, h);
  const p = ctx.getImageData(0, 0, w, h).data; const B = new Uint8Array(w * h);
  for (let i = 0, k = 0; k < w * h; i += 4, k++){ const g = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]; const s = Math.max(p[i], p[i + 1], p[i + 2]) - Math.min(p[i], p[i + 1], p[i + 2]); B[k] = g > 170 && s < 25 ? 1 : 0; }
  const vu = new Uint8Array(w * h); let best = null;
  for (let k = 0; k < w * h; k++){
    if (!B[k] || vu[k]) continue;
    const pile = [k]; vu[k] = 1; let n = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
    while (pile.length){
      const q = pile.pop(); n++; const x = q % w, y = (q / w) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (const r of [x + 1 < w ? q + 1 : -1, x > 0 ? q - 1 : -1, y + 1 < h ? q + w : -1, y > 0 ? q - w : -1]) if (r >= 0 && B[r] && !vu[r]){ vu[r] = 1; pile.push(r); }
    }
    if (!best || n > best.n) best = {n, x0, x1, y0, y1};
  }
  if (!best) return null;
  const part = best.n / (w * h); if (part < 0.04 || part > 0.7) return null;
  const f = src.width / w, mx = (best.x1 - best.x0 + 1) * 0.06, my = (best.y1 - best.y0 + 1) * 0.12;
  const x0 = Math.max(0, (best.x0 - mx) * f), y0 = Math.max(0, (best.y0 - my) * f);
  return {x: x0, y: y0, l: Math.min(src.width, (best.x1 + 1 + mx) * f) - x0, h: Math.min(src.height, (best.y1 + 1 + my) * f) - y0};
}
/* Copie gardée de la photo : 1 200 px au plus, niveaux de gris, JPEG 0,6 (environ 0,1 Mo au lieu de 0,5 Mo en couleur
   à 1 600 px, le 07/11/2026 ; le ticket reste lisible à l'écran). La lecture, elle, part de la photo d'origine :
   cadrée sur le ticket, agrandie si besoin, en niveaux de gris contrastés. */
/* Photo chargée dans le bon sens (constat du 30/11/2026 : une photo prise droite sur l'iPhone arrivait couchée).
   L'iPhone enregistre les pixels « en paysage » et une étiquette EXIF d'orientation ; createImageBitmap l'ignore dans
   certains navigateurs. On lit l'étiquette nous-mêmes et on redresse l'image, sauf si le navigateur l'a déjà fait
   (dimensions déjà permutées). */
function orientationExif(octets){
  const v = new DataView(octets.buffer, octets.byteOffset, octets.byteLength);
  if (v.byteLength < 4 || v.getUint16(0) !== 0xFFD8) return 1;
  let o = 2;
  while (o + 4 < v.byteLength){
    const m = v.getUint16(o), n = v.getUint16(o + 2);
    if (m === 0xFFE1 && v.getUint32(o + 4) === 0x45786966){
      const t = o + 10, le = v.getUint16(t) === 0x4949, u16 = x => v.getUint16(x, le), u32 = x => v.getUint32(x, le);
      const ifd = t + u32(t + 4), nb = u16(ifd);
      for (let i = 0; i < nb; i++){ const e = ifd + 2 + i * 12; if (e + 10 > v.byteLength) break; if (u16(e) === 0x0112) return u16(e + 8); }
      return 1;
    }
    if ((m & 0xFF00) !== 0xFF00) break;
    o += 2 + n;
  }
  return 1;
}
async function imageRedressee(blob){
  const octets = new Uint8Array(await blob.arrayBuffer());
  const ori = /jpe?g/i.test(blob.type || "image/jpeg") ? orientationExif(octets) : 1;
  let img;
  try { img = await createImageBitmap(blob, {imageOrientation: "from-image"}); } catch (e){ img = await createImageBitmap(blob); }
  // Seuls les quarts de tour (6 et 8, le cas des photos d'iPhone tenu droit ou à l'envers du côté) sont traités : on sait
  // alors si le navigateur a déjà redressé l'image, en comparant aux dimensions brutes du JPEG (marqueur SOF) ; un
  // demi-tour (3) ne se distingue pas ainsi et la lecture sur le PC essaie de toute façon plusieurs sens.
  if (ori !== 6 && ori !== 8) return img;
  const brut = dimensionsJpeg(octets);
  if (!brut || (img.width === brut.h && img.height === brut.w)) return img;
  const c = document.createElement("canvas"), x = c.getContext("2d");
  [c.width, c.height] = [img.height, img.width];
  x.translate(c.width / 2, c.height / 2);
  x.rotate(ori === 6 ? Math.PI / 2 : -Math.PI / 2);
  x.drawImage(img, -img.width / 2, -img.height / 2);
  return c;
}
function dimensionsJpeg(octets){
  const v = new DataView(octets.buffer, octets.byteOffset, octets.byteLength); let o = 2;
  while (o + 9 < v.byteLength){
    const m = v.getUint16(o);
    if (m >= 0xFFC0 && m <= 0xFFC3) return {h: v.getUint16(o + 5), w: v.getUint16(o + 7)};
    if ((m & 0xFF00) !== 0xFF00) return null;
    o += 2 + v.getUint16(o + 2);
  }
  return null;
}
/* Cadrage sur le papier, sauf pour un morceau d'un ticket long (21/12/2026). Premier constat : à la
   pliure d'un ticket, l'ombre partage le papier en deux zones claires et le cadrage ne gardait que la plus grande,
   perdant les articles du bas de la photo (essai réel : second foie gras, amandines, pommes, oranges, clémentines). */
function cadrageMorceau(img, entiere){
  // Morceau : la photo entière (second essai réel du 21/12/2026 : rognée sur les côtés seulement, elle perdait encore
  // la colonne des montants, la zone claire retenue ne couvrant pas toute la largeur d'un ticket plié ou incliné ;
  // articles sans montant ignorés, total illisible, jonction manquée). Un fond uni et sombre ne gêne pas la lecture.
  // Troisième essai réel (même jour) : la photo entière, avec son grand fond sombre, faussait l'étirement du contraste
  // (papier gris resté gris) ; libellés et montants lus en colonnes séparées, recollés en désordre. Lecture donc sur
  // la zone de papier élargie d'un dixième de la photo de chaque côté, sur toute la hauteur : les montants restent
  // entiers et le fond sombre ne pèse plus.
  if (entiere){
    const p = cadrerPapier(img), marge = img.width / 10;
    const x0 = p ? Math.max(0, p.x - marge) : 0, x1 = p ? Math.min(img.width, p.x + p.l + marge) : img.width;
    return {x: x0, y: 0, l: x1 - x0, h: img.height};
  }
  return cadrerPapier(img) || {x: 0, y: 0, l: img.width, h: img.height};
}
async function preparerImage(blob, cote, opts){
  const img = await imageRedressee(blob);
  const k = Math.min(1, (cote || 1200) / Math.max(img.width, img.height));
  const photo = document.createElement("canvas"); photo.width = Math.round(img.width * k); photo.height = Math.round(img.height * k);
  const px = photo.getContext("2d"); px.drawImage(img, 0, 0, photo.width, photo.height);
  const dp = px.getImageData(0, 0, photo.width, photo.height), q = dp.data;
  for (let i = 0; i < q.length; i += 4){ const g = 0.299 * q[i] + 0.587 * q[i + 1] + 0.114 * q[i + 2]; q[i] = q[i + 1] = q[i + 2] = g; }
  px.putImageData(dp, 0, 0);
  const couleur = await new Promise(r => photo.toBlob(r, "image/jpeg", 0.6));
  const z = cadrageMorceau(img, opts?.entiere);
  // Morceau d'un ticket long : étroit et haut, lu un peu plus grand (2 600 px au plus sur le grand côté)
  const kz = Math.min(3, Math.max(1, 1200 / z.l), (opts?.entiere ? 2600 : 2000) / Math.max(z.l, z.h));
  const c = document.createElement("canvas"); c.width = Math.round(z.l * kz); c.height = Math.round(z.h * kz);
  const ctx = c.getContext("2d"); ctx.imageSmoothingQuality = "high"; ctx.drawImage(img, z.x, z.y, z.l, z.h, 0, 0, c.width, c.height);
  const d = ctx.getImageData(0, 0, c.width, c.height); const p = d.data;
  const gris = new Float32Array(c.width * c.height);
  for (let i = 0, k = 0; i < p.length; i += 4, k++) gris[k] = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
  const canevas = v => { const x = document.createElement("canvas"); x.width = c.width; x.height = c.height; const cx = x.getContext("2d"); const e = cx.createImageData(c.width, c.height);
    for (let k = 0, i = 0; k < v.length; k++, i += 4){ e.data[i] = e.data[i + 1] = e.data[i + 2] = v[k]; e.data[i + 3] = 255; } cx.putImageData(e, 0, 0); return x; };
  const seuil = new Float32Array(gris.length); for (let k = 0; k < gris.length; k++){ const g = gris[k]; seuil[k] = g > 160 ? 255 : g < 90 ? 0 : g; }
  // Préparations de secours (banc d'essai du 07/11/2026 sur 26 photos mal lues : 7 montants justes → 14) :
  // niveaux de gris étirés sans seuil, puis seuil adaptatif (moyenne locale) qui résiste aux ombres et au papier courbé
  return {jpeg: new Uint8Array(await couleur.arrayBuffer()), lecture: canevas(seuil),
    secours: [() => canevas(etirerGris(gris)), () => canevas(seuilAdaptatif(gris, c.width, c.height))]};
}
function etirerGris(g){
  const t = Array.from(g).sort((a, b) => a - b), lo = t[Math.floor(t.length * 0.02)], hi = t[Math.floor(t.length * 0.98)];
  const r = new Float32Array(g.length); for (let k = 0; k < g.length; k++) r[k] = Math.max(0, Math.min(255, (g[k] - lo) * 255 / Math.max(1, hi - lo)));
  return r;
}
// Seuil de Bradley : un point est noir s'il est 15 % plus sombre que la moyenne de son voisinage (1/16 de la largeur)
function seuilAdaptatif(g, w, h){
  const s = Math.max(15, Math.round(w / 16)) | 1, m = s >> 1, I = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++){ let ligne = 0; for (let x = 0; x < w; x++){ ligne += g[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + ligne; } }
  const r = new Float32Array(g.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++){
    const x0 = Math.max(0, x - m), x1 = Math.min(w - 1, x + m), y0 = Math.max(0, y - m), y1 = Math.min(h - 1, y + m);
    const n = (x1 - x0 + 1) * (y1 - y0 + 1), somme = I[(y1 + 1) * (w + 1) + x1 + 1] - I[y0 * (w + 1) + x1 + 1] - I[(y1 + 1) * (w + 1) + x0] + I[y0 * (w + 1) + x0];
    r[y * w + x] = g[y * w + x] * n < somme * 0.85 ? 0 : 255;
  }
  return r;
}
/* Lecture en trois passes au plus : la préparation habituelle ; si le montant n'est pas sûr, les niveaux de gris ; puis le
   seuil adaptatif lu comme un seul bloc de texte. La première lecture au montant sûr l'emporte ; sinon, la plus cohérente.
   Ticket scanné (opts.toutesPasses, 21/12/2026) : les trois passes sont toujours lues et la plus cohérente est gardée.
   Un scan pose souvent le ticket en deux morceaux côte à côte : selon le moteur, la ligne « Payé par : » y était suivie
   d'un article de l'autre colonne (6,20 €), pris pour le total et déclaré sûr. */
async function lireTicket(blob, progression, opts){
  const {jpeg, lecture, secours} = await preparerImage(blob);
  const moteur = await chargerOcr(progression);
  const passes = [[() => lecture, "3"], [secours[0], "3"], [secours[1], "6"]];
  let meilleur = null;
  try {
    for (const [i, [image, mode]] of passes.entries()){
      if (i) await moteur.setParameters({tessedit_pageseg_mode: mode});
      const r = await moteur.recognize(image());
      const t = Object.assign(extraireTicket(r.data.text || ""), {passe: i + 1});
      if (t.confiance.montant === "sûr" && !opts?.toutesPasses) return Object.assign(t, {photo: {mime: "image/jpeg", octets: jpeg}});
      t.score = scoreLecture(t);
      if (!meilleur || t.score > meilleur.score) meilleur = t;
    }
  } finally { await moteur.setParameters({tessedit_pageseg_mode: "3"}).catch(() => {}); }
  delete meilleur.score;
  return Object.assign(meilleur, {photo: {mime: "image/jpeg", octets: jpeg}});
}
/* Cohérence d'une lecture : total sûr, date et fournisseur sûrs, et surtout des articles dont la somme approche le
   total lu sans le dépasser. Un montant d'article pris pour le total est démenti par les articles lus, dont la somme
   le dépasse de loin : la lecture est écartée, même « sûre ». */
function scoreLecture(t){
  let s = (t.confiance?.montant === "sûr" ? 3 : 0) + (t.confiance?.date === "sûr" ? 2 : 0) + (t.confiance?.commercant === "sûr" ? 1 : 0);
  if (t.montant > 0 && typeof lignesArticles === "function"){
    const art = lignesArticles(t.texte || "", t.montant), som = art.reduce((x, a) => x + a.montant, 0);
    if (art.length >= 3 && som <= t.montant + 0.05) s += 2 + 4 * Math.min(1, som / t.montant);
    else if (art.length >= 3 && som > t.montant * 1.5 + 1) s -= 8;
  }
  return s;
}

/* ---------- Extraction (pure, testable) ---------- */
// Montants avec centimes (48,60 ; 1 234,56), ou entiers suivis de « € » comme sur les factures (1070 € ; 4 272 €)
const RE_MONTANT = /(\d{1,3}(?:[ .\u00a0\u202f]\d{3})*|\d+)[,.](\d{2})(?!\d)/g;
const RE_MONTANT_ENTIER = /(?<![\d,.])(\d{1,3}(?:[ .\u00a0\u202f]\d{3})+|\d+)\s?(?:€|EUR\b|euros?\b)/gi;
function montantsDe(ligne){
  const r = []; for (const m of ligne.matchAll(RE_MONTANT)) r.push(parseFloat(m[1].replace(/[ .\u00a0\u202f]/g, "") + "." + m[2]));
  if (!r.length) for (const m of ligne.matchAll(RE_MONTANT_ENTIER)) r.push(parseFloat(m[1].replace(/[ .\u00a0\u202f]/g, "")));
  return r;
}
/* Montant lu avec des lettres pour des chiffres (« Z0.40 », « 1O,5O ») : dans un groupe « x,yy » qui porte au moins
   un chiffre, O/Q → 0, Z → 2, S → 5, I/l/| → 1, B → 8. Le reste de la ligne n'est pas touché. */
function reparerMontantsOcr(l){
  const carte = {O: "0", o: "0", Q: "0", Z: "2", z: "2", S: "5", s: "5", I: "1", l: "1", "|": "1", B: "8"};
  return String(l).replace(/(^|[\s:=\-])([0-9OoQZzSsIl|B]{1,6})([,.])([0-9OoQZzSsIl|B]{2})(?!\d)/g,
    (t, avant, e, sep, c) => /\d/.test(e + c) && /\d/.test(e.slice(-1) + c) ? avant + e.replace(/[^\d]/g, x => carte[x] || x) + sep + c.replace(/[^\d]/g, x => carte[x] || x) : t);
}
/* Date à points (« au 20.11.2026 », ou « 11.12/15:14 » sur une facturette) : son début se lisait comme un montant
   (22/12/2026). Effacée de la ligne avant toute recherche de montant ; jour et mois plausibles exigés. */
const sansDates = l => String(l).replace(/(?<![\d,.])(\d{1,2})\.(\d{2})(?=\/\d{1,2}[:h]\d{2})/g, (t, j, m) => +j >= 1 && +j <= 31 && +m >= 1 && +m <= 12 ? " " : t)
 .replace(/(?<![\d,.])(\d{1,2})\. ?(\d{1,2})\. ?(?:20\d{2}|\d{2})(?![\d,]|\.\d)/g, (t, j, m) => +j >= 1 && +j <= 31 && +m >= 1 && +m <= 12 ? " " : t);
function extraireTicket(texte){
  const lignes = texte.split(/\r?\n/).map(l => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const N = lignes.map(l => norm(l).toUpperCase());
  const res = {texte, montant: null, date: null, heure: "", raisonSociale: "", enseigne: "", type: "ticket", carte4: "", siret: "", numero: "", confiance: {}};

  /* Type */
  const facturette = N.some(l => /TICKET CLIENT|A CONSERVER|NO AUTO|N° AUTO|AUTOR|SANS CONTACT|CONTACTLESS|DEBIT|CARTE BANCAIRE|VISA|MASTERCARD|CB EMV|AID A0/.test(l))
    && N.length < 40 && !N.some(l => /TVA \d|QTE|QUANTITE/.test(l));
  const facture = N.some(l => /^FACTURE|FACTURE N|N° DE FACTURE|DATE DE FACTURE|ECHEANCE|CONDITIONS DE PAIEMENT/.test(l));
  const noteFrais = N.some(l => /NOTE DE FRAIS|NOTES DE FRAIS|NOTE DE DEPENSES|EXPENSE REPORT|EXPENSE CLAIM|^NDF ?# ?\d/.test(l));
  // Devis : titre de devis et aucun en-tête de facture (ses « conditions de paiement » ne font pas une facture)
  const devis = N.some(l => /^DEVIS\b|\bDEVIS (N|NO|N°|CONTRAT|ESTIMATIF|DESCRIPTIF)\b|\bN.{0,2} DEVIS\b|NUMERO DE DEVIS|REF\.? DEVIS|OBJET DU DEVIS|^PROPOSITION (COMMERCIALE|DE PRIX|TARIFAIRE)/.test(l) || l.replace(/\s+/g, "") === "DEVIS")
    // En-tête de facture : titre seul (« Facture », « Facture d'acompte », « Facture n° … ») ; les conditions générales d'un devis parlent aussi de facture
    && !N.some(l => /^FACTURE( D.ACOMPTE| DE SOLDE)?\s*$|^FACTURE( D.ACOMPTE| DE SOLDE)? N\S{0,2}\s*:?\s*[A-Z0-9]|^FACTURE D.ACOMPTE|^N\S{0,2} DE FACTURE|^DATE DE FACTURE/.test(l));
  res.type = noteFrais ? "notefrais" : devis ? "engagement" : facture ? "facture" : facturette ? "facturette" : "ticket";

  /* Montant. Mesuré le 07/11/2026 sur 67 pièces réelles : les erreurs venaient de « 20,60 EUR » délaissé pour
     un montant d'article, de « Total: 104 44 » (virgule non lue), de « Total Avantages » ou « Total TTC (tva incl.) »
     mal triés, de « Z0.40 » (2 lu Z). Ordre : facturette (montant suivi de « EUR ») ; ligne de total ; total HT + TVA
     s'il contredit le total lu ; sinon le plus grand montant (à vérifier). */
  const L = lignes.map(l => reparerMontantsOcr(sansDates(l)));
  const motsTotal = /(TOTAL TTC|NET A PAYER|A PAYER|TOTAL|MONTANT( TTC)?|SOMME|TTC|PAYE|CB |NOTRE PRIX)/;
  // Hors total : sous-totaux, remises, lignes de TVA ou HT seules (« HT soit … TTC » reste un total), options et acomptes d'un devis
  const horsTotal = l => /SOUS.?TOTAL|RENDU|REMISE|ECONOMIE|AVANTAGE|FIDELITE|POINTS|ELIGIBLE|PREVOIR|EN SUS|EN OPTION|\bOPTIONS?\b|PAR MOIS|SUPPLEMENT|ACOMPTE|ARRHES/.test(l)
    || (/TVA|T\.V\.A|\bHT\b/.test(l) && !/TVA INCL/.test(l) && !/\bHT\b.*\bTTC\b/.test(l));
  // Montant d'une ligne de total : avec centimes, ou « 104 44 » (virgule perdue) en fin de ligne
  const montantsTotal = s => { const m = montantsDe(s); if (m.length) return m; const x = s.match(/(\d{1,5}) (\d{2})\s*[€E]?\s*$/); return x ? [+(x[1] + "." + x[2])] : []; };
  // Avoir ou remise (« -13,90 € ») : jamais le total, tant qu'un montant positif convient (22/12/2026 : sur une facture mobile,
  // « Les montants sont calculés… » suivi d'une régularisation négative donnait cette régularisation pour total)
  const P = L.map(l => l.replace(/(^|\s)[-−–]\d{1,3}(?:[ .\u00a0\u202f]?\d{3})*[,.]\d{2}(?!\d)/g, " "));
  let candidat = null;
  // Facturette : le montant payé suit « MONTANT » (même ligne ou les deux suivantes), imprimé « 12,10 EUR ». Seulement
  // là : un ticket de caisse imprime aussi « 1,48 EUR » sur chaque article (pris pour le total le 07/11/2026).
  const iMontant = N.findIndex(l => /M?ONTANT/.test(l) && !/ELIGIBLE/.test(l));
  if (iMontant >= 0) for (const [k, l] of L.slice(iMontant, iMontant + 3).entries()){
    if (/TVA|\bHT\b/.test(N[iMontant + k])) continue;
    const m = l.match(/(\d{1,5})[,.](\d{2})\s*EUR\b/i); if (m){ candidat = +(m[1] + "." + m[2]); break; }
  }
  // « Le montant de 65,00 € sera prélevé le… » : ce qui sera débité, après déduction des acomptes ; il l'emporte sur le total facturé
  const preleve = candidat === null && P.map(l => norm(l).match(/montant de (\d{1,3}(?:[ .\u00a0\u202f]?\d{3})*[,.]\d{2}) ?(?:€|eur|euros)? ?sera (?:preleve|debite)/i)).find(Boolean);
  if (preleve) candidat = montantsDe(preleve[1])[0] ?? null;
  for (const T of [P, L]) if (candidat === null) N.forEach((l, i) => {
    if (!motsTotal.test(l) || horsTotal(l)) return;
    const m = montantsTotal(T[i]).concat(i + 1 < T.length && !montantsTotal(L[i]).length ? montantsDe(T[i + 1]) : []);
    if (m.length){ const v = Math.max(...m); if (candidat === null || /TOTAL TTC|NET A PAYER|A PAYER/.test(l) || v > candidat) candidat = v; }
  });
  // Total HT + TVA : si la somme figure ailleurs sur la pièce et contredit le total lu, elle l'emporte (36,60 lu pour 36,00)
  const ht = N.findIndex(l => /TOTAL HT|MONTANT HT/.test(l)), tva = N.findIndex(l => /TOTAL TVA|MONTANT TVA/.test(l));
  if (ht >= 0 && tva >= 0 && !preleve){
    const [a] = montantsDe(L[ht]), [b] = montantsDe(L[tva]);
    if (a > 0 && b >= 0){
      const s = Math.round((a + b) * 100) / 100;
      if (candidat !== null && versCentimes(s) !== versCentimes(candidat) && L.some(l => montantsDe(l).some(v => versCentimes(v) === versCentimes(s)))) candidat = s;
    }
  }
  if (candidat !== null && candidat >= 100000) candidat = null;
  if (candidat !== null){ res.montant = candidat; res.confiance.montant = "sûr"; }
  else {
    // Sans ligne de total lisible (07/11/2026 : moitié haute du ticket perdue à la lecture, « 1112.12 » de « Ver 1.1.12.1 » retenu) :
    // le montant en EUR ou € qui revient le plus souvent (le total est imprimé plusieurs fois), sinon le plus grand montant,
    // hors numéros de téléphone et de version
    const bruit = i => /\bT[EÉ]L\b|\bVER\b|SIRET|SIREN/.test(N[i]);
    const eur = L.flatMap((l, i) => bruit(i) ? [] : [...l.matchAll(/(\d{1,5})[,.](\d{2})\s*(?:EUR|€)/gi)].map(m => +(m[1] + "." + m[2]))).filter(v => v > 0 && v < 100000);
    if (eur.length){
      const n = new Map(); for (const v of eur) n.set(v, (n.get(v) || 0) + 1);
      res.montant = [...n].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0]; res.confiance.montant = "à vérifier";
    } else {
      const tous = L.flatMap((l, i) => bruit(i) ? [] : montantsDe(l)).filter(v => v < 100000);
      if (tous.length){ res.montant = Math.max(...tous); res.confiance.montant = "à vérifier"; }
    }
  }

  /* Date et heure
     Constats sur les tickets réels (analyse du 04/12/2026, 194 pièces : 50 dates non lues, 14 fausses) :
     - l'année est souvent mal lue alors que le jour et le mois sont justes (« 28-11-2076 », « 03/11/2006 »,
       « 19/11/76 ») : la date, hors de la fenêtre plausible, était jetée. Elle est reprise avec l'année plausible
       la plus proche, en second choix (jamais devant une date lue entière) ;
     - l'année « espacée » des PDF (« 202 6 ») avalait l'heure qui suit une année à deux chiffres
       (« 05/11/26 11:01 » lu en 2611) : elle doit désormais commencer par 20 ;
     - les dates de validité (« points à utiliser avant le … », « expiration ») ne sont prises qu'à défaut d'autre ;
     - formats ajoutés : ISO (« 2026-11-27 14:12:46 »), séparateur perdu (« 01 12-2026 », « 1711/2086 »),
       année tronquée (« LE 28/11/2 ») traitée comme une date sans année. Une date d'échéance reste une date
       ordinaire (« Avis d'échéance du … » est la date de la pièce). */
  const auj = aujourdhui();
  const plausible = d => d <= ajouterJours(auj, 1) && d >= ajouterJours(auj, -400);
  // Année mal lue : même jour et même mois, dans l'année plausible la plus proche
  const anneeProche = d => {
    let c = auj.slice(0, 4) + d.slice(4);
    if (c > ajouterJours(auj, 1)) c = (+auj.slice(0, 4) - 1) + d.slice(4);
    return lireDate(c.slice(8, 10) + "/" + c.slice(5, 7) + "/" + c.slice(0, 4)) === c && plausible(c) ? c : null;
  };
  const dates = [], datesHeure = [], secondaires = [], corrigees = [], corrigeesHeure = [];
  for (const l of lignes){
    const n0 = dates.length, c0 = corrigees.length;
    const validite = /AVANT LE|EXPIR|VALABLE|JUSQU|A UTILISER|VALIDITE/.test(norm(l).toUpperCase());
    const trouvees = [];
    // (les PDF découpent parfois la date : « 12 / 10 /202 6 »)
    for (const m of l.matchAll(/\b(\d{1,2}) ?[\/.\-] ?(\d{1,2}) ?[\/.\-] ?(2 ?0 ?\d ?\d|\d{2})(?!\d)/g)){ const d = lireDate(m[0].replace(/ /g, "")); if (d) trouvees.push(d); }
    for (const m of l.matchAll(/\b(20\d{2})-(\d{2})-(\d{2})\b/g)){ const d = lireDate(m[3] + "/" + m[2] + "/" + m[1]); if (d) trouvees.push(d); }
    if (!trouvees.length) for (const m of l.matchAll(/(?<![\d\/.,\-] ?)\b(\d{1,2}) (\d{1,2}) ?[\/.\-] ?(20\d{2})\b|\b(\d{2})(\d{2})\/(20\d{2})\b/g)){
      const d = lireDate((m[1] || m[4]) + "/" + (m[2] || m[5]) + "/" + (m[3] || m[6])); if (d) trouvees.push(d);
    }
    for (const m of norm(l).matchAll(/\b(\d{1,2}) (janv|fevr|mars|avr|mai|juin|juil|aout|sept|oct|nov|dec)[a-z]*\.? (\d{4})\b/g)){
      const mois = ["janv", "fevr", "mars", "avr", "mai", "juin", "juil", "aout", "sept", "oct", "nov", "dec"].indexOf(m[2]) + 1;
      trouvees.push(`${m[3]}-${pad2(mois)}-${pad2(m[1])}`);
    }
    for (const d of trouvees){
      if (validite) secondaires.push(d);
      else if (plausible(d)) dates.push(d);
      else if (anneeProche(d)) corrigees.push(anneeProche(d));
    }
    const h = l.match(/\b([01]?\d|2[0-3])[:hH]([0-5]\d)(?:[:]([0-5]\d))?\b/); if (h && !res.heure) res.heure = pad2(h[1]) + ":" + h[2];
    // Date imprimée avec l'heure (« 18:00:16 7/11/2026 ») : c'est celle de l'achat ; elle passe avant toute autre suite de chiffres
    if (h && dates.length > n0){ datesHeure.push(...dates.slice(n0)); res.heure = pad2(h[1]) + ":" + h[2]; }
    if (h && corrigees.length > c0) corrigeesHeure.push(...corrigees.slice(c0));
  }
  // Date émiettée par le PDF (« 10 3 11 / 1 1 /202 6 ») : relue sur la ligne sans espaces, année en quatre chiffres
  if (!dates.length && !corrigees.length) for (const l of lignes){
    // Jour d'un seul chiffre (« 10 3 4 / 1 2 /202 6 ») : une fois les espaces ôtés, le dernier chiffre du numéro s'y colle
    // (« 34/12/2026 ») ; la date impossible au calendrier (« 31/11 ») ou à venir est relue sur un chiffre. Reste ambigu :
    // « 31/12 » passé, pour un 1er ; seul un texte enregistré avant joindreMorceaux (08, 01/01/2027) peut encore y venir.
    for (const m of l.replace(/\s+/g, "").matchAll(/(\d{1,2})\/(\d{1,2})\/(20\d{2})(?!\d)/g)){
      const d = [m[0], m[1].length === 2 ? m[0].slice(1) : ""].map(x => lireDate(x)).find(x => x && plausible(x) && x <= finDeMois(x.slice(0, 8) + "01"));
      if (d) dates.push(d);
    }
  }
  // Date sans année (« LE 17/10 »), ou année tronquée (« LE 28/11/2 ») : propre aux tickets et facturettes ; une facture porte toujours son année
  // Seulement avec une barre oblique, sur une ligne qui a l'air d'une date (« LE », « DATE », une heure, sur elle ou la suivante) : les prix
  // (« 3.05 € », « 1.05 € ») et les débris de lecture (« 8/9 », « 2/8B… ») donnaient des dates fausses (analyse du 04/12/2026)
  if (!dates.length && !corrigees.length && !["facture", "engagement"].includes(res.type)) for (const [k, l] of lignes.entries()){
    if (![l, lignes[k + 1] || ""].some(x => /\bLE\b|DATE|\b([01]?\d|2[0-3])[:hH][0-5]\d\b/i.test(x))) continue;
    const m = l.match(/(?<![\d\/.])(\d{1,2}) ?\/ ?(\d{1,2})(?![\d\/.]| ?[\/.] ?\d)/) || l.match(/(?<![\d\/.])(\d{1,2})\/(\d{1,2})\/\d?(?![\d\/.])/);
    if (!m || +m[1] < 1 || +m[1] > 31 || +m[2] < 1 || +m[2] > 12) continue;
    let d = auj.slice(0, 4) + "-" + pad2(+m[2]) + "-" + pad2(+m[1]);
    if (d > ajouterJours(auj, 1)) d = (+auj.slice(0, 4) - 1) + "-" + pad2(+m[2]) + "-" + pad2(+m[1]);
    if (lireDate(d.slice(8, 10) + "/" + d.slice(5, 7) + "/" + d.slice(0, 4))){ dates.push(d); break; }
  }
  const choix = [...datesHeure, ...dates, ...corrigeesHeure, ...corrigees, ...secondaires.filter(plausible)];
  if (choix.length){ res.date = choix[0]; res.confiance.date = datesHeure.length || dates.length ? "sûr" : "à vérifier"; }

  /* Numéro de facture : « Facture n° X », « N°D26-011 », ou le n° posé sur la ligne suivante (les dates en sont retirées) */
  res.numero = numeroFacture(lignes, res.date);

  /* Carte (4 derniers chiffres), SIRET, TVA */
  for (const l of N){
    const c = l.match(/(?:X{4,}|\*{4,}|#{4,}|[X*#]{2,}\s?[X*#]{2,})[ X*#]*?(\d{4})\b/) || l.match(/CARTE\D{0,12}(\d{4})\s*$/);
    if (c && !res.carte4) res.carte4 = c[1];
    const s = l.match(/SIRET\D{0,6}(\d{3} ?\d{3} ?\d{3} ?\d{5})/) || l.match(/\b(\d{3} \d{3} \d{3} \d{5})\b/);
    if (s && !res.siret) res.siret = s[1].replace(/\s/g, "");
  }
  /* Raison sociale et enseigne : premières lignes significatives */
  const ignorer = /ARTICLES?\b|VENDUS|=|BIENVENUE|MERCI|TICKET|CAISSE|\bTEL\b|WWW|HTTP|@|^\d|SIRET|TVA|FACTURE|DUPLICATA|CLIENT|CONSERVER|CARTE BANCAIRE|SANS CONTACT|VENDEUR|VOUS A SERVI|SERVI PAR|CAISSIER|CAISSIERE|HOTESSE|OPERATEUR|^DEBIT|^MONTANT|^CB\b|VISA|MASTERCARD|^X{4}|^(MR|MME|MLLE|M\.|MM\.|MONSIEUR|MADAME|M ET MME|M\. ET MME)\b/;
  // Titre du document ou simple qualité de l'émetteur : ni l'un ni l'autre ne nomme une entreprise (le 30/11/2026, un
  // relevé de charges de copropriété était lu « RELEVES INDIVIDUELS PAR REPARTITION », puis « Administrateur de Biens »)
  const titreDocument = /^(RELEVES?|AVIS D.ECHEANCE|AVIS DE (REGULARISATION|PAIEMENT|PRELEVEMENT|SITUATION)|QUITTANCE|DECOMPTE|APPEL DE (FONDS|CHARGES|COTISATIONS?)|REGULARISATION|ECHEANCIER|BORDEREAU|RECAPITULATIF|ETAT DES)\b|\bPAR REPARTITION\b|^(ADMINISTRATEURS? DE BIENS|SYNDIC( DE COPROPRIETE)?|GESTION LOCATIVE|AGENT IMMOBILIER)$/;
  const nomPossible = i => /[A-Za-z]{3}/.test(lignes[i]) && !ignorer.test(N[i]) && !titreDocument.test(N[i]) && !estBanqueTerminal(lignes[i]) && nomPlausible(lignes[i]) && !/TOTAL|NET A PAYER|^DATE|^N° ?[A-Z0-9]|^DEVIS|^OBJET/.test(N[i]) && !montantsDe(lignes[i]).length && lignes[i].length <= 40;
  const tete = lignes.slice(0, 8).filter((l, i) => nomPossible(i));
  /* Facturette CB : le commerçant suit la ligne « LE jj/mm/aa A hh:mm » ; ce qui précède (banque, AID, broderie
     de la nappe lue avec le ticket) est écarté. À défaut de cette ligne, une ligne en capitales est préférée. */
  let nomFacturette = "";
  if (res.type === "facturette"){
    const iLe = N.findIndex(l => /^LE \d{1,2} ?[\/.] ?\d{1,2}/.test(l));
    if (iLe >= 0) for (let i = iLe + 1; i < Math.min(lignes.length, iLe + 4) && !nomFacturette; i++) if (nomPossible(i)) nomFacturette = lignes[i];
    const capitales = l => { const x = (l.match(/[A-Za-z]/g) || []); return x.length && x.filter(ch => ch === ch.toUpperCase()).length / x.length >= 0.8; };
    if (!nomFacturette) nomFacturette = tete.find(capitales) || "";
  }
  // Raison sociale : première ligne portant une forme juridique qui dit aussi un nom ; « SASU au capital de… »
  // seule (le nom est dans le logo) n'en est pas une, et laisse la place à l'enseigne (Indigo, 26/11/2026)
  const sansCapital = l => l.replace(/\s+(CAPITAL|AU CAPITAL|RCS).*$/i, "").replace(/[\s,;.\-–]+$/, "").trim();
  const forme = lignes.filter(l => l.length <= 80 && (/\b(SARL|SAS|SASU|EURL|SNC|SCP|SELARL)\b/i.test(l) || /\bSA\b/.test(l)))
    .map(sansCapital).find(l => l && !formeJuridiqueSeule(cleLibelle(l))) || "";
  // À défaut de nom en tête, le site de l'émetteur (« www.nom-de-l-emetteur.com » → « Nom De L Emetteur »), à vérifier
  const site = N.map(l => l.match(/\bWWW\.([A-Z0-9][A-Z0-9-]{2,})\.[A-Z]{2,}/)).find(Boolean);
  const nomSite = site ? site[1].toLowerCase().split("-").filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join(" ") : "";
  res.enseigne = nomFacturette || tete[0] || nomSite;
  res.raisonSociale = forme || res.enseigne;
  res.confiance.commercant = forme ? "lu" : "à vérifier";
  return res;
}
const RE_DATE_LIGNE = /\b\d{1,2} ?[\/.\-] ?\d{1,2} ?[\/.\-] ?(?:\d ?\d ?\d ?\d|\d{2})(?!\d)/g;
function numeroFacture(lignes, date){
  // Annotation ajoutée sur le PDF (« Payée le 17/12 Vir ») : elle s'intercalait entre l'en-tête « n° » et le numéro posé
  // dessous, et un numéro d'assurance du pied de page était pris à la place (01/01/2027)
  lignes = lignes.filter(l => { const t = norm(l).toUpperCase(); return !/^\s*(PAYEE?|REGLEE?|ACQUITTEE?)\b/.test(t) || /FACTURE|N°|NUMERO/.test(t); });
  // Date de la pièce collée au numéro par le PDF (« 26 – 11 – 103 11/11/2026 ») : retirée de la fin de la clé
  const d = date ? [date.slice(8, 10), date.slice(5, 7), date.slice(0, 4)] : null;
  const finsDate = d ? [d[0] + d[1] + d[2], d[0] + d[1] + d[2].slice(2), (+d[0]) + d[1] + d[2], (+d[0]) + "" + (+d[1]) + d[2]] : [];
  const sansDate = c => { for (const f of finsDate) if (c.length > f.length + 2 && c.endsWith(f)) return c.slice(0, -f.length); return c; };
  const propre = s => s.replace(RE_DATE_LIGNE, " ").replace(/\b(DATE|DU|LE|FACTURE|N°|NO|NUMERO|DE|:)\b/gi, " ").trim();
  for (let i = 0; i < lignes.length; i++){
    const l = norm(lignes[i]).toUpperCase();
    // Numéros de l'émetteur ou du client (« N° de société », TVA, SIRET, RCS, compte client, commande) : identiques
    // sur toutes ses pièces, ils ne sont pas un numéro de facture (trois factures d'un hébergeur prises pour une, 26/11/2026)
    if (!/FACTURE|INVOICE/.test(l) && /\b(TVA|SOCIETE|SIRET|SIREN|RCS|APE|NAF|EORI|IBAN|BIC|TEL|CLIENT|COMMANDE|ADHERENT|CONTRAT)\b/.test(l)) continue;
    // « Facture » seul sur sa ligne, le numéro sur la suivante
    if (/^\s*(FACTURE|INVOICE)\s*:?\s*$/.test(l) && i + 1 < lignes.length){
      const c = sansDate(cleNumero(propre(norm(lignes[i + 1]).toUpperCase())));
      if (c.length >= 3 && /\d/.test(c)) return c;
    }
    const m = l.match(/(?:FACTURE|INVOICE)?\s*(?:N°|NO\b|NUMERO|N\s?O\b)\s*:?\s*([A-Z]{0,4}[\s\-]?\d[\w\s\-–\/.]{1,20})/) || (/FACTURE/.test(l) && l.match(/FACTURE\s*:?\s*([A-Z]{0,4}\d[\w\-–\/.]{2,20})/));
    let brut = m ? propre(m[1]) : "";
    if (!/\d/.test(brut) && /(?:^|\s)(N°|NO|NUMERO)(\s|$)/.test(l) && i + 1 < lignes.length) brut = propre(norm(lignes[i + 1]).toUpperCase());
    const cle = sansDate(cleNumero(brut));
    if (cle.length >= 3 && /\d/.test(cle)) return cle;
  }
  return "";
}
// Clé de comparaison : lettres et chiffres seuls (« 26 – 07 – 102 » = « 2607102 »)
const cleNumero = s => norm(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);

/* Fournisseur connu nommé dans le texte de la pièce : tous les mots (4 lettres et plus, deux au moins) de son nom
   y figurent. Les fiches de la famille, des virements internes et des revenus sont écartées. */
const MOTS_GENERIQUES = new Set(["sarl", "sas", "sasu", "eurl", "cedex", "france", "societe", "chez", "prlv", "sepa", "virement", "carte", "facture", "architecte"]);
const motsNom = s => [...new Set(norm(s || "").toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 4 && !MOTS_GENERIQUES.has(w)))];
/* Mots de lieu et d'adresse : ils figurent aussi dans l'adresse du client (la vôtre) imprimée sur la facture ; seuls,
   ils ne prouvent rien (le 04/11, un alias fait de lieux avait fait prendre des factures d'hébergeur pour la charcuterie). */
const MOTS_LIEUX = new Set(["paris", "lyon", "valence", "saint", "sainte", "germain", "boulevard", "avenue", "place", "route",
  "chemin", "quai", "allee", "impasse", "centre", "ville", "gare", "marche"]);
/* Lecture tolérante (mesurée le 07/11/2026 : « LA SAVOURFINE », « BOUCHERITE JLM », « SOUCHERTE PARISIENNE ») :
   un mot de 5 lettres et plus est retrouvé à une lettre près (deux à partir de 8 lettres) ; les mots courts
   (« JLM », « BHV ») doivent être exacts. */
const MOTS_OUTILS_NOM = new Set(["les", "des", "une", "sur", "par", "aux", "rue", "pour", "avec", "the", "and", "ste", "cie", "dit"]);
const motsFiche = s => [...new Set(norm(s || "").toLowerCase().replace(/['’]/g, " ").split(/[^a-z0-9]+/)
  .filter(w => w.length >= 3 && !/^\d+$/.test(w) && !MOTS_OUTILS_NOM.has(w) && !MOTS_GENERIQUES.has(w)))];
// Noms de métier : jamais distinctifs seuls, même portés par une seule fiche (« BOUCHERIE » ne désigne pas une boucherie précise)
const METIERS = new Set(["boucherie", "boulangerie", "patisserie", "pharmacie", "fromagerie", "poissonnerie", "epicerie", "primeurs",
  "librairie", "pressing", "garage", "station", "restaurant", "brasserie", "traiteur", "charcuterie", "caviste", "superette",
  "supermarche", "magasin", "bijouterie", "fleuriste", "opticien", "tabac", "presse", "parfumerie", "quincaillerie", "droguerie",
  "pizzeria", "boutique", "marche", "cordonnerie", "coiffure", "coiffeur", "cafe", "hotel", "bazar"]);
function distanceAuPlus(a, b, max){
  if (Math.abs(a.length - b.length) > max) return false;
  let prec = Array.from({length: b.length + 1}, (_, j) => j);
  for (let i = 1; i <= a.length; i++){
    const cur = [i]; let mini = i;
    for (let j = 1; j <= b.length; j++){ cur[j] = Math.min(prec[j] + 1, cur[j - 1] + 1, prec[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (cur[j] < mini) mini = cur[j]; }
    if (mini > max) return false;
    prec = cur;
  }
  return prec[b.length] <= max;
}
function commercantDansTexte(texte, fiches){
  const brut = norm(texte || "").toLowerCase().replace(/['’]/g, " ").split(/[^a-z0-9]+/).filter(w => w.length >= 3);
  const exacts = new Set(brut), longs = [...exacts].filter(w => w.length >= 4);
  const memo = new Map();
  const present = w => {
    if (memo.has(w)) return memo.get(w);
    const r = exacts.has(w) || (w.length >= 5 && longs.some(t => distanceAuPlus(w, t, w.length >= 8 ? 2 : 1)));
    memo.set(w, r); return r;
  };
  const presentUn = w => exacts.has(w) || longs.some(t => distanceAuPlus(w, t, 1));
  // Ni famille, ni virements, ni crédit, banque ou impôts : ces fiches ne délivrent pas de ticket (« Echeance Pret… » proposé le 07/11/2026)
  const retenues = fiches.filter(f => !["Famille", "Transfert", "Revenus", "Patrimoine", "Épargne", "Crédit", "Crédits", "Emprunts", "Banque", "Impôts"].includes(f.categorie));
  // Mot distinctif : propre à une seule fiche, 6 lettres et plus, pas un lieu ; il suffit seul à désigner la fiche
  const freq = new Map();
  for (const f of retenues) for (const w of new Set([f.nom, ...(f.alias || [])].flatMap(motsFiche))) freq.set(w, (freq.get(w) || 0) + 1);
  let meilleur = null, score = 0, egalite = false;
  for (const f of retenues){
    let s = 0;
    for (const nom of [f.nom, ...(f.alias || [])]){
      const m = motsFiche(nom), utiles = m.filter(w => !MOTS_LIEUX.has(w));
      if (m.length >= 2 && utiles.length && m.every(present)) s = Math.max(s, somme(utiles, w => w.length) + 1);
      // Seul, un mot n'est admis à une lettre près qu'à partir de 7 lettres (« TENANT » lu ne désigne pas « Tenart »)
      // (et jamais à deux lettres près : « ECHANGE » lu avait désigné « Echeance »)
      for (const w of utiles) if (w.length >= 6 && freq.get(w) === 1 && !METIERS.has(w) && (w.length >= 7 ? presentUn(w) : exacts.has(w))) s = Math.max(s, w.length);
    }
    if (!s) continue;
    if (s > score){ meilleur = f; score = s; egalite = false; } else if (s === score && meilleur !== f) egalite = true;
  }
  return egalite ? null : meilleur;
}
/* Alias et nom lu : égaux, ou l'un commence l'autre, les deux d'au moins 6 caractères (un nom de ville lu seul
   faisait prendre le bureau de poste pour l'alias « VILLE… » d'un autre commerce). */
const aliasCorrespond = (a, k) => a === k || (a.length >= 6 && k.length >= 6 && (k.startsWith(a) || a.startsWith(k)));
/* Alias faible : un seul mot court qui figure dans le nom de plusieurs fiches (le nom de la ville, appris comme alias
   d'un supermarché, désignait toute pièce où il était lu seul) ou un nom de lieu. Il ne sert pas à reconnaître. */
function aliasFaibles(fiches){
  const n = new Map();
  for (const f of fiches) for (const w of motsFiche(f.nom)) n.set(w, (n.get(w) || 0) + 1);
  return a => { if (formeJuridiqueSeule(a)) return true; const w = norm(a).toLowerCase(); return !/\s/.test(w) && w.length < 8 && ((n.get(w) || 0) >= 2 || MOTS_LIEUX.has(w)); };
}
/* Reconnaissance sûre : alias (raison sociale, enseigne) ou SIRET. Le reste n'est qu'une supposition, à faire confirmer. */
function commercantSur(t, liste){
  const fiches = liste || vivants("commercants");
  const cles = [t.raisonSociale, t.enseigne].filter(Boolean).map(cleLibelle).filter(k => k && !formeJuridiqueSeule(k));
  const faible = aliasFaibles(fiches);
  for (const f of fiches){
    if (t.siret && f.siret === t.siret) return f;
    for (const a of f.alias || []) if (!faible(a)) for (const k of cles) if (aliasCorrespond(a, k)) return f;
  }
  return null;
}
/* Commerçant connu pour un ticket : par alias (raison sociale, enseigne) ou SIRET, sinon par son nom dans le texte. */
function commercantPourTicket(t, liste){
  const fiches = liste || vivants("commercants");
  const cles = [t.raisonSociale, t.enseigne].filter(Boolean).map(cleLibelle).filter(k => k && !formeJuridiqueSeule(k));
  const faible = aliasFaibles(fiches);
  for (const f of fiches){
    if (t.siret && f.siret === t.siret) return f;
    for (const a of f.alias || []) if (!faible(a)) for (const k of cles) if (aliasCorrespond(a, k)) return f;
  }
  if (!t.texte) return null;
  // Alias imprimé sur une ligne quelconque de la pièce (raison sociale « SAS … » sous un logo illisible, alors que
  // l'en-tête lu est une autre ligne) : la ligne commence par l'alias, d'au moins 6 caractères
  const lignesCles = t.texte.split(/\n/).map(cleLibelle).filter(k => k && k.length >= 6);
  for (const f of fiches) for (const a of f.alias || [])
    if (a.length >= 6 && !faible(a) && lignesCles.some(k => k === a || k.startsWith(a + " "))) return f;
  const parTexte = commercantDansTexte(t.texte, fiches);
  // Émetteur lisible sur la pièce et inconnu des fiches : une fiche trouvée ailleurs dans le texte n'est retenue que si
  // l'un de ses mots figure dans ce nom (sinon, nouveau fournisseur à ce nom plutôt qu'un rapprochement de hasard)
  // Seulement pour une facture ou un devis (l'adresse du client y figure) ; sur un ticket, l'émetteur lu est trop souvent
  // une ligne mal lue (« CARTE BANCaIkE ») pour écarter une fiche nommée dans le texte. Comparaison tolérante.
  const emetteur = [t.raisonSociale, t.enseigne].filter(s => s && nomPlausible(s)).join(" ");
  if (parTexte && emetteur && !["ticket", "facturette"].includes(t.type)){
    const motsEmetteur = norm(emetteur).toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 3);
    const dans = w => motsEmetteur.some(e => e === w || (w.length >= 5 && distanceAuPlus(w, e, w.length >= 8 ? 2 : 1)));
    if (![parTexte.nom, ...(parTexte.alias || [])].some(n => motsFiche(n).some(w => !MOTS_LIEUX.has(w) && dans(w)))) return null;
  }
  return parTexte;
}
