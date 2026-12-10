/* LE REGISTRE DES SANCTIONS, UNE ENTRÉE PAR SANCTION (10 décembre 2026).

   Pourquoi. Le registre se gardait sous « sanctions-salaries », une liste de
   sanctions par salarié. Le partage entre appareils garde la version la plus
   récente de chaque entrée : quand deux téléphones inscrivaient chacun une
   sanction au même salarié, la liste de l'un remplaçait celle de l'autre, et
   une sanction disparaissait. Relevé par la seconde relecture du
   10 décembre 2026 (un avertissement inscrit sur un appareil, un blâme sur
   l'autre : seul le blâme restait).

   Ce qui change. Chaque sanction est une entrée à elle, sous
   « sanctions-registre », rangée par un identifiant qui ne dépend que d'elle
   (salarié, date, nature, motif) : deux appareils qui inscrivent deux
   sanctions en écrivent deux, et une sanction inscrite deux fois n'en fait
   qu'une. Le retrait d'une sanction est une suppression d'entrée, que le
   partage transmet comme telle.

   L'ancien registre, « sanctions-salaries », est repris à la première lecture
   sur chaque appareil, avec les mêmes identifiants partout ; il n'est plus
   écrit. Les pages qui tiennent le registre passent toutes par ce fichier :
   sanctions.html, gerer.html (bouton « Porter au registre »), procedures.js. */
(function (window) {
  "use strict";
  var CLE = "sanctions-registre", ANCIEN = "sanctions-salaries", FAIT = "sanctions-registre-repris";
  function lire(k, d) { try { var v = JSON.parse(window.localStorage.getItem(k) || "null"); return v == null ? d : v; } catch (e) { return d; } }
  function ecrire(k, v) { try { window.localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function net(s) { return String(s == null ? "" : s).trim(); }
  /* Une empreinte courte du motif : deux sanctions du même jour et de même
     nature, pour deux faits différents, restent deux sanctions. */
  function empreinte(t) {
    var s = net(t), h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return ("0000000" + h.toString(16)).slice(-8);
  }
  function idDe(sal, x) { return sal + "|" + net(x.le) + "|" + net(x.nature) + "|" + empreinte(x.motif); }

  /* La reprise de l'ancien registre, une fois par appareil et par version de
     l'ancien registre : si un appareil resté sur l'ancienne version y ajoute
     une sanction, elle est reprise à son tour. */
  function reprendre() {
    var A = lire(ANCIEN, null);
    if (!A || typeof A !== "object") return;
    var marque = empreinte(JSON.stringify(A));
    if (lire(FAIT, "") === marque) return;
    var R = lire(CLE, {}) || {}, change = false;
    Object.keys(A).forEach(function (sal) {
      (Array.isArray(A[sal]) ? A[sal] : []).forEach(function (x) {
        if (!x || !net(x.le)) return;
        var id = idDe(sal, x);
        if (R[id]) return;
        R[id] = { id: id, sal: sal, le: net(x.le), nature: net(x.nature) || "autre", faits: net(x.faits), motif: net(x.motif) };
        change = true;
      });
    });
    if (change) ecrire(CLE, R);
    ecrire(FAIT, marque);
  }
  function tout() { reprendre(); return lire(CLE, {}) || {}; }
  /* Les sanctions d'un salarié, la plus récente d'abord. */
  function de(sal) {
    var R = tout();
    return Object.keys(R).map(function (k) { return R[k]; }).filter(function (x) { return x && x.sal === sal; })
      .sort(function (a, b) { return String(b.le).localeCompare(String(a.le)); });
  }
  /* Rend false si la même sanction y était déjà. */
  function ajouter(sal, x) {
    var R = tout(), id = idDe(sal, x);
    var meme = Object.keys(R).some(function (k) { var y = R[k]; return y && y.sal === sal && y.le === net(x.le) && y.nature === net(x.nature); });
    if (R[id] || meme) return false;
    R[id] = { id: id, sal: sal, le: net(x.le), nature: net(x.nature) || "autre", faits: net(x.faits), motif: net(x.motif) };
    ecrire(CLE, R);
    return true;
  }
  /* Retirer une sanction la retire aussi de l'ancien registre : sans cela, un
     appareil qui reprend l'ancien registre pour la première fois la ferait
     revenir. */
  function oter(id) {
    var R = tout(), x = R[id]; if (!x) return;
    delete R[id]; ecrire(CLE, R);
    var A = lire(ANCIEN, null);
    if (A && Array.isArray(A[x.sal])) {
      var avant = A[x.sal].length;
      A[x.sal] = A[x.sal].filter(function (y) { return !(y && idDe(x.sal, y) === id); });
      if (A[x.sal].length !== avant) { ecrire(ANCIEN, A); ecrire(FAIT, empreinte(JSON.stringify(A))); }
    }
  }
  function salaries() {
    var R = tout(), S = {};
    Object.keys(R).forEach(function (k) { if (R[k]) S[R[k].sal] = 1; });
    return Object.keys(S);
  }

  window.RegistreSanctions = { de: de, ajouter: ajouter, oter: oter, tout: tout, salaries: salaries };
})(window);
