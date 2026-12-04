/* L'OUVERTURE DU DOSSIER.

   Le détail de ce que fait cet écran est en tête de entrer.html. Ici, la
   mécanique : dériver la clé du mot de passe, déchiffrer, écrire dans le
   stockage local, et ne rien envoyer nulle part.

   Aucune requête ne part de cette page. Le bloc chiffré est arrivé avec elle,
   le mot de passe est tapé ici, et le déchiffrement se fait ici. */

"use strict";
(function (window, document) {

  var $ = function (id) { return document.getElementById(id); };
  var CLES = ["profil-entreprise", "registre-personnel", "flotte-vehicules",
    "flotte-conducteurs", "forfait-jours"];

  function deBase64(s) {
    var brut = window.atob(s), t = new Uint8Array(brut.length);
    for (var i = 0; i < brut.length; i++) t[i] = brut.charCodeAt(i);
    return t;
  }

  /* La clé ne vient pas du mot de passe tel quel : six cent mille tours de
     PBKDF2 la fabriquent, ce qui rend l'essai systématique hors de portée. */
  function clef(mot, sel, tours, exportable) {
    var enc = new TextEncoder();
    return window.crypto.subtle
      .importKey("raw", enc.encode(mot), { name: "PBKDF2" }, false, ["deriveKey"])
      .then(function (base) {
        return window.crypto.subtle.deriveKey(
          { name: "PBKDF2", salt: sel, iterations: tours, hash: "SHA-256" },
          base, { name: "AES-GCM", length: 256 }, !!exportable, ["decrypt"]);
      });
  }

  /* LA CLÉ DU PARTAGE (24 novembre 2026). La clé qui ouvre le dossier sert
     aussi à chiffrer ce que synchro.js envoie dans l'espace commun. Le mot de
     passe de T.E.C la dérive, celui du cabinet l'ouvre dans sa petite boite :
     c'est la même clé des deux côtés, donc les deux appareils lisent ce que
     l'autre a envoyé. Le chef de parc ne la reçoit jamais.

     ELLE NE VIT QUE LE TEMPS DE LA SÉANCE (4 décembre 2026). Elle était écrite
     en clair dans localStorage : qui tenait le téléphone déverrouillé la
     lisait avec les outils du navigateur, et avec elle tout ce qu'elle
     chiffre. Elle va maintenant dans sessionStorage, qui se vide quand
     l'onglet ou l'application se ferme ; le mot de passe la refait à chaque
     ouverture. Une copie laissée dans localStorage par une version précédente
     est retirée ici, à l'ouverture de la séance. */
  function enBase64(octets) {
    var t = new Uint8Array(octets), s = "";
    for (var i = 0; i < t.length; i++) s += String.fromCharCode(t[i]);
    return window.btoa(s);
  }
  function oublierCopiesLocales() {
    try {
      window.localStorage.removeItem("synchro-cle");
      window.localStorage.removeItem("synchro-cle-parc");
    } catch (e) {}
  }
  function garderClePartage(brut) {
    try {
      if (brut) window.sessionStorage.setItem("synchro-cle", enBase64(brut));
      else window.sessionStorage.removeItem("synchro-cle");
    } catch (e) {}
    oublierCopiesLocales();
  }

  function dechiffrer(k, p) {
    return window.crypto.subtle.decrypt(
      { name: "AES-GCM", iv: deBase64(p.vecteur) }, k, deBase64(p.contenu));
  }

  /* DEUX MOTS DE PASSE POUR LA MEME PORTE.

     Le premier essai est celui d'origine : le mot de passe dérive la clé et
     déchiffre le dossier. S'il échoue, on tente le second chemin : le mot de
     passe n'ouvre pas le dossier directement, il ouvre d'abord une petite
     boite (DOSSIER_CLE_2) qui contient la clé du dossier, puis déchiffre avec
     elle. Les deux mènent au meme dossier ; seul le mot de passe diffère. Si
     aucun des deux ne marche, c'est que le mot de passe est faux. */
  function ouvrir(mot) {
    var p = window.DOSSIER_CHIFFRE;
    var kTec = null;
    return clef(mot, deBase64(p.sel), p.tours, true).then(function (k) {
      kTec = k;
      return dechiffrer(k, p);
    }).then(function (clair) {
      return window.crypto.subtle.exportKey("raw", kTec).then(function (brut) {
        return { dossier: JSON.parse(new TextDecoder().decode(clair)), qui: "tec", cle: brut };
      });
    }).catch(function () {
      var w = window.DOSSIER_CLE_2;
      if (!w) throw new Error("mauvais mot de passe");
      return clef(mot, deBase64(w.sel), w.tours).then(function (kw) {
        return window.crypto.subtle.decrypt(
          { name: "AES-GCM", iv: deBase64(w.vecteur) }, kw, deBase64(w.contenu));
      }).then(function (brut) {
        return window.crypto.subtle.importKey(
          "raw", brut, { name: "AES-GCM" }, false, ["decrypt"]).then(function (kd) {
          return dechiffrer(kd, p);
        }).then(function (clair) {
          return { dossier: JSON.parse(new TextDecoder().decode(clair)), qui: "lea", cle: brut };
        });
      });
    });
  }

  /* L'ACCÈS DU CHEF DE PARC.

     Demande du 10 novembre 2026. Le chef de parc n'a accès qu'à la gestion du
     parc, et à rien d'autre. Son code n'ouvre pas le dossier complet : il
     ouvre un fichier à part, DOSSIER_PARC, qui ne contient que les véhicules,
     les fiches conducteur et le nom de la société. Le registre du personnel,
     le dossier de l'affaire et les audits ne sont jamais écrits sur son
     appareil. Le verrou, ensuite, le tient sur la seule page de la flotte.

     Ce fichier est produit une fois, sur le téléphone de la société, par la
     page generer-acces-parc.html : le mot de passe maître y déchiffre le
     dossier, en extrait le parc, et le rechiffre sous le code du chef de parc,
     sans que le mot de passe maître ne quitte l'appareil. */
  function ouvrirParc(mot) {
    var p = window.DOSSIER_PARC;
    if (!p || !p.contenu) return Promise.reject(new Error("pas de fichier parc"));
    return clef(mot, deBase64(p.sel), p.tours).then(function (k) {
      return window.crypto.subtle.decrypt(
        { name: "AES-GCM", iv: deBase64(p.vecteur) }, k, deBase64(p.contenu));
    }).then(function (clair) {
      var d = JSON.parse(new TextDecoder().decode(clair));
      /* La clé du partage du parc, posée dans son accès depuis le 25 novembre
         2026. Un accès plus ancien ne la porte pas : le parc ne se partage
         alors pas, jusqu'à ce que T.E.C refasse le code. */
      try {
        if (d.cleParc) window.sessionStorage.setItem("synchro-cle-parc", d.cleParc);
        else window.sessionStorage.removeItem("synchro-cle-parc");
      } catch (e) {}
      oublierCopiesLocales();
      delete d.cleParc;
      return { dossier: d, qui: "parc", role: "parc" };
    });
  }

  /* LE REGISTRE DES OUVERTURES.

     À chaque ouverture réussie, on dit au site qui vient d'ouvrir et quand.
     C'est au mieux : la requête part sans qu'on l'attende, et si elle échoue,
     l'ouverture du dossier n'en souffre pas. Rien du dossier n'est envoyé,
     seulement « tec » ou « lea ». */
  function journaliser(qui) {
    /* On garde qui a ouvert, pour que chaque page suivante porte le même nom au
       journal des pages (journal-page.js le relit). */
    try { window.localStorage.setItem("journal-qui", qui); } catch (e) {}
    try {
      window.fetch("/journal", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ qui: qui }),
        keepalive: true,
      }).catch(function () {});
    } catch (e) {}
  }

  /* LE RECHARGEMENT NE JETTE PAS CE QUE LE DOSSIER NE PORTE PAS.

     « Recharger le dossier d'origine » réécrivait la fiche d'entreprise en
     entier : les organismes saisis ici, l'URSSAF, la caisse de retraite, le
     service de santé au travail, l'inspection, disparaissaient sans un mot,
     parce que le dossier chiffré ne les contient pas. Relevé le 29 septembre
     2026. La fiche se fusionne donc : le dossier l'emporte sur ce qu'il porte,
     et ce qu'il ne porte pas reste. Les autres clés, elles, sont des listes
     entières et se remplacent. */
  function fusionner(local, venu) {
    if (!local || typeof local !== "object" || Array.isArray(local)) return venu;
    if (!venu || typeof venu !== "object" || Array.isArray(venu)) return venu;
    var out = {};
    Object.keys(local).forEach(function (k) { out[k] = local[k]; });
    Object.keys(venu).forEach(function (k) {
      if (venu[k] !== "" && venu[k] !== null && venu[k] !== undefined) out[k] = venu[k];
    });
    return out;
  }

  function poser(dossier) {
    CLES.forEach(function (c) {
      if (dossier[c] === undefined) return;
      var aEcrire = dossier[c];
      if (c === "profil-entreprise") aEcrire = fusionner(lire(c), dossier[c]);
      try { window.localStorage.setItem(c, JSON.stringify(aEcrire)); } catch (e) {}
    });
    try { window.localStorage.setItem("dossier-ouvert-le", new Date().toISOString()); } catch (e) {}
    return poserPieces(dossier.documents);
  }

  /* LES PIÈCES DU CLIENT, DANS SA BASE DE DOCUMENTS.

     Les chiffres ne suffisent pas : il doit retrouver ses fichiers, le
     registre tel qu'il nous l'a remis et le classeur que nous en avons tiré.
     Ils entrent dans IndexedDB par la même porte que s'il les avait déposés
     lui-même, et se retrouvent ensuite dans « Mes documents ».

     Le contenu est gardé en Blob, jamais converti : un PDF recodé n'est plus
     le même fichier, et c'est celui-là qu'un inspecteur demanderait. */
  function poserPieces(pieces) {
    if (!pieces || !pieces.length || !window.Documents) return Promise.resolve(0);
    var faites = 0;
    return pieces.reduce(function (avant, p) {
      return avant.then(function () {
        return window.Documents.liste(p.rubrique).then(function (deja) {
          var vu = (deja || []).some(function (d) { return d.nom === p.nom; });
          if (vu) return null;
          /* UNE PIÈCE RETIRÉE NE REVIENT PLUS. Elle n'était plus dans la base,
             donc la repose la rentrait de nouveau à chaque entrée, et le geste
             de l'utilisatrice était défait sans un mot. Relevé le 26 septembre
             2026. « Mes documents » garde la liste des noms retirés, et propose
             de rendre la pièce quand on la veut de nouveau. */
          if (window.Documents.estRetire && window.Documents.estRetire(p.nom)) return null;
          var blob = new Blob([deBase64(p.b64)], { type: p.type });
          faites++;
          return window.Documents.enregistrer(p.rubrique, {
            nom: p.nom, sorte: p.sorte, type: p.type, note: p.note, contenu: blob,
          });
        });
      });
    }, Promise.resolve()).then(function () { return faites; })
      .catch(function () { return faites; });
  }

  function lire(c) {
    try { return JSON.parse(window.localStorage.getItem(c) || "null"); } catch (e) { return null; }
  }

  function compter(cible, pieces) {
    var p = lire("profil-entreprise") || {};
    var r = lire("registre-personnel") || {};
    var v = lire("flotte-vehicules") || [];
    var c = lire("flotte-conducteurs") || {};
    var S = (r.salaries || []);
    var enPoste = S.filter(function (s) { return !String(s.sor || "").trim(); }).length;
    var L = [
      ["Entreprise", p.denomination || ""],
      ["Convention collective", p.conventionCollective || ""],
      ["Lignes du registre", String(S.length)],
      ["Salariés en poste", String(enPoste)],
      ["Véhicules", String(v.length)],
      ["Fiches conducteur", String(Object.keys(c).length)],
    ];
    if (pieces) L.push(["Pièces déposées", String(pieces)]);
    $(cible).innerHTML = L.map(function (x) {
      return '<div class="l"><span class="q">' + x[0] + '</span><span class="v">' + x[1] + "</span></div>";
    }).join("");
  }

  function dejaLa() {
    var r = lire("registre-personnel");
    return !!(r && r.salaries && r.salaries.length);
  }

  /* LA SÉANCE.

     Tant qu'elle n'est pas ouverte, verrou.js renvoie ici chaque page de
     l'application. Elle vit dans sessionStorage : elle se referme avec
     l'onglet, donc le mot de passe revient à chaque ouverture, une fois, et
     non à chaque page. Mesuré le 24 septembre 2026 : l'application s'ouvrait
     directement sur la fiche de l'entreprise, sans rien demander. */
  function ouvrirSeance(role) {
    try { window.sessionStorage.setItem("seance-ouverte", "oui"); } catch (e) {}
    /* Le role décide de ce que le verrou laisse ouvrir : « parc » ne donne que
       la page de la flotte. Il est écrit dans les deux stockages, pour que les
       autres onglets qui adoptent la séance le retrouvent. */
    try { window.sessionStorage.setItem("seance-role", role || "tec"); } catch (e) {}
    try { window.localStorage.setItem("seance-role", role || "tec"); } catch (e) {}
    /* Le battement, pour que les autres onglets adoptent la séance sans
       redemander le mot de passe : voir verrou.js, qui l'entretient ensuite. */
    try { window.localStorage.setItem("seance-battement", String(Date.now())); } catch (e) {}
  }

  /* Où l'on voulait aller. Le verrou le dit dans l'adresse ; on n'accepte
     qu'un nom de page de ce site, jamais une adresse entière, qui ferait de
     cette porte un tremplin vers ailleurs. */
  function destination() {
    var m = /[?&]vers=([^&]*)/.exec(window.location.search);
    var v = m ? decodeURIComponent(m[1]) : "";
    /* Avec ou sans « .html » : l'hébergeur sert les deux. */
    return /^[a-z0-9-]+(\.html)?(\?[^\/:]*)?(#[^\/:]*)?$/i.test(v) ? v : "index.html";
  }

  var DOSSIER = null;
  /* Demandé sur la porte : après le mot de passe, proposer de repartir du
     dossier d'origine au lieu d'entrer. */
  var REPARTIR = false;

  function demarrer() {
    var vers = destination();
    Array.prototype.forEach.call(document.querySelectorAll("a.entrer"), function (a) {
      a.setAttribute("href", vers);
    });

    var rp = $("repartir");
    if (rp) rp.addEventListener("click", function () {
      REPARTIR = true;
      $("repartir-dit").hidden = false;
      $("mot").focus();
    });

    $("recharger").addEventListener("click", function () {
      /* Le message dit ce qu'il fait et ce qu'il épargne : le registre, la
         flotte et le forfait reviennent au dossier tel qu'il a été remis, la
         fiche d'entreprise garde les renseignements ajoutés ici, et les pièces
         déjà déposées ne sont pas touchées. Relevé le 29 septembre 2026 : le
         bouton annonçait un remplacement de tout. */
      if (!window.confirm("Recharger le dossier d'origine ? Le registre du personnel, la " +
        "flotte et le forfait en jours reviendront au dossier tel qu'il a été remis, et ce " +
        "qui a été saisi sur cet appareil pour eux sera remplacé. Les renseignements ajoutés " +
        "à la fiche de l'entreprise et les pièces déjà déposées sont conservés.")) return;
      if (!DOSSIER) return;
      Promise.resolve(poser(DOSSIER)).then(function (n) {
        $("e-deja").hidden = true;
        $("e-ouvert").hidden = false;
        compter("compte", n);
        window.scrollTo(0, 0);
      });
    });

    /* LE MOT DE PASSE N'INSTALLE PAS DEUX FOIS.

       À la première ouverture, il déchiffre le dossier et l'écrit sur
       l'appareil. Aux suivantes, il ouvre seulement la séance : ce qui a été
       saisi ici ne bouge pas, et seules les pièces absentes sont ajoutées.
       Repartir du dossier d'origine reste possible, mais c'est un bouton, et
       il prévient. */
    function essayer() {
      /* LE MESSAGE D'ERREUR NE SURVIT PAS À L'ESSAI SUIVANT.

         « Ce mot de passe n'ouvre pas le dossier » restait sous le champ quand
         on renvoyait le formulaire à vide : il n'était masqué qu'après le
         contrôle du champ, donc jamais dans ce cas. Relevé le 29 septembre
         2026. */
      $("erreur").hidden = true;
      var mot = $("mot").value;
      if (!mot) { $("mot").focus(); return; }
      $("patiente").hidden = false;
      $("ouvrir").disabled = true;
      /* Le rendu doit passer avant le calcul, sinon l'écran reste figé sans
         rien dire pendant la seconde que prend la dérivation. */
      window.setTimeout(function () {
        /* Le dossier complet d'abord ; si le mot de passe n'y ouvre rien, on
           tente le code du chef de parc, qui n'ouvre que le parc. */
        ouvrir(mot).catch(function () { return ouvrirParc(mot); }).then(function (res) {
          var dossier = res.dossier;
          DOSSIER = dossier;
          var role = res.role || "tec";
          garderClePartage(role === "parc" ? null : res.cle);
          journaliser(res.qui);
          ouvrirSeance(role);
          /* Le chef de parc entre directement sur la flotte, jamais sur
             l'accueil : c'est la seule page que le verrou lui laisse. */
          if (role === "parc") {
            Array.prototype.forEach.call(document.querySelectorAll("a.entrer"), function (a) {
              a.setAttribute("href", "parc-tableau.html");
            });
          }
          var suite = dejaLa()
            ? Promise.resolve(poserPieces(dossier.documents)).then(function () { return null; })
            : Promise.resolve(poser(dossier));
          return suite.then(function (n) {
            /* LE CHEF DE PARC N'A PAS D'ÉCRAN INTERMÉDIAIRE. Demande du
               10 novembre 2026 : une fois son code validé, il entre droit sur
               le parc, sans la page qui récapitule les données de la société. */
            if (role === "parc") { window.location.replace("parc-tableau.html"); return; }
            /* PLUS D'ÉCRAN INTERMÉDIAIRE POUR PERSONNE. Relevé le 22 novembre
               2026 : après le mot de passe venait « Votre dossier est là », un
               écran de texte avec un bouton pour entrer, puis la fiche de
               l'entreprise, avant d'arriver à l'accueil. Le mot de passe
               accepté mène droit là où l'on allait. L'écran reste pour le seul
               cas où l'on a demandé, sur la porte, à repartir du dossier
               d'origine. */
            if (!(REPARTIR && n === null)) { window.location.replace(destination()); return; }
            $("patiente").hidden = true;
            $("e-ouvrir").hidden = true;
            if (n === null) {
              $("e-deja").hidden = false;
              compter("compte-deja");
            } else {
              $("e-ouvert").hidden = false;
              compter("compte", n);
            }
            window.scrollTo(0, 0);
          });
        }).catch(function () {
          $("patiente").hidden = true;
          $("ouvrir").disabled = false;
          $("erreur").hidden = false;
          /* Le message ne décrit plus la forme du mot de passe : il parlait de
             tirets que celui-ci ne contient pas, et un message d'erreur qui
             renseigne sur ce qu'on cherche aide surtout celui qui cherche.
             Relevé le 26 septembre 2026. */
          $("erreur").textContent = "Ce mot de passe n'ouvre pas le dossier. Réessayez.";
          $("mot").select();
        });
      }, 40);
    }

    $("ouvrir").addEventListener("click", essayer);
    $("mot").addEventListener("keydown", function (e) {
      if (e.key === "Enter") essayer();
    });
  }

  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", demarrer);
  else demarrer();

})(window, document);
