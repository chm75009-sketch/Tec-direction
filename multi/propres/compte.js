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
  function jetonParc(brutParc) { return sha(concat(octets("synchro-parc|"), brutParc)).then(hex); }

  /* LA PAIRE DE CLÉS DU COMPTE (17 décembre 2026, la révocation).

     Chaque compte a une paire ECDH P-256. La clé publique est sur le
     serveur ; la clé privée y est aussi, mais dans une enveloppe fermée par
     le mot de passe. Quand la clé de l'entreprise change (une personne
     retirée), l'appareil qui la change ferme la nouvelle clé pour la clé
     publique de chaque personne restante, sans connaître leur mot de passe :
     enveloppe « ecdh: » = clé publique éphémère (65 octets), vecteur (12),
     puis la clé chiffrée par AES-GCM sous une clé tirée par HKDF-SHA256 du
     secret partagé. */
  var ECDH = { name: "ECDH", namedCurve: "P-256" };
  var INFO_ENV = "enveloppe-entreprise|2026-12-17";
  function genererPaire(cleMot) {
    var paire;
    return S.generateKey(ECDH, true, ["deriveBits"]).then(function (p) {
      paire = p;
      return Promise.all([S.exportKey("raw", p.publicKey), S.exportKey("pkcs8", p.privateKey)]);
    }).then(function (x) {
      return envelopper(cleMot, new Uint8Array(x[1])).then(function (priv) {
        return { pub: enB64(x[0]), priv: priv, cle: paire.privateKey };
      });
    });
  }
  function ouvrirPrive(cleMot, privEnv) {
    return ouvrirEnveloppe(cleMot, privEnv).then(function (pk) {
      return S.importKey("pkcs8", pk, ECDH, false, ["deriveBits"]);
    });
  }
  function cleDuSecret(bits, ephRaw) {
    return S.importKey("raw", bits, { name: "HKDF" }, false, ["deriveKey"]).then(function (b) {
      return S.deriveKey({ name: "HKDF", hash: "SHA-256", salt: ephRaw, info: octets(INFO_ENV) }, b, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    });
  }
  function envelopperPour(pubB64, brut) {
    var eph, ephRaw;
    return Promise.all([S.generateKey(ECDH, true, ["deriveBits"]), S.importKey("raw", deB64(pubB64), ECDH, false, [])]).then(function (r) {
      eph = r[0];
      return Promise.all([S.exportKey("raw", eph.publicKey), S.deriveBits({ name: "ECDH", public: r[1] }, eph.privateKey, 256)]);
    }).then(function (r) {
      ephRaw = new Uint8Array(r[0]);
      return cleDuSecret(r[1], ephRaw);
    }).then(function (k) {
      var iv = hasard(12);
      return S.encrypt({ name: "AES-GCM", iv: iv }, k, brut).then(function (c) {
        return "ecdh:" + enB64(concat(concat(ephRaw, iv), new Uint8Array(c)));
      });
    });
  }
  function ouvrirPour(cleprivee, env) {
    var t = deB64(String(env).slice(5)), ephRaw = t.slice(0, 65), iv = t.slice(65, 77);
    return S.importKey("raw", ephRaw, ECDH, false, []).then(function (pub) {
      return S.deriveBits({ name: "ECDH", public: pub }, cleprivee, 256);
    }).then(function (bits) { return cleDuSecret(bits, ephRaw); }).then(function (k) {
      return S.decrypt({ name: "AES-GCM", iv: iv }, k, t.slice(77));
    }).then(function (b) { return new Uint8Array(b); });
  }
  /* L'enveloppe d'un accès, quelle que soit sa sorte. */
  function ouvrirAcces(enveloppe, cleMot, cleprivee) {
    if (String(enveloppe).indexOf("ecdh:") === 0) {
      if (!cleprivee) return Promise.reject(new Error("clé du compte absente"));
      return ouvrirPour(cleprivee, enveloppe);
    }
    return ouvrirEnveloppe(cleMot, enveloppe);
  }

  /* LES DOCUMENTS GARDÉS SUR L'APPAREIL, APRÈS UN CHANGEMENT DE CLÉ.

     La base des documents (base-documents.js) chiffre chaque contenu avec une
     clé tirée de celle de la séance. Quand la clé de l'entreprise change,
     les documents déjà sur l'appareil restent fermés par l'ancienne. Le
     trousseau (les clés des époques passées, gardé sur le serveur, chiffré
     avec la clé en cours) permet de les rouvrir : chaque document est
     déchiffré avec l'ancienne clé, rechiffré avec la nouvelle, vérifié, puis
     réécrit à sa place. Rien n'est retiré ; un document qu'aucune clé
     n'ouvre reste tel quel. Mêmes sel, information et format que
     base-documents.js. */
  var BASE = "jurisprudence-documents", MAGASIN = "documents";
  function cleReposDe(brut) {
    return S.importKey("raw", brut, { name: "HKDF" }, false, ["deriveKey"]).then(function (b) {
      return S.deriveKey({ name: "HKDF", hash: "SHA-256", salt: octets("jurisprudence-documents|au-repos|2026-12-04"), info: octets("documents-au-repos") },
        b, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    });
  }
  function ouvrirBase() {
    return new Promise(function (ok) {
      var neuve = false, r;
      try { r = window.indexedDB.open(BASE); } catch (e) { ok(null); return; }
      /* Une base qui n'existe pas encore n'est pas créée ici. */
      r.onupgradeneeded = function () { neuve = true; try { r.transaction.abort(); } catch (e) {} };
      r.onsuccess = function () { if (neuve) { r.result.close(); ok(null); } else ok(r.result); };
      r.onerror = function () { ok(null); };
    });
  }
  function enOctets(b) {
    return b && b.arrayBuffer ? b.arrayBuffer().then(function (a) { return new Uint8Array(a); }) : Promise.resolve(null);
  }
  function rechiffrerLocal(brutActuel, anciens) {
    if (!anciens || !anciens.length) return Promise.resolve(0);
    var db, kNeuve, kAnciennes, faits = 0;
    return ouvrirBase().then(function (d) {
      db = d;
      if (!db || !db.objectStoreNames.contains(MAGASIN)) return [];
      return Promise.all([cleReposDe(brutActuel), Promise.all(anciens.map(cleReposDe))]).then(function (r) {
        kNeuve = r[0]; kAnciennes = r[1];
        return new Promise(function (ok) {
          var g = db.transaction(MAGASIN, "readonly").objectStore(MAGASIN).getAll();
          g.onsuccess = function () { ok(g.result || []); }; g.onerror = function () { ok([]); };
        });
      });
    }).then(function (L) {
      return L.filter(function (l) { return l && l.chiffre; }).reduce(function (avant, l) {
        return avant.then(function () {
          return enOctets(l.contenu).then(function (t) {
            if (!t || t.length < 13) return;
            var iv = t.slice(0, 12), c = t.slice(12);
            return S.decrypt({ name: "AES-GCM", iv: iv }, kNeuve, c).then(function () { return null; }, function () {
              return kAnciennes.reduce(function (p, k) {
                return p.then(function (trouve) { return trouve || S.decrypt({ name: "AES-GCM", iv: iv }, k, c).then(function (x) { return new Uint8Array(x); }, function () { return null; }); });
              }, Promise.resolve(null));
            }).then(function (clair) {
              if (!clair) return;
              var iv2 = hasard(12);
              return S.encrypt({ name: "AES-GCM", iv: iv2 }, kNeuve, clair).then(function (c2) {
                return S.decrypt({ name: "AES-GCM", iv: iv2 }, kNeuve, c2).then(function (v) {
                  var a = new Uint8Array(v);
                  if (a.length !== clair.length) throw new Error("vérification");
                  for (var i = 0; i < a.length; i++) if (a[i] !== clair[i]) throw new Error("vérification");
                  var tout = new Uint8Array(12 + c2.byteLength); tout.set(iv2); tout.set(new Uint8Array(c2), 12);
                  return new Promise(function (ok) {
                    var tx = db.transaction(MAGASIN, "readwrite"), m = tx.objectStore(MAGASIN), g = m.get(l.id);
                    g.onsuccess = function () {
                      var r = g.result;
                      /* Remplacée entre-temps : on n'y touche pas. */
                      if (!r || r.date !== l.date || r.taille !== l.taille) { ok(); return; }
                      r.contenu = new Blob([tout], { type: "application/octet-stream" });
                      var p = m.put(r); p.onsuccess = function () { faits++; ok(); }; p.onerror = function () { ok(); };
                    };
                    g.onerror = function () { ok(); };
                  });
                });
              });
            });
          }).catch(function () { /* laissé tel quel */ });
        });
      }, Promise.resolve());
    }).then(function () { if (db) db.close(); return faits; }, function () { if (db) db.close(); return faits; });
  }
  /* LA BASE 32 (codes de récupération, secret de la double authentification). */
  var B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  function base32(u) {
    var bits = 0, val = 0, s = "";
    for (var i = 0; i < u.length; i++) {
      val = (val << 8) | u[i]; bits += 8;
      while (bits >= 5) { s += B32[(val >>> (bits - 5)) & 31]; bits -= 5; }
    }
    if (bits > 0) s += B32[(val << (5 - bits)) & 31];
    return s;
  }
  function grouper(s) { return s.replace(/(.{5})(?=.)/g, "$1-"); }

  /* LA CLÉ DE RÉCUPÉRATION (voir worker.js, « le secours »). Le code donne
     l'identifiant, la preuve et la clé qui ferme la clé privée de la paire
     de récupération ; la clé de l'entreprise est enveloppée pour sa clé
     publique. */
  function recupDepuis(code) {
    var c = octets(String(code || "").toUpperCase().replace(/[^A-Z2-7]/g, ""));
    return Promise.all([sha(concat(octets("recup-id|"), c)), sha(concat(octets("recup-preuve|"), c)), sha(concat(octets("recup-cle|"), c))]).then(function (r) {
      return cleAES(new Uint8Array(r[2])).then(function (cle) { return { rid: hex(r[0]), preuve: hex(r[1]), cle: cle }; });
    });
  }
  function nouvelleRecup(brutEntreprise) {
    var code = grouper(base32(hasard(25))), R;
    return recupDepuis(code).then(function (r) {
      R = r;
      return genererPaire(r.cle);
    }).then(function (p) {
      return envelopperPour(p.pub, brutEntreprise).then(function (env) {
        return { code: code, rid: R.rid, preuve: R.preuve, pub: p.pub, priv: p.priv, enveloppe: env };
      });
    });
  }
  function ouvrirRecup(code, donnees) {
    return recupDepuis(code).then(function (r) {
      return ouvrirPrive(r.cle, donnees.priv).then(function (k) { return ouvrirPour(k, donnees.enveloppe); })
        .then(function (brut) { return { brut: brut, rid: r.rid, preuve: r.preuve }; });
    });
  }

  /* Le trousseau d'un espace : la liste des clés passées, chiffrée avec la
     clé en cours (même format que le partage : vecteur, puis chiffré). */
  function lireTrousseau(brut, parc) {
    return (parc ? jetonParc(brut) : jetonCommun(brut)).then(function (j) {
      return window.fetch("/synchro/" + (parc ? "parc/" : "") + "trousseau", { headers: { "x-synchro-jeton": j }, cache: "no-store" });
    }).then(function (r) {
      if (r.status === 404) return [];
      if (!r.ok) throw new Error("trousseau " + r.status);
      return r.arrayBuffer().then(function (a) {
        var u = new Uint8Array(a);
        return cleAES(brut).then(function (k) { return S.decrypt({ name: "AES-GCM", iv: u.slice(0, 12) }, k, u.slice(12)); });
      }).then(function (clair) {
        var o = JSON.parse(new TextDecoder().decode(clair));
        return (o && Array.isArray(o.cles) ? o.cles : []).map(deB64);
      });
    });
  }

  function appel(methode, chemin, corps, entetes) {
    var o = { method: methode, headers: entetes || {}, cache: "no-store" };
    /* La séance de la personne (voir worker.js, « qui agit »). */
    try { var sp = window.sessionStorage.getItem("seance-jeton"); if (sp && !o.headers["x-personne"]) o.headers["x-personne"] = sp; } catch (e) {}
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
        ls.setItem("seance-geste", String(Date.now()));
        ls.setItem("journal-qui", r);
        /* Le nom de la personne connectée : c'est lui qui signe les
           validations (voir flotte.js, « le nom de celui qui valide »). */
        ss.setItem("seance-nom", personne.nom || ""); ls.setItem("seance-nom", personne.nom || "");
        ss.setItem("seance-email", personne.email || "");
        if (personne.seance) ss.setItem("seance-jeton", personne.seance);
        ls.setItem("multi-entreprise-nom", acces.entrepriseNom || "");
      } catch (e) {}
      /* Les documents de l'appareil fermés par une clé passée. Une panne ici
         n'empêche pas d'entrer : ils seront repris à la connexion suivante. */
      return lireTrousseau(brut, acces.role === "parc").then(function (anciens) {
        return rechiffrerLocal(brut, anciens);
      }).catch(function () { return 0; });
    });
  }

  /* SE DÉCONNECTER (17 décembre 2026). La clé quitte la séance. Avec
     « effacer », les données de l'entreprise quittent aussi l'appareil :
     stockage local et base des documents. */
  function sortir(effacer) {
    var sp = null;
    try { sp = window.sessionStorage.getItem("seance-jeton"); } catch (e) {}
    /* La séance se ferme aussi sur le serveur ; sans réponse, elle finira
       d'elle-même au bout de douze heures. */
    if (sp) { try { window.fetch("/compte/sortie", { method: "POST", headers: { "x-personne": sp }, keepalive: true }); } catch (e) {} }
    try { window.sessionStorage.clear(); } catch (e) {}
    try { window.localStorage.removeItem("seance-role"); window.localStorage.removeItem("seance-battement"); window.localStorage.removeItem("seance-nom"); } catch (e) {}
    var fin = function () { window.location.replace("entrer.html"); };
    if (!effacer) { fin(); return; }
    try { window.localStorage.clear(); } catch (e) {}
    try {
      var d = window.indexedDB.deleteDatabase(NOM_BASE);
      d.onsuccess = d.onerror = d.onblocked = fin;
    } catch (e) { fin(); }
  }

  window.Compte = {
    hex: hex, enB64: enB64, deB64: deB64, hasard: hasard, deriver: deriver, envelopper: envelopper,
    ouvrirEnveloppe: ouvrirEnveloppe, invitationDepuis: invitationDepuis, nouvelleInvitation: nouvelleInvitation,
    cleParc: cleParc, empreintesJetons: empreintesJetons, jetonCommun: jetonCommun, jetonParc: jetonParc, appel: appel, ouvrirSeance: ouvrirSeance,
    genererPaire: genererPaire, ouvrirPrive: ouvrirPrive, envelopperPour: envelopperPour, ouvrirPour: ouvrirPour, ouvrirAcces: ouvrirAcces,
    rechiffrerLocal: rechiffrerLocal, lireTrousseau: lireTrousseau, cleAES: cleAES,
    sortir: sortir, base32: base32, grouper: grouper, recupDepuis: recupDepuis, nouvelleRecup: nouvelleRecup, ouvrirRecup: ouvrirRecup,
    sel: function (email) { return appel("GET", "/compte/sel?email=" + encodeURIComponent(email)).then(function (j) { return j.sel; }); },
  };
})(window);
