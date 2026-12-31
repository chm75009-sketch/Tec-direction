/* LES RAPPORTS D'INFRACTIONS DE MMS, CÔTÉ T.E.C (31 décembre 2026). Voir
   rapports-mms.html.

   Le rapport arrive chiffré avec la clé publique des fiches ; il s'ouvre ici
   avec la clé privée du dossier (« fiches-cle-privee »). Il est lu avec le
   lecteur de PDF de l'application, ligne par ligne, sur le modèle
   « Rapport d'infractions » 2.2.0.

   LES LIGNES SÛRES ET LES LIGNES À VÉRIFIER. Une ligne est mise en réserve,
   hors de la lettre, quand :
   - le rapport ne lui donne aucun libellé (code « 15.6.1 », par exemple) ;
   - elle relève, pour la directive 2002/15, une durée de treize heures ou
     plus : peu crédible pour un travail réel, elle peut venir d'une carte
     restée insérée ou d'une activité mal saisie ;
   - elle couvre plus de vingt-quatre heures : elle dépend alors d'un repos
     peut-être mal enregistré ;
   - elle commence au même instant qu'une durée peu crédible.
   Ces règles reprennent le tri fait à la main le 30 décembre 2026 sur les
   rapports de M. DIA et de M. EL GUEHOUDI, validé par l'utilisatrice.

   LA MESURE. Sans sanction dans les trois dernières années, un avertissement
   est proposé ; avec des sanctions antérieures, une mise à pied disciplinaire
   ou un licenciement pour faute. Une sanction de plus de trois ans ne peut
   être invoquée (L. 1332-5, LEGIARTI000006901451, lu le 31 décembre 2026).
   Le chef d'entreprise choisit ; la procédure s'ouvre dans « Procédures »,
   remplie, et il la vérifie avant de l'enregistrer. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var S = window.crypto.subtle, ls = window.localStorage;
  var CLE_R = "mms-rapports", CLE_PRIV = "fiches-cle-privee";
  function ech(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function lire(k, d) { try { var v = JSON.parse(ls.getItem(k) || "null"); return v == null ? d : v; } catch (e) { return d; } }
  function garder(k, v) { try { ls.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function hex(b) { return Array.prototype.map.call(new Uint8Array(b), function (x) { return ("0" + x.toString(16)).slice(-2); }).join(""); }
  function deB64(s) { var b = window.atob(s), t = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) t[i] = b.charCodeAt(i); return t; }
  function plat(s) { return String(s == null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
  function jjmmaaaa(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || "")); return m ? m[3] + "/" + m[2] + "/" + m[1] : ""; }
  function isoJour(d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function quand(iso) { var d = new Date(iso); if (isNaN(d)) return ""; return jjmmaaaa(isoJour(d)) + " à " + d.getHours() + " h " + ("0" + d.getMinutes()).slice(-2); }
  function hm(s) { var m = /^(\d+):(\d\d)$/.exec(s || ""); return m ? m[1] + " h " + m[2] : s; }
  function minutes(s) { var m = /^(\d+):(\d\d)$/.exec(s || ""); return m ? (+m[1]) * 60 + (+m[2]) : 0; }
  function instant(s) { var m = /^(\d\d)\/(\d\d)\/(\d{4}) (\d\d):(\d\d)$/.exec(s || ""); return m ? new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5]).getTime() : 0; }
  function plage(L) {
    var d = L.debut.split(" "), f = L.fin.split(" ");
    var h = function (x) { var p = x.split(":"); return (+p[0]) + " h " + p[1]; };
    return d[0] === f[0] ? "le " + d[0] + ", de " + h(d[1]) + " à " + h(f[1]) : "du " + d[0] + " à " + h(d[1]) + " au " + f[0] + " à " + h(f[1]);
  }

  /* ─── le serveur ─── */
  var JETON = null;
  function jeton() {
    if (JETON) return Promise.resolve(JETON);
    var b64 = ""; try { b64 = sessionStorage.getItem("synchro-cle") || ""; } catch (e) {}
    if (!b64) return Promise.reject(new Error("cle"));
    var brut = deB64(b64), et = new TextEncoder().encode("synchro-tec|"), t = new Uint8Array(et.length + brut.length);
    t.set(et); t.set(brut, et.length);
    return S.digest("SHA-256", t).then(function (h) { JETON = hex(h); return JETON; });
  }
  function appel(methode, chemin, corps) {
    return jeton().then(function (j) {
      var o = { method: methode, headers: { "x-synchro-jeton": j }, cache: "no-store" };
      if (corps) { o.body = JSON.stringify(corps); o.headers["content-type"] = "application/json"; }
      return fetch("/mms/" + chemin, o);
    });
  }
  function ouvrirPaquet(octets) {
    var j = lire(CLE_PRIV, null);
    if (!j) return Promise.reject(new Error("priv"));
    var t = new Uint8Array(octets);
    return Promise.all([S.importKey("jwk", j, { name: "ECDH", namedCurve: "P-256" }, false, ["deriveKey"]),
      S.importKey("raw", t.slice(0, 65), { name: "ECDH", namedCurve: "P-256" }, false, [])]).then(function (k) {
      return S.deriveKey({ name: "ECDH", public: k[1] }, k[0], { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    }).then(function (cle) {
      return S.decrypt({ name: "AES-GCM", iv: t.slice(65, 77) }, cle, t.slice(77));
    }).then(function (b) { return JSON.parse(new TextDecoder().decode(b)); });
  }

  /* ─── la lecture du rapport ─── */
  var PDF = null;
  function lecteur() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (PDF) return PDF;
    PDF = new Promise(function (ok, non) {
      var s = document.createElement("script"); s.src = "pdfjs.js";
      s.onload = function () { if (!window.pdfjsLib) return non(new Error("pdf")); window.pdfjsLib.GlobalWorkerOptions.workerSrc = "pdfjs.worker.js"; ok(window.pdfjsLib); };
      s.onerror = function () { non(new Error("pdf")); }; document.head.appendChild(s);
    });
    return PDF;
  }
  /* Les fragments d'une page, regroupés en lignes de même ordonnée, de haut
     en bas et de gauche à droite (comme lecture-rapport.js). */
  function lignesPdf(u8) {
    return lecteur().then(function (L) { return L.getDocument({ data: u8 }).promise; }).then(function (doc) {
      var out = [], n = 1;
      function page() {
        if (n > doc.numPages) return Promise.resolve(out);
        return doc.getPage(n++).then(function (p) { return p.getTextContent(); }).then(function (tc) {
          var rangs = [];
          tc.items.forEach(function (it) {
            if (typeof it.str !== "string") return;
            var y = it.transform[5], r = null;
            for (var i = 0; i < rangs.length; i++) if (Math.abs(rangs[i].y - y) <= 2.5) { r = rangs[i]; break; }
            if (!r) { r = { y: y, its: [] }; rangs.push(r); }
            r.its.push(it);
          });
          rangs.sort(function (a, b) { return b.y - a.y; }).forEach(function (r) {
            out.push(r.its.sort(function (a, b) { return a.transform[4] - b.transform[4]; }).map(function (i) { return i.str; }).join(" ").replace(/\s+/g, " ").trim());
          });
          return page();
        });
      }
      return page();
    });
  }
  var LIGNE = /^(\d+) (\d\d\/\d\d\/\d{4} \d\d:\d\d) (\d\d\/\d\d\/\d{4} \d\d:\d\d) (\S+) (\d+:\d\d) (\d+:\d\d) (\d+:\d\d)$/;
  function analyser(T) {
    var A = { modele: "inconnu", conducteur: "", carte: "", periode: null, lignes: [], aucun: [] };
    var titre = T.some(function (l) { return /^RAPPORT D'INFRACTIONS$/i.test(l); });
    var version = T.some(function (l) { return /^2\.2\.0$/.test(l); });
    T.forEach(function (l, i) {
      var m;
      if ((m = /^Nom du conducteur (.+)$/.exec(l))) A.conducteur = m[1].trim();
      else if ((m = /^Numéro de carte (\S+)/.exec(l))) A.carte = m[1];
      else if ((m = /^P[ée]riode \S+ (\d\d\/\d\d\/\d{4}) \d\d:\d\d - (\d\d\/\d\d\/\d{4}) \d\d:\d\d/.exec(l))) A.periode = { de: m[1], a: m[2] };
      else if ((m = /^(2014\/165\/\S+) (.+?) (\d+|-) (\d+|-) (\d+|-) (\d+|-) (\d+|-)$/.exec(l))) {
        if (/^\d+$/.test(m[3]) && +m[3] > 0) A.aucun.push({ code: m[1], lib: m[2].trim(), n: +m[3] });
      } else if ((m = LIGNE.exec(l))) {
        var suite = T[i + 1] || "", lib = "", grav = "", g;
        if (!LIGNE.test(suite) && (g = /^(.*?)\s*\b(IM|IG|ITG|IPG)$/.exec(suite))) { lib = g[1].trim(); grav = g[2]; }
        A.lignes.push({ n: +m[1], debut: m[2], fin: m[3], code: m[4], duree: m[5], norme: m[6], diff: m[7], lib: lib, grav: grav });
      }
    });
    var tete = T.some(function (l) { return /^# Début A Code Durée Norme/.test(l); });
    if (titre && version && tete && A.conducteur) A.modele = "2.2.0";
    trier(A.lignes);
    return A;
  }
  function trier(L) {
    var peuCredibles = {};
    L.forEach(function (x) {
      x.raisons = []; x.questions = [];
      if (!x.lib) {
        x.raisons.push("le rapport ne donne aucun libellé pour le code « " + x.code + " »");
        x.questions.push("À quelle règle correspond le code « " + x.code + " », et cette ligne est-elle fondée ?");
      }
      if (/^2002\/15/.test(x.code) && minutes(x.duree) >= 13 * 60) {
        x.raisons.push("une durée de " + hm(x.duree) + " est peu crédible pour un travail réel");
        x.questions.push("S'agit-il d'un travail réel, ou d'une carte restée insérée, d'une activité mal saisie ou d'un défaut du logiciel ?");
        peuCredibles[x.debut] = x.n;
      }
      if (instant(x.fin) - instant(x.debut) > 24 * 3600000) {
        x.raisons.push("la période couvre plus de vingt-quatre heures : elle dépend d'un repos peut-être mal enregistré");
        x.questions.push("Le repos de cette période a-t-il été correctement enregistré ?");
      }
    });
    L.forEach(function (x) {
      if (!x.raisons.length && peuCredibles[x.debut] && peuCredibles[x.debut] !== x.n) {
        x.raisons.push("elle commence au même instant que la ligne " + peuCredibles[x.debut] + ", dont la durée est peu crédible");
        x.questions.push("Cette ligne tient-elle si la ligne " + peuCredibles[x.debut] + " vient d'un enregistrement erroné ?");
      }
      x.sure = !x.raisons.length;
    });
  }

  /* ─── le salarié ─── */
  function salaries() { try { return (window.Flotte && window.Flotte.salaries(true)) || []; } catch (e) { return []; } }
  function proche(a, b) {
    if (a === b) return true;
    if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
    var d = [], i, j;
    for (i = 0; i <= a.length; i++) d[i] = [i];
    for (j = 0; j <= b.length; j++) d[0][j] = j;
    for (i = 1; i <= a.length; i++) for (j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length] <= 1;
  }
  function mots(s) { return plat(s).split(/[^a-z0-9]+/).filter(Boolean); }
  /* Le conducteur du rapport, au registre : chaque mot de son nom retrouvé
     dans le nom et les prénoms du salarié, à une lettre près (« ILIASSE »
     et « ILLIASSE »). Un salarié sorti n'est pas proposé. */
  function trouver(conducteur) {
    var M = mots(conducteur), best = null;
    salaries().filter(function (s) { return !s.sor && !s.sorAn; }).forEach(function (s) {
      var N = mots(s.nom), n = 0;
      M.forEach(function (m) { if (N.some(function (x) { return proche(m, x); })) n++; });
      if (!best || n > best.n) best = { s: s, n: n };
    });
    if (!best || best.n < 2) return null;
    return { sid: best.s.id, nom: best.s.nom, complet: best.n === M.length };
  }
  function carteFiche(sid) { var F = lire("flotte-conducteurs", {}) || {}; return String((F[sid] || {}).carteNum || "").replace(/\D/g, ""); }
  function alertesCarte(A, sid) {
    var r = String(A.carte || "").replace(/\D/g, ""), f = carteFiche(sid);
    if (!r || !f) return [];
    if (f.indexOf(r) === 0 || r.indexOf(f) === 0) return [];
    return ["Le numéro de carte du rapport (" + A.carte + ") ne correspond pas à celui de la fiche du salarié (" + f + ") : à vérifier avant toute sanction."];
  }
  function antecedents(sid) {
    var lim = new Date(); lim.setFullYear(lim.getFullYear() - 3); var l = isoJour(lim);
    try { return (window.RegistreSanctions ? window.RegistreSanctions.de(sid) : []).filter(function (x) { return String(x.le || "") >= l; }); } catch (e) { return []; }
  }
  var NATURES = { avertissement: "Avertissement", blame: "Blâme", miseapied: "Mise à pied disciplinaire", miseengarde: "Mise en garde", licenciement: "Licenciement" };

  /* ─── la procédure, préparée ─── */
  var REGLE = [
    [/^2002\/15\/(EC\/)?15\.5/, "le respect des pauses pendant votre temps de travail"],
    [/^2002\/15\/(EC\/)?15\.7/, "le respect de la durée maximale du travail de nuit"],
    [/^2006\/561\/6\.1/, "le respect du temps de conduite journalier"],
    [/^2006\/561\/6\.[23]/, "le respect du temps de conduite hebdomadaire et sur deux semaines"],
    [/^2006\/561\/7/, "la prise d'une pause après quatre heures trente de conduite"],
    [/^2006\/561\/8\.(2|4|5)/, "le respect du temps de repos journalier"],
    [/^2006\/561\/8\.6/, "le respect du temps de repos hebdomadaire"],
    [/^2014\/165\/34\.3/, "la sélection de l'activité réellement exercée : conduite, autre travail, disponibilité, repos"],
    [/^2014\/165\/34\.7/, "la saisie du symbole du pays au début et à la fin de votre période de travail"]
  ];
  function recit(A, retenues) {
    var p = A.periode ? "pour la période du " + A.periode.de + " au " + A.periode.a : "";
    var t = "Le rapport d'infractions établi par la société MMS à partir des données de votre carte conducteur" + (p ? ", " + p : "") + ", fait apparaître notamment :";
    retenues.forEach(function (x, i) {
      var quoi = x.lib ? "« " + x.lib.replace(/\.$/, "") + " »" : "manquement relevé sous le code « " + x.code + " »";
      t += "\n- " + plage(x) + " : " + quoi + " (durée relevée : " + hm(x.duree) + " ; norme : " + hm(x.norme) + ")" + (i === retenues.length - 1 ? "." : " ;");
    });
    A.aucun.forEach(function (x) {
      t += "\nLe rapport relève également" + (x.n > 1 ? ", à " + x.n + " reprises" : "") + " : « " + x.lib.replace(/\.$/, "") + ". »";
    });
    return t;
  }
  function regles(A, retenues) {
    var R = [];
    retenues.map(function (x) { return x.code; }).concat(A.aucun.map(function (x) { return x.code; })).forEach(function (c) {
      REGLE.forEach(function (r) { if (r[0].test(c) && R.indexOf(r[1]) < 0) R.push(r[1]); });
    });
    return R.map(function (t) { return { t: t }; });
  }

  /* ─── l'écran ─── */
  var EN_COURS = {};   /* id -> { A, paquet, quand, modele } */
  function carte(id) {
    var E = EN_COURS[id], A = E.A, rec = (lire(CLE_R, {}) || {})[id] || null;
    var sid = E.sid || "", trouve = !sid && A.conducteur ? trouver(A.conducteur) : null;
    if (trouve) sid = E.sid = trouve.sid;
    var L = salaries().filter(function (s) { return !s.sor && !s.sorAn; });
    var al = [];
    if (A.modele !== "2.2.0") al.push("Ce fichier n'est pas au modèle « Rapport d'infractions » 2.2.0 : il n'a pas pu être lu. Ouvrez-le et rangez-le à la main.");
    if (A.modele === "2.2.0" && !sid) al.push("Le conducteur « " + A.conducteur + " » n'a pas été retrouvé au registre : choisissez le salarié.");
    if (trouve && !trouve.complet) al.push("Le nom du rapport (« " + A.conducteur + " ») ne correspond pas en entier à celui du registre (« " + trouve.nom + " ») : vérifiez qu'il s'agit bien de lui.");
    if (sid) al = al.concat(alertesCarte(A, sid));
    var sures = A.lignes.filter(function (x) { return x.sure; }), doute = A.lignes.filter(function (x) { return !x.sure; });
    var ant = sid ? antecedents(sid) : [];
    E.mesure = E.mesure || (ant.length ? "" : "avert");
    var h = '<section class="bloc" data-id="' + ech(id) + '">' +
      "<h2>" + ech(A.conducteur || E.nomFichier || "Rapport") + (A.periode ? " · du " + ech(A.periode.de) + " au " + ech(A.periode.a) : "") + "</h2>" +
      '<p class="doux">Déposé par ' + (E.par === "tec" ? "vous" : "MMS") + " le " + ech(quand(E.quand)) + (rec ? " · rangé le " + ech(quand(rec.range)) : "") + "</p>" +
      al.map(function (a) { return '<p class="alerte">' + ech(a) + "</p>"; }).join("") +
      '<label class="ch">Salarié<select data-sal>' + '<option value="">Choisir le salarié</option>' +
      L.map(function (s) { return '<option value="' + ech(s.id) + '"' + (s.id === sid ? " selected" : "") + ">" + ech(s.nom) + "</option>"; }).join("") + "</select></label>" +
      (E.url ? '<button type="button" class="second" data-voir>Voir le rapport</button>' : "");
    if (A.modele === "2.2.0") {
      h += "<h3>Lignes retenues</h3>" + (sures.length || A.aucun.length ? sures.map(function (x) {
        return '<div class="ln">' + ech(plage(x)) + " : « " + ech(x.lib) + " »" + (x.grav ? '<span class="grav">' + ech(x.grav) + "</span>" : "") +
          '<span class="q">Durée relevée ' + ech(hm(x.duree)) + ", norme " + ech(hm(x.norme)) + ".</span></div>";
      }).join("") + A.aucun.map(function (x) {
        return '<div class="ln">« ' + ech(x.lib) + " »" + (x.n > 1 ? " · " + x.n + " fois" : "") + '<span class="q">Relevé sans niveau de gravité.</span></div>';
      }).join("") : '<p class="doux">Aucune ligne sûre dans ce rapport.</p>');
      if (doute.length) {
        h += "<h3>Réserve : à vérifier auprès de MMS</h3>" +
          '<p class="doux">Ces lignes ne sont pas dans la lettre. Posez la question à MMS ; si elle confirme, cochez la ligne pour l\'intégrer.</p>' +
          doute.map(function (x) {
            return '<div class="ln">Ligne ' + x.n + ", " + ech(plage(x)) + " · " + ech(x.code) + " · " + ech(hm(x.duree)) + " pour " + ech(hm(x.norme)) +
              (x.grav ? '<span class="grav">' + ech(x.grav) + "</span>" : "") +
              '<span class="q">Pourquoi : ' + ech(x.raisons.join(" ; ")) + ".</span>" +
              '<label><input type="checkbox" data-integrer="' + x.n + '"' + ((E.integrer || {})[x.n] ? " checked" : "") + "> Intégrer cette ligne (MMS l'a confirmée)</label></div>";
          }).join("") +
          '<button type="button" class="second" data-copier>Copier les questions pour MMS</button>';
      }
      h += "<h3>Antécédents</h3>" + (sid ? (ant.length ? ant.map(function (x) {
        return '<div class="ln">' + ech(NATURES[x.nature] || x.nature) + " du " + ech(jjmmaaaa(x.le)) + (x.motif ? '<span class="q">' + ech(String(x.motif).slice(0, 160)) + "</span>" : "") + "</div>";
      }).join("") : '<p class="doux">Aucune sanction au registre ces trois dernières années.</p>') : '<p class="doux">Choisissez d\'abord le salarié.</p>');
      var prop = ant.length ? "Le salarié a déjà été sanctionné : je vous propose une mise à pied disciplinaire ou un licenciement pour faute. Les deux commencent par une convocation à un entretien préalable. Vous pouvez aussi choisir un avertissement."
        : "Aucune sanction ces trois dernières années : je vous propose un avertissement.";
      var C = [["avert", "Avertissement", "une lettre, sans entretien"], ["miseapied", "Mise à pied disciplinaire", "convocation, entretien, puis notification"], ["faute", "Licenciement pour faute", "convocation, entretien, puis notification"]];
      h += "<h3>La mesure</h3>" + (sid ? '<p class="doux">' + ech(prop) + "</p>" : "") + '<div class="choix">' + C.map(function (c) {
        var propose = ant.length ? c[0] !== "avert" : c[0] === "avert";
        return '<button type="button" data-mesure="' + c[0] + '" class="' + (E.mesure === c[0] ? "on " : "") + (sid && propose ? "prop" : "") + '">' + ech(c[1]) + "<small>" + ech(c[2]) + "</small></button>";
      }).join("") + "</div>" +
        '<label class="ch">Faits connus de l\'employeur le<input type="date" data-conn value="' + ech(E.conn || isoJour(new Date(E.quand || Date.now()))) + '"></label>';
    }
    h += '<button type="button" class="gros" data-preparer>' + (A.modele === "2.2.0" ? (rec ? "Préparer la procédure" : "Ranger le rapport et préparer la procédure") : "Ranger le rapport chez ce salarié") + "</button>" +
      (A.modele === "2.2.0" && !rec ? '<button type="button" class="second" data-ranger>Ranger seulement, sans mesure</button>' : "") +
      (!rec ? '<button type="button" class="second" data-supprimer>Supprimer ce dépôt</button>' : "") +
      '<p class="msg" data-msg hidden></p></section>';
    return h;
  }
  function dire(sec, texte, ok) { var m = sec.querySelector("[data-msg]"); m.className = "msg " + (ok ? "oui" : "non"); m.textContent = texte; m.hidden = false; }
  function nomSal(sid) { var s = salaries().filter(function (x) { return x.id === sid; })[0]; return s ? s.nom : ""; }

  function ranger(id) {
    var E = EN_COURS[id], R = lire(CLE_R, {}) || {};
    if (R[id]) return Promise.resolve(R[id]);
    if (!E.sid) return Promise.reject(new Error("salarie"));
    if (!window.Documents) return Promise.reject(new Error("documents"));
    var A = E.A, nom = nomSal(E.sid);
    var nomDoc = nom + ", rapport d'infractions MMS" + (A.periode ? " du " + A.periode.de.replace(/\//g, "-") + " au " + A.periode.a.replace(/\//g, "-") : "") + (/\.pdf$/i.test(E.nomFichier || "") || A.modele === "2.2.0" ? ".pdf" : "");
    return window.Documents.enregistrer("salarie-" + E.sid, { nom: nomDoc, sorte: "depose", type: E.type || "application/pdf", note: "déposé par MMS le " + quand(E.quand), contenu: E.blob }).then(function () {
      var R2 = lire(CLE_R, {}) || {};
      R2[id] = { quand: E.quand, range: new Date().toISOString(), sid: E.sid, nom: nom, conducteur: A.conducteur, carte: A.carte, periode: A.periode, modele: A.modele, lignes: A.lignes, aucun: A.aucun, doc: nomDoc };
      garder(CLE_R, R2);
      return appel("POST", "traite/" + id).catch(function () {}).then(function () { return R2[id]; });
    });
  }
  function preparer(id, sec) {
    var E = EN_COURS[id], A = E.A;
    if (!E.sid) return dire(sec, "Choisissez d'abord le salarié.");
    if (A.modele !== "2.2.0") return ranger(id).then(function () { dire(sec, "Rapport rangé dans les documents de " + nomSal(E.sid) + ".", true); setTimeout(peindre, 1200); }, function () { dire(sec, "Le rapport n'a pas pu être rangé."); });
    if (!E.mesure) return dire(sec, "Choisissez la mesure.");
    var retenues = A.lignes.filter(function (x) { return x.sure || (E.integrer || {})[x.n]; });
    if (!retenues.length && !A.aucun.length) return dire(sec, "Aucune ligne retenue : intégrez une ligne de la réserve, ou rangez le rapport sans mesure.");
    var conn = sec.querySelector("[data-conn]").value || isoJour(new Date());
    var faits = retenues.length ? retenues.map(function (x) { var d = x.debut.split(" ")[0].split("/"); return d[2] + "-" + d[1] + "-" + d[0]; }).sort()[0]
      : (A.periode ? A.periode.de.split("/").reverse().join("-") : conn);
    ranger(id).then(function () {
      try {
        sessionStorage.setItem("procedure-preremplie", JSON.stringify({ sid: E.sid, type: E.mesure, faits: faits, connaissance: conn,
          recit: recit(A, retenues), regles: regles(A, retenues), source: "le rapport d'infractions de MMS" }));
      } catch (e) {}
      var R = lire(CLE_R, {}) || {}; if (R[id]) { R[id].mesure = E.mesure; garder(CLE_R, R); }
      location.href = "procedures.html?s=" + encodeURIComponent(E.sid) + "&nouveau=1";
    }, function (e) { dire(sec, e && e.message === "salarie" ? "Choisissez d'abord le salarié." : "Le rapport n'a pas pu être rangé : réessayez."); });
  }
  function questions(id) {
    var A = EN_COURS[id].A;
    var t = "Bonjour,\n\nDans le rapport d'infractions de " + A.conducteur + (A.periode ? " pour la période du " + A.periode.de + " au " + A.periode.a : "") + ", nous avons besoin de précisions :\n";
    A.lignes.filter(function (x) { return !x.sure; }).forEach(function (x) {
      t += "\n- ligne " + x.n + " (" + plage(x) + ", code " + x.code + ", " + hm(x.duree) + " pour une norme de " + hm(x.norme) + ") : " + x.questions.join(" ");
    });
    return t + "\n\nMerci.";
  }

  function brancher() {
    Array.prototype.forEach.call(document.querySelectorAll("section[data-id]"), function (sec) {
      var id = sec.getAttribute("data-id"), E = EN_COURS[id];
      sec.addEventListener("change", function (e) {
        var t = e.target;
        if (t.hasAttribute("data-sal")) { E.sid = t.value; E.mesure = ""; peindreUn(id); }
        else if (t.hasAttribute("data-integrer")) { E.integrer = E.integrer || {}; E.integrer[t.getAttribute("data-integrer")] = t.checked; }
        else if (t.hasAttribute("data-conn")) E.conn = t.value;
      });
      sec.addEventListener("click", function (e) {
        var b = e.target.closest ? e.target.closest("button") : null; if (!b) return;
        if (b.hasAttribute("data-mesure")) { E.mesure = b.getAttribute("data-mesure"); peindreUn(id); }
        else if (b.hasAttribute("data-voir")) window.open(E.url, "_blank");
        else if (b.hasAttribute("data-copier")) {
          var t = questions(id);
          (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { dire(sec, "Questions copiées : collez-les dans votre message à MMS.", true); },
            function () { window.prompt("Copiez les questions :", t); });
        } else if (b.hasAttribute("data-preparer")) preparer(id, sec);
        else if (b.hasAttribute("data-supprimer")) {
          /* Un dépôt d'essai ou en double : il part à la corbeille du serveur,
             trente jours, sans rien ranger chez le salarié (31 décembre 2026). */
          if (!window.confirm("Supprimer ce dépôt ? Il ne sera pas rangé chez le salarié.")) return;
          appel("DELETE", "depot/" + id).then(function (r) {
            if (!r.ok) throw new Error();
            delete EN_COURS[id]; dire(sec, "Dépôt supprimé.", true); setTimeout(peindre, 1000);
          }).catch(function () { dire(sec, "Le dépôt n'a pas pu être supprimé : réessayez."); });
        }
        else if (b.hasAttribute("data-ranger")) {
          if (!E.sid) return dire(sec, "Choisissez d'abord le salarié.");
          ranger(id).then(function () { dire(sec, "Rapport rangé dans les documents de " + nomSal(E.sid) + ", sans mesure.", true); setTimeout(peindre, 1500); },
            function () { dire(sec, "Le rapport n'a pas pu être rangé : réessayez."); });
        }
      });
    });
  }
  function peindreUn(id) {
    var sec = document.querySelector('section[data-id="' + id + '"]'); if (!sec) return;
    var d = document.createElement("div"); d.innerHTML = carte(id);
    sec.parentNode.replaceChild(d.firstChild, sec); brancher();
  }

  /* ─── le chargement ─── */
  function chargerAttente() {
    var z = $("attente");
    z.innerHTML = '<section class="bloc"><h2>Rapports en attente</h2><p class="doux">Lecture des dépôts...</p></section>';
    return appel("GET", "liste").then(function (r) { if (!r.ok) throw new Error("liste"); return r.json(); }).then(function (L) {
      var R = lire(CLE_R, {}) || {};
      L = L.filter(function (d) { return !R[d.id]; }).sort(function (a, b) { return a.quand < b.quand ? -1 : 1; });
      if (!L.length) { z.innerHTML = '<section class="bloc"><h2>Rapports en attente</h2><p class="doux">Aucun rapport en attente.</p></section>'; return; }
      return L.reduce(function (p, d) {
        return p.then(function () {
          return appel("GET", "depot/" + d.id).then(function (r) { if (!r.ok) throw new Error("depot"); return r.arrayBuffer(); }).then(ouvrirPaquet).then(function (P) {
            var u8 = deB64(P.contenu), blob = new Blob([u8], { type: P.type || "application/pdf" });
            var E = EN_COURS[d.id] = { quand: d.quand, par: d.par, nomFichier: P.nom, type: P.type, blob: blob, url: URL.createObjectURL(blob) };
            if (!/pdf/i.test(P.type || "") && !/\.pdf$/i.test(P.nom || "")) { E.A = { modele: "inconnu", conducteur: "", lignes: [], aucun: [] }; return; }
            return lignesPdf(u8.slice(0)).then(analyser).then(function (A) { E.A = A; }, function () { E.A = { modele: "inconnu", conducteur: "", lignes: [], aucun: [] }; });
          }).catch(function (e) {
            EN_COURS[d.id] = { quand: d.quand, A: { modele: "inconnu", conducteur: "", lignes: [], aucun: [] }, erreur: e && e.message === "priv" ? "La clé des fiches n'est pas sur cet appareil." : "Ce dépôt n'a pas pu être ouvert." };
          });
        });
      }, Promise.resolve()).then(function () {
        var ids = L.map(function (d) { return d.id; }).filter(function (id) { return EN_COURS[id]; });
        z.innerHTML = '<h2 class="pq" style="margin:18px 2px 0">Rapports en attente (' + ids.length + ")</h2>" + ids.map(function (id) {
          return EN_COURS[id].erreur ? '<section class="bloc"><p class="msg non">' + ech(EN_COURS[id].erreur) + "</p></section>" : carte(id);
        }).join("");
        brancher();
      });
    }).catch(function () {
      z.innerHTML = '<section class="bloc"><h2>Rapports en attente</h2><p class="msg non">Les dépôts n\'ont pas pu être lus : vérifiez la connexion, puis rouvrez la page.</p></section>';
    });
  }
  function peindreRanges() {
    var R = lire(CLE_R, {}) || {}, ids = Object.keys(R).sort(function (a, b) { return String(R[b].range).localeCompare(String(R[a].range)); });
    if (!ids.length) { $("ranges").innerHTML = ""; return; }
    var M = { avert: "avertissement préparé", miseapied: "mise à pied préparée", faute: "licenciement préparé" };
    $("ranges").innerHTML = '<section class="bloc"><h2>Rapports rangés</h2>' + ids.slice(0, 60).map(function (id) {
      var x = R[id];
      return '<div class="rangee"><span>' + ech(x.nom || x.conducteur) + "<small>" + (x.periode ? "Rapport du " + ech(x.periode.de) + " au " + ech(x.periode.a) + " · " : "") +
        "rangé le " + ech(quand(x.range)) + (x.mesure ? " · " + ech(M[x.mesure] || x.mesure) : " · sans mesure") + "</small></span>" +
        '<span style="flex:none;display:flex;flex-direction:column;gap:6px;text-align:right">' +
        (x.modele === "2.2.0" ? '<a href="#" data-reprendre="' + ech(id) + '">Préparer</a>' : "") +
        '<a href="#" data-oter="' + ech(id) + '">Retirer</a></span></div>';
    }).join("") + "</section>";
    /* Retirer un rapport rangé de cette liste : le PDF reste dans les
       documents du salarié, d'où on le supprime s'il le faut. */
    Array.prototype.forEach.call($("ranges").querySelectorAll("[data-oter]"), function (a) {
      a.addEventListener("click", function (e) {
        e.preventDefault();
        if (!window.confirm("Retirer ce rapport de la liste ? Son PDF reste dans les documents du salarié.")) return;
        var R = lire(CLE_R, {}) || {}; delete R[a.getAttribute("data-oter")]; garder(CLE_R, R); peindreRanges();
      });
    });
    Array.prototype.forEach.call($("ranges").querySelectorAll("[data-reprendre]"), function (a) {
      a.addEventListener("click", function (e) {
        e.preventDefault();
        var id = a.getAttribute("data-reprendre"), x = (lire(CLE_R, {}) || {})[id];
        var A = { modele: x.modele, conducteur: x.conducteur, carte: x.carte, periode: x.periode, lignes: x.lignes || [], aucun: x.aucun || [] };
        trier(A.lignes);
        EN_COURS[id] = { quand: x.quand, sid: x.sid, A: A };
        var d = document.createElement("div"); d.innerHTML = carte(id);
        $("attente").insertBefore(d.firstChild, $("attente").firstChild); brancher();
        window.scrollTo(0, 0);
      });
    });
  }
  function peindreAcces() {
    var z = $("acces");
    Promise.all([appel("GET", "etat").then(function (r) { return r.ok ? r.json() : { actif: false }; }).catch(function () { return { actif: false }; }),
      fetch("/fiches/cle", { cache: "no-store" }).then(function (r) { return r.ok; }).catch(function () { return false; })]).then(function (x) {
      var actif = x[0].actif, cle = x[1], adr = location.origin + "/depot-mms.html";
      z.innerHTML = "<h2>L'accès de la société MMS</h2>" +
        (!cle ? '<p class="alerte">Le lien des fiches salariés doit être créé d\'abord (page des salariés) : sa clé sert aussi à chiffrer les rapports de MMS.</p>' : "") +
        (actif ? '<p class="doux">L\'accès est ouvert. L\'adresse à donner à MMS, avec son mot de passe :</p><span class="lien">' + ech(adr) + "</span>" +
          '<button type="button" class="second" id="mms-changer">Changer le mot de passe de MMS</button>' : '<p class="doux">L\'accès n\'est pas encore ouvert. Tapez le mot de passe donné à MMS, puis ouvrez l\'accès.</p>') +
        '<div id="mms-form"' + (actif ? " hidden" : "") + '><label class="ch">Mot de passe de MMS<input type="text" id="mms-mot" autocomplete="off" autocapitalize="off" spellcheck="false"></label>' +
        '<button type="button" class="gros" id="mms-ouvrir">' + (actif ? "Enregistrer le nouveau mot de passe" : "Ouvrir l'accès de MMS") + "</button></div>" +
        '<p class="msg" id="mms-msg" hidden></p>';
      var ch = $("mms-changer"); if (ch) ch.addEventListener("click", function () { $("mms-form").hidden = false; ch.hidden = true; });
      $("mms-ouvrir").addEventListener("click", function () {
        var m = $("mms-mot").value.trim(), msg = $("mms-msg");
        if (m.length < 12) { msg.className = "msg non"; msg.textContent = "Le mot de passe doit faire au moins douze caractères."; msg.hidden = false; return; }
        S.digest("SHA-256", new TextEncoder().encode(m)).then(function (h) { return appel("PUT", "cle", { code: hex(h) }); }).then(function (r) {
          if (!r.ok) throw new Error();
          msg.className = "msg oui"; msg.textContent = "Accès de MMS ouvert."; msg.hidden = false; setTimeout(peindreAcces, 1200);
        }).catch(function () { msg.className = "msg non"; msg.textContent = "L'accès n'a pas pu être ouvert : réessayez."; msg.hidden = false; });
      });
    });
  }
  /* LE DÉPÔT PAR T.E.C OU LE CABINET (31 décembre 2026). Chiffré ici avec la
     clé publique des fiches, comme celui de MMS, et déposé avec le jeton du
     dossier : il apparaît dans les rapports en attente, lu de la même façon. */
  function b64(octets) { var s = "", u = new Uint8Array(octets); for (var i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return window.btoa(s); }
  function chiffrer(contenu) {
    return fetch("/fiches/cle", { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error("cle"); return r.json(); }).then(function (o) {
      return Promise.all([S.importKey("jwk", o.pub, { name: "ECDH", namedCurve: "P-256" }, false, []), S.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveKey"])]);
    }).then(function (k) {
      return S.deriveKey({ name: "ECDH", public: k[0] }, k[1].privateKey, { name: "AES-GCM", length: 256 }, false, ["encrypt"]).then(function (cle) {
        var iv = window.crypto.getRandomValues(new Uint8Array(12));
        return Promise.all([S.exportKey("raw", k[1].publicKey), S.encrypt({ name: "AES-GCM", iv: iv }, cle, new TextEncoder().encode(JSON.stringify(contenu))), iv]);
      });
    }).then(function (r) {
      var e = new Uint8Array(r[0]), c = new Uint8Array(r[1]), out = new Uint8Array(e.length + 12 + c.length);
      out.set(e); out.set(r[2], e.length); out.set(c, e.length + 12); return out;
    });
  }
  function deposerTec(f) {
    return f.arrayBuffer().then(function (octets) {
      if (octets.byteLength > 18 * 1024 * 1024) throw new Error("lourd");
      return lignesPdf(new Uint8Array(octets.slice(0))).then(analyser).then(function (A) { return A.modele; }, function () { return "inconnu"; }).then(function (modele) {
        return chiffrer({ v: 1, nom: f.name, type: f.type || "application/pdf", taille: octets.byteLength, envoye: new Date().toISOString(), contenu: b64(octets) }).then(function (paquet) {
          return jeton().then(function (j) {
            return fetch("/mms/depot", { method: "POST", body: paquet, headers: { "x-synchro-jeton": j, "x-mms-modele": modele, "content-type": "application/octet-stream" } });
          });
        });
      });
    }).then(function (r) { if (!r.ok) throw new Error("depot"); });
  }
  $("tec-fichiers").addEventListener("change", function () {
    var F = Array.prototype.slice.call(this.files || []), m = $("tec-msg"); this.value = "";
    if (!F.length) return;
    m.className = "msg oui"; m.textContent = "Dépôt en cours..."; m.hidden = false;
    var ok = 0, ko = 0;
    F.reduce(function (p, f) { return p.then(function () { return deposerTec(f).then(function () { ok++; }, function () { ko++; }); }); }, Promise.resolve()).then(function () {
      m.className = "msg " + (ko ? "non" : "oui");
      m.textContent = ok + " rapport" + (ok > 1 ? "s déposés" : " déposé") + (ko ? ", " + ko + " non déposé" + (ko > 1 ? "s" : "") + " : réessayez." : ".");
      chargerAttente();
    });
  });
  function peindre() { chargerAttente(); peindreRanges(); peindreAcces(); }
  peindre();
})();
