/* LA VERSION MULTI-CLIENTS DE L'APPLICATION (16 décembre 2026).

   Demande : une seule application en ligne pour tous les clients, où chaque
   personne a son compte et son rôle, au lieu d'une copie par client avec des
   mots de passe partagés.

   CE QUI NE CHANGE PAS

   Le partage reste celui du site de T.E.C (synchro.js, repris tel quel) : tout
   est chiffré sur l'appareil avec la clé de l'entreprise, et ce serveur ne
   garde que des blocs illisibles. Les 60 écrans ne bougent pas.

   CE QUI CHANGE

   - Chaque entreprise a son propre coffre (un Durable Object en Europe), au
     lieu d'un seul coffre « tec ».
   - Le serveur reconnaît l'entreprise au jeton que le partage envoie déjà :
     le jeton se tire de la clé de l'entreprise, et l'annuaire garde son
     empreinte. Le partage n'a donc rien à savoir de plus.
   - Les personnes ont un compte : e-mail et mot de passe. Le mot de passe ne
     quitte jamais l'appareil. Il en tire deux choses : une preuve, que le
     serveur vérifie, et une clé qui ouvre l'enveloppe où dort la clé de
     l'entreprise. Le serveur garde l'enveloppe, sans pouvoir l'ouvrir.
   - On entre dans une entreprise par invitation : un lien, qui porte un code.
     Le code ouvre une enveloppe provisoire ; à l'acceptation, la personne
     choisit son mot de passe, et la clé passe dans sa propre enveloppe.
   - Une entreprise se crée depuis admin.html, avec le code d'administration
     (variable secrète ADMIN_CODE, posée dans Cloudflare, jamais dans ce dépôt).

   LES RÔLES

   gerant et cabinet reçoivent la clé de l'entreprise ; parc reçoit seulement
   la clé du parc, tirée de celle de l'entreprise, comme sur le site de T.E.C.
   Le rôle est écrit dans la séance (seance-role) : « tec » pour le gérant,
   « lea » pour le cabinet, « parc » pour le chef de parc, les valeurs que
   l'application connaît déjà.                                               */

import { DurableObject } from "cloudflare:workers";
import EMPREINTES_PAGES from "./csp-pages.js";

const JSONH = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
const BINH = { "content-type": "application/octet-stream", "cache-control": "no-store" };
const JOUR = 24 * 3600 * 1000;
const MORCEAU = 1000000;

function repondre(o, statut) { return new Response(JSON.stringify(o), { status: statut || 200, headers: JSONH }); }
function refus(statut, code, message) { return repondre({ erreur: code, message: message }, statut); }
function egal(a, b) {
  a = String(a || ""); b = String(b || "");
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
async function empreinte(texte) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(texte)));
  return Array.from(new Uint8Array(h)).map(function (x) { return x.toString(16).padStart(2, "0"); }).join("");
}
/* LA PREUVE, REPASSÉE CÔTÉ SERVEUR (17 décembre 2026). Relecture
   extérieure : si l'annuaire était volé, une empreinte rapide de la preuve
   permettait d'essayer des mots de passe hors ligne. La preuve est donc
   repassée dans PBKDF2 (100 000 tours, le maximum que Cloudflare permet),
   avec le sel du compte et un secret propre au serveur, POIVRE, variable
   secrète de Cloudflare qui ne s'écrit jamais dans ce dépôt. Sans POIVRE,
   personne ne se connecte : on ne retombe jamais sur une protection faible. */
async function preuveServeur(env, verifHex, selB64) {
  if (!env.POIVRE || String(env.POIVRE).length < 32) throw new Error("POIVRE absent ou trop court");
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.POIVRE + "|" + verifHex), { name: "PBKDF2" }, false, ["deriveBits"]);
  const sel = Uint8Array.from(atob(selB64), function (c) { return c.charCodeAt(0); });
  const b = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: sel, iterations: 100000, hash: "SHA-256" }, k, 256);
  return Array.from(new Uint8Array(b)).map(function (x) { return x.toString(16).padStart(2, "0"); }).join("");
}
function hex64(v) { return /^[0-9a-f]{64}$/.test(String(v || "")); }
function b64ok(v, max) { return typeof v === "string" && v.length > 0 && v.length <= (max || 4096) && /^[A-Za-z0-9+/=]+$/.test(v); }
/* Une enveloppe : fermée par le mot de passe (base64), ou pour la clé
   publique d'un compte (« ecdh: » puis base64), voir « la révocation ». */
function enveloppeOk(v) { return b64ok(v) || (typeof v === "string" && v.indexOf("ecdh:") === 0 && b64ok(v.slice(5))); }
/* La clé publique d'un compte : un point P-256 non compressé, 65 octets. */
function pubOk(v) { return b64ok(v, 120) && v.length === 88; }
/* L'espace d'une entreprise à une époque donnée. L'époque change à chaque
   renouvellement de la clé : les données rechiffrées vont dans un espace
   neuf, l'ancien reste intact trente et un jours, puis il est effacé. */
function nsDe(entreprise, epoque) { return epoque ? entreprise + "~" + epoque : entreprise; }
const ROTATION_DUREE = 2 * 3600 * 1000;

/* LA DOUBLE AUTHENTIFICATION (17 décembre 2026). Un code à six chiffres tiré
   d'une application d'authentification (TOTP, RFC 6238 : HMAC-SHA1, pas de
   trente secondes), obligatoire pour le gérant et le cabinet. Le secret est
   gardé chiffré avec une clé tirée de POIVRE : un annuaire volé sans ce
   secret du serveur ne donne pas les secrets. Dix codes de secours, gardés
   en empreintes, chacun valable une fois. Pas de SMS. */
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32Lire(s) {
  s = String(s || "").toUpperCase().replace(/[\s=]/g, "");
  if (!/^[A-Z2-7]+$/.test(s)) return null;
  let bits = 0, val = 0; const out = [];
  for (const ch of s) { val = (val << 5) | B32.indexOf(ch); bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  return new Uint8Array(out);
}
async function cleServeur(env, usage) {
  const b = await crypto.subtle.importKey("raw", new TextEncoder().encode(String(env.POIVRE)), { name: "HKDF" }, false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new TextEncoder().encode("multi-clients|serveur"), info: new TextEncoder().encode(usage) },
    b, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
function versB64(u) { return btoa(String.fromCharCode.apply(null, Array.from(u))); }
function deB64s(s) { return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); }
async function scellerServeur(env, usage, octets) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, await cleServeur(env, usage), octets));
  const out = new Uint8Array(12 + c.length); out.set(iv); out.set(c, 12); return versB64(out);
}
async function ouvrirServeur(env, usage, b64) {
  const u = deB64s(b64);
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: u.slice(0, 12) }, await cleServeur(env, usage), u.slice(12)));
}
async function totpCode(secret, pas) {
  const k = await crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const m = new Uint8Array(8); let x = pas;
  for (let i = 7; i >= 0; i--) { m[i] = x & 255; x = Math.floor(x / 256); }
  const h = new Uint8Array(await crypto.subtle.sign("HMAC", k, m));
  const o = h[19] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1000000).padStart(6, "0");
}
/* Le pas accepté (un pas de tolérance de chaque côté), ou -1. Un pas déjà
   servi ne resert pas : un code vu par-dessus l'épaule ne rouvre rien. */
async function totpPas(secret, code, dernier) {
  if (!/^[0-9]{6}$/.test(String(code || ""))) return -1;
  const maint = Math.floor(Date.now() / 30000);
  for (const p of [maint - 1, maint, maint + 1]) {
    if (p <= (dernier || 0)) continue;
    if (egal(await totpCode(secret, p), code)) return p;
  }
  return -1;
}
async function empreinteSecours(env, code) {
  return empreinte("secours|" + env.POIVRE + "|" + String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, ""));
}
function codesSecours() {
  const L = [];
  for (let i = 0; i < 10; i++) {
    const u = crypto.getRandomValues(new Uint8Array(10));
    let s = ""; for (const x of u) s += B32[x & 31];
    L.push(s.slice(0, 5) + "-" + s.slice(5));
  }
  return L;
}
const ROLES_DOUBLE = { gerant: 1, cabinet: 1 };
function nomOk(v, max) { return typeof v === "string" && v.trim().length > 0 && v.length <= (max || 120); }
function emailNet(v) { return String(v || "").trim().toLowerCase(); }
function emailOk(v) { return /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(v); }
const ROLES = { gerant: 1, cabinet: 1, parc: 1 };

/* LE COFFRE D'UNE ENTREPRISE. Le même stockage que la réserve du site de
   T.E.C : une fiche par clé, la valeur découpée en morceaux d'un million
   d'octets. Un coffre par entreprise, en Europe. */
