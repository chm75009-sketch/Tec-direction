/* LE VERROU.

   POURQUOI CE FICHIER EXISTE

   Mesuré le 24 septembre 2026, sur téléphone : l'application s'ouvrait
   directement sur la fiche de l'entreprise, sans rien demander. Le mot de
   passe ne servait qu'une fois, à la toute première ouverture, pour
   déchiffrer le dossier et l'écrire dans le navigateur. Après quoi les
   données étaient là, et plus aucune page ne posait de question : un
   téléphone perdu, un navigateur laissé ouvert, et tout le registre du
   personnel était lisible.

   CE QU'IL FAIT

   Il est le premier script de chaque page, avant tout affichage. Si la séance
   n'a pas été ouverte par le mot de passe, la page ne s'affiche pas : elle
   renvoie à la porte, en lui disant où l'on voulait aller.

   La séance vit dans sessionStorage, pas dans localStorage : elle se referme
   quand l'onglet ou l'application se ferme. Le mot de passe est donc demandé
   à chaque ouverture, une seule fois, et non à chaque page.

   LA SÉANCE EST PARTAGÉE ENTRE LES ONGLETS

   sessionStorage ne vaut que pour l'onglet qui l'a écrit : ouvrir un lien dans
   un nouvel onglet redemandait le mot de passe, et le registre s'ouvrait dans
   un onglet pendant que la porte se refermait dans l'autre. Relevé le
   29 septembre 2026.

   Un battement de coeur règle cela sans transformer la séance en séance
   permanente : tant qu'un onglet est ouvert, il inscrit l'heure dans
   localStorage toutes les cinq secondes. Un onglet qui s'ouvre et trouve cette
   heure récente, moins de vingt secondes, adopte la séance sans redemander le
   mot de passe. Quand le dernier onglet se ferme, le battement s'arrête et la
   marque périme d'elle-même.

   CE QUE CELA COÛTE, ET IL FAUT LE SAVOIR : pendant ces vingt secondes, la
   séance survit à la fermeture du navigateur. Qui le referme et le rouvre
   aussitôt entre sans mot de passe. Au-delà, la porte redemande. C'est le prix
   de la séance partagée entre onglets, et il est écrit ici pour qu'il soit
   décidé plutôt que subi.

   CE QU'IL NE FAIT PAS

   Il ne protège pas les données déjà écrites dans le navigateur : qui a la
   main sur l'appareil et sait où regarder les retrouve. Le verrou tient la
   porte de l'application, il ne chiffre pas ce qu'il y a derrière.

   LA CLÉ DU DOSSIER, DANS LA SÉANCE SEULEMENT (4 décembre 2026)

   La clé que le mot de passe dérive vit dans sessionStorage (« synchro-cle »,
   ou « synchro-cle-parc » pour le chef de parc), et plus dans localStorage :
   les documents de la base sont chiffrés avec elle, et le partage aussi. Le
   battement ne la transmet pas : un onglet qui adopte la séance sans l'avoir
   n'a rien à lire, il renvoie donc à la porte, qui la refait avec le mot de
   passe. Une copie laissée dans localStorage par la version précédente est
   rangée dans la séance de l'onglet, puis retirée de localStorage ; sans
   séance, elle est seulement retirée, le mot de passe la refera.          */

