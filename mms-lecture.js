/* LA LECTURE DES RAPPORTS DE MMS, COMMUNE (31 décembre 2026).

   Tirée de rapports-mms.js pour servir aussi au rangement automatique
   (mms-auto.js) : l'ouverture du dépôt, la lecture du PDF, le tri des lignes
   sûres et des lignes à vérifier, le salarié retrouvé au registre, ses
   antécédents, la sanction proposée, et le rangement dans son dossier. Les
   règles de tri sont décrites en tête de rapports-mms.js. */
(function (window, document) {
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
  /* LA LETTRE EN FRANÇAIS COURANT (31 décembre 2026). La première version
     recopiait les libellés de MMS (« Le travail n'est pas fixé au début de la
     période de travail ») : illisibles pour le salarié, et pour l'un d'eux
     personne ne savait ce qu'il voulait dire. Chaque code dont le sens est
     sûr, d'après le libellé que donne le rapport lui-même, a ici sa phrase
     simple. Un code absent de cette table ne va pas dans la lettre : il
     reste dans les points à vérifier, à faire expliquer par MMS. */
  function hmn(s) { var m = minutes(s); return Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0"); }
  var CLAIR = [
    [/^2002\/15\/(EC\/)?15\.4a$|^2002\/15\.4a$/, function (x) { return "votre temps de travail de la semaine a atteint " + hmn(x.duree) + ", au-delà du maximum de " + hmn(x.norme); }],
    [/^2002\/15\/(EC\/)?15\.4b$|^2002\/15\.4b$/, function (x) { return "votre temps de travail de la semaine a atteint " + hmn(x.duree) + ", au-delà du maximum de " + hmn(x.norme); }],
    [/^2002\/15\/(EC\/)?15\.5\.1a$/, function (x) { return "vous avez travaillé plus de six heures sans prendre la pause obligatoire de 30 minutes" + (minutes(x.duree) ? " (pause prise : " + hmn(x.duree) + ")" : ""); }],
    [/^2002\/15\/(EC\/)?15\.5\.1b$/, function (x) { return "vous avez travaillé plus de neuf heures sans prendre la pause obligatoire de 45 minutes" + (minutes(x.duree) ? " (pause prise : " + hmn(x.duree) + ")" : ""); }],
    [/^2002\/15\/(EC\/)?15\.7\.1$/, function (x) { return "en travail de nuit, vous avez travaillé " + hmn(x.duree) + " sur vingt-quatre heures, au-delà du maximum de dix heures"; }],
    [/^2006\/561\/6\.1a$/, function (x) { return "vous avez conduit " + hmn(x.duree) + " dans la journée, au-delà du maximum de 9 heures"; }],
    [/^2006\/561\/6\.1b$/, function (x) { return "vous avez conduit " + hmn(x.duree) + " dans la journée, au-delà du maximum de 10 heures"; }],
    [/^2006\/561\/6\.2$/, function (x) { return "vous avez conduit " + hmn(x.duree) + " dans la semaine, au-delà du maximum de " + hmn(x.norme); }],
    [/^2006\/561\/6\.3$/, function (x) { return "vous avez conduit " + hmn(x.duree) + " sur deux semaines consécutives, au-delà du maximum de " + hmn(x.norme); }],
    [/^2006\/561\/7(\.0)?$/, function (x) { return "vous avez conduit " + hmn(x.duree) + " d'affilée sans pause, alors que la conduite doit s'interrompre au bout de " + hmn(x.norme); }],
    [/^2006\/561\/8\.2a$/, function (x) { return "votre repos entre deux journées n'a duré que " + hmn(x.duree) + ", au lieu de 11 heures au moins"; }],
    [/^2006\/561\/8\.2b$/, function (x) { return "votre repos entre deux journées n'a duré que " + hmn(x.duree) + ", au lieu de 9 heures au moins"; }],
    [/^2006\/561\/8\.6[ab]$/, function (x) { return "votre repos de fin de semaine n'a duré que " + hmn(x.duree) + ", au lieu de 45 heures au moins"; }],
    [/^2006\/561\/8\.6c$/, function (x) { return "votre repos de fin de semaine n'a duré que " + hmn(x.duree) + ", au lieu de 24 heures au moins"; }]
  ];
  var CLAIR_AUCUN = [
    [/^2014\/165\/34\.7$/, "vous n'avez pas indiqué le pays au début ou à la fin de votre journée de travail"]
  ];
  function clair(x) { for (var i = 0; i < CLAIR.length; i++) if (CLAIR[i][0].test(x.code)) return CLAIR[i][1](x); return ""; }
  function clairAucun(a) { for (var i = 0; i < CLAIR_AUCUN.length; i++) if (CLAIR_AUCUN[i][0].test(a.code)) return CLAIR_AUCUN[i][1]; return ""; }
  function trier(L) {
    var peuCredibles = {};
    L.forEach(function (x) {
      x.raisons = []; x.questions = [];
      if (!x.lib) {
        x.raisons.push("le rapport ne donne aucun libellé pour le code « " + x.code + " »");
        x.questions.push("À quelle règle correspond le code « " + x.code + " », et cette ligne est-elle fondée ?");
      }
      x.clair = clair(x); x.inconnu = !x.clair;
      if (x.lib && !x.clair) {
        x.raisons.push("l'application ne sait pas dire simplement ce que veut dire « " + x.lib.replace(/\.$/, "") + " » (code « " + x.code + " »)");
        x.questions.push("Que signifie concrètement, pour ce conducteur, « " + x.lib.replace(/\.$/, "") + " » ?");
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
  var salaries = function () { try { return (window.Flotte && window.Flotte.salaries(true)) || []; } catch (e) { return []; } }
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
  var antecedents = function (sid) {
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
  function aucunClairs(A) { return (A.aucun || []).filter(function (a) { return clairAucun(a); }); }
  function aucunDouteux(A) { return (A.aucun || []).filter(function (a) { return !clairAucun(a); }); }
  function phrase(x) { return plage(x) + ", " + x.clair; }
  function phraseAucun(a) { return clairAucun(a) + (a.n > 1 ? " (" + a.n + " fois dans la semaine)" : ""); }
  function recit(A, retenues) {
    retenues = retenues.filter(function (x) { return x.clair; });
    var p = A.periode ? "pour la semaine du " + A.periode.de + " au " + A.periode.a : "";
    var items = retenues.map(phrase).concat(aucunClairs(A).map(phraseAucun));
    var t = "Le relevé de votre carte conducteur" + (p ? " " + p : "") + ", établi par la société MMS, montre notamment que :";
    items.forEach(function (it, i) { t += "\n- " + it + (i === items.length - 1 ? "." : " ;"); });
    return t;
  }
  function regles(A, retenues) {
    var R = [];
    retenues.filter(function (x) { return x.clair; }).map(function (x) { return x.code; }).concat(aucunClairs(A).map(function (x) { return x.code; })).forEach(function (c) {
      REGLE.forEach(function (r) { if (r[0].test(c) && R.indexOf(r[1]) < 0) R.push(r[1]); });
    });
    return R.map(function (t) { return { t: t }; });
  }

  /* Les salariés du registre, avec l'identifiant de leur page (comme
     flotte.js, « NOM Prénoms » sans accents) : la lecture n'a pas besoin de
     flotte.js, qui n'est pas chargé sur toutes les pages. */
  salaries = function () {
    try { if (window.Flotte && window.Flotte.salaries) return window.Flotte.salaries(true) || []; } catch (e) {}
    var r = lire("registre-personnel", {}) || {};
    return ((r && r.salaries) || []).filter(function (s) { return String(s.nom || "").trim() || String(s.pre || "").trim(); }).map(function (s) {
      var nom = (String(s.nom || "").trim() + " " + String(s.pre || "").trim()).trim();
      return { id: plat(nom).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "salarie", nom: nom, sor: String(s.sor || "").trim(), sorAn: String(s.sorAn || "").trim() };
    });
  };
  /* Les sanctions du registre, sans registre-sanctions.js s'il n'est pas là. */
  antecedents = function (sid) {
    var lim = new Date(); lim.setFullYear(lim.getFullYear() - 3); var l = isoJour(lim), L = [];
    try {
      if (window.RegistreSanctions) L = window.RegistreSanctions.de(sid);
      else { var R = lire("sanctions-registre", {}) || {}; L = Object.keys(R).map(function (k) { return R[k]; }).filter(function (x) { return x && x.sal === sid; }); }
    } catch (e) { L = []; }
    return L.filter(function (x) { return String(x.le || "") >= l; }).sort(function (a, b) { return String(b.le).localeCompare(String(a.le)); });
  };
  /* LA SANCTION PROPOSÉE (demande du 31 décembre 2026) : sans antécédent dans
     les trois ans, un avertissement ; avec des antécédents, une mise à pied
     disciplinaire ; s'il y a déjà eu une mise à pied ou plus lourd, un
     licenciement pour faute. Le chef d'entreprise accepte ou choisit autre
     chose dans le questionnaire. */
  function proposer(sid) {
    var ant = antecedents(sid);
    if (!ant.length) return { type: "avert", pourquoi: "aucune sanction au registre ces trois dernières années" };
    var lourd = ant.some(function (x) { return x.nature === "miseapied" || x.nature === "licenciement"; });
    if (lourd) return { type: "faute", pourquoi: "le salarié a déjà eu une mise à pied ces trois dernières années" };
    return { type: "miseapied", pourquoi: ant.length + " sanction" + (ant.length > 1 ? "s" : "") + " au registre ces trois dernières années" };
  }
  /* LE DÉLAI DE DEUX MOIS (L. 1332-4, LEGIARTI000006901450, lu le
     30 décembre 2026) : aucun fait fautif ne peut à lui seul donner lieu à
     des poursuites au-delà de deux mois après que l'employeur en a eu
     connaissance. */
  function limiteDeuxMois(conn) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(conn || ""); if (!m) return null;
    var d = new Date(+m[1], +m[2] - 1, +m[3], 12), voulu = d.getDate();
    d.setMonth(d.getMonth() + 2); if (d.getDate() < voulu) d.setDate(0);
    return d;
  }
  function nomSal(sid) { var s = salaries().filter(function (x) { return x.id === sid; })[0]; return s ? s.nom : ""; }
  function lireDocuments() {
    if (window.Documents) return Promise.resolve(window.Documents);
    return new Promise(function (ok, non) {
      var s = document.createElement("script"); s.src = "base-documents.js";
      s.onload = function () { window.Documents ? ok(window.Documents) : non(new Error("documents")); };
      s.onerror = function () { non(new Error("documents")); }; document.head.appendChild(s);
    });
  }
  /* L'ouverture d'un dépôt : le paquet déchiffré, et sa lecture. */
  function ouvrirDepot(d) {
    return appel("GET", "depot/" + d.id).then(function (r) { if (!r.ok) throw new Error("depot"); return r.arrayBuffer(); }).then(ouvrirPaquet).then(function (P) {
      var u8 = deB64(P.contenu), blob = new Blob([u8], { type: P.type || "application/pdf" });
      var E = { id: d.id, quand: d.quand, par: d.par, nomFichier: P.nom, type: P.type, blob: blob };
      var vide = { modele: "inconnu", conducteur: "", lignes: [], aucun: [] };
      if (!/pdf/i.test(P.type || "") && !/\.pdf$/i.test(P.nom || "")) { E.A = vide; return E; }
      return lignesPdf(u8.slice(0)).then(analyser).then(function (A) { E.A = A; return E; }, function () { E.A = vide; return E; });
    });
  }
  /* Le rangement : le PDF dans les documents du salarié, la trace sous
     « mms-rapports » (« à décider » tant que T.E.C n'a pas répondu au
     questionnaire), puis le dépôt marqué « traité » sur le serveur. Un même
     nom déjà dans ses documents n'est pas posé deux fois. */
  function ranger(E, sid, auto) {
    var R = lire(CLE_R, {}) || {};
    if (R[E.id]) return Promise.resolve(R[E.id]);
    var A = E.A, nom = nomSal(sid);
    var nomDoc = nom + ", rapport d'infractions MMS" + (A.periode ? " du " + A.periode.de.replace(/\//g, "-") + " au " + A.periode.a.replace(/\//g, "-") : "") + (/\.pdf$/i.test(E.nomFichier || "") || A.modele === "2.2.0" ? ".pdf" : "");
    return lireDocuments().then(function (D) {
      return D.liste("salarie-" + sid).then(function (L) {
        if (L.some(function (x) { return x.nom === nomDoc; })) return null;
        return D.enregistrer("salarie-" + sid, { nom: nomDoc, sorte: "depose", type: E.type || "application/pdf", note: "déposé par " + (E.par === "tec" ? "T.E.C" : "MMS") + " le " + quand(E.quand), contenu: E.blob });
      });
    }).then(function () {
      var R2 = lire(CLE_R, {}) || {};
      var p = A.modele === "2.2.0" ? proposer(sid) : null;
      R2[E.id] = { quand: E.quand, par: E.par || "mms", range: new Date().toISOString(), auto: !!auto, sid: sid, nom: nom, conducteur: A.conducteur, carte: A.carte, periode: A.periode,
        modele: A.modele, lignes: A.lignes, aucun: A.aucun, doc: nomDoc, statut: A.modele === "2.2.0" ? "a-decider" : "range", proposition: p ? p.type : "" };
      garder(CLE_R, R2);
      return appel("POST", "traite/" + E.id).catch(function () {}).then(function () { return R2[E.id]; });
    });
  }
  /* LE RANGEMENT AUTOMATIQUE (demande du 31 décembre 2026) : un rapport au
     modèle 2.2.0, dont le conducteur est retrouvé au registre en entier et
     dont la carte ne contredit pas la fiche, est rangé seul. Les autres
     attendent dans « Rapports d'infractions ». Rend ce qui attend encore. */
  function traiterAuto() {
    if (!lire(CLE_PRIV, null)) return Promise.resolve({ ranges: [], attente: 0 });
    return appel("GET", "liste").then(function (r) { if (!r.ok) throw new Error("liste"); return r.json(); }).then(function (L) {
      var R = lire(CLE_R, {}) || {}, ranges = [], attente = 0;
      L = L.filter(function (d) { return !R[d.id]; }).sort(function (a, b) { return a.quand < b.quand ? -1 : 1; });
      return L.reduce(function (p, d) {
        return p.then(function () {
          return ouvrirDepot(d).then(function (E) {
            var t = E.A.modele === "2.2.0" ? trouver(E.A.conducteur) : null;
            if (!t || !t.complet || alertesCarte(E.A, t.sid).length) { attente++; return; }
            return ranger(E, t.sid, true).then(function (x) { ranges.push(x); });
          }).catch(function () { attente++; });
        });
      }, Promise.resolve()).then(function () { return { ranges: ranges, attente: attente }; });
    });
  }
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
  window.MmsLecture = { ech: ech, lire: lire, garder: garder, hex: hex, plat: plat, jjmmaaaa: jjmmaaaa, isoJour: isoJour, quand: quand, hm: hm, plage: plage,
    jeton: jeton, appel: appel, lignesPdf: lignesPdf, analyser: analyser, trier: trier, salaries: function () { return salaries(); }, trouver: trouver, alertesCarte: alertesCarte,
    antecedents: function (s) { return antecedents(s); }, proposer: proposer, limiteDeuxMois: limiteDeuxMois, nomSal: nomSal, recit: recit, regles: regles, NATURES: NATURES,
    phrase: phrase, phraseAucun: phraseAucun, aucunClairs: aucunClairs, aucunDouteux: aucunDouteux, ouvrirDepot: ouvrirDepot, ranger: ranger, traiterAuto: traiterAuto, chiffrer: chiffrer, b64: b64, CLE_R: CLE_R };
})(window, document);