export class Espace extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS fiche (cle TEXT PRIMARY KEY, md TEXT, fin INTEGER, efface INTEGER NOT NULL DEFAULT 0)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS morceau (cle TEXT NOT NULL, n INTEGER NOT NULL, b BLOB, PRIMARY KEY (cle, n))");
    ctx.blockConcurrencyWhile(async () => {
      if ((await ctx.storage.getAlarm()) === null) await ctx.storage.setAlarm(Date.now() + JOUR);
    });
  }
  ecrire(cle, valeur, md, fin) {
    const u = new Uint8Array(valeur);
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("DELETE FROM morceau WHERE cle = ?", cle);
      for (let i = 0, n = 0; i < u.length || n === 0; i += MORCEAU, n++) {
        this.sql.exec("INSERT INTO morceau (cle, n, b) VALUES (?, ?, ?)", cle, n, u.slice(i, i + MORCEAU).buffer);
      }
      this.sql.exec("INSERT OR REPLACE INTO fiche (cle, md, fin, efface) VALUES (?, ?, ?, 0)", cle, JSON.stringify(md || null), fin || null);
    });
    return true;
  }
  lire(cle) {
    const L = this.sql.exec("SELECT efface FROM fiche WHERE cle = ? AND (fin IS NULL OR fin > ?)", cle, Date.now()).toArray();
    if (!L.length || L[0].efface) return null;
    const M = this.sql.exec("SELECT b FROM morceau WHERE cle = ? ORDER BY n", cle).toArray();
    let total = 0; M.forEach(function (x) { total += x.b ? x.b.byteLength : 0; });
    const out = new Uint8Array(total); let o = 0;
    M.forEach(function (x) { if (x.b) { out.set(new Uint8Array(x.b), o); o += x.b.byteLength; } });
    return out.buffer;
  }
  existe(cle) {
    return this.sql.exec("SELECT 1 FROM fiche WHERE cle = ? AND efface = 0 AND (fin IS NULL OR fin > ?)", cle, Date.now()).toArray().length > 0;
  }
  /* Retirer laisse une marque, pour qu'une vieille copie ne revienne pas. */
  retirer(cle) {
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("DELETE FROM morceau WHERE cle = ?", cle);
      this.sql.exec("INSERT OR REPLACE INTO fiche (cle, md, fin, efface) VALUES (?, NULL, ?, 1)", cle, Date.now() + 31 * JOUR);
    });
    return true;
  }
  /* Avant de retirer : la valeur passe à la corbeille, trente jours. */
  aLaCorbeille(cle, vers) {
    const v = this.lire(cle);
    if (v) this.ecrire(vers, v, { taille: v.byteLength, retire: new Date().toISOString() }, Date.now() + 30 * JOUR);
    this.retirer(cle);
    return true;
  }
  lister(prefixe) {
    return this.sql.exec("SELECT cle, md FROM fiche WHERE cle >= ? AND cle < ? AND efface = 0 AND (fin IS NULL OR fin > ?) ORDER BY cle",
      prefixe, prefixe + "\uffff", Date.now()).toArray().map(function (x) {
      let md = null; try { md = JSON.parse(x.md); } catch (e) {}
      return { name: x.cle, metadata: md };
    });
  }
  /* LES SAUVEGARDES. Avant d'être remplacé, l'état commun est copié : une
     copie par jour gardée trente et un jours, une par heure gardée deux jours.
     Repris du site de T.E.C, après la perte du 4 décembre 2026. */
  sauverEtat(prefixe, cle, heure) {
    const cj = prefixe + "sauvegarde:etat:" + heure.slice(0, 10), ch = prefixe + "sauvegarde:etat:" + heure;
    const dejaJ = this.existe(cj), dejaH = this.existe(ch);
    if (dejaJ && dejaH) return false;
    const avant = this.lire(cle);
    if (!avant) return false;
    const md = { taille: avant.byteLength, quand: new Date().toISOString() };
    if (!dejaJ) this.ecrire(cj, avant, md, Date.now() + 31 * JOUR);
    if (!dejaH) this.ecrire(ch, avant, md, Date.now() + 2 * JOUR);
    return true;
  }
  /* L'entreprise de ce coffre, notée à la première écriture, pour que le
     nettoyage du lendemain sache quelle corbeille regarder. */
  noterEnt(ent) {
    this.sql.exec("CREATE TABLE IF NOT EXISTS reglage (k TEXT PRIMARY KEY, v TEXT)");
    this.sql.exec("INSERT OR REPLACE INTO reglage (k, v) VALUES ('entreprise', ?)", ent);
    return true;
  }
  reglageEnt() {
    this.sql.exec("CREATE TABLE IF NOT EXISTS reglage (k TEXT PRIMARY KEY, v TEXT)");
    const L = this.sql.exec("SELECT v FROM reglage WHERE k = 'entreprise'").toArray();
    return L.length ? L[0].v : null;
  }
  /* L'ESPACE D'UNE ÉPOQUE DÉPASSÉE. Après un renouvellement de la clé,
     l'espace ancien est gardé trente et un jours, intact (filet de
     sécurité), puis ses données du partage sont effacées, documents compris.
     Les fiches des salariés (« fiches: ») ne sont jamais touchées : elles ne
     dépendent pas de la clé de l'entreprise. */
  perimer(ns) {
    this.sql.exec("CREATE TABLE IF NOT EXISTS reglage (k TEXT PRIMARY KEY, v TEXT)");
    this.sql.exec("INSERT OR REPLACE INTO reglage (k, v) VALUES ('entreprise', ?)", ns);
    this.sql.exec("INSERT OR IGNORE INTO reglage (k, v) VALUES ('perime', ?)", String(Date.now()));
    return true;
  }
  /* LA FIN DU CONTRAT (17 décembre 2026). Tout ce que garde cet espace, et
     ses documents dans R2, est effacé : d'abord marqué, puis effacé par
     l'alarme dans la minute, qui recommence tant qu'il reste quelque chose. */
  async effacerTout(ns) {
    this.sql.exec("CREATE TABLE IF NOT EXISTS reglage (k TEXT PRIMARY KEY, v TEXT)");
    this.sql.exec("INSERT OR REPLACE INTO reglage (k, v) VALUES ('entreprise', ?)", ns);
    this.sql.exec("INSERT OR REPLACE INTO reglage (k, v) VALUES ('efface', ?)", String(Date.now()));
    await this.ctx.storage.setAlarm(Date.now() + 1000);
    return true;
  }
  sante() {
    const n = this.sql.exec("SELECT count(*) AS n FROM fiche WHERE efface = 0").one();
    const t = this.sql.exec("SELECT coalesce(sum(length(b)), 0) AS t FROM morceau").one();
    return { entrees: n.n, octets: t.t };
  }
  async alarm() {
    const t = Date.now();
    this.sql.exec("CREATE TABLE IF NOT EXISTS reglage (k TEXT PRIMARY KEY, v TEXT)");
    if (this.sql.exec("SELECT 1 FROM reglage WHERE k = 'efface'").toArray().length) {
      const ns = this.reglageEnt();
      try {
        if (ns && this.env.DOCS) {
          for (const base of ["ent/" + ns + "/", "corbeille/" + ns + "/"]) {
            let curseur;
            do {
              const L = await this.env.DOCS.list({ prefix: base, cursor: curseur });
              const cles = L.objects.map(function (o) { return o.key; });
              if (cles.length) await this.env.DOCS.delete(cles);
              curseur = L.truncated ? L.cursor : undefined;
            } while (curseur);
          }
        }
        await this.ctx.storage.deleteAlarm();
        await this.ctx.storage.deleteAll();
      } catch (e) {
        await this.ctx.storage.setAlarm(Date.now() + 60000);
      }
      return;
    }
    /* Une époque dépassée depuis plus de trente et un jours : effacée. */
    try {
      this.sql.exec("CREATE TABLE IF NOT EXISTS reglage (k TEXT PRIMARY KEY, v TEXT)");
      const P = this.sql.exec("SELECT v FROM reglage WHERE k = 'perime'").toArray();
      const ns = this.reglageEnt();
      if (P.length && t - Number(P[0].v) > 31 * JOUR && ns) {
        if (this.env.DOCS) {
          for (const base of ["ent/" + ns + "/synchro:", "corbeille/" + ns + "/synchro:"]) {
            let curseur;
            do {
              const L = await this.env.DOCS.list({ prefix: base, cursor: curseur });
              const cles = L.objects.map(function (o) { return o.key; });
              if (cles.length) await this.env.DOCS.delete(cles);
              curseur = L.truncated ? L.cursor : undefined;
            } while (curseur);
          }
        }
        this.ctx.storage.transactionSync(() => {
          this.sql.exec("DELETE FROM morceau WHERE cle >= 'synchro:' AND cle < 'synchro;'");
          this.sql.exec("DELETE FROM fiche WHERE cle >= 'synchro:' AND cle < 'synchro;'");
          this.sql.exec("DELETE FROM reglage WHERE k = 'perime'");
        });
      }
    } catch (e) { /* on réessaiera demain */ }
    /* La corbeille des documents, dans R2 : trente jours, puis effacée. */
    try {
      const ent = this.reglageEnt();
      if (ent && this.env.DOCS) {
        let curseur;
        do {
          const L = await this.env.DOCS.list({ prefix: "corbeille/" + ent + "/", cursor: curseur, include: ["customMetadata"] });
          const vieux = L.objects.filter(function (o) { return o.uploaded && t - o.uploaded.getTime() > 30 * JOUR; }).map(function (o) { return o.key; });
          if (vieux.length) await this.env.DOCS.delete(vieux);
          curseur = L.truncated ? L.cursor : undefined;
        } while (curseur);
      }
    } catch (e) { /* on réessaiera demain */ }
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("DELETE FROM morceau WHERE cle IN (SELECT cle FROM fiche WHERE fin IS NOT NULL AND fin <= ?)", t);
      this.sql.exec("DELETE FROM fiche WHERE fin IS NOT NULL AND fin <= ?", t);
    });
    await this.ctx.storage.setAlarm(Date.now() + JOUR);
  }
}

/* L'ANNUAIRE. Un seul, en Europe : les entreprises, les comptes, les accès
   de chaque compte aux entreprises, et les invitations en attente. Il ne
   garde aucune clé lisible : des empreintes et des enveloppes fermées. */
