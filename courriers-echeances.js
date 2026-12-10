/* LES COURRIERS DES ÉCHÉANCES, PRÊTS D'AVANCE (10 décembre 2026).

   Demande de ce jour : « quand sa carte de séjour finit, hop, c'est relié et
   c'est automatiquement un courrier prêt. Quand c'est sa visite médicale, un
   courrier tout à fait prêt ou un e-mail. Quand c'est la FCO, un courrier est
   automatiquement fait. Il faut automatiser tout ça. »

   Ce fichier relie chaque échéance d'un salarié (celles que la page du salarié
   affiche déjà : flotte.js, echeances-salaries.js) à une lettre qui lui est
   adressée. La lettre se remplit seule : l'en-tête de l'entreprise, le nom,
   la civilité et l'adresse du salarié, la date de l'échéance. Ce que
   l'application ne peut pas savoir (la date d'une convocation, le centre de
   formation) reste entre crochets, et se saisit sur la page du courrier.

   Les articles cités ont été lus au relais Légifrance le 10 décembre 2026,
   deux lectures concordantes chacun :
     L. 8251-1  LEGIARTI000024197709  nul ne peut conserver à son service un
                étranger non muni du titre l'autorisant à exercer une activité
                salariée en France ;
     R. 4624-39 LEGIARTI000045677277  le temps des visites et examens médicaux
                est pris sur les heures de travail sans retenue de salaire, ou
                rémunéré comme temps de travail effectif ; le temps et les frais
                de transport sont pris en charge par l'employeur ;
     L. 6315-1  LEGIARTI000053279288  l'entretien de parcours professionnel,
                ses thèmes, et le fait qu'il ne porte pas sur l'évaluation du
                travail, qu'il se déroule pendant le temps de travail et donne
                lieu à un document dont une copie est remise au salarié.
   Les lettres sur le permis, la FCO et les cartes ne citent aucun texte : elles
   disent ce que l'entreprise attend et ce qu'elle fera, rien de plus.      */
