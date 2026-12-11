/* LES PIÈCES DU SALARIÉ EN PDF, D'UN GESTE (10 décembre 2026).

   Demande du gérant de T.E.C, rapportée ce jour : « à un moment donné,
   télécharger la pièce d'identité, la carte Vitale ou le permis d'un des
   salariés. Il faudrait qu'il puisse la télécharger immédiatement et en PDF. »

   Les photos sont dans le coffre fort du salarié (rubrique « salarie-<id> »),
   rangées par la fiche sous le nom « NOM Prénom, pièce d'identité, recto
   (date).jpg ». On prend la version en cours (pas celles marquées
   « remplacée »), le recto puis le verso, et l'on en fait un PDF d'une page
   par photo, au format A4. Un document déjà en PDF part tel quel.

   Le PDF est écrit ici, sans bibliothèque : chaque photo passe par un
   canevas, en ressort en JPEG, et entre dans le fichier telle quelle. Aucune
   métadonnée d'auteur ni de logiciel n'y est posée. */
(function (window, document) {
  "use strict";

  var PIECES = {
    identite: { lib: "de la pièce d'identité", motif: /pi[eè]ce d.identit[eé]/i, fichier: "piece d'identite" },
    vitale: { lib: "de la carte Vitale", motif: /carte vitale/i, fichier: "carte Vitale" },
    permis: { lib: "du permis de conduire", motif: /permis de conduire/i, fichier: "permis de conduire" },
    titre: { lib: "du titre de séjour", motif: /titre de s[eé]jour/i, fichier: "titre de sejour" },
  };

  function sansAccent(s) {
    try { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, ""); } catch (e) { return String(s || ""); }
  }
  function nomFichier(qui, quoi) {
    return sansAccent(qui + " - " + quoi).replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() + ".pdf";
  }
  /* Le recto avant le verso, puis le plus récent d'abord. */
  function rang(d) { var n = String(d.nom || ""); return /verso/i.test(n) ? 1 : 0; }

  function choisir(L, motif) {
    var bons = (L || []).filter(function (d) {
      var n = String(d.nom || "");
      return motif.test(n) && !/remplac[ée]e/i.test(n);
    });
    bons.sort(function (a, b) {
      var r = rang(a) - rang(b); if (r) return r;
      return String(b.le || b.date || "") < String(a.le || a.date || "") ? -1 : 1;
    });
    /* Une seule photo par face : la plus récente. */
    var vus = {};
    return bons.filter(function (d) {
      var f = /verso/i.test(d.nom) ? "verso" : (/recto/i.test(d.nom) ? "recto" : "autre:" + d.id);
      if (vus[f]) return false; vus[f] = 1; return true;
    });
  }

  function enJpeg(blob) {
    return new Promise(function (ok, ko) {
      var u = URL.createObjectURL(blob), im = new Image();
      im.onload = function () {
        var w = im.naturalWidth, h = im.naturalHeight, max = 2400, k = Math.min(1, max / Math.max(w, h));
        w = Math.round(w * k); h = Math.round(h * k);
        var c = document.createElement("canvas"); c.width = w; c.height = h;
        var x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, w, h); x.drawImage(im, 0, 0, w, h);
        URL.revokeObjectURL(u);
        c.toBlob(function (b) {
          if (!b) { ko(new Error("image")); return; }
          b.arrayBuffer().then(function (a) { ok({ octets: new Uint8Array(a), l: w, h: h }); }, ko);
        }, "image/jpeg", 0.9);
      };
      im.onerror = function () { URL.revokeObjectURL(u); ko(new Error("image")); };
      im.src = u;
    });
  }

  /* Un PDF d'une page A4 par image. */
  function pdf(images) {
    var enc = new TextEncoder(), morceaux = [], taille = 0, positions = [];
    function ecrire(x) { var o = typeof x === "string" ? enc.encode(x) : x; morceaux.push(o); taille += o.length; }
    function objet(n, corps) { positions[n] = taille; ecrire(n + " 0 obj\n"); corps(); ecrire("\nendobj\n"); }
    var n = images.length, A4L = 595.28, A4H = 841.89, marge = 28;
    ecrire("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
    var kids = [];
    for (var i = 0; i < n; i++) kids.push((3 + i * 3) + " 0 R");
    objet(1, function () { ecrire("<< /Type /Catalog /Pages 2 0 R >>"); });
    objet(2, function () { ecrire("<< /Type /Pages /Kids [" + kids.join(" ") + "] /Count " + n + " >>"); });
    images.forEach(function (im, i) {
      var p = 3 + i * 3, c = p + 1, x = p + 2;
      var k = Math.min((A4L - 2 * marge) / im.l, (A4H - 2 * marge) / im.h);
      var w = im.l * k, h = im.h * k, px = (A4L - w) / 2, py = A4H - marge - h;
      var flux = "q " + w.toFixed(2) + " 0 0 " + h.toFixed(2) + " " + px.toFixed(2) + " " + py.toFixed(2) + " cm /Im" + i + " Do Q";
      objet(p, function () {
        ecrire("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + A4L + " " + A4H + "] /Resources << /XObject << /Im" + i + " " + x +
          " 0 R >> >> /Contents " + c + " 0 R >>");
      });
      objet(c, function () { ecrire("<< /Length " + flux.length + " >>\nstream\n" + flux + "\nendstream"); });
      objet(x, function () {
        ecrire("<< /Type /XObject /Subtype /Image /Width " + im.l + " /Height " + im.h +
          " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + im.octets.length + " >>\nstream\n");
        ecrire(im.octets); ecrire("\nendstream");
      });
    });
    var total = 3 + n * 3, debutXref = taille;
    var xref = "xref\n0 " + total + "\n0000000000 65535 f \n";
    for (var j = 1; j < total; j++) xref += ("0000000000" + positions[j]).slice(-10) + " 00000 n \n";
    ecrire(xref + "trailer\n<< /Size " + total + " /Root 1 0 R >>\nstartxref\n" + debutXref + "\n%%EOF\n");
    return new Blob(morceaux, { type: "application/pdf" });
  }

  function donner(blob, nom) {
    var u = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = u; a.download = nom; a.setAttribute("data-sans-base", "1"); a.style.display = "none";
    document.body.appendChild(a); a.click();
    window.setTimeout(function () { URL.revokeObjectURL(u); a.remove(); }, 4000);
  }

  function extension(x, b) {
    var t = String((b && b.type) || x.type || ""), n = String(x.nom || "");
    var m = n.match(/\.([a-z0-9]{2,5})$/i);
    if (m) return m[1].toLowerCase();
    if (/png/i.test(t)) return "png";
    if (/pdf/i.test(t)) return "pdf";
    return "jpg";
  }
  /* LE CHOIX JPG OU PDF (11 décembre 2026). Demande : « tu mets les deux
     possibilités, soit en JPG, soit en PDF ; soit en Word si c'est des
     documents Word ». En JPG, chaque photo part telle qu'elle a été reçue,
     recto puis verso, sans être retouchée. */
  function telechargerPhotos(X, qui, P) {
    var n = 0;
    X.forEach(function (x, i) {
      var b = x.contenu instanceof Blob ? x.contenu : new Blob([x.contenu], { type: x.type || "" });
      var face = /verso/i.test(x.nom || "") ? " - verso" : (/recto/i.test(x.nom || "") ? " - recto" : (X.length > 1 ? " - " + (i + 1) : ""));
      var nom = nomFichier(qui, P.fichier + face).replace(/\.pdf$/, "." + extension(x, b));
      window.setTimeout(function () { donner(b, nom); }, i * 700);
      n++;
    });
    return { ok: true, dit: "Téléchargé : " + n + " photo" + (n > 1 ? "s" : "") + "." };
  }
  /* Une ou plusieurs images en un PDF (le coffre fort s'en sert). */
  function versPdf(blobs) {
    return blobs.reduce(function (pr, b) {
      return pr.then(function (acc) { return enJpeg(b).then(function (j) { acc.push(j); return acc; }, function () { return acc; }); });
    }, Promise.resolve([])).then(function (J) { return J.length ? pdf(J) : null; });
  }

  /* Rend une promesse : { ok, dit } pour que la page dise ce qui s'est passé. */
  function telecharger(sid, quoi, qui, format) {
    var P = PIECES[quoi];
    if (!P) return Promise.resolve({ ok: false, dit: "Pièce inconnue." });
    if (!window.Documents || !window.Documents.liste) return Promise.resolve({ ok: false, dit: "Le coffre fort n'est pas disponible sur cet appareil." });
    return window.Documents.liste("salarie-" + sid).then(function (L) {
      var D = choisir(L, P.motif);
      if (!D.length) return { ok: false, dit: "Aucune photo " + P.lib + " dans son coffre fort." };
      return Promise.all(D.map(function (d) { return window.Documents.lire(d.id); })).then(function (X) {
        X = X.filter(function (x) { return x && x.contenu; });
        if (format === "jpg") return telechargerPhotos(X, qui, P);
        var blobs = X.map(function (x) {
          return x.contenu instanceof Blob ? x.contenu : new Blob([x.contenu], { type: x.type || "" });
        });
        /* Un document déjà en PDF part tel quel. */
        var deja = blobs.filter(function (b, i) { return /pdf/i.test(b.type || X[i].type || "") || /\.pdf$/i.test(X[i].nom || ""); });
        var images = blobs.filter(function (b, i) { return deja.indexOf(b) < 0; });
        if (!images.length && deja.length) { donner(deja[0], nomFichier(qui, P.fichier)); return { ok: true, dit: "Téléchargé." }; }
        return images.reduce(function (pr, b) {
          return pr.then(function (acc) { return enJpeg(b).then(function (j) { acc.push(j); return acc; }, function () { return acc; }); });
        }, Promise.resolve([])).then(function (J) {
          if (!J.length) return { ok: false, dit: "La photo " + P.lib + " ne s'ouvre pas sur cet appareil." };
          donner(pdf(J), nomFichier(qui, P.fichier));
          return { ok: true, dit: "Téléchargé : " + J.length + " page" + (J.length > 1 ? "s" : "") + "." };
        });
      });
    }).catch(function () { return { ok: false, dit: "Le coffre fort n'a pas pu être lu." }; });
  }

  window.PiecesPdf = { telecharger: telecharger, choisir: choisir, PIECES: PIECES, versPdf: versPdf, donner: donner };
})(window, document);
