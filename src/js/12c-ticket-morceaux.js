/* ================= Ticket en plusieurs morceaux =================
   Demande de l'auteur (21/12/2026) : un ticket trop long pour une photo se photographie en plusieurs fois, du haut
   vers le bas, en laissant une ou deux lignes en commun ; ou se scanne en plusieurs pages. Constat qui l'a motivée :
   scanné en deux morceaux posés côte à côte, un ticket de 207,51 € a été lu 6,20 € (un article de la colonne voisine
   pris pour le total). Ici, chaque morceau est lu à part, à pleine netteté ; les textes sont mis bout à bout dans
   l'ordre, les lignes photographiées deux fois à la jonction retirées ; le tout se lit comme un ticket court.
   La pièce gardée est l'image des morceaux empilés ; la hauteur de chacun (j.morceaux) permet de les relire à part. */

const LARGEUR_PIECE_MORCEAUX = 900;

/* Lit un morceau : trois passes, la plus riche en lignes d'articles gardée (un morceau du milieu n'a ni total ni date,
   le score des tickets entiers ne s'y applique pas). Rend {texte, image} : image = le morceau cadré sur le papier,
   en niveaux de gris, à la largeur de la pièce. */
async function lireMorceau(blob, progression){
  const {lecture, secours} = await preparerImage(blob, null, {entiere: true});
  const moteur = await chargerOcr(progression);
  const passes = [[() => lecture, "3"], [secours[0], "3"], [secours[1], "6"]];
  let meilleur = null; const totaux = [];
  try {
    for (const [i, [image, mode]] of passes.entries()){
      await moteur.setParameters({tessedit_pageseg_mode: mode});
      const texte = (await moteur.recognize(image())).data.text || "";
      const t = extraireTicket(texte);
      if (t.confiance.montant === "sûr" && t.montant > 0) totaux.push(t.montant);
      const score = lignesArticles(texte, 0).length * 2 + (t.confiance.montant === "sûr" ? 3 : 0) + (t.confiance.date === "sûr" ? 1 : 0);
      if (!meilleur || score > meilleur.score) meilleur = {texte, score, passe: i + 1};
    }
  } finally { await moteur.setParameters({tessedit_pageseg_mode: "3"}).catch(() => {}); }
  return {texte: meilleur.texte, totaux, image: await imageMorceau(blob)};
}
/* Image gardée d'un morceau : le ticket seul (cadré), en gris, à la largeur de la pièce. */
async function imageMorceau(blob){
  const img = await imageRedressee(blob);
  // Image gardée : la zone même de la lecture (papier élargi sur les côtés, toute la hauteur)
  const z = cadrageMorceau(img, true);
  const k = LARGEUR_PIECE_MORCEAUX / z.l;
  const c = document.createElement("canvas"); c.width = LARGEUR_PIECE_MORCEAUX; c.height = Math.max(1, Math.round(z.h * k));
  const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(img, z.x, z.y, z.l, z.h, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height), q = d.data;
  for (let i = 0; i < q.length; i += 4){ const g = 0.299 * q[i] + 0.587 * q[i + 1] + 0.114 * q[i + 2]; q[i] = q[i + 1] = q[i + 2] = g; }
  x.putImageData(d, 0, 0);
  return c;
}

/* Lignes semblables d'un morceau à l'autre (la même ligne photographiée deux fois, lue un peu différemment) : mêmes
   montants et mêmes premières lettres, ou, sans montant, mêmes lettres et chiffres (quatre au moins). */
function lignesSemblables(a, b){
  const cle = s => norm(s).toUpperCase().replace(/[^A-Z0-9]/g, "");
  const lettres = s => norm(s).toUpperCase().replace(/[^A-Z]/g, "");
  const ma = montantsDe(a), mb = montantsDe(b);
  if (ma.length || mb.length) return ma.length === mb.length && ma.every((v, i) => Math.abs(v - mb[i]) < 0.005) && lettres(a).slice(0, 3) === lettres(b).slice(0, 3);
  const ka = cle(a), kb = cle(b);
  return ka.length >= 4 && ka === kb;
}
/* Textes des morceaux mis bout à bout. À chaque jonction, les lignes à montant de la fin du morceau précédent (douze
   au plus) et du début du suivant (seize au plus) sont mises en correspondance par la plus longue sous-suite commune,
   trous permis : une même ligne lue différemment d'une photo à l'autre (prix au kilo au lieu du total, libellé coupé
   en deux lignes) ne rompt plus la correspondance (quatrième essai réel du 21/12/2026 : 37 lignes pour 23 articles,
   les jonctions manquées). Deux lignes se correspondent si elles ont un montant en commun (10 centimes au moins) ou
   les mêmes quatre premières lettres. La correspondance doit finir dans les quatre dernières lignes du précédent et
   commencer dans les cinq premières du suivant, avec deux lignes au moins (une seule si montant et premières lettres
   concordent). Le suivant est repris après sa dernière ligne correspondante ; les dernières lignes du précédent restées
   sans correspondance (lues trop différemment) écartent autant de lignes voisines en tête de la suite. Sans
   correspondance, rien n'est retiré (mieux vaut une ligne en double, à écarter, qu'un article perdu). */
