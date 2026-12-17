/* LE RENOUVELLEMENT DE LA CLÉ DE L'ENTREPRISE (version multi-clients,
   17 décembre 2026). Voir le cahier des charges, section 3, et worker.js,
   « la révocation ».

   Retirer une personne ne suffit pas à lui fermer la porte : elle a pu
   garder la clé de l'entreprise. Cet appareil (gérant ou cabinet) tire donc
   une clé neuve, relit tout ce que le serveur garde (état, sauvegardes,
   documents, corbeille, pour l'espace commun et celui du parc), le
   déchiffre avec l'ancienne clé, le rechiffre avec la neuve et l'écrit dans
   un espace neuf. Il vérifie que tout y est, au nom et à la taille près,
   puis remet la clé neuve à chaque personne restante, fermée pour sa clé
   publique. L'ancien espace reste intact trente et un jours.

   Si quoi que ce soit échoue avant la fin, le renouvellement est annulé et
   tout reprend comme avant : l'ancienne clé reste la bonne. */
(function (window) {
  "use strict";
  var C = window.Compte, S = window.crypto.subtle;

  function hasard(n) { return window.crypto.getRandomValues(new Uint8Array(n)); }
  function appelJ(jeton, methode, chemin, corps) {
    return C.appel(methode, chemin, corps, { "x-synchro-jeton": jeton });
  }
  function brut(jeton, methode, chemin, corps) {
    var o = { method: methode, headers: { "x-synchro-jeton": jeton }, cache: "no-store" };
    if (corps) { o.body = corps; o.headers["content-type"] = "application/octet-stream"; }
    return window.fetch(chemin, o).then(function (r) {
      if (methode === "GET" && r.status === 404) return null;
      if (!r.ok) throw new Error(chemin + " : réponse " + r.status);
      return methode === "GET" ? r.arrayBuffer().then(function (a) { return new Uint8Array(a); }) : null;
    });
  }
  function dechiffrer(cle, u) { return S.decrypt({ name: "AES-GCM", iv: u.slice(0, 12) }, cle, u.slice(12)).then(function (x) { return new Uint8Array(x); }); }
  function chiffrer(cle, clair) {
    var iv = hasard(12);
    return S.encrypt({ name: "AES-GCM", iv: iv }, cle, clair).then(function (c) {
      var out = new Uint8Array(12 + c.byteLength); out.set(iv); out.set(new Uint8Array(c), 12); return out;
    });
  }

  /* Un espace : tout copier, en rechiffrant, puis vérifier. */
  function copierEspace(ch, ancien, neuf, dire) {
    var inv;
    return appelJ(ancien.jeton, "GET", "/synchro/" + ch + "inventaire").then(function (L) {
      inv = L.filter(function (x) { return x.nom !== "trousseau"; });
      var n = 0;
      return inv.reduce(function (avant, x) {
        return avant.then(function () {
          var adr = "/synchro/" + ch + "brut/" + encodeURIComponent(x.nom);
          return brut(ancien.jeton, "GET", adr).then(function (u) {
            if (!u) throw new Error("bloc disparu pendant la copie : " + x.nom);
            return dechiffrer(ancien.cle, u);
          }).then(function (clair) { return chiffrer(neuf.cle, clair); }).then(function (c) {
            return brut(neuf.jeton, "PUT", adr, c);
          }).then(function () { n++; dire(ch ? "Parc : " + n + " sur " + inv.length : "Données : " + n + " sur " + inv.length); });
        });
      }, Promise.resolve());
    }).then(function () {
      return appelJ(neuf.jeton, "GET", "/synchro/" + ch + "inventaire");
    }).then(function (L2) {
      /* Même liste, mêmes tailles (le chiffrement ajoute toujours le même
         nombre d'octets) : sinon on n'ira pas plus loin. */
      var vu = {};
      L2.forEach(function (x) { vu[x.nom] = x.taille; });
      inv.forEach(function (x) {
        if (!(x.nom in vu)) throw new Error("absent après la copie : " + x.nom);
        if (x.taille && vu[x.nom] !== x.taille) throw new Error("taille différente après la copie : " + x.nom);
      });
      return inv.length;
    });
  }
  /* Le trousseau : les clés passées de cet espace, plus celle qu'on quitte. */
  function poserTrousseau(ch, ancien, neuf) {
    return C.lireTrousseau(ancien.brut, ch === "parc/").then(function (L) {
      var cles = L.map(function (b) { return C.enB64(b); }).concat([C.enB64(ancien.brut)]);
      return chiffrer(neuf.cle, new TextEncoder().encode(JSON.stringify({ cles: cles })));
    }).then(function (c) { return brut(neuf.jeton, "PUT", "/synchro/" + ch + "brut/trousseau", c); });
  }
  function espaceDe(brutCle, parc) {
    return Promise.all([C.cleAES(brutCle), parc ? C.jetonParc(brutCle) : C.jetonCommun(brutCle)]).then(function (r) {
      return { brut: brutCle, cle: r[0], jeton: r[1] };
    });
  }

  /* retirer : les adresses e-mail des personnes à retirer (une liste, qui
     peut être vide pour un simple renouvellement). dire : où écrire
     l'avancement. Rend { retires, sansCle }. */
  function renouveler(retirer, dire) {
    dire = dire || function () {};
    retirer = (retirer || []).map(function (x) { return String(x).toLowerCase(); });
    var b64 = window.sessionStorage.getItem("synchro-cle");
    if (!b64) return Promise.reject(new Error("seuls le gérant et le cabinet peuvent renouveler la clé"));
    var K1 = C.deB64(b64), K2 = hasard(32), A = {}, N = {}, debut = null, termine = false;
    dire("Préparation de la nouvelle clé…");
    return Promise.all([C.cleParc(K1), C.cleParc(K2), C.empreintesJetons(K2)]).then(function (r) {
      return Promise.all([espaceDe(K1, false), espaceDe(r[0], true), espaceDe(K2, false), espaceDe(r[1], true), r[2]]);
    }).then(function (r) {
      A = { commun: r[0], parc: r[1] }; N = { commun: r[2], parc: r[3] };
      var par = ""; try { par = window.sessionStorage.getItem("seance-nom") || ""; } catch (e) {}
      return appelJ(A.commun.jeton, "POST", "/compte/rotation/debut", { commun: r[4].commun, parc: r[4].parc, par: par });
    }).then(function (d) {
      debut = d;
      return copierEspace("", A.commun, N.commun, dire);
    }).then(function () {
      return copierEspace("parc/", A.parc, N.parc, dire);
    }).then(function () {
      dire("Trousseau…");
      return Promise.all([poserTrousseau("", A.commun, N.commun), poserTrousseau("parc/", A.parc, N.parc)]);
    }).then(function () {
      dire("Remise de la nouvelle clé aux personnes restantes…");
      var sansCle = [], env = [];
      return debut.membres.reduce(function (avant, m) {
        return avant.then(function () {
          if (retirer.indexOf(m.email) >= 0) return;
          if (!m.pub) { sansCle.push(m.email); return; }
          return C.envelopperPour(m.pub, m.role === "parc" ? N.parc.brut : N.commun.brut).then(function (e) {
            env.push({ email: m.email, enveloppe: e });
          });
        });
      }, Promise.resolve()).then(function () {
        /* La clé de récupération reçoit aussi la nouvelle clé. */
        return (debut.recuperation ? C.envelopperPour(debut.recuperation, N.commun.brut) : Promise.resolve(null)).then(function (rec) {
          return appelJ(N.commun.jeton, "POST", "/compte/rotation/fin", { retirer: retirer, sansCle: sansCle, enveloppes: env, recuperation: rec });
        }).then(function () {
          termine = true;
          return { sansCle: sansCle, invitations: debut.invitations };
        });
      });
    }).then(function (res) {
      /* Cet appareil passe à la nouvelle clé, et ses documents avec. */
      window.sessionStorage.setItem("synchro-cle", C.enB64(K2));
      dire("Documents de cet appareil…");
      return C.rechiffrerLocal(K2, [K1]).then(function () { return res; });
    }).catch(function (e) {
      if (termine || !debut) throw e;
      return appelJ(A.commun.jeton, "POST", "/compte/rotation/annuler", {}).catch(function () {}).then(function () { throw e; });
    });
  }

  window.Rotation = { renouveler: renouveler };
})(window);
