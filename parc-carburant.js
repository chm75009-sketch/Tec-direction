/* LE CARBURANT DU PARC (14 décembre 2026).

   Demande du chef de parc, rapportée ce jour : la rubrique carburant sert à
   voir si un chauffeur abuse et si un camion consomme trop. Dans la fiche du
   camion, elle était trop loin. Elle a donc sa page, dans le menu du parc, avec
   une alerte : orange à partir de 10 % au-dessus de la consommation habituelle
   du camion, rouge à 15 %, rouge clignotant à 20 %.

   Les pleins restent où ils sont : des interventions « Carburant » du camion,
   avec les litres et le kilométrage. Rien n'est déplacé ; cette page lit les
   mêmes données et permet d'en ajouter.

   LE CALCUL. Entre deux pleins, la consommation est le volume du second plein
   divisé par les kilomètres parcourus depuis le premier. Un plein dont le
   kilométrage recule, ou saute de plus de 5 000 km, est signalé « kilométrage
   à vérifier » ; ses litres sont reportés sur le plein suivant, pour que le
   calcul reste juste. La référence d'un camion est la médiane de ses propres
   consommations, dès qu'il en a trois. */

"use strict";
(function (window, document) {

  var $ = function (id) { return document.getElementById(id); };
  var P = window.ParcCommun;
  if (!P) return;
  var ech = P.ech, net = P.net, fnum = P.fnum;

  var SAUT_MAX = 5000;     /* au-delà, un écart de compteur est une erreur de saisie */
  var MIN_REF = 3;         /* consommations nécessaires pour fixer la référence  */
  var ouverts = {};
  var pleinsOuverts = {};  /* les pleins dont le détail est ouvert              */        /* les camions dépliés, par identifiant                */
  var recherche = "";
  /* L'onglet ouvert : la fiche à remplir d'abord ; l'historique si on y était
     (le retour depuis la fiche d'un camion ramène au même onglet). */
  var vue = "noter";
  try { if (window.sessionStorage.getItem("cb-vue") === "histo") vue = "histo"; } catch (e) {}
  try { if (new URLSearchParams(location.search).get("camion")) vue = "noter"; } catch (e) {}

  function deci(n, k) { return n.toFixed(k == null ? 1 : k).replace(".", ","); }
  function km(n) { return P.entier(n) + " km"; }

  /* Les chauffeurs, par identifiant, avec leur nom. */
  function chauffeurs() {
    var L = [];
    try { L = (window.Flotte && window.Flotte.salaries) ? window.Flotte.salaries(false) : []; } catch (e) { L = []; }
    return (L || []).slice().sort(function (a, b) { return String(a.nom).localeCompare(String(b.nom), "fr"); });
  }
  function nomDe(id, C) {
    var n = ""; (C || chauffeurs()).forEach(function (s) { if (s.id === id) n = s.nom; });
    return n || "";
  }

  /* L'état d'un écart, selon les seuils demandés. */
  function etatEcart(e) {
    if (e == null) return "";
    if (e >= 0.20) return "tres";
    if (e >= 0.15) return "rouge";
    if (e >= 0.10) return "orange";
    return "vert";
  }
  var RANG = { "": 0, vert: 1, orange: 2, rouge: 3, tres: 4 };
  function pire(a, b) { return (RANG[b] || 0) > (RANG[a] || 0) ? b : a; }
  function mediane(L) {
    var s = L.slice().sort(function (a, b) { return a - b; }), m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  /* Tous les pleins d'un camion, du plus ancien au plus récent, avec la
     consommation et l'écart de chacun. */
  function analyse(v) {
    var pleins = (v.interventions || []).map(function (it, idx) { return { it: it, idx: idx }; })
      .filter(function (o) { return P.estPlein(o.it); })
      .sort(function (a, b) {
        var x = net(a.it.date), y = net(b.it.date);
        if (x !== y) return x < y ? -1 : 1;
        return fnum(a.it.km) - fnum(b.it.km);
      });
    var dernierBon = null, report = 0, L = [];
    pleins.forEach(function (o) {
      var it = o.it, k = fnum(it.km), l = fnum(it.litres);
      var r = { idx: o.idx, date: net(it.date), heure: net(it.heure), km: k, litres: l, chauffeur: net(it.chauffeur), conso: null, anomalie: "" };
      if (!k) r.anomalie = "kilométrage manquant";
      else if (dernierBon) {
        var d = k - dernierBon.km;
        if (d <= 0) r.anomalie = "le compteur recule (" + km(dernierBon.km) + " au plein précédent)";
        else if (d > SAUT_MAX) r.anomalie = "saut de " + km(d) + " depuis le plein précédent";
        else { r.dist = d; r.conso = (report + l) / d * 100; r.reporte = report; }
      }
      if (r.anomalie) { if (dernierBon) report += l; }
      else { dernierBon = r; if (r.conso != null) report = 0; }
      L.push(r);
    });
    var C = L.filter(function (r) { return r.conso != null; }).map(function (r) { return r.conso; });
    var ref = C.length >= MIN_REF ? mediane(C) : null;
    var etat = "", anomalies = 0, dernier = null;
    L.forEach(function (r) {
      if (r.anomalie) { anomalies++; return; }
      if (r.conso != null && ref) { r.ecart = r.conso / ref - 1; r.etat = etatEcart(r.ecart); dernier = r; }
    });
    if (dernier) etat = dernier.etat;
    var litres = L.reduce(function (t, r) { return t + r.litres; }, 0);
    return { v: v, pleins: L, ref: ref, etat: etat, anomalies: anomalies, dernier: dernier, litres: litres,
      pire: L.reduce(function (e, r) { return pire(e, r.etat || ""); }, "") };
  }

  var LIB = { tres: "plus de 20 % au-dessus", rouge: "plus de 15 % au-dessus", orange: "plus de 10 % au-dessus", vert: "normale" };

  function pastille(etat) { return '<span class="cb-pt ' + (etat || "gris") + '" aria-hidden="true"></span>'; }

  /* En tapant la plaque, les pleins du camion s'ouvrent d'eux-mêmes : date,
     kilométrage, litres (14 décembre 2026, demande du chef de parc). */
  function ligneVehicule(A, C, deplie) {
    var v = A.v, d = A.dernier, attitre = nomDe(net(v.conducteur), C);
    var ouvert = deplie ? ouverts[v.id] !== false : !!ouverts[v.id];
    var sous = [];
    if (A.ref) sous.push("habituellement " + deci(A.ref) + " L aux 100 km");
    else sous.push(A.pleins.length < 2 ? "un seul plein" : "référence après " + MIN_REF + " consommations");
    if (attitre) sous.push(attitre);
    var droite = d && d.conso != null
      ? '<span class="cb-v ' + (d.etat || "") + '">' + deci(d.conso) + " L aux 100 km</span>" +
        '<span class="cb-d">' + (d.ecart != null ? (d.ecart >= 0 ? "+" : "") + Math.round(d.ecart * 100) + " %" : "") + "</span>"
      : '<span class="cb-d">pas encore de calcul</span>';
    return '<button type="button" class="cb-l' + (A.etat === "tres" ? " clignote" : "") + '" data-cb="' + ech(v.id) + '"' + (deplie ? ' data-cb-auto="1"' : "") + ' aria-expanded="' + (ouvert ? "true" : "false") + '">' +
      pastille(A.etat) + '<span class="cb-q"><b>' + ech(P.immat(v)) + "</b><span>" + ech(sous.join(" · ")) +
      (A.anomalies ? ' · <em class="cb-an">' + A.anomalies + " kilométrage" + (A.anomalies > 1 ? "s" : "") + " à vérifier</em>" : "") +
      '</span></span><span class="cb-r">' + droite + "</span></button>" +
      (ouvert ? detail(A, C) : "");
  }

  function detail(A, C) {
    var L = A.pleins.slice();
    if (P.ordreRecent && P.ordreRecent()) L.reverse();
    /* CHAQUE PLEIN SE TOUCHE (14 décembre 2026). « Quand tu cliques, tu
       n'as rien » : le plein touché s'ouvre sur son détail, en clair, la
       date et l'heure, les kilomètres parcourus depuis le plein précédent,
       la consommation aux 100 km et au kilomètre. */
    var corps = L.map(function (r) {
      var ch = nomDe(r.chauffeur, C), cle = A.v.id + "|" + r.idx, ouvert = !!pleinsOuverts[cle];
      /* Un nombre ne se coupe pas en fin de ligne (« 1 » puis « 507 km »). */
      var insec = function (t) { return String(t).replace(/ /g, "\u00a0"); };
      var bas = [insec(km(r.km)), insec(deci(r.litres, r.litres % 1 ? 1 : 0) + " L")];
      if (r.dist) bas.push(insec(P.entier(r.dist) + " km") + " parcourus");
      var droite = r.anomalie ? '<span class="cb-an">à vérifier</span>'
        : (r.conso != null ? '<span class="cb-v ' + (r.etat || "") + '">' + deci(r.conso) + " L aux 100 km</span>" +
          (r.ecart != null ? '<span class="cb-d">' + (r.ecart >= 0 ? "+" : "") + Math.round(r.ecart * 100) + " % de l'habitude</span>" : "")
          : '<span class="cb-d">premier plein</span>');
      var lignes = [
        ["Date", (r.date ? P.enFrancais(r.date) : "sans date") + (r.heure ? ", à " + r.heure.replace(":", " h ") : "")],
        ["Kilométrage au compteur", r.km ? km(r.km) : "non noté"],
        ["Litres", deci(r.litres, r.litres % 1 ? 1 : 0) + " L"],
        ["Chauffeur", ch || "non noté"]
      ];
      if (r.anomalie) lignes.push(["À vérifier", r.anomalie]);
      else if (r.conso != null) {
        lignes.push(["Depuis le plein précédent", P.entier(r.dist) + " km parcourus"]);
        lignes.push(["Consommation", deci(r.conso) + " L aux 100 km, soit " + deci(r.conso / 100, 2) + " L par km" +
          (r.reporte ? " (compte aussi " + deci(r.reporte, 0) + " L du plein à vérifier)" : "")]);
        if (A.ref) lignes.push(["Habitude du camion", deci(A.ref) + " L aux 100 km" + (r.ecart != null ? ", ce plein : " + (r.ecart >= 0 ? "+" : "") + Math.round(r.ecart * 100) + " %" : "")]);
      } else lignes.push(["Consommation", "premier plein : elle se calcule à partir du suivant"]);
      return '<button type="button" class="cb-p' + (r.etat === "tres" ? " clignote" : "") + '" data-cbp="' + ech(cle) + '" aria-expanded="' + ouvert + '">' + pastille(r.anomalie ? "orange" : r.etat) +
        '<span class="cb-q"><b>' + ech(r.date ? P.enFrancais(r.date) : "sans date") + (r.heure ? ", " + ech(r.heure.replace(":", " h ")) : "") + "</b><span>" + ech(bas.join(" · ")) +
        '</span></span><span class="cb-r">' + droite + "</span></button>" +
        (ouvert ? '<dl class="cb-pd">' + lignes.map(function (x) { return "<dt>" + ech(x[0]) + "</dt><dd>" + ech(x[1]) + "</dd>"; }).join("") + "</dl>" : "");
    }).join("");
    return '<div class="cb-det">' + (A.pleins.length > 1 && P.boutonOrdre ? '<div class="pc-ordre-l">' + P.boutonOrdre() + "</div>" : "") +
      corps + '<p class="cb-tot">' + A.pleins.length + " plein" + (A.pleins.length > 1 ? "s" : "") + ", " +
      P.entier(A.litres) + " litres au total" + (A.ref ? ", consommation habituelle " + deci(A.ref) + " L/100 km" : "") + ".</p>" +
      '<a class="cb-fiche" href="flotte.html?immat=' + encodeURIComponent(net(A.v.immat)) + '">Ouvrir la fiche du camion</a></div>';
  }

  /* Par chauffeur : l'écart moyen des pleins qu'il a faits. Un plein sans
     chauffeur noté est compté pour le chauffeur attitré du camion. */
  function parChauffeur(T, C) {
    var S = {};
    T.forEach(function (A) {
      A.pleins.forEach(function (r) {
        if (r.ecart == null) return;
        var id = r.chauffeur || net(A.v.conducteur); if (!id) return;
        S[id] = S[id] || { id: id, n: 0, somme: 0, pire: "" };
        S[id].n++; S[id].somme += r.ecart; S[id].pire = pire(S[id].pire, r.etat);
      });
    });
    var L = Object.keys(S).map(function (k) { var s = S[k]; s.moy = s.somme / s.n; s.etat = etatEcart(s.moy); return s; })
      .sort(function (a, b) { return b.moy - a.moy; });
    if (!L.length) return "";
    return '<h2 class="cb-h">Par chauffeur</h2><p class="cb-aide">L\'écart moyen de ses pleins avec la consommation habituelle de chaque camion. Un plein sans chauffeur noté compte pour le chauffeur attitré.</p><div class="cb-liste">' +
      L.map(function (s) {
        return '<div class="cb-l statique' + (s.etat === "tres" ? " clignote" : "") + '">' + pastille(s.etat) +
          '<span class="cb-q"><b>' + ech(nomDe(s.id, C) || s.id) + "</b><span>" + s.n + " plein" + (s.n > 1 ? "s" : "") + " calculé" + (s.n > 1 ? "s" : "") + "</span></span>" +
          '<span class="cb-r"><span class="cb-v ' + s.etat + '">' + (s.moy >= 0 ? "+" : "") + Math.round(s.moy * 100) + " %</span></span></div>";
      }).join("") + "</div>";
  }

  function formulaire(C) {
    /* UN PLEIN N'EST PAS UNE DÉPENSE (14 décembre 2026). La fiche était
       réservée au droit « ajouter une dépense », décoché pour le chef de
       parc : il ne voyait que l'historique. Il suffit maintenant de pouvoir
       modifier les véhicules, ou d'ajouter une dépense. */
    var peut = (P.peutModifier ? P.peutModifier() : true) || (P.peutDepenses ? P.peutDepenses() : true);
    if (!peut) return "";
    var V = P.vehicules().filter(function (v) { return !P.estRemorque(v); })
      .sort(function (a, b) { return P.immat(a).localeCompare(P.immat(b), "fr"); });
    return '<div class="cb-aj" id="cb-aj"><div class="cb-gr">' +
      '<label><span>Camion</span><select id="p-veh"><option value="">- choisir -</option>' +
      V.map(function (v) { return '<option value="' + ech(v.id) + '">' + ech(P.immat(v)) + "</option>"; }).join("") +
      '<option value="__neuf">+ Nouveau camion, pas dans la liste</option></select></label>' +
      /* Un camion qui n'est pas encore dans le parc s'ajoute ici, par sa
         plaque (14 décembre 2026) ; il se complète ensuite dans « Parc ». */
      '<label id="p-neuf-l" hidden><span>Plaque du nouveau camion</span><input id="p-neuf" type="text" autocomplete="off" placeholder="ex. AB-123-CD" style="text-transform:uppercase"></label>' +
      '<label><span>Chauffeur</span><select id="p-ch"><option value="">- à préciser -</option>' +
      C.map(function (s) { return '<option value="' + ech(s.id) + '">' + ech(s.nom) + "</option>"; }).join("") + "</select></label>" +
      '<label><span>Date</span><input id="p-date" type="date" value="' + P.iso() + '"></label>' +
      '<label><span>Kilométrage au compteur</span><input id="p-km" type="text" inputmode="numeric"></label>' +
      '<label><span>Litres</span><input id="p-l" type="text" inputmode="decimal"></label></div>' +
      '<p class="cb-der" id="p-der" hidden></p>' +
      '<button type="button" id="p-ok" class="cb-ok">Enregistrer le plein</button><p class="cb-dit" id="p-dit"></p></div>';
  }

  function brancherFormulaire() {
    if (!$("p-ok")) return;
    /* Le camion choisi montre son dernier plein : date, kilométrage, litres. */
    function dernierPlein() {
      var v = P.vehicule($("p-veh").value), der = $("p-der"), A = v ? analyse(v) : null, r = A && A.pleins.length ? A.pleins[A.pleins.length - 1] : null;
      if (!der) return;
      der.hidden = !r;
      der.textContent = r ? "Dernier plein : " + (r.date ? P.enFrancais(r.date) : "sans date") + ", " + km(r.km) + ", " +
        deci(r.litres, r.litres % 1 ? 1 : 0) + " L." : "";
    }
    $("p-veh").addEventListener("change", function () {
      $("p-neuf-l").hidden = this.value !== "__neuf";
      if (this.value === "__neuf") $("p-neuf").focus();
      var v = P.vehicule(this.value); if (v && net(v.conducteur)) $("p-ch").value = net(v.conducteur);
      dernierPlein();
    });
    /* Venu de la fiche d'un camion : ce camion est déjà choisi. */
    var vu = null; try { vu = new URLSearchParams(location.search).get("camion"); } catch (e) {}
    if (vu && P.vehicule(vu)) { $("p-veh").value = vu; $("p-veh").dispatchEvent(new Event("change")); }
    $("p-ok").addEventListener("click", function () {
      var vid = $("p-veh").value, k = net($("p-km").value).replace(/\s/g, ""), l = net($("p-l").value).replace(".", ","), dit = $("p-dit");
      dit.className = "cb-dit";
      var plaque = net($("p-neuf").value).toUpperCase().replace(/\s+/g, "-");
      if (!vid || (vid === "__neuf" && !plaque) || !(fnum(k) > 0) || !(fnum(l) > 0)) {
        dit.textContent = vid === "__neuf" && !plaque ? "Tapez la plaque du nouveau camion." : "Choisissez le camion, et indiquez le kilométrage et les litres."; return;
      }
      var date = $("p-date").value || P.iso(), ch = $("p-ch").value;
      var L = P.vehicules();
      if (vid === "__neuf") {
        var deja = L.filter(function (v) { return net(v.immat).toUpperCase().replace(/[^A-Z0-9]/g, "") === plaque.replace(/[^A-Z0-9]/g, ""); })[0];
        if (deja) vid = deja.id;
        else {
          vid = "v" + Date.now().toString(36);
          L.push({ id: vid, immat: plaque, genre: "", interventions: [] });
          P.noter("Véhicule ajouté", plaque + " (depuis le carburant)", vid);
          var opt = document.createElement("option"); opt.value = vid; opt.textContent = plaque;
          $("p-veh").insertBefore(opt, $("p-veh").querySelector('option[value="__neuf"]'));
        }
        $("p-veh").value = vid; $("p-neuf").value = ""; $("p-neuf-l").hidden = true;
      }
      L.forEach(function (v) {
        if (String(v.id) !== String(vid)) return;
        var mt = new Date(), heure = String(mt.getHours()).padStart(2, "0") + ":" + String(mt.getMinutes()).padStart(2, "0");
        v.interventions = (v.interventions || []).concat([{ date: date, heure: heure, km: k, objet: "Carburant", litres: l, chauffeur: ch }]);
        if (fnum(k) > fnum(v.km)) { v.km = k; v.kmLe = date; }
      });
      P.garder("flotte-vehicules", L);
      var v0 = P.vehicule(vid);
      P.noter("Plein ajouté", P.immat(v0) + " : " + l + " L à " + P.entier(fnum(k)) + " km" + (ch ? ", " + nomDe(ch) : ""), vid);
      ouverts[vid] = true;
      /* La fiche reste à l'écran, vidée des kilomètres et des litres, prête
         pour le plein suivant. */
      $("p-km").value = ""; $("p-l").value = "";
      dit.className = "cb-dit cb-bien";
      /* Ce qu'il a consommé depuis le plein précédent, tout de suite. */
      var A0 = analyse(v0), r0 = null;
      A0.pleins.forEach(function (r) { if (r.date === date && r.km === fnum(k)) r0 = r; });
      dit.textContent = "Plein enregistré : " + P.immat(v0) + ", " + l + " L à " + P.entier(fnum(k)) + " km, le " + P.enFrancais(date) + "." +
        (r0 && r0.conso != null ? " Depuis le plein précédent : " + P.entier(r0.dist) + " km parcourus, " + deci(r0.conso) + " L aux 100 km." :
          (r0 && r0.anomalie ? " Kilométrage à vérifier : " + r0.anomalie + "." : " Premier plein de ce camion : la consommation se calculera au suivant."));
      dernierPlein();
      rendre();
    });
  }

  function rendre() {
    if (!$("cb")) return;
    var C = chauffeurs();
    var T = P.vehicules().map(analyse).filter(function (A) { return A.pleins.length; });
    var q = net(recherche).toLowerCase();
    /* La plaque se tape avec ou sans tirets ni espaces : « aa581 » trouve
       AA-581-PR. */
    var serre = function (t) { return String(t).toLowerCase().replace(/[^a-z0-9]/g, ""); };
    var vis = T.filter(function (A) {
      if (!q) return true;
      var nom = nomDe(net(A.v.conducteur), C);
      return (P.immat(A.v) + " " + nom).toLowerCase().indexOf(q) >= 0 ||
        (serre(q) && serre(P.immat(A.v)).indexOf(serre(q)) >= 0);
    }).sort(function (a, b) {
      var d = (RANG[b.etat] || 0) - (RANG[a.etat] || 0);
      if (d) return d;
      if (!!b.anomalies !== !!a.anomalies) return b.anomalies ? 1 : -1;
      return P.immat(a.v).localeCompare(P.immat(b.v), "fr");
    });
    var nTres = T.filter(function (A) { return A.etat === "tres"; }).length,
      nRouge = T.filter(function (A) { return A.etat === "rouge"; }).length,
      nOr = T.filter(function (A) { return A.etat === "orange"; }).length,
      nAn = T.filter(function (A) { return A.anomalies; }).length;
    var alerte = "";
    if (nTres || nRouge || nOr) alerte = '<div class="cb-alerte ' + (nTres ? "tres clignote" : (nRouge ? "rouge" : "orange")) + '"><b>Surconsommation</b><span>' +
      [nTres ? nTres + " camion" + (nTres > 1 ? "s" : "") + " à plus de 20 %" : "", nRouge ? nRouge + " à plus de 15 %" : "", nOr ? nOr + " à plus de 10 %" : ""]
        .filter(Boolean).join(", ") + ", au dernier plein, par rapport à " + ((nTres + nRouge + nOr) > 1 ? "leur" : "sa") + " consommation habituelle.</span></div>";
    else if (T.length) alerte = '<div class="cb-alerte vert"><b>Aucune surconsommation</b><span>au dernier plein de chaque camion.</span></div>';
    if (nAn) alerte += '<div class="cb-alerte orange"><b>' + nAn + " camion" + (nAn > 1 ? "s" : "") + '</b><span>avec un kilométrage de plein à vérifier.</span></div>';

    /* DEUX ONGLETS : LA FICHE À REMPLIR, PUIS L'HISTORIQUE (14 décembre 2026).
       Demande de T.E.C : « quand j'ouvre Carburant, j'ai tout l'historique ;
       il faudrait que j'aie la fiche avec les cases à remplir, et un côté
       historique ». La page s'ouvre sur la fiche ; l'historique (alertes,
       recherche, pleins par camion et par chauffeur) a son onglet.

       Le squelette est posé une fois : la fiche et le champ de recherche ne
       sont jamais redessinés, pour que le curseur ne saute pas et que ce qui
       est tapé reste. */
    if (!$("cb-q")) {
      var form = formulaire(C);
      if (!form) vue = "histo";
      $("cb").innerHTML = (form ? '<div class="cb-ong" role="tablist">' +
          '<button type="button" role="tab" data-vue="noter">Noter un plein</button>' +
          '<button type="button" role="tab" data-vue="histo">Historique</button></div>' : "") +
        '<div id="cb-noter">' + form + '</div>' +
        '<div id="cb-histo"><div id="cb-haut"></div>' +
        '<input class="cb-cherche" id="cb-q" type="search" autocomplete="off" placeholder="Plaque ou chauffeur" value="' + ech(recherche) + '">' +
        '<div id="cb-res"></div></div>';
      brancherFormulaire();
      $("cb-q").addEventListener("input", function () {
        recherche = this.value;
        Object.keys(ouverts).forEach(function (k) { if (ouverts[k] === false) delete ouverts[k]; });
        rendre();
      });
      Array.prototype.forEach.call($("cb").querySelectorAll("[data-vue]"), function (b) {
        b.addEventListener("click", function () {
          vue = b.getAttribute("data-vue");
          try { window.sessionStorage.setItem("cb-vue", vue); } catch (e) {}
          rendre(); window.scrollTo(0, 0);
        });
      });
    }
    Array.prototype.forEach.call($("cb").querySelectorAll("[data-vue]"), function (b) {
      b.setAttribute("aria-selected", b.getAttribute("data-vue") === vue ? "true" : "false");
    });
    $("cb-noter").hidden = vue !== "noter";
    $("cb-histo").hidden = vue !== "histo";
    $("cb-haut").innerHTML = alerte;
    $("cb-res").innerHTML = '<h2 class="cb-h">Par camion</h2>' +
      (vis.length ? '<div class="cb-liste">' + vis.map(function (A) { return ligneVehicule(A, C, q && vis.length <= 3); }).join("") + "</div>"
        : '<p class="cb-rien">' + (T.length ? "Aucun camion ne correspond à la recherche." : "Aucun plein enregistré pour l'instant.") + "</p>") +
      parChauffeur(T, C) +
      '<p class="cb-aide">Orange : plus de 10 % au-dessus de la consommation habituelle du camion. Rouge : plus de 15 %. Rouge clignotant : plus de 20 %. La consommation habituelle est la médiane des consommations du camion, à partir de ' + MIN_REF + " pleins calculés.</p>";
  }

  document.addEventListener("click", function (ev) {
    var bp = ev.target.closest ? ev.target.closest("[data-cbp]") : null;
    if (bp) { var kp = bp.getAttribute("data-cbp"); pleinsOuverts[kp] = !pleinsOuverts[kp]; rendre(); return; }
    var b = ev.target.closest ? ev.target.closest("[data-cb]") : null; if (!b) return;
    var id = b.getAttribute("data-cb");
    var etait = b.getAttribute("aria-expanded") === "true";
    ouverts[id] = !etait; rendre();
  });
  document.addEventListener("parc-ordre", rendre);
  /* Un partage reçu d'un autre appareil redessine la page. */
  window.addEventListener("storage", function (e) { if (!e.key || e.key === "flotte-vehicules") rendre(); });

  function demarrer() {
    var p = null;
    try { p = (window.Profil && window.Profil.lire) ? window.Profil.lire() : P.lire("profil-entreprise", {}); } catch (e) { p = {}; }
    if ($("ent")) $("ent").textContent = (p && p.denomination) || "";
    rendre();
  }
  window.ParcCarburant = { analyse: analyse, etatEcart: etatEcart, rendre: rendre };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", demarrer); else demarrer();

})(window, document);
