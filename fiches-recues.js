/* LES FICHES REÇUES DES SALARIÉS (25 novembre 2026).

   Demande : un lien mis dans les groupes WhatsApp, le salarié remplit sa
   fiche sur son téléphone (photos et signature comprises), et T.E.C la reçoit
   ici, en tête de l'onglet « Conducteurs ». Un bouton la reporte dans la fiche
   du chauffeur.

   Ce module ne s'allume que sur le site de T.E.C, là où le dossier partagé
   existe (clé « synchro-cle » de la séance) et où le serveur sait recevoir les fiches
   (/fiches/...). Ailleurs, il ne fait rien.

   LE CHIFFREMENT. À l'activation, l'application crée une paire de clés
   (ECDH P-256). La clé publique part sur le serveur, avec l'empreinte du code
   donné aux salariés. La clé privée reste dans le dossier (« fiches-cle-
   privee ») : le partage la porte, chiffrée, chez T.E.C et chez le cabinet,
   et nulle part ailleurs. Le téléphone du salarié chiffre la fiche avec la clé
   publique ; seule la clé privée la rouvre.                                   */
(function () {
  "use strict";

  var ls = window.localStorage, S = window.crypto && window.crypto.subtle;
  if (!ls || !S || !window.fetch) return;
  /* Sur les pages sans cadre (accueil, salariés, documents), le module
     travaille sans rien afficher : il range les fiches arrivées. */
  var hote = document.getElementById("fiches-recues");
  /* LES FICHES À RANGER AVEC LES AUTRES LISTES (6 décembre 2026). Demande :
     la liste des fiches reçues pas encore rangées se range avec « à valider »
     et « à compléter », dans le volet des salariés. La page qui a ce second
     cadre l'y reçoit ; ailleurs, elle reste dans le cadre des fiches reçues. */
  /* Le 6 décembre 2026, deuxième demande : la liste va dans « Roulants » et
     dans « Non roulants », à côté de validées, à valider, à compléter et pas
     remplies. salaries.html y pose une place vide (data-ranger) ; ce module la
     remplit. hote2 est la liste des salariés qui les contient. */
  var hote2 = document.getElementById("sal-corps");
  /* LE CHEF DE PARC SANS ACCÈS AUX CONDUCTEURS (27 novembre 2026) : les fiches
     reçues portent l'identité, le numéro de sécurité sociale et les papiers
     des chauffeurs. Elles ne s'écrivent pas dans sa page, même dans l'onglet
     masqué ; le module continue seulement de les ranger. */
  try {
    var role = (window.sessionStorage && window.sessionStorage.getItem("seance-role")) || ls.getItem("seance-role");
    if (role === "parc" && ls.getItem("parc-conducteurs-visibles") !== "oui") { hote = null; hote2 = null; }
  } catch (e) {}
  /* La clé du dossier ne vit que le temps de la séance, dans sessionStorage
     (4 décembre 2026). */
  var brut64 = null;
  try { brut64 = window.sessionStorage.getItem("synchro-cle"); } catch (e) {}
  if (!brut64) return;

  var CLE_PRIV = "fiches-cle-privee", CLE_CODE = "fiches-code", CLE_FAITES = "fiches-reportees",
    CLE_RANGEES = "fiches-rangees", CLE_VERROU = "fiches-verrou";
  /* DEUX FICHES DU MÊME SALARIÉ (6 décembre 2026). Demande : quand un salarié
     a envoyé deux fiches, on compare. Mêmes réponses : une seule est gardée.
     Réponses différentes : les deux restent en attente, les différences
     montrées, jusqu'à ce que T.E.C ait vérifié ; aucune n'est rangée d'office,
     même quand l'autre l'a été. « fiches-a-verifier » tient ces fiches, et le
     partage la porte d'un appareil à l'autre. « fiches-urgences » tient, sur
     l'appareil, les fiches en attente qui déclarent un permis suspendu ou
     retiré : alerte-permis.js les affiche en tête des pages. */
  var CLE_VERIF = "fiches-a-verifier", CLE_URG = "fiches-urgences";
  var MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

  function ech(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function lire(k, d) { try { var v = JSON.parse(ls.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function garder(k, v) { try { ls.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function enFrancais(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
    if (!m) return "";
    var j = parseInt(m[3], 10);
    return (j === 1 ? "1er" : j) + " " + MOIS[parseInt(m[2], 10) - 1] + " " + m[1];
  }
  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (x) { return ("0" + x.toString(16)).slice(-2); }).join(""); }
  function deB64(s) { var b = window.atob(s), t = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) t[i] = b.charCodeAt(i); return t; }
  function sansAccent(s) {
    return String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "")
      .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  }

  /* Le jeton du dossier, calculé comme le partage le calcule. */
  var JETON = null;
  function jeton() {
    if (JETON) return Promise.resolve(JETON);
    var brut = deB64(brut64), et = new TextEncoder().encode("synchro-tec|");
    var t = new Uint8Array(et.length + brut.length); t.set(et); t.set(brut, et.length);
    return S.digest("SHA-256", t).then(function (h) { JETON = hex(h); return JETON; });
  }
  function appel(methode, chemin, corps) {
    return jeton().then(function (j) {
      var o = { method: methode, headers: { "x-synchro-jeton": j }, cache: "no-store" };
      if (corps) { o.body = JSON.stringify(corps); o.headers["content-type"] = "application/json"; }
      return fetch("/fiches/" + chemin, o);
    });
  }

  /* ─── la clé privée, et le déchiffrement ─── */
  var PRIV = null;
  function clePrivee() {
    if (PRIV) return Promise.resolve(PRIV);
    var j = lire(CLE_PRIV, null);
    if (!j) return Promise.resolve(null);
    return S.importKey("jwk", j, { name: "ECDH", namedCurve: "P-256" }, false, ["deriveKey"])
      .then(function (k) { PRIV = k; return k; });
  }
  function ouvrir(octets) {
    var t = new Uint8Array(octets);
    return clePrivee().then(function (priv) {
      return S.importKey("raw", t.slice(0, 65), { name: "ECDH", namedCurve: "P-256" }, false, [])
        .then(function (pub) {
          return S.deriveKey({ name: "ECDH", public: pub }, priv, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
        }).then(function (cle) {
          return S.decrypt({ name: "AES-GCM", iv: t.slice(65, 77) }, cle, t.slice(77));
        }).then(function (b) { return JSON.parse(new TextDecoder().decode(b)); });
    });
  }

  /* ─── l'activation du lien ─── */
  function codeAuHasard() {
    var A = "ABCDEFGHJKMNPQRSTUVWXYZ23456789", r = window.crypto.getRandomValues(new Uint8Array(8)), c = "";
    for (var i = 0; i < 8; i++) c += A.charAt(r[i] % A.length);
    return c;
  }
  function activer() {
    var code = codeAuHasard(), paire;
    return S.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveKey"]).then(function (p) {
      paire = p;
      return Promise.all([S.exportKey("jwk", p.privateKey), S.exportKey("jwk", p.publicKey),
        S.digest("SHA-256", new TextEncoder().encode(code))]);
    }).then(function (r) {
      return appel("PUT", "cle", { pub: r[1], code: hex(r[2]) }).then(function (rep) {
        /* LE LIEN EXISTE DÉJÀ (10 décembre 2026) : le serveur refuse d'en
           créer un second, qui rendrait illisibles les fiches en attente et
           ferait refuser le lien envoyé aux salariés. Rien n'est gardé ici :
           la clé arrive avec le partage du dossier. */
        if (rep.status === 409) throw new Error("deja");
        if (!rep.ok) throw new Error("serveur");
        garder(CLE_PRIV, r[0]); ls.setItem(CLE_CODE, code); PRIV = null;
      });
    });
  }
  function lien() {
    var c = ls.getItem(CLE_CODE) || "";
    return location.origin + "/fiche-chauffeur.html#c=" + c;
  }
  function lienGerant() { return location.origin + "/fiche-gerant.html#c=" + (ls.getItem(CLE_CODE) || ""); }

  /* ─── QUI A REMPLI, QUI NE L'A PAS FAIT (26 novembre 2026) ───

     Demande : savoir qui relancer. On part du registre du personnel, salariés
     présents. Un salarié a rempli quand sa fiche porte une fiche reçue, ou
     quand une fiche à son nom attend d'être rangée. Seuls ceux qui n'ont pas
     rempli sont listés, avec un bouton pour copier leurs noms. */
  function presents() {
    var reg = lire("registre-personnel", {}) || {};
    return (reg.salaries || []).filter(function (s) {
      return !String(s.sor || "").trim() && !String(s.sorAn || "").trim() && (String(s.nom || "").trim() || String(s.pre || "").trim());
    }).map(function (s) {
      var nom = (String(s.nom || "").trim() + " " + String(s.pre || "").trim()).trim();
      return { sid: sansAccent(nom) || "salarie", nom: nom, emp: String(s.emp || "").trim() };
    }).sort(function (a, b) { return a.nom.localeCompare(b.nom, "fr"); });
  }
  /* L'ÉTAT DE CHAQUE SALARIÉ, EN TROIS COULEURS (26 novembre 2026).
     Rouge : pas de fiche. Orange : une fiche nouvelle ou mise à jour, pas
     encore validée. Vert : validée par T.E.C ou le cabinet. Une fiche qui
     attend d'être rangée compte comme orange. */
  function etats() {
    var T = lire("flotte-conducteurs", {}), attendus = {};
    Object.keys(ETAT.resumes).forEach(function (id) {
      var r = ETAT.resumes[id], s = salarieDe(r, id);
      if (s) attendus[sansAccent(((s.nom || "") + " " + (s.pre || "")).trim())] = 1;
    });
    return presents().map(function (p) {
      var f = T[p.sid] || {}, e = "rouge";
      if (f.recue) e = (f.validee && f.validee.id === f.recue.id) ? "vert" : "orange";
      /* LES FICHES PERDUES LE 4 DÉCEMBRE, À PART (7 décembre 2026) : une fiche
         rétablie après sa perte, et pas encore validée, n'est ni remplie ni à
         vérifier comme les autres ; elle est à faire remplir de nouveau. */
      /* Même règle que la page des salariés : une fiche du 4 décembre ou
         d'avant, pas validée, est du lot perdu. */
      if (e === "orange" && f.recue && String(f.recue.le || "") <= "2026-12-04") e = "perdue";
      if (attendus[p.sid]) e = "orange";
      p.etat = e; p.f = f; return p;
    });
  }
  function nonRemplis() { return etats().filter(function (p) { return p.etat === "rouge"; }); }
  /* RELANCER SUR WHATSAPP D'UN CLIC (10 décembre 2026). Demande de ce jour :
     depuis la liste de ceux qui n'ont pas rempli, un clic ouvre WhatsApp sur
     la conversation du salarié, message et lien déjà écrits ; il ne reste qu'à
     appuyer sur Envoyer. Sur un ordinateur, l'application WhatsApp installée
     s'ouvre directement (whatsapp://) ; sur un téléphone, wa.me ouvre
     l'application. Le numéro est celui de sa fiche ; sans numéro, WhatsApp
     s'ouvre avec le message et l'on choisit le contact. */
  function numeroWa(tel) {
    var t = String(tel || "").trim(); if (!t) return "";
    var plus = t.charAt(0) === "+", d = t.replace(/\D/g, "");
    if (!d) return "";
    if (plus) return d;
    if (d.indexOf("00") === 0) return d.slice(2);
    if (d.length === 10 && d.charAt(0) === "0") return "33" + d.slice(1);
    return d;
  }
  function messageRelance(p) {
    var pre = String(((lire("registre-personnel", {}) || {}).salaries || []).filter(function (s) {
      return sansAccent(((s.nom || "") + " " + (s.pre || "")).trim()) === p.sid; }).map(function (s) { return s.pre || ""; })[0] || "").trim();
    var ent = "";
    try { var P = (window.Profil && window.Profil.lire) ? window.Profil.lire() : lire("profil-entreprise", {}); ent = String((P && P.denomination) || "").trim(); } catch (e) {}
    return "Bonjour" + (pre ? " " + pre : "") + ",\n\nMerci de remplir votre fiche salarié" + (ent ? " " + ent : "") +
      " sur votre téléphone, avec les photos de vos papiers. Cela prend quelques minutes :\n" + lien() + "\n\nMerci.";
  }
  function lienWhatsApp(p) {
    var n = numeroWa(p.f && p.f.tel), txt = encodeURIComponent(messageRelance(p));
    var ordi = !/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "");
    if (ordi) return "whatsapp://send?" + (n ? "phone=" + n + "&" : "") + "text=" + txt;
    return "https://wa.me/" + n + "?text=" + txt;
  }
  function boutonWhatsApp(p) {
    if (!lire(CLE_PRIV, null)) return "";
    var n = numeroWa(p.f && p.f.tel);
    return '<a class="fr-x fr-wa" href="' + ech(lienWhatsApp(p)) + '" target="_blank" rel="noopener" data-wa="' + ech(p.sid) + '"' +
      (n ? "" : ' title="Pas de numéro sur sa fiche : choisissez le contact dans WhatsApp"') + ">WhatsApp</a>";
  }
  function suivi() {
    var E = etats();
    if (!E.length) return "";
    var G = { orange: [], rouge: [], vert: [], perdue: [] };
    E.forEach(function (p) { G[p.etat].push(p); });
    function ligne(p) {
      var f = p.f, sous = p.emp;
      if (p.etat === "orange") sous = (f.maj && f.recue && f.maj.id === f.recue.id ? "mise à jour" : "nouvelle") +
        (f.recue ? " du " + enFrancais(f.recue.le) : ", en cours de rangement") + ", à vérifier";
      if (p.etat === "vert") sous = "validée le " + enFrancais(f.validee.le) + (f.validee.par ? " par " + f.validee.par : "");
      if (p.etat === "perdue") sous = "fiche du " + enFrancais(f.recue.le) + " perdue, à faire remplir de nouveau";
      if ((p.etat === "rouge" || p.etat === "perdue") && lire(CLE_PRIV, null) && !numeroWa(f.tel)) sous = (sous ? sous + " · " : "") + "pas de numéro sur sa fiche";
      var lienF = p.etat === "rouge" ? "<b>" + ech(p.nom) + "</b>"
        : '<a href="salaries.html?s=' + encodeURIComponent(p.sid) + '&v=fiche"><b>' + ech(p.nom) + "</b></a>";
      return '<li class="fr-' + p.etat + '"><i class="fr-pt"></i><span class="fr-qui">' + lienF +
        (sous ? "<span>" + ech(sous) + "</span>" : "") + "</span>" +
        /* UNE FICHE VALIDÉE NE SE SUPPRIME PLUS D'UN GESTE (27 novembre 2026) :
           à sa place, « Ouvrir » mène à sa fiche, où la modification, la
           suppression et la remise à zéro sont en haut, avec confirmation. */
        (p.etat === "vert" ? '<a class="fr-x fr-ouvrir" href="salaries.html?s=' + encodeURIComponent(p.sid) + '&v=fiche">Ouvrir</a>'
          : p.etat === "rouge" ? boutonWhatsApp(p)
          : p.etat === "perdue" ? boutonWhatsApp(p) + (f.recue ? '<button type="button" class="fr-x" data-fr="retirer" data-id="' + ech(f.recue.id) +
          '" data-sid="' + ech(p.sid) + '">Supprimer</button>' : "")
          : p.etat !== "rouge" && f.recue ? '<button type="button" class="fr-x" data-fr="retirer" data-id="' + ech(f.recue.id) +
          '" data-sid="' + ech(p.sid) + '">Supprimer</button>' : "") + "</li>";
    }
    function groupe(cle, titre, ouvert) {
      if (!G[cle].length) return "";
      var o = ETAT["g-" + cle];
      return '<details class="fr-g fr-g-' + cle + '" data-g="' + cle + '"' + ((o === undefined ? ouvert : o) ? " open" : "") + ">" +
        '<summary><i class="fr-pt"></i>' + titre + " (" + G[cle].length + ")</summary>" +
        '<ul class="fr-liste">' + G[cle].map(ligne).join("") + "</ul>" +
        /* Chaque liste se copie, pour l'envoyer ou la coller ailleurs. */
        '<button type="button" class="fr-b second" data-fr="copier-liste" data-g="' + cle + '">' +
        (cle === "rouge" ? "Copier la liste pour relancer" : "Copier la liste") + "</button>" +
        "</details>";
    }
    return '<p class="fr-st">Suivi des réponses</p>' +
      '<p class="fr-leg"><span class="fr-rouge"><i class="fr-pt"></i>pas encore remplie</span>' +
      '<span class="fr-orange"><i class="fr-pt"></i>nouvelle ou mise à jour, à vérifier</span>' +
      '<span class="fr-vert"><i class="fr-pt"></i>validée</span>' +
      (G.perdue.length ? '<span class="fr-perdue"><i class="fr-pt"></i>perdue le 4 décembre, à refaire</span>' : "") + "</p>" +
      '<p class="fr-compte"><b>' + (G.orange.length + G.vert.length) + " sur " + E.length + "</b> salarié" +
      (E.length > 1 ? "s ont" : " a") + " rempli leur fiche.</p>" +
      groupe("orange", "À vérifier", true) + groupe("rouge", "Pas encore remplie", false) +
      groupe("perdue", "Perdues le 4 décembre", false) + groupe("vert", "Validées", false);
  }

  /* Supprimer une fiche rangée. Si elle mettait à jour une fiche précédente,
     les valeurs d'avant reviennent et les photos remplacées reprennent leur
     nom ; sinon, ses réponses sortent de la fiche et ses pièces des
     documents. Pour une fiche d'essai, ou envoyée par erreur. */
  function renommer(d, nom) {
    return window.Documents.lire(d.id).then(function (x) {
      if (!x) return null;
      return window.Documents.enregistrer(x.rubrique, { nom: nom, sorte: x.sorte, type: x.type, contenu: x.contenu })
        .then(function () { return window.Documents.supprimer(d.id); });
    });
  }
  function retirer(id, sidDonne) {
    var R = lire(CLE_RANGEES, []), x = null;
    R.forEach(function (e) { if (e.id === id) x = e; });
    var sid = (x && x.sid) || sidDonne;
    if (!sid) return Promise.resolve();
    var T = lire("flotte-conducteurs", {}), f = T[sid] || {};
    var le = (f.recue && f.recue.id === id && f.recue.le) || (x && x.fait) || "";
    var maj = f.maj && f.maj.id === id ? f.maj : null;
    if (f.recue && f.recue.id === id) {
      if (maj) {
        (maj.changes || []).forEach(function (ch) { f[ch.k] = ch.avant; });
        (maj.ajouts || []).forEach(function (k) { delete f[k]; });
        f.recue = maj.precedente || null; if (!f.recue) delete f.recue;
        if (maj.valideeAvant) f.validee = maj.valideeAvant; else delete f.validee;
        delete f.maj;
      } else {
        CHAMPS_FICHE.forEach(function (k) { delete f[k]; });
        delete f.recue; delete f.validee; delete f.maj;
      }
      T[sid] = f; garder("flotte-conducteurs", T);
    }
    garder(CLE_RANGEES, R.filter(function (e) { return e.id !== id; }));
    var faites = lire(CLE_FAITES, {}); delete faites[id]; garder(CLE_FAITES, faites);
    appel("DELETE", "depot/" + id).catch(function () {});
    if (!window.Documents || !le) return Promise.resolve();
    var marque = "(" + enFrancais(le) + ")", rempl = " (remplacée le " + enFrancais(le) + ")";
    return window.Documents.liste("salarie-" + sid).then(function (L) {
      /* D'abord retirer les pièces de cette fiche, puis rendre leur nom aux
         anciennes : un document produit du même nom serait sinon confondu. */
      var P = L.filter(function (d) { var n = String(d.nom || ""); return n.indexOf(marque) >= 0 && n.indexOf("remplacée") < 0; })
        .map(function (d) { return window.Documents.supprimer(d.id); });
      return Promise.all(P).then(function () {
        if (!maj) return null;
        return L.filter(function (d) { return String(d.nom || "").indexOf(rempl) >= 0; }).reduce(function (pr, d) {
          return pr.then(function () { return renommer(d, String(d.nom).replace(rempl, "")); });
        }, Promise.resolve());
      });
    });
  }

  /* La suppression d'une fiche reçue, pour la page du salarié. */
  window.FichesRecues = { retirer: retirer, rendre: function () { if (typeof rendre === "function") rendre(); },
    /* La page des salariés se rouvre toute repliée (7 décembre 2026). */
    replier: function () {
      Object.keys(ETAT).forEach(function (k) { if (/^o-/.test(k)) delete ETAT[k]; });
      ETAT.ouvertes = {};
    } };

  /* ─── l'affichage ─── */
  var ETAT = { liste: [], resumes: {}, ouvertes: {}, fiches: {}, msg: "", coches: {}, doublons: {}, groupes: {} };

  function cleNom(r) { return sansAccent(((r.nom || "") + " " + (r.prenom || "")).trim()); }
  function isoDuJour(d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function propre(v) { return String(v == null ? "" : v).trim(); }
  /* Mêmes informations : toutes les réponses égales, sauf l'heure à laquelle
     l'information sur les données a été lue. */
  function memes(a, b) {
    var ca = (a && a.champs) || {}, cb = (b && b.champs) || {}, K = {};
    Object.keys(ca).concat(Object.keys(cb)).forEach(function (k) { K[k] = 1; });
    return Object.keys(K).every(function (k) { return k === "rgpdLu" || propre(ca[k]) === propre(cb[k]); });
  }
  function heureDe(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return enFrancais(iso);
    return enFrancais(isoDuJour(d)) + " à " + ("0" + d.getHours()).slice(-2) + " h " + ("0" + d.getMinutes()).slice(-2);
  }
  function suspenduDe(F) { return !!(F && F.champs && F.champs.suspendu === "oui"); }

  /* Toutes les fiches en attente sont ouvertes (une fois par page) : la
     comparaison et l'alerte du permis en ont besoin. */
  function analyser() {
    var faites = lire(CLE_FAITES, {});
    var att = ETAT.liste.filter(function (it) { return !faites[it.id]; });
    return att.reduce(function (pr, it) {
      return pr.then(function () { return chargerFiche(it.id).then(null, function () { return null; }); });
    }, Promise.resolve()).then(function () {
      var G = {};
      att.forEach(function (it) {
        var r = ETAT.resumes[it.id] || {};
        if (!r.nom || r.type === "gerant") return;
        var k = cleNom(r); (G[k] = G[k] || []).push(it);
      });
      var verif = lire(CLE_VERIF, {}), chg = false;
      ETAT.doublons = {}; ETAT.groupes = {};
      Object.keys(G).forEach(function (k) {
        var L = G[k];   /* du plus récent au plus ancien */
        if (L.length < 2) return;
        var lues = L.filter(function (it) { return ETAT.fiches[it.id] && !ETAT.fiches[it.id].erreur; });
        var tete = L[0];
        var pareilles = lues.length === L.length && L.slice(1).every(function (it) { return memes(ETAT.fiches[tete.id], ETAT.fiches[it.id]); });
        if (pareilles) { L.slice(1).forEach(function (it) { ETAT.doublons[it.id] = tete.id; }); return; }
        ETAT.groupes[k] = L;
        L.forEach(function (it) { if (!verif[it.id]) { verif[it.id] = isoDuJour(new Date()); chg = true; } });
      });
      if (chg) garder(CLE_VERIF, verif);
      var U = att.filter(function (it) { return !ETAT.doublons[it.id] && suspenduDe(ETAT.fiches[it.id]); }).map(function (it) {
        var c = ETAT.fiches[it.id].champs;
        return { id: it.id, nom: ((c.nom || "") + " " + (c.prenom || "")).trim(), quand: it.quand, retraitLe: c.retraitLe || "", retraitFin: c.retraitFin || "" };
      });
      garder(CLE_URG, U);
      if (window.AlertePermis && window.AlertePermis.rendre) window.AlertePermis.rendre();
    });
  }
  /* Une fiche tranchée (rangée ou supprimée) sort de la liste à vérifier. */
  function tranchee(id) {
    var v = lire(CLE_VERIF, {});
    if (v[id]) { delete v[id]; garder(CLE_VERIF, v); }
    var U = lire(CLE_URG, []);
    if (U.some(function (u) { return u.id === id; })) {
      garder(CLE_URG, U.filter(function (u) { return u.id !== id; }));
      if (window.AlertePermis && window.AlertePermis.rendre) window.AlertePermis.rendre();
    }
  }
  function enAttenteDeVerif(id) { return !!lire(CLE_VERIF, {})[id]; }

  /* LA LISTE DES FICHES EN ATTENTE. Un salarié qui a envoyé deux fiches aux
     réponses différentes y a deux lignes, une par fiche, chacune avec son
     heure d'envoi (demande du 6 décembre 2026 : « il faut laisser 2 fiches
     différentes, pas l'une dans l'autre »). Ses envois identiques plus
     anciens n'y paraissent pas. */
  var URG = '<span class="fr-urg">Permis suspendu ou retiré, déclaré</span>';
  /* Roulant ou non : la réponse de sa fiche. Sans réponse lisible, roulant. */
  function roulantDe(it) {
    var F = ETAT.fiches[it.id], c = (F && F.champs) || {};
    return c.roulant !== "non";
  }
  function dansGroupe(it, groupe) {
    if (!groupe) return true;
    return groupe === "roulant" ? roulantDe(it) : !roulantDe(it);
  }
  function listeAttente(faites, groupe) {
    var items = [];
    ETAT.liste.forEach(function (it) {
      var r = ETAT.resumes[it.id] || {};
      if (groupe && r.type === "gerant") return;
      /* Dans les listes des salariés, une fiche déjà rangée n'attend plus. */
      if (groupe && faites[it.id]) return;
      if (!ETAT.doublons[it.id] && dansGroupe(it, groupe)) items.push({ it: it });
    });
    if (!items.length) return { html: "", n: 0 };
    var horsRegistre = ETAT.liste.filter(function (it) {
      var r = ETAT.resumes[it.id] || {};
      return !faites[it.id] && r.nom && r.type !== "gerant" && !salarieDe(r, it.id) && !enAttenteDeVerif(it.id) && !ETAT.doublons[it.id] && dansGroupe(it, groupe);
    });
    var h = (groupe ? "" : '<p class="fr-st">Reçues, pas encore rangées</p>');
    if (horsRegistre.length) {
      /* CHOISIR QUI INSCRIRE (5 décembre 2026) : une case devant chaque
         salarié absent du registre, puis la sélection ou tous. */
      var n = horsRegistre.filter(function (it) { return ETAT.coches[it.id]; }).length;
      h += '<p class="fr-doux">Pas au registre : ' + horsRegistre.length + (horsRegistre.length > 1 ? " salariés" : " salarié") +
        ". Cochez ceux à inscrire, ou inscrivez-les tous. Leur ligne sera en rouge au registre : la date d\'entrée, l\'emploi et le contrat restent à compléter.</p>" +
        '<div class="fr-2"><button type="button" class="fr-b" data-fr="inscrire-coches"' + (groupe ? ' data-groupe="' + groupe + '"' : "") + (n ? "" : " disabled") + ">Inscrire la sélection" + (n ? " (" + n + ")" : "") + "</button>" +
        '<button type="button" class="fr-b second" data-fr="inscrire-tous"' + (groupe ? ' data-groupe="' + groupe + '"' : "") + '>Tout inscrire (' + horsRegistre.length + ")</button></div>";
    }
    h += items.map(function (x) { return ligneFiche(x.it, faites); }).join("");
    return { html: h, n: items.filter(function (x) { return !faites[x.it.id]; }).length };
  }
  function ligneFiche(it, faites) {
    var r = ETAT.resumes[it.id] || {};
    var nom = r.nom ? (r.nom + " " + (r.prenom || "")) : "Fiche reçue";
    var fois = 1 + Object.keys(ETAT.doublons).filter(function (d) { return ETAT.doublons[d] === it.id; }).length;
    var verif = !faites[it.id] && enAttenteDeVerif(it.id);
    var k = r.nom ? cleNom(r) : "", G = k && ETAT.groupes[k];
    var rang = G ? G.length - G.map(function (x) { return x.id; }).indexOf(it.id) : 0;
    var sous = [r.profil === "pl" ? "poids lourd" : (r.profil === "leger" ? "pas poids lourd" : ""),
      G ? "fiche " + rang + " sur " + G.length + ", reçue le " + heureDe(it.quand) : "reçue le " + enFrancais(it.quand),
      fois > 1 ? "envoyée " + fois + " fois, mêmes réponses" : "",
      faites[it.id] ? "déjà reportée" : (G ? "réponses différentes de son autre fiche : à vérifier, rien n'est rangé d'office"
        : (verif ? "à vérifier : une autre fiche de ce salarié, aux réponses différentes, a déjà été traitée"
        : (r.nom && !salarieDe(r, it.id) ? "à rattacher à un salarié du registre" : "en cours de rangement")))].filter(Boolean).join(" · ");
    var cochable = !faites[it.id] && !verif && r.nom && r.type !== "gerant" && !salarieDe(r, it.id);
    return '<div class="fr-it' + (faites[it.id] ? " fait" : "") + (cochable ? " fr-cochable" : "") + '">' +
      (cochable ? '<label class="fr-coche"><input type="checkbox" data-coche="' + ech(it.id) + '"' + (ETAT.coches[it.id] ? " checked" : "") +
        ' aria-label="Inscrire ' + ech(nom) + ' au registre"></label>' : "") +
      '<button type="button" class="fr-ligne" data-fr="voir" data-id="' + ech(it.id) + '">' +
      '<span class="fr-n">' + ech(nom) + (suspenduDe(ETAT.fiches[it.id]) ? URG : "") + '<small>' + ech(sous) + "</small></span><span class=\"fr-fl\">" +
      (ETAT.ouvertes[it.id] ? "&#8963;" : "&#8964;") + "</span></button>" +
      (ETAT.ouvertes[it.id] ? detail(it.id) : "") + "</div>";
  }
  /* Le cadre « Fiches reçues à ranger », dans le volet des salariés. */
  function rendreRanger(faites) {
    if (!hote2) return;
    Array.prototype.forEach.call(hote2.querySelectorAll("[data-ranger]"), function (place) {
      var g = place.getAttribute("data-ranger"), cle = g + "-r";
      var A = listeAttente(faites, g);
      var ouvert = ETAT["o-" + cle];
      if (ouvert === undefined) {
        try { ouvert = !!(JSON.parse(window.sessionStorage.getItem("salaries-volets") || "{}") || {})[cle]; } catch (e) { ouvert = false; }
      }
      var urg = lire(CLE_URG, []).some(function (u) {
        return ETAT.liste.some(function (it) { return it.id === u.id && dansGroupe(it, g); });
      });
      place.innerHTML = '<details class="sous fr-ranger" data-acc="' + cle + '"' + (ouvert ? " open" : "") + "><summary>" +
        '<i class="dot ' + (urg ? "r" : "g") + '"></i><span class="sn">Fiches à ranger</span><span class="sc">' + A.n + "</span></summary>" +
        '<div class="sous-corps">' + (ETAT.msg && A.n ? '<p class="fr-msg">' + ech(ETAT.msg) + "</p>" : "") +
        (A.n ? A.html : '<p class="acc-rien">Aucune pour l\'instant.</p>') + "</div></details>";
      var d = place.querySelector("details");
      d.addEventListener("toggle", function () { ETAT["o-" + cle] = d.open; });
    });
  }
  /* Venu de l'alerte (salaries.html?ranger=<fiche>) : le volet et la fiche
     s'ouvrent. */
  var DEMANDE = null;
  /* La page des salariés réécrit son adresse avant que ce module ne la lise :
     le lien de l'alerte laisse aussi la fiche demandée dans la séance. */
  try {
    DEMANDE = new URLSearchParams(location.search).get("ranger") || window.sessionStorage.getItem("fiches-ranger-demande");
    window.sessionStorage.removeItem("fiches-ranger-demande");
  } catch (e) { DEMANDE = null; }
  function ouvrirDemande() {
    if (!DEMANDE || !hote2) return;
    var id = DEMANDE; DEMANDE = null;
    var it = null;
    ETAT.liste.forEach(function (x) { if (x.id === id) it = x; });
    if (!it) return;
    var g = roulantDe(it) ? "roulant" : "non";
    ETAT.ouvertes[id] = true; ETAT["o-" + g + "-r"] = true;
    var acc = document.getElementById("acc-sal"); if (acc) acc.open = true;
    var grp = hote2.querySelector('details[data-acc="' + g + '"]'); if (grp) grp.open = true;
    window.setTimeout(function () {
      var b = hote2.querySelector('[data-fr="voir"][data-id="' + id.replace(/"/g, "") + '"]');
      if (b) b.scrollIntoView({ block: "start" });
    }, 300);
  }

  /* Le cadre des fiches à ranger est en haut de la liste des salariés, et il
     se redessine toutes les 30 secondes : sur iPhone, tout ce qui est
     dessous sautait. Ce qui est au milieu de l'écran reste à sa place
     (même règle qu'alerte-permis.js, 6 décembre 2026). */
  /* Après un toucher dans la liste (ouvrir une fiche, cocher), c'est la
     ligne touchée qui doit rester sous le doigt : on laisse faire. */
  var GESTE = 0;
  function sansSaut(faire) {
    /* Chaque cadre redessiné qui est tout entier au-dessus du milieu de
       l'écran pousse ce qu'on lit de la différence de sa hauteur : la page
       remonte d'autant. Un cadre où l'on lit ne bouge pas l'écran. */
    var y = window.scrollY || 0, milieu = window.innerHeight / 2, avant = [];
    var cadres = [hote].concat(hote2 ? Array.prototype.slice.call(hote2.querySelectorAll("[data-ranger]")) : []);
    if (y > 0 && Date.now() - GESTE > 4000) cadres.forEach(function (c, i) {
      if (!c) return;
      var r = c.getBoundingClientRect();
      if (r.bottom <= milieu) avant.push({ i: i, h: r.height, cle: c.getAttribute && c.getAttribute("data-ranger") });
    });
    faire();
    if (!avant.length) return;
    var d = 0;
    avant.forEach(function (a) {
      var c = a.cle ? hote2.querySelector('[data-ranger="' + a.cle + '"]') : hote;
      if (c) d += c.getBoundingClientRect().height - a.h;
    });
    if (Math.abs(d) > 1) window.scrollBy(0, d);
  }
  function rendre() { sansSaut(rendreIci); }
  function rendreIci() {
    var faites = lire(CLE_FAITES, {});
    rendreRanger(faites);
    if (!hote) return;
    var h = '<div class="fr-bloc"><div class="fr-tete"><span class="fr-t">Fiches reçues des salariés</span></div>';
    if (!lire(CLE_PRIV, null)) {
      h += '<p class="fr-doux">Un lien à mettre dans vos groupes WhatsApp : chaque salarié remplit sa fiche sur son téléphone, ' +
        "photos de ses papiers et signature comprises, et elle arrive ici.</p>" +
        '<button type="button" class="fr-b" data-fr="activer">Créer le lien pour les salariés</button>';
      /* Le message d'un essai refusé se lit ici (10 décembre 2026) : il ne
         s'affichait que lorsque le lien existait déjà sur l'appareil. */
      if (ETAT.msg) h += '<p class="fr-msg">' + ech(ETAT.msg) + "</p>";
    } else {
      h += '<div class="fr-lien"><span class="fr-l">Lien à envoyer dans les groupes WhatsApp</span>' +
        '<input type="text" readonly value="' + ech(lien()) + '">' +
        '<div class="fr-2"><button type="button" class="fr-b" data-fr="copier">Copier le lien</button>' +
        (navigator.share ? '<button type="button" class="fr-b second" data-fr="partager">Partager</button>' : "") + "</div></div>";
      /* LE LIEN POUR UNE SALARIÉE EN CONGÉ DE MATERNITÉ (29 novembre 2026) :
         la même fiche, avec les dates du congé en plus. */
      h += '<div class="fr-lien"><span class="fr-l">Lien pour une salariée en congé de maternité</span>' +
        '<input type="text" readonly value="' + ech(lien() + "&m=1") + '">' +
        '<div class="fr-2"><button type="button" class="fr-b" data-fr="copier-m">Copier le lien</button>' +
        (navigator.share ? '<button type="button" class="fr-b second" data-fr="partager-m">Partager</button>' : "") + "</div></div>";
      /* LE LIEN DU GÉRANT (29 novembre 2026) : sa fiche à lui, rangée sous
         « Direction de l'entreprise ». */
      h += '<div class="fr-lien"><span class="fr-l">Lien pour le gérant</span>' +
        '<input type="text" readonly value="' + ech(lienGerant()) + '">' +
        '<div class="fr-2"><button type="button" class="fr-b" data-fr="copier-g">Copier le lien</button>' +
        (navigator.share ? '<button type="button" class="fr-b second" data-fr="partager-g">Partager</button>' : "") + "</div></div>";
      h += '<button type="button" class="fr-b second fr-act" data-fr="actualiser">Actualiser</button>' +
        '<p class="fr-auto">Vérifié automatiquement toutes les 30 secondes' + (ETAT.vu ? ", dernière fois à " + ETAT.vu : "") + ".</p>";
      if (ETAT.msg) h += '<p class="fr-msg">' + ech(ETAT.msg) + "</p>";
      h += suivi();
      if (!hote2 || !hote2.querySelector("[data-ranger]")) h += listeAttente(faites).html;
    }
    hote.innerHTML = h + "</div>";
    Array.prototype.forEach.call(hote.querySelectorAll("details[data-g]"), function (d) {
      d.addEventListener("toggle", function () { ETAT["g-" + d.getAttribute("data-g")] = d.open; });
    });
  }

  /* Les réponses ajoutées au questionnaire le 27 novembre 2026 : l'identité
     du registre et de l'embauche, le titre de séjour, le permis étranger, les
     points, le retrait, la formation et la carte conducteur. */
  var LIB = [
    ["nom", "Nom"], ["prenom", "Prénoms"], ["sexe", "Sexe"], ["nais", "Date de naissance"], ["naisLieu", "Lieu de naissance"],
    ["nat", "Nationalité"], ["adresse", "Adresse"], ["tel", "Téléphone"], ["courriel", "Adresse e-mail"],
    ["nir", "Numéro de sécurité sociale"], ["sansNir", "Pas encore de numéro de sécurité sociale"],
    ["roulant", "Personnel roulant"], ["profil", "Profil"], ["ue", "Ressortissant UE, EEE ou Suisse"],
    ["titreType", "Titre de séjour ou de travail"], ["titreNum", "Numéro du titre"], ["titreFin", "Titre valable jusqu'au"],
    ["identiteFin", "Pièce d'identité valable jusqu'au"],
    ["inter", "International ou cabotage"],
    ["permisNum", "Numéro du permis"], ["permisCat", "Catégories"], ["permisFin", "Permis valable jusqu'au"],
    ["permisOrigine", "Permis délivré"], ["permisPays", "Pays du permis"], ["arrivee", "Arrivée en France le"],
    ["permisEchange", "Échange du permis demandé"], ["points", "Points restants"],
    ["suspendu", "Permis suspendu ou retiré"], ["retraitLe", "Suspendu ou retiré depuis le"], ["retraitFin", "Jusqu'au"],
    ["retraitMotif", "Motif"], ["visiteTravail", "Dernière visite, médecine du travail"],
    ["visitePermisFin", "Visite médicale du permis, jusqu'au"], ["fimo", "FIMO, le"], ["fco", "Dernière FCO, le"],
    ["code95", "Code 95 sur le permis"], ["carteQualif", "Carte de qualification, jusqu'au"],
    ["carteNum", "Numéro de la carte conducteur"], ["carteCond", "Carte conducteur, jusqu'au"],
    ["livret", "Livret individuel de contrôle"], ["aCarte", "A une carte conducteur"],
    /* La preuve que l'information sur les données a été lue (27 novembre 2026). */
    ["rgpdLu", "Information sur ses données lue"],
    ["materniteDebut", "Congé de maternité, début"], ["materniteFin", "Congé de maternité, fin"],
    /* Les documents pas encore fournis, et le document ajouté après coup
       (20 décembre 2026). */
    ["manquants", "Documents pas encore fournis"], ["complement", "Document ajouté après la fiche"],
    /* La fiche du gérant (27 novembre 2026). */
    ["fonction", "Fonction"], ["gestionnaire", "Gestionnaire de transport"],
    ["attNum", "Attestation de capacité, numéro"], ["attDate", "Attestation délivrée le"],
    ["carteEnt", "A la carte entreprise"], ["carteEntNum", "Carte entreprise, numéro"],
    ["carteEntFin", "Carte entreprise, jusqu'au"],
  ];
  function valeur(k, v) {
    if (v === "" || v == null) return "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return enFrancais(v);
    if (k === "profil") return v === "pl" ? "Poids lourd" : "Pas poids lourd";
    if (k === "permisOrigine") return v === "etr" ? "Hors Union européenne" : (v === "ue" ? "Union européenne ou EEE" : "En France");
    if (k === "sexe") return v === "F" ? "Femme" : (v === "M" ? "Homme" : v);
    if (k === "rgpdLu") {
      var d = new Date(v);
      if (isNaN(d.getTime())) return v;
      return "le " + (d.getDate() === 1 ? "1er" : d.getDate()) + " " + MOIS[d.getMonth()] + " " + d.getFullYear() +
        " à " + ("0" + d.getHours()).slice(-2) + " h " + ("0" + d.getMinutes()).slice(-2);
    }
    if (v === "oui") return "Oui"; if (v === "non") return "Non";
    return v;
  }
  function alertes(c) {
    var A = [], auj = (function (d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); })(new Date());
    [["permisFin", "Le permis"], ["titreFin", "Le titre de séjour"], ["identiteFin", "La pièce d'identité"], ["carteQualif", "La carte de qualification"],
      ["carteCond", "La carte conducteur"], ["visitePermisFin", "La visite médicale du permis"]].forEach(function (x) {
      if (c[x[0]] && c[x[0]] < auj) A.push(x[1] + " n'est plus valable depuis le " + enFrancais(c[x[0]]) + ".");
    });
    if (c.suspendu === "oui") A.push("Le salarié déclare un permis suspendu ou retiré.");
    if (c.manquants) A.push("Documents pas encore fournis : " + c.manquants + ". Le salarié les ajoutera avec le même lien.");
    if (c.permisOrigine === "etr" && c.arrivee) {
      var d = new Date(c.arrivee); d.setFullYear(d.getFullYear() + 1);
      var lim = d.toISOString().slice(0, 10);
      if (lim < auj) A.push("Permis étranger : arrivée en France le " + enFrancais(c.arrivee) +
        ", il n'est plus reconnu en France depuis le " + enFrancais(lim) + " s'il n'a pas été échangé (code de la route, R. 222-3).");
      else A.push("Permis étranger : à échanger avant le " + enFrancais(lim) + " (code de la route, R. 222-3).");
    }
    return A;
  }
  function detail(id) {
    var F = ETAT.fiches[id];
    if (!F) return '<div class="fr-det"><p class="fr-doux">Ouverture de la fiche...</p></div>';
    if (F.erreur) return '<div class="fr-det"><p class="fr-msg">' + ech(F.erreur) + "</p></div>";
    var c = F.champs || {};
    var A = alertes(c);
    var lignes = LIB.filter(function (l) { return valeur(l[0], c[l[0]]) !== ""; }).map(function (l) {
      return "<tr><th>" + ech(l[1]) + "</th><td>" + ech(valeur(l[0], c[l[0]])) + "</td></tr>";
    }).join("");
    var ph = Object.keys(F.photos || {}).map(function (k) {
      var p = F.photos[k];
      return '<a class="fr-ph" href="' + ech(p.image) + '" target="_blank" rel="noopener"><img alt="" src="' + ech(p.image) + '"><span>' + ech(p.titre) + "</span></a>";
    }).join("");
    return '<div class="fr-det">' +
      (A.length ? '<div class="fr-al">' + A.map(function (a) { return "<p>" + ech(a) + "</p>"; }).join("") + "</div>" : "") +
      '<table class="fr-tab">' + lignes + "</table>" +
      (ph ? '<p class="fr-st">Photos</p><div class="fr-phs">' + ph + "</div>" : "") +
      '<p class="fr-st">Signature, le ' + ech(enFrancais(F.fait)) + '</p><img class="fr-sig" alt="Signature" src="' + ech(F.signature) + '">' +
      (c.type === "gerant" ? '<button type="button" class="fr-b" data-fr="reporter" data-id="' + ech(id) + '">Ranger sous Direction de l\'entreprise</button>'
        : salarieDe(c, id) ? '<button type="button" class="fr-b" data-fr="reporter" data-id="' + ech(id) + '">Ranger dans la page du salarié</button>'
        : '<p class="fr-msg">' + ech((c.nom || "") + " " + (c.prenom || "")) + " n'est pas au registre du personnel sous ce nom exact. " +
          "Choisissez-le dans la liste ci-dessous, les noms les plus proches en tête, ou ajoutez-le au <a href=\"registre.html\">registre</a>.</p>" +
          '<select class="fr-sel" data-sel="' + ech(id) + '"><option value="">- choisir le salarié -</option>' +
          choixSalaries(c).map(function (x) { return '<option value="' + ech(x.sid) + '">' + ech(x.nom) + "</option>"; }).join("") +
          "</select>" +
          '<button type="button" class="fr-b" data-fr="rattacher" data-id="' + ech(id) + '">Ranger chez ce salarié</button>' +
          '<button type="button" class="fr-b second" data-fr="inscrire" data-id="' + ech(id) + '">Pas au registre : l\'y inscrire et ranger sa fiche</button>') +
      '<button type="button" class="fr-b second" data-fr="supprimer" data-id="' + ech(id) + '">Supprimer cette fiche reçue</button></div>';
  }

  /* ─── le rangement dans la page du salarié ───

     Demande du 25 novembre 2026 : la fiche remplie par le salarié entre d'elle-
     même dans sa page, sans bouton. Ses réponses vont case par case dans sa
     fiche chauffeur, ses photos et sa fiche signée dans ses documents, sous la
     rubrique « salarie-<identifiant> ». Une fois rangée, la fiche est retirée
     du serveur : l'autre appareil ne la rangera pas une seconde fois. Si le
     nom n'est pas au registre du personnel, elle attend dans le cadre des
     fiches reçues. */
  var CHAMPS_FICHE = ["roulant", "adresse", "tel", "nir", "ue", "permisOrigine", "permisPays", "arrivee", "inter", "titreFin", "identiteFin",
    "permisNum", "permisCat", "permisFin", "suspendu", "visiteTravail", "visitePermisFin", "fco",
    "carteQualif", "code95", "carteCond", "livret", "aCarte", "profil",
    /* Ajoutés le 27 novembre 2026, avec les questions du même jour. */
    "sexe", "nais", "naisLieu", "nat", "courriel", "sansNir", "titreType", "titreNum", "permisEchange",
    "points", "retraitLe", "retraitFin", "retraitMotif", "fimo", "carteNum", "rgpdLu",
    /* Par le lien du congé de maternité (29 novembre 2026). */
    "materniteDebut", "materniteFin"];

  /* LA FICHE REMPLIT AUSSI LE REGISTRE (27 novembre 2026).

     Elle ne remplissait que la page du salarié. Or le registre du personnel,
     les contrats, la déclaration préalable à l'embauche et les lettres lisent
     le registre : l'adresse, le numéro de sécurité sociale, la nationalité, la
     naissance, le sexe et le titre de séjour y restaient vides, et les
     documents sortaient avec des crochets. La fiche complète donc les cases
     vides du registre ; elle n'écrase jamais ce que T.E.C y a déjà mis. */
  function versRegistre(sid, c, F) {
    var R0 = lire("registre-personnel", null);
    if (!R0 || !R0.salaries) return;
    var x = null;
    R0.salaries.forEach(function (s) { if (!x && sidDe(s) === sid) x = s; });
    if (!x) return;
    function poser(k, v) {
      if (v == null || String(v).trim() === "") return;
      if (x[k] == null || String(x[k]).trim() === "") x[k] = v;
    }
    poser("sexe", c.sexe === "F" ? "Féminin" : (c.sexe === "M" ? "Masculin" : ""));
    poser("nais", c.nais);
    poser("naisLieu", c.naisLieu);
    poser("nat", c.nat ? String(c.nat).trim().charAt(0).toLowerCase() + String(c.nat).trim().slice(1) : "");
    poser("adr", c.adresse);
    /* Le contrat lit « nir », la déclaration préalable et les modèles « secu » :
       les deux reçoivent le même numéro. */
    poser("nir", c.nir);
    poser("secu", c.nir);
    if (c.ue === "non") {
      poser("etr", "oui");
      poser("titT", c.titreType);
      poser("titN", c.titreNum);
      poser("titFin", c.titreFin);
      /* La copie du titre est annexée au registre (D. 1221-24) : les photos du
         titre sont rangées dans son coffre fort. */
      if (F && F.photos && (F.photos.titreRecto || F.photos.titreVerso)) poser("titCop", "oui");
    } else if (c.ue === "oui") poser("etr", "non");
    garder("registre-personnel", R0);
  }
  /* Le courriel sert à envoyer le relevé d'heures : il va là où la page des
     heures le lit, s'il n'y en a pas déjà un. */
  function versHeures(sid, c) {
    if (!c.courriel) return;
    var H = lire("heures-reference", {}) || {}, r = H[sid] || {};
    if (String(r.courriel || "").trim()) return;
    r.courriel = c.courriel; H[sid] = r; garder("heures-reference", H);
  }
  /* INSCRIRE AU REGISTRE D'APRÈS LA FICHE (5 décembre 2026). Un salarié qui
     a rempli sa fiche sans être au registre y est inscrit avec ce que sa fiche
     donne ; la date d'entrée, l'emploi et le contrat restent à compléter, et
     sa ligne reste en rouge tant qu'ils manquent (registre.html). */
  function inscrire(F) {
    var c = (F && F.champs) || {};
    var R0 = lire("registre-personnel", null) || { salaries: [] };
    if (!R0.salaries) R0.salaries = [];
    var deja = salarieDe(c, null);
    if (deja) return deja;
    var nt = String(c.nat || "").trim();
    /* L'identifiant vient du nom, des prénoms et de la naissance : deux
       appareils qui inscrivent la même fiche donnent la même ligne, que le
       partage du registre, ligne par ligne, ne double pas (10 décembre 2026). */
    var idt = [c.nom, c.prenom, c.nais].map(function (v) { return String(v == null ? "" : v).trim().toLowerCase(); }).join("|");
    var hh = 0x811c9dc5;
    for (var ii = 0; ii < idt.length; ii++) { hh ^= idt.charCodeAt(ii); hh = Math.imul(hh, 0x01000193) >>> 0; }
    var s = { id: "sf" + ("0000000" + hh.toString(16)).slice(-8),
      nom: String(c.nom || "").trim().toUpperCase(), pre: String(c.prenom || "").trim(),
      nat: nt ? nt.charAt(0).toLowerCase() + nt.slice(1) : "", nais: c.nais || "", naisLieu: c.naisLieu || "",
      sexe: c.sexe === "F" ? "Féminin" : (c.sexe === "M" ? "Masculin" : ""), emp: "", qua: "", ent: "", sor: "",
      nature: "", natAutre: "", part: "", aut: "", autD: "", autDem: "",
      etr: c.ue === "non" ? "oui" : (c.ue === "oui" ? "non" : ""), titT: c.ue === "non" ? (c.titreType || "") : "",
      titN: c.ue === "non" ? (c.titreNum || "") : "", titFin: c.ue === "non" ? (c.titreFin || "") : "", titCop: "",
      ettN: "", ettA: "", gpeN: "", gpeA: "", insc: "", adr: c.adresse || "", nir: c.nir || "", secu: c.nir || "",
      depuisFiche: F.fait || "" };
    R0.salaries.push(s);
    garder("registre-personnel", R0);
    return s;
  }

  /* RETROUVER LE SALARIÉ AU REGISTRE (26 novembre 2026). Le nom tapé par
     le salarié diffère souvent du registre : prénom composé, deuxième prénom,
     ordre inversé, tiret. On cherche d'abord le nom exact ; sinon le salarié
     dont le nom et le prénom contiennent tous les mots tapés, s'il est le
     seul. Une fiche rattachée à la main l'emporte toujours. */
  function registre() { return ((lire("registre-personnel", {}) || {}).salaries || []); }
  function mots(t) { return sansAccent(t).split("-").filter(Boolean); }
  function salarieDe(c, id) {
    var R = registre(), cible = sansAccent((c.nom || "") + " " + (c.prenom || "")), sal = null;
    var lies = lire("fiches-rattachees", {});
    if (id && lies[id]) R.forEach(function (s) { if (sidDe(s) === lies[id]) sal = s; });
    if (sal) return sal;
    R.forEach(function (s) {
      if (sansAccent((s.nom || "") + " " + (s.pre || "")) === cible ||
          sansAccent((s.pre || "") + " " + (s.nom || "")) === cible) sal = s;
    });
    if (sal) return sal;
    var M = mots((c.nom || "") + " " + (c.prenom || ""));
    if (M.length < 2) return null;
    var C = R.filter(function (s) {
      var N = mots((s.nom || "") + " " + (s.pre || ""));
      return M.every(function (m) { return N.indexOf(m) >= 0; }) || N.every(function (m) { return M.indexOf(m) >= 0; });
    });
    if (C.length === 1) return C[0];
    /* Les mêmes mots à une ou deux lettres près (Taoufik et Toufik, Mohamed
       et Mohammed), que le registre range le prénom à part ou l'écrive avec
       le nom dans la même case. Un seul salarié dans ce cas, sinon on
       demande. */
    function proche(m, n) { return m === n || (m.length >= 4 && n.length >= 4 && ecart(m, n) <= 2); }
    var P = R.filter(function (s) {
      var N = mots((s.nom || "") + " " + (s.pre || ""));
      return N.length === M.length && M.every(function (m) { return N.some(function (n) { return proche(m, n); }); }) &&
        N.every(function (n) { return M.some(function (m) { return proche(m, n); }); });
    });
    return P.length === 1 ? P[0] : null;
  }
  function ecart(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 9;
    var d = [], i, j;
    for (i = 0; i <= a.length; i++) d[i] = [i];
    for (j = 0; j <= b.length; j++) d[0][j] = j;
    for (i = 1; i <= a.length; i++) for (j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
    return d[a.length][b.length];
  }
  function sidDe(s) { return sansAccent(((s.nom || "") + " " + (s.pre || "")).trim()) || "salarie"; }
  /* La liste du registre, les plus proches du nom tapé en tête. */
  function choixSalaries(c) {
    var M = mots((c.nom || "") + " " + (c.prenom || ""));
    return registre().filter(function (s) { return !String(s.sor || "").trim(); }).map(function (s) {
      var N = mots((s.nom || "") + " " + (s.pre || "")), n = 0;
      M.forEach(function (m) { if (N.indexOf(m) >= 0) n++; });
      return { sid: sidDe(s), nom: ((s.nom || "") + " " + (s.pre || "")).trim(), n: n };
    }).sort(function (a, b) { return b.n - a.n || a.nom.localeCompare(b.nom, "fr"); });
  }
  function blobDe(url) { return fetch(url).then(function (r) { return r.blob(); }); }
  /* Les mesures du dessin de la fiche signée. La relecture (plus bas) s'en
     sert pour savoir où se trouve chaque ligne : elles ne changent pas sans
     elle. */
  var DESSIN = { W: 1240, M: 80, X_VAL: 700, Y0: 240, PAS: 52, HAUT: 260, BAS: 420, COUPE: 40 };
  /* La fiche signée, mise en image : ses réponses, puis la signature. */
  function ficheImage(F) {
    var c = F.champs || {}, W = DESSIN.W, M = DESSIN.M, L = [];
    LIB.forEach(function (l) { var v = valeur(l[0], c[l[0]]); if (v !== "") L.push([l[1], v]); });
    var cv = document.createElement("canvas"), x = cv.getContext("2d");
    cv.width = W; cv.height = DESSIN.HAUT + L.length * DESSIN.PAS + DESSIN.BAS;
    x.fillStyle = "#fff"; x.fillRect(0, 0, W, cv.height);
    x.fillStyle = "#1F3864"; x.font = "bold 44px system-ui, sans-serif";
    x.fillText(c.type === "gerant" ? "Fiche du gérant, T.E.C" : "Fiche chauffeur, T.E.C", M, 110);
    x.fillStyle = "#5f6874"; x.font = "28px system-ui, sans-serif";
    x.fillText("Remplie et signée par " + (c.type === "gerant" ? "le gérant" : "le salarié") + " le " + enFrancais(F.fait), M, 160);
    var y = DESSIN.Y0;
    L.forEach(function (l) {
      x.fillStyle = "#5f6874"; x.font = "28px system-ui, sans-serif"; x.fillText(l[0], M, y);
      x.fillStyle = "#16181d"; x.font = "bold 28px system-ui, sans-serif"; x.fillText(String(l[1]).slice(0, DESSIN.COUPE), DESSIN.X_VAL, y);
      x.strokeStyle = "#dcdfe4"; x.beginPath(); x.moveTo(M, y + 16); x.lineTo(W - M, y + 16); x.stroke();
      y += DESSIN.PAS;
    });
    y += 40;
    x.fillStyle = "#5f6874"; x.font = "28px system-ui, sans-serif";
    x.fillText("« Je certifie que ces informations sont exactes. »  Signature :", M, y);
    return new Promise(function (ok) {
      var im = new Image();
      im.onload = function () {
        var h = 300, l = Math.min(W - 2 * M, im.width * h / im.height);
        x.drawImage(im, M, y + 24, l, h);
        cv.toBlob(function (b) { ok(b); }, "image/png");
      };
      im.onerror = function () { cv.toBlob(function (b) { ok(b); }, "image/png"); };
      im.src = F.signature || "";
    });
  }
  /* LA FICHE DU GÉRANT (27 novembre 2026). Il n'est pas au registre du
     personnel : sa fiche ne cherche pas de salarié. Ses photos et sa fiche
     signée vont dans les documents, rubrique « direction » ; ses réponses
     sont gardées sous « direction-entreprise » et complètent les cases vides
     de la fiche d'entreprise (représentant légal, gestionnaire de transport,
     attestation de capacité, carte entreprise). Rien de ce que T.E.C y a déjà
     mis n'est remplacé. */
  function rangerGerant(id, F) {
    if (!window.Documents) return Promise.resolve(false);
    var c = F.champs || {}, rub = "direction", quand = enFrancais(F.fait);
    var qui = ((c.prenom || "") + " " + (c.nom || "")).trim();
    function poser(debut, ext, sorte, type, blob) {
      return window.Documents.liste(rub).then(function (L) {
        var anciennes = L.filter(function (d) {
          var n = String(d.nom || ""); return n.indexOf(debut + " (") === 0 && n.indexOf("remplacée") < 0;
        });
        return Promise.all(anciennes.map(function (d) {
          return renommer(d, String(d.nom).replace(/(\.[a-z]+)$/, "") + " (remplacée le " + quand + ")" + (String(d.nom).match(/\.[a-z]+$/) || [""])[0]);
        }));
      }).then(function () {
        return window.Documents.enregistrer(rub, { nom: debut + " (" + quand + ")" + ext, sorte: sorte, type: type, contenu: blob });
      });
    }
    var cles = Object.keys(F.photos || {});
    return cles.reduce(function (pr, k) {
      var p = F.photos[k];
      return pr.then(function () { return blobDe(p.image); }).then(function (b) {
        return poser(qui + ", " + p.titre.charAt(0).toLowerCase() + p.titre.slice(1), ".jpg", "depose", "image/jpeg", b);
      });
    }, Promise.resolve()).then(function () { return ficheImage(F); }).then(function (b) {
      return poser(qui + ", fiche du gérant signée", ".png", "produit", "image/png", b);
    }).then(function () {
      var D = lire("direction-entreprise", {}) || {};
      D.gerant = {}; Object.keys(c).forEach(function (k) { D.gerant[k] = c[k]; });
      D.gerant.recue = { le: F.fait, id: id };
      garder("direction-entreprise", D);
      /* Les cases vides de la fiche d'entreprise. */
      var P = (window.Profil && window.Profil.lire) ? window.Profil.lire() : (lire("profil-entreprise", {}) || {});
      var patch = {};
      function poserP(k, v) { if (v && !String(P[k] || "").trim()) patch[k] = v; }
      poserP("responsableNom", qui);
      poserP("responsableQualite", c.sexe === "F" ? "gérante" : "gérant");
      if (c.gestionnaire === "oui") { poserP("transGestionnaire", qui); poserP("transGestionnaireLien", "dirigeant"); }
      poserP("transAttestation", c.attNum);
      poserP("transAttestationDate", c.attDate);
      poserP("transCarteEntNum", c.carteEntNum);
      poserP("transCarteEntFin", c.carteEntFin);
      if (Object.keys(patch).length) {
        if (window.Profil && window.Profil.ecrire) window.Profil.ecrire(patch);
        else { Object.keys(patch).forEach(function (k) { P[k] = patch[k]; }); garder("profil-entreprise", P); }
      }
      var faites = lire(CLE_FAITES, {}); faites[id] = (function (d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); })(new Date()); garder(CLE_FAITES, faites);
      var R = lire(CLE_RANGEES, []);
      R.unshift({ id: id, sid: "direction", nom: qui + " (gérant)", le: faites[id], fait: F.fait });
      garder(CLE_RANGEES, R.slice(0, 30));
      tranchee(id);
      /* Les envois identiques de la même fiche partent avec elle. */
      Object.keys(ETAT.doublons).forEach(function (d) {
        if (ETAT.doublons[d] === id) { appel("DELETE", "depot/" + d).catch(function () {}); delete ETAT.doublons[d]; }
      });
      return appel("DELETE", "depot/" + id).then(function () { return true; }, function () { return true; });
    });
  }
  function ranger(id, F) {
    if (F && F.champs && F.champs.type === "gerant") return rangerGerant(id, F);
    var c = F.champs || {}, sal = salarieDe(c, id);
    ETAT.etape = "recherche du salarié au registre";
    if (!sal) { ETAT.raison = "salarié introuvable au registre"; return Promise.resolve(false); }
    if (!window.Documents) { ETAT.raison = "les documents de l'application ne sont pas chargés"; return Promise.resolve(false); }
    var sid = sansAccent(((sal.nom || "") + " " + (sal.pre || "")).trim()) || "salarie";
    var rub = "salarie-" + sid, quand = enFrancais(F.fait);
    /* Le nom du salarié en tête de chaque pièce : « Mes documents » range
       ses pièces sous son nom, et le filtre par salarié les retrouve. */
    var qui = ((sal.nom || "").trim() + " " + (sal.pre || "").trim()).trim();
    /* UNE PHOTO DU MÊME DOCUMENT REMPLACE L'ANCIENNE. L'ancienne n'est pas
       effacée : elle prend la mention « remplacée le ... » et reste dans ses
       documents. */
    function poser(debut, ext, sorte, type, blob) {
      return window.Documents.liste(rub).then(function (L) {
        var anciennes = L.filter(function (d) {
          var n = String(d.nom || ""); return n.indexOf(debut + " (") === 0 && n.indexOf("remplacée") < 0;
        });
        return Promise.all(anciennes.map(function (d) {
          return renommer(d, String(d.nom).replace(/(\.[a-z]+)$/, "") + " (remplacée le " + quand + ")" + (String(d.nom).match(/\.[a-z]+$/) || [""])[0]);
        }));
      }).then(function () {
        return window.Documents.enregistrer(rub, { nom: debut + " (" + quand + ")" + ext, sorte: sorte, type: type, contenu: blob });
      });
    }
    var cles = Object.keys(F.photos || {});
    var P = cles.reduce(function (pr, k) {
      var p = F.photos[k];
      return pr.then(function () { ETAT.etape = "photo « " + p.titre + " »"; return blobDe(p.image); }).then(function (b) {
        return poser(qui + ", " + p.titre.charAt(0).toLowerCase() + p.titre.slice(1), ".jpg", "depose", "image/jpeg", b);
      });
    }, Promise.resolve()).then(function () {
      /* Le document ajouté après coup ne remplace pas la fiche signée. */
      if (c.complement === "oui") return null;
      ETAT.etape = "fiche signée"; return ficheImage(F).then(function (b) {
        return poser(qui + ", fiche chauffeur signée", ".png", "produit", "image/png", b);
      });
    });
    return P.then(function () {
      ETAT.etape = "réponses de la fiche du salarié";
      var T = lire("flotte-conducteurs", {}), f = T[sid] || {};
      /* LA MISE À JOUR NE FAIT QUE COMPLÉTER OU CORRIGER. Case vide :
         complétée. Case identique : inchangée. Case différente : la nouvelle
         valeur, l'ancienne gardée dans la trace. Case laissée vide par le
         salarié : rien n'est effacé. */
      var changes = [], ajouts = [];
      /* Une fiche rétablie le 4 décembre que l'on range de nouveau d'après
         l'envoi d'origine retrouvé : c'est la fiche elle-même, pas une mise
         à jour. */
      if (f.recue && f.recue.reparee) { delete f.relue; delete f.recue; }
      /* UNE NOUVELLE SIGNATURE SEULE (16 décembre 2026) : la fiche renvoyée
         par le lien « re-signature » porte les mêmes réponses. Elle ne fait
         que remplacer la fiche signée ; la fiche reste validée si elle
         l'était, et rien n'est à revoir. */
      var resigne = c.resignature === "oui";
      /* LE DOCUMENT AJOUTÉ APRÈS COUP (20 décembre 2026) : il ne touche à
         aucune réponse et ne remet pas la fiche à valider ; il retire
         seulement de la liste des documents manquants ceux qu'il apporte. */
      if (c.complement === "oui") {
        var apportes = Object.keys(F.photos || {}).map(function (k) { return F.photos[k].titre; });
        var restent = String(f.manquants || "").split(" ; ").filter(function (t) { return t && apportes.indexOf(t) < 0; });
        if (restent.length) f.manquants = restent.join(" ; "); else delete f.manquants;
        f.complement = { le: F.fait, id: id, docs: apportes };
        T[sid] = f; garder("flotte-conducteurs", T);
        var faitesC = lire(CLE_FAITES, {}); faitesC[id] = (function (d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); })(new Date()); garder(CLE_FAITES, faitesC);
        var RC = lire(CLE_RANGEES, []);
        RC.unshift({ id: id, sid: sid, nom: ((c.nom || "") + " " + (c.prenom || "")).trim() + " (document ajouté)", le: faitesC[id], fait: F.fait });
        garder(CLE_RANGEES, RC.slice(0, 30));
        tranchee(id);
        return appel("DELETE", "depot/" + id).then(function () { return true; }, function () { return true; });
      }
      if (!resigne) { if (c.manquants) f.manquants = c.manquants; else delete f.manquants; }
      if (resigne) { /* pas de mise à jour à valider */ }
      else if (f.recue) {
        CHAMPS_FICHE.forEach(function (k) {
          var v = c[k]; if (v == null || v === "") return;
          if (f[k] == null || f[k] === "") ajouts.push(k);
          else if (String(f[k]) !== String(v)) changes.push({ k: k, avant: f[k], apres: v });
        });
        f.maj = { id: id, le: F.fait, changes: changes, ajouts: ajouts, precedente: f.recue, valideeAvant: f.validee || null };
      } else delete f.maj;
      if (!resigne) CHAMPS_FICHE.forEach(function (k) { if (c[k] != null && c[k] !== "") f[k] = c[k]; });
      f.recue = resigne ? { le: F.fait, id: id, resignee: F.fait } : { le: F.fait, id: id };
      T[sid] = f; garder("flotte-conducteurs", T);
      ETAT.etape = "registre du personnel";
      if (!resigne) versRegistre(sid, c, F);
      ETAT.etape = "relevé d'heures";
      if (!resigne) versHeures(sid, c);
      ETAT.etape = "fin du rangement";
      var faites = lire(CLE_FAITES, {}); faites[id] = (function (d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); })(new Date()); garder(CLE_FAITES, faites);
      var R = lire(CLE_RANGEES, []);
      R.unshift({ id: id, sid: sid, nom: ((c.nom || "") + " " + (c.prenom || "")).trim(), le: (function (d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); })(new Date()), fait: F.fait });
      garder(CLE_RANGEES, R.slice(0, 30));
      tranchee(id);
      /* Les envois identiques de la même fiche partent avec elle. */
      Object.keys(ETAT.doublons).forEach(function (d) {
        if (ETAT.doublons[d] === id) { appel("DELETE", "depot/" + d).catch(function () {}); delete ETAT.doublons[d]; }
      });
      return appel("DELETE", "depot/" + id).then(function () { return true; }, function () { return true; });
    });
  }
  function chargerFiche(id) {
    if (ETAT.fiches[id] && !ETAT.fiches[id].erreur) return Promise.resolve(ETAT.fiches[id]);
    /* Une fiche qui ne répond pas ne bloque pas les autres (7 décembre
       2026) : au bout de 30 secondes, on passe à la suivante. */
    var attente = new Promise(function (ok, non) { window.setTimeout(function () { non(new Error("délai dépassé")); }, 30000); });
    return Promise.race([appel("GET", "depot/" + id).then(function (r) { if (!r.ok) throw new Error(); return r.arrayBuffer(); })
      .then(ouvrir).then(function (F) { ETAT.fiches[id] = F; return F; }), attente]);
  }
  /* Une seule fois à la fois sur l'appareil, même si deux pages sont ouvertes. */
  function rangerTout() {
    var v = parseInt(ls.getItem(CLE_VERROU) || "0", 10);
    if (Date.now() - v < 90000) return Promise.resolve(0);
    ls.setItem(CLE_VERROU, String(Date.now()));
    var faites = lire(CLE_FAITES, {}), n = 0;
    var L = ETAT.liste.filter(function (it) { return !faites[it.id]; });
    return L.reduce(function (pr, it) {
      return pr.then(function () {
        var r = ETAT.resumes[it.id];
        if (enAttenteDeVerif(it.id) || ETAT.doublons[it.id]) return null;   /* deux fiches différentes : T.E.C tranche */
        if (r && r.type !== "gerant" && !salarieDe(r, it.id)) return null;   /* pas au registre : on ne la range pas */
        return chargerFiche(it.id).then(function (F) { return ranger(it.id, F); })
          .then(function (ok) { if (ok) n++; }, function (e) {
            /* Un échec se dit, au lieu de laisser la fiche en attente sans
               explication. */
            ETAT.msg = "La fiche de " + ((r && (r.nom + " " + (r.prenom || ""))) || "un salarié") +
              " n'a pas pu être rangée (" + String((e && e.message) || e || "erreur").slice(0, 80) + "). Ouvrez-la et touchez « Ranger ».";
          });
      });
    }, Promise.resolve()).then(function () { ls.removeItem(CLE_VERROU); return n; },
      function () { ls.removeItem(CLE_VERROU); return n; });
  }

  /* LES FICHES PERDUES, RÉTABLIES (4 décembre 2026).

     L'incident. Le partage remplaçait « flotte-conducteurs » d'un bloc : un
     appareil resté sur une copie ancienne a effacé des fiches rangées
     ailleurs, et des réponses de fiches complètes (voir synchro.js, « les
     fiches ne se remplacent plus en bloc »). Le serveur ne garde pas
     d'historique et la fiche reçue y est supprimée après rangement. Ce qui
     reste : la liste des fiches rangées (« fiches-rangees »), et surtout, dans
     les documents du salarié, ses photos et l'image de sa fiche signée, qui
     porte chacune de ses réponses écrite en clair, une ligne par question.

     Ce que fait la réparation, sur un appareil de T.E.C ouvert, une fois le
     partage de la page fait. Pour chaque salarié dont une fiche a été rangée
     (liste des fiches rangées, ou fiche signée dans ses documents) et dont
     la fiche n'a plus de fiche reçue :
     - la marque de fiche reçue est refaite, avec sa date et, quand la liste
       la connaît, son identifiant d'origine ;
     - l'image de la fiche signée est relue par la reconnaissance de
       caractères de l'application (ocr/, sur l'appareil, sans réseau), ligne
       par ligne, aux places connues du dessin ; chaque réponse lue
       avec certitude est remise dans sa case ; une case déjà remplie n'est
       jamais remplacée ; une lecture douteuse (date ou numéro de sécurité
       sociale mal formé, mot incertain, valeur peut-être coupée) laisse la
       case vide et est signalée ;
     - la fiche est « à valider » (ou « à compléter » s'il manque une
       information), jamais validée, avec la note « réponses relues sur la
       fiche signée du ..., à vérifier » sur la page du salarié.
     Elle ne touche pas à une fiche présente, ne refait pas une fiche
     supprimée volontairement (marques de suppression tenues par le
     partage), et ne se fait qu'une fois : l'écriture passe par la fusion du
     partage, comme toute autre. */
  var MOIS_N = {};
  MOIS.forEach(function (m, i) { MOIS_N[sansAccent(m)] = i + 1; });
  var DATES = ["nais", "arrivee", "titreFin", "identiteFin", "permisFin", "visiteTravail", "visitePermisFin", "fimo", "fco", "carteQualif",
    "carteCond", "retraitLe", "retraitFin", "materniteDebut", "materniteFin", "attDate", "carteEntFin"];
  var OUI_NON = ["roulant", "ue", "inter", "permisEchange", "suspendu", "code95", "livret", "aCarte", "sansNir",
    "gestionnaire", "carteEnt"];
  var CODES = ["permisNum", "carteNum", "titreNum", "attNum", "carteEntNum"];
  var CATS_PERMIS = ["AM", "A1", "A2", "A", "B", "BE", "C1", "C1E", "C", "CE", "D1", "D1E", "D", "DE"];
  function deux(n) { return ("0" + n).slice(-2); }
  function isoDu(d) { return d.getFullYear() + "-" + deux(d.getMonth() + 1) + "-" + deux(d.getDate()); }
  /* « 4 décembre 2026 », « 1er mars 1990 » : la date telle que valeur()
     l'écrit. Toute autre forme est douteuse. Le jour qui finit par « er »
     ne peut être que le premier (valeur() n'écrit « er » que là) : le
     moteur lit parfois « 1er » en « ler », « îer » ou « er ». */
  function dateLue(t) {
    var m = /^([0-9lIiíî]?\s?er|\d{1,2})\s*([a-zA-ZÀ-ÿ]+)\s+(\d{4})$/.exec(String(t || "").trim());
    if (!m) return null;
    var j = /er$/i.test(m[1]) ? 1 : parseInt(m[1], 10), mo = MOIS_N[sansAccent(m[2])], a = parseInt(m[3], 10);
    if (!mo || a < 1900 || a > 2100 || j < 1 || j > new Date(a, mo, 0).getDate()) return null;
    return a + "-" + deux(mo) + "-" + deux(j);
  }
  /* Le numéro de sécurité sociale, comme le contrôle la fiche du salarié
     (fiche-chauffeur.js) : treize chiffres et la clé. */
  function nirBrut(v) { return String(v || "").toUpperCase().replace(/[^0-9AB]/g, ""); }
  function nirValide(n) {
    if (!/^[12378]\d{4}(\d{2}|2A|2B)\d{6}\d{2}$/.test(n)) return false;
    var corps = n.slice(0, 13), cle = parseInt(n.slice(13), 10);
    var num = corps.slice(0, 5) + corps.slice(5, 7).replace("2A", "19").replace("2B", "18") + corps.slice(7);
    var reste = 0;
    for (var k = 0; k < num.length; k++) reste = (reste * 10 + parseInt(num.charAt(k), 10)) % 97;
    return 97 - reste === cle;
  }
  function formeNir(n) {
    var parts = [1, 2, 2, 2, 3, 3, 2], out = [], i = 0;
    parts.forEach(function (l) { if (i < n.length) { out.push(n.substr(i, l)); i += l; } });
    return out.join(" ");
  }
  /* Une réponse lue : la valeur à ranger, ou null si la lecture est
     douteuse. conf : la confiance du moteur, de 0 à 100. */
  function lireValeur(k, texte, conf) {
    var t = String(texte || "").replace(/[«»"“”|_]/g, " ").replace(/\s+/g, " ").trim();
    if (!t) return null;
    var n = sansAccent(t).replace(/-/g, " ");
    if (DATES.indexOf(k) >= 0) { var d = dateLue(t); return d ? { v: d } : null; }
    if (OUI_NON.indexOf(k) >= 0) return n === "oui" || n === "non" ? { v: n } : null;
    if (k === "profil") return n === "poids lourd" ? { v: "pl" } : (n === "pas poids lourd" ? { v: "leger" } : null);
    if (k === "permisOrigine") return n === "en france" ? { v: "fr" } : (n === "union europeenne ou eee" ? { v: "ue" } :
      (n === "hors union europeenne" ? { v: "etr" } : null));
    if (k === "sexe") return n === "femme" ? { v: "F" } : (n === "homme" ? { v: "M" } : null);
    if (k === "nir") { var b = nirBrut(t); return nirValide(b) ? { v: formeNir(b) } : null; }
    if (k === "tel") {
      var c = t.replace(/[\s.\-()\/]/g, "");
      if (/^0\d{9}$/.test(c)) return { v: c.replace(/(\d{2})(?=\d)/g, "$1 ") };
      if (/^\+\d{8,15}$/.test(c)) return { v: c, faible: conf < 85 };
      return null;
    }
    if (k === "points") return /^\d{1,2}$/.test(t) && +t <= 12 ? { v: String(+t) } : null;
    if (k === "permisCat") {
      var C = t.toUpperCase().split(/[\s,;]+/).filter(Boolean);
      return C.length && C.every(function (x) { return CATS_PERMIS.indexOf(x) >= 0; }) ? { v: C.join(", ") } : null;
    }
    if (k === "rgpdLu") {
      var r = /^le (.+) à\s*(\d{1,2})\s*h\s*(\d{2})$/.exec(t), dr = r && dateLue(r[1]);
      if (!dr || +r[2] > 23 || +r[3] > 59) return null;
      return { v: dr + "T" + deux(+r[2]) + ":" + r[3] + ":00" };
    }
    /* Un courriel, un numéro, un texte : la forme suffit si le moteur est
       sûr de lui ; sinon (« faible »), la ligne est relue autrement, et
       seule une seconde lecture identique la fait accepter. */
    if (k === "courriel") return /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(t) ? { v: t, faible: conf < 85 } : null;
    if (CODES.indexOf(k) >= 0) return /^[A-Z0-9][A-Z0-9 \-\/]*$/.test(t) ? { v: t, faible: conf < 85 } : null;
    /* Le reste, du texte : sûr seulement si le moteur l'est, et entier. Le
       dessin coupe une valeur à quarante signes : à cette longueur, elle est
       peut-être coupée, et reste vide. */
    if (t.length >= DESSIN.COUPE - 1) return null;
    return { v: t, faible: conf < 85 };
  }
  function distance(a, b) {
    var d = [], i, j;
    for (i = 0; i <= a.length; i++) d[i] = [i];
    for (j = 0; j <= b.length; j++) d[0][j] = j;
    for (i = 1; i <= a.length; i++) for (j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
    return d[a.length][b.length];
  }
  function proximite(a, b) {
    a = sansAccent(a); b = sansAccent(b);
    if (!a || !b) return 0;
    return 1 - distance(a, b) / Math.max(a.length, b.length);
  }
  /* Les lignes lues, rattachées aux questions : les questions sont dessinées
     dans l'ordre de LIB, seules celles qui ont une réponse. On cherche donc
     l'alignement le plus sûr, dans cet ordre, sans qu'une ligne prenne la
     question d'une autre. */
  function aligner(libelles) {
    var n = libelles.length, m = LIB.length, D = [], i, j;
    for (i = 0; i <= n; i++) { D[i] = []; for (j = 0; j <= m; j++) D[i][j] = 0; }
    var S = libelles.map(function (t) { return LIB.map(function (l) { return proximite(t, l[1]); }); });
    for (i = 1; i <= n; i++) for (j = 1; j <= m; j++) {
      var s = S[i - 1][j - 1];
      D[i][j] = Math.max(D[i - 1][j], D[i][j - 1], s >= 0.6 ? D[i - 1][j - 1] + s : -1);
    }
    var res = []; i = n; j = m;
    while (i > 0 && j > 0) {
      var s2 = S[i - 1][j - 1];
      if (s2 >= 0.6 && D[i][j] === D[i - 1][j - 1] + s2) { res[i - 1] = j - 1; i--; j--; }
      else if (D[i][j] === D[i - 1][j]) { res[i - 1] = -1; i--; }
      else j--;
    }
    while (i > 0) { res[i - 1] = -1; i--; }
    return res;
  }

  var MOTEUR = null;
  function moteur() {
    if (MOTEUR) return MOTEUR;
    MOTEUR = (window.Tesseract ? Promise.resolve(window.Tesseract) : new Promise(function (ok, non) {
      var s = document.createElement("script");
      s.src = "ocr/tesseract.min.js";
      s.onload = function () { if (window.Tesseract) ok(window.Tesseract); else non(new Error("moteur absent")); };
      s.onerror = function () { non(new Error("moteur introuvable")); };
      document.head.appendChild(s);
    })).then(function (T) {
      /* Tout vient du site : le moteur, son cœur et les données du
         français. Rien n'est demandé ailleurs. */
      return T.createWorker("fra", 1, { workerPath: "ocr/worker.min.js", corePath: "ocr/tesseract-core-simd.wasm.js",
        langPath: "ocr", gzip: true });
    }).then(function (w) {
      return w.setParameters({ tessedit_pageseg_mode: "7", preserve_interword_spaces: "1" }).then(function () { return w; });
    });
    MOTEUR.catch(function () { MOTEUR = null; });
    return MOTEUR;
  }
  function imageDe(blob) {
    if (window.createImageBitmap) return window.createImageBitmap(blob);
    return new Promise(function (ok, non) {
      var u = URL.createObjectURL(blob), im = new Image();
      im.onload = function () { ok(im); }; im.onerror = function () { non(new Error("image illisible")); };
      im.src = u;
    });
  }
  /* Un morceau de l'image, agrandi deux fois, sur fond blanc avec une marge :
     le moteur lit mieux une ligne seule, bien détachée. */
  function morceau(im, x, y, w, h, e) {
    e = e || 2;
    var p = 16, cv = document.createElement("canvas");
    cv.width = w * e + 2 * p; cv.height = h * e + 2 * p;
    var c = cv.getContext("2d");
    c.fillStyle = "#fff"; c.fillRect(0, 0, cv.width, cv.height);
    c.imageSmoothingQuality = "high";
    c.drawImage(im, x, y, w, h, p, p, w * e, h * e);
    return cv;
  }
  /* RELIRE UNE FICHE SIGNÉE. Rend les réponses lues avec certitude, et la
     liste de celles qui ne l'ont pas été. */
  function relire(blob, permis) {
    return Promise.all([imageDe(blob), moteur()]).then(function (r) {
      var im = r[0], w = r[1], D = DESSIN;
      var n = Math.round((im.height - D.HAUT - D.BAS) / D.PAS);
      if (im.width !== D.W || n < 1 || D.HAUT + n * D.PAS + D.BAS !== im.height) throw new Error("Ce n'est pas une fiche signée de l'application.");
      /* Une réponse longue déborde de l'image à droite : elle y est coupée.
         On le voit à l'encre au bord droit de sa ligne. */
      var plein = document.createElement("canvas");
      plein.width = im.width; plein.height = im.height;
      var pc = plein.getContext("2d");
      pc.drawImage(im, 0, 0);
      function auBord(y) {
        var px = pc.getImageData(D.W - 14, y - 30, 14, 38).data;
        for (var q = 0; q < px.length; q += 4) if (px[q] * 0.3 + px[q + 1] * 0.59 + px[q + 2] * 0.11 < 150) return true;
        return false;
      }
      var lignes = [], suite = Promise.resolve();
      for (var i = 0; i < n; i++) (function (i) {
        var y = D.Y0 + i * D.PAS;
        suite = suite.then(function () {
          return w.recognize(morceau(im, D.M - 6, y - 34, D.X_VAL - D.M - 4, 46));
        }).then(function (a) {
          lignes[i] = { lib: String(a.data.text || "").trim() };
          return w.recognize(morceau(im, D.X_VAL - 6, y - 34, D.W - D.X_VAL + 6, 46));
        }).then(function (b) {
          lignes[i].val = String(b.data.text || "").replace(/\s+/g, " ").trim();
          lignes[i].conf = b.data.confidence;
          lignes[i].coupe = auBord(y);
          lignes[i].y = y;
        });
      })(i);
      return suite.then(function () {
        var A = aligner(lignes.map(function (l) { return l.lib; }));
        var champs = {}, douteux = [], vues = 0, suite2 = Promise.resolve();
        lignes.forEach(function (l, i) {
          if (A[i] < 0) { douteux.push({ k: "", lib: "ligne " + (i + 1) + " (question illisible)", lu: l.val }); return; }
          var k = LIB[A[i]][0], lib = LIB[A[i]][1];
          if (permis && permis.indexOf(k) < 0) return;
          vues++;
          var v = l.coupe ? null : lireValeur(k, l.val, l.conf);
          var garder = function (v) {
            if (v) champs[k] = v.v;
            else douteux.push({ k: k, lib: lib, lu: l.val, coupe: !!l.coupe || String(l.val).length >= DESSIN.COUPE - 1 });
          };
          if (!v || !v.faible) { garder(v); return; }
          /* Peu sûre : la ligne est relue plus grande, et la réponse n'est
             gardée que si la seconde lecture rend exactement la même. */
          suite2 = suite2.then(function () {
            return w.recognize(morceau(im, D.X_VAL - 6, l.y - 34, D.W - D.X_VAL + 6, 46, 3)).then(function (c2) {
              l.val2 = String(c2.data.text || "").replace(/\s+/g, " ").trim();
              var v2 = lireValeur(k, l.val2, c2.data.confidence);
              garder(v2 && v2.v === v.v ? v : null);
            });
          });
        });
        return suite2.then(function () {
          return { champs: champs, douteux: douteux, lignes: n, vues: vues, brut: lignes };
        });
      });
    });
  }

  /* Les fiches signées d'une rubrique, la plus récente d'abord, sans les
     remplacées. */
  function signees(rub) {
    return window.Documents.liste(rub).then(function (L) {
      return L.map(function (d) {
        var m = /, fiche (?:chauffeur|du gérant) signée \(([^)]+)\)\.png$/.exec(String(d.nom || ""));
        if (!m || String(d.nom).indexOf("remplacée") >= 0) return null;
        var le = dateLue(m[1]);
        return le ? { d: d, le: le, qui: String(d.nom).slice(0, m.index), quand: Date.parse(d.date || "") || 0 } : null;
      }).filter(Boolean).sort(function (a, b) { return a.le < b.le ? 1 : (a.le > b.le ? -1 : b.quand - a.quand); });
    }, function () { return []; });
  }
  /* Ce qu'il faut rétablir, salarié par salarié. */
  function aRetablir() {
    var R = lire(CLE_RANGEES, []) || [], par = {};
    R.forEach(function (e) {
      if (!e || !e.sid || !e.id) return;
      var le = e.fait || e.le, x = par[e.sid];
      if (!x || String(le) > String(x.le)) par[e.sid] = { sid: e.sid, le: le, id: e.id, nom: e.nom, quand: Date.parse(e.le || "") || 0 };
    });
    return window.Documents.rubriques().then(function (Rb) {
      var rubs = Rb.filter(function (r) { return /^salarie-./.test(r) || r === "direction"; });
      return rubs.reduce(function (pr, rub) {
        return pr.then(function () {
          return signees(rub).then(function (S) {
            if (!S.length) return;
            var sid = rub === "direction" ? "direction" : rub.slice(8), s = S[0], x = par[sid];
            if (!x || s.le > String(x.le)) par[sid] = { sid: sid, le: s.le, id: "reparee-" + sid + "-" + s.le, nom: s.qui, quand: s.quand, doc: s.d };
            else if (s.le === String(x.le)) { x.doc = s.d; x.quand = s.quand || x.quand; if (!x.nom) x.nom = s.qui; }
          });
        });
      }, Promise.resolve());
    }).then(function () { return Object.keys(par).map(function (k) { return par[k]; }); });
  }
  /* Une suppression volontaire est plus récente que la fiche : on n'y touche pas. */
  function supprimeeExpres(cle, entree, c) {
    var M = window.Synchro.retraits(cle) || {}, x = (M.x || {})[entree], f = (M.f || {})[entree] || {};
    if (x && x >= c.quand) return true;
    if (f[c.id]) return true;
    return Object.keys(f).some(function (id) { return f[id] >= c.quand; });
  }
  function dire(texte) {
    var b = document.getElementById("fr-reparation");
    if (!texte) { if (b) b.remove(); return; }
    if (!document.body) return;
    if (!b) {
      b = document.createElement("div"); b.id = "fr-reparation"; b.setAttribute("role", "status");
      b.style.cssText = "position:fixed;left:12px;right:12px;bottom:12px;z-index:9998;max-width:640px;margin:0 auto;" +
        "padding:12px 14px;border-radius:10px;background:#fff6e0;color:#6b4a00;border:1px solid #f0d79a;" +
        "font:15px/1.4 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.18)";
      var x = document.createElement("button");
      x.type = "button"; x.textContent = "Fermer";
      x.style.cssText = "float:right;margin-left:12px;border:0;background:transparent;font:inherit;font-weight:600;color:inherit;text-decoration:underline";
      x.onclick = function () { b.remove(); };
      b.appendChild(x);
      var s = document.createElement("span"); s.className = "t"; b.appendChild(s);
      document.body.appendChild(b);
    }
    b.querySelector(".t").textContent = texte;
  }
  var VERROU_REP = "synchro-fiches-reparation";   /* local : ne voyage pas */
  var CLE_ESSAIS = "synchro-fiches-relectures";   /* local aussi */
  /* Rien n'a été relu de la fiche rétablie : ni réponse lue, ni réponse reprise. */
  function rienLu(f) {
    var r = f.relue;
    if (!r) return true;
    return !!r.aRelire || !(Array.isArray(r.lus) && r.lus.length);
  }
  function essais(c) { var E = lire(CLE_ESSAIS, {}) || {}; return E[c.sid + "|" + c.le] || 0; }
  function noterEssai(c) {
    var E = lire(CLE_ESSAIS, {}) || {}, k = c.sid + "|" + c.le;
    E[k] = (E[k] || 0) + 1;
    try { ls.setItem(CLE_ESSAIS, JSON.stringify(E)); } catch (e) {}
  }
  var EN_REPARATION = null;
  function reparer() {
    if (EN_REPARATION) return EN_REPARATION;
    if (!window.Documents || !window.Documents.rubriques || !window.Synchro || !window.Synchro.retraits) return Promise.resolve([]);
    if (role === "parc") return Promise.resolve([]);
    var v = parseInt(ls.getItem(VERROU_REP) || "0", 10);
    if (Date.now() - v < 120000) return Promise.resolve([]);
    ls.setItem(VERROU_REP, String(Date.now()));
    var faits = [], montre = false;
    EN_REPARATION = aRetablir().then(function (L) {
      var T0 = lire("flotte-conducteurs", {}) || {}, D0 = lire("direction-entreprise", {}) || {};
      var aFaire = L.filter(function (c) {
        var f = c.sid === "direction" ? D0.gerant : T0[c.sid];
        var cle = c.sid === "direction" ? "direction-entreprise" : "flotte-conducteurs", entree = c.sid === "direction" ? "gerant" : c.sid;
        if (f && f.recue) {
          /* Déjà rétablie, mais rien n'en a été relu (moteur indisponible,
             lecture manquée, ou rétablie sur un autre appareil dont la
             lecture a échoué) : on relit, pour la même fiche, trois fois au
             plus sur cet appareil. */
          if (!(f.recue.reparee && rienLu(f) && f.recue.le === c.le)) return false;
          /* Sans fiche signée sur cet appareil, il reste le registre et le
             suivi tachygraphe : on y reprend ce qui s'y trouve. */
          return c.doc ? essais(c) < 3 : true;
        }
        return !supprimeeExpres(cle, entree, c);
      });
      return aFaire.reduce(function (pr, c, i) {
        return pr.then(function () {
          ls.setItem(VERROU_REP, String(Date.now()));
          var qui = c.nom || c.sid;
          if (c.doc) { montre = true; dire("Fiche perdue de " + qui + " : relecture de sa fiche signée (" + (i + 1) + " sur " + aFaire.length + ")."); }
          var echec = "";
          if (c.doc) noterEssai(c);
          var lecture = !c.doc ? Promise.resolve(null) : window.Documents.lire(c.doc.id).then(function (d) {
            if (!d || !d.contenu) throw new Error((d && d.erreur) || "fiche signée illisible sur cet appareil");
            var blob = d.contenu instanceof Blob ? d.contenu : new Blob([d.contenu], { type: "image/png" });
            return relire(blob, c.sid === "direction" ? null : CHAMPS_FICHE);
          }).catch(function (e) {
            echec = String((e && e.message) || e || "erreur").slice(0, 120);
            try { console.error("Relecture de la fiche signée de " + qui + " : " + echec); } catch (x) {}
            return null;
          });
          return lecture.then(function (lu) {
            /* L'écriture relit la donnée à l'instant : rien de ce qui est
               arrivé pendant la lecture ne se perd. */
            var gerant = c.sid === "direction";
            var T = gerant ? (lire("direction-entreprise", {}) || {}) : (lire("flotte-conducteurs", {}) || {});
            var f = (gerant ? T.gerant : T[c.sid]) || {};
            if (f.recue && !(f.recue.reparee && rienLu(f))) return;
            var lus = [], repris = [];
            /* CE QUE L'APPLICATION GARDE AILLEURS (4 décembre 2026, au soir).
               En son temps, la fiche a aussi rempli le registre du personnel
               (versRegistre) et la page des heures (versHeures), que
               l'incident n'a pas touchés. Ces réponses-là reviennent sans
               lecture d'image : elles complètent les cases vides, jamais plus. */
            if (!gerant) {
              var sal0 = null;
              registre().forEach(function (s) { if (!sal0 && sidDe(s) === c.sid) sal0 = s; });
              var depuis = {};
              if (sal0) {
                var sx = String(sal0.sexe || "").toLowerCase();
                if (sx.indexOf("f") === 0) depuis.sexe = "F"; else if (sx.indexOf("m") === 0) depuis.sexe = "M";
                if (/^\d{4}-\d{2}-\d{2}$/.test(String(sal0.nais || ""))) depuis.nais = sal0.nais;
                if (String(sal0.naisLieu || "").trim()) depuis.naisLieu = String(sal0.naisLieu).trim();
                var nt = String(sal0.nat || "").trim();
                if (nt) depuis.nat = nt.charAt(0).toUpperCase() + nt.slice(1);
                if (String(sal0.adr || "").trim()) depuis.adresse = String(sal0.adr).trim();
                var nr = nirBrut(sal0.nir || sal0.secu);
                if (nirValide(nr)) depuis.nir = formeNir(nr);
                if (sal0.etr === "oui") {
                  depuis.ue = "non";
                  if (String(sal0.titT || "").trim()) depuis.titreType = String(sal0.titT).trim();
                  if (String(sal0.titN || "").trim()) depuis.titreNum = String(sal0.titN).trim();
                  if (/^\d{4}-\d{2}-\d{2}$/.test(String(sal0.titFin || ""))) depuis.titreFin = sal0.titFin;
                } else if (sal0.etr === "non") depuis.ue = "oui";
              }
              var cr0 = String(((lire("heures-reference", {}) || {})[c.sid] || {}).courriel || "").trim();
              if (cr0) depuis.courriel = cr0;
              /* Le suivi tachygraphe : ce que T.E.C y a saisi pour lui (numéro
                 et validité de sa carte conducteur, dates de ses papiers). */
              var su = (((lire("conformite-transport", {}) || {}).suivi) || {})[c.sid] || {};
              var iso = function (v) { v = String(v || "").trim(); return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : ""; };
              if (su.carte && String(su.carte.numero || "").trim()) depuis.carteNum = String(su.carte.numero).trim();
              if (su.carte && iso(su.carte.expiration)) depuis.carteCond = iso(su.carte.expiration);
              var de = su.docsEch || {};
              [["permis", "permisFin"], ["qualif", "carteQualif"], ["carte", "carteCond"], ["medical", "visitePermisFin"]].forEach(function (x) {
                if (!depuis[x[1]] && iso(de[x[0]])) depuis[x[1]] = iso(de[x[0]]);
              });
              Object.keys(depuis).forEach(function (k) {
                if (f[k] == null || String(f[k]).trim() === "") { f[k] = depuis[k]; repris.push(k); }
              });
            }
            /* Déjà rétablie, rien de lu et rien de repris : rien de neuf à écrire. */
            if (f.recue && !lu && !repris.length) return;
            /* UNE RÉPONSE COUPÉE PAR LE DESSIN. L'image ne garde que les
               quarante premiers signes d'une réponse : une longue adresse y
               est coupée. La fiche, en son temps, a rempli le registre du
               personnel avec la réponse entière (versRegistre) : si le
               registre commence exactement par ce qui a été lu, c'est elle. */
            if (lu && !gerant) {
              var sal = null;
              registre().forEach(function (s) { if (!sal && sidDe(s) === c.sid) sal = s; });
              var REG = { adresse: "adr", naisLieu: "naisLieu" };
              /* Le courriel, de même, est parti dans la page des heures
                 (versHeures) : une lecture peu sûre qui lui est identique est
                 bonne. */
              var cour = String(((lire("heures-reference", {}) || {})[c.sid] || {}).courriel || "").trim();
              lu.douteux = lu.douteux.filter(function (dx) {
                var rk = REG[dx.k], rv = sal && rk ? String(sal[rk] || "").trim() : "";
                var a = sansAccent(dx.lu || "");
                if (rv && dx.coupe && a.length >= 15 && sansAccent(rv).indexOf(a) === 0) { lu.champs[dx.k] = rv; return false; }
                if (dx.k === "courriel" && cour && cour.toLowerCase() === String(dx.lu || "").trim().toLowerCase()) { lu.champs.courriel = cour; return false; }
                return true;
              });
            }
            if (lu) Object.keys(lu.champs).forEach(function (k) {
              if (f[k] == null || String(f[k]).trim() === "") { f[k] = lu.champs[k]; lus.push(k); }
            });
            f.recue = { le: c.le, id: c.id, reparee: 1 };
            if (f.validee && f.validee.id === c.id) delete f.validee;
            if (f.maj) delete f.maj;
            var avant = f.relue || {};
            var uniques = function (T) { return T.filter(function (k, i) { return T.indexOf(k) === i; }); };
            f.relue = { le: isoDu(new Date()), fiche: c.le, lus: uniques((avant.lus || []).concat(lus)),
              repris: uniques((avant.repris || []).concat(repris)), douteux: lu ? lu.douteux : (avant.douteux || []), aRelire: !lu };
            if (!lu && echec) f.relue.echec = echec;
            if (gerant) { T.gerant = f; garder("direction-entreprise", T); } else { T[c.sid] = f; garder("flotte-conducteurs", T); }
            faits.push({ sid: c.sid, nom: qui, lus: lus.length + repris.length, douteux: lu ? lu.douteux.length : 0, relue: !!lu, echec: echec, doc: !!c.doc });
          });
        });
      }, Promise.resolve());
    }).then(function () {
      ls.removeItem(VERROU_REP);
      EN_REPARATION = null;
      if (faits.length) {
        var t = "Fiches rétablies d'après leur fiche signée : " + faits.map(function (x) { return x.nom; }).join(", ") +
          ". Leurs réponses sont à vérifier sur la page de chaque salarié.";
        var rates = faits.filter(function (x) { return !x.relue; });
        if (rates.length) t += " Fiche signée non relue sur cet appareil pour " + rates.map(function (x) {
          return x.nom + " (" + (x.doc ? (x.echec || "lecture impossible") : "fiche signée absente de cet appareil") + ")";
        }).join(", ") + ".";
        try { window.sessionStorage.setItem("fiches-retablies-dit", t); } catch (e) {}
        try { var f0 = window.sessionStorage.getItem("fiches-fouille-dit"); if (f0) t = f0 + " " + t; } catch (e) {}
        dire(t);
        /* La page se redessine avec les fiches rétablies, sauf si l'on écrit. */
        var a = document.activeElement;
        if (!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) window.setTimeout(function () { window.location.reload(); }, 1500);
      } else if (montre) dire("");
      return faits;
    }, function (e) {
      ls.removeItem(VERROU_REP);
      EN_REPARATION = null;
      if (montre) dire("");
      return faits;
    });
    return EN_REPARATION;
  }
  /* LA FOUILLE DU SERVEUR (5 décembre 2026). Une fois par appareil de T.E.C :
     - les fiches envoyées par les salariés encore gardées par le serveur,
       que l'application croyait rangées : rangées de nouveau, entières, avec
       photos et signature ;
     - les documents retirés le 4 décembre dont le serveur garde encore le
       contenu : une fiche signée est rendue à son salarié (nom relu sur
       l'image), le reste va dans « Pièces retrouvées le 5 décembre », à
       trier. Le résultat est dit à l'écran, même quand il n'y a rien. */
  var CLE_FOUILLE = "synchro-fouille-5-decembre";   /* local */
  function fouiller() {
    if (role === "parc" || ls.getItem(CLE_FOUILLE)) return Promise.resolve(null);
    if (!window.Synchro || !window.Synchro.fouillerRetraits || !window.Documents) return Promise.resolve(null);
    var bilan = { fiches: [], docs: 0, retires: 0, signees: [] };
    var R = lire(CLE_RANGEES, []) || [], parId = {};
    R.forEach(function (e) { if (e && e.id) parId[e.id] = e; });
    dire("Recherche sur le serveur des fiches et documents perdus...");
    var T0 = lire("flotte-conducteurs", {}) || {};
    var vide = function (sid) { var f = T0[sid] || {}; return !f.recue || (f.recue.reparee && rienLu(f)); };
    return appel("GET", "liste").then(function (r) { return r.ok ? r.json() : []; }, function () { return []; }).then(function (L) {
      var aRanger = (L || []).filter(function (it) { var e = parId[it.id]; return e && e.sid !== "direction" && vide(e.sid); });
      return aRanger.reduce(function (pr, it) {
        return pr.then(function () {
          return chargerFiche(it.id).then(function (F) { return ranger(it.id, F); }).then(function (ok) {
            if (ok) bilan.fiches.push(parId[it.id].nom);
          }, function () {});
        });
      }, Promise.resolve());
    }).then(function () {
      return window.Synchro.fouillerRetraits();
    }).then(function (res) {
      if (!res || !res.trouves) return;
      bilan.retires = res.retires;
      return res.trouves.reduce(function (pr, x, i) {
        return pr.then(function () {
          var o = x.octets, png = o[0] === 0x89 && o[1] === 0x50, jpg = o[0] === 0xff && o[1] === 0xd8;
          var type = png ? "image/png" : (jpg ? "image/jpeg" : (x.texte ? "text/plain" : "application/octet-stream"));
          var blob = x.texte ? new TextDecoder().decode(o) : new Blob([o], { type: type });
          var ext = png ? ".png" : (jpg ? ".jpg" : "");
          var mettre = function (rub, nom) {
            return window.Documents.enregistrer(rub, { nom: nom, sorte: "depose", type: type, contenu: blob }).then(function () { bilan.docs++; });
          };
          var autre = function () { return mettre("pieces-retrouvees", "Pièce retrouvée le 5 décembre 2026, n° " + (i + 1) + ext); };
          if (!png) return autre();
          /* Une fiche signée ? On relit son nom et son prénom. */
          return relire(blob, ["nom", "prenom"]).then(function (lu) {
            var c = { nom: lu.champs.nom || "", prenom: lu.champs.prenom || "" }, sal = c.nom ? salarieDe(c, null) : null;
            if (!sal) return autre();
            var sid = sidDe(sal), qui = ((sal.nom || "").trim() + " " + (sal.pre || "").trim()).trim();
            var e = R.filter(function (z) { return z.sid === sid; })[0];
            var quand = enFrancais((e && (e.fait || e.le)) || isoDu(new Date()));
            bilan.signees.push(qui);
            return window.Documents.enregistrer("salarie-" + sid, { nom: qui + ", fiche chauffeur signée (" + quand + ").png", sorte: "produit", type: "image/png", contenu: blob })
              .then(function () { bilan.docs++; });
          }, autre);
        });
      }, Promise.resolve());
    }).then(function () {
      try { ls.setItem(CLE_FOUILLE, new Date().toISOString()); } catch (e) {}
      var t = "Recherche sur le serveur terminée. ";
      if (bilan.fiches.length) t += "Fiches retrouvées entières : " + bilan.fiches.join(", ") + ". ";
      if (bilan.docs) t += bilan.docs + " document" + (bilan.docs > 1 ? "s retrouvés" : " retrouvé") +
        (bilan.signees.length ? ", dont les fiches signées de " + bilan.signees.join(", ") : "") + ". ";
      if (!bilan.fiches.length && !bilan.docs) t += "Le serveur ne garde plus rien des fiches perdues (" + bilan.retires + " documents retirés le 4 décembre, aucun contenu restant).";
      try { window.sessionStorage.setItem("fiches-fouille-dit", t); } catch (e) {}
      dire(t);
      return bilan;
    }, function (e) {
      dire("La recherche sur le serveur n'a pas pu se faire (" + String((e && e.message) || e).slice(0, 80) + "). Rouvrez la page.");
      return null;
    });
  }
  /* RETROUVER SES PIÈCES DANS LA CORBEILLE DU SERVEUR (7 décembre 2026).
     Demande : un bouton qui cherche dans la corbeille les documents et la
     fiche d'un salarié, et les remet dans sa page. Deux corbeilles :
     - celle des documents partagés (synchro.js, Synchro.retrouverDocs) ;
     - celle des fiches envoyées par les salariés, gardées trente jours après
       leur rangement : chaque fiche y est relue, et celles de ce salarié
       rendent leurs photos et leur fiche signée absentes de ses documents,
       et leurs réponses aux cases restées vides.
     Rien n'est effacé ni remplacé : une pièce déjà là, une case déjà
     remplie, une validation, restent comme elles sont. */
  function retrouver(sid, parler) {
    parler = parler || dire;
    var rub = "salarie-" + sid, bilan = { docs: [], deja: 0, fiches: 0, cases: 0 };
    var R = lire(CLE_RANGEES, []) || [], parId = {};
    R.forEach(function (e) { if (e && e.id) parId[e.id] = e; });
    var sal = null;
    registre().forEach(function (s) { if (sidDe(s) === sid) sal = s; });
    var qui = sal ? ((sal.nom || "").trim() + " " + (sal.pre || "").trim()).trim() : sid.replace(/-/g, " ").toUpperCase();
    /* Les noms des pièces que le partage vient de remettre ou savait déjà
       là : la fiche de la corbeille ne les repose pas une seconde fois. */
    var connues = {};
    var docsServeur = window.Synchro && window.Synchro.retrouverDocs
      ? window.Synchro.retrouverDocs(rub, parler).then(function (b) {
          bilan.docs = bilan.docs.concat(b.remis || []); bilan.deja += (b.deja || []).length;
          (b.remis || []).concat(b.deja || []).forEach(function (n) { connues[n] = 1; });
        })
      : Promise.resolve();
    return docsServeur.then(function () {
      parler("Lecture des fiches gardées à la corbeille...");
      return appel("GET", "corbeille").then(function (r) { return r.ok ? r.json() : []; }, function () { return []; });
    }).then(function (L) {
      /* Les fiches rangées pour un autre salarié ne sont pas ouvertes. */
      L = (L || []).filter(function (x) { return x && x.id && (!parId[x.id] || parId[x.id].sid === sid); });
      var siennes = [];
      return L.reduce(function (pr, x, i) {
        return pr.then(function () {
          parler("Lecture des fiches gardées à la corbeille : " + (i + 1) + " sur " + L.length + "...");
          return appel("GET", "corbeille/" + x.id).then(function (r) { if (!r.ok) throw new Error(); return r.arrayBuffer(); })
            .then(ouvrir).then(function (F) {
              if (!F || !F.champs || F.champs.type === "gerant") return;
              var s = salarieDe(F.champs, x.id);
              if (s && sidDe(s) === sid) siennes.push({ id: x.id, F: F });
            }).catch(function () {});
        });
      }, Promise.resolve()).then(function () { return siennes; });
    }).then(function (siennes) {
      bilan.fiches = siennes.length;
      if (!siennes.length || !window.Documents) return;
      /* La plus récente d'abord : c'est elle qui remplit les cases vides. */
      siennes.sort(function (a, b) { return String(b.F.fait || "") < String(a.F.fait || "") ? -1 : 1; });
      return window.Documents.liste(rub).then(function (D) {
        var noms = {};
        D.forEach(function (d) { noms[String(d.nom || "")] = 1; });
        function poser(nom, sorte, type, blob) {
          if (connues[nom]) return Promise.resolve();
          if (noms[nom]) { bilan.deja++; return Promise.resolve(); }
          noms[nom] = 1;
          return window.Documents.enregistrer(rub, { nom: nom, sorte: sorte, type: type, contenu: blob })
            .then(function () { bilan.docs.push(nom); });
        }
        return siennes.reduce(function (pr, x) {
          var F = x.F, quand = enFrancais(F.fait);
          return pr.then(function () {
            return Object.keys(F.photos || {}).reduce(function (p2, k) {
              var p = F.photos[k];
              return p2.then(function () { return blobDe(p.image); }).then(function (b) {
                return poser(qui + ", " + p.titre.charAt(0).toLowerCase() + p.titre.slice(1) + " (" + quand + ").jpg", "depose", "image/jpeg", b);
              });
            }, Promise.resolve());
          }).then(function () { return ficheImage(F); }).then(function (b) {
            return poser(qui + ", fiche chauffeur signée (" + quand + ").png", "produit", "image/png", b);
          }).then(function () {
            var T = lire("flotte-conducteurs", {}) || {}, f = T[sid] || {}, c = F.champs || {}, n = 0;
            var avant = JSON.stringify(f);
            CHAMPS_FICHE.forEach(function (k) {
              if (c[k] != null && c[k] !== "" && (f[k] == null || f[k] === "")) { f[k] = c[k]; n++; }
            });
            /* Une fiche rétablie vide le 4 décembre redevient la fiche reçue. */
            if (!f.recue || f.recue.reparee) { f.recue = { le: F.fait, id: x.id }; delete f.relue; }
            if (JSON.stringify(f) !== avant) { T[sid] = f; garder("flotte-conducteurs", T); }
            bilan.cases += n;
          });
        }, Promise.resolve());
      });
    }).then(function () { return bilan; });
  }
  window.FichesRecues.retrouver = retrouver;

  /* LES PHOTOS SANS NOM DE LA CORBEILLE (8 décembre 2026). Demande : faire
     sortir de la corbeille du serveur toutes les photos dont le nom est
     perdu, avec leur date de retrait, pour que T.E.C reconnaisse celles d'un
     salarié et les mette dans sa fiche. Elles vont dans « Pièces
     retrouvées ». Chacune porte un repère tiré de son contenu : une photo
     déjà sortie, ou déjà mise dans la fiche d'un salarié, ne ressort pas une
     seconde fois. */
  var RUB_SANS_NOM = "pieces-retrouvees", DEBUT_SANS_NOM = "Photo de la corbeille n° ";
  function repereDe(nom) { var m = /corbeille n° ([0-9a-f]{8})/.exec(String(nom || "")); return m ? m[1] : ""; }
  function quandRetire(iso) {
    var d = new Date(iso);
    if (!iso || isNaN(d.getTime())) return "";
    return enFrancais(isoDu(d)) + " à " + d.getHours() + " h " + ("0" + d.getMinutes()).slice(-2);
  }
  function ressortir(parler) {
    parler = parler || dire;
    if (!window.Synchro || !window.Synchro.photosSansNom || !window.Documents) return Promise.reject(new Error("pas disponible sur cet appareil"));
    var deja = {}, parTaille = {}, bilan = { nouvelles: 0, deja: 0, corbeille: 0 };
    /* Une photo de la corbeille dont le contenu est déjà dans un document
       (même taille, puis même empreinte) est déjà là : elle ne ressort pas. */
    function dejaLa(x, code) {
      var ids = parTaille[x.octets.length] || [];
      return ids.reduce(function (pr, id) {
        return pr.then(function (vu) {
          if (vu) return true;
          return window.Documents.lire(id).then(function (d) {
            if (!d || !d.contenu || !d.contenu.arrayBuffer) return false;
            return d.contenu.arrayBuffer().then(function (a) { return S.digest("SHA-256", a); })
              .then(function (h) { return hex(h).slice(0, 8) === code; });
          }).catch(function () { return false; });
        });
      }, Promise.resolve(false));
    }
    return window.Documents.rubriques().then(function (R) {
      return Promise.all((R || []).map(function (r) { return window.Documents.liste(r).catch(function () { return []; }); }));
    }).then(function (LL) {
      LL.forEach(function (L) {
        L.forEach(function (d) {
          var c = repereDe(d.nom); if (c) deja[c] = 1;
          if (d.taille) (parTaille[d.taille] = parTaille[d.taille] || []).push(d.id);
        });
      });
      return window.Synchro.photosSansNom(parler);
    }).then(function (res) {
      bilan.corbeille = res.corbeille;
      return res.trouves.reduce(function (pr, x) {
        var code;
        return pr.then(function () { return S.digest("SHA-256", x.octets); }).then(function (h) {
          code = hex(h).slice(0, 8);
          return deja[code] ? true : dejaLa(x, code);
        }).then(function (vu) {
          if (vu) { bilan.deja++; return; }
          deja[code] = 1;
          var q = quandRetire(x.retire);
          var nom = DEBUT_SANS_NOM + code + (q ? ", retirée le " + q : "") + (x.type === "image/png" ? ".png" : ".jpg");
          return window.Documents.enregistrer(RUB_SANS_NOM, { nom: nom, sorte: "depose", type: x.type, contenu: new Blob([x.octets], { type: x.type }) })
            .then(function () { bilan.nouvelles++; });
        });
      }, Promise.resolve());
    }).then(function () { return bilan; });
  }
  function photosRessorties() {
    if (!window.Documents) return Promise.resolve([]);
    return window.Documents.liste(RUB_SANS_NOM).then(function (L) {
      return L.filter(function (d) { return String(d.nom || "").indexOf(DEBUT_SANS_NOM) === 0; })
        .sort(function (a, b) { return String(a.nom) < String(b.nom) ? -1 : 1; });
    }, function () { return []; });
  }
  /* La photo reconnue va dans la fiche du salarié, sous son nom, et sort des
     pièces retrouvées. */
  function attribuer(docId, sid) {
    var sal = null;
    registre().forEach(function (s) { if (sidDe(s) === sid) sal = s; });
    var qui = sal ? ((sal.nom || "").trim() + " " + (sal.pre || "").trim()).trim() : sid.replace(/-/g, " ").toUpperCase();
    return window.Documents.lire(docId).then(function (d) {
      if (!d || !d.contenu) throw new Error("photo introuvable");
      var ext = /\.png$/i.test(d.nom || "") ? ".png" : ".jpg";
      return window.Documents.enregistrer("salarie-" + sid, { nom: qui + ", photo retrouvée à la corbeille n° " + repereDe(d.nom) + ext,
        sorte: "depose", type: d.type || "image/jpeg", contenu: d.contenu instanceof Blob ? d.contenu : new Blob([d.contenu], { type: d.type || "image/jpeg" }) })
        .then(function () { return window.Documents.supprimer(docId); });
    });
  }
  window.FichesRecues.ressortir = ressortir;
  window.FichesRecues.photosRessorties = photosRessorties;
  window.FichesRecues.attribuer = attribuer;
  window.FichesRecues.fouiller = fouiller;
  window.FichesRecues.reparer = reparer;
  window.FichesRecues.relire = relire;
  window.FichesRecues.ficheImage = ficheImage;
  /* Une page quittée pendant la réparation rend la main tout de suite. */
  window.addEventListener("pagehide", function () { if (EN_REPARATION) { try { ls.removeItem(VERROU_REP); } catch (e) {} } });

  /* ─── les gestes ─── */
  function surCoche(ev) {
    var c = ev.target; if (!c || !c.getAttribute || !c.getAttribute("data-coche")) return;
    var cid = c.getAttribute("data-coche");
    if (c.checked) ETAT.coches[cid] = 1; else delete ETAT.coches[cid];
    rendre();
  }
  [hote, hote2].forEach(function (h) { if (h) h.addEventListener("change", surCoche); });
  function surClic(ev) {
    var b = ev.target.closest ? ev.target.closest("[data-fr]") : null; if (!b) return;
    var q = b.getAttribute("data-fr"), id = b.getAttribute("data-id");
    if (q === "activer") {
      b.disabled = true; b.textContent = "Création du lien...";
      activer().then(charger, function (e) {
        ETAT.msg = e && e.message === "deja"
          ? "Le lien a déjà été créé sur un autre appareil. Il apparaîtra ici dès que le dossier se sera mis à jour : rouvrez la page dans un instant."
          : "Le lien n'a pas pu être créé : vérifiez la connexion et réessayez.";
        rendre();
      });
    } else if (q === "copier") {
      var t = lien();
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () {
        b.textContent = "Lien copié";
      }, function () { var i = hote.querySelector(".fr-lien input"); i.select(); document.execCommand("copy"); b.textContent = "Lien copié"; });
    } else if (q === "partager") {
      navigator.share({ title: "Fiche chauffeur T.E.C", text: "Merci de remplir votre fiche chauffeur, avec les photos de vos papiers :", url: lien() }).catch(function () {});
    } else if (q === "copier-m") {
      var tm = lien() + "&m=1";
      (navigator.clipboard ? navigator.clipboard.writeText(tm) : Promise.reject()).then(function () {
        b.textContent = "Lien copié";
      }, function () { var i = b.closest(".fr-lien").querySelector("input"); i.select(); document.execCommand("copy"); b.textContent = "Lien copié"; });
    } else if (q === "copier-g") {
      var tg = lienGerant();
      (navigator.clipboard ? navigator.clipboard.writeText(tg) : Promise.reject()).then(function () {
        b.textContent = "Lien copié";
      }, function () { var i = b.closest(".fr-lien").querySelector("input"); i.select(); document.execCommand("copy"); b.textContent = "Lien copié"; });
    } else if (q === "partager-g") {
      navigator.share({ title: "Fiche du gérant T.E.C", text: "Merci de remplir votre fiche de gérant, avec les photos de vos papiers :", url: lienGerant() }).catch(function () {});
    } else if (q === "partager-m") {
      navigator.share({ title: "Fiche salarié T.E.C", text: "Merci de remplir votre fiche, avec les dates de votre congé de maternité et les photos de vos papiers :", url: lien() + "&m=1" }).catch(function () {});
    } else if (q === "voir") {
      ETAT.ouvertes[id] = !ETAT.ouvertes[id]; rendre();
      if (ETAT.ouvertes[id] && !ETAT.fiches[id]) {
        appel("GET", "depot/" + id).then(function (r) { if (!r.ok) throw new Error(); return r.arrayBuffer(); })
          .then(ouvrir).then(function (F) { ETAT.fiches[id] = F; rendre(); },
            function () { ETAT.fiches[id] = { erreur: "Cette fiche ne s'ouvre pas sur cet appareil. Rouvrez la page dans un instant, le temps que le dossier se mette à jour." }; rendre(); });
      }
    } else if (q === "actualiser") {
      ETAT.msg = ""; b.textContent = "Vérification..."; charger();
    } else if (q === "retirer") {
      if (!window.confirm("Supprimer cette fiche ? Ses réponses sortent de la fiche du salarié, et ses photos et sa fiche signée de ses documents.")) return;
      retirer(id, b.getAttribute("data-sid")).then(function () { ETAT.msg = "Fiche supprimée."; rendre(); }, function () { rendre(); });
    } else if (q === "copier-liste") {
      var gq = b.getAttribute("data-g");
      var TITRES = { rouge: "Fiche pas encore remplie", orange: "Fiche à vérifier", vert: "Fiche validée", perdue: "Fiche perdue le 4 décembre, à faire remplir de nouveau" };
      var t = (TITRES[gq] || "Liste") + " :\n" + etats().filter(function (p) { return p.etat === gq; }).map(function (p) { return "- " + p.nom; }).join("\n");
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { b.textContent = "Liste copiée"; },
        function () { window.prompt("Copiez la liste :", t); });
    } else if (q === "inscrire" || q === "inscrire-tous" || q === "inscrire-coches") {
      var ids = q === "inscrire" ? [id] : ETAT.liste.filter(function (it) {
        var r = ETAT.resumes[it.id] || {}, fa = lire(CLE_FAITES, {});
        return !fa[it.id] && r.nom && r.type !== "gerant" && !salarieDe(r, it.id) && !enAttenteDeVerif(it.id) && !ETAT.doublons[it.id] &&
          dansGroupe(it, b.getAttribute("data-groupe") || "") && (q === "inscrire-tous" || ETAT.coches[it.id]);
      }).map(function (it) { return it.id; });
      if (!ids.length) return;
      ids.forEach(function (x) { delete ETAT.coches[x]; });
      b.disabled = true; b.textContent = "Inscription au registre...";
      var faits = [];
      ids.reduce(function (pr, x) {
        return pr.then(function () {
          return chargerFiche(x).then(function (F) {
            if (F.champs && F.champs.type === "gerant") return;
            inscrire(F);
            return ranger(x, F).then(function (ok) { if (ok) faits.push(((F.champs.nom || "") + " " + (F.champs.prenom || "")).trim()); });
          }, function () {});
        });
      }, Promise.resolve()).then(function () {
        ETAT.msg = faits.length ? "Inscrits au registre et fiche rangée : " + faits.join(", ") + ". Au registre, leur ligne est en rouge : date d'entrée, emploi et contrat à compléter." : "Aucune fiche n'a pu être rangée : rouvrez la page.";
        if (faits.length && window.Flotte && window.Flotte.rendre) window.Flotte.rendre();
        if (faits.length && window.SalariesPage && window.SalariesPage.recharger) window.SalariesPage.recharger();
        charger();
      });
      return;
    } else if (q === "rattacher") {
      var sel = document.querySelector('[data-sel="' + id + '"]');
      if (!sel || !sel.value) { ETAT.msg = "Choisissez d'abord le salarié dans la liste."; rendre(); return; }
      var lies = lire("fiches-rattachees", {}); lies[id] = sel.value; garder("fiches-rattachees", lies);
      q = "reporter";
    }
    if (q === "reporter") {
      b.disabled = true; b.textContent = "Rangement...";
      ETAT.etape = "lecture de la fiche reçue"; ETAT.raison = "";
      /* LE RANGEMENT QUI ÉCHOUE DIT POURQUOI (15 décembre 2026). Le bouton
         revenait sans un mot, le message restant en haut de la liste, hors de
         l'écran. L'étape et la raison s'affichent maintenant à l'écran. */
      var echec = function (e) {
        var n = e && e.name, m = String((e && e.message) || e || "");
        var raison = (n === "QuotaExceededError" || /quota|storage|space|plein/i.test(m))
          ? "la mémoire de l'application sur cet appareil est pleine"
          : (m || n || "inconnue");
        ETAT.msg = "Le rangement n'a pas pu se faire. Étape : " + (ETAT.etape || "?") + ". Raison : " + raison + ".";
        rendre();
        try { window.alert(ETAT.msg); } catch (x) {}
      };
      chargerFiche(id).then(function (F) { return ranger(id, F); }).then(function (ok) {
        var der = lire(CLE_RANGEES, [])[0] || {};
        if (ok && der.sid === "direction") location.href = "mes-documents.html?r=direction";
        else if (ok) location.href = "salaries.html?s=" + encodeURIComponent(der.sid) + "&v=fiche";
        else echec(new Error(ETAT.raison || "le rangement n'a rien fait"));
      }, echec);
    } else if (q === "supprimer") {
      if (!window.confirm("Supprimer cette fiche reçue ? Pensez à la reporter d'abord.")) return;
      appel("DELETE", "depot/" + id).then(function () { delete ETAT.fiches[id]; tranchee(id); charger(); });
    }
  }
  [hote, hote2].forEach(function (h) { if (h) h.addEventListener("click", surClic); });
  [hote, hote2].forEach(function (h) {
    if (h) h.addEventListener("pointerdown", function () { GESTE = Date.now(); }, true);
  });

  function charger() {
    rendre();
    if (!lire(CLE_PRIV, null)) {
      /* Le lien peut avoir été créé sur un autre appareil : la clé arrive avec
         le partage du dossier. On le dit, sans en créer une seconde. */
      fetch("/fiches/cle", { cache: "no-store" }).then(function (r) {
        if (r.ok && hote) { ETAT.msg = ""; hote.querySelector(".fr-b").outerHTML = '<p class="fr-doux">Le lien a déjà été créé sur un autre appareil. Il apparaîtra ici dès que le dossier se sera mis à jour : rouvrez la page dans un instant.</p>'; }
      }).catch(function () {});
      return;
    }
    appel("GET", "liste").then(function (r) { if (!r.ok) throw new Error(); return r.json(); }).then(function (L) {
      ETAT.liste = L.sort(function (a, b) { return a.quand < b.quand ? 1 : -1; });
      return Promise.all(L.map(function (it) {
        if (!it.resume || ETAT.resumes[it.id]) return null;
        return ouvrir(deB64(it.resume)).then(function (r) { ETAT.resumes[it.id] = r; }, function () {});
      }));
    }).then(analyser).then(function () {
      ouvrirDemande();
      rendre();
      return rangerTout().then(function (n) {
        var d = new Date(); ETAT.vu = ("0" + d.getHours()).slice(-2) + " h " + ("0" + d.getMinutes()).slice(-2);
        if (n && hote) ETAT.msg = n + " fiche" + (n > 1 ? "s rangées" : " rangée") + " dans la page du salarié.";
        if (n && window.Flotte && window.Flotte.rendre) window.Flotte.rendre();
        if (n && window.SalariesPage && window.SalariesPage.recharger) window.SalariesPage.recharger();
        rendre();
      });
    }, function () { ETAT.msg = "La liste des fiches n'a pas pu être lue : vérifiez la connexion."; rendre(); });
  }
  charger();
  /* La réparation des fiches perdues, une fois le partage de la page fait
     (sur le site de T.E.C seulement : ailleurs, pas de partage). */
  try {
    var dit = window.sessionStorage.getItem("fiches-retablies-dit"), fou = window.sessionStorage.getItem("fiches-fouille-dit");
    if (dit) window.sessionStorage.removeItem("fiches-retablies-dit");
    if (fou) window.sessionStorage.removeItem("fiches-fouille-dit");
    if (dit || fou) dire([fou, dit].filter(Boolean).join(" "));
  } catch (e) {}
  if (window.Synchro && window.Synchro.pret) {
    window.Synchro.pret().then(function () {
      window.setTimeout(function () { fouiller().then(function (b) { if (b && (b.docs || b.fiches.length)) window.Synchro.maintenant(); return reparer(); }); }, 600);
    });
  }
  /* EN DIRECT (26 novembre 2026) : tant que la page est ouverte et visible,
     on regarde toutes les 30 secondes si une fiche est arrivée. Seule la
     liste est demandée, quelques octets ; la fiche n'est téléchargée que si
     elle est nouvelle. */
  setInterval(function () {
    if (document.visibilityState === "visible" && lire(CLE_PRIV, null)) charger();
  }, 30000);
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible" && lire(CLE_PRIV, null)) charger();
  });
})();
