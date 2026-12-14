/* LE SOCLE COMMUN DE LA GESTION DU PARC (9 décembre 2026).

   Demande, d'après un avis extérieur relu avec l'utilisatrice : séparer le
   parc en sept rubriques (Parc, Conducteurs, Conformité, Maintenance, Coûts,
   Sinistres, Rapports), et ajouter le suivi préventif, les alertes à 7, 30 et
   60 jours, les ordres de travail, l'historique par véhicule, les
   inspections avec photos, l'export, les droits d'accès et un journal des
   modifications.

   Ce fichier porte ce que toutes les pages du parc partagent :
   - la barre des rubriques, en haut de chaque page ;
   - le journal des modifications (« parc-journal ») : qui a fait quoi, quand,
     sur quel véhicule ; il ne s'efface pas depuis l'application ;
   - les droits : le chef de parc crée et modifie, il ne supprime pas ; seuls
     T.E.C et le cabinet suppriment ;
   - les ordres de travail (« parc-ordres ») et les inspections
     (« parc-inspections »), rangés par identifiant pour que deux appareils
     qui écrivent en même temps ne s'écrasent pas (synchro.js, FUSION) ;
   - l'historique d'un véhicule, tiré de tout ce qui précède. */
"use strict";
(function (window, document) {
  var ls = window.localStorage;
  var CLE_J = "parc-journal", CLE_OT = "parc-ordres", CLE_INS = "parc-inspections";
  var MAX_J = 1500;
  var MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août",
    "septembre", "octobre", "novembre", "décembre"];

  function ech(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function lire(c, d) { try { var v = JSON.parse(ls.getItem(c) || "null"); return v == null ? d : v; } catch (e) { return d; } }
  function garder(c, v) { try { ls.setItem(c, JSON.stringify(v)); } catch (e) {} }
  function net(v) { return String(v == null ? "" : v).trim(); }
  function fnum(x) { var n = parseFloat(String(x == null ? "" : x).replace(/\s/g, "").replace(",", ".")); return isFinite(n) ? n : 0; }
  function euros(n) {
    var s = (Math.round(n * 100) / 100).toFixed(2).replace(".", ","); var p = s.split(",");
    p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, " "); return p.join(",") + " €";
  }
  function entier(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " "); }
  function deux(n) { return ("0" + n).slice(-2); }
  function iso(d) { d = d || new Date(); return d.getFullYear() + "-" + deux(d.getMonth() + 1) + "-" + deux(d.getDate()); }
  function enFrancais(isoDate) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(net(isoDate)); if (!m) return "";
    var j = parseInt(m[3], 10); return (j === 1 ? "1er" : j) + " " + MOIS[parseInt(m[2], 10) - 1] + " " + m[1];
  }
  function heureFr(isoDT) {
    var d = new Date(isoDT); if (isNaN(d.getTime())) return "";
    return enFrancais(iso(d)) + " à " + d.getHours() + " h " + deux(d.getMinutes());
  }
  function joursAvant(isoDate) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(net(isoDate)); if (!m) return null;
    var d = new Date(+m[1], +m[2] - 1, +m[3]), n = new Date(); n.setHours(0, 0, 0, 0);
    return Math.round((d - n) / 86400000);
  }
  function idNeuf(prefixe) {
    var r = window.crypto && window.crypto.getRandomValues ? window.crypto.getRandomValues(new Uint8Array(4)) : [Math.random() * 255, 0, 0, 0];
    return prefixe + "-" + Date.now().toString(36) + "-" + Array.prototype.map.call(r, function (x) { return ("0" + (x & 255).toString(16)).slice(-2); }).join("");
  }

  /* ─── qui est là, et ce qu'il peut faire ─── */
  function role() {
    try { return window.sessionStorage.getItem("seance-role") || ls.getItem("seance-role") || "tec"; } catch (e) { return "tec"; }
  }
  function qui() {
    if (role() === "parc") return "le chef de parc";
    var q = ""; try { q = ls.getItem("journal-qui") || ""; } catch (e) {}
    return q === "lea" ? "le cabinet" : "T.E.C";
  }
  /* LES DROITS. Le chef de parc tient le parc au quotidien : il crée et
     modifie véhicules, ordres de travail, inspections et sinistres. Il ne
     supprime rien : une suppression efface une preuve, elle revient à T.E.C
     ou au cabinet. Le journal, lui, ne s'efface pour personne. */
  /* CE QUE T.E.C LAISSE FAIRE AU CHEF DE PARC (10 décembre 2026). Demande de
     ce jour : « on coche ça, il peut faire, ça, il peut pas faire », réglé
     depuis « La direction ». Les cases s'écrivent dans « parc-droits », qui
     voyage avec le parc : le chef de parc les reçoit à sa page suivante. Sans
     réglage, il garde ce qu'il avait : voir, créer et modifier ; ni supprimer,
     ni retirer une ligne du journal. Les conducteurs gardent leur propre case,
     « parc-conducteurs-visibles », que l'espace du parc lit déjà. */
  /* Les gestes du quotidien ont chacun leur case (10 décembre 2026) :
     déclarer les sinistres, signaler et suivre les entretiens, faire les
     inspections, ajouter une dépense. « modifier » ne vise plus que la fiche
     des véhicules. Une case jamais touchée suit l'ancienne case « Créer et
     modifier », qui les réunissait toutes. */
  var DROITS_DEFAUT = { voir: true, sinistres: true, entretiens: true, inspections: true, depenses: true,
    modifier: true, supprimer: false, journal: false };
  var QUOTIDIEN = ["sinistres", "entretiens", "inspections", "depenses"];
  function droitsParc() {
    var d = lire("parc-droits", null) || {}, r = {};
    Object.keys(DROITS_DEFAUT).forEach(function (k) {
      var def = DROITS_DEFAUT[k];
      if (QUOTIDIEN.indexOf(k) >= 0 && typeof d.modifier === "boolean") def = d.modifier;
      r[k] = typeof d[k] === "boolean" ? d[k] : def;
    });
    try { r.conducteurs = ls.getItem("parc-conducteurs-visibles") === "oui"; } catch (e) { r.conducteurs = false; }
    return r;
  }
  function garderDroitsParc(k, v) {
    if (k === "conducteurs") { try { ls.setItem("parc-conducteurs-visibles", v ? "oui" : "non"); } catch (e) {} return; }
    var d = lire("parc-droits", null) || {}; d[k] = !!v; d.le = new Date().toISOString(); garder("parc-droits", d);
  }
  function peutSupprimer() { return role() !== "parc" || droitsParc().supprimer; }
  function peutModifier() { return role() !== "parc" || droitsParc().modifier; }
  function peutSinistres() { return role() !== "parc" || droitsParc().sinistres; }
  function peutEntretiens() { return role() !== "parc" || droitsParc().entretiens; }
  function peutInspections() { return role() !== "parc" || droitsParc().inspections; }
  function peutDepenses() { return role() !== "parc" || droitsParc().depenses; }
  function peutVoir() { return role() !== "parc" || droitsParc().voir; }
  function peutRetirerJournal() { return role() !== "parc" || droitsParc().journal; }
  function conducteursVisibles() {
    if (role() !== "parc") return true;
    return droitsParc().conducteurs;
  }
  /* La page le sait avant d'être dessinée : ce qui crée ou modifie se cache
     quand le chef de parc ne peut que regarder. */
  try {
    if (role() === "parc") {
      var D0 = droitsParc();
      if (!D0.modifier) document.documentElement.setAttribute("data-parc-lecture", "oui");
      if (!D0.inspections) document.documentElement.setAttribute("data-parc-sans-inspection", "oui");
      if (!D0.entretiens) document.documentElement.setAttribute("data-parc-sans-entretien", "oui");
    }
  } catch (e) {}
  /* Accès au parc fermé par T.E.C : la page ne montre plus rien du parc. */
  function fermerSiInterdit() {
    if (peutVoir()) return;
    document.body.innerHTML = '<main class="wrap" style="padding:40px 16px"><p style="font:600 18px/1.5 system-ui;color:#16233a">' +
      "T.E.C a fermé l'accès au parc pour ce compte.</p></main>";
  }
  if (!peutVoir()) {
    try { document.documentElement.style.visibility = "hidden"; } catch (e) {}
    var fermer = function () { fermerSiInterdit(); document.documentElement.style.visibility = ""; };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fermer); else fermer();
  }

  /* DEUX CONFIRMATIONS POUR TOUTE SUPPRESSION (10 décembre 2026) : « pour
     supprimer, quel que soit le cas de figure, il faut au moins deux
     validations ». */
  function confirmer2(message) {
    if (!window.confirm(message)) return false;
    return window.confirm("Deuxième confirmation : supprimer définitivement ? Cette action ne se rattrape pas.");
  }

  /* ─── le journal des modifications ─── */
  function journal() { var J = lire(CLE_J, {}); return (J && typeof J === "object" && !Array.isArray(J)) ? J : {}; }
  function noter(quoi, detail, veh) {
    var J = journal(), id = idNeuf("j");
    J[id] = { id: id, le: new Date().toISOString(), qui: qui(), quoi: net(quoi), detail: net(detail), veh: net(veh) };
    var ids = Object.keys(J);
    if (ids.length > MAX_J) {
      ids.sort(function (a, b) { return String(J[a].le) < String(J[b].le) ? -1 : 1; })
        .slice(0, ids.length - MAX_J).forEach(function (k) { delete J[k]; });
    }
    garder(CLE_J, J);
  }
  /* Une case qu'on tape s'enregistre à chaque lettre : on ne garde qu'une
     ligne par case, par véhicule et par personne, tant qu'on y écrit (trois
     minutes), avec la valeur d'avant et la dernière. */
  function noterChamp(quoi, veh, nom, avant, apres) {
    var J = journal(), dernier = null, now = Date.now(), moi = qui();
    Object.keys(J).forEach(function (k) {
      var e = J[k];
      if (e.veh === veh && e.quoi === quoi && e.qui === moi && e.champ && (!dernier || e.le > dernier.le)) dernier = e;
    });
    if (dernier && now - Date.parse(dernier.le) < 180000) {
      dernier.apres = apres; dernier.le = new Date().toISOString();
      dernier.detail = nom + " : " + dernier.avant + " → " + apres;
      J[dernier.id] = dernier; garder(CLE_J, J); return;
    }
    var id = idNeuf("j");
    J[id] = { id: id, le: new Date().toISOString(), qui: moi, quoi: quoi, veh: net(veh), champ: 1,
      avant: avant, apres: apres, detail: nom + " : " + avant + " → " + apres };
    garder(CLE_J, J);
  }
  function entreesJournal(veh) {
    var J = journal();
    return Object.keys(J).map(function (k) { return J[k]; })
      .filter(function (e) { return !veh || e.veh === veh; })
      .sort(function (a, b) { return String(a.le) < String(b.le) ? 1 : -1; });
  }

  /* ─── les véhicules ─── */
  function vehicules() { var L = lire("flotte-vehicules", []); return Array.isArray(L) ? L : []; }
  function vehicule(id) { var r = null; vehicules().forEach(function (v) { if (String(v.id) === String(id)) r = v; }); return r; }
  function immat(v) { return (v && net(v.immat)) || "véhicule sans immatriculation"; }
  function estRemorque(v) { return /^(remorque|semi|rem)$/.test((v && v.genre) || ""); }

  /* ─── les ordres de travail ─── */
  var STATUTS_OT = ["Signalé", "Ordre émis", "Au garage", "Terminé", "Clos", "Annulé"];
  function ordres() { var O = lire(CLE_OT, {}); return (O && typeof O === "object" && !Array.isArray(O)) ? O : {}; }
  function listeOrdres() {
    var O = ordres();
    return Object.keys(O).map(function (k) { return O[k]; })
      .sort(function (a, b) { return String(a.signaleLe || "") < String(b.signaleLe || "") ? 1 : -1; });
  }
  function garderOrdre(o) { var O = ordres(); O[o.id] = o; garder(CLE_OT, O); }
  function ouvert(o) { return o && o.statut !== "Clos" && o.statut !== "Annulé"; }
  /* Un véhicule est indisponible tant qu'un ordre de travail ouvert le tient
     immobilisé : la date d'immobilisation est passée, la date de remise en
     service ne l'est pas encore. */
  function immobilise(o) {
    if (!o || o.statut === "Annulé" || !net(o.immoDebut)) return false;
    var d = joursAvant(o.immoDebut); if (d === null || d > 0) return false;
    if (net(o.immoFin)) { var f = joursAvant(o.immoFin); return f !== null && f > 0; }
    return o.statut !== "Clos";
  }
  function indisponibles() {
    var par = {};
    listeOrdres().forEach(function (o) { if (immobilise(o)) par[o.vehicule] = o; });
    return par;
  }

  /* ─── les inspections ─── */
  function inspections() { var I = lire(CLE_INS, {}); return (I && typeof I === "object" && !Array.isArray(I)) ? I : {}; }
  function listeInspections() {
    var I = inspections();
    return Object.keys(I).map(function (k) { return I[k]; })
      .sort(function (a, b) { return String(a.le || "") < String(b.le || "") ? 1 : -1; });
  }
  function garderInspection(x) { var I = inspections(); I[x.id] = x; garder(CLE_INS, I); }
  /* Les défauts relevés et pas encore pris en charge par un ordre de travail. */
  function defautsOuverts() {
    var out = [];
    listeInspections().forEach(function (x) {
      (x.points || []).forEach(function (p) {
        if (p.etat === "defaut" && !p.ot) out.push({ inspection: x, point: p });
      });
    });
    return out;
  }

  /* ─── les coûts ─── */
  /* Le taux horaire unique, 90 euros HT (11 décembre 2026), quand il n'est pas saisi. */
  function coutIntervention(it) { return fnum(it.heures) * (net(it.taux) === "" ? 90 : fnum(it.taux)) + fnum(it.pieces) + fnum(it.sous); }
  function natureDe(it) {
    return [net(it && it.objet)].concat(((it && it.objetsSuite) || []).map(net)).filter(Boolean).join(", ");
  }
  /* Le coût au kilomètre : ce qui a été dépensé, divisé par les kilomètres
     parcourus entre le plus ancien et le plus récent relevé connu (fiche,
     interventions, inspections, ordres de travail). Sans deux relevés, il ne
     se calcule pas. */
  function coutParKm(v) {
    var kms = [];
    function k(x) { var n = parseInt(String(x == null ? "" : x).replace(/\s/g, ""), 10); if (isFinite(n) && n > 0) kms.push(n); }
    k(v.km);
    (v.interventions || []).forEach(function (it) { k(it.km); });
    listeInspections().forEach(function (x) { if (x.vehicule === v.id) k(x.km); });
    listeOrdres().forEach(function (o) { if (o.vehicule === v.id) k(o.km); });
    var total = (v.interventions || []).reduce(function (s, it) { return s + coutIntervention(it); }, 0);
    if (kms.length < 2) return { total: total, km: 0, parKm: null };
    var parcourus = Math.max.apply(null, kms) - Math.min.apply(null, kms);
    return { total: total, km: parcourus, parKm: parcourus > 0 ? total / parcourus : null };
  }

  /* ─── l'historique d'un véhicule ─── */
  /* LES PLEINS NE SONT PAS DES ENTRETIENS (11 décembre 2026). Demande de ce
     jour : le carburant ne va pas dans l'historique, il va dans l'onglet
     Infos, rubrique « Carburant ». */
  function estPlein(it) {
    return !!net(it && it.litres) || /^\s*(carburant|gasoil|gazole|essence|plein( de (carburant|gasoil|gazole|essence))?)\s*$/i.test(String((it && it.objet) || ""));
  }
  function historique(vid) {
    var v = vehicule(vid); if (!v) return [];
    var H = [];
    (v.interventions || []).forEach(function (it) {
      if (estPlein(it)) return;
      H.push({ le: net(it.date), genre: "Entretien", texte: (natureDe(it) || "Intervention") + (net(it.piece) ? ", pièce posée : " + net(it.piece) : "") + (it.par ? ", par " + it.par : ""),
        km: it.km, cout: coutIntervention(it) });
    });
    listeOrdres().forEach(function (o) {
      if (o.vehicule !== vid) return;
      (o.suivi || []).forEach(function (s) {
        H.push({ le: net(s.le).slice(0, 10), heure: s.le, genre: "Ordre de travail", texte: (o.objet || "Ordre de travail") + " : " + s.statut + (s.qui ? " (" + s.qui + ")" : "") });
      });
      if (!(o.suivi || []).length) H.push({ le: net(o.signaleLe), genre: "Ordre de travail", texte: (o.objet || "Ordre de travail") + " : " + (o.statut || "Signalé") });
    });
    listeInspections().forEach(function (x) {
      if (x.vehicule !== vid) return;
      var d = (x.points || []).filter(function (p) { return p.etat === "defaut"; }).length;
      H.push({ le: net(x.le).slice(0, 10), heure: x.le, genre: "Inspection", km: x.km,
        texte: (d ? d + " défaut" + (d > 1 ? "s" : "") + " relevé" + (d > 1 ? "s" : "") : "aucun défaut") + (x.par ? ", par " + x.par : "") });
    });
    (lire("parc-sinistres", []) || []).forEach(function (s) {
      if (net(s.vehicule) !== net(v.immat)) return;
      H.push({ le: net(s.date), genre: "Sinistre", texte: (s.type || "Sinistre") + ", " + (s.statut || "En cours"), cout: fnum(s.montant) || null });
    });
    entreesJournal(vid).forEach(function (e) {
      H.push({ le: net(e.le).slice(0, 10), heure: e.le, genre: "Modification", jid: e.id, texte: e.quoi + (e.detail ? " : " + e.detail : "") + " (" + e.qui + ")" });
    });
    /* DU PLUS ANCIEN AU PLUS RÉCENT (11 décembre 2026, demande du chef de
       parc) ; ce qui n'a pas de date va à la fin. */
    H.forEach(function (h) { h.entretien = h.genre !== "Modification"; });
    H.sort(function (a, b) {
      if (!a.le !== !b.le) return a.le ? -1 : 1;
      var x = (a.le || "") + (a.heure || ""), y = (b.le || "") + (b.heure || "");
      return x < y ? -1 : (x > y ? 1 : 0);
    });
    return H;
  }
  /* Tous les entretiens et interventions, d'un camion ou de tout le parc,
     du plus ancien au plus récent, avec l'immatriculation. */
  function historiqueEntretiens(vid) {
    var L = [];
    vehicules().forEach(function (v) {
      if (vid && v.id !== vid) return;
      historique(v.id).forEach(function (h) { if (h.entretien) { h.immat = net(v.immat); h.vid = v.id; L.push(h); } });
    });
    L.sort(function (a, b) {
      if (!a.le !== !b.le) return a.le ? -1 : 1;
      var x = (a.le || "") + (a.heure || ""), y = (b.le || "") + (b.heure || "");
      return x < y ? -1 : (x > y ? 1 : 0);
    });
    return L;
  }
  /* L'ORDRE DE L'HISTORIQUE (11 décembre 2026) : du plus ancien au plus
     récent par défaut, et un bouton pour l'inverser. Le choix vaut pour la
     séance, sur cet appareil seulement : il ne voyage pas avec le partage. */
  function ordreRecent() { try { return window.sessionStorage.getItem("parc-hist-ordre") === "recent"; } catch (e) { return false; } }
  function ordonner(L) { return ordreRecent() ? L.slice().reverse() : L; }
  function boutonOrdre() {
    return '<button type="button" class="pc-ordre" data-hist-ordre="1">' +
      (ordreRecent() ? "Du plus récent au plus ancien ⇅" : "Du plus ancien au plus récent ⇅") + "</button>";
  }
  document.addEventListener("click", function (ev) {
    var b = ev.target && ev.target.closest ? ev.target.closest("[data-hist-ordre]") : null; if (!b) return;
    ev.preventDefault();
    try { window.sessionStorage.setItem("parc-hist-ordre", ordreRecent() ? "ancien" : "recent"); } catch (e) {}
    try { document.dispatchEvent(new CustomEvent("parc-ordre")); } catch (e) {}
  });
  /* L'ADRESSE DE LA FICHE D'UN CAMION, SUR LE BON ONGLET (14 décembre 2026).
     « Si on voit quelque chose qui ne va pas, il faut sortir, quitter, aller
     sur la fiche : soyons efficaces et rapides. » Toute ligne qui porte
     data-lien s'ouvre d'un toucher sur la fiche ; le retour ramène ici. */
  function lienFiche(immat, onglet) {
    return immat ? "flotte.html?immat=" + encodeURIComponent(net(immat)) + "&tab=" + encodeURIComponent(onglet || "infos") : "";
  }
  document.addEventListener("click", function (ev) {
    var t = ev.target;
    if (!t || !t.closest || t.closest("button, a, input, select, textarea, label")) return;
    var l = t.closest("[data-lien]"); if (!l) return;
    var u = l.getAttribute("data-lien"); if (!u) return;
    try { if (window.Ouverture && window.Ouverture.montrer) window.Ouverture.montrer(); } catch (e) {}
    location.href = u;
  });
  function ligneHist(h, avecImmat) {
    var lien = avecImmat && h.immat ? lienFiche(h.immat, "entretien") : "";
    return '<div class="pc-h' + (lien ? " pc-lien" : "") + '"' + (lien ? ' data-lien="' + ech(lien) + '" role="link" tabindex="0"' : "") + '><span class="pc-hd">' + ech(h.le ? enFrancais(h.le) : "sans date") + "</span>" +
      '<span class="pc-hg">' + ech((avecImmat && h.immat ? h.immat + " · " : "") + h.genre) + "</span>" +
      '<span class="pc-ht">' + ech(h.texte) + (h.km ? " · " + ech(entier(fnum(h.km))) + " km" : "") +
      (h.cout ? " · " + ech(euros(h.cout)) : "") + "</span>" + boutonRetirer(h.jid) + "</div>";
  }
  /* L'HISTORIQUE EN DEUX PARTIES (11 décembre 2026). Demande du chef de parc :
     voir sur un camion tous ses entretiens et interventions, sans les
     modifications de la fiche mêlées dedans. Les entretiens d'abord ; les
     modifications ensuite, repliées. */
  function historiqueHtml(vid) {
    var H = ordonner(historique(vid));
    var E = H.filter(function (h) { return h.entretien; }), M = H.filter(function (h) { return !h.entretien; });
    var total = E.reduce(function (t, h) { return t + (h.genre === "Entretien" && h.cout ? h.cout : 0); }, 0);
    return '<div class="pc-hz">' + (H.length ? champRecherche() : "") + (H.length > 1 ? '<div class="pc-ordre-l">' + boutonOrdre() + "</div>" : "") +
      '<h3 class="pc-hs">Entretiens et interventions <span>(' + E.length + ")</span></h3>" +
      (E.length ? '<div class="pc-hist">' + E.map(function (h) { return ligneHist(h, false); }).join("") + "</div>" +
        (total ? '<p class="pc-htot">Total des entretiens : <b>' + ech(euros(total)) + "</b></p>" : "")
        : '<p class="pc-rien">Aucun entretien ni aucune intervention pour ce véhicule.</p>') +
      '<details class="pc-mods"><summary>Modifications de la fiche (' + M.length + ")</summary>" +
      (M.length ? '<div class="pc-hist">' + M.map(function (h) { return ligneHist(h, false); }).join("") + "</div>"
        : '<p class="pc-rien">Aucune modification inscrite.</p>') + "</details>" +
      '<p class="pc-rien pc-hq-rien" hidden>Aucune ligne ne contient ce que vous cherchez.</p></div>';
  }

  /* CHERCHER DANS L'HISTORIQUE (14 décembre 2026). Demande du chef de parc :
     « quand je cherche une intervention particulière je tape le mot et je
     retrouve l'intervention directement ». Chaque mot tapé doit se trouver
     dans la ligne, sans tenir compte des accents ni des majuscules. */
  function sansAccents(s) { return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
  function correspond(texte, q) {
    var t = sansAccents(texte);
    return sansAccents(q).split(/\s+/).filter(Boolean).every(function (m) { return t.indexOf(m) >= 0; });
  }
  function champRecherche() {
    return '<input type="search" class="pc-hq" placeholder="Chercher un mot : embrayage, pneus, garage..." aria-label="Chercher dans l\'historique">';
  }
  document.addEventListener("input", function (ev) {
    var q = ev.target; if (!q || !q.classList || !q.classList.contains("pc-hq")) return;
    var zone = q.closest(".pc-hz"); if (!zone) return;
    var mots = net(q.value), vus = 0;
    Array.prototype.forEach.call(zone.querySelectorAll(".pc-h"), function (l) {
      var ok = !mots || correspond(l.textContent, mots);
      l.hidden = !ok; if (ok) vus++;
      if (ok && mots) { var d = l.closest("details"); if (d) d.open = true; }
    });
    var rien = zone.querySelector(".pc-hq-rien"); if (rien) rien.hidden = !mots || vus > 0;
  });

  /* RETIRER UNE LIGNE DU JOURNAL (10 décembre 2026). Demande de ce jour : des
     lignes inscrites par erreur (une intervention ajoutée puis retirée, un
     kilométrage effacé) doivent pouvoir disparaître de l'historique. T.E.C et
     le cabinet le peuvent ; le chef de parc, qui ne supprime rien, ne le peut
     pas. Le retrait voyage avec le partage, comme les autres retraits. */
  function boutonRetirer(jid) {
    return jid && peutRetirerJournal() ? '<button type="button" class="pc-jx" data-j-oter="' + ech(jid) + '">Retirer</button>' : "";
  }
  function oterJournal(id) {
    if (!peutRetirerJournal()) return false;
    var J = journal(); if (!J[id]) return false;
    delete J[id]; garder(CLE_J, J); return true;
  }
  document.addEventListener("click", function (ev) {
    var b = ev.target && ev.target.closest ? ev.target.closest("[data-j-oter]") : null; if (!b) return;
    ev.preventDefault(); ev.stopPropagation();
    if (!confirmer2("Retirer cette ligne de l'historique ? Les informations du camion ne changent pas.")) return;
    if (oterJournal(b.getAttribute("data-j-oter"))) {
      var l = b.closest(".pc-h, .l"); if (l) l.parentNode.removeChild(l);
    }
  }, true);

  /* LE NETTOYAGE DU 10 DÉCEMBRE 2026, UNE SEULE FOIS. Demande de ce jour :
     retirer de l'historique de AA-142-NH les trois lignes inscrites avec
     l'accès du cabinet les 9 et 10 décembre (intervention retirée à 22 h 57,
     kilométrage effacé à 22 h 58, intervention ajoutée à 9 h 01), et
     l'intervention vide du 10 décembre. Rien d'autre n'est touché : le
     camion, ses informations et son kilométrage restent tels quels. La marque
     « parc-nettoyage-2026-12-10 » voyage avec le partage : un autre appareil
     ne refait pas le nettoyage. */
  function nettoyage10Decembre() {
    if (role() === "parc") return;
    try { if (ls.getItem("parc-nettoyage-2026-12-10")) return; } catch (e) { return; }
    var cible = null;
    vehicules().forEach(function (v) { if (String(v.immat || "").toUpperCase().replace(/[^A-Z0-9]/g, "") === "AA142NH") cible = v; });
    if (!cible) return;
    var J = journal(), retire = 0;
    Object.keys(J).forEach(function (k) {
      var e = J[k] || {};
      if (e.veh !== cible.id || e.qui !== "le cabinet") return;
      if (["Intervention retirée", "Kilométrage", "Intervention ajoutée"].indexOf(e.quoi) < 0) return;
      var le = String(e.le || "");
      if (le < "2026-12-09T21:00" || le > "2026-12-10T09:30") return;
      delete J[k]; retire++;
    });
    if (retire) garder(CLE_J, J);
    var L = vehicules(), change = false;
    L.forEach(function (v) {
      if (v.id !== cible.id || !Array.isArray(v.interventions)) return;
      var avant = v.interventions.length;
      v.interventions = v.interventions.filter(function (it) {
        if (!it || it.date !== "2026-12-10") return true;
        var vide = Object.keys(it).every(function (k) { return k === "date" || k === "taux" || net(it[k]) === ""; });
        return !vide;
      });
      if (v.interventions.length !== avant) change = true;
    });
    /* Écrit sans passer par le journal : retirer une ligne ne doit pas en
       inscrire une autre. */
    if (change) garder("flotte-vehicules", L);
    try { ls.setItem("parc-nettoyage-2026-12-10", new Date().toISOString()); } catch (e) {}
  }
  try { nettoyage10Decembre(); } catch (e) {}

  /* ─── la barre des rubriques ─── */
  function rubriques() {
    var R = [
      { id: "accueil", nom: "Tableau de bord", href: "parc-tableau.html" },
      { id: "parc", nom: "Parc", href: "flotte.html" },
      /* Le carburant à part (14 décembre 2026) : le chef de parc le
         consulte souvent, il ne doit pas être au fond de chaque fiche. */
      { id: "carburant", nom: "Carburant", href: "parc-carburant.html" },
      /* Le contrôle technique à part, lui aussi (14 décembre 2026). */
      { id: "ct", nom: "Contrôle technique", href: "parc-controle.html" },
      { id: "conducteurs", nom: "Conducteurs", href: role() === "parc" ? "flotte.html?vue=conducteurs" : "salaries.html?g=roulant" },
      { id: "conformite", nom: "Conformité", href: "parc-conformite.html" },
      { id: "maintenance", nom: "Maintenance", href: "parc-maintenance.html" },
      { id: "couts", nom: "Coûts", href: "parc-depenses.html" },
      { id: "sinistres", nom: "Sinistres", href: "parc-sinistres.html" },
      { id: "rapports", nom: "Rapports", href: "parc-rapports.html" },
    ];
    return R.filter(function (r) { return r.id !== "conducteurs" || conducteursVisibles(); });
  }
  function style() {
    if (document.getElementById("pc-style")) return;
    var s = document.createElement("style"); s.id = "pc-style";
    s.textContent =
      ".pc-nav{display:flex;gap:8px;overflow-x:auto;-webkit-overflow-scrolling:touch;padding:12px 0 4px;margin:0 0 4px;scrollbar-width:none}" +
      ".pc-nav::-webkit-scrollbar{display:none}" +
      ".pc-nav a{flex:none;display:inline-flex;align-items:center;min-height:40px;padding:8px 14px;border-radius:999px;" +
      "border:1px solid #d6dce5;background:#fff;color:#16233a;text-decoration:none;font:600 14px/1 system-ui;white-space:nowrap}" +
      ".pc-nav a.ici{background:#16233a;border-color:#16233a;color:#fff}" +
      ".pc-hist{display:flex;flex-direction:column;border:1px solid #e6eaf0;border-radius:12px;overflow:hidden;background:#fff}" +
      ".pc-hs{font:700 16px/1.3 system-ui;margin:14px 2px 8px;color:#1f2a44}.pc-hs span{font-weight:400;color:#666}" +
      ".pc-htot{margin:8px 2px 0;font:400 14.5px/1.4 system-ui}" +
      ".pc-ordre-l{display:flex;justify-content:flex-end;margin:6px 0 0}" +
      "button.pc-ordre{padding:8px 12px;font:600 14px/1.2 system-ui;border:1px solid #c9ccd3;border-radius:18px;background:#fff;color:#1f2a44}" +
      ".pc-mods{margin-top:16px}.pc-mods>summary{cursor:pointer;font:700 15px/1.3 system-ui;color:#1f2a44;padding:10px 2px}" +
      ".pc-h{display:grid;grid-template-columns:auto 1fr;gap:2px 10px;padding:10px 12px;border-top:1px solid #e6eaf0;font:400 14px/1.4 system-ui}" +
      ".pc-h:first-child{border-top:0}" +
      "[data-lien]{cursor:pointer}[data-lien]:hover{background:#f2f6fd}" +
      ".pc-lien .pc-hg::after,.lien-fiche::after{content:' \\203A';font-weight:700;color:#2f6df0}" +
      ".pc-jx{grid-column:1/-1;justify-self:end;width:auto;min-height:30px;margin:4px 0 0;padding:0 10px;border-radius:8px;border:1px solid #d5dbe3;background:#fff;color:#8a1c16;font:600 13px system-ui;cursor:pointer}" +
      ".l .pc-jx{flex:none;align-self:center;margin:0 0 0 8px}" +
      ".pc-hd{font-weight:600;color:#16233a;white-space:nowrap}.pc-hg{color:#5b6676;font-size:12.5px;text-align:right}" +
      ".pc-ht{grid-column:1/-1;color:#16233a}" +
      ".pc-rien{color:#8893a3;font:400 14px/1.5 system-ui}" +
      ".pc-hq{display:block;width:100%;margin:8px 0 6px;font-size:16px;min-height:46px;padding:9px 12px;border:1px solid #d6dce5;border-radius:12px;background:#fff;color:#16233a}" +
      ":root[data-parc-lecture] #v-ajouter,:root[data-parc-lecture] #v-annuler,:root[data-parc-lecture] #import," +
      ":root[data-parc-lecture] #repli-vider,:root[data-parc-lecture] .parc-ecrit{display:none!important}" +
      ":root[data-parc-sans-inspection] a[href^=\"parc-inspection.html\"]{display:none!important}" +
      ":root[data-parc-sans-entretien] a[href^=\"parc-maintenance.html?nouveau\"]{display:none!important}";
    document.head.appendChild(s);
  }
  function nav(actif) {
    style();
    if (document.querySelector(".pc-nav")) return;
    var h = '<nav class="pc-nav" aria-label="Rubriques du parc">' + rubriques().map(function (r) {
      return '<a href="' + r.href + '"' + (r.id === actif ? ' class="ici" aria-current="page"' : "") + ">" + ech(r.nom) + "</a>";
    }).join("") + "</nav>";
    var haut = document.querySelector("main .haut") || document.querySelector(".haut");
    if (haut) haut.insertAdjacentHTML("afterend", h);
    else { var m = document.querySelector("main"); if (m) m.insertAdjacentHTML("afterbegin", h); }
    var ici = document.querySelector(".pc-nav a.ici");
    if (ici && ici.scrollIntoView) try { ici.scrollIntoView({ block: "nearest", inline: "center" }); } catch (e) {}
  }

  /* LA DICTÉE PARTOUT DANS LE PARC (10 décembre 2026). Demande de ce jour :
     « chaque fois que cela est possible, le micro, qu'il puisse parler et
     que ça s'écrive : déclarer un sinistre, les entretiens... ». Chaque champ
     de texte reçoit le micro de l'application (micro-champ.js, par
     data-micro) ; chaque zone de texte reçoit un bouton « Dicter » qui écrit
     à la suite de ce qui est déjà là. Un champ fermé (la fiche d'un camion
     en lecture, avant « Modifier ») n'en reçoit pas : on ne dicte que là où
     l'on peut écrire. */
  var MICRO_D = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/><path d="M8 21h8"/></svg>';
  var ARRET_D = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>';
  function styleDictee() {
    if (document.getElementById("pc-dictee-style")) return;
    var st = document.createElement("style"); st.id = "pc-dictee-style";
    st.textContent = "button.pc-dicter{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:44px;margin:6px 0 0;padding:8px 14px;" +
      "border-radius:10px;border:1px solid #d6dce5 !important;background:#eef1f7 !important;color:#1F3864 !important;font:600 15px/1.2 system-ui;cursor:pointer;-webkit-appearance:none;appearance:none;box-shadow:none}" +
      "button.pc-dicter span{font:inherit;color:inherit;text-transform:none;letter-spacing:0;margin:0}" +
      "button.pc-dicter svg{width:20px;height:20px;flex:0 0 auto}button.pc-dicter.on{background:#fde7e7 !important;border-color:#b3261e !important;color:#b3261e !important}" +
      ".pc-dicter-msg{display:block;margin:4px 0 0;font:400 13.5px/1.4 system-ui;color:#5b6676;text-transform:none;letter-spacing:0}";
    document.head.appendChild(st);
  }
  function brancherDicter(zone) {
    var IOS_AUTRE = /(CriOS|FxiOS|EdgiOS|OPiOS|GSA)\//.test(navigator.userAgent || "");
    var SR = IOS_AUTRE ? null : (window.SpeechRecognition || window.webkitSpeechRecognition);
    var btn = document.createElement("button"); btn.type = "button"; btn.className = "pc-dicter"; btn.innerHTML = MICRO_D + "<span>Dicter</span>";
    var msg = document.createElement("div"); msg.className = "pc-dicter-msg"; msg.hidden = true;
    zone.parentNode.insertBefore(msg, zone.nextSibling); zone.parentNode.insertBefore(btn, zone.nextSibling);
    var reco = null, on = false, base = "";
    function dire(t) { msg.textContent = t; msg.hidden = !t; }
    function fin() { on = false; btn.classList.remove("on"); btn.innerHTML = MICRO_D + "<span>Dicter</span>"; }
    btn.addEventListener("click", function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      if (zone.disabled || zone.readOnly) { dire("Touchez d'abord « Modifier »."); return; }
      if (on && reco) { try { reco.stop(); } catch (e) { fin(); } return; }
      if (!SR) { zone.focus(); dire((IOS_AUTRE ? "Sur iPhone, seul Safari sait dicter ici. " : "") + "Touchez le micro de votre clavier pour dicter, ou écrivez."); return; }
      try {
        reco = new SR(); reco.lang = "fr-FR"; reco.continuous = true; reco.interimResults = true; reco.maxAlternatives = 1;
        base = String(zone.value || "").replace(/\s+$/, "");
        reco.onstart = function () { on = true; btn.classList.add("on"); btn.innerHTML = ARRET_D + "<span>Arrêter la dictée</span>"; dire("Je vous écoute : le texte s'écrit pendant que vous parlez."); };
        reco.onresult = function (e) {
          var t = ""; for (var k = 0; k < e.results.length; k++) t += e.results[k][0].transcript;
          t = t.replace(/\s+/g, " ").trim(); if (!t) return;
          /* Les travaux d'une intervention : les mots de la liste sont
             reconnus et écrits juste (flotte.js). */
          if (window.FlotteMots && zone.matches && zone.matches('textarea[data-chi^="objet"]')) t = window.FlotteMots.corriger(t);
          if (!base || /[.!?]$/.test(base)) t = t.charAt(0).toUpperCase() + t.slice(1);
          zone.value = base + (base ? " " : "") + t;
          zone.dispatchEvent(new Event("input", { bubbles: true }));
        };
        reco.onerror = function (er) {
          var c = er && er.error; fin(); if (c === "aborted") return;
          if (window.MicroChamp && window.MicroChamp.raison) { zone.focus(); dire(window.MicroChamp.raison(c)); return; }
          dire("Touchez le micro de votre clavier pour dicter, ou écrivez.");
        };
        reco.onend = function () {
          var parlait = on; fin();
          /* La page enregistre sur « change » comme sur « input ». */
          zone.dispatchEvent(new Event("change", { bubbles: true }));
          if (parlait) dire("Dictée terminée. Relisez et corrigez ; touchez « Dicter » pour ajouter une suite.");
        };
        reco.start();
      } catch (e) { fin(); zone.focus(); dire("Touchez le micro de votre clavier pour dicter, ou écrivez."); }
    });
  }
  function equiperDictee() {
    var R = document.querySelector("main") || document.body; if (!R) return;
    styleDictee();
    Array.prototype.forEach.call(R.querySelectorAll('input[type="text"]:not([data-micro]), input:not([type]):not([data-micro])'), function (el) {
      if (el.disabled || el.readOnly || el.closest("#recherche-parc")) return;
      el.setAttribute("data-micro", "oui");
    });
    Array.prototype.forEach.call(R.querySelectorAll("textarea:not([data-dicter])"), function (z) {
      if (z.disabled || z.readOnly || z.getAttribute("data-micro") === "non") return;
      z.setAttribute("data-dicter", "1"); brancherDicter(z);
    });
    if (window.MicroChamp && window.MicroChamp.balayer) try { window.MicroChamp.balayer(R); } catch (e) {}
  }
  (function () {
    var prevu = false;
    function plusTard() { if (prevu) return; prevu = true; window.setTimeout(function () { prevu = false; equiperDictee(); }, 60); }
    function go() {
      equiperDictee();
      if (window.MutationObserver && document.body) new MutationObserver(plusTard).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled"] });
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", go); else go();
  })();

  window.ParcCommun = {
    ech: ech, lire: lire, garder: garder, net: net, fnum: fnum, euros: euros, entier: entier,
    iso: iso, enFrancais: enFrancais, heureFr: heureFr, joursAvant: joursAvant, idNeuf: idNeuf,
    role: role, qui: qui, peutSupprimer: peutSupprimer, conducteursVisibles: conducteursVisibles,
    peutModifier: peutModifier, peutVoir: peutVoir, peutRetirerJournal: peutRetirerJournal,
    peutSinistres: peutSinistres, peutEntretiens: peutEntretiens, peutInspections: peutInspections, peutDepenses: peutDepenses,
    droitsParc: droitsParc, garderDroitsParc: garderDroitsParc, confirmer2: confirmer2,
    boutonRetirer: boutonRetirer, oterJournal: oterJournal,
    noter: noter, noterChamp: noterChamp, journal: entreesJournal,
    vehicules: vehicules, vehicule: vehicule, immat: immat, estRemorque: estRemorque,
    STATUTS_OT: STATUTS_OT, ordres: listeOrdres, ordre: function (id) { return ordres()[id] || null; },
    garderOrdre: garderOrdre, ouvert: ouvert, immobilise: immobilise, indisponibles: indisponibles,
    inspections: listeInspections, inspection: function (id) { return inspections()[id] || null; },
    garderInspection: garderInspection, defautsOuverts: defautsOuverts,
    coutIntervention: coutIntervention, coutParKm: coutParKm,
    lienFiche: lienFiche, estPlein: estPlein, natureDe: natureDe, correspond: correspond, historique: historique, historiqueHtml: historiqueHtml, historiqueEntretiens: historiqueEntretiens, ligneHist: ligneHist,
    ordreRecent: ordreRecent, boutonOrdre: boutonOrdre, nav: nav, style: style,
  };
})(window, document);