export class Annuaire extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const s = this.sql = ctx.storage.sql;
    s.exec("CREATE TABLE IF NOT EXISTS entreprise (id TEXT PRIMARY KEY, nom TEXT NOT NULL, cree INTEGER NOT NULL, actif INTEGER NOT NULL DEFAULT 1)");
    s.exec("CREATE TABLE IF NOT EXISTS jeton (empreinte TEXT PRIMARY KEY, entreprise TEXT NOT NULL, espace TEXT NOT NULL)");
    s.exec("CREATE TABLE IF NOT EXISTS compte (email TEXT PRIMARY KEY, nom TEXT NOT NULL, sel TEXT NOT NULL, verif TEXT NOT NULL, cree INTEGER NOT NULL)");
    s.exec("CREATE TABLE IF NOT EXISTS acces (email TEXT NOT NULL, entreprise TEXT NOT NULL, role TEXT NOT NULL, enveloppe TEXT NOT NULL, cree INTEGER NOT NULL, actif INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (email, entreprise))");
    s.exec("CREATE TABLE IF NOT EXISTS invitation (id TEXT PRIMARY KEY, entreprise TEXT NOT NULL, email TEXT NOT NULL, nom TEXT NOT NULL, role TEXT NOT NULL, enveloppe TEXT NOT NULL, expire INTEGER NOT NULL, par TEXT)");
    s.exec("CREATE TABLE IF NOT EXISTS essai (email TEXT PRIMARY KEY, n INTEGER NOT NULL, depuis INTEGER NOT NULL)");
    /* La révocation (17 décembre 2026) : une paire de clés par compte, une
       époque par entreprise, un état par jeton. Ajouts sans rien retirer. */
    const ajout = function (table, col, def) {
      try { s.exec("ALTER TABLE " + table + " ADD COLUMN " + col + " " + def); }
      catch (e) { if (!/duplicate column/i.test(String((e && e.message) || e))) throw e; }
    };
    ajout("compte", "pub", "TEXT");
    ajout("compte", "priv", "TEXT");
    ajout("entreprise", "epoque", "INTEGER NOT NULL DEFAULT 0");
    ajout("entreprise", "rotation", "TEXT");
    ajout("jeton", "epoque", "INTEGER NOT NULL DEFAULT 0");
    ajout("jeton", "etat", "TEXT NOT NULL DEFAULT 'actif'");
    ajout("jeton", "perime_le", "INTEGER");
    ajout("compte", "double", "TEXT");
    ajout("compte", "double_pas", "INTEGER NOT NULL DEFAULT 0");
    ajout("compte", "secours", "TEXT");
    ajout("compte", "ticket", "TEXT");
    ajout("entreprise", "close", "INTEGER");
    /* La clé de récupération d'une entreprise : voir « le secours ». */
    s.exec("CREATE TABLE IF NOT EXISTS recuperation (entreprise TEXT PRIMARY KEY, rid TEXT NOT NULL UNIQUE, preuve TEXT NOT NULL, pub TEXT NOT NULL, priv TEXT NOT NULL, enveloppe TEXT NOT NULL, cree INTEGER NOT NULL)");
    /* La séance d'une personne (17 décembre 2026) : un jeton tiré au hasard à
       la connexion, gardé ici en empreinte, valable douze heures. Il dit QUI
       agit ; la clé de l'entreprise dit seulement que l'appareil la tient. */
    s.exec("CREATE TABLE IF NOT EXISTS seance (h TEXT PRIMARY KEY, email TEXT NOT NULL, fin INTEGER NOT NULL)");
    /* Le journal des actions sensibles : voir « le journal ». */
    s.exec("CREATE TABLE IF NOT EXISTS journal (entreprise TEXT NOT NULL, n INTEGER NOT NULL, quand INTEGER NOT NULL, qui TEXT NOT NULL, quoi TEXT NOT NULL, detail TEXT NOT NULL, avant TEXT NOT NULL, empreinte TEXT NOT NULL, PRIMARY KEY (entreprise, n))");
    ctx.blockConcurrencyWhile(async () => {
      if ((await ctx.storage.getAlarm()) === null) await ctx.storage.setAlarm(Date.now() + JOUR);
    });
  }
  /* Chaque jour : les séances finies et les lignes du journal de plus d'un
     an s'effacent. La chaîne reste vérifiable : chaque ligne garde
     l'empreinte de celle qui la précédait. */
  async alarm() {
    const t = Date.now();
    this.sql.exec("DELETE FROM seance WHERE fin < ?", t);
    this.sql.exec("DELETE FROM journal WHERE quand < ?", t - 365 * JOUR);
    this.sql.exec("DELETE FROM essai WHERE depuis < ?", t - JOUR);
    await this.ctx.storage.setAlarm(t + JOUR);
  }

  /* LA SÉANCE D'UNE PERSONNE. */
  async ouvrirSeancePersonne(email) {
    const j = Array.from(crypto.getRandomValues(new Uint8Array(32))).map(function (x) { return x.toString(16).padStart(2, "0"); }).join("");
    this.sql.exec("INSERT INTO seance (h, email, fin) VALUES (?, ?, ?)", await empreinte(j), email, Date.now() + 12 * 3600 * 1000);
    return j;
  }
  async personne(jeton) {
    if (!hex64(jeton)) return null;
    const s = this.un("SELECT email FROM seance WHERE h = ? AND fin > ?", await empreinte(jeton), Date.now());
    return s ? s.email : null;
  }
  async fermerSeancePersonne(jeton) {
    if (hex64(jeton)) this.sql.exec("DELETE FROM seance WHERE h = ?", await empreinte(jeton));
    return { ok: true };
  }
  role(email, entreprise) {
    const a = this.un("SELECT role FROM acces WHERE email = ? AND entreprise = ? AND actif = 1", email, entreprise);
    return a ? a.role : null;
  }

  /* LE JOURNAL (cahier des charges, section 7). Qui, quand, quoi ; jamais de
     contenu RH ni de secret. Chaque ligne porte l'empreinte de la précédente
     et la sienne : SHA-256 de « avant|quand|qui|quoi|détail ». Une ligne
     modifiée ou retirée casse la chaîne, et la page du journal le dit. */
  async noter(entreprise, qui, quoi, detail) {
    const d = this.un("SELECT n, empreinte FROM journal WHERE entreprise = ? ORDER BY n DESC LIMIT 1", entreprise);
    const n = d ? d.n + 1 : 1, avant = d ? d.empreinte : "debut", quand = Date.now();
    qui = String(qui || "").slice(0, 200); quoi = String(quoi || "").slice(0, 80); detail = String(detail || "").slice(0, 300);
    const e = await empreinte(avant + "|" + quand + "|" + qui + "|" + quoi + "|" + detail);
    this.sql.exec("INSERT INTO journal (entreprise, n, quand, qui, quoi, detail, avant, empreinte) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", entreprise, n, quand, qui, quoi, detail, avant, e);
    return true;
  }
  async noterPourCompte(email, quoi, detail) {
    const L = this.sql.exec("SELECT entreprise FROM acces WHERE email = ? AND actif = 1", email).toArray();
    for (const a of L) await this.noter(a.entreprise, email, quoi, detail);
  }
  lireJournal(entreprise, avantN) {
    return this.sql.exec("SELECT n, quand, qui, quoi, detail, avant, empreinte FROM journal WHERE entreprise = ? AND n < ? ORDER BY n DESC LIMIT 300",
      entreprise, avantN || 9e15).toArray();
  }
  /* Le renouvellement en cours, s'il n'a pas expiré. */
  rotationDe(e) {
    if (!e || !e.rotation) return null;
    let r = null; try { r = JSON.parse(e.rotation); } catch (x) { return null; }
    return r && r.expire > Date.now() ? r : null;
  }
  un(sql, ...a) { const L = this.sql.exec(sql, ...a).toArray(); return L.length ? L[0] : null; }

  creerEntreprise(o) {
    if (this.un("SELECT 1 FROM jeton WHERE empreinte IN (?, ?)", o.commun, o.parc)) return { erreur: "deja" };
    const id = crypto.randomUUID();
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("INSERT INTO entreprise (id, nom, cree) VALUES (?, ?, ?)", id, o.nom, Date.now());
      this.sql.exec("INSERT INTO jeton (empreinte, entreprise, espace) VALUES (?, ?, 'commun')", o.commun, id);
      this.sql.exec("INSERT INTO jeton (empreinte, entreprise, espace) VALUES (?, ?, 'parc')", o.parc, id);
      (o.invitations || []).forEach((iv) => {
        this.sql.exec("INSERT INTO invitation (id, entreprise, email, nom, role, enveloppe, expire, par) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
          iv.id, id, iv.email, iv.nom, iv.role, iv.enveloppe, Date.now() + 14 * JOUR, "admin");
      });
    });
    return { id: id };
  }
  entreprises() {
    return this.sql.exec("SELECT e.id, e.nom, e.cree, e.close, (SELECT count(*) FROM acces a WHERE a.entreprise = e.id AND a.actif = 1) AS comptes FROM entreprise e ORDER BY e.nom").toArray();
  }
  /* CLORE UNE ENTREPRISE, À LA FIN DU CONTRAT (cahier des charges, section 8).
     D'un seul geste : plus aucun jeton, aucune enveloppe, aucune invitation,
     aucune clé de récupération ; la clé de l'entreprise n'existe plus nulle
     part sur le serveur (effacement cryptographique, immédiat). Les comptes
     qui n'ouvraient que cette entreprise sont effacés. Les données, elles,
     sont effacées par chaque espace dans la minute (effacerTout). */
  async clore(id, nom) {
    const e = this.un("SELECT * FROM entreprise WHERE id = ?", id);
    if (!e) return { erreur: "inconnue" };
    if (e.close) return { erreur: "deja" };
    if (String(nom || "").trim() !== e.nom) return { erreur: "nom" };
    const emails = this.sql.exec("SELECT email FROM acces WHERE entreprise = ?", id).toArray().map(function (x) { return x.email; });
    let effaces = 0;
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("UPDATE entreprise SET actif = 0, close = ?, rotation = NULL WHERE id = ?", Date.now(), id);
      this.sql.exec("DELETE FROM jeton WHERE entreprise = ?", id);
      this.sql.exec("DELETE FROM acces WHERE entreprise = ?", id);
      this.sql.exec("DELETE FROM invitation WHERE entreprise = ?", id);
      this.sql.exec("DELETE FROM recuperation WHERE entreprise = ?", id);
      for (const m of emails) {
        const reste = this.un("SELECT 1 FROM acces WHERE email = ? UNION SELECT 1 FROM invitation WHERE email = ?", m, m);
        if (!reste) {
          this.sql.exec("DELETE FROM compte WHERE email = ?", m);
          this.sql.exec("DELETE FROM seance WHERE email = ?", m);
          this.sql.exec("DELETE FROM essai WHERE email = ?", m);
          effaces++;
        }
      }
    });
    await this.noter(id, "administration", "entreprise close, fin du contrat", "clés et accès effacés ; " + effaces + " compte(s) effacé(s) ; données effacées dans la minute");
    return { ok: true, epoque: e.epoque, comptes: effaces };
  }
  /* Ce qu'un jeton permet. « actif » : l'époque en cours, en lecture, et en
     écriture sauf pendant un renouvellement (« gele »). « attente » : le
     jeton de l'époque qui se prépare, pour le seul appareil qui renouvelle.
     « perime » : une époque dépassée ; l'appareil doit se reconnecter. */
  duJeton(emp) {
    const j = this.un("SELECT j.entreprise, j.espace, j.epoque, j.etat, e.actif, e.rotation FROM jeton j JOIN entreprise e ON e.id = j.entreprise WHERE j.empreinte = ?", emp);
    if (!j || !j.actif) return null;
    if (j.etat === "perime") return { perime: true };
    const r = this.rotationDe(j);
    if (j.etat === "attente") {
      if (!r || r.epoque !== j.epoque) return null;
      return { entreprise: j.entreprise, espace: j.espace, epoque: j.epoque, attente: true };
    }
    return { entreprise: j.entreprise, espace: j.espace, epoque: j.epoque, gele: !!r };
  }
  inviter(entreprise, iv, par) {
    this.sql.exec("INSERT OR REPLACE INTO invitation (id, entreprise, email, nom, role, enveloppe, expire, par) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      iv.id, entreprise, iv.email, iv.nom, iv.role, iv.enveloppe, Date.now() + 14 * JOUR, par || "");
    return { ok: true };
  }
  invitation(id) {
    const iv = this.un("SELECT i.*, e.nom AS entrepriseNom FROM invitation i JOIN entreprise e ON e.id = i.entreprise WHERE i.id = ? AND i.expire > ?", id, Date.now());
    if (!iv) return null;
    return { email: iv.email, nom: iv.nom, role: iv.role, enveloppe: iv.enveloppe, entreprise: iv.entreprise,
      entrepriseNom: iv.entrepriseNom, compteExiste: !!this.un("SELECT 1 FROM compte WHERE email = ?", iv.email) };
  }
  /* Accepter : le compte se crée (ou, s'il existe, la preuve est vérifiée),
     l'accès s'ajoute, l'invitation disparaît. */
  async accepter(id, o) {
    const iv = this.un("SELECT * FROM invitation WHERE id = ? AND expire > ?", id, Date.now());
    if (!iv) return { erreur: "invitation" };
    const c = this.un("SELECT * FROM compte WHERE email = ?", iv.email);
    if (c) {
      if (!this.essaiPermis(iv.email)) return { erreur: "trop" };
      if (!egal(c.verif, o.verifH)) { this.essaiRate(iv.email); return { erreur: "mot" }; }
    }
    this.ctx.storage.transactionSync(() => {
      if (!c) this.sql.exec("INSERT INTO compte (email, nom, sel, verif, cree, pub, priv) VALUES (?, ?, ?, ?, ?, ?, ?)", iv.email, iv.nom, o.sel, o.verifH, Date.now(), o.pub || null, o.priv || null);
      else if (!c.pub && o.pub && o.priv) this.sql.exec("UPDATE compte SET pub = ?, priv = ? WHERE email = ?", o.pub, o.priv, iv.email);
      this.sql.exec("INSERT OR REPLACE INTO acces (email, entreprise, role, enveloppe, cree, actif) VALUES (?, ?, ?, ?, ?, 1)",
        iv.email, iv.entreprise, iv.role, o.enveloppe, Date.now());
      this.sql.exec("DELETE FROM invitation WHERE id = ?", id);
    });
    this.essaiReussi(iv.email);
    await this.noter(iv.entreprise, iv.email, "invitation acceptée", iv.role);
    return { ok: true };
  }
  /* Le sel d'un compte. Pour une adresse inconnue, un sel tiré de l'adresse,
     toujours le même : la réponse ne dit pas si le compte existe. */
  async sel(email) {
    const c = this.un("SELECT sel FROM compte WHERE email = ?", email);
    if (c) return c.sel;
    const h = await empreinte("sel-factice|" + email);
    return btoa(String.fromCharCode.apply(null, h.slice(0, 32).match(/../g).map(function (x) { return parseInt(x, 16); })));
  }
  /* Dix essais manqués, et le compte attend un quart d'heure. */
  essaiPermis(email) {
    const e = this.un("SELECT n, depuis FROM essai WHERE email = ?", email);
    return !e || e.n < 10 || Date.now() - e.depuis > 15 * 60 * 1000;
  }
  essaiRate(email) {
    const e = this.un("SELECT n, depuis FROM essai WHERE email = ?", email);
    if (!e || Date.now() - e.depuis > 15 * 60 * 1000) this.sql.exec("INSERT OR REPLACE INTO essai (email, n, depuis) VALUES (?, 1, ?)", email, Date.now());
    else this.sql.exec("UPDATE essai SET n = n + 1 WHERE email = ?", email);
  }
  essaiReussi(email) { this.sql.exec("DELETE FROM essai WHERE email = ?", email); }
  acces(email) {
    return this.sql.exec("SELECT a.entreprise, a.role, a.enveloppe, e.nom AS entrepriseNom FROM acces a JOIN entreprise e ON e.id = a.entreprise " +
      "WHERE a.email = ? AND a.actif = 1 AND e.actif = 1 ORDER BY e.nom", email).toArray();
  }
  /* La connexion. Le mot de passe d'abord ; puis, si le compte a la double
     authentification, le code ; si le compte est celui d'un gérant ou d'un
     cabinet et ne l'a pas encore, rien ne s'ouvre avant qu'il la règle
     (« configurer »). Les enveloppes ne partent qu'au bout. */
  async connexion(email, verifH, code) {
    const c = this.un("SELECT * FROM compte WHERE email = ?", email);
    if (!this.essaiPermis(email)) return { erreur: "trop" };
    if (!c || !egal(c.verif, verifH)) {
      this.essaiRate(email);
      if (c) await this.noterPourCompte(email, "connexion refusée", "mot de passe incorrect");
      return { erreur: "mot" };
    }
    const A = this.acces(email);
    if (c.double) {
      if (!code) return { erreur: "double" };
      const ok = await this.verifierCode(c, code);
      if (!ok) { this.essaiRate(email); await this.noterPourCompte(email, "connexion refusée", "code incorrect"); return { erreur: "code" }; }
    } else if (A.some(function (a) { return ROLES_DOUBLE[a.role]; })) {
      this.essaiReussi(email);
      return { configurer: true, nom: c.nom };
    }
    this.essaiReussi(email);
    await this.noterPourCompte(email, "connexion", /^[0-9]{6}$/.test(String(code || "")) ? "avec code" : (code ? "avec un code de secours" : ""));
    return { nom: c.nom, acces: A, pub: c.pub || null, priv: c.priv || null, double: !!c.double, seance: await this.ouvrirSeancePersonne(email) };
  }
  /* Un code de l'application, ou un code de secours (consommé). */
  async verifierCode(c, code) {
    code = String(code || "").trim();
    if (/^[0-9]{6}$/.test(code)) {
      const pas = await totpPas(await ouvrirServeur(this.env, "double", c.double), code, c.double_pas);
      if (pas < 0) return false;
      this.sql.exec("UPDATE compte SET double_pas = ? WHERE email = ?", pas, c.email);
      return true;
    }
    let L = []; try { L = JSON.parse(c.secours || "[]"); } catch (e) {}
    const h = await empreinteSecours(this.env, code);
    const i = L.findIndex(function (x) { return egal(x, h); });
    if (i < 0) return false;
    L.splice(i, 1);
    this.sql.exec("UPDATE compte SET secours = ? WHERE email = ?", JSON.stringify(L), c.email);
    return true;
  }
  /* Mettre en place la double authentification : le mot de passe, puis un
     premier code juste tiré du secret proposé. Rend les dix codes de secours,
     une seule fois, et ce que la connexion aurait rendu. */
  async activerDouble(email, verifH, secret, code) {
    const c = this.un("SELECT * FROM compte WHERE email = ?", email);
    if (!this.essaiPermis(email)) return { erreur: "trop" };
    if (!c || !egal(c.verif, verifH)) { this.essaiRate(email); return { erreur: "mot" }; }
    if (c.double) return { erreur: "deja" };
    const pas = await totpPas(secret, code, 0);
    if (pas < 0) { this.essaiRate(email); return { erreur: "code" }; }
    const codes = codesSecours();
    const H = []; for (const x of codes) H.push(await empreinteSecours(this.env, x));
    this.sql.exec("UPDATE compte SET double = ?, double_pas = ?, secours = ? WHERE email = ?",
      await scellerServeur(this.env, "double", secret), pas, JSON.stringify(H), email);
    this.essaiReussi(email);
    await this.noterPourCompte(email, "double authentification activée", "");
    await this.noterPourCompte(email, "connexion", "avec code");
    return { secours: codes, nom: c.nom, acces: this.acces(email), pub: c.pub || null, priv: c.priv || null, double: true, seance: await this.ouvrirSeancePersonne(email) };
  }
  /* Changer de mot de passe : la preuve ancienne, puis le nouveau sel, la
     nouvelle preuve et les enveloppes refaites par l'appareil. */
  /* Changer de mot de passe, en deux temps. Le premier (« preparer ») vérifie
     le mot de passe actuel et, s'il y en a une, la double authentification,
     puis rend les enveloppes à refermer et un ticket valable dix minutes. Le
     second écrit, contre le mot de passe actuel et ce ticket : un code à six
     chiffres ne sert qu'une fois, il ne pouvait pas servir aux deux. */
  async preparerMot(email, ancienH, code) {
    const c = this.un("SELECT * FROM compte WHERE email = ?", email);
    if (!this.essaiPermis(email)) return { erreur: "trop" };
    if (!c || !egal(c.verif, ancienH)) { this.essaiRate(email); return { erreur: "mot" }; }
    if (c.double) {
      if (!code) return { erreur: "double" };
      if (!(await this.verifierCode(c, code))) { this.essaiRate(email); return { erreur: "code" }; }
    }
    const ticket = Array.from(crypto.getRandomValues(new Uint8Array(32))).map(function (x) { return x.toString(16).padStart(2, "0"); }).join("");
    this.sql.exec("UPDATE compte SET ticket = ? WHERE email = ?", JSON.stringify({ h: await empreinte(ticket), fin: Date.now() + 10 * 60 * 1000 }), email);
    this.essaiReussi(email);
    return { ticket: ticket, acces: this.acces(email), priv: c.priv || null };
  }
  async changerMot(email, ancienH, o) {
    const c = this.un("SELECT * FROM compte WHERE email = ?", email);
    if (!this.essaiPermis(email)) return { erreur: "trop" };
    if (!c || !egal(c.verif, ancienH)) { this.essaiRate(email); return { erreur: "mot" }; }
    let tk = null; try { tk = JSON.parse(c.ticket || "null"); } catch (e) {}
    if (!tk || tk.fin < Date.now() || !egal(tk.h, await empreinte(String(o.ticket || "")))) { this.essaiRate(email); return { erreur: "ticket" }; }
    if (c.priv && !o.priv) return { erreur: "requete" };
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("UPDATE compte SET sel = ?, verif = ?, ticket = NULL WHERE email = ?", o.sel, o.verifH, email);
      /* La clé privée du compte, enveloppée de nouveau par l'appareil. */
      if (o.priv) this.sql.exec("UPDATE compte SET priv = ? WHERE email = ?", o.priv, email);
      /* Les séances ouvertes avec l'ancien mot de passe se ferment. */
      this.sql.exec("DELETE FROM seance WHERE email = ?", email);
      (o.enveloppes || []).forEach((x) => {
        this.sql.exec("UPDATE acces SET enveloppe = ? WHERE email = ? AND entreprise = ?", x.enveloppe, email, x.entreprise);
      });
    });
    await this.noterPourCompte(email, "mot de passe changé", "les autres séances sont fermées");
    /* Les autres séances sont fermées ; celle de cet appareil repart. */
    return { ok: true, seance: await this.ouvrirSeancePersonne(email) };
  }
  equipe(entreprise) {
    const C = this.sql.exec("SELECT a.email, c.nom, a.role, a.cree, a.actif, (c.pub IS NOT NULL) AS cle FROM acces a JOIN compte c ON c.email = a.email WHERE a.entreprise = ? ORDER BY c.nom", entreprise).toArray();
    const I = this.sql.exec("SELECT id, email, nom, role, expire FROM invitation WHERE entreprise = ? AND expire > ? ORDER BY nom", entreprise, Date.now()).toArray()
      .map(function (x) { return { email: x.email, nom: x.nom, role: x.role, expire: x.expire }; });
    return { comptes: C, invitations: I };
  }
  /* Annuler une invitation en attente. Retirer une personne qui a déjà un
     accès passe par le renouvellement de la clé (ci-dessous) : effacer son
     enveloppe ne suffit pas, elle a pu garder la clé. */
  retirerAcces(entreprise, email) {
    if (this.un("SELECT 1 FROM acces WHERE entreprise = ? AND email = ? AND actif = 1", entreprise, email)) return { erreur: "rotation" };
    this.sql.exec("DELETE FROM invitation WHERE entreprise = ? AND email = ?", entreprise, email);
    return { ok: true };
  }

  /* LE SECOURS : LA CLÉ DE RÉCUPÉRATION D'UNE ENTREPRISE (17 décembre 2026).

     Un code tiré au hasard sur l'appareil du gérant ou du cabinet, montré
     une seule fois, jamais gardé ici. Il donne trois choses : un identifiant
     (rid), une preuve (dont l'annuaire garde l'empreinte) et une clé qui
     ferme la clé privée d'une paire ECDH propre à la récupération. La clé de
     l'entreprise est enveloppée pour la clé publique de cette paire : le
     renouvellement de la clé peut donc la remettre à la récupération aussi,
     sans connaître le code. Utilisé une fois, le code est remplacé. */
  poserRecuperation(entreprise, o) {
    this.sql.exec("INSERT OR REPLACE INTO recuperation (entreprise, rid, preuve, pub, priv, enveloppe, cree) VALUES (?, ?, ?, ?, ?, ?, ?)",
      entreprise, o.rid, o.preuveH, o.pub, o.priv, o.enveloppe, Date.now());
    return { ok: true };
  }
  etatRecuperation(entreprise) {
    const r = this.un("SELECT cree FROM recuperation WHERE entreprise = ?", entreprise);
    return { existe: !!r, cree: r ? r.cree : null };
  }
  recuperation(rid) {
    const r = this.un("SELECT r.priv, r.enveloppe, e.nom AS entrepriseNom FROM recuperation r JOIN entreprise e ON e.id = r.entreprise WHERE r.rid = ? AND e.actif = 1", rid);
    return r || null;
  }
  /* Le mot de passe oublié. La personne doit être gérant ou cabinet de
     l'entreprise de cette clé. Son compte repart à neuf : nouveau mot de
     passe, nouvelle paire de clés, double authentification à refaire ; ses
     accès à d'autres entreprises, fermés par l'ancien mot de passe, sont
     suspendus (on l'y invitera de nouveau). La clé de récupération est
     remplacée par la nouvelle, fournie dans la même requête. */
  async recuperer(rid, preuveH, email, o) {
    const r = this.un("SELECT * FROM recuperation WHERE rid = ?", rid);
    if (!this.essaiPermis("recup:" + rid)) return { erreur: "trop" };
    if (!r || !egal(r.preuve, preuveH)) { this.essaiRate("recup:" + rid); return { erreur: "preuve" }; }
    const a = this.un("SELECT role FROM acces WHERE entreprise = ? AND email = ? AND actif = 1", r.entreprise, email);
    if (!a || !ROLES_DOUBLE[a.role]) { this.essaiRate("recup:" + rid); return { erreur: "personne" }; }
    let suspendus = 0;
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("UPDATE compte SET sel = ?, verif = ?, pub = ?, priv = ?, double = NULL, double_pas = 0, secours = NULL WHERE email = ?",
        o.sel, o.verifH, o.pub, o.priv, email);
      const autres = this.sql.exec("SELECT entreprise FROM acces WHERE email = ? AND entreprise != ? AND actif = 1", email, r.entreprise).toArray();
      suspendus = autres.length;
      this.sql.exec("UPDATE acces SET actif = 0, enveloppe = '' WHERE email = ? AND entreprise != ?", email, r.entreprise);
      this.sql.exec("UPDATE acces SET enveloppe = ? WHERE email = ? AND entreprise = ?", o.enveloppe, email, r.entreprise);
      this.sql.exec("INSERT OR REPLACE INTO recuperation (entreprise, rid, preuve, pub, priv, enveloppe, cree) VALUES (?, ?, ?, ?, ?, ?, ?)",
        r.entreprise, o.nouvelle.rid, o.nouvelle.preuveH, o.nouvelle.pub, o.nouvelle.priv, o.nouvelle.enveloppe, Date.now());
      this.sql.exec("DELETE FROM essai WHERE email IN (?, ?)", email, "recup:" + rid);
      this.sql.exec("DELETE FROM seance WHERE email = ?", email);
    });
    await this.noter(r.entreprise, email, "mot de passe réinitialisé", "avec la clé de récupération, remplacée aussitôt");
    return { ok: true, suspendus: suspendus };
  }

  /* La paire de clés d'un compte qui n'en a pas encore (comptes créés avant
     le 17 décembre 2026). La preuve du mot de passe est exigée. Une clé déjà
     posée ne se remplace pas ici : les enveloppes faites pour elle ne
     s'ouvriraient plus. */
  definirCle(email, verifH, pub, priv) {
    const c = this.un("SELECT * FROM compte WHERE email = ?", email);
    if (!this.essaiPermis(email)) return { erreur: "trop" };
    if (!c || !egal(c.verif, verifH)) { this.essaiRate(email); return { erreur: "mot" }; }
    if (c.pub) return { erreur: "deja" };
    this.sql.exec("UPDATE compte SET pub = ?, priv = ? WHERE email = ?", pub, priv, email);
    return { ok: true };
  }

  /* LE RENOUVELLEMENT DE LA CLÉ DE L'ENTREPRISE (la révocation).

     1. debut : l'appareil du gérant ou du cabinet annonce les empreintes des
        jetons de la nouvelle clé. Les écritures sur l'époque en cours sont
        suspendues (423) : rien ne peut s'y perdre pendant la copie. Les
        autres appareils gardent leurs modifications et les renverront.
     2. l'appareil relit tout, déchiffre, rechiffre avec la nouvelle clé et
        écrit dans l'espace de la nouvelle époque (jetons « attente »).
     3. fin : les enveloppes de la nouvelle clé, une par compte restant,
        fermées pour sa clé publique. D'un seul geste : anciens jetons
        périmés, nouveaux actifs, personne retirée sans accès, invitations
        en attente annulées (elles portaient l'ancienne clé).
     Sans « fin » dans les deux heures, tout reprend comme avant. */
  rotationDebut(entreprise, epoque, o, par) {
    const e = this.un("SELECT * FROM entreprise WHERE id = ?", entreprise);
    if (!e || !e.actif || e.epoque !== epoque) return { erreur: "epoque" };
    if (this.rotationDe(e)) return { erreur: "en-cours" };
    if (this.un("SELECT 1 FROM jeton WHERE empreinte IN (?, ?)", o.commun, o.parc)) return { erreur: "deja" };
    const nouvelle = epoque + 1;
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("DELETE FROM jeton WHERE entreprise = ? AND etat = 'attente'", entreprise);
      this.sql.exec("INSERT INTO jeton (empreinte, entreprise, espace, epoque, etat) VALUES (?, ?, 'commun', ?, 'attente')", o.commun, entreprise, nouvelle);
      this.sql.exec("INSERT INTO jeton (empreinte, entreprise, espace, epoque, etat) VALUES (?, ?, 'parc', ?, 'attente')", o.parc, entreprise, nouvelle);
      this.sql.exec("UPDATE entreprise SET rotation = ? WHERE id = ?", JSON.stringify({ epoque: nouvelle, expire: Date.now() + ROTATION_DUREE, par: par || "" }), entreprise);
    });
    const M = this.sql.exec("SELECT a.email, c.nom, a.role, c.pub FROM acces a JOIN compte c ON c.email = a.email WHERE a.entreprise = ? AND a.actif = 1 ORDER BY c.nom", entreprise).toArray();
    const I = this.un("SELECT count(*) AS n FROM invitation WHERE entreprise = ? AND expire > ?", entreprise, Date.now());
    const R = this.un("SELECT pub FROM recuperation WHERE entreprise = ?", entreprise);
    return { epoque: nouvelle, membres: M, invitations: I ? I.n : 0, recuperation: R ? R.pub : null };
  }
  rotationFin(entreprise, epoque, o) {
    const e = this.un("SELECT * FROM entreprise WHERE id = ?", entreprise);
    const r = this.rotationDe(e);
    if (!r || r.epoque !== epoque) return { erreur: "expire" };
    const retirer = {}, sansCle = {}, env = {};
    (o.retirer || []).forEach(function (x) { retirer[x] = 1; });
    (o.sansCle || []).forEach(function (x) { sansCle[x] = 1; });
    (o.enveloppes || []).forEach(function (x) { env[x.email] = x.enveloppe; });
    const A = this.sql.exec("SELECT email FROM acces WHERE entreprise = ? AND actif = 1", entreprise).toArray();
    for (const a of A) {
      if (!retirer[a.email] && !sansCle[a.email] && !env[a.email]) return { erreur: "incomplet", email: a.email };
    }
    const R = this.un("SELECT 1 FROM recuperation WHERE entreprise = ?", entreprise);
    if (R && !o.recuperation) return { erreur: "incomplet", email: "la clé de récupération" };
    const ancienne = e.epoque;
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("UPDATE jeton SET etat = 'perime', perime_le = ? WHERE entreprise = ? AND etat = 'actif'", Date.now(), entreprise);
      this.sql.exec("UPDATE jeton SET etat = 'actif' WHERE entreprise = ? AND etat = 'attente' AND epoque = ?", entreprise, epoque);
      this.sql.exec("UPDATE entreprise SET epoque = ?, rotation = NULL WHERE id = ?", epoque, entreprise);
      for (const a of A) {
        if (env[a.email] && !retirer[a.email]) this.sql.exec("UPDATE acces SET enveloppe = ? WHERE entreprise = ? AND email = ?", env[a.email], entreprise, a.email);
        else this.sql.exec("UPDATE acces SET actif = 0, enveloppe = '' WHERE entreprise = ? AND email = ?", entreprise, a.email);
      }
      this.sql.exec("DELETE FROM invitation WHERE entreprise = ?", entreprise);
      if (R) this.sql.exec("UPDATE recuperation SET enveloppe = ? WHERE entreprise = ?", o.recuperation, entreprise);
      /* Les jetons périmés depuis plus de trente et un jours ne servent plus
         à rien, pas même à dire « reconnectez-vous ». */
      this.sql.exec("DELETE FROM jeton WHERE etat = 'perime' AND perime_le < ?", Date.now() - 31 * JOUR);
    });
    return { ok: true, ancienne: ancienne };
  }
  rotationAnnuler(entreprise) {
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("DELETE FROM jeton WHERE entreprise = ? AND etat = 'attente'", entreprise);
      this.sql.exec("UPDATE entreprise SET rotation = NULL WHERE id = ?", entreprise);
    });
    return { ok: true };
  }
}

