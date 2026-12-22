/* ================= Ventilation depuis un ticket de caisse =================
   Demande du 29/11/2026 : un passage dans un commerce mixte (supermarché, épicerie de producteurs) mêle des
   rayons qu'on veut suivre à part (fruits et légumes, boucherie, crèmerie, droguerie…). Le texte lu sur le ticket
   donne les lignes d'articles et, souvent, un récapitulatif par taux de TVA. On en tire une proposition de
   ventilation, ligne par ligne, que l'utilisateur corrige et valide ; ses corrections enrichissent un lexique
   (réglage « lexiqueTickets ») qui sert aux tickets suivants. Rien n'est enregistré sans lui.

   Mesuré sur 18 tickets réels (6 d'un supermarché, 12 d'une épicerie de producteurs, oct.-nov. 2026) :
   récapitulatif de TVA lisible sur 5 tickets sur 6 au supermarché (un chiffre à retrouver par différence avec le
   total) ; lignes bien lues quand le ticket détaillé est photographié seul et droit, perdues sinon ; la moitié des
   passages à l'épicerie n'ont que la facturette de carte (aucun détail). D'où : lignes d'abord, récapitulatif
   de TVA à défaut, et le reste non lu toujours dans la catégorie de l'opération pour que le total tombe juste. */

/* ---------- Lexique par défaut ----------
   Motifs sur le libellé normalisé (majuscules, sans accents). Ordre : du plus spécifique au plus général (le thé et le café, l'huile d'olive et les condiments avant la crèmerie, la crèmerie avant la poissonnerie pour « beurre moulé », la
   confiserie avant le chocolat d'un biscuit, la crème de douche avant la crème fraîche). Les catégories visées
   qui n'existent pas encore dans le livre sont créées à l'enregistrement de la ventilation. */
const LEXIQUE_TICKETS = [
  [/\b(ARRONDI|ARRONDI SOLIDAIRE|MICRODON|MICRO DON)\b/, "Dons", "Arrondi solidaire"],
  [/\b(SHAMP|DOUCHE|DCHE|GEL DOUCHE|SAVON|DENTIF|PARODONT|BROSSE A DENT|DEODO|PROTEGE|SERV(IETTE)? HYG|TAMPON|COTON|MOUCHOIR|PAPIER TOIL|ESSUIE|LESSIVE|ADOUCISS|LIQ(UIDE)? VAISS|PASTILLE LAVE|EPONGE|JAVEL|NETTOY|SAC POUB|ALUMIN|FILM ETIR|RASOIR|COSMET|COLOGNE|PARFUM|MOUCH|KLEENEX|ESS.?TOUT|SPONTEX|ALLUM|PAPIER SULF|CEZAP|DECAP|CALGON|SOPALIN|ANTI.?CALC|DESTOP|AJAX|MIR\b|PAIC|SUN\b|FINISH)/, "Maison", "Droguerie, hygiène et entretien"],
  [/\b(CHRYSANTH|FLEUR|BOUQUET|PLANTE|ROSIER|TERREAU|ENGRAIS|BULBE|SEMENCE)/, "Maison", "Fleurs et plantes"],
  [/\b(VIN|VINS|CHAMPAGNE|CLAIRETTE|CREMANT|BIERE|CIDRE|WHISKY|RHUM|VODKA|PASTIS|PORTO|COGNAC|ARMAGNAC|LIQUEUR|AOP ROUGE|AOP BLANC)\b/, "Alimentation", "Vins et spiritueux"],
  // Vins par appellation, cépage ou château (« AOP MEDOC CHT TOUR », « AOP BOURG. ALIGOTE », 05/12/2026)
  [/\b(CHT|CHATEAU|MEDOC|BORDEAUX|BOURG|BOURGOGNE|ALIGOTE|CHABLIS|SANCERRE|POUILLY|BEAUJOLAIS|BROUILLY|MORGON|FLEURIE|MACON|COTES DU RHONE|CDR|CROZES|HERMITAGE|GIGONDAS|VACQUEYRAS|CHATEAUNEUF|EMILION|POMEROL|MARGAUX|PAUILLAC|GRAVES|SAUTERNES|CHINON|BOURGUEIL|SAUMUR|MUSCADET|VOUVRAY|RIESLING|GEWURZ|PINOT|CHARDONNAY|SAUVIGNON|MERLOT|SYRAH|GRENACHE|MALBEC|CABERNET|CAHORS|MADIRAN|BANDOL|LANGUEDOC|CORBIERES|MINERVOIS|PROSECCO|CAVA)\b/, "Alimentation", "Vins et spiritueux"],
  [/\b(EAU MINERALE|EAU DE SOURCE|EAU GAZEUSE|VOLVIC|EVIAN|VITTEL|CONTREX|HEPAR|BADOIT|PERRIER|SAN PELLEGRINO|ST YORRE|SAINT YORRE|CRISTALINE|QUEZAC|ROZANA|COURMAYEUR|THONON|JUS|NECTAR|SODA|COCA|PEPSI|ORANGINA|SCHWEPPES|OASIS|ICE TEA|LIMONADE|SIROP|TONIC|BOISSON|KOMBUCHA|LAIT D AMANDE|BOISSON AVOINE)\b/, "Alimentation", "Eau et boissons"],
  [/\b(THE|THES|TWININGS|KUSMI|LIPTON|DAMMANN|MARIAGE FRERES|PALAIS DES THES|INFUSION|TISANE|VERVEINE|TILLEUL|ROOIBOS|CAFE|CAFES|EXPRESSO|ESPRESSO|NESPRESSO|CAPSULES?|DOSETTES?|LAVAZZA|MALONGO|CARTE NOIRE|CHICOREE|ARABICA|ROBUSTA|MOULU)\b/, "Alimentation", "Thé, café et infusions"],
  [/\b(HUILE D OLIVE|HUILE OLIVE|H OLIVE|OLIVE VIERGE|VIERGE EXTRA|NYONS)\b/, "Alimentation", "Huile d'olive"],
  [/\b(VINAIGRE|VINAIGRETTE|BALSAMIQUE|MOUTARDE|HUILE|HUILES|CORNICHONS?|CAPRES?|KETCHUP|MAYONNAISE|MAYO|EPICES?|POIVRE|CURRY|PAPRIKA|CUMIN|CANNELLE|MUSCADE|SAFRAN|CURCUMA|FLEUR DE SEL|GROS SEL|SEL FIN|BALEINE|HARISSA|PESTO)\b/, "Alimentation", "Condiments, huiles et vinaigres"],
  [/\b(SUCRE|SUCRES|CASSONADE|VERGEOISE|SUCRE GLACE|MIEL|CHOCOLAT PATISSIER|CHOCOLAT A CUIRE|PEPITES|CACAO|FARINE|FARINES|MAIZENA|FECULE|LEVURE|LEVAIN|GRUAU|T45|T55|T65|T80|T110|T150|POUDRE D AMANDES?|AMANDES EN POUDRE|VANILLE|GELATINE|AGAR|CONFITURE|CONFITURES|CONFIT(?=\s*$)|MARMELADE|COMPOTE|PATE A TARTINER)\b/, "Alimentation", "Sucres et produits pour pâtisserie"],
  [/\b(CRACKERS?|CRACKER|TORTILLAS?|CHIPS|CACAHUETES?|PISTACHES|NOIX DE CAJOU|AMANDES GRILLEES|OLIVES|GRESSINS?|BRETZELS?|TUC|APERITIF|APERITIFS|FLUTES|MINI BISCUITS|PRINGLES|CURLY|MONSTER MUNCH|SOUFFLES)\b/, "Alimentation", "Apéritifs salés sucrés"],
  // Boulangerie scindée (décision de l'auteur, 21/12/2026) : le pain, achat de nécessité, à part des gâteaux et de la
  // confiserie, achats de plaisir
  [/\b(HARIBO|BONBON|CONFISERIE|NOUGAT|FREEDENT|FREED|CHEWING|SUCETTE|CARAMEL|GUIMAUVE|DRAGEE|CHOCOLAT NOIR|TABLETTE)/, "Alimentation", "Pâtisserie, gâteaux, confiserie"],
  [/\b(MOUSSAKA|LASAGNES?|PARMENTIER|HACHIS|TABOULE|PAELLA|COUSCOUS|CHOUCROUTE|BLANQUETTE|BOURGUIGNON|CASSOULET|RATATOUILLE|GRATIN|QUICHE|TARTE SALEE|PIZZA|SALADE PIEMONTAISE|PLAT CUISINE|TRAITEUR|SUSHI|NEMS?|SAMOUSSAS?|ACRAS)\b/, "Alimentation", "Traiteur et plats préparés"],
  [/\b(TARTE|TARTELETTE|GATEAU|GATEAUX|PATISSERIE|ECLAIR|FLAN|CHOUQUETTE|MACARON|BUCHE|GALETTE DES ROIS|MILLEFEUILLE|FRAISIER|OPERA|FINANCIER|MADELEINE|CANNELE)\b/, "Alimentation", "Pâtisserie, gâteaux, confiserie"],
  [/\b(PAIN|BAGUETTE|CROISSANT|BRIOCHE|VIENNOIS|FOURNIL|FOUGASSE|BISCOTTES?|CRACOTTES?|PAIN DE MIE|PAINS? AU CHOCOLAT|CHOCOLATINE)\b/, "Alimentation", "Pain, biscottes, viennoiseries"],
  [/\b(FROMAGE|COMTE|EMMENTAL|BRIE|CAMEMBERT|CHEVRE|ROQUEFORT|MOZZA|MOZ7|PARMESAN|PARMIG|RACLETTE|REBLOCHON|TOMME|BLEU|FETA|RICOTTA|MASCARPONE|BEURRE|CREME|LAIT|YAOURT|YOG|FAISSELLE|FROMAGE BLANC|SKYR|OEUF|ŒUF|OEUFS|UFS|DANONE|PETIT SUISSE|MARONSUIS)/, "Alimentation", "Fromages et crèmerie"],
  [/\b(SAUMON|CABILLAUD|THON|CREVETTE|MOULE|HUITRE|POISSON|SURIMI|SARDINE|MAQUEREAU|DORADE|COLIN|MERLU|TRUITE|CALAMAR|SEICHE|ANCHOIS)/, "Alimentation", "Poissonnerie"],
  [/\b(PATES|SPAGHETTI|TAGLIATELLE|LINGUINE|PENNE|FUSILLI|FARFALLE|COQUILLETTES?|COQUIL|MACARONI|TORTIGLIONI|NOUILLES|VERMICELLE|SEMOULE|SEMOUL|RIZ|RISOTTO|QUINOA|BOULGOUR|EBLY|LENTILLES?|POIS CHICHES|FLAGEOLETS|HARICOTS SECS|POLENTA|GNOCCHI)\b/, "Alimentation", "Pâtes, semoule, riz"],
  [/\b(JAMBON|JB|TORCHON|TORCH|SAUCISSON|SALAMI|CHORIZO|COPPA|BRESAOLA|MORTADELLE|PANCETTA|LARDONS?|POITRIN|CHARCUT|TERRINE|RILLETTES?|PATE DE CAMPAGNE|PATE EN CROUTE|BOUDIN|ANDOUILLE|FOIE GRAS|GALANTINE)/, "Alimentation", "Boucherie, charcuterie, volaille"],  // fusion décidée le 29/11/2026
  [/\b(AIGUILLET|POUL|SAUCISS|BOEUF|BŒUF|VEAU|AGNEAU|PORC|POULET|VOLAILLE|DINDE|CANARD|LAPIN|ABATS|STEAK|BIFTECK|BOVIN|ROTI|CERVEL|MERGUEZ|CHIPOLATA|ESCALOPE|FILET MIGNON|BLANC DE POULET|HACHE|BAVETTE|ENTRECOTE|GIGOT|PINTADE|CAILLE|FOIE)/, "Alimentation", "Boucherie, charcuterie, volaille"],
  [/\b(POIRE|POMME|CITRON|POIREAU|PANAIS|EPINARD|AVOCAT|CAROTTE|HARICOT VERT|SALADE|LAITUE|MACHE|ROQUETTE|TOMATE|COURGETTE|AUBERGINE|POIVRON|OIGNON|ECHALOTE|AIL|BANANE|ORANGE|CLEMENTINE|MANDARINE|KIWI|RAISIN|FRAISE|FRAMBOISE|MYRTILLE|ABRICOT|PECHE|PRUNE|CERISE|MELON|PASTEQUE|ANANAS|MANGUE|CHAMPIGNON|CHANTERELLE|GIROLLE|CEPE|POTIRON|COURGE|POTIMARRON|BUTTERNUT|CELERI|FENOUIL|CHOU|BROCOLI|NAVET|BETTERAVE|RADIS|ENDIVE|ARTICHAUT|ASPERGE|CONCOMBRE|PATATE|POMME DE TERRE|PDT|HERBES|PERSIL|CIBOULETTE|BASILIC|CORIANDRE|MENTHE FRAICHE|GINGEMBRE|NOIX|NOISETTE|CHATAIGNE|MARRON)/, "Alimentation", "Fruits et légumes"],
];
// Mots qui annulent une correspondance trop large (« crème de douche » n'est pas de la crème, « pomme dauphine »
// surgelée reste un plat préparé, un biscuit au chocolat reste de l'épicerie)
const LEXIQUE_EXCLUS = /\b(BISCUIT|BISC(?!OTTE)|SPECULOO|GRESSIN|CEREAL|SAUCE|SOUPE|PUREE DE|CHIPS|BOISSON|JUS|NECTAR|SIROP|GLACE|SURGELE|PIZZA|QUICHE|LASAGNE|RAVIOLI|NUGGET|COMPOTE|CONFITURE|CREME DE|PATE A TARTINER)/;

