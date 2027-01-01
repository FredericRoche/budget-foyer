/* ================= Suite de contrôle (adresse ?autotest) =================
   Porte sur la logique pure et sur des livres fictifs créés en mémoire :
   aucune donnée réelle n'est lue ni modifiée. */

async function autotest(){
  const cas = [];
  const v = (nom, obtenu, attendu) => cas.push({nom, ok: JSON.stringify(obtenu) === JSON.stringify(attendu), obtenu, attendu});
  const vrai = (nom, cond, detail) => cas.push({nom, ok: !!cond, obtenu: detail ?? cond, attendu: true});
  const memoire = {LIVRE, session: Object.assign({}, SESSION), modifie: LIVRE_MODIFIE};
  const sauvegardePlanifiee = planifierSauvegarde;
  try {
    planifierSauvegarde = () => {};   // aucun enregistrement réel pendant les essais
    LIVRE = livreVide("Essai");

    /* --- Lectures de base --- */
    v("montant français", lireMontant("1 234,56"), 1234.56);
    v("montant point de milliers", lireMontant("356.973,29"), 356973.29);
    v("montant négatif", lireMontant("-206,38"), -206.38);
    v("date française", lireDate("31/03/2027"), "2027-03-31");
    v("date Amex mm/jj", lireDate("10/12/2026", "mj"), "2026-10-12");
    v("dernier jour ouvré (samedi 31/07/2027 → vendredi 30)", dernierJourOuvre("2027-07-10"), "2027-07-30");
    v("clé de libellé", cleLibelle("PRLV SEPA BOUCHERIE DU PONT 12/03 CAMPAGNE 123456"), "BOUCHERIE DU PONT CAMPAGNE");

    /* --- Export LCL du compte : soldes, lignes carte doublées --- */
    const csv = ["01/03/2027;10000,00;;09999 000099Z", "02/03/2027;-50,00;Virement;;PRLV SEPA EAU EXEMPLE;;;", "05/03/2027;-12,30;Carte;;CAFE TEST PARIS;;5812;Alimentation:Restaurant",
      "05/03/2027;-12,30;Carte;;CAFE TEST PARIS;;5812;Alimentation:Restaurant",
      "09/03/2027;2000,00;Virement;;;VIR CAISSE RETRAITE TEST;;", "30/03/2027;11950,00;;09999 000099Z"].join("\r\n");
    const lu = lireCsv("T_cpte_09999_000099Z_du_01-03-2027_au_30-03-2027.csv", csv);
    v("CSV LCL reconnu", lu.genre, "compte");
    v("CSV LCL : lignes", lu.lignes.length, 4);
    v("ceil(n/2) : 2 lignes identiques → 1", dedoublonnerCartesLcl(lu.lignes.filter(l => l.type === "Carte")).gardees.length, 1);
    v("ceil(n/2) : 3 lignes identiques → 2", dedoublonnerCartesLcl([1, 2, 3].map(() => ({date: "2027-03-05", montant: -1, libelle: "X"}))).gardees.length, 2);
    const cj = enregistrer("comptes", {nom: "Joint essai", type: "courant", banque: "LCL", numero: "000099Z"});
    modifierParametres({compteTresorerie: cj.id});
    const prep = preparerReleve(lu, cj);
    v("contrôle du solde hors cartes", prep.controles[0].ok, true);
    appliquerReleve(prep);
    v("réimport : zéro nouvelle ligne", preparerReleve(lireCsv("x_du_01-03-2027_au_30-03-2027.csv", csv), cj).nouvelles.length, 0);

    /* --- Export « encours » d'une carte, puis facture --- */
    const csvCarte = ["28/02/2027;45,40;;09999 000099Z", "03/03/2027;-33,10;Carte;;LIBRAIRIE TEST PARIS;;5942;Loisirs/culture", "05/03/2027;-12,30;Carte;;CAFE TEST PARIS;;5812;Alimentation:Restaurant", "27/03/2027;0;;09999 000099Z"].join("\n");
    const luc = lireCsv("T_cpte_09999_000099Z_carte_Carte_Premier_X333_du_28-02-2027_au_27-03-2027.csv", csvCarte);
    {
      // Export CSV Amex enregistré dans Excel : une seule colonne contenant les lignes CSV
      const ux = amexCsvDansFeuille("amex.xlsx", [["Date,Description,Montant"], ["10/31/2026,RELAIS ESSAI,\"87,00\""], ["10/19/2026,AVOIR ESSAI,\"-6,99\""], [null]]);
      v("export Amex CSV enregistré en Excel reconnu", [ux?.genre, ux?.carte, ux?.lignes.length, ux?.lignes[0].date, ux?.lignes[0].montant, ux?.lignes[1].montant], ["carte", "AMEX", 2, "2026-10-31", -87, 6.99]);
    }
    v("export carte reconnu",[luc.genre, luc.carte, luc.controle.ok], ["carte", "X333", true]);
    const carte = enregistrer("comptes", {nom: "Carte X333", type: "carte", banque: "LCL", carte: "X333", compteDebit: cj.id});
    const pc = preparerReleve(luc, carte);
    v("ligne déjà venue du compte : réattribuée", pc.reattribuees.length, 1);
    appliquerReleve(pc);
    const facture = reconnaitrePdf("CB_FACTURE_RETRAIT_DT_DIFFERE_31-03-2027.pdf", "Détails de l'opération\nMontant -45,40 €\nDétails RELEVE CB AU 27/03/27\nDate de l'opération 31/03/2027\nDate de valeur 31/03/2027\nNature de l'opération CB FACTURE/RETRAIT DT DIFFERE", null);
    v("facture PDF lue", [facture.genre, facture.montant, facture.arrete, facture.dateDebit], ["facture_cb", 45.4, "2027-03-27", "2027-03-31"]);
    const pf = preparerFacture(facture, cj);
    v("facture = somme des achats de la période (aucun écart)", pf.ecart, 0);
    appliquerFacture(pf);
    vrai("achats marqués débités le 31/03", vivants("operations").filter(o => o.compte !== cj.id && o.date <= "2027-03-27").every(o => o.dateDebit === "2027-03-31"));

    /* --- Amex CSV --- */
    const amex = lireCsv("activity.csv", 'Date,Description,Montant\n03/14/2027,RESTAURANT TEST PARIS,"84,50"\n03/20/2027,PRELEVEMENT AUTOMATIQUE,"-84,50"\n');
    v("Amex : date mm/jj et signe", [amex.lignes[0].date, amex.lignes[0].montant, amex.lignes[1].montant], ["2027-03-14", -84.5, 84.5]);

    /* --- Fenêtre de dialogue : « Annuler » ferme et rend false --- */
    {
      const pr = dialogue({titre: "essai", corps: h("p", null, "x"), actions: [{libelle: "Annuler", classe: "discret", valeur: false}, {libelle: "OK", classe: "primaire", valeur: true}]});
      document.querySelector("#dialogue .actions button").click();
      v("dialogue : Annuler ferme et rend false", [await pr, $("voile").hidden], [false, true]);
      // demander() : « Annuler » (valeur null) ne doit pas devenir true, qui créait une sous-catégorie « true ».
      const pa = demander("essai", "x", "texte");
      document.querySelector("#dialogue .actions button").click();
      const pv = demander("essai", "x", "texte");
      document.querySelector("#dialogue .actions button.primaire").click();
      v("demander : Annuler rend null, Valider le texte", [await pa, await pv, $("voile").hidden], [null, "texte", true]);
    }
    /* --- Reprise d'historique : date de débit estimée des achats carte, encours à venir --- */
    {
      const avant = LIVRE; LIVRE = livreVide("Essai reprise");
      const cc = enregistrer("comptes", {nom: "Joint", type: "courant", banque: "LCL"});
      const kl = enregistrer("comptes", {nom: "Cartes", type: "carte", banque: "LCL", carte: "LCL-NV", compteDebit: cc.id});
      const ka = enregistrer("comptes", {nom: "Amex", type: "carte", banque: "Amex", carte: "AMEX", compteDebit: cc.id});
      const op = (compte, date, montant, libelle) => enregistrer("operations", {compte, date, dateDebit: date, montant, libelle, origine: "reprise"});
      const l1 = op(kl.id, "2027-02-10", -20, "A"), l2 = op(kl.id, "2027-02-25", -5, "B"), l3 = op(kl.id, "2027-03-10", -7, "C");
      const a0 = op(ka.id, "2027-01-02", -99, "relevé antérieur incomplet");
      const a1 = op(ka.id, "2027-01-20", -30, "D"), a2 = op(ka.id, "2027-02-02", -10, "E"), a3 = op(ka.id, "2027-02-09", -15, "F");
      op(cc.id, "2027-01-12", -250, "PRLV SEPA AMERICAN EXPRESS"); op(cc.id, "2027-02-12", -40, "PRLV SEPA AMERICAN EXPRESS"); op(cc.id, "2027-03-15", 0, "fin des données");
      estimerDebitsCartes();
      v("reprise LCL : débit au dernier jour ouvré, puis à venir", [l1.dateDebit, l2.dateDebit, l3.dateDebit], ["2027-02-26", null, null]);
      v("reprise Amex : achats soldés par le prélèvement, suivant à venir", [a0.dateDebit, a1.dateDebit, a2.dateDebit, a3.dateDebit], ["2027-01-12", "2027-02-12", "2027-02-12", null]);
      v("facture LCL : achats arrêtés deux jours ouvrés avant", finPeriodeCarte("2026-09-30"), "2026-09-28");
      v("Amex : arrêté en cours de journée (dernier jour pris en partie)", (suiteSoldee([{date: "2027-01-05", montant: -5}, {date: "2027-01-05", montant: -7}, {date: "2027-01-06", montant: -4}, {date: "2027-01-06", montant: -3}], 1500) || []).map(o => o.montant), [-5, -7, -3]);
      v("reprise : correction idempotente", estimerDebitsCartes(), 0);
      LIVRE = avant;
    }

    /* --- Classement : règle, puis apprentissage --- */
    enregistrer("regles", {nom: "eau", contient: "EAU EXEMPLE", categorie: "Logement", sousCategorie: "Eau", lieu: "Autres", priorite: 10, active: true});
    v("règle appliquée", proposerClassement({libelle: "PRLV SEPA EAU EXEMPLE", montant: -50, date: "2027-04-02"}).categorie, "Logement");
    const opL = vivants("operations").find(o => /LIBRAIRIE/.test(o.libelle));
    Object.assign(opL, {categorie: "Culture et loisirs", sousCategorie: "Livres, sorties, jeux", lieu: "Autres"}); validerClassement(opL, true);
    const p2 = proposerClassement({libelle: "LIBRAIRIE TEST PARIS", montant: -9, date: "2027-04-03"});
    v("correction mémorisée par le commerçant", [p2.categorie, p2.origine, p2.sur], ["Culture et loisirs", "commercant", true]);

    /* --- Chiffrement --- */
    const cle = await nouvelleCleDonnees();
    const env = await creerEnveloppe("phrase de passe d'essai", cle);
    const octets = await chiffrerLivre({format: "budget-foyer", essai: 42}, cle, env);
    const cle2 = await ouvrirEnveloppe("phrase de passe d'essai", env, false);
    v("chiffrement aller-retour", (await dechiffrerLivre(octets, cle2)).essai, 42);
    let refuse = false; try { await ouvrirEnveloppe("mauvais mot de passe", env); } catch (e){ refuse = true; }
    vrai("mauvais mot de passe refusé", refuse);
    vrai("le fichier ne contient pas le texte en clair", !dec.decode(octets).includes("essai"));
    {
      // Changement de mot de passe : seule l'enveloppe change, la clé de données (gardée par les appareils « se souvenir ») reste valable
      const env2 = await creerEnveloppe("nouvelle phrase de passe d'essai", cle);
      const oct2 = await chiffrerLivre({format: "budget-foyer", essai: 43}, cle, env2);
      v("mot de passe changé : nouvelle enveloppe lue dans l'en-tête, même clé de données", [JSON.stringify(lireEnTete(oct2).enveloppe) === JSON.stringify(env2), (await dechiffrerLivre(oct2, cle2)).essai], [true, 43]);
    }
    const paire = await nouvellePaireBoite(), autre = await nouvellePaireBoite();
    const depot = await chiffrerPourBoite({montant: "12,30"}, paire.publique);
    v("boîte : le PC lit la saisie", (await dechiffrerBoite(depot, paire.privee)).montant, "12,30");
    let illisible = false; try { await dechiffrerBoite(depot, autre.privee); } catch (e){ illisible = true; }
    vrai("boîte : illisible sans la clé privée du foyer (le téléphone ne peut pas relire)", illisible);

    /* --- Fusion de deux appareils --- */
    const base = livreVide("F"); base.operations = {a: {id: "a", libelle: "A", maj: 1, app: "x"}, b: {id: "b", libelle: "B", maj: 1, app: "x"}};
    const pc1 = JSON.parse(JSON.stringify(base)), pc2 = JSON.parse(JSON.stringify(base));
    pc1.operations.a = {id: "a", libelle: "A modifiée à Paris", maj: 5, app: "paris"};
    pc2.operations.b = {id: "b", libelle: "B modifiée à Campagne", maj: 6, app: "campagne"};
    pc2.operations.a = {id: "a", libelle: "A modifiée à Campagne, plus tard", maj: 7, app: "campagne"};
    const f = fusionnerLivres(pc1, pc2).livre;
    v("fusion : modifications différentes conservées", f.operations.b.libelle, "B modifiée à Campagne");
    v("fusion : même enregistrement, le plus récent l'emporte", f.operations.a.libelle, "A modifiée à Campagne, plus tard");

    /* --- Synchronisation avec conflit (adaptateur simulé) --- */
    const sim = adaptateurSimule();
    const e0 = await sim.ecrire("budget.chiffre", new Uint8Array([1]));
    await sim.ecrire("budget.chiffre", new Uint8Array([2]), e0);
    let conflit = false; try { await sim.ecrire("budget.chiffre", new Uint8Array([3]), e0); } catch (e){ conflit = !!e.conflit; }
    vrai("écriture refusée si le fichier a changé (étiquette)", conflit);
    {
      // Dépôts repris du téléphone : retirés après 30 jours si la pièce est sur le stockage (ou s'il n'y en a pas)
      const sb = adaptateurSimule(), vieux = ajouterJours(aujourdhui(), -40), recent = ajouterJours(aujourdhui(), -5);
      const nA = vieux + "T10-00-00-000Z-essai-a.chiffre", nB = vieux + "T11-00-00-000Z-essai-b.chiffre", nC = recent + "T10-00-00-000Z-essai-c.chiffre";
      for (const n of [nA, nB, nC]) await sb.ecrire("boite/traitees/" + n, new Uint8Array([1]));
      const ja = enregistrer("justificatifs", {type: "ticket", date: vieux, montant: 1, saisie: nA, statut: "a_rapprocher", operations: []});
      const jb = enregistrer("justificatifs", {type: "ticket", date: vieux, montant: 2, saisie: nB, statut: "a_rapprocher", operations: []});
      await sb.ecrire("justificatifs/" + ja.id + ".chiffre", new Uint8Array([1]));
      await idbEcrire("file", "piece:" + jb.id, true);   // pièce de B pas encore envoyée : son dépôt est gardé
      const nb = await purgerBoiteTraitees(30, sb);
      const reste = (await sb.lister("boite/traitees")).map(f => f.nom).sort();
      v("boîte : dépôts repris de plus de 30 jours retirés, sauf pièce non encore envoyée ou dépôt récent", [nb, reste], [1, [nB, nC].sort()]);
      await idbSuppr("file", "piece:" + jb.id); supprimer("justificatifs", ja.id); supprimer("justificatifs", jb.id);
    }

    /* --- Lecture de tickets --- */
    {
      const f1 = extraireTicket("FACTURE\nN°D99-001\nDate de création : 13/10/2026\nDESIGNATION Quantité Total HT\nTOTAL NET 1070 € .\nTVA non applicable");
      const f2 = extraireTicket("Facture\nn°\nDate\n12/10/2026\nMontant à régler HT\n3 560 €\nTVA 20%\n712 €\nMontant à régler TTC\n4 272 €\nIBAN\nFR76 0000 0000 0000 0000 0000 000");
      const fp = enregistrer("commercants", {nom: "Dupont Architecte Essai", alias: [], stats: {}, natures: {}, categorie: "Travaux essai", sousCategorie: "Études"});
      const tk = extraireTicket("Jean Dupont, architecte essai\nFacture\nn° Date\n2 6 – 0 7 – 10 2 12 / 10 /202 6\nMontant à régler TTC\n980 €");
      v("facture : date fragmentée et fournisseur nommé dans le texte", [tk.date, commercantPourTicket(tk)?.id === fp.id], ["2026-10-12", true]);
      {
        // Dates mal lues sur les tickets photographiés (analyse du 04/12/2026) : année fausse, heure collée à l'année
        // courte, ISO, séparateur perdu, année tronquée, date de validité, prix pris pour une date
        const d = ajouterJours(aujourdhui(), -3), jj = d.slice(8, 10), mm = d.slice(5, 7), aa = d.slice(0, 4);
        const autre = ajouterJours(aujourdhui(), -40), lu = t => extraireTicket("ESSAI\nTOTAL 12,30\n" + t).date;
        v("tickets : dates mal lues reprises ; validité et prix écartés",
          [lu("LE " + jj + "/" + mm + "/2076 A 10:22:38"), lu("Date : " + jj + "/" + mm + "/" + aa.slice(2) + " 11:01"), lu("Date: " + d + " 14:12:46"),
           lu("Heure: " + jj + " " + mm + "-" + aa + " 153239"), lu("LE " + jj + "/" + mm + "/2 _ A 10:51"),
           lu("Points à utiliser avant le " + dateFr(autre) + "\nLe " + jj + "/" + mm + "/2006 à 09 20-04"), lu("T1 3.05 Eur\nREMISE 1.05")],
          [d, d, d, d, d, d, null]);
      }
      {
        // Titre du document et qualité de l'émetteur écartés ; le site donne le nom à défaut
        const rel = extraireTicket(["RELEVES INDIVIDUELS PAR REPARTITION", "Administrateur de Biens", "1 rue Essai", "SAS au capital de 1 000 €", "www.gerance-essai.com", "Total : 100,00"].join("\n"));
        const avis = extraireTicket(["AVIS D'ECHEANCE", "Cabinet Essai Gestion", "Total : 100,00"].join("\n"));
        v("raison sociale : titre de document et qualité de l'émetteur écartés", [rel.raisonSociale, avis.raisonSociale], ["Gerance Essai", "Cabinet Essai Gestion"]);
      }
      {
        // L'adresse du client (« avenue de Valence, Paris ») ne doit pas faire reconnaître une boutique dont l'alias n'est fait que de lieux
        const fc = enregistrer("commercants", {nom: "Traiteur essai (place essai)", alias: ["RPG ST VALENCE PARIS"], stats: {}, natures: {}, categorie: "Alimentation"});
        const fh = extraireTicket("Hebergeur Essai Network SA\nFacture N° 12345\nClient : Jean Dupont\n10 avenue de Valence\n75005 Paris\nTotal TTC 13,68 €");
        const fh2 = Object.assign({}, fh, {raisonSociale: "Hebergeur Essai Network SA", enseigne: "Hebergeur Essai Network SA"});
        v("fournisseur : reconnaissance sûre (alias) distinguée de la supposition (texte)", [commercantSur({raisonSociale: "RPG ST VALENCE PARIS"}, [fc])?.id === fc.id, commercantSur({raisonSociale: "Autre nom"}, [fc])], [true, null]);
        v("facture : l'adresse du client ne désigne pas un commerçant", [commercantDansTexte(fh.texte, [fc]), commercantPourTicket(fh2, [fc])], [null, null]);
        supprimer("commercants", fc.id);
      }
      {
        // Lecture des tickets (cas mesurés le 07/11/2026 sur des pièces réelles, reproduits avec des noms fictifs)
        const nl = String.fromCharCode(10), lire = (...l) => extraireTicket(l.join(nl)).montant;
        v("lecture : facturette, montant « EUR » plutôt qu'un article en € ou un reçu mal lu",
          lire("CARTE BANCAIRE", "SANS CONTACT", "LE 07/11/26 A 10:37:34", "EPICERIE ESSAI", "2,95 € ART", "MONTANT", "20,60 EUR", "TOTAL RECU:260,60", "TICKET CLIENT"), 20.6);
        v("lecture : « Total: 104 44 » (virgule perdue)", lire("POISSONNERIE ESSAI", "SAUMON 0,330 kg 29,63 €", "Articles: 5 Total: 104 44"), 104.44);
        v("lecture : « Total Avantages » écarté", lire("LIBRAIRIE ESSAI", "REMISE ADHERENT 1,05€", "Total Avantages 4,64€", "TOTAL 154.13€", "8 Article(s)"), 154.13);
        v("lecture : « Total TTC (tva incl.) » retenu, en-tête de TVA écarté", [lire("PRESSING ESSAI", "1,00 NETTOYAGE MANTEAU 18,00", "Total TTC (tva incl.) 18.00", "Mont total HT : 15.00"),
          lire("CAVE ESSAI", "Total TTC : 142.00€", "Total TVA : 23.67€", "Tx TVA HT TTC TVA", "(1) 20.008 118.33 142.00 23.67")], [18, 142]);
        v("lecture : total HT + TVA l'emporte sur un total mal lu présent ailleurs", lire("CAVE ESSAI", "Total TTC - 36.60€", "Total HT : 30.00€", "Total TVA : 6.00€", "CB 36.00€"), 36);
        {
          // Préparations de secours : un trait sombre sur un fond qui s'assombrit (ombre) reste noir, le fond blanc
          const w = 64, hh = 16, g = new Float32Array(w * hh);
          for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) g[y * w + x] = (x >= 30 && x < 34) ? 40 + x : 220 - x * 2;
          const sa = seuilAdaptatif(g, w, hh), eg = etirerGris(g);
          v("lecture : seuil adaptatif (ombre) et gris étiré", [sa[8 * w + 31], sa[8 * w + 5], sa[8 * w + 60], Math.round(Math.min(...eg)), Math.round(Math.max(...eg))], [0, 255, 255, 0, 255]);
        }
        v("lecture : lettres prises pour des chiffres (« Z0.40 »)", [lire("SUPERETTE ESSAI", "- A PAYER - Z0.40EU1"), reparerMontantsOcr("TOTAL 1O,5O")], [20.4, "TOTAL 10,50"]);
        const fx = [{id: "a", nom: "La Mirandelle Essai", alias: ["LA MIRANDELLE ESSAI"], categorie: ""}, {id: "b", nom: "Boucherie Valmont Essai", alias: ["BOUCHERIE VALMONT"], categorie: ""},
          {id: "c", nom: "Magasin Essai Villeessai", alias: ["VILLEESSAI"], categorie: ""}, {id: "d", nom: "Cave Essai Villeessai", alias: [], categorie: ""}, {id: "e", nom: "Tenard", alias: [], categorie: ""}];
        const quel = (t, type) => commercantPourTicket(Object.assign(extraireTicket(t), type ? {type} : {}), fx)?.id || null;
        {
          // Ticket de supermarché net (07/11/2026) : articles en « EUR », « MONTANT DU », « pour échange », date avec l'heure en bas
          const auj = aujourdhui(), fr = d => d.slice(8, 10) + "/" + d.slice(5, 7) + "/" + d.slice(0, 4), avant = ajouterJours(auj, -6);
          const tk = extraireTicket(["SUPERMARCHE ESSAI", "SAS ESSAI 5", "TEL: " + fr(avant).replace(/\//g, "."), "BISCUITS 1,48 EUR A", "THE 2,11 EUR A", "MONTANT DU 15,40 EUR",
            "AMERICAN EXPRESS 15,40 EUR", "TOTAL ELIGIBLE TRD 15,40 EUR", "A RENDRE 0,00 EUR", "18:00:16 " + fr(auj).replace(/^0/, ""), "TICKET A CONSERVER POUR ECHANGE"].join(nl));
          const fe = [{id: "x", nom: "Echeance Mensuelle Essai", alias: [], categorie: ""}, {id: "y", nom: "Echeance Pret Essai", alias: [], categorie: "Crédit"}];
          v("lecture : ticket net, montant dû (pas le premier article), date imprimée avec l'heure, « échange » ne désigne pas « échéance »",
            [tk.montant, tk.date, tk.heure, commercantPourTicket(tk, fe)], [15.4, auj, "18:00", null]);
        }
        {
          // Logo illisible : l'en-tête lu est du bruit, la raison sociale (alias) figure plus bas sur une ligne à part
          const fa = [{id: "s", nom: "Supermarche Essai Centre", alias: ["SAS ESSAIRIVE 5"], categorie: ""}];
          const ta = extraireTicket(["MURS U AL LILIEGS VENOUS", "SAS ESSAIRIVE 5", "9 BOULEVARD ESSAI", "MONTANT DU 15,40 EUR"].join(nl));
          v("fournisseur : alias imprimé sur une autre ligne que l'en-tête lu", commercantPourTicket(ta, fa)?.id, "s");
        }
        {
          // Moitié haute du ticket perdue à la lecture : ni « MONTANT » ni total sûr ; le montant en EUR répété l'emporte
          // sur le numéro de version de la caisse ; « Nombre d'articles vendus= 6 » n'est pas un nom de fournisseur
          const tm = extraireTicket(["Nombre d'articles vendus= 6", "TOTAL ELIGIBLE TRO 15,40 EUR", "A RENDRE 0,00 EUR", "ESPECES 0,00 EUR",
            "CODE TVA MT. HI MT. TVA MI. TC", "A 5,50 14,60 = 0.80 15,40", "TEL: 01.87.58.41.95", "40L18,0.0,2-981 - 1112.12 60", "Ver:8.6.8,2-981 - 1112.12"].join(nl));
          v("lecture : ticket tronqué, montant EUR répété plutôt qu'un numéro de caisse, en-tête de bruit écarté", [tm.montant, tm.confiance.montant, /articles/i.test(tm.enseigne)], [15.4, "à vérifier", false]);
        }
        v("fournisseur : nom lu à une ou deux lettres près", [quel(["LA MIRANDFLLE", "12 RUE ESSAI", "TOTAL 12,00"].join(nl)), quel(["BOUCHERTE VALMONT", "TOTAL 9,00"].join(nl))], ["a", "b"]);
        const fv = [{id: "p", nom: "Magasin Essai Valdor", alias: ["VALDOR", "MAGASIN ESSAI VALDOR"], categorie: ""}, {id: "q", nom: "Cave Essai Valdor", alias: [], categorie: ""}];
        v("fournisseur : alias réduit à un lieu commun à plusieurs fiches ignoré", [commercantSur({raisonSociale: "VALDOR", enseigne: "VALDOR"}, fv), commercantSur({raisonSociale: "MAGASIN ESSAI VALDOR"}, fv)?.id], [null, "p"]);
        v("fournisseur : un mot courant de 6 lettres ne désigne pas une fiche à une lettre près", quel(["BOUCHERIE ESSAI", "7 ALLEE TENANT", "TOTAL 23,00"].join(nl)), null);
      }
      {
        const nb0 = vivants("commercants").length;
        const jm = await creerJustificatif({type: "ticket", date: "2027-03-10", montant: 12, commercantNom: "Boulangrie Nouvele", origine: "mobile"});
        v("téléphone : fournisseur inconnu laissé provisoire, aucune fiche créée", [vivants("commercants").length - nb0, jm.fournisseurProvisoire], [0, true]);
        const jv = await creerJustificatif({type: "ticket", date: "2027-03-10", montant: 4.5, commercantNom: "Essai espèces", carte: "ESPECES", origine: "mobile", aValider: true});
        rapprocherTout();
        {
          const ck = enregistrer("comptes", {nom: "Carte essai", type: "carte", carte: "X111", actif: true});
          apprendreChiffresCarte("7998", "X111");
          v("carte : 4 chiffres de la facturette appris puis reconnus", carteDesChiffres("############7998"), "X111");
          supprimer("comptes", ck.id);
        }
        {
          // Note de frais : rapprochée du virement de remboursement (crédit), jamais d'un débit de même montant
          const cc = enregistrer("comptes", {nom: "Courant essai NF", type: "courant", banque: "Essai", actif: true});
          const deb = enregistrer("operations", {compte: cc.id, date: "2027-04-02", montant: -1735.61, libelle: "CB ESSAI DEBIT"});
          const cre = enregistrer("operations", {compte: cc.id, date: "2027-05-20", montant: 1735.61, libelle: "VIR EMPLOYEUR ESSAI REMB NDF"});
          const nf = await creerJustificatif({type: "notefrais", date: "2027-04-01", montant: 1735.61, commercantNom: "Employeur essai", origine: "pc"});
          const c = candidats([nf]).map(x => x.op.id);
          v("note de frais : candidat = le crédit, pas le débit", [c.includes(cre.id), c.includes(deb.id)], [true, false]);
          v("note de frais : lue sur la pièce, hors en-cours", [extraireTicket("EMPLOYEUR ESSAI" + String.fromCharCode(10) + "NOTE DE FRAIS" + String.fromCharCode(10) + "Collaborateur" + String.fromCharCode(10) + "Total 1 735,61").type, encoursSaisis().lignes.some(l => l.montant === 1735.61)], ["notefrais", false]);
          delier(nf); supprimer("justificatifs", nf.id); supprimer("operations", deb.id); supprimer("operations", cre.id); supprimer("comptes", cc.id);
        }
        {
          // Note de frais détaillée : lecture des lignes, nom de rangement, débits retrouvés (un débit par ligne), classement réversible
          const L = String.fromCharCode(10);
          const texte = ["NDF #2681 : Novembre 2026, déclarée le 02/11/2026 Imprimé le 02/11/2026 à 16:44", " Entité légale : EMPLOYEUR ESSAI Contrôlé : Oui", "N° Date Nature TVA Montant TTC",
            "1 28/05/2026 Train 0,00 € 99,00 €", "2 01/06/2026 Train 0,00 € 99,00 €", "3 17/06/2026 Hôtel 0,00 € 25,01 €", "4 08/09/2026 Péages 0,00 € 6,20 €", "Total 229,21 €"].join(L);
          const x = extraireNoteFrais(texte);
          v("note de frais détaillée : numéro, date, lignes, total", [x.numero, x.declaree, x.lignes.length, x.lignes[2].nature, x.total, x.entite], ["2681", "2026-11-02", 4, "Hôtel", 229.21, "EMPLOYEUR ESSAI"]);
          v("note de frais : nom de rangement des notes déjà classées", nomNoteFrais(x), "2026 Note de frais 2681 novembre 2026 - 02-11.pdf");
          const cc = enregistrer("comptes", {nom: "Carte essai NDF", type: "carte", carte: "X919", actif: true});
          const o1 = enregistrer("operations", {compte: cc.id, date: "2026-05-27", montant: -99, libelle: "SNCF CONNECT ESSAI", categorie: "Transports", sousCategorie: "Train et transports en commun", statut: "classe"});
          const o2 = enregistrer("operations", {compte: cc.id, date: "2026-05-30", montant: -99, libelle: "SNCF CONNECT ESSAI", categorie: "Transports", sousCategorie: "Train et transports en commun", statut: "classe"});
          const o3 = enregistrer("operations", {compte: cc.id, date: "2026-06-17", montant: -25.01, libelle: "HOTEL ESSAI", categorie: "Voyages", sousCategorie: "Hôtels", statut: "classe"});
          const jn = enregistrer("justificatifs", {type: "notefrais", date: "2026-11-02", montant: 229.21, texteOCR: texte, categorie: "Transfert", sousCategorie: "Notes de frais essai", statut: "a_rapprocher", operations: []});
          const rap = rapprochementLignesNdf(jn);
          v("note de frais : chaque ligne trouve son débit, sans doublon", rap.map(r => r.op ? r.op.id : null), [o1.id, o2.id, o3.id, null]);
          const n = classerDepensesNdf(jn, rap);
          v("note de frais : débits classés avec la note", [n, obtenir("operations", o3.id).categorie, (obtenir("operations", o1.id).justificatifs || []).includes(jn.id)], [3, "Transfert", true]);
          declasserDepensesNdf(jn);
          v("note de frais : classement d'avant rétabli", [obtenir("operations", o3.id).categorie, obtenir("operations", o3.id).sousCategorie, !!obtenir("operations", o1.id).ndf], ["Voyages", "Hôtels", false]);
          // Deux billets payés ensemble, un seul sur la note : débit ventilé, l'autre moitié garde son classement
          {
            // Deux commandes de 198 € le même jour : chacune est un aller-retour seul (99 + 99), pas un billet « à deux »
            const t3 = ["NDF #2701 : Septembre 2026, déclarée le 30/09/2026", "1 07/09/2026 Train 0,00 € 99,00 €", "2 09/09/2026 Train 0,00 € 99,00 €", "3 14/09/2026 Train 0,00 € 99,00 €", "4 19/09/2026 Train 0,00 € 99,00 €", "Total 396,00 €"].join(L);
            const a1 = enregistrer("operations", {compte: cc.id, date: "2026-08-27", montant: -198, libelle: "SNCF-VOYAGEURS ESSAI", categorie: "Transports", sousCategorie: "Train et transports en commun", statut: "classe"});
            const a2 = enregistrer("operations", {compte: cc.id, date: "2026-08-27", montant: -198, libelle: "SNCF-VOYAGEURS ESSAI", categorie: "Transports", sousCategorie: "Train et transports en commun", statut: "classe"});
            const j4 = enregistrer("justificatifs", {type: "notefrais", date: "2026-09-30", montant: 396, texteOCR: t3, categorie: "Transfert", sousCategorie: "Notes de frais essai", statut: "a_rapprocher", operations: []});
            const rr = rapprochementLignesNdf(j4);
            v("note de frais : allers-retours payés en une fois préférés au billet « à deux »", [rr.every(r => r.op && r.facteur === 1 && r.groupe && r.groupe.length === 2), rr[0].op === rr[1].op, rr[2].op === rr[3].op, rr[0].op !== rr[2].op], [true, true, true, true]);
            supprimer("operations", a1.id); supprimer("operations", a2.id); supprimer("justificatifs", j4.id);
          }
          {
            // Justificatif d'achat SNCF Connect : un paiement, plusieurs trajets et voyageurs ; la ligne du déclarant s'y rattache
            const pdf = ["Justificatif d'achat", "Résumé de la commande", "Montant total (TTC) : 396,00 €", "Société SNCF Connect", "Détail des transactions", "Date de transaction : 10/05/2026 à 11:01:27",
              "Aller 01/06/2026 à 10:05:00", "Voyageur 1 : JEAN ESSAI - Carte Liberté", "Voyageur 2 : MARIE ESSAI - Carte Liberté", "198,00 €", "Réf: AAA111",
              "Aller 15/06/2026 à 10:05:00", "Voyageur 1 : JEAN ESSAI - Carte Liberté", "Retour 18/06/2026 à 16:56:00", "Voyageur 1 : JEAN ESSAI - Carte Liberté", "198,00 €", "Réf: BBB222",
              "Montant de la transaction (TTC) : 396,00 €", "Transaction n° 0099", "Référence commande AAA111, BBB222", "Numéro de carte : #######1234"].join(L);
            const ach = extraireAchatSncf(pdf);
            v("justificatif SNCF Connect lu (paiement, trajets, voyageurs)", [ach.date, ach.montant, ach.trajets.length, ach.trajets[0].voyageurs.join("/"), ach.trajets[2].sens, ach.carte4], ["2026-05-10", 396, 3, "JEAN ESSAI/MARIE ESSAI", "Retour", "1234"]);
            v("justificatif SNCF Connect reconnu à l'import", reconnaitrePdf("x.pdf", pdf, null).sousGenre, "achat_sncf");
            // Texte tel que le lecteur PDF du navigateur le rend : ligature coupée, prix avant les voyageurs
            const brut = extraireAchatSncf(["Justi fi catif d'achat", "Montant total (TTC) : 114,20 €", "Aller 09/07/2026 à 19:00:00", "88,00 €", "Voyageur 1 : JEAN ESSAI - Carte Liberté", "176,00 €", "Voyageur 2 : MARIE ESSAI - Carte Liberté", "Réf: AAA",
              "Aller 09/07/2026 à 21:12:00", "26,20 €", "Voyageur 1 : JEAN ESSAI - Carte Liberté", "Date de transaction : 01/07/2026 à 11:44:31", "Montant de la transaction (TTC) : 114,20 €", "Société SNCF Connect - 1-3 Rue"].join(L));
            v("justificatif SNCF Connect lu dans le texte du navigateur", [brut?.date, brut?.montant, brut?.trajets.map(t => t.heure + " " + t.voyageurs.join("/")).join(" | ")], ["2026-07-01", 114.2, "19:00 JEAN ESSAI/MARIE ESSAI | 21:12 JEAN ESSAI"]);
            const deb = enregistrer("operations", {compte: cc.id, date: "2026-05-11", montant: -396, libelle: "SNCF-VOYAGEURS ESSAI", categorie: "Transports", sousCategorie: "Train et transports en commun", statut: "classe"});
            const nAch = enregistrerAchatsSncf({nom: "x.pdf", achats: [ach]}), nAch2 = enregistrerAchatsSncf({nom: "x.pdf", achats: [ach]});
            const t5 = ["NDF #2702 : Juin 2026, déclarée le 30/06/2026", " Déclarant : ESSAI Jean", "1 01/06/2026 Train 0,00 € 99,00 €", "2 15/06/2026 Train 0,00 € 99,00 €", "3 18/06/2026 Train 0,00 € 99,00 €", "4 20/12/2026 Train 0,00 € 99,00 €", "Total 396,00 €"].join(L);
            const j5 = enregistrer("justificatifs", {type: "notefrais", date: "2026-06-30", montant: 396, texteOCR: t5, categorie: "Transfert", sousCategorie: "Notes de frais essai", statut: "a_rapprocher", operations: []});
            const r5 = rapprochementLignesNdf(j5);
            v("note de frais : lignes rattachées par le justificatif d'achat (doublon ignoré)", [nAch, nAch2, r5.map(r => r.op ? (r.op.id === deb.id ? "J" : "autre") : "-").join("")], [1, 0, "JJJ-"]);
            classerDepensesNdf(j5, r5);
            v("note de frais : paiement du justificatif ventilé (3 trajets avec la note, le reste au foyer)", (obtenir("operations", deb.id).ventilation || []).map(x => x.montant + " " + x.categorie), ["-99 Transfert", "-99 Transfert", "-99 Transfert", "-99 Transports"]);
            declasserDepensesNdf(j5);
            supprimer("operations", deb.id); supprimer("justificatifs", j5.id); for (const d of vivants("documents").filter(d => d.genre === "achat_sncf" && d.transaction === "0099")) supprimer("documents", d.id);
            // Achats relevés dans les e-mails (JSON) : reconnus, dédoublonnés par référence ; deux commandes du jour payées ensemble
            const js = JSON.stringify({format: "budget-foyer-achats-sncf", source: "e-mails", achats: [
              {date: "2025-05-12", montant: 128, references: ["RRR001"], trajets: [{sens: "Aller", date: "2025-05-15", voyageurs: ["Jean Essai", "Marie Essai"]}]},
              {date: "2025-05-12", montant: 95, references: ["RRR002"], trajets: [{sens: "Aller", date: "2025-05-29", voyageurs: ["Jean Essai"]}]},
              {date: "2025-05-12", montant: 95, references: ["RRR002"], trajets: [{sens: "Aller", date: "2025-05-29", voyageurs: ["Jean Essai"]}]}]});
            const lj = lireJson("achats.json", js);
            const nj = enregistrerAchatsSncf(lj);
            const dj = enregistrer("operations", {compte: cc.id, date: "2025-05-13", montant: -223, libelle: "SNCF-VOYAGEURS ESSAI", categorie: "Transports", sousCategorie: "Train et transports en commun", statut: "classe"});
            const t7 = ["NDF #1700 : Mai 2025, déclarée le 31/05/2025", " Déclarant : ESSAI Jean", "1 15/05/2025 Train 0,00 € 64,00 €", "2 29/05/2025 Train 0,00 € 95,00 €", "Total 159,00 €"].join(L);
            const j7 = enregistrer("justificatifs", {type: "notefrais", date: "2025-05-31", montant: 159, texteOCR: t7, categorie: "Transfert", sousCategorie: "Notes de frais essai", statut: "a_rapprocher", operations: []});
            v("achats des e-mails : reconnus, doublon écarté, deux commandes du jour sur un seul débit", [lj.sousGenre, nj, rapprochementLignesNdf(j7).map(r => r.op === dj ? "J" : "-").join("")], ["achat_sncf", 2, "JJ"]);
            supprimer("operations", dj.id); supprimer("justificatifs", j7.id);
            for (const d of vivants("documents").filter(d => d.genre === "achat_sncf" && (d.references || []).some(r => /^RRR/.test(r)))) supprimer("documents", d.id);
            // Deux paiements avec un trajet le même jour (97 € seul ; 88 € + 26,20 €) : chaque ligne va au bon paiement
            const achat = (tx, mt, heures) => ["Justificatif d'achat", "SNCF Connect", "Date de transaction : 01/07/2026 à 11:00:00"].concat(heures.flatMap(hh => ["Aller 09/07/2026 à " + hh + ":00", "Voyageur 1 : JEAN ESSAI - Carte Liberté"]),
              ["Montant de la transaction (TTC) : " + mt + " €", "Transaction n° " + tx]).join(L);
            enregistrerAchatsSncf({nom: "a.pdf", achats: [extraireAchatSncf(achat("0201", "97,00", ["07:08"])), extraireAchatSncf(achat("0202", "114,20", ["19:00", "21:12"]))]});
            const d97 = enregistrer("operations", {compte: cc.id, date: "2026-07-01", montant: -97, libelle: "SNCF-VOYAGEURS ESSAI", categorie: "Transports", sousCategorie: "Train et transports en commun", statut: "classe"});
            const d114 = enregistrer("operations", {compte: cc.id, date: "2026-07-01", montant: -114.2, libelle: "SNCF-VOYAGEURS ESSAI", categorie: "Transports", sousCategorie: "Train et transports en commun", statut: "classe"});
            const t6 = ["NDF #2703 : Juillet 2026, déclarée le 31/07/2026", " Déclarant : ESSAI Jean", "1 09/07/2026 Train 0,00 € 88,00 €", "2 09/07/2026 Train 0,00 € 97,00 €", "3 09/07/2026 Train 0,00 € 26,20 €", "Total 211,20 €"].join(L);
            const j6 = enregistrer("justificatifs", {type: "notefrais", date: "2026-07-31", montant: 211.2, texteOCR: t6, categorie: "Transfert", sousCategorie: "Notes de frais essai", statut: "a_rapprocher", operations: []});
            v("note de frais : même jour, deux paiements : chaque ligne au bon justificatif", rapprochementLignesNdf(j6).map(r => r.op === d97 ? "97" : r.op === d114 ? "114" : "-"), ["114", "97", "114"]);
            supprimer("operations", d97.id); supprimer("operations", d114.id); supprimer("justificatifs", j6.id);
            for (const d of vivants("documents").filter(d => d.genre === "achat_sncf" && ["0201", "0202"].includes(d.transaction))) supprimer("documents", d.id);
          }
          {
            // Nature sans mot connu : le choix à la main propose les débits proches en montant, quel que soit le libellé
            const pe = enregistrer("operations", {compte: cc.id, date: "2025-10-20", montant: -1599, libelle: "BOUTIQUE ESSAI", categorie: "Maison", sousCategorie: "Équipement, électroménager", statut: "classe"});
            const t8 = ["NDF #1800 : Octobre 2025, déclarée le 24/11/2025", "1 22/10/2025 Petit équipement 0,00 € 1 581,00 €", "Total 1 581,00 €"].join(L);
            const j8 = enregistrer("justificatifs", {type: "notefrais", date: "2025-11-24", montant: 1581, texteOCR: t8, statut: "a_rapprocher", operations: []});
            v("note de frais : nature sans mot connu, débit proposé au choix à la main", debitsPossiblesNdf(j8, lignesNoteFrais(j8)[0]).some(o => o.id === pe.id), true);
            supprimer("operations", pe.id); supprimer("justificatifs", j8.id);
          }
          {
            // Relevé PDF LCL : détail des cartes, carte reconnue, devise ignorée, année de janvier, remboursement, doublons
            const ck = enregistrer("comptes", {nom: "Carte essai PDF", type: "carte", banque: "LCL", carte: "X456", actif: true});
            const rel = ["RELEVE DE COMPTE", "Indicatif : 8208 Compte : 99 Z", "PAIEMENTS PAR CARTE DE JANVIER 2027", "LIBELLE VALEUR DEBIT CREDIT",
              "CARTE N° 12 3456 M JEAN ESSAI", "SOUS TOTAL : 1 608,50", "BOUTIQUE ESSAI LE 30/12 1 581,00", "Rotterdam 1581,00 EUR", "CAFE ESSAI LE 03/01 20,00", "CAFE ESSAI LE 03/01 20,00", "AVOIR ESSAI LE 05/01 12,50",
              "CARTE N° 34 5678 MME MARIE ESSAI", "SOUS TOTAL : 8,00", "PAIN ESSAI LE 04/01 8,00", "TOTAUX 1 616,50", "MONTANT COMPTABILISE LE 31/01/2027"].join(L);
            const lc = extraireCartesReleveLcl(rel);
            v("relevé PDF LCL : cartes, dates, devise ignorée, remboursement reconnu", [lc.cartes.length, lc.cartes[0].carte, lc.cartes[0].lignes.map(l => l.date + " " + l.montant).join(" | "), lc.cartes[0].controle.ok, lc.cartes[1].carte],
              [2, "X456", "2026-12-30 -1581 | 2027-01-03 -20 | 2027-01-03 -20 | 2027-01-05 12.5", true, "X678"]);
            const p1 = preparerCartesPdf(lc); appliquerCartesPdf(p1);
            v("relevé PDF LCL : achats déjà débités (fin du mois de la section), pas d'encours", vivants("operations").filter(o => o.compte === ck.id).map(o => o.dateDebit), ["2027-01-29", "2027-01-29", "2027-01-29", "2027-01-29"]);
            const p2 = preparerCartesPdf(extraireCartesReleveLcl(rel));
            v("relevé PDF LCL : deux achats identiques gardés, réimport sans doublon, carte inconnue sans titulaire", [p1.nouvelles.length, p2.nouvelles.length, vivants("operations").filter(o => o.compte === ck.id && o.date === "2027-01-03").length, p1.cartes[1].sansTitulaire], [5, 0, 2, true]);
            for (const o of vivants("operations").filter(o => /ESSAI/.test(o.libelle) && o.date >= "2026-12-30" && o.date <= "2027-01-05")) supprimer("operations", o.id);
            for (const i of vivants("imports").filter(i => /2027-01|2026-12-30/.test(JSON.stringify(i.periode || {})))) supprimer("imports", i.id);
            supprimer("comptes", ck.id);
          }
          {
            // Réattribution des achats « sans titulaire » d'après les relevés PDF (demande du 30/11/2026)
            const nvAvant = vivants("comptes").find(c => c.carte === "LCL-NV");
            const nv = compteCartesNonVentilees("");
            const ck = enregistrer("comptes", {nom: "Carte essai réattribution", type: "carte", banque: "LCL", carte: "X456", titulaire: "Jean", actif: true});
            const op = (compte, date, montant, libelle) => enregistrer("operations", {compte, date, montant, libelle, categorie: "Divers", sousCategorie: "Divers", nature: "Courante", statut: "classe", justificatifs: []});
            const a1 = op(nv.id, "2027-02-03", -20.17, "CAFE REATTRIB"), a2 = op(nv.id, "2027-02-03", -20.17, "CAFE REATTRIB"), amb = op(nv.id, "2027-02-04", -8.13, "PAIN REATTRIB"),
              the = op(nv.id, "2027-02-05", -9.07, "THE REATTRIB"), reste = op(nv.id, "2027-02-06", -15.11, "AUTRE REATTRIB"),
              p1 = op(nv.id, "2027-02-08", -2.13, "METRO REATTRIB"), p2 = op(nv.id, "2027-02-08", -2.13, "METRO REATTRIB"), deja = op(ck.id, "2027-02-07", -30.19, "LIVRE REATTRIB");
            const rel = ["RELEVE DE COMPTE", "Indicatif : 8208 Compte : 99 Z", "PAIEMENTS PAR CARTE DE FEVRIER 2027", "LIBELLE VALEUR DEBIT CREDIT",
              "CARTE N° 12 3456 M JEAN ESSAI", "CAFE LE 03/02 20,17", "CAFE LE 03/02 20,17", "PAIN LE 04/02 8,13", "LIVRE LE 07/02 30,19", "METRO LE 08/02 2,13",
              "CARTE N° 34 5678 MME MARIE ESSAI", "PAIN LE 04/02 8,13", "THE LE 05/02 9,07", "VIN LE 06/02 11,03", "METRO LE 08/02 2,13", "TOTAUX 107,00", "MONTANT COMPTABILISE LE 28/02/2027"].join(L);
            const lc = Object.assign(extraireCartesReleveLcl(rel), {nom: "releve-essai.pdf"});
            const pr = preparerReattribution([lc, lc, {nom: "autre.pdf", genre: "image"}]);
            const e678 = pr.cartes.find(e => e.carte === "X678");
            v("réattribution : aperçu (déplacés, déjà sur la carte, ambigus, sans achat, sections en double, ignorés, carte à créer)",
              [pr.deplacements.length, pr.dejaSurCarte, pr.ambigus, pr.sansOperation, pr.sectionsEnDouble, pr.ignores, e678.aCreer, e678.titulaire, obtenir("operations", a1.id).compte === nv.id],
              [5, 1, 2, 1, 2, ["autre.pdf"], true, "Marie", true]);
            const n = appliquerReattribution(pr);
            const c678 = vivants("comptes").find(c => c.carte === "X678" && c.banque === "LCL");
            v("réattribution : achats déplacés sur leur carte, paire répartie entre deux cartes, ambigu et inconnu laissés, ancienne carte créée inactive, empreinte refaite, pas signalés en doublon",
              [n, obtenir("operations", a1.id).compte === ck.id, obtenir("operations", a2.id).compte === ck.id, obtenir("operations", amb.id).compte === nv.id, obtenir("operations", reste.id).compte === nv.id,
               obtenir("operations", the.id).compte === c678?.id, c678?.titulaire, c678?.actif, obtenir("operations", a1.id).empreinte.startsWith(ck.id + "|"), obtenir("operations", a1.id).empreinte !== obtenir("operations", a2.id).empreinte,
               [obtenir("operations", p1.id).compte, obtenir("operations", p2.id).compte].sort().join() === [ck.id, c678?.id].sort().join(), !!obtenir("operations", a1.id).reattribue,
               doublonsOperations().some(d => d.ops.some(o => o.id === a1.id))],
              [5, true, true, true, true, true, "Marie", false, true, true, true, true, false]);
            v("réattribution : relancée, plus rien à déplacer", preparerReattribution([lc]).deplacements.length, 0);
            // Catégories sans lieu (30/11/2026) : santé et impôt sur le revenu dans « Autres », taxe foncière gardant son lieu
            const avantSL = LIVRE.parametres.categoriesSansLieu; delete LIVRE.parametres.categoriesSansLieu;
            const lsl = [{categorie: "Santé", sousCategorie: "Soins et pharmacie", repartition: {Paris: 1}}, {categorie: "Impôts", sousCategorie: "Impôt sur le revenu", repartition: {Paris: 1}},
              {categorie: "Impôts", sousCategorie: "Taxe foncière", repartition: {Ville: 1}}, {categorie: "Logement", sousCategorie: "Loyer", repartition: {Paris: 1}}];
            const r1 = lsl.map(l => [partLieu(l, "Paris"), partLieu(l, "Ville"), partLieu(l, "Autres")].join(""));
            LIVRE.parametres.categoriesSansLieu = ["Logement"];
            const r2 = lsl.map(l => partLieu(l, "Autres")).join("");
            if (avantSL === undefined) delete LIVRE.parametres.categoriesSansLieu; else LIVRE.parametres.categoriesSansLieu = avantSL;
            v("catégories sans lieu : défaut (santé, impôt sur le revenu) et réglage", [r1, r2], [["001", "001", "010", "100"], "0001"]);
            for (const o of [a1, a2, amb, the, reste, p1, p2, deja]) supprimer("operations", o.id);
            supprimer("comptes", ck.id); if (c678) supprimer("comptes", c678.id); if (!nvAvant) supprimer("comptes", nv.id);
          }
          {
            // Contrôles : doublon importé, classement contradictoire, total d'une pièce, période non clôturée
            const fc = enregistrer("commercants", {nom: "Caisse Controle Essai", alias: [], stats: {}, natures: {}});
            const ops = [
              enregistrer("operations", {compte: cc.id, date: "2027-03-02", montant: 400, libelle: "VIR CAISSE CONTROLE ESSAI RETRAI", empreinte: "ctl|1", import: "i", commercant: fc.id, categorie: "Revenus", sousCategorie: "Pension", nature: "Revenu"}),
              enregistrer("operations", {compte: cc.id, date: "2027-03-02", montant: 400, libelle: "VIR CAISSE CONTROLE ESSAI RETR", empreinte: "ctl|2", import: "i2", commercant: fc.id, categorie: "Revenus", sousCategorie: "Pension", nature: "Revenu"}),
              enregistrer("operations", {compte: cc.id, date: "2027-04-02", montant: 400, libelle: "VIR CAISSE CONTROLE ESSAI RETR", empreinte: "ctl|3", import: "i", commercant: fc.id, categorie: "Revenus", sousCategorie: "Pension", nature: "Revenu"}),
              enregistrer("operations", {compte: cc.id, date: "2027-04-05", montant: 90, libelle: "VIR NOTE ESSAI", empreinte: "ctl|4", categorie: "Transfert", sousCategorie: "Notes de frais", nature: "Revenu"})];
            const ctl = enregistrer("controles", {libelle: "Relevé essai", commercant: fc.id, commercantNom: fc.nom, debut: "2027-03-01", fin: "2027-04-30", montant: 800, sens: "credit"});
            // Début des contrôles fixé : les dates de ce cas sont fixes, le résultat ne doit pas suivre l'année d'exécution
            const depuisAvant = LIVRE.parametres.controlesDepuis; LIVRE.parametres.controlesDepuis = "2026-01-01";
            const dbl = doublonsOperations().filter(d => d.ops.some(o => o.id === ops[0].id));
            const inc = classementsIncoherents().filter(x => x.op.id === ops[3].id);
            const r1 = resultatControle(ctl);
            supprimer("operations", ops[1].id);
            const r2 = resultatControle(ctl);
            const avant = LIVRE.parametres.clotures;
            LIVRE.parametres.clotures = Object.assign({}, avant, {[cc.id + "|2026-01-31"]: {debut: "2026-01-01", fin: "2026-01-31"}, [cc.id + "|2026-03-31"]: {debut: "2026-03-01", fin: "2026-03-31"}});
            const trou = periodesNonCloturees().filter(x => x.compte.id === cc.id).map(x => x.debut + ">" + x.fin)[0];
            LIVRE.parametres.clotures = avant;
            if (depuisAvant === undefined) delete LIVRE.parametres.controlesDepuis; else LIVRE.parametres.controlesDepuis = depuisAvant;
            v("contrôles de forme : l'année précédente examinée jusqu'à fin février", ["2026-12-31", "2027-01-01", "2027-02-28", "2027-03-01"].map(debutControlesDefaut), ["2026-01-01", "2026-01-01", "2026-01-01", "2027-01-01"]);
            v("contrôles : doublon importé, transfert en revenu, écart d'un total puis accord, trou de clôture", [dbl.length, dbl[0]?.ops.length, inc[0]?.motif, r1.ecart, r1.ok, r2.ok, trou],
              [1, 2, "transfert compté comme revenu", 400, false, true, "2026-02-01>2026-02-28"]);
            for (const o of ops) supprimer("operations", o.id); supprimer("controles", ctl.id); supprimer("commercants", fc.id);
          }
          {
            // Doublons : même fichier = lignes réelles ; période clôturée = vérifiée, sauf import postérieur à la clôture
            const i1 = enregistrer("imports", {fichier: "a.pdf", date: "2027-05-01T10:00:00Z"}), i2 = enregistrer("imports", {fichier: "b.csv", date: "2027-05-20T10:00:00Z"});
            const mk = (d, lib, imp) => enregistrer("operations", {compte: cc.id, date: d, montant: -2.1, libelle: lib, empreinte: "dd|" + idAleatoire(6), import: imp.id});
            const a = [mk("2027-04-03", "METRO ESSAI", i1), mk("2027-04-03", "METRO ESSAI", i1)];
            const b = [mk("2027-04-04", "PRLV ESSAI LOYER GER", i1), mk("2027-04-04", "PRLV ESSAI LOYER GERANCE", i2)];
            const avant = LIVRE.parametres.clotures;
            LIVRE.parametres.clotures = Object.assign({}, avant, {[cc.id + "|2027-04-30"]: {debut: "2027-04-01", fin: "2027-04-30", le: "2027-05-10T00:00:00Z"}});
            const vus = doublonsOperations().map(d => d.ops[0].date).filter(d => d === "2027-04-03" || d === "2027-04-04");
            LIVRE.parametres.clotures = avant;
            v("contrôles : lignes du même relevé non signalées, réimport après clôture signalé", vus, ["2027-04-04"]);
            for (const o of a.concat(b)) supprimer("operations", o.id); supprimer("imports", i1.id); supprimer("imports", i2.id);
          }
          {
            // Pièces probables : mots du fournisseur, année, dossier de la pièce précédente
            const fichiers = ["05 Retraite/Caisse Essai/2026 Caisse Essai - Paiements - 15-02.pdf", "05 Retraite/Caisse Essai/2025 Caisse Essai - Paiements - 14-02.pdf",
              "05 Retraite/Caisse Essai/2026 Courrier divers - 01-03.pdf", "02 Finances du foyer/2026 Banque - Relevé - 01-01.pdf"];
            const r = piecesProbables({nom: "Caisse Essai (retraite)", alias: [], dossierPieces: "05 Retraite/Caisse Essai"}, "2026", fichiers).map(x => x.chemin);
            v("contrôles : pièce probable de l'année en tête, autre fournisseur écarté", [r[0], r.includes(fichiers[3])], [fichiers[0], false]);
          }
          {
            // Libellé tronqué autrement par un second export : même opération, pas une nouvelle ; doublon supprimable
            const o1 = enregistrer("operations", {compte: cc.id, date: "2027-02-11", montant: 250.5, libelle: "VIREMENT CAISSE ESSAI PRESTATIONS RETRAI", empreinte: "essai|tronque|1", import: "imp-essai"});
            const p = preparerReleve({genre: "compte", banque: "Essai", periode: {debut: "2027-02-01", fin: "2027-02-28"}, lignes: [{date: "2027-02-11", montant: 250.5, libelle: "VIREMENT CAISSE ESSAI PRESTATIONS RETR"}]}, cc);
            const o2 = enregistrer("operations", {compte: cc.id, date: "2027-02-11", montant: 250.5, libelle: "VIREMENT CAISSE ESSAI PRESTATIONS RETR", empreinte: "essai|tronque|2", import: "imp-essai"});
            v("import : libellé tronqué autrement reconnu, doublon désigné", [p.nouvelles.length, p.deja.length, jumelleImportee(o2)?.id === o1.id, libellesCompatibles("CB SHORT", "CB SHORTER")], [0, 1, true, false]);
            supprimer("operations", o1.id); supprimer("operations", o2.id);
          }
          {
            // Rapprochement qui change la catégorie : la nature suit (virement « Revenu » devenu Transfert)
            const ov = enregistrer("operations", {compte: cc.id, date: "2027-02-10", montant: 321.5, libelle: "VIREMENT EMPLOYEUR ESSAI", categorie: "Revenus", sousCategorie: "Salaire", nature: "Revenu"});
            const jn = enregistrer("justificatifs", {type: "notefrais", date: "2027-02-05", montant: 321.5, categorie: "Transfert", sousCategorie: "Notes de frais", statut: "a_rapprocher", operations: []});
            lier([jn], ov, false);
            v("rapprochement : la nature suit la catégorie changée", [obtenir("operations", ov.id).categorie, obtenir("operations", ov.id).nature], ["Transfert", "Hors budget"]);
            supprimer("operations", ov.id); supprimer("justificatifs", jn.id);
          }
          {
            // Fiches à classer d'après leurs opérations : concordantes proposées, lieu variable laissé vide
            const fk = enregistrer("commercants", {nom: "Classement Essai", alias: [], stats: {}, natures: {}});
            const fm = enregistrer("commercants", {nom: "Mixte Essai", alias: [], stats: {}, natures: {}});
            const ok = [["Ville A", -10], ["Ville B", -12]].map(([lieu, m], i) => enregistrer("operations", {compte: cc.id, date: "2027-02-0" + (i + 4), montant: m, libelle: "CLASSEMENT ESSAI", commercant: fk.id, categorie: "Logement", sousCategorie: "Électricité", nature: "Courante", lieu}));
            const om = [["Alimentation", "Courses"], ["Maison", "Fleurs"]].map(([c, s], i) => enregistrer("operations", {compte: cc.id, date: "2027-02-0" + (i + 6), montant: -3, libelle: "MIXTE ESSAI", commercant: fm.id, categorie: c, sousCategorie: s}));
            const props = fichesAClasser().filter(x => /Essai$/.test(x.fiche.nom));
            appliquerClassementFiches(props);
            const f = obtenir("commercants", fk.id);
            v("fiches à classer : concordante proposée (lieu variable vide), mélangée écartée", [props.map(x => x.fiche.nom).join(","), f.categorie, f.sousCategorie, f.lieu, f.fixe, fichesAClasser().some(x => x.fiche.id === fk.id)],
              ["Classement Essai", "Logement", "Électricité", "", true, false]);
            for (const o of ok.concat(om)) supprimer("operations", o.id); supprimer("commercants", fk.id); supprimer("commercants", fm.id);
          }
          {
            // Lot de corrections : homonymes fusionnés, opérations sans catégorie reclassées
            const h1 = enregistrer("commercants", {nom: "Epicerie Homonyme", alias: ["EPI H UN"], stats: {}, natures: {}});
            const h2 = enregistrer("commercants", {nom: "Epicerie Homonyme", alias: ["EPI H DEUX"], stats: {}, natures: {}});
            const oh = enregistrer("operations", {compte: cc.id, date: "2027-02-03", montant: -7, libelle: "EPI H DEUX", commercant: h2.id});
            const lotH = {actions: [{type: "fusionnerFiches", garder: "Epicerie Homonyme", homonymes: true},
              {type: "reclasser", fournisseur: "Epicerie Homonyme", de: ["", ""], vers: ["Alimentation", "Courses"], ficheParDefaut: true}]};
            const apH = preparerCorrections(lotH);
            appliquerCorrections(lotH);
            const reste = vivants("commercants").filter(c => c.nom === "Epicerie Homonyme");
            v("lot de corrections : homonymes réunis, opération sans catégorie reclassée", [apH.lignes.map(l => l.ok + ":" + (l.n || 0)).join(" "), reste.length, obtenir("operations", oh.id).commercant === reste[0]?.id, obtenir("operations", oh.id).categorie, reste[0]?.alias.length],
              ["true:1 true:1", 1, true, "Alimentation", 2]);
            supprimer("operations", oh.id); for (const c of reste) supprimer("commercants", c.id);
          }
          {
            // Lot de corrections : aperçu sans effet, puis application sur clic
            const fa = enregistrer("commercants", {nom: "Etude Essai", alias: [], stats: {}, natures: {}});
            const fb = enregistrer("commercants", {nom: "Doublon Essai A", alias: ["DOUBLON A"], stats: {}, natures: {}});
            const fc2 = enregistrer("commercants", {nom: "Doublon Essai B", alias: ["DOUBLON B"], stats: {}, natures: {}});
            const o1 = enregistrer("operations", {compte: cc.id, date: "2027-02-01", montant: -500, libelle: "VIR DEMENAGEUR ESSAI", commercant: fa.id, categorie: "Logement", sousCategorie: "Entretien"});
            const o2 = enregistrer("operations", {compte: cc.id, date: "2027-02-02", montant: -5, libelle: "DOUBLON B", commercant: fc2.id, categorie: "Culture et loisirs", sousCategorie: "Livres, sorties, jeux", nature: "Ponctuelle"});
            const jd = enregistrer("justificatifs", {type: "devis", date: "2027-02-01", montant: 99, commercant: fa.id, commercantNom: fa.nom, natureExacte: "Étude de sol essai", statut: "a_rapprocher", operations: []});
            const lot = lireJson("c.json", JSON.stringify({format: "budget-foyer-corrections", actions: [
              {type: "renommerFiche", de: "Etude Essai", vers: "Demenageur Essai"}, {type: "creerFiche", nom: "Etude Essai", depuis: "Demenageur Essai", natureJustificatifs: "sol"},
              {type: "fusionnerFiches", garder: "Doublon Essai A", absorber: ["Doublon Essai B", "Inconnue Essai"]},
              {type: "reclasser", fournisseur: "Doublon Essai A", de: ["Culture et loisirs", "Livres, sorties, jeux"], vers: ["Abonnements", "Abonnements numériques"], ficheParDefaut: true}]}));
            const ap = preparerCorrections(lot);
            // Aperçu enchaîné : une fusion avec nouveau nom, puis un reclassement sous ce nom, compte les opérations absorbées
            const ap2 = preparerCorrections({actions: [{type: "fusionnerFiches", garder: "Doublon Essai A", absorber: ["Doublon Essai B"], nom: "Doublon Essai"},
              {type: "reclasser", fournisseur: "Doublon Essai", de: ["Culture et loisirs", "Livres, sorties, jeux"], vers: ["Abonnements", "Abonnements numériques"]},
              {type: "categorieFiche", fiche: "Doublon Essai", categorie: "Abonnements", sousCategorie: "Abonnements numériques"}]});
            v("lot de corrections : fiche retrouvée malgré espaces et ponctuation", ficheNommee("Doublon  essai A.")?.id, fb.id);
            v("lot de corrections : aperçu d'une fusion renommée puis reclassée", ap2.lignes.map(l => l.ok + ":" + (l.n || 0)), ["true:1", "true:1", "true:0"]);
            v("lot de corrections : aperçu sans effet, actions enchaînées (renommage puis recréation)", [lot.genre, ap.lignes.length, obtenir("commercants", fa.id).nom, !!obtenir("commercants", fc2.id), ap.lignes[1].ok, ap.lignes[1].n], ["corrections", 4, "Etude Essai", true, true, 1]);
            appliquerCorrections(lot);
            const etude = ficheNommee("Etude Essai");
            v("lot de corrections : renommage, fiche recréée avec son devis, fusion, reclassement", [obtenir("commercants", fa.id).nom, obtenir("justificatifs", jd.id).commercant === etude?.id, obtenir("operations", o1.id).commercant === fa.id,
              obtenir("operations", o2.id).commercant === fb.id, !obtenir("commercants", fc2.id), obtenir("operations", o2.id).categorie, obtenir("commercants", fb.id).categorie],
              ["Demenageur Essai", true, true, true, true, "Abonnements", "Abonnements"]);
            v("lot de corrections : un reclassement garde la nature Ponctuelle choisie à la main", obtenir("operations", o2.id).nature, "Ponctuelle");
            const ln = {actions: [{type: "natureOperation", fournisseur: "Doublon Essai A", date: "2027-02-02", montant: -5, nature: "Exceptionnelle"}]};
            const apn = preparerCorrections(ln); appliquerCorrections(ln);
            v("lot de corrections : nature d'une opération désignée par fiche, date et montant", [apn.lignes[0].ok, apn.lignes[0].n, obtenir("operations", o2.id).nature], [true, 1, "Exceptionnelle"]);
            for (const x of [o1, o2]) supprimer("operations", x.id); supprimer("justificatifs", jd.id);
            for (const f of [fa, fb, etude].filter(Boolean)) supprimer("commercants", f.id);
            // ventilerTicket (21/12/2026) : pièce désignée par fiche, date et montant ; articles et ventilation prévue ;
            // lignes qui ne font pas le total : ignoré
            const fv = enregistrer("commercants", {nom: "Primeur Essai", alias: [], stats: {}, natures: {}});
            const jv = enregistrer("justificatifs", {statut: "a_rapprocher", operations: [], type: "ticket", date: "2039-08-03", montant: 20.5, commercant: fv.id, commercantNom: fv.nom, categorie: "Alimentation", sousCategorie: "Courses"});
            const lv = {actions: [{type: "ventilerTicket", fournisseur: "Primeur Essai", date: "2039-08-03", montant: 20.5, lignes: [
              {libelle: "Poireaux", montant: 1.48, categorie: "Alimentation", sousCategorie: "Courses"}, {libelle: "Clémentines", montant: 8.27, categorie: "Alimentation", sousCategorie: "Courses"},
              {libelle: "Vin essai", montant: 10.75, categorie: "Alimentation", sousCategorie: "Vins et spiritueux"}]},
              {type: "ventilerTicket", fournisseur: "Primeur Essai", date: "2039-08-03", montant: 20.5, lignes: [{libelle: "Poireaux", montant: 1.48, categorie: "Alimentation", sousCategorie: "Courses"}]}]};
            const apv = preparerCorrections(lv); appliquerCorrections(lv);
            const jv2 = obtenir("justificatifs", jv.id);
            v("lot de corrections : ventilerTicket (articles, parts prévues, total contrôlé)", [apv.lignes[0].ok, apv.lignes[1].ok, (jv2.articles || []).length, (jv2.ventilationPrevue || []).map(x => -x.montant).sort((x, y) => x - y)],
              [true, false, 3, [9.75, 10.75]]);
            supprimer("justificatifs", jv.id); supprimer("commercants", fv.id);
          }
          v("note de frais : un parking de gare n'est pas un billet de train", [libelleColleNature("Train", {libelle: "EFFIA VALENCE TGV"}), libelleColleNature("Train", {libelle: "SNCF-VOYAGEURS PARIS"})], [false, true]);
          const o4 = enregistrer("operations", {compte: cc.id, date: "2026-09-01", montant: -12.4, libelle: "TUNNEL ESSAI", categorie: "Voyages", sousCategorie: "Hôtels", statut: "classe"});
          const r4 = rapprochementLignesNdf(jn).find(r => r.ligne.n === 4);
          classerDepensesNdf(jn, [r4]);
          const v4 = obtenir("operations", o4.id).ventilation || [];
          v("note de frais : débit du double ventilé (part remboursée / part du foyer)", [r4.facteur === 2, v4.map(x => x.montant + " " + x.categorie)], [true, ["-6.2 Transfert", "-6.2 Voyages"]]);
          declasserDepensesNdf(jn);
          v("note de frais : ventilation retirée au rétablissement", !!obtenir("operations", o4.id).ventilation, false);
          // Un paiement pour plusieurs trajets à deux : 4 billets (2 lignes × 2 personnes) = 396 €
          const texte2 = ["NDF #2700 : Décembre 2026, déclarée le 05/12/2026", "1 03/12/2026 Train 0,00 € 99,00 €", "2 05/12/2026 Train 0,00 € 99,00 €", "3 05/12/2026 Taxi 0,00 € 30,00 €", "Total 228,00 €"].join(L);
          const o5 = enregistrer("operations", {compte: cc.id, date: "2026-11-20", montant: -396, libelle: "SNCF CONNECT ESSAI", categorie: "Transports", sousCategorie: "Train et transports en commun", statut: "classe"});
          const o6 = enregistrer("operations", {compte: cc.id, date: "2026-12-05", montant: -60, libelle: "BOULANGERIE ESSAI", categorie: "Alimentation", sousCategorie: "Courses", statut: "classe"});
          const j2 = enregistrer("justificatifs", {type: "notefrais", date: "2026-12-05", montant: 228, texteOCR: texte2, categorie: "Transfert", sousCategorie: "Notes de frais essai", statut: "a_rapprocher", operations: []});
          const rap2 = rapprochementLignesNdf(j2);
          v("note de frais : un paiement pour plusieurs trajets à deux, sans coïncidence de montant", rap2.map(r => r.op ? r.op.id + "×" + r.facteur : null), [o5.id + "×2", o5.id + "×2", null]);
          classerDepensesNdf(j2, rap2);
          v("note de frais : paiement groupé ventilé (deux parts avec la note, le reste au foyer)", (obtenir("operations", o5.id).ventilation || []).map(x => x.montant + " " + x.categorie), ["-99 Transfert", "-99 Transfert", "-198 Transports"]);
          v("note de frais : groupe repris tel quel une fois classé", rapprochementLignesNdf(j2).map(r => r.op ? r.op.id : null), [o5.id, o5.id, null]);
          declasserDepensesNdf(j2);
          // Choix à la main : paiement mêlant d'autres billets (247 €), puis ligne ajoutée au même débit
          const o7 = enregistrer("operations", {compte: cc.id, date: "2026-11-25", montant: -247, libelle: "SNCF CONNECT ESSAI", categorie: "Transports", sousCategorie: "Train et transports en commun", statut: "classe"});
          choisirDebitNdf(j2, 1, null); choisirDebitNdf(j2, 2, null);
          v("note de frais : débit d'un autre prix proposé au choix à la main", debitsPossiblesNdf(j2, lignesNoteFrais(j2)[0]).map(o => o.id).includes(o7.id), true);
          choisirDebitNdf(j2, 1, o7.id);
          classerDepensesNdf(j2, rapprochementLignesNdf(j2));
          v("note de frais : choix à la main ventilé (part de la note, reste au foyer)", (obtenir("operations", o7.id).ventilation || []).map(x => x.montant + " " + x.categorie), ["-99 Transfert", "-148 Transports"]);
          choisirDebitNdf(j2, 2, o7.id);
          v("note de frais : autre ligne ajoutée au même débit, reventilé", [classerDepensesNdf(j2, rapprochementLignesNdf(j2)), (obtenir("operations", o7.id).ventilation || []).map(x => x.montant + " " + x.categorie)], [1, ["-99 Transfert", "-99 Transfert", "-49 Transports"]]);
          declasserDepensesNdf(j2);
          const j3 = enregistrer("justificatifs", {type: "notefrais", date: "2026-12-05", montant: 228, texteOCR: texte2, categorie: "Transfert", sousCategorie: "Notes de frais essai", statut: "a_rapprocher", operations: [], ndfManuel: {1: o7.id, 2: o7.id}});
          const o8 = enregistrer("operations", {compte: cc.id, date: "2026-11-26", montant: -100, libelle: "SNCF CONNECT ESSAI", categorie: "Transports", sousCategorie: "Train et transports en commun", statut: "classe"});
          choisirDebitNdf(j3, 1, o8.id); choisirDebitNdf(j3, 2, o8.id);
          v("note de frais : lignes au-delà du débit refusées", [classerDepensesNdf(j3, rapprochementLignesNdf(j3)), !!obtenir("operations", o8.id).ventilation, debitsPossiblesNdf(j3, lignesNoteFrais(j3)[1]).some(o => o.id === o8.id)], [0, false, false]);
          supprimer("operations", o8.id); supprimer("justificatifs", j3.id);
          v("note de frais : rétabli après reventilation", [obtenir("operations", o7.id).categorie, !!obtenir("operations", o7.id).ventilation], ["Transports", false]);
          for (const o of [o5, o6, o7]) supprimer("operations", o.id); supprimer("justificatifs", j2.id);
          for (const o of [o1, o2, o3, o4]) supprimer("operations", o.id); supprimer("justificatifs", jn.id); supprimer("comptes", cc.id);
        }
        v("facturette : la banque du terminal n'est pas le commerçant", [extraireTicket("BANQUE POPULAIRE\nFOURNIL ESSAI\n12/03/27 10:02\nMONTANT 3,20 EUR").enseigne, ajouterAlias({nom: "x", alias: []}, "Banque Populaire")], ["FOURNIL ESSAI", false]);
        v("téléphone : fournisseur retrouvé par un morceau du nom ou de l'alias", rechercherFournisseurs(["savour"], [{nom: "La Savoureine Eurre", alias: []}, {nom: "Autre", alias: ["SAVOUREINE SARL"]}, {nom: "Sans rapport", alias: []}]).map(f => f.nom), ["La Savoureine Eurre", "Autre"]);
        v("pièce : lecture illisible ni proposée ni apprise comme nom", [nomPlausible("‘ au qi Tee ce L j"), nomPlausible("La Savoureine")], [false, true]);
        v("projet : dépense rattachée par catégorie et nature, pièce par catégorie seule", [estDepenseProjet({categorie: "Travaux", sousCategorie: "Archi", nature: "Exceptionnelle"}, [{categorie: "Travaux"}]), estDepenseProjet({categorie: "Travaux", nature: "Courante"}, [{categorie: "Travaux"}]), estDepenseProjet({categorie: "Travaux"}, [{categorie: "Travaux"}], true), estDepenseProjet({categorie: "Courses", projet: "Maison"}, [])], [true, false, true, true]);
        {
          const ee = enregistrer("echeances", {libelle: "Enveloppe essai", montant: -1000, recurrence: "unique", debut: ajouterJours(aujourdhui(), 200), projet: "Essai env", categorie: "Essai env cat", nature: "Exceptionnelle", capital: true, enveloppe: true});
          const oe = enregistrer("operations", {compte: "x", date: aujourdhui(), montant: -200, libelle: "acompte", categorie: "Essai env cat", nature: "Exceptionnelle", projet: "Essai env"});
          v("projet : l'enveloppe est consommée par les paiements", [montantEcheance(ee), etatProjet("Essai env").total], [-800, 1000]);
          supprimer("operations", oe.id); supprimer("echeances", ee.id);
        }
        {
          const d3 = ajouterJours(aujourdhui(), -3);
          v("facturette : date sans année lisible (année du jour)", extraireTicket("CB CREDIT\nj " + d3.slice(8, 10) + "/" + d3.slice(5, 7) + ",\nOA 15:20:17\nMONTANT 49,00 EUR").date, d3);
        }
        v("libellé : « VIREMENT » retiré en entier", [cleLibelle("VIREMENT HENNER GMC"), cleLibelle("VIR SEPA M HUMBERT ARMAND"), cleLibelle("PRELEVEMENT EUROPEEN ORANGE SA"), cleLibelle("CB BOUCHERIE D'ICI VILLE 16/10")], ["HENNER GMC", "M HUMBERT ARMAND", "ORANGE SA", "BOUCHERIE D'ICI VILLE"]);
        {
          ajouterCategorie("Abonnements essai", "Domaines (Ancien prestataire)");
          const or = enregistrer("operations", {compte: "x", date: "2027-01-05", montant: -13.68, libelle: "ESSAI DOMAINE", categorie: "Abonnements essai", sousCategorie: "Domaines (Ancien prestataire)", nature: "Courante"});
          const fr = enregistrer("commercants", {nom: "Essai domaine", alias: [], categorie: "Abonnements essai", sousCategorie: "Domaines (Ancien prestataire)", stats: {"Abonnements essai|Domaines (Ancien prestataire)|Courante|": 3}, natures: {}});
          const nr = renommerSousCategorie("Abonnements essai", "Domaines (Ancien prestataire)", "Domaines");
          v("catégories : sous-catégorie renommée partout", [obtenir("operations", or.id).sousCategorie, obtenir("commercants", fr.id).sousCategorie, Object.keys(obtenir("commercants", fr.id).stats)[0], LIVRE.parametres.categories["Abonnements essai"].join(","), nr >= 2], ["Domaines", "Domaines", "Abonnements essai|Domaines|Courante|", "Domaines", true]);
          supprimer("operations", or.id); supprimer("commercants", fr.id); delete LIVRE.parametres.categories["Abonnements essai"];
        }
        {
          // Sous-catégorie enregistrée comme le booléen true (Annuler avant le correctif du 24/10/2026) : réparée puis renommable.
          LIVRE.parametres.categories["Licence essai"] = ["Logiciels", true, null, false];
          const ob = enregistrer("operations", {compte: "x", date: "2027-01-06", montant: -9, libelle: "ESSAI LICENCE", categorie: "Licence essai", sousCategorie: true, nature: "Courante"});
          const jb = enregistrer("justificatifs", {type: "facture", date: "2027-01-06", montant: 9, categorie: "Licence essai", sousCategorie: true});
          const nb = reparerCategories();
          const avant = [LIVRE.parametres.categories["Licence essai"].join(","), obtenir("operations", ob.id).sousCategorie, obtenir("justificatifs", jb.id).sousCategorie, nb >= 3];
          const nr = renommerSousCategorie("Licence essai", "true", "Licence");
          v("sous-catégorie « true » booléenne : réparée en texte puis renommée", [avant, nr, obtenir("operations", ob.id).sousCategorie, LIVRE.parametres.categories["Licence essai"].join(","), reparerCategories()],
            [["Logiciels,true", "true", "true", true], 2, "Licence", "Logiciels,Licence", 0]);
          supprimer("operations", ob.id); supprimer("justificatifs", jb.id); delete LIVRE.parametres.categories["Licence essai"];
        }
        {
          // Catégorie nommée « true » : ses enregistrements passent en « À préciser », elle disparaît de la liste.
          LIVRE.parametres.categories["true"] = ["true"];
          const jt = enregistrer("justificatifs", {type: "facture", date: "2027-01-07", montant: 5, categorie: "true", sousCategorie: true});
          reparerCategories();
          v("catégorie « true » : retirée, enregistrement en « À préciser »", ["true" in LIVRE.parametres.categories, categorieComplete(obtenir("justificatifs", jt.id))], [false, "À préciser › À préciser"]);
          supprimer("justificatifs", jt.id);
        }
        {
          // Déplacement d'une sous-catégorie vers une autre catégorie, puis suppression de la catégorie vidée.
          ajouterCategorie("Départ essai", "Licence"); ajouterCategorie("Arrivée essai", "Courant");
          const jd = enregistrer("justificatifs", {type: "facture", date: "2027-01-08", montant: 145, categorie: "Départ essai", sousCategorie: "Licence"});
          const od = enregistrer("operations", {compte: "x", date: "2027-01-08", montant: -150, libelle: "ESSAI VENTILÉ", categorie: "Arrivée essai", sousCategorie: "Courant", nature: "Courante",
            ventilation: [{montant: -145, categorie: "Départ essai", sousCategorie: "Licence"}, {montant: -5}]});
          const refus = supprimerCategorieVide("Départ essai");
          const nd = deplacerSousCategorie("Départ essai", "Licence", "Arrivée essai", "Logiciels");
          const ok = supprimerCategorieVide("Départ essai");
          v("sous-catégorie déplacée vers une autre catégorie, catégorie vide supprimée",
            [refus.usages, nd, categorieComplete(obtenir("justificatifs", jd.id)), categorieComplete(obtenir("operations", od.id).ventilation[0]), LIVRE.parametres.categories["Arrivée essai"].join(","), ok.supprimee, "Départ essai" in LIVRE.parametres.categories, supprimerCategorieVide("À préciser").protegee],
            [2, 2, "Arrivée essai › Logiciels", "Arrivée essai › Logiciels", "Courant,Logiciels", true, false, true]);
          supprimer("justificatifs", jd.id); supprimer("operations", od.id); delete LIVRE.parametres.categories["Arrivée essai"];
        }
        {
          // Nature propre à une part ventilée (entretien tiré d'une facture de rénovation) ; sinon celle de l'opération
          const on = enregistrer("operations", {compte: "x", date: "2027-01-09", montant: -150, libelle: "ESSAI NATURE PART", categorie: "Travaux essai", sousCategorie: "Rénovation", nature: "Exceptionnelle",
            ventilation: [{montant: -100, categorie: "Travaux essai", sousCategorie: "Rénovation"}, {montant: -50, categorie: "Entretien essai", sousCategorie: "Courant", nature: "Courante"}]});
          v("ventilation : chaque part garde sa nature, à défaut celle de l'opération", partsDe(obtenir("operations", on.id)).map(p => p.nature), ["Exceptionnelle", "Courante"]);
          supprimer("operations", on.id);
        }
        {
          // Export de pièces : fournisseur et période, noms parlants départagés, texte lu et pieces.json dans le zip
          const fe = enregistrer("commercants", {nom: "Épicerie Essai", alias: [], stats: {}, natures: {}});
          const ja = enregistrer("justificatifs", {type: "ticket", date: "2027-02-03", montant: 12.5, commercant: fe.id, texteOCR: "EPICERIE ESSAI\nTOTAL 12,50"});
          const jb = enregistrer("justificatifs", {type: "ticket", date: "2027-02-03", montant: 12.5, commercant: fe.id, texteOCR: "EPICERIE ESSAI BIS"});
          const jc = enregistrer("justificatifs", {type: "ticket", date: "2027-03-15", montant: 4, commercant: fe.id});
          const sel = piecesAExporter(fe.id, "2027-02-01", "2027-02-28");
          const r = await exporterPieces(fe.id, "2027-02-01", "2027-02-28", false);
          const z = extraireZip(await r.zip.arrayBuffer()), noms = Object.keys(z.entrees);
          const js = JSON.parse(await lireDuZip(z, "pieces.json"));
          const t1 = await lireDuZip(z, noms[0]);
          v("export de pièces : sélection, noms départagés, texte lu, pieces.json",
            [sel.length, r.n, noms.length, noms[0].startsWith("2027-02-03 Épicerie Essai 12,50"), noms[1].endsWith("(2).txt"), t1.includes("--- Texte lu ---") && t1.includes("TOTAL 12,50"), js.pieces.length, js.genre],
            [2, 2, 3, true, true, true, 2, "analyse_lecture"]);
          for (const x of [ja, jb, jc]) supprimer("justificatifs", x.id); supprimer("commercants", fe.id);
        }
        {
          // Ventilation depuis un ticket : récapitulatif de TVA (taux mal lu, montant à retrouver), lignes, lexique
          const superm = "SUPERMARCHE EXEMPLE\nGEL DOUCHE ARGILE 3,39 EUR B\nYAOURT NATURE 0,89 EUR A\nHARICOT VERT EXTRA 3,99 EUR A\nBISCUITS CHOCOLAT 1,75 EUR A\nMONTANT DU 10,02 EUR\nRECAPITULATIF TVA\nCODE TVA MT. HT MT. TVA MT. TTC\nA 5,50% 6,28 0,35 6,63\nB 70,00% 2,83 0,56 3,39\nTOTAL TVA 9,11 0,91 10,02";
          const r1 = recapitulatifTva(superm, 10.02);
          const r2 = recapitulatifTva("RECAPITULATIF TVA\nCODE TVA\n| 5,50 34,89 1:92 36,81\n20,004 2,54 0,51 3,\nOTAL TVA 37,43 2,43 39,86", 39.86);
          const r3 = recapitulatifTva("TVA Taux Base TVA TTC\nTVA55% (3) 550 4893 2,69 51,6\nVA 10% (2) 1000 2727 2,73 30,0\nTotal HT 7620", 81.62);
          const r4 = recapitulatifTva("RECAPITULATIF TVA\nA 5,50% 2,00 9,99 12,00\nB 20,00% 1,00 3,00 4,00\nTOTAL", 50);
          v("ticket : récapitulatif de TVA (taux recalculé, montant sans virgule, rien si incohérent)",
            [r1.map(x => x.taux + "=" + x.ttc).join(" "), r2.map(x => x.taux + "=" + x.ttc).join(" "), r3.map(x => x.taux + "=" + x.ttc).join(" "), r4.length],
            ["5.5=6.63 20=3.39", "5.5=36.81 20=3.05", "5.5=51.62 10=30", 0]);
          const epic = "Article PU Qté Total\nNAVET BLANC 2,50 0,898 kg 2,25 (3)\nPAIN COMPLET 3,50 1 un 3,50 (3)\nFOURNIL DU\nCONFIT CANARD 26,50 0,277 kg 7,35 (3)\nOEUF BIO 3,50 1 un 3,50 (3)\nCHRYSANTHEME 12,00 1 un 12,00 (2)\nTVA Taux Base TVA TTC\nTVA 5,5% (3) 5,50 15,73 0,87 16,60\nTVA 10% (2) 10,00 10,91 1,09 12,00\nTTC 28,60";
          const op = {montant: -28.6, categorie: "Alimentation", sousCategorie: "Courses", lieu: ""};
          const pr = propositionTicket(op, {texteOCR: epic});
          const parts = partsDepuisLignes(op, pr.lignes, pr.reste);
          v("ticket : lignes classées par le lexique, parts par catégorie, total exact",
            [pr.lignes.map(l => l.sousCategorie).join(" | "), pr.reste, parts.length, Math.round(parts.reduce((s, x) => s + x.montant, 0) * 100) / 100, categorieArticle("CREME DE NOIX"), categorieArticle("LPO CREME DCHE EXTRA")?.sousCategorie],
            ["Fruits et légumes | Pain, biscottes, viennoiseries | Boucherie, charcuterie, volaille | Fromages et crèmerie | " + sousCategorieDuLivre("Maison", "Fleurs et plantes"), 0, 5, -28.6, null, "Droguerie, hygiène et entretien"]);
          const ps = propositionTicket({montant: -10.02, categorie: "Alimentation", sousCategorie: "Courses"}, {texteOCR: "MONTANT DU 10,02 EUR\nRECAPITULATIF TVA\nA 5,50% 6,28 0,35 6,63\nB 20,00% 2,83 0,56 3,39\nTOTAL"});
          v("ticket sans lignes lues : la part hors 5,5 % est proposée à préciser", [ps.lignes.length, ps.lignes[0]?.montant, ps.reste], [1, 3.39, 6.63]);
          // Hypermarché (« TVA HT TVA Net Brut », HT mal lu) et supérette (« Taux-T-Tot HT », codes T1/T2 avant le prix)
          const hyper = "*BEURRE MOULE DOUX 6,29\nxCRACKERS BIO 3,07\nLPM DCHE AMANDE DOU.. 2,69\nTotal 12,05 €\nTVAHT TVA Net Brut\n5,50 0,49 8,871 9,36\n20,00 0,45 2,2 2,69\nBrut 0,94 11,11 12,05\nRecu CARTE BANCAIRE 12,05";
          const supe = "KLEENEX MOUCH. T2 2.95Eur\nBEURRE PAYS.BR T1 7.10Eur\nCUBE COLLE\nT2 2.05Eur\nTOTAL A PAYER 12.10Eur\n-Taux-T-Tot.HT-Tot.TVA-Tot.TTC+\n5,5% | 6.73| 0.37| 7.10|\n20% | 4.17| 0.83] 5,00|\nCUMULEZ DES EUROS";
          const ph = propositionTicket({montant: -12.05, categorie: "Alimentation", sousCategorie: "Courses"}, {texteOCR: hyper});
          const pq = propositionTicket({montant: -12.1, categorie: "Alimentation", sousCategorie: "Courses"}, {texteOCR: supe});
          v("ticket : hypermarché et supérette (récapitulatif, codes T1/T2, libellé sur la ligne précédente)",
            [ph.recap.map(x => x.taux + "=" + x.ttc).join(" "), ph.lignes.map(l => l.libelle.slice(0, 12) + ">" + l.sousCategorie.split(",")[0]).join(" | "),
             pq.recap.map(x => x.taux + "=" + x.ttc).join(" "), pq.lignes.map(l => l.libelle + "[" + l.code + "]").join(" | "), pq.reste],
            ["5.5=9.36 20=2.69", "BEURRE MOULE>Fromages et crèmerie | CRACKERS BIO>Apéritifs salés sucrés | LPM DCHE AMA>Droguerie", "5.5=7.1 20=5", "KLEENEX MOUCH.[2] | BEURRE PAYS.BR[1] | CUBE COLLE[2]", 0]);
          // Débris d'un ticket réel : en-tête (téléphone), facturette accolée, texte après le récapitulatif, ligne
          // commençant par un chiffre parasite, code de TVA mal lu (« FUR À »)
          const deb = "tfl 4.75 40.62.45\nVIENNOIS CHOC 1,57 EUR A\n29 CALGON ANT.C 4E1 48 3,45 EUR B Ps\nITM PAIN BLE COMPLET 1,39 EUR À American Express\nCAFE GRAINS 2,74 FUR À\nRECAPITULATIF TVA\nA 5,50% 5,40 0,30 5,70\nB 20,00% 2,88 0,57 3,45\nOTAL TVA 8,28 0,87 9,15\nFAR a DE 13.26\nVer:8.6.8.2-993 - 1,1.12,1";
          v("ticket : débris écartés (en-tête, facturette accolée, après le récapitulatif), libellé après un chiffre parasite",
            lignesArticles(deb, 9.15).map(l => l.libelle + " " + l.montant + l.code).join(" | "),
            "VIENNOIS CHOC 1.57A | CALGON ANT.C 3.45B | ITM PAIN BLE COMPLET 1.39A | CAFE GRAINS 2.74A");
          // Article annulé en caisse (ticket réel du 11/12/2026) : ligne négative, même libellé ; parts justes, sans part nulle
          const ann = "JB TARTINE CRAQ S/GL      3,05 EUR A\nJB TARTINE CRAQ S/GL      3,05 EUR A\nJB TARTINE CRAQ S/GL     -3,05 EUR A\nCAFE GRAINS 2,74 EUR A\nBISCUIT ESSAI 1,00 EUR A\nBISCUIT ESSAI 1,00- EUR A\nRECAPITULATIF TVA";
          const la = lignesArticles(ann, 5.79), opA = {montant: -5.79, categorie: "Alimentation", sousCategorie: "", lieu: ""};
          v("ticket : article annulé lu en négatif (signe avant ou après), libellé sans tiret, parts sans annulation en double",
            [la.map(l => l.libelle + " " + l.montant).join(" | "), Math.round(la.reduce((s, l) => s + l.montant, 0) * 100) / 100,
             partsDepuisLignes(opA, la.map(l => Object.assign({}, l, {categorie: l.libelle === "BISCUIT ESSAI" ? "Divers" : "Alimentation", sousCategorie: ""})), 0).map(p => p.categorie + " " + p.montant).join(" | ")],
            ["TARTINE CRAQ S/GL 3.05 | TARTINE CRAQ S/GL 3.05 | TARTINE CRAQ S/GL -3.05 | CAFE GRAINS 2.74 | BISCUIT ESSAI 1 | BISCUIT ESSAI -1", 5.79, "Alimentation -5.79"]);
          // Prix des articles (17/12/2026) : quantité et poids lus sur la ligne ; achats tirés des tickets, annulation
          // retirée, ticket gardé deux fois compté une fois, articles validés préférés au texte, prix au litre par la contenance
          const qx = lignesArticles("YAOURT NATURE ESSAI\n4 X 0,50 EUR 2,00 EUR A\nNAVET BLANC 2,50 0,898 kg 2,25 (3)\nRECAPITULATIF TVA", 0);
          const tLait = "LAIT ESSAI ECREM 6,62 EUR A\nEAU ESSAI 6 3,22 EUR A\nEAU ESSAI 6 -3,22 EUR A\nPAIN ESSAI 0,80 EUR A\nMONTANT DU 7,42 EUR\nRECAPITULATIF TVA";
          enregistrer("justificatifs", {type: "ticket", date: "2027-02-20", montant: 7.42, commercantNom: "Magasin essai", texteOCR: tLait});
          enregistrer("justificatifs", {type: "ticket", date: "2027-02-20", montant: 7.42, commercantNom: "Magasin essai", texteOCR: tLait});
          enregistrer("justificatifs", {type: "ticket", date: "2027-01-05", montant: 7, commercantNom: "Autre essai", texteOCR: "illisible", articles: [{libelle: "LAIT ESSAI ECREM", montant: 6.3}, {libelle: "PAIN ESSAI", montant: 0.7}]});
          enregistrer("justificatifs", {type: "facture", date: "2027-02-21", montant: 50, texteOCR: "LAIT ESSAI ECREM 50,00 EUR A"});
          enregistrer("justificatifs", {type: "facturette", date: "2027-02-25", montant: 9.84, commercantNom: "Magasin essai", texteOCR: "LAIT ESSAI ECREM 6,62 EUR A\nEAU ESSAI 3,22 EUR A\nMONTANT DU 9,84 EUR\nTICKET A CONSERVER\nRECAPITULATIF TVA"});
          modifierParametres({contenancesArticles: {[cleArticle("LAIT ESSAI ECREM")]: {valeur: 6, unite: "L"}}});
          const ach = filtrerAchats(achatsArticles(), "essai");
          const art = articlesDesAchats(filtrerAchats(achatsArticles(), "lait essai"));
          v("prix des articles : quantité et poids lus, annulation retirée, doublon de ticket et facture écartés, ticket typé facturette lu, prix au litre",
            [qx.map(l => l.libelle + " " + (l.quantite || "") + " " + (l.poids || "")).join(" | "), ach.map(a => a.date + " " + a.libelle + " " + a.montant + (a.lu ? " lu" : "")).join(" | "),
             art.length, Math.round(art[0].dernier.prixUnitaire * 1000) / 1000, art[0].dernier.unite, Math.round(ecartPrix(art[0]) * 1000) / 1000],
            ["YAOURT NATURE ESSAI 4  | NAVET BLANC  0.898", "2027-02-25 LAIT ESSAI ECREM 6.62 lu | 2027-02-25 EAU ESSAI 3.22 lu | 2027-02-20 LAIT ESSAI ECREM 6.62 lu | 2027-02-20 PAIN ESSAI 0.8 lu | 2027-01-05 LAIT ESSAI ECREM 6.3 | 2027-01-05 PAIN ESSAI 0.7", 1, 1.103, "L", 0]);
          // Nettoyage et comparaison entre magasins (17/12/2026)
          enregistrer("justificatifs", {type: "ticket", date: "2027-03-02", montant: 3.4, commercantNom: "Crèmerie essai", texteOCR: "LAIT DEMI ECR FERME 1,30 EUR A\nDont TVF 0,07 EUR A\nEng CE 2,10 EUR A\nVers Cert Sign 0,01 EUR A\nRECAPITULATIF TVA"});
          modifierParametres({contenancesArticles: Object.assign({}, LIVRE.parametres.contenancesArticles, {[cleArticle("LAIT DEMI ECR FERME")]: {valeur: 1, unite: "L"}}),
            produitsArticles: {[cleArticle("LAIT ESSAI ECREM")]: "Lait essai", [cleArticle("LAIT DEMI ECR FERME")]: "Lait essai"}});
          const tousA = achatsArticles(), cmp = comparaisonMagasins(filtrerAchats(tousA, "lait essai"));
          v("prix des articles : pied de ticket écarté, rayon par le lexique, produit commun comparé entre magasins (le moins cher en tête)",
            [tousA.filter(a => a.magasin === "Crèmerie essai").map(a => a.libelle + ">" + a.categorie).join(" | "), cmp.length, cmp[0]?.unite,
             cmp[0]?.lignes.map(l => l.magasin + " " + Math.round(l.dernier * 100) / 100 + " " + l.n).join(" | "), filtrerAchats(tousA, "", "", "Alimentation").some(a => a.libelle === "PAIN ESSAI")],
            ["LAIT DEMI ECR FERME>Alimentation", 1, "L", "Autre essai 1.05 1 | Magasin essai 1.1 2 | Crèmerie essai 1.3 1", true]);
          v("prix des articles : contenance lue en décimal (0,175 kg n'est pas 175)", [lireContenance("0,175"), lireContenance("6"), lireContenance("1.5"), lireContenance(" 0,75 "), isNaN(lireContenance("6 L"))], [0.175, 6, 1.5, 0.75, true]);
          v("ticket : article « CHT » (château) gardé, vins reconnus par l'appellation, comté AOP resté fromage",
            [lignesArticles("AOP MEDOC  CHT TOUR      10,68 EUR B\nAOP BOURG. ALIGOTE B      7,19 EUR B\nRECAPITULATIF TVA", 0).map(l => l.libelle + " " + l.montant).join(" | "),
             categorieArticle("AOP MEDOC CHT TOUR")?.sousCategorie, categorieArticle("AOP BOURG. ALIGOTE B")?.sousCategorie, categorieArticle("COMTE AOP 12 MOIS")?.sousCategorie],
            ["AOP MEDOC CHT TOUR 10.68 | AOP BOURG. ALIGOTE B 7.19", "Vins et spiritueux", "Vins et spiritueux", "Fromages et crèmerie"]);
          v("ticket : thé, café et infusions reconnus, glace au café exclue",
            [categorieArticle("*TWININGS THE LADY ..")?.sousCategorie, categorieArticle("CN.CAFE GRAINS ESPRE")?.sousCategorie, categorieArticle("INFUSION VERVEINE")?.sousCategorie, categorieArticle("GLACE CAFE")],
            ["Thé, café et infusions", "Thé, café et infusions", "Thé, café et infusions", null]);
          v("ticket : œufs imprimés « +UFS », jambon torchon, aiguillettes de poulet, moussaka en traiteur",
            [categorieArticle("LNA +UFS LABEL")?.sousCategorie, categorieArticle("2TR JB TORCH S")?.sousCategorie, categorieArticle("AIGUILLET.POUL")?.sousCategorie, categorieArticle("MOUSSAKA BOEUF")?.sousCategorie],
            ["Fromages et crèmerie", "Boucherie, charcuterie, volaille", "Boucherie, charcuterie, volaille", "Traiteur et plats préparés"]);
          v("ticket : pâtes, semoule, riz ; charcuterie à part de la boucherie ; lasagnes au traiteur",
            [categorieArticle("SEMOUL.FINE BL")?.sousCategorie, categorieArticle("COQUIL.CUIS.RA")?.sousCategorie, categorieArticle("RIZ BASMATI")?.sousCategorie, categorieArticle("SAUCISSON SEC")?.sousCategorie, categorieArticle("SAUCISSE TOULOUSE")?.sousCategorie, categorieArticle("LASAGNES BOLOGNAISE")?.sousCategorie],
            ["Pâtes, semoule, riz", "Pâtes, semoule, riz", "Pâtes, semoule, riz", "Boucherie, charcuterie, volaille", "Boucherie, charcuterie, volaille", "Traiteur et plats préparés"]);
          v("ticket : boulangerie scindée (pain et biscottes ; gâteaux et confiserie)",
            [categorieArticle("BISCOTTES HEUDEBERT")?.sousCategorie, categorieArticle("BAGUETTE TRADITION")?.sousCategorie, categorieArticle("TARTE AUX POMMES")?.sousCategorie, categorieArticle("HARIBO TAGADA")?.sousCategorie, categorieArticle("BISCUITS FRAISE")],
            ["Pain, biscottes, viennoiseries", "Pain, biscottes, viennoiseries", "Pâtisserie, gâteaux, confiserie", "Pâtisserie, gâteaux, confiserie", null]);
          v("ticket : farines, sucre, confiture en pâtisserie ; confit de canard en boucherie ; apéritifs",
            [categorieArticle("FRANCINE FARINE BLE")?.sousCategorie, categorieArticle("*BEGHIN SAY SUCRE P..")?.sousCategorie, categorieArticle("*BONNE MAMAN CONFIT..")?.sousCategorie, categorieArticle("CONFIT CANARD")?.sousCategorie, categorieArticle("CONFIT ANARD"), categorieArticle("*AUCHAN TORTILLA CH..")?.sousCategorie, categorieArticle("xKAMBLY FLUTES 3 GR.")?.sousCategorie, categorieArticle("NDIVE APERITIVE")],
            ["Sucres et produits pour pâtisserie", "Sucres et produits pour pâtisserie", "Sucres et produits pour pâtisserie", "Boucherie, charcuterie, volaille", null, "Apéritifs salés sucrés", "Apéritifs salés sucrés", null]);
          v("ticket : eau et boissons (eaux, jus, sodas), biscuit toujours exclu",
            [categorieArticle("VOLVIC 6X1,5L")?.sousCategorie, categorieArticle("COCA COLA ZERO")?.sousCategorie, categorieArticle("JUS ORANGE PRESSEE")?.sousCategorie, categorieArticle("BISCUITS FRAISE")],
            ["Eau et boissons", "Eau et boissons", "Eau et boissons", null]);
          v("ticket : huile d'olive à part, condiments, épicerie non confondue avec les épices",
            [categorieArticle("HUILE D OLIVE AOP NYONS")?.sousCategorie, categorieArticle("*MAILLE VINAIGRE VI..")?.sousCategorie, categorieArticle("MAILLE MOUTARDE FORT")?.sousCategorie, categorieArticle("PETITE EPICERIE"), categorieArticle("HUILE TOURNESOL")?.sousCategorie],
            ["Huile d'olive", "Condiments, huiles et vinaigres", "Condiments, huiles et vinaigres", null, "Condiments, huiles et vinaigres"]);
          {
            // Sous-catégorie créée par l'utilisateur sous un autre nom : le lexique la retrouve par son premier mot
            const avant = (LIVRE.parametres.categories["Alimentation"] || []).slice();
            LIVRE.parametres.categories["Alimentation"] = avant.concat(["Condiments, huile et vinaigre, sel, cornichons etc."]);
            const r = categorieArticle("MOUTARDE FORTE")?.sousCategorie;
            LIVRE.parametres.categories["Alimentation"] = avant;
            v("ticket : le lexique suit le nom de sous-catégorie choisi par l'utilisateur", r, "Condiments, huile et vinaigre, sel, cornichons etc.");
            // Renommage : les libellés appris suivent
            ajouterCategorie("Rayon essai", "Crèmerie essai");
            const lexAvant = LIVRE.parametres.lexiqueTickets;
            LIVRE.parametres.lexiqueTickets = Object.assign({}, lexAvant || {}, {"YAOURT ESSAI": "Rayon essai|Crèmerie essai"});
            renommerSousCategorie("Rayon essai", "Crèmerie essai", "Crèmerie et œufs essai");
            const apres = LIVRE.parametres.lexiqueTickets["YAOURT ESSAI"], prop = categorieArticle("YAOURT ESSAI")?.sousCategorie;
            LIVRE.parametres.lexiqueTickets = lexAvant; delete LIVRE.parametres.categories["Rayon essai"];
            v("ticket : un renommage de sous-catégorie met à jour les libellés appris", [apres, prop], ["Rayon essai|Crèmerie et œufs essai", "Crèmerie et œufs essai"]);
          }
          // Arrondi solidaire : débit rond supérieur au ticket de moins d'un euro, total confirmé par le récapitulatif
          const tArr = "BEURRE PAYS.BR T1 7.10Eur\nKLEENEX MOUCH. T2 2.95Eur\nTOTAL A PAYER 10.05Eur\nTaux-T-Tot.HT-Tot.TVA-Tot.TTC+\n5,5% | 6.73| 0.37| 7.10|\n20% | 2.46| 0.49| 2.95|";
          const pa = propositionTicket({montant: -11, categorie: "Alimentation", sousCategorie: "Courses"}, {texteOCR: tArr});
          const pb = propositionTicket({montant: -10.05, categorie: "Alimentation", sousCategorie: "Courses"}, {texteOCR: tArr});
          v("ticket : arrondi solidaire proposé en don, total exact ; rien sans écart",
            [pa.lignes.filter(l => l.source === "arrondi").map(l => l.categorie + "=" + l.montant).join(), pa.reste, pa.recap.length, pb.lignes.some(l => l.source === "arrondi"), categorieArticle("ARRONDI SOLIDAIRE")?.categorie],
            ["Dons=0.95", 0, 2, false, "Dons"]);
          // Taux du reste non lu : codes A/B rapprochés du récapitulatif ; rien si une ligne n'a pas de code
          const lr = [{montant: 1.57, code: "A"}, {montant: 3.49, code: "A"}, {montant: 3.45, code: "B"}, {montant: 3.36, code: "A"}, {montant: 1.39, code: "A"}];
          const rc = [{taux: 5.5, ttc: 9.81}, {taux: 20, ttc: 9.45}];
          v("ticket : taux du reste non lu déduit du récapitulatif de TVA",
            [JSON.stringify(tauxDuReste(lr, rc)), tauxDuReste(lr.concat([{montant: 1, code: ""}]), rc), JSON.stringify(tauxDuReste([{montant: 2, code: ""}], [{taux: 5.5, ttc: 5}])), tauxDuReste(lr, [{taux: 5.5, ttc: 9.81}, {taux: 20, ttc: 3.45}])],
            ['[{"taux":20,"montant":6}]', null, '[{"taux":5.5,"montant":3}]', null]);
          // Ticket et facturette photographiés à part : le ticket détaillé est choisi ; filtre « à ventiler »
          const jf = enregistrer("justificatifs", {type: "facturette", date: "2027-02-10", montant: 12.1, texteOCR: "CARTE BANCAIRE\nSANS CONTACT\nMONTANT 12,10 EUR\nTICKET CLIENT"});
          const jt = enregistrer("justificatifs", {type: "ticket", date: "2027-02-10", montant: 12.1, texteOCR: supe});
          const ot = enregistrer("operations", {compte: "x", date: "2027-02-10", montant: -12.1, libelle: "ESSAI TICKET", categorie: "Alimentation", sousCategorie: "Courses", nature: "Courante", justificatifs: [jf.id, jt.id]});
          const of = enregistrer("operations", {compte: "x", date: "2027-02-11", montant: -12.1, libelle: "ESSAI FACTURETTE", categorie: "Alimentation", sousCategorie: "Courses", nature: "Courante", justificatifs: [jf.id]});
          const e1 = etatTicket(ot); ot.ventilation = [{montant: -12.1, categorie: "Alimentation", sousCategorie: "Courses"}, {montant: 0}];
          v("ticket détaillé préféré à la facturette ; filtre à ventiler, ventilé, facturette seule exclue",
            [ticketDeOperation(ot)?.id === jt.id, e1, etatTicket(ot), etatTicket(of)], [true, "a_ventiler", "ventile", ""]);
          v("ticket : récapitulatif à un seul taux sans lignes, pas « détaillé » ; à deux taux, oui",
            [texteDetaille("Taux-T-Tot.HT-Tot.TVA-Tot.TTC\n5,5% | 24.44| 1.34| 25.78|", 25.78), texteDetaille("RECAPITULATIF TVA\nA 5,50% 6,28 0,35 6,63\nB 20,00% 2,83 0,56 3,39\nTOTAL", 10.02)], [false, true]);
          for (const x of [ot, of]) supprimer("operations", x.id); for (const x of [jf, jt]) supprimer("justificatifs", x.id);
          // Remise non lue : les lignes dépassent le total, l'écart est déduit de la catégorie de l'opération
          const opr = {montant: -11, categorie: "Alimentation", sousCategorie: "Courses", lieu: ""};
          const prr = propositionTicket(opr, {texteOCR: supe});
          const pr2 = partsDepuisLignes(opr, prr.lignes, prr.reste);
          v("ticket : remise non lue déduite de la catégorie de l'opération, total exact",
            [prr.reste, pr2.find(x => x.sousCategorie === "Courses")?.montant, Math.round(pr2.reduce((s, x) => s + x.montant, 0) * 100) / 100, pr2.some(x => x.montant > 0)],
            [-1.1, -0.95, -11, false]);
          // Reste classé ailleurs que dans la catégorie de l'opération (article dont le montant est perdu)
          const prc = partsDepuisLignes({montant: -9, categorie: "Alimentation", sousCategorie: "Courses"}, [{libelle: "PAIN", montant: 3, categorie: "Alimentation", sousCategorie: "Boulangerie"}], 6, {categorie: "Alimentation", sousCategorie: "Fruits"});
          v("ticket : catégorie du reste choisie", prc.map(x => x.sousCategorie + "=" + x.montant).join(" "), "Boulangerie=-3 Fruits=-6");
        }
        {
          const bl = {lignes: [{categorie: "Assurances essai", sousCategorie: "Habitation", nature: "Courante", annuel: 1200, repartition: {Ville: 0.5, Campagne: 0.5}, logement: true}]};
          const o1 = enregistrer("operations", {compte: "x", date: "2027-03-05", montant: -100, libelle: "ESSAI ASSURANCE", categorie: "Assurances essai", sousCategorie: "Habitation", nature: "Courante", lieu: ""});
          const o2 = enregistrer("operations", {compte: "x", date: "2027-03-06", montant: -30, libelle: "ESSAI ASSURANCE 2", categorie: "Assurances essai", sousCategorie: "Habitation", nature: "Courante", lieu: "Ville"});
          const rp = l => somme(tableauBudget(bl, 2027, 3, 3, l).filter(x => x.categorie === "Assurances essai"), x => x.realise);
          v("lieu : dépense sans lieu répartie comme son budget, dépense localisée gardée", [rp("Ville"), rp("Campagne"), rp("Autres"), estLogement(tableauBudget(bl, 2027, 3, 3, "Ville")[0])], [80, 50, 0, true]);
          supprimer("operations", o1.id); supprimer("operations", o2.id);
        }
        {
          const bd = {lignes: [{categorie: "Énergie essai", sousCategorie: "Élec et gaz", nature: "Courante", annuel: 1200}, {categorie: "Énergie essai", sousCategorie: "Élec et gaz", nature: "Courante", annuel: 2400}]};
          const od = enregistrer("operations", {compte: "x", date: "2027-04-05", montant: -100, libelle: "ESSAI ENERGIE", categorie: "Énergie essai", sousCategorie: "Élec et gaz", nature: "Courante"});
          const td = tableauBudget(bd, 2027, 4, 4, "").filter(x => x.categorie === "Énergie essai");
          v("budget : deux lignes de même nom réunies, réalisé compté une fois", [td.length, td[0].budget, td[0].realise], [1, 300, 100]);
          supprimer("operations", od.id);
        }
        {
          const be = enregistrer("budgets", {annee: 2031, nom: "Essai emplois", lignes: [{id: "lb-essai-e", categorie: "Énergie essai 2", sousCategorie: "Électricité – Ville", nature: "Courante", annuel: 100}]});
          const absente = !(LIVRE.parametres.categories["Énergie essai 2"] || []).includes("Électricité – Ville");
          const vue = sousCategoriesEmployees().has("Énergie essai 2|Électricité – Ville");
          renommerSousCategorie("Énergie essai 2", "Électricité – Ville", "Électricité et gaz – Ville");
          v("catégories : sous-catégorie employée mais absente des réglages, proposée et renommée", [absente, vue, obtenir("budgets", be.id).lignes[0].sousCategorie], [true, true, "Électricité et gaz – Ville"]);
          supprimer("budgets", be.id); delete LIVRE.parametres.categories["Énergie essai 2"];
        }
        v("synthèse par site : type de la ligne (choix, ancienne case, catégorie)", [typeSiteLigne({site: "site"}, "Voiture"), typeSiteLigne({logement: true}, "Assurances"), typeSiteLigne(null, "Logement"), typeSiteLigne({}, "Alimentation")], ["site", "logement", "logement", "foyer"]);
        {
          const avant = ETAT_ECRAN.budget; ETAT_ECRAN.budget = {mois: "2031-03", budget: "bx-essai-inexistant"};
          const memeObjet = selectionBudget() === ETAT_ECRAN.budget;
          v("coût par site : même mois et même budget que Budget et réalisé", [memeObjet, moisCourant(selectionBudget()), budgetChoisi(selectionBudget(), 2031)?.id || null], [true, "2031-03", budgetActif(2031)?.id || null]);
          if (avant) ETAT_ECRAN.budget = avant; else delete ETAT_ECRAN.budget;
        }
        v("facturette : le commerçant suit la ligne « LE jj/mm », pas une lecture parasite en tête", [
          extraireTicket("prete\nCARTE BANCAIRE\nCREDIT MUTUEL\nA0000000421010\nCB\nLE 17/10/26 A 15:20:37\nBIJOUTERIE ESSAI\nVille\n26400\n############7998\nMONTANT= 49,00 EUR\nDEBIT\nTICKET CLIENT\nA CONSERVER").enseigne,
          extraireTicket("prete\nCARTE BANCAIRE\nFOURNIL ESSAI\nMONTANT 3,20 EUR\nTICKET CLIENT").enseigne], ["BIJOUTERIE ESSAI", "FOURNIL ESSAI"]);
        {
          const poignee = (name, chemin) => ({name, chemin, isSameEntry: async o => o.chemin === chemin, resolve: async o => o.chemin.startsWith(chemin + "/") ? o.chemin.slice(chemin.length + 1).split("/") : null});
          const archivesT = poignee("02 Finances", "C/Documents/02 Finances"), depotT = poignee("À importer", "E/Budget/À importer");
          const r = [await conflitDossiers("depot", poignee("02 Finances", "C/Documents/02 Finances"), archivesT), await conflitDossiers("depot", poignee("Banque", "C/Documents/02 Finances/Banque"), archivesT),
            await conflitDossiers("archives", poignee("Documents", "C/Documents"), poignee("02 Finances", "C/Documents/02 Finances")), await conflitDossiers("depot", depotT, archivesT)];
          v("dossiers d'import : dépôt et archives jamais confondus ni imbriqués", r.map(x => x ? x.split(" : ")[0].replace(/«[^»]*»/g, "«»") : ""),
            ["«» est déjà le dossier des archives", "«» est à l'intérieur du dossier des archives («»)", "«» contient le dossier de dépôt («»)", ""]);
        }
        {
          const an = aujourdhui().slice(0, 4), j = aujourdhui().slice(8, 10), m = aujourdhui().slice(5, 7);
          const fe = extraireTicket("Facture\nn° Date\n2 6 – 11 – 10 3 " + (+j) + " / " + m[0] + " " + m[1] + " /" + an.slice(0, 3) + " " + an[3] + "\nMontant à régler TTC 2 880 €");
          v("facture : date émiettée par le PDF lue en entier, numéro sans la date collée", [fe.date, fe.numero], [aujourdhui(), "2611103"]);
          // Dates fixes : le cas ci-dessus suit le jour d'exécution et n'échouait que du 1er au 9 du mois (constaté le 04/12/2026)
          const emiettee = jour => extraireTicket("Facture\nn° Date\n2 6 – 11 – 10 3 " + jour + " / 1 1 /202 6\nMontant à régler TTC 2 880 €");
          v("facture : date émiettée, jour d'un ou de deux chiffres collé au numéro", [emiettee("4").date, emiettee("4").numero, emiettee("11").date, emiettee("11").numero],
            ["2026-11-04", "2611103", "2026-11-11", "2611103"]);
          v("facture : date émiettée, 31 novembre impossible relu au 1er", [emiettee("1").date, emiettee("1").numero], ["2026-11-01", "2611103"]);
          v("numéro de facture : date collée sans zéro au jour", numeroFacture(["Facture", "n° Date", "26 – 11 – 103 1 / 0 1 /202 7"], "2027-01-01"), "2611103");
          v("numéro de facture : annotation « Payée le » entre l'en-tête et le numéro", [numeroFacture(["Facture", "n° Date", "Payée le 17/12/2026 Vir", "27 – 02 – 104 17/12/2026", "Inscrit à l'ordre n° 012345 - Assuré à la mutuelle"], "2026-12-17"), numeroFacture(["Payé le 03/02/2027, facture n° F-2027-0042"])], ["2702104", "F20270042"]);
          // Morceaux de PDF qui se touchent : date recollée, numéro à part ; sans date à gagner, la ligne ne bouge pas
          const mor = (...m) => joindreMorceaux(m.map(([x, fin, t]) => ({x, fin, t})));
          v("PDF : date en morceaux recollée, autres lignes inchangées", [mor([113.6, 123, "10"], [123, 127.7, "3"], [152.9, 157.6, "1"], [157.6, 167.3, "/0"], [167.3, 172, "1"], [172, 190, "/202"], [190, 195, "7"]),
            mor([10, 20, "12"], [20, 25, "3"], [80, 90, "45,00"]), mor([10, 40, "03/01/2027"], [40, 45, "7"])], ["103 1/01/2027", "12 3 45,00", "03/01/2027 7"]);
          const jd = enregistrer("justificatifs", {type: "facture", date: "2031-04-02", montant: 2880, commercant: "cm-essai-doublon", numero: "2611103", statut: "a_rapprocher", operations: []});
          v("doublon : même fournisseur, montant et jour signalés quand le numéro manque d'un côté", [justificatifDejaLa({montant: 2880, date: "2031-04-02", commercant: "cm-essai-doublon"})?.id, justificatifDejaLa({montant: 2880, date: "2031-04-02", commercant: "cm-essai-doublon", numero: "999"})], [jd.id, null]);
          supprimer("justificatifs", jd.id);
        }
        {
          const cpt = comptesDeType("courant")[0];
          const ep = enregistrer("echeances", {libelle: "Enveloppe essai", projet: "Chantier essai", categorie: "Travaux essai", sousCategorie: "", montant: -10000, recurrence: "unique", debut: ajouterJours(aujourdhui(), 200), enveloppe: true, active: true});
          const jf = enregistrer("justificatifs", {type: "facture", date: aujourdhui(), montant: 1000, categorie: "Travaux essai", sousCategorie: "Études", carte: "CPT:" + cpt.id, statut: "a_rapprocher", operations: [], texteOCR: "Le délai de paiement est de 1 mois à compter de la date d'émission"});
          const etat1 = [projetDePiece(jf), statutFacture(jf), delaiPaiement(jf), montantEcheance(ep), encoursSaisis().lignes.some(l => /^Virements/.test(l.moyen) && l.montant >= 1000)];
          const dp = ajouterJours(aujourdhui(), -3);
          enregistrer("justificatifs", Object.assign(jf, {datePaiement: dp}));
          const etat2a = [statutFacture(jf), montantEcheance(ep), encoursSaisis().lignes.some(l => /^Virements/.test(l.moyen) && l.montant >= 1000)];
          const sim = simulerEpargne({jours: 30});
          const op = enregistrer("operations", {compte: cpt.id, date: ajouterJours(dp, 2), montant: -1000, libelle: "VIR ESSAI PROJET", categorie: "Travaux essai", sousCategorie: "Études", nature: "Exceptionnelle"});
          const etat2 = [...etat2a, candidats([jf]).some(c => c.op.id === op.id)];
          v("projet : facture à payer puis payée (enveloppe nette, en-cours, rapprochement autour de la date du paiement)", [etat1, etat2, sim.evenements.some(e => e.genre === "projet" && /Facture/.test(e.libelle))],
            [["Chantier essai", "a_payer", 30, -9000, false], ["payee", -9000, true, true], true]);
          supprimer("operations", op.id); supprimer("justificatifs", jf.id); supprimer("echeances", ep.id);
        }
        {
          const ep = enregistrer("echeances", {libelle: "Enveloppe essai devis", projet: "Chantier devis essai", categorie: "Travaux devis essai", sousCategorie: "", montant: -20000, recurrence: "unique", debut: ajouterJours(aujourdhui(), 200), enveloppe: true, active: true});
          const dv = enregistrer("justificatifs", {type: "engagement", statut: "engagement", date: aujourdhui(), montant: 4200, categorie: "Travaux devis essai", sousCategorie: "Déménagement", commercantNom: "Déménageur essai", operations: []});
          const avant = [suiviDevis("Chantier devis essai").map(s => [s.signe, s.reste]), etatProjet("Chantier devis essai").engage];
          enregistrer("justificatifs", Object.assign(dv, {dateSignature: aujourdhui()}));
          const fa = enregistrer("justificatifs", {type: "facture", statut: "a_rapprocher", date: aujourdhui(), montant: 1260, categorie: "Travaux devis essai", sousCategorie: "Déménagement", commercantNom: "Déménageur essai", operations: []});
          const ap = etatProjet("Chantier devis essai");
          v("projet : devis à l'étude puis signé, facture en déduction, devis hors paiements", [avant, ap.engage, ap.aFacturer, ap.du, facturesDuProjet("Chantier devis essai").length, montantEcheance(ep), encoursSaisis().lignes.some(l => l.montant === 4200 || l.montant === 5460)],
            [[[[false, 0]], 0], 4200, 2940, 1260, 1, -18740, false]);
          supprimer("justificatifs", fa.id); supprimer("justificatifs", dv.id); supprimer("echeances", ep.id);
        }
        v("devis reconnu à la lecture, facture inchangée", [extraireTicket("ENTREPRISE ESSAI\nDEVIS CONTRAT n° 38084\nCONDITIONS DE PAIEMENT : arrhes 30 %\nPRIX TTC 4 200,00").type, extraireTicket("Etude de sol\nN° devis : D004722 du 06/10/2026\nTOTAL T.V.A 20% 439,60 €\nMONTANT DE L'OFFRE 2198,00 € HT soit 2637,60 € TTC\nAcompte de 50% (1 318,80 € TTC)").montant,
          extraireTicket("Réf. Devis : CL27-0013\nD E V I S\nNet à payer (Euro) 334,30\nLa TVA appliquée sera celle en vigueur à date de facture.\nFacture, il sera appliqué des pénalités").type, extraireTicket("DEVIS CONTRAT n° 1\nNOTRE PRIX 3 500,00 700,00 4 200,00\nPrévoir 3800€ TTC en sus pour la relivraison.").montant,
          extraireTicket("Facture\nn° 26-11-103\nSuite au devis du 20/05\nMontant TTC 2 880 €").type, extraireTicket("FACTURE D'ACOMPTE\nSelon devis n° 12\nTotal 500,00").type], ["engagement", 2637.6, "engagement", 4200, "facture", "facture"]);
        {
          const fo = enregistrer("commercants", {nom: "Chauffagiste essai", alias: [], stats: {}, natures: {}});
          const ep = enregistrer("echeances", {libelle: "Enveloppe essai acompte", projet: "Chantier acompte essai", categorie: "Travaux acompte essai", sousCategorie: "", montant: -20000, recurrence: "unique", debut: ajouterJours(aujourdhui(), 200), enveloppe: true, active: true});
          const dv = enregistrer("justificatifs", {type: "engagement", statut: "engagement", date: aujourdhui(), dateSignature: aujourdhui(), montant: 6000, categorie: "Travaux acompte essai", sousCategorie: "Chaudière", commercant: fo.id, commercantNom: fo.nom, operations: []});
          const op = enregistrer("operations", {compte: comptesDeType("courant")[0].id, date: aujourdhui(), montant: -1800, libelle: "VIR ACOMPTE ESSAI", commercant: fo.id, categorie: "Travaux acompte essai", sousCategorie: "Chaudière", nature: "Exceptionnelle"});
          const s1 = suiviDevis("Chantier acompte essai")[0];
          const fa = enregistrer("justificatifs", {type: "facture", statut: "a_rapprocher", date: aujourdhui(), montant: 6000, categorie: "Travaux acompte essai", sousCategorie: "Chaudière", commercant: fo.id, commercantNom: fo.nom, operations: []});
          const s2 = suiviDevis("Chantier acompte essai")[0];
          v("devis : acompte payé sur devis déduit avant la facture, puis facture finale", [[s1.paye, s1.facture, s1.reste], [s2.paye, s2.facture, s2.reste]], [[1800, 0, 4200], [1800, 6000, 0]]);
          supprimer("justificatifs", fa.id); supprimer("operations", op.id); supprimer("justificatifs", dv.id); supprimer("echeances", ep.id); supprimer("commercants", fo.id);
        }
        {
          const fa = enregistrer("commercants", {nom: "Architecte essai A", alias: [], stats: {}, natures: {}}), fb = enregistrer("commercants", {nom: "Architecte essai B", alias: [], stats: {}, natures: {}});
          const ep = enregistrer("echeances", {libelle: "Enveloppe essai mission", projet: "Chantier mission essai", categorie: "Travaux mission essai", sousCategorie: "", montant: -50000, recurrence: "unique", debut: ajouterJours(aujourdhui(), 200), enveloppe: true, active: true});
          const dv = enregistrer("justificatifs", {type: "engagement", statut: "engagement", date: "2026-05-20", dateSignature: "2026-05-24", montant: 12708, categorie: "Travaux mission essai", sousCategorie: "Honoraires", commercant: fa.id, commercantNom: fa.nom, fournisseursAssocies: [fb.id], operations: []});
          const cpt = comptesDeType("courant")[0].id, base = {compte: cpt, categorie: "Travaux mission essai", sousCategorie: "Honoraires", nature: "Exceptionnelle"};
          const ops = [["2026-01-16", -2800, fb], ["2026-07-30", -3132, fa], ["2026-07-30", -950, fb], ["2026-10-19", -4272, fa], ["2026-10-19", -1070, fb]].map(([date, montant, f]) => enregistrer("operations", Object.assign({date, montant, libelle: "VIR ESSAI MISSION", commercant: f.id}, base)));
          const s = suiviDevis("Chantier mission essai")[0];
          v("devis : fournisseur associé imputé à partir de la date du devis (paiement antérieur écarté)", [s.paye, s.reste], [9424, 3284]);
          for (const o of ops) supprimer("operations", o.id); supprimer("justificatifs", dv.id); supprimer("echeances", ep.id); supprimer("commercants", fa.id); supprimer("commercants", fb.id);
        }
        {
          let n = 0;
          const poignee = {name: "Archives essai", queryPermission: async () => "prompt", requestPermission: async () => { n++; if (n === 1){ const e = new Error("User activation is required to request permissions."); e.name = "SecurityError"; throw e; } return "granted"; }};
          const pr = autoriserDossier(poignee, true, "Dossier des archives");
          await new Promise(r => setTimeout(r, 30));
          const bouton = [...document.querySelectorAll("#dialogue .actions button")].find(b => b.textContent === "Autoriser");
          const vu = !!bouton; if (bouton) bouton.click();
          v("dossiers d'import : seconde autorisation de la séance demandée par une fenêtre « Autoriser »", [vu, await pr, n], [true, true, 2]);
        }
        {
          const fd = extraireTicket("MR MME DUPONT Jean\n5 rue de la Gare\nFACTURE N° FA26110265 DU 18/11/26\nASTIC ESSAI CHAUFFAGE\nNet à payer 133,07\ntoute somme, y compris l'acompte, non payée à sa date d'exigibilité");
          v("facture : le destinataire n'est pas le fournisseur, le « sa » des conditions n'est pas une forme sociale", [fd.enseigne, /payée à sa date/.test(fd.raisonSociale)], ["ASTIC ESSAI CHAUFFAGE", false]);
        }
        {
          let n = 0; const lente = {name: "Disque en veille", queryPermission: () => ++n === 1 ? new Promise(() => {}) : new Promise(r => setTimeout(() => r("granted"), 60))};
          v("dossiers : un disque qui se réveille lentement répond au second essai, sans fausse alerte", [await accesDossier(lente, "readwrite", 40), n], ["granted", 2]);
        }
        {
          const figee = {name: "Dépôt essai", queryPermission: () => new Promise(() => {}), requestPermission: async () => "granted"};
          v("dossiers : une poignée qui ne répond plus est signalée au lieu de bloquer l'écran", [await accesDossier(figee, "readwrite", 40), await autoriserDossier(figee, true, "Dossier de dépôt", 40)], ["muet", "muet"]);
        }
        v("ticket : la mention du vendeur n'est pas le magasin", extraireTicket("VENDEUR 01 VOUS A SERVI\nEPICERIE ESSAI\n20/10/26 11:02\nTOTAL 42,94").enseigne, "EPICERIE ESSAI");
        v("téléphone : saisie à valider ni rapprochée ni passée en espèces avant validation", [jv.statut, (jv.operations || []).length], ["a_rapprocher", 0]);
      }
      {
        const jd = await creerJustificatif({type: "facture", date: "2027-03-11", montant: 980, raisonSociale: "Jean Dupont, architecte essai", origine: "pc"});
        v("justificatif : la même pièce est repérée", [!!justificatifDejaLa({montant: 980, date: "2027-03-11", raisonSociale: "Jean Dupont, architecte essai"}), !!justificatifDejaLa({montant: 981, date: "2027-03-11", raisonSociale: "Jean Dupont, architecte essai"})], [true, false]);
      }
      v("factures : le numéro de société, de TVA ou de client n'est pas un numéro de facture ; « Facture » puis le numéro",
        [numeroFacture(["Exemple Network SA", "N° TVA : EU123456789", "N° de société : CH - 111 - 2223333 - 1", " Facture", "8400001", "Echéance :", "20/11/2027"]),
         numeroFacture(["SIRET : 123 456 789 00012", "Facture N° 2027-15"])],
        ["8400001", "202715"]);
      v("factures : numéro lu", [numeroFacture(["FACTURE", "N°D26-011", "Date de création : 13/10/2026"]), numeroFacture(["Facture", "n° Date", "2 6 – 0 7 – 10 2 12 / 10 /202 6"]), numeroFacture(["Facture n° F-2027-0042 du 03/02/2027"])],
        ["D26011", "2607102", "F20270042"]);
      {
        await creerJustificatif({type: "facture", date: "2027-03-12", montant: 500, raisonSociale: "Entreprise essai", numero: "F100", origine: "pc"});
        v("doublon : le numéro de facture fait foi", [!!justificatifDejaLa({raisonSociale: "Entreprise essai", numero: "F100", montant: 1, date: "2027-01-01"}), !!justificatifDejaLa({raisonSociale: "Entreprise essai", numero: "F101", montant: 500, date: "2027-03-12"})], [true, false]);
      }
      {
        await creerJustificatif({type: "facture", date: "2027-03-14", montant: 200, raisonSociale: "Encours essai", carte: "CPT:" + cj.id, origine: "pc"});
        const en = encoursSaisis();
        vrai("en-cours : virements saisis regroupés par compte", en.lignes.some(l => l.moyen === "Virements · " + cj.nom && l.montant >= 200));
      }
      {
        // Pièces ouvertes dont le débit est déjà arrivé (22/12/2026) : débit ressemblant sur une autre carte, montant voisin
        // chez le même fournisseur, relevé passé sans lui ; un achat plus récent que le relevé reste en attente
        const c1 = enregistrer("comptes", {nom: "Carte essai relevé A", type: "carte", banque: "Essai", carte: "X971", actif: true});
        const c2 = enregistrer("comptes", {nom: "Carte essai relevé B", type: "carte", banque: "Essai", carte: "X972", actif: true});
        const op = (c, date, montant, commercant) => enregistrer("operations", {compte: c.id, date, montant, libelle: "ESSAI RELEVE", commercant, categorie: "Divers", statut: "classe", justificatifs: []});
        const pc = (date, montant, commercant, type) => enregistrer("justificatifs", {type: type || "ticket", date, montant, commercant, carte: "X971", statut: "a_rapprocher", operations: []});
        const os = [op(c2, "2048-05-10", -89.17, "fe1"), op(c1, "2048-05-11", -24, "fe2"), op(c1, "2048-05-20", -5.55, "fe3")];
        const js = [pc("2048-05-10", 89.17, "fe1", "facture"), pc("2048-05-11", 23.2, "fe2"), pc("2048-05-02", 77.77, "fe4"), pc("2048-05-19", 41.41, "fe4"), pc("2048-05-22", 12.12, "fe2")];
        const d = piecesDejaAuReleve();
        v("pièces ouvertes : débit déjà arrivé, relevé passé, ou vraiment en attente", js.map(j => d.get(j.id) || "attente"), ["debit", "debit", "passe", "attente", "attente"]);
        const f = encoursSaisis(j => js.includes(j) && !d.has(j.id));
        v("en-cours : seules les vraies attentes", [f.n, Math.round(f.montant * 100) / 100], [2, 53.53]);
        for (const x of js) supprimer("justificatifs", x.id); for (const x of os) supprimer("operations", x.id); for (const x of [c1, c2]) supprimer("comptes", x.id);
      }
      {
        // Facture prélevée le mois suivant (23/12/2026) : comptée au mois de « Payée le », sur le tableau de bord affiché
        const cn = enregistrer("comptes", {nom: "Compte essai prélèvement", type: "courant", banque: "Essai", actif: true});
        const auj = aujourdhui(), m0 = auj.slice(0, 7), m1 = ajouterMois(m0 + "-01", 1).slice(0, 7);
        const lire = mois => { const z = h("div"); ECRANS.accueil.rendre(z, {mois}); const i = [...z.querySelectorAll(".indicateur")].find(x => /^Dépensé en/.test(x.textContent));
          return [lireMontant(i.querySelector(".val").textContent), [...z.querySelectorAll("tr")].filter(r => /^Virements et chèques émis/.test(r.textContent)).map(r => lireMontant(r.lastChild.textContent))[0] || 0]; };
        const avant = [lire(m0), lire(m1)];
        const ecart = j => { const x = enregistrer("justificatifs", Object.assign({type: "facture", date: auj, montant: 4000, categorie: "Logement", sousCategorie: "Loyer", statut: "a_rapprocher", operations: []}, j));
          const a = [lire(m0), lire(m1)]; supprimer("justificatifs", x.id); return [a[0][0] - avant[0][0], a[1][0] - avant[1][0], Math.abs(a[0][1] - avant[0][1])].map(Math.round); };
        v("facture prélevée le mois suivant : comptée à ce mois-là, pas encore émise", ecart({carte: "CPT:" + cn.id, datePaiement: m1 + "-05"}), [0, 4000, 0]);
        v("facture sans « Payée le », ou payée ce jour : comptée au mois en cours", [ecart({carte: "CPT:" + cn.id}), ecart({carte: "CPT:" + cn.id, datePaiement: auj})], [[4000, 0, 4000], [4000, 0, 4000]]);
        // Plus forts écarts du mois en cours (01/01/2027) : enveloppe du mois entier, paiements à venir du mois compris
        const demain = ajouterJours(auj, 1), ceMois = demain.slice(0, 7) === m0;
        const ligneEcart = datePaiement => { const x = enregistrer("justificatifs", {type: "facture", date: auj, datePaiement, montant: 400000, categorie: "Essai écart", sousCategorie: "", carte: "CPT:" + cn.id, statut: "a_rapprocher", operations: []});
          const z = h("div"); ECRANS.accueil.rendre(z, {mois: m0}); const dep = lire(m0)[0] - avant[0][0]; supprimer("justificatifs", x.id);
          const r = [...z.querySelectorAll("tr")].find(t => /^Essai écart/.test(t.textContent)); return [r ? lireMontant(r.children[2].firstChild.textContent) : 0, Math.round(dep)]; };
        v("écarts du mois en cours : pièce payée ce jour comptée", ligneEcart(auj), [400000, 400000]);
        // Le dernier jour du mois, demain est au mois suivant : ni dans les écarts, ni dans « Dépensé »
        v("écarts du mois en cours : paiement à venir du mois compté, comme « Dépensé »", ligneEcart(demain), ceMois ? [400000, 400000] : [0, 0]);
        // Budget affiché = enveloppe du mois (1/12 de l'année), un petit dépassement passe devant une grosse enveloppe intacte
        const actifs = vivants("budgets").filter(b => b.annee === +m0.slice(0, 4) && b.actif); for (const b of actifs) b.actif = false;
        const be = enregistrer("budgets", {annee: +m0.slice(0, 4), nom: "Budget essai écarts", actif: true, lignes: [["Essai gros", 12000], ["Essai petit", 504]].map(([categorie, annuel]) => ({nature: "Courante", categorie, sousCategorie: "x", annuel}))});
        const pe = enregistrer("justificatifs", {type: "ticket", date: auj, montant: 47, categorie: "Essai petit", sousCategorie: "x", carte: "CPT:" + cn.id, statut: "a_rapprocher", operations: []});
        const z0 = h("div"); ECRANS.accueil.rendre(z0, {mois: m0});
        const le = [...z0.querySelectorAll("tr")].filter(t => /^Essai (gros|petit) › x/.test(t.textContent)).map(t => [t.children[0].textContent, ...[1, 2, 3].map(k => lireMontant(t.children[k].firstChild.textContent))]);
        supprimer("justificatifs", pe.id); supprimer("budgets", be.id); for (const b of actifs) b.actif = true;
        v("écarts du mois en cours : enveloppe du mois entier, dépassements d'abord", le, [["Essai petit › x", 42, 47, -5], ["Essai gros › x", 1000, 0, 1000]]);
        supprimer("comptes", cn.id);
      }
      {
        // Encours par carte (22/12/2026) : achats non débités, plus les pièces en attente de cette carte, sans celles déjà débitées
        const c1 = enregistrer("comptes", {nom: "Carte essai encours", type: "carte", banque: "Essai", carte: "X973", actif: true}), auj = aujourdhui();
        const os = [[-10, -30.25, null], [-3, -20.5, null], [-3, 5, null], [-40, -99, ajouterJours(auj, -12)]].map(([j, montant, dateDebit]) => enregistrer("operations", {compte: c1.id, date: ajouterJours(auj, j), dateDebit, montant, libelle: "ESSAI ENCOURS", categorie: "Divers", statut: "classe", justificatifs: []}));
        const js = [["X973", 10.1], ["X973", 20.5], ["AMEX", 7]].map(([carte, montant]) => enregistrer("justificatifs", {type: "ticket", date: auj, montant, carte, statut: "a_rapprocher", operations: []}));
        const x = encoursParCarte(new Map([[js[1].id, "debit"]])).find(y => y.compte.id === c1.id);
        v("encours par carte : banque, saisi en attente, total", x && [x.banque, x.saisi, x.n, x.total, x.recu], [45.75, 10.1, 1, 55.85, ajouterJours(auj, -3)]);
        for (const y of js) supprimer("justificatifs", y.id); for (const y of os) supprimer("operations", y.id); supprimer("comptes", c1.id);
      }
      v("factures : montants entiers en euros", [f1.montant, f1.type, f2.montant, f2.type], [1070, "facture", 4272, "facture"]);
    }
    const t1 = extraireTicket("BOUCHERIE ST-VICTOR\nSARL VIANDES ST VICTOR\n12 rue Exemple\nGigot 1,2 kg 38,40\nSaucisses x6 10,20\nTOTAL TTC 48,60\nCB 48,60\n12/03/2027 10:48\nSIRET 123 456 789 00012");
    v("ticket : montant, date, heure", [t1.montant, t1.heure], [48.6, "10:48"]);
    v("ticket : raison sociale", t1.raisonSociale, "SARL VIANDES ST VICTOR");
    v("ticket : SIRET", t1.siret, "12345678900012");
    const t2 = extraireTicket("TICKET CLIENT\nA CONSERVER\nSALON LUCIE\nCAMPAGNE\nCARTE BANCAIRE\nXXXXXXXXXXXX0333\nSANS CONTACT\nMONTANT 86,00 EUR\nDEBIT\nLE 20/03/27 A 09:12");
    v("facturette : type et 4 chiffres", [t2.type, t2.carte4, t2.montant], ["facturette", "0333", 86]);

    /* --- Rapprochement : tolérance, facturette, achat groupé --- */
    const opCafe = vivants("operations").find(o => /CAFE/.test(o.libelle) && o.compte === carte.id);
    const j1 = enregistrer("justificatifs", {type: "facturette", date: "2027-03-04", montant: 12.3, carte: "X333", carte4: "0333", statut: "a_rapprocher", operations: []});
    rapprocherTout();
    // Pièce sans fournisseur ni catégorie à imposer : rapprochée d'office
    v("facturette rapprochée d'office (−1 jour, carte ****0333, rien ne change)", [obtenir("justificatifs", j1.id).statut, obtenir("justificatifs", j1.id).operations[0]], ["rapproche", opCafe.id]);
    const j2 = enregistrer("justificatifs", {type: "ticket", date: "2027-03-04", montant: 12.3, carte: "X333", statut: "a_rapprocher", operations: []});
    rapprocherTout();
    v("ticket du même achat : rattaché à la même opération", obtenir("justificatifs", j2.id).operations[0], opCafe.id);
    {
      // Pièce qui changerait la catégorie de l'opération : seulement proposée
      const opX = enregistrer("operations", {compte: carte.id, date: "2027-03-20", montant: -44.4, libelle: "LIBRAIRIE CHANGE", categorie: "Culture et loisirs", sousCategorie: "Livres, sorties, jeux", statut: "classe"});
      const jx = enregistrer("justificatifs", {type: "ticket", date: "2027-03-20", montant: 44.4, carte: "X333", categorie: "Maison", sousCategorie: "Bricolage et jardin", statut: "a_rapprocher", operations: []});
      rapprocherTout();
      const px = obtenir("justificatifs", jx.id);
      v("rapprochement qui changerait la catégorie : proposé, pas appliqué", [px.statut, (px.propositions || [])[0]?.op, obtenir("operations", opX.id).categorie], ["a_rapprocher", opX.id, "Culture et loisirs"]);
      const sx = propositionsSures().find(s => s.op.id === opX.id);
      vrai("proposition sûre listée pour validation en lot, avec ce qui change", !!sx && /catégorie : Culture/.test(sx.changements.join(" ")));
      supprimer("justificatifs", jx.id); supprimer("operations", opX.id);
      // Compléter n'est pas modifier : catégorie seulement devinée, fiche née de l'import sans rien appris
      const fProv = enregistrer("commercants", {nom: "Libelle Brut Essai", alias: ["LIBELLE BRUT ESSAI"], stats: {}, natures: {}});
      const fVrai = enregistrer("commercants", {nom: "Quincaillerie Essai", alias: [], stats: {"Maison|Bricolage et jardin": 3}, natures: {}});
      const opY = enregistrer("operations", {compte: carte.id, date: "2027-03-22", montant: -31.7, libelle: "LIBELLE BRUT ESSAI", commercant: fProv.id, categorie: "Culture et loisirs", sousCategorie: "Livres, sorties, jeux", statut: "propose"});
      const jy = enregistrer("justificatifs", {type: "ticket", date: "2027-03-22", montant: 31.7, carte: "X333", commercant: fVrai.id, commercantNom: fVrai.nom, categorie: "Maison", sousCategorie: "Bricolage et jardin", statut: "a_rapprocher", operations: []});
      rapprocherTout();
      const oy = obtenir("operations", opY.id);
      v("catégorie devinée et fiche provisoire : rapproché d'office, complété par la pièce", [obtenir("justificatifs", jy.id).statut, oy.categorie, oy.commercant], ["rapproche", "Maison", fVrai.id]);
      supprimer("justificatifs", jy.id); supprimer("operations", opY.id); supprimer("commercants", fVrai.id); if (obtenir("commercants", fProv.id)) supprimer("commercants", fProv.id);
    }
    {
      // La pièce validée prime sur un classement deviné (22/12/2026) ; l'accord reste demandé dans les autres cas, motif dit
      const f1 = enregistrer("commercants", {nom: "Primeur Essai Motif", alias: [], fixe: true, stats: {}, natures: {}});
      const f2 = enregistrer("commercants", {nom: "Autre Essai Motif", alias: [], fixe: true, stats: {}, natures: {}});
      const essai = (op, piece, doublon) => {
        const o = enregistrer("operations", Object.assign({compte: carte.id, date: "2027-03-24", montant: -17.23, libelle: "PRIMEUR ESSAI MOTIF", commercant: f1.id, categorie: "Alimentation", sousCategorie: "Courses", nature: "Courante", origine: "commercant", statut: "classe", justificatifs: []}, op));
        const o2 = doublon ? enregistrer("operations", Object.assign({}, o, {id: undefined, date: "2027-03-29", libelle: "SANS RAPPORT", commercant: f2.id, justificatifs: []})) : null;
        const j = enregistrer("justificatifs", Object.assign({type: "ticket", date: "2027-03-24", montant: 17.23, carte: "X333", commercant: f1.id, commercantNom: f1.nom, categorie: "Alimentation", sousCategorie: "Fruits et légumes", statut: "a_rapprocher", operations: []}, piece));
        rapprocherTout();
        const r = {o: obtenir("operations", o.id), j: obtenir("justificatifs", j.id)}; r.motif = r.j.statut === "rapproche" ? "" : motifAttente([r.j], candidats([r.j]));
        r.fin = () => { supprimer("justificatifs", j.id); supprimer("operations", o.id); if (o2) supprimer("operations", o2.id); };
        return r;
      };
      const a = essai({}, {});
      v("classement deviné, même fournisseur : la pièce l'emporte d'office", [a.j.statut, a.j.auto, a.o.sousCategorie], ["rapproche", true, "Fruits et légumes"]);
      delier(a.j);
      v("« Défaire » rend le classement d'avant", [a.o.sousCategorie, a.o.statut, !!a.o.verrou, a.o.classementAvant === undefined, a.j.statut], ["Courses", "classe", false, true, "a_rapprocher"]);
      rapprocherTout();
      v("rapprochement défait : jamais refait d'office, motif dit", [a.j.statut, /déjà défait/.test(motifAttente([a.j], candidats([a.j])))], ["a_rapprocher", true]);
      a.fin();
      for (const [nom, op, piece, motif, doublon] of [
        ["opération classée par l'utilisateur", {verrou: true}, {}, /déjà validé/], ["opération classée par une règle", {origine: "regle"}, {}, /règles/],
        ["fournisseur différent", {commercant: f2.id}, {}, /fournisseur différent : .*Autre Essai Motif/], ["moyen de paiement non précisé", {}, {carte: ""}, /moyen de paiement/],
        ["transfert", {categorie: "Transfert", sousCategorie: "Virement"}, {}, /transfert/], ["deux débits possibles", {}, {}, /plusieurs débits/, true]]){
        const x = essai(op, piece, doublon);
        v("accord demandé : " + nom, [x.j.statut, motif.test(x.motif), x.o.sousCategorie === (op.sousCategorie || "Courses")], ["a_rapprocher", true, true]);
        x.fin();
      }
      for (const f of [f1, f2]) supprimer("commercants", f.id);
    }
    {
      // Anomalies : période couverte par le relevé de la carte, pas de rapprochement ; piste donnée
      const oc = enregistrer("operations", {compte: carte.id, date: "2027-03-28", montant: -1, libelle: "COUVERTURE ESSAI"});
      const oa = enregistrer("operations", {compte: cj.id, date: "2027-03-08", montant: -45.5, libelle: "AUTRE COMPTE ESSAI", dateDebit: "2027-03-08"});
      const ja = enregistrer("justificatifs", {type: "ticket", date: "2027-03-08", montant: 45.5, carte: "X333", statut: "a_rapprocher", operations: []});
      const jb = enregistrer("justificatifs", {type: "ticket", date: "2027-03-08", montant: 77.7, carte: "X333", statut: "a_rapprocher", operations: []});
      const jc = enregistrer("justificatifs", {type: "ticket", date: "2027-03-27", montant: 66.6, carte: "X333", statut: "a_rapprocher", operations: []});
      const an = anomaliesRapprochement(), rs = id => an.find(a => a.j && a.j.id === id && a.genre !== "fournisseur non reconnu")?.raison || "";
      v("anomalies : autre compte signalé, aucun débit signalé, relevé pas encore arrivé exclu", [/même montant/.test(rs(ja.id)), /aucun débit/.test(rs(jb.id)), rs(jc.id)], [true, true, ""]);
      v("anomalies : fournisseur non reconnu, débit carte sans pièce (puis écarté)", [an.some(a => a.j === jc || a.j?.id === jc.id && a.genre === "fournisseur non reconnu"), an.some(a => a.op?.id === oc.id)], [true, true]);
      enregistrer("operations", Object.assign(oc, {sansPiece: true}));
      vrai("anomalies : débit marqué « pas de pièce » retiré", !anomaliesRapprochement().some(a => a.op?.id === oc.id));
      {
        // Pièce corrigée après le rapprochement : le débit exact est annoncé ; ticket qui nomme Amex signalé
        const oe = enregistrer("operations", {compte: carte.id, date: "2027-03-10", montant: -33.3, libelle: "DEBIT EXACT ESSAI"});
        const je = enregistrer("justificatifs", {type: "ticket", date: "2027-03-10", montant: 33.3, carte: "X333", statut: "a_rapprocher", operations: []});
        const jx = enregistrer("justificatifs", {type: "ticket", date: "2027-03-10", montant: 88.8, carte: "X333", statut: "a_rapprocher", operations: [], texteOCR: "MERCI\nAMERICAN EXPRESS\nDEBIT"});
        const an2 = anomaliesRapprochement(), rs2 = id => an2.find(a => a.j && a.j.id === id && a.genre !== "fournisseur non reconnu")?.raison || "";
        v("anomalies : débit exact sur la bonne carte annoncé ; ticket Amex signalé", [/^débit trouvé/.test(rs2(je.id)), /American Express/.test(rs2(jx.id))], [true, true]);
        // Choisir une pièce saisie depuis l'opération : le moyen de paiement faux est corrigé
        const jf = enregistrer("justificatifs", {type: "ticket", date: "2027-03-11", montant: 33.3, carte: "AMEX", statut: "a_rapprocher", operations: []});
        const pc = piecesSaisiesPour(oe).map(x => x.j.id);
        lierPieceSaisie(obtenir("justificatifs", je.id), oe);
        v("choisir une pièce saisie : pièces de même montant, toutes cartes ; liée, carte du relevé", [pc.includes(je.id), pc.includes(jf.id), pc.includes(jx.id), obtenir("justificatifs", je.id).statut, obtenir("justificatifs", je.id).carte],
          [true, true, false, "rapproche", "X333"]);
        delier(obtenir("justificatifs", je.id));
        for (const x of [je, jx, jf]) supprimer("justificatifs", x.id); supprimer("operations", oe.id);
      }
      const jv = enregistrer("justificatifs", {type: "ticket", date: "2026-09-15", montant: 12, carte: "X333", statut: "a_rapprocher", operations: []});
      const jn = enregistrer("justificatifs", {type: "notefrais", date: "2026-09-15", montant: 12, statut: "a_rapprocher", operations: []});
      v("pièce antérieure au contrôle : close, hors en-cours ; note de frais et saisie à valider restent ouvertes",
        [pieceClose(jv), encoursSaisis().lignes.some(l => (l.justificatifs || []).includes?.(jv.id)) || JSON.stringify(encoursSaisis()).includes(jv.id), pieceOuverte(jn), pieceClose(Object.assign({}, jv, {aValider: true}))], [true, false, true, false]);
      supprimer("justificatifs", jv.id); supprimer("justificatifs", jn.id);
      {
        // Ticket du 28/11 lu « 13/01/2026 », sans date de photo (04/12/2026) : jamais close, signalé ; une facture d'archive reste close
        const dc = debutAnomalies(), apres = ajouterJours(dc, 58) + "T10:00:00.000Z", avant = ajouterJours(dc, -261);
        const jt = enregistrer("justificatifs", {type: "ticket", date: avant, cree: apres, montant: 23.45, carte: "X333", commercantNom: "Essai date douteuse", statut: "a_rapprocher", operations: []});
        const ja = enregistrer("justificatifs", {type: "facture", date: avant, cree: apres, origine: "pc", montant: 23.45, commercantNom: "Essai archive", statut: "a_rapprocher", operations: []});
        const an = anomaliesRapprochement().find(a => a.j && a.j.id === jt.id && a.genre !== "fournisseur non reconnu");
        v("ticket saisi après le début du contrôle, daté d'avant : pas close, anomalie « date à vérifier » ; facture d'archive close",
          [pieceClose(jt), !!an, /date à vérifier/.test(an?.raison || ""), pieceClose(ja), anomaliesRapprochement().some(a => a.j && a.j.id === ja.id)], [false, true, true, true, false]);
        supprimer("justificatifs", jt.id); supprimer("justificatifs", ja.id);
      }
      {
        // Export du compte : une ligne carte n'est écartée que si l'achat est déjà sur une carte LCL (à un jour près)
        const ox = enregistrer("operations", {compte: carte.id, date: "2027-02-05", montant: -10, libelle: "DEJA SUR CARTE"});
        const lu = {genre: "compte", banque: "LCL", numero: "000099Z", periode: {debut: "2027-02-01", fin: "2027-02-28"}, soldeDebut: 0, soldeFin: -52.94,
          lignes: [{date: "2027-02-06", montant: -10, libelle: "DEJA SUR CARTE", type: "Carte"}, {date: "2027-02-06", montant: -42.94, libelle: "MANQUANT CARTE", type: "Carte"}]};
        const pr = preparerReleve(lu, cj);
        v("export du compte : achat déjà sur une carte écarté, achat absent gardé (sans titulaire)", [pr.ecartees.length, (pr.cartesSansTitulaire || []).map(l => l.libelle)], [1, ["MANQUANT CARTE"]]);
        v("export du compte : sans relevé CB importé, les lignes carte comptent comme débit des cartes (solde juste)", pr.controles.map(x => x.ok), [true]);
        // Achats réellement identiques (même jour, montant, marchand) : gardés tous quand le solde le prouve
        const id2 = Object.assign({}, lu, {soldeFin: -40, lignes: [1, 2, 3, 4].map(() => ({date: "2027-02-07", montant: -10, libelle: "ALBUM IDENTIQUE", type: "Carte"}))});
        const pi = preparerReleve(id2, cj);
        v("export du compte : achats identiques gardés tous quand le solde l'exige, règle ⌈n/2⌉ sinon", [pi.controles[0].ok, pi.doublonsLcl, preparerReleve(Object.assign({}, id2, {soldeFin: -20}), cj).doublonsLcl], [true, 0, 2]);
        v("export du compte : débit daté au dernier jour ouvré compris dans l'export, même s'il déborde sur le mois suivant", [dateDebitCartesExport({debut: "2026-10-25", fin: "2026-11-03"}), dateDebitCartesExport({debut: "2026-10-01", fin: "2026-10-29"})], ["2026-10-30", "2026-10-30"]);
        supprimer("operations", ox.id);
      }
      {
        // Relevé PDF LCL du compte (sens par la colonne, marque [C]) : lecture, contrôle des soldes, clôture
        const rel = ["RELEVE DE COMPTE", " du 08.04.2027 au 07.05.2027 - N° 12", "Indicatif : 8208 Compte : 99 Z", "ECRITURES DE LA PERIODE", "DATE LIBELLE VALEUR DEBIT CREDIT",
          "07.04 ANCIEN SOLDE 1 000,00 [C]", "10.04 PRLV SEPA ESSAI EAU 10.04.27 68,00", "REF.CLIENT:X", "12.04 VIREMENT ESSAI PENSION 12.04.27 1 454,82 [C]",
          "30.04 RELEVE CB AU 30/04/27 30.04.27 120,00", "07.05 SOLDE EN EUROS 2 266,82 [C]"].join(String.fromCharCode(10));
        const rc = extraireReleveCompteLcl(rel);
        v("relevé PDF du compte : écritures, sens, années, soldes cohérents", [rc.operations.map(o => o.date + " " + o.montant).join(" | "), rc.soldeDebut, rc.soldeFin, rc.controle.ok, rc.numero],
          ["2027-04-10 -68 | 2027-04-12 1454.82 | 2027-04-30 -120", 1000, 2266.82, true, "99Z"]);
        const oDeja = enregistrer("operations", {compte: cj.id, date: "2027-04-11", montant: -68, libelle: "PRLV EAU", dateDebit: "2027-04-11"});
        const oTrop = enregistrer("operations", {compte: cj.id, date: "2027-04-20", montant: -15, libelle: "DOUBLON ESSAI", dateDebit: "2027-04-20"});
        const lu = Object.assign({nom: "essai.pdf", cartes: []}, {genre: "releve_lcl", releveCompte: rc, numero: rc.numero, periode: rc.periode});
        const pc = preparerClotureLcl(lu);
        const oDup = enregistrer("operations", {compte: cj.id, date: "2027-04-11", montant: -68, libelle: "PRLV EAU", dateDebit: "2027-04-11"});
        const pcd = preparerClotureLcl(lu);
        v("clôture : doublon exact repéré (l'original apparié reste)", [(pcd.doublonsExacts.has(oDup.id) ? 1 : 0) + (pcd.doublonsExacts.has(oDeja.id) ? 1 : 0), pcd.doublonsExacts.has(oTrop.id)], [1, false]);
        supprimer("operations", oDup.id);
        v("clôture : conforme à 4 jours près, manquants proposés, ligne en trop signalée (non cochée)", [pc.conformes, pc.manquants.map(l => l.montant), pc.enTrop.map(o => o.id), pc.choixEnTrop.size], [1, [1454.82, -120], [oTrop.id], 0]);
        // Solde d'un export CSV tiré en cours de période : les manquantes d'avant y sont déjà (débit des cartes compris)
        const sCsv = enregistrer("soldes", {compte: cj.id, date: "2027-05-03", solde: 2266.82, source: "essai.csv"});
        const pcCsv = preparerClotureLcl(lu);
        v("clôture : manquantes antérieures au solde d'un export CSV non recomptées dans le contrôle du solde", [pcCsv.controles[pcCsv.controles.length - 1].ok, pcCsv.manquants.length], [true, 2]);
        supprimer("soldes", sCsv.id);
        const rr = appliquerClotureLcl(pc);
        const cb = vivants("operations").find(o => o.compte === cj.id && /^RELEVE CB AU/.test(o.libelle) && o.date === "2027-04-30");
        v("clôture appliquée : ajouts, rien supprimé sans coche, débit des cartes en Transfert, clôture notée", [rr.ajoutees, rr.supprimees, !!obtenir("operations", oTrop.id), cb?.sousCategorie, !!(LIVRE.parametres.clotures || {})[cj.id + "|2027-05-07"]], [2, 0, true, "Facture cartes", true]);
        for (const o of vivants("operations").filter(o => o.compte === cj.id && o.date >= "2027-04-08" && o.date <= "2027-05-07")) supprimer("operations", o.id);
        for (const s of vivants("soldes").filter(s => s.source === "essai.pdf")) supprimer("soldes", s.id);
        for (const i of vivants("imports").filter(i => i.fichier === "essai.pdf")) supprimer("imports", i.id);
        const cl = Object.assign({}, LIVRE.parametres.clotures); delete cl[cj.id + "|2027-05-07"]; modifierParametres({clotures: cl});
      }
      {
        // Relevé PDF Amex : en-tête des soldes, période, prélèvement, libellé sur la ligne suivante, « CR » de crédit
        const rel = ["American Express Relevé de compte", "Nom Numéro de Compte Date de relevé Prochain relevé", "TITULAIRE ESSAI xxxx-xxxxxx-99001 06/01/28 06/02/28",
          "Solde Précédent Nouveau Crédit Nouveau Débit Nouveau Solde Montant Dû en Euros", "100,00 - 105,00 + 1 230,50 = 1 225,50 1 225,50",
          "Le relevé du 7 décembre au 6 janvier 2028 comprend tous les frais et paiements reçus au 6 janvier 2028.",
          "Le règlement de votre relevé est prévu par prélèvement automatique sur votre compte bancaire à partir du 10/01/2028.",
          "12 déc 12 déc PRELEVEMENT AUTOMATIQUE ENREGISTRE-MERCI 100,00", "CR", "Opérations pour TITULAIRE ESSAI", "Carte xxxx-xxxxxx-99001",
          "6 déc 6 déc EPICERIE ESSAI VILLEESSAI 30,50", "20 déc 21 déc 1 200,00", "MAGASIN ESSAI VILLEESSAI", "2 janv 2 janv 5,00", "LIBRAIRIE ESSAI", "CR",
          "Total des dépenses pour TITULAIRE ESSAI 1 225,50"].join(String.fromCharCode(10));
        const ra = extraireReleveAmex(rel);
        v("relevé Amex : écritures, sens, années, libellé suivant, soldes cohérents", [ra.operations.map(o => o.date + " " + o.montant + " " + o.libelle).join(" | "), ra.periode.debut, ra.periode.fin, ra.prelevement, ra.soldeFin, ra.controle.ok, ra.numero],
          ["2027-12-12 100 PRELEVEMENT AUTOMATIQUE ENREGISTRE-MERCI | 2027-12-06 -30.5 EPICERIE ESSAI VILLEESSAI | 2027-12-20 -1200 MAGASIN ESSAI VILLEESSAI | 2028-01-02 5 LIBRAIRIE ESSAI", "2027-12-07", "2028-01-06", "2028-01-10", 1225.5, true, "99001"]);
        const amexAvant = compteAmex();
        const ax = amexAvant || enregistrer("comptes", {nom: "Amex essai", type: "carte", banque: "Amex", carte: "AMEX", compteDebit: cj.id, actif: true});
        const a1 = enregistrer("operations", {compte: ax.id, date: "2027-12-07", montant: -30.5, libelle: "EPICERIE ESSAI"});
        const a2 = enregistrer("operations", {compte: ax.id, date: "2027-12-22", montant: -9.99, libelle: "EN TROP ESSAI"});
        const a0 = enregistrer("operations", {compte: ax.id, date: "2027-11-20", montant: -50, libelle: "ANCIEN ESSAI"});
        const pa = preparerClotureAmex({nom: "amex-essai.pdf", genre: "releve_amex", releveAmex: ra, periode: ra.periode});
        v("clôture Amex : conforme à 3 jours, manquants proposés, en trop signalé, encours comparé", [pa.conformes, pa.manquants.map(l => l.montant).join(","), pa.enTrop.map(o => o.id), pa.controles.map(c => c.ok).join(",")],
          [1, "100,-1200,5", [a2.id], "true,false,false,true"]);
        const rx = appliquerClotureAmex(pa);
        const mag = vivants("operations").find(o => o.compte === ax.id && o.libelle === "MAGASIN ESSAI VILLEESSAI");
        v("clôture Amex appliquée : ajouts datés du prélèvement, apparié marqué, en trop gardé, clôture notée",
          [rx.ajoutees, rx.supprimees, mag?.dateDebit, obtenir("operations", a1.id).dateDebit, obtenir("operations", a1.id).releveAmex, !!obtenir("operations", a2.id), !!(LIVRE.parametres.clotures || {})[ax.id + "|2028-01-06"]],
          [3, 0, "2028-01-10", "2028-01-10", "2028-01-06", true, true]);
        v("clôture Amex : achat antérieur sans débit réputé réglé au paiement du solde précédent", [pa.anciens.map(o => o.id), rx.anciens, obtenir("operations", a0.id).dateDebit, obtenir("operations", a0.id).debitEstime],
          [[a0.id], 1, "2027-12-12", true]);
        const pa2 = preparerClotureAmex({nom: "amex-essai.pdf", genre: "releve_amex", releveAmex: ra, periode: ra.periode});
        v("clôture Amex refaite : tout conforme sauf la ligne en trop", [pa2.conformes, pa2.manquants.length, pa2.enTrop.length], [4, 0, 1]);
        for (const o of vivants("operations").filter(o => o.compte === ax.id && o.date >= "2027-11-01" && o.date <= "2028-01-10")) supprimer("operations", o.id);
        for (const i of vivants("imports").filter(i => i.fichier === "amex-essai.pdf")) supprimer("imports", i.id);
        const cl = Object.assign({}, LIVRE.parametres.clotures); delete cl[ax.id + "|2028-01-06"]; modifierParametres({clotures: cl});
        if (!amexAvant) supprimer("comptes", ax.id);
      }
      {
        // Chèque importé sans son numéro (colonne à part de l'export LCL) : rapproché au montant ; avec numéro, il doit correspondre
        const oc1 = enregistrer("operations", {compte: cj.id, date: "2027-03-20", montant: -524.03, libelle: "", type: "Chèque", dateDebit: "2027-03-20"});
        const jc1 = enregistrer("justificatifs", {type: "facture", date: "2027-03-13", montant: 524.03, carte: "CPT:" + cj.id, cheque: "5367918", statut: "a_rapprocher", operations: []});
        const avant = candidats([jc1]).some(x => x.op.id === oc1.id);
        enregistrer("operations", Object.assign(oc1, {cheque: "5367000", libelle: "CHQ. 5367000"}));
        v("chèque : sans numéro connu, rapproché au montant ; numéro différent, écarté", [avant, candidats([jc1]).some(x => x.op.id === oc1.id)], [true, false]);
        supprimer("operations", oc1.id); supprimer("justificatifs", jc1.id);
        const lc = creerOperation(cj, {date: "2027-03-21", montant: -10, libelle: "", type: "Chèque", cheque: "1234567", empreinte: "essai-chq"}, null);
        v("import : le numéro du chèque est gardé (libellé « CHQ. n° »)", [lc.cheque, lc.libelle], ["1234567", "CHQ. 1234567"]);
        supprimer("operations", lc.id);
      }
      const je = enregistrer("justificatifs", {type: "ticket", date: "2027-03-14", montant: 9.5, carte: "ESPECES", statut: "a_rapprocher", operations: []});
      creerOperationEspeces(je); const oe = obtenir("justificatifs", je.id).operations[0];
      delier(obtenir("justificatifs", je.id));
      v("espèces défait : l'opération en espèces disparaît avec le rapprochement", [!!obtenir("operations", oe), obtenir("justificatifs", je.id).statut], [false, "a_rapprocher"]);
      supprimer("justificatifs", je.id);
      {
        // Placement en double (numéro avec et sans lettre clé) : valeurs réunies sur le compte actif
        const pA = enregistrer("comptes", {nom: "PEA essai", type: "pea", numero: "012345", actif: true});
        const pB = enregistrer("comptes", {nom: "PEA essai B", type: "pea", numero: "012345Z", actif: false});
        enregistrer("valorisations", {compte: pB.id, date: "2026-12-31", valeur: 1000, source: "releve.pdf"});
        const nR = reunirPlacementsEnDouble();
        v("placement en double : valeurs réunies, import rattaché au compte actif", [nR, vivants("valorisations").filter(x => x.compte === pA.id).length, compteDuFichier({genre: "valorisation", numero: "012345Z", typeCompte: "pea"})?.id === pA.id], [1, 1, true]);
        for (const x of vivants("valorisations").filter(x => x.compte === pA.id)) supprimer("valorisations", x.id);
        supprimer("comptes", pA.id); supprimer("comptes", pB.id);
      }
      {
        // Relevé annuel de livret : solde au 31/12 tiré des écritures
        const NL2 = String.fromCharCode(10);
        const tl = ["RELEVE DE COMPTE", " du 01.02.2026 au 31.01.2027 - N° 3", "ECRITURES DE LA PERIODE", "DATE LIBELLE VALEUR DEBIT CREDIT", "31.01 ANCIEN SOLDE 12 119,39 [C]",
          "31.12 INTERETS AU : 31 12 26 31.12.26 . 363,57 [C]", "15.01 VIREMENT ESSAI 15.01.27 100,00", "31.01 SOLDE EN EUROS 12 382,96 [C]"].join(NL2);
        v("livret : solde au 31/12 lu dans le relevé annuel", soldesFinAnnee(tl), [{date: "2026-12-31", valeur: 12482.96}]);
        v("livret : jamais pris pour un relevé du compte courant", reconnaitrePdf("LIVRETA_09999099999_20270206.pdf", "LIVRET A" + NL2 + tl, null).genre, "valorisation");
      }
      {
        // Lot : nature d'une catégorie (projet) sur les opérations et les parts ventilées
        const on1 = enregistrer("operations", {compte: cj.id, date: "2027-02-10", montant: -100, libelle: "ESSAI NAT 1", categorie: "Catégorie essai", sousCategorie: "Études", nature: "Courante"});
        const on2 = enregistrer("operations", {compte: cj.id, date: "2027-02-11", montant: -50, libelle: "ESSAI NAT 2", categorie: "Catégorie essai", sousCategorie: "Honoraires", nature: "Hors budget"});
        const lotN = {actions: [{type: "natureCategorie", categorie: "Catégorie essai", nature: "Exceptionnelle"}]};
        const apN = preparerCorrections(lotN); appliquerCorrections(lotN);
        v("lot : nature d'une catégorie (aperçu, puis appliquée)", [apN.nb, obtenir("operations", on1.id).nature, obtenir("operations", on2.id).nature], [2, "Exceptionnelle", "Exceptionnelle"]);
        supprimer("operations", on1.id); supprimer("operations", on2.id);
      }
      {
        // Avis d'impôt : échéances lues, prélèvements DGFiP classés (une échéance par prélèvement)
        const NL = String.fromCharCode(10);
        const ir = echeancesAvisImpot(["Somme qu'il vous reste à payer", "6 623,00 €", "25 septembre 2026 : 1 655,00 €", "26 octobre 2026 : 1 655,00 €", "28 décembre 2026 : 1 658,00 €"].join(NL), "Impôt sur le revenu");
        const tf = echeancesAvisImpot(["Somme à payer", " 1 412,00 €", "Date limite de paiement : 15/10/2026"].join(NL), "Taxe foncière");
        const th = echeancesAvisImpot(["Montant de votre taxe d'habitation 1 787,00 €", "la somme à payer sera prélevée automatiquement le 28/12/2026."].join(NL), "Taxe d'habitation");
        v("avis d'impôt : échéancier, date limite + 10 jours, prélèvement daté", [ir.map(e => e.date + " " + e.montant).join(" | "), tf, th],
          ["2026-09-25 1655 | 2026-10-26 1655 | 2026-12-28 1658", [{date: "2026-10-25", montant: 1412}], [{date: "2026-12-28", montant: 1787}]]);
        const dA = enregistrer("documents", {genre: "avis_impot", titre: "Taxe foncière 2027", quoi: "Taxe foncière", echeances: [{date: "2027-10-25", montant: 1412}]});
        const oT = enregistrer("operations", {compte: cj.id, date: "2027-10-26", montant: -1412, libelle: "PRLV SEPA DIRECTION GENERALE DE", categorie: "À préciser", statut: "a_preciser", dateDebit: "2027-10-26"});
        const oT2 = enregistrer("operations", {compte: cj.id, date: "2027-10-27", montant: -1412, libelle: "PRLV SEPA DIRECTION GENERALE DE", categorie: "À préciser", statut: "a_preciser", dateDebit: "2027-10-27"});
        const nA = classerParAvisImpot();
        v("avis d'impôt : prélèvement classé Impôts › Taxe foncière, une seule fois", [nA, obtenir("operations", oT.id).sousCategorie, obtenir("operations", oT2.id).categorie], [1, "Taxe foncière", "À préciser"]);
        supprimer("operations", oT.id); supprimer("operations", oT2.id); supprimer("documents", dA.id);
      }
      v("banque du terminal : caisse régionale lue seule, jamais un fournisseur ; vrai commerçant accepté",
        [estBanqueTerminal("SUD RHONE ALPES"), estBanqueTerminal("Crédit Agricole Sud Rhône Alpes"), estBanqueTerminal("Pharmacie Sud Rhône Alpes"), estBanqueTerminal("La Savoureine")], [true, true, false, false]);
      // Débit sans pièce et pièce du même fournisseur à un écart près : appariés, rapprochés seulement sur décision
      const fq = enregistrer("commercants", {nom: "Hebergeur Essai", alias: [], stats: {}, natures: {}});
      const oq = enregistrer("operations", {compte: carte.id, date: "2027-03-12", montant: -15.74, libelle: "HEBERGEUR ESSAI COM", commercant: fq.id});
      const jq = enregistrer("justificatifs", {type: "facture", date: "2027-03-12", montant: 13.68, carte: "X333", commercant: fq.id, commercantNom: fq.nom, statut: "a_rapprocher", operations: []});
      const oq2 = enregistrer("operations", {compte: carte.id, date: "2027-03-13", montant: -16.5, libelle: "HEBERGEUR ESSAI COM", commercant: fq.id});
      const anq = anomaliesRapprochement(), aq = anq.find(a => a.op?.id === oq.id);
      v("écart de montant : pièce voisine proposée à un seul débit (le plus proche), pas rapprochée d'office", [aq?.genre, aq?.piece?.id, anq.find(a => a.op?.id === oq2.id)?.piece || null, obtenir("justificatifs", jq.id).statut], ["montant différent", jq.id, null, "a_rapprocher"]);
      supprimer("operations", oq2.id);
      rapprocherAvecEcart(obtenir("justificatifs", jq.id), obtenir("operations", oq.id));
      v("rapprocher quand même : lié, écart noté, plus d'anomalie", [obtenir("justificatifs", jq.id).statut, obtenir("justificatifs", jq.id).ecartMontant, anomaliesRapprochement().some(a => a.op?.id === oq.id)], ["rapproche", 2.06, false]);
      supprimer("justificatifs", jq.id); supprimer("operations", oq.id); supprimer("commercants", fq.id);
      {
        // Date à points lue comme un montant ; pièces incomplètes signalées sans attendre (22/12/2026)
        const NL = String.fromCharCode(10);
        v("date à points : jamais un montant ; vrais montants gardés",
          [extraireTicket(["prélevé au 20.11.2026", "Votre facture du 10.11.26", "13,08 €"].join(NL)).montant, extraireTicket(["total du montant prélevé au 20.11.2026", "13,08 €"].join(NL)).montant, extraireTicket(["TOTAL 20.11", "CB 20.11"].join(NL)).montant, extraireTicket("TOTAL TTC 1.250,00").montant, sansDates("45.99.2026 et 12.50")],
          [13.08, 13.08, 20.11, 1250, "45.99.2026 et 12.50"]);
        v("montant : régularisation négative jamais prise pour le total, montant prélevé après acomptes, date de facturette, avoir seul",
          [extraireTicket(["total du montant prélevé", "13,08 €", "Les montants sont calculés au prorata", "-13,98 €"].join(NL)).montant,
            extraireTicket(["Le montant de 65,10€ sera prélevé le 23/12/2026", "Total facture TTC 2333,70 €", "Paiements déjà effectués -2 268,60 €"].join(NL)).montant,
            extraireTicket("PAIEMENT 5 EUR 11.12/15:14").montant, extraireTicket(["Avoir", "TOTAL -12,50 €"].join(NL)).montant], [13.08, 65.1, 5, 12.5]);
        const fz = enregistrer("commercants", {nom: "Fromager Essai", alias: [], stats: {}, natures: {}});
        const pz = o => enregistrer("justificatifs", Object.assign({type: "ticket", date: "2027-06-10", carte: "X333", commercant: fz.id, commercantNom: fz.nom, statut: "a_rapprocher", operations: [], cree: aujourdhui() + "T10:00:00"}, o));
        const oz = enregistrer("operations", {compte: carte.id, date: "2027-06-11", montant: -35.7, libelle: "FROMAGER ESSAI", commercant: fz.id, categorie: "Alimentation", statut: "propose"});
        const z1 = pz({montant: 0, type: "facture", sansPiece: true}), z2 = pz({montant: 5, carte: "", date: "2027-06-20"}), z3 = pz({montant: 6, carte: "", type: "facture", date: "2027-06-20"}), z4 = pz({montant: 7, carte: "", type: "facture", date: "2027-06-20", cree: ajouterJours(aujourdhui(), -12) + "T10:00:00"}), z5 = pz({montant: 8, carte: "", date: "2027-06-20", carte4: "0333"}), z6 = pz({montant: 0, date: "2027-06-25"});
        const an = anomaliesRapprochement(), g = j => { const a = an.filter(x => x.j?.id === j.id && x.genre === "pièce à compléter")[0]; return a ? a.aReprendre?.id || "oui" : ""; };
        v("pièce à compléter : 0 € (débit proposé s'il existe), ticket sans moyen de paiement, facture après 10 jours ; débit annoncé une fois",
          [g(z1), g(z2), g(z3), g(z4), g(z5), g(z6), an.some(a => a.op?.id === oz.id)], [oz.id, "oui", "", "oui", "", "oui", false]);
        z1.montant = 35.7; lierPieceSaisie(z1, oz);
        v("montant repris du relevé : pièce rattachée, plus d'anomalie", [z1.statut, anomaliesRapprochement().some(a => a.j?.id === z1.id || a.op?.id === oz.id)], ["rapproche", false]);
        for (const x of [z1, z2, z3, z4, z5, z6]) supprimer("justificatifs", x.id); supprimer("operations", oz.id); supprimer("commercants", fz.id);
      }
      {
        // Six corrections du 22/12/2026
        const NL = String.fromCharCode(10);
        const tp = ["PRIMEUR ESSAI", "0.926X L38 ENDIVE EXTRA 5,99 4,55 C", "0.346X F43 ORANGE 3,99 1,38 C", "Nombre de lignes:2", "TOTAL HT:5,62", "TOTAL TVA:0,31", "TOTAL TTC:5,93", "CARTE BLEUE:5,93"].join(NL);
        const ff = ["Votre facture mobile", "total du montant 14,16", "TOTAL HT 11,80", "TOTAL TVA 2,36"].join(NL);
        const tm = ["EPICERIE ESSAI", "PAIN COMPLET 2,10 A", "LAIT ENTIER 1,45 A", "TOTAL 3,56"].join(NL);   // un article mal lu : rien à dire
        v("montant contredit par le détail du ticket : signalé ; montant juste, article mal lu, arrondi solidaire, sans texte : rien",
          [totalContredit(tp, 8.93), totalContredit(tp, 5.93), totalContredit(ff, 14.93), totalContredit(tm, 3.56), totalContredit(tp, 6), totalContredit("", 5), totalContredit(tp, NaN), totalContredit(["Contrat A 100,00", "Contrat B 20,00", "Montant hors taxes 120,00", "Net 144,00"].join(NL), 144), totalContredit(["prélevé au 20.11 13,08", "HT TTC", "10,90 13,08", "TVA payée = 2,18", "régularisation -13,98 €"].join(NL), 13.98)], [5.93, 0, 14.16, 0, 0, 0, 0, 0, 13.08]);
        const fh = enregistrer("commercants", {nom: "Operateur Essai", alias: [], stats: {"Télécom|Box|Courante|": 5}, natures: {}, categorie: "Télécom", sousCategorie: "Box", nature: "Courante"});
        const fn = enregistrer("commercants", {nom: "Neuf Essai", alias: [], stats: {}, natures: {}});
        const op = (o, compte) => enregistrer("operations", Object.assign({compte: compte || carte.id, date: "2027-04-10", libelle: "OPERATEUR ESSAI", commercant: fh.id, categorie: "Télécom", sousCategorie: "Box", nature: "Courante", statut: "propose"}, o));
        const pj = o => enregistrer("justificatifs", Object.assign({type: "ticket", date: "2027-04-10", carte: "X333", commercant: fh.id, commercantNom: fh.nom, categorie: "Maison", sousCategorie: "Informatique, image et son", natureExacte: "Prise", statut: "a_rapprocher", operations: []}, o));
        const o1 = op({montant: -29.99}), j1 = pj({montant: 29.99}); lier([j1], o1, false);
        const o2 = op({montant: -12, commercant: fn.id, libelle: "NEUF ESSAI", categorie: "À préciser", sousCategorie: ""}), j2 = pj({montant: 12, commercant: fn.id, commercantNom: fn.nom}); lier([j2], o2, false);
        v("achat ponctuel rapproché : l'opération suit la pièce, la fiche garde son habitude ; fiche sans catégorie : elle la prend",
          [o1.categorie, obtenir("commercants", fh.id).categorie, !!obtenir("commercants", fh.id).fixe, Object.keys(obtenir("commercants", fh.id).stats).length, obtenir("commercants", fh.id).natures.Prise, obtenir("commercants", fn.id).categorie], ["Maison", "Télécom", false, 1, 1, "Maison"]);
        const vp = [{montant: -20, categorie: "Alimentation", sousCategorie: "Courses"}, {montant: -3.2, categorie: "Maison", sousCategorie: "Droguerie"}], vt = o => (o.ventilation || []).map(x => x.categorie + x.montant).join();
        const o3 = op({montant: -24}), j3 = pj({montant: 23.2, ventilationPrevue: vp}); rapprocherAvecEcart(j3, o3);
        const o4 = op({montant: -23.7}), j4 = pj({montant: 23.2, ventilationPrevue: vp}); rapprocherAvecEcart(j4, o4);
        const o5 = op({montant: -23.2}), j5 = pj({montant: 23.2, ventilationPrevue: vp}); lier([j5], o5, false);
        v("ventilation gardée malgré l'écart : débit rond, don ; autre écart, part la plus forte ; sans écart, inchangée",
          [vt(o3), vt(o4), vt(o5), j3.ecartMontant], ["Alimentation-20,Maison-3.2,Dons-0.8", "Alimentation-20.5,Maison-3.2", "Alimentation-20,Maison-3.2", 0.8]);
        for (const x of [o1, o2, o3, o4, o5]) supprimer("operations", x.id); for (const x of [j1, j2, j3, j4, j5]) supprimer("justificatifs", x.id);
        // Pièce saisie sur une autre carte, ou ticket du lendemain du débit
        const c2 = enregistrer("comptes", {nom: "Carte Essai Bis", type: "carte", banque: "LCL", carte: "X444", actif: true});
        const fin1 = op({montant: -1, date: "2027-05-30", sansPiece: true}), fin2 = op({montant: -1, date: "2027-05-30", sansPiece: true}, c2.id);
        const o6 = op({montant: -4.89}, c2.id), j6 = pj({montant: 4.89}), o7 = op({montant: -15.99, date: "2027-04-19"}), j7 = pj({montant: 15.99, date: "2027-04-20"}), o8 = op({montant: -7.77, date: "2027-04-10"}), j8 = pj({montant: 7.77, date: "2027-04-17"});
        const o9 = op({montant: -6.66, date: "2027-05-29"}, c2.id), j9 = pj({montant: 6.66, date: "2027-05-29"});
        const an = anomaliesRapprochement(), de = j => { const a = an.filter(x => x.j?.id === j.id)[0]; return [a?.genre || "", a?.debit?.id || ""]; }, dit = o => an.some(x => x.op?.id === o.id);
        v("pièce à rattacher : autre carte (même avant le relevé), veille du ticket ; pas une semaine avant ; débit annoncé une seule fois",
          [de(j6), de(j7), de(j8), de(j9), dit(o6), dit(o7), dit(o8), dit(o9)], [["pièce à rattacher", o6.id], ["pièce à rattacher", o7.id], ["pièce sans débit", ""], ["pièce à rattacher", o9.id], false, false, true, false]);
        lierPieceSaisie(j6, o6);
        v("rattacher : la pièce prend la carte du relevé, plus d'anomalie", [j6.carte, j6.statut, anomaliesRapprochement().some(a => a.j?.id === j6.id || a.op?.id === o6.id)], ["X444", "rapproche", false]);
        const txt = () => panneauOperation(o8, {}).textContent, avant = txt(); o8.sansPiece = true; const apres = txt(); o6.sansPiece = false;
        v("« Pas de pièce » dans le détail de l'opération, réversible, absent si une pièce est jointe", [avant.includes("Pas de pièce"), apres.includes("Signaler à nouveau"), panneauOperation(o6, {}).textContent.includes("Pas de pièce")], [true, true, false]);
        for (const x of [o6, o7, o8, o9, fin1, fin2]) supprimer("operations", x.id); for (const x of [j6, j7, j8, j9]) supprimer("justificatifs", x.id);
        supprimer("comptes", c2.id); supprimer("commercants", fh.id); supprimer("commercants", fn.id);
      }
      // Date lue au téléphone loin du jour de la photo (28/11 lu 08/11, constaté le 28/11/2026)
      v("date lue au téléphone : écart au jour de la photo signalé, un chiffre mal lu repéré ; même jour ou 3 jours avant : rien",
        [alerteDateLue("2026-11-08", "2026-11-28"), alerteDateLue("2026-11-28", "2026-11-28"), alerteDateLue("2026-11-25", "2026-11-28"), !!alerteDateLue("2026-11-29", "2026-11-28"), alerteDateLue("2026-11-08", "")],
        ["photo du 28/11/2026 : date à vérifier (un chiffre mal lu ?)", "", "", true, ""]);
      {
        const dj = ajouterJours(aujourdhui(), -2), dv = ajouterJours(aujourdhui(), -22), txt = d => "BOUCHERIE ESSAI\n" + dateFr(d) + " 11:06\nTOTAL 15,57\n";
        const jb1 = enregistrer("justificatifs", {type: "ticket", date: dj, montant: 15.57, texteOCR: txt(dj), statut: "rapproche", operations: []});
        const jb2 = enregistrer("justificatifs", {type: "ticket", date: dj, montant: 15.57, texteOCR: txt(dv), statut: "rapproche", operations: []});
        const jb3 = enregistrer("justificatifs", {type: "ticket", date: "2020-01-05", montant: 15.57, texteOCR: txt("2020-01-05"), statut: "rapproche", operations: []});
        const bl = bilanLecture(), de = id => bl.find(x => x.j.id === id)?.dateOk;
        v("fiabilité de la lecture : date lue comparée à la date validée, pièces de plus d'un an non jugées", [de(jb1.id), de(jb2.id), de(jb3.id)], [true, false, null]);
        for (const x of [jb1, jb2, jb3]) supprimer("justificatifs", x.id);
      }
      {
        // Réalisé de l'année : produits, charges courantes, projets à part, hors budget exclu, lieu, mois, année précédente
        const cpt = vivants("comptes")[0], l0 = "Ville essai";
        const ep = enregistrer("echeances", {libelle: "Projet essai réalisé", projet: true, active: true, categorie: "Essai projet", montant: -1, date: "2031-12-31"});
        const ops = [["2031-03-05", 100, "Essai revenu", "Revenu", ""], ["2031-03-06", -40, "Essai charge", "Courante", l0], ["2031-07-06", -10, "Essai charge", "Courante", ""],
          ["2031-04-01", -30, "Essai projet", "Exceptionnelle", ""], ["2031-04-02", -500, "Essai virement", "Hors budget", ""], ["2030-05-01", -20, "Essai charge", "Courante", ""], ["2030-02-01", -15, "Essai disparu", "Courante", ""]]
          .map(([date, montant, categorie, nature, lieu]) => enregistrer("operations", {compte: cpt.id, date, montant, libelle: "ESSAI REALISE", categorie, sousCategorie: "Sous essai", nature, lieu, statut: "classe"}));
        const ra = realiseAnnee("2031"), pa = realiseAnnee("2030"), ch = ra.charges.find(x => x.categorie === "Essai charge");
        v("réalisé de l'année : produits, charges courantes, projets à part, hors budget exclu, lieu et mois, année précédente",
          [ra.produits.find(x => x.categorie === "Essai revenu")?.total, ch?.total, ch?.lieux[l0], ch?.lieux.Autres, ch?.mois[2], ch?.mois[6], ra.projets.find(x => x.categorie === "Essai projet")?.total,
            ra.charges.some(x => x.categorie === "Essai virement"), montantPrecedent(pa, "charges", "Essai charge"), ch?.sous[0]?.sousCategorie],
          [100, 50, 40, 10, 40, 10, 30, false, 20, "Sous essai"]);
        const rc = completerAvecPrecedent(realiseAnnee("2031"), pa), disp = rc.charges.find(x => x.categorie === "Essai disparu");
        v("réalisé de l'année : une catégorie de la seule année précédente figure à zéro (taxe disparue)", [disp?.total, disp?.sous.length, montantPrecedent(pa, "charges", "Essai disparu")], [0, 1, 15]);
        // Repère : budget actif de l'année suivante, par masse ; un poste budgété sans réalisé figure à zéro
        {
          const bR = enregistrer("budgets", {annee: 2032, nom: "Budget essai repère", actif: true, lignes: [
            {id: "lb-r1", categorie: "Essai charge", sousCategorie: "Sous essai", nature: "Courante", annuel: 120},
            {id: "lb-r2", categorie: "Essai nouveau", sousCategorie: "Pension essai", nature: "Courante", annuel: 60},
            {id: "lb-r3", categorie: "Essai revenu", sousCategorie: "Sous essai", nature: "Revenu", annuel: 300},  // ignorée : les produits viennent des échéances
            {id: "lb-r4", categorie: "Essai virement", sousCategorie: "Sous essai", nature: "Hors budget", annuel: 999}]});
          const eR = enregistrer("echeances", {libelle: "Pension essai repère", montant: 25, recurrence: "mensuelle", debut: "2032-01-10", fin: "2032-12-31", active: true, categorie: "Essai revenu", sousCategorie: "Sous essai"});
          const rp = repereBudget("2031"), rr = completerAvecBudget(realiseAnnee("2031"), rp), nv = rr.charges.find(x => x.categorie === "Essai nouveau");
          v("réalisé, repère du budget de l'année suivante : masses, hors budget exclu, poste nouveau à zéro",
            [rp?.annee, Math.round(rp?.val("charges", "Essai charge", "Sous essai")), Math.round(rp?.total("charges")), Math.round(rp?.val("produits", "Essai revenu", "Sous essai")), nv?.total, nv?.sous[0]?.sousCategorie, repereBudget("2035")],
            [2032, 120, 180, 300, 0, "Pension essai", null]);
          supprimer("budgets", bR.id); supprimer("echeances", eR.id);
        }
        // Période égale : l'année précédente arrêtée au même jour que la dernière opération de l'année montrée
        {
          const derniere = realiseAnnee("2031").derniere;
          const oe = enregistrer("operations", {compte: cpt.id, date: "2030-" + derniere.slice(5), montant: -7, libelle: "ESSAI REALISE", categorie: "Essai charge", sousCategorie: "Sous essai", nature: "Courante", statut: "classe"});
          const oa = enregistrer("operations", {compte: cpt.id, date: "2030-12-30", montant: -5, libelle: "ESSAI REALISE", categorie: "Essai charge", sousCategorie: "Autre essai", nature: "Courante", statut: "classe"});
          const ce = comparaisonRealise("2031"), cn = comparaisonRealise("2031", false);
          v("réalisé de l'année : comparaison à période égale par défaut (borne au jour de la dernière opération incluse), année entière sur demande",
            [ce.borne === derniere.slice(5), montantPrecedent(ce.p, "charges", "Essai charge"), montantPrecedent(cn.p, "charges", "Essai charge"), cn.borne, ce.colonne.startsWith("2030 au ")],
            [derniere < "2031-12-31", derniere < "2031-12-31" ? 27 : 32, 32, "", derniere < "2031-12-31"]);
          // Mois par mois : une catégorie dépliée montre ses sous-catégories, repliée non
          const lm = o => lignesMois(cn.r, c => o && c === "Essai charge").filter(l => (l.sous ? cn.r.charges.find(x => x.categorie === "Essai charge").sous.includes(l.x) : l.x.categorie === "Essai charge"));
          v("réalisé, mois par mois : sous-catégories visibles seulement si la catégorie est dépliée", [lm(false).length, lm(true).length, lm(true)[0].det], [1, 2, true]);
          supprimer("operations", oe.id); supprimer("operations", oa.id);
        }
        // Choix de période par listes : l'année et la période s'écrivent dans l'état de l'écran
        const et = {mois: "2031-03", periode: "annee"};
        v("choix de période : année entière, pas de liste des mois", choixPeriode(et, () => {}).querySelectorAll("select").length, 1);
        [...choixPeriode(et, () => {}).querySelectorAll("button")].find(x => x.textContent === "Cumul").click();
        const [sa, sp] = choixPeriode(et, () => {}).querySelectorAll("select");
        sp.value = "06"; sp.dispatchEvent(new Event("change")); sa.value = "2030"; sa.dispatchEvent(new Event("change"));
        v("choix de période : années disponibles (jusqu'à l'année suivante), cumul à fin juin puis changement d'année", [anneesDisponibles().includes("2032"), anneesDisponibles().includes("2030"), et.periode, et.mois], [true, true, "cumul", "2030-06"]);
        // État des projets imprimable : devis, facture, paiement d'un projet d'essai, sans erreur
        enregistrer("echeances", Object.assign(ep, {projet: "Projet essai réalisé"}));
        const pr = window.print; window.print = () => {};
        try { imprimerEtatProjets("Projet essai réalisé"); } finally { window.print = pr; }
        const zi = document.getElementById("impression"), txt = zi?.textContent || "", titrePdf = document.title, j0 = aujourdhui();
        window.dispatchEvent(new Event("afterprint"));
        v("état des projets imprimable : titre, paiements au relevé du projet ; nom du PDF selon la convention, rendu après impression",
          [txt.includes("État du projet « Projet essai réalisé »"), txt.includes("Total payé au relevé"), txt.includes("30"),
           titrePdf, document.title !== titrePdf, (zi?.textContent || "") === ""],
          [true, true, true, j0.slice(0, 4) + " Budget du foyer - État du projet Projet essai réalisé - " + j0.slice(8, 10) + "-" + j0.slice(5, 7), true, true]);
        for (const o of ops) supprimer("operations", o.id); supprimer("echeances", ep.id);
      }
      for (const x of [ja, jb, jc]) supprimer("justificatifs", x.id); supprimer("operations", oc.id); supprimer("operations", oa.id);
    }
    const j3 = enregistrer("justificatifs", {type: "ticket", date: "2027-03-10", montant: 12.3, carte: "X333", statut: "a_rapprocher", operations: []});
    rapprocherTout();
    v("hors tolérance (opération 5 jours avant le ticket) : pas de rapprochement d'office", obtenir("justificatifs", j3.id).statut, "a_rapprocher");
    const opG = enregistrer("operations", {compte: carte.id, date: "2027-03-12", montant: -72, libelle: "SUMUP *MARCHE TEST", justificatifs: [], categorie: "Alimentation", sousCategorie: "Courses", nature: "Courante"});
    const ga = enregistrer("justificatifs", {type: "ticket", date: "2027-03-12", montant: 48.6, carte: "X333", statut: "a_rapprocher", operations: [], natureExacte: "gigot"});
    const gb = enregistrer("justificatifs", {type: "ticket", date: "2027-03-12", montant: 23.4, carte: "X333", statut: "a_rapprocher", operations: [], natureExacte: "fromages"});
    rapprocherTout();
    vrai("achat groupé proposé (48,60 + 23,40 = 72,00)", (obtenir("justificatifs", ga.id).propositions || []).some(p => p.op === opG.id && (p.groupe || []).length === 2));
    lier([ga, gb], opG, false);
    v("achat groupé : opération ventilée en deux", obtenir("operations", opG.id).ventilation.length, 2);

    /* --- Valorisations lues dans des PDF (textes types) --- */
    const av = reconnaitrePdf("RELEVE.pdf", "Votre relevé trimestriel au 30 juin 2027\nLa valeur de votre adhésion s'élève à 612 400,00 euros.\nN° Adhésion : 123 456789012C", null);
    v("assurance-vie : valeur et date", [av.genre, av.valeur, av.date], ["valorisation", 612400, "2027-06-30"]);
    const ava = reconnaitrePdf("RELEVEANNUELASSURANCEVIE_20280205.pdf", "Assureur : Assureur Essai\nN° Adhésion : 701 123456789C CONTRAT EXEMPLE VIE\nRelevé annuel de votre assurance vie établi au 31 décembre 2027\nLa valeur de votre adhésion au 31 décembre 2027 est de : 203 664,22 €", null);
    const avi = reconnaitrePdf("INFORMATIONTRIMESTRIELLEASSURANCEVIE_20271125.pdf", "Assureur : Assureur Essai\nN° Adhésion : 701 123456789C\nLa valeur de votre adhésion au 30 septembre 2027 s'élève à 201 520,28 €.", null);
    v("assurance-vie : relevé annuel et information trimestrielle", [ava.valeur, ava.date, ava.numero, ava.produit, avi.valeur, avi.date], [203664.22, "2027-12-31", "701123456789C", "CONTRAT EXEMPLE VIE", 201520.28, "2027-09-30"]);
    const pea = reconnaitrePdf("PLANDEPARGNEENACTIONS_08208012345_20270331.pdf", "Précisions sur votre PEA au 31/03/2027:\nEvaluation globale de votre PEA : 356.973,29 euros", null);
    v("PEA : évaluation globale", [pea.valeur, pea.date], [356973.29, "2027-03-31"]);

    /* --- Classeur : écriture puis relecture --- */
    const blob = ecrireClasseur([{nom: "Essai", colonnes: [{titre: "Date", type: "date"}, {titre: "Libellé"}, {titre: "Montant", type: "euros"}], lignes: [["2027-03-31", "Été à Campagne", -12.5]]}]);
    const relu = await lireClasseur(await blob.arrayBuffer());
    v("xlsx aller-retour", [relu.feuilles.Essai[1][1], relu.feuilles.Essai[1][2], dateExcel(relu.feuilles.Essai[1][0])], ["Été à Campagne", -12.5, "2027-03-31"]);

    /* --- Trésorerie : découvert provoqué --- */
    enregistrer("budgets", {annee: 2027, nom: "B", fige: false, actif: true, lignes: [{id: "l1", nature: "Courante", categorie: "Alimentation", sousCategorie: "Courses", annuel: 12000, paiement: {compte: 1}}]});
    enregistrer("echeances", {libelle: "Grosse dépense", montant: -30000, recurrence: "unique", debut: "2027-05-15", compte: cj.id});
    {
      // Achat carte ancien sans date de débit : pas un débit à venir ; flux passés cohérents
      const cv = enregistrer("comptes", {nom: "Carte ancienne essai", type: "carte", banque: "LCL", carte: "X909", compteDebit: cj.id, actif: true});
      const ov = enregistrer("operations", {compte: cv.id, date: "2027-01-05", montant: -5000, libelle: "ACHAT ANCIEN ESSAI", dateDebit: null});
      const sv = simulerTresorerie({depart: "2027-03-31", jours: 60});
      v("encours : achat de plus de 62 jours sans débit ignoré et signalé", [sv.evenements.some(e => /Carte ancienne/.test(e.libelle)), encoursCarte(cv, "2027-03-31").anciens.length], [false, 1]);
      supprimer("operations", ov.id); supprimer("comptes", cv.id);
      const fp = fluxPasses(cj, 3, "2027-03-31");
      v("flux passés : mois sans relevé ni opération omis ; fin = début + entrées − sorties + virements", [fp.length > 0, fp.every(m => m.debut === null || Math.abs(m.debut + m.entrees - m.sorties + m.transferts - m.fin) < 0.01)], [true, true]);
    }
    const s1 = simulerTresorerie({depart: "2027-03-31", jours: 120});
    const a1 = analyseTresorerie(s1);
    v("trésorerie : solde de départ (relevé + facture)", Math.round(s1.soldeDepart * 100) / 100, Math.round((11950 - 45.4) * 100) / 100);
    v("trésorerie : premier jour sous zéro", a1.premierBas?.date, "2027-05-15");
    vrai("trésorerie : virement proposé suffisant", analyseTresorerie(simulerTresorerie({depart: "2027-03-31", jours: 120, supplements: [{date: a1.avant, montant: a1.virement, libelle: "v"}]})).premierBas === undefined);
    const grosse = vivants("echeances").find(e => e.libelle === "Grosse dépense");
    enregistrer("echeances", Object.assign(grosse, {projet: "Travaux"}));
    enregistrer("echeances", {libelle: "Cession de titres", montant: 50000, recurrence: "unique", debut: "2027-04-10", compte: cj.id, categorie: "Patrimoine", sousCategorie: "Cession"});
    const s2 = simulerTresorerie({depart: "2027-03-31", jours: 120});
    vrai("projet et cession : hors de la marche courante", analyseTresorerie(s2).premierBas === undefined && !s2.evenements.some(e => /Grosse|Cession/.test(e.libelle)));
    const k2 = simulerEpargne({depart: "2027-03-31", jours: 120, rendement: false});
    v("épargne : cession puis paiement du projet", [k2.jours.find(j => j.date === "2027-04-10").solde, k2.jours[k2.jours.length - 1].solde], [50000, 20000]);
    {
      // Période de projection : simulation depuis le solde connu, fenêtre montrée seulement
      const sp = simulerTresorerie({depart: "2027-03-31", fin: "2027-12-31"}), fp = fenetreSimulation(sp, "2027-06-01");
      v("période : fenêtre du 01/06 au 31/12, ouverture = solde projeté du 31/05", [fp.jours[0].date, fp.jours[fp.jours.length - 1].date, Math.round(fp.soldeOuverture * 100), fp.debutFenetre],
        [ "2027-06-01", "2027-12-31", Math.round(sp.jours.find(j => j.date === "2027-05-31").solde * 100), "2027-06-01"]);
      v("période : année à venir, année en cours entamée, défaut", [normaliserPeriode({choix: "2027", debut: "2027-01-01", fin: "2027-12-31"}, "2026-11-11").libelle,
        normaliserPeriode({choix: "2027", debut: "2027-01-01", fin: "2027-12-31"}, "2027-03-31").debut, normaliserPeriode({choix: "2026", debut: "2026-01-01", fin: "2026-12-31"}, "2027-03-31").choix],
        ["Année 2027", "2027-03-31", "12"]);
      // Flux de capital payé par le compte courant : débité en trésorerie (4 × 1 000 €), pas en épargne ; sinon l'inverse
      const fin0 = s => s.jours[s.jours.length - 1].solde;
      const t0 = simulerTresorerie({depart: "2027-03-31", jours: 120}), e0 = simulerEpargne({depart: "2027-03-31", jours: 120, rendement: false});
      const er = enregistrer("echeances", {libelle: "Avance d'impôt essai", montant: -1000, recurrence: "mensuelle", debut: "2027-04-15", fin: "2027-12-31", compte: cj.id, categorie: "Impôts", capital: true, resteCourant: true});
      const t1 = simulerTresorerie({depart: "2027-03-31", jours: 120}), e1 = simulerEpargne({depart: "2027-03-31", jours: 120, rendement: false});
      enregistrer("echeances", Object.assign(er, {resteCourant: false}));
      const t2 = simulerTresorerie({depart: "2027-03-31", jours: 120}), e2 = simulerEpargne({depart: "2027-03-31", jours: 120, rendement: false});
      v("capital payé par le compte courant : en trésorerie, hors épargne ; sinon en épargne", [Math.round(fin0(t0) - fin0(t1)), Math.round(fin0(e1) - fin0(e0)), Math.round(fin0(t2) - fin0(t0)), Math.round(fin0(e0) - fin0(e2))],
        [4000, 0, 0, 4000]);
      supprimer("echeances", er.id);
    }
    enregistrer("operations", {compte: cj.id, date: "2027-03-02", montant: -950, libelle: "VIR ARCHITECTE EXEMPLE", categorie: "Travaux maison", sousCategorie: "Honoraires", nature: "Exceptionnelle"});
    enregistrer("echeances", Object.assign(grosse, {rattache: [{categorie: "Travaux maison"}]}));
    v("projet : dépenses déjà faites rattachées par catégorie", etatProjet("Travaux").paye, 950);
    const rp = appliquerPlan({comptes: [{nom: "Titres essai", type: "titres", banque: "Essai", valorisations: [{date: "2027-03-01", valeur: 1000}, {date: "2027-05-01", valeur: 0}]}]});
    const ct = vivants("comptes").find(x => x.nom === "Titres essai");
    const avantConf = compteATraiter().echeances;
    enregistrer("echeances", {libelle: "Essai remplacée", montant: 10, recurrence: "unique", debut: "2027-05-02", compte: cj.id, aConfirmer: true, active: false});
    v("à traiter : échéance désactivée non comptée", compteATraiter().echeances - avantConf, 0);
    v("plan : compte-titres et valorisations, hors épargne", [rp.comptes, soldeCompte(ct, "2027-04-01"), soldeCompte(ct, "2027-06-01"), estMobilisable(ct)], [1, 1000, 0, false]);
    {
      // Contrôle du résultat : le prix d'une cession, encaissé hors résultat, compense la sortie du titre
      const pv0 = plusValuesLatentes("2027-03-02", "2027-05-31");
      const oc = enregistrer("operations", {compte: cj.id, date: "2027-04-15", montant: 1000, libelle: "CESSION TITRES ESSAI", categorie: "Patrimoine", sousCategorie: "Cession", nature: "Revenu", verrou: true});
      v("contrôle du résultat : cession reprise dans la variation de valeur des placements", Math.round(plusValuesLatentes("2027-03-02", "2027-05-31") - pv0), 1000);
      supprimer("operations", oc.id);
    }
    v("projet : prochain paiement net de la reprise du même jour", prochainPaiement([{date: "2027-06-15", montant: -61092}, {date: "2027-06-15", montant: 20000}, {date: "2027-07-01", montant: -5}]), {date: "2027-06-15", montant: -41092});
    enregistrer("operations", {compte: cj.id, date: "2027-03-05", montant: 1234.56, libelle: "VIREMENT EMPLOYEUR EXEMPLE", categorie: "Revenus", sousCategorie: "Salaire", nature: "Revenu", verrou: true});
    const rr = appliquerPlan({reclasser: [{date: "2027-03-05", montant: 1234.56, contient: "EMPLOYEUR", categorie: "Professionnel", sousCategorie: "Remboursements de frais", nature: "Hors budget"}]});
    v("plan : reclassement ciblé d'une opération validée", [rr.reclassees, vivants("operations").find(o => o.date === "2027-03-05" && o.montant === 1234.56).nature], [1, "Hors budget"]);
    appliquerPlan({commercants: [{nom: "Pisciniste essai", alias: ["PISCINE ESSAI VILLE"], categorie: "Extérieurs", sousCategorie: "Piscine (entretien)", lieu: "Campagne", verifie: true}]});
    const fp = trouverCommercant(cleLibelle("PISCINE ESSAI VILLE"), true);
    v("plan : fiche fournisseur fixée et vérifiée", [fp?.nom, fp?.sousCategorie, fp?.verifie], ["Pisciniste essai", "Piscine (entretien)", true]);
    {
      // Plan qui remplace le budget actif d'une année : les échéances liées suivent la ligne équivalente
      enregistrer("budgets", {annee: 2032, nom: "Plan essai v4", fige: false, actif: true, lignes: [
        {id: "lb-v4-loyer", nature: "Courante", categorie: "Logement", sousCategorie: "Loyer", annuel: 24000},
        {id: "lb-v4-abo", nature: "Courante", categorie: "Loisirs essai", sousCategorie: "Abonnement", annuel: 120}]});
      enregistrer("budgets", {annee: 2031, nom: "Plan essai 2031", fige: false, actif: true, lignes: [{id: "lb-31-loyer", nature: "Courante", categorie: "Logement", sousCategorie: "Loyer", annuel: 23000}]});
      const eL = enregistrer("echeances", {libelle: "Loyer essai", montant: -2000, recurrence: "mensuelle", debut: "2032-01-01", compte: cj.id, ligneBudget: "lb-v4-loyer"});
      const eA = enregistrer("echeances", {libelle: "Abonnement essai", montant: -10, recurrence: "mensuelle", debut: "2032-01-05", compte: cj.id, ligneBudget: "lb-v4-abo"});
      const e31 = enregistrer("echeances", {libelle: "Loyer essai 2031", montant: -1900, recurrence: "mensuelle", debut: "2031-01-01", compte: cj.id, ligneBudget: "lb-31-loyer"});
      const rl = appliquerPlan({budgets: [{annee: 2032, nom: "Plan essai v5", fige: false, actif: true, lignes: [
        {nature: "Courante", categorie: "Logement", sousCategorie: "Loyer", annuel: 24600}, {nature: "Courante", categorie: "Alimentation", sousCategorie: "Courses", annuel: 9000}]}]});
      const b5 = budgetActif(2032), l5 = b5.lignes.find(l => l.sousCategorie === "Loyer");
      v("plan : lien d'échéance reporté vers la ligne équivalente du nouveau budget", [b5.nom, rl.liensReportes, rl.liensNonReportes, obtenir("echeances", eL.id).ligneBudget === l5.id, obtenir("echeances", e31.id).ligneBudget],
        ["Plan essai v5", 1, ["Abonnement essai (aucune ligne de même catégorie)"], true, "lb-31-loyer"]);
      // Même nom, même année : budget remplacé en place, nouvelles lignes
      const rl2 = appliquerPlan({budgets: [{annee: 2032, nom: "Plan essai v5", fige: false, actif: true, lignes: [{nature: "Courante", categorie: "Logement", sousCategorie: "Loyer", annuel: 25000}]}]});
      v("plan : budget remplacé en place, lien suivi", [rl2.liensReportes, obtenir("echeances", eL.id).ligneBudget === budgetActif(2032).lignes[0].id], [1, true]);
      // Copie pour l'année suivante : échéance de 2033 liée à une ligne de 2032
      const eN = enregistrer("echeances", {libelle: "Loyer essai 2033", montant: -2100, recurrence: "mensuelle", debut: "2033-01-01", compte: cj.id, ligneBudget: budgetActif(2032).lignes[0].id});
      const av = instantaneLignesBudget();
      const b6 = enregistrer("budgets", {annee: 2033, nom: "Copie essai", fige: false, actif: true, lignes: JSON.parse(JSON.stringify(budgetActif(2032).lignes)).map(l => Object.assign(l, {id: "lb-" + idAleatoire(8)}))});
      const rc6 = reporterLiensBudget(2033, av);
      v("copie de budget : échéance de l'année suivante rattachée à la ligne copiée", [rc6.reportes, obtenir("echeances", eN.id).ligneBudget === b6.lignes[0].id, obtenir("echeances", eL.id).ligneBudget === budgetActif(2032).lignes[0].id], [1, true, true]);
      // Suppression de budgets par plan : l'inactif part, l'actif reste, les opérations ne bougent pas
      const nbOps = vivants("operations").length;
      const rs = appliquerPlan({supprimerBudgets: [{nom: "Plan essai v4", annee: 2032}, {nom: "Plan essai v5", annee: 2032}, {nom: "Plan essai absent", annee: 2032}]});
      v("plan : budget inactif supprimé, budget actif refusé", [rs.budgetsSupprimes, rs.budgetsNonSupprimes, rs.budgetsIntrouvables, vivants("budgets").filter(x => x.annee === 2032).map(x => x.nom), vivants("operations").length === nbOps],
        [1, ["Plan essai v5 (2032, budget actif)"], ["Plan essai absent (2032)"], ["Plan essai v5"], true]);
      for (const e of [eL, eA, e31, eN]) supprimer("echeances", e.id);
      for (const b of vivants("budgets").filter(x => /^(Plan|Copie) essai/.test(x.nom))) supprimer("budgets", b.id);
    }
    {
      const epx = {depart: "2027-01-10", soldeDepart: 300, comptes: [], jours: [{date: "2027-01-11", flux: 50, solde: 350}], evenements: [
        {date: "2027-01-11", montant: 100, genre: "capital"}, {date: "2027-02-01", montant: -80, genre: "projet", echeance: {projet: "Toit"}},
        {date: "2027-02-01", montant: 30, genre: "projet", echeance: {projet: "Toit"}}, {date: "2027-03-01", montant: -20, genre: "courant"}]};
      const dx = decompositionEpargne(epx), fx = financementsParDestination(epx);
      v("épargne : décomposition et financements par destination", [dx.cessions, dx.projets, dx.courant, fx.map(g => g.destination + " " + g.sorties + "/" + g.entrees).join(", ")],
        [100, -50, -20, "Projet Toit 80/30, Compte courant 20/0"]);
    }
    v("budget : une ligne de crédit sans réalisé n'est pas en dépassement", postesEnDepassement([{budget: -138, realise: 0}, {budget: -3073, realise: 0}, {budget: 100, realise: 200}, {budget: 1000, realise: 1040}]).length, 1);
    const tj = simulerTresorerie({depart: "2027-03-31", jours: 120, perimetre: "tout"});
    v("compte joint réel : marche courante + capital", Math.round(tj.jours[tj.jours.length - 1].solde - s2.jours[s2.jours.length - 1].solde), 20000);
    {
      enregistrer("echeances", {libelle: "Pension essai", montant: 1000, recurrence: "mensuelle", debut: "2027-01-10", compte: cj.id, categorie: "Revenus", sousCategorie: "Pensions"});
      const di = donneesImpressionBudget(budgetActif(2027), 2027, 1, 12, "");
      v("impression du budget : revenus prévus d'une échéance mensuelle, non ponctuels", [Math.round(di.revenus.find(r => r.poste === "Pensions")?.prevu || 0), Math.round(di.revenus.find(r => r.poste === "Pensions")?.ponctuel || 0)], [12000, 0]);
      v("impression du budget : totaux cohérents et échéances lisibles", [Math.round(di.budget), Math.round(somme(di.parMois, x => x.total)), echeanceLigne({annuel: 1, profil: [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1]}), echeanceLigne({annuel: 1, profil: [0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0], jour: 25}), echeanceLigne({annuel: 1})],
        [Math.round(somme(budgetActif(2027).lignes, l => l.annuel)), Math.round(somme(budgetActif(2027).lignes, l => l.annuel)), "juil.–déc.", "oct. · le 25", ""]);
    }
    {
      const cd = champDate({value: "2027-03-05"}); const lu0 = cd.value; cd.value = ""; const vide = cd.value;
      v("dates : saisie jj/mm/aaaa, lecture ISO", [lu0, vide, lireDateFr("05/03/2027"), lireDateFr("5.3.27"), lireDateFr("05032027"), lireDateFr("31/02/2027"), lireDateFr("03/13/2027"), lireDateFr("")],
        ["2027-03-05", "", "2027-03-05", "2027-03-05", "2027-03-05", null, null, ""]);
      // Frappe touche par touche, comme sur le pavé de l'iPhone (05/12/2026) : chiffres seuls, ou virgule pour séparateur
      const natifV = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
      const taper = (el, txt) => { for (const ch of txt){ natifV.set.call(el, natifV.get.call(el) + ch); el.dispatchEvent(new InputEvent("input", {data: ch, inputType: "insertText"})); } return natifV.get.call(el); };
      const t1 = champDate({}), t2 = champDate({}), t3 = champDate({});
      v("dates : frappe au pavé (chiffres seuls, virgules, points), pavé décimal", [taper(t1, "28112026"), taper(t2, "28,11,2026"), taper(t3, "5.12.2026"), t1.inputMode],
        ["28/11/2026", "28/11/2026", "5/12/2026", "decimal"]);
    }
    {
      const lv = enregistrer("comptes", {nom: "Livret essai rendement", type: "livret", actif: true, rendement: 3});
      enregistrer("valorisations", {compte: lv.id, date: "2027-03-31", valeur: 120000, source: ""});
      const tn0 = LIVRE.parametres.tauxNouveauxPlacements; LIVRE.parametres.tauxNouveauxPlacements = 0;
      const sansR = simulerEpargne({depart: "2027-03-31", jours: 30, rendement: false}), avecR = simulerEpargne({depart: "2027-03-31", jours: 30});
      LIVRE.parametres.tauxNouveauxPlacements = 2;
      const nouv = simulerEpargne({depart: "2027-03-31", jours: 30}); LIVRE.parametres.tauxNouveauxPlacements = tn0;
      v("épargne : part du rendement venant des sommes nouvelles", Math.round(somme(nouv.evenements.filter(e => e.genre === "rendement"), e => e.nouveau)), Math.round(50000 * 0.02 * 21 / 365));
      v("épargne : rendement d'un mois (120 000 € à 3 %, puis 50 000 € nouveaux à 2 % du 10 au 30)", [Math.round(avecR.jours[avecR.jours.length - 1].solde - sansR.jours[sansR.jours.length - 1].solde),
        Math.round(nouv.jours[nouv.jours.length - 1].solde - avecR.jours[avecR.jours.length - 1].solde)], [Math.round(120000 * 0.03 * 30 / 365), Math.round(50000 * 0.02 * 21 / 365)]);
      const tvj = simulerTresorerie({depart: "2027-12-20", jours: 40});
      v("trésorerie : intérêts des livrets virés le 15 janvier", tvj.evenements.filter(e => /des livrets/.test(e.libelle)).map(e => e.date + " " + Math.round(e.montant)).join(), "2028-01-15 3600");
      enregistrer("comptes", Object.assign(lv, {actif: false}));
    }
    {
      const p0 = window.print; window.print = () => {};
      try { imprimerSynthese(budgetActif(2027), 2027); const zs = document.getElementById("impression"); v("synthèse annuelle : construite, sans sous-catégorie", [!!zs.querySelector("h1"), /Courses/.test(zs.innerText)], [true, false]); vider(zs); }
      finally { window.print = p0; }
    }
    {
      const rc = appliquerPlan({categories: {"Travaux essai": ["Études", "Gros œuvre"]}});
      v("plan : sous-catégories créées", [rc.categories, (LIVRE.parametres.categories["Travaux essai"] || []).join("|")], [2, "Études|Gros œuvre"]);
      enregistrer("operations", {compte: cj.id, date: "2027-03-20", montant: -555, libelle: "Chèque n° 1234567", categorie: "", nature: "Courante"});
      enregistrer("operations", {compte: cj.id, date: "2027-03-21", montant: -555, libelle: "Chèque n° 7654321", categorie: "", nature: "Courante"});
      const jc = {type: "facture", montant: 555, date: "2027-03-15", carte: "CHQ:" + cj.id, cheque: "7654321"};
      v("chèque : le numéro désigne l'opération", candidats([jc]).map(x => x.op.libelle), ["Chèque n° 7654321"]);
      v("justificatif payé par virement : compte compatible", [compteCompatible({carte: "CPT:" + cj.id}, cj), compteCompatible({carte: "CPT:autre"}, cj)], [true, false]);
    }
    v("jour habituel : groupé, à cheval sur le mois, dispersé", [jourDominant([5, 5, 6, 4, 20]), [30, 31, 1].includes(jourDominant([30, 1, 31, 2])), jourDominant([1, 10, 20])], [5, true, null]);
    for (const d of ["2027-01-05", "2027-02-05", "2027-03-05"]) enregistrer("operations", {compte: cj.id, date: d, montant: -1000, libelle: "VIR LOYER EXEMPLE", categorie: "Logement", sousCategorie: "Loyer", nature: "Courante"});
    const bj = budgetActif(2027); bj.lignes.push({id: "l2", nature: "Courante", categorie: "Logement", sousCategorie: "Loyer", annuel: 12000, paiement: {compte: 1}}); enregistrer("budgets", bj);
    const sj = simulerTresorerie({depart: "2027-03-31", jours: 60});
    const fluxJour = d => sj.jours.find(j => j.date === d).flux;
    v("trésorerie : loyer budgété à son jour habituel", [Math.round(fluxJour("2027-04-05") - fluxJour("2027-04-06")), sj.evenements.some(e => /Loyer \(budget, vers le 5\)/.test(e.libelle))], [-1000, true]);
    {
      /* --- Dossier de dépôt : rangement par compte --- */
      const ix = ["Banque X 000099Z Compte essai", "Banque X 000099Z Compte essai/Avis débit différé cartes", "Épargne essai", "Épargne essai/Livret A 09999123456",
        "Placements essai 012345B", "Placements essai 012345B/Relevés et évaluations", "Amex", "Assureur essai/Contrat 00777777K (retraite)", "Budget/Copie essai/justificatifs"];
      v("rangement proposé : justificatifs au premier niveau seulement", proposerRangement({genre: "justificatif_pdf"}, null, ix), "Justificatifs");
      const lv = enregistrer("comptes", {nom: "Livret essai", type: "livret", numero: "123456"});
      const ps = enregistrer("comptes", {nom: "PEA essai", type: "pea", numero: "012345"});
      const rt = enregistrer("comptes", {nom: "Retraite essai", type: "retraite", numero: "0777777K"});
      const cx = enregistrer("comptes", {nom: "Carte essai X1", type: "carte", banque: "LCL", carte: "X1", numero: "000099Z", compteDebit: cj.id});
      v("rangement proposé : compte, carte, facture CB", [proposerRangement({genre: "compte"}, cj, ix), proposerRangement({genre: "carte", banque: "LCL"}, cx, ix), proposerRangement({genre: "facture_cb"}, null, ix)],
        ["Banque X 000099Z Compte essai/Historiques CSV", "Banque X 000099Z Compte essai/Encours cartes", "Banque X 000099Z Compte essai/Avis débit différé cartes"]);
      v("rangement proposé : livret, PEA, retraite (zéros de tête), Amex", [proposerRangement({genre: "valorisation"}, lv, ix), proposerRangement({genre: "valorisation"}, ps, ix),
        proposerRangement({genre: "valorisation"}, rt, ix), proposerRangement({genre: "carte", banque: "Amex"}, null, ix)],
        ["Épargne essai/Livret A 09999123456", "Placements essai 012345B/Relevés et évaluations", "Assureur essai/Contrat 00777777K (retraite)", "Amex/Relevés"]);
      const sansDossier = enregistrer("comptes", {nom: "Compte sans dossier", type: "courant", numero: "000011A"});
      v("rangement proposé : compte sans dossier → son nom ; avis d'impôt → Impôts", [proposerRangement({genre: "compte"}, sansDossier, ix), proposerRangement({genre: "document", sousGenre: "avis_impot"}, null, ix)], ["Compte sans dossier", "Impôts"]);
      modifierParametres({rangement: {["compte:" + lv.id]: "Ailleurs/Livret"}});
      v("rangement : la règle du livre l'emporte", dossierRangement({lu: {genre: "valorisation"}, compte: lv}), {cle: "compte:" + lv.id, dossier: "Ailleurs/Livret", propose: false});
      modifierParametres({rangement: {"categorie:Chantier essai": "Immobilier/Maison essai/Travaux"}});
      const pj = {categorie: "Chantier essai", type: "facture", statut: "a_rapprocher"}, pd = {categorie: "Chantier essai", type: "engagement", statut: "engagement"};
      v("rangement par catégorie : facture et devis d'un chantier, sans année ; autre catégorie inchangée",
        [dossierRangement({lu: {genre: "justificatif_pdf"}, justif: pj}), dossierRangement({lu: {genre: "justificatif_pdf"}, justif: pd}).sousDossier,
         dossierRangement({lu: {genre: "justificatif_pdf"}, justif: {categorie: "Logement", type: "facture"}}).cle, libelleRangement("categorie:Chantier essai")],
        [{cle: "categorie:Chantier essai", dossier: "Immobilier/Maison essai/Travaux", propose: false, sousDossier: "Factures"}, "Devis", "justificatifs", "Catégorie « Chantier essai » (devis et factures)"]);
      modifierParametres({rangement: {}});
      {
        const neuve = {nom: "Fiche neuve essai"}, classee = {nom: "Fiche classée essai", categorie: "Logement", sousCategorie: "Loyer", lieu: "Paris"};
        const piece = {type: "facture", categorie: "Chantier essai", sousCategorie: "Études", lieu: "Maison"};
        v("fiche créée à la validation : catégorie et lieu de la pièce ; fiche déjà classée inchangée",
          [categorieFicheDepuisPiece(neuve, piece), neuve.categorie + "|" + neuve.sousCategorie + "|" + neuve.lieu, categorieFicheDepuisPiece(classee, piece), classee.categorie, categorieFicheDepuisPiece({nom: "x"}, {categorie: "À préciser"})],
          [true, "Chantier essai|Études|Maison", false, "Logement", false]);
      }
      v("nom de pièce selon la convention (année, émetteur, objet, jour-mois ; caractères interdits retirés)",
        [nomPieceConvention({date: "2026-11-19", commercantNom: "Fournisseur Essai", type: "facture", numero: "10486", natureExacte: "Repérage tuyaux / caméra"}, ".pdf"),
         nomPieceConvention({date: "2026-10-20", commercantNom: "Entreprise Essai", type: "engagement", numero: "D0001", dateSignature: "2026-10-20"}, ".pdf"),
         nomPieceConvention({date: "2026-03-02", raisonSociale: "Magasin Essai", type: "ticket"}, ".jpg"),
         nomPieceConvention({date: "2026-01-05", commercantNom: "X", type: "facture", natureExacte: "a".repeat(300)}, ".pdf").length <= 150,
         nomLibreSansCasse("A.pdf", new Set(["a.pdf", "a (2).pdf"]))],
        ["2026 Fournisseur Essai - Facture 10486, Repérage tuyaux caméra - 19-11.pdf", "2026 Entreprise Essai - Devis D0001 signé - 20-10.pdf",
         "2026 Magasin Essai - Ticket - 02-03.jpg", true, "A (3).pdf"]);
      {
        const fg = enregistrer("commercants", {nom: "Transporteur essai", alias: ["SAS", "TRANSPORTEUR ESSAI"], stats: {}, natures: {}}); invaliderIndex();
        v("forme juridique seule : ni alias, ni clé de reconnaissance",
          [formeJuridiqueSeule("SAS"), formeJuridiqueSeule("STE SA"), formeJuridiqueSeule("SAS DUPONT"), ajouterAlias(fg, "SARL"),
           commercantSur({raisonSociale: "SAS", texte: ""})?.nom || null, commercantSur({raisonSociale: "Transporteur essai", texte: ""})?.nom || null, trouverCommercant("SAS", true)?.nom || null],
          [true, true, false, false, null, "Transporteur essai", null]);
        enregistrer("commercants", Object.assign(fg, {alias: []})); invaliderIndex();
      }
      v("raison sociale : « SASU au capital de… » seule n'est pas un nom ; « Dupont SAS » l'est",
        [extraireTicket("FACTURE\nSASU au capital de 10 000 €\nTOTAL TTC 12,00 €").raisonSociale !== "SASU",
         extraireTicket("FACTURE\nDupont Essai SAS au capital de 5 000 €\nTOTAL TTC 12,00 €").raisonSociale],
        [true, "Dupont Essai SAS"]);
      {
        const fj = feuilleJustificatifs();
        v("export : feuille Justificatifs, toutes les pièces, avec leur état", [fj.nom, fj.lignes.length === vivants("justificatifs").length, fj.colonnes.length === fj.lignes[0]?.length || !fj.lignes.length,
          statutPiece({aValider: true}), statutPiece({statut: "engagement"}), statutPiece({statut: "rapproche"})],
          ["Justificatifs", true, true, "à valider", "devis à l'étude", "rapprochée"]);
        // Export en clair : budgets (une ligne par ligne de budget, annuel = somme des mois) et bilan
        const fb = feuilleBudgets(), fbi = feuilleBilan();
        const nbLignes = vivants("budgets").reduce((s, b) => s + (b.lignes || []).length, 0);
        const l0 = fb.lignes[0] || [], somMois = Math.round(l0.slice(7, 19).reduce((s, x) => s + (x || 0), 0) * 100) / 100;
        v("export en clair : feuilles Budgets et Bilan complètes, mois = annuel",
          [fb.nom, fb.lignes.length === nbLignes, fb.colonnes.length === l0.length || !fb.lignes.length, !fb.lignes.length || Math.abs(somMois - l0[6]) < 0.05, fbi.nom, fbi.colonnes.length === (fbi.lignes[0]?.length ?? 5)],
          ["Budgets", true, true, true, "Bilan", true]);
      }
      {
        // Ligne de budget modifiée sur place (réglages gardés), créée, réunie après fusion, supprimée
        const bx = enregistrer("budgets", {annee: 2041, nom: "Essai lignes", fige: false, actif: true, lignes: [
          {id: "lb-x1", nature: "Courante", categorie: "Voiture essai", sousCategorie: "Assurance", annuel: 300, repartition: {Ville: 1}, jour: 6},
          {id: "lb-x2", nature: "Courante", categorie: "Voiture essai", sousCategorie: "Assurance", annuel: 500},
          {id: "lb-x3", nature: "Courante", categorie: "Voiture essai", sousCategorie: "Trajets", annuel: 1400}]});
        appliquerCorrections({actions: [
          {type: "ligneBudget", annee: 2041, categorie: "Voiture essai", sousCategorie: "Assurance", annuel: 1337},
          {type: "ligneBudget", annee: 2041, categorie: "Voiture essai", sousCategorie: "Trajets", supprimer: true},
          {type: "ligneBudget", annee: 2041, categorie: "Enfants essai", sousCategorie: "Pension", annuel: 13500, profil: [0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1]}]});
        const b2 = obtenir("budgets", bx.id), as = b2.lignes.filter(l => l.sousCategorie === "Assurance"), pe = b2.lignes.find(l => l.sousCategorie === "Pension");
        v("correction : ligne de budget modifiée sur place, doublons réunis, ligne supprimée, ligne créée avec profil",
          [as.length, as[0]?.annuel, as[0]?.jour, as[0]?.repartition?.Ville, b2.lignes.some(l => l.sousCategorie === "Trajets"), pe?.annuel, Math.round(budgetDuMois(pe, 1)), Math.round(budgetDuMois(pe, 4))],
          [1, 1337, 6, 1, false, 13500, 0, 1500]);
        supprimer("budgets", bx.id); delete LIVRE.parametres.categories["Voiture essai"]; delete LIVRE.parametres.categories["Enfants essai"];
      }
      {
        // Fusion de sous-catégories : lignes de budget réunies seulement (reunir), jamais créées (30/11/2026)
        const bx = enregistrer("budgets", {annee: 2042, nom: "Essai réunion", fige: false, actif: true, lignes: [
          {id: "lb-r1", nature: "Courante", categorie: "Maison essai", sousCategorie: "Électroménager", annuel: 200, jour: 4},
          {id: "lb-r2", nature: "Courante", categorie: "Maison essai", sousCategorie: "Équipement", annuel: 300}]});
        LIVRE.parametres.categories["Maison essai"] = ["Électroménager", "Équipement"];
        const lot = {actions: [{type: "deplacerSousCategorie", de: ["Maison essai", "Électroménager"], vers: ["Maison essai", "Équipement"]},
          {type: "ligneBudget", annee: 2042, categorie: "Maison essai", sousCategorie: "Équipement", reunir: true},
          {type: "ligneBudget", annee: 2042, categorie: "Maison essai", sousCategorie: "Absente", reunir: true}]};
        appliquerCorrections(lot);
        const b2 = obtenir("budgets", bx.id);
        v("correction : fusion de sous-catégories, lignes de budget réunies (montants additionnés), aucune ligne créée",
          [b2.lignes.length, b2.lignes[0]?.sousCategorie, b2.lignes[0]?.annuel, b2.lignes[0]?.jour, b2.lignes.some(l => l.sousCategorie === "Absente"), LIVRE.parametres.categories["Maison essai"].join()],
          [1, "Équipement", 500, 4, false, "Équipement"]);
        supprimer("budgets", bx.id); delete LIVRE.parametres.categories["Maison essai"];
      }
      {
        // Ventilation type en montants fixes (30/11/2026) : fiche, débits existants, nouveau débit, ligne au lieu, opération classée
        const fa = enregistrer("commercants", {nom: "Assureur essai", alias: ["ASSUREUR ESSAI"], stats: {}, natures: {}, categorie: "Assurances essai", sousCategorie: "Habitation A", fixe: true});
        const fi = enregistrer("commercants", {nom: "Impôts essai", alias: [], stats: {}, natures: {}});
        const op = (d, m, f) => enregistrer("operations", {compte: "x", date: d, montant: m, libelle: "ESSAI", commercant: f.id, categorie: "Assurances essai", sousCategorie: "Habitation A", nature: "Courante", lieu: "Autres", justificatifs: []});
        const d1 = op("2043-04-30", -100.3, fa), d2 = op("2043-05-30", -110, fa), d3 = op("2043-06-30", -30, fa), t1 = op("2043-10-26", -1000, fi), t2 = op("2043-10-26", -1500, fi);
        const bx = enregistrer("budgets", {annee: 2043, nom: "Essai ventilation", fige: false, actif: true, lignes: []});
        const PA = {categorie: "Assurances essai", sousCategorie: "Habitation B", lieu: "Paris"}, RE = {categorie: "Assurances essai", sousCategorie: "Habitation A", lieu: "Ville"};
        const lot = {actions: [
          {type: "ventilerOperations", fournisseur: "Assureur essai", du: "2043-04-30", au: "2043-04-30", parts: [Object.assign({montant: 40.1}, PA)], reste: RE},
          {type: "ventilerOperations", fournisseur: "Assureur essai", du: "2043-05-01", au: "2043-12-31", parts: [Object.assign({montant: 41}, PA)], reste: RE},
          {type: "ventilationFiche", fiche: "Assureur essai", parts: [Object.assign({montant: 41}, PA)], reste: RE},
          {type: "classerOperation", fournisseur: "Impôts essai", date: "2043-10-26", montant: -1500, categorie: "Impôts essai", sousCategorie: "TF A", lieu: "Ville"},
          {type: "classerOperation", fournisseur: "Impôts essai", date: "2043-10-26", montant: -1000, fiche: "Fiche essai créée", natureExacte: "Avis B"},
          {type: "ligneBudget", annee: 2043, categorie: "Assurances essai", sousCategorie: "Habitation B", annuel: 600, lieu: "Paris"}]};
        const ap = preparerCorrections(lot);
        appliquerCorrections(lot);
        const v1 = obtenir("operations", d1.id).ventilation, v2 = obtenir("operations", d2.id).ventilation;
        const nouveau = classerAutomatiquement({compte: "x", date: "2043-07-30", montant: -120, libelle: "ASSUREUR ESSAI", commercant: fa.id});
        const lb = obtenir("budgets", bx.id).lignes.find(l => l.sousCategorie === "Habitation B");
        v("ventilation type : débits ventilés (parts fixes, reste), petit débit entier, nouveau débit découpé, opération classée seule, ligne au lieu",
          [ap.lignes.map(l => l.n).join(","), v1.map(x => x.montant + " " + x.lieu).join(" | "), v2.map(x => x.montant).join(" | "), !!obtenir("operations", d3.id).ventilation,
           (nouveau.ventilation || []).map(x => x.montant).join(" | "), obtenir("operations", t2.id).sousCategorie + " " + obtenir("operations", t2.id).lieu, obtenir("operations", t1.id).lieu,
           lb?.annuel + " " + JSON.stringify(lb?.repartition), partsDe(obtenir("operations", d2.id)).map(p => p.lieu).join(",")],
          ["1,1,0,1,1,1", "-40.1 Paris | -60.2 Ville", "-41 | -69", false, "-41 | -79", "TF A Ville", "Autres", '600 {"Paris":1}', "Paris,Ville"]);
        const fc = vivants("commercants").find(x => x.nom === "Fiche essai créée");
        v("classer une opération : fiche créée et rattachée, nature exacte", [obtenir("operations", t1.id).commercant === fc?.id, obtenir("operations", t1.id).natureExacte], [true, "Avis B"]);
        if (fc) supprimer("commercants", fc.id);
        for (const o of [d1, d2, d3, t1, t2]) supprimer("operations", o.id); supprimer("commercants", fa.id); supprimer("commercants", fi.id); supprimer("budgets", bx.id);
        delete LIVRE.parametres.categories["Assurances essai"]; delete LIVRE.parametres.categories["Impôts essai"];
      }
      {
        // Fiches distinctes en lot (30/11/2026) : la paire disparaît des doublons probables
        const x1 = enregistrer("commercants", {nom: "Zorglub essai Nord", alias: [], stats: {}, natures: {}}), x2 = enregistrer("commercants", {nom: "Zorglub essai", alias: [], stats: {}, natures: {}});
        const avantDI = (LIVRE.parametres.doublonsIgnores || []).slice();
        const paire = () => doublonsProbables(vivants("commercants"), LIVRE.parametres.doublonsIgnores).some(g => g.some(x => x.id === x1.id) && g.some(x => x.id === x2.id));
        const avant = paire();
        appliquerCorrections({actions: [{type: "fichesDistinctes", fiches: ["Zorglub essai Nord", "Zorglub essai"]}]});
        v("fiches distinctes : paire proposée puis écartée par le lot", [avant, paire()], [true, false]);
        LIVRE.parametres.doublonsIgnores = avantDI; supprimer("commercants", x1.id); supprimer("commercants", x2.id);
      }
      {
        // Courses non détaillées : détail par fournisseur et répartition estimée par la clé de ses tickets ventilés
        const ND = "Courses non détaillées (essai)", fm = enregistrer("commercants", {nom: "Épicerie mixte essai", alias: [], stats: {}, natures: {}});
        const op = (d, m, extra) => enregistrer("operations", Object.assign({compte: "x", date: d, montant: m, libelle: "MIXTE ESSAI", commercant: fm.id, categorie: "Alimentation", sousCategorie: ND, nature: "Courante"}, extra || {}));
        const o1 = op("2039-02-01", -100, {ventilation: [{montant: -60, categorie: "Alimentation", sousCategorie: "Légumes essai"}, {montant: -30, categorie: "Alimentation", sousCategorie: "Crèmerie essai"}, {montant: -10}]});
        const o2 = op("2039-02-08", -60, {ventilation: [{montant: -40, categorie: "Alimentation", sousCategorie: "Légumes essai"}, {montant: -10, categorie: "Alimentation", sousCategorie: "Crèmerie essai"}, {montant: -10, categorie: "Maison", sousCategorie: "Fleurs essai"}]});
        const o3 = op("2039-03-01", -200), o4 = op("2039-03-05", -40, {commercant: null});
        const r39 = realiseAnnee("2039"), fs = nonDetailleParFournisseur(r39), est = repartitionEstimee(fs);
        const f = fs.find(x => x.id === fm.id);
        v("réalisé : non détaillé par fournisseur, clé des tickets ventilés (achat isolé hors clé), répartition estimée",
          [Math.round(f?.an), f?.cle?.tickets, f?.cle?.parts.map(q => q.sousCategorie + "=" + Math.round(q.part * 100)).join(" "), est.lignes.map(q => q.sousCategorie + "=" + Math.round(q.estime)).join(" "), Math.round(est.sansCle)],
          [210, 2, "Légumes essai=67 Crèmerie essai=27", "Légumes essai=140 Crèmerie essai=56", 54]);
        for (const o of [o1, o2, o3, o4]) supprimer("operations", o.id); supprimer("commercants", fm.id);
      }
      {
        // Nature imposée par un projet (09/12/2026) : fiche « Hors budget » en catégorie de projet → Exceptionnelle, comptée en projet
        const ep = enregistrer("echeances", {libelle: "Projet nature essai", projet: "Chantier nature essai", categorie: "Travaux nature essai", sousCategorie: "", montant: -5000, recurrence: "unique", debut: "2039-12-01", enveloppe: true, active: true});
        const ev = enregistrer("echeances", {libelle: "Projet auto essai", projet: "Auto essai", categorie: "Voiture essai", sousCategorie: "Achat essai", montant: -5000, recurrence: "unique", debut: "2039-12-01", enveloppe: true, active: true});
        const fa = enregistrer("commercants", {nom: "Architecte nature essai", alias: ["ARCHI NATURE ESSAI"], stats: {}, natures: {}, categorie: "Travaux nature essai", sousCategorie: "Honoraires", nature: "Hors budget", fixe: true});
        const o = enregistrer("operations", {compte: "x", date: "2039-06-01", montant: -1000, libelle: "VIR ARCHI NATURE ESSAI", commercant: fa.id});
        classerAutomatiquement(o);
        v("projet : nature imposée (fiche « Hors budget » ignorée), sous-catégorie rattachée seule, hors projet libre",
          [o.nature, estDepenseProjet(o), natureImposee("Voiture essai", "Achat essai"), natureImposee("Voiture essai", "Carburant"), natureParDefaut("Voiture essai", "Carburant"), natureImposee("Alimentation", "Courses")],
          ["Exceptionnelle", true, "Exceptionnelle", null, "Courante", null]);
        supprimer("operations", o.id); supprimer("commercants", fa.id); supprimer("echeances", ep.id); supprimer("echeances", ev.id);
      }
      {
        // Avances remboursables (21/12/2026) : hors budget imposé, dû = achats (ventilés ou non, pièce pas au relevé
        // comprise) moins remboursements ; rien dans le réalisé
        const qui = "Personne essai";
        const o1 = enregistrer("operations", {compte: "x", date: "2039-07-01", montant: -100, libelle: "COURSES ESSAI AV", categorie: "Alimentation", sousCategorie: "Courses", nature: "Courante",
          ventilation: [{montant: -70, categorie: "Alimentation", sousCategorie: "Courses", nature: "Courante"}, {montant: -30, categorie: CATEGORIE_AVANCES, sousCategorie: qui, nature: natureParDefaut(CATEGORIE_AVANCES, qui)}]});
        const o2 = enregistrer("operations", {compte: "x", date: "2039-07-05", montant: 25, libelle: "REMB ESSAI AV", categorie: CATEGORIE_AVANCES, sousCategorie: qui, nature: natureParDefaut(CATEGORIE_AVANCES, qui)});
        const j1 = enregistrer("justificatifs", {statut: "a_rapprocher", operations: [], type: "ticket", date: "2039-07-06", montant: 12, categorie: "Alimentation", sousCategorie: "Courses",
          ventilationPrevue: [{montant: -10, categorie: "Alimentation", sousCategorie: "Courses"}, {montant: -2, categorie: CATEGORIE_AVANCES, sousCategorie: qui}]});
        const a = avancesARembourser().find(x => x.personne === qui) || {};
        const charges = -somme(partsPeriode("2039-07-01", "2039-07-31", p => !horsResultat(p) && p.nature !== "Revenu"), p => p.montant);
        const lexAvant = LIVRE.parametres.lexiqueTickets;
        apprendreLexique([{libelle: "TABLETTE ESSAI AVANCE", categorie: CATEGORIE_AVANCES, sousCategorie: qui, corrigee: true}]);
        const apprisAv = (LIVRE.parametres.lexiqueTickets || {})[cleArticle("TABLETTE ESSAI AVANCE")] || null;
        modifierParametres({lexiqueTickets: Object.assign({}, lexAvant || {}, {[cleArticle("TABLETTE ESSAI AVANCE 2")]: CATEGORIE_AVANCES + "|" + qui})});
        const proposeAv = categorieArticle("TABLETTE ESSAI AVANCE 2")?.categorie || null;
        modifierParametres({lexiqueTickets: lexAvant || {}});
        // Ticket en morceaux (21/12/2026) : lignes communes à la jonction gardées une fois, ligne coupée par le bord retirée ;
        // sans recouvrement, rien n'est retiré
        const jm = joindreTextesMorceaux(["LA BOUTIQUE ESSAI\nPAIN 1,40\nYAOURT NATURE 2,15\nCREME DESSERT 3,00", "ESSERT\nYAOURT NATURE 2,15\nCREME DESSERT 3,00\nPOIREAUX 1,48\nTOTAL 8,03"]);
        const jm2 = joindreTextesMorceaux(["PAIN 1,40\nYAOURT 2,15", "POMMES 3,20\nTOTAL 6,75"]);
        // Contrôle par le calcul : prix unitaire × quantité (21/12/2026)
        const calc = lignesArticles("FOIE GRAS 69,90 0,552 kg 386,58 (3)\nPOIRE WILLIAM 4,50 0,700 kg N\nPOUDRE AMANDE 8,40 2 un 16,80 (3)\nPANAIS 2,95 0,270 kg N 0,80 (3)", 207.51).map(a => a.montant);
        v("ticket : montant contrôlé par prix unitaire × quantité", calc, [38.58, 3.15, 16.8, 0.8]);
        v("ticket en morceaux : jonction des textes", [jm.split("\n").length, (jm.match(/YAOURT/g) || []).length, jm2.split("\n").length], [6, 1, 4]);
        // Lignes communes lues différemment (essai réel du 21/12/2026) : la jonction se fait sur les montants des articles
        const jm3 = joindreTextesMorceaux(["OEUF BIO DU 3,50 3un 10,50 (3)\nGREZOU\nFILET OIGNONS 3,50 1un 3,50 (3)\nJAUNES 1KG\nDROME",
          "(T 0,030 kg)\nOEUF BIO DU 3.50 3 un 10,50 (3)\nGREZ0U\nFiLET OIGNONS 3,50 fun 3,50 (3)\nJAUNES 1KG\nDR0ME\nPOLENTA 2,70 1un 2,70 (3)"]);
        const jm4 = joindreTextesMorceaux(["PAIN 1,40\nYAOURT 2,15", "YAOURT 2,15\nPOMMES 3,20"]);
        // Quatrième essai réel : ligne relue au prix au kilo, libellé coupé en deux, dernier montant mal lu
        const jm5 = joindreTextesMorceaux(["POMME 1ER 2,40 2,590 kg N 6,20\nORANGES 2,95 0,985 kg N 2,91\nCLEMENTINE 5,95 1,390 kg N 8,27\nCONFIT CANARD 26,50 0,277 kg 7,35",
          "GRANGES 2,95\nCLEMENTINE 1,32\nCORSE 8,27\nCONFIT CANARD 7,36\nNASHI CHINE 5,50 0,650 kg N 3,58\nPOIRE WILLIAM 4,50 0,700 kg N 3,15"]);
        v("ticket en morceaux : jonction tolérante (prix au kilo, ligne coupée, montant mal lu)", [(jm5.match(/CONFIT/g) || []).length, (jm5.match(/ANGES/g) || []).length, /NASHI/.test(jm5), /POIRE/.test(jm5)], [1, 1, true, true]);
        v("ticket en morceaux : jonction sur les montants, lignes lues différemment", [(jm3.match(/OIGNONS/gi) || []).length, (jm3.match(/OEUF/g) || []).length, /POLENTA/.test(jm3), jm4.split("\n").length], [1, 1, true, 3]);
        v("avances remboursables : jamais apprises ni proposées pour un article", [apprisAv, proposeAv === CATEGORIE_AVANCES], [null, false]);
        v("avances remboursables : nature imposée, dû, hors réalisé", [natureImposee(CATEGORIE_AVANCES, qui), a.achats, a.rembourse, a.du, charges], ["Hors budget", 32, 25, 7, 70]);
        supprimer("operations", o1.id); supprimer("operations", o2.id); supprimer("justificatifs", j1.id);
      }
      {
        // Fournisseurs filtrés par poste (09/12/2026) : fiches d'un poste fourre-tout, part ventilée comprise, sans fiche à part
        const P = "Alimentation|Non spécifiée (essai)", [pc, ps] = P.split("|");
        const fa = enregistrer("commercants", {nom: "Boucher essai poste", alias: [], stats: {}, natures: {}}), fb = enregistrer("commercants", {nom: "Mixte essai poste", alias: [], stats: {}, natures: {}});
        const op = (m, extra) => enregistrer("operations", Object.assign({compte: "x", date: "2039-05-01", montant: m, libelle: "ESSAI POSTE", categorie: pc, sousCategorie: ps, nature: "Courante"}, extra));
        const os = [op(-30, {commercant: fa.id}), op(-20, {commercant: fa.id}), op(-50, {commercant: fb.id, ventilation: [{montant: -35, categorie: pc, sousCategorie: "Autre essai"}, {montant: -15}]}),
          op(-9, {commercant: fb.id, sousCategorie: "Autre essai"}), op(-7, {commercant: null})];
        const r = fichesDuPoste(P);
        v("fournisseurs : fiches d'un poste, montant par fiche (part ventilée seule), opérations sans fiche",
          [r.parFiche.size, r.parFiche.get(fa.id)?.nb, Math.round(r.parFiche.get(fa.id)?.montant), Math.round(r.parFiche.get(fb.id)?.montant), r.sansFiche.nb, fichesDuPoste("").parFiche.size, fichesDuPoste(P, "2039").parFiche.size, fichesDuPoste(P, "2038").parFiche.size],
          [2, 2, -50, -15, 1, 0, 2, 0]);
        for (const o of os) supprimer("operations", o.id); supprimer("commercants", fa.id); supprimer("commercants", fb.id);
      }
      v("justificatifs : recherche par fournisseur, nature, montant (virgule ou point) et date",
        [filtrerJustificatifs([{commercantNom: "Librairie essai", natureExacte: "Musique ancienne", montant: 5.99, date: "2041-10-29"}, {commercantNom: "Autre", montant: 12, date: "2041-01-02"}], "musique").length,
         filtrerJustificatifs([{commercantNom: "Librairie essai", montant: 5.99, date: "2041-10-29"}, {commercantNom: "Autre", montant: 12, date: "2041-01-02"}], "5,99").length,
         filtrerJustificatifs([{commercantNom: "Librairie essai", montant: 5.99, date: "2041-10-29"}], "librairie 5.99").length,
         filtrerJustificatifs([{commercantNom: "Librairie essai", montant: 5.99, date: "2041-10-29"}], "29/10/2041").length, filtrerJustificatifs([{montant: 1}], "").length], [1, 1, 1, 1, 1]);
      {
        // Échéances (30/11/2026) : montant avec ou sans signe, espaces, virgule, point des milliers ; texte sans accents ; statut
        const es = [{id: "a", libelle: "Donation essai", note: "Acte notarié", categorie: "Patrimoine", montant: -123456},
          {id: "b", libelle: "Avance d'impôt essai", categorie: "Impôts", montant: 1234.5, aConfirmer: true},
          {id: "c", libelle: "Ancienne échéance", montant: -123456, active: false}];
        const ids = (q, s) => filtrerEcheances(es, q, s).map(e => e.id).join("");
        v("échéances : recherche par montant, texte et statut",
          [ids("123 456"), ids("-123456"), ids("123456,00"), ids("123.456,00 €"), ids("+123456"), ids("1234,5"), ids("1 234,50"),
           ids("NOTARIE"), ids("echeance"), ids("donation 123456"), ids("donation 999"), ids("", "aConfirmer"), ids("", "confirmee"), ids("123456", "inactive"), ids("")],
          ["ac", "ac", "ac", "ac", "", "b", "b", "a", "c", "a", "", "b", "a", "c", "abc"]);
      }
      {
        // Aide-mémoire des exports CSV (30/11/2026) : fin du dernier export CSV par compte, PDF ignoré, début = fin − 2 jours
        const ce = enregistrer("comptes", {nom: "Carte essai exports", type: "carte", banque: "Essai", carte: "XE1", actif: true});
        const i1 = enregistrer("imports", {fichier: "activity.csv", compte: ce.id, periode: {debut: "2044-01-01", fin: "2044-01-20"}, date: "2044-01-21T10:00:00Z"});
        const i2 = enregistrer("imports", {fichier: "activity (1).csv", compte: ce.id, periode: {debut: "2044-01-18", fin: "2044-01-27"}, date: "2044-01-28T10:00:00Z"});
        const i3 = enregistrer("imports", {fichier: "releve.pdf", compte: ce.id, periode: {debut: "2044-01-01", fin: "2044-02-05"}, date: "2044-02-06T10:00:00Z"});
        const x = exportsSemaine().find(e => e.compte.id === ce.id);
        const ox = enregistrer("operations", {compte: ce.id, date: "2044-02-03", montant: -5, libelle: "OP PDF ESSAI", justificatifs: []});
        const x2 = exportsSemaine().find(e => e.compte.id === ce.id);
        v("exports de la semaine : fin = dernier CSV ou dernière opération si plus récente ; dernier import ; début suivant", [x?.fin, x?.debut, x2?.fin, x2?.le, x2?.debut], ["2044-01-27", "2044-01-25", "2044-02-03", "2044-02-06", "2044-02-01"]);
        supprimer("operations", ox.id);
        for (const i of [i1, i2, i3]) supprimer("imports", i.id); supprimer("comptes", ce.id);
      }
      {
        // Date mal lue sur un ticket photographié (30/11/2026) : débit trouvé par la date de la photo, jamais d'office, date corrigée au rapprochement
        const ca = enregistrer("comptes", {nom: "Carte essai photo", type: "carte", banque: "Essai", carte: "XP9", actif: true});
        const od = enregistrer("operations", {compte: ca.id, date: "2045-11-25", montant: -48.37, libelle: "STATION ESSAI", categorie: "Voiture", sousCategorie: "Carburant", statut: "classe", justificatifs: []});
        const jp = enregistrer("justificatifs", {type: "ticket", date: "2045-02-05", photoLe: "2045-11-25", montant: 48.37, carte: "XP9", commercantNom: "Station essai", statut: "a_rapprocher", operations: []});
        const c = candidats([jp]);
        const close = pieceClose(Object.assign({}, jp, {date: "2001-02-05"})) || !pieceClose(Object.assign({}, jp, {date: "2001-02-05", photoLe: "2001-02-06"}));
        lier([jp], od, false);
        v("ticket à date mal lue : trouvé par la photo, non sûr, pas close, date corrigée au rapprochement",
          [c.length, c[0]?.op.id === od.id, c[0]?.parDatePhoto, c[0]?.score <= 55, close, obtenir("justificatifs", jp.id).date, obtenir("justificatifs", jp.id).dateLue], [1, true, true, true, false, "2045-11-25", "2045-02-05"]);
        delier(obtenir("justificatifs", jp.id)); supprimer("justificatifs", jp.id); supprimer("operations", od.id);
        // Ticket : rien n'est cherché avant sa date (05/12/2026) ; un achat du même montant une semaine plus tôt, ou la
        // veille, n'est pas candidat, même si le ticket est daté du jour de sa photo ; le jour même et après, oui
        const o3 = enregistrer("operations", {compte: ca.id, date: "2045-11-28", montant: -4.5, libelle: "BOULANGERIE ESSAI", statut: "classe", justificatifs: []});
        const o3b = enregistrer("operations", {compte: ca.id, date: "2045-12-04", montant: -4.5, libelle: "BOULANGERIE ESSAI", statut: "classe", justificatifs: []});
        const j3 = {type: "ticket", date: "2045-12-05", photoLe: "2045-12-05", montant: 4.5, carte: "XP9", commercantNom: "Boulangerie essai", statut: "a_rapprocher", operations: []};
        const c3 = candidats([j3]), c3b = candidats([Object.assign({}, j3, {date: "2045-12-04"})]);
        v("ticket : aucun achat cherché avant sa date ; le jour même, oui", [c3.length, c3b.length, c3b[0]?.op.id === o3b.id], [0, 1, true]);
        supprimer("operations", o3.id); supprimer("operations", o3b.id); supprimer("comptes", ca.id);
        // Facture prélevée 10 jours après émission, même fournisseur, montant exact, seule candidate (04/12/2026) : sûre ;
        // sans nom proche, proposée à confirmer
        const cp = enregistrer("comptes", {nom: "Compte essai prélèvement", type: "courant", banque: "Essai", actif: true});
        const fe = enregistrer("commercants", {nom: "Fournisseur prélèvement essai", alias: [], stats: {}, natures: {}});
        const op1 = enregistrer("operations", {compte: cp.id, date: "2045-06-15", montant: -86.41, libelle: "PRLV SEPA FOURNISSEUR PRELEVEMENT ESSAI", commercant: fe.id, justificatifs: []});
        const op2 = enregistrer("operations", {compte: cp.id, date: "2045-06-15", montant: -73.19, libelle: "PRLV SEPA SANS RAPPORT", justificatifs: []});
        const jf1 = {type: "facture", date: "2045-06-05", montant: 86.41, commercant: fe.id, commercantNom: fe.nom, statut: "a_rapprocher", operations: []};
        const jf2 = {type: "facture", date: "2045-06-05", montant: 73.19, commercantNom: "Autre émetteur", statut: "a_rapprocher", operations: []};
        const s1 = candidats([jf1])[0]?.score, s2 = candidats([jf2])[0]?.score, s3 = candidats([Object.assign({}, jf1, {date: "2045-04-20"})])[0]?.score;
        v("facture prélevée à 10 jours : sûre avec le même fournisseur, à confirmer sans nom proche, faible à 56 jours", [s1 >= 85, s2 >= 40 && s2 <= 59, s3 < 60], [true, true, true]);
        supprimer("operations", op1.id); supprimer("operations", op2.id); supprimer("commercants", fe.id); supprimer("comptes", cp.id);
      }
      {
        // Téléphone (30/11/2026) : date lue à plus de trois jours de la photo remplacée d'office par celle de la photo
        const corps = h("div"), tk = {date: "2045-02-05", photoLe: "2045-11-25", montant: 48.37, confiance: {}};
        await formulaireMobile(corps, nouvelleSaisieMobile(), tk);
        v("téléphone : date mal lue remplacée par la date de la photo, date lue gardée", [tk.date, tk.dateLue, /remplacée par celle de la photo/.test(corps.textContent)], ["2045-11-25", "2045-02-05", true]);
      }
      {
        // Reclasser avec montant et période (30/11/2026) : seuls les débits de ce montant, dans la période
        const fr = enregistrer("commercants", {nom: "Magasin en ligne essai", alias: [], stats: {}, natures: {}});
        const mk = (d, m) => enregistrer("operations", {compte: "x", date: d, montant: m, libelle: "BILL ESSAI", commercant: fr.id, categorie: "Abonnements", sousCategorie: "Essai", nature: "Courante", justificatifs: []});
        const o1 = mk("2046-03-01", -34.99), o2 = mk("2046-03-01", -34.99), o3 = mk("2046-03-02", -9.99), o4 = mk("2045-12-30", -34.99);
        appliquerCorrections({actions: [{type: "reclasser", fournisseur: "Magasin en ligne essai", de: ["Abonnements", "Essai"], vers: ["Culture et loisirs essai", "Jeux"], montant: 34.99, du: "2046-01-01", au: "2046-12-31"}]});
        v("reclasser : montant et période", [o1, o2, o3, o4].map(o => obtenir("operations", o.id).sousCategorie).join(","), "Jeux,Jeux,Essai,Essai");
        for (const o of [o1, o2, o3, o4]) supprimer("operations", o.id); supprimer("commercants", fr.id); delete LIVRE.parametres.categories["Culture et loisirs essai"];
      }
      {
        // Ventilation préparée sur la pièce (30/11/2026) : reportée sur l'opération au rapprochement, montants concordants
        const cv = enregistrer("comptes", {nom: "Carte essai ventil", type: "carte", banque: "Essai", carte: "XV7", actif: true});
        const ov = enregistrer("operations", {compte: cv.id, date: "2047-11-30", montant: -29.7, libelle: "PHARMACIE ESSAI", categorie: "Santé", sousCategorie: "Soins et pharmacie", statut: "classe", justificatifs: []});
        const jv = enregistrer("justificatifs", {type: "ticket", date: "2047-11-30", montant: 29.7, carte: "XV7", statut: "a_rapprocher", operations: [], categorie: "Santé", sousCategorie: "Soins et pharmacie",
          ventilationPrevue: [{montant: -10.9, categorie: "Soins personnels", sousCategorie: "Beauté", lieu: "", nature: "Courante"}, {montant: -18.8, categorie: "Santé", sousCategorie: "Soins et pharmacie", lieu: "", nature: "Courante"}]});
        lier([jv], ov, false);
        v("ventilation préparée sur le ticket, reportée au rapprochement", (obtenir("operations", ov.id).ventilation || []).map(x => x.sousCategorie + " " + x.montant).join(" | "), "Beauté -10.9 | Soins et pharmacie -18.8");
        delier(obtenir("justificatifs", jv.id)); supprimer("justificatifs", jv.id); supprimer("operations", ov.id); supprimer("comptes", cv.id);
      }
      {
        // Orientation EXIF (30/11/2026) : étiquette lue dans un JPEG minimal (APP1 Exif, IFD0, tag 0x0112 = 6) et dimensions SOF
        const o = [0xFF,0xD8, 0xFF,0xE1,0x00,0x22, 0x45,0x78,0x69,0x66,0x00,0x00, 0x4D,0x4D,0x00,0x2A,0x00,0x00,0x00,0x08, 0x00,0x01, 0x01,0x12,0x00,0x03,0x00,0x00,0x00,0x01,0x00,0x06,0x00,0x00, 0x00,0x00,0x00,0x00,
          0xFF,0xC0,0x00,0x11,0x08,0x01,0x2C,0x01,0x90, 0x03,0x01,0x22,0x00,0x02,0x11,0x01,0x03,0x11,0x01];
        const jp = new Uint8Array(o);
        v("photo : orientation EXIF et dimensions brutes lues", [orientationExif(jp), JSON.stringify(dimensionsJpeg(jp)), orientationExif(new Uint8Array([0x89, 0x50, 0x4E, 0x47]))], [6, '{"h":300,"w":400}', 1]);
      }
      {
        // Caisse (25/12/2026) : retraits portés au compte Espèces, comptage
        const autres = vivants("operations").filter(o => obtenir("comptes", o.compte)?.type === "especes").map(o => o.id);
        const garde = LIVRE.parametres.comptageCaisse, base = autres.map(id => obtenir("operations", id)); autres.forEach(id => { LIVRE.operations[id] = {id, supprime: true}; });
        const cc = enregistrer("comptes", {nom: "Compte essai caisse", type: "courant", banque: "Essai", actif: true}), ce = compteEspeces();
        const op = (compte, date, montant, x) => enregistrer("operations", Object.assign({compte: compte.id, date, dateDebit: date, montant, libelle: "ESSAI", statut: "classe", nature: "Courante", justificatifs: []}, x));
        const ret = {libelle: "CB RETRAIT DU 09/12", categorie: "Espèces", sousCategorie: "Retraits"};
        const avant = op(cc, "2026-11-30", -80, ret), r1 = op(cc, "2026-12-10", -40, ret), r2 = op(cc, "2026-12-20", -20, ret);
        const remb = op(ce, "2026-12-10", 40, {categorie: "Avances remboursables", sousCategorie: "Proche", nature: "Hors budget", origine: "manuel"});
        const main = op(ce, "2026-12-22", 20, {libelle: "Retrait", categorie: "Transfert", sousCategorie: "Virement entre comptes", nature: "Hors budget", origine: "manuel"});
        v("caisse : retraits portés, ni avant le 01/12/2026 ni deux fois", [porterRetraits(), porterRetraits(), !!avant.lien], [2, 0, false]);
        v("caisse : entrée saisie à la main reprise, remboursement laissé", [r2.lien === main.id, !!remb.lien, r1.lien === "ope-caisse-" + r1.id], [true, false, true]);
        v("caisse : solde théorique, retrait hors résultat", [soldeCompte(ce, "2026-12-31"), horsResultat(r1), horsResultat(obtenir("operations", r1.lien))], [100, true, true]);
        r1.categorie = "Espèces"; r1.sousCategorie = "Retraits"; r1.nature = "Courante"; defaireRetraitsPortes();
        v("caisse : retrait remis en dépense à la main, non reporté ensuite", [soldeCompte(ce, "2026-12-31"), porterRetraits(), horsResultat(r1)], [60, 0, false]);
        supprimer("operations", r2.id); defaireRetraitsPortes();
        v("caisse : retrait supprimé, entrée saisie à la main gardée", [!!obtenir("operations", main.id), main.lien], [true, null]);
        const c1 = enregistrerComptage(ce, "2026-12-31", 75.3, true), c2 = enregistrerComptage(ce, "2027-01-31", 70, false);
        v("caisse : comptages", [c1.montant, horsResultat(c1), c2.montant, horsResultat(c2), soldeCompte(ce, "2027-01-31"), enregistrerComptage(ce, "2027-01-31", 70, false)], [15.3, true, -5.3, false, 70, null]);
        for (const x of [avant, r1, remb, main, c1, c2]) supprimer("operations", x.id);
        supprimer("comptes", cc.id); base.forEach(o => { LIVRE.operations[o.id] = o; }); modifierParametres({comptageCaisse: garde});
      }
      v("rangement : année du fichier", [anneeFichier({periode: {fin: "2026-10-19"}}), anneeFichier({date: "2025-06-30"}), anneeFichier({arrete: "2027-01-28"})], ["2026", "2025", "2027"]);
      v("rangement : nom libre sans écraser", [nomLibre("a.csv", new Set()), nomLibre("a.csv", new Set(["a.csv", "a (2).csv"]))], ["a.csv", "a (3).csv"]);
      v("avis d'impôt reconnu", [reconnaitrePdf("x.pdf", "AVIS_TF_RG\nCENTRE DES FINANCES PUBLIQUES\nAVIS DE TAXES FONCIERES 2026", null).titre,
        reconnaitrePdf("y.pdf", "AVIS_IR_RG\nAvis d'impôt 2026 sur les revenus de 2025", null).sousGenre], ["Taxe foncière 2026", "avis_impot"]);
      for (const x of [lv, ps, rt, cx, sansDossier]) enregistrer("comptes", Object.assign(x, {actif: false}));
    }
    {
      /* --- Hypothèses : l'écran lit et écrit les données d'origine, sans changer un calcul (28/12/2026) --- */
      const photo = () => { const e = simulerEpargne({depart: "2027-03-31", jours: 200}), t = simulerTresorerie({depart: "2027-03-31", jours: 200}); return JSON.stringify([e.jours, t && t.jours]); };
      const avant = photo(), ids = [];
      const ech = x => { const e = enregistrer("echeances", Object.assign({libelle: "Hypothèse essai", recurrence: "unique", debut: "2099-05-02", active: true}, x)); ids.push(e.id); return e; };
      const es = [ech({montant: 100, categorie: "Revenus"}), ech({montant: -50, categorie: "Impôts", capital: true}), ech({montant: 900, categorie: "Patrimoine"}), ech({montant: -70, categorie: "Travaux", projet: "Essai"}),
        ech({montant: -10, categorie: "Logement"}), ech({montant: 20, categorie: "Transfert"})];
      v("hypothèses : rubrique de chaque échéance", es.map(rubriqueHypothese), ["revenus", "impots", "cessions", "projets", "charges", "charges"]);
      const h1 = Object.values(hypothesesEcheances()).flat();
      v("hypothèses : chaque échéance à venir une fois et une seule", [h1.length, new Set(h1.map(e => e.id)).size, es.every(e => h1.includes(e))], [vivants("echeances").filter(e => echeanceAVenir(e)).length, h1.length, true]);
      v("hypothèses : échéances passées, finies ou inactives écartées", [echeanceAVenir({debut: "2027-01-01"}, "2027-01-01"), echeanceAVenir({recurrence: "mensuelle", debut: "2026-01-01"}, "2027-01-01"),
        echeanceAVenir({recurrence: "mensuelle", debut: "2026-01-01", fin: "2026-12-31"}, "2027-01-01"), echeanceAVenir({debut: "2028-01-01", active: false}, "2027-01-01"), echeanceAVenir({recurrence: "mensuelle", debut: "2026-11-09", fin: "2026-12-31"}, "2026-12-08"), echeanceAVenir({recurrence: "mensuelle", debut: "2026-11-09", fin: "2026-12-31"}, "2026-12-28")],
        [false, true, false, false, true, false]);
      const z = h("div"); ECRANS.hypotheses.rendre(z, {});
      vrai("hypothèses : l'écran montre les échéances saisies", (z.textContent.match(/Hypothèse essai/g) || []).length === 6);
      for (const id of ids) supprimer("echeances", id);
      v("hypothèses : afficher l'écran ne change aucune projection", photo() === avant, true);
      const cp = enregistrer("comptes", {nom: "Livret essai hypothèses", type: "livret", actif: true}), tn = LIVRE.parametres.tauxNouveauxPlacements;
      const etat = () => { const x = hypothesesPlacements().find(y => y.compte.id === cp.id); return [x.taux, x.parDefaut]; };
      v("hypothèses : taux d'un compte saisi, illisible, zéro, puis vidé", [etat(), fixerTauxCompte(cp, "3,25 %"), etat(), fixerTauxCompte(cp, "abc"), fixerTauxCompte(cp, "80"), etat(), fixerTauxCompte(cp, "0"), etat(), fixerTauxCompte(cp, ""), etat()],
        [[1.5, true], true, [3.25, false], false, false, [3.25, false], true, [0, false], true, [1.5, true]]);
      v("hypothèses : taux des sommes nouvelles", [fixerTauxNouveaux("3"), tauxNouveauxPlacements(), fixerTauxNouveaux("-1"), tauxNouveauxPlacements(), fixerTauxNouveaux(""), tauxNouveauxPlacements()], [true, 3, false, 3, true, 2]);
      modifierParametres({tauxNouveauxPlacements: tn, seriesTaux: undefined}); supprimer("comptes", cp.id);
    }
    {
      /* --- Hypothèses communes : formules, aperçu, dépendances, réserve d'impôt (28/12/2026) --- */
      v("taux décimal : trois décimales, espace, signe %, illisible", [lireTaux("3,125 %", 0, 20), lireTaux("36.285", 0, 100), lireTaux(" ", 0, 20), lireTaux("1,2,3", 0, 20), lireTaux("25", 0, 20)], [3.125, 36.285, null, undefined, undefined]);
      v("pension : impôt à la source sur le net imposable (300 € bruts, 29,5 %)", detailPension({brut: 300, regime: "base"}, 29.5), {brut: 300, net: 272.7, imposable: 282.3, impot: 83.28, verse: 189.42});
      v("pension : net et imposable notifiés prioritaires", detailPension({brut: 1000, regime: "complementaire", net: 900, imposable: 930}, 10).verse, 807);
      fixerHypothese("prixEssai", {libelle: "Prix essai", valeur: 60, unite: "€"}); fixerHypothese("tauxEssai", {libelle: "Taux essai", valeur: 29.5, unite: "%"});
      const ids = [], ech = x => { const e = enregistrer("echeances", Object.assign({libelle: "Formule essai", recurrence: "unique", debut: "2099-05-02", active: true}, x)); ids.push(e.id); return e; };
      const ce = ech({montant: 1, categorie: "Patrimoine", calcul: {type: "cession", titres: 100, prix: "prixEssai"}}), ti = ech({montant: 1, categorie: "Patrimoine", calcul: {type: "cession", titres: 100, diviseur: 3, prix: "prixEssai"}});
      const pe = ech({montant: 1, categorie: "Revenus", recurrence: "mensuelle", calcul: {type: "pension", brut: 300, regime: "base", taux: "tauxEssai"}});
      const im = ech({montant: -500, categorie: "Impôts", capital: true, depend: {prixEssai: 60}}), or = ech({montant: 77, categorie: "Revenus", calcul: {type: "cession", titres: 5, prix: "absente"}});
      v("formules : montants recalculés, hypothèse absente sans effet", [recalculerEcheances(), ce.montant, ti.montant, pe.montant, or.montant, recalculerEcheances()], [3, 6000, 2000, 189.42, 77, 0]);
      v("cession de titres déjà comptés : seul l'écart de prix est un flux", [60, 50, 65].map(p => montantCalcule({type: "cession", titres: 100, prix: "p", dejaCompte: 60}, () => p)), [0, -1000, 500]);
      {
        fixerHypothese("revalEssai", {libelle: "Revalorisation essai", valeur: 1, unite: "%", annees: {2100: 2}});
        const er = {montant: 1000, recurrence: "mensuelle", debut: "2099-01-05", reval: {cle: "revalEssai", des: "2100-02-05"}};
        v("revalorisation : avant, le jour même (taux connu), un an après (taux par défaut), cumul", ["2100-01-05", "2100-02-05", "2101-01-05", "2101-02-05", "2102-02-05"].map(d => montantEcheance(er, d)), [1000, 1020, 1020, 1030.2, 1040.5]);
        v("revalorisation : sans hypothèse ou sans date, montant inchangé", [montantEcheance({montant: 50, reval: {cle: "absente", des: "2020-01-01"}}, "2099-01-01"), montantEcheance(er)], [50, 1000]);
        const sr = {0: 11, "2027-09": 12.5, "2028-09": 13};
        v("périodes : la veille, le mois du changement, entre deux, une année seule lue en décembre", ["2027-08", "2027-09", "2028-08", "2028-09", 2027].map(p => valeurSerie(sr, p)), [11, 12.5, 12.5, 13, 12.5]);
        v("périodes : poser une période laisse les autres ; la retirer rend la précédente", [poserValeur(sr, "2029-01", 5)["2027-09"], valeurSerie(poserValeur(sr, "2028-09", null), "2030-01")], [12.5, 12.5]);
        v("périodes : textes", [texteSerie(sr), texteSerie({0: 1}), nombreExact(2.125), nomPeriode("2027-01", "2028-01"), nomPeriode("2027-01", "2029-01")], ["avant sept. 2027 : 11,00 ; sept. 2027 → août 2028 : 12,50 ; dès sept. 2028 : 13,00", "", "2,125", "2027", "2027 à 2028"]);
        v("périodes : ancienne hypothèse à taux connus par année", serieDe({valeur: 1, annees: {2027: 1.8}}), {0: 1, "2027-01": 1.8, "2028-01": 1});
        v("taux d'une année qui change en route : moyenne des mois", tauxMoyen(p => p < "2027-07" ? 2 : 4, 2027), 3);
        fixerHypothese("pasEssai", {libelle: "PAS essai", valeur: 10, unite: "%"}); fixerHypothese("pasEssai", {valeur: 20}, "2100-09");
        const ep = {montant: 1, recurrence: "mensuelle", debut: "2099-01-05", calcul: {type: "pension", brut: 1000, net: 900, imposable: 900, taux: "pasEssai"}};
        v("pension : impôt à la source qui change en septembre", ["2100-08-05", "2100-09-05"].map(d => montantEcheance(ep, d)), [810, 720]);
        const nj = lignesJournal().length; fixerHypothese("pasEssai", {valeur: 25}, "2100-09"); fixerHypothese("pasEssai", {valeur: 25}, "2100-09");
        const lj = lignesJournal()[0];
        v("journal : une ligne par vrai changement, avec sa période", [lignesJournal().length - nj, lj.avant, lj.apres, lj.periode], [1, 20, 25, "2100-09"]);
        supprimer("hypotheses", idHypothese("pasEssai"));
        const e1 = {libelle: "J", montant: 10, debut: "2099-01-01", active: true}, a1 = etatEcheance(e1); e1.montant = 12;
        v("journal d'échéance : seul ce qui change ; rien si rien ne change", [journaliserEcheance(e1, a1).apres, journaliserEcheance(e1, etatEcheance(e1))], [euros(12), null]);
        const bp = budgetActif(anneesBudget().slice(-1)[0]);
        if (bp){
          const ph = prendrePhoto(bp.annee, "Photo essai"), xx = enregistrer("echeances", {libelle: "Après la photo", montant: 1000, recurrence: "unique", debut: bp.annee + "-12-30", categorie: "Revenus", active: true}), k = comparerPhoto(ph);
          v("photo : figée, l'ajout n'apparaît que dans la prévision du jour", [k.actuel.resultat.solde - ph.resultat.solde, k.echeances.find(x => x.libelle === "Après la photo").photo], [1000, null]);
          supprimer("echeances", xx.id); supprimer("photosHypotheses", ph.id);
        }
        const cc = obtenir("comptes", LIVRE.parametres.compteTresorerie) || comptesDeType("courant")[0];
        const solde = () => simulerTresorerie({depart: "2100-01-31", jours: 40}).jours.at(-1).solde, s0 = solde();
        const x = enregistrer("echeances", Object.assign({libelle: "Reval essai", categorie: "Revenus", active: true, compte: cc.id}, er));
        v("revalorisation : versée au bon montant en trésorerie (05/02 et 05/03)", Math.round((solde() - s0) * 100) / 100, 2040);
        const ei = effetHypothese("revalEssai", 3);
        v("revalorisation : aperçu, rien d'enregistré", [ei.indexees.length, ei.recalculees.length, lireHypothese("revalEssai")], [1, 0, 1]);
        supprimer("echeances", x.id); supprimer("hypotheses", idHypothese("revalEssai"));
      }
      const ef = effetHypothese("prixEssai", 50);
      v("aperçu : effet annoncé, rien d'enregistré", [ef.recalculees.map(x => [x.avant, x.apres]), ef.aRefaire.map(e => e.id === im.id), ce.montant, lireHypothese("prixEssai")], [[[6000, 5000], [2000, 1666.67]], [true], 6000, 60]);
      v("application : montants liés refaits, impôt laissé et signalé", [fixerHypothese("prixEssai", {valeur: 50}), ce.montant, im.montant, dependancesPerimees(im).length, dependancesPerimees(noterDependancesAJour(im)).length], [2, 5000, -500, 1, 0]);
      const z = h("div"); ECRANS.hypotheses.rendre(z, {});
      vrai("écran : valeur commune et formule affichées", z.textContent.includes("Prix essai") && z.textContent.includes("100 titres × 50,00 €"));
      const rp = appliquerPlan({hypotheses: [{cle: "prixEssai", libelle: "Prix essai", valeur: 55, unite: "€"}], lier: [{libelle: "Formule essai", debut: "2099-05-02", depend: {prixEssai: 55}}, {libelle: "Inconnue", debut: "2099-05-02"}]});
      v("plan : valeur commune, liaison, échéance introuvable signalée", [rp.hypotheses, rp.lien.reliees, rp.lien.introuvables, ce.montant, vivants("echeances").some(e => e.libelle === "Inconnue")], [1, 1, ["Inconnue"], 5500, false]);
      const rm = appliquerPlan({echeances: [{libelle: "Formule essai", debut: "2099-05-02", montant: 42}]});
      v("plan : un montant sans formule remplace la formule", [rm.formulesRetirees, ce.montant, !!ce.calcul, recalculerEcheances()], [["Formule essai"], 42, false, 0]);
      for (const id of ids) supprimer("echeances", id);
      // Réserve : 100 000 € reçus le 01/04, 30 000 € d'impôt payés le 01/05, 90 jours ; aucun autre flux de capital
      const autres = vivants("echeances").filter(e => e.active !== false); autres.forEach(e => { e.active = false; });
      const p0 = [LIVRE.parametres.tauxNouveauxPlacements, LIVRE.parametres.tauxReserveImpots];
      const a = enregistrer("echeances", {libelle: "Cession réserve", montant: 100000, recurrence: "unique", debut: "2099-04-01", categorie: "Patrimoine", active: true}), b = enregistrer("echeances", {libelle: "Impôt réserve", montant: -30000, recurrence: "unique", debut: "2099-05-01", categorie: "Impôts", capital: true, active: true});
      const produit = (n, r, jours = 90) => { modifierParametres({tauxNouveauxPlacements: n, tauxReserveImpots: r}); const s = simulerEpargne({depart: "2099-03-31", jours}); return somme(s.evenements.filter(e => e.genre === "rendement"), e => e.nouveau || 0); };
      const seul = produit(4, null), egal = produit(4, 4), deux = produit(4, 2);
      v("réserve : taux non réglé ou égal, calcul inchangé", Math.abs(seul - egal) < 0.005, true);
      v("réserve : 30 000 € à 2 points de moins pendant 30 jours", Math.abs((seul - deux) - 30000 * 0.02 * 30 / 365) < 0.05, true);
      b.montant = -500000;
      v("réserve : plafonnée aux sommes nouvelles présentes", [Math.round(produit(4, 0, 30) * 100), produit(4, 4, 30) > 0], [0, true]);
      supprimer("echeances", a.id); supprimer("echeances", b.id); autres.forEach(e => { e.active = true; });
      modifierParametres({tauxNouveauxPlacements: p0[0], tauxReserveImpots: p0[1]});
      for (const k of ["prixEssai", "tauxEssai"]) supprimer("hypotheses", idHypothese(k));
    }
    {
      /* --- Fournisseurs : doublons probables --- */
      const fs = [{id: "a", nom: "Enseigne Essai"}, {id: "b", nom: "Enseigne Essai rue Longue"}, {id: "c", nom: "Jean Martin"}, {id: "d", nom: "M Martin Jean"},
        {id: "e", nom: "Boulangerie du Coin"}, {id: "f", nom: "Boulangerie Durand"}, {id: "g", nom: "Primeur Essai", lieu: "Lieu A"}, {id: "h", nom: "Primeur Essai", lieu: "Lieu B"},
        {id: "i", nom: "Superette Alpha", alias: ["ALPHA SAS 12"]}, {id: "j", nom: "Alpha Distribution", alias: ["ALPHA SAS 12"]}];
      v("doublons probables : inclusion, ordre des mots, alias ; ni générique ni deux lieux", doublonsProbables(fs).map(g => g.map(x => x.id).sort().join("")).sort(), ["ab", "cd", "ij"]);
      v("doublons probables : groupe écarté", doublonsProbables(fs, ["a|b"]).length, 2);
      const fv = ["Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot", "Golf"].map((n, i) => ({id: "v" + i, nom: n + " Villeessai"})).concat([{id: "w", nom: "Villeessai"}, {id: "x1", nom: "Hotel Kilo Villeessai"}, {id: "x2", nom: "Kilo"}]);
      v("doublons probables : un mot répandu (ville) ne relie rien ; paires seulement", doublonsProbables(fv).map(g => g.map(x => x.id).sort().join("")), ["x1x2"]);
      v("devis : fenêtre de date d'une facture", fenetre({type: "devis"}), fenetre({type: "facture"}));
      const jOk = enregistrer("justificatifs", {type: "autre", date: "2027-05-20", montant: 1318.8, commercantNom: "Bureau d'études essai", statut: "a_rapprocher", operations: []});
      const jDep = enregistrer("justificatifs", {type: "facturette", date: "2027-05-20", montant: 1318.8, commercantNom: "Lu de travers", origine: "depot", aValider: true, statut: "a_rapprocher", operations: []});
      const jLoin = enregistrer("justificatifs", {type: "facture", date: "2027-09-01", montant: 1318.8, statut: "a_rapprocher", operations: []});
      v("pièce du dépôt : saisie voisine signalée (même montant, 45 jours)", piecesVoisines(jDep).map(x => x.id), [jOk.id]);
      vrai("pièce du dépôt à valider : jamais rapprochée d'office", (rapprocherTout(), obtenir("justificatifs", jDep.id).statut === "a_rapprocher"));
      for (const x of [jOk, jDep, jLoin]) supprimer("justificatifs", x.id);
    }
  } catch (e){ cas.push({nom: "exception", ok: false, obtenu: e.stack || String(e), attendu: "aucune"}); }
  finally {
    LIVRE = memoire.LIVRE; Object.assign(SESSION, memoire.session); LIVRE_MODIFIE = memoire.modifie; planifierSauvegarde = sauvegardePlanifiee; invaliderIndex();
  }
  const echecs = cas.filter(c => !c.ok);
  console.log("AUTOTEST " + (cas.length - echecs.length) + "/" + cas.length, echecs);
  return {cas, echecs};
}
async function afficherAutotest(){
  $("verrou").hidden = true; $("appli").hidden = true;
  const z = vider($("saisie")); z.hidden = false; z.style.maxWidth = "60rem";
  z.appendChild(h("div", {class: "barre-tel"}, h("span", null, "Suite de contrôle"), h("span", null, VERSION_APP)));
  const corps = h("div", {class: "corps-tel"}, h("p", null, "Exécution sur des données fictives en mémoire…")); z.appendChild(corps);
  const r = await autotest();
  vider(corps);
  corps.appendChild(h("div", {class: "bandeau " + (r.echecs.length ? "alerte" : "calme"), id: "resultat-autotest"}, (r.cas.length - r.echecs.length) + " / " + r.cas.length + " contrôles réussis" + (r.echecs.length ? " — échecs : " + r.echecs.map(e => e.nom).join(", ") : " (tout est vert).")));
  corps.appendChild(tableau([{titre: "Contrôle"}, {titre: "Résultat"}, {titre: "Obtenu"}], r.cas, {limite: 500, ligne: c => h("tr", null, h("td", null, c.nom), h("td", {class: c.ok ? "pos" : "neg"}, c.ok ? "✓" : "✗"), h("td", {class: "petit"}, c.ok ? "" : JSON.stringify(c.obtenu) + " (attendu " + JSON.stringify(c.attendu) + ")"))}));
  corps.appendChild(h("p", {class: "note"}, h("a", {href: location.pathname}, "Revenir à l'application")));
}
