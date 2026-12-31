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


  /* ─── l'écran, par étapes (31 décembre 2026) ───

     Demande : un écran fluide, sur le modèle de la maquette validée le même
     jour. Rapports déclarés, classés par date ; une date, les salariés
     concernés ; un salarié, la sanction proposée, l'infraction et le
     courrier, avec « notamment » ; les doutes en tout petit, « points à
     vérifier », qui ne s'ouvrent que si on les touche ; puis « Cette sanction
     vous convient-elle ? ». Chaque étape a son adresse (#...) : le retour du
     haut et celui du téléphone remontent d'une étape à la fois. */
  var TYPES = {
    avert: { titre: "Avertissement", sous: "une lettre, sans entretien" },
    blame: { titre: "Blâme", sous: "une lettre, sans entretien ; à prévoir au règlement intérieur" },
    miseapied: { titre: "Mise à pied disciplinaire", sous: "convocation à l'entretien préalable, puis notification" },
    faute: { titre: "Licenciement pour faute", sous: "convocation à l'entretien préalable, puis notification" }
  };
  var vue = $("vue");
  var EN_ATTENTE = [];    /* dépôts qui n'ont pas pu être rangés seuls */
  var EN_COURS = {};      /* id -> dépôt ouvert (à affecter) */
  var QUEST = {};         /* id -> { integrer: {}, conn } */
  function recs() { return lire(CLE_R, {}) || {}; }
  function jour(iso) { var d = new Date(iso); return isNaN(d) ? "" : jjmmaaaa(isoJour(d)); }
  function cle(j) { return j.split("/").reverse().join(""); }
  function parJour() {
    var R = recs(), G = {};
    Object.keys(R).forEach(function (id) { var j = jour(R[id].quand) || jour(R[id].range); (G[j] = G[j] || []).push(id); });
    return Object.keys(G).sort(function (a, b) { return cle(b).localeCompare(cle(a)); }).map(function (j) { return { j: j, ids: G[j] }; });
  }
  function analyse(rec) {
    var A = { modele: rec.modele, conducteur: rec.conducteur, carte: rec.carte, periode: rec.periode, lignes: (rec.lignes || []).map(function (x) { return Object.assign({}, x); }), aucun: rec.aucun || [] };
    trier(A.lignes); return A;
  }
  function ligne(attrs, titre, sous, droite) {
    return '<button type="button" class="ligne" ' + attrs + '><span><b>' + ech(titre) + "</b>" + (sous ? "<small>" + ech(sous) + "</small>" : "") + "</span>" + (droite || "") + "<i>&rsaquo;</i></button>";
  }
  function pastille(t, a) { return '<span class="pastille' + (a ? " a" : "") + '">' + ech(t) + "</span>"; }
  function ecran(titre, html) {
    var t = $("titre-page"); if (t) t.textContent = titre;
    vue.innerHTML = html; window.scrollTo(0, 0);
  }

  /* L'accueil : le message du dernier dépôt, les rapports déclarés, et en bas
     ce qui sert moins souvent. */
  function accueil() {
    var R = recs(), ids = Object.keys(R), aDec = ids.filter(function (id) { return R[id].statut === "a-decider"; });
    var dernier = ids.map(function (id) { return R[id].quand; }).sort().pop();
    ecran("Infractions",
      (aDec.length ? '<button type="button" class="alerte" data-aller="rapports">' + (dernier ? "Maria a déposé un nouveau rapport le " + ech(jour(dernier)) + ". " : "") +
        aDec.length + " sanction" + (aDec.length > 1 ? "s" : "") + " à décider. Touchez pour voir.</button>" : "") +
      ligne('data-aller="rapports"', "Rapports déclarés", ids.length ? ids.length + " rapport" + (ids.length > 1 ? "s" : "") + ", classés par date" : "Aucun rapport pour l'instant",
        aDec.length ? pastille(aDec.length + " à décider", true) : "") +
      (EN_ATTENTE.length ? ligne('data-aller="affecter"', "Rapports à affecter", "le salarié n'a pas été reconnu à coup sûr", pastille(EN_ATTENTE.length, true)) : "") +
      '<div style="height:18px"></div>' +
      ligne('data-aller="deposer"', "Déposer un rapport vous-même", "reçu par courriel ou par WhatsApp") +
      ligne('data-aller="acces"', "L'accès de la société MMS", "adresse et mot de passe de Maria"));
  }
  function rapports() {
    var G = parJour(), R = recs();
    ecran("Rapports déclarés", G.length ? G.map(function (g) {
      var n = g.ids.filter(function (id) { return R[id].statut === "a-decider"; }).length;
      return ligne('data-aller="jour-' + cle(g.j) + '"', "Déposé le " + g.j, g.ids.length + " salarié" + (g.ids.length > 1 ? "s" : "") + " concerné" + (g.ids.length > 1 ? "s" : ""),
        n ? pastille(n + " à décider", true) : "");
    }).join("") : '<p class="doux">Aucun rapport déclaré pour l\'instant.</p>');
  }
  function unJour(k) {
    var g = parJour().filter(function (x) { return cle(x.j) === k; })[0], R = recs();
    if (!g) return rapports();
    ecran("Rapport du " + g.j, g.ids.map(function (id) {
      var x = R[id], A = analyse(x), doutes = A.lignes.filter(function (l) { return !l.sure; }).length + M.aucunDouteux(A).length;
      var droite = x.statut === "decide" ? pastille((TYPES[x.decision] || {}).titre ? TYPES[x.decision].titre + " sorti" : "décidé") :
        (doutes ? pastille(doutes + " à vérifier", true) : "");
      return ligne('data-aller="s-' + id + '"', x.nom, x.periode ? "Semaine du " + x.periode.de + " au " + x.periode.a : "", droite);
    }).join(""));
  }
  /* L'infraction en mots simples : ce que dit le rapport, ligne par ligne. */
  function maj(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
  function infraction(l) { return ech(maj(M.phrase(l))) + "."; }
  function unSalarie(id) {
    var x = recs()[id]; if (!x) return accueil();
    var A = analyse(x), Q = QUEST[id] = QUEST[id] || {};
    var sures = A.lignes.filter(function (l) { return l.sure; }), doutes = A.lignes.filter(function (l) { return !l.sure; });
    var retenues = A.lignes.filter(function (l) { return l.clair && (l.sure || (Q.integrer || {})[l.n]); });
    var clairs = M.aucunClairs(A), obscurs = M.aucunDouteux(A), nDoutes = doutes.length + obscurs.length;
    var ant = antecedents(x.sid), T = TYPES[x.proposition] || TYPES.avert;
    var conn = Q.conn || isoJour(new Date(x.quand || Date.now())), lim = M.limiteDeuxMois(conn), passe = lim && new Date() > lim;
    var h = "";
    if (x.statut === "decide") {
      h += '<p class="propose">' + ech((TYPES[x.decision] || {}).titre || x.decision) + '</p><p class="doux">Sortie le ' + ech(quand(x.decideLe)) + ".</p>" +
        '<a class="btn plein" href="procedures.html?s=' + encodeURIComponent(x.sid) + '">Ouvrir ses procédures</a>' +
        (admin() ? '<button type="button" class="btn" data-annuler="' + ech(id) + '">Annuler cette décision</button>' : "") +
        '<button type="button" class="btn" data-oter="' + ech(id) + '">Retirer de la liste</button>' +
        '<p class="msg" data-msg hidden></p>';
      return ecran(x.nom, h);
    }
    h += '<p class="propose">' + ech(T.titre) + '</p><p class="doux" style="margin:0">Sanction proposée · antécédent : ' +
      (ant.length ? ant.map(function (a) { return ech((NATURES[a.nature] || a.nature).toLowerCase()) + " du " + ech(jjmmaaaa(a.le)); }).join(", ") : "aucun") + "</p>" +
      M.alertesCarte(A, x.sid).map(function (a) { return '<p class="alerte" style="margin-top:12px">' + ech(a) + "</p>"; }).join("") +
      "<h2>L'infraction</h2><div class=\"bloc\">" +
      (retenues.length || clairs.length ? retenues.map(function (l) { return '<p style="margin:0 0 8px">' + infraction(l) + "</p>"; }).join("") +
        clairs.map(function (a) { return '<p style="margin:0 0 8px">' + ech(maj(M.phraseAucun(a))) + ".</p>"; }).join("")
        : '<p style="margin:0">Aucune infraction sûre dans ce rapport : voyez les points à vérifier.</p>') +
      (nDoutes ? '<button type="button" class="verif" data-points>' + nDoutes + " point" + (nDoutes > 1 ? "s" : "") + " à vérifier</button>" +
        '<div class="points" id="points"' + (Q.ouvert ? "" : " hidden") + ">" + doutes.map(function (l) {
          return "<div>" + ech(plage(l)) + " · " + ech(hm(l.duree)) + " pour " + ech(hm(l.norme)) + " : " + ech(l.raisons.join(" ; ")) + "." +
            (l.clair ? '<label class="integrer"><input type="checkbox" data-integrer="' + l.n + '"' + ((Q.integrer || {})[l.n] ? " checked" : "") + "> l'intégrer (MMS l'a confirmé)</label>"
              : '<small style="display:block;margin-top:4px">Hors de la lettre tant que MMS n\'a pas expliqué ce que cela veut dire.</small>') + "</div>";
        }).join("") + obscurs.map(function (a) {
          return "<div>« " + ech(a.lib.replace(/\.$/, "")) + " »" + (a.n > 1 ? " (" + a.n + " fois)" : "") + " : l'application ne sait pas ce que MMS veut dire par là." +
            '<small style="display:block;margin-top:4px">Hors de la lettre tant que MMS n\'a pas expliqué ce que cela veut dire.</small></div>';
        }).join("") + '<button type="button" class="verif" data-copier>Copier les questions pour Maria</button></div>' : "") + "</div>" +
      "<h2>Le courrier proposé</h2><div class=\"lettre\">" + ech(recit(A, retenues)).replace(/\n/g, "<br>") + "</div>" +
      '<p class="petit' + (passe ? " rouge" : "") + '">' + (passe ? "Délai de deux mois dépassé depuis le " + ech(jjmmaaaa(isoJour(lim))) + " (L. 1332-4)."
        : "À engager au plus tard le " + ech(jjmmaaaa(isoJour(lim))) + " (L. 1332-4). Faits connus le ") +
      (passe ? "" : '<input type="date" data-conn value="' + ech(conn) + '">') + "</p>" +
      '<p class="q">Cette sanction vous convient-elle ?</p>' +
      '<button type="button" class="btn plein" data-oui>Oui</button><button type="button" class="btn" data-aller="choix-' + id + '">Non</button>' +
      '<p class="msg" data-msg hidden></p>';
    ecran(x.nom, h);
  }
  function choix(id) {
    var x = recs()[id]; if (!x) return accueil();
    ecran(x.nom, '<p class="q" style="margin-top:4px">Que proposez-vous ?</p>' + Object.keys(TYPES).filter(function (k) { return k !== x.proposition; }).map(function (k) {
      return '<button type="button" class="btn" data-choisir="' + k + '">' + ech(TYPES[k].titre) + "<small>" + ech(TYPES[k].sous) + "</small></button>";
    }).join("") + '<p class="msg" data-msg hidden></p>');
  }
  function dire(texte, ok) { var m = vue.querySelector("[data-msg]"); if (!m) return; m.className = "msg " + (ok ? "oui" : "non"); m.textContent = texte; m.hidden = false; }

  /* La sanction sort : la procédure s'enregistre remplie (procedures.js,
     « auto ») et la lettre s'ouvre dans Gérer, prête à imprimer. */
  /* ANNULER UNE DÉCISION (31 décembre 2026). Demandé par l'utilisatrice,
     administratrice : une sanction sortie par erreur doit pouvoir se
     reprendre. Réservé à l'accès du cabinet (« journal-qui » = lea). Le
     rapport repasse « à décider » et la procédure née de ce choix est
     retirée avec ses lettres ; une trace reste sur le rapport. Si la lettre
     a déjà été remise et la sanction portée au registre, rien ne se fait
     d'ici : le registre se corrige à la main. */
  function admin() { try { return localStorage.getItem("journal-qui") === "lea"; } catch (e) { return false; } }
  function procedureDe(rec, id) {
    var T = lire("procedures-salaries", {}) || {}, t0 = Date.parse(rec.decideLe || ""), meilleure = null, ecart = Infinity;
    Object.keys(T).forEach(function (pid) {
      var P = T[pid]; if (!P || P.sal !== rec.sid || P.type !== rec.decision) return;
      if (P.mms === id) { meilleure = pid; ecart = -1; return; }
      var t = parseInt(String(pid).slice(1), 36), d = Math.abs(t - t0);
      if (ecart >= 0 && !isNaN(d) && d < 15 * 60000 && d < ecart) { meilleure = pid; ecart = d; }
    });
    return meilleure;
  }
  function annuler(id) {
    var R = recs(), rec = R[id]; if (!rec || rec.statut !== "decide") return;
    var pid = procedureDe(rec, id), E = lire("procedures-etat", {}) || {};
    if (pid && E[pid] && E[pid].registre) return dire("La lettre a été remise et la sanction portée au registre : retirez-la d'abord du registre des sanctions.");
    var titre = (TYPES[rec.decision] || {}).titre || rec.decision;
    if (!window.confirm("Annuler « " + titre + " » pour " + rec.nom + " ? Le rapport repasse à décider" + (pid ? " et la procédure enregistrée, avec sa lettre, est retirée." : "."))) return;
    if (pid) {
      var T = lire("procedures-salaries", {}) || {}, L = lire("procedures-lettres", {}) || {};
      delete T[pid]; delete E[pid];
      Object.keys(L).forEach(function (k) { if (k.slice(0, k.lastIndexOf("|")) === pid) delete L[k]; });
      garder("procedures-salaries", T); garder("procedures-lettres", L); garder("procedures-etat", E);
    }
    (rec.annulations = rec.annulations || []).push({ decision: rec.decision, decideLe: rec.decideLe, procedure: pid || "", le: new Date().toISOString() });
    rec.statut = "a-decider"; delete rec.decision; delete rec.decideLe;
    R[id] = rec; garder(CLE_R, R);
    peindre();
    dire("Décision annulée : le rapport est de nouveau à décider.", true);
  }
  function sortir(id, type) {
    var R = recs(), rec = R[id], Q = QUEST[id] || {}, A = analyse(rec);
    var retenues = A.lignes.filter(function (x) { return x.clair && (x.sure || (Q.integrer || {})[x.n]); });
    if (!retenues.length && !M.aucunClairs(A).length) return dire("Aucune infraction retenue : intégrez un point à vérifier, une fois confirmé par MMS.");
    var conn = Q.conn || isoJour(new Date(rec.quand || Date.now())), lim = M.limiteDeuxMois(conn);
    if (lim && new Date() > lim) return dire("Le délai de deux mois est dépassé : la sanction ne peut plus être engagée sur ces seuls faits (L. 1332-4).");
    var faits = retenues.length ? retenues.map(function (x) { var d = x.debut.split(" ")[0].split("/"); return d[2] + "-" + d[1] + "-" + d[0]; }).sort()[0]
      : (A.periode ? A.periode.de.split("/").reverse().join("-") : conn);
    try {
      sessionStorage.setItem("procedure-preremplie", JSON.stringify({ sid: rec.sid, mms: id, type: type, faits: faits, connaissance: conn, auto: true,
        recit: recit(A, retenues), regles: regles(A, retenues), source: "le rapport d'infractions de MMS" }));
    } catch (e) {}
    rec.statut = "decide"; rec.decision = type; rec.decideLe = new Date().toISOString();
    rec.integrees = Object.keys(Q.integrer || {}).filter(function (k) { return Q.integrer[k]; });
    R[id] = rec; garder(CLE_R, R);
    location.href = "procedures.html?s=" + encodeURIComponent(rec.sid) + "&nouveau=1";
  }
  function questions(id) {
    var x = recs()[id], A = analyse(x);
    var t = "Bonjour Maria,\n\nDans le rapport d'infractions de " + x.conducteur + (x.periode ? " pour la semaine du " + x.periode.de + " au " + x.periode.a : "") + ", nous avons besoin de précisions :\n";
    A.lignes.filter(function (l) { return !l.sure; }).forEach(function (l) {
      t += "\n- ligne " + l.n + " (" + plage(l) + ", code " + l.code + ", " + hm(l.duree) + " pour une norme de " + hm(l.norme) + ") : " + l.questions.join(" ");
    });
    M.aucunDouteux(A).forEach(function (a) {
      t += "\n- code " + a.code + ", « " + a.lib.replace(/\.$/, "") + " »" + (a.n > 1 ? " (" + a.n + " fois)" : "") + " : que signifie concrètement cette mention pour ce conducteur, et à quels jours se rapporte-t-elle ?";
    });
    return t + "\n\nMerci.";
  }

  /* Les rapports à affecter : le salarié n'a pas été reconnu à coup sûr. */
  function affecter() {
    if (!EN_ATTENTE.length) return ecran("Rapports à affecter", '<p class="doux">Aucun rapport à affecter.</p>');
    ecran("Rapports à affecter", '<p class="doux">Chargement...</p>');
    EN_ATTENTE.reduce(function (p, d) {
      return p.then(function () {
        if (EN_COURS[d.id]) return;
        return M.ouvrirDepot(d).then(function (E) { E.url = URL.createObjectURL(E.blob); var t = E.A.conducteur ? trouver(E.A.conducteur) : null; E.sid = t ? t.sid : ""; EN_COURS[d.id] = E; },
          function () { EN_COURS[d.id] = { erreur: true, quand: d.quand, A: {} }; });
      });
    }, Promise.resolve()).then(function () {
      var L = salaries().filter(function (s) { return !s.sor && !s.sorAn; }).sort(function (a, b) { return a.nom.localeCompare(b.nom, "fr"); });
      ecran("Rapports à affecter", EN_ATTENTE.map(function (d) {
        var E = EN_COURS[d.id], A = E.A || {};
        if (E.erreur) return '<div class="bloc" style="margin-bottom:12px"><p class="msg non">Ce dépôt n\'a pas pu être ouvert.</p></div>';
        var al = A.modele !== "2.2.0" ? ["Ce fichier n'est pas au modèle « Rapport d'infractions » 2.2.0 : il est à lire à la main."] :
          (E.sid ? alertesCarte(A, E.sid) : ["Le conducteur « " + A.conducteur + " » n'a pas été retrouvé au registre."]);
        return '<div class="bloc" data-dep="' + ech(d.id) + '" style="margin-bottom:12px"><b>' + ech(A.conducteur || E.nomFichier || "Rapport") + "</b>" +
          '<p class="doux" style="margin:2px 0 8px">Déposé le ' + ech(quand(d.quand)) + (A.periode ? " · semaine du " + ech(A.periode.de) + " au " + ech(A.periode.a) : "") + "</p>" +
          al.map(function (a) { return '<p class="petit">' + ech(a) + "</p>"; }).join("") +
          '<label class="ch">Salarié<select data-sal><option value="">Choisir le salarié</option>' +
          L.map(function (s) { return '<option value="' + ech(s.id) + '"' + (s.id === E.sid ? " selected" : "") + ">" + ech(s.nom) + "</option>"; }).join("") + "</select></label>" +
          '<button type="button" class="btn plein" style="margin-top:10px" data-ranger>Ranger chez ce salarié</button>' +
          '<a class="btn" href="' + E.url + '" target="_blank" rel="noopener">Voir le rapport</a>' +
          '<button type="button" class="verif" data-supprimer>Supprimer ce dépôt</button><p class="msg" data-msg hidden></p></div>';
      }).join(""));
    });
  }
  function deposer() {
    ecran("Déposer un rapport", '<p class="doux">Un rapport reçu par courriel ou par WhatsApp : il suit la même lecture que ceux de MMS.</p>' +
      '<label class="btn plein" for="tec-fichiers" style="display:flex;align-items:center;justify-content:center">Choisir les rapports</label>' +
      '<input type="file" id="tec-fichiers" accept="application/pdf,.pdf" multiple hidden><p class="msg" id="tec-msg" hidden></p>');
    $("tec-fichiers").addEventListener("change", surFichiers);
  }
  function acces() {
    ecran("L'accès de MMS", '<p class="doux">Chargement...</p>');
    Promise.all([appel("GET", "etat").then(function (r) { return r.ok ? r.json() : { actif: false }; }).catch(function () { return { actif: false }; }),
      fetch("/fiches/cle", { cache: "no-store" }).then(function (r) { return r.ok; }).catch(function () { return false; })]).then(function (x) {
      var actif = x[0].actif, adr = location.origin + "/depot-mms.html";
      ecran("L'accès de MMS",
        (!x[1] ? '<p class="alerte">Le lien des fiches salariés doit être créé d\'abord (page des salariés) : sa clé sert aussi à chiffrer les rapports de MMS.</p>' : "") +
        (actif ? '<p class="doux">L\'accès est ouvert. L\'adresse à donner à Maria, avec son mot de passe :</p><p class="lien">' + ech(adr) + "</p>" : '<p class="doux">L\'accès n\'est pas encore ouvert.</p>') +
        '<label class="ch">' + (actif ? "Nouveau mot de passe de MMS" : "Mot de passe de MMS") + '<input type="text" id="mms-mot" autocomplete="off" autocapitalize="off" spellcheck="false"></label>' +
        '<button type="button" class="btn plein" style="margin-top:10px" id="mms-ouvrir">' + (actif ? "Changer le mot de passe" : "Ouvrir l'accès de MMS") + "</button>" +
        '<p class="msg" id="mms-msg" hidden></p>');
      $("mms-ouvrir").addEventListener("click", function () {
        var m = $("mms-mot").value.trim(), msg = $("mms-msg");
        if (m.length < 12) { msg.className = "msg non"; msg.textContent = "Le mot de passe doit faire au moins douze caractères."; msg.hidden = false; return; }
        S.digest("SHA-256", new TextEncoder().encode(m)).then(function (h) { return appel("PUT", "cle", { code: hex(h) }); }).then(function (r) {
          if (!r.ok) throw new Error();
          msg.className = "msg oui"; msg.textContent = "Mot de passe de MMS enregistré."; msg.hidden = false;
        }).catch(function () { msg.className = "msg non"; msg.textContent = "Le mot de passe n'a pas pu être enregistré : réessayez."; msg.hidden = false; });
      });
    });
  }

  /* Le dépôt par T.E.C ou le cabinet : chiffré ici avec la clé publique des
     fiches, comme celui de MMS, et déposé avec le jeton du dossier. */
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
  function surFichiers() {
    var F = Array.prototype.slice.call(this.files || []), m = $("tec-msg"); this.value = "";
    if (!F.length) return;
    m.className = "msg oui"; m.textContent = "Dépôt en cours..."; m.hidden = false;
    var ok = 0, ko = 0;
    F.reduce(function (p, f) { return p.then(function () { return deposerTec(f).then(function () { ok++; }, function () { ko++; }); }); }, Promise.resolve()).then(function () {
      m.className = "msg " + (ko ? "non" : "oui");
      m.textContent = ok + " rapport" + (ok > 1 ? "s déposés" : " déposé") + (ko ? ", " + ko + " non déposé" + (ko > 1 ? "s" : "") + " : réessayez." : ". Il se range dans un instant.");
      charger();
    });
  }

  /* ─── la navigation ─── */
  function peindre() {
    var h = location.hash.replace(/^#/, "");
    if (h === "rapports") return rapports();
    if (/^jour-\d{8}$/.test(h)) return unJour(h.slice(5));
    if (/^s-/.test(h)) return unSalarie(h.slice(2));
    if (/^choix-/.test(h)) return choix(h.slice(6));
    if (h === "affecter") return affecter();
    if (h === "deposer") return deposer();
    if (h === "acces") return acces();
    accueil();
  }
  window.addEventListener("hashchange", peindre);
  if (window.Barre && window.Barre.avant) window.Barre.avant(function () { if (location.hash) { history.back(); return true; } return false; });
  vue.addEventListener("click", function (e) {
    var b = e.target.closest ? e.target.closest("[data-aller],[data-points],[data-copier],[data-oui],[data-choisir],[data-oter],[data-annuler],[data-ranger],[data-supprimer]") : null;
    if (!b) return;
    var h = location.hash.replace(/^#/, ""), id = /^s-/.test(h) ? h.slice(2) : (/^choix-/.test(h) ? h.slice(6) : "");
    if (b.hasAttribute("data-aller")) { location.hash = b.getAttribute("data-aller"); return; }
    if (b.hasAttribute("data-points")) { QUEST[id] = QUEST[id] || {}; QUEST[id].ouvert = !QUEST[id].ouvert; $("points").hidden = !QUEST[id].ouvert; return; }
    if (b.hasAttribute("data-copier")) {
      var t = questions(id);
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { dire("Questions copiées : collez-les dans votre message à Maria.", true); }, function () { window.prompt("Copiez les questions :", t); });
      return;
    }
    if (b.hasAttribute("data-oui")) { var x = recs()[id]; return sortir(id, x.proposition || "avert"); }
    if (b.hasAttribute("data-choisir")) return sortir(id, b.getAttribute("data-choisir"));
    if (b.hasAttribute("data-annuler")) return annuler(b.getAttribute("data-annuler"));
    if (b.hasAttribute("data-oter")) {
      if (!window.confirm("Retirer ce rapport de la liste ? Son PDF reste dans les documents du salarié.")) return;
      var R = recs(); delete R[b.getAttribute("data-oter")]; garder(CLE_R, R); history.back(); return;
    }
    var bloc = b.closest("[data-dep]"); if (!bloc) return;
    var did = bloc.getAttribute("data-dep"), E = EN_COURS[did], msg = function (t, ok) { var m = bloc.querySelector("[data-msg]"); m.className = "msg " + (ok ? "oui" : "non"); m.textContent = t; m.hidden = false; };
    if (b.hasAttribute("data-ranger")) {
      E.sid = bloc.querySelector("[data-sal]").value;
      if (!E.sid) return msg("Choisissez d'abord le salarié.");
      M.ranger(E, E.sid, false).then(function () { EN_ATTENTE = EN_ATTENTE.filter(function (d) { return d.id !== did; }); location.hash = "s-" + did; },
        function () { msg("Le rapport n'a pas pu être rangé : réessayez."); });
    } else if (b.hasAttribute("data-supprimer")) {
      /* Un dépôt d'essai ou en double : il part à la corbeille du serveur,
         trente jours, sans rien ranger chez le salarié. */
      if (!window.confirm("Supprimer ce dépôt ? Il ne sera pas rangé chez le salarié.")) return;
      appel("DELETE", "depot/" + did).then(function (r) { if (!r.ok) throw new Error(); EN_ATTENTE = EN_ATTENTE.filter(function (d) { return d.id !== did; }); delete EN_COURS[did]; affecter(); },
        function () { msg("Le dépôt n'a pas pu être supprimé : réessayez."); });
    }
  });
  vue.addEventListener("change", function (e) {
    var t = e.target, h = location.hash.replace(/^#/, ""), id = h.slice(2);
    if (t.hasAttribute("data-integrer")) { QUEST[id] = QUEST[id] || {}; QUEST[id].integrer = QUEST[id].integrer || {}; QUEST[id].integrer[t.getAttribute("data-integrer")] = t.checked; QUEST[id].ouvert = true; unSalarie(id); }
    else if (t.hasAttribute("data-conn")) { QUEST[id] = QUEST[id] || {}; QUEST[id].conn = t.value; unSalarie(id); }
  });

  /* Le rangement automatique d'abord, puis ce qui reste à affecter. */
  function charger() {
    return M.traiterAuto().catch(function () {}).then(function () {
      return appel("GET", "liste").then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; });
    }).then(function (L) {
      var R = recs();
      EN_ATTENTE = (L || []).filter(function (d) { return !R[d.id]; }).sort(function (a, b) { return a.quand < b.quand ? -1 : 1; });
      peindre();
    });
  }
  peindre();
  charger();
})();