const cleArticle = lib => norm(lib).toUpperCase().replace(/[^A-Z0-9 ]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 24);

/* Nom de la sous-catégorie visée tel qu'il est dans le livre : l'utilisateur peut l'avoir créée ou renommée à sa
   façon (29/11/2026 : « Condiments, huile et vinaigre, sel, cornichons etc. » pour « Condiments, huiles et
   vinaigres »). Même nom d'abord, sinon une sous-catégorie de la même catégorie qui commence par le même mot ;
   à défaut, le nom du lexique (créé à l'enregistrement). */
function sousCategorieDuLivre(cat, sous){
  const liste = (typeof LIVRE !== "undefined" && LIVRE?.parametres?.categories?.[cat]) || [];
  if (liste.includes(sous)) return sous;
  const mot = s => norm(String(s)).replace(/[^a-z0-9 ]+/g, " ").trim().split(/\s+/)[0] || "";
  const m = mot(sous);
  const trouvee = m.length >= 4 && liste.find(x => mot(x) === m);
  return trouvee || sous;
}

/* Catégorie proposée pour une ligne : lexique appris (libellé exact), puis lexique par défaut ; null sinon. */
function categorieArticle(libelle){
  const cle = cleArticle(libelle); if (!cle) return null;
  const appris = (LIVRE?.parametres?.lexiqueTickets || {})[cle];
  // Avance pour un proche : elle dit pour qui l'article est acheté, pas ce qu'il est ; jamais proposée d'office
  // (un apprentissage antérieur à ce correctif du 21/12/2026 est ignoré)
  if (appris && !appris.startsWith(CATEGORIE_AVANCES + "|")){ const [categorie, sousCategorie] = appris.split("|"); return {categorie, sousCategorie: sousCategorieDuLivre(categorie, sousCategorie), source: "appris"}; }
  const t = " " + norm(libelle).toUpperCase().replace(/[^A-Z0-9Œ ]+/g, " ") + " ";
  for (const [re, categorie, sousCategorie] of LEXIQUE_TICKETS){
    if (!re.test(t)) continue;
    // Un plat préparé ou un biscuit n'est pas un produit frais du rayon ; l'hygiène et la confiserie passent outre
    if (categorie === "Alimentation" && !/confiserie|Vins|boissons|Traiteur|Sucres|Apéritifs/.test(sousCategorie) && LEXIQUE_EXCLUS.test(t)) return null;
    return {categorie, sousCategorie: sousCategorieDuLivre(categorie, sousCategorie), source: "lexique"};
  }
  return null;
}