function zoneEU(ns) {
  try { return ns.jurisdiction("eu"); }
  catch (e) {
    /* Seul le simulateur de Cloudflare, sur ordinateur, ignore les zones. */
    if (!/not implemented|jurisdiction/i.test(String((e && e.message) || e))) throw e;
    return ns;
  }
}
function annuaire(env) { const ns = zoneEU(env.ANNUAIRE); return ns.get(ns.idFromName("annuaire")); }
function espaceDe(env, entreprise) { const ns = zoneEU(env.ESPACE); return ns.get(ns.idFromName("ent:" + entreprise)); }

/* LES DOCUMENTS ET LES PHOTOS, DANS R2 (16 décembre 2026). Demande : plus
   de place, pour moins cher. Ce qui pèse (pièces de « Mes documents »,
   fiches des salariés avec leurs photos) va dans le stockage R2 de
   Cloudflare, en Europe, toujours chiffré par l'appareil. Le reste (l'état
   de l'application, les sauvegardes) reste dans le coffre de l'entreprise.
   Sans la liaison DOCS, tout reste dans le coffre : l'application marche
   pareil, en plus cher. */
function cleR2(ent, cle) { return "ent/" + ent + "/" + cle; }
async function docLire(env, ent, cle) {
  if (!env.DOCS) return espaceDe(env, ent).lire(cle);
  const o = await env.DOCS.get(cleR2(ent, cle));
  return o ? o.arrayBuffer() : null;
}
async function docEcrire(env, ent, cle, buf, md) {
  if (!env.DOCS) return espaceDe(env, ent).ecrire(cle, buf, md);
  const cm = {}; Object.keys(md || {}).forEach(function (k) { cm[k] = String(md[k]); });
  await env.DOCS.put(cleR2(ent, cle), buf, { customMetadata: cm });
  await espaceDe(env, ent).noterEnt(ent);
  return true;
}
async function docCorbeille(env, ent, cle, vers) {
  if (!env.DOCS) return espaceDe(env, ent).aLaCorbeille(cle, vers);
  const o = await env.DOCS.get(cleR2(ent, cle));
  if (o) {
    await env.DOCS.put("corbeille/" + ent + "/" + vers, await o.arrayBuffer(),
      { customMetadata: { taille: String(o.size), retire: new Date().toISOString() } });
    await env.DOCS.delete(cleR2(ent, cle));
  }
  return true;
}
async function docCorbeilleLire(env, ent, vers) {
  if (!env.DOCS) return espaceDe(env, ent).lire(vers);
  const o = await env.DOCS.get("corbeille/" + ent + "/" + vers);
  return o ? o.arrayBuffer() : null;
}
async function docLister(env, ent, prefixe, corbeille) {
  if (!env.DOCS) return espaceDe(env, ent).lister(prefixe);
  const base = (corbeille ? "corbeille/" : "ent/") + ent + "/";
  const out = []; let curseur;
  do {
    const L = await env.DOCS.list({ prefix: base + prefixe, cursor: curseur, include: ["customMetadata"] });
    L.objects.forEach(function (o) {
      const md = Object.assign({}, o.customMetadata || {});
      if (md.taille) md.taille = Number(md.taille);
      out.push({ name: o.key.slice(base.length), metadata: md });
    });
    curseur = L.truncated ? L.cursor : undefined;
  } while (curseur);
  return out;
}

