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
    "fiche-chauffeur.html", "fiche-chauffeur.js", "fiche-gerant.html",
    "fiche-gerant.js", "favicon.ico", "icons-tec",
}
# Les lignes que preparer.py pose sur les pages de T.E.C et qui n'ont rien à
# faire ici.
LIGNES_TEC = [re.compile(r'\n<script src="' + re.escape(n) + r'(?:\?v=[0-9a-f]+)?"></script>')
              for n in ("fiche-tec.js", "journal-page.js")]
MARQUE = json.loads((ici / "marque-application.json").read_text(encoding="utf-8"))
SANS_VERROU = {"entrer.html", "admin.html"}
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
    # L'accueil : ce qui est dit des données était faux ici (elles sont
    # partagées, chiffrées, avec l'équipe), et il manquait l'accès au compte
    # et à l'équipe (17 décembre 2026).
    ("index.html",
     '  <footer>Les contrôles, les documents déposés et ce que vous saisissez restent\n'
     '    dans votre navigateur. Une question posée à l\'assistant, elle, part vers son\n'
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
     '      fv.validee = { id: fv.recue.id, le: iso(new Date()), par: nomSeance || QUI_VALIDE[qv] || quiControle() };'),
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
        if f.suffix == ".html" and f.name not in connus:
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
retoucher()
poser()
versionner()
politique()
