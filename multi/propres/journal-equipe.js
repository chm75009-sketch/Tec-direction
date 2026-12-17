/* LE JOURNAL DE L'ÉQUIPE (version multi-clients, 17 décembre 2026). */
(function (window, document) {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var C = window.Compte;
  var JETON = "", LIGNES = [], casses = 0;

  function quand(t) {
    var d = new Date(t), z = function (n) { return ("0" + n).slice(-2); };
    return z(d.getDate()) + "/" + z(d.getMonth() + 1) + "/" + d.getFullYear() + " à " + z(d.getHours()) + " h " + z(d.getMinutes());
  }
  function sha(texte) {
    return window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(texte)).then(function (b) {
      return Array.prototype.map.call(new Uint8Array(b), function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
    });
  }
  /* La chaîne : chaque ligne doit avoir l'empreinte qu'on recalcule, et
     porter celle de la ligne d'avant. */
  function verifier(L) {
    return Promise.all(L.map(function (l) { return sha(l.avant + "|" + l.quand + "|" + l.qui + "|" + l.quoi + "|" + l.detail); })).then(function (H) {
      L.forEach(function (l, i) {
        l.bonne = H[i] === l.empreinte;
        var suivante = L[i - 1];          /* liste du plus récent au plus ancien */
        /* Une ligne retirée au milieu laisse un trou dans les numéros. */
        if (suivante && (suivante.n !== l.n + 1 || suivante.avant !== l.empreinte)) suivante.bonne = false;
      });
    });
  }
  function afficher() {
    var box = $("liste"); box.innerHTML = "";
    casses = 0;
    LIGNES.forEach(function (l) {
      var d = document.createElement("div"); d.className = "ligne" + (l.bonne ? "" : " casse");
      if (!l.bonne) casses++;
      var b = document.createElement("b"); b.textContent = l.quoi; d.appendChild(b);
      var s = document.createElement("small"); s.textContent = quand(l.quand) + " · " + l.qui + (l.detail ? " · " + l.detail : ""); d.appendChild(s);
      box.appendChild(d);
    });
    if (!LIGNES.length) box.innerHTML = "<p>Rien pour l'instant.</p>";
    var e = $("etat"); e.hidden = false;
    e.className = "etat " + (casses ? "mal" : "bon");
    e.textContent = casses ? casses + " ligne(s) ne correspondent pas à leur empreinte : le journal a été modifié. Prévenez le cabinet."
      : "Chaîne vérifiée sur cet appareil : aucune ligne modifiée ni retirée parmi les " + LIGNES.length + " affichées.";
  }
  function charger(avant) {
    return C.appel("GET", "/compte/journal" + (avant ? "?avant=" + avant : ""), undefined, { "x-synchro-jeton": JETON }).then(function (L) {
      LIGNES = LIGNES.concat(L);
      return verifier(LIGNES);
    }).then(function () {
      afficher();
      var der = LIGNES[LIGNES.length - 1];
      $("plus").hidden = !der || der.n <= 1;
    });
  }
  var b64 = null;
  try { b64 = window.sessionStorage.getItem("synchro-cle"); } catch (e) {}
  if (!b64) { $("liste").innerHTML = "<p>Seuls le gérant et le cabinet lisent le journal.</p>"; return; }
  C.jetonCommun(C.deB64(b64)).then(function (j) { JETON = j; return charger(0); }).catch(function (e) {
    $("liste").innerHTML = "";
    var p = document.createElement("p"); p.textContent = "Le journal ne s'ouvre pas : " + ((e && e.message) || "pas de réponse du serveur") + "."; $("liste").appendChild(p);
  });
  $("plus").addEventListener("click", function () { var der = LIGNES[LIGNES.length - 1]; if (der) charger(der.n); });
})(window, document);