async function corpsJSON(request, max) {
  const t = await request.text();
  if (t.length > (max || 65536)) return null;
  try { return JSON.parse(t); } catch (e) { return null; }
}
function memeOrigine(request) {
  const o = request.headers.get("Origin") || "";
  if (!o) return true;
  try { return new URL(o).host === new URL(request.url).host; } catch (e) { return false; }
}

/* Le jeton du partage dit l'entreprise et l'espace (commun ou parc). */
async function quiEstCe(request, env) {
  const jeton = request.headers.get("x-synchro-jeton") || "";
  if (!hex64(jeton)) return null;
  return annuaire(env).duJeton(await empreinte(jeton));
}

/* LES COMPTES.
   GET  /compte/sel?email=        le sel du compte (ou un sel factice)
   POST /compte/connexion         { email, verif } -> nom, accès et enveloppes
   GET  /compte/invitation/ID     l'invitation (enveloppe provisoire)
   POST /compte/invitation/ID     { sel, verif, enveloppe } accepter
   POST /compte/mot/preparer      { email, ancien, code } -> enveloppes, ticket
   POST /compte/mot               { email, ancien, ticket, sel, verif, priv, enveloppes }
   POST /compte/inviter           jeton commun : { id, email, nom, role, enveloppe }
   GET  /compte/equipe            jeton commun : les comptes et invitations
   POST /compte/retirer           jeton commun : { email } (invitation seulement)
   POST /compte/cle               { email, verif, pub, priv } la paire de clés
   POST /compte/rotation/debut    jeton commun : { commun, parc }
   POST /compte/rotation/fin      jeton en attente : { retirer, sansCle, enveloppes }
   POST /compte/rotation/annuler  jeton commun
   POST /compte/double/activer    { email, verif, secret, code } -> codes de secours
   GET  /compte/recuperation/RID  la clé de récupération (enveloppes fermées)
   POST /compte/recuperation/RID  mot de passe oublié, avec la clé de récupération
   GET  /compte/recuperation      jeton commun : existe-t-elle ?
   PUT  /compte/recuperation      jeton commun : en poser une nouvelle
   GET  /compte/journal           jeton commun : le journal (300 lignes, ?avant=N)
   POST /compte/journal           jeton commun : { quoi, detail } une action notée
   POST /compte/sortie            fermer la séance de la personne
   Toutes les adresses à jeton demandent aussi « x-personne » : la séance d'un
   gérant ou du cabinet de l'entreprise.                                      */
