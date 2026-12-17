/* L'EMPLOYEUR SUR LA FICHE DES SALARIÉS (version multi-clients,
   17 décembre 2026).

   La fiche est la même pour toutes les entreprises ; le lien porte
   l'entreprise (« ?e= »). Cette page lit ce que l'employeur a publié (nom,
   adresse, représentant, contact) et le pose à sa place dans l'information
   sur les données personnelles. Le nom remplace aussi, dans tout le texte de
   la page, celui de l'entreprise pour laquelle la fiche avait été écrite.
   Sans réponse du serveur, la page dit « votre employeur ». */
(function (window, document) {
  "use strict";
  var ANCIEN = /T\.E\.C/g;
  var NOM = "votre employeur";
  function remplacerDans(n) {
    if (n.nodeType === 3) { if (ANCIEN.test(n.nodeValue)) n.nodeValue = n.nodeValue.replace(ANCIEN, NOM); ANCIEN.lastIndex = 0; return; }
    if (n.nodeType !== 1 || /^(SCRIPT|STYLE|TEXTAREA)$/.test(n.nodeName)) return;
    ["placeholder", "title", "aria-label"].forEach(function (a) {
      var v = n.getAttribute && n.getAttribute(a);
      if (v && ANCIEN.test(v)) n.setAttribute(a, v.replace(ANCIEN, NOM));
      ANCIEN.lastIndex = 0;
    });
    for (var c = n.firstChild; c; c = c.nextSibling) remplacerDans(c);
  }
  function poser(E) {
    NOM = (E && E.nom) || "votre employeur";
    var champs = {
      identite: E ? [E.nom, E.adresse].filter(Boolean).join(", ") : "votre employeur",
      representant: E && E.representant ? ", représentée par " + E.representant : "",
      contact: (E && E.contact) || "votre employeur, par écrit",
    };
    Array.prototype.forEach.call(document.querySelectorAll("[data-employeur]"), function (s) {
      s.textContent = champs[s.getAttribute("data-employeur")] || "";
    });
    remplacerDans(document.body);
    document.title = document.title.replace(ANCIEN, NOM);
  }
  /* Les messages que la page écrit ensuite passent aussi par là. */
  new MutationObserver(function (L) {
    L.forEach(function (m) {
      if (m.type === "characterData") remplacerDans(m.target);
      Array.prototype.forEach.call(m.addedNodes || [], remplacerDans);
    });
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  var e = /[?&]e=([0-9a-f-]{36})/.exec(window.location.search);
  poser(null);
  if (!e) return;
  window.fetch("/fiches/employeur?e=" + e[1], { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; })
    .then(poser, function () {});
})(window, document);
