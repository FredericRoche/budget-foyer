/* ================= Réalisé de l'année : produits et charges par catégorie =================
   Demandé le 28/11/2026 pour la clôture de l'année : seul le réalisé compte (le budget 2026 n'est qu'une
   reconstitution), comparé à l'année précédente. Trois masses, chacune par catégorie › sous-catégorie :
   - produits : opérations de nature « Revenu » (hors transferts) ;
   - charges courantes : le reste des opérations du résultat, hors dépenses de projets ;
   - projets : dépenses de projets (même règle que la case « Charges » du tableau de bord), financées par l'épargne.
   « Hors budget » et transferts n'y figurent pas (horsResultat). Par lieu : le lieu de l'opération, sinon la
   répartition de sa ligne dans le budget de l'année, sinon « Autres ». Écran, plus version imprimable avec
   annexe des douze mois. */
function realiseAnnee(an, jusqua){
  const budget = budgetActif(an), regP = reglesProjets();
  const reps = new Map(); for (const l of budget?.lignes || []) if (l.repartition) reps.set(cleLigne(l.categorie, l.sousCategorie), l.repartition);
  const masses = {produits: new Map(), charges: new Map(), projets: new Map()};
  const neuf = cle => Object.assign(cle, {total: 0, lieux: {}, mois: Array(12).fill(0)});
  const ajouter = (m, p, v) => {
    const c = p.categorie || "À préciser", s = p.sousCategorie || "", mo = +p.date.slice(5, 7) - 1;
    let x = m.get(c); if (!x) m.set(c, x = neuf({categorie: c, sous: new Map()}));
    let y = x.sous.get(s); if (!y) x.sous.set(s, y = neuf({sousCategorie: s}));
    const pl = p.lieu && p.lieu !== "Autres" ? p.lieu : null;
    const parts = pl ? {[pl]: 1} : (reps.get(cleLigne(c, s)) || {Autres: 1});
    for (const z of [x, y]){
      z.total += v; z.mois[mo] += v;
      for (const [l, q] of Object.entries(parts)) if (q) z.lieux[l] = (z.lieux[l] || 0) + v * q;
    }
  };
  for (const p of partsPeriode(an + "-01-01", an + "-" + (jusqua || "12-31"), q => !horsResultat(q))){
    if (p.nature === "Revenu") ajouter(masses.produits, p, p.montant);
    else if (estDepenseProjet(p, regP)) ajouter(masses.projets, p, -p.montant);
    else ajouter(masses.charges, p, -p.montant);
  }
  const liste = m => [...m.values()].filter(x => Math.abs(x.total) > 0.005)
    .map(x => Object.assign(x, {sous: [...x.sous.values()].filter(y => Math.abs(y.total) > 0.005).sort((a, b) => b.total - a.total)})).sort((a, b) => b.total - a.total);
  const r = {an, produits: liste(masses.produits), charges: liste(masses.charges), projets: liste(masses.projets)};
  for (const k of ["produits", "charges", "projets"]) r["total" + k[0].toUpperCase() + k.slice(1)] = somme(r[k], x => x.total);
  r.resultatCourant = r.totalProduits - r.totalCharges;
  r.solde = r.resultatCourant - r.totalProjets;
  r.derniere = vivants("operations").reduce((d, o) => o.date > d && o.date <= an + "-12-31" ? o.date : d, "");
  return r;
}
/* L'année et sa comparaison. Une année en cours (dernière opération avant le 31/12) se compare par défaut à la
   même période de l'année précédente : comparer onze mois à douze faisait paraître toutes les baisses plus fortes
   (constaté le 28/11/2026 : restaurants à −30 % pour environ −23 % à période égale). « egale » à false : année entière. */
