/* LE PARTAGE ENTRE LE CABINET ET T.E.C.

   POURQUOI CE FICHIER EXISTE

   Demande du 24 novembre 2026 : « quand moi je fais quelque chose, eux ils ont
   la même chose ». Jusqu'ici, chaque appareil gardait ses données pour lui :
   ce que T.E.C saisissait restait sur son téléphone, ce que le cabinet saisissait
   restait sur le sien.

   CE QU'IL FAIT

   - Chaque donnée de l'application (fiche d'entreprise, registre, flotte,
     brouillons, réglages) est envoyée, chiffrée, dans un espace commun gardé
     par le Worker du site. À l'ouverture de chaque page, l'application relit
     cet espace et reprend ce qui a changé ailleurs.
   - Les documents de « Mes documents » suivent le même chemin, un par un.
   - Tout est chiffré ici, sur l'appareil, avec la clé du dossier, celle que le
     mot de passe ouvre. Le serveur ne reçoit que des blocs illisibles : ni
     Cloudflare ni personne d'autre ne peut les lire.

   QUAND DEUX APPAREILS CHANGENT LA MÊME CHOSE

   La dernière modification l'emporte, donnée par donnée. Au tout premier
   partage, si les deux appareils ont chacun leur version d'une même donnée,
   celle du téléphone de T.E.C l'emporte : c'est lui qui travaille au quotidien
   sur le site.

   Sauf pour les fiches des salariés, depuis le 4 décembre 2026 : elles se
   fusionnent salarié par salarié, voir plus bas « les fiches ne se remplacent
   plus en bloc ».

   LES LIMITES, ET CE QUI S'AFFICHE

   L'espace gratuit de Cloudflare compte 1 Go et 1 000 enregistrements par jour.
   Un message s'affiche si un envoi est refusé, et une alerte dès que l'espace
   est rempli à 80 %. Rien n'est perdu en cas de refus : la modification reste
   sur l'appareil et repart à l'ouverture suivante.

   CE QUI NE VOYAGE PAS

   La séance et le mot de passe, la clé d'accès à l'assistant (elle est
   personnelle), et tout ce qui ne vaut que pour l'appareil.

   LE CHEF DE PARC (25 novembre 2026)

   Il partage le parc, et le parc seulement : véhicules, fiches conducteur,
   paramètres, sinistres, et les documents de la flotte. Ces données vivent
   dans un second espace, chiffré avec une clé propre au parc, tirée de celle
   du dossier. T.E.C et le cabinet l'ont donc ; le chef de parc la reçoit dans
   son accès (dossier-parc.js), sans jamais recevoir la clé du dossier : il ne
   peut pas lire le reste, registre du personnel compris.                    */

