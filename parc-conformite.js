/* LA CONFORMITÉ DU PARC (9 décembre 2026).

   Demande : une rubrique à part pour la conformité, tachygraphe,
   téléchargements, contrôles, licences et ADR. Elle ne crée aucune donnée :
   elle lit les échéances que la flotte calcule déjà (Flotte.echeances) et les
   range en tableau, un véhicule par ligne, un contrôle par colonne. Les
   conducteurs (permis, carte, formation, visite) suivent, quand la personne
   qui regarde a le droit de les voir. */
"use strict";
(function (window, document) {
  var P = window.ParcCommun; if (!P) return;
  var $ = function (id) { return document.getElementById(id); };
  var ech = P.ech;
  var COLS = [
    ["Contrôle technique", "Contrôle technique"],
    ["Chronotachygraphe", "Chrono­tachygraphe"],
    ["Téléchargement de l'unité embarquée", "Téléchargement"],
    ["Limiteur", "Limiteur"],
    ["Copie conforme", "Copie conforme"],
    ["Assurance", "Assurance"],
    ["Agrément ADR", "ADR"],
  ];
  function rang(e) { return { passe: 4, rouge: 3, ambre: 2, vert: 1 }[e] || 0; }

  function rendre() {
    var E = (window.Flotte && window.Flotte.echeances) ? window.Flotte.echeances() : [];
    var V = P.vehicules(), parImmat = {};
    V.forEach(function (v) { parImmat[P.immat(v)] = v; });
    var M = {};
    E.forEach(function (e) {
      if (!parImmat[e.qui]) return;
      var k = e.qui + "|" + e.quoi;
      if (!M[k] || (e.jours != null && (M[k].jours == null || e.jours < M[k].jours))) M[k] = e;
    });
    var nPasse = 0, nProche = 0, nOk = 0;
    Object.keys(M).forEach(function (k) { var e = M[k]; if (e.etat === "passe") nPasse++; else if (e.etat === "rouge" || e.etat === "ambre") nProche++; else nOk++; });
    $("c-compte").innerHTML = '<div class="tiles">' +
      '<div class="tile ' + (nPasse ? "rouge" : "") + '"><div class="v">' + nPasse + '</div><div class="l">Contrôles dépassés</div></div>' +
      '<div class="tile ' + (nProche ? "ambre" : "") + '"><div class="v">' + nProche + '</div><div class="l">À faire bientôt</div></div>' +
      '<div class="tile vert"><div class="v">' + nOk + '</div><div class="l">À jour</div></div></div>';
    var lignes = V.slice().sort(function (a, b) {
      var ra = 0, rb = 0;
      COLS.forEach(function (c) { var x = M[P.immat(a) + "|" + c[0]], y = M[P.immat(b) + "|" + c[0]]; ra = Math.max(ra, rang(x && x.etat)); rb = Math.max(rb, rang(y && y.etat)); });
      return rb - ra || P.immat(a).localeCompare(P.immat(b));
    });
    $("c-mx").innerHTML = "<thead><tr><th>Véhicule</th>" + COLS.map(function (c) { return "<th>" + ech(c[1]) + "</th>"; }).join("") + "</tr></thead><tbody>" +
      lignes.map(function (v) {
        var im = P.immat(v);
        return '<tr data-lien="flotte.html?immat=' + encodeURIComponent(v.immat || "") + '&amp;tab=ech"><td class="c"><a href="flotte.html?immat=' + encodeURIComponent(v.immat || "") + '&tab=ech">' + ech(im) + "</a></td>" +
          COLS.map(function (c) {
            var e = M[im + "|" + c[0]];
            if (c[0] === "Agrément ADR" && v.adr === "non") return '<td class="vide">sans objet</td>';
            if (!e) return '<td class="vide">-</td>';
            var j = e.jours;
            return '<td class="' + ech(e.etat) + (j !== null && j <= 3 ? " clig" : "") + '">' + ech(P.enFrancais(e.date)) + "<br>" +
              ech(j < 0 ? "dépassée de " + (-j) + " j" : (j === 0 ? "aujourd'hui" : "dans " + j + " j")) + "</td>";
          }).join("") + "</tr>";
      }).join("") + "</tbody>";
    /* Les conducteurs : ce que la flotte rend d'eux, quand on peut les voir. */
    var noms = {}; V.forEach(function (v) { noms[P.immat(v)] = 1; });
    var C = E.filter(function (e) { return !noms[e.qui] && (e.etat === "passe" || e.etat === "rouge" || e.etat === "ambre"); })
      .sort(function (a, b) { return (a.jours == null ? 1e9 : a.jours) - (b.jours == null ? 1e9 : b.jours); });
    if (!P.conducteursVisibles()) { $("c-con-t").hidden = true; $("c-con").innerHTML = ""; }
    else $("c-con").innerHTML = C.length ? '<div class="lignes">' + C.map(function (e) {
      return '<div class="l ' + (e.etat === "passe" || e.etat === "rouge" ? "rouge" : "ambre") + '"><span class="q"><b>' + ech(e.qui) + "</b>" + ech(e.quoi) +
        '</span><span class="r">' + ech(e.jours < 0 ? "dépassée de " + (-e.jours) + " j" : "le " + P.enFrancais(e.date)) + "</span></div>";
    }).join("") + "</div>" : '<p class="rien">Aucun permis, carte, formation ni visite à renouveler dans les délais d\'alerte.</p>';
    var L = [];
    if (P.role() !== "parc") L.push(['conformite-transport.html', "Suivi tachygraphe", "cartes conducteur, téléchargements et infractions relevées"]);
    if (P.role() !== "parc") L.push(['contraventions.html', "Avis de contravention", "les avis reçus et leur traitement"]);
    L.push(['flotte.html?faire=bord', "Papiers à bord", "contrôler, véhicule par véhicule, les documents qui doivent être à bord"]);
    L.push(['parc-inspection.html', "Faire une inspection", "le tour du véhicule, avec photos"]);
    $("c-liens").innerHTML = L.map(function (x) {
      return '<a class="l" href="' + x[0] + '"><span class="q"><b>' + ech(x[1]) + "</b>" + ech(x[2]) + '</span><span class="r">&rsaquo;</span></a>';
    }).join("");
  }
  function demarrer() {
    if (!$("c-mx")) return;
    var p = null;
    try { p = (window.Profil && window.Profil.lire) ? window.Profil.lire() : P.lire("profil-entreprise", {}); } catch (e) { p = {}; }
    if ($("ent")) $("ent").textContent = (p && p.denomination) || "";
    rendre();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", demarrer);
  else demarrer();
})(window, document);
