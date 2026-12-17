/* LES ACCÈS DE L'ÉQUIPE (version multi-clients, 16 décembre 2026). */
(function (window, document) {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var C = window.Compte;
  var ROLES = { gerant: "Gérant", cabinet: "Cabinet", parc: "Chef de parc" };
  var BRUT = null, JETON = "";

  function dire(id, t, mal) { var d = $(id); d.textContent = t; d.hidden = !t; d.className = "dit" + (mal ? " mal" : ""); }
  function dateFr(t) { var d = new Date(t); return ("0" + d.getDate()).slice(-2) + "/" + ("0" + (d.getMonth() + 1)).slice(-2) + "/" + d.getFullYear(); }
  function appel(methode, chemin, corps) { return C.appel(methode, chemin, corps, { "x-synchro-jeton": JETON }); }

  function ligne(titre, sous, bouton) {
    var l = document.createElement("div"); l.className = "p-l";
    var g = document.createElement("div");
    var b = document.createElement("b"); b.textContent = titre; g.appendChild(b);
    var s = document.createElement("small"); s.textContent = sous; g.appendChild(s);
    l.appendChild(g);
    if (bouton) l.appendChild(bouton);
    return l;
  }
  function charger() {
    return appel("GET", "/compte/equipe").then(function (r) {
      var box = $("liste"); box.innerHTML = "";
      var moi = ""; try { moi = window.sessionStorage.getItem("seance-email") || ""; } catch (e) {}
      r.comptes.filter(function (c) { return c.actif; }).forEach(function (c) {
        var bt = null;
        if (c.email !== moi) {
          bt = document.createElement("button"); bt.type = "button"; bt.textContent = "Retirer";
          bt.addEventListener("click", function () {
            if (!window.confirm("Retirer l'accès de " + c.nom + " ? Cette personne ne pourra plus entrer dans l'entreprise.")) return;
            appel("POST", "/compte/retirer", { email: c.email }).then(charger);
          });
        }
        box.appendChild(ligne(c.nom, (ROLES[c.role] || c.role) + " · " + c.email + (c.email === moi ? " · vous" : ""), bt));
      });
      r.invitations.forEach(function (i) {
        var bt = document.createElement("button"); bt.type = "button"; bt.textContent = "Annuler";
        bt.addEventListener("click", function () {
          if (!window.confirm("Annuler l'invitation de " + i.nom + " ?")) return;
          appel("POST", "/compte/retirer", { email: i.email }).then(charger);
        });
        box.appendChild(ligne(i.nom, (ROLES[i.role] || i.role) + " · invitation en attente jusqu'au " + dateFr(i.expire), bt));
      });
      if (!box.children.length) box.innerHTML = '<p class="dit">Personne pour l\'instant.</p>';
    });
  }

  var b64 = null;
  try { b64 = window.sessionStorage.getItem("synchro-cle"); } catch (e) {}
  try { $("ent-nom").textContent = window.localStorage.getItem("multi-entreprise-nom") || ""; } catch (e) {}
  if (!b64) {
    $("liste").innerHTML = '<p class="dit mal">Seuls le gérant et le cabinet gèrent les accès.</p>';
    $("f-inv").hidden = true;
    return;
  }
  BRUT = C.deB64(b64);
  C.jetonCommun(BRUT).then(function (j) { JETON = j; return charger(); }).catch(function () {
    $("liste").innerHTML = '<p class="dit mal">Le serveur ne répond pas. Réessayez.</p>';
  });

  $("f-inv").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var nom = $("v-nom").value.trim(), email = $("v-email").value.trim().toLowerCase(), role = $("v-role").value;
    dire("v-dit", "Création…"); $("v-lien").hidden = true; $("v-ok").disabled = true;
    /* Le chef de parc reçoit la clé du parc, jamais celle de l'entreprise. */
    (role === "parc" ? C.cleParc(BRUT) : Promise.resolve(BRUT)).then(function (cle) {
      return C.nouvelleInvitation(cle);
    }).then(function (iv) {
      var par = ""; try { par = window.sessionStorage.getItem("seance-nom") || ""; } catch (e) {}
      return appel("POST", "/compte/inviter", { id: iv.id, email: email, nom: nom, role: role, enveloppe: iv.enveloppe, par: par }).then(function () { return iv; });
    }).then(function (iv) {
      $("v-ok").disabled = false;
      dire("v-dit", "");
      $("v-lien-t").textContent = nom + " (" + ROLES[role] + ") : " + email;
      $("v-lien-i").value = window.location.origin + "/entrer.html#invit=" + iv.code;
      $("v-lien").hidden = false;
      $("v-nom").value = ""; $("v-email").value = "";
      return charger();
    }).catch(function (e) {
      $("v-ok").disabled = false;
      dire("v-dit", "Invitation impossible : " + ((e && e.message) || "pas de réponse du serveur") + ".", true);
    });
  });
  $("v-copier").addEventListener("click", function () {
    var inp = $("v-lien-i"), bt = this; inp.select();
    (navigator.clipboard ? navigator.clipboard.writeText(inp.value) : Promise.reject()).then(function () { bt.textContent = "Copié"; }, function () {
      try { document.execCommand("copy"); bt.textContent = "Copié"; } catch (e) {}
    });
  });
})(window, document);