(function (window, document) {
  "use strict";

  var ls = window.localStorage;
  if (!ls || !window.crypto || !window.crypto.subtle || !window.fetch) return;

  var CLE_CLE = "synchro-cle";
  var CLE_CLE_PARC = "synchro-cle-parc";
  var CLE_T = "synchro-t";          /* l'heure de chaque donnée, telle que partagée */
  var CLE_SALES = "synchro-sales";  /* les données modifiées ici, pas encore envoyées */
  var CLE_DOCS = "synchro-docs";    /* les documents déjà partagés : uid -> oui */
  var PLAFOND = 1000 * 1000 * 1000; /* 1 Go */
  var ALERTE = 0.8;
  var TAILLE_MAX_DOC = 24 * 1024 * 1024;

  /* Ce qui ne voyage jamais. */
  var JAMAIS = ["seance-ouverte", "seance-role", "seance-battement", "journal-qui",
    "dossier-ouvert-le", "assistant-cle-anthropic", "equipe-session", "droits-attente"];
  function partageable(k) {
    if (!k) return false;
    k = String(k);
    if (k.indexOf("synchro-") === 0) return false;
    return JAMAIS.indexOf(k) < 0;
  }
  /* Le parc : ce que le chef de parc partage avec tout le monde. */
  /* Les fiches conducteur restent cachées au chef de parc (10 novembre 2026).
     T.E.C peut décider de les lui montrer : l'interrupteur de la page flotte
     écrit « parc-conducteurs-visibles », qui voyage avec le parc. Tant qu'il
     n'est pas sur « oui », les fiches restent dans l'espace commun et
     n'arrivent pas chez lui. */
  function conducteursVisibles() {
    try { return ls.getItem("parc-conducteurs-visibles") === "oui"; } catch (e) { return false; }
  }
  function cleDuParc(k) {
    k = String(k);
    if (k === "flotte-conducteurs") return conducteursVisibles();
    return /^(flotte|parc)-/.test(k);
  }
  function docDuParc(d) { var r = String((d && d.rubrique) || ""); return r === "flotte" || r.indexOf("parc") === 0; }

  var setOrig = Storage.prototype.setItem;
  /* Cet appareil a-t-il déjà reçu l'état commun, au moins une fois ? */
  var CLE_RECU = "synchro-recu";
  function recuUneFois() {
    try { return !!ls.getItem(CLE_RECU); } catch (e) { return false; }
  }
  var removeOrig = Storage.prototype.removeItem;
  function lireJ(k, def) {
    try { var v = ls.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; }
  }
  function ecrireJ(k, v) {
    try { setOrig.call(ls, k, JSON.stringify(v)); } catch (e) {}
  }

  function role() {
    try {
      return window.sessionStorage.getItem("seance-role") || ls.getItem("seance-role") || "tec";
    } catch (e) { return "tec"; }
  }

  /* LES FICHES NE SE REMPLACENT PLUS EN BLOC (4 décembre 2026).

     L'incident. Vers 13 h, des fiches rangées, à valider ou validées, sont
     redevenues « pas remplies », et des fiches complètes ont perdu leurs
     réponses (permis, visites, FIMO, FCO, cartes). « flotte-conducteurs »
     tient toutes les fiches dans une seule donnée, et le partage la traitait
     d'un bloc : la version qui portait l'heure la plus récente remplaçait
     l'autre en entier. Or l'heure d'une donnée est celle de la dernière
     écriture sur l'appareil, quelle que soit la version sur laquelle elle a
     été faite : un appareil resté sur une copie ancienne, qui touche à une
     seule fiche (une validation, un rangement, une case cochée), renvoyait
     toute sa copie ancienne avec une heure neuve, et elle effaçait partout
     les fiches rangées entre-temps ailleurs. Le serveur ne garde pas
     d'historique, et une fiche rangée est retirée du serveur : rien ne la
     rendait.

     Ce qui change. Pour les données faites d'une entrée par salarié ou par
     fiche (ci-dessous), chaque entrée porte sa propre heure, notée ici à
     chaque écriture, et la fusion se fait entrée par entrée :
     - une entrée présente d'un seul côté est gardée, sauf si elle a été
       retirée volontairement (une marque de retrait datée, notée au moment
       du retrait) ;
     - pour une même entrée, une fiche reçue (« recue ») n'est jamais
       remplacée par une version sans fiche, ou avec une fiche plus ancienne,
       sauf si cette fiche a été supprimée volontairement (bouton
       « Supprimer », remise à zéro) : la suppression est notée, datée, et
       voyage avec la donnée ;
     - une validation n'est pas perdue si elle porte sur la même fiche ;
     - le reste suit la version la plus récente de l'entrée.
     Ainsi, tant qu'un appareil garde une bonne fiche, elle revient chez
     tous au partage suivant. */
  var CLE_ENTREES = "synchro-entrees";   /* par donnée : e (heures), x (retraits), f (fiches retirées) */
  var FUSION = {
    "flotte-conducteurs": "fiches",
    "direction-entreprise": "fiches",
    "fiches-rangees": "liste",
    "fiches-reportees": "objet",
    "fiches-rattachees": "objet",
    /* Les fiches d'un même salarié aux réponses différentes, qui attendent
       que T.E.C tranche (fiches-recues.js, 6 décembre 2026). */
    "fiches-a-verifier": "objet",
    "heures-reference": "objet",
    /* Le parc (9 décembre 2026) : ordres de travail, inspections et journal
       des modifications, rangés par identifiant. T.E.C et le chef de parc y
       écrivent en même temps sans s'écraser. */
    "parc-ordres": "objet",
    "parc-inspections": "objet",
    "parc-journal": "objet",
    /* Les documents remis au personnel (remises.html, 10 décembre 2026) : une
       entrée par remise, deux appareils en notent sans s'écraser. */
    "remises-personnel": "objet",
    /* Les procédures disciplinaires (procedures.html) et l'état des courriers
       d'échéance (courrier-echeance.html), 10 décembre 2026 : une entrée par
       procédure, une par courrier. */
    "procedures-salaries": "objet",
    "courriers-echeances": "objet",
    /* La procédure découpée en trois (relecture du 10 décembre 2026) : le
       suivi de chaque lettre et l'état de la procédure ont leurs entrées à
       eux, pour qu'un appareil en retard n'efface pas un archivage ou une
       étape notée ailleurs. Le registre des sanctions, une entrée par
       salarié, ne se remplace plus d'un bloc. */
    "procedures-lettres": "objet",
    "procedures-etat": "objet",
    "sanctions-salaries": "objet",
    /* Le registre des sanctions, une entrée par sanction (registre-sanctions.js,
       seconde relecture du 10 décembre 2026) : deux appareils qui inscrivent
       chacun une sanction au même salarié gardent les deux. */
    "sanctions-registre": "objet",
    /* Les véhicules retirés du parc (flotte.js, 10 décembre 2026) : une
       entrée par retrait, un appareil en retard n'efface pas l'archive. */
    "flotte-vehicules-retires": "liste",
    /* LE REGISTRE DU PERSONNEL, LIGNE PAR LIGNE (10 décembre 2026).
       Il se remplaçait encore d'un bloc : un appareil qui l'avait ouvert avant
       qu'un salarié soit ajouté ailleurs pouvait, en corrigeant une case,
       effacer ce salarié partout (relecture du 10 décembre). Chaque ligne de
       salarié et de personne accueillie est maintenant une entrée, par son
       identifiant ; le reste du registre (cadre, tenue...) une entrée par
       rubrique. Une ligne retirée volontairement l'est partout. */
    "registre-personnel": "registre",
    /* LA LISTE DES VÉHICULES, VÉHICULE PAR VÉHICULE (10 décembre 2026).
       Elle se remplaçait d'un bloc : un camion retiré sur un téléphone resté
       hors ligne revenait quand ce téléphone se reconnectait, si un autre
       appareil avait modifié la liste entre-temps. Chaque véhicule est
       maintenant une entrée, par son identifiant, et la liste garde son
       ordre, sans limite de nombre. */
    "flotte-vehicules": "rangee",
    /* Les rapports de MMS rangés (rapports-mms.js, 31 décembre 2026), une
       entrée par rapport : deux appareils en rangent sans s'écraser. */
    "mms-rapports": "objet",
    /* L'historique des modifications (24 décembre 2026), une entrée par
       modification : deux appareils en notent sans s'écraser. Celui du parc
       voyage avec le parc. */
    "historique-modifs": "objet",
    "parc-historique": "objet",
  };
  /* Ce que la fiche du salarié écrit dans sa fiche (fiches-recues.js,
     CHAMPS_FICHE), plus ses trois marques. Ces cases suivent la fiche reçue
     la plus récente ; les autres, celles de T.E.C, la version la plus
     récente. */
  var CHAMPS_FICHE = ["recue", "maj", "validee", "relue",
    "roulant", "adresse", "tel", "nir", "ue", "permisOrigine", "permisPays", "arrivee", "inter", "titreFin", "identiteFin",
    "permisNum", "permisCat", "permisFin", "suspendu", "visiteTravail", "visitePermisFin", "fco",
    "carteQualif", "code95", "carteCond", "livret", "aCarte", "profil",
    "sexe", "nais", "naisLieu", "nat", "courriel", "sansNir", "titreType", "titreNum", "permisEchange",
    "points", "retraitLe", "retraitFin", "retraitMotif", "fimo", "carteNum", "rgpdLu",
    "materniteDebut", "materniteFin"];
  var GARDE_RETRAITS = 180 * 24 * 3600 * 1000;   /* une marque de retrait vit six mois */

  function estObjet(v) { return !!v && typeof v === "object" && !Array.isArray(v); }
  function copie(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  /* Une écriture stable, clés triées : deux versions égales s'écrivent pareil. */
  function canon(v) {
    if (Array.isArray(v)) return "[" + v.map(canon).join(",") + "]";
    if (estObjet(v)) return "{" + Object.keys(v).sort().map(function (c) {
      return JSON.stringify(c) + ":" + canon(v[c]);
    }).join(",") + "}";
    return JSON.stringify(v === undefined ? null : v);
  }
  function analyser(s) {
    if (s === null || s === undefined) return null;
    try { return JSON.parse(s); } catch (e) { return undefined; }
  }
  /* Les entrées d'une donnée : { ordre, m }. null si la donnée n'a pas la
     forme attendue : elle repart alors par l'ancien chemin, en bloc. */
  function entreesDe(k, val) {
    var g = FUSION[k], o = { ordre: [], m: {} };
    if (val === undefined) return null;
    if (val === null) return o;
    if (g === "liste" || g === "rangee") {
      if (!Array.isArray(val)) return null;
      for (var i = 0; i < val.length; i++) {
        var e = val[i];
        if (!estObjet(e) || e.id === undefined || e.id === null) return null;
        var id = String(e.id);
        if (!(id in o.m)) { o.ordre.push(id); o.m[id] = e; }
      }
      return o;
    }
    if (!estObjet(val)) return null;
    if (g === "registre") return entreesRegistre(val, o);
    Object.keys(val).forEach(function (id) { o.ordre.push(id); o.m[id] = val[id]; });
    return o;
  }
  /* Le registre : « s:<id> » par salarié, « a:<id> » par personne accueillie,
     « c:<rubrique> » pour le reste. Une ligne sans identifiant prend celui
     que donnent son nom, ses prénoms, son entrée et sa naissance : le même
     sur tous les appareils. */
  var LIGNES_REGISTRE = { salaries: "s:", accueillis: "a:" };
  function identiteLigne(x) {
    var id = estObjet(x) ? String(x.id == null ? "" : x.id).trim() : "";
    if (id) return id;
    return "~" + empreinte(estObjet(x) ? [x.nom, x.pre, x.ent, x.nais].map(function (v) { return String(v == null ? "" : v).trim().toLowerCase(); }).join("|") : canon(x));
  }
  function entreesRegistre(val, o) {
    Object.keys(val).forEach(function (f) {
      var pre = LIGNES_REGISTRE[f];
      if (pre && Array.isArray(val[f])) {
        o.ordre.push("c:" + f + ":liste"); o.m["c:" + f + ":liste"] = 1;
        val[f].forEach(function (x) {
          var id = pre + identiteLigne(x), n = 2;
          while (id in o.m) id = pre + identiteLigne(x) + "#" + (n++);
          o.ordre.push(id); o.m[id] = x;
        });
      } else { o.ordre.push("c:" + f); o.m["c:" + f] = val[f]; }
    });
    return o;
  }
  function registreDe(ids, m) {
    var r = {};
    ids.forEach(function (id) {
      if (id.indexOf("c:") === 0) {
        var f = id.slice(2);
        if (/:liste$/.test(f)) { f = f.replace(/:liste$/, ""); if (!Array.isArray(r[f])) r[f] = []; }
        else r[f] = m[id];
      }
    });
    ids.forEach(function (id) {
      var f = null;
      Object.keys(LIGNES_REGISTRE).forEach(function (k) { if (id.indexOf(LIGNES_REGISTRE[k]) === 0) f = k; });
      if (!f) return;
      if (!Array.isArray(r[f])) r[f] = [];
      r[f].push(m[id]);
    });
    return r;
  }
  function canonDonnee(k, val) {
    var E = entreesDe(k, val);
    if (!E) return canon(val);
    var r = {};
    E.ordre.forEach(function (id) { r[id] = E.m[id]; });
    return canon(r);
  }
  function metaVide() { return { e: {}, x: {}, f: {} }; }
  function lireMeta(k) {
    var M = lireJ(CLE_ENTREES, {})[k];
    if (!estObjet(M)) return metaVide();
    return { e: estObjet(M.e) ? M.e : {}, x: estObjet(M.x) ? M.x : {}, f: estObjet(M.f) ? M.f : {} };
  }
  /* LES VERSIONS DÉJÀ VUES, PAR ENTRÉE (gardées ici seulement). Un appareil
     resté sur l'ancien partage renvoie la donnée entière avec une heure
     neuve, sans heure par entrée : on ne sait pas ce qu'il a changé. Une
     entrée qu'il renvoie telle qu'on l'a déjà vue passer est une version
     ancienne, pas une modification : elle ne l'emporte pas. Seule une
     version jamais vue compte pour une modification faite sur cet appareil. */
  var CLE_VUES = "synchro-vues";
  function empreinte(v) {
    var s = canon(v), h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return ("0000000" + h.toString(16)).slice(-8);
  }
  function lireVues(k) { var V = lireJ(CLE_VUES, {}); return estObjet(V) && estObjet(V[k]) ? V[k] : {}; }
  function noterVues(k, id, valeurs, V) {
    var L = Array.isArray(V[id]) ? V[id] : [];
    valeurs.forEach(function (v) {
      if (v === undefined) return;
      var h = empreinte(v), i = L.indexOf(h);
      if (i >= 0) L.splice(i, 1);
      L.push(h);
    });
    V[id] = L.slice(-12);
  }
  function ecrireVues(k, V) {
    var T = lireJ(CLE_VUES, {});
    if (!estObjet(T)) T = {};
    T[k] = V;
    ecrireJ(CLE_VUES, T);
  }
  function ecrireMeta(k, M) {
    var T = lireJ(CLE_ENTREES, {});
    if (!estObjet(T)) T = {};
    T[k] = M;
    ecrireJ(CLE_ENTREES, T);
  }

  /* Deux fiches reçues : la plus récente d'abord par sa date, puis la fiche
     d'origine avant une fiche rétablie, puis l'identifiant (il commence par
     l'heure du dépôt). */
  function compRecue(a, b) {
    var la = String((a && a.le) || ""), lb = String((b && b.le) || "");
    if (la !== lb) return la > lb ? 1 : -1;
    var ra = a && a.reparee ? 0 : 1, rb = b && b.reparee ? 0 : 1;
    if (ra !== rb) return ra - rb;
    var ia = String((a && a.id) || ""), ib = String((b && b.id) || "");
    return ia === ib ? 0 : (ia > ib ? 1 : -1);
  }

  /* À chaque écriture d'ici : l'heure des entrées changées, la marque des
     entrées retirées, et celle des fiches reçues qui disparaissent d'une
     entrée sans être remplacées par une plus récente (suppression de la
     fiche, remise à zéro). La disparition de toute la donnée n'est pas un
     retrait : rien n'est marqué. */
  function noterEntrees(k, avant, apres) {
    if (apres === null) return;
    var N = entreesDe(k, analyser(apres));
    if (!N) return;
    var A = entreesDe(k, analyser(avant)) || { ordre: [], m: {} };
    var M = lireMeta(k), h = Date.now(), V = lireVues(k);
    N.ordre.forEach(function (id) {
      if (!(id in A.m) || canon(A.m[id]) !== canon(N.m[id])) { M.e[id] = h; delete M.x[id]; noterVues(k, id, [A.m[id], N.m[id]], V); }
    });
    ecrireVues(k, V);
    A.ordre.forEach(function (id) {
      if (!(id in N.m)) { M.x[id] = h; delete M.e[id]; }
    });
    if (FUSION[k] === "fiches") A.ordre.forEach(function (id) {
      var r = estObjet(A.m[id]) && A.m[id].recue;
      if (!estObjet(r) || !r.id) return;
      var n = estObjet(N.m[id]) && N.m[id].recue;
      if (estObjet(n) && (n.id === r.id || compRecue(n, r) > 0)) return;
      if (!(id in N.m)) return;   /* l'entrée entière est retirée : sa marque suffit */
      M.f[id] = estObjet(M.f[id]) ? M.f[id] : {};
      M.f[id][r.id] = h;
    });
    ecrireMeta(k, M);
  }

  /* Le choix pour une entrée de fiche. W : les fiches retirées de l'entrée. */
  function rangFiche(c, W) {
    var r = estObjet(c.v) && c.v.recue;
    if (!estObjet(r) || !r.id) return { n: 1 };
    if (W[r.id]) return { n: 0 };
    return { n: 2, r: r };
  }
  function plusRecent(a, b) {
    if (a.t !== b.t) return a.t - b.t;
    var ca = canon(a.v), cb = canon(b.v);
    return ca === cb ? 0 : (ca > cb ? 1 : -1);
  }
  function vide(v) { return v === undefined || v === null || v === ""; }
  function choisirFiche(k, cands, W) {
    var F = cands.slice().sort(function (a, b) {
      var ra = rangFiche(a, W), rb = rangFiche(b, W);
      if (ra.n !== rb.n) return rb.n - ra.n;
      if (ra.n === 2) { var c = compRecue(rb.r, ra.r); if (c) return c; }
      return plusRecent(b, a);
    })[0];
    var R = cands.slice().sort(function (a, b) { return plusRecent(b, a); })[0];
    if (!estObjet(F.v) || !estObjet(R.v)) return copie(R.v);
    var res = copie(F.v);
    var champFiche = function (c) { return k !== "flotte-conducteurs" || CHAMPS_FICHE.indexOf(c) >= 0; };
    if (R !== F && k === "flotte-conducteurs") {
      Object.keys(res).forEach(function (c) { if (!champFiche(c) && !(c in R.v)) delete res[c]; });
      Object.keys(R.v).forEach(function (c) { if (!champFiche(c)) res[c] = copie(R.v[c]); });
    }
    if (estObjet(res.recue)) cands.forEach(function (c) {
      if (!estObjet(c.v)) return;
      /* La validation de la même fiche n'est pas perdue. */
      var va = c.v.validee;
      if (estObjet(va) && va.id === res.recue.id && !(estObjet(res.validee) && res.validee.id === res.recue.id)) {
        res.validee = copie(va);
        if (estObjet(res.maj) && res.maj.id === res.recue.id) delete res.maj;
      }
      /* Une version écrite par un appareil resté sur l'ancien partage n'a
         pas d'heure par entrée : pour la même fiche, ses réponses complètent
         les cases vides, sans rien remplacer. */
      if (c !== F && (c.ancien || F.ancien) && estObjet(c.v.recue) && c.v.recue.id === res.recue.id) {
        Object.keys(c.v).forEach(function (ch) {
          if (champFiche(ch) && vide(res[ch]) && !vide(c.v[ch])) res[ch] = copie(c.v[ch]);
        });
      }
      /* UNE FICHE RÉTABLIE (4 décembre 2026, au soir). Deux appareils peuvent
         rétablir la même fiche : l'un a relu les réponses, l'autre non (sa
         lecture a échoué). La version la plus récente ne doit pas effacer ce
         que l'autre a lu : pour la même fiche rétablie, les réponses de l'une
         complètent les cases vides de l'autre, et la relecture qui a lu
         quelque chose l'emporte sur celle qui n'a rien lu. */
      var rr = res.recue, cr = c.v.recue;
      if (c !== F && rr.reparee && estObjet(cr) && cr.reparee && (cr.id === rr.id || String(cr.le) === String(rr.le))) {
        Object.keys(c.v).forEach(function (ch) {
          if (["recue", "maj", "validee", "relue"].indexOf(ch) >= 0) return;
          if (champFiche(ch) && vide(res[ch]) && !vide(c.v[ch])) res[ch] = copie(c.v[ch]);
        });
        var lusDe = function (r) { return estObjet(r) && !r.aRelire && Array.isArray(r.lus) ? r.lus.length : 0; };
        if (lusDe(c.v.relue) > lusDe(res.relue)) res.relue = copie(c.v.relue);
      }
    });
    return res;
  }

  /* La fusion d'une donnée. L, S : entrées d'ici et du serveur ; mL, mS :
     leurs heures et marques ; tL, tS : l'heure de la donnée entière, qui
     sert aux entrées dont l'heure n'est pas connue. */
  function fusionner(k, L, mL, tL, S, mS, tS, ancienS, V) {
    var g = FUSION[k], h = Date.now();
    V = V || {};
    var X = {}, Fm = {}, e = {};
    [mL.x, mS.x].forEach(function (x) {
      Object.keys(x).forEach(function (id) { if (x[id] > h - GARDE_RETRAITS) X[id] = Math.max(X[id] || 0, x[id]); });
    });
    [mL.f, mS.f].forEach(function (f) {
      Object.keys(f).forEach(function (id) {
        if (!estObjet(f[id])) return;
        Object.keys(f[id]).forEach(function (fid) {
          if (!(f[id][fid] > h - GARDE_RETRAITS)) return;
          Fm[id] = Fm[id] || {};
          Fm[id][fid] = Math.max(Fm[id][fid] || 0, f[id][fid]);
        });
      });
    });
    var ids = L.ordre.concat(S.ordre.filter(function (id) { return !(id in L.m); }));
    var m = {}, gardes = [];
    ids.forEach(function (id) {
      var C = [];
      if (id in L.m) C.push({ v: L.m[id], t: typeof mL.e[id] === "number" ? mL.e[id] : tL });
      if (id in S.m) {
        var tSi = typeof mS.e[id] === "number" ? mS.e[id] : tS;
        /* Écrite par l'ancien partage, et déjà vue ici : une version ancienne. */
        if (ancienS && id in L.m && Array.isArray(V[id]) && canon(S.m[id]) !== canon(L.m[id]) &&
            V[id].indexOf(empreinte(S.m[id])) >= 0) tSi = -1;
        C.push({ v: S.m[id], t: tSi, ancien: ancienS });
      }
      var t = Math.max.apply(null, C.map(function (c) { return c.t; }));
      if (X[id] && X[id] >= t) return;
      delete X[id];
      var v;
      if (C.length === 1) v = C[0].v;
      else if (g === "fiches") v = choisirFiche(k, C, Fm[id] || {});
      else v = C.slice().sort(function (a, b) { return plusRecent(b, a); })[0].v;
      m[id] = v; e[id] = t; gardes.push(id);
    });
    var val;
    if (g === "liste") {
      var memeQueIci = gardes.length === L.ordre.length && L.ordre.every(function (id) {
        return id in m && canon(m[id]) === canon(L.m[id]);
      });
      if (memeQueIci) val = L.ordre.map(function (id) { return m[id]; });
      else {
        val = gardes.map(function (id) { return m[id]; }).sort(function (a, b) {
          var x = String(a.le || "") + "|" + String(a.fait || "") + "|" + String(a.id);
          var y = String(b.le || "") + "|" + String(b.fait || "") + "|" + String(b.id);
          return x < y ? 1 : (x > y ? -1 : 0);
        }).slice(0, k === "flotte-vehicules-retires" ? 300 : 30);
        var reste = {};
        val.forEach(function (x) { reste[String(x.id)] = 1; });
        Object.keys(e).forEach(function (id) { if (!reste[id]) delete e[id]; });
      }
    } else if (g === "rangee") {
      val = gardes.map(function (id) { return m[id]; });
    } else if (g === "registre") {
      val = registreDe(gardes, m);
    } else {
      val = {};
      gardes.forEach(function (id) { val[id] = m[id]; });
    }
    return { v: val, meta: { e: e, x: X, f: Fm } };
  }

  /* QUAND ON APPLIQUE CE QUI VIENT D'AILLEURS, ON NE LE RENVOIE PAS. */
  var applique = false;
  var minuterie = null;

  /* Le nombre de modifications faites ici : un partage qui en voit arriver
     pendant qu'il tourne en relance un aussitôt après lui (10 décembre 2026). */
  var generation = 0;
  function noterSale(k, avant, apres) {
    if (applique || !partageable(k) || ls !== this) return;
    try { noterHistorique(k, avant, apres); } catch (e) {}
    generation++;
    if (FUSION[k]) { try { noterEntrees(k, avant, apres); } catch (e) {} }
    var t = lireJ(CLE_T, {});
    /* UNE VALEUR PAR DÉFAUT NE RECOUVRE PAS LA VRAIE (17 décembre 2026).
       Sur un appareil qui n'a encore jamais reçu l'état commun (nouvel
       appareil, navigateur vidé), des pages écrivent au chargement des
       valeurs par défaut là où rien n'existe, avant que le premier partage
       soit revenu : profil.js écrit ainsi une fiche d'entreprise vide. Avec
       l'heure du jour, cette valeur vide l'emportait sur la vraie, partout.
       Mesuré en local sur la version multi-clients. Une création faite avant
       le premier partage garde donc l'heure de départ, très basse : la
       version du serveur l'emporte, et si le serveur n'a rien, celle d'ici
       part. */
    if (avant === null && !recuUneFois()) delete t[k];
    else t[k] = Date.now();
    ecrireJ(CLE_T, t);
    var s = lireJ(CLE_SALES, {});
    s[k] = 1;
    ecrireJ(CLE_SALES, s);
    if (minuterie) window.clearTimeout(minuterie);
    minuterie = window.setTimeout(function () { synchroniser(false); }, 3000);
  }
  /* L'HISTORIQUE DES MODIFICATIONS (24 décembre 2026).

     Demande : depuis le journal des accès, toucher une ligne et voir ce qui a
     été changé. Le serveur ne lit rien, il ne peut donc pas le dire : c'est
     l'appareil qui note, au moment où il écrit, chaque modification faite ici
     (pas celles qui arrivent des autres appareils) : qui, quand, sur quelle
     page, quelle donnée, quelle fiche, chaque case avec sa valeur d'avant et
     celle d'après. Les notes voyagent chiffrées comme le reste, sous
     « historique-modifs » (« parc-historique » pour le parc), une entrée par
     modification. Elles s'effacent après six mois, comme le journal.

     Les frappes d'une même case se regroupent : tant que la même personne
     modifie la même fiche dans les deux minutes, c'est une seule note, avec la
     valeur d'avant la première frappe et celle d'après la dernière.

     Ne sont pas notés : les brouillons, les volets ouverts, les réglages
     d'affichage, les marques techniques du rangement des fiches, et jamais le
     code du lien des salariés ni la clé privée des fiches. */
  var HISTO_CLE = "historique-modifs", HISTO_PARC = "parc-historique";
  var HISTO_GARDE = 183 * 24 * 3600 * 1000, HISTO_MAX = 4000, HISTO_GROUPE = 120000;
  var HISTO_SAUF = /(-dit|-brouillon|-volets|-vue|-saisie|-demande|-ordre|-recharge)$|^corbeille-|^parc-nettoyage|^historique-|^parc-historique$|^fiches-(code|cle-privee|reportees|rangees|rattachees|urgences|a-verifier)$/;
  var histoAttente = {}, histoOuvertes = {}, histoMinuterie = null;
  function histoResume(v) {
    if (v === null || v === undefined || v === "") return "";
    if (typeof v === "string") return v.length > 160 ? v.slice(0, 160) + "..." : v;
    if (typeof v !== "object") return String(v);
    if (Array.isArray(v)) {
      if (v.every(function (x) { return x === null || typeof x !== "object"; })) return histoResume(v.join(", "));
      return "(" + v.length + " éléments)";
    }
    var s = Object.keys(v).filter(function (c) { return v[c] !== null && typeof v[c] !== "object" && v[c] !== ""; })
      .map(function (c) { return c + " : " + v[c]; }).join(" ; ");
    return histoResume(s || "(modifié)");
  }
  function histoCases(a, b) {
    var A = estObjet(a) ? a : {}, B = estObjet(b) ? b : {}, out = [];
    if (!estObjet(a) && !estObjet(b)) {
      if (canon(a) !== canon(b)) out.push({ f: "", a: histoResume(a), b: histoResume(b) });
      return out;
    }
    var vus = {};
    Object.keys(A).concat(Object.keys(B)).forEach(function (c) {
      if (vus[c]) return; vus[c] = 1;
      if (canon(A[c]) === canon(B[c])) return;
      var ra = histoResume(A[c]), rb = histoResume(B[c]);
      if (ra === rb && ra !== "(modifié)") return;
      out.push({ f: c, a: ra, b: rb });
    });
    return out.slice(0, 40);
  }
  function histoSlug(s) {
    return String(s == null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  }
  function histoNomDe(k, id, v) {
    if (estObjet(v)) {
      if (v.nom || v.pre) return (String(v.nom || "").trim() + " " + String(v.pre || v.prenom || "").trim()).trim();
      if (v.immat) return String(v.immat);
    }
    if (k === "flotte-conducteurs") {
      var reg = lireJ("registre-personnel", {}) || {};
      var s = (reg.salaries || []).filter(function (x) { return histoSlug((x.nom || "") + " " + (x.pre || "")) === id; })[0];
      if (s) return (String(s.nom || "").trim() + " " + String(s.pre || "").trim()).trim();
    }
    return "";
  }
  function histoQui() {
    if (role() === "parc") return "?";
    var q = ""; try { q = ls.getItem("journal-qui") || ""; } catch (e) {}
    return q === "tec" || q === "lea" ? q : "?";
  }
  function histoPage() { return (window.location.pathname.split("/").pop() || "index.html").replace(/\.html$/, "") || "index"; }
  function noterHistorique(k, avant, apres) {
    k = String(k);
    if (HISTO_SAUF.test(k) || !recuUneFois()) return;
    var A = analyser(avant), B = analyser(apres);
    if (A === undefined) A = avant; if (B === undefined) B = apres;
    var notes = [];
    var EA = FUSION[k] ? entreesDe(k, A) : null, EB = FUSION[k] ? entreesDe(k, B) : null;
    if (EA && EB) {
      EA.ordre.concat(EB.ordre.filter(function (id) { return !(id in EA.m); })).forEach(function (id) {
        var a = EA.m[id], b = EB.m[id];
        if (canon(a) === canon(b)) return;
        /* L'ordre des lignes du registre n'est pas une modification à montrer. */
        if (k === "registre-personnel" && /^c:.*:liste$/.test(id)) return;
        var c = histoCases(a, b);
        if (!c.length) return;
        notes.push({ e: id, lib: histoNomDe(k, id, b !== undefined ? b : a), sorte: a === undefined ? "ajout" : (b === undefined ? "retrait" : "modif"), c: c });
      });
    } else {
      var c0 = histoCases(A, B);
      if (c0.length) notes.push({ e: "", lib: "", sorte: A === null ? "ajout" : (B === null ? "retrait" : "modif"), c: c0 });
    }
    if (!notes.length) return;
    var q = histoQui(), p = histoPage(), h = Date.now();
    var cible = cleDuParc(k) && k !== "flotte-conducteurs" ? HISTO_PARC : HISTO_CLE;
    notes.forEach(function (n) {
      var g = cible + "|" + k + "|" + n.e + "|" + q + "|" + p, o = histoOuvertes[g];
      if (o && h - o.fin < HISTO_GROUPE) {
        n.c.forEach(function (x) {
          var y = o.c.filter(function (z) { return z.f === x.f; })[0];
          if (y) y.b = x.b; else o.c.push(x);
        });
        o.c = o.c.filter(function (z) { return z.a !== z.b; });
        o.fin = h; if (n.lib) o.lib = n.lib;
      } else {
        o = { id: h.toString(36) + "-" + Math.random().toString(36).slice(2, 8), t: h, fin: h, q: q, p: p, k: k, e: n.e, lib: n.lib, sorte: n.sorte, c: n.c };
        histoOuvertes[g] = o;
      }
      histoAttente[o.id] = { cible: cible, o: o };
    });
    if (histoMinuterie) window.clearTimeout(histoMinuterie);
    histoMinuterie = window.setTimeout(histoEcrire, 1500);
  }
  function histoEcrire() {
    histoMinuterie = null;
    var ids = Object.keys(histoAttente); if (!ids.length) return;
    var parCible = {};
    ids.forEach(function (id) { var x = histoAttente[id]; (parCible[x.cible] = parCible[x.cible] || {})[id] = x.o; });
    histoAttente = {};
    var limite = Date.now() - HISTO_GARDE;
    Object.keys(parCible).forEach(function (cible) {
      var H = lireJ(cible, {}) || {};
      if (!estObjet(H)) H = {};
      Object.keys(parCible[cible]).forEach(function (id) {
        var o = parCible[cible][id];
        if (!o.c.length) delete H[id];
        else H[id] = { t: o.t, fin: o.fin, q: o.q, p: o.p, k: o.k, e: o.e, lib: o.lib, sorte: o.sorte, c: o.c };
      });
      Object.keys(H).forEach(function (id) { if (!(H[id] && H[id].fin > limite)) delete H[id]; });
      var L = Object.keys(H).sort(function (a, b) { return (H[b].fin || 0) - (H[a].fin || 0); });
      L.slice(HISTO_MAX).forEach(function (id) { delete H[id]; });
      try { ls.setItem(cible, JSON.stringify(H)); } catch (e) {}
    });
  }
  window.addEventListener("pagehide", function () { try { histoEcrire(); } catch (e) {} });
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") { try { histoEcrire(); } catch (e) {} } });

  try {
    /* Une écriture qui ne change rien ne part pas : certaines pages réécrivent
       la même fiche à chaque ouverture. */
    Storage.prototype.setItem = function (k, v) {
      var avant = this.getItem(k);
      setOrig.call(this, k, v);
      if (avant !== String(v)) noterSale.call(this, k, avant, String(v));
    };
    Storage.prototype.removeItem = function (k) {
      var avant = this.getItem(k);
      removeOrig.call(this, k);
      if (avant !== null) noterSale.call(this, k, avant, null);
    };
  } catch (e) {}

  /* LE CHIFFREMENT, AVEC LA CLÉ DU DOSSIER. */
  function deBase64(s) {
    var b = window.atob(s), t = new Uint8Array(b.length);
    for (var i = 0; i < b.length; i++) t[i] = b.charCodeAt(i);
    return t;
  }
  function hex(buf) {
    return Array.prototype.map.call(new Uint8Array(buf), function (x) {
      return ("0" + x.toString(16)).slice(-2);
    }).join("");
  }
  /* DEUX ESPACES. Le commun, pour tout sauf le parc, chiffré avec la clé du
     dossier ; celui du parc, chiffré avec la clé du parc. */
  function concat(a, b) {
    var t = new Uint8Array(a.length + b.length); t.set(a); t.set(b, a.length); return t;
  }
  function espace(nom, chemin, brut, etiquette, garde, gardeDoc, cleDocs) {
    var e = { nom: nom, chemin: chemin, garde: garde, gardeDoc: gardeDoc, cleDocs: cleDocs, taille: 0, poids: 0 };
    return Promise.all([
      window.crypto.subtle.importKey("raw", brut, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]),
      window.crypto.subtle.digest("SHA-256", concat(new TextEncoder().encode(etiquette), brut)),
    ]).then(function (r) { e.cle = r[0]; e.jeton = hex(r[1]); return e; });
  }
  /* La clé du parc se tire de celle du dossier : la même partout. */
  function cleParcDepuis(brut) {
    return window.crypto.subtle.importKey("raw", brut, { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
      .then(function (k) {
        return window.crypto.subtle.sign("HMAC", k, new TextEncoder().encode("partage-parc"));
      }).then(function (m) { return new Uint8Array(m); });
  }
  var ESPACES = null;
  function preparer() {
    if (ESPACES) return Promise.resolve(ESPACES.length > 0);
    var parc = role() === "parc";
    /* La clé ne vit que dans la séance (4 décembre 2026), jamais dans
       localStorage : voir entrer.js. */
    var b64 = null;
    try { b64 = window.sessionStorage.getItem(parc ? CLE_CLE_PARC : CLE_CLE); } catch (e) {}
    if (!b64) { ESPACES = []; return Promise.resolve(false); }
    var brut;
    try { brut = deBase64(b64); } catch (e) { ESPACES = []; return Promise.resolve(false); }
    var tout = function (k) { return !cleDuParc(k); };
    var toutDoc = function (d) { return !docDuParc(d); };
    var p = parc
      ? espace("parc", "parc/", brut, "synchro-parc|", cleDuParc, docDuParc, "synchro-docs-parc").then(function (e) { return [e]; })
      : cleParcDepuis(brut).then(function (bp) {
          return Promise.all([
            espace("commun", "", brut, "synchro-tec|", tout, toutDoc, "synchro-docs"),
            espace("parc", "parc/", bp, "synchro-parc|", cleDuParc, docDuParc, "synchro-docs-parc"),
          ]);
        });
    return p.then(function (L) { ESPACES = L; return true; })
      .catch(function () { ESPACES = []; return false; });
  }
  function chiffrer(E, octets) {
    var iv = window.crypto.getRandomValues(new Uint8Array(12));
    return window.crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, E.cle, octets).then(function (c) {
      var out = new Uint8Array(12 + c.byteLength);
      out.set(iv); out.set(new Uint8Array(c), 12);
      return out;
    });
  }
  function dechiffrer(E, buf) {
    var t = new Uint8Array(buf);
    return window.crypto.subtle.decrypt({ name: "AES-GCM", iv: t.slice(0, 12) }, E.cle, t.slice(12));
  }

  /* LES ÉCHANGES AVEC LE WORKER. */
  function appel(E, methode, chemin, corps) {
    var o = { method: methode, headers: { "x-synchro-jeton": E.jeton }, cache: "no-store" };
    if (corps) { o.body = corps; o.headers["content-type"] = "application/octet-stream"; }
    return window.fetch("/synchro/" + E.chemin + chemin, o).then(function (r) {
      if (r.status === 404 && methode === "GET") return null;
      if (!r.ok) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          var e = new Error(j.message || ("Réponse " + r.status));
          e.statut = r.status; e.code = j.erreur || "";
          throw e;
        });
      }
      return methode === "GET" ? r.arrayBuffer() : null;
    });
  }

  function lireEtat(E) {
    return appel(E, "GET", "etat").then(function (buf) {
      if (!buf) return { v: 1, cles: {}, docs: {} };
      E.taille = buf.byteLength;
      return dechiffrer(E, buf).then(function (c) {
        var e = JSON.parse(new TextDecoder().decode(c));
        e.cles = e.cles || {}; e.docs = e.docs || {};
        return e;
      });
    });
  }
  function ecrireEtat(E, etat) {
    return chiffrer(E, new TextEncoder().encode(JSON.stringify(etat))).then(function (b) {
      E.taille = b.length;
      return appel(E, "PUT", "etat", b);
    });
  }

  /* L'HEURE D'UNE DONNÉE D'ICI. Une donnée jamais partagée prend une heure de
     départ très basse : 2 sur le téléphone de T.E.C, 1 sur celui du cabinet.
     Toute modification réelle porte l'heure du jour et l'emporte donc. */
  function heureLocale(k, t) {
    if (t[k]) return t[k];
    var qui = "";
    try { qui = ls.getItem("journal-qui") || ""; } catch (e) {}
    return qui === "lea" ? 1 : (qui === "parc" ? 0.5 : 2);
  }

  function fusionnerCles(E, etat) {
    var t = lireJ(CLE_T, {});
    var sales = lireJ(CLE_SALES, {});
    var change = false, venus = [];
    var locales = {};
    for (var i = 0; i < ls.length; i++) {
      var k = ls.key(i);
      if (partageable(k) && E.garde(k)) locales[k] = 1;
    }
    Object.keys(sales).forEach(function (k) { if (partageable(k) && E.garde(k)) locales[k] = 1; });
    /* Les données fusionnées entrée par entrée ne passent pas par le chemin
       en bloc, si les deux versions ont la forme attendue. */
    var parEntree = {};
    Object.keys(FUSION).forEach(function (k) {
      var s = etat.cles[k];
      if (entreesDe(k, analyser(ls.getItem(k))) && entreesDe(k, s ? analyser(s.v) : null)) parEntree[k] = 1;
    });
    /* Ce qui part d'ici. */
    Object.keys(locales).forEach(function (k) {
      if (parEntree[k]) return;
      var hl = heureLocale(k, t);
      var s = etat.cles[k];
      var v = ls.getItem(k);
      if (!s || hl > s.t) {
        if (!s || s.v !== v) { etat.cles[k] = { v: v, t: hl }; change = true; }
        else s.t = hl;
      }
    });
    /* Ce qui vient d'ailleurs. Le réglage des fiches conducteur passe en
       premier : il décide de ce que l'espace du parc porte. */
    applique = true;
    try {
      Object.keys(etat.cles).sort(function (a, b) {
        return (a === "parc-conducteurs-visibles" ? -1 : 0) - (b === "parc-conducteurs-visibles" ? -1 : 0);
      }).forEach(function (k) {
        if (!partageable(k) || !E.garde(k) || parEntree[k]) return;
        var s = etat.cles[k];
        var hl = locales[k] ? heureLocale(k, t) : 0;
        if (s.t >= hl) {
          var v = ls.getItem(k);
          if (v !== s.v) {
            if (s.v === null || s.v === undefined) ls.removeItem(k);
            else ls.setItem(k, s.v);
            venus.push(k);
          }
          t[k] = s.t;
        }
      });
      /* Les données fusionnées entrée par entrée. */
      Object.keys(parEntree).forEach(function (k) {
        if (!partageable(k) || !E.garde(k)) return;
        var s = etat.cles[k], brut = ls.getItem(k);
        if (!s && brut === null) return;
        var L = entreesDe(k, analyser(brut)), S = entreesDe(k, s ? analyser(s.v) : null);
        var mL = lireMeta(k);
        var mS = s && estObjet(s.e) ? { e: s.e, x: estObjet(s.x) ? s.x : {}, f: estObjet(s.f) ? s.f : {} } : metaVide();
        var ancienS = !!s && !estObjet(s.e);
        var tS = s ? (Number(s.t) || 0) : 0;
        /* L'heure des entrées d'ici dont l'heure n'est pas connue (première
           fois sur cet appareil) : celle de la donnée si elle a changé ici
           sans être encore partie, sinon aucune, puisqu'elle a déjà été
           partagée telle quelle et que le serveur en sait au moins autant. */
        var tL = brut === null ? 0 : (sales[k] || !s ? heureLocale(k, t) : 0);
        var V = lireVues(k);
        var r = fusionner(k, L, mL, tL, S, mS, tS, ancienS, V);
        /* Les versions vues passer : celles d'ici, du serveur, et la fusionnée. */
        var Rf = entreesDe(k, r.v) || { m: {} };
        Object.keys(r.meta.e).forEach(function (id) {
          noterVues(k, id, [L.m[id], S.m[id], Rf.m[id]], V);
        });
        ecrireVues(k, V);
        var plein = r.v && (Array.isArray(r.v) ? r.v.length : Object.keys(r.v).length);
        var cv = canonDonnee(k, r.v);
        if (cv !== canonDonnee(k, analyser(brut)) && (brut !== null || plein)) {
          ls.setItem(k, JSON.stringify(r.v));
          venus.push(k);
        }
        var tf = Math.max(heureLocale(k, t), tS);
        /* Une version fusionnée qui part prend l'heure du jour : un appareil
           encore sur l'ancien partage la reprend alors en entier. */
        if (!s || cv !== canonDonnee(k, analyser(s.v))) tf = Math.max(tf, Date.now());
        if (!s || cv !== canonDonnee(k, analyser(s.v)) || canon(r.meta) !== canon(mS)) {
          if (plein || s) { etat.cles[k] = { v: JSON.stringify(r.v), t: tf, e: r.meta.e, x: r.meta.x, f: r.meta.f }; change = true; }
        }
        ecrireMeta(k, r.meta);
        t[k] = tf;
      });
      /* Fiches conducteur cachées : l'espace du parc n'en garde aucune copie,
         et l'appareil du chef de parc efface la sienne. La marque d'effacement
         porte l'heure 0 : elle ne l'emporte jamais sur une vraie donnée, si
         bien que les fiches reviennent dès que T.E.C les montre de nouveau. */
      if (E.nom === "parc" && !conducteursVisibles()) {
        var fc = etat.cles["flotte-conducteurs"];
        if (role() === "parc") {
          if (ls.getItem("flotte-conducteurs") !== null) { ls.removeItem("flotte-conducteurs"); venus.push("flotte-conducteurs"); }
        } else if (fc && fc.v !== null) {
          etat.cles["flotte-conducteurs"] = { v: null, t: 0 }; change = true;
        }
      }
    } finally { applique = false; }
    ecrireJ(CLE_T, t);
    return { change: change, venus: venus };
  }

  /* LES DOCUMENTS. Chacun a une empreinte faite de sa rubrique, de sa sorte,
     de son nom et de sa taille : la même pièce posée sur deux appareils par le
     dossier d'origine ne part donc qu'une fois. */
  var BASE = "jurisprudence-documents", MAGASIN = "documents";
  function base() {
    return new Promise(function (ok, non) {
      if (!window.indexedDB) { non(new Error("pas d'IndexedDB")); return; }
      var d = window.indexedDB.open(BASE, 1);
      d.onupgradeneeded = function () {
        var b = d.result;
        if (!b.objectStoreNames.contains(MAGASIN)) {
          var m = b.createObjectStore(MAGASIN, { keyPath: "id", autoIncrement: true });
          m.createIndex("rubrique", "rubrique", { unique: false });
          m.createIndex("rubrique_sorte", ["rubrique", "sorte"], { unique: false });
        }
      };
      d.onsuccess = function () { ok(d.result); };
      d.onerror = function () { non(d.error); };
    });
  }
  function req(r) {
    return new Promise(function (ok, non) { r.onsuccess = function () { ok(r.result); }; r.onerror = function () { non(r.error); }; });
  }
  function tousLesDocs() {
    return base().then(function (b) {
      return req(b.transaction(MAGASIN, "readonly").objectStore(MAGASIN).getAll());
    }).catch(function () { return null; });
  }
  function uidDe(d) {
    var s = [d.rubrique, d.sorte, d.nom, d.taille].join("|");
    return window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)).then(function (h) {
      return hex(h).slice(0, 32);
    });
  }
  function octetsDe(contenu) {
    if (contenu == null) return Promise.resolve({ octets: new Uint8Array(0), texte: false });
    if (typeof contenu === "string") return Promise.resolve({ octets: new TextEncoder().encode(contenu), texte: true });
    if (contenu.arrayBuffer) return contenu.arrayBuffer().then(function (a) { return { octets: new Uint8Array(a), texte: false }; });
    return new Promise(function (ok) {
      var f = new FileReader();
      f.onload = function () { ok({ octets: new Uint8Array(f.result), texte: false }); };
      f.readAsArrayBuffer(contenu);
    });
  }

  /* LES DOCUMENTS CHIFFRÉS SUR L'APPAREIL (4 décembre 2026).

     La base des documents garde leur contenu chiffré (voir base-documents.js,
     « le contenu chiffré sur l'appareil »). Le partage lit donc le contenu EN
     CLAIR avant de le chiffrer de nouveau, comme avant, pour le serveur ; et ce
     qu'il reçoit s'écrit chiffré, à la manière de la base.

     Sur les pages qui chargent base-documents.js, ce sont ses propres
     fonctions qui servent (Documents.auRepos). Les autres pages (le tableau du
     parc, par exemple) n'ont pas la base : la copie ci-dessous fait le même
     travail, au même format, avec la même clé. Elle doit rester identique à
     celle de base-documents.js : même information, même sel, même découpage
     « vecteur de douze octets, puis chiffré ». L'empreinte d'un document
     (rubrique, sorte, nom, taille du contenu en clair) ne change pas. */
  var REPOS_INFO = "documents-au-repos";
  var REPOS_SEL = "jurisprudence-documents|au-repos|2026-12-04";
  var reposMemo = { b64: null, cle: null };
  function auRepos() { return (window.Documents && window.Documents.auRepos) || null; }
  function cleRepos() {
    var b64 = null;
    try { b64 = window.sessionStorage.getItem(role() === "parc" ? CLE_CLE_PARC : CLE_CLE); } catch (e) {}
    if (!b64) return Promise.resolve(null);
    if (reposMemo.b64 === b64 && reposMemo.cle) return reposMemo.cle;
    reposMemo.b64 = b64;
    reposMemo.cle = Promise.resolve().then(function () {
      return window.crypto.subtle.importKey("raw", deBase64(b64), { name: "HKDF" }, false, ["deriveKey"]);
    }).then(function (b) {
      var enc = new TextEncoder();
      return window.crypto.subtle.deriveKey(
        { name: "HKDF", hash: "SHA-256", salt: enc.encode(REPOS_SEL), info: enc.encode(REPOS_INFO) },
        b, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    }).catch(function () { reposMemo.b64 = null; reposMemo.cle = null; return null; });
    return reposMemo.cle;
  }
  function illisible(d) {
    var e = new Error("Le document « " + (d && d.nom) + " » est chiffré sur cet appareil avec une autre clé : il n'est pas partagé.");
    e.code = "illisible";
    return e;
  }
  /* Le contenu d'une ligne de la base, en clair, en octets. */
  function contenuClair(d) {
    if (!d.chiffre) return octetsDe(d.contenu);
    var R = auRepos();
    if (R) {
      return R.ouvrir(d).then(function (o) {
        if (!o || o.illisible) throw illisible(d);
        return octetsDe(o.contenu);
      });
    }
    return cleRepos().then(function (k) {
      if (!k || !d.contenu || typeof d.contenu.size !== "number") throw illisible(d);
      return octetsDe(d.contenu).then(function (o) {
        var t = o.octets;
        return window.crypto.subtle.decrypt({ name: "AES-GCM", iv: t.slice(0, 12) }, k, t.slice(12));
      }).then(function (c) {
        return { octets: new Uint8Array(c), texte: d.genre === "texte" };
      }, function () { throw illisible(d); });
    });
  }
  /* La ligne reçue, telle qu'elle s'écrit dans la base : contenu chiffré si
     la séance porte la clé. Un échec l'écrit en clair ; la base la chiffrera
     à la page suivante. */
  function ligneAuRepos(l) {
    var R = auRepos();
    var p = R ? R.sceller(l) : cleRepos().then(function (k) {
      if (!k) return l;
      return octetsDe(l.contenu).then(function (o) {
        var iv = window.crypto.getRandomValues(new Uint8Array(12));
        return window.crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, k, o.octets).then(function (c) {
          var tout = new Uint8Array(12 + c.byteLength);
          tout.set(iv); tout.set(new Uint8Array(c), 12);
          var n = {};
          Object.keys(l).forEach(function (x) { n[x] = l[x]; });
          n.contenu = new Blob([tout], { type: "application/octet-stream" });
          n.chiffre = 1;
          n.genre = o.texte ? "texte" : "blob";
          if (!o.texte) n.typeContenu = String((l.contenu && l.contenu.type) || "");
          return n;
        });
      });
    });
    return p.catch(function () { return l; });
  }

  function envoyerDoc(E, uid, d) {
    return contenuClair(d).then(function (o) {
      if (o.octets.length > TAILLE_MAX_DOC) {
        var e = new Error("Le document « " + d.nom + " » dépasse 24 Mo : il reste sur cet appareil.");
        e.code = "trop-gros"; throw e;
      }
      var meta = new TextEncoder().encode(JSON.stringify({ texte: o.texte }));
      var tout = new Uint8Array(4 + meta.length + o.octets.length);
      new DataView(tout.buffer).setUint32(0, meta.length);
      tout.set(meta, 4); tout.set(o.octets, 4 + meta.length);
      return chiffrer(E, tout);
    }).then(function (b) { return appel(E, "PUT", "doc/" + uid, b).then(function () { return b.length; }); });
  }
  function recevoirDoc(E, uid, info) {
    return appel(E, "GET", "doc/" + uid).then(function (buf) {
      if (!buf) return false;
      return dechiffrer(E, buf).then(function (c) {
        var t = new Uint8Array(c);
        var n = new DataView(t.buffer).getUint32(0);
        var meta = JSON.parse(new TextDecoder().decode(t.slice(4, 4 + n)));
        var corps = t.slice(4 + n);
        var contenu = meta.texte ? new TextDecoder().decode(corps) : new Blob([corps], { type: info.type || "" });
        return ligneAuRepos({
          rubrique: info.rubrique, sorte: info.sorte, nom: info.nom, type: info.type,
          taille: info.taille, date: info.date, note: info.note || "", contenu: contenu,
        }).then(function (ligne) {
          return base().then(function (b) {
            return req(b.transaction(MAGASIN, "readwrite").objectStore(MAGASIN).add(ligne));
          });
        }).then(function () { return true; });
      });
    });
  }
  function effacerLocal(id) {
    return base().then(function (b) {
      return req(b.transaction(MAGASIN, "readwrite").objectStore(MAGASIN).delete(id));
    }).catch(function () {});
  }

  var RETRAITS_DOUTEUX = [Date.parse("2026-12-04T11:00:00Z"), Date.parse("2026-12-05T02:00:00Z")];
  function reconcilierDocs(E, etat) {
    var connus = lireJ(E.cleDocs, {});
    var change = false, recus = 0;
    return tousLesDocs().then(function (locaux) {
      /* LA BASE ILLISIBLE N'EST PAS UNE BASE VIDE (4 décembre 2026). Quand
         la base des documents de l'appareil ne s'ouvre pas, on ne sait pas
         ce qu'elle contient : on ne touche à aucun document, ni ici ni sur
         le serveur. Avant, elle passait pour vide, et chaque document déjà
         partagé passait pour retiré ici, donc retiré pour tous. */
      if (!locaux) throw { baseIllisible: true };
      /* Une base qui s'ouvre vide alors que des documents ont déjà été
         partagés d'ici n'est pas une base vidée par l'utilisatrice : c'est
         une base perdue ou mal rouverte (le téléphone la ferme parfois quand
         l'application passe en arrière-plan). On n'en tire aucun retrait : elle
         est traitée comme celle d'un appareil neuf, qui reçoit tout. */
      if (!locaux.filter(E.gardeDoc).length) Object.keys(connus).forEach(function (u) { delete connus[u]; });
      return Promise.all(locaux.filter(E.gardeDoc).map(function (d) {
        return uidDe(d).then(function (u) { return { uid: u, d: d }; });
      }));
    }).then(function (L) {
      var ici = {};
      L.forEach(function (x) { ici[x.uid] = x.d; });
      var suite = Promise.resolve();
      /* Ce qui est ici. */
      Object.keys(ici).forEach(function (u) {
        var s = etat.docs[u], d = ici[u];
        /* Un document recréé après son retrait (même nom, même taille, donc
           même identifiant) est un nouveau document, pas l'ancien : relevé le
           26 novembre 2026, quand une photo reprend son nom après
           l'annulation d'une mise à jour. On compare les dates. */
        if (s && s.supprime && Date.parse(d.date || "") > (s.t || 0)) s = null;
        /* LES RETRAITS DU 4 DÉCEMBRE 2026. Ce jour-là, à partir de la mise à
           jour de 13 h, des documents ont été retirés pour tous sans que
           personne ne les supprime (pièces et fiches signées des salariés).
           Un appareil qui les garde encore ne les efface pas sur la foi de
           ces retraits : il les renvoie, et tous les retrouvent. */
        if (s && s.supprime && s.t >= RETRAITS_DOUTEUX[0] && s.t <= RETRAITS_DOUTEUX[1]) s = null;
        if (s && s.supprime) {
          /* Retiré ailleurs : on le retire ici aussi. */
          suite = suite.then(function () { delete connus[u]; return effacerLocal(d.id); });
        } else if (!s) {
          /* Nouveau ici (ou absent de l'espace commun) : il part. */
          suite = suite.then(function () {
            return envoyerDoc(E, u, d).then(function (n) {
              etat.docs[u] = { t: Date.now(), rubrique: d.rubrique, sorte: d.sorte, nom: d.nom,
                type: d.type, taille: d.taille, date: d.date, note: d.note || "", poids: n };
              connus[u] = 1; change = true;
            }, function (e) {
              /* Un document que cette séance ne sait pas déchiffrer reste ici
                 sans bloquer les autres. */
              if (e && e.code === "illisible") return;
              throw e;
            });
          });
        } else {
          connus[u] = 1;
        }
      });
      /* Ce qui est ailleurs. Plus de vingt documents qui manquent d'un coup
         ici, c'est la base de l'appareil qui a perdu des lignes, pas une
         suppression voulue : rien n'est retiré du serveur, ils reviennent. */
      var manquants = Object.keys(etat.docs).filter(function (u) { var s = etat.docs[u]; return !s.supprime && !ici[u] && connus[u]; });
      if (manquants.length > 20) manquants.forEach(function (u) { delete connus[u]; });
      Object.keys(etat.docs).forEach(function (u) {
        var s = etat.docs[u];
        /* Retiré pour tous : il n'est plus « connu » ici. S'il revient un
           jour de la corbeille, il sera reçu, pas retiré de nouveau
           (7 décembre 2026). */
        if (s.supprime) { delete connus[u]; return; }
        if (ici[u]) return;
        if (connus[u]) {
          /* Partagé, puis retiré ici : on le retire de l'espace commun. */
          suite = suite.then(function () {
            return appel(E, "DELETE", "doc/" + u).catch(function () {}).then(function () {
              /* Le nom et la rubrique restent avec la marque de retrait
                 (17 décembre 2026) : la restauration les y retrouve, même
                 pour un document ajouté et retiré dans l'heure, que les
                 copies horaires de l'état n'ont pas vu. */
              var avant = {};
              if (s) Object.keys(s).forEach(function (k) { if (k !== "t" && k !== "supprime" && k !== "avant") avant[k] = s[k]; });
              etat.docs[u] = { t: Date.now(), supprime: true, avant: avant.rubrique ? avant : undefined };
              delete connus[u]; change = true;
            });
          });
        } else {
          suite = suite.then(function () {
            return recevoirDoc(E, u, s).then(function (ok) { if (ok) { connus[u] = 1; recus++; } });
          });
        }
      });
      return suite;
    }).then(function () {
      ecrireJ(E.cleDocs, connus);
      return { change: change, recus: recus };
    }, function (e) {
      if (e && e.baseIllisible) return { change: false, recus: 0 };
      throw e;
    });
  }

  /* LES MESSAGES À L'ÉCRAN. */
  function bandeau(texte, genre) {
    var id = "synchro-bandeau";
    var b = document.getElementById(id);
    if (!texte) { if (b) b.remove(); return; }
    if (!document.body) return;
    if (!b) {
      b = document.createElement("div");
      b.id = id;
      b.setAttribute("role", "status");
      b.style.cssText = "position:fixed;left:12px;right:12px;top:12px;z-index:9999;" +
        "padding:12px 14px;border-radius:10px;font:15px/1.4 -apple-system,BlinkMacSystemFont," +
        "'Segoe UI',Roboto,Arial,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.18);" +
        "max-width:640px;margin:0 auto";
      var x = document.createElement("button");
      x.type = "button"; x.textContent = "Fermer";
      x.style.cssText = "float:right;margin-left:12px;border:0;background:transparent;" +
        "font:inherit;font-weight:600;color:inherit;text-decoration:underline";
      x.onclick = function () { b.remove(); };
      b.appendChild(x);
      var s = document.createElement("span"); s.className = "t"; b.appendChild(s);
      document.body.appendChild(b);
    }
    var rouge = genre === "erreur";
    b.style.background = rouge ? "#fde8eb" : "#fff6e0";
    b.style.color = rouge ? "#8c1023" : "#6b4a00";
    b.style.border = "1px solid " + (rouge ? "#f2b5bf" : "#f0d79a");
    b.querySelector(".t").textContent = texte;
  }

  function poidsDocs(etat) {
    var n = 0;
    Object.keys(etat.docs).forEach(function (u) { n += (etat.docs[u].poids || 0); });
    return n;
  }
  function surveillerPlace() {
    var total = 0;
    ESPACES.forEach(function (E) { total += (E.taille || 0) + (E.poids || 0); });
    var p = total / PLAFOND;
    if (p >= ALERTE) {
      bandeau("Espace de partage rempli à " + Math.round(p * 100) + " % (" +
        Math.round(total / 1e6) + " Mo sur 1 000). Prévenez le cabinet avant qu'il soit plein.", "alerte");
    }
  }

  function expliquer(e) {
    if (e && (e.code === "plein" || e.code === "limite")) {
      var pourquoi = e.code === "limite"
        ? "la limite d'enregistrements du jour est atteinte chez Cloudflare"
        : "l'espace de partage est plein";
      bandeau("Enregistrement en ligne refusé : " + pourquoi +
        ". Vos modifications restent sur cet appareil et repartiront plus tard. Prévenez le cabinet.", "erreur");
    } else if (e && e.code === "trop-gros") {
      bandeau(e.message, "erreur");
    } else if (e && e.statut === 403) {
      bandeau("Le partage refuse cet appareil. Prévenez le cabinet.", "erreur");
    }
    /* Une simple coupure de réseau ne s'affiche pas : tout repart plus tard. */
  }

  /* LE CYCLE : relire l'espace commun, fusionner, renvoyer ce qui a changé. */
  var enCours = null;
  /* LES DOCUMENTS NE SE RELISENT PLUS À CHAQUE PAGE (10 décembre 2026).

     Relevé ce jour-là, avant une démonstration : sur le téléphone, des boutons
     semblaient ne pas répondre. À chaque ouverture de page, le partage relisait
     toute la base des documents de l'appareil, photos comprises, pour la
     comparer à l'espace commun : du travail lourd, au moment même où l'on
     touche l'écran. Les données (le stockage local) se partagent toujours à
     chaque page ; les documents, au plus une fois par minute et demie à
     l'ouverture, et sinon vingt secondes plus tard, page ouverte. Un document
     déposé ou retiré ici part toujours tout de suite (suivreDocuments). */
  var CLE_DOCS_LE = "synchro-docs-le";
  var DOCS_PAUSE = 90 * 1000;
  var docsDiffere = null;
  function docsRecents(E) {
    var t = Number((lireJ(CLE_DOCS_LE, {}) || {})[E.nom]) || 0;
    return Date.now() - t < DOCS_PAUSE;
  }
  function docsFaits(E) {
    var T = lireJ(CLE_DOCS_LE, {}) || {};
    T[E.nom] = Date.now();
    ecrireJ(CLE_DOCS_LE, T);
  }
  function synchroniser(auChargement) {
    if (enCours) return enCours;
    var gen0 = generation;
    enCours = preparer().then(function (pret) {
      if (!pret) return null;
      var bilan = { venus: [], recus: 0 };
      return ESPACES.reduce(function (avant, E) {
        return avant.then(function () {
          return lireEtat(E).then(function (etat) {
            var r = fusionnerCles(E, etat);
            var sauter = auChargement && docsRecents(E);
            if (sauter && !docsDiffere) docsDiffere = window.setTimeout(function () {
              docsDiffere = null;
              synchroniser(false);
            }, 20000);
            var docs = sauter ? Promise.resolve({ change: false, recus: 0 })
              : reconcilierDocs(E, etat).then(function (rd) { docsFaits(E); return rd; });
            return docs.then(function (rd) {
              E.poids = poidsDocs(etat);
              bilan.venus = bilan.venus.concat(r.venus);
              bilan.recus += rd.recus;
              return (r.change || rd.change) ? ecrireEtat(E, etat) : null;
            });
          });
        });
      }, Promise.resolve()).then(function () {
        /* UNE MODIFICATION FAITE PENDANT LE PARTAGE NE SE PERD PAS
           (10 décembre 2026). Elle restait marquée « à envoyer » jusqu'ici,
           puis la fin du partage effaçait la marque : elle attendait la page
           suivante, et un autre appareil pouvait la recouvrir entre-temps.
           La marque reste, et un nouveau partage part aussitôt. */
        if (generation === gen0) ecrireJ(CLE_SALES, {});
        if (!recuUneFois()) ecrireJ(CLE_RECU, Date.now());
        surveillerPlace();
        return bilan;
      });
    }).then(function (res) {
      enCours = null;
      if (generation !== gen0) window.setTimeout(function () { synchroniser(false); }, 500);
      if (!res) return;
      /* Des données sont arrivées d'ailleurs : la page se recharge une fois pour
         les montrer, sauf si l'on est en train d'écrire. */
      if ((res.venus.length || res.recus) && auChargement) recharger();
    }).catch(function (e) {
      enCours = null;
      expliquer(e);
    });
    return enCours;
  }

  /* LE RECHARGEMENT N'AVALE PLUS UN TOUCHER (10 décembre 2026).

     La page se rechargeait d'elle-même quand des données arrivaient d'un autre
     appareil, quelques secondes après son ouverture. Si l'on venait de toucher
     un bouton, le rechargement passait devant : la page suivante ne s'ouvrait
     pas, et le bouton semblait mort. Dès qu'on a touché l'écran, ou qu'on
     quitte la page, elle ne se recharge plus : un bandeau le propose, ou la
     page suivante montre de toute façon les données arrivées. */
  var touche = false, depart = false;
  ["pointerdown", "touchstart", "keydown"].forEach(function (t) {
    document.addEventListener(t, function () { touche = true; }, { capture: true, passive: true });
  });
  window.addEventListener("pagehide", function () { depart = true; });
  window.addEventListener("beforeunload", function () { depart = true; });
  function recharger() {
    if (depart) return;
    var a = document.activeElement;
    var saisie = a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
    var deja = 0;
    try { deja = Number(window.sessionStorage.getItem("synchro-recharge")) || 0; } catch (e) {}
    if (saisie || touche || Date.now() - deja < 15000) {
      bandeau("Des modifications faites sur un autre appareil sont arrivées. Rechargez la page pour les voir.", "alerte");
      return;
    }
    try { window.sessionStorage.setItem("synchro-recharge", String(Date.now())); } catch (e) {}
    window.location.reload();
  }

  /* Un document déposé ou retiré part tout de suite, sans attendre la page
     suivante : la base des documents ne passe pas par le stockage local. */
  function suivreDocuments() {
    var D = window.Documents;
    if (!D || D.__synchro) return;
    ["enregistrer", "supprimer", "vider"].forEach(function (nom) {
      var f = D[nom];
      if (typeof f !== "function") return;
      D[nom] = function () {
        var r = f.apply(D, arguments);
        Promise.resolve(r).then(function () {
          window.setTimeout(function () { synchroniser(false); }, 1500);
        }, function () {});
        return r;
      };
    });
    D.__synchro = true;
  }

  /* Le premier partage de la page : la réparation des fiches (fiches-recues.js)
     l'attend, pour travailler sur la version fusionnée. */
  var premierFini = null;
  var premier = new Promise(function (ok) { premierFini = ok; });

  function demarrer() {
    suivreDocuments();
    Promise.resolve(synchroniser(true)).then(premierFini, premierFini);
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) synchroniser(true);
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", demarrer);
  else demarrer();

  /* LA CORBEILLE DU SERVEUR (7 décembre 2026). Demande : les photos d'un
     salarié revenues après le 4 décembre, puis disparues de nouveau. Depuis
     le 5 décembre, le serveur garde trente jours chaque document retiré
     (« corbeille:doc:… ») et une copie de l'état commun par jour et par heure.
     La corbeille ne garde que le contenu : le nom et la rubrique du document
     se relisent dans les copies de l'état, de la plus récente à la plus
     ancienne. Les documents de la rubrique demandée, retirés et pas revenus
     depuis, sont remis sur le serveur et inscrits de nouveau dans l'état
     commun : tous les appareils les reçoivent au partage suivant. Rien n'est
     effacé ni remplacé. */
  function lireJSON(buf) {
    try { return JSON.parse(new TextDecoder().decode(buf || new ArrayBuffer(0)) || "null"); } catch (e) { return null; }
  }
  function retrouverDocs(rubrique, dire) {
    dire = dire || function () {};
    var E, info = {}, bilan = { corbeille: 0, trouves: 0, remis: [], deja: [] };
    return preparer().then(function (pret) {
      E = pret && ESPACES.filter(function (x) { return x.nom === "commun"; })[0];
      if (!E) throw new Error("le partage n'est pas ouvert sur cet appareil");
      return Promise.resolve(enCours).catch(function () {});
    }).then(function () {
      dire("Lecture de la corbeille du serveur...");
      return appel(E, "GET", "sauvegardes");
    }).then(function (buf) {
      var L = lireJSON(buf) || [];
      var corb = L.filter(function (x) { return /^corbeille:doc:[0-9a-f]{32}$/.test(x.nom); }).map(function (x) { return x.nom.slice(14); });
      var saus = L.filter(function (x) { return /^sauvegarde:etat:/.test(x.nom); }).map(function (x) { return x.nom; }).sort().reverse();
      /* D'abord la marque de retrait de l'état en cours, qui garde le nom. */
      saus.unshift("etat-en-cours");
      bilan.corbeille = corb.length;
      var reste = corb.slice();
      return saus.reduce(function (pr, nom, i) {
        return pr.then(function () {
          if (!reste.length) return;
          dire("Lecture des copies du serveur : " + (i + 1) + " sur " + saus.length + "...");
          return appel(E, "GET", nom === "etat-en-cours" ? "etat" : nom).then(function (b) {
            if (!b) return;
            return dechiffrer(E, b).then(function (c) {
              var D = (lireJSON(c) || {}).docs || {};
              reste = reste.filter(function (u) {
                var s = D[u];
                if (s && s.supprime && s.avant && s.avant.rubrique) s = s.avant;
                if (s && !s.supprime && s.rubrique) { info[u] = s; return false; }
                return true;
              });
            });
          }).catch(function () {});
        });
      }, Promise.resolve());
    }).then(function () {
      var miens = Object.keys(info).filter(function (u) { return info[u].rubrique === rubrique; });
      bilan.trouves = miens.length;
      if (!miens.length) return null;
      /* Le reste se fait seul : aucun partage ne doit écrire l'état pendant
         qu'on le relit et le réécrit. */
      var travail = Promise.resolve(enCours).catch(function () {}).then(function () {
        return lireEtat(E);
      }).then(function (etat) {
        var presents = {};
        Object.keys(etat.docs).forEach(function (u) {
          var s = etat.docs[u];
          if (s && !s.supprime && s.rubrique === rubrique) presents[s.nom] = 1;
        });
        var aRemettre = miens.filter(function (u) {
          var s = etat.docs[u], la = (s && !s.supprime) || presents[info[u].nom];
          if (la) bilan.deja.push(info[u].nom);
          return !la;
        });
        var faits = [];
        return aRemettre.reduce(function (pr, u, i) {
          return pr.then(function () {
            dire("Remise de ses pièces : " + (i + 1) + " sur " + aRemettre.length + "...");
            return appel(E, "GET", "corbeille:doc:" + u).then(function (b) {
              if (!b) return;
              return appel(E, "PUT", "doc/" + u, new Uint8Array(b)).then(function () { faits.push(u); });
            }).catch(function () {});
          });
        }, Promise.resolve()).then(function () {
          if (!faits.length) return null;
          /* L'état relu juste avant d'être réécrit : un autre appareil a pu
             l'écrire pendant la remise. */
          return lireEtat(E).then(function (e2) {
            faits.forEach(function (u) {
              var s = {};
              Object.keys(info[u]).forEach(function (k) { s[k] = info[u][k]; });
              s.t = Date.now();
              e2.docs[u] = s;
              bilan.remis.push(info[u].nom);
            });
            return ecrireEtat(E, e2);
          });
        });
      });
      enCours = travail.then(function () { enCours = null; }, function (e) { enCours = null; throw e; });
      return enCours;
    }).then(function () {
      if (!bilan.remis.length) return bilan;
      dire("Réception de ses pièces sur cet appareil...");
      /* Le partage reçoit les pièces remises ; on vérifie qu'elles sont bien
         arrivées ici, et l'on relance s'il en manque (trois fois au plus). */
      var essai = function (n) {
        return Promise.resolve(enCours).catch(function () {}).then(function () {
          return synchroniser(false);
        }).then(function () { return tousLesDocs(); }).then(function (L) {
          var ici = {};
          (L || []).forEach(function (d) { if (d.rubrique === rubrique) ici[d.nom] = 1; });
          bilan.recus = bilan.remis.filter(function (nom) { return ici[nom]; }).length;
          if (bilan.recus < bilan.remis.length && n < 3) return essai(n + 1);
          return bilan;
        });
      };
      return essai(1);
    });
  }

  /* LES PHOTOS SANS NOM DE LA CORBEILLE (8 décembre 2026). Une pièce revenue
     puis retirée dans la même journée n'est dans aucune copie de l'état : la
     corbeille garde son contenu, personne ne sait plus son nom. Demande :
     les ressortir toutes, avec leur date de retrait, pour que T.E.C y
     reconnaisse celles d'un salarié. Seules les images sont rendues ; rien
     n'est écrit ni retiré ici. */
  function photosSansNom(dire) {
    dire = dire || function () {};
    var E, info = {};
    return preparer().then(function (pret) {
      E = pret && ESPACES.filter(function (x) { return x.nom === "commun"; })[0];
      if (!E) throw new Error("le partage n'est pas ouvert sur cet appareil");
      return Promise.resolve(enCours).catch(function () {});
    }).then(function () {
      dire("Lecture de la corbeille du serveur...");
      return appel(E, "GET", "sauvegardes");
    }).then(function (buf) {
      var L = lireJSON(buf) || [];
      var corb = L.filter(function (x) { return /^corbeille:doc:[0-9a-f]{32}$/.test(x.nom); })
        .map(function (x) { return { u: x.nom.slice(14), retire: (x.info && x.info.retire) || "" }; });
      var saus = L.filter(function (x) { return /^sauvegarde:etat:/.test(x.nom); }).map(function (x) { return x.nom; }).sort().reverse();
      var reste = corb.map(function (c) { return c.u; });
      return saus.reduce(function (pr, nom, i) {
        return pr.then(function () {
          if (!reste.length) return;
          dire("Lecture des copies du serveur : " + (i + 1) + " sur " + saus.length + "...");
          return appel(E, "GET", nom).then(function (b) {
            if (!b) return;
            return dechiffrer(E, b).then(function (c) {
              var D = (lireJSON(c) || {}).docs || {};
              reste = reste.filter(function (u) {
                var s = D[u];
                if (s && !s.supprime && s.rubrique) { info[u] = s; return false; }
                return true;
              });
            });
          }).catch(function () {});
        });
      }, Promise.resolve()).then(function () { return lireEtat(E); }).then(function (etat) {
        var sans = corb.filter(function (c) {
          var s = etat.docs[c.u];
          if (s && s.rubrique && !s.supprime) return false;   /* toujours là, avec son nom */
          return !info[c.u] && !(s && s.rubrique);
        });
        var trouves = [];
        return sans.reduce(function (pr, c, i) {
          return pr.then(function () {
            dire("Photos sans nom de la corbeille : " + (i + 1) + " sur " + sans.length + "...");
            return appel(E, "GET", "corbeille:doc:" + c.u).then(function (b) {
              if (!b) return;
              return dechiffrer(E, b).then(function (cc) {
                var t = new Uint8Array(cc), n = new DataView(t.buffer).getUint32(0);
                var meta = JSON.parse(new TextDecoder().decode(t.slice(4, 4 + n)));
                var o = t.slice(4 + n);
                if (meta.texte) return;
                var png = o[0] === 0x89 && o[1] === 0x50, jpg = o[0] === 0xff && o[1] === 0xd8;
                if (!png && !jpg) return;
                trouves.push({ uid: c.u, retire: c.retire, type: png ? "image/png" : "image/jpeg", octets: o });
              });
            }).catch(function () {});
          });
        }, Promise.resolve()).then(function () { return { corbeille: corb.length, trouves: trouves }; });
      });
    });
  }

  window.Synchro = {
    maintenant: function () { return synchroniser(false); },
    retrouverDocs: retrouverDocs,
    photosSansNom: photosSansNom,
    pret: function () { return premier; },
    /* Les marques de retrait d'une donnée fusionnée : entrées retirées (x)
       et fiches supprimées (f), avec leur heure. */
    retraits: function (k) { var M = lireMeta(k); return { x: copie(M.x), f: copie(M.f) }; },
    /* LA FOUILLE DU SERVEUR (5 décembre 2026). Les documents retirés le
       4 décembre : pour chacun, ce que le serveur garde encore de son contenu,
       déchiffré. Rien n'est écrit ni retiré ici. */
    fouillerRetraits: function () {
      return preparer().then(function (pret) {
        if (!pret) return [];
        var E = ESPACES.filter(function (x) { return x.nom === "commun"; })[0];
        if (!E) return [];
        return lireEtat(E).then(function (etat) {
          var U = Object.keys(etat.docs).filter(function (u) {
            var s = etat.docs[u]; return s && s.supprime && s.t >= RETRAITS_DOUTEUX[0] && s.t <= RETRAITS_DOUTEUX[1];
          });
          var trouves = [];
          return U.reduce(function (pr, u) {
            return pr.then(function () {
              return appel(E, "GET", "doc/" + u).then(function (buf) {
                /* Retiré depuis le 5 décembre : il est peut-être à la corbeille. */
                return buf || appel(E, "GET", "corbeille:doc:" + u).catch(function () { return null; });
              }).then(function (buf) {
                if (!buf) return;
                return dechiffrer(E, buf).then(function (c) {
                  var t = new Uint8Array(c), n = new DataView(t.buffer).getUint32(0);
                  var meta = JSON.parse(new TextDecoder().decode(t.slice(4, 4 + n)));
                  trouves.push({ uid: u, t: etat.docs[u].t, texte: !!meta.texte, octets: t.slice(4 + n) });
                });
              }).catch(function () {});
            });
          }, Promise.resolve()).then(function () { return { retires: U.length, trouves: trouves }; });
        });
      });
    },
  };
})(window, document);
