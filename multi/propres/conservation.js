/* LES DURÉES DE CONSERVATION (version multi-clients, 17 décembre 2026). Voir
   conservation.html. */
(function (window, document) {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };

  /* Les durées, telles que validées le 17 décembre 2026. « auto » : ce que
     cet écran sait trouver et effacer aujourd'hui. */
  var DUREES = [
    { quoi: "Registre du personnel", duree: "5 ans après le départ", fond: "Code du travail, art. R. 1221-26 (obligatoire)", auto: true },
    { quoi: "Dossier du salarié : fiche, pièces, contrats, documents", duree: "5 ans après le départ", fond: "Référentiel CNIL : au plus le délai de prescription ; discrimination, 5 ans (art. L. 1134-5)", auto: true },
    { quoi: "Bulletins de paie", duree: "5 ans", fond: "Art. L. 3243-4 (obligatoire)" },
    { quoi: "Heures de travail", duree: "1 an", fond: "Art. D. 3171-16 (obligatoire)" },
    { quoi: "Forfait en jours", duree: "3 ans", fond: "Art. D. 3171-16 (obligatoire)" },
    { quoi: "Données du chronotachygraphe", duree: "1 an après utilisation", fond: "Règlement (UE) n° 165/2014 (obligatoire)" },
    { quoi: "Accidents du travail, contrôles de sécurité", duree: "5 ans", fond: "Art. D. 4711-3 (obligatoire)" },
    { quoi: "Désignation du conducteur (contravention)", duree: "45 jours, puis 12 mois au plus", fond: "Référentiel CNIL (recommandation)" },
    { quoi: "Journal des connexions et des actions", duree: "1 an", fond: "CNIL, 6 mois à 1 an (recommandation) ; effacé seul par le serveur", auto: true },
    { quoi: "Sauvegardes et corbeille du serveur", duree: "31 jours", fond: "Effacées seules par le serveur", auto: true },
  ];
  var ANS = 5;

  function lireJ(k, d) { try { var v = window.localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function dateFr(iso) { var p = String(iso).split("-"); return p.length === 3 ? p[2] + "/" + p[1] + "/" + p[0] : iso; }
  /* Le jour où la durée de cinq ans est atteinte. */
  function echeance(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
    return m ? new Date(Number(m[1]) + ANS, Number(m[2]) - 1, Number(m[3])) : null;
  }

  var box = $("durees");
  DUREES.forEach(function (d) {
    var l = document.createElement("div"); l.className = "duree";
    var b = document.createElement("b"); b.textContent = d.quoi;
    var s = document.createElement("span"); s.textContent = d.duree;
    var f = document.createElement("small"); f.textContent = d.fond + (d.auto ? "" : " · à effacer à la main pour l'instant");
    l.appendChild(b); l.appendChild(s); l.appendChild(f); box.appendChild(l);
  });

  var DUS = [];
  function calculer() {
    var R = lireJ("registre-personnel", {}) || {}, F = lireJ("flotte-conducteurs", {}) || {};
    var auj = new Date();
    DUS = (R.salaries || []).filter(function (s) {
      var e = echeance(s && s.sor);
      return e && e <= auj;
    });
    var d = $("dus"); d.innerHTML = "";
    if (!DUS.length) { d.innerHTML = '<p class="dit">Rien n\'a dépassé sa durée de conservation.</p>'; $("effacer").hidden = true; return Promise.resolve(); }
    return Promise.all(DUS.map(function (s) {
      return (window.Documents ? window.Documents.liste("salarie-" + s.id) : Promise.resolve([])).catch(function () { return []; });
    })).then(function (L) {
      DUS.forEach(function (s, i) {
        s._docs = L[i] || [];
        var l = document.createElement("div"); l.className = "sal";
        var b = document.createElement("b"); b.textContent = [s.nom, s.pre].filter(Boolean).join(" ") || "Salarié sans nom";
        var t = document.createElement("span");
        t.textContent = "Parti le " + dateFr(s.sor) + " · " + s._docs.length + " document(s)" + (F[s.id] ? " · fiche" : "");
        l.appendChild(b); l.appendChild(t); d.appendChild(l);
      });
      $("effacer").hidden = false;
      $("effacer").textContent = "Effacer définitivement (" + DUS.length + " salarié" + (DUS.length > 1 ? "s" : "") + ")";
    });
  }

  $("effacer").addEventListener("click", function () {
    if (!DUS.length) return;
    if (!window.confirm("Effacer le registre, la fiche et les documents de " + DUS.length + " salarié(s) parti(s) depuis plus de cinq ans ? Après trente et un jours, rien ne pourra plus être retrouvé.")) return;
    var b = this; b.disabled = true;
    var ids = {}; DUS.forEach(function (s) { ids[s.id] = 1; });
    var nDocs = 0;
    DUS.reduce(function (p, s) {
      return p.then(function () {
        return s._docs.reduce(function (q, doc) {
          return q.then(function () { return window.Documents.supprimer(doc.id).then(function () { nDocs++; }); });
        }, Promise.resolve());
      });
    }, Promise.resolve()).then(function () {
      var F = lireJ("flotte-conducteurs", {}) || {}, changeF = false;
      Object.keys(ids).forEach(function (id) { if (F[id]) { delete F[id]; changeF = true; } });
      if (changeF) window.localStorage.setItem("flotte-conducteurs", JSON.stringify(F));
      var R = lireJ("registre-personnel", {}) || {};
      R.salaries = (R.salaries || []).filter(function (s) { return !ids[s.id]; });
      window.localStorage.setItem("registre-personnel", JSON.stringify(R));
      if (window.JournalEquipe) window.JournalEquipe("conservation", DUS.length + " salaries " + nDocs + " documents");
      return window.Synchro ? window.Synchro.maintenant() : null;
    }).then(function () {
      var d = $("dit"); d.hidden = false; d.className = "dit";
      d.textContent = DUS.length + " salarié(s) effacé(s), avec " + nDocs + " document(s). La corbeille et les sauvegardes du serveur s'en défont d'elles-mêmes dans trente et un jours au plus.";
      b.disabled = false;
      return calculer();
    }).catch(function (e) {
      b.disabled = false;
      var d = $("dit"); d.hidden = false; d.className = "dit mal"; d.textContent = "Effacement interrompu : " + ((e && e.message) || "erreur") + ".";
    });
  });

  calculer();
})(window, document);
