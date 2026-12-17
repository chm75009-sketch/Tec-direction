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
      var actifs = r.comptes.filter(function (c) { return c.actif; });
      actifs.forEach(function (c) {
        var bt = null;
        if (c.email !== moi) {
          bt = document.createElement("button"); bt.type = "button"; bt.textContent = "Retirer";
          bt.addEventListener("click", function () { retirer(c, actifs, r.invitations.length); });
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

  /* RETIRER UNE PERSONNE (17 décembre 2026) : la clé de l'entreprise change,
     voir rotation.js. On prévient avant, on montre l'avancement, et la page
     se recharge à la fin pour repartir avec la nouvelle clé. */
  function retirer(c, actifs, nbInvit) {
    var sans = actifs.filter(function (x) { return x.email !== c.email && !x.cle; });
    var txt = "Retirer l'accès de " + c.nom + " ?\n\nLa clé de l'entreprise va changer : tout ce qui est gardé en ligne sera rechiffré. " +
      "Gardez cette page ouverte jusqu'au bout (quelques minutes). Pendant ce temps, les modifications des autres attendent et partiront ensuite." +
      (nbInvit ? "\n\nLes invitations en attente seront annulées : il faudra les refaire." : "") +
      (sans.length ? "\n\nAttention : " + sans.map(function (x) { return x.nom; }).join(", ") +
        " ne s'est pas encore connecté depuis la mise en place des clés personnelles, et perdra aussi l'accès (il faudra l'inviter de nouveau)." : "");
    if (!window.confirm(txt)) return;
    $("liste").querySelectorAll("button").forEach(function (b) { b.disabled = true; });
    dire("r-dit", "Démarrage…");
    window.Rotation.renouveler([c.email], function (m) { dire("r-dit", m); }).then(function (res) {
      var msg = c.nom + " n'a plus accès. La clé de l'entreprise a changé." +
        (res.sansCle.length ? " Sans accès aussi, faute de clé personnelle : " + res.sansCle.join(", ") + "." : "") +
        (res.invitations ? " Les invitations en attente ont été annulées." : "");
      try { window.sessionStorage.setItem("acces-message", msg); } catch (e) {}
      window.location.reload();
    }).catch(function (e) {
      dire("r-dit", "Rien n'a changé : " + ((e && e.message) || "pas de réponse du serveur") + ". Réessayez.", true);
      $("liste").querySelectorAll("button").forEach(function (b) { b.disabled = false; });
    });
  }

  try {
    var msg = window.sessionStorage.getItem("acces-message");
    if (msg) { window.sessionStorage.removeItem("acces-message"); dire("r-dit", msg); }
  } catch (e) {}
  var b64 = null;
  try { b64 = window.sessionStorage.getItem("synchro-cle"); } catch (e) {}
  try { $("ent-nom").textContent = window.localStorage.getItem("multi-entreprise-nom") || ""; } catch (e) {}
  if (!b64) {
    $("liste").innerHTML = '<p class="dit mal">Seuls le gérant et le cabinet gèrent les accès.</p>';
    $("f-inv").hidden = true;
    $("c-recup").hidden = true;
    $("f-emp").hidden = true;
    return;
  }
  BRUT = C.deB64(b64);
  /* LA CLÉ DE RÉCUPÉRATION (voir worker.js, « le secours »). */
  function etatRecup() {
    return appel("GET", "/compte/recuperation").then(function (r) {
      $("rc-etat").textContent = r.existe
        ? "Une clé de récupération existe depuis le " + dateFr(r.cree) + ". En créer une nouvelle remplace l'ancienne."
        : "Cette entreprise n'a pas encore de clé de récupération. Sans elle, un mot de passe oublié ne se rattrape pas.";
      $("rc-etat").className = "dit" + (r.existe ? "" : " mal");
    });
  }
  $("rc-ok").addEventListener("click", function () {
    if (!window.confirm("Créer une nouvelle clé de récupération ? L'ancienne, s'il y en a une, ne servira plus.")) return;
    $("rc-ok").disabled = true;
    C.nouvelleRecup(BRUT).then(function (n) {
      return appel("PUT", "/compte/recuperation", { rid: n.rid, preuve: n.preuve, pub: n.pub, priv: n.priv, enveloppe: n.enveloppe }).then(function () { return n; });
    }).then(function (n) {
      $("rc-ok").disabled = false;
      $("rc-code").textContent = n.code;
      $("rc-zone").hidden = false;
      return etatRecup();
    }).catch(function (e) {
      $("rc-ok").disabled = false;
      $("rc-etat").textContent = "Rien n'a changé : " + ((e && e.message) || "pas de réponse du serveur") + ".";
      $("rc-etat").className = "dit mal";
    });
  });
  $("rc-imprimer").addEventListener("click", function () { window.print(); });

  /* L'EMPLOYEUR SUR LA FICHE DES SALARIÉS (voir fiche-employeur.js). Ce qui a
     été publié, sinon la fiche de l'entreprise. */
  function chargerEmployeur() {
    var ent = ""; try { ent = window.localStorage.getItem("multi-entreprise") || ""; } catch (e) {}
    var P = {}; try { P = JSON.parse(window.localStorage.getItem("profil-entreprise") || "{}") || {}; } catch (e) {}
    var depuisProfil = function () {
      $("e-nom").value = P.denomination || P.entreprise || "";
      $("e-adresse").value = P.adresse || "";
      $("e-rep").value = [P.responsableNom, P.responsableQualite].filter(Boolean).join(", ");
    };
    return window.fetch("/fiches/employeur?e=" + encodeURIComponent(ent), { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (E) {
      if (!E) { depuisProfil(); return; }
      $("e-nom").value = E.nom || ""; $("e-adresse").value = E.adresse || ""; $("e-rep").value = E.representant || ""; $("e-contact").value = E.contact || "";
    }, depuisProfil);
  }
  $("f-emp").addEventListener("submit", function (ev) {
    ev.preventDefault();
    $("e-ok").disabled = true;
    appel("PUT", "/fiches/employeur", { nom: $("e-nom").value.trim(), adresse: $("e-adresse").value.trim(), representant: $("e-rep").value.trim(), contact: $("e-contact").value.trim() })
      .then(function () { dire("e-dit", "Enregistré. La fiche des salariés l'affiche dès maintenant."); }, function (e) { dire("e-dit", "Rien n'a changé : " + ((e && e.message) || "pas de réponse du serveur") + ".", true); })
      .then(function () { $("e-ok").disabled = false; });
  });

  C.jetonCommun(BRUT).then(function (j) { JETON = j; etatRecup().catch(function () {}); chargerEmployeur(); return charger(); }).catch(function () {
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
