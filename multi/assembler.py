#!/usr/bin/env python3
"""RASSEMBLER LE SITE MULTI-CLIENTS.

Lancé par Cloudflare à chaque construction (« python3 assembler.py »), ou à la
main pour essayer. Il fabrique le dossier « site » :

1. une copie des pages de l'application, prises à la racine de ce dépôt
   (Tec-direction, source unique depuis le 17 décembre 2026), sans rien y
   écrire, et sans aucun fichier propre au site de T.E.C : ni son dossier
   chiffré, ni sa porte, ni ses fiches, ni sa marque ;
2. les fichiers propres à la version multi-clients (dossier « propres ») :
   la porte (entrer.html), l'administration (admin.html), les accès de
   l'équipe (acces.html), les comptes (compte.js), et le partage, le verrou
   et sans-cache.js ;
3. sur chaque page, les lignes qui appellent le verrou, sans-cache.js et le
   partage ; celles qui n'appartiennent qu'à T.E.C (fiche-tec.js,
   journal-page.js) sont retirées ;
4. la marque de l'application à la place de celle de T.E.C (titres, en-têtes,
   icônes, manifestes), d'après marque-application.json, relevé une fois dans
   l'application d'origine (version 13.118) ;
5. quelques retouches, écrites ci-dessous, faites dans la copie seulement ;
6. un suffixe de version (?v=empreinte) sur chaque script et feuille de style.

Rien n'est jamais écrit hors du dossier « site ».
"""

import hashlib
import json
import pathlib
import re
import shutil
import sys

ici = pathlib.Path(__file__).resolve().parent
source = ici.parent.resolve()
propres = ici / "propres"
site = ici / "site"

JAMAIS = {"sw.js"}

# CE QUI N'APPARTIENT QU'AU SITE DE T.E.C, et ne part jamais dans le site
# multi-clients. Le dossier chiffré porte les données réelles des salariés de
# T.E.C : il ne doit se retrouver chez aucun autre client, même chiffré. Toute
# entrée de la racine qui n'est ni ici ni une page connue de l'application
# arrête l'assemblage (voir « copier ») : un fichier propre à T.E.C ajouté plus
# tard ne partira pas en silence chez les autres clients.
PROPRES_TEC = {
    ".git", ".gitignore", ".assetsignore", ".wrangler", "node_modules", "multi",
    "README.md", "CLAUDE.md", "preparer.py", "worker.js", "wrangler.toml",
    "netlify.toml", "dossier-tec.js", "dossier-parc.js", "entrer.html",
    "entrer.js", "verrou.js", "sans-cache.js", "sw-min.js", "synchro.js",
    "fiche-tec.js", "journal-page.js", "generer-acces-parc.html",
    "favicon.ico", "icons-tec",
}
# LES FICHES DES SALARIÉS ET DU GÉRANT (17 décembre 2026). Écrites pour
# T.E.C, elles servent ici à toutes les entreprises : l'identité de T.E.C en
# est retirée dans la copie, et fiche-employeur.js pose celle de l'employeur
# du lien. Pages publiques : ni verrou, ni partage.
FICHES = {"fiche-chauffeur.html", "fiche-gerant.html"}
IDENTITE_TEC = ["Argenteuil", "EL SAFADI", "tec.contact", "33603671315", "6 03 67 13 15", "avenue du Château"]
CONTACT_TEC = ('<a href="mailto:tec.contact@yahoo.fr">tec.contact@yahoo.fr</a>, '
               '<a href="tel:+33603671315">+33 6 03 67 13 15</a>')
