/* LES RAPPORTS DU PARC (9 décembre 2026).

   Demande : des rapports sur les échéances, les véhicules indisponibles, les
   coûts et les anomalies, avec un export Excel et PDF, le journal des
   modifications et les droits d'accès. Tout est lu, rien n'est saisi ici.
   - L'Excel passe par tableur-export.js, comme les autres classeurs de
     l'application : une feuille par rapport.
   - Le PDF passe par l'impression du navigateur, qui propose « Enregistrer en
     PDF » ; la barre des rubriques et les boutons ne s'impriment pas. */
"use strict";
(function (window, document) {
  var P = window.ParcCommun; if (!P) return;
  var $ = function (id) { return document.getElementById(id); };
  var ech = P.ech, net = P.net;
  var fJVeh = "", nJ = 60, fEVeh = "", nE = 60, qE = "";

  function echeances() {
    var E = (window.Flotte && window.Flotte.echeances) ? window.Flotte.echeances() : [];
    return E.filter(function (e) { return e.date && e.jours != null && e.jours <= 60; })
      .sort(function (a, b) { return a.jours - b.jours; });
  }
  function tranche(j) { return j < 0 ? "Dépassée" : (j <= 3 ? "Sous 3 jours" : (j <= 10 ? "Sous 10 jours" : (j <= 15 ? "Sous 15 jours" : (j <= 30 ? "Sous 30 jours" : "Sous 60 jours")))); }
  function dite(j) { return j < 0 ? "dépassée de " + (-j) + " j" : (j === 0 ? "aujourd'hui" : "dans " + j + " j"); }
  function indispo() {
    var I = P.indisponibles();
    return Object.keys(I).map(function (vid) { return { v: P.vehicule(vid), o: I[vid] }; });
  }
  function couts() {
    return P.vehicules().map(function (v) { return { v: v, c: P.coutParKm(v) }; })
      .filter(function (r) { return r.c.total > 0; }).sort(function (a, b) { return b.c.total - a.c.total; });
  }
  function anomalies() {
    var A = [];
    P.defautsOuverts().forEach(function (d) {
      var v = P.vehicule(d.inspection.vehicule);
      A.push({ quoi: "Défaut d'inspection sans ordre de travail", qui: v ? P.immat(v) : "", detail: d.point.lib + (d.point.note ? " : " + d.point.note : ""), le: net(d.inspection.le).slice(0, 10), lien: "parc-maintenance.html" });
    });
    P.ordres().forEach(function (o) {
      var age = -P.joursAvant(o.signaleLe);
      if (P.ouvert(o) && age > 30) A.push({ quoi: "Ordre de travail ouvert depuis plus de 30 jours", qui: o.immat || "", detail: (o.objet || "") + ", " + o.statut, le: o.signaleLe, lien: "parc-maintenance.html?ot=" + encodeURIComponent(o.id) });
      if (P.ouvert(o) && !o.vehicule) A.push({ quoi: "Ordre de travail sans véhicule", qui: "", detail: o.objet || "", le: o.signaleLe, lien: "parc-maintenance.html?ot=" + encodeURIComponent(o.id) });
    });
    var E = (window.Flotte && window.Flotte.echeances) ? window.Flotte.echeances() : [], avec = {};
    E.forEach(function (e) { avec[e.qui] = 1; });
    P.vehicules().forEach(function (v) {
      if (!P.estRemorque(v) && !net(v.km)) A.push({ quoi: "Véhicule sans kilométrage", qui: P.immat(v), detail: "le suivi au kilomètre ne peut pas se faire", lien: "flotte.html?immat=" + encodeURIComponent(v.immat || "") + "&tab=infos" });
      if (!avec[P.immat(v)]) A.push({ quoi: "Véhicule sans aucune échéance datée", qui: P.immat(v), detail: "contrôle technique, assurance... à compléter", lien: "flotte.html?immat=" + encodeURIComponent(v.immat || "") + "&tab=ech" });
    });
    (P.lire("parc-sinistres", []) || []).forEach(function (s) {
      if ((s.statut || "En cours") === "En cours" && -P.joursAvant(s.date) > 60)
        A.push({ quoi: "Sinistre en cours depuis plus de 60 jours", qui: s.vehicule || "", detail: s.type || "", le: s.date, lien: "parc-sinistres.html" });
    });
    return A;
  }
  /* La colonne du chef de parc suit ce que T.E.C a coché dans « La
     direction » (10 décembre 2026). */
  function droits() {
    var D = P.droitsParc ? P.droitsParc() : {};
    function on(x) { return x ? "Oui" : "Non"; }
    return [
      ["Déclarer et suivre les sinistres", "Oui", "Oui", on(D.sinistres)],
      ["Signaler un problème et suivre les entretiens", "Oui", "Oui", on(D.entretiens)],
      ["Faire les inspections", "Oui", "Oui", on(D.inspections)],
      ["Ajouter une dépense (carburant, péage, pneus...)", "Oui", "Oui", on(D.depenses)],
      ["Voir le parc, les rapports et le journal", "Oui", "Oui", on(D.voir)],
      ["Modifier les véhicules (fiche, documents, photo, ajouter un véhicule)", "Oui", "Oui", on(D.modifier)],
      ["Supprimer un véhicule, un ordre de travail, une intervention ou un sinistre", "Oui", "Oui", on(D.supprimer)],
      ["Voir les conducteurs (permis, cartes, visites)", "Oui", "Oui", on(D.conducteurs)],
      ["Voir les salariés, le registre et le reste de l'application", "Oui", "Oui", "Non"],
      ["Retirer une ligne du journal des modifications", "Oui", "Oui", on(D.journal)],
    ];
  }

  function rendre() {
    var E = echeances();
    $("r-ech").innerHTML = E.length ? '<div class="lignes">' + E.map(function (e) {
      /* Un camion s'ouvre sur ses échéances ; un conducteur reste une ligne. */
      var v = P.vehicules().filter(function (x) { return P.immat(x) === e.qui; })[0];
      var cl = "l " + (e.jours <= 10 ? "rouge" : "ambre") + (e.jours !== null && e.jours <= 3 ? " clig" : "");
      var dedans = '<span class="q"><b>' + ech(e.qui) + "</b>" + ech(e.quoi + " · " + tranche(e.jours)) +
        '</span><span class="r">' + ech(P.enFrancais(e.date)) + "<br>" + ech(dite(e.jours)) + "</span>";
      return v ? '<a class="' + cl + '" href="' + ech(P.lienFiche(v.immat, "ech")) + '">' + dedans + "</a>" : '<div class="' + cl + '">' + dedans + "</div>";
    }).join("") + "</div>" : '<p class="rien">Aucune échéance dépassée ni dans les soixante jours.</p>';

    var I = indispo();
    $("r-indispo").innerHTML = I.length ? '<div class="lignes">' + I.map(function (x) {
      return '<a class="l rouge" href="parc-maintenance.html?ot=' + encodeURIComponent(x.o.id) + '"><span class="q"><b>' + ech(x.v ? P.immat(x.v) : x.o.immat) + "</b>" +
        ech((x.o.objet || "") + (x.o.garage ? ", chez " + x.o.garage : "")) + '</span><span class="r">depuis le ' + ech(P.enFrancais(x.o.immoDebut)) + "<br>" +
        ech(x.o.immoFin ? "retour le " + P.enFrancais(x.o.immoFin) : "retour à fixer") + "</span></a>";
    }).join("") + "</div>" : '<p class="rien">Aucun véhicule immobilisé.</p>';

    var C = couts(), tot = C.reduce(function (s, r) { return s + r.c.total; }, 0);
    $("r-couts").innerHTML = C.length ? '<div class="tiles"><div class="tile"><div class="v">' + ech(P.euros(tot)) + '</div><div class="l">Total enregistré</div></div></div>' +
      '<div class="defile"><table class="tab"><thead><tr><th>Véhicule</th><th>Total</th><th>Km relevés</th><th>Par km</th></tr></thead><tbody>' +
      C.map(function (r) { return '<tr data-lien="' + ech(P.lienFiche(r.v.immat, "entretien")) + '"><td class="lien-fiche">' + ech(P.immat(r.v)) + '</td><td class="n">' + ech(P.euros(r.c.total)) + '</td><td class="n">' +
        ech(r.c.km ? P.entier(r.c.km) : "-") + '</td><td class="n">' + ech(r.c.parKm != null ? P.euros(r.c.parKm) : "-") + "</td></tr>"; }).join("") +
      "</tbody></table></div>" : '<p class="rien">Aucune dépense enregistrée.</p>';

    var A = anomalies();
    $("r-anomalies").innerHTML = A.length ? '<div class="lignes">' + A.map(function (a) {
      return '<a class="l ambre" href="' + ech(a.lien) + '"><span class="q"><b>' + ech(a.quoi) + "</b>" + ech([a.qui, a.detail].filter(Boolean).join(" · ")) +
        '</span><span class="r">' + ech(a.le ? P.enFrancais(a.le) : "") + "</span></a>";
    }).join("") + "</div>" : '<p class="rien">Aucune anomalie relevée.</p>';

    /* L'HISTORIQUE DES ENTRETIENS, À PART DU JOURNAL (11 décembre 2026,
       demande du chef de parc) : les entretiens et interventions de tout le
       parc, ou d'un camion, du plus ancien au plus récent. Les plus récents
       se voient d'abord en bas ; les plus anciens s'ouvrent au-dessus. */
    var se = $("r-e-veh"), gardeE = se.value;
    se.innerHTML = '<option value="">Tout le parc</option>' + P.vehicules().map(function (v) { return '<option value="' + ech(v.id) + '">' + ech(P.immat(v)) + "</option>"; }).join("");
    se.value = gardeE || fEVeh;
    var HE = P.historiqueEntretiens ? P.historiqueEntretiens(fEVeh) : [];
    /* Le mot cherché (14 décembre 2026) porte sur tout l'historique, pas
       seulement sur les lignes affichées. */
    if (net(qE) && P.correspond) HE = HE.filter(function (h) { return P.correspond([h.immat, h.genre, h.texte, h.le ? P.enFrancais(h.le) : ""].join(" "), qE); });
    var debE = Math.max(0, HE.length - nE);
    var recent = P.ordreRecent && P.ordreRecent();
    var plusE = debE ? '<div class="barre-a no-print"><button type="button" class="sec" id="r-e-plus">Voir les ' + Math.min(60, debE) + " plus anciens (" + debE + " avant)</button></div>" : "";
    var VE = HE.slice(debE); if (recent) VE.reverse();
    $("r-entretiens").innerHTML = HE.length ? (HE.length > 1 && P.boutonOrdre ? '<div class="pc-ordre-l no-print">' + P.boutonOrdre() + "</div>" : "") +
      (recent ? "" : plusE) + '<div class="pc-hist">' + VE.map(function (h) { return P.ligneHist(h, !fEVeh); }).join("") + "</div>" + (recent ? plusE : "")
      : '<p class="rien">' + (net(qE) ? "Aucun entretien ne contient ce que vous cherchez." : "Aucun entretien ni aucune intervention enregistrés.") + "</p>";
    if ($("r-e-plus")) $("r-e-plus").addEventListener("click", function () { nE += 60; rendre(); });

    var sv = $("r-j-veh"), garde = sv.value;
    sv.innerHTML = '<option value="">Tout le parc</option>' + P.vehicules().map(function (v) { return '<option value="' + ech(v.id) + '">' + ech(P.immat(v)) + "</option>"; }).join("");
    sv.value = garde || fJVeh;
    /* Du plus ancien au plus récent (11 décembre 2026) : les plus récentes
       en bas, les plus anciennes s'ouvrent au-dessus. */
    var J = P.journal(fJVeh), resteJ = Math.max(0, J.length - nJ);
    var plusJ = resteJ ? '<div class="barre-a no-print"><button type="button" class="sec" id="r-plus">Voir les ' + Math.min(60, resteJ) + " plus anciennes (" + resteJ + " avant)</button></div>" : "";
    var VJ = J.slice(0, nJ); if (!recent) VJ.reverse();
    $("r-journal").innerHTML = J.length ? (J.length > 1 && P.boutonOrdre ? '<div class="pc-ordre-l no-print">' + P.boutonOrdre() + "</div>" : "") +
      (recent ? "" : plusJ) + '<div class="lignes">' + VJ.map(function (e) {
      var vj = e.veh ? P.vehicule(e.veh) : null;
      return '<div class="l"' + (vj && net(vj.immat) ? ' data-lien="' + ech(P.lienFiche(vj.immat, "hist")) + '"' : "") + '><span class="q"><b>' + ech(e.quoi) + "</b>" + ech(e.detail || "") + '</span><span class="r" style="font-weight:400">' +
        ech(P.heureFr(e.le)) + "<br>" + ech(e.qui) + "</span>" + (P.boutonRetirer ? P.boutonRetirer(e.id) : "") + "</div>";
    }).join("") + "</div>" + (recent ? plusJ : "")
      : '<p class="rien">Aucune modification inscrite pour l\'instant. Le journal commence avec cette version de l\'application.</p>';
    if ($("r-plus")) $("r-plus").addEventListener("click", function () { nJ += 60; rendre(); });

    $("r-droits").innerHTML = "<thead><tr><th>Action</th><th>T.E.C</th><th>Le cabinet</th><th>Le chef de parc</th></tr></thead><tbody>" +
      droits().map(function (d) { return "<tr>" + d.map(function (c, i) { return i ? '<td>' + ech(c) + "</td>" : "<td><b>" + ech(c) + "</b></td>"; }).join("") + "</tr>"; }).join("") + "</tbody>";
    var lien = $("r-droits-reglage");
    if (lien) lien.hidden = P.role() === "parc";
  }

  function excel() {
    if (!window.TableurExport) { $("r-dit").textContent = "L'export Excel n'est pas disponible sur cet appareil."; return; }
    var p = {}; try { p = (window.Profil && window.Profil.lire) ? window.Profil.lire() : P.lire("profil-entreprise", {}); } catch (e) { p = {}; }
    var ent = (p && p.denomination) || "";
    var F = [];
    F.push({ titre: "Échéances", largeurs: [22, 34, 16, 16, 18], lignes: [["Rapport du parc " + ent + ", " + P.enFrancais(P.iso())], [],
      ["Véhicule ou conducteur", "Échéance", "Date", "Tranche", "Délai"]].concat(echeances().map(function (e) { return [e.qui, e.quoi, P.enFrancais(e.date), tranche(e.jours), dite(e.jours)]; })) });
    F.push({ titre: "Indisponibles", largeurs: [18, 34, 24, 18, 18], lignes: [["Véhicule", "Motif", "Garage", "Immobilisé le", "Retour prévu"]].concat(indispo().map(function (x) {
      return [x.v ? P.immat(x.v) : x.o.immat, x.o.objet || "", x.o.garage || "", P.enFrancais(x.o.immoDebut), x.o.immoFin ? P.enFrancais(x.o.immoFin) : "à fixer"]; })) });
    F.push({ titre: "Coûts", largeurs: [18, 16, 16, 16], lignes: [["Véhicule", "Total en euros", "Km relevés", "Euros par km"]].concat(couts().map(function (r) {
      return [P.immat(r.v), Math.round(r.c.total * 100) / 100, r.c.km || "", r.c.parKm != null ? Math.round(r.c.parKm * 1000) / 1000 : ""]; })) });
    F.push({ titre: "Ordres de travail", largeurs: [18, 30, 14, 14, 20, 14, 14, 14], lignes: [["Véhicule", "Problème", "Statut", "Signalé le", "Garage", "Immobilisé le", "Retour le", "Montant"]].concat(P.ordres().map(function (o) {
      return [o.immat || "", o.objet || "", o.statut || "", P.enFrancais(o.signaleLe), o.garage || "", P.enFrancais(o.immoDebut), P.enFrancais(o.immoFin), net(o.montant)]; })) });
    F.push({ titre: "Inspections", largeurs: [18, 22, 18, 12, 40], lignes: [["Véhicule", "Date", "Faite par", "Km", "Défauts"]].concat(P.inspections().map(function (x) {
      var d = (x.points || []).filter(function (p) { return p.etat === "defaut"; });
      return [x.immat || "", P.heureFr(x.le), x.par || "", x.km || "", d.length ? d.map(function (p) { return p.lib + (p.note ? " : " + p.note : ""); }).join(" ; ") : "aucun"]; })) });
    F.push({ titre: "Sinistres", largeurs: [14, 18, 18, 14, 18, 14, 14], lignes: [["Date", "Véhicule", "Type", "Statut", "Responsabilité", "Coût estimé", "Indemnité"]].concat((P.lire("parc-sinistres", []) || []).map(function (s) {
      return [P.enFrancais(s.date), s.vehicule || "", s.type || "", s.statut || "En cours", s.responsabilite || "", net(s.montant), net(s.indemnite)]; })) });
    F.push({ titre: "Anomalies", largeurs: [40, 18, 40, 16], lignes: [["Anomalie", "Véhicule", "Détail", "Depuis le"]].concat(anomalies().map(function (a) { return [a.quoi, a.qui, a.detail, P.enFrancais(a.le)]; })) });
    F.push({ titre: "Journal", largeurs: [24, 30, 50, 18], lignes: [["Quand", "Quoi", "Détail", "Qui"]].concat(P.journal("").map(function (e) { return [P.heureFr(e.le), e.quoi, e.detail || "", e.qui]; })) });
    window.TableurExport.telecharger(window.TableurExport.xlsx(F), "rapport-parc-" + P.iso() + ".xlsx");
    $("r-dit").textContent = "Le classeur est téléchargé : une feuille par rapport.";
  }

  function demarrer() {
    if (!$("r-ech")) return;
    var p = null;
    try { p = (window.Profil && window.Profil.lire) ? window.Profil.lire() : P.lire("profil-entreprise", {}); } catch (e) { p = {}; }
    if ($("ent")) $("ent").textContent = (p && p.denomination) || "";
    $("r-j-veh").addEventListener("change", function () { fJVeh = this.value; nJ = 60; rendre(); });
    $("r-e-veh").addEventListener("change", function () { fEVeh = this.value; nE = 60; rendre(); });
    if ($("r-e-q")) $("r-e-q").addEventListener("input", function () { qE = this.value; nE = 60; rendre(); });
    document.addEventListener("parc-ordre", function () { rendre(); });
    $("r-excel").addEventListener("click", excel);
    /* L'état du parc, véhicule par véhicule (10 décembre 2026). */
    if ($("r-etat")) $("r-etat").addEventListener("click", function () {
      var ok = window.Flotte && window.Flotte.exporterEtatParc && window.Flotte.exporterEtatParc();
      $("r-dit").textContent = ok ? "L'état du parc est téléchargé : une ligne par véhicule, avec son chauffeur." : "L'export Excel n'est pas disponible sur cet appareil.";
    });
    $("r-pdf").addEventListener("click", function () { window.print(); });
    rendre();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", demarrer);
  else demarrer();
})(window, document);