/* ---------- Lecture du ticket ---------- */
const RE_MONTANT_TICKET = /(\d{1,4})[,.](\d{2})(?!\d|[.,]\d)/g;
const montantsLigne = l => [...reparerMontantsOcr(sansDates(l)).matchAll(RE_MONTANT_TICKET)].map(m => +(m[1] + "." + m[2]));
const LIGNE_HORS_ARTICLE = /JANVIER|FEVRIER|MARS|AVRIL|\bMAI\b|JUIN|JUILLET|AOUT|SEPTEMBRE|OCTOBRE|NOVEMBRE|DECEMBRE|ACCUEILLI|VOUS AVEZ|VENTE\b|TOTAL|\bO?TAL\b|HORS PROMO|BLEUES|A PAYER|^\W*BRUT\b|^\W*NET\b|RECU|PAIEMENT|MONTANT|TVA|IVA|ELIGIBLE|RENDRE|ESPECE|AMERICAN|EXPRESS|\bCB\b|CARTE|PAYE|BASE|TAUX|NB ARTICLES|NOMBRE D|ARTICLES VENDUS|SOUS.?TOTAL|REMISE|AVANTAGE|FIDELITE|CAGNOTTE|TICKET|CAISSE|CAISSIER|CLIENT|MERCI|SIRET|\bTEL\b|OUVERTURE|LUNDI|DIMANCHE|DEBIT|RECAP|CODE|\bHT\b|TTC/;

/* Lignes d'articles : « LIBELLÉ … 1,77 EUR A » (code de TVA en lettre), « LIBELLÉ PU qté 4,11 (3) » (code
   entre parenthèses) ou « LIBELLÉ T1 4.20Eur ». Le montant de la ligne est le dernier de la ligne. Une ligne sans
   libellé (« 6 X 0,74 EUR 4,44 EUR A ») reprend celui de la ligne précédente restée sans montant.
   Corrections du 29/11/2026, sur un ticket réel :
   - la lecture s'arrête au récapitulatif de TVA : ce qui suit (heure, n° de version « Ver 8.6.8.2 », bruit) n'est
     pas un article ;
   - une facturette photographiée à côté du ticket se lit sur les mêmes lignes (« PAIN 1,39 EUR À American
     Express ») : la ligne est coupée après le code de TVA avant d'être jugée ;
   - le libellé commence au premier mot d'au moins trois lettres (« 29 CALGON ANT.C 4E1 48 3,45 EUR B »). */
