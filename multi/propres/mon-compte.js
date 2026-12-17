/* MON COMPTE (version multi-clients, 17 décembre 2026). */
(function (window, document) {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var C = window.Compte;
  function dire(id, t, mal) { var d = $(id); d.textContent = t; d.hidden = !t; d.className = "dit" + (mal ? " mal" : ""); }
  var email = "", nom = "";
  try { email = window.sessionStorage.getItem("seance-email") || ""; nom = window.sessionStorage.getItem("seance-nom") || ""; } catch (e) {}
  $("qui").textContent = nom && email ? nom + " · " + email : email;

  $("sortir").addEventListener("click", function () { C.sortir(false); });
  $("effacer").addEventListener("click", function () {
    if (!window.confirm("Effacer de cet appareil toutes les données de l'entreprise ? Ce qui n'est pas encore parti en ligne sera perdu ; le reste se retrouvera à la prochaine connexion.")) return;
    C.sortir(true);
  });

  /* LE MOT DE PASSE. L'ancien ouvre la clé privée du compte et les
     enveloppes fermées par lui ; le nouveau les referme. Les enveloppes
     faites pour la clé publique du compte (« ecdh: ») ne bougent pas. */
  $("f-mot").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var ancien = $("m-ancien").value, neuf = $("m-neuf").value, code = $("m-code").value.replace(/\s/g, "");
    if (neuf.length < 10) { dire("m-dit", "Le nouveau mot de passe doit compter au moins 10 caractères.", true); return; }
    if (neuf !== $("m-neuf2").value) { dire("m-dit", "Les deux nouveaux mots de passe ne sont pas les mêmes.", true); return; }
    if (!email) { dire("m-dit", "Séance fermée : reconnectez-vous d'abord.", true); return; }
    $("m-ok").disabled = true; dire("m-dit", "Un instant…");
    var A, N, sel = C.enB64(C.hasard(16)), r;
    C.sel(email).then(function (s) { return C.deriver(ancien, s); }).then(function (a) {
      A = a;
      return C.appel("POST", "/compte/mot/preparer", { email: email, ancien: a.verif, code: code || undefined });
    }).then(function (x) {
      r = x;
      return C.deriver(neuf, sel);
    }).then(function (n) {
      N = n;
      var priv = r.priv ? C.ouvrirEnveloppe(A.cle, r.priv).then(function (pk) { return C.envelopper(N.cle, pk); }) : Promise.resolve(undefined);
      var env = Promise.all((r.acces || []).filter(function (a) { return String(a.enveloppe).indexOf("ecdh:") !== 0; }).map(function (a) {
        return C.ouvrirEnveloppe(A.cle, a.enveloppe).then(function (b) { return C.envelopper(N.cle, b); }).then(function (e) { return { entreprise: a.entreprise, enveloppe: e }; });
      }));
      return Promise.all([priv, env]);
    }).then(function (x) {
      return C.appel("POST", "/compte/mot", { email: email, ancien: A.verif, ticket: r.ticket, sel: sel, verif: N.verif, priv: x[0], enveloppes: x[1] });
    }).then(function (fin) {
      if (fin && fin.seance) { try { window.sessionStorage.setItem("seance-jeton", fin.seance); } catch (e) {} }
      $("m-ok").disabled = false;
      $("m-ancien").value = ""; $("m-neuf").value = ""; $("m-neuf2").value = ""; $("m-code").value = "";
      dire("m-dit", "Mot de passe changé. Il servira à la prochaine connexion, sur tous vos appareils.");
    }).catch(function (e) {
      $("m-ok").disabled = false;
      if (e && e.code === "double") { $("m-l-code").hidden = false; $("m-code").required = true; dire("m-dit", "Tapez aussi le code de votre application d'authentification.", true); $("m-code").focus(); return; }
      dire("m-dit", e && e.code === "mot" ? "Le mot de passe actuel n'est pas le bon."
        : e && e.code === "code" ? "Code incorrect. Attendez le suivant et réessayez."
        : e && e.code === "trop" ? "Trop d'essais. Attendez un quart d'heure."
        : e && e.code === "ticket" ? "Délai dépassé. Recommencez."
        : "Rien n'a changé : " + ((e && e.message) || "pas de réponse du serveur") + ".", true);
    });
  });
})(window, document);