"use strict";
(function (window, document) {

  var PORTE = "entrer.html";
  var CLE = "seance-ouverte";
  var CLE_BATTEMENT = "seance-battement";
  var FENETRE = 20000;          /* vingt secondes */
  var PERIODE = 5000;           /* le battement, toutes les cinq secondes */

  /* L'hébergeur sert « /entrer.html » par une redirection vers « /entrer » :
     la page de la porte s'appelle donc tantôt avec son extension, tantôt sans.
     Comparer les deux formes, sinon le verrou se pose sur la porte elle-même
     et le site tourne en rond. Mesuré en ligne le 25 septembre 2026, le site
     ne s'ouvrait plus du tout. */
  var page = window.location.pathname.split("/").pop() || "index.html";
  var nom = page.replace(/\.html$/, "");
  if (nom === PORTE.replace(/\.html$/, "")) return;
  /* VERSION MULTI-CLIENTS (16 décembre 2026). La page qui crée une
     entreprise cliente n'est pas derrière le verrou : elle demande son propre
     code d'administration, tapé sur place. */
  if (nom === "admin") return;

  /* LE CHEF DE PARC N'A QUE LA FLOTTE.

     Son code ouvre une séance de role « parc ». Toute page autre que la flotte
     le ramène à la flotte : il ne peut ni l'atteindre par un lien, ni par
     l'adresse. Le role est écrit par entrer.js dans les deux stockages ; on lit
     d'abord celui de l'onglet, puis celui du poste, pour l'onglet qui vient
     d'adopter la séance. */
  function roleParc() {
    try {
      var r = window.sessionStorage.getItem("seance-role");
      if (!r) r = window.localStorage.getItem("seance-role");
      return r === "parc";
    } catch (e) { return false; }
  }
  /* Le parc, ce sont la flotte et les pages « parc-... » (paramètres, sinistres,
     tableau de bord). Toute autre page ramène le chef de parc à la flotte.
     « parcours », qui ne porte pas de trait d'union, n'en fait pas partie. */
  function pageDuParc() {
    return nom === "flotte" || nom.indexOf("parc-") === 0;
  }
  function confiner() {
    if (roleParc() && !pageDuParc()) {
      try { document.documentElement.style.visibility = "hidden"; } catch (e) {}
      window.location.replace("flotte.html");
      return true;
    }
    return false;
  }

  /* LA CLÉ DE LA SÉANCE. Celle du parc pour le chef de parc, celle du dossier
     pour les autres. */
  var CLES_DOSSIER = ["synchro-cle", "synchro-cle-parc"];
  function aLaCle() {
    try {
      return !!window.sessionStorage.getItem(roleParc() ? "synchro-cle-parc" : "synchro-cle");
    } catch (e) { return false; }
  }
  /* Une copie restée dans localStorage passe dans la séance de cet onglet,
     puis quitte localStorage. Elle n'en est retirée qu'une fois rangée. */
  function rapatrier() {
    CLES_DOSSIER.forEach(function (k) {
      try {
        var v = window.localStorage.getItem(k);
        if (v === null) return;
        if (!window.sessionStorage.getItem(k)) window.sessionStorage.setItem(k, v);
        window.localStorage.removeItem(k);
      } catch (e) {}
    });
  }
  function oublierCopies() {
    CLES_DOSSIER.forEach(function (k) {
      try { window.localStorage.removeItem(k); } catch (e) {}
    });
  }
  function versLaPorte() {
    /* La page est cachée avant d'être remplacée : sans cela, la fiche de
       l'entreprise paraît une fraction de seconde avant le renvoi. */
    try { document.documentElement.style.visibility = "hidden"; } catch (e) {}
    var vers = page + window.location.search + window.location.hash;
    window.location.replace(PORTE + "?vers=" + encodeURIComponent(vers));
  }

  /* Le battement : tant qu'une page vit avec une séance ouverte, elle écrit
     l'heure. C'est ce que lit l'onglet suivant. */
  function battre() {
    try { window.localStorage.setItem(CLE_BATTEMENT, String(Date.now())); } catch (e) {}
  }
  function tenirLeBattement() {
    battre();
    window.setInterval(battre, PERIODE);
    /* Un onglet revenu au premier plan bat tout de suite : sur un téléphone,
       les minuteries des onglets en arrière-plan sont ralenties ou arrêtées. */
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) battre();
    });
  }

  /* LA FIN DE SÉANCE APRÈS INACTIVITÉ (multi-clients, 17 décembre 2026).
     Sans un geste sur aucun onglet pendant DELAI, la clé quitte la séance et
     la porte redemande le mot de passe. Les données déjà écrites sur
     l'appareil y restent (voir « ce qu'il ne fait pas ») ; ce qui n'est pas
     encore parti en ligne repartira après la reconnexion. Le dernier geste
     est noté dans localStorage, pour qu'un onglet actif garde les autres
     ouverts. */
  var DELAI = 15 * 60 * 1000;   /* 15 minutes, choisi par l'utilisatrice le 17 décembre 2026 */
  var CLE_GESTE = "seance-geste";
  var dernierEcrit = 0;
  function geste() {
    var t = Date.now();
    if (t - dernierEcrit < 15000) return;
    dernierEcrit = t;
    try { window.localStorage.setItem(CLE_GESTE, String(t)); } catch (e) {}
  }
  function inactif() {
    var g = 0;
    try { g = Number(window.localStorage.getItem(CLE_GESTE)) || 0; } catch (e) {}
    return g && Date.now() - g > DELAI;
  }
  function fermerSeance() {
    try {
      ["seance-ouverte", "synchro-cle", "synchro-cle-parc"].forEach(function (k) { window.sessionStorage.removeItem(k); });
      window.localStorage.removeItem(CLE_BATTEMENT);
    } catch (e) {}
    try { document.documentElement.style.visibility = "hidden"; } catch (e) {}
    var vers = page + window.location.search + window.location.hash;
    window.location.replace(PORTE + "?inactif=1&vers=" + encodeURIComponent(vers));
  }
  function surveillerInactivite() {
    geste();
    ["pointerdown", "keydown", "touchstart", "scroll"].forEach(function (n) {
      document.addEventListener(n, geste, { capture: true, passive: true });
    });
    var voir = function () { if (inactif()) fermerSeance(); };
    window.setInterval(voir, 30000);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) voir(); });
  }

  var ouverte;
  try { ouverte = window.sessionStorage.getItem(CLE) === "oui"; }
  catch (e) { return; }
  if (ouverte && inactif()) { fermerSeance(); return; }
  if (ouverte) {
    rapatrier();
    /* Une séance de T.E.C ou du cabinet sans clé ne lit plus rien : la porte
       la refait. Le chef de parc dont l'accès est antérieur au 25 novembre
       2026 n'a jamais eu de clé : sa séance continue comme avant. */
    if (!roleParc() && !aLaCle()) { versLaPorte(); return; }
    if (confiner()) return;
    tenirLeBattement();
    surveillerInactivite();
    return;
  }

  /* Pas de séance dans cet onglet : un autre en a-t-il une, ouverte à l'instant ? */
  var battement = 0;
  try { battement = Number(window.localStorage.getItem(CLE_BATTEMENT)) || 0; }
  catch (e) { battement = 0; }
  if (battement && Date.now() - battement < FENETRE) {
    rapatrier();
    /* Adopter la séance sans la clé, c'est ouvrir des pages qui ne lisent
       rien : on repasse par la porte. */
    if (!aLaCle()) { versLaPorte(); return; }
    if (inactif()) { fermerSeance(); return; }
    try { window.sessionStorage.setItem(CLE, "oui"); } catch (e) {}
    if (confiner()) return;
    tenirLeBattement();
    surveillerInactivite();
    return;
  }

  /* Ni séance, ni onglet ouvert : la copie de la clé qui traînerait encore
     dans localStorage n'a plus rien à faire là. */
  oublierCopies();
  versLaPorte();

})(window, document);