function comparaisonRealise(an, egale){
  const prec = String(+an - 1), r0 = realiseAnnee(an);
  const borne = egale !== false && r0.derniere && r0.derniere < an + "-12-31" ? r0.derniere.slice(5) : "";
  const p = realiseAnnee(prec, borne || undefined);
  return {an, prec, borne, p, r: completerAvecPrecedent(r0, p),
    libelle: borne ? prec + " à période égale (1er janvier – " + borne.slice(3) + "/" + borne.slice(0, 2) + ")" : prec + " entière",
    colonne: borne ? prec + " au " + borne.slice(3) + "/" + borne.slice(0, 2) : prec};
}
/* Lignes du mois par mois : une catégorie, et ses sous-catégories si elle est dépliée */
function lignesMois(r, ouverte){
  const l = [];
  for (const x of r.charges){
    const ss = x.sous.filter(y => y.mois.some(v => Math.abs(v) > 0.005)); // sans les postes de la seule année précédente
    const det = ss.length > 1 || !!(ss[0] && ss[0].sousCategorie);
    l.push({x, sous: false, det});
    if (det && ouverte(x.categorie)) for (const y of ss) l.push({x: y, sous: true});
  }
  return l;
}
/* Catégories et sous-catégories qui n'existent que l'année précédente (une taxe disparue, un poste abandonné) :
   ajoutées à zéro, pour que la comparaison les montre (constaté le 28/11/2026 : taxe d'habitation 2025 absente). */
function completerAvecPrecedent(r, p){
  const zero = o => Object.assign(o, {total: 0, lieux: {}, mois: Array(12).fill(0)});
  for (const masse of ["produits", "charges", "projets"]){
    for (const xp of p[masse]){
      let x = r[masse].find(y => y.categorie === xp.categorie);
      if (!x) r[masse].push(x = zero({categorie: xp.categorie, sous: []}));
      for (const yp of xp.sous) if (!x.sous.some(y => y.sousCategorie === yp.sousCategorie)) x.sous.push(zero({sousCategorie: yp.sousCategorie}));
    }
  }
  return r;
}
/* Montant de l'année précédente pour la même catégorie (et sous-catégorie) */
function montantPrecedent(prec, masse, cat, sous){
  const x = prec[masse].find(y => y.categorie === cat); if (!x) return 0;
  if (sous === undefined) return x.total;
  return x.sous.find(y => y.sousCategorie === sous)?.total || 0;
}
const variation = (n, p) => Math.abs(p) < 0.5 ? (Math.abs(n) < 0.5 ? "" : "nouveau") : Math.round((n - p) / Math.abs(p) * 100) + " %";

