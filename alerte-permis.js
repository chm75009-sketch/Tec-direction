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
      qui[sansAccent(nom) || "salarie"] = { nom: nom, sorti: !!net(s.sor) };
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
    st.textContent =
      "#alerte-permis{margin:12px 0 16px;padding:14px 16px;border-radius:14px;background:#b3261e;color:#fff;" +
      "box-shadow:0 2px 10px rgba(179,38,30,.25);font:400 15px/1.45 system-ui}" +
      "#alerte-permis .ap-t{display:block;margin:0 0 8px;font:800 16px/1.3 system-ui;letter-spacing:.02em;text-transform:uppercase}" +
      "#alerte-permis .ap-l{display:block;margin:8px 0 0;padding:10px 12px;border-radius:10px;background:rgba(255,255,255,.14);" +
      "color:#fff;text-decoration:none}" +
      "#alerte-permis .ap-l b{display:block;font:700 16px/1.3 system-ui}" +
      "#alerte-permis .ap-l span{display:block;margin-top:2px}" +
      "#alerte-permis .ap-l u{display:inline-block;margin-top:6px;font-weight:700}" +
      "#alerte-permis .ap-n{margin:10px 0 0;font-size:13.5px;opacity:.92}";
    document.head.appendChild(st);
  }

  function rendre() {
    var ancien = document.getElementById("alerte-permis");
    var U = urgences();
    if (!U.length) { if (ancien) ancien.remove(); return; }
    style();
    var h = '<span class="ap-t">Urgent : permis suspendu ou retiré</span>' +
      U.map(function (u) {
        var dit = u.rangee ? "le déclare dans sa fiche" : "le déclare dans sa fiche reçue, pas encore rangée";
        var dates = (u.depuis ? "depuis le " + enFrancais(u.depuis) : "") +
          (u.fin ? (u.depuis ? ", " : "") + "jusqu'au " + enFrancais(u.fin) : "");
        return '<a class="ap-l" href="' + ech(u.lien) + '"' + (u.id ? ' data-ranger="' + ech(u.id) + '"' : "") + "><b>" + ech(u.nom) + "</b><span>" + ech(dit) +
          (dates ? " (" + ech(dates) + ")" : "") + ". À vérifier avant toute conduite.</span>" +
          "<u>Ouvrir sa fiche</u></a>";
      }).join("") +
      '<p class="ap-n">L\'alerte s\'efface quand la réponse est corrigée dans sa fiche, après vérification.</p>';
    var el = ancien || document.createElement("div");
    el.id = "alerte-permis";
    el.setAttribute("role", "alert");
    el.innerHTML = h;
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
