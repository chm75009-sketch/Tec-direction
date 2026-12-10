/* Exporter le rapport : Word, et l'impression pour le PDF.

   Le .docx est écrit ici, à la main, en OOXML minimal. C'est délibéré et c'est
   la consigne du dépôt : les fichiers produits par la bibliothèque JavaScript
   « docx » sont refusés par Word, « des problèmes ont été décelés dans son
   contenu », et le format conservateur, celui qu'écrit python-docx, passe
   toujours. On s'en tient donc au strict nécessaire : des paragraphes, une mise
   en forme directe sans feuille de styles, des tableaux bordés, et une archive
   dont les entrées sont stockées telles quelles, sans compression.

   Le PDF n'est pas fabriqué ici : l'impression du navigateur le fait mieux, et
   sur téléphone « Imprimer » ouvre justement le choix « Enregistrer au format
   PDF ». Un PDF écrit à la main serait moins fidèle que la page elle-même. */
(function (global) {
  "use strict";

  /* ---------------------------------------------------------------- ZIP */
  var TABLE = (function () {
    var t = new Uint32Array(256), c, n, k;
    for (n = 0; n < 256; n++) {
      c = n;
      for (k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(u) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < u.length; i++) c = TABLE[(c ^ u[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  function octets(s) { return new TextEncoder().encode(s); }

  /* Une archive aux entrées stockées : pas de compression, donc pas de
     dépendance, et un fichier que tout lecteur ouvre. */
  function zip(entrees) {
    var parts = [], centre = [], offset = 0;
    function u16(v) { return [v & 255, (v >> 8) & 255]; }
    function u32(v) { return [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255]; }
    /* LA DATE DES ENTRÉES DE L'ARCHIVE.

       Elles étaient laissées à zéro, ce que les lecteurs affichent comme
       1980 : une relecture y a vu, le 25 septembre 2026, la marque d'un
       fichier bricolé. La date du jour est écrite au format MS-DOS, deux mots
       de seize bits, celui des heures et celui des jours. */
    var d = new Date();
    var heureDos = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((d.getSeconds() / 2) & 31);
    var jourDos = (((d.getFullYear() - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
    entrees.forEach(function (e) {
      var nom = octets(e.nom), data = e.contenu instanceof Uint8Array ? e.contenu : octets(e.contenu), crc = crc32(data);
      var local = [].concat(u32(0x04034b50), u16(20), u16(0), u16(0), u16(heureDos), u16(jourDos),
        u32(crc), u32(data.length), u32(data.length), u16(nom.length), u16(0));
      parts.push(new Uint8Array(local), nom, data);
      centre.push({ nom: nom, crc: crc, taille: data.length, offset: offset });
      offset += local.length + nom.length + data.length;
    });
    var debutCentre = offset, centreOctets = [];
    centre.forEach(function (c) {
      var h = [].concat(u32(0x02014b50), u16(20), u16(20), u16(0), u16(0), u16(heureDos), u16(jourDos),
        u32(c.crc), u32(c.taille), u32(c.taille), u16(c.nom.length),
        u16(0), u16(0), u16(0), u16(0), u32(0), u32(c.offset));
      centreOctets.push(new Uint8Array(h), c.nom);
      offset += h.length + c.nom.length;
    });
    var fin = new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0),
      u16(centre.length), u16(centre.length), u32(offset - debutCentre), u32(debutCentre), u16(0)));
    var tout = parts.concat(centreOctets, [fin]);
    var total = tout.reduce(function (n, x) { return n + x.length; }, 0);
    var out = new Uint8Array(total), p = 0;
    tout.forEach(function (x) { out.set(x, p); p += x.length; });
    return out;
  }

  /* -------------------------------------------------------------- OOXML */
  var ech = function (s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/\x00-\x08\x0B\x0C\x0E-\x1F/g, "");
  };
  function par(texte, o) {
    o = o || {};
    var ppr = "<w:pPr>" +
      /* LE STYLE DE TITRE, EN PLUS DE LA MISE EN FORME.
         Les titres n'étaient que du gras : Word n'y voyait pas de plan, donc
         ni volet de navigation, ni sommaire, ni signets pour un document que
         la loi fait conserver quarante ans. Relevé le 25 septembre 2026 sur
         le document unique. La mise en forme directe est gardée telle quelle,
         pour que l'aspect ne bouge pas. */
      (o.style ? '<w:pStyle w:val="' + o.style + '"/>' : "") +
      (o.serre ? '<w:spacing w:before="20" w:after="20"/>'
        : (o.espaceAvant ? '<w:spacing w:before="' + o.espaceAvant + '" w:after="60"/>' : '<w:spacing w:after="60"/>')) +
      /* Le bloc destinataire et la date d'une lettre se posent à droite : sur
         le papier, c'est là qu'ils sont, et un courrier dont l'adresse du
         destinataire est à gauche ne ressemble pas à un courrier. */
      (o.droite ? '<w:jc w:val="right"/>' : "") +
      (o.puce ? '<w:ind w:left="360" w:hanging="180"/>' : "") +
      (o.cadre ? '<w:pBdr><w:left w:val="single" w:sz="18" w:space="6" w:color="1F3864"/></w:pBdr><w:ind w:left="180"/>' : "") +
      "</w:pPr>";
    var rpr = "<w:rPr>" +
      (o.gras ? "<w:b/>" : "") +
      (o.taille ? '<w:sz w:val="' + o.taille + '"/><w:szCs w:val="' + o.taille + '"/>' : "") +
      (o.couleur ? '<w:color w:val="' + o.couleur + '"/>' : "") +
      "</w:rPr>";
    return "<w:p>" + ppr + runs(texte, rpr, o) + "</w:p>";
  }

  /* Un paragraphe fait normalement un seul segment. Il en fait plusieurs dès
     qu'il porte un blanc à remplir : ce qui est entre crochets sort en rouge,
     comme à l'écran, pour que l'employeur le voie avant de déposer son
     document. Demande du 12 septembre 2026.

     Rien n'est coloré là où une couleur est déjà imposée : un en-tête de
     tableau est en blanc sur fond bleu, et du rouge y serait illisible. */
  var ROUGE_BLANC = "B3261E";
  function runs(texte, rpr, o) {
    var s = String(texte == null ? "" : texte);
    if (o.couleur || s.indexOf("[") < 0)
      return "<w:r>" + rpr + '<w:t xml:space="preserve">' + ech(s) + "</w:t></w:r>";
    /* La longueur admise entre crochets est passée de 200 à 400 caractères le
       25 septembre 2026 : le blanc de l'article 27 du règlement intérieur en
       compte 223 et celui de l'article 7.3 en compte 230. Ils sortaient en
       noir, au milieu de blancs rouges, et repartaient donc non remplis. Une
       borne reste nécessaire : sans elle, deux crochets éloignés dans un long
       paragraphe se recolleraient en un seul. */
    var re = /\[[^\[\]\n]{1,400}\]/g, out = "", i = 0, m;
    var rprRouge = rpr.replace("</w:rPr>", '<w:color w:val="' + ROUGE_BLANC + '"/><w:b/></w:rPr>');
    function seg(t, r) {
      return t ? "<w:r>" + r + '<w:t xml:space="preserve">' + ech(t) + "</w:t></w:r>" : "";
    }
    while ((m = re.exec(s))) {
      out += seg(s.slice(i, m.index), rpr) + seg(m[0], rprRouge);
      i = m.index + m[0].length;
    }
    return out + seg(s.slice(i), rpr);
  }
  /* LES CELLULES : DU BLANC AUTOUR DU TEXTE, ET UNE LARGEUR TENUE.

     Un tableau de trente-trois lignes se lit à la condition que les colonnes
     gardent leur largeur d'une page à l'autre et que le texte ne touche pas
     les traits. Demande du 25 septembre 2026, « fais les bordures des
     tableaux et soigne la présentation ». */
  /* Une cellule peut donner sa propre couleur de fond : { t: "...", fond:
     "FFE7B3" }. C'est ainsi que la priorité se colore dans le programme de
     prévention, vert, ambre ou rouge, comme sur les modèles du métier.
     Demande du 25 septembre 2026. */
  /* Un bloc de signature est un tableau, mais pas une grille de données : ni
     trait, ni bandeau bleu, ni ligne grisée. Seule la mise en colonnes est
     empruntée. Relevé le 27 septembre 2026. */
  function cellule(texte, entete, largeur, pair, fondEntete, nu) {
    var propre = (texte && typeof texte === "object") ? texte : null;
    if (propre) texte = propre.t;
    var fond = nu ? null : (entete ? (fondEntete || "1F3864")
      : (propre && propre.fond) || (pair ? "F2F5F9" : null));
    return "<w:tc><w:tcPr>" +
      (largeur ? '<w:tcW w:w="' + largeur + '" w:type="dxa"/>' : '<w:tcW w:w="0" w:type="auto"/>') +
      (fond ? '<w:shd w:val="clear" w:color="auto" w:fill="' + fond + '"/>' : "") +
      '<w:vAlign w:val="top"/></w:tcPr>' +
      par(texte, { gras: !!entete && !nu, taille: nu ? 20 : 18,
        couleur: (entete && !nu) ? "FFFFFF" : null, serre: true }) +
      "</w:tc>";
  }

  /* Les largeurs, en vingtièmes de point, réparties sur la largeur utile de
     la page. Un tableau peut donner ses proportions ; sinon les colonnes se
     partagent également. */
  function largeurs(entetes, prop, total) {
    var n = Math.max(1, entetes.length);
    if (!prop || prop.length !== n) {
      var e = Math.floor(total / n);
      return entetes.map(function () { return e; });
    }
    var somme = prop.reduce(function (a, b) { return a + b; }, 0) || 1;
    return prop.map(function (x) { return Math.floor(total * x / somme); });
  }

  function tableau(entetes, lignes, opts) {
    opts = opts || {};
    /* En paysage, la largeur utile est celle de la page couchée moins les
       marges ; en portrait, celle de la page debout. */
    var utile = opts.paysage ? 14570 : 9638;
    var L = largeurs(entetes, opts.proportions, utile);
    var trait = function (b, epais, couleur) {
      return "<w:" + b + ' w:val="single" w:sz="' + epais + '" w:color="' + couleur + '"/>';
    };
    var x = '<w:tbl><w:tblPr><w:tblW w:w="' + utile + '" w:type="dxa"/>' +
      '<w:tblLayout w:type="fixed"/><w:tblBorders>' +
      (opts.nu
        ? '<w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
          '<w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
          '<w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
          '<w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
          '<w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
          '<w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>'
        : trait("top", 12, "1F3864") + trait("left", 8, "9AA4B2") +
          trait("bottom", 12, "1F3864") + trait("right", 8, "9AA4B2") +
          trait("insideH", 4, "C7CEDA") + trait("insideV", 4, "C7CEDA")) +
      "</w:tblBorders>" +
      '<w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="100" w:type="dxa"/>' +
      '<w:bottom w:w="60" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar>' +
      "</w:tblPr>";
    /* La grille des colonnes est obligatoire : sans elle Word refuse le
       tableau, et le fichier entier avec lui. C'est le genre d'omission que
       seule une relecture du document produit met en évidence. */
    x += "<w:tblGrid>" + L.map(function (w) { return '<w:gridCol w:w="' + w + '"/>'; }).join("") +
      "</w:tblGrid>";
    /* L'en-tête se répète en tête de chaque page : un tableau de trente-trois
       lignes tient sur deux pages, et la seconde sans titres ne se lit pas. */
    var fonds = opts.entetes || [];
    x += '<w:tr><w:trPr>' + (opts.nu ? "" : "<w:tblHeader/>") + '<w:cantSplit/></w:trPr>' +
      entetes.map(function (h, i) { return cellule(h, true, L[i], false, fonds[i], opts.nu); }).join("") + "</w:tr>";
    lignes.forEach(function (l, il) {
      x += "<w:tr><w:trPr><w:cantSplit/></w:trPr>" +
        l.map(function (c, i) { return cellule(c, false, L[i], il % 2 === 1, null, opts.nu); }).join("") + "</w:tr>";
    });
    return x + "</w:tbl>" + par("");
  }

  /* Les éléments du rapport, dans le vocabulaire du moteur, vers le document. */
  var VERS_WORD = {
    bandeau: function (i) { return par(i.t, { gras: true, taille: 36, couleur: "1F3864", espaceAvant: 120 }) + par(i.sous, { taille: 20 }); },
    t1: function (i) { return par(i.t, { gras: true, taille: 32, espaceAvant: 200, style: "Titre1" }); },
    h1: function (i) { return par(i.t, { gras: true, taille: 28, couleur: "1F3864", espaceAvant: 240, style: "Titre1" }); },
    h2: function (i) { return par(i.t, { gras: true, taille: 24, couleur: "1F3864", espaceAvant: 200, style: "Titre2" }); },
    h3: function (i) { return par(i.t, { gras: true, taille: 22, couleur: "1F3864", espaceAvant: 160, style: "Titre3" }); },
    sur: function (i) { return par(i.t, { taille: 18, couleur: "5F6874" }); },
    dest: function (i) { return par(i.t, { droite: true }); },
    p: function (i) { return par(i.t); },
    note: function (i) { return par(i.t, { taille: 18, couleur: "5F6874" }); },
    puce: function (i) { var t = String(i.t || ""); return par(/^[-•]/.test(t) ? t : "- " + t, { puce: true }); },
    trait: function () { return par("________________________________________", { couleur: "DCDFE4" }); },
    saut: function () { return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'; },
    enc: function (i) { return par(i.titre, { gras: true, cadre: true }) + par(i.t, { cadre: true }); },
    etape: function (i) { return par(i.t + (i.compte ? "  ·  " + i.compte : ""), { gras: true, couleur: "1F3864", espaceAvant: 200 }); },
    acte: function (i) { return par(i.n + ". " + i.t + "  [" + i.priorite + "]", { gras: true, cadre: true }) +
      par((i.etat ? i.etat + ", " : "") + i.pourquoi + "  ·  " + i.id, { taille: 18, couleur: "5F6874", cadre: true }); },
    interdit: function (i) { return par(i.t, { gras: true, couleur: "8E1B1B", cadre: true }) +
      par(i.pourquoi + "  ·  " + i.id, { taille: 18, couleur: "5F6874", cadre: true }); },
    acquis: function (i) { return par("✓ " + i.t + ", " + i.base, { puce: true }); },
    table: function (i) { return tableau(i.head, i.rows); },
    /* Ce qui a été ajouté ou corrigé après coup, et qui doit se voir. Une
       première version de cette ligne écrivait du HTML, « <p style=... > », au
       milieu du XML de Word ; elle était doublée par celle-ci, qui seule
       comptait. Le doublon est retiré le 26 septembre 2026. */
    rouge: function (i) { return par(i.t, { couleur: "C00000" }); },
  };

  /* Un troisième argument, facultatif : { paysage: true } pour un tableau
     large, comme le modèle de registre et ses onze colonnes. Les appels qui ne
     le passent pas gardent le portrait. */
  /* CE QUE LE FICHIER PORTAIT, ET CE QU'IL LUI MANQUAIT.

     Le document sortait en quatre parties : les types, les deux fichiers de
     relations et le corps. Ni feuille de styles, ni propriétés, ni pied de
     page, donc aucun plan dans Word, aucun titre dans les informations du
     fichier, et pas un numéro de page. Pour un document unique que la loi
     fait conserver quarante ans, et qu'on imprime pour le faire signer, c'est
     éliminatoire. Relevé le 25 septembre 2026.

     Les trois parties ajoutées sont les plus ordinaires qui soient : styles,
     core.xml et un pied de page avec le champ PAGE. */
  var STYLES =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/>' +
    '<w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>' +
    ["Titre1", "Titre2", "Titre3"].map(function (id, n) {
      return '<w:style w:type="paragraph" w:styleId="' + id + '">' +
        '<w:name w:val="heading ' + (n + 1) + '"/><w:basedOn w:val="Normal"/>' +
        '<w:qFormat/><w:pPr><w:outlineLvl w:val="' + n + '"/></w:pPr>' +
        '<w:rPr><w:b/><w:color w:val="1F3864"/><w:sz w:val="' + (30 - n * 4) + '"/></w:rPr></w:style>';
    }).join("") +
    "</w:styles>";

  /* Les paramètres du document. Word en écrit toujours un ; son absence se
     voit quand on ouvre le fichier au chantier. On y met le strict utile :
     la langue, et la mise à jour des champs à l'ouverture, pour que le numéro
     de page du pied se calcule. Posé le 25 septembre 2026. */
  var REGLAGES =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:updateFields w:val="true"/>' +
    '<w:themeFontLang w:val="fr-FR"/>' +
    "</w:settings>";

  function pied(titre, opts) {
    var bas = (opts && opts.pied) || titre || "";
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      '<w:p><w:pPr><w:jc w:val="center"/></w:pPr>' +
      '<w:r><w:rPr><w:sz w:val="16"/><w:color w:val="5F6874"/></w:rPr>' +
      '<w:t xml:space="preserve">' + ech(bas) + "  ·  page </w:t></w:r>" +
      '<w:r><w:rPr><w:sz w:val="16"/><w:color w:val="5F6874"/></w:rPr>' +
      '<w:fldChar w:fldCharType="begin"/></w:r>' +
      '<w:r><w:rPr><w:sz w:val="16"/><w:color w:val="5F6874"/></w:rPr>' +
      '<w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>' +
      '<w:r><w:rPr><w:sz w:val="16"/><w:color w:val="5F6874"/></w:rPr>' +
      '<w:fldChar w:fldCharType="end"/></w:r>' +
      "</w:p></w:ftr>";
  }

  /* L'AUTEUR D'UN DOCUMENT, C'EST L'ENTREPRISE QUI LE SIGNE.

     Les propriétés sortaient avec un auteur vide : un lecteur qui ouvre le
     fichier avec un autre outil y voit alors le nom de cet outil. Relevé le
     26 septembre 2026. À défaut d'auteur passé par l'appelant, on prend le
     représentant légal de la fiche, puis la dénomination. Rien d'autre n'y
     entre jamais. */
  function auteurParDefaut() {
    var p = null;
    try {
      p = (global.Profil && global.Profil.lire) ? global.Profil.lire()
        : JSON.parse(global.localStorage.getItem("profil-entreprise") || "null");
    } catch (e) { p = null; }
    if (!p) return "";
    var nom = String(p.responsableNom || "").trim();
    var qual = String(p.responsableQualite || "").trim();
    var sign = nom ? (qual ? nom + ", " + qual : nom) : String(p.responsable || "").trim();
    var ent = String(p.denomination || p.entreprise || "").trim();
    if (sign && ent) return sign + " - " + ent;
    return sign || ent;
  }

  /* La dénomination de l'entreprise, pour la propriété « Société » du Word. */
  function societeParDefaut() {
    var p = null;
    try {
      p = (global.Profil && global.Profil.lire) ? global.Profil.lire()
        : JSON.parse(global.localStorage.getItem("profil-entreprise") || "null");
    } catch (e) { p = null; }
    return p ? String(p.denomination || p.entreprise || "").trim() : "";
  }

  /* DEUX FICHIERS DE PROPRIÉTÉS, PAS UN.

     Le .docx ne portait que docProps/core.xml : la propriété « Société » du
     document restait vide, et Word affichait une fiche incomplète. Relevé le
     27 septembre 2026. docProps/app.xml porte cette propriété, et rien
     d'autre : pas de nom d'application, parce qu'aucun des noms possibles ne
     serait vrai ; pas de compteur de pages, parce qu'il serait faux dès la
     première modification. */
  function proprietesEtendues(opts) {
    var ent = (opts && opts.societe) || societeParDefaut();
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"' +
      ' xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">' +
      "<Company>" + ech(ent) + "</Company>" +
      "<SharedDoc>false</SharedDoc>" +
      "<HyperlinksChanged>false</HyperlinksChanged>" +
      "<LinksUpToDate>false</LinksUpToDate>" +
      "</Properties>";
  }

  function proprietes(titre, opts) {
    var d = new Date().toISOString().slice(0, 19) + "Z";
    var qui = (opts && opts.auteur) || auteurParDefaut();
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"' +
      ' xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/"' +
      ' xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
      "<dc:title>" + ech(titre || "") + "</dc:title>" +
      "<dc:creator>" + ech(qui) + "</dc:creator>" +
      "<cp:lastModifiedBy>" + ech(qui) + "</cp:lastModifiedBy>" +
      '<dcterms:created xsi:type="dcterms:W3CDTF">' + d + "</dcterms:created>" +
      '<dcterms:modified xsi:type="dcterms:W3CDTF">' + d + "</dcterms:modified>" +
      "</cp:coreProperties>";
  }

  /* UN TABLEAU LARGE PASSE EN PAYSAGE, LE RESTE N'Y PASSE PAS.

     Le programme annuel de prévention tient sept colonnes ; en portrait, il
     sortait en neuf points sur une largeur de quinze centimètres, illisible.
     Relevé le 25 septembre 2026. Un tableau marqué « paysage » est donc
     encadré de deux sauts de section : celui qui le précède ferme la partie
     en portrait, celui qui le suit ferme la partie en paysage, et la suite du
     document revient au portrait. C'est la mécanique ordinaire d'OOXML, où un
     sectPr décrit la section qui se termine avec lui.                        */
  function sautSection(paysage, opts) {
    return "<w:p><w:pPr><w:sectPr>" + sectionXml(paysage, opts) + "</w:sectPr></w:pPr></w:p>";
  }
  function sectionXml(paysage, opts) {
    return '<w:footerReference w:type="default" r:id="rIdPied"/>' +
      (paysage
        ? '<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>'
        : '<w:pgSz w:w="11906" w:h="16838"/>') +
      '<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="709" w:footer="709" w:gutter="0"/>';
  }

  /* LE LOGO DE L'ENTREPRISE EN TÊTE DES COURRIERS (10 décembre 2026).
     Demande de ce jour : « le logo de T.E.C sur tous les courriers de la
     société qui partent de l'application ». Le site du client charge son logo
     (window.LOGO_COURRIER : octets PNG, largeur, hauteur) ; les écrans qui
     écrivent des courriers le demandent (window.COURRIER_LOGO). Sans logo
     chargé, le document sort comme avant. */
  function logoDuCourrier(opts) {
    var L = global.LOGO_COURRIER;
    if (opts && opts.logo === false) return null;
    if (!L || !L.octets || !L.l || !L.h) return null;
    if (!((opts && opts.logo) || global.COURRIER_LOGO)) return null;
    return L;
  }
  function paragrapheLogo(L) {
    var cx = 1620000, cy = Math.round(cx * L.h / L.l);
    return '<w:p><w:pPr><w:spacing w:before="0" w:after="200"/><w:jc w:val="center"/></w:pPr><w:r><w:drawing>' +
      '<wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="' + cx + '" cy="' + cy + '"/>' +
      '<wp:docPr id="1" name="Logo"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>' +
      '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
      '<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="logo.png"/><pic:cNvPicPr/></pic:nvPicPr>' +
      '<pic:blipFill><a:blip r:embed="rIdLogo"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
      '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>' +
      "</a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>";
  }

  function docx(items, titre, opts) {
    var LOGO = logoDuCourrier(opts);
    var large = !!(opts && opts.paysage);
    var corps = items.map(function (i) {
      if (i.k === "table" && i.paysage && !large) {
        return sautSection(false, opts) +
          tableau(i.head, i.rows, { paysage: true, proportions: i.proportions, entetes: i.entetes }) +
          sautSection(true, opts);
      }
      if (i.k === "table") return tableau(i.head, i.rows, { paysage: large, proportions: i.proportions, entetes: i.entetes, nu: i.nu });
      return VERS_WORD[i.k] ? VERS_WORD[i.k](i) : "";
    }).join("");
    var section = '<w:footerReference w:type="default" r:id="rIdPied"/>' +
      ((opts && opts.paysage)
        ? '<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>'
        : '<w:pgSz w:w="11906" w:h="16838"/>') +
      '<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="709" w:footer="709" w:gutter="0"/>';
    var doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"' +
      ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"' +
      ' xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">' +
      /* LE TITRE NE S'ÉCRIT PAS DEUX FOIS.

         Un document qui porte déjà son titre et son en-tête, le règlement
         intérieur en est un, recevait en plus, tout en haut, le nom que
         l'application donne au parcours : « Le règlement intérieur, et ses
         formalités - Le règlement ». `opts.sansTitre` laisse le document
         commencer par lui-même ; le pied de page et les propriétés, eux,
         gardent un titre, qui n'est pas lu par le destinataire du document.
         Relevé le 25 septembre 2026. */
      "<w:body>" + (LOGO ? paragrapheLogo(LOGO) : "") + ((opts && opts.sansTitre) ? "" : par(titre, { gras: true, taille: 40, style: "Titre1" })) + corps +
      "<w:sectPr>" + section + "</w:sectPr></w:body></w:document>";
    var octets = zip([
      { nom: "[Content_Types].xml", contenu: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        (LOGO ? '<Default Extension="png" ContentType="image/png"/>' : "") +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
        '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
        '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>' +
        '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' +
        '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
        '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>' +
        "</Types>" },
      { nom: "_rels/.rels", contenu: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
        '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>' +
        "</Relationships>" },
      { nom: "word/_rels/document.xml.rels", contenu: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        '<Relationship Id="rIdReglages" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>' +
        '<Relationship Id="rIdPied" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>' +
        (LOGO ? '<Relationship Id="rIdLogo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo.png"/>' : "") +
        "</Relationships>" },
      { nom: "word/styles.xml", contenu: STYLES },
      { nom: "word/settings.xml", contenu: REGLAGES },
      { nom: "word/footer1.xml", contenu: pied(titre, opts) },
      { nom: "docProps/core.xml", contenu: proprietes(titre, opts) },
      { nom: "docProps/app.xml", contenu: proprietesEtendues(opts) },
      { nom: "word/document.xml", contenu: doc },
    ].concat(LOGO ? [{ nom: "word/media/logo.png", contenu: LOGO.octets }] : []));
    /* Les octets écrits gardent avec eux le rendu qui leur correspond : c'est
       lui que l'aperçu montrera au moment d'enregistrer. */
    if (window.Apercu) window.Apercu.poser(octets, { titre: titre, html: (LOGO && LOGO.url ? '<p style="text-align:center"><img alt="" src="' + ech(LOGO.url) + '" style="width:4.5cm;height:auto"></p>' : "") + htmlApercu(items, titre) });
    return octets;
  }

  /* L'APERÇU AVANT L'ENREGISTREMENT. Le même document, rendu en page : sur
     un téléphone, Safari dépose le fichier dans iCloud Drive sans rien
     montrer, et il faut sortir de l'application pour savoir ce qu'on vient
     de télécharger. Demande du 13 septembre 2026. Le rendu suit VERS_WORD
     item par item, pour que ce qui s'affiche soit ce qui s'enregistre. */
  var VERS_HTML = {
    bandeau: function (i) { return "<h1>" + ech(i.t) + "</h1>" + (i.sous ? '<p class="ap-sur">' + ech(i.sous) + "</p>" : ""); },
    t1: function (i) { return "<h1>" + ech(i.t) + "</h1>"; },
    h1: function (i) { return "<h1>" + ech(i.t) + "</h1>"; },
    h2: function (i) { return "<h2>" + ech(i.t) + "</h2>"; },
    h3: function (i) { return "<h3>" + ech(i.t) + "</h3>"; },
    sur: function (i) { return '<p class="ap-sur">' + ech(i.t) + "</p>"; },
    dest: function (i) { return '<p style="text-align:right">' + ech(i.t) + "</p>"; },
    p: function (i) { return "<p>" + ech(i.t) + "</p>"; },
    note: function (i) { return '<p class="ap-note">' + ech(i.t) + "</p>"; },
    puce: function (i) { return "<ul><li>" + ech(String(i.t || "").replace(/^[-•]\s*/, "")) + "</li></ul>"; },
    trait: function () { return "<hr>"; },
    saut: function () { return "<hr>"; },
    enc: function (i) { return "<p><b>" + ech(i.titre) + "</b></p><p>" + ech(i.t) + "</p>"; },
    etape: function (i) { return "<h2>" + ech(i.t) + (i.compte ? " · " + ech(i.compte) : "") + "</h2>"; },
    acte: function (i) { return "<p><b>" + ech(i.n + ". " + i.t + "  [" + i.priorite + "]") + "</b></p>" +
      '<p class="ap-note">' + ech((i.etat ? i.etat + ", " : "") + i.pourquoi + "  ·  " + i.id) + "</p>"; },
    interdit: function (i) { return "<p><b>" + ech(i.t) + "</b></p>" +
      '<p class="ap-note">' + ech(i.pourquoi + "  ·  " + i.id) + "</p>"; },
    acquis: function (i) { return "<ul><li>" + ech("✓ " + i.t + ", " + i.base) + "</li></ul>"; },
    rouge: function (i) { return '<p style="color:#C00000">' + ech(i.t) + "</p>"; },
    table: function (i) {
      /* Une cellule peut être un objet { t, fond } : l'aperçu n'en garde que
         le texte, la couleur étant une affaire de document imprimé. */
      var texte = function (c) { return (c && typeof c === "object") ? c.t : c; };
      var lignes = [].concat(i.head ? [i.head.map(texte)] : [],
        (i.rows || []).map(function (l) { return l.map(texte); }));
      return window.Apercu ? window.Apercu.tableHtml(lignes, !!i.head) : "";
    },
  };
  function htmlApercu(items, titre) {
    return "<h1>" + ech(titre) + "</h1>" + (items || []).map(function (i) {
      return VERS_HTML[i.k] ? VERS_HTML[i.k](i) : "";
    }).join("");
  }

  function telecharger(octetsFichier, nom, type) {
    var vu = window.Apercu ? window.Apercu.pour(octetsFichier) : null;
    if (vu) {
      window.Apercu.montrer(vu, nom, function () { enregistrer(octetsFichier, nom, type); });
      return;
    }
    enregistrer(octetsFichier, nom, type);
  }
  function enregistrer(octetsFichier, nom, type) {
    var b = new Blob([octetsFichier], { type: type });
    var u = URL.createObjectURL(b);
    var a = document.createElement("a");
    a.href = u; a.setAttribute("download", nom); a.rel = "noopener";
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(u); a.remove(); }, 2000);
  }

  /* LE LOGO SUR LA FEUILLE À L'ÉCRAN, DONC À L'IMPRESSION (10 décembre 2026).
     « Où est-ce que je peux le voir quand je fais aperçu avant impression ? » :
     le Word le portait, la feuille imprimée non. Chaque feuille de courrier
     marquée data-logo-courrier reçoit le logo juste au-dessus d'elle (pas
     dedans : la lettre reste modifiable, et le logo ne s'y efface pas). Les
     écrans redessinent leurs feuilles : on le repose à chaque fois. */
  function poserLogos() {
    var L = global.LOGO_COURRIER;
    if (!global.COURRIER_LOGO || !L || !L.url || !global.document) return;
    Array.prototype.forEach.call(global.document.querySelectorAll("[data-logo-courrier]"), function (c) {
      var p = c.previousElementSibling;
      if (p && p.classList && p.classList.contains("logo-courrier")) return;
      var im = global.document.createElement("img");
      im.className = "logo-courrier"; im.alt = ""; im.src = L.url;
      im.style.cssText = "display:block;width:4.5cm;max-width:45%;height:auto;margin:0 auto 10px";
      c.parentNode.insertBefore(im, c);
    });
  }
  /* À L'IMPRESSION, LE COURRIER SEUL (10 décembre 2026). Le navigateur
     ajoutait en haut et en bas de page la date, le titre de l'onglet et
     l'adresse de la page, avec le nom du salarié : un courrier qui part à un
     partenaire ne les porte pas. Une page sans marge les retire ; la marge de
     la lettre est remise sur la page elle-même. */
  function styleImpression() {
    if (!global.COURRIER_LOGO || global.document.getElementById("imp-courrier")) return;
    var st = global.document.createElement("style"); st.id = "imp-courrier";
    st.textContent = "@page{size:A4;margin:0}@media print{html,body{margin:0 !important;background:#fff !important}" +
      "body{padding:14mm 16mm !important}#barre-bas,.barre-bas,header.site,#synchro-bandeau,#fr-reparation,[role=status],#barre-menu{display:none !important}}";
    global.document.head.appendChild(st);
  }
  if (typeof global.document !== "undefined") {
    global.addEventListener("logo-courrier", poserLogos);
    /* La page dit qu'elle écrit des courriers après avoir chargé ce fichier :
       on attend qu'elle soit lue. */
    if (global.document.readyState === "loading") global.document.addEventListener("DOMContentLoaded", styleImpression);
    else global.setTimeout(styleImpression, 0);
    var attente = null;
    var surveiller = function () {
      if (typeof MutationObserver !== "function" || !global.document.body) return;
      new MutationObserver(function () {
        if (attente) return;
        attente = global.setTimeout(function () { attente = null; poserLogos(); }, 80);
      }).observe(global.document.body, { childList: true, subtree: true });
      poserLogos();
    };
    if (global.document.readyState === "loading") global.document.addEventListener("DOMContentLoaded", surveiller);
    else surveiller();
  }

  global.AuditExport = { docx: docx, telecharger: telecharger, poserLogos: poserLogos };
})(typeof window !== "undefined" ? window : this);
