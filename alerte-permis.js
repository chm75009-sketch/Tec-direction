/* L'ALERTE DU PERMIS SUSPENDU OU RETIRÉ (6 décembre 2026).

   Demande : un salarié qui déclare, dans sa fiche, un permis suspendu ou
   retiré doit paraître dans les alertes, « en urgence absolue ». Jusqu'ici,
   sa réponse ne se voyait qu'en rouge à l'intérieur de la fiche reçue, et
   nulle part tant qu'elle n'était pas rangée.

   Deux sources :
   - les fiches rangées (« flotte-conducteurs »), réponse « oui » à la
     question du permis suspendu, d'un salarié toujours présent, et dont la
     fin de suspension, si elle est donnée, n'est pas passée ;
   - les fiches reçues et pas encore rangées (« fiches-urgences », tenue par
     fiches-recues.js, qui les ouvre).

   Le cadre rouge se pose en tête de la page, avant tout le reste. Il ne
   tranche rien : il dit ce que le salarié a déclaré et mène à sa fiche.
   L'alerte s'efface quand la réponse est corrigée dans sa fiche, ou quand la
   fiche en attente est supprimée.

   Le chef de parc sans accès aux conducteurs ne la voit pas : elle porte le
   nom du salarié et une donnée de son permis (même règle que
   fiches-recues.js). */
