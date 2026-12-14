/* LE CONTRÔLE TECHNIQUE DU PARC (14 décembre 2026).

   Demande du chef de parc : le contrôle technique sort de l'onglet Entretien
   et prend une rubrique à lui, comme le carburant. Rien n'est déplacé dans
   les données : cette page lit la date du dernier contrôle de chaque fiche,
   l'échéance que la flotte calcule déjà (Flotte.echeancesVehicule, selon le
   genre du véhicule), et les contrôles passés gardés dans l'historique.

   La recherche se tape avec ou sans tirets ; le champ n'est jamais redessiné,
   pour que le curseur ne saute pas. Une plaque trouvée ouvre d'elle-même la
   liste de ses contrôles. */
"use strict";
(function (window, document) {
  var P = window.ParcCommun; if (!P) return;
  var $ = function (id) { return document.getElementById(id); };
  var ech = P.ech, net = P.net;
  var recherche = "", ouverts = {};
  /* Le compteur touché filtre la liste (14 décembre 2026) : « passe »,
     « bientot », « sans » ; toucher de nouveau remet toute la liste. */
  var filtre = "";
  function dansFiltre(A) {
    if (!filtre) return true;
    var e = A.prochain ? A.prochain.etat : "";
    if (filtre === "passe") return e === "passe";
    if (filtre === "bientot") return e === "rouge" || e === "ambre";
    return !A.prochain;
  }
  var RANG = { passe: 4, rouge: 3, ambre: 2, vert: 1 };

  function estCT(it) { return !!it && (it.auto === "ct" || /^\s*contr[oô]le technique\s*$/i.test(String(it.objet || ""))); }
  function serre(t) { return String(t || "").toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, ""); }
  function delai(j) {
    if (j == null) return "";
    if (j < 0) return "dépassé de " + (-j) + " j";
    if (j === 0) return "aujourd'hui";
    return "dans " + j + " j";
  }

  /* Un camion : son dernier contrôle, le prochain, et ceux qu'on a gardés. */
  function analyse(v) {
    var E = (window.Flotte && window.Flotte.echeancesVehicule) ? window.Flotte.echeancesVehicule(v) : [];
    var e = E.filter(function (x) { return x.quoi === "Contrôle technique"; })[0] || null;
    var vus = {}, passes = [];
    var dern = window.Flotte && window.Flotte.ctDernier ? window.Flotte.ctDernier(v) : net(v.ct);
    var auj = P.iso();
    /* La date rangée à l'import, comptée sur deux ans pour un utilitaire, n'est
       pas un contrôle passé : elle s'écarte du dernier contrôle recalculé. */
    var range = net(v.ct), fausse = range && dern && range !== dern ? range : "";
    (v.interventions || []).filter(estCT).filter(function (it) { return !(fausse && it.auto === "ct" && net(it.date) === fausse); })
      .concat(dern ? [{ date: dern }] : []).forEach(function (it) {
      /* Une date à venir est un « avant le », pas un contrôle passé. */
      var d = net(it.date); if (!d || vus[d] || d > auj) return;
      vus[d] = 1; passes.push({ date: d, km: net(it.km) });
    });
    passes.sort(function (a, b) { return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0); });
    return { v: v, dernier: dern, prochain: e, passes: passes };
  }

  function ligne(A, deplie) {
    var v = A.v, e = A.prochain;
    var ouvert = deplie ? ouverts[v.id] !== false : !!ouverts[v.id];
    var sous = A.dernier ? "dernier le " + P.enFrancais(A.dernier) : "date du dernier contrôle à renseigner";
    var droite = e ? '<span class="ct-v ' + ech(e.etat) + '">' + ech(P.enFrancais(e.date)) + "</span>" +
        '<span class="ct-d">' + ech(delai(e.jours)) + "</span>"
      : '<span class="ct-d">à renseigner</span>';
    var cl = e && e.jours !== null && e.jours <= 3 ? " clig" : "";
    return '<button type="button" class="ct-l' + cl + '" data-ct="' + ech(v.id) + '" aria-expanded="' + (ouvert ? "true" : "false") + '">' +
      '<span class="ct-pt ' + ech(e ? e.etat : "") + '" aria-hidden="true"></span>' +
      '<span class="ct-q"><b>' + ech(P.immat(v)) + "</b><span>" + ech(sous) + "</span></span>" +
      '<span class="ct-r">' + droite + "</span></button>" + (ouvert ? detail(A) : "");
  }

  function detail(A) {
    var L = A.passes.slice();
    if (P.ordreRecent && P.ordreRecent()) L.reverse();
    return '<div class="ct-det">' +
      (A.prochain ? '<p class="ct-sous">Prochain contrôle</p><div class="ct-p"><span class="ct-q"><b>' + ech(P.enFrancais(A.prochain.date)) +
        "</b></span><span class=\"ct-r\"><span class=\"ct-v " + ech(A.prochain.etat) + '">' + ech(delai(A.prochain.jours)) + "</span></span></div>" : "") +
      '<p class="ct-sous">Contrôles passés</p>' +
      (L.length ? L.map(function (r) {
        return '<div class="ct-p"><span class="ct-q"><b>' + ech(P.enFrancais(r.date)) + "</b></span>" +
          '<span class="ct-r"><span class="ct-d">' + (r.km ? ech(P.entier(P.fnum(r.km))) + " km" : "") + "</span></span></div>";
      }).join("") : '<p class="ct-rien">Aucun contrôle enregistré.</p>') +
      '<a class="ct-fiche" href="flotte.html?immat=' + encodeURIComponent(net(A.v.immat)) + '&tab=ech">Saisir ou corriger la date dans la fiche du camion</a></div>';
  }

  function rendre() {
    if (!$("ct")) return;
    var T = P.vehicules().map(analyse);
    var q = net(recherche).toLowerCase();
    var vis = T.filter(dansFiltre).filter(function (A) {
      if (!q) return true;
      return P.immat(A.v).toLowerCase().indexOf(q) >= 0 || (serre(q) && serre(P.immat(A.v)).indexOf(serre(q)) >= 0);
    }).sort(function (a, b) {
      var ra = a.prochain ? RANG[a.prochain.etat] || 0 : 0, rb = b.prochain ? RANG[b.prochain.etat] || 0 : 0;
      if (!a.prochain !== !b.prochain) return a.prochain ? -1 : 1;
      if (ra !== rb) return rb - ra;
      if (a.prochain && b.prochain && a.prochain.jours !== b.prochain.jours) return a.prochain.jours - b.prochain.jours;
      return P.immat(a.v).localeCompare(P.immat(b.v), "fr");
    });
    var nPasse = T.filter(function (A) { return A.prochain && A.prochain.etat === "passe"; }).length;
    var nBientot = T.filter(function (A) { return A.prochain && (A.prochain.etat === "rouge" || A.prochain.etat === "ambre"); }).length;
    var nSans = T.filter(function (A) { return !A.prochain; }).length;
    /* Le champ est posé une fois, jamais redessiné. */
    if (!$("ct-q")) {
      $("ct").innerHTML = '<div id="ct-haut"></div>' +
        '<input class="ct-cherche" id="ct-q" type="search" autocomplete="off" placeholder="Plaque du camion" value="' + ech(recherche) + '">' +
        '<div id="ct-res"></div>';
      $("ct-q").addEventListener("input", function () {
        recherche = this.value;
        Object.keys(ouverts).forEach(function (k) { if (ouverts[k] === false) delete ouverts[k]; });
        rendre();
      });
    }
    var tuile = function (k, n, t, c) {
      return '<button type="button" class="ct-tuile ' + c + (filtre === k ? " choisie" : "") + '" data-ctf="' + k + '" aria-pressed="' + (filtre === k) + '">' +
        '<div class="n">' + n + '</div><div class="t">' + t + "</div></button>";
    };
    $("ct-haut").innerHTML = '<div class="ct-tuiles">' + tuile("passe", nPasse, "Dépassés", nPasse ? "rouge" : "") +
      tuile("bientot", nBientot, "À faire bientôt", nBientot ? "orange" : "") + tuile("sans", nSans, "Date à renseigner", "") + "</div>" +
      (filtre ? '<p class="ct-filtre">' + vis.length + " camion" + (vis.length > 1 ? "s" : "") + " affiché" + (vis.length > 1 ? "s" : "") +
        ' · <button type="button" class="ct-tout" data-ctf="">Voir tous les camions</button></p>' : "");
    $("ct-res").innerHTML = '<h2 class="ct-h">' + (filtre === "passe" ? "Contrôles dépassés" : filtre === "bientot" ? "Contrôles à faire bientôt" : filtre === "sans" ? "Date du dernier contrôle à renseigner" : "Par camion") + "</h2>" +
      (vis.length ? '<div class="ct-liste">' + vis.map(function (A) { return ligne(A, q && vis.length <= 3); }).join("") + "</div>"
        : '<p class="ct-rien">' + (T.length ? "Aucun camion ne correspond à la recherche." : "Aucun véhicule dans le parc.") + "</p>") +
      '<p class="ct-aide">L\'échéance se calcule à partir de la date du dernier contrôle, selon le genre du véhicule. ' +
      "Orange : dans 15 jours ou moins. Rouge : dans 10 jours ou moins. Clignotant : dans 3 jours ou moins, ou dépassé.</p>";
  }

  document.addEventListener("click", function (ev) {
    var f = ev.target.closest ? ev.target.closest("[data-ctf]") : null;
    if (f) { var k = f.getAttribute("data-ctf"); filtre = filtre === k ? "" : k; rendre(); return; }
    var b = ev.target.closest ? ev.target.closest("[data-ct]") : null; if (!b) return;
    ouverts[b.getAttribute("data-ct")] = b.getAttribute("aria-expanded") !== "true"; rendre();
  });
  document.addEventListener("parc-ordre", rendre);
  window.addEventListener("storage", function (e) { if (!e.key || e.key === "flotte-vehicules") rendre(); });

  function demarrer() {
    var p = null;
    try { p = (window.Profil && window.Profil.lire) ? window.Profil.lire() : P.lire("profil-entreprise", {}); } catch (e) { p = {}; }
    if ($("ent")) $("ent").textContent = (p && p.denomination) || "";
    rendre();
  }
  window.ParcControle = { analyse: analyse, estCT: estCT, rendre: rendre };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", demarrer); else demarrer();
})(window, document);
