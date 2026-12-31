/* LE RANGEMENT AUTOMATIQUE DES RAPPORTS DE MMS (31 décembre 2026).

   Demande : dès que Maria dépose un rapport, il entre dans l'application, se
   range dans le dossier du salarié concerné, et une sanction est proposée
   selon ses antécédents ; T.E.C répond ensuite au questionnaire.

   Le serveur ne lit pas les rapports, chiffrés : ce script, posé sur chaque
   page de l'application, regarde les dépôts en attente à chaque ouverture
   (toutes les dix secondes au plus), les ouvre avec la clé du dossier et range
   ceux dont le salarié est reconnu sans doute possible (mms-lecture.js). Un
   bandeau en haut de la page dit alors qu'une sanction est proposée, ou
   qu'un rapport attend d'être affecté à la main.

   Rien ne se fait pour le chef de parc, ni sans la clé du dossier. */
(function (window, document) {
  "use strict";
  var page = (location.pathname.split("/").pop() || "index.html").replace(/\.html$/, "");
  if (/^(entrer|fiche-chauffeur|fiche-gerant|depot-mms|generer-acces-parc)$/.test(page)) return;
  var ss = window.sessionStorage, ls = window.localStorage;
  try {
    if ((ss.getItem("seance-role") || ls.getItem("seance-role")) === "parc") return;
    if (!ss.getItem("synchro-cle")) return;
  } catch (e) { return; }
  var VU = "mms-auto-le", VERROU = "mms-auto-verrou";
  function charger(src) {
    return new Promise(function (ok, non) {
      var s = document.createElement("script"); s.src = src;
      s.onload = function () { ok(); }; s.onerror = function () { non(new Error(src)); }; document.head.appendChild(s);
    });
  }
  function lecture() { return window.MmsLecture ? Promise.resolve(window.MmsLecture) : charger("mms-lecture.js").then(function () { return window.MmsLecture; }); }
  function pret() { return window.Synchro && window.Synchro.pret ? Promise.resolve(window.Synchro.pret()).catch(function () {}) : Promise.resolve(); }

  function bandeau(M, attente) {
    if (page === "rapports-mms") return;
    var R = M.lire(M.CLE_R, {}) || {};
    var decider = Object.keys(R).map(function (k) { return R[k]; }).filter(function (x) { return x && x.statut === "a-decider"; });
    var vieux = document.getElementById("mms-bandeau"); if (vieux) vieux.parentNode.removeChild(vieux);
    if (!decider.length && !attente) return;
    var a = document.createElement("a");
    a.id = "mms-bandeau"; a.href = "rapports-mms.html";
    a.style.cssText = "display:block;margin:0;padding:12px 16px;background:#fdf6e3;border-bottom:1px solid #e8c766;color:#6b4e00;font:600 15px/1.4 system-ui;text-decoration:none";
    var t = [];
    if (decider.length === 1) t.push("Rapport d'infractions de MMS : sanction proposée pour " + decider[0].nom + ".");
    else if (decider.length > 1) t.push(decider.length + " rapports d'infractions de MMS : sanctions proposées à valider.");
    if (attente) t.push(attente + " rapport" + (attente > 1 ? "s attendent" : " attend") + " d'être affecté" + (attente > 1 ? "s" : "") + " à un salarié.");
    a.textContent = t.join(" ") + " Décider ›";
    document.body.insertBefore(a, document.body.firstChild);
  }
  function lancer() {
    var h = Date.now(), M;
    try {
      var v = Number(ls.getItem(VERROU)) || 0;
      if (v > h) return lecture().then(function (m) { bandeau(m, 0); });
      if (h - (Number(ls.getItem(VU)) || 0) < 10000 && page !== "rapports-mms") return lecture().then(function (m) { bandeau(m, Number(ls.getItem("mms-auto-attente")) || 0); });
      ls.setItem(VERROU, String(h + 90000));
    } catch (e) { return; }
    return pret().then(lecture).then(function (m) { M = m; return M.traiterAuto(); }).then(function (r) {
      try { ls.setItem(VU, String(Date.now())); ls.setItem("mms-auto-attente", String(r.attente || 0)); } catch (e) {}
      bandeau(M, r.attente || 0);
      if (r.ranges.length) { try { window.dispatchEvent(new CustomEvent("mms-ranges", { detail: r.ranges })); } catch (e) {} }
    }).catch(function () {}).then(function () { try { ls.removeItem(VERROU); } catch (e) {} });
  }
  window.MmsAuto = { lancer: lancer };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { setTimeout(lancer, 1500); });
  else setTimeout(lancer, 1500);
})(window, document);