(function (window) {
  "use strict";

  function net(s) { return String(s == null ? "" : s).trim(); }
  function sansAccent(s) {
    try { return net(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }
    catch (e) { return net(s).toLowerCase(); }
  }
  var MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  function dateLongue(v) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v || ""); if (!m) return "";
    var j = +m[3];
    return (j === 1 ? "1er" : j) + " " + MOIS[+m[2] - 1] + " " + m[1];
  }
  function v(x, ph) { return net(x) || "[" + ph + "]"; }

  /* Les phrases communes.

     DEUX CORRECTIONS DU 10 DÉCEMBRE 2026, APRÈS RELECTURE.
     - Une échéance déjà passée recevait une lettre écrite au futur (« arrive à
       expiration le 30 novembre 2026, merci de nous remettre avant cette
       date »). La lettre se met au passé quand la date est dépassée : c.passe.
     - « Vous êtes convoqué » s'écrivait aussi à une salariée : c.f dit le
       féminin, d'après la civilité de la fiche.
     Et la phrase sur le temps de la visite disait moins que R. 4624-39 : le
     temps est pris sur les heures de travail, ou, si la visite ne peut avoir
     lieu pendant ces heures, rémunéré comme temps de travail effectif. */
  function e(c) { return c && c.f ? "e" : ""; }
  var TEMPS_VISITE = "Le temps de cette visite est pris sur vos heures de travail, sans retenue de salaire, ou, si elle ne peut avoir lieu pendant vos heures de travail, il est rémunéré comme temps de travail effectif. Le temps et les frais de transport sont à la charge de l'entreprise (article R. 4624-39 du code du travail).";
  function sansVehicule(c) {
    return c.passe ? "Tant que ce document n'est pas à jour, nous ne pouvons plus vous confier de véhicule."
      : "Sans ce document à jour à cette date, nous ne pourrons plus vous confier de véhicule.";
  }
  function avant(c) { return c.passe ? "dès que possible" : "avant cette date"; }
  var CONVOCATION = [
    { id: "cDate", nom: "Date du rendez-vous", t: "date" },
    { id: "cHeure", nom: "Heure", t: "text", ph: "9 h 30" },
    { id: "cLieu", nom: "Lieu", t: "text", ph: "nom et adresse", depuis: "orgSanteTravail" }];
  /* « Renouvellement de la visite avec le médecin du travail » devient « visite
     avec le médecin du travail » : la phrase commence par « Votre ». */
  function libelleVisite(q) {
    var l = net(q).replace(/^renouvellement de la /i, "").replace(/^visite du m[ée]decin$/i, "visite avec le médecin du travail");
    l = l.charAt(0).toLowerCase() + l.slice(1);
    if (!/m[ée]decin/i.test(l)) l += " auprès du service de prévention et de santé au travail";
    return l;
  }
  function rendezVous(c) {
    return "Vous êtes convoqué" + e(c) + " le " + (c.cDate ? dateLongue(c.cDate) : "[date du rendez-vous]") + " à " + v(c.cHeure, "heure") + ", " + v(c.cLieu, "lieu") + ".";
  }

  /* Chaque échéance et sa lettre. « quoi » est l'intitulé de l'échéance tel
     que la page du salarié l'affiche ; le premier modèle qui le reconnaît
     écrit la lettre. */
  var MODELES = [
    { cle: "titre", re: /titre de s[e]jour|titre de travail/,
      objet: "Renouvellement de votre titre de séjour",
      corps: function (c) { return [
        "Votre titre de séjour, qui vous autorise à travailler en France, " + (c.passe ? "a expiré le " : "arrive à expiration le ") + dateLongue(c.date) + ".",
        "Nous vous remercions de nous remettre, " + avant(c) + ", la copie de votre nouveau titre ou, s'il n'est pas encore délivré, celle du récépissé de votre demande de renouvellement.",
        "Nous attirons votre attention sur ce point : la loi interdit à l'employeur de conserver à son service un salarié étranger qui n'est pas muni du titre l'autorisant à travailler (article L. 8251-1 du code du travail). " +
          (c.passe ? "Sans ce document, nous ne pouvons pas vous maintenir à votre poste." : "Sans ce document à la date d'expiration, nous ne pourrions pas vous maintenir à votre poste."),
        "Nous restons à votre disposition pour vous aider dans vos démarches."]; } },
    { cle: "visite-permis", re: /visite du permis/,
      objet: "Visite médicale pour votre permis de conduire",
      corps: function (c) { return [
        "La validité médicale de votre permis de conduire " + (c.passe ? "a pris fin le " : "prend fin le ") + dateLongue(c.date) + ".",
        "Merci de prendre " + (c.passe ? "sans attendre" : "dès maintenant") + " rendez-vous pour la visite médicale prévue pour le renouvellement de votre permis, puis de nous remettre la copie de votre permis à jour " + avant(c) + ".",
        sansVehicule(c)]; } },
    { cle: "echange-permis", re: /echange du permis/,
      objet: "Échange de votre permis de conduire étranger",
      corps: function (c) { return [
        "Votre permis de conduire étranger " + (c.passe ? "devait être échangé contre un permis français avant le " : "doit être échangé contre un permis français avant le ") + dateLongue(c.date) + ".",
        "Merci de déposer " + (c.passe ? "sans attendre" : "dès maintenant") + " votre demande d'échange, de nous remettre la copie du justificatif de dépôt, puis celle de votre nouveau permis.",
        c.passe ? "Tant que votre permis n'est pas reconnu, nous ne pouvons plus vous confier de véhicule." : "Sans permis reconnu à cette date, nous ne pourrons plus vous confier de véhicule."]; } },
    { cle: "permis", re: /^permis$/,
      objet: "Fin de validité de votre permis de conduire",
      corps: function (c) { return [
        "Votre permis de conduire " + (c.passe ? "n'est plus valable depuis le " : "arrive en fin de validité le ") + dateLongue(c.date) + ".",
        "Merci d'engager " + (c.passe ? "sans attendre" : "dès maintenant") + " les démarches de renouvellement, et de nous remettre la copie de votre nouveau permis " + avant(c) + ".",
        sansVehicule(c)]; } },
    { cle: "fco", re: /^fco$|formation continue/,
      objet: "Renouvellement de votre formation continue obligatoire (FCO)",
      champs: [{ id: "sDebut", nom: "Session du", t: "date" }, { id: "sFin", nom: "au", t: "date" },
        { id: "sLieu", nom: "Centre de formation", t: "text", ph: "nom et adresse du centre" }],
      corps: function (c) { return [
        "Votre formation continue obligatoire (FCO) " + (c.passe ? "est arrivée à échéance le " : "arrive à échéance le ") + dateLongue(c.date) + ".",
        "Nous vous avons inscrit" + e(c) + " à la session du " + (c.sDebut ? dateLongue(c.sDebut) : "[date de début]") + " au " + (c.sFin ? dateLongue(c.sFin) : "[date de fin]") + ", au centre " + v(c.sLieu, "nom et adresse du centre") + ".",
        "Merci de nous confirmer votre présence. " + (c.passe ? "Tant que votre formation n'est pas à jour, nous ne pouvons plus vous confier de véhicule." : "Sans formation à jour à cette date, nous ne pourrons plus vous confier de véhicule.")]; } },
    { cle: "carte-qualif", re: /carte de qualification/,
      objet: "Renouvellement de votre carte de qualification de conducteur",
      corps: function (c) { return [
        "Votre carte de qualification de conducteur " + (c.passe ? "a expiré le " : "expire le ") + dateLongue(c.date) + ".",
        "Merci de faire le nécessaire pour son renouvellement et de nous remettre la copie de la nouvelle carte " + avant(c) + ".",
        sansVehicule(c)]; } },
    { cle: "carte-cond", re: /^carte conducteur$|carte de conducteur/,
      objet: "Renouvellement de votre carte de conducteur",
      corps: function (c) { return [
        "Votre carte de conducteur, celle que vous insérez dans le chronotachygraphe, " + (c.passe ? "a expiré le " : "expire le ") + dateLongue(c.date) + ".",
        c.passe ? "Merci de faire sans attendre votre demande de renouvellement et de nous remettre la copie de la nouvelle carte dès sa réception."
          : "Merci de faire dès maintenant votre demande de renouvellement, pour recevoir la nouvelle carte avant cette date, et de nous en remettre la copie.",
        sansVehicule(c)]; } },
    { cle: "attestation", re: /attestation de conduite/,
      objet: "Renouvellement de votre attestation médicale de conduite",
      champs: CONVOCATION,
      corps: function (c) { return [
        "Votre attestation d'absence de contre-indication médicale à la conduite des équipements de travail, délivrée par le médecin du travail, " + (c.passe ? "n'est plus valable depuis le " : "n'est plus valable après le ") + dateLongue(c.date) + ".",
        rendezVous(c), TEMPS_VISITE,
        "Merci de nous prévenir sans attendre si vous ne pouvez pas vous y rendre."]; } },
    { cle: "visite", re: /visite (d'information|de prevention|du medecin|intermediaire|avec le medecin)|renouvellement de la visite/,
      objet: "Votre visite auprès du service de santé au travail",
      champs: CONVOCATION,
      corps: function (c) { return [
        "Votre " + libelleVisite(c.quoi) + (c.passe ? " devait avoir lieu au plus tard le " + dateLongue(c.date) + " : elle est à organiser sans attendre." : " doit avoir lieu au plus tard le " + dateLongue(c.date) + "."),
        rendezVous(c), TEMPS_VISITE,
        "Merci de nous prévenir sans attendre si vous ne pouvez pas vous y rendre."]; } },
    { cle: "entretien", re: /entretien de parcours/,
      objet: "Convocation à votre entretien de parcours professionnel",
      champs: [{ id: "cDate", nom: "Date de l'entretien", t: "date" }, { id: "cHeure", nom: "Heure", t: "text", ph: "10 h 00" },
        { id: "cLieu", nom: "Lieu", t: "text", ph: "bureau de la direction", depuis: "adresse" }],
      corps: function (c) { return [
        "Votre entretien de parcours professionnel " + (c.passe ? "devait avoir lieu avant le " : "doit avoir lieu avant le ") + dateLongue(c.date) + ". Nous vous y convions le " + (c.cDate ? dateLongue(c.cDate) : "[date de l'entretien]") + " à " + v(c.cHeure, "heure") + ", " + v(c.cLieu, "lieu") + ".",
        "Cet entretien est consacré à vos compétences et à leur évolution, à votre parcours, à vos besoins de formation et à vos souhaits d'évolution professionnelle. Il ne porte pas sur l'évaluation de votre travail (article L. 6315-1 du code du travail).",
        "Il se déroule pendant le temps de travail. Un document en sera rédigé, dont une copie vous sera remise."]; } },
    /* Le terme d'un contrat à durée déterminée a déjà sa lettre, dans Gérer :
       on y renvoie plutôt que d'en écrire une seconde. */
    { cle: "fin-cdd", re: /terme du contrat a duree determinee/, gerer: "fincdd",
      objet: "Fin de votre contrat à durée déterminée" }
  ];

  function modele(quoi) {
    var q = sansAccent(quoi);
    for (var i = 0; i < MODELES.length; i++) if (MODELES[i].re.test(q)) return MODELES[i];
    return null;
  }

  /* L'état d'un courrier, partagé entre appareils : une entrée par salarié,
     par échéance et par date d'échéance. Une échéance renouvelée a une
     nouvelle date : son courrier redevient à faire. */
  var CLE = "courriers-echeances";
  function idDe(sid, quoi, date) { return sid + "|" + (modele(quoi) || { cle: sansAccent(quoi) }).cle + "|" + date; }
  function etats() { try { return JSON.parse(localStorage.getItem(CLE) || "{}") || {}; } catch (e) { return {}; } }
  function etat(sid, quoi, date) { return etats()[idDe(sid, quoi, date)] || null; }
  function noter(sid, quoi, date, e) {
    var T = etats(); T[idDe(sid, quoi, date)] = e;
    try { localStorage.setItem(CLE, JSON.stringify(T)); } catch (x) {}
  }
  function adresse(sid, quoi, date) {
    var m = modele(quoi);
    if (m && m.gerer) return "gerer.html#" + m.gerer;
    return "courrier-echeance.html?s=" + encodeURIComponent(sid) + "&q=" + encodeURIComponent(quoi) + "&d=" + encodeURIComponent(date);
  }

  window.CourriersEcheances = { modele: modele, etat: etat, noter: noter, adresse: adresse, idDe: idDe, dateLongue: dateLongue, MODELES: MODELES };
})(window);