RETOUCHES_FICHES = [
    ('SARL T.E.C, 23 avenue du Château, 95100 Argenteuil, votre employeur, représentée par son gérant, Monsieur Chadi EL SAFADI. Contact : ' + CONTACT_TEC + '.',
     '<span data-employeur="identite"></span>, votre employeur<span data-employeur="representant"></span>. Contact : <span data-employeur="contact"></span>.'),
    ('SARL T.E.C, 23 avenue du Château, 95100 Argenteuil. Contact : ' + CONTACT_TEC + '.',
     '<span data-employeur="identite"></span>. Contact : <span data-employeur="contact"></span>.'),
    ('par e-mail à ' + CONTACT_TEC.replace(', ', ', au ', 1) + ' ou par courrier à la SARL T.E.C, 23 avenue du Château, 95100 Argenteuil',
     'auprès de <span data-employeur="contact"></span>, ou par courrier à <span data-employeur="identite"></span>'),
    # La fiche du gérant était pré-remplie pour le gérant de T.E.C : rien ne
    # se pré-remplit ici.
    ('Monsieur EL SAFADI, vérifiez vos informations', 'Vérifiez vos informations'),
    (' value="EL SAFADI"', ''), (' value="Chadi"', ''), (' value="française"', ''),
    (' value="+33 6 03 67 13 15"', ''), (' value="tec.contact@yahoo.fr"', ''),
    ('de la SARL T.E.C', 'de T.E.C'),
    # Les données de cette version restent dans l'Union européenne.
    ('ne la garde que sous une forme illisible', 'la garde dans l\'Union européenne, sous une forme illisible'),
]
RETOUCHES_JS_FICHES = [
    ("fiche-chauffeur.js", 'fetch("/fiches/cle", { cache: "no-store" })', 'fetch("/fiches/cle" + location.search, { cache: "no-store" })'),
    ("fiche-chauffeur.js", 'fetch("/fiches/depot", {', 'fetch("/fiches/depot" + location.search, {'),
    ("fiche-chauffeur.js", 'fetch("/fiches/resigne/" + RESIGNE_COURT.id, {', 'fetch("/fiches/resigne/" + RESIGNE_COURT.id + location.search, {'),
    ("fiche-gerant.js", 'fetch("/fiches/cle", { cache: "no-store" })', 'fetch("/fiches/cle" + location.search, { cache: "no-store" })'),
    ("fiche-gerant.js", 'fetch("/fiches/depot", {', 'fetch("/fiches/depot" + location.search, {'),
    # Les liens envoyés aux salariés portent l'entreprise.
    ("fiches-recues.js", 'return location.origin + "/fiche-chauffeur.html#c=" + c;',
     'return location.origin + "/fiche-chauffeur.html?e=" + encodeURIComponent(ls.getItem("multi-entreprise") || "") + "#c=" + c;'),
    ("fiches-recues.js", 'function lienGerant() { return location.origin + "/fiche-gerant.html#c=" + (ls.getItem(CLE_CODE) || ""); }',
     'function lienGerant() { return location.origin + "/fiche-gerant.html?e=" + encodeURIComponent(ls.getItem("multi-entreprise") || "") + "#c=" + (ls.getItem(CLE_CODE) || ""); }'),
    ("flotte.js", 'return location.origin + "/fiche-chauffeur.html#c=" + code + "&rs=" + id + "." + b64url(cle);',
     'return location.origin + "/fiche-chauffeur.html?e=" + encodeURIComponent(window.localStorage.getItem("multi-entreprise") || "") + "#c=" + code + "&rs=" + id + "." + b64url(cle);'),
    # Le nom de repli de celui qui valide : celui des personnes de T.E.C.
    ("flotte.js", 'var QUI_VALIDE = { tec: "Chadi (gérant)", lea: "MCH", parc: "le chef de parc" };',
     'var QUI_VALIDE = { tec: "le gérant", lea: "le cabinet", parc: "le chef de parc" };'),
    # La clé publique du lien, relue avec le jeton : sans lui, le serveur ne
    # sait pas de quelle entreprise il s'agit.
    ("fiches-recues.js", '      fetch("/fiches/cle", { cache: "no-store" }).then(function (r) {\n        if (r.ok && hote)',
     '      appel("GET", "cle").then(function (r) {\n        if (r.ok && hote)'),
]
# Les lignes que preparer.py pose sur les pages de T.E.C et qui n'ont rien à
# faire ici.
LIGNES_TEC = [re.compile(r'\n<script src="' + re.escape(n) + r'(?:\?v=[0-9a-f]+)?"></script>')
              for n in ("fiche-tec.js", "journal-page.js")]
MARQUE = json.loads((ici / "marque-application.json").read_text(encoding="utf-8"))
SANS_VERROU = {"entrer.html", "admin.html", "fiche-chauffeur.html", "fiche-gerant.html"}
LIGNES = [
    ('<script src="verrou.js"></script>', SANS_VERROU),
    ('<script src="sans-cache.js"></script>', set()),
    # Posé en dernier, il se retrouve en tête : il voit passer toutes les
    # écritures de la page.
    ('<script src="synchro.js"></script>', SANS_VERROU),
]

