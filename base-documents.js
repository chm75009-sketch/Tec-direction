/* LA BASE DES DOCUMENTS, UNE PAR RUBRIQUE.

   POURQUOI CE FICHIER EXISTE

   Demande du 15 septembre 2026 : « tu dois créer une base de données dans
   chaque rubrique où tu stockes les documents pour au fur et à mesure les
   mettre à jour ». Jusqu'ici, un document déposé était lu puis oublié, et un
   document produit partait dans les téléchargements sans laisser de trace :
   la fois suivante, l'écran repartait de rien et l'utilisateur redéposait le
   même fichier.

   CE QU'ELLE GARDE

   Par rubrique (registre, document unique, règlement intérieur, base de
   données, et ainsi de suite), les fichiers déposés et les documents produits,
   avec leur nom, leur type, leur taille, la date et le contenu lui-même. Le
   dernier en date de chaque sorte se retrouve d'un appel.

   OÙ

   Dans IndexedDB, sur le poste, comme tout le reste de l'application : rien
   n'est envoyé. IndexedDB et non localStorage, parce qu'un PDF de quelques
   centaines de kilo-octets sature vite les cinq mégaoctets d'un localStorage,
   et qu'un registre de cinq pages en fait déjà 370.

   L'API

     Documents.enregistrer(rubrique, { nom, sorte, type, contenu })
     Documents.liste(rubrique)            -> [{ id, nom, sorte, type, taille, date }]
     Documents.lire(id)                   -> { ..., contenu }
     Documents.dernier(rubrique, sorte)   -> le plus récent, contenu compris
     Documents.supprimer(id)
     Documents.renommer(id, nom)          -> la ligne, sous son nouveau nom
     Documents.vider(rubrique)

   « sorte » vaut « depose » ou « produit » : ce que le client a remis, ou ce
   que l'application a écrit. Les deux ne se confondent jamais.

   LE CONTENU CHIFFRÉ SUR L'APPAREIL (4 décembre 2026)

   Sur le site du client, la base garde des pièces d'identité, des copies de
   permis, des photos. Elles étaient écrites en clair : qui tenait le
   téléphone déverrouillé les lisait avec les outils du navigateur, sans le
   mot de passe. Le verrou ne cache que les écrans.

   Quand une séance ouverte par le mot de passe porte la clé du dossier
   (sessionStorage « synchro-cle », ou « synchro-cle-parc » pour le chef de
   parc), le contenu de chaque document est chiffré en AES-GCM avant d'être
   écrit. La clé de chiffrement se tire de celle du dossier par HKDF-SHA256,
   avec l'information « documents-au-repos » et le sel fixe SEL_REPOS
   ci-dessous : un sel public et constant suffit ici, la clé du dossier étant
   déjà aléatoire et secrète ; il ne sert qu'à séparer cet usage des autres.
   Chaque document reçoit son propre vecteur de douze octets, tiré au hasard.

   La ligne garde en clair ce que la liste affiche : nom, type, taille (celle
   du contenu EN CLAIR, pour que l'empreinte du partage ne bouge pas), date,
   note. Le contenu devient un Blob « vecteur puis chiffré », et la ligne porte
   « chiffre: 1 ». lire() et dernier() rendent le contenu déchiffré, sous sa
   forme d'origine : une chaîne reste une chaîne, un fichier reste un fichier
   de même type.

   Sans clé (l'application du cabinet, qui n'a ni séance ni clé), rien ne
   change : les documents s'écrivent et se lisent en clair, comme avant. Un
   document chiffré lu sans clé revient sans contenu, avec le champ « erreur »
   qui dit pourquoi.

   Les documents encore en clair (ceux d'avant cette mise à jour) sont
   chiffrés sur place à la première page ouverte avec la clé. L'original n'est
   remplacé qu'une fois la version chiffrée vérifiée ; un échec le laisse en
   clair, et la page suivante réessaie.                                       */

