/* L'INSPECTION D'UN VÉHICULE, SUR LE TÉLÉPHONE (9 décembre 2026).

   Demande : des inspections faites sur place, avec photos. Le chauffeur ou le
   chef de parc fait le tour du véhicule : chaque point est « Bon » ou
   « Défaut » ; un défaut se décrit et se photographie. À l'enregistrement :
   - l'inspection est gardée dans « parc-inspections », par identifiant ;
   - les photos vont dans les documents, rubrique « parc-inspection-<id> » ;
   - le kilométrage relevé met la fiche du véhicule à jour s'il est plus grand ;
   - les défauts ouvrent un ordre de travail, si la case est cochée ;
   - tout s'inscrit au journal du parc. */
"use strict";
(function (window, document) {
  var P = window.ParcCommun; if (!P) return;
  var $ = function (id) { return document.getElementById(id); };
  var ech = P.ech, net = P.net;

  var POINTS = [
    { k: "pneus", lib: "Pneus", q: "usure, coupures, pression" },
    { k: "feux", lib: "Feux et clignotants", q: "avant, arrière, stop, gabarit" },
    { k: "freins", lib: "Freins", q: "efficacité, frein de parc, voyants" },
    { k: "visibilite", lib: "Pare-brise, rétroviseurs, essuie-glaces", q: "impacts, réglage, balais" },
    { k: "niveaux", lib: "Niveaux", q: "huile, liquide de refroidissement, AdBlue, lave-glace" },
    { k: "carrosserie", lib: "Carrosserie", q: "chocs, rayures, portes, hayon" },
    { k: "cabine", lib: "Cabine", q: "propreté, ceinture, tableau de bord, voyants" },
    { k: "securite", lib: "Équipements de sécurité", q: "extincteur, triangle, gilet, cales" },
    { k: "papiers", lib: "Papiers à bord", q: "carte grise, assurance, copie conforme de licence" },
    { k: "chrono", lib: "Chronotachygraphe", q: "fonctionnement, heure, carte insérée" },
    { k: "chargement", lib: "Chargement et arrimage", q: "sangles, plancher, hayon, groupe froid" },
  ];
  var R = {}, NOTES = {}, PHOTOS = {}, GEN = [];

  function rendrePoints() {
    $("i-points").innerHTML = POINTS.map(function (p) {
      var e = R[p.k] || "";
      return '<div class="pt" data-pt="' + p.k + '"><div class="lib">' + ech(p.lib) + '</div><div class="q">' + ech(p.q) + "</div>" +
        '<div class="choix2"><button type="button" class="ok" data-r="' + p.k + '|bon" aria-pressed="' + (e === "bon") + '">Bon</button>' +
        '<button type="button" class="df" data-r="' + p.k + '|defaut" aria-pressed="' + (e === "defaut") + '">Défaut</button></div>' +
        (e === "defaut" ? '<div class="def"><textarea data-note="' + p.k + '" placeholder="Ce qui ne va pas">' + ech(NOTES[p.k] || "") + "</textarea>" +
          '<label class="fichier">Photographier le défaut<input type="file" accept="image/*" capture="environment" multiple hidden data-sans-base="1" data-ph="' + p.k + '"></label>' +
          '<span class="nbph">' + ((PHOTOS[p.k] || []).length ? (PHOTOS[p.k].length + " photo" + (PHOTOS[p.k].length > 1 ? "s" : "") + " prise" + (PHOTOS[p.k].length > 1 ? "s" : "")) : "") + "</span></div>" : "") +
        "</div>";
    }).join("");
  }
  function rendreDernieres() {
    var vid = $("i-veh").value;
    var L = P.inspections().filter(function (x) { return !vid || x.vehicule === vid; }).slice(0, 8);
    $("i-dernieres").innerHTML = L.length ? L.map(function (x) {
      var v = P.vehicule(x.vehicule), d = (x.points || []).filter(function (p) { return p.etat === "defaut"; });
      return '<div class="l ' + (d.length ? "rouge" : "") + '"' + (v && P.lienFiche ? ' data-lien="' + ech(P.lienFiche(v.immat, "hist")) + '"' : "") + '><span class="q"><b>' + ech(v ? P.immat(v) : (x.immat || "")) + "</b>" +
        ech(P.heureFr(x.le) + (x.par ? ", par " + x.par : "") + (x.km ? ", " + P.entier(P.fnum(x.km)) + " km" : "")) +
        (d.length ? "<br>" + ech(d.map(function (p) { return p.lib + (p.note ? " : " + p.note : ""); }).join(" ; ")) : "") +
        '</span><span class="r">' + (d.length ? d.length + " défaut" + (d.length > 1 ? "s" : "") : "Tout est bon") + "</span></div>";
    }).join("") : '<div class="l"><span class="q">Aucune inspection enregistrée' + (vid ? " pour ce véhicule" : "") + ".</span></div>";
  }

  function enregistrer() {
    if (!P.peutInspections()) return;
    var vid = $("i-veh").value, dit = $("i-dit");
    if (!vid) { dit.className = "dit mal"; dit.textContent = "Choisissez d'abord le véhicule."; $("i-veh").focus(); return; }
    var manquants = POINTS.filter(function (p) { return !R[p.k]; });
    if (manquants.length) { dit.className = "dit mal"; dit.textContent = "Il reste " + manquants.length + " point" + (manquants.length > 1 ? "s" : "") + " sans réponse : " + manquants.map(function (p) { return p.lib; }).join(", ") + "."; return; }
    var v = P.vehicule(vid), id = P.idNeuf("ins"), quand = new Date();
    var x = { id: id, vehicule: vid, immat: v ? net(v.immat) : "", le: quand.toISOString(), km: net($("i-km").value).replace(/\s/g, ""),
      par: net($("i-par").value) || P.qui(),
      points: POINTS.map(function (p) { return { k: p.k, lib: p.lib, etat: R[p.k], note: R[p.k] === "defaut" ? net(NOTES[p.k]) : "" }; }) };
    var defauts = x.points.filter(function (p) { return p.etat === "defaut"; });
    /* Le kilométrage relevé met la fiche à jour s'il est plus grand. */
    if (v && P.fnum(x.km) > P.fnum(v.km)) {
      var L = P.vehicules();
      L.forEach(function (y) { if (y.id === vid) { y.km = x.km; y.kmLe = P.iso(quand); } });
      try { window.localStorage.setItem("flotte-vehicules", JSON.stringify(L)); } catch (e) {}
      P.noterChamp("Kilométrage", vid, x.immat || "", P.entier(P.fnum(v.km)) || "vide", P.entier(P.fnum(x.km)));
    }
    var ot = null;
    if (defauts.length && $("i-ot").checked) {
      ot = { id: P.idNeuf("ot"), vehicule: vid, immat: x.immat, objet: defauts.length === 1 ? defauts[0].lib : "Défauts relevés à l'inspection",
        description: defauts.map(function (p) { return p.lib + (p.note ? " : " + p.note : ""); }).join("\n"),
        priorite: "Normale", statut: "Signalé", signaleLe: P.iso(quand), signalePar: x.par, km: x.km, inspection: id,
        suivi: [{ le: quand.toISOString(), statut: "Signalé", qui: P.qui() }] };
      P.garderOrdre(ot);
      defauts.forEach(function (p) { p.ot = ot.id; });
      P.noter("Problème signalé", x.immat + " : " + ot.objet + ", depuis une inspection", vid);
    }
    P.garderInspection(x);
    P.noter("Inspection", x.immat + " : " + (defauts.length ? defauts.length + " défaut" + (defauts.length > 1 ? "s" : "") : "tout est bon"), vid);
    /* Les photos, dans les documents du parc. */
    var fichiers = [];
    Object.keys(PHOTOS).forEach(function (k) {
      var lib = ""; POINTS.forEach(function (p) { if (p.k === k) lib = p.lib; });
      if (R[k] === "defaut") (PHOTOS[k] || []).forEach(function (f, i) { fichiers.push({ f: f, nom: lib + (i ? " " + (i + 1) : "") }); });
    });
    GEN.forEach(function (f, i) { fichiers.push({ f: f, nom: "vue générale " + (i + 1) }); });
    var fin = function () {
      $("i-form").hidden = true; $("i-fait").hidden = false;
      $("i-fait").innerHTML = '<p class="dit ok" style="font-size:16px">Inspection enregistrée : ' + ech(x.immat) + ", " +
        (defauts.length ? defauts.length + " défaut" + (defauts.length > 1 ? "s" : "") + " relevé" + (defauts.length > 1 ? "s" : "") : "tout est bon") +
        (fichiers.length ? ", " + fichiers.length + " photo" + (fichiers.length > 1 ? "s" : "") + " gardée" + (fichiers.length > 1 ? "s" : "") : "") + ".</p>" +
        '<div class="barre-a">' + (ot ? '<a class="bt" href="parc-maintenance.html?ot=' + encodeURIComponent(ot.id) + '">Voir l\'ordre de travail</a>' : "") +
        '<a class="bt sec" href="parc-inspection.html">Nouvelle inspection</a></div>';
      rendreDernieres(); window.scrollTo(0, 0);
    };
    if (!fichiers.length || !window.Documents) { fin(); return; }
    var j = P.enFrancais(P.iso(quand));
    Promise.all(fichiers.map(function (z) {
      return window.Documents.enregistrer("parc-inspection-" + id, { nom: x.immat + ", inspection du " + j + ", " + z.nom + ".jpg",
        sorte: "depose", type: z.f.type || "image/jpeg", contenu: z.f });
    })).then(fin, fin);
  }

  function demarrer() {
    if (!$("i-points")) return;
    var p = null;
    try { p = (window.Profil && window.Profil.lire) ? window.Profil.lire() : P.lire("profil-entreprise", {}); } catch (e) { p = {}; }
    if ($("ent")) $("ent").textContent = (p && p.denomination) || "";
    var V = P.vehicules().filter(function (v) { return true; });
    $("i-veh").innerHTML = '<option value="">- choisir le véhicule -</option>' + V.map(function (v) {
      return '<option value="' + ech(v.id) + '">' + ech(P.immat(v) + (v.marque ? ", " + v.marque : "")) + "</option>"; }).join("");
    $("i-par").value = P.qui();
    try { var q = new URLSearchParams(location.search); if (q.get("v")) $("i-veh").value = q.get("v"); } catch (e) {}
    function majKm() { var v = P.vehicule($("i-veh").value); $("i-km").placeholder = v && net(v.km) ? "dernier relevé : " + P.entier(P.fnum(v.km)) + " km" : ""; rendreDernieres(); }
    $("i-veh").addEventListener("change", majKm); majKm();
    rendrePoints();
    document.addEventListener("click", function (ev) {
      var b = ev.target.closest ? ev.target.closest("[data-r]") : null; if (!b) return;
      var k = b.getAttribute("data-r").split("|"); R[k[0]] = k[1]; rendrePoints();
    });
    document.addEventListener("input", function (ev) { var t = ev.target; if (t.getAttribute && t.getAttribute("data-note")) NOTES[t.getAttribute("data-note")] = t.value; });
    document.addEventListener("change", function (ev) {
      var t = ev.target;
      if (t.getAttribute && t.getAttribute("data-ph")) { var k = t.getAttribute("data-ph"); PHOTOS[k] = (PHOTOS[k] || []).concat(Array.prototype.slice.call(t.files || [])); t.value = ""; rendrePoints(); }
      if (t.id === "i-photos") { GEN = GEN.concat(Array.prototype.slice.call(t.files || [])); t.value = ""; $("i-nbph").textContent = GEN.length ? GEN.length + " photo" + (GEN.length > 1 ? "s" : "") + " générale" + (GEN.length > 1 ? "s" : "") : ""; }
    });
    $("i-enregistrer").addEventListener("click", enregistrer);
    /* Sans le droit aux entretiens, l'inspection n'ouvre pas d'ordre de travail. */
    if (!P.peutEntretiens() && $("i-ot")) { $("i-ot").checked = false; var lo = $("i-ot").closest("label"); if (lo) lo.hidden = true; }
    /* Le chef de parc qui ne peut que regarder (réglé par T.E.C dans « La
       direction ») voit les inspections faites, sans en saisir. */
    if (!P.peutInspections() && $("i-form")) {
      $("i-form").hidden = true;
      $("i-form").insertAdjacentHTML("beforebegin", '<p class="dit">T.E.C ne vous a pas ouvert la saisie des inspections : vous voyez celles qui sont faites.</p>');
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", demarrer);
  else demarrer();
})(window, document);
