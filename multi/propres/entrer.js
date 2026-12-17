/* LA PORTE DE LA VERSION MULTI-CLIENTS (16 décembre 2026). Voir compte.js
   pour le chiffrement. Trois chemins : la connexion (avec la double
   authentification), l'invitation (le lien porte le code après
   « #invit= »), et le mot de passe oublié (la clé de récupération). */
(function (window, document) {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var C = window.Compte;
  var ROLES = { gerant: "gérant", cabinet: "cabinet", parc: "chef de parc" };

  function montrer(id) {
    ["e-connexion", "e-choix", "e-invitation", "e-patiente", "e-double", "e-config", "e-secours", "e-recup", "e-recup-fin"].forEach(function (x) { $(x).hidden = x !== id; });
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

  /* LA CONNEXION. Trois temps : le mot de passe ; le code de l'application
     d'authentification si le compte l'a (ou sa mise en place, pour un
     gérant ou un cabinet qui ne l'a pas encore) ; l'entrée. */
  var CX = null;   /* { email, cleEnv, verif } le temps de la connexion */
  function connecter(code) {
    return C.appel("POST", "/compte/connexion", { email: CX.email, verif: CX.verif, code: code || undefined });
  }
  function apresConnexion(r) {
    if (r.configurer) return configurerDouble(r);
    /* La paire de clés du compte : ouverte, ou créée si le compte n'en a
       pas encore (comptes d'avant le 17 décembre 2026). */
    var cleprivee = null;
    var paire = r.priv ? C.ouvrirPrive(CX.cleEnv, r.priv).then(function (k) { cleprivee = k; })
      : C.genererPaire(CX.cleEnv).then(function (p) {
          cleprivee = p.cle;
          return C.appel("POST", "/compte/cle", { email: CX.email, verif: CX.verif, pub: p.pub, priv: p.priv });
        }).catch(function () { /* reprise à la connexion suivante */ });
    return paire.then(function () {
      var personne = { nom: r.nom, email: CX.email, seance: r.seance };
      var A = r.acces || [];
      if (!A.length) { var e = new Error(); e.code = "aucune"; throw e; }
      if (A.length === 1) return entrer(A[0], CX.cleEnv, personne, cleprivee);
      montrer("e-choix");
      $("choix-liste").innerHTML = "";
      A.forEach(function (a) {
        var b = document.createElement("button");
        b.type = "button"; b.className = "ent";
        b.textContent = a.entrepriseNom;
        var s = document.createElement("small"); s.textContent = ROLES[a.role] || a.role; b.appendChild(s);
        b.addEventListener("click", function () { montrer("e-patiente"); entrer(a, CX.cleEnv, personne, cleprivee).catch(function () { montrer("e-choix"); }); });
        $("choix-liste").appendChild(b);
      });
    });
  }
  function echecConnexion(e) {
    if (e && e.code === "double") { montrer("e-double"); $("d-code").value = ""; $("d-code").focus(); return; }
    montrer("e-connexion");
    $("c-ok").disabled = false;
    dire("c-dit", e && e.code === "aucune" ? "Ce compte n'a accès à aucune entreprise pour l'instant." : message(e), true);
    $("c-mot").select();
  }
  $("f-connexion").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var email = $("c-email").value.trim().toLowerCase(), mot = $("c-mot").value;
    if (!email || !mot) return;
    dire("c-dit", "");
    $("c-ok").disabled = true;
    montrer("e-patiente");
    C.sel(email).then(function (sel) { return C.deriver(mot, sel); }).then(function (d) {
      CX = { email: email, cleEnv: d.cle, verif: d.verif };
      return connecter();
    }).then(apresConnexion).catch(echecConnexion);
  });
  $("f-double").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var code = $("d-code").value.replace(/\s/g, "");
    if (!code) return;
    dire("d-dit", ""); $("d-ok").disabled = true;
    connecter(code).then(function (r) { montrer("e-patiente"); return apresConnexion(r); }).catch(function (e) {
      $("d-ok").disabled = false;
      if (e && e.code === "code") { montrer("e-double"); dire("d-dit", "Code incorrect. Attendez le suivant et réessayez.", true); $("d-code").select(); return; }
      echecConnexion(e);
    });
  });
  $("d-retour").addEventListener("click", function () { montrer("e-connexion"); $("c-ok").disabled = false; });

  /* LA MISE EN PLACE DE LA DOUBLE AUTHENTIFICATION. Le secret est tiré ici,
     montré une fois, et part au serveur avec un premier code qui prouve que
     l'application l'a bien enregistré. */
  var SECRET = "";
  function configurerDouble(r) {
    SECRET = C.base32(C.hasard(20));
    $("g-secret").textContent = C.grouper(SECRET);
    var ent = "Gestion du personnel";
    $("g-lien").href = "otpauth://totp/" + encodeURIComponent(ent + ":" + CX.email) + "?secret=" + SECRET + "&issuer=" + encodeURIComponent(ent) + "&digits=6&period=30";
    $("g-code").value = "";
    dire("g-dit", "");
    montrer("e-config");
    return null;
  }
  $("f-config").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var code = $("g-code").value.replace(/\s/g, "");
    $("g-ok").disabled = true; dire("g-dit", "");
    C.appel("POST", "/compte/double/activer", { email: CX.email, verif: CX.verif, secret: SECRET, code: code }).then(function (r) {
      $("g-ok").disabled = false;
      SECRET = "";
      var L = $("s-liste"); L.innerHTML = "";
      r.secours.forEach(function (c) { var li = document.createElement("li"); li.textContent = c; L.appendChild(li); });
      montrer("e-secours");
      $("s-ok").onclick = function () {
        L.innerHTML = "";
        montrer("e-patiente");
        apresConnexion(r).catch(echecConnexion);
      };
    }).catch(function (e) {
      $("g-ok").disabled = false;
      dire("g-dit", e && e.code === "code" ? "Code incorrect. Vérifiez que l'heure du téléphone est juste, et tapez le code affiché à l'instant." : message(e), true);
    });
  });
  $("s-imprimer").addEventListener("click", function () { window.print(); });

  /* LE MOT DE PASSE OUBLIÉ, AVEC LA CLÉ DE RÉCUPÉRATION. */
  $("vers-recup").addEventListener("click", function (ev) {
    ev.preventDefault();
    $("r-email").value = $("c-email").value;
    dire("r-dit", "");
    montrer("e-recup");
  });
  $("r-retour").addEventListener("click", function () { montrer("e-connexion"); });
  $("f-recup").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var email = $("r-email").value.trim().toLowerCase(), code = $("r-code").value, mot = $("r-mot").value;
    if (mot.length < 10) { dire("r-dit", "Le mot de passe doit compter au moins 10 caractères.", true); return; }
    if (mot !== $("r-mot2").value) { dire("r-dit", "Les deux mots de passe ne sont pas les mêmes.", true); return; }
    dire("r-dit", ""); $("r-ok").disabled = true;
    montrer("e-patiente");
    var R, ouvert, d, paire, nouvelle, sel = C.enB64(C.hasard(16));
    C.recupDepuis(code).then(function (r) {
      R = r;
      return C.appel("GET", "/compte/recuperation/" + r.rid);
    }).then(function (donnees) {
      return C.ouvrirRecup(code, donnees);
    }).then(function (o) {
      ouvert = o;
      return C.deriver(mot, sel);
    }).then(function (x) {
      d = x;
      return Promise.all([C.genererPaire(d.cle), C.envelopper(d.cle, ouvert.brut), C.nouvelleRecup(ouvert.brut)]);
    }).then(function (r) {
      paire = r[0]; nouvelle = r[2];
      return C.appel("POST", "/compte/recuperation/" + R.rid, {
        email: email, preuve: R.preuve, sel: sel, verif: d.verif, pub: paire.pub, priv: paire.priv, enveloppe: r[1],
        nouvelle: { rid: nouvelle.rid, preuve: nouvelle.preuve, pub: nouvelle.pub, priv: nouvelle.priv, enveloppe: nouvelle.enveloppe },
      });
    }).then(function (res) {
      $("r-ok").disabled = false;
      $("r-code").value = ""; $("r-mot").value = ""; $("r-mot2").value = "";
      $("rf-code").textContent = nouvelle.code;
      $("rf-dit").textContent = res.suspendus ? "Vos accès à " + res.suspendus + " autre(s) entreprise(s) sont suspendus : demandez qu'on vous y invite de nouveau." : "";
      montrer("e-recup-fin");
      $("rf-ok").onclick = function () {
        $("rf-code").textContent = "";
        $("c-email").value = email; $("c-mot").value = "";
        montrer("e-connexion");
        dire("c-dit", "Mot de passe changé. Connectez-vous avec le nouveau.");
        $("c-mot").focus();
      };
    }).catch(function (e) {
      montrer("e-recup");
      $("r-ok").disabled = false;
      var t = e && e.code === "recuperation" ? "Cette clé de récupération n'est pas reconnue. Vérifiez chaque groupe de cinq caractères."
        : e && e.code === "personne" ? "Cette adresse n'est pas celle d'un gérant ou du cabinet de l'entreprise de cette clé."
        : e && (e.code === "preuve" || e.name === "OperationError") ? "Cette clé de récupération ne correspond pas."
        : message(e);
      dire("r-dit", t, true);
    });
  });
  $("rf-imprimer").addEventListener("click", function () { window.print(); });

  /* L'INVITATION */
  var m = /(?:^#|&)invit=([A-Za-z0-9_-]{20,})/.exec(window.location.hash);
  if (!m) {
    montrer("e-connexion");
    /* Renvoyé ici par le partage : la clé de l'entreprise a changé. */
    if (/[?&]inactif=1(&|$)/.test(window.location.search)) {
      dire("c-dit", "Séance fermée après une longue inactivité. Reconnectez-vous.");
    }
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
      /* Le compte existe : on passe par la connexion ordinaire, qui demande
         la double authentification au gérant et au cabinet (ou la fait
         mettre en place). */
      CX = { email: INV.email, cleEnv: d.cle, verif: d.verif };
      return connecter().then(apresConnexion, echecConnexion);
    }).catch(function (e) {
      montrer("e-invitation");
      $("i-ok").disabled = false;
      dire("i-dit", message(e), true);
    });
  });
})(window, document);
