/* LA MAINTENANCE DU PARC : LES ORDRES DE TRAVAIL (9 décembre 2026).

   Demande : un vrai suivi des actions, du signalement à la facture.
   Un ordre de travail suit cinq étapes : Signalé, Ordre émis, Au garage,
   Terminé, Clos (ou Annulé). Chaque changement d'étape s'inscrit dans son
   suivi, avec qui et quand, et dans le journal du parc.

   - Le garage vient de la liste des entreprises de maintenance (paramètres).
   - L'immobilisation : du jour où le véhicule s'arrête à son retour prévu. Tant
     qu'elle court, le véhicule est indisponible partout dans le parc.
   - La facture : numéro, date, montant et poste de dépense. À la clôture, elle
     s'inscrit dans l'entretien du véhicule, et donc dans ses coûts.
   - Les photos et pièces : dans les documents, rubrique « parc-ot-<id> ».
   Le chef de parc crée et fait avancer ; il ne supprime pas, sauf si T.E.C
   le lui permet dans « La direction ». */
"use strict";
(function (window, document) {
  var P = window.ParcCommun; if (!P) return;
  var $ = function (id) { return document.getElementById(id); };
  var ech = P.ech, net = P.net;
  var ouverts = {};          /* les cartes dépliées */
  var fStatut = "ouverts", fVeh = "";

  function parcListe(key) {
    try { var e = window.ParcParametres && window.ParcParametres.lire ? window.ParcParametres.lire() : P.lire("parc-parametres", {}); return (e && e[key]) || []; }
    catch (e) { return []; }
  }
  function couleur(st) {
    return st === "Signalé" ? "rouge" : (st === "Clos" ? "vert" : (st === "Annulé" ? "" : "ambre"));
  }
  function nouveau(vid, objet, description) {
    var v = vid ? P.vehicule(vid) : null;
    var o = { id: P.idNeuf("ot"), vehicule: vid || "", immat: v ? net(v.immat) : "", objet: objet || "", description: description || "",
      priorite: "Normale", statut: "Signalé", signaleLe: P.iso(), signalePar: P.qui(), km: v ? net(v.km) : "",
      suivi: [{ le: new Date().toISOString(), statut: "Signalé", qui: P.qui() }] };
    P.garderOrdre(o);
    P.noter("Problème signalé", (o.immat || "véhicule à choisir") + (objet ? " : " + objet : ""), o.vehicule);
    return o;
  }
  /* Une étape change : on la date, on la signe, on la note au journal. */
  function changerStatut(o, st) {
    if (o.statut === st) return;
    o.statut = st;
    o.suivi = (o.suivi || []).concat([{ le: new Date().toISOString(), statut: st, qui: P.qui() }]);
    if (st === "Au garage" && !net(o.immoDebut) && o.priorite === "Bloquante") o.immoDebut = P.iso();
    P.garderOrdre(o);
    P.noter("Ordre de travail : " + st, (o.immat || "") + (o.objet ? ", " + o.objet : ""), o.vehicule);
  }
  /* LA CLÔTURE : la facture entre dans l'entretien du véhicule, une seule fois. */
  function clore(o) {
    var L = P.vehicules(), v = null;
    L.forEach(function (x) { if (x.id === o.vehicule) v = x; });
    if (v && !o.interventionFaite && P.fnum(o.montant) > 0) {
      v.interventions = (v.interventions || []).concat([{ date: net(o.factureDate) || P.iso(), km: net(o.km),
        objet: net(o.poste) || net(o.objet) || "Réparation", par: net(o.garage), sous: net(o.montant), ot: o.id,
        facture: net(o.factureNum) }]);
      if (P.fnum(o.km) > P.fnum(v.km)) { v.km = net(o.km); v.kmLe = net(o.factureDate) || P.iso(); }
      try { window.localStorage.setItem("flotte-vehicules", JSON.stringify(L)); } catch (e) {}
      o.interventionFaite = true;
    }
    if (!net(o.immoFin) && net(o.immoDebut)) o.immoFin = P.iso();
    changerStatut(o, "Clos");
  }

  var CHAMPS = [
    { c: "vehicule", lib: "Véhicule", t: "vehicule" },
    { c: "objet", lib: "Le problème, en quelques mots", t: "text" },
    { c: "priorite", lib: "Priorité", t: "select", opts: ["Normale", "Urgente", "Bloquante : le véhicule ne roule pas"] },
    { c: "km", lib: "Kilométrage", t: "num" },
    { c: "signalePar", lib: "Signalé par", t: "text" },
    { c: "signaleLe", lib: "Signalé le", t: "date" },
    { c: "description", lib: "Description", t: "textarea", large: true },
    { c: "garage", lib: "Garage ou atelier", t: "garage" },
    { c: "rdv", lib: "Rendez-vous au garage le", t: "date" },
    { c: "immoDebut", lib: "Immobilisé à partir du", t: "date" },
    { c: "immoFin", lib: "Retour en service le", t: "date" },
    { c: "factureNum", lib: "Numéro de la facture", t: "text" },
    { c: "factureDate", lib: "Date de la facture", t: "date" },
    { c: "montant", lib: "Montant de la facture, en euros", t: "dec" },
    { c: "poste", lib: "Poste de dépense", t: "parc", parc: "typeDepense" },
    { c: "travaux", lib: "Travaux faits", t: "textarea", large: true },
  ];
  function champ(ch, o) {
    var v = o[ch.c] == null ? "" : String(o[ch.c]), id = "ot-" + o.id + "-" + ch.c;
    var h = '<label' + (ch.large ? ' class="large"' : "") + "><span>" + ech(ch.lib) + "</span>";
    function sel(opts, blanc) {
      return '<select id="' + id + '" data-ot="' + ech(o.id) + '" data-c="' + ch.c + '">' + (blanc !== null ? '<option value="">' + ech(blanc) + "</option>" : "") +
        opts.map(function (x) { var val = Array.isArray(x) ? x[0] : x, lib = Array.isArray(x) ? x[1] : x;
          return '<option value="' + ech(val) + '"' + (val === v ? " selected" : "") + ">" + ech(lib) + "</option>"; }).join("") + "</select>";
    }
    if (ch.t === "vehicule") h += sel(P.vehicules().map(function (x) { return [x.id, P.immat(x)]; }), "- choisir le véhicule -");
    else if (ch.t === "select") h += sel(ch.opts.map(function (x) { return [x.split(" :")[0], x]; }), null);
    else if (ch.t === "garage") { var G = ["Atelier interne"].concat(parcListe("entreprises")); if (v && G.indexOf(v) < 0) G.push(v); h += sel(G, "- à choisir -"); }
    else if (ch.t === "parc") { var L = parcListe(ch.parc); if (v && L.indexOf(v) < 0) L = L.concat([v]); h += sel(L, "- à choisir -"); }
    else if (ch.t === "textarea") h += '<textarea id="' + id + '" data-ot="' + ech(o.id) + '" data-c="' + ch.c + '">' + ech(v) + "</textarea>";
    else h += '<input id="' + id + '" data-ot="' + ech(o.id) + '" data-c="' + ch.c + '" type="' + (ch.t === "date" ? "date" : "text") + '"' +
      (ch.t === "num" ? ' inputmode="numeric"' : (ch.t === "dec" ? ' inputmode="decimal"' : "")) + ' value="' + ech(v) + '">';
    return h + "</label>";
  }

  function carte(o) {
    var v = P.vehicule(o.vehicule), imm = v ? P.immat(v) : (o.immat || "véhicule à choisir");
    var immo = P.immobilise(o);
    var sous = [imm, "signalé le " + P.enFrancais(o.signaleLe), o.priorite !== "Normale" ? o.priorite : "", immo ? "immobilisé" : ""].filter(Boolean).join(" · ");
    var h = '<div class="carte" data-carte="' + ech(o.id) + '"><div class="tt" data-plier="' + ech(o.id) + '"><span class="nom">' +
      ech(o.objet || "Problème à décrire") + '<span class="sous">' + ech(sous) + "</span></span>" +
      '<span class="badge ' + couleur(o.statut) + '">' + ech(o.statut) + "</span></div>";
    if (!ouverts[o.id]) return h + "</div>";
    h += '<div class="corps"><div class="etapes">' + P.STATUTS_OT.map(function (st) {
      return '<button type="button" data-etape="' + ech(st) + '" data-ot="' + ech(o.id) + '" aria-pressed="' + (o.statut === st) + '">' + ech(st) + "</button>";
    }).join("") + "</div>" +
      '<div class="gr">' + CHAMPS.map(function (ch) { return champ(ch, o); }).join("") + "</div>" +
      '<label class="fichier">Ajouter des photos ou la facture<input type="file" accept="image/*,application/pdf" multiple hidden data-sans-base="1" data-photos="' + ech(o.id) + '"></label>' +
      '<div class="vigs" data-vigs="' + ech(o.id) + '"></div>' +
      '<div class="actions">' + (o.statut !== "Clos" && o.statut !== "Annulé" ? '<button type="button" class="plein" data-clore="' + ech(o.id) + '">Clore l\'ordre de travail</button>' : "") +
      (P.peutSupprimer() ? '<button type="button" class="lien" data-sup="' + ech(o.id) + '">Supprimer</button>' : "") + "</div>" +
      '<p class="dit" data-dit="' + ech(o.id) + '">' + (o.interventionFaite ? "La facture est inscrite dans l'entretien du véhicule." : "À la clôture, la facture s'inscrit dans l'entretien du véhicule et dans ses coûts.") + "</p>" +
      '<div class="suivi">' + (o.suivi || []).map(function (s) { return ech(P.heureFr(s.le) + " : " + s.statut + " (" + s.qui + ")"); }).join("<br>") + "</div>" +
      "</div></div>";
    return h;
  }

  function rendre() {
    var L = P.ordres();
    var ind = P.indisponibles();
    var nSig = L.filter(function (o) { return o.statut === "Signalé"; }).length;
    var nCours = L.filter(function (o) { return o.statut === "Ordre émis" || o.statut === "Au garage" || o.statut === "Terminé"; }).length;
    var nImmo = Object.keys(ind).length;
    $("m-compte").innerHTML = '<div class="tiles">' +
      '<div class="tile ' + (nSig ? "rouge" : "") + '"><div class="v">' + nSig + '</div><div class="l">Signalés, à traiter</div></div>' +
      '<div class="tile ' + (nCours ? "ambre" : "") + '"><div class="v">' + nCours + '</div><div class="l">En cours</div></div>' +
      '<div class="tile ' + (nImmo ? "rouge" : "") + '"><div class="v">' + nImmo + '</div><div class="l">Véhicule' + (nImmo > 1 ? "s" : "") + " indisponible" + (nImmo > 1 ? "s" : "") + "</div></div></div>";
    var sv = $("m-f-veh"), garde = sv.value;
    sv.innerHTML = '<option value="">Tout le parc</option>' + P.vehicules().map(function (v) {
      return '<option value="' + ech(v.id) + '">' + ech(P.immat(v)) + "</option>"; }).join("");
    sv.value = garde || fVeh;
    var M = L.filter(function (o) {
      if (fVeh && o.vehicule !== fVeh) return false;
      if (fStatut === "ouverts") return P.ouvert(o) || ouverts[o.id];
      return true;
    });
    $("m-liste").innerHTML = M.length ? M.map(carte).join("") :
      '<p class="rien">' + (fStatut === "ouverts" ? "Aucun ordre de travail ouvert." : "Aucun ordre de travail.") + " Le bouton « Signaler un problème » en ouvre un.</p>";
    Object.keys(ouverts).forEach(function (id) { if (ouverts[id]) vignettes(id); });
    lectureSeule();
    /* Les défauts d'inspection sans ordre de travail : à transformer d'un geste. */
    var D = P.defautsOuverts();
    $("m-defauts-t").hidden = $("m-defauts").hidden = !D.length;
    $("m-defauts").innerHTML = D.map(function (d, i) {
      var v = P.vehicule(d.inspection.vehicule);
      return '<div class="l rouge"' + (v && P.lienFiche ? ' data-lien="' + ech(P.lienFiche(v.immat, "hist")) + '"' : "") + '><span class="q"><b>' + ech(d.point.lib) + "</b>" + ech((v ? P.immat(v) : "") + ", inspection du " + P.enFrancais(d.inspection.le) +
        (d.point.note ? " : " + d.point.note : "")) + '</span><button type="button" class="r" style="border:1px solid #16233a;border-radius:10px;background:#fff;min-height:40px;padding:6px 10px" data-ot-defaut="' +
        ech(d.inspection.id) + "|" + ech(d.point.k) + '">Ouvrir un ordre</button></div>';
    }).join("");
  }

  /* LE CHEF DE PARC QUI NE PEUT QUE REGARDER (10 décembre 2026) : T.E.C l'a
     réglé dans « La direction ». Les ordres se lisent, rien ne se touche. */
  function lectureSeule() {
    if (P.peutEntretiens()) return;
    if ($("m-signaler")) $("m-signaler").hidden = true;
    Array.prototype.forEach.call(document.querySelectorAll("#m-liste [data-ot], #m-liste [data-photos]"), function (el) { el.disabled = true; });
    Array.prototype.forEach.call(document.querySelectorAll("#m-liste .fichier, #m-liste [data-clore], #m-defauts [data-ot-defaut]"), function (el) { el.hidden = true; });
  }
  function vignettes(id) {
    var z = document.querySelector('[data-vigs="' + id + '"]');
    if (!z || !window.Documents) return;
    window.Documents.liste("parc-ot-" + id).then(function (L) {
      z.innerHTML = L.map(function (d) {
        return /^image\//.test(d.type || "") ? '<img alt="" data-img="' + ech(d.id) + '">' :
          '<span class="badge">' + ech(d.nom) + "</span>";
      }).join("");
      Array.prototype.forEach.call(z.querySelectorAll("[data-img]"), function (im) {
        window.Documents.lire(im.getAttribute("data-img")).then(function (d) {
          if (d && d.contenu) im.src = URL.createObjectURL(d.contenu instanceof Blob ? d.contenu : new Blob([d.contenu], { type: d.type || "" }));
        });
      });
    }, function () {});
  }

  function demarrer() {
    if (!$("m-liste")) return;
    var p = null;
    try { p = (window.Profil && window.Profil.lire) ? window.Profil.lire() : P.lire("profil-entreprise", {}); } catch (e) { p = {}; }
    if ($("ent")) $("ent").textContent = (p && p.denomination) || "";
    try {
      var q = new URLSearchParams(location.search);
      if (q.get("nouveau") && P.peutEntretiens()) { var o = nouveau(q.get("nouveau")); ouverts[o.id] = true; history.replaceState(null, "", "parc-maintenance.html?ot=" + o.id); }
      if (q.get("ot")) { ouverts[q.get("ot")] = true; fStatut = ""; $("m-f-statut").value = ""; }
      if (q.get("v")) fVeh = q.get("v");
    } catch (e) {}

    $("m-signaler").addEventListener("click", function () {
      var o = nouveau(fVeh || ""); ouverts = {}; ouverts[o.id] = true; rendre();
      var c = document.querySelector('[data-carte="' + o.id + '"]'); if (c) c.scrollIntoView({ block: "start" });
    });
    $("m-f-statut").addEventListener("change", function () { fStatut = this.value; rendre(); });
    $("m-f-veh").addEventListener("change", function () { fVeh = this.value; rendre(); });

    var hote = document.querySelector("main");
    function ecrire(el, redessiner) {
      if (!P.peutEntretiens()) return;
      var o = P.ordre(el.getAttribute("data-ot")); if (!o) return;
      var c = el.getAttribute("data-c"), avant = o[c];
      o[c] = el.value;
      if (c === "vehicule") { var v = P.vehicule(el.value); o.immat = v ? net(v.immat) : ""; if (v && !net(o.km)) o.km = net(v.km); }
      if (c === "priorite" && el.value === "Bloquante" && !net(o.immoDebut)) o.immoDebut = P.iso();
      P.garderOrdre(o);
      if (avant !== el.value && (el.tagName === "SELECT" || el.type === "date"))
        P.noter("Ordre de travail modifié", (o.immat || "") + " : " + c + " → " + (el.value || "vide"), o.vehicule);
      if (redessiner) rendre();
    }
    hote.addEventListener("input", function (ev) {
      var el = ev.target; if (!el.getAttribute || !el.getAttribute("data-ot") || !el.getAttribute("data-c")) return;
      if (el.tagName === "SELECT" || el.type === "date") return;
      ecrire(el, false);
    });
    hote.addEventListener("change", function (ev) {
      var el = ev.target;
      if (el.getAttribute && el.getAttribute("data-photos")) {
        if (!P.peutEntretiens()) return;
        var id = el.getAttribute("data-photos"), o = P.ordre(id), F = Array.prototype.slice.call(el.files || []);
        if (!F.length || !window.Documents) return;
        Promise.all(F.map(function (f, i) {
          return window.Documents.enregistrer("parc-ot-" + id, { nom: (o && o.immat ? o.immat + ", " : "") + "ordre de travail, " + (f.name || ("photo " + (i + 1))),
            sorte: "depose", type: f.type || "image/jpeg", contenu: f });
        })).then(function () { if (o) P.noter("Pièce ajoutée à un ordre de travail", (o.immat || "") + ", " + F.length + " fichier" + (F.length > 1 ? "s" : ""), o.vehicule); vignettes(id); });
        el.value = ""; return;
      }
      if (!el.getAttribute || !el.getAttribute("data-ot") || !el.getAttribute("data-c")) return;
      ecrire(el, el.tagName === "SELECT" || el.type === "date");
    });
    hote.addEventListener("click", function (ev) {
      var t = ev.target.closest ? ev.target : null; if (!t) return;
      var pl = t.closest("[data-plier]");
      if (pl) { var k = pl.getAttribute("data-plier"); ouverts[k] = !ouverts[k]; rendre(); return; }
      if (!P.peutEntretiens() && t.closest("[data-etape], [data-clore], [data-ot-defaut]")) return;
      var et = t.closest("[data-etape]");
      if (et) { var o = P.ordre(et.getAttribute("data-ot")); if (!o) return;
        if (et.getAttribute("data-etape") === "Clos") clore(o); else changerStatut(o, et.getAttribute("data-etape")); rendre(); return; }
      var cl = t.closest("[data-clore]");
      if (cl) { var o2 = P.ordre(cl.getAttribute("data-clore")); if (!o2) return;
        if (!o2.vehicule) { var d0 = document.querySelector('[data-dit="' + o2.id + '"]'); if (d0) { d0.className = "dit mal"; d0.textContent = "Choisissez d'abord le véhicule."; } return; }
        clore(o2); rendre(); return; }
      var sp = t.closest("[data-sup]");
      if (sp && P.peutSupprimer()) {
        var o3 = P.ordre(sp.getAttribute("data-sup")); if (!o3) return;
        if (!P.confirmer2("Supprimer cet ordre de travail ? Il reste inscrit au journal du parc.")) return;
        var O = P.lire("parc-ordres", {}); delete O[o3.id]; P.garder("parc-ordres", O);
        P.noter("Ordre de travail supprimé", (o3.immat || "") + (o3.objet ? ", " + o3.objet : ""), o3.vehicule);
        delete ouverts[o3.id]; rendre(); return;
      }
      var df = t.closest("[data-ot-defaut]");
      if (df) {
        var parts = df.getAttribute("data-ot-defaut").split("|"), x = P.inspection(parts[0]); if (!x) return;
        var pt = null; (x.points || []).forEach(function (p) { if (p.k === parts[1]) pt = p; });
        if (!pt) return;
        var o4 = nouveau(x.vehicule, pt.lib, "Défaut relevé à l'inspection du " + P.enFrancais(x.le) + (pt.note ? " : " + pt.note : ""));
        if (x.km) { o4.km = x.km; P.garderOrdre(o4); }
        pt.ot = o4.id; P.garderInspection(x);
        ouverts = {}; ouverts[o4.id] = true; rendre(); return;
      }
    });
    rendre();
    var c0 = document.querySelector(".carte .corps"); if (c0) c0.parentNode.scrollIntoView({ block: "start" });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", demarrer);
  else demarrer();
})(window, document);
