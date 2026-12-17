/* L'EXPORT COMPLET (version multi-clients, 17 décembre 2026). Voir
   export.html. Le ZIP est écrit ici, sans compression (méthode « stockée ») :
   pas de bibliothèque extérieure, et tout outil sait l'ouvrir. */
(function (window, document) {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  function dire(t, mal) { var d = $("x-dit"); d.textContent = t; d.hidden = !t; d.className = "dit" + (mal ? " mal" : ""); }

  /* Ce qui n'est pas une donnée de l'entreprise : la séance, les réglages du
     partage, les clés. */
  function aExporter(k) {
    return !/^(synchro-|seance-|journal-qui$|multi-entreprise|dossier-ouvert-le$|assistant-cle|equipe-session$|droits-attente$|fiches-cle-privee$)/.test(k);
  }

  /* LE ZIP. */
  var TABLE = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(u) { var c = 0xFFFFFFFF; for (var i = 0; i < u.length; i++) c = TABLE[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function zip(fichiers) {
    var parts = [], central = [], decalage = 0, enc = new TextEncoder();
    var d = new Date(), heure = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
      jour = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    fichiers.forEach(function (f) {
      var nom = enc.encode(f.nom), u = f.octets, crc = crc32(u);
      var h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, heure, true); h.setUint16(12, jour, true); h.setUint32(14, crc, true);
      h.setUint32(18, u.length, true); h.setUint32(22, u.length, true); h.setUint16(26, nom.length, true); h.setUint16(28, 0, true);
      parts.push(new Uint8Array(h.buffer), nom, u);
      var c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
      c.setUint16(12, heure, true); c.setUint16(14, jour, true); c.setUint32(16, crc, true); c.setUint32(20, u.length, true); c.setUint32(24, u.length, true);
      c.setUint16(28, nom.length, true); c.setUint32(42, decalage, true);
      central.push(new Uint8Array(c.buffer), nom);
      decalage += 30 + nom.length + u.length;
    });
    var tailleCentral = central.reduce(function (n, x) { return n + x.length; }, 0);
    var e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, fichiers.length, true); e.setUint16(10, fichiers.length, true);
    e.setUint32(12, tailleCentral, true); e.setUint32(16, decalage, true);
    return new Blob(parts.concat(central, [new Uint8Array(e.buffer)]), { type: "application/zip" });
  }
  function propre(s) { return String(s || "document").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").slice(0, 120); }
  function octetsDe(contenu) {
    if (typeof contenu === "string") return Promise.resolve(new TextEncoder().encode(contenu));
    if (contenu && contenu.arrayBuffer) return contenu.arrayBuffer().then(function (a) { return new Uint8Array(a); });
    return Promise.resolve(null);
  }

  /* Tous les documents de la base, rubrique par rubrique, en clair. */
  function documents() {
    return new Promise(function (ok, non) {
      var r = window.indexedDB.open("jurisprudence-documents");
      r.onupgradeneeded = function () { r.transaction.abort(); ok([]); };
      r.onerror = function () { ok([]); };
      r.onsuccess = function () {
        var db = r.result;
        if (!db.objectStoreNames.contains("documents")) { db.close(); ok([]); return; }
        var g = db.transaction("documents", "readonly").objectStore("documents").getAll();
        g.onsuccess = function () { db.close(); ok(g.result || []); };
        g.onerror = function () { db.close(); non(g.error); };
      };
    });
  }

  $("x-ok").addEventListener("click", function () {
    var b = this; b.disabled = true;
    var fichiers = [], illisibles = 0, nbDocs = 0, vus = {};
    dire("Partage complet d'abord, pour que rien ne manque…");
    (window.Synchro ? window.Synchro.maintenant() : Promise.resolve()).catch(function () {}).then(function () {
      dire("Lecture des données…");
      var donnees = {};
      for (var i = 0; i < window.localStorage.length; i++) {
        var k = window.localStorage.key(i);
        if (!aExporter(k)) continue;
        var v = window.localStorage.getItem(k);
        try { donnees[k] = JSON.parse(v); } catch (e) { donnees[k] = v; }
      }
      return documents().then(function (L) {
        dire("Documents : 0 sur " + L.length);
        return L.reduce(function (avant, l, n) {
          return avant.then(function () {
            var ouvrir = window.Documents && window.Documents.auRepos ? window.Documents.auRepos.ouvrir(l) : Promise.resolve(l);
            return ouvrir.then(function (o) {
              if (!o || o.illisible) { illisibles++; return; }
              return octetsDe(o.contenu).then(function (u) {
                if (!u) { illisibles++; return; }
                var base = "documents/" + propre(o.rubrique) + "/" + propre(o.nom), nom = base, i = 2;
                while (vus[nom]) nom = base.replace(/(\.[^.\/]*)?$/, " (" + (i++) + ")$1");
                vus[nom] = 1; nbDocs++;
                fichiers.push({ nom: nom, octets: u });
              });
            }).then(function () { if ((n + 1) % 10 === 0) dire("Documents : " + (n + 1) + " sur " + L.length); });
          });
        }, Promise.resolve()).then(function () {
          var ent = ""; try { ent = window.localStorage.getItem("multi-entreprise-nom") || ""; } catch (e) {}
          var lis = "Export complet des données de " + (ent || "l'entreprise") + ", fait le " + new Date().toLocaleString("fr-FR") + ".\r\n\r\n" +
            "donnees.json : toutes les données de l'application, une entrée par rubrique (fiche d'entreprise, registre du personnel, flotte, heures, fiches des salariés...).\r\n" +
            "documents/ : chaque document déposé ou produit, dans son format d'origine, rangé par rubrique.\r\n\r\n" +
            nbDocs + " document(s)." + (illisibles ? " " + illisibles + " document(s) n'ont pas pu être lus sur cet appareil et manquent." : "") + "\r\n";
          fichiers.unshift({ nom: "donnees.json", octets: new TextEncoder().encode(JSON.stringify(donnees, null, 2)) });
          fichiers.unshift({ nom: "LISEZMOI.txt", octets: new TextEncoder().encode(lis) });
          return { ent: ent };
        });
      });
    }).then(function (x) {
      var blob = zip(fichiers);
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      var d = new Date(), z = function (n) { return ("0" + n).slice(-2); };
      a.download = "export-" + propre(x.ent || "entreprise").replace(/\s+/g, "-") + "-" + d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + ".zip";
      a.setAttribute("data-sans-base", "1");
      document.body.appendChild(a); a.click();
      window.setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
      if (window.JournalEquipe) window.JournalEquipe("export", nbDocs + " documents");
      b.disabled = false;
      dire("Export prêt : " + nbDocs + " document(s)" + (illisibles ? ", " + illisibles + " illisible(s) sur cet appareil" : "") + ". Le fichier est dans vos téléchargements.", !!illisibles);
    }).catch(function (e) {
      b.disabled = false;
      dire("Export impossible : " + ((e && e.message) || "erreur") + ".", true);
    });
  });
})(window, document);
