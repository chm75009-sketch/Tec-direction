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
    { quoi: "Bulletins de paie", duree: "5 ans", fond: "Art. L. 3243-4 (obligatoire) · l'application ne les range pas à part : un bulletin déposé suit le dossier du salarié", auto: true },
    { quoi: "Heures de travail", duree: "1 an", fond: "Art. D. 3171-16 (obligatoire) · décompte mois par mois", auto: true },
    { quoi: "Forfait en jours", duree: "3 ans", fond: "Art. D. 3171-16 (obligatoire) · document de contrôle mois par mois", auto: true },
    { quoi: "Données du chronotachygraphe", duree: "1 an après utilisation", fond: "Règlement (UE) n° 165/2014 (obligatoire) · fichiers déposés dans le suivi du tachygraphe", auto: true },
    { quoi: "Accidents du travail, contrôles de sécurité", duree: "5 ans", fond: "Art. D. 4711-3 (obligatoire) · l'application ne les garde pas à part : un document déposé suit le dossier du salarié", auto: true },
    { quoi: "Désignation du conducteur (contravention)", duree: "45 jours, puis 12 mois au plus", fond: "Référentiel CNIL (recommandation) · avis de contravention, 12 mois après la désignation", auto: true },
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

  /* LES AUTRES CATÉGORIES, rangées par date. */
  function plus(d, mois) { var x = new Date(d.getTime()); x.setMonth(x.getMonth() + mois); return x; }
  function finDuMois(ym) {
    var m = /^(\d{4})-(\d{2})$/.exec(String(ym || ""));
    return m ? new Date(Number(m[1]), Number(m[2]), 0, 23, 59) : null;
  }
  function jour(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12) : null;
  }
  var AUTRES = null;
  function autres() {
    var auj = new Date(), A = { heures: [], forfait: [], amendes: [], tachy: [] };
    /* Les heures : « id|AAAA-MM », un an après la fin du mois. */
    var H = lireJ("heures-decompte", {}) || {};
    Object.keys(H).forEach(function (k) {
      var f = finDuMois(k.split("|")[1]);
      if (f && plus(f, 12) <= auj) A.heures.push(k);
    });
    /* Le forfait en jours : gens[id].suivi["AAAA-MM"], trois ans. */
    var FJ = lireJ("forfait-jours", {}) || {};
    Object.keys(FJ.gens || {}).forEach(function (id) {
      var S = (FJ.gens[id] && FJ.gens[id].suivi) || {};
      Object.keys(S).forEach(function (m) {
        var f = finDuMois(m);
        if (f && plus(f, 36) <= auj) A.forfait.push([id, m]);
      });
    });
    /* Les contraventions : douze mois après la désignation (ou l'avis). */
    (lireJ("flotte-contraventions", []) || []).forEach(function (a) {
      var d = jour(a && (a.designeLe || a.le));
      if (d && plus(d, 12) <= auj) A.amendes.push(a.id);
    });
    /* Le tachygraphe : un an après le dépôt du fichier. */
    return (window.Documents ? window.Documents.liste("suivi-tachygraphe") : Promise.resolve([])).catch(function () { return []; }).then(function (L) {
      L.forEach(function (d) { var x = jour(d.date); if (x && plus(x, 12) <= auj) A.tachy.push(d.id); });
      return A;
    });
  }

  var DUS = [];
  function calculer() {
    var R = lireJ("registre-personnel", {}) || {}, F = lireJ("flotte-conducteurs", {}) || {};
    var auj = new Date();
    DUS = (R.salaries || []).filter(function (s) {
      var e = echeance(s && s.sor);
      return e && e <= auj;
    });
    var d = $("dus"); d.innerHTML = "";
    return autres().then(function (A) {
      AUTRES = A;
      return Promise.all(DUS.map(function (s) {
      return (window.Documents ? window.Documents.liste("salarie-" + s.id) : Promise.resolve([])).catch(function () { return []; });
    }));
    }).then(function (L) {
      var A = AUTRES;
      var lignes = [
        [A.heures.length, "mois de décompte des heures de plus d'un an"],
        [A.forfait.length, "mois de forfait en jours de plus de trois ans"],
        [A.tachy.length, "fichier(s) du tachygraphe de plus d'un an"],
        [A.amendes.length, "avis de contravention de plus de douze mois"],
      ].filter(function (x) { return x[0]; });
      var total = DUS.length + lignes.length;
      if (!total) { d.innerHTML = '<p class="dit">Rien n\'a dépassé sa durée de conservation.</p>'; $("effacer").hidden = true; return; }
      lignes.forEach(function (x) {
        var l = document.createElement("div"); l.className = "sal";
        var b = document.createElement("b"); b.textContent = x[0] + " " + x[1];
        l.appendChild(b); d.appendChild(l);
      });
      DUS.forEach(function (s, i) {
        s._docs = L[i] || [];
        var l = document.createElement("div"); l.className = "sal";
        var b = document.createElement("b"); b.textContent = [s.nom, s.pre].filter(Boolean).join(" ") || "Salarié sans nom";
        var t = document.createElement("span");
        t.textContent = "Parti le " + dateFr(s.sor) + " · " + s._docs.length + " document(s)" + (F[s.id] ? " · fiche" : "");
        l.appendChild(b); l.appendChild(t); d.appendChild(l);
      });
      $("effacer").hidden = false;
      $("effacer").textContent = "Effacer définitivement";
    });
  }

  $("effacer").addEventListener("click", function () {
    if (!window.confirm("Effacer tout ce qui est listé ? Après trente et un jours, rien ne pourra plus être retrouvé.")) return;
    var b = this; b.disabled = true;
    var ids = {}; DUS.forEach(function (s) { ids[s.id] = 1; });
    var nDocs = 0;
    var A = AUTRES || { heures: [], forfait: [], amendes: [], tachy: [] };
    var docs = [];
    DUS.forEach(function (s) { s._docs.forEach(function (x) { docs.push(x.id); }); });
    A.tachy.forEach(function (id) { docs.push(id); });
    docs.reduce(function (q, id) {
      return q.then(function () { return window.Documents.supprimer(id).then(function () { nDocs++; }); });
    }, Promise.resolve()).then(function () {
      if (A.heures.length) {
        var H = lireJ("heures-decompte", {}) || {};
        A.heures.forEach(function (k) { delete H[k]; });
        window.localStorage.setItem("heures-decompte", JSON.stringify(H));
      }
      if (A.forfait.length) {
        var FJ = lireJ("forfait-jours", {}) || {};
        A.forfait.forEach(function (x) { if (FJ.gens && FJ.gens[x[0]] && FJ.gens[x[0]].suivi) delete FJ.gens[x[0]].suivi[x[1]]; });
        window.localStorage.setItem("forfait-jours", JSON.stringify(FJ));
      }
      if (A.amendes.length) {
        var ids2 = {}; A.amendes.forEach(function (i) { ids2[i] = 1; });
        window.localStorage.setItem("flotte-contraventions", JSON.stringify((lireJ("flotte-contraventions", []) || []).filter(function (a) { return !ids2[a.id]; })));
      }
      var F = lireJ("flotte-conducteurs", {}) || {}, changeF = false;
      Object.keys(ids).forEach(function (id) { if (F[id]) { delete F[id]; changeF = true; } });
      if (changeF) window.localStorage.setItem("flotte-conducteurs", JSON.stringify(F));
      var R = lireJ("registre-personnel", {}) || {};
      R.salaries = (R.salaries || []).filter(function (s) { return !ids[s.id]; });
      window.localStorage.setItem("registre-personnel", JSON.stringify(R));
      if (window.JournalEquipe) window.JournalEquipe("conservation", DUS.length + " salaries " + nDocs + " documents " + (A.heures.length + A.forfait.length) + " mois " + A.amendes.length + " amendes");
      return window.Synchro ? window.Synchro.maintenant() : null;
    }).then(function () {
      var d = $("dit"); d.hidden = false; d.className = "dit";
      d.textContent = "Effacé : " + DUS.length + " salarié(s), " + nDocs + " document(s), " + (A.heures.length + A.forfait.length) + " mois de temps de travail, " + A.amendes.length + " avis de contravention. La corbeille et les sauvegardes du serveur s'en défont d'elles-mêmes dans trente et un jours au plus.";
      b.disabled = false;
      return calculer();
    }).catch(function (e) {
      b.disabled = false;
      var d = $("dit"); d.hidden = false; d.className = "dit mal"; d.textContent = "Effacement interrompu : " + ((e && e.message) || "erreur") + ".";
    });
  });

  calculer();
})(window, document);
