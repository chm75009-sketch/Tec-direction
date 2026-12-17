/* LES COMPTES, CÔTÉ APPAREIL (version multi-clients, 16 décembre 2026).

   Tout le chiffrement se fait ici. Le mot de passe ne part jamais : il donne,
   par PBKDF2-SHA256 (six cent mille tours, comme la porte du site de T.E.C),
   deux moitiés. La première est la preuve envoyée au serveur ; la seconde est
   la clé qui ferme et ouvre l'enveloppe où dort la clé de l'entreprise.

   Les jetons du partage se calculent comme dans synchro.js :
   commun = SHA-256("synchro-tec|" + clé), parc = SHA-256("synchro-parc|" +
   clé du parc), la clé du parc étant HMAC(clé, "partage-parc").           */
(function (window) {
  "use strict";
  var S = window.crypto && window.crypto.subtle;
  var TOURS = 600000;

  function octets(s) { return new TextEncoder().encode(s); }
  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (x) { return ("0" + x.toString(16)).slice(-2); }).join(""); }
  function enB64(buf) { var u = new Uint8Array(buf), s = ""; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return window.btoa(s); }
  function deB64(s) { var b = window.atob(s), t = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) t[i] = b.charCodeAt(i); return t; }
  function b64url(buf) { return enB64(buf).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
  function deB64url(s) { s = String(s).replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; return deB64(s); }
  function concat(a, b) { var t = new Uint8Array(a.length + b.length); t.set(a); t.set(b, a.length); return t; }
  function sha(b) { return S.digest("SHA-256", b); }
  function hasard(n) { return window.crypto.getRandomValues(new Uint8Array(n)); }
  function cleAES(brut) { return S.importKey("raw", brut, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]); }

  /* Le mot de passe et le sel donnent la preuve et la clé d'enveloppe. */
  function deriver(mot, selB64) {
    return S.importKey("raw", octets(mot), { name: "PBKDF2" }, false, ["deriveBits"]).then(function (k) {
      return S.deriveBits({ name: "PBKDF2", salt: deB64(selB64), iterations: TOURS, hash: "SHA-256" }, k, 512);
    }).then(function (bits) {
      var u = new Uint8Array(bits);
      return cleAES(u.slice(32)).then(function (cle) { return { verif: hex(u.slice(0, 32)), cle: cle }; });
    });
  }
  function envelopper(cle, brut) {
    var iv = hasard(12);
    return S.encrypt({ name: "AES-GCM", iv: iv }, cle, brut).then(function (c) { return enB64(concat(iv, new Uint8Array(c))); });
  }
  function ouvrirEnveloppe(cle, b64) {
    var t = deB64(b64);
    return S.decrypt({ name: "AES-GCM", iv: t.slice(0, 12) }, cle, t.slice(12)).then(function (b) { return new Uint8Array(b); });
  }
  /* L'invitation : un code au hasard, dont on tire l'identifiant (ce que le
     serveur voit) et la clé de l'enveloppe provisoire (ce qu'il ne voit pas). */
  function invitationDepuis(code) {
    var c = deB64url(code);
    return Promise.all([sha(concat(octets("invit-id|"), c)), sha(concat(octets("invit-cle|"), c))]).then(function (r) {
      return cleAES(new Uint8Array(r[1])).then(function (cle) { return { id: hex(r[0]), cle: cle }; });
    });
  }
  function nouvelleInvitation(brut) {
    var code = b64url(hasard(32));
    return invitationDepuis(code).then(function (iv) {
      return envelopper(iv.cle, brut).then(function (env) { return { code: code, id: iv.id, enveloppe: env }; });
    });
  }
  function cleParc(brut) {
    return S.importKey("raw", brut, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]).then(function (k) {
      return S.sign("HMAC", k, octets("partage-parc"));
    }).then(function (m) { return new Uint8Array(m); });
  }
  /* L'empreinte que l'annuaire garde : SHA-256 du jeton écrit en hexadécimal. */
  function empreintesJetons(brut) {
    return cleParc(brut).then(function (bp) {
      return Promise.all([sha(concat(octets("synchro-tec|"), brut)), sha(concat(octets("synchro-parc|"), bp))]);
    }).then(function (j) {
      var jc = hex(j[0]), jp = hex(j[1]);
      return Promise.all([sha(octets(jc)), sha(octets(jp))]).then(function (e) {
        return { jetonCommun: jc, commun: hex(e[0]), parc: hex(e[1]) };
      });
    });
  }
  function jetonCommun(brut) { return sha(concat(octets("synchro-tec|"), brut)).then(hex); }

  function appel(methode, chemin, corps, entetes) {
    var o = { method: methode, headers: entetes || {}, cache: "no-store" };
    if (corps !== undefined) { o.body = JSON.stringify(corps); o.headers["content-type"] = "application/json"; }
    return window.fetch(chemin, o).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { var e = new Error(j.message || ("Réponse " + r.status)); e.statut = r.status; e.code = j.erreur || ""; throw e; }
        return j;
      });
    });
  }

  /* LA SÉANCE. Les noms des rôles sont ceux que l'application connaît déjà :
     « tec » pour le gérant, « lea » pour le cabinet, « parc ». */
  var ROLE_SEANCE = { gerant: "tec", cabinet: "lea", parc: "parc" };
  var NOM_BASE = "jurisprudence-documents";

  /* UN APPAREIL, UNE ENTREPRISE À LA FOIS. Les données de l'application
     vivent dans le navigateur. Entrer dans une autre entreprise que la
     dernière vide d'abord ce navigateur, pour que rien ne passe de l'une à
     l'autre ; le partage rapporte ensuite les données de la nouvelle. */
  function changerEntreprise(id) {
    var avant = null;
    try { avant = window.localStorage.getItem("multi-entreprise"); } catch (e) {}
    if (avant === id) return Promise.resolve(false);
    try { window.localStorage.clear(); } catch (e) {}
    try { window.sessionStorage.clear(); } catch (e) {}
    return new Promise(function (ok) {
      try {
        var d = window.indexedDB.deleteDatabase(NOM_BASE);
        d.onsuccess = d.onerror = d.onblocked = function () { ok(true); };
      } catch (e) { ok(true); }
    }).then(function () {
      try { window.localStorage.setItem("multi-entreprise", id); } catch (e) {}
      return true;
    });
  }
  function ouvrirSeance(acces, brut, personne) {
    return changerEntreprise(acces.entreprise).then(function () {
      var r = ROLE_SEANCE[acces.role] || "lea";
      var ss = window.sessionStorage, ls = window.localStorage;
      try {
        if (acces.role === "parc") { ss.setItem("synchro-cle-parc", enB64(brut)); ss.removeItem("synchro-cle"); }
        else { ss.setItem("synchro-cle", enB64(brut)); ss.removeItem("synchro-cle-parc"); }
        ss.setItem("seance-ouverte", "oui");
        ss.setItem("seance-role", r); ls.setItem("seance-role", r);
        ls.setItem("seance-battement", String(Date.now()));
        ls.setItem("journal-qui", r);
        /* Le nom de la personne connectée : c'est lui qui signe les
           validations (voir flotte.js, « le nom de celui qui valide »). */
        ss.setItem("seance-nom", personne.nom || ""); ls.setItem("seance-nom", personne.nom || "");
        ss.setItem("seance-email", personne.email || "");
        ls.setItem("multi-entreprise-nom", acces.entrepriseNom || "");
      } catch (e) {}
    });
  }

  window.Compte = {
    hex: hex, enB64: enB64, deB64: deB64, hasard: hasard, deriver: deriver, envelopper: envelopper,
    ouvrirEnveloppe: ouvrirEnveloppe, invitationDepuis: invitationDepuis, nouvelleInvitation: nouvelleInvitation,
    cleParc: cleParc, empreintesJetons: empreintesJetons, jetonCommun: jetonCommun, appel: appel, ouvrirSeance: ouvrirSeance,
    sel: function (email) { return appel("GET", "/compte/sel?email=" + encodeURIComponent(email)).then(function (j) { return j.sel; }); },
  };
})(window);
