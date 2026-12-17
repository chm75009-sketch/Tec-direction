/* CRÉER UNE ENTREPRISE CLIENTE (version multi-clients, 16 décembre 2026). */
(function (window, document) {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var C = window.Compte, CODE = "";

  function dire(id, t, mal) { var d = $(id); d.textContent = t; d.hidden = !t; d.className = "dit" + (mal ? " mal" : ""); }
  function appelAdmin(methode, chemin, corps) { return C.appel(methode, chemin, corps, { "x-admin": CODE }); }
  function dateFr(t) { var d = new Date(t); return ("0" + d.getDate()).slice(-2) + "/" + ("0" + (d.getMonth() + 1)).slice(-2) + "/" + d.getFullYear(); }

  function charger() {
    return appelAdmin("GET", "/admin/entreprises").then(function (L) {
      var box = $("ents"); box.innerHTML = "";
      if (!L.length) { box.innerHTML = '<p class="dit">Aucune entreprise pour l\'instant.</p>'; return; }
      L.forEach(function (e) {
        var l = document.createElement("div"); l.className = "ent-l";
        var a = document.createElement("span"); a.textContent = e.nom;
        var b = document.createElement("small");
        b.textContent = e.close ? "close le " + dateFr(e.close) + ", données effacées" : e.comptes + " compte" + (e.comptes > 1 ? "s" : "") + " · créée le " + dateFr(e.cree);
        l.appendChild(a); l.appendChild(b);
        /* LA FIN DU CONTRAT : tout s'efface, sans retour. Le nom exact est
           demandé, pour qu'aucune entreprise ne se ferme par erreur. */
        if (!e.close) {
          var bt = document.createElement("button"); bt.type = "button"; bt.className = "clore"; bt.textContent = "Clore (fin du contrat)";
          bt.addEventListener("click", function () {
            var n = window.prompt("Fin du contrat de « " + e.nom + " ».\n\nTout sera effacé, sans retour possible : clés, accès, données, documents, sauvegardes, corbeille. Faites d'abord faire l'export par le gérant.\n\nPour confirmer, tapez exactement le nom de l'entreprise :");
            if (n === null) return;
            bt.disabled = true;
            appelAdmin("POST", "/admin/clore", { id: e.id, nom: n }).then(function (r) {
              window.alert("« " + e.nom + " » est close. " + r.comptes + " compte(s) effacé(s). Les données s'effacent dans la minute.");
              return charger();
            }).catch(function (x) { bt.disabled = false; window.alert("Rien n'a été effacé : " + ((x && x.message) || "pas de réponse du serveur") + "."); });
          });
          l.appendChild(bt);
        }
        box.appendChild(l);
      });
    });
  }

  $("f-code").addEventListener("submit", function (ev) {
    ev.preventDefault();
    CODE = $("a-code").value;
    dire("code-dit", "");
    charger().then(function () {
      $("f-code").hidden = true; $("zone").hidden = false;
    }).catch(function (e) {
      dire("code-dit", e && e.statut === 403 ? "Code incorrect." : "Le serveur ne répond pas.", true);
    });
  });

  function lien(code) { return window.location.origin + "/entrer.html#invit=" + code; }

  $("f-ent").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var nom = $("n-nom").value.trim();
    var P = [{ nom: $("g-nom").value.trim(), email: $("g-email").value.trim().toLowerCase(), role: "gerant" }];
    var kn = $("k-nom").value.trim(), ke = $("k-email").value.trim().toLowerCase();
    if (kn || ke) {
      if (!kn || !ke) { dire("n-dit", "Pour le cabinet, il faut le nom et l'e-mail, ou rien.", true); return; }
      P.push({ nom: kn, email: ke, role: "cabinet" });
    }
    if (P.length === 2 && P[0].email === P[1].email) { dire("n-dit", "Le gérant et le cabinet n'ont pas la même adresse.", true); return; }
    dire("n-dit", "Création…");
    $("n-ok").disabled = true;
    /* La clé de l'entreprise naît ici, sur cet appareil. */
    var brut = C.hasard(32), invits = [];
    C.empreintesJetons(brut).then(function (j) {
      return Promise.all(P.map(function () { return C.nouvelleInvitation(brut); })).then(function (I) {
        invits = I;
        return appelAdmin("POST", "/admin/entreprise", {
          nom: nom, commun: j.commun, parc: j.parc,
          invitations: P.map(function (p, i) { return { id: I[i].id, email: p.email, nom: p.nom, role: p.role, enveloppe: I[i].enveloppe }; }),
        });
      });
    }).then(function () {
      brut.fill(0);
      var box = $("liens-liste"); box.innerHTML = "";
      P.forEach(function (p, i) {
        var d = document.createElement("div"); d.className = "lien";
        var b = document.createElement("b"); b.textContent = p.nom + " (" + (p.role === "gerant" ? "gérant" : "cabinet") + ") : " + p.email;
        var inp = document.createElement("input"); inp.readOnly = true; inp.value = lien(invits[i].code);
        var bt = document.createElement("button"); bt.type = "button"; bt.textContent = "Copier le lien";
        bt.addEventListener("click", function () {
          inp.select();
          (navigator.clipboard ? navigator.clipboard.writeText(inp.value) : Promise.reject()).then(function () { bt.textContent = "Copié"; }, function () {
            try { document.execCommand("copy"); bt.textContent = "Copié"; } catch (e) {}
          });
        });
        d.appendChild(b); d.appendChild(inp); d.appendChild(bt); box.appendChild(d);
      });
      $("liens").hidden = false;
      $("f-ent").reset();
      dire("n-dit", "L'entreprise « " + nom + " » est créée.");
      $("n-ok").disabled = false;
      $("liens").scrollIntoView();
      return charger();
    }).catch(function (e) {
      $("n-ok").disabled = false;
      dire("n-dit", "Création impossible : " + ((e && e.message) || "pas de réponse du serveur") + ".", true);
    });
  });
})(window, document);
