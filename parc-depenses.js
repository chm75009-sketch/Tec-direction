/* LES DÉPENSES DU PARC.

   Le détail de l'entretien, pour tout le parc, sur sa propre page. Le tableau
   de bord ne fait que résumer ; ici on voit chaque intervention, et on filtre
   par camion. Demande du 10 novembre 2026 : « si 20 camions concernés on aura
   une liste sans fin » sur le tableau de bord. La liste longue vit donc ici,
   pas sur l'accueil.

   Rien ne se saisit sur cette page : les interventions se créent et se
   modifient sur la fiche de chaque véhicule. Ici, on lit et on filtre. */

"use strict";
(function (window, document) {

  var $ = function (id) { return document.getElementById(id); };
  function ech(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function lire(c, d) { try { return JSON.parse(window.localStorage.getItem(c) || "null") || d; } catch (e) { return d; } }
  function net(v) { return String(v == null ? "" : v).trim(); }
  function fnum(x) { var n = parseFloat(String(x == null ? "" : x).replace(/\s/g, "").replace(",", ".")); return isFinite(n) ? n : 0; }
  function euros(n) {
    var s = (Math.round(n * 100) / 100).toFixed(2).replace(".", ","); var p = s.split(",");
    p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, " "); return p.join(",") + " €";
  }
  var MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août",
    "septembre", "octobre", "novembre", "décembre"];
  function enFrancais(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(net(iso)); if (!m) return "";
    var j = parseInt(m[3], 10); return (j === 1 ? "1er" : j) + " " + MOIS[parseInt(m[2], 10) - 1] + " " + m[1];
  }
  function coutInter(it) { return fnum(it.heures) * (net(it.taux) === "" ? 90 : fnum(it.taux)) + fnum(it.pieces) + fnum(it.sous); }

  var filtre = "";   /* immatriculation choisie, ou "" pour tout le parc */
  /* LES CASES MÈNENT AU DÉTAIL (16 décembre 2026). Demande : « il faut que ce
     soit connecté à la rubrique correspondante pour avoir les détails ». Un
     toucher sur « Dépenses » descend à la liste ; sur « Total », au détail par
     poste ; sur un poste, la liste ne garde que ce poste. */
  var poste = "";    /* poste choisi dans « Par poste », ou "" pour tous */
  function posteDe(x) { return net(x.objet) || "Autre"; }

  function toutes() {
    var out = [];
    lire("flotte-vehicules", []).forEach(function (v) {
      (v.interventions || []).forEach(function (it) {
        out.push({ immat: v.immat || "sans immatriculation", date: it.date, objet: it.objet,
          nature: [net(it.objet)].concat((it.objetsSuite || []).map(net)).filter(Boolean).join(", "),
          par: it.par, cout: coutInter(it), vid: v.id });
      });
    });
    out.sort(function (a, b) { return net(b.date).localeCompare(net(a.date)); });
    return out;
  }

  /* LES COÛTS PAR POSTE ET PAR VÉHICULE (9 décembre 2026). Demande : voir le
     carburant, l'entretien, l'assurance, les pneus, et le coût au kilomètre.
     Le poste est celui de la dépense (liste des paramètres) ; le coût au
     kilomètre se calcule entre le plus ancien et le plus récent relevé. */
  function parType(vis) {
    var T = {};
    vis.forEach(function (x) { var k = net(x.objet) || "Autre"; T[k] = (T[k] || 0) + x.cout; });
    var K = Object.keys(T).sort(function (a, b) { return T[b] - T[a]; });
    if (!K.length) return "";
    return '<div class="sst" id="par-poste">Par poste</div><div class="dl">' + K.map(function (k) {
      return '<div class="dl-l dl-poste' + (k === poste ? " choisi" : "") + '" data-poste="' + ech(k) + '" role="button" tabindex="0"><span class="q"><b>' + ech(k) + '</b></span><span class="rt"><span class="m">' + ech(euros(T[k])) + '</span></span><span class="chev" aria-hidden="true">&#8250;</span></div>';
    }).join("") + "</div>";
  }
  function parVehicule() {
    if (!window.ParcCommun || filtre) return "";
    var P = window.ParcCommun;
    var R = P.vehicules().map(function (v) { var c = P.coutParKm(v); return { v: v, c: c }; })
      .filter(function (r) { return r.c.total > 0; }).sort(function (a, b) { return b.c.total - a.c.total; });
    if (!R.length) return "";
    return '<div class="sst">Par véhicule, et au kilomètre</div><div class="dl">' + R.map(function (r) {
      return '<div class="dl-l"' + (P.lienFiche ? ' data-lien="' + ech(P.lienFiche(r.v.immat, "entretien")) + '"' : "") + '><span class="q"><b>' + ech(P.immat(r.v)) + '</b><span class="sb">' +
        ech(r.c.parKm != null ? P.euros(r.c.parKm) + " par km, sur " + P.entier(r.c.km) + " km relevés" : "coût au km : il faut deux relevés de kilométrage") +
        '</span></span><span class="rt"><span class="m">' + ech(euros(r.c.total)) + "</span></span></div>";
    }).join("") + "</div>";
  }
  /* UNE DÉPENSE QUI N'EST PAS UNE RÉPARATION : carburant, péage, assurance,
     pneus... Elle s'inscrit dans l'entretien du véhicule, au poste choisi. */
  function formulaire() {
    var P = window.ParcCommun; if (!P || !$("ajout")) return;
    /* Le chef de parc qui ne peut que regarder n'ajoute pas de dépense. */
    if (P.peutDepenses && !P.peutDepenses()) { $("ajout").innerHTML = ""; return; }
    var postes = [];
    try { postes = (window.ParcParametres ? window.ParcParametres.lire().typeDepense : []) || []; } catch (e) { postes = []; }
    $("ajout").innerHTML = '<details class="aj"><summary>+ Ajouter une dépense (carburant, péage, assurance, pneus...)</summary><div class="gr2">' +
      '<label><span>Véhicule</span><select id="a-veh"><option value="">- choisir -</option>' + P.vehicules().map(function (v) {
        return '<option value="' + ech(v.id) + '">' + ech(P.immat(v)) + "</option>"; }).join("") + "</select></label>" +
      '<label><span>Poste</span><select id="a-poste">' + postes.map(function (x) { return '<option value="' + ech(x) + '">' + ech(x) + "</option>"; }).join("") + "</select></label>" +
      '<label><span>Date</span><input id="a-date" type="date" value="' + P.iso() + '"></label>' +
      '<label><span>Montant, en euros</span><input id="a-montant" type="text" inputmode="decimal"></label>' +
      '<label><span>Kilométrage</span><input id="a-km" type="text" inputmode="numeric"></label>' +
      '<label><span>Fournisseur</span><input id="a-par" type="text"></label></div>' +
      '<button type="button" id="a-ok" class="aj-ok">Enregistrer la dépense</button><p class="aj-dit" id="a-dit"></p></details>';
    $("a-ok").addEventListener("click", function () {
      var vid = $("a-veh").value, m = P.fnum($("a-montant").value), dit = $("a-dit");
      if (!vid || !(m > 0)) { dit.textContent = "Choisissez le véhicule et indiquez le montant."; return; }
      var L = P.vehicules();
      L.forEach(function (v) {
        if (v.id !== vid) return;
        v.interventions = (v.interventions || []).concat([{ date: $("a-date").value, km: net($("a-km").value).replace(/\s/g, ""),
          objet: $("a-poste").value, par: net($("a-par").value), sous: String(m).replace(".", ",") }]);
        if (P.fnum($("a-km").value) > P.fnum(v.km)) { v.km = net($("a-km").value).replace(/\s/g, ""); v.kmLe = $("a-date").value; }
      });
      try { window.localStorage.setItem("flotte-vehicules", JSON.stringify(L)); } catch (e) {}
      var v0 = P.vehicule(vid);
      P.noter("Dépense ajoutée", P.immat(v0) + " : " + $("a-poste").value + ", " + P.euros(m), vid);
      $("a-montant").value = ""; $("a-km").value = ""; $("a-par").value = "";
      dit.textContent = "Dépense enregistrée."; rendre();
    });
  }
  function rendre() {
    var L = toutes();
    var immats = {};
    L.forEach(function (x) { immats[x.immat] = true; });
    var listeImmats = Object.keys(immats).sort();

    var visV = filtre ? L.filter(function (x) { return x.immat === filtre; }) : L;
    if (poste && !visV.some(function (x) { return posteDe(x) === poste; })) poste = "";
    var vis = poste ? visV.filter(function (x) { return posteDe(x) === poste; }) : visV;
    var total = vis.reduce(function (t, x) { return t + x.cout; }, 0);

    /* Le filtre par véhicule. */
    $("filtre").innerHTML = '<label><span>Véhicule</span><select id="f-veh">' +
      '<option value="">Tout le parc</option>' +
      listeImmats.map(function (im) { return '<option value="' + ech(im) + '"' + (im === filtre ? " selected" : "") + ">" + ech(im) + "</option>"; }).join("") +
      "</select></label>";
    $("f-veh").addEventListener("change", function () { filtre = this.value; rendre(); });

    $("compte").innerHTML = '<div class="tiles">' +
      '<div class="tile" data-aller="liste" role="button" tabindex="0"><div class="v">' + vis.length + '</div><div class="l">Dépense' + (vis.length > 1 ? "s" : "") + " &#8250;</div></div>" +
      '<div class="tile" data-aller="par-poste" role="button" tabindex="0"><div class="v">' + ech(euros(total)) + '</div><div class="l">Total &#8250;</div></div></div>' + parType(visV) + parVehicule();

    var bandeau = poste ? '<div class="pst-ch"><span>Poste : <b>' + ech(poste) + '</b></span><button type="button" data-poste="">Tout afficher &#10005;</button></div>' : "";
    if (!vis.length) {
      $("liste").innerHTML = bandeau + '<p class="rien">Aucune intervention ' + (filtre ? "pour ce véhicule" : "enregistrée") +
        '. Elles se créent sur la fiche de chaque véhicule.</p>';
      return;
    }
    $("liste").innerHTML = bandeau + '<div class="dl">' + vis.map(function (x) {
      var bas = [x.nature || x.objet || "Intervention", x.par].filter(Boolean).join(" · ");
      /* UN CLIC OUVRE LA FICHE DU VÉHICULE, SUR SON ENTRETIEN. La ligne mène à
         la liste des véhicules, filtrée sur l'immatriculation, fiche dépliée sur
         l'onglet Entretien. Un véhicule sans immatriculation n'a pas de fiche à
         ouvrir : il reste une ligne simple. */
      var ouvrable = x.immat && x.immat !== "sans immatriculation";
      var dedans = '<span class="q"><b>' + ech(x.immat) + "</b>" +
        '<span class="sb">' + ech(bas) + "</span></span>" +
        '<span class="rt"><span class="d">' + ech(x.date ? enFrancais(x.date) : "") + "</span>" +
        '<span class="m">' + ech(euros(x.cout)) + "</span></span>";
      if (!ouvrable) return '<div class="dl-l">' + dedans + "</div>";
      return '<a class="dl-l lien-fiche" href="flotte.html?immat=' +
        encodeURIComponent(x.immat) + '&tab=entretien">' + dedans +
        '<span class="chev" aria-hidden="true">&#8250;</span></a>';
    }).join("") + "</div>";
  }

  function descendre(id) {
    var el = $(id); if (!el) return;
    try { el.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e) { el.scrollIntoView(); }
  }
  function toucher(e) {
    var t = e.target && e.target.closest ? e.target : null; if (!t) return;
    var a = t.closest("[data-aller]");
    if (a) { descendre(a.getAttribute("data-aller")); return; }
    var p = t.closest("[data-poste]");
    if (p) {
      var k = p.getAttribute("data-poste");
      poste = (k && k !== poste) ? k : "";
      rendre(); descendre(poste ? "liste" : "par-poste");
    }
  }
  function clavier(e) {
    if ((e.key === "Enter" || e.key === " ") && e.target && e.target.closest &&
        e.target.closest("[data-aller],[data-poste]") && e.target.tagName !== "BUTTON") { e.preventDefault(); toucher(e); }
  }

  function demarrer() {
    if (!$("liste")) return;
    $("compte").addEventListener("click", toucher); $("compte").addEventListener("keydown", clavier);
    $("liste").addEventListener("click", toucher);
    var p = null;
    try { p = (window.Profil && window.Profil.lire) ? window.Profil.lire() : lire("profil-entreprise", {}); } catch (e) { p = {}; }
    if ($("ent")) $("ent").textContent = (p && p.denomination) || "";
    formulaire();
    rendre();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", demarrer);
  else demarrer();

})(window, document);
