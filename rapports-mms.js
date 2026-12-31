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
   LE QUESTIONNAIRE (31 décembre 2026). Le rapport rangé, seul ou à la main,
   attend la réponse de T.E.C : « Cette sanction vous convient-elle ? ». Oui,
   elle sort ; non, T.E.C choisit une autre mesure (avertissement, blâme, mise
   à pied disciplinaire, licenciement pour faute) et c'est elle qui sort. La
   procédure s'enregistre déjà remplie et la lettre s'ouvre dans Gérer, prête
   à imprimer ; les délais de la procédure s'y calculent. */
(function () {
  "use strict";
  var M = window.MmsLecture;
  var $ = function (id) { return document.getElementById(id); };
  var S = window.crypto.subtle;
  var CLE_R = M.CLE_R, ech = M.ech, lire = M.lire, garder = M.garder, hex = M.hex, jjmmaaaa = M.jjmmaaaa, isoJour = M.isoJour, quand = M.quand, hm = M.hm, plage = M.plage;
  var jeton = M.jeton, appel = M.appel, lignesPdf = M.lignesPdf, analyser = M.analyser, trier = M.trier, salaries = M.salaries, trouver = M.trouver, alertesCarte = M.alertesCarte;
  var antecedents = M.antecedents, NATURES = M.NATURES, recit = M.recit, regles = M.regles, nomSal = M.nomSal, chiffrer = M.chiffrer, b64 = M.b64;

  /* ─── l'écran ─── */
  var TYPES = {
    avert: { titre: "Avertissement", sous: "une lettre, sans entretien" },
    blame: { titre: "Blâme", sous: "une lettre, sans entretien ; à prévoir au règlement intérieur" },
    miseapied: { titre: "Mise à pied disciplinaire", sous: "convocation à l'entretien préalable, puis notification" },
    faute: { titre: "Licenciement pour faute", sous: "convocation à l'entretien préalable, puis notification" }
  };
  var EN_COURS = {};   /* id -> { A, sid, quand, par, nomFichier, type, blob, url } */
  var QUEST = {};      /* id -> { non: bool, integrer: {}, conn } : les réponses en cours */
  function lignesHtml(A, Q, avecCases) {
    var sures = A.lignes.filter(function (x) { return x.sure; }), doute = A.lignes.filter(function (x) { return !x.sure; });
    var h = "<h3>Lignes retenues</h3>" + (sures.length || A.aucun.length ? sures.map(function (x) {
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
            (x.grav ? '<span class="grav">' + ech(x.grav) + "</span>" : "") + '<span class="q">Pourquoi : ' + ech(x.raisons.join(" ; ")) + ".</span>" +
            (avecCases ? '<label><input type="checkbox" data-integrer="' + x.n + '"' + ((Q.integrer || {})[x.n] ? " checked" : "") + "> Intégrer cette ligne (MMS l'a confirmée)</label>" : "") + "</div>";
        }).join("") + '<button type="button" class="second" data-copier>Copier les questions pour MMS</button>';
    }
    return h;
  }
  function antecedentsHtml(sid) {
    var ant = antecedents(sid);
    return "<h3>Antécédents</h3>" + (ant.length ? ant.map(function (x) {
      return '<div class="ln">' + ech(NATURES[x.nature] || x.nature) + " du " + ech(jjmmaaaa(x.le)) + (x.motif ? '<span class="q">' + ech(String(x.motif).slice(0, 160)) + "</span>" : "") + "</div>";
    }).join("") : '<p class="doux">Aucune sanction au registre ces trois dernières années.</p>');
  }
  /* LES DÉLAIS, AVANT DE SORTIR LA SANCTION (31 décembre 2026). Le délai de
     deux mois de L. 1332-4 se vérifie ici ; les délais de la convocation, de
     l'entretien et de la notification se calculent dans « Procédures », qui
     les montre et les signale (procedures.js, « les délais »). */
  function delaisHtml(Q, rec) {
    var conn = Q.conn || isoJour(new Date(rec.quand || Date.now()));
    var lim = M.limiteDeuxMois(conn), passe = lim && new Date() > lim;
    return "<h3>Délais</h3>" +
      '<label class="ch">Faits connus de l\'employeur le<input type="date" data-conn value="' + ech(conn) + '"></label>' +
      (lim ? '<p class="' + (passe ? "alerte" : "doux") + '" style="margin-top:8px">' + (passe
        ? "Le délai de deux mois est dépassé depuis le " + ech(jjmmaaaa(isoJour(lim))) + " : aucune poursuite ne peut plus être engagée sur ces seuls faits (L. 1332-4)."
        : "Poursuites à engager au plus tard le " + ech(jjmmaaaa(isoJour(lim))) + ", deux mois après la connaissance des faits (L. 1332-4). Les délais de la convocation, de l'entretien et de la notification sont calculés dans la procédure.") + "</p>" : "");
  }
  /* LE QUESTIONNAIRE (demande du 31 décembre 2026) : la sanction proposée,
     « Cette sanction vous convient-elle ? » ; oui, elle sort ; non, « Que
     proposez-vous ? » parmi les autres, et celle qui est choisie sort. */
  function questionnaireHtml(id, rec) {
    var Q = QUEST[id] = QUEST[id] || {}, p = rec.proposition || "avert", T = TYPES[p];
    var pour = M.proposer(rec.sid).pourquoi;
    var h = "<h3>La sanction proposée</h3>" +
      '<p class="doux"><b>' + ech(T.titre) + "</b> : " + ech(pour) + ".</p>";
    if (!Q.non) {
      h += '<p class="doux" style="font-weight:700;color:var(--encre)">Cette sanction vous convient-elle ?</p>' +
        '<div class="choix"><button type="button" data-oui>Oui<small>' + ech(T.titre) + " : la procédure et la lettre sortent, prêtes à imprimer</small></button>" +
        '<button type="button" data-non>Non<small>choisir une autre mesure</small></button></div>';
    } else {
      h += '<p class="doux" style="font-weight:700;color:var(--encre)">Que proposez-vous ?</p><div class="choix">' +
        Object.keys(TYPES).filter(function (k) { return k !== p; }).map(function (k) {
          return '<button type="button" data-choisir="' + k + '">' + ech(TYPES[k].titre) + "<small>" + ech(TYPES[k].sous) + "</small></button>";
        }).join("") + '</div><button type="button" class="second" data-revenir>Revenir à la sanction proposée</button>';
    }
    return h;
  }
  function carteRangee(id) {
    var rec = (lire(CLE_R, {}) || {})[id];
    var A = { modele: rec.modele, conducteur: rec.conducteur, carte: rec.carte, periode: rec.periode, lignes: rec.lignes || [], aucun: rec.aucun || [] };
    trier(A.lignes);
    var Q = QUEST[id] = QUEST[id] || {};
    var h = '<section class="bloc" data-id="' + ech(id) + '" data-rangee="1">' +
      "<h2>" + ech(rec.nom) + (rec.periode ? " · du " + ech(rec.periode.de) + " au " + ech(rec.periode.a) : "") + "</h2>" +
      '<p class="doux">Déposé par ' + (rec.par === "tec" ? "vous" : "MMS") + " le " + ech(quand(rec.quand)) + " · rangé " + (rec.auto ? "automatiquement " : "") +
      "dans son dossier le " + ech(quand(rec.range)) + "</p>" +
      M.alertesCarte(A, rec.sid).map(function (a) { return '<p class="alerte">' + ech(a) + "</p>"; }).join("");
    if (rec.statut === "decide") {
      h += '<p class="msg oui">Décision : ' + ech((TYPES[rec.decision] || {}).titre || rec.decision) + ", sortie le " + ech(quand(rec.decideLe)) + ".</p>" +
        '<a class="second" style="display:flex;align-items:center;justify-content:center;text-decoration:none" href="procedures.html?s=' + encodeURIComponent(rec.sid) + '">Ouvrir ses procédures</a>';
    } else if (rec.modele === "2.2.0") {
      h += lignesHtml(A, Q, true) + antecedentsHtml(rec.sid) + delaisHtml(Q, rec) + questionnaireHtml(id, rec);
    }
    return h + '<p class="msg" data-msg hidden></p></section>';
  }
  /* Un dépôt qui n'a pas pu être rangé seul : on choisit le salarié. */
  function carteAttente(id) {
    var E = EN_COURS[id], A = E.A, sid = E.sid || "", trouve = !sid && A.conducteur ? trouver(A.conducteur) : null;
    if (trouve) sid = E.sid = trouve.sid;
    var L = salaries().filter(function (s) { return !s.sor && !s.sorAn; }).sort(function (a, b) { return a.nom.localeCompare(b.nom, "fr"); });
    var al = [];
    if (A.modele !== "2.2.0") al.push("Ce fichier n'est pas au modèle « Rapport d'infractions » 2.2.0 : il n'a pas pu être lu. Ouvrez-le et rangez-le à la main.");
    if (A.modele === "2.2.0" && !sid) al.push("Le conducteur « " + A.conducteur + " » n'a pas été retrouvé au registre : choisissez le salarié.");
    if (trouve && !trouve.complet) al.push("Le nom du rapport (« " + A.conducteur + " ») ne correspond pas en entier à celui du registre (« " + trouve.nom + " ») : vérifiez qu'il s'agit bien de lui.");
    if (sid) al = al.concat(alertesCarte(A, sid));
    return '<section class="bloc" data-id="' + ech(id) + '">' +
      "<h2>" + ech(A.conducteur || E.nomFichier || "Rapport") + (A.periode ? " · du " + ech(A.periode.de) + " au " + ech(A.periode.a) : "") + "</h2>" +
      '<p class="doux">Déposé par ' + (E.par === "tec" ? "vous" : "MMS") + " le " + ech(quand(E.quand)) + " · pas rangé automatiquement</p>" +
      al.map(function (a) { return '<p class="alerte">' + ech(a) + "</p>"; }).join("") +
      '<label class="ch">Salarié<select data-sal><option value="">Choisir le salarié</option>' +
      L.map(function (s) { return '<option value="' + ech(s.id) + '"' + (s.id === sid ? " selected" : "") + ">" + ech(s.nom) + "</option>"; }).join("") + "</select></label>" +
      (E.url ? '<button type="button" class="second" data-voir>Voir le rapport</button>' : "") +
      (A.modele === "2.2.0" ? lignesHtml(A, {}, false) : "") +
      '<button type="button" class="gros" data-ranger>Ranger chez ce salarié</button>' +
      '<button type="button" class="second" data-supprimer>Supprimer ce dépôt</button>' +
      '<p class="msg" data-msg hidden></p></section>';
  }
  function dire(sec, texte, ok) { var m = sec.querySelector("[data-msg]"); m.className = "msg " + (ok ? "oui" : "non"); m.textContent = texte; m.hidden = false; }

  /* La sanction sort : la procédure s'enregistre déjà remplie (procedures.js,
     « auto ») et la lettre s'ouvre dans Gérer, prête à imprimer. */
  function sortir(id, type, sec) {
    var R = lire(CLE_R, {}) || {}, rec = R[id], Q = QUEST[id] || {};
    var A = { modele: rec.modele, conducteur: rec.conducteur, periode: rec.periode, lignes: rec.lignes || [], aucun: rec.aucun || [] };
    trier(A.lignes);
    var retenues = A.lignes.filter(function (x) { return x.sure || (Q.integrer || {})[x.n]; });
    if (!retenues.length && !A.aucun.length) return dire(sec, "Aucune ligne retenue : intégrez une ligne de la réserve après réponse de MMS.");
    var conn = Q.conn || isoJour(new Date(rec.quand || Date.now()));
    var lim = M.limiteDeuxMois(conn);
    if (lim && new Date() > lim) return dire(sec, "Le délai de deux mois est dépassé : la sanction ne peut plus être engagée sur ces seuls faits (L. 1332-4).");
    var faits = retenues.length ? retenues.map(function (x) { var d = x.debut.split(" ")[0].split("/"); return d[2] + "-" + d[1] + "-" + d[0]; }).sort()[0]
      : (A.periode ? A.periode.de.split("/").reverse().join("-") : conn);
    try {
      sessionStorage.setItem("procedure-preremplie", JSON.stringify({ sid: rec.sid, type: type, faits: faits, connaissance: conn, auto: true,
        recit: recit(A, retenues), regles: regles(A, retenues), source: "le rapport d'infractions de MMS" }));
    } catch (e) {}
    rec.statut = "decide"; rec.decision = type; rec.decideLe = new Date().toISOString(); rec.integrees = Object.keys(Q.integrer || {}).filter(function (k) { return Q.integrer[k]; });
    R[id] = rec; garder(CLE_R, R);
    location.href = "procedures.html?s=" + encodeURIComponent(rec.sid) + "&nouveau=1";
  }
  function questions(A) {
    var t = "Bonjour,\n\nDans le rapport d'infractions de " + A.conducteur + (A.periode ? " pour la période du " + A.periode.de + " au " + A.periode.a : "") + ", nous avons besoin de précisions :\n";
    A.lignes.filter(function (x) { return !x.sure; }).forEach(function (x) {
      t += "\n- ligne " + x.n + " (" + plage(x) + ", code " + x.code + ", " + hm(x.duree) + " pour une norme de " + hm(x.norme) + ") : " + x.questions.join(" ");
    });
    return t + "\n\nMerci.";
  }
  function brancher(sec) {
    var id = sec.getAttribute("data-id"), rangee = sec.hasAttribute("data-rangee");
    sec.addEventListener("change", function (e) {
      var t = e.target, Q = QUEST[id] = QUEST[id] || {};
      if (t.hasAttribute("data-sal")) { EN_COURS[id].sid = t.value; repeindre(sec, carteAttente(id)); }
      else if (t.hasAttribute("data-integrer")) { Q.integrer = Q.integrer || {}; Q.integrer[t.getAttribute("data-integrer")] = t.checked; }
      else if (t.hasAttribute("data-conn")) { Q.conn = t.value; repeindre(sec, carteRangee(id)); }
    });
    sec.addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("button") : null; if (!b) return;
      var Q = QUEST[id] = QUEST[id] || {}, rec = (lire(CLE_R, {}) || {})[id];
      if (b.hasAttribute("data-oui")) sortir(id, rec.proposition || "avert", sec);
      else if (b.hasAttribute("data-non")) { Q.non = true; repeindre(sec, carteRangee(id)); }
      else if (b.hasAttribute("data-revenir")) { Q.non = false; repeindre(sec, carteRangee(id)); }
      else if (b.hasAttribute("data-choisir")) sortir(id, b.getAttribute("data-choisir"), sec);
      else if (b.hasAttribute("data-voir")) window.open(EN_COURS[id].url, "_blank");
      else if (b.hasAttribute("data-copier")) {
        var A = rangee ? { conducteur: rec.conducteur, periode: rec.periode, lignes: rec.lignes } : EN_COURS[id].A;
        if (rangee) trier(A.lignes);
        var t = questions(A);
        (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { dire(sec, "Questions copiées : collez-les dans votre message à MMS.", true); },
          function () { window.prompt("Copiez les questions :", t); });
      } else if (b.hasAttribute("data-supprimer")) {
        /* Un dépôt d'essai ou en double : il part à la corbeille du serveur,
           trente jours, sans rien ranger chez le salarié (31 décembre 2026). */
        if (!window.confirm("Supprimer ce dépôt ? Il ne sera pas rangé chez le salarié.")) return;
        appel("DELETE", "depot/" + id).then(function (r) {
          if (!r.ok) throw new Error();
          delete EN_COURS[id]; dire(sec, "Dépôt supprimé.", true); setTimeout(peindre, 1000);
        }).catch(function () { dire(sec, "Le dépôt n'a pas pu être supprimé : réessayez."); });
      } else if (b.hasAttribute("data-ranger")) {
        var E = EN_COURS[id];
        if (!E.sid) return dire(sec, "Choisissez d'abord le salarié.");
        M.ranger(E, E.sid, false).then(function () { peindre(); }, function () { dire(sec, "Le rapport n'a pas pu être rangé : réessayez."); });
      }
    });
  }
  function repeindre(sec, html) { var d = document.createElement("div"); d.innerHTML = html; var n = d.firstChild; sec.parentNode.replaceChild(n, sec); brancher(n); }

  /* ─── le chargement ─── */
  function peindreRanges() {
    var R = lire(CLE_R, {}) || {}, ids = Object.keys(R).sort(function (a, b) { return String(R[b].range).localeCompare(String(R[a].range)); });
    var aDecider = ids.filter(function (id) { return R[id].statut === "a-decider"; }), autres = ids.filter(function (id) { return R[id].statut !== "a-decider"; });
    $("decider").innerHTML = aDecider.length ? '<h2 class="pq" style="margin:18px 2px 0">Sanctions à décider (' + aDecider.length + ")</h2>" + aDecider.map(carteRangee).join("") : "";
    Array.prototype.forEach.call($("decider").querySelectorAll("section[data-id]"), brancher);
    var M2 = { avert: "avertissement", blame: "blâme", miseapied: "mise à pied", faute: "licenciement" };
    $("ranges").innerHTML = autres.length ? '<section class="bloc"><h2>Rapports traités</h2>' + autres.slice(0, 60).map(function (id) {
      var x = R[id];
      return '<div class="rangee"><span>' + ech(x.nom || x.conducteur) + "<small>" + (x.periode ? "Rapport du " + ech(x.periode.de) + " au " + ech(x.periode.a) + " · " : "") +
        "rangé le " + ech(quand(x.range)) + (x.decision ? " · " + ech(M2[x.decision] || x.decision) + " sorti" : " · sans mesure") + "</small></span>" +
        '<span style="flex:none;display:flex;flex-direction:column;gap:6px;text-align:right"><a href="procedures.html?s=' + encodeURIComponent(x.sid) + '">Procédures</a>' +
        '<a href="#" data-oter="' + ech(id) + '">Retirer</a></span></div>';
    }).join("") + "</section>" : "";
    /* Retirer un rapport traité de cette liste : le PDF reste dans les
       documents du salarié, d'où on le supprime s'il le faut. */
    Array.prototype.forEach.call($("ranges").querySelectorAll("[data-oter]"), function (a) {
      a.addEventListener("click", function (e) {
        e.preventDefault();
        if (!window.confirm("Retirer ce rapport de la liste ? Son PDF reste dans les documents du salarié.")) return;
        var R2 = lire(CLE_R, {}) || {}; delete R2[a.getAttribute("data-oter")]; garder(CLE_R, R2); peindreRanges();
      });
    });
  }
  function chargerAttente() {
    var z = $("attente");
    z.innerHTML = '<section class="bloc"><p class="doux">Lecture des dépôts...</p></section>';
    /* D'abord le rangement automatique, puis ce qui reste à affecter. */
    return M.traiterAuto().catch(function () {}).then(function () {
      peindreRanges();
      return appel("GET", "liste").then(function (r) { if (!r.ok) throw new Error("liste"); return r.json(); });
    }).then(function (L) {
      var R = lire(CLE_R, {}) || {};
      L = L.filter(function (d) { return !R[d.id]; }).sort(function (a, b) { return a.quand < b.quand ? -1 : 1; });
      if (!L.length) { z.innerHTML = ""; return; }
      return L.reduce(function (p, d) {
        return p.then(function () {
          return M.ouvrirDepot(d).then(function (E) { E.url = URL.createObjectURL(E.blob); EN_COURS[d.id] = E; })
            .catch(function (e) { EN_COURS[d.id] = { erreur: e && e.message === "priv" ? "La clé des fiches n'est pas sur cet appareil." : "Ce dépôt n'a pas pu être ouvert." }; });
        });
      }, Promise.resolve()).then(function () {
        z.innerHTML = '<h2 class="pq" style="margin:18px 2px 0">Rapports à affecter (' + L.length + ")</h2>" + L.map(function (d) {
          return EN_COURS[d.id].erreur ? '<section class="bloc"><p class="msg non">' + ech(EN_COURS[d.id].erreur) + "</p></section>" : carteAttente(d.id);
        }).join("");
        Array.prototype.forEach.call(z.querySelectorAll("section[data-id]"), brancher);
      });
    }).catch(function () {
      z.innerHTML = '<section class="bloc"><p class="msg non">Les dépôts n\'ont pas pu être lus : vérifiez la connexion, puis rouvrez la page.</p></section>';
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
