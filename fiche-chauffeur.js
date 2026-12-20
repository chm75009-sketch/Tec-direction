/* LA FICHE DU SALARIÉ, CÔTÉ TÉLÉPHONE (25 novembre 2026).

   Quatre écrans : ses informations, son permis et ses cartes, ses photos, sa
   signature. Les champs suivent ceux de la fiche conducteur de l'application,
   pour que la fiche reçue s'y reporte d'un geste.

   L'ENVOI. La fiche entière, photos et signature comprises, est chiffrée ici,
   dans le téléphone : une clé à usage unique est tirée de la clé publique
   que T.E.C a déposée sur le site (ECDH P-256, puis AES-256-GCM). Ce qui part
   est illisible pour quiconque n'a pas la clé privée, qui ne vit que dans le
   dossier de T.E.C et du cabinet. Le code du lien ne sert qu'à refuser les
   envois venus d'ailleurs.                                                    */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var E = 1, NB = 4;
  var R = {};          /* les choix par boutons : profil, ue, permisOrigine... */
  var PH = {};         /* les photos, en image réduite */
  var signe = false;
  /* Les documents que le salarié dit ne pas avoir (20 décembre 2026), et le
     mode « j'ajoute un document qui manquait ». */
  var MANQUE = {}, COMPLEMENT = false;

  /* Le code arrive dans le lien, après le #. */
  var code = "";
  try { var m = /(?:^|[#&])c=([A-Za-z0-9]+)/.exec(location.hash); if (m) code = m[1].toUpperCase(); } catch (e) {}
  if (!code) $("bloc-code").hidden = false;
  /* Le lien envoyé à une salariée en congé de maternité porte « m=1 » : il
     ajoute les dates du congé (29 novembre 2026). */
  var MATERNITE = false;
  try { MATERNITE = /(?:^|[#&])m=1(?:&|$)/.test(location.hash); } catch (e) {}
  $("bloc-maternite").hidden = !MATERNITE;
  /* LE LIEN NOMINATIF (5 décembre 2026). Le lien envoyé à un salarié précis
     porte son nom et son prénom (« n= » et « p= ») : ils sont déjà écrits sur
     sa fiche, et sa fiche se range d'elle-même dans sa page. */
  try {
    var mn = /(?:^|[#&])n=([^&]*)/.exec(location.hash), mp = /(?:^|[#&])p=([^&]*)/.exec(location.hash);
    if (mn && $("nom")) { $("nom").value = decodeURIComponent(mn[1]); $("cNom").value = $("nom").value; }
    if (mp && $("prenom")) { $("prenom").value = decodeURIComponent(mp[1]); $("cPrenom").value = $("prenom").value; }
  } catch (e) {}

  /* LE LIEN « RE-SIGNATURE » (16 décembre 2026). Demande de T.E.C : un
     salarié a signé d'une croix ; on lui renvoie sa fiche déjà remplie, il n'a
     plus qu'à cocher « Je certifie » et signer de sa vraie signature. Ses
     réponses sont écrites dans le lien, après le #, par l'application de
     T.E.C : elles ne passent jamais par le serveur avec la page, et la page ne
     lit rien d'autre. Rien ne se retape, aucune photo ne se reprend. */
  /* LE LIEN COURT (16 décembre 2026). Le lien qui portait toutes les réponses
     était trop long : WhatsApp le coupait, et la page s'ouvrait sur une fiche
     vierge. Les réponses sont maintenant gardées sur le serveur, chiffrées par
     l'application de T.E.C ; le lien ne porte que leur numéro et la clé qui
     les ouvre (« rs=numéro.clé »). La clé, après le #, ne part jamais vers le
     serveur : lui ne garde qu'un paquet illisible. L'ancien lien long
     (« rs=1&d=... ») reste lu. Un lien abîmé le dit, au lieu d'ouvrir une
     fiche vierge. */
  var RESIGNE = null, RESIGNE_COURT = null, RESIGNE_ABIME = false;
  function octetsB64(t) {
    var b64 = String(t).replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4) b64 += "=";
    var bin = window.atob(b64), oct = new Uint8Array(bin.length);
    for (var ib = 0; ib < bin.length; ib++) oct[ib] = bin.charCodeAt(ib);
    return oct;
  }
  function valide(o) { return o && typeof o === "object" && o.champs && typeof o.champs === "object" ? o : null; }
  try {
    var mrs = /(?:^|[#&])rs=([^&]*)/.exec(location.hash);
    if (mrs) {
      var court = /^([0-9a-f]{24})\.([A-Za-z0-9_\-]{22})$/.exec(mrs[1]);
      if (court) RESIGNE_COURT = { id: court[1], cle: court[2] };
      else {
        var md = /(?:^|[#&])d=([A-Za-z0-9_\-]+)/.exec(location.hash);
        try { RESIGNE = md ? valide(JSON.parse(new TextDecoder().decode(octetsB64(md[1])))) : null; } catch (e) { RESIGNE = null; }
        if (!RESIGNE) RESIGNE_ABIME = true;
      }
    }
  } catch (e) { RESIGNE = null; }

  /* La date du jour, en toutes lettres. */
  var MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  var auj = new Date();
  $("date-jour").textContent = (auj.getDate() === 1 ? "1er" : auj.getDate()) + " " + MOIS[auj.getMonth()] + " " + auj.getFullYear();
  function iso(d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }

  /* ─── les catégories du permis, à cocher (26 novembre 2026) ───
     Un permis en porte souvent plusieurs : des cases, pas une liste. Ce sont
     les catégories de l'article R. 221-10 du code de la route
     (LEGIARTI000051682550), lu à la source le 25 novembre 2026. */
  var CATS = ["B", "BE", "C1", "C1E", "C", "CE", "D1", "D1E", "D", "DE", "A1", "A2", "A"];
  $("cats").innerHTML = CATS.map(function (c) {
    return '<label data-cat="' + c + '"><input type="checkbox" value="' + c + '">' + c + "</label>";
  }).join("");
  Array.prototype.forEach.call($("cats").querySelectorAll("input"), function (i) {
    i.addEventListener("change", function () { i.parentNode.classList.toggle("on", i.checked); });
  });
  function categories() {
    return Array.prototype.filter.call($("cats").querySelectorAll("input"), function (i) { return i.checked; })
      .map(function (i) { return i.value; }).join(", ");
  }

  /* ─── les numéros, mis en forme pendant la saisie ─── */
  function chiffres(v) { return String(v || "").replace(/[^0-9]/g, ""); }
  /* LE TÉLÉPHONE EN +33 (27 novembre 2026). Un numéro collé depuis les
     contacts arrive souvent en « +33 6 12 34 56 78 », ou en 0033 : le « + »
     était effacé et le 33 pris pour les deux premiers chiffres, ce qui donnait
     « 33 61 23 45 67 ». On reconnaît donc l'indicatif, on le remplace par le
     0, et on retire le « (0) » que certains y glissent. Pendant la frappe,
     « + », « +3 » et « +33 » restent tels quels, en attendant la suite. */
  function formeTel(v) {
    var s = String(v || "").replace(/[\s.\-()\/]/g, "");
    if (/^\+(3(3)?)?$/.test(s)) return s;
    var m = /^(?:\+|00)33(.*)$/.exec(s);
    var d;
    if (m) {
      d = chiffres(m[1]).replace(/^0/, "");
      if (!d) return "+33";
      d = "0" + d;
    } else if (/^(?:\+|00)/.test(s)) {
      /* UN NUMÉRO ÉTRANGER (27 novembre 2026) : +212, +216, 0039... Il était
         réduit à ses dix premiers chiffres et le numéro faux qui en sortait
         passait. On garde le « + » et l'indicatif, jusqu'à quinze chiffres,
         qui est la longueur la plus grande d'un numéro international. */
      d = chiffres(s.replace(/^00/, "")).slice(0, 15);
      return "+" + d;
    } else {
      d = chiffres(v);
      if (d.indexOf("33") === 0 && d.length === 11) d = "0" + d.slice(2);
    }
    return d.slice(0, 10).replace(/(\d{2})(?=\d)/g, "$1 ");
  }
  /* Le numéro de sécurité sociale : 1 85 03 75 123 456 78. Le département
     peut s'écrire 2A ou 2B pour la Corse. */
  function nirBrut(v) { return String(v || "").toUpperCase().replace(/[^0-9AB]/g, "").slice(0, 15); }
  function formeNir(v) {
    var n = nirBrut(v), parts = [1, 2, 2, 2, 3, 3, 2], out = [], i = 0;
    parts.forEach(function (l) { if (i < n.length) { out.push(n.substr(i, l)); i += l; } });
    return out.join(" ");
  }
  /* LA CLÉ (27 novembre 2026) : 97 moins le reste de la division des treize
     premiers chiffres par 97. Pour la Corse, 2A se lit 19 et 2B se lit 18, et
     c'est tout : le code retirait en plus 1 000 000 ou 2 000 000, ce qui
     faisait refuser tous les numéros corses exacts. */
  function nirValide(v) {
    var n = nirBrut(v);
    if (!/^[12378]\d{4}(\d{2}|2A|2B)\d{6}\d{2}$/.test(n)) return false;
    var corps = n.slice(0, 13), cle = parseInt(n.slice(13), 10);
    var num = corps.slice(0, 5) + corps.slice(5, 7).replace("2A", "19").replace("2B", "18") + corps.slice(7);
    var reste = 0;
    for (var k = 0; k < num.length; k++) reste = (reste * 10 + parseInt(num.charAt(k), 10)) % 97;
    return 97 - reste === cle;
  }
  function brancherForme(id, f) {
    $(id).addEventListener("input", function () {
      var e = $(id), avant = e.value, v = f(avant);
      if (v !== avant) { e.value = v; try { e.setSelectionRange(v.length, v.length); } catch (x) {} }
    });
  }
  brancherForme("tel", formeTel);
  brancherForme("nir", formeNir);
  brancherForme("permisNum", function (v) { return String(v || "").toUpperCase().replace(/[^0-9A-Z]/g, ""); });
  /* Les numéros de carte conducteur et de titre : lettres et chiffres en
     majuscules, sans espace (27 novembre 2026). */
  ["carteNum", "carteNumLeger"].forEach(function (id) {
    brancherForme(id, function (v) { return String(v || "").toUpperCase().replace(/[^0-9A-Z]/g, ""); });
  });
  brancherForme("titreNum", function (v) { return String(v || "").toUpperCase().replace(/[^0-9A-Z]/g, ""); });
  /* Les nationalités proposées en tapant, celles que l'application sait
     accorder dans les contrats. */
  try {
    var NAT = (window.ListesValeurs && window.ListesValeurs.nationalite) || [];
    $("liste-nat").innerHTML = NAT.map(function (n) { return '<option value="' + String(n).replace(/"/g, "&quot;") + '">'; }).join("");
  } catch (e) {}
  /* Sans numéro de sécurité sociale, la case se vide et ne s'exige plus. */
  $("sansNir").addEventListener("change", function () {
    $("nir").disabled = $("sansNir").checked;
    if ($("sansNir").checked) $("nir").value = "";
  });

  /* UNE DATE DE VALIDITÉ DÉJÀ PASSÉE SE SIGNALE, SANS BLOQUER (27 novembre
     2026). Le salarié qui saisit une visite médicale ou une carte expirée
     n'en savait rien : seul T.E.C le voyait, en recevant la fiche. Un mot
     s'affiche sous la case ; la fiche continue. */
  var PASSE = {
    permisFin: "Votre permis n'est plus valable depuis cette date.",
    visitePermisFin: "Votre visite médicale du permis n'est plus valable depuis cette date.",
    carteQualif: "Votre carte de qualification n'est plus valable depuis cette date.",
    carteCond: "Votre carte conducteur n'est plus valable depuis cette date.",
    carteCondLeger: "Votre carte conducteur n'est plus valable depuis cette date.",
    titreFin: "Votre titre n'est plus valable depuis cette date.",
    identiteFin: "Votre pièce d'identité n'est plus valable depuis cette date."
  };
  function signalerPasse(id) {
    var e = $(id), v = (e.value || "").trim(), lab = e.parentNode;
    var mot = lab.querySelector(".passe");
    var passe = /^\d{4}-\d{2}-\d{2}$/.test(v) && parseInt(v.slice(0, 4), 10) >= 1950 && v < iso(new Date());
    if (!passe) { if (mot) mot.parentNode.removeChild(mot); return; }
    if (!mot) { mot = document.createElement("p"); mot.className = "passe"; mot.setAttribute("role", "status"); lab.appendChild(mot); }
    mot.textContent = PASSE[id] + " Vous pouvez continuer la fiche ; prévenez T.E.C au plus vite.";
  }
  Object.keys(PASSE).forEach(function (id) {
    ["input", "change", "blur"].forEach(function (t) { $(id).addEventListener(t, function () { signalerPasse(id); }); });
  });

  /* L'INFORMATION LUE (27 novembre 2026). La case cochée garde l'heure, qui
     part avec la fiche ; l'encadré passe au vert et se referme. */
  var RGPD_LU = "";
  function heureFr(d) { return ("0" + d.getHours()).slice(-2) + " h " + ("0" + d.getMinutes()).slice(-2); }
  $("rgpdLu").addEventListener("change", function () {
    var c = $("rgpdLu").checked, b = $("rgpd");
    RGPD_LU = c ? new Date().toISOString() : "";
    b.classList.toggle("alire", !c); b.classList.toggle("lu", c);
    b.querySelector(".ic").textContent = c ? "✓" : "!";
    $("rgpd-titre").textContent = c ? "Vos données personnelles" : "À lire avant de remplir : vos données personnelles";
    var d = new Date();
    $("rgpd-aide").textContent = c ? "Information lue le " + (d.getDate() === 1 ? "1er" : d.getDate()) + " " + MOIS[d.getMonth()] + " " + d.getFullYear() + " à " + heureFr(d) + ". Touchez pour la relire."
      : "Lisez jusqu'en bas, puis cochez la case.";
    if (c) { b.open = false; window.scrollTo(0, 0); }
    erreur(null);
  });

  /* ─── les choix par boutons ─── */
  Array.prototype.forEach.call(document.querySelectorAll("[data-choix]"), function (g) {
    var nom = g.getAttribute("data-choix");
    Array.prototype.forEach.call(g.querySelectorAll("button"), function (b) {
      b.addEventListener("click", function () {
        R[nom] = b.getAttribute("data-v");
        Array.prototype.forEach.call(g.querySelectorAll("button"), function (x) {
          x.setAttribute("aria-pressed", x === b ? "true" : "false");
        });
        montrer();
      });
    });
  });
  /* ROULANT OU NON ROULANT (26 novembre 2026). Une seule fiche pour tout le
     personnel : le salarié dit d'abord s'il conduit pour T.E.C. S'il ne
     conduit pas, tout ce qui touche au permis et aux cartes disparaît, écran
     du permis compris ; il ne reste que son identité, sa nationalité, ses
     photos et sa signature. */
  function roulant() { return R.roulant === "oui"; }
  function etapes() {
    if (RESIGNE || RESIGNE_COURT || RESIGNE_ABIME) return [4];
    if (COMPLEMENT) return [5, 3, 4];
    return R.roulant === "non" ? [1, 3, 4] : [1, 2, 3, 4];
  }
  /* CE QUI EST CACHÉ N'EST NI EXIGÉ NI ENVOYÉ (27 novembre 2026). Un roulant
     qui avait choisi « Poids lourd » ou « Permis étranger » puis passait en
     non roulant gardait ces réponses en mémoire : le pays du permis et la date
     d'arrivée restaient exigés alors qu'on ne les voyait plus, et les cartes du
     poids lourd restaient demandées en photo. Les réponses du roulant ne
     comptent donc que pour un roulant, ici, et partout où elles servent. */
  function profil() { return roulant() ? (R.profil || "") : ""; }
  function permisEtr() { return roulant() && R.permisOrigine === "etr"; }
  function compteur() {
    var L = etapes(), rang = L.indexOf(E) + 1;
    if (!rang) return;
    $("etape").textContent = "Étape " + rang + " sur " + L.length;
    $("avance").style.width = (rang / L.length * 100) + "%";
  }
  function montrer() {
    $("bloc-profil").hidden = !roulant();
    $("etr-roulant").hidden = !roulant();
    $("etranger").hidden = R.ue !== "non";
    $("permis-etr").hidden = !permisEtr();
    $("bloc-pl").hidden = profil() !== "pl";
    $("bloc-leger").hidden = profil() !== "leger";
    $("lib-carte-leger").hidden = !(profil() === "leger" && R.aCarte === "oui");
    $("retrait").hidden = !(roulant() && R.suspendu === "oui");
    $("qualif-oblig").hidden = R.code95 !== "non";
    /* Le compteur suit tout de suite le choix roulant ou non roulant (trois
       écrans au lieu de quatre), sans attendre « Continuer ». */
    compteur();
    quitterFermer();
  }

  /* ─── les photos demandées, selon les réponses ─── */
  /* Le document ajouté peut être n'importe lequel de ceux de la fiche. */
  function tousLesDocuments() {
    var s = "Si c'est celui qui manquait";
    return [
      { k: "identiteRecto", t: "Pièce d'identité, recto", s: s }, { k: "identiteVerso", t: "Pièce d'identité, verso", s: s },
      { k: "vitale", t: "Carte Vitale, recto", s: s },
      { k: "permisRecto", t: "Permis de conduire, recto", s: s }, { k: "permisVerso", t: "Permis de conduire, verso", s: s },
      { k: "carteQualif", t: "Carte de qualification de conducteur, recto", s: s },
      { k: "carteCond", t: "Carte conducteur (chronotachygraphe), recto", s: s },
      { k: "titreRecto", t: "Titre de séjour, recto", s: s }, { k: "titreVerso", t: "Titre de séjour, verso", s: s },
      { k: "attestation", t: "Attestation de conducteur", s: s },
    ];
  }
  function photosDemandees() {
    if (COMPLEMENT) return tousLesDocuments();
    var L = !roulant() ? [] : [
      { k: "permisRecto", t: "Permis de conduire, recto", o: true },
      { k: "permisVerso", t: "Permis de conduire, verso", o: true },
    ];
    L = L.concat([
      /* La pièce d'identité, recto et verso, pour tous : demande du
         25 novembre 2026. */
      { k: "identiteRecto", t: "Pièce d'identité, recto", o: true },
      { k: "identiteVerso", t: "Pièce d'identité, verso", o: true },
    ]);
    /* La carte de qualification est la preuve du code 95 quand le permis ne
       le porte pas : elle est alors exigée (R. 3315-1 et R. 3315-2 du code
       des transports). La carte conducteur d'un poids lourd aussi. */
    if (profil() === "pl") {
      L.push(R.code95 === "non"
        ? { k: "carteQualif", t: "Carte de qualification de conducteur, recto", o: true }
        : { k: "carteQualif", t: "Carte de qualification de conducteur, recto", s: "Si vous l'avez" });
      L.push({ k: "carteCond", t: "Carte conducteur (chronotachygraphe), recto", o: true });
    }
    if (profil() === "leger" && R.aCarte === "oui") L.push({ k: "carteCond", t: "Carte conducteur (chronotachygraphe), recto", o: true });
    if (R.ue === "non") {
      L.push({ k: "titreRecto", t: "Titre de séjour, recto", o: true });
      L.push({ k: "titreVerso", t: "Titre de séjour, verso", o: true });
      if (roulant() && R.inter === "oui") L.push({ k: "attestation", t: "Attestation de conducteur", s: "Si vous l'avez" });
    }
    /* La carte Vitale en dernier, demande du 25 novembre 2026 : les papiers
       de conduite d'abord, puis le reste. */
    L.push({ k: "vitale", t: "Carte Vitale, recto", o: true });
    return L;
  }
  function dessinerPhotos() {
    var h = $("photos");
    h.innerHTML = photosDemandees().map(function (p) {
      var a = !!PH[p.k], pas = !a && p.o && MANQUE[p.k];
      return '<div class="photo" data-p="' + p.k + '">' +
        '<div class="v">' + (a ? '<img alt="" src="' + PH[p.k] + '">' : "&#128247;") + "</div>" +
        '<div class="n">' + p.t + (p.o ? ' <em style="color:var(--rouge);font-style:normal">*</em>' : "") +
        '<small class="' + (a ? "ok" : (pas ? "pas" : "")) + '">' + (a ? "Photo prise" : (pas ? "Vous ne l'avez pas : à ajouter plus tard" : (p.s || "À prendre"))) + "</small></div>" +
        '<label class="b' + (a ? " refaire" : "") + '">' + (a ? "Refaire" : "Photo") +
        '<input type="file" accept="image/*" capture="environment" data-in="' + p.k + '"></label></div>';
    }).join("");
    Array.prototype.forEach.call(h.querySelectorAll("[data-in]"), function (inp) {
      inp.addEventListener("change", function () {
        var f = inp.files && inp.files[0]; if (!f) return;
        var k = inp.getAttribute("data-in");
        var ligne = h.querySelector('[data-p="' + k + '"] small');
        if (ligne) { ligne.textContent = "Préparation de la photo..."; ligne.className = ""; }
        reduire(f).then(function (url) { PH[k] = url; delete MANQUE[k]; $("manque").hidden = true; dessinerPhotos(); garderBrouillon(); },
          function () { if (ligne) ligne.textContent = "Photo illisible, recommencez"; });
      });
    });
  }
  /* Une photo de téléphone pèse plusieurs mégaoctets : on la ramène à 1600
     pixels de côté, en JPEG, ce qui reste lisible pour un document. */
  function reduire(f) {
    return new Promise(function (ok, ko) {
      var img = new Image(), url = URL.createObjectURL(f);
      img.onload = function () {
        /* 1280 pixels suffisent à lire un document, et pèsent moitié moins
           dans la mémoire du téléphone (15 décembre 2026). */
        var c = 1280, l = img.naturalWidth, h = img.naturalHeight, r = Math.min(1, c / Math.max(l, h));
        var cv = document.createElement("canvas");
        cv.width = Math.round(l * r); cv.height = Math.round(h * r);
        cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url);
        var u = cv.toDataURL("image/jpeg", 0.72);
        cv.width = 0; cv.height = 0;
        ok(u);
      };
      img.onerror = function () { URL.revokeObjectURL(url); ko(); };
      img.src = url;
    });
  }

  /* ─── la signature ─── */
  var cv = $("sig"), ctx = null, trace = false;
  function prepSig() {
    var r = cv.getBoundingClientRect(), d = window.devicePixelRatio || 1;
    if (!r.width) return;
    cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d);
    ctx = cv.getContext("2d"); ctx.scale(d, d);
    ctx.lineWidth = 2.4; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#16181d";
    signe = false;
  }
  function pt(ev) { var r = cv.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; }
  cv.addEventListener("pointerdown", function (ev) {
    if (!ctx) prepSig();
    trace = true; cv.setPointerCapture(ev.pointerId);
    var p = pt(ev); ctx.beginPath(); ctx.moveTo(p.x, p.y);
  });
  cv.addEventListener("pointermove", function (ev) {
    if (!trace) return;
    var p = pt(ev); ctx.lineTo(p.x, p.y); ctx.stroke(); signe = true;
  });
  ["pointerup", "pointercancel", "pointerleave"].forEach(function (t) { cv.addEventListener(t, function () { if (trace) { trace = false; garderBrouillon(); } }); });
  $("effacer").addEventListener("click", prepSig);

  /* ─── les écrans ─── */
  function val(id) { return ($(id).value || "").trim(); }
  function dateOk(id, oblig) {
    var v = val(id);
    if (!v) return !oblig;
    var y = parseInt(v.slice(0, 4), 10);
    return y >= 1950 && y <= 2100;
  }
  /* Un champ se voit-il à l'écran ? Il est caché dès que lui ou un de ses
     blocs porte « hidden » (27 novembre 2026). */
  function visible(id) {
    for (var e = $(id); e && e !== document.body; e = e.parentNode) if (e.hidden) return false;
    return true;
  }
  /* La date de naissance : une vraie date, et quelqu'un d'au moins
     quatorze ans. */
  function naissanceOk() {
    var v = val("nais"); if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
    var y = parseInt(v.slice(0, 4), 10);
    return y >= 1930 && v <= (auj.getFullYear() - 14) + iso(auj).slice(4);
  }
  function controle() {
    var M = [];
    if (E === 1) {
      if (!$("rgpdLu").checked) { M.push("la case « J'ai lu l'information sur mes données personnelles », en haut de la fiche"); $("rgpd").open = true; }
      if (!code && !val("code")) M.push("le code donné par T.E.C");
      if (!val("nom")) M.push("votre nom");
      if (!val("prenom")) M.push("vos prénoms");
      if (!R.sexe) M.push("si vous êtes une femme ou un homme");
      if (!val("nais")) M.push("votre date de naissance");
      else if (!naissanceOk()) M.push("votre date de naissance (elle paraît impossible)");
      if (!val("naisLieu")) M.push("votre lieu de naissance");
      if (!val("adresse")) M.push("votre adresse");
      if (!val("tel")) M.push("votre numéro de téléphone");
      else {
        var t = formeTel(val("tel")), nc = chiffres(t).length;
        if (t.charAt(0) === "+" ? (nc < 8 || nc > 15) : nc !== 10) M.push("un numéro de téléphone complet (10 chiffres, ou l'indicatif du pays précédé de +)");
      }
      if (val("courriel") && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val("courriel"))) M.push("une adresse e-mail complète, ou laissez la case vide");
      if (!$("sansNir").checked && !val("nir")) M.push("votre numéro de sécurité sociale, ou cochez « Je n'ai pas encore de numéro »");
      if (!$("sansNir").checked && val("nir") && !nirValide(val("nir"))) M.push("un numéro de sécurité sociale exact (15 chiffres, vérifiez la clé, les 2 derniers)");
      /* La dernière visite chez le médecin du travail est sur ce premier
         écran : elle se contrôle ici, roulant ou non, comme les autres dates
         (27 novembre 2026). Une année 0202 passait sans rien dire. */
      if (!dateOk("visiteTravail", false)) M.push("la date de votre dernière visite chez le médecin du travail (l'année paraît impossible)");
      if (!R.roulant) M.push("si vous êtes personnel roulant ou non roulant");
      if (roulant() && !R.profil) M.push("votre profil (poids lourd ou pas)");
      if (!val("nat")) M.push("votre nationalité");
      if (!val("identiteFin") || !dateOk("identiteFin", true)) M.push("la date de fin de validité de votre pièce d'identité");
      if (!R.ue) M.push("si vous êtes ressortissant de l'Union européenne, de l'EEE ou de la Suisse (oui ou non)");
      if (R.ue === "non") {
        if (!val("titreType")) M.push("le type de votre titre de séjour");
        if (!val("titreNum")) M.push("le numéro de votre titre de séjour");
        if (!val("titreFin") || !dateOk("titreFin", true)) M.push("la date de fin de votre titre de séjour");
      }
    }
    if (E === 2) {
      if (!val("permisNum")) M.push("le numéro de votre permis");
      var cats = categories();
      if (!cats) M.push("les catégories de votre permis (cochez-les)");
      else if (profil() === "pl" && !/(^|, )C1?E?(,|$)/.test(cats)) M.push("une catégorie poids lourd (C1, C1E, C ou CE), ou choisissez « Pas poids lourd » à l'étape 1");
      if (!val("permisFin") || !dateOk("permisFin", true)) M.push("la date de fin de validité de votre permis");
      if (!R.permisOrigine) M.push("le pays où votre permis a été délivré");
      if (permisEtr()) {
        if (!val("permisPays")) M.push("le pays de votre permis");
        if (!val("arrivee") || !dateOk("arrivee", true)) M.push("votre date d'arrivée en France");
        if (!R.permisEchange) M.push("si vous avez demandé l'échange de votre permis (oui ou non)");
      }
      if (val("points") !== "") {
        var pts = Number(val("points"));
        if (!(pts >= 0 && pts <= 12 && Math.floor(pts) === pts)) M.push("un nombre de points entre 0 et 12");
      }
      if (!R.suspendu) M.push("si votre permis est suspendu (oui ou non)");
      if (R.suspendu === "oui" && (!val("retraitLe") || !dateOk("retraitLe", true))) M.push("la date de la suspension ou du retrait");
      if (profil() === "pl") {
        if (!val("visitePermisFin")) M.push("la date de fin de la visite médicale du permis");
        /* La FIMO est exigée, sauf si une FCO est datée : la FCO suppose la
           FIMO faite avant. */
        if (!val("fimo") && !val("fco")) M.push("la date de votre FIMO (ou, à défaut, de votre dernière FCO)");
        if (val("fimo") && val("fco") && val("fco") < val("fimo")) M.push("des dates de formation à vérifier (la FCO vient après la FIMO)");
        if (!R.code95) M.push("si votre permis porte le code 95 (oui ou non)");
        if (R.code95 === "non" && !val("carteQualif")) M.push("la date de fin de votre carte de qualification (votre permis ne porte pas le code 95)");
        if (!val("carteNum")) M.push("le numéro de votre carte conducteur");
        if (!val("carteCond")) M.push("la date de fin de votre carte conducteur");
      }
      if (profil() === "leger") {
        if (!R.livret) M.push("si vous avez votre livret individuel de contrôle (oui ou non)");
        if (!R.aCarte) M.push("si vous avez une carte conducteur (oui ou non)");
        if (R.aCarte === "oui" && !val("carteNumLeger")) M.push("le numéro de votre carte conducteur");
        if (R.aCarte === "oui" && !val("carteCondLeger")) M.push("la date de fin de votre carte conducteur");
      }
      /* Seules les dates qu'on voit se contrôlent : celles du bloc poids lourd
         ne doivent pas bloquer un « pas poids lourd », ni l'inverse. */
      ["visitePermisFin", "fimo", "fco", "carteQualif", "carteCond", "carteCondLeger", "arrivee", "retraitLe", "retraitFin"].forEach(function (id) {
        if (visible(id) && !dateOk(id, false)) M.push("une date à corriger (l'année paraît impossible)");
      });
    }
    if (E === 5) {
      if (!code && !val("cCode")) M.push("le code donné par T.E.C");
      if (!val("cNom")) M.push("votre nom");
      if (!val("cPrenom")) M.push("vos prénoms");
      if (!val("cNais")) M.push("votre date de naissance");
      else if (!/^\d{4}-\d{2}-\d{2}$/.test(val("cNais")) || parseInt(val("cNais").slice(0, 4), 10) < 1930) M.push("votre date de naissance (elle paraît impossible)");
    }
    if (E === 3) {
      if (COMPLEMENT) { if (!Object.keys(PH).some(function (k) { return PH[k]; })) M.push("la photo du document qui manquait"); }
      /* Un document que le salarié dit ne pas avoir ne bloque plus : la
         question est posée au moment de continuer (20 décembre 2026). */
      else photosDemandees().forEach(function (p) { if (p.o && !PH[p.k] && !MANQUE[p.k]) M.push("la photo : " + p.t.toLowerCase()); });
    }
    if (E === 4) {
      if (!$("certifie").checked) M.push("la case « Je certifie »");
      if (!signe) M.push("votre signature");
    }
    return M;
  }
  function erreur(M) {
    var e = $("err");
    if (!M || !M.length) { e.hidden = true; return; }
    quitterFermer();
    e.textContent = typeof M === "string" ? M
      : "Il manque : " + M.filter(function (x, i) { return M.indexOf(x) === i; }).join(", ") + ".";
    e.hidden = false; window.scrollTo(0, 0);
  }
  function aller(n) {
    E = n;
    Array.prototype.forEach.call(document.querySelectorAll("section[data-e]"), function (s) {
      s.hidden = parseInt(s.getAttribute("data-e"), 10) !== n;
    });
    compteur();
    quitterFermer();
    $("suivant").textContent = n === NB ? (COMPLEMENT ? "Envoyer le document" : "Envoyer ma fiche") : "Continuer";
    $("manque").hidden = true;
    if (n === 3) dessinerPhotos();
    if (n === 4) setTimeout(function () { if (!signe) prepSig(); }, 30);
    erreur(null);
    window.scrollTo(0, 0);
    garderBrouillon();
  }
  /* LE RETOUR NE BLOQUE JAMAIS (26 novembre 2026). Ouverte dans
     l'application installée, la fiche restait l'écran de reprise et le retour
     ne menait nulle part. Sur l'appareil de T.E.C ou du cabinet (le dossier y
     est), le retour ramène à l'accueil ; pour un salarié, il revient à la
     page précédente quand il y en a une. */
  /* La clé du dossier ne vit plus que dans la séance (4 décembre 2026) : la
     fiche, ouverte depuis WhatsApp dans un onglet neuf, ne la voit pas. On
     reconnaît donc aussi le poste à la marque laissée par la porte, qui dit
     qui a ouvert le dossier ici (« tec » ou « lea »), sans rien de secret. */
  var poste = false;
  try {
    poste = !!window.sessionStorage.getItem("synchro-cle") ||
      /^(tec|lea)$/.test(window.localStorage.getItem("journal-qui") || "");
  } catch (e) {}
  if (poste) $("vers-appli").hidden = false;
  /* LE GESTE RETOUR DU TÉLÉPHONE (27 novembre 2026). Le bouton de la page
     prévient avant de tout perdre, mais le geste retour du système, ou la
     fermeture de l'onglet, quittaient sans rien dire. Tant que la fiche n'est
     pas envoyée et que quelque chose est saisi, le navigateur demande
     confirmation. Quand on a déjà dit « Quitter », on ne redemande pas. */
  var sortieVoulue = false;
  window.addEventListener("beforeunload", function (ev) {
    if (sortieVoulue || !$("fini").hidden || !saisi()) return;
    ev.preventDefault();
    ev.returnValue = "";
    return "";
  });
  function sortir() {
    sortieVoulue = true;
    if (poste) location.href = "index.html";
    else if (history.length > 1) history.back();
  }
  /* LE RETOUR DE L'ÉTAPE 1 PRÉVIENT AVANT DE TOUT PERDRE (27 novembre 2026).
     Il quittait la fiche sans un mot, et tout ce qui était saisi partait
     avec ; ouverte seule depuis le lien WhatsApp, sans page d'avant, il ne
     faisait rien du tout. Désormais : si quelque chose est saisi, on demande
     avant de quitter ; s'il n'y a nulle part où revenir, on le dit, au lieu
     d'un bouton qui semble mort. */
  function saisi() {
    var champs = document.querySelectorAll("main input[type=text], main input[type=tel], main input[type=date], main input[type=email], main input[type=number], main select");
    for (var i = 0; i < champs.length; i++) if ((champs[i].value || "").trim()) return true;
    if (categories() || $("certifie").checked || signe) return true;
    for (var k in PH) if (PH[k]) return true;
    for (var r in R) if (!(r === "roulant" && R[r] === "oui")) return true;
    return false;
  }
  function quitterFermer() { $("quitter").hidden = true; }
  function quitterMontrer(texte, avecQuitter) {
    $("quitter-t").textContent = texte;
    $("quitter-oui").hidden = !avecQuitter;
    $("quitter-non").textContent = avecQuitter ? "Rester sur la fiche" : "D'accord";
    $("quitter").hidden = false;
    erreur(null);
    window.scrollTo(0, 0);
  }
  $("quitter-oui").addEventListener("click", function () { quitterFermer(); sortir(); });
  $("quitter-non").addEventListener("click", quitterFermer);
  $("retour").addEventListener("click", function () {
    var envoyee = !$("fini").hidden;
    if (!envoyee && COMPLEMENT && E === 5) { COMPLEMENT = false; PH = {}; aller(1); return; }
    if (!envoyee && E !== etapes()[0]) { var L = etapes(); aller(L[Math.max(0, L.indexOf(E) - 1)]); return; }
    var ailleurs = poste || history.length > 1;
    if (!ailleurs) {
      quitterMontrer(envoyee
        ? "Votre fiche est envoyée. Vous pouvez fermer cette page."
        : "Vous êtes au début de la fiche, il n'y a pas de page avant. Pour arrêter, fermez cette page" +
          (saisi() ? " : ce que vous avez saisi ne sera pas envoyé." : "."), false);
      return;
    }
    if (!envoyee && saisi()) {
      quitterMontrer("Quitter la fiche ? Ce que vous avez saisi sera perdu.", true);
      return;
    }
    sortir();
  });
  /* « VOUS NE L'AVEZ PAS ? » (20 décembre 2026). Au moment de continuer,
     chaque photo exigée qui manque est nommée ; « Non, je ne l'ai pas » laisse
     continuer, et le document part comme « pas encore fourni ». */
  function photosManquantes() {
    if (COMPLEMENT) return [];
    return photosDemandees().filter(function (p) { return p.o && !PH[p.k] && !MANQUE[p.k]; });
  }
  $("manque-non").addEventListener("click", function () {
    photosManquantes().forEach(function (p) { MANQUE[p.k] = true; });
    $("manque").hidden = true; dessinerPhotos(); garderBrouillon();
    var L = etapes(); aller(L[L.indexOf(E) + 1]);
  });
  $("manque-photo").addEventListener("click", function () {
    $("manque").hidden = true;
    var p = photosManquantes()[0], e = p && document.querySelector('[data-p="' + p.k + '"]');
    if (e) e.scrollIntoView({ block: "center" });
  });
  $("vers-complement").addEventListener("click", function () {
    COMPLEMENT = true; PH = {};
    $("bloc-code-c").hidden = !!code;
    if (!val("cNom") && val("nom")) $("cNom").value = val("nom");
    if (!val("cPrenom") && val("prenom")) $("cPrenom").value = val("prenom");
    if (!val("cNais") && val("nais")) $("cNais").value = val("nais");
    aller(5);
  });
  $("suivant").addEventListener("click", function () {
    if (E === 3 && photosManquantes().length) {
      var noms = photosManquantes().map(function (p) { return p.t.charAt(0).toLowerCase() + p.t.slice(1); });
      erreur(null);
      $("manque-t").textContent = "Il manque " + (noms.length > 1 ? "ces documents : " : "ce document : ") + noms.join(", ") +
        ". Vous ne " + (noms.length > 1 ? "les" : "l'") + "avez pas ?";
      $("manque").hidden = false;
      $("manque").scrollIntoView({ block: "center" });
      return;
    }
    var M = controle();
    if (M.length) { erreur(M); return; }
    /* L'écran du document ajouté porte le numéro 5 : c'est la dernière étape,
       la signature, qui envoie, pas le plus grand numéro. */
    if (E !== NB) { var L = etapes(); aller(L[L.indexOf(E) + 1]); return; }
    envoyer();
  });

  /* ─── l'envoi chiffré ─── */
  function titresManquants() {
    return photosDemandees().filter(function (p) { return p.o && !PH[p.k] && MANQUE[p.k]; }).map(function (p) { return p.t; });
  }
  function fiche() {
    if (COMPLEMENT) {
      var PC = {};
      tousLesDocuments().forEach(function (p) { if (PH[p.k]) PC[p.k] = { titre: p.t, image: PH[p.k] }; });
      return { v: 1, envoye: new Date().toISOString(), fait: iso(new Date()), photos: PC, signature: cv.toDataURL("image/png"),
        champs: { nom: val("cNom").toUpperCase(), prenom: val("cPrenom"), nais: val("cNais"), complement: "oui" } };
    }
    if (RESIGNE) {
      var cR = {}; Object.keys(RESIGNE.champs).forEach(function (k) { cR[k] = RESIGNE.champs[k]; });
      cR.nom = String(RESIGNE.nom || cR.nom || "").toUpperCase(); cR.prenom = RESIGNE.prenom || cR.prenom || "";
      cR.resignature = "oui";
      return { v: 1, envoye: new Date().toISOString(), fait: iso(new Date()), champs: cR, photos: {},
        signature: cv.toDataURL("image/png") };
    }
    var f = {
      nom: val("nom").toUpperCase(), prenom: val("prenom"), adresse: val("adresse"), tel: formeTel(val("tel")),
      nir: $("sansNir").checked ? "" : formeNir(val("nir")), sansNir: $("sansNir").checked ? "oui" : "",
      /* L'identité du registre et de l'embauche (27 novembre 2026). */
      rgpdLu: RGPD_LU,
      sexe: R.sexe || "", nais: val("nais"), naisLieu: val("naisLieu"), nat: val("nat"), courriel: val("courriel"),
      roulant: R.roulant, profil: profil(), ue: R.ue,
      titreType: R.ue === "non" ? val("titreType") : "",
      titreNum: R.ue === "non" ? val("titreNum") : "",
      titreFin: R.ue === "non" ? val("titreFin") : "",
      identiteFin: val("identiteFin"),
      permisOrigine: roulant() ? (R.permisOrigine || "") : "",
      /* Ce qui n'est plus demandé ne part pas (27 novembre 2026). */
      permisPays: permisEtr() ? val("permisPays") : "",
      arrivee: permisEtr() ? val("arrivee") : "",
      permisEchange: permisEtr() ? (R.permisEchange || "") : "",
      inter: roulant() && R.ue === "non" ? (R.inter || "") : "",
      visiteTravail: val("visiteTravail"),
      /* Les documents que le salarié n'a pas encore (20 décembre 2026). */
      manquants: titresManquants().join(" ; "),
    };
    if (MATERNITE) { f.materniteDebut = val("materniteDebut"); f.materniteFin = val("materniteFin"); }
    if (roulant()) {
      f.permisNum = val("permisNum").toUpperCase(); f.permisCat = categories(); f.permisFin = val("permisFin");
      f.points = val("points");
      f.suspendu = R.suspendu || "";
      if (R.suspendu === "oui") { f.retraitLe = val("retraitLe"); f.retraitFin = val("retraitFin"); f.retraitMotif = val("retraitMotif"); }
    }
    if (!roulant()) {
      /* rien du permis ni des cartes */
    } else if (profil() === "pl") {
      f.visitePermisFin = val("visitePermisFin"); f.fimo = val("fimo"); f.fco = val("fco"); f.carteQualif = val("carteQualif");
      f.code95 = R.code95 || ""; f.carteNum = val("carteNum"); f.carteCond = val("carteCond");
    } else {
      f.livret = R.livret || ""; f.aCarte = R.aCarte || "";
      f.carteNum = R.aCarte === "oui" ? val("carteNumLeger") : "";
      f.carteCond = R.aCarte === "oui" ? val("carteCondLeger") : "";
    }
    var P = {};
    photosDemandees().forEach(function (p) { if (PH[p.k]) P[p.k] = { titre: p.t, image: PH[p.k] }; });
    return { v: 1, envoye: new Date().toISOString(), fait: iso(new Date()), champs: f, photos: P,
      signature: cv.toDataURL("image/png") };
  }
  function envoyer() {
    var b = $("suivant"); b.disabled = true; b.textContent = "Envoi en cours...";
    var codeUtil = (code || (COMPLEMENT ? val("cCode") : val("code"))).toUpperCase();
    var S = window.crypto.subtle;
    fetch("/fiches/cle", { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("cle");
      return r.json();
    }).then(function (o) {
      return Promise.all([
        S.importKey("jwk", o.pub, { name: "ECDH", namedCurve: "P-256" }, false, []),
        S.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveKey"]),
      ]);
    }).then(function (k) {
      var pubT = k[0], eph = k[1];
      return S.deriveKey({ name: "ECDH", public: pubT }, eph.privateKey, { name: "AES-GCM", length: 256 }, false, ["encrypt"])
        .then(function (cle) {
          var iv = window.crypto.getRandomValues(new Uint8Array(12));
          var iv2 = window.crypto.getRandomValues(new Uint8Array(12));
          var F = fiche();
          var donnees = new TextEncoder().encode(JSON.stringify(F));
          var res = new TextEncoder().encode(JSON.stringify({ nom: F.champs.nom, prenom: F.champs.prenom, profil: F.champs.profil, envoye: F.envoye }));
          return Promise.all([S.exportKey("raw", eph.publicKey), S.encrypt({ name: "AES-GCM", iv: iv }, cle, donnees), iv,
            S.encrypt({ name: "AES-GCM", iv: iv2 }, cle, res), iv2]);
        });
    }).then(function (r) {
      var e = new Uint8Array(r[0]), c = new Uint8Array(r[1]), iv = r[2];
      var out = new Uint8Array(e.length + 12 + c.length);
      out.set(e); out.set(iv, e.length); out.set(c, e.length + 12);
      /* Le résumé : clé éphémère, vecteur, chiffré, en base64. */
      var c2 = new Uint8Array(r[3]), res = new Uint8Array(e.length + 12 + c2.length);
      res.set(e); res.set(r[4], e.length); res.set(c2, e.length + 12);
      var b64 = ""; for (var i = 0; i < res.length; i++) b64 += String.fromCharCode(res[i]);
      return fetch("/fiches/depot", { method: "POST", body: out,
        headers: { "x-fiche-code": codeUtil, "x-fiche-resume": window.btoa(b64), "content-type": "application/octet-stream" } });
    }).then(function (r) {
      if (r.status === 403) throw new Error("code");
      if (!r.ok) throw new Error("depot");
      Array.prototype.forEach.call(document.querySelectorAll("section[data-e]"), function (s) { s.hidden = true; });
      $("fini").hidden = false; $("pied").hidden = true;
      var reste = COMPLEMENT ? [] : titresManquants();
      if (COMPLEMENT) $("fini-t").textContent = "Votre document a été transmis à T.E.C. Vous pouvez fermer cette page.";
      if (reste.length) {
        var fm = $("fini-manque");
        fm.innerHTML = '<p class="q" style="margin:0">Il manque encore : ' + reste.map(function (t) { return (t.charAt(0).toLowerCase() + t.slice(1)).replace(/&/g, "&amp;").replace(/</g, "&lt;"); }).join(", ") +
          ". Dès que vous l'avez, rouvrez ce même lien et touchez « J'ajoute un document qui manquait ».</p>";
        fm.hidden = false;
      }
      $("etape").textContent = "Envoyée"; $("avance").style.width = "100%";
      envoyee = true; oterBrouillon();
      erreur(null); window.scrollTo(0, 0);
    }).catch(function (e) {
      b.disabled = false; b.textContent = "Envoyer ma fiche";
      var m = e && e.message;
      erreur(m === "code" ? "Le code est refusé. Demandez le bon code à T.E.C."
        : (m === "cle" ? "Le lien n'est pas encore activé par T.E.C. Réessayez plus tard."
          : "L'envoi n'est pas parti, la connexion a coupé. Réessayez."));
    });
  }

  /* Par défaut, personnel roulant : demande du 26 novembre 2026. */
  (function () {
    var b = document.querySelector('[data-choix="roulant"] [data-v="oui"]');
    if (b) b.click();
  })();
  /* LE LIEN PRÉ-REMPLI (8 décembre 2026). Demande : envoyer à un salarié
     dont la fiche a été perdue un lien qui porte déjà ce que T.E.C sait de
     lui ; il n'ajoute que ce qui manque, ses photos et sa signature. Les
     réponses viennent après le # du lien : elles ne partent jamais vers le
     serveur avec la page. Le salarié peut tout corriger avant d'envoyer. */
  (function () {
    var CASES = ["nais", "naisLieu", "adresse", "tel", "nir", "nat", "courriel", "visiteTravail"];
    var CHOIX = ["roulant", "sexe", "ue"];
    try {
      location.hash.replace(/^#/, "").split("&").forEach(function (x) {
        var i = x.indexOf("="); if (i < 0) return;
        var k = x.slice(0, i), v = decodeURIComponent(x.slice(i + 1).replace(/\+/g, " "));
        if (!v) return;
        if (CASES.indexOf(k) >= 0 && $(k)) $(k).value = v;
        if (CHOIX.indexOf(k) >= 0) {
          var b = document.querySelector('[data-choix="' + k + '"] [data-v="' + v.replace(/"/g, "") + '"]');
          if (b) b.click();
        }
      });
    } catch (e) {}
  })();
  /* LA FICHE NE REPART PLUS À ZÉRO (15 décembre 2026).

     Retour des salariés de T.E.C : « on la remplit, et à la fin ça remet à
     zéro ». Sur un téléphone, prendre les photos ouvre l'appareil photo ; le
     système, à court de mémoire, ferme alors souvent la page restée derrière,
     et la rouvre vide au retour, sur la première étape. Tout ce qui est saisi
     se garde donc dans le téléphone au fil de la saisie (réponses, photos,
     signature, étape), dans la base du navigateur, et revient à la
     réouverture du même lien. Le brouillon s'efface dès que la fiche est
     envoyée, et ne se reprend plus après sept jours. Il ne part jamais vers
     le serveur. */
  var envoyee = false, pret = false, minuterie = null;
  var CLE_B = "b|" + String(location.hash || "").slice(0, 400);
  function base() {
    return new Promise(function (ok, ko) {
      try {
        var r = window.indexedDB.open("fiche-salarie", 1);
        r.onupgradeneeded = function () { r.result.createObjectStore("b"); };
        r.onsuccess = function () { ok(r.result); };
        r.onerror = function () { ko(r.error); };
      } catch (e) { ko(e); }
    });
  }
  function etatSaisi() {
    var champs = {}, coches = {};
    Array.prototype.forEach.call(document.querySelectorAll("main input[id], main select[id], main textarea[id]"), function (e) {
      if (e.type === "file") return;
      if (e.type === "checkbox" || e.type === "radio") coches[e.id] = e.checked;
      else champs[e.id] = e.value;
    });
    var cats = Array.prototype.filter.call($("cats").querySelectorAll("input"), function (i) { return i.checked; }).map(function (i) { return i.value; });
    var sig = "";
    try { if (signe) sig = cv.toDataURL("image/png"); } catch (e) { sig = ""; }
    return { v: 1, le: Date.now(), E: E, R: R, champs: champs, coches: coches, cats: cats, rgpd: RGPD_LU, PH: PH, sig: sig,
      manque: MANQUE, complement: COMPLEMENT };
  }
  function ecrire(o) {
    return base().then(function (db) {
      return new Promise(function (ok) {
        try {
          var t = db.transaction("b", "readwrite");
          if (o) t.objectStore("b").put(o, CLE_B); else t.objectStore("b").delete(CLE_B);
          t.oncomplete = function () { ok(); }; t.onerror = function () { ok(); }; t.onabort = function () { ok(); };
        } catch (e) { ok(); }
      });
    }).catch(function () {});
  }
  function garderBrouillon(tout_de_suite) {
    if (!pret || envoyee) return;
    window.clearTimeout(minuterie);
    if (tout_de_suite) { ecrire(etatSaisi()); return; }
    minuterie = window.setTimeout(function () { if (!envoyee) ecrire(etatSaisi()); }, 300);
  }
  function oterBrouillon() { window.clearTimeout(minuterie); ecrire(null); }
  ["input", "change"].forEach(function (t) { document.addEventListener(t, function () { garderBrouillon(); }, true); });
  document.addEventListener("click", function (ev) {
    if (ev.target && ev.target.closest && ev.target.closest("[data-choix] button")) garderBrouillon();
  }, true);
  /* Au moment où l'appareil photo s'ouvre, la page passe derrière : on
     enregistre aussitôt. */
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") garderBrouillon(true); });
  window.addEventListener("pagehide", function () { garderBrouillon(true); });

  function reprendre(o) {
    Object.keys(o.R || {}).forEach(function (k) {
      var b = document.querySelector('[data-choix="' + k + '"] [data-v="' + String(o.R[k]).replace(/"/g, "") + '"]');
      if (b) b.click();
    });
    Object.keys(o.champs || {}).forEach(function (id) { var e = $(id); if (e && o.champs[id] != null) e.value = o.champs[id]; });
    Object.keys(o.coches || {}).forEach(function (id) {
      var e = $(id); if (!e || e.checked === !!o.coches[id]) return;
      e.checked = !!o.coches[id];
      if (id !== "rgpdLu") e.dispatchEvent(new Event("change"));
    });
    if (o.coches && o.coches.rgpdLu) { $("rgpdLu").checked = false; $("rgpdLu").click(); }
    if (o.rgpd) RGPD_LU = o.rgpd;
    Array.prototype.forEach.call($("cats").querySelectorAll("input"), function (i) {
      i.checked = (o.cats || []).indexOf(i.value) >= 0; i.parentNode.classList.toggle("on", i.checked);
    });
    Object.keys(PASSE).forEach(function (id) { try { signalerPasse(id); } catch (e) {} });
    PH = o.PH || {};
    MANQUE = o.manque || {};
    COMPLEMENT = !!o.complement;
    if (COMPLEMENT) $("bloc-code-c").hidden = !!code;
    var L = etapes(), n = L.indexOf(o.E) >= 0 ? o.E : L[0];
    aller(n);
    if (o.sig) {
      window.setTimeout(function () {
        if (E !== 4) return;
        var im = new Image();
        im.onload = function () {
          prepSig();
          var r = cv.getBoundingClientRect();
          if (ctx && r.width) { ctx.drawImage(im, 0, 0, r.width, r.height); signe = true; }
        };
        im.src = o.sig;
      }, 80);
    }
    var mot = document.createElement("p");
    mot.className = "reprise"; mot.setAttribute("role", "status");
    mot.textContent = "Votre fiche a été reprise là où vous l'aviez laissée. Vérifiez, puis continuez.";
    mot.style.cssText = "margin:0 0 12px;padding:10px 12px;border-radius:10px;background:#e8f1fd;color:#1b4f9c;font:600 15px/1.4 system-ui";
    var err = $("err"); if (err && err.parentNode) err.parentNode.insertBefore(mot, err);
    window.setTimeout(function () { if (mot.parentNode) mot.parentNode.removeChild(mot); }, 12000);
  }
  function montrerResigne() {
    var LIBR = [["nom", "Nom"], ["prenom", "Prénoms"], ["nais", "Date de naissance"], ["naisLieu", "Lieu de naissance"],
      ["nat", "Nationalité"], ["adresse", "Adresse"], ["tel", "Téléphone"], ["courriel", "Adresse e-mail"],
      ["nir", "Numéro de sécurité sociale"], ["visiteTravail", "Dernière visite au médecin du travail"],
      ["permisNum", "Numéro du permis"], ["permisCat", "Catégories du permis"], ["permisFin", "Fin de validité du permis"],
      ["points", "Points"], ["visitePermisFin", "Fin de la visite médicale du permis"], ["fimo", "FIMO"], ["fco", "FCO"],
      ["carteQualif", "Fin de la carte de qualification"], ["carteNum", "Numéro de la carte conducteur"],
      ["carteCond", "Fin de la carte conducteur"], ["titreType", "Titre de séjour"], ["titreNum", "Numéro du titre"],
      ["titreFin", "Fin du titre"], ["identiteFin", "Fin de la pièce d'identité"]];
    var cr = RESIGNE.champs, vals = { nom: RESIGNE.nom, prenom: RESIGNE.prenom };
    var dateFr = function (v) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || "")); return m ? m[3] + "/" + m[2] + "/" + m[1] : String(v || ""); };
    var lignesR = LIBR.map(function (l) {
      var v = vals[l[0]] != null ? vals[l[0]] : cr[l[0]];
      if (v == null || String(v).trim() === "") return "";
      return "<tr><th>" + l[1].replace(/&/g, "&amp;").replace(/</g, "&lt;") + "</th><td>" + dateFr(v).replace(/&/g, "&amp;").replace(/</g, "&lt;") + "</td></tr>";
    }).join("");
    var sec4 = document.querySelector('section[data-e="4"]');
    if (sec4) {
      sec4.querySelector("h1").textContent = "Votre nouvelle signature";
      sec4.querySelector(".chapo").textContent = "Votre fiche est déjà remplie, rien n'est à retaper. Vérifiez vos réponses ci-dessous, cochez la case, puis signez avec votre vraie signature.";
      var rec = document.createElement("div");
      rec.className = "bloc";
      rec.innerHTML = '<table style="width:100%;border-collapse:collapse;font:15px/1.35 system-ui">' + lignesR + "</table>" +
        '<p class="chapo" style="margin:10px 0 0">Une réponse est fausse ? Signalez-le à T.E.C, qui vous enverra la fiche à corriger.</p>';
      Array.prototype.forEach.call(rec.querySelectorAll("th,td"), function (c) {
        c.style.cssText = "text-align:left;vertical-align:top;padding:7px 6px;border-bottom:1px solid #e3e6ea;" + (c.tagName === "TH" ? "color:#5f6874;font-weight:400;width:45%" : "font-weight:600;overflow-wrap:anywhere");
      });
      sec4.insertBefore(rec, sec4.querySelector(".bloc"));
    }
    var rg = $("rgpdLu"); if (rg && !rg.checked) { rg.checked = true; RGPD_LU = cr.rgpdLu || new Date().toISOString(); }
  }
  /* Le lien ne s'ouvre pas : on le dit, et rien ne se remplit. */
  function lienMort(texte) {
    var sec4 = document.querySelector('section[data-e="4"]');
    if (sec4) {
      sec4.querySelector("h1").textContent = "Ce lien ne s'ouvre pas";
      sec4.querySelector(".chapo").textContent = texte;
      var bl = sec4.querySelector(".bloc"); if (bl) bl.hidden = true;
    }
    $("pied").hidden = true;
    $("etape").textContent = "Lien à renvoyer";
  }
  var resigneAttente = null;
  if (RESIGNE) montrerResigne();
  else if (RESIGNE_ABIME) lienMort("Le lien est incomplet : il a sans doute été coupé en route. Demandez à T.E.C de vous le renvoyer.");
  else if (RESIGNE_COURT) {
    var sec4a = document.querySelector('section[data-e="4"]');
    if (sec4a) { sec4a.querySelector("h1").textContent = "Votre fiche s'ouvre..."; sec4a.querySelector(".chapo").textContent = "Un instant."; }
    var bl4 = sec4a && sec4a.querySelector(".bloc"); if (bl4) bl4.hidden = true;
    $("pied").hidden = true;
    resigneAttente = fetch("/fiches/resigne/" + RESIGNE_COURT.id, { cache: "no-store" }).then(function (r) {
      if (r.status === 404) throw new Error("absent");
      if (!r.ok) throw new Error("reseau");
      return r.arrayBuffer();
    }).then(function (b) {
      var t = new Uint8Array(b);
      return window.crypto.subtle.importKey("raw", octetsB64(RESIGNE_COURT.cle), { name: "AES-GCM" }, false, ["decrypt"]).then(function (k) {
        return window.crypto.subtle.decrypt({ name: "AES-GCM", iv: t.slice(0, 12) }, k, t.slice(12));
      });
    }).then(function (clair) {
      RESIGNE = valide(JSON.parse(new TextDecoder().decode(new Uint8Array(clair))));
      if (!RESIGNE) throw new Error("illisible");
      if (bl4) bl4.hidden = false;
      $("pied").hidden = false;
      montrerResigne();
      aller(4);
    }).catch(function (e) {
      var m = e && e.message;
      lienMort(m === "reseau" ? "La connexion a coupé. Vérifiez votre réseau, puis rouvrez le lien."
        : (m === "absent" ? "Ce lien n'est plus valable. Demandez à T.E.C de vous en renvoyer un."
          : "Le lien est incomplet : il a sans doute été coupé en route. Demandez à T.E.C de vous le renvoyer."));
    });
  }
  aller((RESIGNE || RESIGNE_COURT || RESIGNE_ABIME) ? 4 : 1);
  if (RESIGNE_COURT && !RESIGNE) { $("pied").hidden = true; }
  base().then(function (db) {
    return new Promise(function (ok) {
      try {
        var r = db.transaction("b", "readonly").objectStore("b").get(CLE_B);
        r.onsuccess = function () { ok(r.result || null); }; r.onerror = function () { ok(null); };
      } catch (e) { ok(null); }
    });
  }).catch(function () { return null; }).then(function (o) {
    /* Le lien court se lit d'abord ; un lien qui ne s'ouvre pas ne reprend rien. */
    return Promise.resolve(resigneAttente).catch(function () {}).then(function () { return o; });
  }).then(function (o) {
    if (RESIGNE_ABIME || ((RESIGNE_COURT) && !RESIGNE)) { pret = true; return; }
    if (o && o.v === 1 && Date.now() - (o.le || 0) < 7 * 86400000 && !envoyee) {
      try { reprendre(o); } catch (e) {}
    }
    pret = true;
  });
})();