declarerEcran("realise", {titre: "Réalisé de l'année", rendre(c, etat){
  const an = etat.an || aujourdhui().slice(0, 4);
  const cmp = comparaisonRealise(an, etat.egale), {prec, p, r} = cmp, lieux = LIVRE.parametres.lieux;
  etat.ouverts = etat.ouverts || new Set();
  etat.ouvertsMois = etat.ouvertsMois || new Set();
  const choixComparaison = cmp.borne || etat.egale === false
    ? selection([["egale", prec + " à période égale"], ["entiere", prec + " entière"]], etat.egale === false ? "entiere" : "egale",
        {title: "Comparer à la même période de l'année précédente, ou à l'année entière", onchange: e => { etat.egale = e.target.value !== "entiere"; rafraichirEcran(); }})
    : null;
  c.appendChild(entete("Réalisé de l'année", "Produits et charges " + an + " par catégorie, comparés à " + cmp.libelle
    + (r.derniere ? " · opérations jusqu'au " + dateFr(r.derniere) : " · aucune opération"),
    [selection(anneesDisponibles(), an, {onchange: e => { etat.an = e.target.value; rafraichirEcran(); }}), choixComparaison,
     h("button", {class: "discret", onclick: () => imprimerRealise(an, etat.egale)}, "Version imprimable")]));
  const ind = h("div", {class: "indicateurs"});
  const carte = (lib, v, vp, signe) => h("div", {class: "indicateur"}, h("div", {class: "lib"}, lib),
    h("div", {class: "val" + (signe && v < 0 ? " neg" : "")}, signe ? eurosSigne(Math.round(v)) : euros(v, 0)),
    h("div", {class: "det"}, cmp.colonne + " : " + (signe ? eurosSigne(Math.round(vp)) : euros(vp, 0))));
  ind.append(carte("Produits " + an, r.totalProduits, p.totalProduits), carte("Charges courantes " + an, r.totalCharges, p.totalCharges),
    carte("Résultat courant", r.resultatCourant, p.resultatCourant, true), carte("Projets (sur l'épargne)", r.totalProjets, p.totalProjets));
  c.appendChild(ind);

  // Une table par masse ; un clic sur une catégorie déplie ses sous-catégories
  const table = (titre, masse, avecLieux, note) => {
    const tb = h("tbody");
    for (const x of r[masse]){
      const cle = masse + "|" + x.categorie, ouvert = etat.ouverts.has(cle), vp = montantPrecedent(p, masse, x.categorie);
      const cellules = (y, vp2) => [h("td", {class: "num"}, euros(y.total, 0)), h("td", {class: "num discret"}, Math.abs(vp2) < 0.5 ? "—" : euros(vp2, 0)),
        h("td", {class: "num discret"}, variation(y.total, vp2)),
        masse !== "produits" ? h("td", {class: "num discret"}, Math.round(y.total / ((masse === "charges" ? r.totalCharges : r.totalProjets) || 1) * 100) + " %") : null,
        ...(avecLieux ? lieux.map(l => h("td", {class: "num"}, Math.abs(y.lieux[l] || 0) < 0.5 ? "" : euros(y.lieux[l], 0))) : [])];
      tb.appendChild(h("tr", {class: "cliquable" + (ouvert ? " choisi" : ""), onclick: () => { ouvert ? etat.ouverts.delete(cle) : etat.ouverts.add(cle); rafraichirEcran(); }},
        h("td", null, (ouvert ? "▾ " : "▸ ") + x.categorie), ...cellules(x, vp)));
      if (ouvert) for (const y of x.sous) tb.appendChild(h("tr", {class: "sous"},
        h("td", {style: {paddingLeft: "1.6rem"}}, y.sousCategorie || "(sans sous-catégorie)"), ...cellules(y, montantPrecedent(p, masse, x.categorie, y.sousCategorie))));
    }
    const tot = r["total" + masse[0].toUpperCase() + masse.slice(1)], totp = p["total" + masse[0].toUpperCase() + masse.slice(1)];
    tb.appendChild(h("tr", {class: "total"}, h("td", null, "Total"), h("td", {class: "num"}, euros(tot, 0)), h("td", {class: "num"}, euros(totp, 0)), h("td", {class: "num"}, variation(tot, totp)),
      masse !== "produits" ? h("td") : null,
      ...(avecLieux ? lieux.map(l => h("td", {class: "num"}, euros(somme(r[masse], x => x.lieux[l] || 0), 0))) : [])));
    return h("section", {class: "carte"}, h("h2", null, titre),
      r[masse].length ? h("div", {class: "tableau"}, h("table", {class: "serre"}, h("thead", null, h("tr", null, h("th", null, "Catégorie"), h("th", {class: "num"}, an), h("th", {class: "num"}, cmp.colonne),
        h("th", {class: "num"}, "Variation"), masse !== "produits" ? h("th", {class: "num"}, "Part") : null, ...(avecLieux ? lieux.map(l => h("th", {class: "num"}, l)) : []))), tb))
        : h("p", {class: "discret"}, "Rien en " + an + "."),
      note ? h("p", {class: "note"}, note) : null);
  };
  c.appendChild(table("Produits", "produits", false, "Opérations classées « Revenu », hors transferts entre comptes et virements depuis l'épargne. Cliquez sur une catégorie pour voir ses sous-catégories."));
  c.appendChild(table("Charges courantes", "charges", true, "Lieu : celui de l'opération, sinon la répartition de sa ligne de budget, sinon « Autres ». Les remboursements (santé, avoirs) viennent en déduction."));
  if (r.projets.length || p.projets.length) c.appendChild(table("Projets, financés par l'épargne", "projets", true, "Hors marche courante : dépenses des projets suivis dans l'écran Projets."));
  c.appendChild(h("section", {class: "carte"}, h("h2", null, "Résultat"), h("div", {class: "tableau"}, h("table", {class: "serre"},
    h("thead", null, h("tr", null, h("th"), h("th", {class: "num"}, an), h("th", {class: "num"}, cmp.colonne))),
    h("tbody", null, [["Produits", r.totalProduits, p.totalProduits], ["Charges courantes", -r.totalCharges, -p.totalCharges], ["Résultat courant", r.resultatCourant, p.resultatCourant, true],
      ["Projets, financés par l'épargne", -r.totalProjets, -p.totalProjets], ["Solde de l'année", r.solde, p.solde, true]]
      .map(([l, v, vp, t]) => h("tr", {class: t ? "total" : ""}, h("td", null, l), h("td", {class: "num" + (v < 0 ? " neg" : "")}, eurosSigne(Math.round(v))), h("td", {class: "num discret"}, eurosSigne(Math.round(vp))))))))));
  // Mois par mois (charges courantes), replié par défaut
  const totMois = Array.from({length: 12}, (_, i) => somme(r.charges, x => x.mois[i]));
  c.appendChild(h("section", {class: "carte"}, h("h2", null, "Charges courantes mois par mois ",
      h("button", {class: "mini discret", onclick: () => { etat.mois = !etat.mois; rafraichirEcran(); }}, etat.mois ? "Replier" : "Déplier")),
    etat.mois ? h("div", {class: "tableau"}, h("table", {class: "serre"}, h("thead", null, h("tr", null, h("th", null, "Catégorie"), MOIS_COURT.map(m => h("th", {class: "num"}, m)), h("th", {class: "num"}, "Total"))),
      h("tbody", null, lignesMois(r, cat => etat.ouvertsMois.has(cat)).map(({x, sous, det}) => {
          const ouvert = !sous && etat.ouvertsMois.has(x.categorie);
          const attrs = sous ? {class: "sous"} : det ? {class: "cliquable" + (ouvert ? " choisi" : ""), title: "Voir les sous-catégories mois par mois",
            onclick: () => { ouvert ? etat.ouvertsMois.delete(x.categorie) : etat.ouvertsMois.add(x.categorie); rafraichirEcran(); }} : null;
          return h("tr", attrs, h("td", sous ? {style: {paddingLeft: "1.6rem"}} : null, sous ? (x.sousCategorie || "(sans sous-catégorie)") : (det ? (ouvert ? "▾ " : "▸ ") : "") + x.categorie),
            x.mois.map(v => h("td", {class: "num" + (sous ? " discret" : "")}, Math.abs(v) < 0.5 ? "" : euros(v, 0))), h("td", {class: "num" + (sous ? "" : " fort")}, euros(x.total, 0)));
        }),
        h("tr", {class: "total"}, h("td", null, "Total"), totMois.map(v => h("td", {class: "num"}, euros(v, 0))), h("td", {class: "num"}, euros(somme(totMois), 0))))))
      : h("p", {class: "discret"}, "Douze colonnes, une ligne par catégorie : dépliez pour les voir."),
    etat.mois ? h("p", {class: "note"}, "Cliquez sur une catégorie pour voir ses sous-catégories mois par mois (les restaurants dans Alimentation, par exemple).") : null));
}});

