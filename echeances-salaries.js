/* LES ÉCHÉANCES QUI SUIVENT UN SALARIÉ, RAMASSÉES AU MÊME ENDROIT.

   Une relecture du 26 septembre 2026 : « l'agenda ne montre ni fin d'essai,
   ni fin de CDD, ni visites médicales, ni entretiens professionnels ; le
   dirigeant n'a aucune liste à faire cette semaine ». Et, le même jour :
   « un contrat écrit ne remonte nulle part, chaque embauche est ressaisie
   trois fois ».

   Ce fichier tient les deux bouts. Il lit le registre du personnel, y ajoute
   ce que le contrat a écrit sur l'appareil (fin de période d'essai, terme du
   contrat à durée déterminée), et rend une liste d'échéances datées que
   l'agenda et l'accueil affichent comme celles de la flotte.

   CE QU'IL NE FAIT PAS : deviner. Aucune date n'est calculée à partir d'une
   règle conventionnelle non lue, et une période d'essai n'est jamais déduite :
   elle vient du contrat écrit ici, ou elle n'est pas affichée.

   LES TEXTES, lus à la source le 26 septembre 2026, deux lectures
   concordantes chacun :
     - R. 1221-4 (LEGIARTI000024214323) : « La déclaration préalable à
       l'embauche est adressée au plus tôt dans les huit jours précédant la
       date prévisible de l'embauche. » Elle se fait donc avant l'entrée ;
     - R. 4624-10 (LEGIARTI000033769085) : la visite d'information et de
       prévention a lieu « dans un délai qui n'excède pas trois mois à compter
       de la prise effective du poste de travail » ;
     - R. 4624-16 (LEGIARTI000033769063) : son renouvellement suit une
       périodicité « qui ne peut excéder cinq ans », fixée par le médecin du
       travail ;
     - L. 6315-1, I (LEGIARTI000053279288) : l'entretien de parcours
       professionnel a lieu « au cours de la première année suivant son
       embauche », puis « tous les quatre ans ». Le texte a changé : ce n'est
       plus tous les deux ans.                                              */