async function comptes(request, env, chemin, url) {
  const A = annuaire(env), m = request.method;
  if (chemin === "sel" && m === "GET") {
    const email = emailNet(url.searchParams.get("email"));
    if (!emailOk(email)) return refus(400, "email", "adresse e-mail invalide");
    return repondre({ sel: await A.sel(email) });
  }
  if (chemin === "connexion" && m === "POST") {
    const o = await corpsJSON(request);
    const email = emailNet(o && o.email);
    if (!o || !emailOk(email) || !hex64(o.verif) || (o.code !== undefined && (typeof o.code !== "string" || o.code.length > 20))) return refus(400, "requete", "requête invalide");
    const r = await A.connexion(email, await preuveServeur(env, o.verif, await A.sel(email)), o.code || "");
    if (r.erreur === "trop") return refus(429, "trop", "trop d'essais : attendez un quart d'heure");
    if (r.erreur === "double") return refus(401, "double", "code de l'application d'authentification demandé");
    if (r.erreur === "code") return refus(403, "code", "code incorrect");
    if (r.erreur) return refus(403, "mot", "adresse ou mot de passe incorrect");
    return repondre(r);
  }
  if (chemin === "double/activer" && m === "POST") {
    const o = await corpsJSON(request);
    const email = emailNet(o && o.email);
    const secret = base32Lire(o && o.secret);
    if (!o || !emailOk(email) || !hex64(o.verif) || !secret || secret.length < 20 || secret.length > 64 || typeof o.code !== "string") return refus(400, "requete", "requête invalide");
    const r = await A.activerDouble(email, await preuveServeur(env, o.verif, await A.sel(email)), secret, o.code.trim());
    if (r.erreur === "trop") return refus(429, "trop", "trop d'essais : attendez un quart d'heure");
    if (r.erreur === "deja") return refus(409, "deja", "la double authentification est déjà en place");
    if (r.erreur === "code") return refus(403, "code", "code incorrect : vérifiez l'heure du téléphone et réessayez");
    if (r.erreur) return refus(403, "mot", "adresse ou mot de passe incorrect");
    return repondre(r);
  }
  const mr = /^recuperation\/([0-9a-f]{64})$/.exec(chemin);
  if (mr && m === "GET") {
    const r = await A.recuperation(mr[1]);
    return r ? repondre(r) : refus(404, "recuperation", "clé de récupération inconnue");
  }
  if (mr && m === "POST") {
    const o = await corpsJSON(request);
    const email = emailNet(o && o.email);
    const n = o && o.nouvelle;
    if (!o || !emailOk(email) || !hex64(o.preuve) || !hex64(o.verif) || !b64ok(o.sel, 64) || !pubOk(o.pub) || !b64ok(o.priv) || !b64ok(o.enveloppe)
      || !n || !hex64(n.rid) || !hex64(n.preuve) || !pubOk(n.pub) || !b64ok(n.priv) || !enveloppeOk(n.enveloppe)) return refus(400, "requete", "requête invalide");
    const r = await A.recuperer(mr[1], await empreinte(o.preuve), email, {
      sel: o.sel, verifH: await preuveServeur(env, o.verif, o.sel), pub: o.pub, priv: o.priv, enveloppe: o.enveloppe,
      nouvelle: { rid: n.rid, preuveH: await empreinte(n.preuve), pub: n.pub, priv: n.priv, enveloppe: n.enveloppe },
    });
    if (r.erreur === "trop") return refus(429, "trop", "trop d'essais : attendez un quart d'heure");
    if (r.erreur === "personne") return refus(403, "personne", "cette adresse n'est pas celle d'un gérant ou du cabinet de l'entreprise");
    if (r.erreur) return refus(403, "preuve", "clé de récupération incorrecte");
    return repondre(r);
  }
  const mi = /^invitation\/([0-9a-f]{64})$/.exec(chemin);
  if (mi && m === "GET") {
    const iv = await A.invitation(mi[1]);
    return iv ? repondre(iv) : refus(404, "invitation", "invitation inconnue ou expirée");
  }
  if (mi && m === "POST") {
    const o = await corpsJSON(request);
    if (!o || !hex64(o.verif) || !b64ok(o.sel, 64) || !enveloppeOk(o.enveloppe)) return refus(400, "requete", "requête invalide");
    const cle = pubOk(o.pub) && b64ok(o.priv);
    const r = await A.accepter(mi[1], { sel: o.sel, enveloppe: o.enveloppe, verifH: await preuveServeur(env, o.verif, o.sel),
      pub: cle ? o.pub : null, priv: cle ? o.priv : null });
    if (r.erreur === "invitation") return refus(404, "invitation", "invitation inconnue ou expirée");
    if (r.erreur === "trop") return refus(429, "trop", "trop d'essais : attendez un quart d'heure");
    if (r.erreur) return refus(403, "mot", "mot de passe incorrect");
    return repondre(r);
  }
  if (chemin === "mot/preparer" && m === "POST") {
    const o = await corpsJSON(request);
    const email = emailNet(o && o.email);
    if (!o || !emailOk(email) || !hex64(o.ancien) || (o.code !== undefined && (typeof o.code !== "string" || o.code.length > 20))) return refus(400, "requete", "requête invalide");
    const r = await A.preparerMot(email, await preuveServeur(env, o.ancien, await A.sel(email)), o.code || "");
    if (r.erreur === "trop") return refus(429, "trop", "trop d'essais : attendez un quart d'heure");
    if (r.erreur === "double") return refus(401, "double", "code de l'application d'authentification demandé");
    if (r.erreur === "code") return refus(403, "code", "code incorrect");
    if (r.erreur) return refus(403, "mot", "mot de passe actuel incorrect");
    return repondre(r);
  }
  if (chemin === "mot" && m === "POST") {
    const o = await corpsJSON(request);
    const email = emailNet(o && o.email);
    if (!o || !emailOk(email) || !hex64(o.ancien) || !hex64(o.verif) || !b64ok(o.sel, 64) || !Array.isArray(o.enveloppes)) return refus(400, "requete", "requête invalide");
    if (o.priv !== undefined && !b64ok(o.priv)) return refus(400, "requete", "requête invalide");
    for (const x of o.enveloppes) if (!x || typeof x.entreprise !== "string" || !enveloppeOk(x.enveloppe)) return refus(400, "requete", "requête invalide");
    if (!hex64(o.ticket)) return refus(400, "requete", "requête invalide");
    const r = await A.changerMot(email, await preuveServeur(env, o.ancien, await A.sel(email)), { sel: o.sel, enveloppes: o.enveloppes, priv: o.priv, ticket: o.ticket, verifH: await preuveServeur(env, o.verif, o.sel) });
    if (r.erreur === "trop") return refus(429, "trop", "trop d'essais : attendez un quart d'heure");
    if (r.erreur === "ticket") return refus(403, "ticket", "délai dépassé : recommencez");
    if (r.erreur) return refus(403, "mot", "mot de passe actuel incorrect");
    return repondre(r);
  }
  if (chemin === "sortie" && m === "POST") return repondre(await A.fermerSeancePersonne(request.headers.get("x-personne") || ""));
  if (chemin === "cle" && m === "POST") {
    const o = await corpsJSON(request);
    const email = emailNet(o && o.email);
    if (!o || !emailOk(email) || !hex64(o.verif) || !pubOk(o.pub) || !b64ok(o.priv)) return refus(400, "requete", "requête invalide");
    const r = await A.definirCle(email, await preuveServeur(env, o.verif, await A.sel(email)), o.pub, o.priv);
    if (r.erreur === "trop") return refus(429, "trop", "trop d'essais : attendez un quart d'heure");
    if (r.erreur === "deja") return refus(409, "deja", "ce compte a déjà sa clé");
    if (r.erreur) return refus(403, "mot", "mot de passe incorrect");
    return repondre(r);
  }
  /* La suite demande le jeton commun : seuls le gérant et le cabinet, qui ont
     la clé de l'entreprise, gèrent l'équipe. Le chef de parc n'a que le jeton
     du parc. */
  const q = await quiEstCe(request, env);
  if (q && q.perime) return refus(403, "cle-changee", "la clé de l'entreprise a changé : reconnectez-vous");
  if (!q || q.espace !== "commun") return refus(403, "jeton", "accès refusé");
  /* QUI AGIT (17 décembre 2026). La clé de l'entreprise ne suffit plus pour
     gérer l'équipe : il faut aussi la séance d'une personne qui est gérant ou
     cabinet de cette entreprise. Une clé copiée, sans compte, ne permet ni
     d'inviter, ni de retirer, ni de lire le journal. */
  const qui = await A.personne(request.headers.get("x-personne") || "");
  const role = qui ? await A.role(qui, q.entreprise) : null;
  if (!qui || !ROLES_DOUBLE[role]) return refus(403, "personne", "reconnectez-vous : votre séance a expiré");
  /* Le renouvellement de la clé : voir l'annuaire, « la révocation ». */
  if (chemin === "rotation/fin" && m === "POST") {
    if (!q.attente) return refus(403, "jeton", "accès refusé");
    const o = await corpsJSON(request, 1048576);
    const listeEmails = function (L) { return Array.isArray(L) && L.length <= 500 && L.every(function (x) { return emailOk(emailNet(x)); }); };
    if (!o || !listeEmails(o.retirer) || !listeEmails(o.sansCle) || !Array.isArray(o.enveloppes) || o.enveloppes.length > 500) return refus(400, "requete", "requête invalide");
    for (const x of o.enveloppes) if (!x || !emailOk(emailNet(x.email)) || !enveloppeOk(x.enveloppe)) return refus(400, "requete", "enveloppe invalide");
    if (o.recuperation !== undefined && o.recuperation !== null && !enveloppeOk(o.recuperation)) return refus(400, "requete", "requête invalide");
    const r = await A.rotationFin(q.entreprise, q.epoque, {
      recuperation: o.recuperation || null,
      retirer: o.retirer.map(emailNet), sansCle: o.sansCle.map(emailNet),
      enveloppes: o.enveloppes.map(function (x) { return { email: emailNet(x.email), enveloppe: x.enveloppe }; }),
    });
    if (r.erreur === "incomplet") return refus(409, "incomplet", "il manque l'enveloppe de " + r.email);
    if (r.erreur) return refus(409, "expire", "le renouvellement a expiré : recommencez");
    await A.noter(q.entreprise, qui, "clé de l'entreprise renouvelée",
      (o.retirer.length ? "retiré : " + o.retirer.join(", ") : "sans retrait") + (o.sansCle.length ? " ; sans clé personnelle, accès suspendu : " + o.sansCle.join(", ") : ""));
    /* L'espace ancien : gardé trente et un jours, puis effacé. */
    await espaceDe(env, nsDe(q.entreprise, r.ancienne)).perimer(nsDe(q.entreprise, r.ancienne));
    return repondre({ ok: true });
  }
  if (chemin === "rotation/annuler" && m === "POST") {
    await A.noter(q.entreprise, qui, "renouvellement de la clé annulé", "rien n'a changé");
    return repondre(await A.rotationAnnuler(q.entreprise));
  }
  if (q.attente) return refus(403, "jeton", "accès refusé");
  if (chemin === "rotation/debut" && m === "POST") {
    const o = await corpsJSON(request);
    if (!o || !hex64(o.commun) || !hex64(o.parc) || o.commun === o.parc) return refus(400, "requete", "requête invalide");
    const r = await A.rotationDebut(q.entreprise, q.epoque, { commun: o.commun, parc: o.parc }, String(o.par || "").slice(0, 120));
    if (r.erreur === "en-cours") return refus(409, "en-cours", "un renouvellement de la clé est déjà en cours");
    if (r.erreur) return refus(409, r.erreur, "renouvellement impossible");
    await A.noter(q.entreprise, qui, "renouvellement de la clé commencé", "");
    return repondre(r);
  }
  if (chemin === "equipe" && m === "GET") return repondre(await A.equipe(q.entreprise));
  if (chemin === "recuperation" && m === "GET") return repondre(await A.etatRecuperation(q.entreprise));
  if (chemin === "journal" && m === "GET") {
    const n = Number(url.searchParams.get("avant") || 0);
    return repondre(await A.lireJournal(q.entreprise, n > 0 ? n : 0));
  }
  /* Une action faite dans l'application (la validation d'une fiche), notée
     au nom de la personne de la séance. Le détail est un identifiant, jamais
     un contenu. */
  if (chemin === "journal" && m === "POST") {
    const o = await corpsJSON(request);
    const QUOI = { validation: "fiche de salarié validée", export: "export complet des données", conservation: "données effacées en fin de durée de conservation", restauration: "données remises d'après une copie du serveur" };
    if (!o || !QUOI[o.quoi] || (o.detail !== undefined && !/^[A-Za-z0-9 :._-]{0,80}$/.test(String(o.detail)))) return refus(400, "requete", "requête invalide");
    await A.noter(q.entreprise, qui, QUOI[o.quoi], String(o.detail || ""));
    return new Response(null, { status: 204 });
  }
  if (q.gele) return refus(423, "rotation", "changement de clé en cours : réessayez dans quelques minutes");
  if (chemin === "recuperation" && m === "PUT") {
    const o = await corpsJSON(request);
    if (!o || !hex64(o.rid) || !hex64(o.preuve) || !pubOk(o.pub) || !b64ok(o.priv) || !enveloppeOk(o.enveloppe)) return refus(400, "requete", "requête invalide");
    const r = await A.poserRecuperation(q.entreprise, { rid: o.rid, preuveH: await empreinte(o.preuve), pub: o.pub, priv: o.priv, enveloppe: o.enveloppe });
    await A.noter(q.entreprise, qui, "clé de récupération créée", "la précédente ne sert plus");
    return repondre(r);
  }
  if (chemin === "inviter" && m === "POST") {
    const o = await corpsJSON(request);
    const email = emailNet(o && o.email);
    if (!o || !hex64(o.id) || !emailOk(email) || !nomOk(o.nom) || !ROLES[o.role] || !b64ok(o.enveloppe)) return refus(400, "requete", "requête invalide");
    const r = await A.inviter(q.entreprise, { id: o.id, email: email, nom: o.nom.trim(), role: o.role, enveloppe: o.enveloppe }, qui);
    await A.noter(q.entreprise, qui, "invitation", email + " (" + o.role + ")");
    return repondre(r);
  }
  if (chemin === "retirer" && m === "POST") {
    const o = await corpsJSON(request);
    const email = emailNet(o && o.email);
    if (!emailOk(email)) return refus(400, "requete", "requête invalide");
    const r = await A.retirerAcces(q.entreprise, email);
    if (r.erreur) return refus(409, "rotation", "retirer une personne demande de renouveler la clé de l'entreprise");
    await A.noter(q.entreprise, qui, "invitation annulée", email);
    return repondre(r);
  }
  return refus(404, "chemin", "adresse inconnue");
}