function joindreTextesMorceaux(textes){
  const lignesDe = t => String(t || "").split(/\n/).map(l => l.trim()).filter(Boolean);
  const utiles = l => montantsDe(l).filter(v => v >= 0.1);
  const aMontant = l => utiles(l).length > 0;
  const lettres = (s, n) => norm(s).toUpperCase().replace(/[^A-Z]/g, "").slice(0, n);
  const montantCommun = (x, y) => { const a = utiles(x), b = utiles(y); return a.some(v => b.some(w => Math.abs(v - w) < 0.005)); };
  const proches = (x, y) => montantCommun(x, y) || (lettres(x, 4).length === 4 && lettres(x, 4) === lettres(y, 4));
  const voisines = (x, y) => lettres(x, 3) === lettres(y, 3) || utiles(x).some(v => utiles(y).some(w => Math.abs(v - w) <= 0.1));
  let r = [];
  for (const [n, t] of textes.entries()){
    const b = lignesDe(t);
    if (!n){ r = b; continue; }
    const R = r.map((l, q) => aMontant(l) ? q : -1).filter(q => q >= 0).slice(-12);
    const B = b.map((l, q) => aMontant(l) ? q : -1).filter(q => q >= 0).slice(0, 16);
    // Plus longue sous-suite commune (programmation dynamique), puis les paires retenues
    const L = Array.from({length: R.length + 1}, () => new Array(B.length + 1).fill(0));
    for (let i = R.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--)
      L[i][j] = proches(r[R[i]], b[B[j]]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const paires = [];
    for (let i = 0, j = 0; i < R.length && j < B.length;){
      if (proches(r[R[i]], b[B[j]]) && L[i][j] === L[i + 1][j + 1] + 1){ paires.push([i, j]); i++; j++; }
      else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
    }
    let retirer = 0;
    if (paires.length){
      const [iDer, jDer] = paires[paires.length - 1], [, jPrem] = paires[0];
      const strict = paires.length === 1 && montantCommun(r[R[iDer]], b[B[jDer]]) && lettres(r[R[iDer]], 3) === lettres(b[B[jDer]], 3);
      if (iDer >= R.length - 4 && jPrem <= 4 && (paires.length >= 2 || strict)){
        retirer = B[jDer] + 1;
        // Lignes de fin du précédent sans correspondance : autant de lignes voisines écartées en tête de la suite
        let restantes = R.length - 1 - iDer;
        for (let q = iDer + 1; q < R.length && restantes > 0; q++){
          const prochaine = b.slice(retirer).findIndex(aMontant);
          if (prochaine < 0 || prochaine > 2 || !voisines(r[R[q]], b[retirer + prochaine])) break;
          retirer += prochaine + 1; restantes--;
        }
      }
    }
    r = r.concat(b.slice(retirer));
  }
  return r.join("\n");
}

/* Morceaux empilés en une seule image JPEG ; rend {octets, hauteurs}. */
async function empilerMorceaux(images){
  const t = document.createElement("canvas");
  t.width = LARGEUR_PIECE_MORCEAUX; t.height = images.reduce((s, c) => s + c.height, 0);
  const x = t.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, t.width, t.height);
  let y = 0; for (const c of images){ x.drawImage(c, 0, y); y += c.height; }
  const b = await new Promise(r => t.toBlob(r, "image/jpeg", 0.7));
  return {octets: new Uint8Array(await b.arrayBuffer()), hauteurs: images.map(c => c.height)};
}

/* Ticket entier à partir de morceaux déjà lus ([{texte, image}]) : même forme que lireTicket, avec photo (les
   morceaux empilés) et morceaux (leurs hauteurs dans cette photo). */
async function assemblerMorceaux(lus){
  const texte = joindreTextesMorceaux(lus.map(m => m.texte));
  const t = extraireTicket(texte);
  // Total : le plus grand des totaux lus avec certitude, toutes passes de tous les morceaux confondues. Essai du
  // 21/12/2026 : une passe prenait la ligne de TVA à 5,5 % (172,51 €) pour le total, une autre lisait 207,51 € ;
  // un article, un sous-total ou une ligne de TVA ne dépasse jamais le total du ticket.
  const totaux = lus.flatMap(m => m.totaux || []);
  if (totaux.length){ const mx = Math.max(...totaux); if (!(t.montant >= mx)){ t.montant = mx; t.confiance.montant = "sûr"; } }
  const pile = await empilerMorceaux(lus.map(m => m.image));
  return Object.assign(t, {photo: {mime: "image/jpeg", octets: pile.octets}, morceaux: pile.hauteurs});
}
/* Lecture d'un ticket en plusieurs morceaux (photos ou pages), dans l'ordre du haut vers le bas. */
async function lireTicketMorceaux(blobs, progression){
  const lus = [];
  for (const [i, b] of blobs.entries()) lus.push(await lireMorceau(b, p => progression && progression((i + p) / blobs.length)));
  return assemblerMorceaux(lus);
}
/* Morceaux d'une pièce enregistrée (image empilée + hauteurs) : découpés de nouveau, pour la relecture. */
async function decouperPiece(piece, hauteurs){
  const img = await createImageBitmap(new Blob([piece.octets], {type: piece.mime}));
  const k = img.width / LARGEUR_PIECE_MORCEAUX, r = [];
  let y = 0;
  for (const h0 of hauteurs){
    const hh = Math.round(h0 * k), c = document.createElement("canvas"); c.width = img.width; c.height = hh;
    c.getContext("2d").drawImage(img, 0, Math.round(y * k), img.width, hh, 0, 0, img.width, hh);
    r.push(await new Promise(res => c.toBlob(res, "image/jpeg", 0.92)));
    y += h0;
  }
  return r;
}