"use strict";
(function (global) {

  var CLE_REG = "registre-personnel";
  var CLE_SUITES = "suites-embauche";
  var CLE_CONDUCTEURS = "flotte-conducteurs";

  function lire(cle, defaut) {
    try { return JSON.parse(global.localStorage.getItem(cle) || "null") || defaut; }
    catch (e) { return defaut; }
  }
  function garder(cle, v) {
    try { global.localStorage.setItem(cle, JSON.stringify(v)); } catch (e) {}
  }
  function net(s) { return String(s == null ? "" : s).trim(); }
  function sansAccent(s) {
    try {
      return net(s).normalize("NFD").replace(/[̀-ͯ]/g, "")
        .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    } catch (e) { return net(s).toLowerCase(); }
  }

  /* L'identifiant d'un salarié est celui de la flotte : le même nom donne la
     même clé, et les deux écrans parlent de la même personne. */
  function idDe(s) {
    return sansAccent((net(s.nom) + " " + net(s.pre)).trim()) || "salarie";
  }

  /* LE JOUR EN HEURE DE FRANCE (27 novembre 2026). jour() passait par
     l'heure universelle : appelé sur une date bâtie à minuit en France, comme
     new Date(annee, mois, 0) pour le dernier jour du mois, il rendait la
     veille. Une date déjà écrite « AAAA-MM-JJ » est rendue telle quelle ;
     une autre est lue avec le jour, le mois et l'année locaux. */
  function jour(d) {
    if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
    var x = new Date(d);
    if (isNaN(x)) return null;
    return x.getFullYear() + "-" + ("0" + (x.getMonth() + 1)).slice(-2) + "-" + ("0" + x.getDate()).slice(-2);
  }
  function plusJours(iso, n) {
    var d = new Date(iso + "T12:00:00");
    if (isNaN(d)) return "";
    d.setDate(d.getDate() + n);
    return jour(d);
  }
  function plusMois(iso, n) {
    var d = new Date(iso + "T12:00:00");
    if (isNaN(d)) return "";
    var j = d.getDate();
    d.setMonth(d.getMonth() + n);
    if (d.getDate() < j) d.setDate(0);
    return jour(d);
  }
  function joursEntre(iso, aujourdhui) {
    var a = new Date(iso + "T12:00:00"), b = new Date(jour(aujourdhui) + "T12:00:00");
    if (isNaN(a) || isNaN(b)) return null;
    return Math.round((a - b) / 86400000);
  }
  /* Les quatre états sont ceux de la flotte : un écran qui mélange les deux
     ne doit pas avoir deux codes de couleur. */
  function etatDe(n) {
    if (n === null) return "";
    if (n < 0) return "passe";
    if (n <= 30) return "rouge";
    if (n <= 60) return "ambre";
    return "vert";
  }

  /* ------------------------------------------------------- ce que le contrat écrit --- */
  /* Une suite d'embauche : ce que le contrat sait et que le registre ne porte
     pas. Rien n'est écrasé par du vide. */
  function poser(id, suite) {
    var t = lire(CLE_SUITES, {});
    var d = t[id] || {};
    for (var k in suite) {
      if (!Object.prototype.hasOwnProperty.call(suite, k)) continue;
      if (net(suite[k])) d[k] = net(suite[k]);
    }
    t[id] = d;
    garder(CLE_SUITES, t);
    return d;
  }
  function suite(id) { return lire(CLE_SUITES, {})[id] || {}; }

  /* LA DATE DE LA DERNIÈRE VISITE N'A QU'UNE PLACE.

     Relevé le 27 novembre 2026 : la date saisie dans l'agenda, sous « salariés
     dont la dernière date n'est pas connue », partait dans la suite
     d'embauche (« visite »), quand l'écran des visites et la page des salariés
     la lisent dans la fiche du conducteur, « flotte-conducteurs », sous
     « visiteTravail ». La date saisie dans l'agenda n'apparaissait donc nulle
     part ailleurs, et celle des visites ne faisait rien dans l'agenda. Une
     seule donnée : « visite » s'écrit désormais là où les visites la lisent,
     et ce qui avait été rangé ailleurs y est rapatrié une fois. */
  var CHAMPS_FICHE = { visite: "visiteTravail" };
  function poserDate(id, champ, valeur) {
    if (!id || !champ || !net(valeur)) return;
    if (CHAMPS_FICHE[champ]) {
      var C = lire(CLE_CONDUCTEURS, {});
      if (!C || typeof C !== "object") C = {};
      C[id] = C[id] || {};
      C[id][CHAMPS_FICHE[champ]] = net(valeur);
      garder(CLE_CONDUCTEURS, C);
      return;
    }
    var d = {};
    d[champ] = valeur;
    poser(id, d);
  }
  (function rapatrier() {
    try {
      var S = lire(CLE_SUITES, {}), C = lire(CLE_CONDUCTEURS, {}), change = false;
      Object.keys(S || {}).forEach(function (id) {
        var v = net(S[id] && S[id].visite);
        if (!v) return;
        C[id] = C[id] || {};
        if (!net(C[id].visiteTravail)) C[id].visiteTravail = v;
        delete S[id].visite;
        change = true;
      });
      if (change) { garder(CLE_CONDUCTEURS, C); garder(CLE_SUITES, S); }
    } catch (e) {}
  })();

  /* ------------------------------------------------------------- les échéances --- */
  function salaries() {
    var r = lire(CLE_REG, {});
    return ((r && r.salaries) || []).filter(function (s) {
      return (net(s.nom) || net(s.pre)) && !s.ex;
    });
  }

  /* Les dépassements relevés dans le décompte des heures, sur les quatre
     derniers mois. Au-delà, ils n'ont plus à encombrer l'agenda : ils restent
     dans le décompte, qui est la pièce. */
  function depassementsDesHeures(id, nom, d0) {
    var t = lire("heures-decompte", {}), out = [];
    Object.keys(t).forEach(function (cle) {
      var coupe = cle.split("|");
      if (coupe[0] !== id || !/^\d{4}-\d{2}$/.test(coupe[1] || "")) return;
      var m = t[cle], a = m && m.alertes;
      if (!a) return;
      var annee = parseInt(coupe[1].slice(0, 4), 10), mois = parseInt(coupe[1].slice(5, 7), 10);
      var fin = jour(new Date(annee, mois, 0));          /* dernier jour du mois */
      var depuis = joursEntre(fin, d0);
      /* Le mois en cours compte aussi : sa fin est devant nous, mais le
         dépassement, lui, est déjà là. */
      if (depuis === null || depuis < -124 || depuis > 31) return;
      var dits = [];
      if (a.jours) dits.push(a.jours + " journée" + (a.jours > 1 ? "s" : "") + " au-delà de " +
        a.jour + " heures");
      if (a.nuit) dits.push(a.nuit + " journée" + (a.nuit > 1 ? "s" : "") + " au-delà de dix heures " +
        "avec du travail entre minuit et cinq heures");
      if (a.semaines) dits.push(a.semaines + " semaine" + (a.semaines > 1 ? "s" : "") + " au-delà de " +
        a.sem + " heures");
      if (a.pauses) dits.push(a.pauses + " journée" + (a.pauses > 1 ? "s" : "") + " sans la pause due");
      out.push({ quoi: "Dépassements de durée relevés sur " + MOIS_NOM[mois - 1] + " " + annee,
        qui: nom, date: fin, jours: depuis, etat: "rouge",
        fond: "R. 3312-50 et R. 3312-51 du code des transports pour un roulant, L. 3121-18 et " +
          "L. 3121-20 du code du travail sinon ; L. 3312-1 pour les dix heures de nuit et " +
          "L. 3312-2 pour les pauses",
        faire: dits.join(", ") + ". À reprendre dans le décompte du mois : le motif de chaque " +
          "dépassement s'écrit, et le repos qui en découle se pose",
        prov: "salaries" });
    });
    return out;
  }
  var MOIS_NOM = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet",
    "août", "septembre", "octobre", "novembre", "décembre"];

  /* LA CLÔTURE DU MOIS DE DÉCOMPTE EST UNE ÉCHÉANCE.

     Relevé le 27 septembre 2026 : l'écran des heures annonce « clôture prévue
     le 5 » du mois suivant, et l'agenda n'en savait rien. Un mois tenu et non
     clos est un décompte que personne n'a arrêté : c'est lui qu'on produira en
     cas de litige. On ne remonte pas au-delà de trois mois : au-delà, le
     rappel n'apporte plus rien, et le décompte reste la pièce. */
  function cloturesDesHeures(id, nom, d0) {
    var t = lire("heures-decompte", {}), out = [];
    Object.keys(t).forEach(function (cle) {
      var coupe = cle.split("|");
      if (coupe[0] !== id || !/^\d{4}-\d{2}$/.test(coupe[1] || "")) return;
      var m = t[cle];
      if (!m || (m.clos && m.clos.le)) return;
      var tenu = (m.jours && Object.keys(m.jours).length) || (m.rectifs || []).length ||
        (m.recl || []).length || net(m.motif) || net(m.retenu);
      if (!tenu) return;
      var annee = parseInt(coupe[1].slice(0, 4), 10), mois = parseInt(coupe[1].slice(5, 7), 10);
      /* Le 5 du mois qui suit celui du décompte. */
      var d = jour(new Date(annee, mois, 5));
      var depuis = joursEntre(d, d0);
      if (depuis === null || depuis < -93 || depuis > 40) return;
      out.push({ quoi: "Clôture du décompte des heures de " + MOIS_NOM[mois - 1] + " " + annee,
        qui: nom, date: d, jours: depuis, etat: etatDe(depuis),
        fond: "L. 3171-2 et D. 3171-8 : l'employeur établit les documents nécessaires au décompte de la durée de travail",
        faire: "clore le mois dans le décompte des heures, le faire signer au salarié, et le conserver",
        prov: "salaries" });
    });
    return out;
  }

  function echeances(aujourdhui) {
    var d0 = aujourdhui instanceof Date ? aujourdhui : new Date();
    var conducteurs = lire(CLE_CONDUCTEURS, {});
    var out = [];
    /* Les renouvellements de visite que la flotte pose déjà, par nom : ils ne
       se posent pas une seconde fois ici. */
    var visitesDeLaFlotte = {};
    try {
      if (global.Flotte && global.Flotte.echeances) global.Flotte.echeances().forEach(function (e) {
        if (/^Visite (de prévention|du médecin|intermédiaire)$/.test(e.quoi)) visitesDeLaFlotte[e.qui] = true;
      });
    } catch (e) {}
    salaries().forEach(function (s) {
      /* UNE SORTIE LAISSE DEUX CHOSES À FAIRE, ET PERSONNE NE LES RAPPELAIT.

         L. 911-8 du code de la sécurité sociale (LEGIARTI000027549338, deux
         lectures concordantes au relais le 27 septembre 2026), 6° :
         « L'employeur signale le maintien de ces garanties dans le certificat
         de travail et informe l'organisme assureur de la cessation du contrat de
         travail. » La portabilité ne se déclenchait depuis aucune sortie du
         registre. Relevé le 27 septembre 2026. Elle s'inscrit à la date de la
         sortie, et reste visible deux mois : passé ce délai, elle n'a plus à
         encombrer l'agenda, mais elle a été dite. */
      /* Parti sans date de sortie connue (9 décembre 2026) : plus rien à suivre. */
      if (!net(s.sor) && net(s.sorAn)) return;
      if (net(s.sor)) {
        var depuis = joursEntre(net(s.sor), d0);
        if (depuis !== null && depuis >= -62 && depuis <= 1) {
          /* LA PORTABILITÉ N'EST PAS DUE À TOUTE SORTIE, ET ELLE N'EST PAS
             « EN RETARD » TANT QU'ON NE SAIT PAS SI ELLE EST DUE.

             Trois sortis recevaient une carte rouge « Échéance dépassée » sans
             que rien ne dise à quelle condition. Relevé le 29 septembre 2026.
             Le texte en pose deux : « Les salariés garantis collectivement
             (...) bénéficient du maintien à titre gratuit de cette couverture
             en cas de cessation du contrat de travail, NON CONSÉCUTIVE À UNE
             FAUTE LOURDE, OUVRANT DROIT À PRISE EN CHARGE PAR LE RÉGIME
             D'ASSURANCE CHÔMAGE » (L. 911-8 du code de la sécurité sociale,
             LEGIARTI000027549338, deux lectures concordantes au relais le
             30 septembre 2026). Tant que le motif de la sortie n'est pas connu,
             la carte demande le motif au lieu de réclamer une formalité, et
             elle n'est pas comptée en retard. */
          /* Le motif se saisit sur la carte du registre, à côté de la date de
             sortie : c'est là qu'on l'a sous les yeux. La suite d'embauche est
             lue aussi, pour les fiches qui l'y portaient. */
          var su0 = suite(idDe(s)) || {};
          var motif = net(s.motifSortie) || net(su0.motifSortie);
          var exclu = /faute lourde/i.test(motif);
          var connu = !!motif;
          out.push({ quoi: "Portabilité des couvertures santé et prévoyance",
            qui: (net(s.nom) + " " + net(s.pre)).trim(), date: net(s.sor),
            jours: depuis, etat: connu && !exclu ? etatDe(depuis) : "aVoir",
            aVerifier: !connu
              ? "À vérifier : la portabilité n'est due que si la sortie ouvre droit au chômage et n'est pas consécutive à une faute lourde (L. 911-8 du code de la sécurité sociale)."
              : (exclu ? "Non due : la cessation est consécutive à une faute lourde (L. 911-8 du code de la sécurité sociale)." : ""),
            fond: "L. 911-8 du code de la sécurité sociale : le maintien à titre gratuit joue en cas de cessation du contrat non consécutive à une faute lourde et ouvrant droit à prise en charge par le régime d'assurance chômage ; son 6° ajoute que l'employeur signale ce maintien dans le certificat de travail et informe l'organisme assureur de la cessation du contrat",
            faire: !connu
              ? "à vérifier avant toute chose : la sortie ouvre-t-elle droit au chômage, et n'est-elle pas consécutive à une faute lourde ? Portez le motif de la sortie sur la fiche du salarié. Si les deux conditions sont réunies, le maintien est dû, et il se signale sur le certificat de travail avec un courrier à l'organisme assureur"
              : (exclu
                ? "rien à faire au titre de la portabilité : la cessation est consécutive à une faute lourde, et le maintien gratuit ne joue pas (L. 911-8). Gardez la trace du motif retenu"
                : "la mention du maintien sur le certificat de travail, et le courrier à l'organisme assureur ; le maintien est gratuit, pour une durée égale à celle de l'indemnisation du chômage, dans la limite de celle du dernier contrat et de douze mois"),
            prov: "salaries" });
        }
        return;                               /* parti : rien d'autre à suivre */
      }
      var id = idDe(s), nom = (net(s.nom) + " " + net(s.pre)).trim();
      var su = suite(id), f = conducteurs[id] || {};
      var ent = net(s.ent);

      /* TROIS FAUTES SUR CETTE SEULE LIGNE, RELEVÉES LE 28 SEPTEMBRE 2026.

         « la date de la dernière » + « entretien de parcours professionnel »
         donnait « la dernière entretien » : le genre se décide avec le nom,
         donc la phrase entière est passée par l'appelant.

         « date: d0 » posait un objet Date là où toutes les autres échéances
         posent une chaîne « 2026-09-28 » : l'agenda l'affichait tel quel,
         « Sun Sep 27 2026 00:00:00 GMT+0000 ». C'est jour(d0) qu'il faut.

         Et l'agenda disait « à saisir sur la fiche du salarié » quand aucun
         écran n'offrait ce champ : personne ne pouvait donc jamais lever
         l'alerte. La clé du champ voyage désormais avec l'échéance, et
         l'agenda ouvre la case sous la carte. */
      function pose(quoi, date, fond, quoiFaire, inconnu, champ) {
        if (!date) return;
        var n = joursEntre(date, d0);
        /* UNE ÉCHÉANCE CALCULÉE SUR UNE DATE QU'ON N'A PAS N'EST PAS UN RETARD.
           Pour les salariés entrés en 2004, l'agenda affichait cent vingt-trois
           cartes « en retard » : la visite et l'entretien étaient comptés depuis
           l'embauche, faute de connaître la dernière date réelle. Relevé le
           26 septembre 2026. Quand la référence manque et que le calcul tombe
           dans le passé, la ligne demande la date au lieu d'annoncer un
           manquement. */
        if (inconnu && n < 0) {
          out.push({ quoi: quoi, qui: nom, date: jour(d0), jours: 0, etat: "rouge",
            inconnu: true, id: id, champ: champ || "",
            fond: fond, faire: "la date " + inconnu + ", à saisir sous cette ligne : " +
              "tant qu'elle manque, l'échéance ne peut pas être calculée",
            prov: "salaries" });
          return;
        }
        out.push({ quoi: quoi, qui: nom, date: date, jours: n, etat: etatDe(n),
          fond: fond, faire: quoiFaire || "", prov: "salaries" });
      }

      /* CE QU'UN DÉPASSEMENT D'HORAIRE DOIT À L'AGENDA.

         Relevé le 27 septembre 2026 : les dépassements de durée se lisaient
         dans l'écran des heures, et nulle part ailleurs. Un dirigeant qui
         n'ouvre pas le décompte d'un conducteur ne pouvait pas savoir qu'une
         journée avait dépassé douze heures, qu'une semaine avait dépassé son
         plafond, qu'une nuit avait dépassé dix heures ou qu'une pause
         manquait. L'écran des heures garde le compte sur le mois ; l'agenda
         le reprend, daté du dernier jour du mois, avec son motif. */
      depassementsDesHeures(id, nom, d0).forEach(function (e) { out.push(e); });
      cloturesDesHeures(id, nom, d0).forEach(function (e) { out.push(e); });

      /* LE TITRE QUI AUTORISE À TRAVAILLER A UNE DATE DE FIN.

         L. 5221-8 met à la charge de l'employeur de s'assurer de l'existence
         du titre. Un titre expiré, c'est un salarié qui ne peut plus être
         employé, et personne ne voyait venir la date. Elle vient du contrat
         écrit ici. Relevé le 27 septembre 2026. */
      if (net(su.titreFin))
        pose("Titre de séjour ou de travail à renouveler", net(su.titreFin),
          "L. 5221-8 : l'employeur s'assure auprès des administrations territorialement compétentes de l'existence du titre autorisant l'étranger à exercer une activité salariée en France",
          "la copie du titre renouvelé, et la vérification auprès de la préfecture" +
            (net(su.titreNumero) ? " ; titre en cours : " + net(su.titreNumero) : ""));

      /* La déclaration préalable ne se rappelle que si l'embauche est devant
         nous ou d'hier : passé ce délai, elle est faite ou elle ne se
         rattrape plus par un rappel. */
      if (ent) {
        var av = joursEntre(ent, d0);
        if (av !== null && av >= -1 && !net(su.dpae))
          pose("Déclaration préalable à l'embauche", ent,
            "R. 1221-4 : adressée au plus tôt dans les huit jours précédant la date prévisible de l'embauche",
            "la déclaration à l'URSSAF, et son accusé de réception conservé");
      }

      /* La visite d'information et de prévention : trois mois au plus à
         compter de la prise de poste. Quand la fiche conducteur porte déjà la
         date de la visite, c'est l'écran de la flotte qui suit le
         renouvellement, et la ligne ne se répète pas ici. */
      if (ent && !net(f.visiteTravail) && !net(su.visite))
        pose("Visite d'information et de prévention", plusMois(ent, 3),
          "R. 4624-10 : dans un délai qui n'excède pas trois mois à compter de la prise effective du poste",
          "la convocation du service de prévention et de santé au travail, et l'attestation de suivi",
          "de la dernière visite médicale", "visite");

      /* UNE VISITE SAISIE DOIT FAIRE APPARAÎTRE SON RENOUVELLEMENT.

         Relevé le 27 novembre 2026 : la date saisie dans l'écran des visites
         n'amenait rien dans l'agenda. La flotte ne pose le renouvellement que
         pour ses conducteurs, et seulement si le type de suivi a été choisi,
         alors que l'écran des visites retient la visite d'information et de
         prévention tant qu'on ne choisit rien. Le renouvellement se pose donc
         ici, avec la même règle que l'écran des visites, chaque fois que la
         flotte ne l'a pas déjà posé : jamais deux fois pour la même personne.
         Textes relus au relais Légifrance le 27 novembre 2026, deux lectures
         concordantes chacun : R. 4624-16 (LEGIARTI000033769063), « selon une
         périodicité qui ne peut excéder cinq ans » ; R. 4624-28
         (LEGIARTI000033769094), « une périodicité qu'il détermine et qui ne
         peut être supérieure à quatre ans. Une visite intermédiaire est
         effectuée [...] au plus tard deux ans après la visite avec le médecin
         du travail ». */
      var derniere = net(f.visiteTravail);
      if (derniere && !visitesDeLaFlotte[nom]) {
        var faireVisite = "la convocation du service de prévention et de santé au travail, et l'attestation de suivi";
        if (f.suivi === "sir") {
          pose("Renouvellement de la visite avec le médecin du travail", plusMois(derniere, 48),
            "R. 4624-28 : suivi individuel renforcé, renouvellement par le médecin du travail selon une périodicité qui ne peut être supérieure à quatre ans",
            faireVisite);
          pose("Visite intermédiaire", plusMois(net(f.visiteInter) || derniere, net(f.visiteInter) ? 48 : 24),
            "R. 4624-28 : visite intermédiaire au plus tard deux ans après la visite avec le médecin du travail",
            faireVisite);
        } else {
          pose("Renouvellement de la visite d'information et de prévention", plusMois(derniere, 60),
            "R. 4624-16 : renouvellement selon une périodicité qui ne peut excéder cinq ans, fixée par le médecin du travail",
            faireVisite);
        }
      }

      /* L'entretien de parcours professionnel : la première année, puis tous
         les quatre ans. On ne propose que la prochaine échéance. */
      if (ent) {
        var dernier = net(su.entretien);
        pose("Entretien de parcours professionnel",
          dernier ? plusMois(dernier, 48) : plusMois(ent, 12),
          "L. 6315-1, I : au cours de la première année suivant l'embauche, puis tous les quatre ans",
          "le compte rendu daté et signé, dont copie est remise au salarié",
          dernier ? null : "du dernier entretien de parcours professionnel", "entretien");
      }

      /* La fin de la période d'essai et le terme du contrat à durée
         déterminée viennent du contrat écrit ici : ils ne se déduisent pas. */
      pose("Fin de la période d'essai", net(su.essai),
        "L. 1221-25 : la rupture pendant l'essai suppose un délai de prévenance, qui doit être tenu AVANT ce terme",
        "la décision, et la lettre de rupture s'il y a lieu, envoyée dans le délai de prévenance");
      pose("Terme du contrat à durée déterminée", net(su.terme) || (s.nature === "cdd" ? net(s.sor) : ""),
        "L. 1243-5 : le contrat cesse de plein droit à l'échéance du terme (l'indemnité de fin de contrat relève de L. 1243-8)",
        "le solde de tout compte, le certificat de travail, l'attestation d'assurance chômage");

      /* LE TITRE DE TRAVAIL QUI EXPIRE. L. 8251-1 (LEGIARTI000024197709, deux
         lectures concordantes au relais le 27 septembre 2026) interdit de
         « conserver à son service » un étranger non muni du titre l'autorisant
         à exercer une activité salariée. La date de fin n'est pas une mention
         du registre : elle s'y saisit pour que l'échéance se voie venir, à
         soixante jours comme les autres. Relevé le 27 septembre 2026. */
      if (s.etr === "oui")
        pose("Fin de validité du titre de travail", net(s.titFin),
          "L. 8251-1 : il est interdit de conserver à son service un étranger non muni du titre l'autorisant à exercer une activité salariée en France",
          "le justificatif de renouvellement, ou le récépissé de demande de renouvellement, et la copie annexée au registre (D. 1221-24)");
    });
    out.sort(function (a, b) { return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0); });
    return out;
  }

  /* --------------------------------------------------- l'embauche, d'un seul geste --- */
  /* LE CONTRAT ÉCRIT INSCRIT LE SALARIÉ.

     Jusqu'au 26 septembre 2026, un contrat produit ici ne remontait ni au
     registre, ni à la fiche conducteur, ni à l'agenda : la même embauche se
     ressaisissait trois fois. `inscrire` fait les trois, sans jamais écraser
     ce qui est déjà écrit ailleurs : un salarié déjà au registre y est
     complété, non dupliqué. Rend ce qui a été fait, pour que l'écran le dise
     à l'utilisateur plutôt que d'agir en silence. */
  function inscrire(d) {
    d = d || {};
    var nom = net(d.nom), pre = net(d.pre);
    if (!nom && !pre) return null;
    var id = idDe({ nom: nom, pre: pre });
    var r = lire(CLE_REG, {});
    if (!r || typeof r !== "object") r = {};
    if (!r.salaries) r.salaries = [];
    var ligne = null;
    for (var i = 0; i < r.salaries.length; i++) {
      var x = r.salaries[i];
      if (idDe(x) === id && !x.ex) { ligne = x; break; }
    }
    var neuf = !ligne;
    if (neuf) { ligne = {}; r.salaries.push(ligne); }
    /* L'adresse voyage avec l'embauche depuis le 28 septembre 2026 : l'écran
       des contrats du transport l'écrivait par un second chemin, qui
       dupliquait la ligne et effaçait les salariés sortis. */
    var champs = { nom: nom, pre: pre, nat: d.nat, nais: d.nais, sexe: d.sexe,
      emp: d.emp, qua: d.qua, ent: d.ent, nature: d.nature, part: d.part, adr: d.adr };
    var complets = [];
    for (var c in champs) {
      if (!Object.prototype.hasOwnProperty.call(champs, c)) continue;
      if (net(champs[c]) && !net(ligne[c])) { ligne[c] = net(champs[c]); complets.push(c); }
    }
    if (neuf && !net(ligne.insc)) ligne.insc = net(d.ent) || jour(new Date());
    garder(CLE_REG, r);

    /* La fiche conducteur : ouverte vide, elle fait apparaître le salarié
       dans l'écran de la flotte avec ses dates à renseigner, en rouge tant
       qu'il n'y en a aucune. */
    var conduit = /conducteur|conductrice|chauffeur|routier|livreur|coursier|cariste/i.test(net(d.emp));
    var C = lire(CLE_CONDUCTEURS, {});
    var ficheNeuve = false;
    if (conduit && !C[id]) { C[id] = {}; garder(CLE_CONDUCTEURS, C); ficheNeuve = true; }

    poser(id, { essai: d.essai, terme: d.terme });

    return { id: id, nouveau: neuf, complets: complets, fiche: ficheNeuve };
  }

  /* NOM ET PRÉNOM : QUI EST QUI.

     « Madame Lucie MARTIN » était coupé au premier espace : Lucie devenait le
     nom et MARTIN le prénom. Le nom de famille s'écrit presque toujours en
     capitales dans un registre ; quand rien ne le distingue, le premier mot
     fait le nom, comme avant. La civilité, elle, ne fait partie ni de l'un ni
     de l'autre. Relevé le 26 septembre 2026. */
  function couper(entier) {
    var t = net(entier).replace(/^\s*(madame|mademoiselle|monsieur|mme|mlle|m\.)\s+/i, "");
    var mots = t.split(/\s+/).filter(function (x) { return x; });
    if (!mots.length) return { nom: "", pre: "" };
    var capitales = mots.filter(function (m) {
      return m.length > 1 && m === m.toUpperCase() && /[A-ZÀ-Ý]/.test(m);
    });
    if (capitales.length && capitales.length < mots.length) {
      return { nom: capitales.join(" "),
        pre: mots.filter(function (m) { return capitales.indexOf(m) < 0; }).join(" ") };
    }
    return { nom: mots[0], pre: mots.slice(1).join(" ") };
  }

  global.EcheancesSalaries = {
    couper: couper,
    CLE: CLE_SUITES, idDe: idDe, poser: poser, suite: suite, poserDate: poserDate,
    echeances: echeances, inscrire: inscrire, plusMois: plusMois, plusJours: plusJours,
  };
})(typeof window !== "undefined" ? window : this);