/* L'ADMINISTRATION : créer une entreprise cliente, voir la liste. Le code
   d'administration est la variable secrète ADMIN_CODE ; sans elle, rien. */
async function admin(request, env, chemin) {
  const code = request.headers.get("x-admin") || "";
  const A = annuaire(env);
  /* Dix essais manqués, et l'administration attend un quart d'heure : le
     code ne se devine pas par essais répétés (17 décembre 2026). */
  if (!(await A.essaiPermis("admin:"))) return refus(429, "trop", "trop d'essais : attendez un quart d'heure");
  if (!env.ADMIN_CODE || !code || !egal(await empreinte(code), await empreinte(env.ADMIN_CODE))) {
    await A.essaiRate("admin:");
    return refus(403, "admin", "code d'administration incorrect");
  }
  if (chemin === "entreprises" && request.method === "GET") return repondre(await A.entreprises());
  if (chemin === "clore" && request.method === "POST") {
    const o = await corpsJSON(request);
    if (!o || !/^[0-9a-f-]{36}$/.test(String(o.id || "")) || typeof o.nom !== "string") return refus(400, "requete", "requête invalide");
    const r = await A.clore(o.id, o.nom);
    if (r.erreur === "nom") return refus(409, "nom", "le nom tapé n'est pas exactement celui de l'entreprise");
    if (r.erreur === "deja") return refus(409, "deja", "cette entreprise est déjà close");
    if (r.erreur) return refus(404, "inconnue", "entreprise inconnue");
    for (let e = 0; e <= r.epoque; e++) await espaceDe(env, nsDe(o.id, e)).effacerTout(nsDe(o.id, e));
    return repondre({ ok: true, comptes: r.comptes });
  }
  if (chemin === "entreprise" && request.method === "POST") {
    const o = await corpsJSON(request);
    if (!o || !nomOk(o.nom) || !hex64(o.commun) || !hex64(o.parc) || !Array.isArray(o.invitations) || o.invitations.length > 5) return refus(400, "requete", "requête invalide");
    for (const iv of o.invitations) {
      iv.email = emailNet(iv.email);
      if (!hex64(iv.id) || !emailOk(iv.email) || !nomOk(iv.nom) || !ROLES[iv.role] || !b64ok(iv.enveloppe)) return refus(400, "requete", "invitation invalide");
      iv.nom = iv.nom.trim();
    }
    const r = await A.creerEntreprise({ nom: o.nom.trim(), commun: o.commun, parc: o.parc, invitations: o.invitations });
    if (r.erreur) return refus(409, "deja", "cette clé est déjà enregistrée");
    await A.noter(r.id, "administration", "entreprise créée", o.invitations.map(function (iv) { return iv.email + " (" + iv.role + ")"; }).join(", "));
    return repondre(r);
  }
  return refus(404, "chemin", "adresse inconnue");
}

function heureParis(d) {
  const f = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
  const p = {}; f.formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
  return p.year + "-" + p.month + "-" + p.day + "T" + p.hour;
}

/* LE PARTAGE, même protocole que sur le site de T.E.C : /synchro/etat,
   /synchro/doc/ID, /synchro/sauvegardes, et les mêmes sous /synchro/parc/.

   Pour le renouvellement de la clé (17 décembre 2026), trois adresses de
   plus, où NOM est etat, trousseau, sauvegarde:etat:…, doc:… ou
   corbeille:doc:… :
   GET /synchro/inventaire   tout ce que l'espace garde, nom et taille ;
   GET /synchro/brut/NOM     un bloc tel qu'il est gardé (chiffré) ;
   PUT /synchro/brut/NOM     écrire un bloc, pour le seul jeton « attente » ;
   GET /synchro/trousseau    les clés des époques passées, chiffrées avec la
                             clé en cours : elles servent à relire les
                             documents gardés chiffrés sur l'appareil.      */
const NOM_BRUT = /^(etat|trousseau|sauvegarde:etat:[0-9T:-]+|doc:[0-9a-f]{32}|corbeille:doc:[0-9a-f]{32})$/;
function nomDoc(nom) { return nom.indexOf("doc:") === 0; }
function nomCorbeille(nom) { return nom.indexOf("corbeille:") === 0; }
async function brutLire(env, ns, prefixe, nom) {
  if (nomCorbeille(nom)) return docCorbeilleLire(env, ns, prefixe + nom);
  if (nomDoc(nom)) return docLire(env, ns, prefixe + nom);
  return espaceDe(env, ns).lire(prefixe + nom);
}
async function brutEcrire(env, ns, prefixe, nom, buf) {
  const md = { taille: buf.byteLength, quand: new Date().toISOString() };
  if (nomCorbeille(nom)) {
    if (!env.DOCS) return espaceDe(env, ns).ecrire(prefixe + nom, buf, { taille: buf.byteLength, retire: md.quand }, Date.now() + 30 * JOUR);
    await env.DOCS.put("corbeille/" + ns + "/" + prefixe + nom, buf, { customMetadata: { taille: String(buf.byteLength), retire: md.quand } });
    await espaceDe(env, ns).noterEnt(ns);
    return true;
  }
  if (nomDoc(nom)) return docEcrire(env, ns, prefixe + nom, buf, md);
  const fin = nom.indexOf("sauvegarde:") === 0 ? Date.now() + 31 * JOUR : null;
  return espaceDe(env, ns).ecrire(prefixe + nom, buf, md, fin);
}
async function inventaire(env, ns, prefixe) {
  const E = espaceDe(env, ns), out = [];
  const garde = function (L, debut) {
    L.forEach(function (k) {
      const nom = k.name.slice(debut.length);
      if (NOM_BRUT.test(nom)) out.push({ nom: nom, taille: Number((k.metadata && k.metadata.taille) || 0) });
    });
  };
  const L = await E.lister(prefixe);
  /* Le coffre garde aussi les documents quand R2 manque : la liste du coffre
     les couvre alors. Avec R2, ils sont lus là-bas. */
  garde(env.DOCS ? L.filter(function (k) { return !nomDoc(k.name.slice(prefixe.length)) && !nomCorbeille(k.name.slice(prefixe.length)); }) : L, prefixe);
  if (env.DOCS) {
    garde(await docLister(env, ns, prefixe + "doc:"), prefixe);
    garde(await docLister(env, ns, prefixe + "corbeille:", true), prefixe);
  }
  return out.sort(function (x, y) { return x.nom < y.nom ? -1 : 1; });
}

async function synchro(request, env, chemin) {
  let parc = false;
  if (chemin.indexOf("parc/") === 0) { chemin = chemin.slice(5); parc = true; }
  const q = await quiEstCe(request, env);
  if (q && q.perime) return refus(403, "cle-changee", "la clé de l'entreprise a changé : reconnectez-vous");
  if (!q || (q.espace === "parc") !== parc) return refus(403, "jeton", "accès refusé");
  const ns = nsDe(q.entreprise, q.epoque);
  const E = espaceDe(env, ns), prefixe = parc ? "synchro:parc:" : "synchro:";
  const m = request.method;
  /* Pendant un renouvellement, l'époque en cours se lit, ne s'écrit plus. */
  if (q.gele && m !== "GET") return refus(423, "rotation", "changement de clé en cours : vos modifications partiront dans quelques minutes");
  if (chemin === "inventaire" && m === "GET") return repondre(await inventaire(env, ns, prefixe));
  if (chemin === "trousseau" && m === "GET") {
    const v = await E.lire(prefixe + "trousseau");
    return v ? new Response(v, { headers: BINH }) : new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
  }
  const mb = /^brut\/(.+)$/.exec(chemin);
  if (mb) {
    const nom = decodeURIComponent(mb[1]);
    if (!NOM_BRUT.test(nom)) return refus(404, "chemin", "adresse inconnue");
    if (m === "GET") {
      const v = await brutLire(env, ns, prefixe, nom);
      return v ? new Response(v, { headers: BINH }) : new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
    }
    if (m === "PUT" && q.attente) {
      const corps = await request.arrayBuffer();
      if (corps.byteLength > 25 * 1024 * 1024) return refus(413, "plein", "bloc trop lourd (25 Mo au plus)");
      await brutEcrire(env, ns, prefixe, nom, corps);
      return new Response(null, { status: 204 });
    }
    return refus(405, "methode", "méthode refusée");
  }
  if (chemin === "sauvegardes" && m === "GET") {
    const S = await E.lister(prefixe + "sauvegarde:"), C = await docLister(env, ns, prefixe + "corbeille:", true);
    return repondre(S.concat(C).map(function (k) { return { nom: k.name.slice(prefixe.length), info: k.metadata || {} }; }));
  }
  const ms = /^(sauvegarde:etat:[0-9T:-]+|corbeille:doc:[0-9a-f]{32})$/.exec(chemin);
  if (ms && m === "GET") {
    const v = ms[1].indexOf("corbeille:") === 0 ? await docCorbeilleLire(env, ns, prefixe + ms[1]) : await E.lire(prefixe + ms[1]);
    return v ? new Response(v, { headers: BINH }) : new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
  }
  let cle;
  if (chemin === "etat") cle = prefixe + "etat";
  else {
    const md = /^doc\/([0-9a-f]{32})$/.exec(chemin);
    if (!md) return refus(404, "chemin", "adresse inconnue");
    cle = prefixe + "doc:" + md[1];
  }
  const estEtat = /etat$/.test(cle);
  if (m === "GET") {
    const v = estEtat ? await E.lire(cle) : await docLire(env, ns, cle);
    return v ? new Response(v, { headers: BINH }) : new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
  }
  /* Le jeton « attente » ne sert qu'à la copie (brut) : le partage ordinaire
     n'écrit pas dans une époque qui n'est pas encore en service. */
  if (q.attente) return refus(403, "jeton", "accès refusé");
  if (m === "PUT") {
    const corps = await request.arrayBuffer();
    if (corps.byteLength > 25 * 1024 * 1024) return refus(413, "plein", "fichier trop lourd pour l'espace de partage (25 Mo au plus)");
    const md = { taille: corps.byteLength, quand: new Date().toISOString() };
    if (estEtat) { await E.sauverEtat(prefixe, cle, heureParis(new Date())); await E.ecrire(cle, corps, md); }
    else await docEcrire(env, ns, cle, corps, md);
    return new Response(null, { status: 204 });
  }
  if (m === "DELETE" && !estEtat) {
    await docCorbeille(env, ns, cle, prefixe + "corbeille:" + cle.slice(prefixe.length));
    return new Response(null, { status: 204 });
  }
  return refus(405, "methode", "méthode refusée");
}

