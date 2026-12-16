/* LES SINISTRES DU PARC.

   Volet 5 de la gestion de parc (modèle FleetNote / Avrios, demande du
   10 novembre 2026). On déclare un sinistre par véhicule : sa date, son type
   (pris dans les paramètres du parc), le conducteur, le coût estimé et le
   statut, en cours ou clos. Le tableau de bord en tire le nombre de sinistres
   en cours.

   Tout est gardé sur le poste, dans « parc-sinistres ». Rien ne s'efface sur un
   seul geste : une suppression demande deux confirmations (10 décembre 2026). */

"use strict";
(function (window, document) {

  var CLE = "parc-sinistres";
  var $ = function (id) { return document.getElementById(id); };
  function ech(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;")
      .replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function lire(c, d) { try { return JSON.parse(window.localStorage.getItem(c) || "null") || d; } catch (e) { return d; } }
  function garder(c, v) { try { window.localStorage.setItem(c, JSON.stringify(v)); } catch (e) {} }
  function net(v) { return String(v == null ? "" : v).trim(); }
  function sinistres() { return lire(CLE, []); }
  function garderS(L) { garder(CLE, L); }

  var MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août",
    "septembre", "octobre", "novembre", "décembre"];
  function enFrancais(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(net(iso)); if (!m) return "";
    var j = parseInt(m[3], 10); return (j === 1 ? "1er" : j) + " " + MOIS[parseInt(m[2], 10) - 1] + " " + m[1];
  }
  function iso(d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function euros(n) {
    var x = parseFloat(String(n == null ? "" : n).replace(/\s/g, "").replace(",", ".")); if (!isFinite(x)) x = 0;
    var s = (Math.round(x * 100) / 100).toFixed(2).replace(".", ","); var p = s.split(",");
    p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, " "); return p.join(",") + " €";
  }

  function vehicules() { return lire("flotte-vehicules", []); }
  function parcListe(key) {
    try {
      if (window.ParcParametres && window.ParcParametres.lire) { var e = window.ParcParametres.lire(); return (e && e[key]) || []; }
      var j = JSON.parse(window.localStorage.getItem("parc-parametres") || "null"); return (j && j[key]) || [];
    } catch (e) { return []; }
  }
  function salaries() {
    var r = lire("registre-personnel", {});
    return ((r && r.salaries) || []).filter(function (s) { return net(s.nom) || net(s.pre); })
      .map(function (s) { return (net(s.nom) + " " + net(s.pre)).trim(); });
  }

  var STATUTS = ["En cours", "Clos"];

  function champ(ch, valeur, pref) {
    var id = pref + "-" + ch.c, v = net(valeur);
    var h = '<label' + (ch.large ? ' class="large"' : "") + '><span>' + ech(ch.lib) + "</span>";
    function sel(opts, blanc) {
      return '<select id="' + id + '" data-ch="' + ch.c + '">' +
        (blanc ? '<option value="">' + ech(blanc) + "</option>" : "") +
        opts.map(function (o) { return '<option value="' + ech(o) + '"' + (o === v ? " selected" : "") + ">" + ech(o) + "</option>"; }).join("") +
        "</select>";
    }
    if (ch.t === "vehicule") h += sel(vehicules().map(function (x) { return x.immat || "sans immatriculation"; }), "- véhicule -");
    else if (ch.t === "salarie") h += sel(salaries(), "- conducteur -");
    else if (ch.t === "parc") h += sel(parcListe(ch.parc), "- à préciser -");
    else if (ch.t === "statut") h += sel(STATUTS, "");
    else if (ch.t === "choix") h += sel(ch.opts, "- à préciser -");
    else if (ch.t === "textarea") h += '<textarea id="' + id + '" data-ch="' + ch.c + '">' + ech(valeur) + "</textarea>";
    else h += '<input type="' + (ch.t === "date" ? "date" : "text") + '" id="' + id + '" data-ch="' + ch.c + '" value="' + ech(valeur) + '"' + (ch.t === "dec" ? ' inputmode="decimal"' : "") + ">";
    return h + "</label>";
  }

  var CHAMPS = [
    { c: "date", lib: "Date du sinistre", t: "date" },
    { c: "vehicule", lib: "Véhicule", t: "vehicule" },
    { c: "type", lib: "Type de sinistre", t: "parc", parc: "typeSinistre" },
    { c: "conducteur", lib: "Conducteur", t: "salarie" },
    { c: "montant", lib: "Coût estimé, en euros", t: "dec" },
    { c: "statut", lib: "Statut", t: "statut" },
    { c: "note", lib: "Description et circonstances", t: "textarea", large: true },
    /* LE SINISTRE JUSQU'À SA CLÔTURE (9 décembre 2026) : l'assurance, la
       responsabilité, l'indemnisation et la date de clôture, avec les photos. */
    { c: "lieu", lib: "Lieu", t: "text" },
    { c: "tiers", lib: "Tiers en cause", t: "text" },
    { c: "assureur", lib: "Assureur", t: "text" },
    { c: "dossier", lib: "Numéro de dossier ou de sinistre", t: "text" },
    { c: "constat", lib: "Constat amiable", t: "choix", opts: ["Oui", "Non"] },
    { c: "responsabilite", lib: "Responsabilité", t: "choix", opts: ["À déterminer", "Non responsable", "Partagée", "Responsable"] },
    { c: "indemnite", lib: "Indemnisation reçue, en euros", t: "dec" },
    { c: "indemniseLe", lib: "Indemnisé le", t: "date" },
    { c: "closLe", lib: "Clos le", t: "date" },
  ];

  var ouvert = {};

  function peutSupprimer() { return !window.ParcCommun || window.ParcCommun.peutSupprimer(); }
  function peutModifier() { return !window.ParcCommun || !window.ParcCommun.peutSinistres || window.ParcCommun.peutSinistres(); }
  function confirmer2(m) {
    if (window.ParcCommun && window.ParcCommun.confirmer2) return window.ParcCommun.confirmer2(m);
    return window.confirm(m) && window.confirm("Deuxième confirmation : supprimer définitivement ? Cette action ne se rattrape pas.");
  }
  function noter(quoi, s) {
    if (!window.ParcCommun) return;
    var vid = ""; vehicules().forEach(function (v) { if ((v.immat || "sans immatriculation") === s.vehicule) vid = v.id; });
    window.ParcCommun.noter(quoi, [s.vehicule, s.type, s.date ? enFrancais(s.date) : ""].filter(Boolean).join(", "), vid);
  }
  function vignettes(id) {
    var z = document.querySelector('[data-svigs="' + id + '"]');
    if (!z || !window.Documents) return;
    window.Documents.liste("parc-sinistre-" + id).then(function (L) {
      z.innerHTML = L.map(function (d) { return /^image\//.test(d.type || "") ? '<img alt="" data-img="' + ech(d.id) + '">' : '<span class="pj">' + ech(d.nom) + "</span>"; }).join("");
      Array.prototype.forEach.call(z.querySelectorAll("[data-img]"), function (im) {
        window.Documents.lire(im.getAttribute("data-img")).then(function (d) {
          if (d && d.contenu) im.src = URL.createObjectURL(d.contenu instanceof Blob ? d.contenu : new Blob([d.contenu], { type: d.type || "" }));
        });
      });
    }, function () {});
  }
  function rendre() {
    var L = sinistres();
    /* Un identifiant à chaque sinistre, pour y ranger ses photos. */
    var sansId = false;
    L.forEach(function (s, i) { if (!s.id) { s.id = "sin-" + Date.now().toString(36) + "-" + i; sansId = true; } });
    if (sansId) garderS(L);
    var enCours = L.filter(function (s) { return (s.statut || "En cours") === "En cours"; }).length;
    var clos = L.length - enCours;
    var cout = L.reduce(function (t, s) { var x = parseFloat(String(s.montant || "").replace(/\s/g, "").replace(",", ".")); return t + (isFinite(x) ? x : 0); }, 0);
    $("compte").innerHTML = '<div class="tiles">' +
      '<div class="tile rouge"><div class="v">' + enCours + '</div><div class="l">En cours</div></div>' +
      '<div class="tile"><div class="v">' + clos + '</div><div class="l">Clos</div></div>' +
      '<div class="tile"><div class="v">' + ech(euros(cout)) + '</div><div class="l">Coût cumulé</div></div></div>';

    var hote = $("liste");
    if (!L.length) { hote.innerHTML = '<p class="rien">Aucun sinistre déclaré. Le bouton ci-dessus en ajoute un.</p>'; return; }
    hote.innerHTML = L.map(function (s, i) {
      var est = !!ouvert[i];
      var statut = s.statut || "En cours";
      var sous = [s.vehicule, s.type, s.montant ? euros(s.montant) : ""].filter(Boolean).join(" · ");
      return '<div class="carte-s" data-i="' + i + '">' +
        '<div class="tt" data-plier="' + i + '"><span class="nom">' + ech(s.date ? enFrancais(s.date) : "Sans date") +
        '<span class="sous">' + ech(sous || "à compléter") + "</span></span>" +
        '<span class="st ' + (statut === "Clos" ? "clos" : "cours") + '">' + ech(statut) + "</span></div>" +
        (est ? '<div class="corps"><div class="gr">' + CHAMPS.map(function (ch) { return champ(ch, s[ch.c], "s" + i); }).join("") + "</div>" +
          '<label class="fichier-s">Ajouter des photos ou le constat<input type="file" accept="image/*,application/pdf" multiple hidden data-sans-base="1" data-sph="' + ech(s.id) + '"></label>' +
          '<div class="vigs-s" data-svigs="' + ech(s.id) + '"></div>' +
          (peutSupprimer() ? '<div class="actions"><button type="button" class="lien" data-sup="' + i + '">Supprimer ce sinistre</button></div>' : "") + "</div>" : "") +
        "</div>";
    }).join("");

    L.forEach(function (s, i) { if (ouvert[i]) vignettes(s.id); });
    if (!peutModifier()) {
      Array.prototype.forEach.call(hote.querySelectorAll("[data-ch], [data-sph]"), function (el) { el.disabled = true; });
      Array.prototype.forEach.call(hote.querySelectorAll(".fichier-s"), function (el) { el.hidden = true; });
      return;
    }
    L.forEach(function (s, i) {
      if (!ouvert[i]) return;
      var cadre = hote.querySelector('[data-i="' + i + '"]');
      if (!cadre) return;
      Array.prototype.forEach.call(cadre.querySelectorAll("[data-ch]"), function (el) {
        var quand = (el.tagName === "SELECT" || el.type === "date") ? "change" : "input";
        el.addEventListener(quand, function () {
          var T = sinistres(); if (!T[i]) return; var ch0 = el.getAttribute("data-ch"); T[i][ch0] = el.value;
          if (ch0 === "statut" && el.value === "Clos" && !T[i].closLe) T[i].closLe = iso(new Date());
          garderS(T);
          if (quand === "change") noter("Sinistre modifié", T[i]);
          /* Le coût se tape chiffre par chiffre : la page ne se redessine qu'à
             la sortie de la case (16 décembre 2026, « 1500 » devenait « 1 »). */
          if (el.getAttribute("data-ch") === "statut" || el.getAttribute("data-ch") === "vehicule" ||
            el.getAttribute("data-ch") === "type") rendre();
        });
        if (el.getAttribute("data-ch") === "montant") el.addEventListener("change", function () { rendre(); });
      });
    });
  }

  function demarrer() {
    if (!$("liste")) return;
    var p = null;
    try { p = (window.Profil && window.Profil.lire) ? window.Profil.lire() : lire("profil-entreprise", {}); } catch (e) { p = {}; }
    if ($("ent")) $("ent").textContent = (p && p.denomination) || "";

    if (!peutModifier()) $("ajouter").hidden = true;
    $("ajouter").addEventListener("click", function () {
      if (!peutModifier()) return;
      var L = sinistres(); L.unshift({ id: "sin-" + Date.now().toString(36), date: iso(new Date()), statut: "En cours" }); garderS(L);
      noter("Sinistre déclaré", L[0]);
      ouvert = { 0: true }; rendre();
      window.scrollTo(0, 0);
    });

    document.addEventListener("click", function (ev) {
      var t = ev.target.closest ? ev.target.closest("[data-plier]") : null;
      if (t) { var k = t.getAttribute("data-plier"); ouvert[k] = !ouvert[k]; rendre(); return; }
      var s = ev.target.closest ? ev.target.closest("[data-sup]") : null;
      if (s) {
        if (!peutSupprimer()) return;
        if (!confirmer2("Supprimer ce sinistre ? Cette action ne se rattrape pas.")) return;
        var L = sinistres(), k0 = parseInt(s.getAttribute("data-sup"), 10); if (L[k0]) noter("Sinistre supprimé", L[k0]);
        L.splice(k0, 1); garderS(L); ouvert = {}; rendre();
      }
    });

    document.addEventListener("change", function (ev) {
      var t = ev.target; if (!t.getAttribute || !t.getAttribute("data-sph") || !window.Documents || !peutModifier()) return;
      var id = t.getAttribute("data-sph"), F = Array.prototype.slice.call(t.files || []); if (!F.length) return;
      var s0 = null; sinistres().forEach(function (x) { if (x.id === id) s0 = x; });
      Promise.all(F.map(function (f, k) {
        return window.Documents.enregistrer("parc-sinistre-" + id, { nom: ((s0 && s0.vehicule) ? s0.vehicule + ", " : "") + "sinistre, " + (f.name || "photo " + (k + 1)),
          sorte: "depose", type: f.type || "image/jpeg", contenu: f });
      })).then(function () { if (s0) noter("Photo ajoutée à un sinistre", s0); vignettes(id); });
      t.value = "";
    });
    rendre();
  }

  /* Ce que le tableau de bord lit. */
  window.ParcSinistres = {
    enCours: function () { return sinistres().filter(function (s) { return (s.statut || "En cours") === "En cours"; }).length; },
    total: function () { return sinistres().length; },
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", demarrer);
  else demarrer();

})(window, document);
