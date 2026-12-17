/* ================= Nouvelle version publiée =================
   Constat du 17/12/2026 : après une publication, la page rechargée montrait encore l'ancienne fenêtre. Le service
   worker prend pourtant la page sur le réseau ; c'est la publication elle-même (GitHub Pages) qui met une à deux
   minutes à être servie, et rien ne disait quand recharger. L'application lit donc le numéro de version publié
   (sw.js, jamais mis en cache) au démarrage, toutes les cinq minutes et au retour sur l'onglet ; s'il est plus récent
   que le sien, un bandeau le dit et propose de recharger (le livre est enregistré d'abord s'il a été modifié). */
let VERSION_PUBLIEE = "";
async function verifierVersionPubliee(){
  if (!/^https?:$/.test(location.protocol) || VERSION_APP.startsWith("__")) return;
  try {
    const t = await (await fetch("sw.js?v=" + Date.now(), {cache: "no-store"})).text();
    const v = (t.match(/const VERSION = "([^"]+)"/) || [])[1] || "";
    if (v && v > VERSION_APP && v !== VERSION_PUBLIEE){ VERSION_PUBLIEE = v; afficherNouvelleVersion(); }
  } catch (e) {}   // hors ligne : rien à dire
}
function afficherNouvelleVersion(){
  const ancien = document.getElementById("nouvelle-version"); if (ancien) ancien.remove();
  const quand = VERSION_PUBLIEE.replace(/^(\d{4})-(\d{2})-(\d{2})\.(\d{2})(\d{2})$/, "$3/$2 à $4 h $5");
  const recharger = h("button", {class: "mini primaire", onclick: async () => {
    recharger.disabled = true;
    try { if (typeof LIVRE_MODIFIE !== "undefined" && LIVRE_MODIFIE) await enregistrerMaintenant(); } catch (e) {}
    location.reload();
  }}, "Recharger");
  document.body.appendChild(h("div", {id: "nouvelle-version", class: "bandeau calme", role: "status",
    style: {position: "fixed", top: ".6rem", left: "50%", transform: "translateX(-50%)", zIndex: 50, maxWidth: "26rem", boxShadow: "0 2px 10px rgba(0,0,0,.15)"}},
    h("span", null, "Une nouvelle version de l'application est publiée (" + quand + ")."), h("span", null, recharger)));
}
function surveillerVersion(){
  if (/[?&]autotest\b/.test(location.search)) return;
  setTimeout(verifierVersionPubliee, 20000);
  setInterval(verifierVersionPubliee, 5 * 60000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") verifierVersionPubliee(); });
}
