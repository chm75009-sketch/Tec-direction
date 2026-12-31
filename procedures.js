/* LES PROCÉDURES DISCIPLINAIRES (10 décembre 2026). Voir procedures.html pour
   ce que la page fait et les textes qui fondent ses délais.

   Trois écrans, chacun à son adresse, pour que le retour du téléphone remonte
   d'un écran à la fois :
     procedures.html?s=<salarié>               ses procédures ;
     procedures.html?s=<salarié>&nouveau=1     engager une procédure ;
     procedures.html?s=<salarié>&p=<procédure> une procédure et ses lettres.

   Les procédures se gardent sous « procedures-salaries », une entrée par
   procédure : deux appareils en tiennent sans s'écraser (synchro.js). */
(function (window, document) {
  "use strict";
  var main = document.getElementById("main");
  function ech(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function net(s) { return String(s == null ? "" : s).trim(); }
  function lire(k, d) { try { var v = JSON.parse(localStorage.getItem(k) || "null"); return v == null ? d : v; } catch (e) { return d; } }
  function ecrire(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  var MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  var JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
  function enDate(v) {
    if (v instanceof Date) return v;
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v || ""); return m ? new Date(+m[1], +m[2] - 1, +m[3], 12) : null;
  }
  function iso(d) { d = enDate(d); return d ? d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0") : ""; }
  function dateLongue(v, avecJour) {
    var d = enDate(v); if (!d) return "";
    return (avecJour ? JOURS[d.getDay()] + " " : "") + (d.getDate() === 1 ? "1er" : d.getDate()) + " " + MOIS[d.getMonth()] + " " + d.getFullYear();
  }
  function jj(v) { var d = enDate(v); return d ? String(d.getDate()).padStart(2, "0") + "/" + String(d.getMonth() + 1).padStart(2, "0") + "/" + d.getFullYear() : ""; }
  function aujourdhui() { var d = new Date(); d.setHours(12, 0, 0, 0); return d; }
  function plusJours(d, n) { var x = new Date(enDate(d).getTime()); x.setDate(x.getDate() + n); return x; }
  /* LES DÉLAIS SE COMPTENT COMME DANS GÉRER (corrigé le 10 décembre 2026).

     La relecture du 10 décembre 2026 a relevé deux écarts avec les lettres de
     Gérer. Une convocation remise un lundi donnait l'entretien « au plus tôt
     le samedi » : le jour était compté au cinquième jour ouvrable, alors que
     la loi veut cinq jours ouvrables pleins entre la remise et l'entretien.
     Et un mois ajouté au 31 décembre tombait le 3 mars. Les fonctions sont
     désormais celles de gerer.html :
     - après n jours ouvrables : le jour qui suit le n-ième jour ouvrable,
       reporté au premier jour ouvrable ;
     - un mois après le 31 : le dernier jour du mois quand le quantième
       n'existe pas, et pour le délai d'un mois de L. 1332-2, un samedi, un
       dimanche ou un jour férié reporté au premier jour ouvrable suivant
       (R. 1332-3, LEGIARTI000018536885, lu deux fois le 10 décembre 2026). */
  function plusMois(d, n) {
    var x = new Date(enDate(d).getTime()), voulu = x.getDate();
    x.setMonth(x.getMonth() + n);
    if (x.getDate() < voulu) x.setDate(0);
    return x;
  }
  function ferie(d) { return !!(window.JoursFeries && window.JoursFeries.estFerie(d)); }
  /* Les jours ouvrables : tous, sauf le dimanche et les jours fériés. */
  function ouvrable(d) { return d.getDay() !== 0 && !ferie(d); }
  function prochainOuvrable(d) { var x = new Date(d.getTime()); while (!ouvrable(x)) x.setDate(x.getDate() + 1); return x; }
  function apresOuvrables(d, n) {
    var x = new Date(enDate(d).getTime()), c = 0;
    while (c < n) { x.setDate(x.getDate() + 1); if (ouvrable(x)) c++; }
    x.setDate(x.getDate() + 1);
    return prochainOuvrable(x);
  }
  function proroger(d) { var x = new Date(d.getTime()); while (x.getDay() === 0 || x.getDay() === 6 || ferie(x)) x.setDate(x.getDate() + 1); return x; }
  function joursDepuis(v) { var d = enDate(v); return d ? Math.round((aujourdhui() - d) / 864e5) : 0; }

  /* TROIS DONNÉES, POUR QUE DEUX APPAREILS NE S'ÉCRASENT PAS (10 décembre 2026).

     La relecture a montré qu'une procédure archivée sur un téléphone revenait
     « en cours » quand un autre, resté en retard, corrigeait son récit : le
     partage garde la version la plus récente de chaque entrée, et la
     procédure entière était une seule entrée. Elle est maintenant répartie :
     - « procedures-salaries » : ce qui est reproché, les dates, l'entretien ;
     - « procedures-lettres » : le suivi de chaque lettre, une entrée par
       lettre (« procédure|conv », « procédure|notif ») ;
     - « procedures-etat » : archivée ou non, la décision, l'inscription au
       registre.
     Une procédure écrite avant ce découpage est répartie à la première
     lecture. */
  var CLE = "procedures-salaries", CLE_L = "procedures-lettres", CLE_E = "procedures-etat";
  var MMS = "";
  var CHAMPS_ETAT = ["statut", "decision", "registre"];
  function migrer() {
    var T = lire(CLE, {}) || {}, L = lire(CLE_L, {}) || {}, E = lire(CLE_E, {}) || {}, change = false;
    Object.keys(T).forEach(function (id) {
      var P = T[id]; if (!P) return;
      if (P.lettres) {
        Object.keys(P.lettres).forEach(function (l) { if (!L[id + "|" + l]) L[id + "|" + l] = P.lettres[l]; });
        delete P.lettres; change = true;
      }
      CHAMPS_ETAT.forEach(function (k) {
        if (P[k] === undefined) return;
        E[id] = E[id] || {}; if (E[id][k] === undefined) E[id][k] = P[k];
        delete P[k]; change = true;
      });
    });
    if (change) { ecrire(CLE_L, L); ecrire(CLE_E, E); ecrire(CLE, T); }
  }
  function toutes() {
    migrer();
    var T = lire(CLE, {}) || {}, L = lire(CLE_L, {}) || {}, E = lire(CLE_E, {}) || {}, out = {};
    Object.keys(T).forEach(function (id) {
      if (!T[id]) return;
      var P = JSON.parse(JSON.stringify(T[id]));
      P.lettres = {};
      Object.keys(L).forEach(function (k) { var i = k.lastIndexOf("|"); if (k.slice(0, i) === id && L[k]) P.lettres[k.slice(i + 1)] = L[k]; });
      var e = E[id] || {};
      CHAMPS_ETAT.forEach(function (k) { if (e[k] !== undefined) P[k] = e[k]; });
      out[id] = P;
    });
    return out;
  }
  function garder(P) {
    var T = lire(CLE, {}) || {}, c = {};
    Object.keys(P).forEach(function (k) { if (k !== "lettres" && CHAMPS_ETAT.indexOf(k) < 0) c[k] = P[k]; });
    c.maj = new Date().toISOString(); T[P.id] = c; ecrire(CLE, T);
  }
  function garderEtat(P) {
    var E = lire(CLE_E, {}) || {}, e = {};
    CHAMPS_ETAT.forEach(function (k) { if (P[k] !== undefined) e[k] = P[k]; });
    E[P.id] = e; ecrire(CLE_E, E);
  }
  function garderLettre(P, l) {
    var L = lire(CLE_L, {}) || {};
    L[P.id + "|" + l] = (P.lettres || {})[l]; ecrire(CLE_L, L);
  }
  function oter(id) {
    var T = lire(CLE, {}) || {}, L = lire(CLE_L, {}) || {}, E = lire(CLE_E, {}) || {};
    delete T[id]; delete E[id];
    Object.keys(L).forEach(function (k) { if (k.slice(0, k.lastIndexOf("|")) === id) delete L[k]; });
    ecrire(CLE, T); ecrire(CLE_L, L); ecrire(CLE_E, E);
  }

  /* Les procédures et leurs lettres. Celles de Gérer (avertissement, mise à
     pied, licenciement) s'y écrivent ; le rappel à l'ordre, la mise en garde
     et le blâme, que Gérer n'a pas, s'écrivent ici même (« interne »), comme
     dans le dossier du personnel de Nomos. Ajoutés le 10 décembre 2026, après
     la relecture. */
  var TYPES = {
    /* LE RAPPEL RESTE NEUTRE, LA MISE EN GARDE COMPTE COMME UNE SANCTION
       (seconde relecture du 10 décembre 2026). La lettre de rappel reprenait
       le récit de la faute, ce que sa propre note déconseille : elle ne
       rappelle plus que les règles. La mise en garde, qui reproche des faits,
       est traitée comme une sanction : portée au registre, dans les deux mois. */
    rappel: { titre: "Rappel à l'ordre", sous: "rappel des règles, sans reproche", interne: true, lettres: ["notif"],
      note: "La lettre rappelle les règles du poste sans reprendre le récit des faits : un écrit qui reproche une faute peut être regardé comme une sanction, puisque constitue une sanction toute mesure, autre que les observations verbales, prise à la suite d'un agissement considéré comme fautif (L. 1331-1). Le récit reste dans la procédure." },
    garde: { titre: "Mise en garde", sous: "une lettre, traitée comme une sanction", interne: true, lettres: ["notif"], nature: "miseengarde",
      note: "Une mise en garde écrite reproche des faits : elle peut être regardée comme une sanction (L. 1331-1). Elle est donc traitée comme telle : faite dans les deux mois qui suivent la connaissance des faits (L. 1332-4) et portée au registre des sanctions une fois remise." },
    avert: { titre: "Avertissement", sous: "une lettre, sans entretien", doc: "avert", lettres: ["notif"], nature: "avertissement" },
    blame: { titre: "Blâme", sous: "une lettre, sans entretien", interne: true, lettres: ["notif"], nature: "blame",
      note: "Le blâme est une sanction : vérifiez que votre règlement intérieur le prévoit, et notifiez-le dans les deux mois qui suivent la connaissance des faits (L. 1332-4)." },
    miseapied: { titre: "Mise à pied disciplinaire", sous: "convocation, entretien, notification", doc: "miseapied", lettres: ["conv", "notif"], nature: "miseapied", entretien: true },
    conservatoire: { titre: "Mise à pied conservatoire", sous: "effet immédiat, puis la décision", doc: "conservatoire", lettres: ["conv", "notif"], entretien: true, decision: true },
    faute: { titre: "Licenciement pour faute", sous: "convocation, entretien, notification", doc: "faute", lettres: ["conv", "notif"], nature: "licenciement", entretien: true, cinqJours: true }
  };
  function nomLettre(P, l) {
    if (l === "conv") return P.type === "conservatoire" ? "Mise à pied conservatoire et convocation" : "Convocation à l'entretien préalable";
    if (P.type === "avert") return "Lettre d'avertissement";
    if (P.type === "rappel") return "Lettre de rappel à l'ordre";
    if (P.type === "garde") return "Lettre de mise en garde";
    if (P.type === "blame") return "Lettre de blâme";
    if (P.type === "miseapied") return "Notification de la mise à pied";
    if (P.type === "faute") return "Notification du licenciement";
    return P.decision === "faute" ? "Notification du licenciement" : (P.decision === "miseapied" ? "Notification de la mise à pied" : "Notification de la décision");
  }

  /* LES GRIEFS DU TRANSPORT (10 décembre 2026, liste complétée le même jour à
     la demande : « regarde sur Nomos ce qu'on a fait, un certain nombre de
     griefs parmi lesquels on peut choisir, avec la possibilité d'autres, mais
     adapté au transport, le maximum possible »). Les catégories de Nomos
     (horaires, consignes, comportement, biens, sécurité), plus celles du
     métier : carte conducteur, temps de conduite, clientèle et livraisons,
     conduite, véhicule, chargement, documents de bord, carburant, ADR.
     Chaque ligne : ce que l'on choisit dans la liste, puis ce que le poste
     impose, dans la phrase « votre poste impose notamment » de la lettre. Ce
     sont des règles de l'entreprise, pas des citations de textes, et elles
     s'adressent au salarié : « votre carte », jamais « sa carte ». « Autre »
     permet d'écrire un grief à la main. */
  /* La première rubrique reprend, dans ses mots et dans son ordre, la liste
     donnée par l'utilisatrice le 10 décembre 2026 ; la deuxième détaille la
     carte conducteur, cas par cas (« ça c'est très important »), d'après les
     documents remis aux conducteurs le 24 novembre 2026. */
  var REGLES = [
    { g: "Les griefs les plus fréquents", l: [
      ["Excès de vitesse", "le respect des limitations de vitesse"],
      ["Non-respect des distances de sécurité", "le respect des distances de sécurité"],
      ["Franchissement de feu rouge ou de stop", "le respect des feux rouges et des panneaux stop"],
      ["Dépassement interdit", "le respect des interdictions de dépasser"],
      ["Refus de priorité", "le respect des règles de priorité"],
      ["Utilisation du téléphone au volant", "l'interdiction d'utiliser votre téléphone en conduisant"],
      ["Non-port de la ceinture de sécurité", "le port de la ceinture de sécurité"],
      ["Dépassement des temps de conduite", "le respect des temps de conduite"],
      ["Non-respect des temps de pause et de repos", "le respect des temps de pause et de repos"],
      ["Manipulation ou falsification du chronotachygraphe", "l'interdiction de toute manipulation ou falsification du chronotachygraphe ou de ses données"],
      ["Conduite sans carte conducteur ou avec une carte périmée", "la conduite avec votre carte conducteur insérée et en cours de validité"],
      ["Conduite sous l'emprise de l'alcool", "l'interdiction de conduire sous l'emprise de l'alcool"],
      ["Conduite sous l'emprise de stupéfiants", "l'interdiction de conduire sous l'emprise de stupéfiants"],
      ["Refus de se soumettre à un dépistage", "le respect des contrôles d'alcoolémie et de dépistage prévus par le règlement intérieur"],
      ["Conduite avec un permis suspendu, retiré ou périmé", "la détention d'un permis de conduire valable pour le véhicule conduit"],
      ["Défaut de FIMO / FCO à jour", "la détention d'une FIMO ou d'une FCO à jour"],
      ["Défaut d'arrimage ou arrimage défectueux", "l'arrimage correct du chargement avant tout départ"],
      ["Surcharge du véhicule ou dépassement de gabarit", "le respect des charges autorisées et du gabarit du véhicule"],
      ["Avarie, casse ou perte de marchandise par négligence", "le soin apporté à la marchandise transportée jusqu'à sa livraison"],
      ["Vol de marchandise ou de carburant", "le respect des marchandises confiées et des biens de l'entreprise, carburant compris"],
      ["Erreur de livraison ou retard injustifié de livraison", "la livraison au bon destinataire, à l'heure prévue"],
      ["Non-respect de la chaîne du froid", "le respect des températures exigées pour la marchandise transportée"],
      ["Non-respect des règles ADR (matières dangereuses)", "le respect des règles du transport de matières dangereuses (ADR)"],
      ["Dégradation volontaire ou par négligence du véhicule ou des équipements", "le soin apporté au véhicule et aux équipements confiés"],
      ["Absence de vérification du véhicule avant le départ", "la vérification du véhicule avant chaque départ"],
      ["Non-signalement d'une panne, d'un voyant ou d'un accrochage", "le signalement immédiat à la direction de toute panne, de tout voyant d'alerte et de tout accrochage"],
      ["Mauvaise utilisation des équipements (hayon, groupe froid, sangles)", "l'utilisation correcte des équipements : hayon, groupe froid, sangles"],
      ["Refus d'exécuter une mission ou une consigne légitime", "l'exécution des missions et des consignes données par la direction"],
      ["Non-respect de l'itinéraire imposé", "le respect de l'itinéraire fixé par la direction"],
      ["Non-port des équipements de protection individuelle (EPI)", "le port des équipements de protection individuelle fournis"],
      ["Oubli, perte ou mauvaise tenue des documents de transport (CMR, lettre de voiture)", "la tenue et la présence à bord des documents de transport : CMR, lettre de voiture"],
      ["Retards répétés à la prise de poste", "le respect de vos horaires de prise de poste"],
      ["Absences injustifiées", "la justification de toute absence"],
      ["Abandon de poste", "la présence à votre poste pendant toute la durée du service"],
      ["Non-prévenance en cas d'absence ou de retard", "l'information de la direction avant la prise de poste en cas d'absence ou de retard"],
      ["Insubordination ou refus d'obéissance", "l'exécution des consignes données par la direction"],
      ["Comportement agressif, insultes ou menaces envers les clients, collègues ou la hiérarchie", "l'interdiction de tout comportement agressif, de toute insulte et de toute menace"],
      ["Atteinte à l'image de marque de l'entreprise", "le respect de l'image de marque de l'entreprise"],
      ["Usage personnel non autorisé du véhicule de l'entreprise", "l'interdiction d'utiliser le véhicule de l'entreprise à des fins personnelles"],
      ["Utilisation frauduleuse de la carte carburant ou du badge télépéage", "l'usage de la carte carburant et du badge télépéage pour les seuls besoins de l'entreprise"],
      ["Non-déclaration d'une infraction ou d'un retrait de points/permis", "la déclaration à la direction de toute infraction et de tout retrait de points ou de permis"],
      ["Fausse déclaration d'accident ou d'arrêt de travail", "la sincérité de vos déclarations d'accident et d'arrêt de travail"]]},
    { g: "Carte conducteur et chronotachygraphe", l: [
      ["Carte non insérée au départ", "l'insertion de votre carte conducteur dans le chronotachygraphe avant tout départ"],
      ["Carte non insérée dès la prise en charge du véhicule", "l'insertion de votre carte dès que vous prenez en charge le véhicule, chaque jour de conduite"],
      ["Carte oubliée et départ quand même", "la vérification, avant chaque départ, que votre carte est présente et fonctionne, et l'interdiction de partir sans elle"],
      ["Conduite sans carte conducteur", "l'interdiction de conduire sans carte conducteur insérée"],
      ["Carte insérée en cours de route seulement", "l'insertion de votre carte avant le premier mouvement du véhicule"],
      ["Carte insérée dans la mauvaise fente (équipage)", "l'insertion de votre carte dans la bonne fente du chronotachygraphe en conduite en équipage"],
      ["Carte retirée en cours de journée", "le maintien de votre carte dans le chronotachygraphe jusqu'à la fin de votre journée de travail"],
      ["Carte retirée pour faire autre chose que conduire", "le maintien de votre carte insérée et le changement d'activité par le bouton du chronotachygraphe"],
      ["Carte retirée pendant une pause ou un chargement", "le maintien de votre carte insérée pendant les pauses, les chargements et les déchargements"],
      ["Carte retirée pour masquer une infraction", "l'interdiction de retirer votre carte pour dissimuler un temps de conduite ou de travail"],
      ["Carte laissée dans le véhicule à la fin du service", "la garde de votre carte conducteur sur vous à la fin du service"],
      ["Sélecteur d'activité mal positionné", "la sélection de l'activité réellement exercée : conduite, autre travail, disponibilité, repos"],
      ["Repos sélectionné pendant une activité professionnelle", "l'interdiction de sélectionner « pause ou repos » pendant une activité professionnelle"],
      ["Saisie manuelle non faite", "la saisie manuelle des activités qui n'ont pas été enregistrées automatiquement"],
      ["Saisie manuelle inexacte", "la saisie manuelle fidèle de vos activités réelles"],
      ["Saisie manuelle utilisée pour couvrir une conduite sans carte", "l'interdiction d'utiliser la saisie manuelle pour régulariser une conduite sans carte"],
      ["Symbole du pays non saisi au passage d'une frontière", "la saisie du symbole du pays au franchissement d'une frontière"],
      ["Utilisation de la carte d'un autre conducteur", "l'usage exclusif de votre propre carte conducteur"],
      ["Prêt de sa carte à un autre conducteur", "l'interdiction de confier votre carte conducteur à quiconque"],
      ["Détention de plusieurs cartes conducteur", "la détention d'une seule carte conducteur, la vôtre"],
      ["Falsification ou altération de la carte conducteur", "l'interdiction de toute falsification ou altération de votre carte conducteur"],
      ["Manipulation du chronotachygraphe (aimant, coupure, dispositif)", "l'interdiction de toute manipulation du chronotachygraphe ou de ses données"],
      ["Effacement ou modification des données", "l'interdiction d'effacer ou de modifier les données de la carte ou du chronotachygraphe"],
      ["Perte de la carte non signalée", "le signalement immédiat à la direction de la perte de votre carte"],
      ["Vol de la carte non signalé", "le signalement immédiat à la direction du vol de votre carte"],
      ["Carte endommagée ou défaillante non signalée", "le signalement immédiat de toute carte endommagée ou défaillante"],
      ["Panne du chronotachygraphe non signalée", "le signalement immédiat de toute panne ou anomalie du chronotachygraphe"],
      ["Remplacement de la carte non demandé sous 7 jours", "la demande de remplacement de votre carte dans les sept jours civils qui suivent sa perte, son vol ou sa panne"],
      ["Conduite sans carte au-delà de 15 jours", "l'interdiction de conduire sans carte au-delà de la période permise"],
      ["Tickets non imprimés au départ et à l'arrivée", "l'impression d'un ticket au départ et à l'arrivée quand la carte ne peut pas être utilisée"],
      ["Tickets non complétés ou non signés", "l'inscription de votre nom, de votre numéro de carte ou de permis et de vos activités sur les tickets, et leur signature"],
      ["Relevé manuscrit de l'activité non établi", "l'établissement du relevé manuscrit de votre activité quand la carte n'est pas insérée"],
      ["Formulaire de signalement de carte non rempli", "le remplissage du formulaire de signalement de carte dès qu'un problème de carte survient"],
      ["Reprise de la conduite sans accord de la direction", "l'accord de la direction avant de reprendre la conduite après un problème de carte"],
      ["Renouvellement de carte non demandé à temps", "la demande de renouvellement de votre carte avant son expiration"],
      ["Carte conducteur périmée non signalée", "le signalement à la direction de l'expiration de votre carte conducteur"],
      ["Conduite avec une carte périmée", "la détention d'une carte conducteur en cours de validité"],
      ["Carte non remise pour le téléchargement", "la remise de votre carte à la direction pour le téléchargement de ses données, aux dates demandées"],
      ["Données de la journée et des 56 jours non présentables", "la présentation, lors d'un contrôle, des informations de la journée en cours et des cinquante-six jours précédents"],
      ["Tickets ou justificatifs non conservés", "la conservation de vos tickets imprimés et de vos justificatifs"],
      ["Absence de carte constatée lors d'un contrôle", "la présence de votre carte insérée à tout moment de la conduite, y compris lors d'un contrôle"],
      ["Contrôle routier non signalé", "le signalement immédiat à la direction de tout contrôle, routier ou en entreprise, et de son résultat"],
      ["Procès-verbal de contrôle non transmis", "la remise sans délai à la direction du procès-verbal et de tout document remis par le contrôleur"],
      ["Refus de coopérer lors d'un contrôle", "la coopération avec les agents de contrôle et la présentation de vos justificatifs"]]},
    { g: "Temps de conduite, pauses et repos", l: [
      ["Temps de conduite hebdomadaire dépassé", "le respect du temps de conduite hebdomadaire et sur deux semaines"],
      ["Pause non prise après 4 h 30 de conduite", "la prise d'une pause après quatre heures trente de conduite"],
      ["Pause prise dans le mauvais ordre ou trop courte", "le respect de la durée et de l'ordre des pauses fractionnées"],
      ["Repos journalier insuffisant", "le respect du temps de repos journalier"],
      ["Repos hebdomadaire insuffisant", "le respect du temps de repos hebdomadaire"],
      ["Amplitude de travail dépassée", "le respect de l'amplitude de votre journée de travail"],
      ["Demande d'un client de dépasser les temps acceptée", "le refus de toute demande de dépasser vos temps de conduite, et l'information de la direction"]]},
    { g: "Horaires et présence", l: [
      ["Retard à la prise de poste", "le respect de vos horaires de prise de poste"],
      ["Départ avant la fin du service sans autorisation", "l'accord préalable de la direction pour tout départ anticipé"],
      ["Pause prolongée ou prise sans accord", "le respect des horaires et de la durée des pauses"],
      ["Arrêt maladie non transmis à temps", "l'envoi de votre arrêt de travail à l'employeur dans les 48 heures"],
      ["Heures ou activités déclarées fausses", "la déclaration exacte de vos heures et de vos activités"],
      ["Absence à une visite médicale ou une formation", "la présence aux visites médicales et aux formations pour lesquelles vous êtes convoqué"],
      ["Retour au dépôt sans autorisation avant la fin de la tournée", "l'accord de la direction avant tout retour anticipé au dépôt"],
      ["Prise de service sans être en état de conduire (fatigue)", "une prise de service en état de conduire, reposé"]]},
    { g: "Consignes et obéissance", l: [
      ["Détour ou arrêt non autorisé", "l'interdiction de tout détour ou arrêt non justifié par la mission"],
      ["Consignes de la fiche cabine non respectées", "le respect des consignes de la fiche cabine remise par l'entreprise"],
      ["Non-respect du règlement intérieur", "le respect du règlement intérieur"],
      ["Travail mal fait ou négligé", "l'exécution soignée et complète des missions confiées"],
      ["Injoignable pendant le service", "votre joignabilité par la direction pendant le service"],
      ["Incident non signalé à la direction", "le signalement immédiat à la direction de tout incident survenu pendant la mission"],
      ["Terminal ou application de suivi non utilisé", "l'utilisation du terminal ou de l'application de suivi des livraisons fournis"],
      ["Informations de l'entreprise divulguées", "la discrétion sur les informations de l'entreprise et de ses clients"],
      ["Dénigrement de l'entreprise (réseaux sociaux)", "la loyauté envers l'entreprise, y compris sur les réseaux sociaux"]]},
    { g: "Clientèle et livraisons", l: [
      ["Comportement incorrect envers un client", "un comportement courtois envers la clientèle"],
      ["Retard de livraison non signalé", "le signalement immédiat de tout retard de livraison"],
      ["Livraison non effectuée ou incomplète", "l'exécution complète des livraisons confiées"],
      ["Bons de livraison non signés ou non rapportés", "la remise des bons de livraison signés à la direction"],
      ["Réserves non portées sur le bon de livraison", "l'inscription des réserves sur le bon de livraison en cas de dommage ou de manquant"],
      ["Consignes du client non respectées", "le respect des consignes du client sur son site"],
      ["Plainte d'un client", "un service irréprochable auprès de la clientèle"],
      ["Encaissement ou somme remise par un client non reversée", "la remise à l'entreprise de toute somme reçue d'un client"]]},
    { g: "Conduite et sécurité routière", l: [
      ["Conduite dangereuse", "une conduite prudente et respectueuse du code de la route"],
      ["Filmer ou diffuser en conduisant", "l'interdiction de filmer ou de diffuser des images pendant la conduite"],
      ["Conduite sous médicament contre-indiqué", "l'information de la direction et l'arrêt de la conduite en cas de traitement contre-indiqué avec la conduite"],
      ["Personne étrangère à l'entreprise à bord", "l'interdiction de prendre à bord une personne étrangère à l'entreprise"],
      ["Stationnement interdit ou dangereux", "le respect des règles de stationnement"],
      ["Accident non déclaré", "la déclaration immédiate de tout accident à la direction"],
      ["Constat amiable non rempli", "la rédaction d'un constat amiable en cas d'accident"],
      ["FIMO ou FCO périmée non signalée", "le signalement à la direction de l'expiration de votre FIMO ou FCO"]]},
    { g: "Véhicule, entretien et matériel", l: [
      ["Contrôle du véhicule au retour non fait", "la vérification du véhicule au retour et le signalement de toute anomalie"],
      ["Dégât non déclaré", "la déclaration immédiate de tout dégât causé ou constaté sur le véhicule"],
      ["Véhicule rendu sale ou en désordre", "la restitution du véhicule propre et rangé"],
      ["Véhicule mal stationné ou non verrouillé", "le stationnement du véhicule dans un lieu sûr, verrouillé"],
      ["Clés ou documents du véhicule perdus", "la garde des clés et des documents du véhicule"],
      ["Fumer dans le véhicule", "l'interdiction de fumer et de vapoter dans le véhicule"],
      ["Matériel de l'entreprise dégradé ou perdu", "le soin apporté au matériel confié : transpalette, sangles, téléphone, terminal"],
      ["Matériel non restitué", "la restitution du matériel de l'entreprise à la fin de la mission"],
      ["Attelage mal fait ou non vérifié", "la vérification de l'attelage avant tout départ"],
      ["Remorque ou semi-remorque non vérifiée", "la vérification de la remorque avant tout départ : feux, pneus, freins, fermetures"],
      ["Portes de la caisse ou bâche non fermées", "la fermeture des portes et de la bâche avant de rouler"],
      ["Hayon laissé ouvert ou déployé en roulant", "le relevage et le verrouillage du hayon avant de rouler"],
      ["Véhicule rendu sans le plein ou sur la réserve", "la restitution du véhicule avec le carburant demandé par l'entreprise"]]},
    { g: "Chargement et marchandises", l: [
      ["Marchandise manquante ou non contrôlée au chargement", "le contrôle de la marchandise au chargement et la signalisation de tout écart"],
      ["Plombs ou scellés non contrôlés", "le contrôle des plombs et des scellés au chargement et à la livraison"],
      ["Palettes ou supports non rapportés", "le retour au dépôt des palettes et des supports de charge"],
      ["Marchandise laissée sans surveillance", "la surveillance du véhicule et de son chargement"],
      ["Livraison sans contrôle du destinataire", "la remise de la marchandise au seul destinataire prévu, contre signature"]]},
    { g: "Documents et formalités", l: [
      ["Documents de bord absents", "la présence à bord des documents exigés : lettre de voiture, copie de licence, certificat d'immatriculation, assurance"],
      ["Permis, FIMO ou FCO non présentés", "la présentation de votre permis, de votre carte de qualification et de votre carte conducteur lors des contrôles"],
      ["Documents demandés par l'entreprise non fournis", "la remise à l'entreprise des documents demandés : permis, titres, attestations"],
      ["Feuille de route ou relevé d'activité non rendu", "la remise de votre feuille de route et de vos relevés d'activité"],
      ["Document falsifié", "l'interdiction de toute falsification de document"]]},
    { g: "Carburant, frais et biens de l'entreprise", l: [
      ["Plein non justifié", "la justification de chaque plein de carburant"],
      ["Note de frais inexacte", "la déclaration exacte de vos frais professionnels"],
      ["Péage ou parking non justifié", "la justification des frais de péage et de stationnement"],
      ["Vol ou détournement", "le respect des biens et des fonds de l'entreprise"],
      ["Gaspillage de carburant (moteur au ralenti)", "une conduite économe et l'arrêt du moteur à l'arrêt"]]},
    { g: "Comportement", l: [
      ["Manque de respect envers un collègue", "un comportement correct et respectueux envers vos collègues"],
      ["Manque de respect envers la direction", "un comportement correct et respectueux envers la direction"],
      ["Manque de respect envers un exploitant", "un comportement correct et respectueux envers les exploitants"],
      ["Propos ou gestes déplacés (harcèlement)", "l'interdiction de tout propos ou geste constitutif de harcèlement"],
      ["Propos discriminatoires", "l'interdiction de tout propos discriminatoire"],
      ["Dispute pendant le service", "le maintien d'un climat de travail serein"]]},
    { g: "Sécurité au travail et prévention", l: [
      ["Consigne de sécurité non respectée", "le respect des consignes de sécurité, notamment au chargement et au déchargement"],
      ["Consignes de sécurité d'un site client non respectées", "le respect des protocoles de sécurité des sites de chargement et de livraison"],
      ["Accident du travail non signalé", "le signalement immédiat de tout accident ou incident"],
      ["Conduite d'un engin sans autorisation", "l'interdiction de conduire un engin sans autorisation de conduite"],
      ["Fumer dans les locaux ou sur un site", "l'interdiction de fumer et de vapoter dans les locaux et sur les sites"]]},
    { g: "Matières dangereuses (ADR)", l: [
      ["Documents ADR absents", "la présence à bord du document de transport et des consignes écrites pour les matières dangereuses"],
      ["Équipements ADR absents ou incomplets", "la présence et le bon état des équipements exigés pour les matières dangereuses"],
      ["Transport ADR sans formation à jour", "la détention d'une formation à jour pour le transport de matières dangereuses"],
      ["Signalisation ADR non mise", "la mise en place de la signalisation du véhicule pour les matières dangereuses"]]},
    { g: "Tenue et hygiène", l: [
      ["Tenue de travail non portée", "le port de la tenue de travail fournie"],
      ["Tenue négligée devant les clients", "une tenue correcte et propre devant la clientèle"],
      ["Règles d'hygiène des sites alimentaires non respectées", "le respect des règles d'hygiène des sites alimentaires livrés"]]}
  ];

  var HEURES = [""]; for (var h = 6; h <= 20; h++) { HEURES.push(h + " h 00"); if (h < 20) HEURES.push(h + " h 30"); }

  var Q = new URLSearchParams(location.search), SID = Q.get("s") || "", PID = Q.get("p") || "";
  function salaries() { try { return window.Flotte.salaries(true) || []; } catch (e) { return []; } }
  var SAL = salaries().filter(function (s) { return s.id === SID; })[0] || null;
  var profil = {}; try { profil = (window.Profil && window.Profil.lire) ? (window.Profil.lire() || {}) : lire("profil-entreprise", {}); } catch (e) { profil = {}; }
  var LIEU = net(profil.adresse) ? "au siège de la société, " + net(profil.adresse) : "";
  /* La barre bleue du haut (sans-cache.js, site du client) dit que la page
     suivante arrive, aussi pour ce qui change de page par le script. */
  function ouvrir(url) { try { if (window.Ouverture) window.Ouverture.montrer(); } catch (e) {} location.href = url; }
  function aller(q) { ouvrir("procedures.html?" + q); }

  /* ─────────────────────── l'état d'une lettre ─────────────────────── */
  var ETAPES = {
    a_remettre: ["À remettre au salarié", "o"], main_remise: ["Remise en main propre : signée ?", "o"],
    inserer_signee: ["À ranger : la lettre signée", "o"], inserer_depot: ["À ranger : l'avis de dépôt du recommandé", "o"],
    arrivee: ["Recommandé envoyé, en attente", "o"], inserer_ar: ["À ranger : l'accusé de réception", "o"],
    inserer_avis_passage: ["À ranger : l'avis de passage", "o"], inserer_enveloppe: ["À ranger : l'enveloppe revenue", "o"],
    signee: ["Remise en main propre, signée", "v"], recue: ["Reçue : accusé de réception", "v"], notifiee: ["Notifiée : pli non réclamé", "v"]
  };
  var FINIES = ["signee", "recue", "notifiee"];
  function suivi(P, l) { P.lettres = P.lettres || {}; var s = P.lettres[l] = P.lettres[l] || {}; s.etape = s.etape || "a_remettre"; s.pieces = s.pieces || []; s.hist = s.hist || []; return s; }
  function finie(P, l) { return FINIES.indexOf(suivi(P, l).etape) >= 0; }
  function enRetard(s) {
    var j = joursDepuis(s.maj || ""), e = s.etape;
    return (e === "arrivee" && j > 15) || (["a_remettre", "main_remise", "inserer_signee"].indexOf(e) >= 0 && j > 7);
  }
  function lettreEnCours(P) {
    var T = TYPES[P.type]; for (var i = 0; i < T.lettres.length; i++) if (!finie(P, T.lettres[i])) return T.lettres[i];
    return null;
  }
  function resume(P) {
    if (P.statut === "archivee") return ["Archivée", "g"];
    var l = lettreEnCours(P);
    if (!l) return ["Terminée" + (P.registre ? ", portée au registre des sanctions" : ""), "v"];
    var s = suivi(P, l);
    if (!s.ecrite && s.etape === "a_remettre") return [nomLettre(P, l) + " : à écrire", "o"];
    return [nomLettre(P, l) + " : " + ETAPES[s.etape][0].toLowerCase(), enRetard(s) ? "r" : ETAPES[s.etape][1]];
  }

  /* ─────────────────────── les délais ─────────────────────── */
  function delais(P) {
    var T = TYPES[P.type], L = [], alertes = [];
    var conn = enDate(P.connaissance) || enDate(P.faits);
    var premiere = T.lettres[0], s1 = suivi(P, premiere);
    if (conn) {
      var lim = plusMois(conn, 2);
      L.push([T.entretien ? "Convoquer au plus tard le" : "Notifier au plus tard le", dateLongue(lim, true), "deux mois après la connaissance des faits (L. 1332-4)", !finie(P, premiere) && aujourdhui() > lim]);
      if (!finie(P, premiere) && !s1.date_envoi && !s1.date_remise && aujourdhui() > lim)
        alertes.push("Le délai de deux mois est dépassé depuis le " + dateLongue(lim) + " : aucune poursuite ne peut plus être engagée sur ces seuls faits (L. 1332-4), sauf poursuites pénales engagées dans le même délai.");
    }
    if (T.entretien) {
      var remiseConv = enDate(s1.date_remise || s1.date_presentation);
      /* La mise à pied conservatoire peut finir en licenciement : la décision
         ne se connaît qu'après l'entretien, trop tard pour fixer celui-ci. Le
         délai de cinq jours y est donc tenu par précaution, dès la
         convocation (relecture du 10 décembre 2026). */
      if (T.cinqJours || P.type === "conservatoire") {
        var pourQuoi = P.type === "conservatoire" && P.decision !== "faute" ? ", tenu par précaution si un licenciement est envisagé" : "";
        if (remiseConv) L.push(["Entretien au plus tôt le", dateLongue(apresOuvrables(remiseConv, 5), true), "cinq jours ouvrables pleins après la remise ou la présentation de la convocation (L. 1232-2" + pourQuoi + ")"]);
        else L.push(["Entretien", "cinq jours ouvrables au moins après la remise", "le délai court de la remise en main propre ou de la présentation du recommandé (L. 1232-2)"]);
        if (remiseConv && enDate(P.eDate) && enDate(P.eDate) < apresOuvrables(remiseConv, 5))
          alertes.push("L'entretien du " + dateLongue(P.eDate) + " est fixé moins de cinq jours ouvrables après la remise de la convocation (L. 1232-2) : il faut le reporter au " + dateLongue(apresOuvrables(remiseConv, 5)) + " au plus tôt.");
      }
      if (enDate(P.eDate)) {
        var tot = apresOuvrables(P.eDate, 2), tard = proroger(plusMois(P.eDate, 1));
        L.push(["Notification entre le", dateLongue(tot, true) + " et le " + dateLongue(tard, true), "deux jours ouvrables pleins au moins, un mois au plus après le jour fixé pour l'entretien (L. 1332-2, R. 1332-3)", !finie(P, "notif") && aujourdhui() > tard]);
        var sn = suivi(P, "notif");
        /* Une notification envoyée ou remise trop tôt se dit (relecture du
           10 décembre 2026 : un recommandé noté la veille du premier jour
           possible passait sans un mot). */
        var parti = enDate(sn.date_envoi || sn.date_remise);
        if (parti && parti < tot)
          alertes.push("La notification est partie le " + dateLongue(parti) + ", avant le " + dateLongue(tot) + " : la sanction ne peut intervenir moins de deux jours ouvrables après le jour fixé pour l'entretien (L. 1332-2).");
        if (!finie(P, "notif") && !sn.date_envoi && !sn.date_remise && aujourdhui() > tard)
          alertes.push("Le délai d'un mois après l'entretien est dépassé depuis le " + dateLongue(tard) + " : la sanction ne peut plus être notifiée (L. 1332-2).");
      }
    }
    return { L: L, alertes: alertes };
  }

  /* ─────────────────────── la lettre de Gérer, déjà remplie ─────────────────────── */
  function griefs(P) {
    var t = net(P.recit);
    var R = (P.regles || []).map(function (r) { return r.t; });
    if (R.length === 1) t += (t ? "\n" : "") + "Nous vous rappelons que votre poste impose " + R[0] + ".";
    else if (R.length > 1) t += (t ? "\n" : "") + "Nous vous rappelons que votre poste impose notamment " + R.join(" ; ") + ".";
    return t;
  }
  function ecrireLettre(P, l) {
    var doc = TYPES[P.type].doc;
    if (l === "notif" && P.type === "conservatoire") doc = P.decision;
    if (TYPES[P.type].interne) { var s0 = suivi(P, l); s0.ecrite = s0.ecrite || new Date().toISOString(); garderLettre(P, l);
      return aller("s=" + encodeURIComponent(P.sal) + "&p=" + encodeURIComponent(P.id) + "&lettre=" + l); }
    if (!doc) return;
    var V = { nom: P.nom, faits: P.faits || "", connaissance: P.connaissance || "", griefs: griefs(P),
      remise: P.remise || "recommande", eDate: P.eDate || "", eHeure: P.eHeure || "", eLieu: P.eLieu || LIEU };
    if (doc === "faute" && P.type === "conservatoire") { V.mpc = "oui"; V.mpcDate = suivi(P, "conv").date_remise || P.cree; }
    if (doc === "faute" && P.type === "faute") V.mpc = P.mpc || "non";
    /* « gerer-saisie » est la saisie que Gérer reprend à l'ouverture d'un
       document (gerer.html, « la saisie ne se perd pas au rechargement »). */
    try { localStorage.setItem("gerer-saisie", JSON.stringify({ doc: doc, V: V, le: new Date().toISOString() })); } catch (e) {}
    var s = suivi(P, l); s.ecrite = new Date().toISOString(); garderLettre(P, l);
    /* « s » range le Word de Gérer dans le coffre-fort du salarié, « proc »
       retire de Gérer le bouton du registre : c'est la remise, ici, qui
       inscrit la sanction (relecture du 10 décembre 2026). */
    ouvrir("gerer.html?s=" + encodeURIComponent(P.sal) + "&proc=" + encodeURIComponent(P.id) + "#" + doc);
  }

  /* ─────────────────────── la remise, étape par étape ─────────────────────── */
  function nomPiece(P, l, quoi, d, ext) {
    return TYPES[P.type].titre + ", " + nomLettre(P, l).toLowerCase() + ", " + quoi + " du " + dateLongue(d) + (ext || "");
  }
  function ranger(P, l, fichier, quoi, d) {
    if (!window.Documents || !fichier) return Promise.resolve(null);
    var ext = (/\.[A-Za-z0-9]{1,5}$/.exec(fichier.name || "") || [".jpg"])[0];
    var nom = nomPiece(P, l, quoi, d, ext);
    return window.Documents.enregistrer("salarie-" + P.sal, { nom: nom, sorte: "depose", type: fichier.type || "", note: "procedure", contenu: fichier })
      .then(function () { return nom; });
  }
  /* La sanction remise va au registre des sanctions (sanctions.html), à la
     date de sa remise : c'est elle qui compte pour les trois ans de
     L. 1332-5. */
  function auRegistre(P) {
    var nature = TYPES[P.type].nature || (P.type === "conservatoire" ? (P.decision === "faute" ? "licenciement" : P.decision) : "");
    if (!nature || P.registre || !finie(P, "notif")) return;
    var le = suivi(P, "notif").date_remise; if (!le) return;
    /* Une entrée par sanction (registre-sanctions.js, 10 décembre 2026). */
    if (window.RegistreSanctions) window.RegistreSanctions.ajouter(P.sal, { le: le, nature: nature, faits: P.faits || "", motif: griefs(P) });
    P.registre = true;
  }

  function lettreHtml(P, l) {
    var s = suivi(P, l), fini = finie(P, l), e = ETAPES[s.etape], auj = iso(aujourdhui());
    var bloque = l === "notif" && TYPES[P.type].lettres[0] === "conv" && !finie(P, "conv");
    var h = '<div class="lettre' + (fini ? " finie" : "") + '" data-l="' + l + '"><div class="tt">' + ech(nomLettre(P, l)) + "</div>";
    if (bloque) return h + '<div class="et o">Après la remise de la convocation et l\'entretien.</div></div>';
    h += '<div class="et ' + (enRetard(s) && !fini ? "r" : e[1]) + '">' + ech(e[0]) + (enRetard(s) && !fini ? " · en retard (" + joursDepuis(s.maj) + " jours)" : "") + "</div>";
    function date(id, lab, v) { return '<label>' + ech(lab) + '<input type="date" data-x="' + id + '" value="' + ech(v || auj) + '"></label>'; }
    function fic(lab) { return '<label class="pleine">' + ech(lab) + '<input type="file" data-x="fic" accept="image/*,application/pdf" data-sans-base="1"></label>'; }
    if (l === "notif" && P.type === "conservatoire" && !P.decision) {
      h += '<p class="vide" style="margin:0 0 6px">Quelle décision, après l\'entretien ?</p><div class="deux"><button type="button" data-dec="miseapied">Mise à pied disciplinaire</button><button type="button" data-dec="faute">Licenciement pour faute</button></div>';
      return h + "</div>";
    }
    if (!fini) h += '<div class="un"><button type="button" class="' + (s.ecrite ? "" : "p") + '" data-go="ecrire">' + (s.ecrite ? "Rouvrir la lettre dans Gérer" : "Écrire la lettre, déjà remplie") + "</button></div>";
    var c = "";
    if (s.etape === "a_remettre") c = '<p class="vide" style="margin:10px 0 6px">Comment la lettre est-elle remise ?</p><div class="deux"><button type="button" data-go="main">En main propre</button><button type="button" data-go="lrar">En recommandé</button></div>';
    else if (s.etape === "main_remise") c = '<p class="vide" style="margin:10px 0 6px">Le salarié a-t-il signé « reçu en main propre » ?</p><div class="deux"><button type="button" data-go="signe">Oui, signée</button><button type="button" data-go="refus">Il refuse de signer</button></div>' +
      '<div class="champs" data-refus hidden>' + date("dRefus", "Date du refus") + '<label>Témoin (facultatif)<input data-x="temoin"></label><div class="un pleine" style="grid-column:1/-1"><button type="button" class="p" data-go="refusOk">Valider le refus : passer au recommandé</button></div></div>';
    else if (s.etape === "inserer_signee") c = '<div class="champs">' + fic("Photo de la lettre signée") + date("d", "Date de remise") + '</div><div class="un"><button type="button" class="p" data-go="ins">Ranger la lettre signée</button></div>';
    else if (s.etape === "inserer_depot") c = (s.refus ? '<p class="vide" style="margin:10px 0 0">Refus de signer le ' + ech(dateLongue(s.refus.date)) + (s.refus.temoin ? ", témoin : " + ech(s.refus.temoin) : "") + ". Envoyez la lettre en recommandé avec accusé de réception.</p>" : "") +
      '<div class="champs">' + fic("Photo de l'avis de dépôt (reçu de La Poste)") + '<label>N° du recommandé<input data-x="num" placeholder="1A 123 456 7890 1"></label>' + date("d", "Date d'envoi") + '</div><div class="un"><button type="button" class="p" data-go="ins">Ranger l\'avis de dépôt</button></div>';
    else if (s.etape === "arrivee") c = '<p class="vide" style="margin:10px 0 6px">Recommandé n° <b>' + ech((s.lrar && s.lrar.numero) || "?") + "</b>, envoyé le " + ech(dateLongue(s.lrar && s.lrar.envoi)) +
      (s.lrar && s.lrar.numero ? ' · <a href="https://www.laposte.fr/outils/suivre-vos-envois?code=' + encodeURIComponent(String(s.lrar.numero).replace(/\s/g, "")) + '" target="_blank" rel="noopener">suivre sur laposte.fr</a>' : "") + ". Où en est-il ?</p>" +
      '<div class="un"><button type="button" data-go="ar">Accusé de réception reçu</button></div>' + (s.avisPassage ? "" : '<div class="un"><button type="button" data-go="passage">Avis de passage : salarié absent</button></div>') +
      '<div class="un"><button type="button" data-go="retour">Revenu non réclamé</button></div>';
    else if (s.etape === "inserer_ar") c = '<div class="champs">' + fic("Photo de l'accusé de réception signé") + date("d", "Date de réception, sur l'accusé") + '</div><div class="un"><button type="button" class="p" data-go="ins">Ranger l\'accusé de réception</button></div>';
    else if (s.etape === "inserer_avis_passage") c = '<div class="champs">' + fic("Photo de l'avis de passage, ou capture du suivi") + date("d", "Date de première présentation") + '</div><div class="un"><button type="button" class="p" data-go="ins">Ranger l\'avis de passage</button></div>';
    else if (s.etape === "inserer_enveloppe") c = '<p class="vide" style="margin:10px 0 0">Gardez l\'enveloppe <b>fermée</b> : c\'est la preuve. La lettre compte comme remise à la date de la première présentation.</p><div class="champs">' +
      fic("Photo de l'enveloppe revenue") + date("d", "Date de première présentation", s.date_presentation) + '</div><div class="un"><button type="button" class="p" data-go="ins">Ranger l\'enveloppe</button></div>';
    else c = '<p class="vide" style="margin:6px 0 0">Remise le <b>' + ech(dateLongue(s.date_remise)) + "</b>" + (s.lrar && s.lrar.numero ? ", recommandé n° " + ech(s.lrar.numero) : "") + ".</p>";
    h += c;
    if (s.pieces.length) h += '<div class="pieces">Dans son coffre-fort :<br>' + s.pieces.map(function (p) { return "- " + ech(p); }).join("<br>") + "</div>";
    if (s.hist.length) h += '<button type="button" class="retour-etape" data-go="defaire">Revenir à l\'étape précédente</button>';
    return h + '<p class="msg" data-msg hidden></p></div>';
  }

  function brancherLettres(P) {
    Array.prototype.forEach.call(main.querySelectorAll(".lettre"), function (box) {
      var l = box.getAttribute("data-l");
      function x(id) { return box.querySelector('[data-x="' + id + '"]'); }
      function dire(t, ok) { var m = box.querySelector("[data-msg]"); if (m) { m.hidden = false; m.className = "msg " + (ok ? "ok" : "non"); m.textContent = t; } }
      function passer(etape, maj) {
        var s = suivi(P, l); s.hist.push(s.etape); s.etape = etape; if (maj) maj(s); s.maj = iso(aujourdhui());
        var avant = !!P.registre;
        auRegistre(P); garderLettre(P, l); if (P.registre !== avant) garderEtat(P); peindre();
      }
      function inserer(quoi, etape, maj) {
        var f = x("fic") && x("fic").files[0], d = x("d") ? x("d").value : iso(aujourdhui());
        if (!f) { dire("Choisissez la photo ou le fichier."); return; }
        if (!d) { dire("Indiquez la date."); return; }
        dire("Rangement…", true);
        ranger(P, l, f, quoi, d).then(function (nom) {
          passer(etape, function (s) { if (nom) s.pieces.push(nom); if (maj) maj(s, d); });
        }, function () { dire("Le document n'a pas pu être rangé sur cet appareil."); });
      }
      Array.prototype.forEach.call(box.querySelectorAll("[data-dec]"), function (b) {
        b.addEventListener("click", function () { P.decision = b.getAttribute("data-dec"); garderEtat(P); peindre(); });
      });
      Array.prototype.forEach.call(box.querySelectorAll("[data-go]"), function (b) {
        b.addEventListener("click", function () {
          var g = b.getAttribute("data-go"), s = suivi(P, l);
          if (g === "ecrire") return ecrireLettre(P, l);
          if (g === "main") return passer("main_remise", function (s) { s.mode = "main"; });
          if (g === "lrar") return passer("inserer_depot", function (s) { s.mode = "lrar"; });
          if (g === "signe") return passer("inserer_signee");
          if (g === "refus") { var r = box.querySelector("[data-refus]"); if (r) r.hidden = false; return; }
          if (g === "refusOk") { var dr = x("dRefus").value || iso(aujourdhui()), tm = net(x("temoin").value);
            return passer("inserer_depot", function (s) { s.refus = { date: dr, temoin: tm }; s.mode = "lrar"; }); }
          if (g === "ar") return passer("inserer_ar");
          if (g === "passage") return passer("inserer_avis_passage");
          if (g === "retour") return passer("inserer_enveloppe");
          if (g === "defaire") { s.etape = s.hist.pop() || "a_remettre"; s.maj = iso(aujourdhui()); garderLettre(P, l); peindre(); return; }
          if (g === "ins") {
            if (s.etape === "inserer_signee") return inserer("lettre signée", "signee", function (s, d) { s.date_remise = d; });
            if (s.etape === "inserer_depot") {
              var num = net(x("num") && x("num").value); if (!num) { dire("Indiquez le numéro du recommandé."); return; }
              return inserer("avis de dépôt du recommandé n° " + num, "arrivee", function (s, d) { s.lrar = { numero: num, envoi: d }; s.date_envoi = d; });
            }
            if (s.etape === "inserer_ar") return inserer("accusé de réception", "recue", function (s, d) { s.date_remise = d; });
            if (s.etape === "inserer_avis_passage") return inserer("avis de passage", "arrivee", function (s, d) { s.date_presentation = d; s.avisPassage = true; });
            if (s.etape === "inserer_enveloppe") return inserer("enveloppe revenue non réclamée", "notifiee", function (s, d) { s.date_presentation = d; s.date_remise = d; });
          }
        });
      });
    });
  }

  /* ─────────────────────── les écrans ─────────────────────── */
  function ecranListe() {
    var L = Object.keys(toutes()).map(function (k) { return toutes()[k]; }).filter(function (P) { return P && (!SID || P.sal === SID); })
      .sort(function (a, b) { return String(b.cree).localeCompare(String(a.cree)); });
    var enCours = L.filter(function (P) { return P.statut !== "archivee"; }), arch = L.filter(function (P) { return P.statut === "archivee"; });
    function carte(P) {
      var r = resume(P), T = TYPES[P.type];
      return '<button type="button" class="proc" data-p="' + ech(P.id) + '" data-s="' + ech(P.sal) + '"><span class="t"><b>' + ech(T.titre) + (SID ? "" : " · " + ech(P.nom)) + "</b><small>" +
        ech(["faits du " + jj(P.faits), P.eDate ? "entretien le " + jj(P.eDate) : ""].filter(Boolean).join(" · ")) + '</small><span class="badge ' + r[1] + '">' + ech(r[0]) + '</span></span><span class="ch">&rsaquo;</span></button>';
    }
    main.innerHTML = '<p class="intro">' + (SAL ? "Les procédures de " + ech(SAL.nom) + ". Chaque lettre s'écrit dans Gérer, déjà remplie, puis sa remise se suit ici jusqu'à la preuve." : "Toutes les procédures en cours.") + "</p>" +
      (SAL ? '<a class="gros" href="procedures.html?s=' + encodeURIComponent(SID) + '&nouveau=1">Engager une procédure</a>' : "") +
      (enCours.length ? enCours.map(carte).join("") : '<p class="vide">Aucune procédure en cours.</p>') +
      (arch.length ? '<details class="bloc"><summary style="cursor:pointer;font-weight:700">Archivées (' + arch.length + ")</summary>" + arch.map(carte).join("") + "</details>" : "") +
      '<a class="gros b2" href="sanctions.html">Le registre des sanctions</a>';
    Array.prototype.forEach.call(main.querySelectorAll("[data-p]"), function (b) {
      b.addEventListener("click", function () { aller("s=" + encodeURIComponent(b.getAttribute("data-s")) + "&p=" + encodeURIComponent(b.getAttribute("data-p"))); });
    });
  }

  /* LA DICTÉE DE CE QUI S'EST PASSÉ (10 décembre 2026). Demande de ce jour :
     « quand j'invoque le motif d'une sanction, d'un licenciement, la dictée
     aussi ». On touche « Dicter », on raconte, le texte s'écrit à la suite de
     ce qui est déjà là ; on touche de nouveau pour arrêter. Même mécanique que
     la dictée de Gérer ; sans reconnaissance vocale (Chrome sur iPhone), le
     micro du clavier. */
  var MICRO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/><path d="M8 21h8"/></svg>';
  var ARRET = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>';
  function brancherDictee(btn, zone, msg) {
    var IOS_AUTRE = /(CriOS|FxiOS|EdgiOS|OPiOS|GSA)\//.test(navigator.userAgent || "");
    var SR = IOS_AUTRE ? null : (window.SpeechRecognition || window.webkitSpeechRecognition);
    var reco = null, on = false, base = "", minuterie = null;
    function dire(t) { msg.textContent = t; msg.hidden = !t; }
    function fin() {
      on = false; btn.classList.remove("on"); btn.innerHTML = MICRO + "<span>Dicter</span>";
      if (minuterie) { window.clearTimeout(minuterie); minuterie = null; }
    }
    btn.addEventListener("click", function (ev) {
      ev.preventDefault();
      if (on && reco) { try { reco.stop(); } catch (e) { fin(); } return; }
      if (!SR) { zone.focus(); dire((IOS_AUTRE ? "Sur iPhone, seul Safari sait dicter ici. " : "") + "Touchez le micro de votre clavier pour dicter, ou écrivez."); return; }
      try {
        reco = new SR(); reco.lang = "fr-FR"; reco.continuous = true; reco.interimResults = true; reco.maxAlternatives = 1;
        base = String(zone.value || "").replace(/\s+$/, "");
        reco.onstart = function () {
          on = true; btn.classList.add("on"); btn.innerHTML = ARRET + "<span>Arrêter la dictée</span>";
          dire("Je vous écoute. Racontez les faits : le texte s'écrit pendant que vous parlez.");
          minuterie = window.setTimeout(function () { try { reco.stop(); } catch (e) {} }, 120000);
        };
        reco.onresult = function (e) {
          var t = "";
          for (var k = 0; k < e.results.length; k++) t += e.results[k][0].transcript;
          t = t.replace(/\s+/g, " ").trim(); if (!t) return;
          if (!base || /[.!?]$/.test(base)) t = t.charAt(0).toUpperCase() + t.slice(1);
          zone.value = base + (base ? " " : "") + t;
          zone.dispatchEvent(new Event("input", { bubbles: true }));
        };
        reco.onerror = function (er) {
          var c = er && er.error; fin();
          if (c === "aborted") return;
          if (window.MicroChamp && window.MicroChamp.raison) { zone.focus(); dire(window.MicroChamp.raison(c)); return; }
          if (c === "no-speech") dire("Je n'ai rien entendu. Touchez « Dicter » et réessayez.");
          else { zone.focus(); dire("Touchez le micro de votre clavier pour dicter, ou écrivez."); }
        };
        reco.onend = function () { var parlait = on; fin(); if (parlait) dire("Dictée terminée. Relisez et corrigez ; touchez « Dicter » pour ajouter une suite."); };
        reco.start();
      } catch (e) { fin(); zone.focus(); dire("Touchez le micro de votre clavier pour dicter, ou écrivez."); }
    });
  }

  function ecranNouvelle() {
    var auj = iso(aujourdhui()), type = "avert", regles = [];
    var opt = REGLES.map(function (g) { return '<optgroup label="' + ech(g.g) + '">' + g.l.map(function (r) { return '<option value="' + ech(r[1]) + '">' + ech(r[0]) + "</option>"; }).join("") + "</optgroup>"; }).join("") +
      '<optgroup label="Autre"><option value="__autre__">Autre règle, à écrire</option></optgroup>';
    main.innerHTML = '<p class="intro">Nouvelle procédure pour <b>' + ech(SAL.nom) + "</b>.</p>" +
      '<section class="bloc"><h2>Quelle procédure ?</h2><div class="types">' + Object.keys(TYPES).map(function (k) {
        return '<button type="button" data-t="' + k + '">' + ech(TYPES[k].titre) + "<small>" + ech(TYPES[k].sous) + "</small></button>"; }).join("") + '</div><p class="vide" id="n-note" hidden></p></section>' +
      '<section class="bloc"><h2>Les faits</h2><div class="champs">' +
      '<label>Date des faits<input type="date" id="n-faits"></label><label>Connus de vous le<input type="date" id="n-conn"></label>' +
      '<label class="pleine">Ce qui s\'est passé<textarea id="n-recit" placeholder="Le 3 décembre 2026, vous avez pris la route sans insérer votre carte conducteur..."></textarea>' +
      '<button type="button" class="dictee" id="n-dicter">' + MICRO + "<span>Dicter</span></button>" +
      '<span class="dictee-msg" id="n-dmsg" hidden></span></label>' +
      '<label class="pleine" for="n-cherche">Chercher un grief : écrivez un mot ou dites-le</label>' +
      '<div class="rech"><input type="search" id="n-cherche" autocomplete="off" placeholder="carte, vitesse, alcool, retard..."></div>' +
      '<p class="rech-dit" id="n-rdit" hidden></p><div class="trouves" id="n-trouves"></div>' +
      '<label class="pleine">ou choisir dans la liste complète<select id="n-regle"><option value="">Choisir une règle</option>' + opt + "</select></label>" +
      '<label class="pleine" id="n-autre-l" hidden>Autre règle, à écrire ou à dire<input id="n-autre" data-micro="oui" placeholder="le respect de ..."></label></div><div class="regles" id="n-regles"></div></section>' +
      '<section class="bloc" id="n-ent" hidden><h2>L\'entretien préalable</h2><div class="champs">' +
      '<label>Convocation remise<select id="n-remise"><option value="recommande">en recommandé</option><option value="main">en main propre</option></select></label>' +
      '<label>Date de l\'entretien<input type="date" id="n-edate"></label>' +
      '<label>Heure<select id="n-eheure">' + HEURES.map(function (x) { return '<option value="' + ech(x) + '">' + ech(x || "Choisir") + "</option>"; }).join("") + "</select></label>" +
      '<label id="n-mpc-l" hidden>Mise à pied conservatoire<select id="n-mpc"><option value="non">Non</option><option value="oui">Oui</option></select></label>' +
      '<label class="pleine">Lieu<input id="n-elieu" value="' + ech(LIEU) + '"></label></div>' +
      '<p class="vide" style="margin:8px 0 0">La date d\'entretien peut se fixer plus tard, sur la procédure.</p></section>' +
      '<button type="button" class="gros" id="n-go">Enregistrer et écrire la lettre</button><p class="msg non" id="n-msg" hidden></p>';
    function peindreType() {
      Array.prototype.forEach.call(main.querySelectorAll("[data-t]"), function (b) { b.classList.toggle("on", b.getAttribute("data-t") === type); });
      document.getElementById("n-ent").hidden = !TYPES[type].entretien;
      document.getElementById("n-mpc-l").hidden = type !== "faute";
      var nn = document.getElementById("n-note"); nn.hidden = !TYPES[type].note; nn.textContent = TYPES[type].note || "";
    }
    function peindreRegles() {
      document.getElementById("n-regles").innerHTML = regles.map(function (r, i) {
        return '<div class="regle"><span>' + ech(r.t) + '</span><button type="button" data-r="' + i + '">Retirer</button></div>'; }).join("");
    }
    main.addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("[data-t],[data-r]") : null; if (!b) return;
      if (b.hasAttribute("data-t")) { type = b.getAttribute("data-t"); peindreType(); }
      else { regles.splice(+b.getAttribute("data-r"), 1); peindreRegles(); if (document.getElementById("n-cherche").value) chercher(); }
    });
    /* LA RECHERCHE : chaque mot écrit ou dit est cherché dans l'intitulé du
       grief et dans la règle, sans tenir compte des accents ; les griefs qui
       portent le plus de mots viennent en tête. On touche pour ajouter. */
    function plat(s) {
      try { return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); } catch (x) { return String(s || "").toLowerCase(); }
    }
    var VIDES = { de: 1, la: 1, le: 1, les: 1, du: 1, des: 1, un: 1, une: 1, et: 1, a: 1, en: 1, au: 1, aux: 1, l: 1, d: 1, sa: 1, son: 1, ses: 1, pour: 1, par: 1, sur: 1, il: 1, elle: 1 };
    var TOUS = [];
    REGLES.forEach(function (g) { g.l.forEach(function (r) { TOUS.push({ lib: r[0], t: r[1], g: g.g, p: plat(r[0] + " " + r[1]) }); }); });
    function chercher() {
      var q = plat(document.getElementById("n-cherche").value).split(/[^a-z0-9]+/).filter(function (m) { return m && !VIDES[m]; });
      var z = document.getElementById("n-trouves"), d = document.getElementById("n-rdit");
      if (!q.length) { z.innerHTML = ""; d.hidden = true; return; }
      var R = TOUS.map(function (x) {
        var n = 0; q.forEach(function (m) { if (x.p.indexOf(m) >= 0) n++; }); return { x: x, n: n };
      }).filter(function (o) { return o.n > 0; });
      var plein = R.filter(function (o) { return o.n === q.length; });
      if (plein.length) R = plein;
      R.sort(function (a, b) { return b.n - a.n; });
      d.hidden = false;
      d.textContent = R.length ? R.length + " grief" + (R.length > 1 ? "s" : "") + " trouvé" + (R.length > 1 ? "s" : "") + " : touchez pour l'ajouter." : "Aucun grief ne porte ce mot. Essayez un autre mot, ou « Autre règle » dans la liste.";
      z.innerHTML = R.slice(0, 40).map(function (o) {
        var pris = regles.some(function (r) { return r.t === o.x.t; });
        return '<button type="button" data-ajout="' + ech(o.x.t) + '"' + (pris ? ' class="pris"' : "") + ">" + ech(o.x.lib) +
          "<small>" + ech(o.x.g) + (pris ? " · déjà ajouté" : "") + "</small></button>";
      }).join("");
    }
    brancherDictee(document.getElementById("n-dicter"), document.getElementById("n-recit"), document.getElementById("n-dmsg"));
    document.getElementById("n-cherche").addEventListener("input", chercher);
    document.getElementById("n-trouves").addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("[data-ajout]") : null; if (!b) return;
      var v = b.getAttribute("data-ajout");
      if (!regles.some(function (r) { return r.t === v; })) { regles.push({ t: v }); peindreRegles(); }
      chercher();
    });
    /* Le micro est posé au bout du champ par micro-champ.js, comme dans
       chaque champ de recherche : la dictée écrit dans le champ, qui filtre. */
    document.getElementById("n-regle").addEventListener("change", function () {
      var v = this.value; this.value = "";
      if (v === "__autre__") { document.getElementById("n-autre-l").hidden = false; document.getElementById("n-autre").focus(); return; }
      if (v && !regles.some(function (r) { return r.t === v; })) { regles.push({ t: v }); peindreRegles(); }
    });
    document.getElementById("n-autre").addEventListener("change", function () {
      var v = net(this.value); if (v) { regles.push({ t: v }); this.value = ""; peindreRegles(); }
    });
    document.getElementById("n-go").addEventListener("click", function () {
      function val(id) { return net(document.getElementById(id).value); }
      var m = document.getElementById("n-msg"), manque = [];
      if (!val("n-faits")) manque.push("la date des faits");
      if (!val("n-conn")) manque.push("la date à laquelle vous en avez eu connaissance");
      if (!val("n-recit")) manque.push("ce qui s'est passé");
      if (manque.length) { m.hidden = false; m.textContent = "Il manque " + manque.join(", ") + "."; return; }
      var P = { id: "p" + Date.now().toString(36), sal: SID, nom: SAL.nom, type: type, cree: auj, faits: val("n-faits"), connaissance: val("n-conn"),
        recit: val("n-recit"), regles: regles.slice(), statut: "en-cours", lettres: {} };
      if (MMS) P.mms = MMS;  /* le rapport de MMS d'où vient la procédure, pour pouvoir l'annuler */
      if (TYPES[type].entretien) { P.remise = val("n-remise"); P.eDate = val("n-edate"); P.eHeure = val("n-eheure"); P.eLieu = val("n-elieu"); }
      if (type === "faute") P.mpc = val("n-mpc");
      garder(P); garderEtat(P);
      /* Le retour depuis Gérer ramène à la procédure, pas au formulaire. */
      try { history.replaceState(null, "", "procedures.html?s=" + encodeURIComponent(SID) + "&p=" + encodeURIComponent(P.id)); } catch (e) {}
      ecrireLettre(P, TYPES[type].lettres[0]);
    });
    peindreType();
    /* LA PROCÉDURE PRÉPARÉE DEPUIS UN RAPPORT DE MMS (31 décembre 2026).
       rapports-mms.js laisse ici la mesure choisie, les dates, le récit des
       lignes retenues et les règles : le formulaire s'ouvre rempli, et
       l'employeur le vérifie avant « Enregistrer ». Une seule fois. */
    try {
      var pre = JSON.parse(sessionStorage.getItem("procedure-preremplie") || "null");
      if (pre && pre.sid === SID) {
        sessionStorage.removeItem("procedure-preremplie");
        MMS = pre.mms || "";
        if (TYPES[pre.type]) { type = pre.type; peindreType(); }
        document.getElementById("n-faits").value = pre.faits || "";
        document.getElementById("n-conn").value = pre.connaissance || "";
        document.getElementById("n-recit").value = pre.recit || "";
        (pre.regles || []).forEach(function (r) { if (r && r.t && !regles.some(function (x) { return x.t === r.t; })) regles.push({ t: r.t }); });
        peindreRegles();
        var avis = document.createElement("p"); avis.className = "intro";
        avis.textContent = "Préparé à partir du " + (pre.source || "rapport") + " : vérifiez chaque champ avant d'enregistrer.";
        main.insertBefore(avis, main.firstChild.nextSibling);
        /* « Oui, cette sanction me convient » ou une autre mesure choisie dans
           le questionnaire de rapports-mms.js : la procédure s'enregistre et la
           lettre sort, sans second geste (31 décembre 2026). */
        if (pre.auto) setTimeout(function () { var g = document.getElementById("n-go"); if (g) g.click(); }, 400);
      }
    } catch (e) {}
  }

  function ecranProcedure(P) {
    var T = TYPES[P.type], D = delais(P);
    var h = '<p class="intro"><b>' + ech(T.titre) + "</b> · " + ech(P.nom) + "<br>Faits du " + ech(dateLongue(P.faits)) + ", connus le " + ech(dateLongue(P.connaissance)) + ".</p>";
    h += D.alertes.map(function (a) { return '<div class="alerte">' + ech(a) + "</div>"; }).join("");
    h += '<section class="bloc"><h2>Les délais</h2><div class="delais">' + D.L.map(function (d) {
      return '<div class="delai' + (d[3] ? " r" : "") + '"><span>' + ech(d[0]) + '<br><small>' + ech(d[2]) + "</small></span><b>" + ech(d[1]) + "</b></div>"; }).join("") + "</div></section>";
    if (T.entretien) h += '<section class="bloc"><h2>L\'entretien préalable</h2><div class="champs">' +
      '<label>Date<input type="date" data-e="eDate" value="' + ech(P.eDate || "") + '"></label>' +
      '<label>Heure<select data-e="eHeure">' + HEURES.map(function (x) { return '<option value="' + ech(x) + '"' + (x === (P.eHeure || "") ? " selected" : "") + ">" + ech(x || "Choisir") + "</option>"; }).join("") + "</select></label>" +
      '<label class="pleine">Lieu<input data-e="eLieu" value="' + ech(P.eLieu || LIEU) + '"></label></div>' +
      '<p class="vide" style="margin:8px 0 0">Changer la date ici change aussi la lettre : rouvrez-la dans Gérer avant de l\'envoyer.</p></section>';
    h += '<section class="bloc"><h2>Les lettres et leur remise</h2>' + T.lettres.map(function (l) { return lettreHtml(P, l); }).join("") + "</section>";
    h += '<section class="bloc"><h2>Ce qui est reproché</h2><p style="margin:0;white-space:pre-wrap;font-size:15px;line-height:1.5">' + ech(griefs(P)) + "</p></section>";
    if (P.registre) h += '<p class="vide">Portée au registre des sanctions. <a href="sanctions.html">Ouvrir le registre</a></p>';
    h += '<div class="bas"><button type="button" id="p-arch">' + (P.statut === "archivee" ? "Désarchiver" : "Archiver") + '</button><button type="button" class="suppr" id="p-suppr">Supprimer</button></div>';
    main.innerHTML = h;
    Array.prototype.forEach.call(main.querySelectorAll("[data-e]"), function (el) {
      el.addEventListener("change", function () { P[el.getAttribute("data-e")] = el.value; garder(P); peindre(); });
    });
    brancherLettres(P);
    document.getElementById("p-arch").addEventListener("click", function () { P.statut = P.statut === "archivee" ? "en-cours" : "archivee"; garderEtat(P); peindre(); });
    var sup = document.getElementById("p-suppr");
    sup.addEventListener("click", function () {
      if (sup.getAttribute("data-ok") !== "1") { sup.setAttribute("data-ok", "1"); sup.textContent = "Toucher encore pour supprimer"; return; }
      oter(P.id); aller("s=" + encodeURIComponent(P.sal));
    });
  }

  /* ─────────────── la lettre écrite ici : rappel, mise en garde, blâme ─────────────── */
  function destinataire(P) {
    var reg = ((lire("registre-personnel", {}) || {}).salaries || []).filter(function (x) {
      try { return (net(x.nom) + " " + net(x.pre)).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") === P.sal; } catch (e) { return false; }
    })[0] || {};
    var f = (lire("flotte-conducteurs", {}) || {})[P.sal] || {};
    var sx = net(f.sexe || reg.sexe).toUpperCase().charAt(0);
    return { civ: sx === "F" ? "Madame" : (sx === "M" || sx === "H" ? "Monsieur" : "Madame, Monsieur"), adresse: net(f.adresse || reg.adr || reg.adresse) };
  }
  function ville() { var m = /\d{5}\s+(.+)$/.exec(net(profil.adresse)); return m ? m[1].trim() : ""; }
  function signataire() { return [net(profil.responsableNom), net(profil.responsableQualite)].filter(Boolean).join(", ") || net(profil.denomination); }
  function lettreInterne(P) {
    var D = destinataire(P), T = TYPES[P.type], L = [];
    L.push({ k: "sur", t: net(profil.denomination) }); if (net(profil.adresse)) L.push({ k: "sur", t: net(profil.adresse) });
    L.push({ k: "dest", t: D.civ === "Madame, Monsieur" ? P.nom : D.civ + " " + P.nom });
    L.push({ k: "dest", t: D.adresse || "[adresse du salarié]" });
    L.push({ k: "dest", t: (ville() ? ville() + ", le " : "Le ") + dateLongue(aujourdhui()) });
    L.push({ k: "p", t: "Lettre remise en main propre contre décharge, ou recommandée avec avis de réception" });
    L.push({ k: "p", t: "Objet : " + T.titre });
    L.push({ k: "p", t: D.civ + "," });
    if (P.type === "rappel") {
      var RR = (P.regles || []).map(function (r) { return r.t; });
      L.push({ k: "p", t: RR.length ? "Nous vous rappelons que votre poste impose " + (RR.length > 1 ? "notamment " + RR.join(" ; ") : RR[0]) + "."
        : "Nous vous rappelons les consignes de travail qui s'appliquent à votre poste." });
    } else griefs(P).split(/\n+/).forEach(function (x) { if (net(x)) L.push({ k: "p", t: net(x) }); });
    if (P.type === "rappel" || P.type === "garde") L.push({ k: "p", t: "Nous vous demandons de respecter " + ((P.regles || []).length > 1 ? "ces règles" : "cette règle") + " à chaque service, dès aujourd'hui." });
    if (P.type === "rappel") L.push({ k: "p", t: "Le présent courrier constitue un simple rappel à l'ordre. Il n'a pas le caractère d'une sanction disciplinaire." });
    if (P.type === "garde") L.push({ k: "p", t: "Nous vous mettons en garde : si ces faits se reproduisaient, nous pourrions être amenés à envisager une sanction disciplinaire." });
    if (P.type === "blame") L.push({ k: "p", t: "En conséquence, nous vous notifions par la présente un blâme. Cette sanction sera versée à votre dossier personnel." });
    L.push({ k: "p", t: "Nous vous prions d'agréer, " + D.civ + ", l'expression de nos salutations distinguées." });
    L.push({ k: "dest", t: signataire() });
    L.push({ k: "p", t: "Reçu en main propre le .................... Signature du salarié :" });
    return L;
  }
  function ecranLettre(P, l) {
    var L = lettreInterne(P), T = TYPES[P.type];
    main.innerHTML = '<p class="intro"><b>' + ech(nomLettre(P, l)) + "</b> · " + ech(P.nom) + "</p>" +
      (T.note ? '<p class="vide">' + ech(T.note) + "</p>" : "") +
      '<div class="bloc" data-logo-courrier style="font:15px/1.55 Georgia,serif;color:#111">' + L.map(function (x) {
        var t = ech(x.t).replace(/\[[^\]]{1,60}\]/g, function (c) { return '<span style="background:#fff3c4">' + c + "</span>"; });
        return '<p style="margin:0 0 9px;' + (x.k === "dest" ? "text-align:right;" : "") + (x.k === "sur" ? "font-size:13.5px;margin:0;" : "") + '">' + t + "</p>";
      }).join("") + "</div>" +
      '<div class="deux"><button type="button" class="p" id="l-word">Télécharger en Word</button><button type="button" id="l-imp">Imprimer</button></div>' +
      '<p class="msg" id="l-msg" hidden></p>' +
      '<a class="gros b2" href="procedures.html?s=' + encodeURIComponent(P.sal) + "&p=" + encodeURIComponent(P.id) + '">Suivre la remise de la lettre</a>';
    function nomRange() { return T.titre + " à " + P.nom + ", lettre du " + dateLongue(aujourdhui()) + ".docx"; }
    document.getElementById("l-word").addEventListener("click", function () {
      if (!window.AuditExport) return;
      var oct = window.AuditExport.docx(L, T.titre, { sansTitre: true });
      var n = (T.titre + " " + P.nom); try { n = n.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); } catch (e) {}
      var u = URL.createObjectURL(new Blob([oct], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }));
      var a = document.createElement("a"); a.href = u; a.download = n.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") + ".docx"; a.setAttribute("data-sans-base", "1");
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(u); a.remove(); }, 3000);
      /* La lettre va aussi dans son coffre-fort, une fois par jour. */
      if (!window.Documents) return;
      var rub = "salarie-" + P.sal, nom = nomRange(), m = document.getElementById("l-msg");
      window.Documents.liste(rub).catch(function () { return []; }).then(function (D) {
        if (D.some(function (d) { return d.nom === nom; })) return;
        return window.Documents.enregistrer(rub, { nom: nom, sorte: "produit", type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", note: "procedure", contenu: new Blob([oct]) });
      }).then(function () { m.hidden = false; m.className = "msg ok"; m.textContent = "Rangée dans son coffre-fort : « " + nom + " »."; });
    });
    document.getElementById("l-imp").addEventListener("click", function () { window.print(); });
  }

  function peindre() {
    var titre = document.getElementById("titre-page");
    if (PID) {
      var P = toutes()[PID];
      if (!P) { main.innerHTML = '<p class="vide">Cette procédure n\'existe plus.</p>'; return; }
      if (titre) titre.textContent = P.nom;
      if (Q.get("lettre") && TYPES[P.type] && TYPES[P.type].interne) return ecranLettre(P, Q.get("lettre"));
      return ecranProcedure(P);
    }
    if (SID && !SAL) { main.innerHTML = '<p class="vide">Ce salarié n\'est pas au registre du personnel.</p>'; return; }
    if (titre && SAL) titre.textContent = SAL.nom;
    if (SAL && Q.get("nouveau")) return ecranNouvelle();
    ecranListe();
  }
  peindre();
  /* Une procédure tenue sur un autre appareil arrive par le partage. */
  window.addEventListener("storage", function (e) { if ((!e.key || e.key === CLE || e.key === CLE_L || e.key === CLE_E) && !Q.get("nouveau") && !Q.get("lettre")) peindre(); });

  window.Procedures = { TYPES: TYPES, resume: resume, toutes: toutes };
})(window, document);
