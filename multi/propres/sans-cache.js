/* PAS DE CACHE HORS LIGNE SUR CE SITE, MAIS UN WORKER QUAND MÊME.

   L'histoire. L'hébergeur renvoie « mes-documents.html » vers
   « mes-documents », par une redirection 307. L'ancien service worker avait
   mis « mes-documents.html » en cache et rendait cette redirection telle
   quelle à une navigation : le navigateur refusait, et la page s'ouvrait sur
   ERR_FAILED. Mesuré le 23 septembre 2026, chez le premier client. Le worker a
   donc été retiré, et ce fichier défaisait celui qui traînait encore sur un
   appareil.

   Ce qui change le 25 septembre 2026. Sans aucun service worker, le navigateur
   ne propose plus d'installer l'application : le bouton demandé ce jour-là
   n'aurait rien eu à déclencher. On remet donc un worker, mais minimal :
   sw-min.js n'intercepte rien et ne garde rien. Ce fichier fait le ménage,
   puis l'enregistre.

   Ce qu'on perd toujours : la consultation hors réseau.                     */

/* UN TOUCHER SE VOIT TOUT DE SUITE (10 décembre 2026).

   Sur un téléphone au réseau lent, l'écran restait figé le temps que la page
   suivante arrive, et l'on croyait le bouton mort. Dès qu'un lien vers une
   autre page est touché, une fine barre bleue parcourt le haut de l'écran
   jusqu'à ce que la page suivante s'affiche. Elle disparaît d'elle-même au
   bout de quinze secondes, ou au retour sur cette page. */
(function (window, document) {
  "use strict";
  var barre = null, fin = null;
  function poser() {
    if (!document.body) return;
    if (!barre) {
      var st = document.createElement("style");
      st.textContent = "#ouverture-page{position:fixed;left:0;top:0;height:3px;width:0;z-index:2147483647;" +
        "background:#1f6feb;box-shadow:0 0 6px rgba(31,111,235,.6);transition:width 8s cubic-bezier(.1,.7,.3,1);pointer-events:none}" +
        "#ouverture-page.va{width:92%}";
      document.head.appendChild(st);
      barre = document.createElement("div");
      barre.id = "ouverture-page";
      document.body.appendChild(barre);
    }
    barre.className = "";
    void barre.offsetWidth;
    barre.className = "va";
    window.clearTimeout(fin);
    fin = window.setTimeout(oter, 15000);
  }
  function oter() { if (barre) barre.className = ""; }
  window.addEventListener("click", function (ev) {
    if (ev.defaultPrevented || ev.button > 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
    var a = ev.target && ev.target.closest ? ev.target.closest("a[href]") : null;
    if (!a || a.hasAttribute("download") || (a.target && a.target !== "_self")) return;
    var h = a.getAttribute("href") || "";
    if (!h || h.charAt(0) === "#" || /^(javascript|mailto|tel|sms|blob|data):/i.test(h)) return;
    var u;
    try { u = new URL(a.href, location.href); } catch (e) { return; }
    if (u.origin !== location.origin) return;
    if (u.pathname === location.pathname && u.search === location.search) return;
    poser();
  });
  window.addEventListener("pageshow", oter);
  /* Pour les boutons qui changent de page par le script (une carte de
     procédure, « Écrire la lettre ») : ils appellent Ouverture.montrer()
     juste avant. Ajouté après la relecture du 10 décembre 2026. */
  window.Ouverture = { montrer: poser };
})(window, document);

(function (window) {
  "use strict";
  if (!window.navigator || !navigator.serviceWorker) return;

  var MINIMAL = "sw-min.js";

  /* Les pages du dépôt demandent encore « sw.js », celui qui mettait en cache.
     On intercepte l'enregistrement : quel que soit le fichier demandé, c'est
     le worker minimal qui est posé. */
  var vrai = navigator.serviceWorker.register.bind(navigator.serviceWorker);
  try {
    navigator.serviceWorker.register = function (script, options) {
      var s = String(script || "");
      if (s.indexOf(MINIMAL) >= 0) return vrai(script, options);
      return vrai(MINIMAL, options);
    };
  } catch (e) {}

  function ancien(r) {
    var s = (r.active && r.active.scriptURL) || (r.installing && r.installing.scriptURL) ||
      (r.waiting && r.waiting.scriptURL) || "";
    return s.indexOf(MINIMAL) < 0;
  }

  navigator.serviceWorker.getRegistrations().then(function (L) {
    var vieux = (L || []).filter(ancien);
    var fini = vieux.length
      ? Promise.all(vieux.map(function (r) { return r.unregister(); })).then(function () {
          if (!window.caches || !caches.keys) return null;
          return caches.keys().then(function (noms) {
            return Promise.all(noms.map(function (n) { return caches.delete(n); }));
          });
        })
      : Promise.resolve();

    return fini.then(function () {
      return vrai(MINIMAL).catch(function () { return null; });
    });
  }).catch(function () {});
})(window);

/* LE LOGO DE T.E.C POUR LES COURRIERS (10 décembre 2026).

   Demande de ce jour : « le logo de T.E.C sur tous les courriers de la société
   qui partent de l'application ». Le générateur Word (audit-export.js) le pose
   en tête des courriers quand il est chargé ici. On le lit dès l'ouverture de
   la page : un courrier s'écrit toujours après. Le logo vient de l'image envoyée
   par l'utilisatrice ce jour-là, détourée sur fond blanc. */
(function (window) {
  "use strict";
  if (!window.fetch || !window.Uint8Array) return;
  var URL_LOGO = "icons-tec/logo-courrier.png";
  window.fetch(URL_LOGO, { cache: "no-cache" }).then(function (r) {
    if (!r.ok) throw new Error("logo");
    return r.arrayBuffer();
  }).then(function (b) {
    var o = new Uint8Array(b);
    /* Largeur et hauteur : dans l'en-tête IHDR du PNG, octets 16 à 23. */
    var v = new DataView(b), l = v.getUint32(16), h = v.getUint32(20);
    if (o[1] !== 0x50 || !l || !h) return;
    window.LOGO_COURRIER = { octets: o, l: l, h: h, url: URL_LOGO };
    /* Les feuilles déjà à l'écran reçoivent le logo (audit-export.js). */
    try { window.dispatchEvent(new Event("logo-courrier")); } catch (e) {}
  }).catch(function () {});
})(window);