/* LES FICHES DES SALARIÉS, même protocole que sur le site de T.E.C. Les
   adresses publiques (la clé, le dépôt, la fiche à signer de nouveau)
   portent l'entreprise dans l'adresse : ?e=IDENTIFIANT. Les autres se
   reconnaissent au jeton commun. */
async function fiches(request, env, chemin, url) {
  const m = request.method;
  const mr = /^resigne\/([0-9a-f]{24})$/.exec(chemin);
  const publique = (chemin === "cle" && m === "GET") || (chemin === "depot" && m === "POST") || (mr && m === "GET") || (chemin === "employeur" && m === "GET");
  let entreprise = null;
  /* Une adresse publique appelée depuis l'application, sans « ?e= » : le
     jeton dit l'entreprise (la page des fiches reçues relit la clé ainsi). */
  if (publique && !url.searchParams.get("e")) {
    const q = await quiEstCe(request, env);
    if (q && !q.perime && !q.attente && q.espace === "commun") entreprise = q.entreprise;
  }
  if (entreprise) { /* reconnue au jeton */ }
  else if (publique) {
    entreprise = String(url.searchParams.get("e") || "");
    if (!/^[0-9a-f-]{36}$/.test(entreprise)) return refus(400, "entreprise", "lien incomplet : l'entreprise manque");
  } else {
    const q = await quiEstCe(request, env);
    if (q && q.perime) return refus(403, "cle-changee", "la clé de l'entreprise a changé : reconnectez-vous");
    if (!q || q.attente || q.espace !== "commun") return refus(403, "jeton", "accès refusé");
    entreprise = q.entreprise;
  }
  const E = espaceDe(env, entreprise);
  if (chemin === "cle" && m === "GET") {
    const pub = await E.lire("fiches:pub");
    return pub ? new Response(pub, { headers: JSONH }) : refus(404, "pas-de-cle", "le lien n'a pas encore été activé par l'entreprise");
  }
  /* CE QUE LA FICHE DIT DE L'EMPLOYEUR (17 décembre 2026). La page publique
     des salariés montre le nom, l'adresse et le contact de leur employeur,
     pour l'information sur leurs données personnelles. Ces quelques lignes
     sont publiques par nature : elles sont gardées en clair. */
  if (chemin === "employeur" && m === "GET") {
    const v = await E.lire("fiches:employeur");
    return v ? new Response(v, { headers: JSONH }) : refus(404, "employeur", "l'employeur n'a pas encore rempli ces lignes");
  }
  if (chemin === "employeur" && m === "PUT") {
    const o = await corpsJSON(request, 4096);
    const champ = function (v) { return typeof v === "string" && v.length <= 200; };
    if (!o || !nomOk(o.nom, 160) || !champ(o.adresse || "") || !champ(o.representant || "") || !champ(o.contact || "")) return refus(400, "requete", "requête invalide");
    const net = { nom: o.nom.trim(), adresse: String(o.adresse || "").trim(), representant: String(o.representant || "").trim(), contact: String(o.contact || "").trim() };
    await E.ecrire("fiches:employeur", new TextEncoder().encode(JSON.stringify(net)).buffer, null);
    return new Response(null, { status: 204 });
  }
  if (chemin === "depot" && m === "POST") {
    const code = request.headers.get("x-fiche-code") || "";
    const garde = await E.lire("fiches:code");
    const g = garde ? new TextDecoder().decode(garde) : "";
    if (!g || !code || !egal(g, await empreinte(code.trim().toUpperCase()))) return refus(403, "code", "le code n'est pas le bon");
    const corps = await request.arrayBuffer();
    if (corps.byteLength > 20 * 1024 * 1024) return refus(413, "plein", "fiche trop lourde (20 Mo au plus)");
    const id = Date.now().toString(36) + "-" + Array.from(crypto.getRandomValues(new Uint8Array(6))).map(function (x) { return x.toString(16).padStart(2, "0"); }).join("");
    let resume = request.headers.get("x-fiche-resume") || "";
    if (resume.length > 900 || !/^[A-Za-z0-9+/=]*$/.test(resume)) resume = "";
    await docEcrire(env, entreprise, "fiches:depot:" + id, corps, { quand: new Date().toISOString(), taille: corps.byteLength, resume: resume });
    return repondre({ ok: true });
  }
  if (mr && m === "GET") {
    const v = await E.lire("fiches:resigne:" + mr[1]);
    return v ? new Response(v, { headers: BINH }) : new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
  }
  if (chemin === "cle" && m === "PUT") {
    const o = await corpsJSON(request);
    if (!o || !o.pub || !hex64(o.code)) return refus(400, "requete", "requête invalide");
    if (o.remplacer !== true && (await E.existe("fiches:pub"))) return refus(409, "deja", "le lien existe déjà");
    await E.ecrire("fiches:pub", new TextEncoder().encode(JSON.stringify({ pub: o.pub })).buffer, null);
    await E.ecrire("fiches:code", new TextEncoder().encode(o.code).buffer, null);
    return new Response(null, { status: 204 });
  }
  if (mr && m === "PUT") {
    const corps = await request.arrayBuffer();
    if (!corps.byteLength || corps.byteLength > 65536) return refus(413, "trop-gros", "fiche trop lourde");
    await E.ecrire("fiches:resigne:" + mr[1], corps, null, Date.now() + 60 * JOUR);
    return new Response(null, { status: 204 });
  }
  if (chemin === "liste" && m === "GET") {
    const L = await docLister(env, entreprise, "fiches:depot:");
    return repondre(L.map(function (k) { const md = k.metadata || {}; return { id: k.name.slice(13), quand: md.quand || "", taille: md.taille || 0, resume: md.resume || "" }; }));
  }
  if (chemin === "corbeille" && m === "GET") {
    const L = await docLister(env, entreprise, "fiches:corbeille:", true);
    return repondre(L.map(function (k) { return { id: k.name.slice(17), info: k.metadata || {} }; }));
  }
  const mc = /^corbeille\/([0-9a-z]+-[0-9a-f]{12})$/.exec(chemin);
  if (mc && m === "GET") {
    const v = await docCorbeilleLire(env, entreprise, "fiches:corbeille:" + mc[1]);
    return v ? new Response(v, { headers: BINH }) : new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
  }
  const md = /^depot\/([0-9a-z]+-[0-9a-f]{12})$/.exec(chemin);
  if (md && m === "GET") {
    const v = await docLire(env, entreprise, "fiches:depot:" + md[1]);
    return v ? new Response(v, { headers: BINH }) : new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
  }
  if (md && m === "DELETE") {
    await docCorbeille(env, entreprise, "fiches:depot:" + md[1], "fiches:corbeille:" + md[1]);
    return new Response(null, { status: 204 });
  }
  return refus(404, "chemin", "adresse inconnue");
}

/* LES EN-TÊTES DE SÉCURITÉ (17 décembre 2026), sur toutes les réponses.
   Pour les pages, la politique de sécurité du contenu : scripts de ce site
   seulement, et ceux écrits dans la page s'ils ont l'empreinte relevée à
   l'assemblage (csp-pages.js) ; aucun affichage dans un autre site ; aucun
   envoi de données ailleurs qu'ici, sauf aux trois services que
   l'application appelle déjà (le relais Légifrance et Judilibre,
   l'assistant, Judilibre en direct). */
const AILLEURS = "https://jurisprudence-recherche.netlify.app https://api.anthropic.com https://api.piste.gouv.fr";
function politiquePage(nom) {
  const h = EMPREINTES_PAGES[nom];
  return [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'" + (h ? " " + h : ""),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "media-src 'self' data: blob:",
    "connect-src 'self' " + AILLEURS,
    "worker-src 'self' blob:",
    "frame-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "manifest-src 'self'",
  ].join("; ");
}
function avecEntetes(r, url) {
  const h = new Headers(r.headers);
  h.set("x-content-type-options", "nosniff");
  h.set("referrer-policy", "no-referrer");
  h.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  h.set("cross-origin-opener-policy", "same-origin");
  h.set("x-frame-options", "DENY");
  h.set("permissions-policy", "camera=(self), microphone=(self), geolocation=(), payment=(), usb=(), interest-cohort=()");
  const type = h.get("content-type") || "";
  if (/text\/html/.test(type)) {
    let nom = url.pathname.split("/").pop() || "index.html";
    if (!/\.html$/.test(nom)) nom += ".html";
    h.set("content-security-policy", politiquePage(nom));
  }
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
}

/* Les pages « .html » servies sans la redirection vers l'adresse sans
   extension (repris du site de T.E.C, 9 décembre 2026). */
async function fichierDuSite(request, env, url) {
  if ((request.method === "GET" || request.method === "HEAD") && /\.html$/.test(url.pathname)) {
    const sans = new URL(url);
    sans.pathname = /(^|\/)index\.html$/.test(url.pathname) ? url.pathname.replace(/index\.html$/, "") : url.pathname.replace(/\.html$/, "");
    const r = await env.ASSETS.fetch(new Request(sans, request));
    if (r.status === 200) return avecEntetes(r, url);
  }
  return avecEntetes(await env.ASSETS.fetch(request), url);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), p = url.pathname;
    const api = p.indexOf("/synchro/") === 0 || p.indexOf("/fiches/") === 0 || p.indexOf("/compte/") === 0 || p.indexOf("/admin/") === 0;
    if (api) {
      if (!memeOrigine(request)) return refus(403, "origine", "origine refusée");
      let r;
      try {
        if (p.indexOf("/synchro/") === 0) r = await synchro(request, env, p.slice(9));
        else if (p.indexOf("/fiches/") === 0) r = await fiches(request, env, p.slice(8), url);
        else if (p.indexOf("/compte/") === 0) r = await comptes(request, env, p.slice(8), url);
        else r = await admin(request, env, p.slice(7));
      } catch (e) {
        /* Le détail de l'erreur reste au serveur : il peut dire des choses
           que le navigateur n'a pas à savoir. */
        console.error("erreur", p, String((e && e.stack) || e));
        r = refus(502, "serveur", "erreur du serveur");
      }
      return avecEntetes(r, url);
    }
    /* Le journal des pages du site de T.E.C n'existe pas ici. */
    if (p === "/journal") return new Response(null, { status: 204 });
    return fichierDuSite(request, env, url);
  },
};
