/* LA PORTE DE LA VERSION MULTI-CLIENTS (16 décembre 2026). Voir compte.js
   pour le chiffrement. Deux chemins : la connexion, et l'invitation (le lien
   porte le code après « #invit= »). */
(function (window, document) {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var C = window.Compte;
  var ROLES = { gerant: "gérant", cabinet: "cabinet", parc: "chef de parc" };

  function montrer(id) {
    ["e-connexion", "e-choix", "e-invitation", "e-patiente"].forEach(function (x) { $(x).hidden = x !== id; });
    window.scrollTo(0, 0);
  }
  function dire(id, texte, mal) { var d = $(id); d.textContent = texte; d.hidden = !texte; d.className = "dit" + (mal ? " mal" : ""); }
  /* Où l'on voulait aller : un nom de page de ce site, jamais une adresse
     entière (repris de la porte du site de T.E.C). */
  function destination(role) {
    if (role === "parc") return "parc-tableau.html";
    var m = /[?&]vers=([^&]*)/.exec(window.location.search);
    var v = m ? decodeURIComponent(m[1]) : "";
    return /^[a-z0-9-]+(\.html)?(\?[^\/:]*)?(#[^\/:]*)?$/i.test(v) ? v : "index.html";
  }
  function message(e) {
    if (e && e.code === "trop") return "Trop d'essais. Attendez un quart d'heure.";
    if (e && e.code === "mot") return "Adresse ou mot de passe incorrect.";
    if (e && e.code === "invitation") return "Cette invitation est inconnue ou a expiré. Demandez-en une nouvelle.";
    if (e && e.statut) return "Le serveur a refusé : " + (e.message || e.statut) + ".";
    return "Pas de connexion internet, ou le serveur ne répond pas. Réessayez.";
  }
  function entrer(acces, cleEnv, personne, cleprivee) {
    return C.ouvrirAcces(acces.enveloppe, cleEnv, cleprivee).then(function (brut) {
      return C.ouvrirSeance(acces, brut, personne);
    }).then(function () { window.location.replace(destination(acces.role)); });
  }

  /* LA CONNEXION */
  $("f-connexion").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var email = $("c-email").value.trim().toLowerCase(), mot = $("c-mot").value;
    if (!email || !mot) return;
    dire("c-dit", "");
    $("c-ok").disabled = true;
    montrer("e-patiente");
    var cleEnv = null, verif = "", cleprivee = null;
    C.sel(email).then(function (sel) { return C.deriver(mot, sel); }).then(function (d) {
      cleEnv = d.cle; verif = d.verif;
      return C.appel("POST", "/compte/connexion", { email: email, verif: d.verif });
    }).then(function (r) {
      /* La paire de clés du compte : ouverte, ou créée si le compte n'en a
         pas encore (comptes d'avant le 17 décembre 2026). */
      var paire = r.priv ? C.ouvrirPrive(cleEnv, r.priv).then(function (k) { cleprivee = k; })
        : C.genererPaire(cleEnv).then(function (p) {
            cleprivee = p.cle;
            return C.appel("POST", "/compte/cle", { email: email, verif: verif, pub: p.pub, priv: p.priv });
          }).catch(function () { /* reprise à la connexion suivante */ });
      return paire.then(function () { return r; });
    }).then(function (r) {
      var personne = { nom: r.nom, email: email };
      var A = r.acces || [];
      if (!A.length) { var e = new Error(); e.code = "aucune"; throw e; }
      if (A.length === 1) return entrer(A[0], cleEnv, personne, cleprivee);
      montrer("e-choix");
      $("choix-liste").innerHTML = "";
      A.forEach(function (a) {
        var b = document.createElement("button");
        b.type = "button"; b.className = "ent";
        b.textContent = a.entrepriseNom;
        var s = document.createElement("small"); s.textContent = ROLES[a.role] || a.role; b.appendChild(s);
        b.addEventListener("click", function () { montrer("e-patiente"); entrer(a, cleEnv, personne, cleprivee).catch(function () { montrer("e-choix"); }); });
        $("choix-liste").appendChild(b);
      });
    }).catch(function (e) {
      montrer("e-connexion");
      $("c-ok").disabled = false;
      dire("c-dit", e && e.code === "aucune" ? "Ce compte n'a accès à aucune entreprise pour l'instant." : message(e), true);
      $("c-mot").select();
    });
  });

  /* L'INVITATION */
  var m = /(?:^#|&)invit=([A-Za-z0-9_-]{20,})/.exec(window.location.hash);
  if (!m) {
    montrer("e-connexion");
    /* Renvoyé ici par le partage : la clé de l'entreprise a changé. */
    if (/[?&]cle=changee(&|$)/.test(window.location.search)) {
      dire("c-dit", "La clé de l'entreprise vient de changer. Reconnectez-vous : ce que vous aviez fait sur cet appareil repartira ensuite.");
    }
    return;
  }
  var code = m[1], INV = null, IV = null;
  montrer("e-patiente");
  C.invitationDepuis(code).then(function (iv) {
    IV = iv;
    return C.appel("GET", "/compte/invitation/" + iv.id);
  }).then(function (inv) {
    INV = inv;
    $("i-sous").textContent = inv.nom + ", vous êtes invité à rejoindre " + inv.entrepriseNom + " (" + (ROLES[inv.role] || inv.role) + ").";
    $("i-email").value = inv.email;
    if (inv.compteExiste) {
      $("i-l-mot").firstChild.textContent = "Votre mot de passe actuel";
      $("i-mot").setAttribute("autocomplete", "current-password");
      $("i-mot").removeAttribute("minlength");
      $("i-l-mot2").hidden = true; $("i-mot2").required = false;
    }
    montrer("e-invitation");
  }).catch(function (e) {
    montrer("e-connexion");
    dire("c-dit", message(e), true);
  });

  $("f-invitation").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var mot = $("i-mot").value;
    if (!INV.compteExiste) {
      if (mot.length < 10) { dire("i-dit", "Le mot de passe doit compter au moins 10 caractères.", true); return; }
      if (mot !== $("i-mot2").value) { dire("i-dit", "Les deux mots de passe ne sont pas les mêmes.", true); return; }
    }
    dire("i-dit", "");
    $("i-ok").disabled = true;
    montrer("e-patiente");
    var brut = null, d = null;
    C.ouvrirEnveloppe(IV.cle, INV.enveloppe).then(function (b) {
      brut = b;
      return INV.compteExiste ? C.sel(INV.email) : C.enB64(C.hasard(16));
    }).then(function (sel) {
      return C.deriver(mot, sel).then(function (x) { d = x; d.sel = sel; return C.envelopper(d.cle, brut); });
    }).then(function (env) {
      /* La paire de clés du compte. Pour un compte qui en a déjà une, le
         serveur garde la sienne et ignore celle-ci. */
      return C.genererPaire(d.cle).then(function (p) {
        return C.appel("POST", "/compte/invitation/" + IV.id, { sel: d.sel, verif: d.verif, enveloppe: env, pub: p.pub, priv: p.priv });
      });
    }).then(function () {
      /* Le code ne reste pas dans l'adresse ni dans l'historique. */
      try { window.history.replaceState(null, "", window.location.pathname + window.location.search); } catch (e) {}
      return C.ouvrirSeance({ entreprise: INV.entreprise, role: INV.role, entrepriseNom: INV.entrepriseNom }, brut, { nom: INV.nom, email: INV.email });
    }).then(function () {
      window.location.replace(destination(INV.role));
    }).catch(function (e) {
      montrer("e-invitation");
      $("i-ok").disabled = false;
      dire("i-dit", message(e), true);
    });
  });
})(window, document);