function imprimerRealise(an, egale){
  const cmp = comparaisonRealise(an, egale), {p, r} = cmp, lieux = LIVRE.parametres.lieux, e0 = v => euros(v, 0);
  const z = vider(document.getElementById("impression") || document.body.appendChild(h("div", {id: "impression"})));
  z.appendChild(h("header", {class: "imp-tete"}, h("div", {class: "imp-foyer"}, LIVRE.parametres.nomFoyer || "Budget du foyer"), h("h1", null, "Réalisé " + an),
    h("div", {class: "imp-soustitre"}, "Produits et charges par catégorie, comparés à " + cmp.libelle + " · opérations jusqu'au " + (r.derniere ? dateFr(r.derniere) : "—") + " · édité le " + dateFr(aujourdhui()))));
  z.appendChild(h("div", {class: "imp-chiffres"}, [["Produits", e0(r.totalProduits)], ["Charges courantes", e0(r.totalCharges)], ["Résultat courant", eurosSigne(Math.round(r.resultatCourant)), r.resultatCourant < 0],
    ["Projets (épargne)", e0(r.totalProjets)]].map(([l, v, def]) => h("div", {class: def ? "deficit" : ""}, h("div", {class: "lib"}, l), h("div", {class: "val"}, v)))));
  const bloc = (titre, masse, avecLieux) => {
    if (!r[masse].length) return;
    const totK = "total" + masse[0].toUpperCase() + masse.slice(1);
    const cols = y => [h("td", {class: "num"}, e0(y.total)), h("td", {class: "num"}, Math.abs(y.vp) < 0.5 ? "—" : e0(y.vp)), h("td", {class: "num"}, variation(y.total, y.vp)),
      ...(avecLieux ? lieux.map(l => h("td", {class: "num"}, Math.abs(y.lieux[l] || 0) < 0.5 ? "" : e0(y.lieux[l]))) : [])];
    const tb = h("tbody");
    for (const x of r[masse]){
      tb.appendChild(h("tr", {class: "imp-cat"}, h("td", null, x.categorie), ...cols(Object.assign({}, x, {vp: montantPrecedent(p, masse, x.categorie)}))));
      if (x.sous.length > 1 || (x.sous[0] && x.sous[0].sousCategorie)) for (const y of x.sous)
        tb.appendChild(h("tr", {class: "imp-sous"}, h("td", null, y.sousCategorie || "(sans sous-catégorie)"), ...cols(Object.assign({}, y, {vp: montantPrecedent(p, masse, x.categorie, y.sousCategorie)}))));
    }
    tb.appendChild(h("tr", {class: "imp-total"}, h("td", null, "Total"), h("td", {class: "num"}, e0(r[totK])), h("td", {class: "num"}, e0(p[totK])), h("td", {class: "num"}, variation(r[totK], p[totK])),
      ...(avecLieux ? lieux.map(l => h("td", {class: "num"}, e0(somme(r[masse], x => x.lieux[l] || 0)))) : [])));
    z.appendChild(h("h2", null, titre));
    z.appendChild(h("table", {class: "imp-budget"}, h("thead", null, h("tr", null, h("th", null, "Catégorie"), h("th", {class: "num"}, an), h("th", {class: "num"}, cmp.colonne), h("th", {class: "num"}, "Var."),
      ...(avecLieux ? lieux.map(l => h("th", {class: "num"}, l)) : []))), tb));
  };
  bloc("Produits", "produits", false);
  bloc("Charges courantes", "charges", true);
  bloc("Projets, financés par l'épargne", "projets", true);
  z.appendChild(h("h2", null, "Résultat"));
  z.appendChild(h("table", {class: "imp-budget imp-resultat"}, h("thead", null, h("tr", null, h("th"), h("th", {class: "num"}, an), h("th", {class: "num"}, cmp.colonne))),
    h("tbody", null, [["Produits", r.totalProduits, p.totalProduits], ["Charges courantes", -r.totalCharges, -p.totalCharges], ["Résultat courant", r.resultatCourant, p.resultatCourant, true],
      ["Projets, financés par l'épargne", -r.totalProjets, -p.totalProjets], ["Solde de l'année", r.solde, p.solde, true]]
      .map(([l, v, vp, t]) => h("tr", {class: t ? "imp-total" : ""}, h("td", null, l), h("td", {class: "num" + (v < 0 ? " neg" : "")}, eurosSigne(Math.round(v))), h("td", {class: "num"}, eurosSigne(Math.round(vp))))))));
  z.appendChild(h("p", {class: "imp-note"}, "Réalisé : opérations importées des relevés et exports bancaires, à leur date d'achat. Produits : opérations classées « Revenu », hors transferts et virements depuis l'épargne. "
    + "Charges courantes : toutes les autres dépenses du résultat, remboursements déduits, hors projets. Projets : dépenses des projets financés par l'épargne. "
    + "Lieu : celui de l'opération, sinon la répartition de sa ligne de budget, sinon « Autres »."));
  // Annexe : charges courantes mois par mois
  const annexe = h("section", {class: "imp-annexe"}, h("h2", null, "Charges courantes " + an + " mois par mois, par catégorie et sous-catégorie"));
  const tm = h("tbody");
  // Toutes les catégories détaillées en sous-catégories : le PDF garde le mois par mois de chaque poste (demandé le 28/11/2026)
  for (const {x, sous} of lignesMois(r, () => true)) tm.appendChild(h("tr", {class: sous ? "imp-sous" : "imp-cat"}, h("td", null, sous ? (x.sousCategorie || "(sans sous-catégorie)") : x.categorie),
    x.mois.map(v => h("td", {class: "num"}, Math.abs(v) < 0.5 ? "" : e0(v))), h("td", {class: "num fort"}, e0(x.total))));
  const totMois = Array.from({length: 12}, (_, i) => somme(r.charges, x => x.mois[i]));
  tm.appendChild(h("tr", {class: "imp-total"}, h("td", null, "Total"), totMois.map(v => h("td", {class: "num"}, e0(v))), h("td", {class: "num"}, e0(somme(totMois)))));
  annexe.appendChild(h("table", {class: "imp-mois"}, h("thead", null, h("tr", null, h("th", null, "Catégorie"), MOIS_COURT.map(m => h("th", {class: "num"}, m)), h("th", {class: "num"}, "Total"))), tm));
  z.appendChild(annexe);
  lancerImpression(z, an, "Réalisé " + an);
}