# LES RETOUCHES, dans la copie seulement. Chacune doit trouver son texte une
# fois exactement, sinon l'assemblage s'arrête : une retouche qui ne
# s'applique plus en silence serait une erreur invisible.
RETOUCHES = [
    # L'accueil : le pied parle de T.E.C et de son cabinet ; ici, de
    # l'équipe de l'entreprise. Et l'accès au compte et à l'équipe
    # (17 décembre 2026).
    ("index.html",
     '  <footer>Ce que vous saisissez et les documents déposés sont chiffrés sur cet\n'
     '    appareil avant d\'être partagés entre T.E.C, le cabinet et, pour le parc, le\n'
     '    chef de parc : le serveur ne peut\n'
     '    pas les lire. Une question posée à l\'assistant, elle, part vers son\n'
     '    fournisseur pour y être traitée.<br>',
     '  <p class="pied-portes"><a href="mon-compte.html">Mon compte</a> · <a href="acces.html">Accès de l\'équipe</a></p>\n'
     '  <footer>Ce que vous saisissez et les documents déposés sont chiffrés sur cet\n'
     '    appareil avant d\'être partagés avec votre équipe : le serveur ne peut pas les\n'
     '    lire. Une question posée à l\'assistant, elle, part vers son fournisseur pour y\n'
     '    être traitée.<br>'),
    # Le nom de celui qui valide une fiche : celui de la personne connectée.
    ("flotte.js",
     'var qv = ""; try { qv = window.localStorage.getItem("journal-qui") || ""; } catch (e) {}\n'
     '      fv.validee = { id: fv.recue.id, le: iso(new Date()), par: QUI_VALIDE[qv] || quiControle() };',
     'var qv = ""; try { qv = window.localStorage.getItem("journal-qui") || ""; } catch (e) {}\n'
     '      var nomSeance = ""; try { nomSeance = window.sessionStorage.getItem("seance-nom") || ""; } catch (e) {}\n'
     '      fv.validee = { id: fv.recue.id, le: iso(new Date()), par: nomSeance || QUI_VALIDE[qv] || quiControle() };\n'
     '      try { if (window.JournalEquipe) window.JournalEquipe("validation", fv.recue.id); } catch (e) {}'),
]


def copier():
    if site.exists():
        shutil.rmtree(site)
    site.mkdir()
    n = 0
    connus = set(MARQUE["pages"]) | set(MARQUE["manifestes"])
    for f in sorted(source.iterdir()):
        if f.name in JAMAIS or f.name in PROPRES_TEC:
            continue
        if f.suffix == ".html" and f.name not in connus and f.name not in FICHES:
            print("PAGE INCONNUE :", f.name, "- à ranger dans PROPRES_TEC ou dans marque-application.json")
            sys.exit(1)
        if f.is_dir():
            shutil.copytree(f, site / f.name)
        else:
            shutil.copy2(f, site / f.name)
            n += 1
    for f in sorted(propres.iterdir()):
        shutil.copy2(f, site / f.name)
    shutil.copy2(propres / "sw-min.js", site / "sw.js")
    print("copiés :", n, "fichiers de l'application,", len(list(propres.iterdir())), "fichiers propres")


def demarquer():
    """Retire ce qui est propre à T.E.C des pages copiées, et remet la marque
    de l'application. Chaque remplacement doit trouver exactement ce qu'il
    attend, sinon l'assemblage s'arrête."""
    icone = re.compile(r'(<link [^>]*rel="(?:apple-touch-)?icon"[^>]*href=")([^"]+)(")')
    n = 0
    for f in sorted(site.glob("*.html")):
        if f.name not in MARQUE["pages"]:
            continue
        m = MARQUE["pages"][f.name]
        t = f.read_text(encoding="utf-8")
        for motif in LIGNES_TEC:
            t = motif.sub("", t)
        for cle, motif in (("titres", re.compile(r"<title>.*?</title>", re.S)),
                           ("marques", re.compile(r'<p class="marque">.*?</p>', re.S))):
            trouves = motif.findall(t)
            if len(trouves) != len(m[cle]):
                print("MARQUE IMPOSSIBLE dans", f.name, ":", cle)
                sys.exit(1)
            valeurs = iter(m[cle])
            if cle == "titres":
                t = motif.sub(lambda _: "<title>" + next(valeurs) + "</title>", t)
            else:
                t = motif.sub(lambda _: '<p class="marque">' + next(valeurs) + "</p>", t)
        if len(icone.findall(t)) != len(m["icones"]):
            print("MARQUE IMPOSSIBLE dans", f.name, ": icônes")
            sys.exit(1)
        valeurs = iter(m["icones"])
        t = icone.sub(lambda x: x.group(1) + next(valeurs) + x.group(3), t)
        if "icons-tec/" in t or "fiche-tec.js" in t or "journal-page.js" in t:
            print("MARQUE DE T.E.C RESTÉE dans", f.name)
            sys.exit(1)
        f.write_text(t, encoding="utf-8")
        n += 1
    for nom, contenu in MARQUE["manifestes"].items():
        (site / nom).write_text(contenu, encoding="utf-8")
    print("pages démarquées :", n, "| manifestes :", len(MARQUE["manifestes"]))