const RE_COEUR_ARTICLE = /^(.*?\d{1,4}[,.]\d{2}\s*(?:EUR|FUR|LUR|£UR|€)\s*[|]?\s*[ABCDÀ]|.*?\d{1,4}[,.]\d{2}\s*\(\s*\d\s*\))(?=\W|$)/i;
const RE_DEBUT_RECAP = /R[EÉ]CAP|CODE ?[TI]VA|COCE ?TVA|NET.{0,8}BRUT|TOT\.? ?HT|TOT\.? ?TTC|TVA\W{0,3}TAUX|TAUX\W{0,3}BASE/i;
function libelleArticle(avantPrix){
  const mots = avantPrix.replace(/[^\p{L}\d ' .\-\/*#]/gu, " ").split(/\s+/).filter(Boolean);
  const i = mots.findIndex(m => (m.match(/\p{L}/gu) || []).length >= 3 && !/^(EUR|FUR|LUR|ART#?)$/i.test(m) && !/^ART#/i.test(m));
  if (i < 0) return "";
  const r = [];
  for (const m of mots.slice(i)){ if (/^\d/.test(m) && r.length) break; r.push(m); }
  return r.join(" ").replace(/\s+[TR][1-4]?$/, "").replace(/^[*x](?=[A-Z])/, "").replace(/^\*+/, "").trim();
}
function lignesArticles(texte, total){
  const lignes = String(texte || "").split(/\r?\n/).map(l => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const r = []; let libelleEnAttente = "";
  for (const brut0 of lignes){
    if (RE_DEBUT_RECAP.test(norm(brut0))) break;
    const coeur = brut0.match(RE_COEUR_ARTICLE);
    const brut = coeur ? coeur[1] : brut0;
    const N = norm(brut).toUpperCase();
    if (LIGNE_HORS_ARTICLE.test(N)){ libelleEnAttente = ""; continue; }
    // Code de TVA, même mal lu : « EUR A », « FUR À », « (3) », « (3 », « {3) », « (34) »
    const code = (brut.match(/(?:EUR|FUR|LUR|£UR|€|\d)\s*[|]?\s*([ABCDÀ])\s*$/i) || [])[1] || (brut.match(/[({]\s*([0-9])\s*\d?\s*[)}]?\s*$/) || [])[1] || (brut.match(/\b[TR]([1-4])\s+\d/) || [])[1] || "";
    const sansCode = brut.replace(/[({]\s*[0-9]\s*\d?\s*[)}]?\s*$/, "");
    const m = montantsLigne(sansCode);
    const iPrix = sansCode.search(/\d{1,4}[,.]\d{2}(?!\d)/);
    let libelle = libelleArticle(iPrix < 0 ? brut : sansCode.slice(0, iPrix));
    if (!m.length){
      // Ligne de texte seule : libellé d'un article dont le prix suit, ou complément (« FRANCE », « MAP/BIO »)
      if (/[A-Za-z]{3}/.test(brut) && !/^ART#/i.test(brut) && !/^\d{8,}$/.test(brut.replace(/\s/g, ""))) libelleEnAttente = libelle;
      continue;
    }
    if (!/[A-Za-z]{3}/.test(libelle)) libelle = libelleEnAttente;
    libelleEnAttente = "";
    // Article annulé en caisse (11/12/2026, ticket réel : « JB TARTINE CRAQ S/GL -3,05 EUR A ») : le signe moins,
    // avant ou après le dernier montant, en fait une ligne négative ; elle était lue +3,05 et le ticket dépassait
    // son total de deux fois l'article. Elle garde le libellé, donc la catégorie, de l'article qu'elle annule.
    const negatif = /(?:^|\s)[-−–]\s?\d{1,4}[,.]\d{2}(?!\d)(?!.*\d[,.]\d{2})/.test(sansCode) || /\d[,.]\d{2}\s?[-−–](?=\s|$|EUR|€)(?!.*\d[,.]\d{2})/i.test(sansCode);
    libelle = libelle.replace(/[\s\-−–]+$/, "");
    let montant = negatif ? -m[m.length - 1] : m[m.length - 1];
    // Contrôle par le calcul (21/12/2026, ticket de La Savoureine en photos) : une ligne qui imprime le prix unitaire et
    // la quantité (« 69,90 0,552 kg 38,58 », « 8,40 2 un 16,80 ») donne son montant par le produit. Retenu quand le
    // montant lu est le prix unitaire (prix au kilo pris pour le total), dépasse le total du ticket (« 386,58 ») ou
    // s'écarte du produit de plus d'un facteur trois ; un montant de la ligne égal au produit l'emporte toujours.
    if (!negatif && m.length){
      const qteCalc = +((N.match(/\s(\d{1,3})\s*(?:UN|U|PCE|PCS)\b/) || [])[1] || 0);
      const kgCalc = +((N.match(/(\d{1,3}[,.]\d{3})\s*KG\b/) || [])[1] || "0").replace(",", ".");
      const facteur = kgCalc > 0 ? kgCalc : qteCalc;
      if (facteur > 0){
        const p = Math.round(m[0] * facteur * 100) / 100;
        const egal = m.find(v => Math.abs(v - p) < 0.011);
        if (egal) montant = egal;
        else if (p > 0 && Math.abs(montant - p) >= 0.011 && (montant === m[0] || (total && montant > total + 0.05) || montant > 3 * p || montant < p / 3) && (!total || p <= total + 0.05)) montant = p;
      }
    }
    if (!libelle || !montant || Math.abs(montant) >= 1000) continue;
    const x = {libelle, montant, code: code.toUpperCase().replace("À", "A"), rang: r.length};
    // Quantité et poids (17/12/2026, pour l'écran Prix des articles) : « 6 X 0,74 EUR 4,44 EUR A », « 1,25 2 un 2,50 »,
    // « NAVET 2,50 0,898 kg 2,25 (3) ». Lus sur la ligne, sans rien changer au montant.
    const qte = +((sansCode.match(/(?:^|\s)(\d{1,3})\s*[Xx*]\s*\d{1,4}[,.]\d{2}(?!\d)/) || N.match(/\s(\d{1,3})\s*(?:UN|U|PCE|PCS)\b/) || [])[1] || 0);
    const kg = (N.match(/(\d{1,3}[,.]\d{1,3})\s*KG\b/) || [])[1];
    if (qte > 1) x.quantite = qte;
    if (kg && +kg.replace(",", ".") > 0) x.poids = +kg.replace(",", ".");
    r.push(x);
  }
  // Débris : sur un ticket dont les articles portent un code de TVA, une ligne sans code avant le premier article
  // codé est l'en-tête (téléphone, « Vente ») ; et une ligne du montant du ticket est celui d'une facturette accolée.
  // Le code se perd souvent à la lecture : une ligne sans code après le premier article codé est gardée.
  const codees = r.filter(x => x.code);
  const premier = codees.length >= 2 ? codees[0].rang : -1;
  return r.filter(x => !(premier >= 0 && !x.code && x.rang < premier) && !(total && r.length > 1 && Math.abs(x.montant - total) < 0.015))
    .map(({rang, ...x}) => x);
}

/* Récapitulatif de TVA : une ligne par taux, au plus huit lignes après l'en-tête (« RÉCAPITULATIF », « TAUX »,
   « CODE TVA »), jusqu'au total. Une ligne est sûre quand deux de ses montants se répondent (HT × taux = TVA, ou
   HT × (1 + taux) = TTC) ; le taux vient alors du calcul s'il est illisible (« 70,00% » pour 20 %). Les montants
   sans virgule (« 4893 ») sont essayés en centimes. Une seule ligne douteuse ou manquante est retrouvée par
   différence avec le total ; au-delà, rien (mieux vaut aucune proposition qu'une fausse). */
const TAUX_TVA = [20, 10, 5.5, 2.1];
function lireLigneRecap(l){
  const N = norm(l).toUpperCase();
  const jeton = N.replace(/O/g, "0").match(/(?:^|[\s(A-Z])(5[,.]?50?|10[,.]?0?0?|20[,.]?0?0?|2[,.]10?|0[,.]00)\s*[%X4]/) || N.match(/^\W*[A-D]?\W*(5[,.]50|20[,.]00|10[,.]00|2[,.]10)\b/);
  let taux = null;
  if (jeton){ const s = jeton[1].replace(",", "."); taux = s.startsWith("5") ? 5.5 : s.startsWith("10") ? 10 : s.startsWith("20") ? 20 : s.startsWith("2.1") ? 2.1 : 0; }
  // Le taux imprimé (« 5,50 % », « 20,00 ») n'est pas un montant : retiré des candidats
  const m = montantsLigne(l).filter((x, i) => !(i === 0 && taux != null && Math.abs(x - taux) < 0.005));
  const reste = l;
  const entiers = [...reste.matchAll(/(?<![\d,.])(\d{3,5})(?![\d,.])/g)].map(x => +x[1] / 100);
  const cands = [...m, ...entiers];
  const pres = (a, b) => Math.abs(a - b) <= 0.015;
  // Trois épreuves, de la plus sûre à la moins sûre, chacune sur tous les taux avant de passer à la suivante
  // (29/11/2026 : un « 299 » parasite pris pour une TVA à 20 % donnait un faux taux à une ligne à 5,5 %)
  const ordre = taux != null ? [taux, ...TAUX_TVA.filter(x => x !== taux)] : TAUX_TVA;
  for (const t of ordre) for (const ht of cands){      // HT et TVA imprimés
    if (!(ht > 0)) continue;
    const tva = Math.round(ht * t) / 100;
    const xTva = tva >= 0.05 ? cands.find(x => x !== ht && pres(x, tva)) : undefined;
    if (xTva !== undefined){ const ttc = Math.round((ht + xTva) * 100) / 100; return {taux: t, ttc: cands.find(x => pres(x, ttc)) ?? ttc, sur: true}; }
  }
  for (const t of ordre) for (const ht of cands){      // HT et TTC imprimés
    const xTtc = ht > 0 ? cands.find(x => x > ht && pres(x, ht * (1 + t / 100))) : undefined;
    if (xTtc !== undefined) return {taux: t, ttc: xTtc, sur: true};
  }
  for (const t of ordre) for (const ttc of m){          // TVA et TTC imprimés (HT illisible), montants à virgule seulement
    const tvaDuTtc = Math.round(ttc * t / (100 + t) * 100) / 100;
    if (tvaDuTtc >= 0.05 && m.some(x => x < ttc && pres(x, tvaDuTtc))) return {taux: t, ttc, sur: true};
  }
  if (m.length >= 2 && pres(m[m.length - 1], m[m.length - 2])) return {taux: 0, ttc: m[m.length - 1], sur: true};
  return {taux, ttc: m.length ? m[m.length - 1] : null, sur: false};
}
function recapitulatifTva(texte, total){
  const lignes = String(texte || "").split(/\r?\n/);
  const i0 = lignes.findIndex(l => /R[EÉ]CAP|TAUX|CODE ?[TI]VA|COCE ?TVA|NET.{0,8}BRUT|TOT\.? ?HT|TOT\.? ?TTC/i.test(norm(l)));
  if (i0 < 0) return [];
  const r = [];
  for (const l of lignes.slice(i0 + 1, i0 + 9)){
    const N = norm(l).toUpperCase();
    if (/T0TAL|TOTAL|OTAL TVA|^TOTAT|^\W*BRUT\b|^\W*RECU\b/.test(N)) break;
    if (!/\d/.test(l)) continue;
    const x = lireLigneRecap(l);
    if (x.ttc == null && x.taux == null) continue;
    if (x.taux != null && r.some(y => y.taux === x.taux)) continue;
    r.push(x);
  }
  if (!r.length || !total) return [];
  const douteux = r.filter(x => !x.sur);
  const somme = Math.round(r.filter(x => x.sur).reduce((s, x) => s + x.ttc, 0) * 100) / 100;
  const tout = Math.round(r.reduce((s, x) => s + (x.ttc || 0), 0) * 100) / 100;
  const net = x => ({taux: x.taux, ttc: x.ttc, ...(x.deduit ? {deduit: true} : {})});
  if (Math.abs(tout - total) < 0.015 && r.every(x => x.ttc != null && x.taux != null)) return r.map(net);
  if (douteux.length === 1 && douteux[0].taux != null){
    const d = Math.round((total - somme) * 100) / 100;
    if (d > 0) return r.map(x => x === douteux[0] ? {taux: x.taux, ttc: d, deduit: true} : net(x));
  }
  return [];
}

/* Montant saisi contredit par le ticket (22/12/2026 : sur une impression pâle, un 6 lu puis saisi 8 ; le détail du ticket
   donnait pourtant le bon total). Trois calculs indépendants du total imprimé : somme des articles, total HT + total
   TVA, récapitulatif par taux. Un seul qui confirme le montant suffit à se taire. L'alerte demande deux calculs
   concordants, ou un seul dont le résultat est aussi imprimé sur le ticket, ou un HT et une TVA qui se répondent à un
   taux légal : un article mal lu ne doit pas faire douter d'un montant juste. Arrondi solidaire (montant rond, moins
   d'un euro au-dessus du ticket) : rien. Renvoie le total calculé, ou 0. */
function totalContredit(texte, montant){
  const m0 = Math.round(Math.abs(montant || 0) * 100) / 100;
  if (!texte || !m0) return 0;
  const arr = x => Math.round(x * 100) / 100, egal = (a, b) => Math.abs(a - b) < 0.015;
  const lignes = String(texte).split(/\r?\n/).map(l => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const calculs = [];
  const articles = lignesArticles(texte, m0);
  if (articles.length >= 2) calculs.push({c: arr(somme(articles, a => a.montant))});
  const montantDe = re => { for (const l of lignes){ if (!re.test(norm(l).toUpperCase())) continue; const m = montantsLigne(l); if (m.length === 1) return m[0]; } return 0; };
  const ht = montantDe(/\bTOTAL H\.? ?T\b/), tva = montantDe(/\bTOTAL (DES )?(T\.? ?V\.? ?A|TAXES)\b/);
  if (ht > 0 && tva > 0 && tva < ht * 0.21) calculs.push({c: arr(ht + tva), ttc: true, taux: TAUX_TVA.some(t => egal(arr(ht * t / 100), tva))});
  const i0 = lignes.findIndex(l => RE_DEBUT_RECAP.test(norm(l)));
  const recap = i0 < 0 ? [] : lignes.slice(i0 + 1, i0 + 9).filter(l => !/TOTAL/i.test(norm(l))).map(lireLigneRecap).filter(x => x.sur && x.taux);
  if (recap.length && new Set(recap.map(x => x.taux)).size === recap.length) calculs.push({c: arr(somme(recap, x => x.ttc))});
  // Le montant est aussi confirmé quand un calcul donne son hors taxes (lignes d'une facture imprimées hors taxes)
  if (calculs.some(x => egal(x.c, m0) || !x.ttc && TAUX_TVA.some(t => egal(arr(x.c * (1 + t / 100)), m0)))) return 0;
  const imprimes = lignes.flatMap(l => montantsLigne(l));
  // Facture dont la mise en page sépare les libellés des montants : hors taxes, TVA et total imprimés, qui se répondent à
  // un taux légal. Retenu s'il n'y a qu'un seul total de ce genre et si le montant saisi n'est imprimé nulle part.
  // (Un avoir, « -13,90 », n'est pas un total : il ne confirme rien.)
  const positifs = lignes.flatMap(l => montantsLigne(l.replace(/(^|\s)[-−–] ?\d{1,4}[,.]\d{2}(?!\d)/g, " ")));
  if (!positifs.some(x => egal(x, m0))){
    const u = [...new Set(imprimes)], ttc = new Set();
    for (const h of u) for (const t of TAUX_TVA){ const v = arr(h * t / 100), c = arr(h + v); if (v >= 0.2 && u.some(x => Math.abs(x - v) < 0.006) && u.some(x => Math.abs(x - c) < 0.006)) ttc.add(c); }
    if (ttc.size === 1) calculs.push({c: [...ttc][0], ttc: true, taux: true});
  }
  const desArticles = articles.map(a => a.montant);
  const imprime = c => imprimes.filter(x => egal(x, c)).length > desArticles.filter(x => egal(x, c)).length;
  const retenu = calculs.find(x => x.c > 0 && (x.taux || calculs.some(y => y !== x && egal(y.c, x.c)) || imprime(x.c)));
  if (!retenu || (egal(m0, Math.round(m0)) && m0 > retenu.c && m0 - retenu.c < 1)) return 0;
  return retenu.c;
}

/* ---------- Proposition ----------
   Lignes classées par le lexique ; lignes non reconnues et reste non lu dans la catégorie de l'opération. Si les
   lignes lues dépassent le total (lecture fautive), elles sont écartées et seul le récapitulatif de TVA sert :
   la part à 20 % devient une part à préciser (droguerie, confiserie, boissons). */
function propositionTicket(op, j){
  const total = Math.round(Math.abs(op.montant) * 100) / 100;
  // Texte relu sur le PC (relireTicketPourVentiler), s'il existe : il donne en général plus d'articles que la lecture du téléphone
  const texte = j?.texteRelu || j?.texteOCR || "";
  let articles = lignesArticles(texte, total);
  let recap = recapitulatifTva(texte, total);
  /* Arrondi solidaire (demande du 29/11/2026 : en supérette, le règlement est souvent arrondi à l'euro supérieur
     au profit d'une association) : le débit, rond, dépasse le total du ticket de moins d'un euro. Reconnu quand
     le total lu sur le ticket est confirmé par le récapitulatif de TVA ou par la somme des lignes. */
  let arrondi = 0;
  const totalTicket = Math.round((extraireTicket(texte).montant || 0) * 100) / 100;
  const ecartArrondi = Math.round((total - totalTicket) * 100) / 100;
  if (totalTicket > 0 && ecartArrondi > 0.004 && ecartArrondi < 1 && !articles.some(a => /ARRONDI|MICRO ?DON/i.test(norm(a.libelle)))){
    const r2 = recap.length ? [] : recapitulatifTva(texte, totalTicket);
    const sommeLignes = Math.round(articles.reduce((s, a) => s + a.montant, 0) * 100) / 100;
    if (r2.length || (Math.abs(total - Math.round(total)) < 0.005 && Math.abs(sommeLignes - totalTicket) < 0.015)){ if (r2.length) recap = r2; arrondi = ecartArrondi; }
  }
  const somme = Math.round(articles.reduce((s, a) => s + a.montant, 0) * 100) / 100;
  let avertissement = "";
  if (somme > total + 0.01) avertissement = "Lignes lues : " + euros(somme) + " pour un total de " + euros(total) + ".";
  const base = {categorie: op.categorie, sousCategorie: op.sousCategorie};
  const lignes = articles.map(a => Object.assign({}, a, categorieArticle(a.libelle) || Object.assign({source: ""}, base)));
  if (arrondi) lignes.push({libelle: "Arrondi solidaire (débit " + euros(total) + ", ticket " + euros(totalTicket) + ")", montant: arrondi, code: "", source: "arrondi", categorie: "Dons", sousCategorie: sousCategorieDuLivre("Dons", "Arrondi solidaire")});
  const lu = Math.round(lignes.reduce((s, a) => s + a.montant, 0) * 100) / 100;
  let reste = Math.round((total - lu) * 100) / 100;
  // Rien de lu en lignes, mais un récapitulatif : la part hors 5,5 % devient une ligne à préciser
  if (!lignes.some(l => l.source !== "arrondi") && recap.length > 1){
    for (const x of recap.filter(x => x.taux !== 5.5 && x.ttc > 0)){
      lignes.push(Object.assign({libelle: "Produits à " + nombre(x.taux, x.taux % 1 ? 2 : 0).replace(/,00$/, "") + " % (à préciser)", montant: x.ttc, code: "", source: "tva"}, base));
    }
    reste = Math.round((total - lignes.reduce((s, a) => s + a.montant, 0)) * 100) / 100;
  }
  return {total, lignes, reste, recap, avertissement};
}

/* Parts de ventilation : une par catégorie, nature de la catégorie, natures exactes = libellés (abrégés). */
function partsDepuisLignes(op, lignes, reste, resteCat){
  const m = new Map();
  const ajouter = (cat, sous, montant, libelle) => {
    const k = cat + "|" + sous;
    if (!m.has(k)) m.set(k, {montant: 0, categorie: cat, sousCategorie: sous, lieu: op.lieu, nature: natureParDefaut(cat), libelles: []});
    const p = m.get(k); p.montant = Math.round((p.montant + montant) * 100) / 100; if (libelle) p.libelles.push(libelle);
  };
  for (const l of lignes) ajouter(l.categorie, l.sousCategorie, l.montant, l.montant > 0 ? l.libelle : "");   // annulation : pas de libellé en double
  // Reste négatif : remise non lue (« total sans avantages ») ; déduit de la part de la catégorie de l'opération
  // Catégorie du reste : celle de l'opération, ou celle choisie (29/11/2026 : article dont le montant est perdu à la lecture)
  if (Math.abs(reste) > 0.004) ajouter(resteCat?.categorie || op.categorie, resteCat?.categorie ? resteCat.sousCategorie : op.sousCategorie, reste, "");
  const parts = [...m.values()].filter(p => Math.abs(p.montant) > 0.004).map(p => {   // article passé puis annulé : part nulle écartée
    const nx = p.libelles.map(x => x.toLowerCase()).join(", ");
    return {montant: -p.montant, categorie: p.categorie, sousCategorie: p.sousCategorie, lieu: p.lieu, nature: p.nature, natureExacte: nx.length > 120 ? nx.slice(0, 117) + "…" : nx};
  });
  // Arrondis : la somme des parts égale exactement le montant de l'opération
  const ecart = Math.round((op.montant - parts.reduce((s, p) => s + p.montant, 0)) * 100) / 100;
  if (parts.length && Math.abs(ecart) >= 0.005) parts[parts.length - 1].montant = Math.round((parts[parts.length - 1].montant + ecart) * 100) / 100;
  return parts;
}

/* Articles retenus sur la pièce (17/12/2026, écran Prix des articles) : les lignes telles que validées (montants
   corrigés, articles ajoutés d'après la photo), plus sûres que le texte lu. Une ventilation reprise d'une ventilation
   déjà faite n'a que des parts, pas des articles : elle ne remplace pas les articles déjà retenus. */
function retenirArticles(j, lignes){
  if (!j || lignes.some(l => l.dePart)) return;
  const a = lignes.filter(l => l.montant && l.libelle && l.source !== "tva" && l.source !== "arrondi")
    .map(l => Object.assign({libelle: String(l.libelle).trim(), montant: Math.round(l.montant * 100) / 100}, l.quantite ? {quantite: l.quantite} : null, l.poids ? {poids: l.poids} : null,
      // Catégorie de l'article (21/12/2026) : la ventilation se rouvre article par article, et non par parts
      l.categorie ? {categorie: l.categorie, sousCategorie: l.sousCategorie || ""} : null));
  if (!a.length) return;
  j.articles = a; enregistrer("justificatifs", j);
}

/* Lexique appris : une ligne corrigée à la main retient sa catégorie pour ce libellé. */
function apprendreLexique(lignes){
  const lex = Object.assign({}, LIVRE.parametres.lexiqueTickets || {}); let n = 0;
  for (const l of lignes){
    if (!l.corrigee || l.ajoutee) continue;
    const cle = cleArticle(l.libelle); if (!cle || l.source === "tva" || l.source === "arrondi" || l.categorie === CATEGORIE_AVANCES) continue;
    lex[cle] = l.categorie + "|" + l.sousCategorie; n++;
  }
  if (n) modifierParametres({lexiqueTickets: lex});
  return n;
}

/* Le ticket détaillé se reconnaît à son contenu, pas à son type : deux lignes d'articles au moins, ou un
   récapitulatif de TVA lisible. Une facturette de carte (montant seul) n'en a pas. */
function texteDetaille(texte, total){
  // Un récapitulatif à un seul taux sans lignes ne permet aucune répartition (29/11/2026) : pas « détaillé »
  return lignesArticles(texte, total).length >= 2 || recapitulatifTva(texte, total).length >= 2;
}
/* Pièce à lire pour une opération. Ticket et facturette photographiés à part donnent deux pièces du même
   montant : le ticket détaillé passe avant (29/11/2026 : la facturette était prise si elle venait en premier). */
function ticketDeOperation(op){
  const total = Math.abs(op.montant);
  const js = (op.justificatifs || []).map(id => obtenir("justificatifs", id)).filter(j => j && j.texteOCR);
  return js.find(j => texteDetaille(j.texteOCR, total)) || js.find(j => Math.abs((j.montant || 0) - total) < 0.015) || js[0] || null;
}
/* Filtre de l'écran Opérations : « ticket détaillé » (à ventiler ou déjà ventilé) */
function etatTicket(op){
  if (!(op.montant < 0) || !(op.justificatifs || []).length) return "";
  const j = ticketDeOperation(op);
  if (!j || !texteDetaille(j.texteOCR, Math.abs(op.montant))) return "";
  return op.ventilation && op.ventilation.length ? "ventile" : "a_ventiler";
}

/* ---------- Taux du reste non lu ----------
   Demande du 29/11/2026 : le récapitulatif de TVA dit de quel côté tombe ce qui n'a pas été lu (ticket de 19,26 € :
   les articles à 5,5 % lus font exactement 9,81 €, il manque 6,00 € à 20 %, donc un produit non alimentaire ou de la
   confiserie). Les codes de TVA des lignes (A, B ; (3), (2) ; T1, T2) n'ont pas le même sens d'une enseigne à
   l'autre : on essaie chaque correspondance code → taux et l'on garde celle qui laisse le reste sur le moins de taux,
   sans qu'aucun taux ne soit dépassé. Rien si une ligne lue n'a pas de code, ou si deux lectures se valent. */
const NATURE_TAUX = {5.5: "alimentaire", 10: "fleurs, plats préparés", 20: "non alimentaire, confiserie ou boisson", 2.1: "presse", 0: "presse ou hors taxe"};
function tauxDuReste(lignes, recap){
  const lues = lignes.filter(l => l.montant && l.source !== "arrondi");  // annulation (négative) comprise ; l'arrondi n'est pas sur le récapitulatif
  const total = Math.round(recap.reduce((s, x) => s + x.ttc, 0) * 100) / 100;
  const reste = Math.round((total - lues.reduce((s, l) => s + l.montant, 0)) * 100) / 100;
  if (!recap.length || reste < 0.01) return null;
  if (recap.length === 1) return [{taux: recap[0].taux, montant: reste}];
  if (lues.some(l => !l.code)) return null;
  const codes = [...new Set(lues.map(l => l.code))];
  if (codes.length > recap.length) return null;
  const somme = {}; for (const l of lues) somme[l.code] = Math.round(((somme[l.code] || 0) + l.montant) * 100) / 100;
  let meilleur = null, egalite = false;
  const essayer = (i, pris, attrib) => {
    if (i === codes.length){
      const ecarts = recap.map((x, k) => Math.round((x.ttc - codes.filter((c, j) => attrib[j] === k).reduce((s, c) => s + somme[c], 0)) * 100) / 100);
      if (ecarts.some(e => e < -0.02)) return;
      const score = ecarts.filter(e => e > 0.01).length, cle = ecarts.join("|");
      if (!meilleur || score < meilleur.score){ meilleur = {score, ecarts, cle}; egalite = false; }
      else if (score === meilleur.score && cle !== meilleur.cle) egalite = true;
      return;
    }
    for (let k = 0; k < recap.length; k++) if (!pris.has(k)){ pris.add(k); attrib[i] = k; essayer(i + 1, pris, attrib); pris.delete(k); }
  };
  essayer(0, new Set(), []);
  if (!meilleur || egalite) return null;
  return recap.map((x, k) => ({taux: x.taux, montant: meilleur.ecarts[k]})).filter(x => x.montant > 0.01);
}
const texteTauxDuReste = r => r && r.length ? r.map(x => euros(x.montant) + " à " + nombre(x.taux, x.taux % 1 ? 1 : 0) + " %" + (NATURE_TAUX[x.taux] ? " (" + NATURE_TAUX[x.taux] + ")" : "")).join(" ; ") : "";

/* Sélectionne une catégorie dans une liste, en l'y ajoutant si elle n'existe pas encore (créée à l'enregistrement) */
function choisirDansSelection(sel, cat, sous){
  const v = cat + "|" + sous;
  if (![...sel.options].some(o => o.value === v)) sel.insertBefore(h("option", {value: v}, cat + " › " + sous), sel.lastChild);
  sel.value = v;
}

/* ---------- Dialogue ---------- */
/* Avec une pièce seule (opts.justificatif, demande du 30/11/2026) : la ventilation se prépare dès la reprise du ticket,
   sans attendre le relevé ; elle est gardée sur la pièce (ventilationPrevue) et reportée sur l'opération au
   rapprochement (lier, 11-rapprochement). */
async function ventilerDepuisTicket(op, opts){
  const surPiece = !!opts?.justificatif;
  const j = surPiece ? opts.justificatif : ticketDeOperation(op);
  if (!j) return message("Aucun ticket lu n'est rattaché à cette opération.", true);
  const p = propositionTicket(op, j);
  // Rien de lisible : la fenêtre s'ouvre quand même s'il y a une photo, pour saisir les articles en la lisant
  if (!p.lignes.length && j.sansPiece && !(surPiece ? j.ventilationPrevue : op.ventilation)?.length) return message("Le texte lu ne donne ni lignes d'articles ni récapitulatif de TVA utilisable, et aucune photo n'est jointe.", true);
  // Ventilation déjà faite (sur la pièce, ou sur l'opération) : la fenêtre la reprend telle quelle, pour la modifier,
  // au lieu de relire le ticket (constat du 30/11/2026)
  const dejaFaite = surPiece ? (j.ventilationPrevue || []) : (op.ventilation || []);
  // Articles gardés avec leur catégorie et qui font le total (21/12/2026 : ticket ventilé par un lot de corrections,
  // que l'auteur voulait revoir ligne à ligne) : la ventilation se rouvre article par article
  const arts = (j.articles || []).filter(a => a.categorie);
  const parArticles = dejaFaite.length && arts.length && arts.length === (j.articles || []).length && Math.abs(arts.reduce((s, a) => s + a.montant, 0) - p.total) < 0.011;
  const lignes = parArticles
    ? arts.map(a => ({libelle: a.libelle, montant: a.montant, code: "", categorie: a.categorie, sousCategorie: sousCategorieDuLivre(a.categorie, a.sousCategorie), quantite: a.quantite, poids: a.poids,
        source: "ajout", ajoutee: true, choisie: true, propose: a.categorie + "|" + a.sousCategorie}))
    : dejaFaite.length
    ? dejaFaite.map(x => ({libelle: x.natureExacte || "", montant: Math.round(Math.abs(x.montant) * 100) / 100, code: "", categorie: x.categorie, sousCategorie: x.sousCategorie || "",
        source: "ajout", ajoutee: true, choisie: true, dePart: true, propose: x.categorie + "|" + (x.sousCategorie || "")}))
    : p.lignes.map(l => Object.assign({}, l, {propose: l.categorie + "|" + l.sousCategorie}));
  const corps = h("div");
  const recapTexte = p.recap.length ? "Récapitulatif de TVA lu : " + p.recap.map(x => nombre(x.taux, x.taux % 1 ? 1 : 0) + " % " + euros(x.ttc) + (x.deduit ? " (déduit du total)" : "")).join(" · ") : "Pas de récapitulatif de TVA lisible.";
  corps.append(h("p", null, "Ticket de " + euros(p.total) + " : " + (parArticles ? "ventilation enregistrée, " + lignes.length + " article(s) ; vérifiez ou modifiez les montants et les catégories, puis « Ventiler » pour confirmer." : dejaFaite.length ? "ventilation enregistrée, " + lignes.length + " part(s) ; modifiez les montants ou les catégories au besoin, ou relisez la photo pour repartir du ticket." : "") + (dejaFaite.length ? "" : lignes.length ? lignes.length + " ligne(s) lue(s). Corrigez la catégorie des lignes au besoin ; les lignes d'une même catégorie forment une part." : "la lecture n'a rien donné d'utilisable. Saisissez les articles d'après la photo avec « Ajouter une ligne » ; le reste ira dans la catégorie choisie.")),
    h("p", {class: "note"}, recapTexte + (p.avertissement ? " " + p.avertissement : "")));
  const table = h("table", {class: "serre"});
  table.appendChild(h("tr", null, h("th", null, "Ligne lue"), h("th", {class: "num"}, "Montant"), h("th", null, "TVA"), h("th", null, "Catégorie")));
  const resteTd = h("td", {class: "num"}), ecart = h("p", {class: "note"});
  const reste = () => Math.round((p.total - lignes.reduce((s, l) => s + (l.montant || 0), 0)) * 100) / 100;
  const resteCat = {categorie: op.categorie, sousCategorie: op.sousCategorie};
  const resteSel = selectionCategorie(op.categorie, op.sousCategorie, {onchange: e => { const v = valeurCategorie(e.target); if (v.categorie) Object.assign(resteCat, v); }});
  const tauxNote = h("div", {class: "note"}), tauxTd = h("td", null, resteSel, tauxNote);
  const majReste = () => { const r = reste(); resteTd.textContent = euros(r); resteTd.className = "num" + (r < -0.004 ? " neg" : "");
    const tr = texteTauxDuReste(tauxDuReste(lignes, p.recap)); tauxNote.textContent = tr ? "dont " + tr : "";
    ecart.textContent = r < -0.004 ? "Les lignes dépassent le total de " + euros(-r) + " (remise non lue, ou montant mal lu) : l'écart est déduit de la catégorie choisie pour le reste. Corrigez un montant s'il est mal lu (0 pour écarter une ligne)." : ""; };
  const ligneReste = h("tr", null, h("td", {class: "note"}, "Reste non lu ou non détaillé"), resteTd, h("td"), tauxTd);
  const rendreLigne = l => {
    const sc = selectionCategorie(l.categorie, l.sousCategorie, {onchange: e => { const v = valeurCategorie(e.target); if (!v.categorie) return; Object.assign(l, v); l.choisie = true; l.corrigee = (l.categorie + "|" + l.sousCategorie) !== l.propose; }});
    // Montant modifiable : un chiffre mal lu (« 6,46 » pour 0,46) se corrige ici
    const mt = h("input", {type: "text", value: l.montant ? nombre(l.montant) : "", placeholder: "0,00", style: {width: "5.5rem"}, oninput: e => { l.montant = lireMontant(e.target.value) || 0; majReste(); }});
    // Ligne ajoutée à la main (article que la lecture a manqué, lu sur la photo) : libellé saisi, pas retenu au lexique
    const lib = l.ajoutee ? h("input", {type: "text", value: l.libelle, placeholder: "article", style: {width: "11rem"}, oninput: e => {
      l.libelle = e.target.value;
      const c = !l.choisie && categorieArticle(l.libelle);
      if (c){ Object.assign(l, {categorie: c.categorie, sousCategorie: c.sousCategorie}); choisirDansSelection(sc, c.categorie, c.sousCategorie); }
    }}) : l.libelle + (l.source === "appris" ? " ·" : "");
    table.insertBefore(h("tr", null, h("td", null, lib), h("td", {class: "num"}, mt), h("td", null, l.code || ""), h("td", null, sc)), ligneReste);
    return mt;
  };
  table.appendChild(ligneReste);
  for (const l of lignes) rendreLigne(l);
  majReste();
  const ajouter = h("button", {class: "mini", onclick: () => {
    const l = {libelle: "", montant: 0, code: "", categorie: op.categorie, sousCategorie: op.sousCategorie, source: "ajout", ajoutee: true, propose: op.categorie + "|" + op.sousCategorie};
    lignes.push(l); rendreLigne(l).focus();
  }}, "Ajouter une ligne");
  // Relecture de la photo sur le PC (30/11/2026) : la lecture du téléphone échoue souvent (ticket couché, deux tickets
  // sur la photo) ; le PC relit la photo gardée, dans les trois sens, et garde la lecture qui donne le plus d'articles
  const relire = !j.sansPiece ? h("button", {class: "mini", onclick: async () => {
    relire.disabled = true; relire.textContent = "Relecture en cours (jusqu'à une minute)…";
    try {
      const r = await relireTicketPourVentiler(j, p.total);
      if (!r){ message("La relecture n'a pas trouvé d'articles : saisissez-les d'après la photo.", true); relire.disabled = false; relire.textContent = "Relire la photo sur ce PC"; return; }
      j.texteRelu = r.texte; enregistrer("justificatifs", j);
      message(r.n + " article(s) lu(s) en relisant la photo" + (r.angle ? " (tournée de " + r.angle + "°)" : "") + ".");
      fermerDialogueCourant && fermerDialogueCourant(false);
      setTimeout(() => ventilerDepuisTicket(op, opts), 50);
    } catch (e){ message("Relecture impossible : " + e.message, true); relire.disabled = false; relire.textContent = "Relire la photo sur ce PC"; }
  }}, lignes.length ? "Relire la photo sur ce PC" : !(j.texteOCR || "").trim() ? "Lire le ticket sur ce PC (rien n'a encore été lu)" : "Relire la photo sur ce PC (le téléphone n'a pas lu les articles)") : null;
  const droite = h("div", {style: {flex: "1 1 30rem", minWidth: 0}});
  droite.append(...corps.childNodes, table, h("p", {class: "outils"}, ajouter, relire), ecart, h("p", {class: "note"}, "Les lignes dont vous changez la catégorie sont retenues pour les prochains tickets (· = déjà appris). Une ligne manquée se lit sur la photo et s'ajoute à la main. Rien n'est enregistré avant « Ventiler »."));
  // Photo du ticket à côté des lignes (demande du 29/11/2026 : plus sûr que de deviner une écriture mal lue) ;
  // un clic l'agrandit ou la ramène à la largeur de la colonne
  const piece = !j.sansPiece ? await lirePiece(j.id).catch(() => null) : null;
  let url = "";
  // PDF scanné : ses pages rendues en image s'affichent comme une photo (lien vers le PDF gardé au-dessus des lignes)
  const imagePiece = piece && piece.mime === "application/pdf" && pdfSansTexte(j.texteOCR) ? await imagePdf(piece.octets, 2000).then(o => ({mime: "image/jpeg", octets: o})).catch(() => null) : piece;
  if (imagePiece && /^image\//.test(imagePiece.mime)){
    url = URL.createObjectURL(new Blob([imagePiece.octets], {type: imagePiece.mime}));
    const img = h("img", {src: url, alt: "Ticket", title: "Cliquer pour agrandir", style: {width: "100%", cursor: "zoom-in", display: "block"}});
    img.addEventListener("click", () => { const g = img.style.width === "100%"; img.style.width = g ? "220%" : "100%"; img.style.cursor = g ? "zoom-out" : "zoom-in"; });
    corps.append(h("div", {style: {flex: "0 1 24rem", maxHeight: "75vh", overflow: "auto", background: "#fff", border: "1px solid var(--filet-clair)"}}, img));
  } else if (piece && piece.mime === "application/pdf"){
    url = URL.createObjectURL(new Blob([piece.octets], {type: piece.mime}));
    droite.prepend(h("p", null, h("a", {href: url, target: "_blank", rel: "noopener"}, "Ouvrir le ticket (PDF)")));
  }
  if (imagePiece !== piece) droite.prepend(h("p", null, h("a", {href: URL.createObjectURL(new Blob([piece.octets], {type: piece.mime})), target: "_blank", rel: "noopener"}, "Ouvrir le PDF")));
  corps.append(droite);
  Object.assign(corps.style, {display: "flex", gap: "1rem", alignItems: "flex-start", flexWrap: "wrap"});
  // Fenêtre élargie le temps de ce dialogue (photo + lignes)
  const fen = $("dialogue"), largeurAvant = fen.style.maxWidth;
  setTimeout(() => { fen.style.maxWidth = url ? "min(86rem, 96vw)" : ""; }, 0);
  const ok = await dialogue({titre: "Ventiler depuis le ticket", corps, large: true, actions: [{libelle: "Annuler", classe: "discret", valeur: false},
    {libelle: "Ventiler", classe: "primaire", action: () => {
      // Refusé seulement si l'écart dépasse ce qui reste dans la catégorie de l'opération (une part deviendrait un crédit)
      if (partsDepuisLignes(op, lignes.filter(l => l.montant), reste(), resteCat).some(x => x.montant > 0.004)){ message("Les lignes dépassent trop le total : corrigez un montant mal lu.", true); return false; }
      return true; }}]});
  fen.style.maxWidth = largeurAvant; if (url) URL.revokeObjectURL(url);
  if (!ok) return;
  const parts = partsDepuisLignes(op, lignes.filter(l => l.montant), reste(), resteCat);
  for (const x of parts) ajouterCategorieSilencieuse(x.categorie, x.sousCategorie);
  retenirArticles(j, lignes);
  if (surPiece){
    if (parts.length > 1) j.ventilationPrevue = parts;
    else { delete j.ventilationPrevue; Object.assign(j, {categorie: parts[0].categorie, sousCategorie: parts[0].sousCategorie}); }
    enregistrer("justificatifs", j);
    const n = apprendreLexique(lignes);
    message("Ventilation préparée : " + parts.length + " part(s), reportée sur l'opération au rapprochement" + (n ? " ; " + n + " libellé(s) retenu(s)." : "."));
    return rafraichirEcran();
  }
  op.ventilation = parts.length > 1 ? parts : undefined;
  if (!op.ventilation){ delete op.ventilation; Object.assign(op, {categorie: parts[0].categorie, sousCategorie: parts[0].sousCategorie}); }
  enregistrer("operations", op);
  const n = apprendreLexique(lignes);
  message("Ventilation enregistrée : " + parts.length + " part(s)" + (n ? " ; " + n + " libellé(s) retenu(s) pour les prochains tickets." : "."));
  rafraichirEcran();
}

/* Relit la photo gardée d'un ticket sur le PC, dans les trois sens (droite, quart de tour à gauche et à droite), sur la
   photo entière (sans recadrage : deux tickets côte à côte restent lisibles), agrandie ; garde la lecture qui donne le
   plus d'articles sans dépasser le total. Rend {texte, n, angle} ou null. */
async function relireTicketPourVentiler(j, total){
  const piece = await lirePiece(j.id);
  if (!piece) return null;
  // Ticket en plusieurs morceaux (photos ou pages) : chacun relu à part, puis les textes rejoints
  if ((j.morceaux || []).length > 1 && /^image\//.test(piece.mime)){
    const lus = []; for (const b of await decouperPiece(piece, j.morceaux)) lus.push({texte: (await lireMorceau(b)).texte});
    const texte = joindreTextesMorceaux(lus.map(x => x.texte)), art = lignesArticles(texte, total);
    return art.length ? {texte, n: art.length, angle: 0} : null;
  }
  // PDF scanné, déposé avant le 21/12/2026 ou sans couche de texte : ses pages sont rendues en image, puis lues
  const image = piece.mime === "application/pdf" ? {mime: "image/jpeg", octets: await imagePdf(piece.octets)} : piece;
  if (!/^image\//.test(image.mime)) return null;
  const img = await createImageBitmap(new Blob([image.octets], {type: image.mime}));
  const moteur = await chargerOcr();
  let meilleur = null;
  try {
    // Scan d'un ticket trop long, posé en deux morceaux côte à côte (21/12/2026) : le mode « une colonne » (4) n'en lit
    // qu'un morceau (12 articles sur 23 à l'essai) ; la lecture de l'import (image nettoyée, mise en page automatique)
    // en lit 22. Les deux sont essayées ; le scan est droit, pas de rotation.
    // Une image aussi : depuis le 21/12/2026, un PDF scanné est enregistré comme l'image rendue de ses pages, et le mode
    // une colonne n'y lisait qu'un morceau (constat sur le ticket réel : 7 lignes gardées sur 23)
    const pdf = piece.mime === "application/pdf";
    {
      const texte = (await lireTicket(new Blob([image.octets], {type: image.mime}), null, {toutesPasses: true})).texte || "";
      const art = lignesArticles(texte, total), s = somme(art, a => a.montant);
      if (art.length && s <= total + 0.05) meilleur = {texte, n: art.length, angle: 0};
    }
    await moteur.setParameters({tessedit_pageseg_mode: "4"});
    for (const angle of pdf ? [0] : [0, 90, 270]){
      const k = Math.min(2.5, 2400 / Math.max(img.width, img.height));
      const w = Math.round(img.width * k), hh = Math.round(img.height * k);
      const c = document.createElement("canvas");
      [c.width, c.height] = angle ? [hh, w] : [w, hh];
      const x = c.getContext("2d"); x.imageSmoothingQuality = "high";
      x.translate(c.width / 2, c.height / 2); x.rotate(angle * Math.PI / 180); x.drawImage(img, -w / 2, -hh / 2, w, hh);
      const d = x.getImageData(0, 0, c.width, c.height), q = d.data, g = new Float32Array(c.width * c.height);
      for (let i = 0, kk = 0; i < q.length; i += 4, kk++) g[kk] = 0.299 * q[i] + 0.587 * q[i + 1] + 0.114 * q[i + 2];
      const e = etirerGris(g);
      for (let i = 0, kk = 0; kk < e.length; i += 4, kk++){ q[i] = q[i + 1] = q[i + 2] = e[kk]; q[i + 3] = 255; }
      x.setTransform(1, 0, 0, 1, 0, 0); x.putImageData(d, 0, 0);
      const r = await moteur.recognize(c);
      const texte = r.data.text || "";
      const art = lignesArticles(texte, total);
      const s = somme(art, a => a.montant);
      const n = s <= total + 0.05 ? art.length : 0;
      if (n && (!meilleur || n > meilleur.n)) meilleur = {texte, n, angle};
    }
  } finally { await moteur.setParameters({tessedit_pageseg_mode: "3"}).catch(() => {}); }
  return meilleur;
}
