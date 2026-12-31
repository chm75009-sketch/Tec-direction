/* LE DÉPÔT DES RAPPORTS DE LA SOCIÉTÉ MMS (31 décembre 2026). Voir
   depot-mms.html. Le mot de passe ne vit que le temps de l'onglet
   (sessionStorage) ; les noms des fichiers déposés restent sur cet appareil,
   pour l'accusé de réception : le serveur ne les connaît pas. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var S = window.crypto.subtle;
  var CLE_MOT = "mms-mot", CLE_NOMS = "mms-noms";
  function ech(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function mot() { try { return sessionStorage.getItem(CLE_MOT) || ""; } catch (e) { return ""; } }
  function noms() { try { return JSON.parse(localStorage.getItem(CLE_NOMS) || "{}") || {}; } catch (e) { return {}; } }
  function noterNom(id, nom) { try { var N = noms(); N[id] = nom; localStorage.setItem(CLE_NOMS, JSON.stringify(N)); } catch (e) {} }
  function quand(iso) {
    var d = new Date(iso); if (isNaN(d)) return "";
    var z = function (n) { return ("0" + n).slice(-2); };
    return z(d.getDate()) + "/" + z(d.getMonth() + 1) + "/" + d.getFullYear() + " à " + d.getHours() + " h " + z(d.getMinutes());
  }
  function taille(n) { return n > 1048576 ? (n / 1048576).toFixed(1).replace(".", ",") + " Mo" : Math.max(1, Math.round(n / 1024)) + " Ko"; }

  function montrer() {
    var dedans = !!mot();
    $("porte").hidden = dedans; $("espace").hidden = !dedans;
    if (dedans) chargerDepots();
  }
  /* Le retour : dans l'espace, il referme l'espace ; à la porte, il revient à
     la page d'avant s'il y en a une. */
  $("retour").addEventListener("click", function () {
    if (mot()) { try { sessionStorage.removeItem(CLE_MOT); } catch (e) {} montrer(); return; }
    if (history.length > 1) history.back();
  });
  $("entrer").addEventListener("click", entrer);
  $("mot").addEventListener("keydown", function (e) { if (e.key === "Enter") entrer(); });
  function entrer() {
    var m = $("mot").value.trim(), msg = $("porte-msg");
    msg.hidden = true;
    if (!m) { msg.textContent = "Tapez le mot de passe."; msg.hidden = false; return; }
    fetch("/mms/entrer", { method: "POST", headers: { "x-mms-code": m }, cache: "no-store" }).then(function (r) {
      if (r.status === 204) { try { sessionStorage.setItem(CLE_MOT, m); } catch (e) {} $("mot").value = ""; montrer(); return; }
      msg.textContent = r.status === 403 ? "Ce mot de passe n'ouvre pas l'espace de dépôt." : "Le serveur ne répond pas. Réessayez.";
      msg.hidden = false;
    }, function () { msg.textContent = "La connexion a coupé. Réessayez."; msg.hidden = false; });
  }

  /* LE MODÈLE RECONNU : le texte du PDF porte « RAPPORT D'INFRACTIONS » et la
     version « 2.2.0 ». Lu ici avec le lecteur de PDF de l'application ; s'il
     ne se charge pas, le fichier part quand même, comme « inconnu ». */
  var PDF = null;
  function lecteur() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (PDF) return PDF;
    PDF = new Promise(function (ok, non) {
      var s = document.createElement("script"); s.src = "pdfjs.js";
      s.onload = function () { if (!window.pdfjsLib) return non(); window.pdfjsLib.GlobalWorkerOptions.workerSrc = "pdfjs.worker.js"; ok(window.pdfjsLib); };
      s.onerror = non; document.head.appendChild(s);
    });
    return PDF;
  }
  function modeleDe(octets) {
    return lecteur().then(function (L) {
      return L.getDocument({ data: new Uint8Array(octets.slice(0)) }).promise.then(function (doc) {
        return doc.getPage(1).then(function (p) { return p.getTextContent(); }).then(function (tc) {
          var t = tc.items.map(function (i) { return i.str; }).join(" ");
          return /RAPPORT D'INFRACTIONS/i.test(t) && /\b2\.2\.0\b/.test(t) ? "2.2.0" : "inconnu";
        });
      });
    }).catch(function () { return "inconnu"; });
  }
  function b64(octets) {
    var s = "", u = new Uint8Array(octets);
    for (var i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192));
    return window.btoa(s);
  }
  /* Le chiffrement, comme la fiche des salariés : une clé à usage unique tirée
     de la clé publique de T.E.C (ECDH P-256), puis AES-256-GCM. */
  function chiffrer(contenu) {
    return fetch("/fiches/cle", { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("cle"); return r.json();
    }).then(function (o) {
      return Promise.all([S.importKey("jwk", o.pub, { name: "ECDH", namedCurve: "P-256" }, false, []),
        S.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveKey"])]);
    }).then(function (k) {
      return S.deriveKey({ name: "ECDH", public: k[0] }, k[1].privateKey, { name: "AES-GCM", length: 256 }, false, ["encrypt"]).then(function (cle) {
        var iv = window.crypto.getRandomValues(new Uint8Array(12));
        return Promise.all([S.exportKey("raw", k[1].publicKey), S.encrypt({ name: "AES-GCM", iv: iv }, cle, new TextEncoder().encode(JSON.stringify(contenu))), iv]);
      });
    }).then(function (r) {
      var e = new Uint8Array(r[0]), c = new Uint8Array(r[1]), out = new Uint8Array(e.length + 12 + c.length);
      out.set(e); out.set(r[2], e.length); out.set(c, e.length + 12);
      return out;
    });
  }
  function ligneEnvoi(nom) {
    var d = document.createElement("div"); d.className = "ligne";
    d.innerHTML = "<span>" + ech(nom) + "<small>Préparation...</small></span>" + '<b class="etat envoi">envoi</b>';
    $("envois").insertBefore(d, $("envois").firstChild);
    return {
      dire: function (texte, etat, libelle) {
        d.querySelector("small").textContent = texte;
        var b = d.querySelector(".etat"); b.className = "etat " + etat; b.textContent = libelle;
      }
    };
  }
  function deposer(f) {
    var L = ligneEnvoi(f.name);
    return f.arrayBuffer().then(function (octets) {
      if (octets.byteLength > 18 * 1024 * 1024) throw new Error("lourd");
      return modeleDe(octets).then(function (modele) {
        L.dire("Chiffrement...", "envoi", "envoi");
        return chiffrer({ v: 1, nom: f.name, type: f.type || "application/pdf", taille: octets.byteLength, envoye: new Date().toISOString(), contenu: b64(octets) })
          .then(function (paquet) {
            return fetch("/mms/depot", { method: "POST", body: paquet, headers: { "x-mms-code": mot(), "x-mms-modele": modele, "content-type": "application/octet-stream" } });
          }).then(function (r) {
            if (r.status === 403) throw new Error("code");
            if (!r.ok) throw new Error("depot");
            return r.json();
          }).then(function (o) {
            noterNom(o.id, f.name);
            if (modele === "2.2.0") L.dire("Reçu par T.E.C.", "recu", "reçu");
            else L.dire("Reçu, mais ce n'est pas le modèle attendu : il sera lu à la main.", "recu", "reçu");
          });
      });
    }).catch(function (e) {
      var m = e && e.message;
      L.dire(m === "code" ? "Mot de passe refusé : entrez de nouveau." : (m === "cle" ? "T.E.C n'a pas encore ouvert le dépôt." : (m === "lourd" ? "Fichier trop lourd (18 Mo au plus)." : "L'envoi n'est pas parti. Réessayez.")), "non", "non envoyé");
    });
  }
  $("fichiers").addEventListener("change", function () {
    var F = Array.prototype.slice.call(this.files || []); this.value = "";
    F.reduce(function (p, f) { return p.then(function () { return deposer(f); }); }, Promise.resolve()).then(chargerDepots);
  });
  function chargerDepots() {
    fetch("/mms/mes-depots", { headers: { "x-mms-code": mot() }, cache: "no-store" }).then(function (r) {
      if (r.status === 403) { try { sessionStorage.removeItem(CLE_MOT); } catch (e) {} montrer(); throw new Error("code"); }
      return r.json();
    }).then(function (L) {
      var N = noms();
      $("depots").innerHTML = L.length ? L.map(function (d) {
        var traite = d.etat === "traité";
        return '<div class="ligne"><span>' + ech(N[d.id] || "Rapport") + "<small>Déposé le " + ech(quand(d.quand)) + " · " + ech(taille(d.taille)) +
          (d.modele === "2.2.0" ? "" : " · modèle non reconnu") + (traite && d.traite ? " · traité le " + ech(quand(d.traite)) : "") + "</small></span>" +
          '<b class="etat ' + (traite ? "traite" : "recu") + '">' + (traite ? "traité" : "reçu") + "</b></div>";
      }).join("") : "<p>Aucun dépôt pour l'instant.</p>";
    }).catch(function () {});
  }
  montrer();
})();