# CE QUI N'APPARTIENT QU'À T.E.C DANS LE CODE COMMUN (17 décembre 2026).
# Le contrôle URSSAF de T.E.C (son SIREN, sa référence, sa visite) est une
# page de T.E.C : elle ne part pas, et les liens qui y mènent sont retirés.
# L'adresse réelle de T.E.C, donnée en exemple, et le nom de T.E.C dans un
# modèle de lettre sont remplacés. Chaque remplacement doit trouver son
# texte une fois exactement.
PAGES_TEC = {"controle-urssaf.html", "controle-urssaf.js"}
RETOUCHES_TEC = [
    ("gerer.html",
     '      <a class="carte-urssaf" href="controle-urssaf.html" data-pour="types">\n'
     '        <b>Contrôle URSSAF</b>\n'
     '        <span>Se préparer, répondre, limiter les redressements. Visite le 17 novembre 2026.</span>\n'
     '      </a>\n', ""),
    ("barre.js", '    { page: "controle-urssaf.html", nom: "Contrôle URSSAF" },\n', ""),
    ("recherche-rapide.js",
     '    { nom: "Contrôle URSSAF", ou: "Contrôle URSSAF", page: "controle-urssaf.html",\n'
     '      mots: "urssaf controle cotisations redressement inspecteur avis contradictoire charte deduction forfaitaire specifique dfs frais deplacement grand deplacement lettre observations recours commission amiable prescription mandataire exoneration reduction generale cotisation redresser inspection recouvrement controleur mise demeure" },\n', ""),
    ("courriers-modeles-4.js", "au nom de SARL TEC.", "au nom de [DÉNOMINATION]."),
    ("gerer.html", 'ph: "au siège de la société, 23 avenue du Château" }', 'ph: "au siège de la société, 1 rue de l\'Exemple" }'),
    ("gerer.html", 'lieu: "quai de chargement, 23 avenue du Château, 95100 Argenteuil",', 'lieu: "quai de chargement, 1 rue de l\'Exemple, 69007 Lyon",'),
    ("controler-duerp.js", "« Fait à 23 avenue du Château, 95100 Argenteuil »", "« Fait à 1 rue de l'Exemple, 69007 Lyon »"),
    ("documents-produits.js", "« 23 avenue du Château, 95100 Argenteuil » donne « Argenteuil »", "« 1 rue de l'Exemple, 69007 Lyon » donne « Lyon »"),
]


def tec():
    for nom in PAGES_TEC:
        f = site / nom
        if f.exists():
            f.unlink()
    for nom, avant, apres in RETOUCHES_TEC:
        f = site / nom
        t = f.read_text(encoding="utf-8")
        if t.count(avant) != 1:
            print("RETOUCHE IMPOSSIBLE dans", nom, ":", avant.strip()[:60])
            sys.exit(1)
        f.write_text(t.replace(avant, apres), encoding="utf-8")
    reste = [f.name for f in site.glob("*.html") if 'href="controle-urssaf.html"' in f.read_text(encoding="utf-8")]
    reste += [f.name for f in site.glob("*.js") if 'page: "controle-urssaf.html"' in f.read_text(encoding="utf-8")]
    if reste:
        print("LIEN VERS LE CONTRÔLE URSSAF DE T.E.C RESTÉ :", reste)
        sys.exit(1)
    print("propre à T.E.C : pages retirées", len(PAGES_TEC), "| retouches", len(RETOUCHES_TEC))


def fiches():
    """Les fiches publiques : l'identité de T.E.C retirée, celle de
    l'employeur posée par fiche-employeur.js. Tout doit s'appliquer, et plus
    rien de T.E.C ne doit rester."""
    for nom in sorted(FICHES):
        f = site / nom
        t = f.read_text(encoding="utf-8")
        n = 0
        for avant, apres in RETOUCHES_FICHES:
            n += t.count(avant)
            t = t.replace(avant, apres)
        t = re.sub(r"<title>([^<]*?), T\.E\.C</title>", r"<title>\1</title>", t)
        t = t.replace("</body>", '<script src="fiche-employeur.js"></script>\n</body>', 1)
        reste = [x for x in IDENTITE_TEC if x in t]
        if reste or n < 2:
            print("FICHE MAL REPRISE :", nom, reste, n)
            sys.exit(1)
        f.write_text(t, encoding="utf-8")
    for nom, avant, apres in RETOUCHES_JS_FICHES:
        f = site / nom
        t = f.read_text(encoding="utf-8")
        if t.count(avant) != 1:
            print("RETOUCHE IMPOSSIBLE dans", nom, ":", avant[:60])
            sys.exit(1)
        f.write_text(t.replace(avant, apres), encoding="utf-8")
    for nom in ("fiche-chauffeur.js", "fiche-gerant.js"):
        reste = [x for x in IDENTITE_TEC if x in (site / nom).read_text(encoding="utf-8")]
        if reste:
            print("IDENTITÉ DE T.E.C RESTÉE dans", nom, reste)
            sys.exit(1)
    print("fiches publiques :", len(FICHES), "| liens et adresses :", len(RETOUCHES_JS_FICHES))


