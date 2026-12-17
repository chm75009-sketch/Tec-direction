/* REVENIR À UNE DATE PASSÉE (version multi-clients, 17 décembre 2026). Voir
   restaurer.html et synchro.js, « remettre une donnée ». */
(function (window, document) {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var S = function () { return window.Synchro; };
  var NOMS = {
    "registre-personnel": "Registre du personnel", "flotte-conducteurs": "Fiches des conducteurs",
    "flotte-vehicules": "Véhicules", "profil-entreprise": "Fiche de l'entreprise", "heures-decompte": "Décompte des heures",
    "heures-reference": "Horaires de référence", "forfait-jours": "Forfait en jours", "flotte-contraventions": "Contraventions",
    "procedures-salaries": "Procédures", "sanctions-salaries": "Sanctions", "sanctions-registre": "Registre des sanctions",
    "remises-personnel": "Remises au personnel", "direction-entreprise": "Direction", "courriers-echeances": "Courriers à échéance",
    "parc-ordres": "Ordres de travail du parc", "parc-inspections": "Inspections du parc", "parc-sinistres": "Sinistres",
  };
  function nomDe(k) { return NOMS[k] || k; }
  function dateDe(nom) {
    var m = /(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}))?$/.exec(nom);
    if (!m) return nom;
    return m[3] + "/" + m[2] + "/" + m[1] + (m[4] ? " à " + m[4] + " h" : " (copie du jour)");
  }
  function dire(t, mal) { var d = $("dit"); d.textContent = t; d.hidden = !t; d.className = "dit" + (mal ? " mal" : ""); }
  function analyser(s) { try { return JSON.parse(s); } catch (e) { return s; } }

  var COPIE = null, GARDER = false;
  function attendre() {
    return new Promise(function (ok, non) {
      var n = 0; (function voir() { if (S()) ok(); else if (n++ > 50) non(new Error("le partage n'est pas ouvert")); else setTimeout(voir, 100); })();
    });
  }
  attendre().then(function () { return S().copiesDeLEtat(); }).then(function (L) {
    var sel = $("copies"); sel.innerHTML = "";
    var o0 = document.createElement("option"); o0.value = ""; o0.textContent = L.length ? "Choisir une date" : "Aucune copie sur le serveur"; sel.appendChild(o0);
    L.forEach(function (nom) { var o = document.createElement("option"); o.value = nom; o.textContent = dateDe(nom); sel.appendChild(o); });
  }).catch(function (e) { $("copies").innerHTML = "<option>Indisponible</option>"; dire((e && e.message) || "Le serveur ne répond pas.", true); });

  $("copies").addEventListener("change", function () {
    var nom = this.value; $("remettre").hidden = true;
    if (!GARDER) dire("");
    GARDER = false;
    if (!nom) return;
    $("liste").innerHTML = '<p class="dit">Lecture de la copie…</p>';
    S().lireCopie(nom).then(function (c) {
      COPIE = c;
      var box = $("liste"); box.innerHTML = "";
      var n = 0;
      Object.keys(c.cles).sort().forEach(function (k) {
        if (!S().partageable(k)) return;
        var v = c.cles[k] && c.cles[k].v;
        if (v === null || v === undefined) return;
        var copie = analyser(v), essai = S().ajouterManquants(k, copie, true);
        var actuel = window.localStorage.getItem(k);
        var texte;
        if (essai === null) {
          if (actuel === v) return;
          texte = "Différente aujourd'hui : cocher pour la remplacer par celle de la copie (elle remplace d'un bloc).";
        } else {
          if (!essai) return;
          texte = essai + " élément(s) présent(s) dans la copie et absent(s) aujourd'hui reviendraient.";
        }
        n++;
        var l = document.createElement("label"); l.className = "ligne";
        var cb = document.createElement("input"); cb.type = "checkbox"; cb.value = k; cb.checked = essai !== null; cb.setAttribute("data-bloc", essai === null ? "1" : "");
        var d = document.createElement("span");
        var b = document.createElement("b"); b.textContent = nomDe(k);
        d.appendChild(b); d.appendChild(document.createTextNode(texte));
        l.appendChild(cb); l.appendChild(d); box.appendChild(l);
      });
      /* Les documents de la copie, retirés depuis : la corbeille les rend. */
      var rub = {};
      Object.keys(c.docs).forEach(function (u) { var s = c.docs[u]; if (s && !s.supprime && s.rubrique) rub[s.rubrique] = 1; });
      var rubs = Object.keys(rub);
      if (rubs.length) {
        n++;
        var l = document.createElement("label"); l.className = "ligne";
        var cb = document.createElement("input"); cb.type = "checkbox"; cb.value = "__documents"; cb.checked = true;
        var d = document.createElement("span"); var b = document.createElement("b"); b.textContent = "Documents";
        d.appendChild(b); d.appendChild(document.createTextNode("Ceux de la copie retirés depuis, s'ils sont encore dans la corbeille du serveur (" + rubs.length + " rubrique(s) à regarder)."));
        l.appendChild(cb); l.appendChild(d); box.appendChild(l);
        cb.setAttribute("data-rubriques", rubs.join("|"));
      }
      if (!n) { box.innerHTML = '<p class="dit">Rien ne manque aujourd\'hui par rapport à cette copie.</p>'; return; }
      $("remettre").hidden = false;
    }).catch(function (e) { $("liste").innerHTML = ""; dire("Copie illisible : " + ((e && e.message) || "erreur") + ".", true); });
  });

  $("remettre").addEventListener("click", function () {
    var coches = Array.prototype.filter.call(document.querySelectorAll("#liste input:checked"), function (x) { return true; });
    if (!coches.length || !COPIE) return;
    if (!window.confirm("Remettre ce qui est coché, d'après la copie du " + dateDe($("copies").value) + " ? Rien d'autre ne change.")) return;
    var b = this; b.disabled = true;
    var ajoutes = 0, remplaces = 0, docs = 0;
    coches.reduce(function (p, cb) {
      return p.then(function () {
        var k = cb.value;
        if (k === "__documents") {
          return (cb.getAttribute("data-rubriques") || "").split("|").reduce(function (q, r) {
            return q.then(function () { return S().retrouverDocs(r, function () {}).then(function (x) { docs += (x && x.remis ? x.remis.length : 0); }); });
          }, Promise.resolve());
        }
        var v = COPIE.cles[k].v;
        if (cb.getAttribute("data-bloc")) { window.localStorage.setItem(k, v); remplaces++; return; }
        ajoutes += S().ajouterManquants(k, analyser(v)) || 0;
      });
    }, Promise.resolve()).then(function () {
      if (window.JournalEquipe) window.JournalEquipe("restauration", ($("copies").value || "").replace(/^sauvegarde:etat:/, "copie "));
      return S().maintenant();
    }).then(function () {
      b.disabled = false;
      dire("Remis : " + ajoutes + " élément(s) ajouté(s), " + remplaces + " donnée(s) remplacée(s), " + docs + " document(s) repris de la corbeille. Tous les appareils le reçoivent au prochain partage.");
      GARDER = true;
      $("copies").dispatchEvent(new Event("change"));
    }).catch(function (e) { b.disabled = false; dire("Interrompu : " + ((e && e.message) || "erreur") + ".", true); });
  });
})(window, document);