(function (window) {
  "use strict";

  var NOM = "jurisprudence-documents";
  var MAGASIN = "documents";
  var VERSION = 1;
  var base = null;

  function ouvrir() {
    if (base) return Promise.resolve(base);
    return new Promise(function (ok, non) {
      if (!window.indexedDB) { non(new Error("Ce navigateur ne garde pas les documents.")); return; }
      var d = window.indexedDB.open(NOM, VERSION);
      d.onupgradeneeded = function () {
        var b = d.result;
        if (!b.objectStoreNames.contains(MAGASIN)) {
          var m = b.createObjectStore(MAGASIN, { keyPath: "id", autoIncrement: true });
          m.createIndex("rubrique", "rubrique", { unique: false });
          m.createIndex("rubrique_sorte", ["rubrique", "sorte"], { unique: false });
        }
      };
      d.onsuccess = function () { base = d.result; ok(base); };
      d.onerror = function () { non(d.error || new Error("Base des documents indisponible.")); };
    });
  }

  function transaction(mode) {
    return ouvrir().then(function (b) {
      return b.transaction(MAGASIN, mode).objectStore(MAGASIN);
    });
  }
  function promesse(req) {
    return new Promise(function (ok, non) {
      req.onsuccess = function () { ok(req.result); };
      req.onerror = function () { non(req.error); };
    });
  }

  /* LE CHIFFREMENT AU REPOS. */

  var CLE_SEANCE = "synchro-cle";
  var CLE_SEANCE_PARC = "synchro-cle-parc";
  var INFO_REPOS = "documents-au-repos";
  /* Le sel de HKDF : fixe, public, écrit ici une fois pour toutes. Le changer
     rendrait illisibles tous les documents déjà chiffrés. */
  var SEL_REPOS = "jurisprudence-documents|au-repos|2026-12-04";
  var MARQUES = ["chiffre", "genre", "typeContenu", "nomFichier", "modifie"];
  var ILLISIBLE = "Ce document est chiffré sur cet appareil. Il ne se lit que " +
    "dans une séance ouverte par le mot de passe du dossier.";

  function subtil() { return window.crypto && window.crypto.subtle ? window.crypto.subtle : null; }

  /* La clé de la séance : celle du dossier, ou celle du parc pour le chef de
     parc. Elle n'est jamais lue dans localStorage. */
  function cleDeSeance() {
    try {
      var ss = window.sessionStorage;
      if (!ss) return null;
      var role = ss.getItem("seance-role");
      if (!role) { try { role = window.localStorage.getItem("seance-role"); } catch (e) { role = null; } }
      return ss.getItem(role === "parc" ? CLE_SEANCE_PARC : CLE_SEANCE) || null;
    } catch (e) { return null; }
  }

  function deBase64(s) {
    var b = window.atob(s), t = new Uint8Array(b.length);
    for (var i = 0; i < b.length; i++) t[i] = b.charCodeAt(i);
    return t;
  }

  /* La clé de chiffrement des documents, tirée une fois par page et par clé. */
  var memo = { b64: null, cle: null };
  function cleRepos() {
    var b64 = cleDeSeance();
    var S = subtil();
    if (!b64 || !S) return Promise.resolve(null);
    if (memo.b64 === b64 && memo.cle) return memo.cle;
    memo.b64 = b64;
    memo.cle = Promise.resolve().then(function () {
      return S.importKey("raw", deBase64(b64), { name: "HKDF" }, false, ["deriveKey"]);
    }).then(function (base) {
      var enc = new TextEncoder();
      return S.deriveKey(
        { name: "HKDF", hash: "SHA-256", salt: enc.encode(SEL_REPOS), info: enc.encode(INFO_REPOS) },
        base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    }).catch(function () { memo.b64 = null; memo.cle = null; return null; });
    return memo.cle;
  }

  function estBlob(c) { return !!c && typeof c === "object" && typeof c.size === "number" && typeof c.arrayBuffer === "function"; }
  function blobEnOctets(b) {
    if (typeof b.arrayBuffer === "function") return b.arrayBuffer().then(function (a) { return new Uint8Array(a); });
    return new Promise(function (ok, non) {
      var f = new FileReader();
      f.onload = function () { ok(new Uint8Array(f.result)); };
      f.onerror = function () { non(f.error); };
      f.readAsArrayBuffer(b);
    });
  }
  function memesOctets(a, b) {
    if (a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  /* Le contenu d'une ligne en octets, avec ce qu'il faut pour le rendre sous
     sa forme d'origine. Ce qui n'est ni une chaîne ni un fichier n'est pas
     touché : la base n'en reçoit pas aujourd'hui. */
  function decrire(contenu) {
    if (typeof contenu === "string") {
      return Promise.resolve({ octets: new TextEncoder().encode(contenu), genre: "texte" });
    }
    if (!estBlob(contenu)) return Promise.resolve(null);
    var fichier = typeof window.File === "function" && contenu instanceof window.File;
    return blobEnOctets(contenu).then(function (o) {
      var r = { octets: o, genre: fichier ? "fichier" : "blob", typeContenu: String(contenu.type || "") };
      if (fichier) { r.nomFichier = String(contenu.name || ""); r.modifie = Number(contenu.lastModified) || 0; }
      return r;
    });
  }
  function rebatir(octets, l) {
    if (l.genre === "texte") return new TextDecoder().decode(octets);
    var type = String(l.typeContenu || "");
    if (l.genre === "fichier" && typeof window.File === "function") {
      try { return new window.File([octets], l.nomFichier || l.nom || "document", { type: type, lastModified: l.modifie || Date.now() }); }
      catch (e) {}
    }
    return new Blob([octets], { type: type });
  }

  function copie(l) {
    var o = {};
    Object.keys(l).forEach(function (k) { o[k] = l[k]; });
    return o;
  }

  /* SCELLER : la ligne telle qu'elle s'écrit, contenu chiffré. Sans clé, ou
     pour un contenu qu'on ne sait pas chiffrer, elle part telle quelle. Avec
     « verifier », la version chiffrée est déchiffrée et comparée avant d'être
     rendue : c'est ce que fait la migration, qui remplace un original. */
  function sceller(ligne, verifier) {
    if (!ligne || ligne.chiffre) return Promise.resolve(ligne);
    return cleRepos().then(function (k) {
      if (!k) return ligne;
      return decrire(ligne.contenu).then(function (dsc) {
        if (!dsc) return ligne;
        var S = subtil();
        var iv = window.crypto.getRandomValues(new Uint8Array(12));
        return S.encrypt({ name: "AES-GCM", iv: iv }, k, dsc.octets).then(function (c) {
          var tout = new Uint8Array(12 + c.byteLength);
          tout.set(iv); tout.set(new Uint8Array(c), 12);
          var verif = !verifier ? Promise.resolve(true)
            : S.decrypt({ name: "AES-GCM", iv: iv }, k, new Uint8Array(c)).then(function (r) {
                return memesOctets(new Uint8Array(r), dsc.octets);
              });
          return verif.then(function (bon) {
            if (!bon) throw new Error("Vérification du chiffrement en échec.");
            var l = copie(ligne);
            l.contenu = new Blob([tout], { type: "application/octet-stream" });
            l.chiffre = 1;
            l.genre = dsc.genre;
            if (dsc.genre !== "texte") l.typeContenu = dsc.typeContenu;
            if (dsc.genre === "fichier") { l.nomFichier = dsc.nomFichier; l.modifie = dsc.modifie; }
            return l;
          });
        });
      });
    });
  }

  /* OUVRIR : la ligne lue, contenu déchiffré, sans les marques du
     chiffrement. Une ligne en clair revient telle quelle. Sans la bonne clé,
     elle revient sans contenu, avec « erreur ». */
  function ouvrirLigne(ligne) {
    if (!ligne || !ligne.chiffre) return Promise.resolve(ligne);
    var nette = copie(ligne);
    MARQUES.forEach(function (k) { delete nette[k]; });
    var echec = function () {
      nette.contenu = null;
      nette.illisible = true;
      nette.erreur = ILLISIBLE;
      try { console.error(ILLISIBLE + " (" + (ligne.nom || "document") + ")"); } catch (e) {}
      return nette;
    };
    return cleRepos().then(function (k) {
      if (!k || !estBlob(ligne.contenu)) return echec();
      return blobEnOctets(ligne.contenu).then(function (t) {
        if (t.length < 13) throw new Error("trop court");
        return subtil().decrypt({ name: "AES-GCM", iv: t.slice(0, 12) }, k, t.slice(12));
      }).then(function (clair) {
        nette.contenu = rebatir(new Uint8Array(clair), ligne);
        return nette;
      }, echec);
    }, echec);
  }

  /* Le contenu est gardé sous sa forme : une chaîne pour un texte, un Blob
     pour un fichier. Rien n'est converti, donc rien n'est abîmé ; sur le site
     du client, il est en plus chiffré (voir en tête). */
  function enregistrer(rubrique, doc) {
    var d = doc || {};
    var contenu = d.contenu;
    var taille = 0;
    if (contenu && typeof contenu.size === "number") taille = contenu.size;
    else if (typeof contenu === "string") taille = contenu.length;
    var ligne = {
      rubrique: String(rubrique || "sans-rubrique"),
      sorte: d.sorte === "produit" ? "produit" : "depose",
      nom: String(d.nom || "document"),
      type: String(d.type || ""),
      taille: taille,
      date: new Date().toISOString(),
      note: String(d.note || ""),
      contenu: contenu,
    };
    /* Un chiffrement qui échoue ne fait pas perdre le document : il s'écrit
       en clair, et la migration le reprendra à la page suivante. */
    return sceller(ligne).catch(function () { return ligne; }).then(function (aEcrire) {
      return transaction("readwrite").then(function (m) {
        return promesse(m.add(aEcrire));
      });
    }).then(function (id) { ligne.id = id; return ligne; });
  }

  /* LA MIGRATION DES DOCUMENTS EN CLAIR.

     Une fois par page ouverte avec la clé. Chaque ligne en clair est chiffrée
     hors de la base, vérifiée, puis réécrite à la même place dans une
     transaction qui relit la ligne d'abord : si elle a été retirée, ou
     changée entre-temps, ou déjà chiffrée par un autre onglet, on n'y touche
     pas. La réécriture remplace l'original d'un seul coup : jusqu'à ce
     qu'elle réussisse, c'est l'original en clair qui reste. */
  var migration = null;
  function migrer() {
    if (migration) return migration;
    migration = cleRepos().then(function (k) {
      if (!k) return 0;
      return transaction("readonly").then(function (m) {
        return promesse(m.getAll());
      }).then(function (L) {
        var aFaire = (L || []).filter(function (l) {
          return l && !l.chiffre && (typeof l.contenu === "string" || estBlob(l.contenu));
        });
        var faits = 0;
        return aFaire.reduce(function (avant, l) {
          return avant.then(function () {
            return sceller(l, true).then(function (s) {
              if (!s || !s.chiffre) return;
              return transaction("readwrite").then(function (m) {
                return new Promise(function (ok) {
                  var g = m.get(l.id);
                  g.onerror = function () { ok(); };
                  g.onsuccess = function () {
                    var r = g.result;
                    if (!r || r.chiffre || r.date !== l.date || r.taille !== l.taille) { ok(); return; }
                    var n = copie(r);
                    ["contenu"].concat(MARQUES).forEach(function (c) {
                      if (s[c] !== undefined) n[c] = s[c];
                    });
                    var p = m.put(n);
                    p.onerror = function () { ok(); };
                    p.onsuccess = function () { faits++; ok(); };
                  };
                });
              });
            }).catch(function () { /* laissé en clair, repris à la page suivante */ });
          });
        }, Promise.resolve()).then(function () { return faits; });
      });
    }).catch(function () { return 0; }).then(function (n) {
      migration = null;
      return n;
    });
    return migration;
  }

  function sansContenu(l) {
    return { id: l.id, rubrique: l.rubrique, sorte: l.sorte, nom: l.nom,
      type: l.type, taille: l.taille, date: l.date, note: l.note };
  }

  function liste(rubrique) {
    return transaction("readonly").then(function (m) {
      return promesse(m.index("rubrique").getAll(String(rubrique)));
    }).then(function (r) {
      return (r || []).map(sansContenu).sort(function (a, b) {
        return a.date < b.date ? 1 : (a.date > b.date ? -1 : 0);
      });
    });
  }

  /* La ligne telle qu'elle est dans la base, contenu chiffré compris. */
  function lireBrut(id) {
    return transaction("readonly").then(function (m) { return promesse(m.get(Number(id))); });
  }
  function lire(id) {
    return lireBrut(id).then(ouvrirLigne);
  }

  /* TOUTES LES RUBRIQUES QUI PORTENT QUELQUE CHOSE.

     La vitrine listait des rubriques inscrites en dur dans son code : un
     écran ajouté plus tard, comme les notes de service, y déposait ses
     documents sans que personne ne puisse les retrouver. Elle demande
     maintenant à la base ce qu'elle contient. Mesuré le 15 septembre 2026. */
  function rubriques() {
    /* getAllKeys() sur un index rend les clés PRIMAIRES des enregistrements,
       non les valeurs de l'index : la première version rendait « 1 », « 2 »,
       « 3 », et la vitrine restait vide. Un curseur de clés en « nextunique »
       donne chaque rubrique une fois, sans charger aucun contenu. */
    return transaction("readonly").then(function (m) {
      return new Promise(function (ok, non) {
        var out = [];
        var req = m.index("rubrique").openKeyCursor(null, "nextunique");
        req.onsuccess = function () {
          var c = req.result;
          if (!c) { ok(out); return; }
          out.push(String(c.key));
          c.continue();
        };
        req.onerror = function () { non(req.error); };
      });
    }).catch(function () { return []; });
  }

  function dernier(rubrique, sorte) {
    return transaction("readonly").then(function (m) {
      return promesse(m.index("rubrique").getAll(String(rubrique)));
    }).then(function (r) {
      var L = (r || []).filter(function (x) { return !sorte || x.sorte === sorte; });
      L.sort(function (a, b) { return a.date < b.date ? 1 : (a.date > b.date ? -1 : 0); });
      return ouvrirLigne(L[0] || null);
    });
  }

  /* UNE PIÈCE RETIRÉE REVENAIT À LA RECONNEXION.

     Le dossier du client repose ses pièces à chaque entrée, en sautant celles
     dont le nom est déjà dans la base : une pièce retirée n'y était plus, donc
     elle rentrait de nouveau, et le geste de l'utilisatrice était défait sans
     un mot. Relevé le 26 septembre 2026.

     Les noms retirés sont donc gardés sur le poste, et la repose les saute.
     « Rendre la pièce » les oublie, un par un : rien n'est définitif. */
  var CLE_RETIRES = "documents-retires";
  function retires() {
    try { return JSON.parse(window.localStorage.getItem(CLE_RETIRES) || "[]") || []; }
    catch (e) { return []; }
  }
  function garderRetires(L) {
    try { window.localStorage.setItem(CLE_RETIRES, JSON.stringify(L)); } catch (e) {}
  }
  function estRetire(nom) {
    var n = String(nom == null ? "" : nom).trim();
    return !!n && (retires().indexOf(n) >= 0 || renommes().indexOf(n) >= 0);
  }
  function noterRetire(nom) {
    var n = String(nom == null ? "" : nom).trim();
    if (!n) return;
    var L = retires();
    if (L.indexOf(n) < 0) { L.push(n); garderRetires(L); }
  }
  function rendre(nom) {
    var n = String(nom == null ? "" : nom).trim();
    garderRetires(retires().filter(function (x) { return x !== n; }));
  }

  /* RENOMMER UNE PIÈCE (27 novembre 2026). « Mes documents » n'offrait que
     voir, télécharger et retirer : un fichier mal nommé le restait. La ligne
     garde son identifiant, sa rubrique, sa date et son contenu ; seul le nom
     change.

     L'ancien nom est gardé à part : le dossier du client repose ses pièces
     en sautant celles dont le nom est déjà là, et une pièce renommée, qui ne
     porte plus son nom d'origine, serait sinon rentrée une seconde fois.
     Ces noms ne vont pas dans la liste des pièces retirées : la pièce n'est
     pas retirée, elle a changé de nom. */
  var CLE_RENOMMES = "documents-renommes";
  function renommes() {
    try { return JSON.parse(window.localStorage.getItem(CLE_RENOMMES) || "[]") || []; }
    catch (e) { return []; }
  }
  function renommer(id, nom) {
    var n = String(nom == null ? "" : nom).trim();
    if (!n) return Promise.reject(new Error("Le nom est vide."));
    /* La lecture et la réécriture se suivent dans la même transaction, par
       leurs rappels directs : une promesse entre les deux laisserait certains
       navigateurs fermer la transaction avant la réécriture. */
    return transaction("readwrite").then(function (m) {
      return new Promise(function (ok, non) {
        var g = m.get(Number(id));
        g.onerror = function () { non(g.error); };
        g.onsuccess = function () {
          var l = g.result;
          if (!l) { non(new Error("Ce document n'est plus dans la base.")); return; }
          var avant = String(l.nom || "").trim();
          l.nom = n;
          var p = m.put(l);
          p.onerror = function () { non(p.error); };
          p.onsuccess = function () {
            if (avant && avant !== n) {
              var L = renommes();
              if (L.indexOf(avant) < 0) {
                L.push(avant);
                try { window.localStorage.setItem(CLE_RENOMMES, JSON.stringify(L)); } catch (e) {}
              }
            }
            ok(sansContenu(l));
          };
        };
      });
    });
  }

  function supprimer(id) {
    /* Le nom se lit avant la suppression : après, il n'y a plus rien à lire. */
    return lireBrut(id).then(function (d) {
      if (d && d.nom) noterRetire(d.nom);
    }).catch(function () {}).then(function () {
      return transaction("readwrite").then(function (m) { return promesse(m.delete(Number(id))); });
    });
  }

  function vider(rubrique) {
    return transaction("readwrite").then(function (m) {
      return promesse(m.index("rubrique").getAllKeys(String(rubrique))).then(function (cles) {
        return Promise.all((cles || []).map(function (k) { return promesse(m.delete(k)); }));
      });
    });
  }

  /* De quoi écrire une ligne lisible : « registre-tec.pdf, déposé le 15
     septembre 2026, 363 Ko ». */
  var MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet",
    "août", "septembre", "octobre", "novembre", "décembre"];
  function enFrancais(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso || "");
    return (d.getDate() === 1 ? "1er" : d.getDate()) + " " + MOIS[d.getMonth()] + " " +
      d.getFullYear() + " à " + ("0" + d.getHours()).slice(-2) + " h " + ("0" + d.getMinutes()).slice(-2);
  }
  function poids(n) {
    if (!n) return "";
    if (n < 1024) return n + " o";
    if (n < 1024 * 1024) return Math.round(n / 1024) + " Ko";
    return (n / (1024 * 1024)).toFixed(1).replace(".", ",") + " Mo";
  }

  /* L'ACCROCHAGE AUTOMATIQUE.

     Un écran n'a rien à écrire pour garder ses documents : tout fichier
     déposé dans un champ de dépôt de la page, et tout document que
     l'application fait télécharger, entrent dans la base sous la rubrique de
     la page. Les écrans qui veulent nommer eux-mêmes leur rubrique posent
     window.RUBRIQUE_DOCS avant de charger ce fichier. */
  function rubriqueDeLaPage() {
    if (window.RUBRIQUE_DOCS) return String(window.RUBRIQUE_DOCS);
    var f = String(location.pathname || "").split("/").pop() || "accueil";
    return f.replace(/\.html?$/i, "").replace(/^$/, "accueil");
  }

  function accrocher() {
    if (!window.indexedDB) return;
    var r = rubriqueDeLaPage();

    /* Les dépôts. En capture, pour passer avant le gestionnaire de l'écran. */
    document.addEventListener("change", function (ev) {
      var el = ev.target;
      if (!el || el.tagName !== "INPUT" || el.type !== "file") return;
      /* Un écran qui enregistre lui-même son dépôt, pour y joindre une note,
         porte cette marque : sans elle, le fichier entrerait deux fois. */
      if (el.hasAttribute("data-sans-base")) return;
      var f = el.files && el.files[0];
      if (!f) return;
      enregistrer(r, { nom: f.name, sorte: "depose", type: f.type || "", contenu: f })
        .catch(function () {});
    }, true);

    /* LES PRODUCTIONS, TOUTES, PAR LE SEUL GESTE QU'ELLES PARTAGENT.

       Enrober les deux générateurs ne suffisait pas : un PDF, un zip, un
       fichier produit par un écran qui n'en passe pas par eux repartait dans
       les téléchargements sans laisser de trace. Or tout téléchargement, d'où
       qu'il vienne, finit par le clic sur un lien porteur de « download ».
       C'est donc là qu'on écoute, en capture, et l'on garde le fichier quel
       que soit son format : Word, classeur, PDF, image, archive.
       Demande du 16 septembre 2026 : « la base doit recevoir tout type de
       document, dès qu'il est téléchargé il sera dans la base ». */
    document.addEventListener("click", function (ev) {
      var a = ev.target && ev.target.closest ? ev.target.closest("a[download]") : null;
      if (!a) return;
      if (a.hasAttribute("data-sans-base")) return;   /* un fichier qui SORT de la base n'y rentre pas une seconde fois */
      var href = a.getAttribute("href") || "";
      if (!href) return;
      var interne = /^blob:/i.test(href) || /^data:/i.test(href) ||
        (a.href && a.href.indexOf(location.origin) === 0);
      if (!interne) return;                       /* un lien vers l'extérieur n'est pas un document produit */
      var nom = a.getAttribute("download") || (a.href.split("/").pop() || "document");
      var url = a.href;
      /* Un même fichier cliqué deux fois de suite ne rentre qu'une fois. */
      if (accrocher.__dernier === nom + "|" + url) return;
      accrocher.__dernier = nom + "|" + url;
      setTimeout(function () {
        fetch(url).then(function (rep) { return rep.blob(); }).then(function (blob) {
          return enregistrer(r, { nom: nom, sorte: "produit", type: blob.type || "", contenu: blob });
        }).catch(function () { /* garder un document ne doit jamais gêner son téléchargement */ });
      }, 0);
    }, true);
  }

  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", accrocher);
  else accrocher();

  /* Les documents encore en clair se chiffrent, quand la séance porte la
     clé : après l'affichage, pour ne pas retarder la page. */
  if (cleDeSeance() && window.indexedDB) {
    window.setTimeout(function () { migrer(); }, 300);
  }

  window.Documents = {
    enregistrer: enregistrer, liste: liste, lire: lire, dernier: dernier,
    supprimer: supprimer, vider: vider, rubriques: rubriques, renommer: renommer,
    /* Les pièces retirées : le dossier du client les saute à la repose, et
       « Rendre la pièce » les oublie. */
    estRetire: estRetire, retires: retires, rendre: rendre,
    enFrancais: enFrancais, poids: poids,
    disponible: function () { return !!window.indexedDB; },
    rubriqueDeLaPage: rubriqueDeLaPage,
    /* Le chiffrement au repos, pour le partage (synchro.js), qui lit et écrit
       les lignes lui-même : « ouvrir » rend une ligne lue avec son contenu en
       clair, « sceller » rend la ligne à écrire, contenu chiffré si la séance
       porte la clé. « migrer » chiffre les documents encore en clair. */
    auRepos: { ouvrir: ouvrirLigne, sceller: sceller, migrer: migrer, actif: function () { return !!cleDeSeance(); } },
  };
})(window);