(function () {
  "use strict";
  var ls = window.localStorage;
  if (!ls) return;
  try {
    var role = (window.sessionStorage && window.sessionStorage.getItem("seance-role")) || ls.getItem("seance-role");
    if (role === "parc" && ls.getItem("parc-conducteurs-visibles") !== "oui") return;
  } catch (e) {}

  var MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  function lire(k, d) { try { var v = JSON.parse(ls.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function net(s) { return String(s == null ? "" : s).trim(); }
  function ech(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function sansAccent(s) {
    try {
      return net(s).normalize("NFD").replace(/[̀-ͯ]/g, "")
        .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    } catch (e) { return net(s).toLowerCase(); }
  }
  function enFrancais(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(net(iso));
    if (!m) return "";
    var j = parseInt(m[3], 10);
    return (j === 1 ? "1er" : j) + " " + MOIS[parseInt(m[2], 10) - 1] + " " + m[1];
  }
  function aujourdhui() {
    var d = new Date();
    return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
  }

  function urgences() {
    var auj = aujourdhui(), U = [], vus = {};
    var R = (lire("registre-personnel", {}) || {}).salaries || [], qui = {};
    R.forEach(function (s) {
      var nom = (net(s.nom) + " " + net(s.pre)).trim();
      qui[sansAccent(nom) || "salarie"] = { nom: nom, sorti: !!net(s.sor) || !!net(s.sorAn) };
    });
    var T = lire("flotte-conducteurs", {}) || {};
    Object.keys(T).forEach(function (sid) {
      var f = T[sid] || {};
      if (f.suspendu !== "oui") return;
      if (net(f.retraitFin) && f.retraitFin < auj) return;
      var s = qui[sid];
      if (s && s.sorti) return;
      var nom = s ? s.nom : sid.replace(/-/g, " ").toUpperCase();
      vus[sansAccent(nom)] = 1;
      U.push({ nom: nom, fin: f.retraitFin, depuis: f.retraitLe, rangee: true,
        lien: "salaries.html?s=" + encodeURIComponent(sid) + "&v=fiche" });
    });
    (lire("fiches-urgences", []) || []).forEach(function (u) {
      if (!u || !u.nom) return;
      if (net(u.retraitFin) && u.retraitFin < auj) return;
      if (vus[sansAccent(u.nom)]) return;
      vus[sansAccent(u.nom)] = 1;
      U.push({ nom: u.nom, fin: u.retraitFin, depuis: u.retraitLe, rangee: false,
        lien: "salaries.html?ranger=" + encodeURIComponent(u.id), id: u.id });
    });
    return U;
  }

  function style() {
    if (document.getElementById("alerte-permis-style")) return;
    var st = document.createElement("style");
    st.id = "alerte-permis-style";
    /* UNE LIGNE, PAS UN PANNEAU (6 décembre 2026) : « tu n'es pas obligé de
       le faire en très très gros ». Le premier nom, le nombre des autres ; on
       la touche pour voir le détail. */
    st.textContent =
      "#alerte-permis{margin:10px 0 12px;border-radius:12px;background:#b3261e;color:#fff;font:400 14.5px/1.4 system-ui}" +
      "#alerte-permis>summary{list-style:none;display:flex;align-items:center;gap:8px;padding:10px 14px;cursor:pointer;" +
      "min-height:0;margin:0;color:#fff;font:700 15px/1.3 system-ui}" +
      "#alerte-permis>summary::-webkit-details-marker{display:none}" +
      "#alerte-permis>summary::marker{content:''}" +
      "#alerte-permis>summary::before{content:none;display:none}" +
      "#alerte-permis>summary .ap-q{flex:1;min-width:0}" +
      "#alerte-permis>summary::after{content:'';flex:none;width:8px;height:8px;border-right:2px solid #fff;border-bottom:2px solid #fff;" +
      "transform:rotate(45deg);margin:0 2px 3px 0}" +
      "#alerte-permis[open]>summary::after{transform:rotate(-135deg);margin:3px 2px 0 0}" +
      "#alerte-permis .ap-c{padding:0 10px 10px}" +
      "#alerte-permis .ap-l{display:block;margin:6px 0 0;padding:9px 11px;border-radius:9px;background:rgba(255,255,255,.14);" +
      "color:#fff;text-decoration:none}" +
      "#alerte-permis .ap-l b{display:block;font:700 15px/1.3 system-ui}" +
      "#alerte-permis .ap-l span{display:block;margin-top:2px}" +
      "#alerte-permis .ap-l u{display:inline-block;margin-top:4px;font-weight:700}" +
      "#alerte-permis .ap-n{margin:8px 2px 0;font-size:13px;opacity:.92}";
    document.head.appendChild(st);
  }

  /* L'iPhone ne garde pas la place de la lecture quand un cadre s'ajoute ou
     grandit plus haut dans la page : tout descend d'un coup (relevé le
     6 décembre 2026 sur la page des salariés). On repère ce qui est au milieu
     de l'écran avant le changement, et on le remet au même endroit après.
     En haut de la page, on laisse faire : l'alerte doit se voir. */
  function hauteur(e) {
    if (!e) return 0;
    var cs = window.getComputedStyle(e);
    return e.getBoundingClientRect().height + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0);
  }
  function sansSaut(faire) {
    var y = window.scrollY || 0, e0 = document.getElementById("alerte-permis");
    var h0 = hauteur(e0);
    faire();
    if (y <= 0) return;
    var e1 = document.getElementById("alerte-permis");
    var h1 = hauteur(e1);
    var haut = e1 ? e1.getBoundingClientRect().top : (e0 ? -1 : 0);
    /* L'alerte est en haut de la page : si on lit plus bas, on garde sa place. */
    if (h1 !== h0 && haut < window.innerHeight / 2) window.scrollBy(0, h1 - h0);
  }

  function rendre() { sansSaut(rendreIci); }
  function rendreIci() {
    var ancien = document.getElementById("alerte-permis");
    var U = urgences();
    if (!U.length) { if (ancien) ancien.remove(); return; }
    style();
    var autres = U.length - 1;
    var h = '<summary><span class="ap-q">Alerte permis suspendu : ' + ech(U[0].nom) +
      (autres ? " et " + autres + (autres > 1 ? " autres" : " autre") : "") + "</span></summary>" +
      '<div class="ap-c">' + U.map(function (u) {
        var dit = u.rangee ? "le déclare dans sa fiche" : "le déclare dans sa fiche reçue, pas encore rangée";
        var dates = (u.depuis ? "depuis le " + enFrancais(u.depuis) : "") +
          (u.fin ? (u.depuis ? ", " : "") + "jusqu'au " + enFrancais(u.fin) : "");
        return '<a class="ap-l" href="' + ech(u.lien) + '"' + (u.id ? ' data-ranger="' + ech(u.id) + '"' : "") + "><b>" + ech(u.nom) + "</b><span>" + ech(dit) +
          (dates ? " (" + ech(dates) + ")" : "") + ". À vérifier avant toute conduite.</span>" +
          "<u>Ouvrir sa fiche</u></a>";
      }).join("") +
      '<p class="ap-n">L\'alerte s\'efface quand la réponse est corrigée dans sa fiche, après vérification.</p></div>';
    if (ancien && ancien.tagName !== "DETAILS") { ancien.remove(); ancien = null; }
    var ouvert = !!(ancien && ancien.open);
    var el = ancien || document.createElement("details");
    el.id = "alerte-permis";
    el.setAttribute("role", "alert");
    el.innerHTML = h;
    el.open = ouvert;
    Array.prototype.forEach.call(el.querySelectorAll("[data-ranger]"), function (l) {
      l.addEventListener("click", function () {
        try { window.sessionStorage.setItem("fiches-ranger-demande", l.getAttribute("data-ranger")); } catch (e) {}
      });
    });
    if (!ancien) {
      var main = document.querySelector("main");
      if (main) main.insertBefore(el, main.firstChild);
      else document.body.insertBefore(el, document.body.firstChild);
    }
  }

  window.AlertePermis = { rendre: rendre, urgences: urgences };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", rendre);
  else rendre();
  /* Une fiche rangée ou corrigée sur un autre appareil arrive par le partage. */
  window.addEventListener("storage", function (e) {
    if (!e.key || e.key === "flotte-conducteurs" || e.key === "fiches-urgences" || e.key === "registre-personnel") rendre();
  });
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") rendre(); });
  window.setInterval(function () { if (document.visibilityState === "visible") rendre(); }, 15000);
})();
