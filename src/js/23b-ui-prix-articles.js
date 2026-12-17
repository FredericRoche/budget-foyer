/* ================= Écran « Prix des articles » (17/12/2026) =================
   Calculs dans 12c-prix-articles.js. Une recherche (« lait ») donne les articles qui y répondent, avec leur dernier
   prix, et la liste de leurs achats ; « Contenance… » sur un article donne son prix au litre ou au kilo. */

declarerEcran("prix", {titre: "Prix des articles", rendre(c, etat){
  const tous = achatsArticles();
  const nbTickets = new Set(tous.map(a => a.j.id)).size;
  const magasins = [...new Set(tous.map(a => a.magasin).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
  if (etat.magasin && !magasins.includes(etat.magasin)) etat.magasin = "";
  // Rayon (17/12/2026) : Alimentation d'office, pour écarter papeterie, taxi et autres reçus
  const rayons = [...new Set(tous.map(a => a.categorie).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
  if (etat.rayon === undefined) etat.rayon = rayons.includes("Alimentation") ? "Alimentation" : "";
  const achats = filtrerAchats(tous, etat.recherche, etat.magasin, etat.rayon);
  const articles = articlesDesAchats(achats);
  if (etat.cle && !articles.some(x => x.cle === etat.cle)) etat.cle = "";
  const detail = etat.cle ? achats.filter(a => a.cle === etat.cle) : achats;

  const recherche = h("input", {type: "search", placeholder: "Rechercher un article : lait, beurre…", value: etat.recherche || "", style: {width: "16rem"}});
  let t = 0; recherche.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { etat.recherche = recherche.value; etat.cle = ""; rafraichirEcran(); const r = document.querySelector("#contenu input[type=search]"); if (r){ r.focus(); r.setSelectionRange(r.value.length, r.value.length); } }, 250); });
  const choixRayon = selection([["", "Tous les rayons"], ...rayons.map(r => [r, r]), ["-", "Non classés"]], etat.rayon || "", {onchange: e => { etat.rayon = e.target.value; etat.cle = ""; rafraichirEcran(); }});
  const choixMagasin = selection([["", "Tous les magasins"], ...magasins.map(m => [m, m])], etat.magasin || "", {onchange: e => { etat.magasin = e.target.value; etat.cle = ""; rafraichirEcran(); }});
  c.appendChild(entete("Prix des articles", tous.length + " achat(s) d'articles lus sur " + nbTickets + " ticket(s) de caisse" + (achats.length !== tous.length ? " · " + achats.length + " retenu(s) par les filtres" : ""), [recherche, choixRayon, choixMagasin,
    h("button", {class: "discret", onclick: () => exporterAchatsArticles(detail)}, "Exporter en Excel")]));

  if (!tous.length){
    c.appendChild(h("p", {class: "note"}, "Aucun ticket de caisse dont les articles soient lisibles. Les articles viennent des tickets photographiés ou déposés, et de ceux qui ont été ventilés."));
    return;
  }
  c.appendChild(h("p", {class: "note"}, "Un article = un libellé de caisse, tel qu'il est imprimé (le même produit peut avoir un libellé différent d'un magasin à l'autre). « Produit… » rattache un libellé à un produit nommé (« Lait demi-écrémé ») pour comparer les magasins, et donne sa contenance. ",
    "Le prix au litre ou au kilo vient du poids imprimé sur la ligne, ou de cette contenance. ",
    "Les achats marqués « lu » viennent du texte du ticket, non vérifié : en cas de doute, ouvrez le ticket."));

  const unite = a => a.prixUnitaire ? textePrixUnitaire(a) : "";
  const contenances = LIVRE.parametres.contenancesArticles || {};
  const texteContenance = cle => { const x = contenances[cle]; return x ? String(x.valeur).replace(".", ",") + " " + (x.unite === "u" ? "u." : x.unite) : ""; };
  const lignePrix = a => [euros(a.montant), a.quantite > 1 ? h("span", {class: "libbanque"}, a.quantite + " × " + euros(a.montant / a.quantite)) : null, a.poids ? h("span", {class: "libbanque"}, String(a.poids).replace(".", ",") + " kg") : null];
  c.appendChild(h("h2", null, "Articles" + (etat.recherche || etat.magasin ? " trouvés" : "") + " (" + articles.length + ")"));
  c.appendChild(tableau([
    {titre: "Article", cle: x => x.libelle}, {titre: "Achats", num: true, cle: x => x.n}, {titre: "Dernier achat", cle: x => x.dernier.date},
    {titre: "Dernier prix", num: true, cle: x => x.dernier.montant}, {titre: "Prix à l'unité", num: true, cle: x => x.dernier.prixUnitaire || 0},
    {titre: "Prix précédent", num: true}, {titre: "Écart", num: true, cle: x => ecartPrix(x) ?? -99}, {titre: "Produit, contenance"}],
    articles, {classe: "serre", limite: 300, vide: "Aucun article ne répond à la recherche.", ligne: x => {
      const e = ecartPrix(x), d = x.dernier, p = x.precedent;
      return h("tr", {class: etat.cle === x.cle ? "choisie" : "", style: {cursor: "pointer"}, title: "Voir les achats de cet article", onclick: () => { etat.cle = etat.cle === x.cle ? "" : x.cle; rafraichirEcran(); }},
        h("td", null, x.libelle, x.dernier.produit ? h("span", {class: "libbanque"}, x.dernier.produit) : null, x.magasins.size > 1 ? h("span", {class: "libbanque"}, x.magasins.size + " magasins") : null),
        h("td", {class: "num"}, String(x.n)),
        h("td", null, dateFr(d.date), h("span", {class: "libbanque"}, d.magasin || "—")),
        h("td", {class: "num"}, lignePrix(d)),
        h("td", {class: "num"}, unite(d)),
        h("td", {class: "num discret"}, p ? [p.prixUnitaire && d.prixUnitaire ? unite(p) : euros(p.montant), h("span", {class: "libbanque"}, dateFr(p.date))] : "—"),
        h("td", {class: "num" + (e > 0.005 ? " neg" : "")}, e === null ? "" : (e > 0 ? "+" : "") + nombre(e * 100, 0) + " %"),
        h("td", null, texteContenance(x.cle), " ", h("button", {class: "mini discret", onclick: ev => { ev.stopPropagation(); dialogueContenance(x.cle, x.libelle); }}, "Produit…")));
    }}));

  // Comparaison entre magasins : produits nommés, ou libellés achetés dans plusieurs magasins
  const comp = comparaisonMagasins(detail);
  if (comp.length){
    c.appendChild(h("h2", null, "Comparaison entre magasins (" + comp.length + ")"));
    c.appendChild(h("p", {class: "note"}, "Par produit : prix " + "au litre, au kilo ou à l'unité quand tous ses achats en ont un, sinon prix de la ligne ; le magasin le moins cher au dernier achat en tête."));
    const pu = (v, u) => euros(v) + (u ? " / " + (u === "u" ? "unité" : u) : "");
    for (const g of comp.slice(0, 40)){
      c.appendChild(h("h3", null, g.produit, h("span", {class: "libbanque"}, " " + g.n + " achat(s)" + (g.unite ? "" : " · prix de la ligne"))));
      c.appendChild(tableau([{titre: "Magasin"}, {titre: "Achats", num: true}, {titre: "Dernier prix", num: true}, {titre: "Moyenne", num: true}, {titre: "Plus bas", num: true}, {titre: "Plus haut", num: true}],
        g.lignes, {classe: "serre", ligne: l => h("tr", null, h("td", null, l.magasin || "—"), h("td", {class: "num"}, String(l.n)),
          h("td", {class: "num"}, pu(l.dernier, g.unite), h("span", {class: "libbanque"}, dateFr(l.date))), h("td", {class: "num"}, pu(l.moyen, g.unite)),
          h("td", {class: "num"}, pu(l.min, g.unite)), h("td", {class: "num"}, pu(l.max, g.unite)))}));
    }
  }

  if (!etat.cle && !etat.recherche && !etat.magasin) return;
  const titre = etat.cle ? "Achats de « " + (articles.find(x => x.cle === etat.cle)?.libelle || "") + " »" : "Achats trouvés";
  c.appendChild(h("h2", null, titre + " (" + detail.length + ")"));
  c.appendChild(tableau([
    {titre: "Date", cle: a => a.date}, {titre: "Magasin", cle: a => a.magasin}, {titre: "Article", cle: a => a.libelle},
    {titre: "Montant", num: true, cle: a => a.montant}, {titre: "Prix à l'unité", num: true, cle: a => a.unite + String(a.prixUnitaire || 0).padStart(12, "0")}, {titre: ""}],
    detail, {classe: "serre", limite: 400, ligne: a => h("tr", null,
      h("td", null, dateFr(a.date)), h("td", null, a.magasin || "—"),
      h("td", null, a.libelle, a.lu ? h("span", {class: "libbanque", title: "Tiré du texte lu sur le ticket, non vérifié à la ventilation"}, "lu") : null),
      h("td", {class: "num"}, lignePrix(a)), h("td", {class: "num"}, unite(a)),
      h("td", null, h("button", {class: "mini discret", onclick: () => aller("justificatifs", {choisi: a.j.id, listeSeule: false})}, "Ticket")))}));
}});