def retoucher():
    for nom, avant, apres in RETOUCHES:
        f = site / nom
        t = f.read_text(encoding="utf-8")
        if t.count(avant) != 1:
            print("RETOUCHE IMPOSSIBLE dans", nom, ": le texte attendu n'y est pas une fois exactement")
            sys.exit(1)
        f.write_text(t.replace(avant, apres), encoding="utf-8")
    print("retouches :", len(RETOUCHES))


def poser():
    total, sans = 0, []
    for f in sorted(site.glob("*.html")):
        t = f.read_text(encoding="utf-8")
        avant = t
        for ligne, epargnees in LIGNES:
            nom = re.search(r'src="([^"]+)"', ligne).group(1)
            if f.name in epargnees or re.search(r'<script src="' + re.escape(nom) + r'(\?v=[0-9a-f]+)?"></script>', t):
                continue
            i = t.find('<meta name="viewport"')
            fin = t.find(">", i) if i >= 0 else -1
            if fin < 0:
                sans.append(f.name)
                continue
            t = t[:fin + 1] + "\n" + ligne + t[fin + 1:]
            total += 1
        if t != avant:
            f.write_text(t, encoding="utf-8")
    print("lignes posées :", total)
    if sans:
        print("SANS REPÈRE :", ", ".join(sorted(set(sans))))
        sys.exit(1)


SRC_JS = re.compile(r'(<script\b[^>]*\ssrc=")([^"?:]+\.js)(?:\?v=[0-9a-f]+)?(")')
HREF_CSS = re.compile(r'(<link\b[^>]*\shref=")([^"?:]+\.css)(?:\?v=[0-9a-f]+)?(")')


def versionner():
    liens = 0

    def remplacer(m):
        nonlocal liens
        f = site / m.group(2)
        if not f.is_file():
            return m.group(0)
        liens += 1
        return m.group(1) + m.group(2) + "?v=" + hashlib.md5(f.read_bytes()).hexdigest()[:8] + m.group(3)

    for f in sorted(site.glob("*.html")):
        t = f.read_text(encoding="utf-8")
        neuf = HREF_CSS.sub(remplacer, SRC_JS.sub(remplacer, t))
        if neuf != t:
            f.write_text(neuf, encoding="utf-8")
    print("versionnés :", liens, "liens")


# LA POLITIQUE DE SÉCURITÉ DU CONTENU (17 décembre 2026). Une page ne
# peut exécuter que les scripts de ce site et, pour ceux écrits dans la page
# même, ceux dont l'empreinte est connue ici. Une injection de script dans
# une page (la première cible d'un audit, voir le cahier des charges,
# section 5) ne s'exécute donc pas. Les empreintes sont calculées à chaque
# assemblage et écrites dans csp-pages.js, que le serveur lit.
SCRIPT_EN_LIGNE = re.compile(r'<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>', re.S)
ATTRIBUT_ON = re.compile(r'\son[a-z]+\s*=\s*"([^"]*)"')


def _h(texte):
    import base64
    return "'sha256-" + base64.b64encode(hashlib.sha256(texte.encode("utf-8")).digest()).decode() + "'"


def politique():
    carte = {}
    for f in sorted(site.glob("*.html")):
        t = f.read_text(encoding="utf-8")
        h = sorted(set(_h(s) for s in SCRIPT_EN_LIGNE.findall(t) if s.strip()))
        a = sorted(set(_h(s) for s in ATTRIBUT_ON.findall(t)))
        carte[f.name] = " ".join(h + (["'unsafe-hashes'"] + a if a else []))
    (ici / "csp-pages.js").write_text(
        "// Fabriqué par assembler.py : ne pas modifier à la main.\n"
        "export default " + json.dumps(carte, ensure_ascii=False, indent=0) + ";\n", encoding="utf-8")
    print("politique de sécurité :", len(carte), "pages,", sum(len(v.split()) for v in carte.values()), "empreintes")


copier()
demarquer()
tec()
fiches()
retoucher()
poser()
versionner()
politique()
