import { DurableObject } from "cloudflare:workers";

/* LE WORKER DU SITE TEC. (v3, avec le partage : voir plus bas, /synchro)

   Les fichiers du site sont servis tels quels par la liaison ASSETS : pour
   toutes les pages, rien ne change. Ce Worker n'ajoute qu'une seule porte,
   /journal, qui tient le registre des ouvertures du dossier.

   POST /journal (corps JSON {qui}) : la page d'entrée y dépose, à chaque
      ouverture réussie, qui a ouvert (tec ou lea) et quand. C'est au mieux :
      si le dépôt échoue, l'ouverture du dossier n'en souffre pas.

   GET /journal : affiche un champ de mot de passe.

   POST /journal (formulaire, champ mot) : si le mot de passe de l'avocate est
      bon, affiche le registre. Le controle se fait ici, en rejouant le
      déverrouillage de la petite clé du dossier, celle qui est déjà publique
      dans dossier-tec.js. Aucun secret n'est donc écrit dans ce fichier.

   Le registre vit dans l'espace KV lié sous le nom JOURNAL. Tant qu'il n'est
   pas lié, la porte répond sans rien enregistrer, et le site tourne comme
   avant.                                                                     */

/* Le mot de passe qui ouvre le journal est gardé en secret sur le Worker,
   sous le nom JOURNAL_MOT, posé dans le tableau de bord Cloudflare. Il n'est
   donc pas dans ce fichier (le dépôt est public), et la vérification est une
   simple comparaison, sans calcul lourd : le Worker a un temps de calcul
   serré, et une dérivation à six cent mille tours le dépassait, ce qui
   refusait meme le bon mot de passe. */
function egal(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function motValide(mot, env) {
  if (!mot || !env || !env.JOURNAL_MOT) return false;
  return egal(String(mot), String(env.JOURNAL_MOT));
}

function texte(s) {
  return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
  });
}

async function deposer(request, env) {
  /* On n'accepte le dépôt que depuis le site lui-meme. */
  const origine = request.headers.get("Origin") || "";
  const hote = new URL(request.url).host;
  if (origine && new URL(origine).host !== hote) {
    return new Response("", { status: 204 });
  }
  if (!env.JOURNAL) return new Response("", { status: 204 });
  let qui = "?", page = "";
  try {
    const d = await request.json();
    if (d && d.qui) qui = String(d.qui);
    if (d && d.page) page = String(d.page).slice(0, 60).replace(/[^a-z0-9_-]/gi, "");
  } catch (e) {}
  qui = (qui === "tec" || qui === "lea") ? qui : "?";
  const quand = new Date().toISOString();
  const pays = (request.cf && request.cf.country) || "";
  const ip = request.headers.get("CF-Connecting-IP") || "";
  const ua = request.headers.get("User-Agent") || "";
  const cle = "log:" + quand + ":" + Math.random().toString(36).slice(2, 8);
  try {
    /* Six mois, puis la ligne s'efface seule (19 décembre 2026) : l'adresse IP
       et le navigateur sont des données personnelles, et rien ne les retirait. */
    await kvEcrire(env, cle, JSON.stringify({ qui, quand, pays, ip, ua, page }),
      { metadata: { qui, quand, pays, page }, expirationTtl: 183 * 24 * 3600 });
  } catch (e) {}
  return new Response("", { status: 204 });
}

/* LA RÉSERVE, QUAND CLOUDFLARE REFUSE D'ENREGISTRER (10 décembre 2026).

   Le compte gratuit n'accepte que 1 000 enregistrements par jour dans l'espace
   KV. Le 10 décembre vers 14 h, la limite a été atteinte : le parc ne se
   partageait plus, et une fiche de salarié n'a pas pu partir (« la connexion
   a coupé »). Il fallait que rien ne se perde en attendant la nuit.

   Désormais, un enregistrement refusé pour cette raison part dans la réserve,
   un stockage à part (un « Durable Object » avec sa petite base SQLite), qui a
   sa propre limite, cent fois plus haute. La lecture regarde d'abord la
   réserve, puis l'espace KV ; la liste réunit les deux. Dès qu'un
   enregistrement repasse dans l'espace KV, sa copie de réserve est oubliée,
   pour qu'une version ancienne ne cache jamais la nouvelle. Un retrait refusé
   laisse une marque dans la réserve : la donnée n'est plus servie.

   Tout reste chiffré : la réserve garde, comme l'espace KV, des blocs que le
   serveur ne sait pas lire. Une valeur est coupée en morceaux d'un million
   d'octets, une ligne de la base ne pouvant dépasser deux mégaoctets. */
const MORCEAU = 1000000;
export class Reserve extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS fiche (cle TEXT PRIMARY KEY, md TEXT, fin INTEGER, efface INTEGER NOT NULL DEFAULT 0)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS morceau (cle TEXT NOT NULL, n INTEGER NOT NULL, b BLOB, PRIMARY KEY (cle, n))");
    /* D'où vient l'entrée : « copie » (le déménagement) ou « ecrit » (une
       écriture de l'application). Sert à la vérification du déménagement. */
    try { this.sql.exec("ALTER TABLE fiche ADD COLUMN origine TEXT"); } catch (e) { /* déjà là */ }
  }
  ecrire(cle, valeur, md, fin, origine) {
    const u = new Uint8Array(valeur);
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("DELETE FROM morceau WHERE cle = ?", cle);
      for (let i = 0, n = 0; i < u.length || n === 0; i += MORCEAU, n++) {
        this.sql.exec("INSERT INTO morceau (cle, n, b) VALUES (?, ?, ?)", cle, n, u.slice(i, i + MORCEAU).buffer);
      }
      this.sql.exec("INSERT OR REPLACE INTO fiche (cle, md, fin, efface, origine) VALUES (?, ?, ?, 0, ?)", cle, JSON.stringify(md || null), fin || null, origine || "ecrit");
    });
    return true;
  }
  lire(cle) {
    const L = this.sql.exec("SELECT efface FROM fiche WHERE cle = ? AND (fin IS NULL OR fin > ?)", cle, Date.now()).toArray();
    if (!L.length) return { connu: false };
    if (L[0].efface) return { connu: true, valeur: null };
    const M = this.sql.exec("SELECT b FROM morceau WHERE cle = ? ORDER BY n", cle).toArray();
    let total = 0; M.forEach(function (x) { total += x.b ? x.b.byteLength : 0; });
    const out = new Uint8Array(total); let o = 0;
    M.forEach(function (x) { if (x.b) { out.set(new Uint8Array(x.b), o); o += x.b.byteLength; } });
    return { connu: true, valeur: out.buffer };
  }
  /* Le retrait refusé par l'espace KV : une marque, gardée trente et un jours. */
  marquerRetire(cle) {
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("DELETE FROM morceau WHERE cle = ?", cle);
      this.sql.exec("INSERT OR REPLACE INTO fiche (cle, md, fin, efface) VALUES (?, NULL, ?, 1)", cle, Date.now() + 31 * 24 * 3600 * 1000);
    });
    return true;
  }
  oublier(cle) {
    const L = this.sql.exec("SELECT 1 FROM fiche WHERE cle = ?", cle).toArray();
    if (!L.length) return false;
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("DELETE FROM morceau WHERE cle = ?", cle);
      this.sql.exec("DELETE FROM fiche WHERE cle = ?", cle);
    });
    return true;
  }
  /* Par plage de clés, pour que la base se serve de son index au lieu de
     relire toute la table ; dans l'ordre des clés, comme l'espace KV.
     « limite » rend les plus récentes (les dernières dans l'ordre). */
  lister(prefixe, limite) {
    const sql = "SELECT cle, md, fin, efface FROM fiche WHERE cle >= ? AND cle < ? AND (fin IS NULL OR fin > ?) ORDER BY cle" +
      (limite ? " DESC LIMIT " + Math.max(1, Math.floor(limite)) : "");
    const L = this.sql.exec(sql, prefixe, prefixe + "\uffff", Date.now()).toArray();
    if (limite) L.reverse();
    return L.map(function (x) {
      let md = null; try { md = JSON.parse(x.md); } catch (e) {}
      return { name: x.cle, metadata: md, fin: x.fin || null, efface: !!x.efface };
    });
  }
  /* Une valeur présente (pas une marque de retrait), sans la lire. */
  existe(cle) {
    const L = this.sql.exec("SELECT efface FROM fiche WHERE cle = ? AND (fin IS NULL OR fin > ?)", cle, Date.now()).toArray();
    return { connu: L.length > 0, existe: L.length > 0 && !L[0].efface, phase: this.phase ? this.phase() : null };
  }
  /* Tout effacer (la réserve, une fois le déménagement fini). */
  vider() {
    this.ctx.storage.transactionSync(() => { this.sql.exec("DELETE FROM morceau"); this.sql.exec("DELETE FROM fiche"); });
    return true;
  }
  /* Une entrée connue ici, valeur ou marque de retrait, et pas expirée. */
  connait(cle) {
    return this.sql.exec("SELECT 1 FROM fiche WHERE cle = ? AND (fin IS NULL OR fin > ?)", cle, Date.now()).toArray().length > 0;
  }
  ecrireSiAbsent(cle, valeur, md, fin) {
    if (this.connait(cle)) return false;
    this.ecrire(cle, valeur, md, fin, "copie");
    return true;
  }
  /* Les entrées expirées (sauvegardes, corbeille, marques) s'effacent. */
  nettoyer() {
    const t = Date.now();
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("DELETE FROM morceau WHERE cle IN (SELECT cle FROM fiche WHERE fin IS NOT NULL AND fin <= ?)", t);
      this.sql.exec("DELETE FROM fiche WHERE fin IS NOT NULL AND fin <= ?", t);
    });
  }
}

/* LE COFFRE EN EUROPE (10 décembre 2026).

   Demande de T.E.C, pour le RGPD : que les données restent en Europe. Le
   coffre est un Durable Object créé dans la zone « Union européenne »
   (jurisdiction("eu")) : Cloudflare garantit qu'il y est stocké. Toutes les
   écritures y vont désormais, et l'espace KV, qui ne peut pas être déplacé, ne
   reçoit plus rien.

   Le déménagement se fait seul, sans rien perdre, en quatre temps :
   1. « reserve » : chaque donnée de la réserve du 10 décembre est recopiée
      dans le coffre. Elle passe en premier, parce qu'elle est plus récente que
      sa copie de l'espace KV quand les deux existent ;
   2. « kv » : de même pour l'espace KV, si le coffre ne connaît pas déjà la
      donnée (une donnée écrite depuis est plus récente, elle n'est jamais
      remplacée par l'ancienne) ;
   3. « attente » : sept jours où l'on ne touche à rien. L'espace KV et la
      réserve restent intacts, et toute donnée absente du coffre y est encore
      lue : c'est le filet de sécurité ;
   4. « purge » puis « fini » : l'espace KV et la réserve sont vidés. Une
      donnée qu'on y trouverait et que le coffre ignore est d'abord recopiée.
   Pendant tout ce temps, la lecture regarde le coffre d'abord, puis la
   réserve, puis l'espace KV ; un retrait laisse une marque dans le coffre,
   pour qu'une vieille copie ne revienne pas.                               */
const ATTENTE_COFFRE = 7 * 24 * 3600 * 1000;
const LECTURES_PAR_JOUR = 40000;   /* le compte gratuit en permet 100 000 */
export class Coffre extends Reserve {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql.exec("CREATE TABLE IF NOT EXISTS reglage (k TEXT PRIMARY KEY, v TEXT)");
    ctx.blockConcurrencyWhile(async () => {
      if ((await ctx.storage.getAlarm()) === null) await ctx.storage.setAlarm(Date.now() + 2000);
    });
    this.purgerJournal();
  }
  /* LES ANCIENNES LIGNES DU JOURNAL (20 décembre 2026). Demande : les effacer.
     Celles écrites avant le 19 décembre n'avaient pas de date de fin et
     gardaient l'adresse IP et le navigateur sans limite. Elles sont effacées
     une seule fois, ici ; les nouvelles s'effacent seules après six mois. Le
     nombre effacé est gardé, sans aucun contenu, pour le vérifier. Rien d'autre
     n'est touché : seules les clés « log: » sans date de fin. */
  purgerJournal() {
    if (this.reglage("journal-purge")) return;
    const n = this.sql.exec("SELECT count(*) AS n FROM fiche WHERE cle >= 'log:' AND cle < 'log:\uffff' AND fin IS NULL").one().n;
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("DELETE FROM morceau WHERE cle IN (SELECT cle FROM fiche WHERE cle >= 'log:' AND cle < 'log:\uffff' AND fin IS NULL)");
      this.sql.exec("DELETE FROM fiche WHERE cle >= 'log:' AND cle < 'log:\uffff' AND fin IS NULL");
      this.regler("journal-purge", JSON.stringify({ le: new Date().toISOString(), lignes: n }));
    });
  }
  reglage(k) { const L = this.sql.exec("SELECT v FROM reglage WHERE k = ?", k).toArray(); return L.length ? L[0].v : null; }
  regler(k, v) {
    if (v === null || v === undefined) this.sql.exec("DELETE FROM reglage WHERE k = ?", k);
    else this.sql.exec("INSERT OR REPLACE INTO reglage (k, v) VALUES (?, ?)", k, String(v));
  }
  phase() { return this.reglage("phase") || "reserve"; }
  attente() { const a = Number((this.env && this.env.ATTENTE_COFFRE_MS) || 0); return a > 0 ? a : ATTENTE_COFFRE; }
  lire(cle) { const r = super.lire(cle); r.phase = this.phase(); return r; }
  listerTout(prefixe, limite) { return { keys: super.lister(prefixe, limite), phase: this.phase() }; }
  /* La marque de retrait reste tant que l'ancien espace n'est pas vidé. */
  marquerRetire(cle) {
    const fin = this.phase() === "fini" ? Date.now() + 31 * 24 * 3600 * 1000 : null;
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("DELETE FROM morceau WHERE cle = ?", cle);
      this.sql.exec("INSERT OR REPLACE INTO fiche (cle, md, fin, efface) VALUES (?, NULL, ?, 1)", cle, fin);
    });
    return true;
  }
  sante() {
    if (this._sante && Date.now() - this._sante.t < 10000) return this._sante.r;
    const r = this.santeCalculee();
    this._sante = { t: Date.now(), r: r };
    return r;
  }
  santeCalculee() {
    const n = this.sql.exec("SELECT count(*) AS n, sum(efface) AS r FROM fiche").one();
    const t = this.sql.exec("SELECT coalesce(sum(length(b)), 0) AS t FROM morceau").one();
    /* Les dates des derniers enregistrements, sans aucun contenu : l'état
       commun, celui du parc, et les fiches de salariés reçues. */
    const quand = (cle) => {
      const L = this.sql.exec("SELECT md FROM fiche WHERE cle = ? AND efface = 0", cle).toArray();
      try { return L.length ? (JSON.parse(L[0].md) || {}).quand || null : null; } catch (e) { return null; }
    };
    const F = this.sql.exec("SELECT md FROM fiche WHERE cle >= 'fiches:depot:' AND cle < 'fiches:depot:\uffff' AND efface = 0").toArray()
      .map(function (x) { try { return (JSON.parse(x.md) || {}).quand || ""; } catch (e) { return ""; } }).sort();
    let purge = null; try { purge = JSON.parse(this.reglage("journal-purge")); } catch (e) {}
    return { phase: this.phase(), entrees: n.n, journalPurge: purge, retraits: n.r || 0, octets: t.t,
      copieFinie: this.reglage("copie") ? new Date(Number(this.reglage("copie"))).toISOString() : null,
      etatLe: quand("synchro:etat"), parcLe: quand("synchro:parc:etat"),
      fichesEnAttente: F.length, fichesDepuisLe10: F.filter(function (q) { return q >= "2026-12-10"; }) };
  }
  lectureDuJour() {
    const j = new Date().toISOString().slice(0, 10);
    if (this.reglage("jour") !== j) { this.regler("jour", j); this.regler("lus", 0); }
    return Number(this.reglage("lus")) || 0;
  }
  async copierDeKv(k) {
    if (this.connait(k.name)) return;
    const v = await this.env.JOURNAL.get(k.name, { type: "arrayBuffer" });
    this.regler("lus", (Number(this.reglage("lus")) || 0) + 1);
    if (v === null) return;
    this.ecrireSiAbsent(k.name, v, k.metadata || null, k.expiration ? k.expiration * 1000 : null);
  }
  /* LA VÉRIFICATION DU DÉMÉNAGEMENT (10 décembre 2026), en lecture seule.
     Chaque entrée de l'ancien stockage (« kv » ou « reserve ») est comparée
     à celle du coffre : contenu (empreinte SHA-256), informations jointes et
     date d'expiration. Rien n'est modifié ; seuls les noms des entrées qui
     diffèrent sont rendus, jamais leur contenu. */
  async verifier(source, curseur) {
    const t = Date.now();
    if (!curseur) {
      const d = Number(this.reglage("verif:" + source)) || 0;
      if (t - d < 2 * 60 * 1000) return { refuse: "une vérification vient d'être lancée, réessayez dans deux minutes" };
      this.regler("verif:" + source, t); this.regler("verif:" + source + ":n", 0);
    } else {
      /* Une suite de vérification : vingt minutes et quarante lots au plus. */
      const d = Number(this.reglage("verif:" + source)) || 0, n = Number(this.reglage("verif:" + source + ":n")) || 0;
      if (t - d > 20 * 60 * 1000 || n >= 40) return { refuse: "vérification close, relancez-la" };
      this.regler("verif:" + source + ":n", n + 1);
    }
    const sha = async (b) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", b))).map(function (x) { return x.toString(16).padStart(2, "0"); }).join("");
    const out = { source: source, vus: 0, identiques: 0, retires: 0, expires: 0, manquants: [], differents: [], fini: false, curseur: null };
    const comparer = async (nom, v, md, fin) => {
      out.vus++;
      const row = this.sql.exec("SELECT md, fin, efface, origine FROM fiche WHERE cle = ?", nom).toArray()[0];
      if (!row) { out.manquants.push({ nom: nom, taille: v.byteLength }); return; }
      if (row.efface) { out.retires++; return; }
      if (row.fin && row.fin <= t) { out.expires++; return; }
      const c = super.lire(nom).valeur;
      const memeContenu = !!c && (await sha(v)) === (await sha(c));
      const memesInfos = JSON.stringify(md || null) === (row.md || "null");
      const memeFin = (fin || null) === (row.fin || null);
      if (memeContenu && memesInfos && memeFin) out.identiques++;
      else out.differents.push({ nom: nom, ancien: v.byteLength, coffre: c ? c.byteLength : null, memeContenu: memeContenu, memesInfos: memesInfos, memeFin: memeFin, origine: row.origine || "avant" });
    };
    if (source === "kv") {
      const o = { limit: 200 };
      if (curseur) o.cursor = curseur;
      const L = await this.env.JOURNAL.list(o);
      for (const k of L.keys) {
        const v = await this.env.JOURNAL.get(k.name, { type: "arrayBuffer" });
        if (v === null) continue;   /* expirée entre la liste et la lecture */
        await comparer(k.name, v, k.metadata, k.expiration ? k.expiration * 1000 : null);
      }
      out.fini = !!L.list_complete;
      out.curseur = L.list_complete ? null : L.cursor;
    } else if (source === "reserve") {
      const A = this.env.RESERVE.get(this.env.RESERVE.idFromName("tec"));
      for (const k of await A.lister("")) {
        if (k.efface) {
          out.vus++;
          const row = this.sql.exec("SELECT efface FROM fiche WHERE cle = ?", k.name).toArray()[0];
          if (row && row.efface) out.retires++;
          else out.differents.push({ nom: k.name, retraitPerdu: true, origine: row ? "present" : "absent" });
          continue;
        }
        const r = await A.lire(k.name);
        if (r && r.connu && r.valeur) await comparer(k.name, r.valeur, k.metadata, k.fin);
      }
      out.fini = true;
    }
    return out;
  }
  async alarm() {
    const t = Date.now();
    let prochain = t + 24 * 3600 * 1000;
    try { this.nettoyer(); } catch (e) {}
    const env = this.env;
    try {
      const ph = this.phase();
      if (ph === "kv") {
        if (!env.JOURNAL) { this.regler("phase", "attente"); this.regler("copie", t); prochain = t + this.attente(); }
        else if (this.lectureDuJour() >= LECTURES_PAR_JOUR) { prochain = t + 3600 * 1000; }
        else {
          const o = { limit: 500 }, c = this.reglage("curseur");
          if (c) o.cursor = c;
          const L = await env.JOURNAL.list(o);
          for (const k of L.keys) await this.copierDeKv(k);
          if (L.list_complete) {
            this.regler("curseur", null); this.regler("phase", "attente"); this.regler("copie", t);
            prochain = t + this.attente();
          } else { this.regler("curseur", L.cursor); prochain = t + 1000; }
        }
      } else if (ph === "reserve") {
        if (env.RESERVE) {
          const A = env.RESERVE.get(env.RESERVE.idFromName("tec"));
          const L = await A.lister("");
          for (const k of L) {
            if (this.connait(k.name)) continue;
            if (k.efface) { this.marquerRetire(k.name); continue; }
            const r = await A.lire(k.name);
            if (r && r.connu && r.valeur) this.ecrireSiAbsent(k.name, r.valeur, k.metadata, k.fin);
          }
        }
        this.regler("phase", "kv"); prochain = t + 1000;
      } else if (ph === "attente") {
        const c = Number(this.reglage("copie")) || t;
        if (t >= c + this.attente()) { this.regler("phase", "purge"); prochain = t + 1000; }
        else prochain = c + this.attente();
      } else if (ph === "purge") {
        /* La réserve d'abord, plus récente que l'espace KV : ce qu'elle a et
           que le coffre ignore y passe avant toute copie de l'espace KV. */
        if (env.RESERVE && !this.reglage("curseur")) {
          const A = env.RESERVE.get(env.RESERVE.idFromName("tec"));
          for (const k of await A.lister("")) {
            if (this.connait(k.name)) continue;
            if (k.efface) { this.marquerRetire(k.name); continue; }
            const r = await A.lire(k.name);
            if (r && r.connu && r.valeur) this.ecrireSiAbsent(k.name, r.valeur, k.metadata, k.fin);
          }
        }
        if (env.JOURNAL) {
          const o = { limit: 500 }, c = this.reglage("curseur");
          if (c) o.cursor = c;
          const L = await env.JOURNAL.list(o);
          for (const k of L.keys) {
            await this.copierDeKv(k);
            if (this.connait(k.name)) await env.JOURNAL.delete(k.name);
          }
          if (!L.list_complete) { this.regler("curseur", L.cursor); prochain = t + 1000; }
          else { this.regler("curseur", null); this.regler("phase", "verif"); prochain = t + Math.min(5 * 60 * 1000, this.attente()); }
        } else { this.regler("phase", "verif"); prochain = t + 1000; }
      } else if (ph === "verif") {
        /* La liste de l'espace KV peut retarder d'une minute : on revérifie. */
        let reste = 0;
        if (env.JOURNAL) { const L = await env.JOURNAL.list({ limit: 10 }); reste = L.keys.length || (L.list_complete ? 0 : 1); }
        if (reste) { this.regler("phase", "purge"); prochain = t + 1000; }
        else {
          if (env.RESERVE) {
            const A = env.RESERVE.get(env.RESERVE.idFromName("tec"));
            const L = await A.lister("");
            for (const k of L) {
              if (this.connait(k.name)) continue;
              if (k.efface) { this.marquerRetire(k.name); continue; }
              const r = await A.lire(k.name);
              if (r && r.connu && r.valeur) this.ecrireSiAbsent(k.name, r.valeur, k.metadata, k.fin);
            }
            /* Tout ce qui vit dans la réserve est dans le coffre : elle est
               vidée en entier, entrées expirées comprises. */
            await A.vider();
          }
          this.regler("phase", "fini");
          this.sql.exec("UPDATE fiche SET fin = ? WHERE efface = 1 AND fin IS NULL", t + 31 * 24 * 3600 * 1000);
        }
      }
    } catch (e) {
      prochain = t + (estLimite(e) ? 3600 * 1000 : 60 * 1000);
    }
    await this.ctx.storage.setAlarm(prochain);
  }
}
function coffreDe(env) {
  if (!env || !env.COFFRE) return null;
  /* Le coffre est toujours celui de la zone « eu ». Seul le simulateur de
     Cloudflare, sur ordinateur, ne connaît pas les zones : là seulement, on
     prend le coffre sans zone. En ligne, une erreur ici fait échouer la
     requête : jamais on ne retombe en silence sur un stockage vide. */
  let ns;
  try { ns = env.COFFRE.jurisdiction("eu"); }
  catch (e) {
    if (!/not implemented in workerd/i.test(String((e && e.message) || e))) throw e;
    ns = env.COFFRE;
  }
  return ns.get(ns.idFromName("tec"));
}
function reserveDe(env) {
  try { return env.RESERVE ? env.RESERVE.get(env.RESERVE.idFromName("tec")) : null; } catch (e) { return null; }
}
function estLimite(e) { return /limit|quota|exceed|429/i.test(String((e && e.message) || e || "")); }
function enType(buf, type) {
  if (type === "arrayBuffer") return buf;
  if (type === "stream") return new Response(buf).body;
  return new TextDecoder().decode(buf);
}
function enOctets(valeur) {
  return typeof valeur === "string" ? new TextEncoder().encode(valeur).buffer : valeur;
}
/* L'ancien chemin : réserve, puis espace KV. Il ne sert plus qu'à lire ce que
   le coffre n'a pas encore recopié, ou si le coffre n'est pas lié. */
async function ancienLire(env, cle, type) {
  const R = reserveDe(env);
  if (R) {
    try {
      const r = await R.lire(cle);
      if (r && r.connu) return r.valeur === null ? null : enType(r.valeur, type);
    } catch (e) { /* la réserve muette : on lit l'espace KV */ }
  }
  return type ? env.JOURNAL.get(cle, { type: type }) : env.JOURNAL.get(cle);
}
async function kvLire(env, cle, type) {
  const C = coffreDe(env);
  if (C) {
    const r = await C.lire(cle);
    if (r.connu) return r.valeur === null ? null : enType(r.valeur, type);
    if (r.phase === "fini") return null;
  }
  return ancienLire(env, cle, type);
}
/* Savoir si une donnée existe, sans la rapatrier (les sauvegardes). */
async function kvExiste(env, cle) {
  const C = coffreDe(env);
  if (C) {
    const r = await C.existe(cle);
    if (r.connu) return r.existe;
    if (r.phase === "fini") return false;
  }
  const s = await ancienLire(env, cle, "stream");
  if (s) { try { await s.cancel(); } catch (e) {} return true; }
  return false;
}
async function kvEcrire(env, cle, valeur, opts) {
  const C = coffreDe(env);
  const md = (opts && opts.metadata) || null;
  const fin = opts && opts.expirationTtl ? Date.now() + opts.expirationTtl * 1000 : null;
  if (C) { await C.ecrire(cle, enOctets(valeur), md, fin); return; }
  const R = reserveDe(env);
  try {
    await env.JOURNAL.put(cle, valeur, opts);
  } catch (e) {
    if (!R || !estLimite(e)) throw e;
    try { await R.ecrire(cle, enOctets(valeur), md, fin); } catch (e2) { throw e; }
    return;
  }
  if (R) { try { await R.oublier(cle); } catch (e) {} }
}
async function kvRetirer(env, cle) {
  const C = coffreDe(env);
  if (C) { await C.marquerRetire(cle); return; }
  const R = reserveDe(env);
  try {
    await env.JOURNAL.delete(cle);
  } catch (e) {
    if (!R || !estLimite(e)) throw e;
    try { await R.marquerRetire(cle); } catch (e2) { throw e; }
    return;
  }
  if (R) { try { await R.oublier(cle); } catch (e) {} }
}
async function ancienLister(env, prefixe) {
  const L = await env.JOURNAL.list({ prefix: prefixe });
  const R = reserveDe(env);
  if (!R) return L.keys;
  let D = [];
  try { D = await R.lister(prefixe); } catch (e) { return L.keys; }
  const parNom = new Map();
  L.keys.forEach(function (k) { parNom.set(k.name, k); });
  D.forEach(function (k) { if (k.efface) parNom.delete(k.name); else parNom.set(k.name, { name: k.name, metadata: k.metadata }); });
  return Array.from(parNom.values());
}
async function kvLister(env, prefixe, limite) {
  const C = coffreDe(env);
  let keys;
  if (C) {
    const r = await C.listerTout(prefixe, limite);
    const parNom = new Map();
    /* Tant que la copie n'est pas finie, l'ancien stockage peut avoir ce que le
       coffre n'a pas encore. Ensuite, il n'a plus rien de neuf (plus rien n'y
       est écrit) : on ne l'interroge plus, sa liste étant limitée à 1 000
       appels par jour. */
    if (r.phase === "reserve" || r.phase === "kv") (await ancienLister(env, prefixe)).forEach(function (k) { parNom.set(k.name, k); });
    r.keys.forEach(function (k) { if (k.efface) parNom.delete(k.name); else parNom.set(k.name, { name: k.name, metadata: k.metadata }); });
    keys = Array.from(parNom.values());
  } else keys = await ancienLister(env, prefixe);
  /* Le journal des accès n'en montre que les plus récentes. */
  if (limite && keys.length > limite) keys = keys.sort(function (a, b) { return a.name < b.name ? 1 : -1; }).slice(0, limite);
  return { keys: keys };
}

const NOMS = { tec: "TEC (direction)", lea: "Léa", "?": "inconnu" };

/* Le nom lisible d'une page. Les plus courantes ont leur libellé ; les autres
   sont rendues telles quelles, les traits d'union devenant des espaces. */
const PAGES = {
  index: "Accueil", gerer: "Gérer", auditer: "Audit (catalogue)", audit: "Audit",
  documents: "Documents produits", "mes-documents": "Mes documents",
  questions: "Mes 5 questions à poser", agenda: "Agenda social", registre: "Registre du personnel",
  flotte: "Flotte", "conformite-transport": "Tachygraphe et cartes conducteurs",
  "controle-urssaf": "Contrôle URSSAF", "contrats-transport": "Contrats transport",
  forfait: "Forfait en jours", heures: "Heures", visites: "Visites médicales",
  equipe: "Comité social et économique", recherche: "Recherche", parcours: "Parcours",
  "notes-service": "Notes de service", contraventions: "Contraventions",
  sanctions: "Sanctions", courriers: "Courriers", bdese: "BDESE", duerp: "DUERP",
  egalite: "Égalité professionnelle", minima: "Minima conventionnels",
};
function joliPage(p) {
  if (!p) return "";
  if (PAGES[p]) return PAGES[p];
  const s = String(p).replace(/-/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function cadre(corps) {
  return '<!doctype html><html lang="fr"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>Journal des accès - SARL TEC</title><style>' +
    ':root{color-scheme:light}' +
    'body{margin:0;background:#f5f5f6;color:#1a1a1a;' +
    'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;' +
    'padding:24px 16px}' +
    '.boite{max-width:760px;margin:0 auto;background:#fff;border:1px solid #e3e3e6;' +
    'border-radius:12px;padding:20px 18px}' +
    'h1{font-size:19px;margin:0 0 4px;color:#e4324a}' +
    'p.sous{margin:0 0 18px;color:#666;font-size:14px}' +
    'label{display:block;font-size:14px;margin:0 0 6px}' +
    'input[type=password]{width:100%;box-sizing:border-box;padding:12px;font-size:16px;' +
    'border:1px solid #ccc;border-radius:8px}' +
    'button{margin-top:12px;width:100%;padding:12px;font-size:16px;border:0;border-radius:8px;' +
    'background:#e4324a;color:#fff;font-weight:600}' +
    '.err{color:#c01933;font-size:14px;margin:10px 0 0}' +
    'table{width:100%;border-collapse:collapse;font-size:14px}' +
    'th,td{text-align:left;padding:9px 8px;border-bottom:1px solid #ececef;vertical-align:top}' +
    'th{color:#666;font-weight:600;font-size:12px;text-transform:uppercase;letter-spacing:.03em}' +
    'td.qui{font-weight:600}' +
    'a.voir{color:#1a1a1a;text-decoration:none;display:block}a.voir span{color:#e4324a;font-weight:700}' +
    '.vide{color:#777;padding:14px 0}' +
    'a.retour{display:inline-block;margin-top:18px;color:#e4324a;' +
    'text-decoration:none;font-size:15px;font-weight:600}' +
    /* LE RETOUR EST EN HAUT, ET IL RESTE À L'ÉCRAN.

       Relevé le 21 novembre 2026 : le seul lien de retour était au pied de la
       page, sous plus de deux cents lignes. Dans l'application installée, sans
       barre de navigateur, on restait coincé sur le journal et il fallait
       quitter l'application. Le bouton est donc posé au-dessus du titre, et
       il suit le défilement. Celui du bas est gardé. */
    '.haut{position:sticky;top:0;z-index:2;background:#f5f5f6;margin:-24px -16px 14px;padding:12px 16px}' +
    '.haut a{display:block;max-width:760px;margin:0 auto;box-sizing:border-box;padding:13px 16px;' +
    'background:#fff;border:1px solid #d5d5da;border-radius:10px;color:#1a1a1a;' +
    'text-decoration:none;font-size:16px;font-weight:600}' +
    '</style></head><body>' +
    '<div class="haut"><a href="/">&larr; Retour à l\'application</a></div>' +
    '<div class="boite">' + corps +
    '<a class="retour" href="/">&larr; Retour à l\'application</a>' +
    '</div></body></html>';
}

function pageMot(erreur) {
  return cadre(
    '<h1>Journal des accès</h1>' +
    '<p class="sous">Les ouvertures du dossier TEC. Tapez votre mot de passe pour voir la liste.</p>' +
    '<form method="post" action="/journal">' +
    '<label for="mot">Mot de passe</label>' +
    '<input type="password" id="mot" name="mot" autofocus autocomplete="off">' +
    '<button type="submit">Voir le journal</button>' +
    (erreur ? '<p class="err">' + texte(erreur) + '</p>' : '') +
    '</form>');
}

/* L'heure est montrée à l'heure de la France (Europe/Paris), qui suit seule
   l'heure d'été et l'heure d'hiver : l'horodatage est gardé en UTC, mais
   affiché dans le fuseau de la France. */
function dateLisible(iso) {
  try {
    const d = new Date(iso);
    const parts = new Intl.DateTimeFormat("fr-FR", {
      timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric",
      hour: "2-digit", minute: "2-digit", hour12: false,
    }).formatToParts(d);
    const g = function (t) { var x = parts.find(function (p) { return p.type === t; }); return x ? x.value : ""; };
    return g("day") + "/" + g("month") + "/" + g("year") + " à " + g("hour") + "h" + g("minute");
  } catch (e) { return iso; }
}

async function pageJournal(env) {
  if (!env.JOURNAL) {
    return cadre('<h1>Journal des accès</h1><p class="vide">Le registre n\'est pas encore configuré.</p>');
  }
  const liste = await kvLister(env, "log:", 1000);
  const lignes = liste.keys.map(function (k) { return k.metadata || {}; })
    .filter(function (m) { return m.quand; })
    .sort(function (a, b) { return a.quand < b.quand ? 1 : -1; });
  const ouvertures = lignes.filter(function (m) { return !m.page; }).length;
  const vues = lignes.length - ouvertures;
  let corps = '<h1>Journal des accès</h1><p class="sous">' + ouvertures +
    ' ouverture' + (ouvertures > 1 ? 's' : '') + ' du dossier, ' + vues +
    ' page' + (vues > 1 ? 's' : '') + ' consultée' + (vues > 1 ? 's' : '') + '. Touchez une ligne pour voir ce qui a été modifié.</p>';
  if (!lignes.length) {
    corps += '<p class="vide">Rien d\'enregistré pour l\'instant.</p>';
  } else {
    corps += '<table><thead><tr><th>Qui</th><th>Quand</th><th>Quoi</th><th>Pays</th></tr></thead><tbody>';
    /* UNE LIGNE MÈNE AUX CHANGEMENTS (24 décembre 2026). Demande : toucher une
       ligne et voir ce qui a été modifié. Le serveur ne lit pas les données :
       le lien ouvre la page de l'historique, dans l'application, avec la
       personne et le moment (de cette ligne à sa ligne suivante). La page lit
       les modifications notées par les appareils, chiffrées. */
    const suivante = {};
    corps += lignes.map(function (m, i) {
      const quoi = m.page ? joliPage(m.page) : "Ouverture du dossier";
      const jusqua = suivante[m.qui] || "";
      suivante[m.qui] = m.quand;
      const lien = "/historique.html#q=" + encodeURIComponent(m.qui || "?") + "&de=" + encodeURIComponent(m.quand) +
        (jusqua ? "&a=" + encodeURIComponent(jusqua) : "");
      return '<tr><td class="qui">' + texte(NOMS[m.qui] || m.qui || "inconnu") +
        '</td><td>' + texte(dateLisible(m.quand)) +
        '</td><td><a class="voir" href="' + texte(lien) + '">' + texte(quoi) + ' <span>&rsaquo;</span></a>' +
        '</td><td>' + texte(m.pays || "") + '</td></tr>';
    }).join("");
    corps += '</tbody></table>';
  }
  return cadre(corps);
}

const HTML = { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" };

async function journal(request, env) {
  if (request.method === "POST") {
    const ct = request.headers.get("content-type") || "";
    if (ct.indexOf("application/json") >= 0) {
      return deposer(request, env);
    }
    /* Sinon c'est l'envoi du formulaire de lecture. */
    let mot = "";
    try { const f = await request.formData(); mot = f.get("mot") || ""; } catch (e) {}
    if (!env || !env.JOURNAL_MOT) {
      return new Response(pageMot("Le journal n'est pas encore configuré."), { status: 503, headers: HTML });
    }
    if (motValide(mot, env)) {
      return new Response(await pageJournal(env), { headers: HTML });
    }
    return new Response(pageMot("Ce mot de passe n'ouvre pas le journal."), { status: 401, headers: HTML });
  }
  return new Response(pageMot(""), { headers: HTML });
}

/* LE PARTAGE ENTRE LE CABINET ET T.E.C. (ajouté le 24 novembre 2026)

   synchro.js, sur chaque page, envoie ici les données de l'application et les
   documents, chiffrés sur l'appareil avec la clé du dossier. Ce Worker ne fait
   que les garder : il ne peut pas les lire.

   GET|PUT /synchro/etat          l'état commun (toutes les données, un bloc)
   GET|PUT|DELETE /synchro/doc/X  un document

   L'accès. Chaque appel porte un jeton tiré de la clé du dossier : seul un
   appareil qui a ouvert le dossier avec le mot de passe peut le calculer. Le
   premier jeton reçu est retenu (son empreinte seule est gardée, sous
   synchro:empreinte) ; tout autre est ensuite refusé. Le dépôt étant public,
   aucun secret n'est écrit dans ce fichier.

   Les refus de Cloudflare (espace plein, limite d'enregistrements du jour)
   sont rendus avec un message clair, que synchro.js affiche à l'écran.     */

const JSONH = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
function erreurSynchro(statut, code, message) {
  return new Response(JSON.stringify({ erreur: code, message: message }), { status: statut, headers: JSONH });
}

async function empreinte(texte) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texte));
  return Array.from(new Uint8Array(h)).map(function (x) { return x.toString(16).padStart(2, "0"); }).join("");
}

function refusCloudflare(e) {
  const m = String((e && e.message) || e || "");
  if (/limit|quota|exceed|429/i.test(m)) {
    return erreurSynchro(507, "limite", "limite d'enregistrements du jour atteinte chez Cloudflare (" + m.slice(0, 120) + ")");
  }
  if (/too large|size|storage/i.test(m)) {
    return erreurSynchro(507, "plein", "espace de partage plein ou fichier trop lourd (" + m.slice(0, 120) + ")");
  }
  return erreurSynchro(502, "kv", "enregistrement impossible (" + m.slice(0, 120) + ")");
}

/* LES SAUVEGARDES ET LA CORBEILLE (5 décembre 2026).

   Le 4 décembre 2026, des fiches de salariés et 193 documents ont été
   effacés pour tous, et rien ne permettait de revenir en arrière : le
   serveur ne gardait que la dernière version. Désormais :
   - l'état commun est copié avant d'être remplacé, une fois par jour (gardé
     trente jours) et une fois par heure (gardé deux jours) ;
   - un document retiré, ou une fiche de salarié rangée, passe d'abord à la
     corbeille, où il reste trente jours.
   Tout reste chiffré : le serveur garde des copies qu'il ne sait pas lire. */
const JOUR = 24 * 3600;
function heureParis(d) {
  /* AAAA-MM-JJTHH, à l'heure de Paris. */
  const f = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
  const p = {}; f.formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
  return p.year + "-" + p.month + "-" + p.day + "T" + p.hour;
}
async function sauverEtat(env, prefixe, cle) {
  try {
    const h = heureParis(new Date()), jour = h.slice(0, 10);
    const cj = prefixe + "sauvegarde:etat:" + jour, ch = prefixe + "sauvegarde:etat:" + h;
    const dejaJour = await kvExiste(env, cj);
    const dejaHeure = await kvExiste(env, ch);
    if (dejaJour && dejaHeure) return;
    const avant = await kvLire(env, cle, "arrayBuffer");
    if (!avant) return;
    const md = { taille: avant.byteLength, quand: new Date().toISOString() };
    if (!dejaJour) await kvEcrire(env, cj, avant, { expirationTtl: 31 * JOUR, metadata: md });
    if (!dejaHeure) await kvEcrire(env, ch, avant, { expirationTtl: 2 * JOUR, metadata: md });
  } catch (e) { /* une sauvegarde manquée n'empêche pas l'enregistrement */ }
}
/* Une erreur ici remonte : le retrait n'a pas lieu si la copie à la corbeille
   n'a pas pu se faire (relecture du 10 décembre 2026). L'appareil réessaiera. */
async function mettreALaCorbeille(env, cle, vers) {
  const v = await kvLire(env, cle, "arrayBuffer");
  if (v) await kvEcrire(env, vers, v, { expirationTtl: 30 * JOUR, metadata: { taille: v.byteLength, retire: new Date().toISOString() } });
}

async function synchro(request, env, chemin) {
  if (!env.JOURNAL) return erreurSynchro(503, "absent", "l'espace de partage n'est pas configuré");
  const origine = request.headers.get("Origin") || "";
  const hote = new URL(request.url).host;
  if (origine && new URL(origine).host !== hote) return erreurSynchro(403, "origine", "origine refusée");

  /* Deux espaces : le commun, et celui du parc (/synchro/parc/...), que le
     chef de parc partage avec T.E.C et le cabinet. Chacun a son jeton. */
  let prefixe = "synchro:", garde_cle = "synchro:empreinte";
  if (chemin.indexOf("parc/") === 0) {
    chemin = chemin.slice(5);
    prefixe = "synchro:parc:";
    garde_cle = "synchro:empreinte-parc";
  }

  const jeton = request.headers.get("x-synchro-jeton") || "";
  if (!/^[0-9a-f]{64}$/.test(jeton)) return erreurSynchro(403, "jeton", "accès refusé");
  const recu = await empreinte(jeton);
  let garde = null;
  try { garde = await kvLire(env, garde_cle); } catch (e) { return refusCloudflare(e); }
  if (!garde) {
    try { await kvEcrire(env, garde_cle, recu); } catch (e) { return refusCloudflare(e); }
  } else if (!egal(garde, recu)) {
    return erreurSynchro(403, "jeton", "accès refusé");
  }

  /* LES SAUVEGARDES (5 décembre 2026). Lecture seule, avec le même jeton. */
  if (chemin === "sauvegardes" && request.method === "GET") {
    try {
      const S = await kvLister(env, prefixe + "sauvegarde:");
      const C = await kvLister(env, prefixe + "corbeille:");
      const liste = S.keys.concat(C.keys).map(function (k) { return { nom: k.name.slice(prefixe.length), info: k.metadata || {} }; });
      return new Response(JSON.stringify(liste), { headers: JSONH });
    } catch (e) { return refusCloudflare(e); }
  }
  const ms = /^(sauvegarde:etat:[0-9T:-]+|corbeille:doc:[0-9a-f]{32})$/.exec(chemin);
  if (ms && request.method === "GET") {
    try {
      const v = await kvLire(env, prefixe + ms[1], "arrayBuffer");
      if (!v) return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
      return new Response(v, { headers: { "content-type": "application/octet-stream", "cache-control": "no-store" } });
    } catch (e) { return refusCloudflare(e); }
  }

  let cle;
  if (chemin === "etat") cle = prefixe + "etat";
  else {
    const m = /^doc\/([0-9a-f]{32})$/.exec(chemin);
    if (!m) return erreurSynchro(404, "chemin", "adresse inconnue");
    cle = prefixe + "doc:" + m[1];
  }

  const methode = request.method;
  try {
    if (methode === "GET") {
      const v = await kvLire(env, cle, "arrayBuffer");
      if (!v) return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
      return new Response(v, { headers: { "content-type": "application/octet-stream", "cache-control": "no-store" } });
    }
    if (methode === "PUT") {
      const corps = await request.arrayBuffer();
      if (corps.byteLength > 25 * 1024 * 1024) return erreurSynchro(413, "plein", "fichier trop lourd pour l'espace de partage (25 Mo au plus)");
      /* LA SAUVEGARDE DE L'ÉTAT (5 décembre 2026). Avant d'être remplacé,
         l'état est gardé : une copie par jour, trente jours, et une copie par
         heure, deux jours. Une perte peut ainsi être annulée. */
      if (/etat$/.test(cle)) await sauverEtat(env, prefixe, cle);
      await kvEcrire(env, cle, corps, { metadata: { taille: corps.byteLength, quand: new Date().toISOString() } });
      return new Response(null, { status: 204 });
    }
    if (methode === "DELETE" && !/etat$/.test(cle)) {
      /* Un document retiré passe d'abord à la corbeille, trente jours. */
      await mettreALaCorbeille(env, cle, prefixe + "corbeille:" + cle.slice(prefixe.length));
      await kvRetirer(env, cle);
      return new Response(null, { status: 204 });
    }
  } catch (e) {
    return refusCloudflare(e);
  }
  return erreurSynchro(405, "methode", "méthode refusée");
}

/* LES FICHES DES SALARIÉS (25 novembre 2026).

   Demande : un lien envoyé dans les groupes WhatsApp, le salarié remplit sa
   fiche sur son téléphone, photos et signature comprises, et T.E.C la reçoit
   dans l'application.

   Le chiffrement se fait dans le téléphone du salarié, avec la clé publique
   que l'application a déposée ici. Seuls T.E.C et le cabinet, qui ont la clé
   privée dans leur dossier, peuvent lire une fiche. Ce Worker ne garde que des
   blocs illisibles.

   GET    /fiches/cle            public : la clé publique (sans le code)
   PUT    /fiches/cle            jeton du dossier : dépose la clé publique et
                                 l'empreinte du code donné aux salariés
   POST   /fiches/depot          public, avec le code : dépose une fiche
   GET    /fiches/liste          jeton : la liste des fiches reçues
   GET    /fiches/depot/ID       jeton : une fiche
   DELETE /fiches/depot/ID       jeton : supprime une fiche                  */
async function jetonDossier(request, env) {
  const jeton = request.headers.get("x-synchro-jeton") || "";
  if (!/^[0-9a-f]{64}$/.test(jeton)) return false;
  const garde = await kvLire(env, "synchro:empreinte");
  return !!garde && egal(garde, await empreinte(jeton));
}
async function fiches(request, env, chemin) {
  if (!env.JOURNAL) return erreurSynchro(503, "absent", "l'espace de partage n'est pas configuré");
  const origine = request.headers.get("Origin") || "";
  const hote = new URL(request.url).host;
  if (origine && new URL(origine).host !== hote) return erreurSynchro(403, "origine", "origine refusée");
  const methode = request.method;
  try {
    if (chemin === "cle" && methode === "GET") {
      const pub = await kvLire(env, "fiches:pub");
      if (!pub) return erreurSynchro(404, "pas-de-cle", "le lien n'a pas encore été activé par l'entreprise");
      return new Response(pub, { headers: JSONH });
    }
    if (chemin === "cle" && methode === "PUT") {
      if (!(await jetonDossier(request, env))) return erreurSynchro(403, "jeton", "accès refusé");
      const o = await request.json();
      if (!o || !o.pub || !/^[0-9a-f]{64}$/.test(o.code || "")) return erreurSynchro(400, "requete", "requête invalide");
      /* UNE CLÉ EN PLACE NE SE REMPLACE PAS (10 décembre 2026). Un appareil qui
         n'a pas encore reçu la clé pouvait, après une coupure réseau, en créer
         une seconde : les fiches en attente devenaient illisibles et le lien
         des salariés était refusé. Seul un remplacement demandé exprès passe. */
      if (o.remplacer !== true && (await kvLire(env, "fiches:pub"))) return erreurSynchro(409, "deja", "le lien existe déjà");
      await kvEcrire(env, "fiches:pub", JSON.stringify({ pub: o.pub }));
      await kvEcrire(env, "fiches:code", o.code);
      return new Response(null, { status: 204 });
    }
    if (chemin === "depot" && methode === "POST") {
      const code = request.headers.get("x-fiche-code") || "";
      const garde = await kvLire(env, "fiches:code");
      if (!garde || !code || !egal(garde, await empreinte(code.trim().toUpperCase()))) {
        return erreurSynchro(403, "code", "le code n'est pas le bon");
      }
      const corps = await request.arrayBuffer();
      if (corps.byteLength > 20 * 1024 * 1024) return erreurSynchro(413, "plein", "fiche trop lourde (20 Mo au plus)");
      const id = Date.now().toString(36) + "-" + Array.from(crypto.getRandomValues(new Uint8Array(6)))
        .map(function (x) { return x.toString(16).padStart(2, "0"); }).join("");
      /* Le résumé (nom, prénom, profil), chiffré lui aussi, voyage dans les
         métadonnées : la liste s'affiche sans télécharger chaque fiche. */
      let resume = request.headers.get("x-fiche-resume") || "";
      if (resume.length > 900 || !/^[A-Za-z0-9+/=]*$/.test(resume)) resume = "";
      await kvEcrire(env, "fiches:depot:" + id, corps, { metadata: { quand: new Date().toISOString(), taille: corps.byteLength, resume: resume } });
      return new Response(JSON.stringify({ ok: true }), { headers: JSONH });
    }
    /* LA FICHE À SIGNER DE NOUVEAU (16 décembre 2026). L'application de T.E.C
       y dépose les réponses d'un salarié, chiffrées chez elle ; le lien envoyé
       au salarié porte le numéro et la clé, que le serveur ne voit jamais. La
       lecture est publique (un paquet illisible sans la clé) ; le dépôt
       demande le jeton du dossier. Gardée soixante jours. */
    const mr = /^resigne\/([0-9a-f]{24})$/.exec(chemin);
    if (mr && methode === "GET") {
      const v = await kvLire(env, "fiches:resigne:" + mr[1], "arrayBuffer");
      if (!v) return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
      return new Response(v, { headers: { "content-type": "application/octet-stream", "cache-control": "no-store" } });
    }
    if (!(await jetonDossier(request, env))) return erreurSynchro(403, "jeton", "accès refusé");
    if (mr && methode === "PUT") {
      const corps = await request.arrayBuffer();
      if (!corps.byteLength || corps.byteLength > 65536) return erreurSynchro(413, "trop-gros", "fiche trop lourde");
      await kvEcrire(env, "fiches:resigne:" + mr[1], corps, { expirationTtl: 60 * 86400 });
      return new Response(null, { status: 204 });
    }
    if (chemin === "liste" && methode === "GET") {
      const L = await kvLister(env, "fiches:depot:");
      return new Response(JSON.stringify(L.keys.map(function (k) {
        const md = k.metadata || {};
        return { id: k.name.slice(13), quand: md.quand || "", taille: md.taille || 0, resume: md.resume || "" };
      })), { headers: JSONH });
    }
    if (chemin === "corbeille" && methode === "GET") {
      const L = await kvLister(env, "fiches:corbeille:");
      return new Response(JSON.stringify(L.keys.map(function (k) { return { id: k.name.slice(17), info: k.metadata || {} }; })), { headers: JSONH });
    }
    const mc = /^corbeille\/([0-9a-z]+-[0-9a-f]{12})$/.exec(chemin);
    if (mc && methode === "GET") {
      const v = await kvLire(env, "fiches:corbeille:" + mc[1], "arrayBuffer");
      if (!v) return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
      return new Response(v, { headers: { "content-type": "application/octet-stream", "cache-control": "no-store" } });
    }
    const m = /^depot\/([0-9a-z]+-[0-9a-f]{12})$/.exec(chemin);
    if (m && methode === "GET") {
      const v = await kvLire(env, "fiches:depot:" + m[1], "arrayBuffer");
      if (!v) return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
      return new Response(v, { headers: { "content-type": "application/octet-stream", "cache-control": "no-store" } });
    }
    if (m && methode === "DELETE") {
      await mettreALaCorbeille(env, "fiches:depot:" + m[1], "fiches:corbeille:" + m[1]);
      await kvRetirer(env, "fiches:depot:" + m[1]);
      return new Response(null, { status: 204 });
    }
  } catch (e) {
    return refusCloudflare(e);
  }
  return erreurSynchro(404, "chemin", "adresse inconnue");
}

/* L'ACCÈS DE LA SOCIÉTÉ MMS (31 décembre 2026).

   Demande : le prestataire qui lit les cartes des camions, la société MMS,
   dépose ses rapports d'infractions dans l'application ; T.E.C les lit, les
   range chez le salarié et prépare la sanction. MMS n'a qu'une porte : déposer,
   et voir l'accusé de réception de ses dépôts. Elle ne lit rien d'autre.

   Le rapport est chiffré dans le navigateur de MMS avec la clé publique des
   fiches (la même que celle des salariés) : seuls T.E.C et le cabinet, qui ont
   la clé privée dans leur dossier, peuvent le lire. Le serveur ne garde que
   des blocs illisibles, la date, la taille et le modèle reconnu ou non.

   PUT  /mms/cle           jeton du dossier : l'empreinte du mot de passe de MMS
   GET  /mms/etat          jeton : l'accès est-il ouvert ?
   POST /mms/entrer        mot de passe de MMS : vérifier qu'il ouvre
   POST /mms/depot         mot de passe de MMS : déposer un rapport chiffré
   GET  /mms/mes-depots    mot de passe de MMS : l'accusé de réception
   GET  /mms/liste         jeton : les rapports en attente
   GET  /mms/depot/ID      jeton : un rapport
   POST /mms/traite/ID     jeton : rapport rangé ; il passe à la corbeille
                           (trente jours) et seul l'accusé « traité » reste.
   DELETE /mms/depot/ID    jeton : dépôt supprimé sans être rangé (un essai,
                           un doublon) ; il passe à la corbeille, trente jours,
                           et disparaît de l'accusé de MMS. */
async function mmsOuvre(request, env) {
  const code = request.headers.get("x-mms-code") || "";
  if (!code || code.length > 200) return false;
  const garde = await kvLire(env, "mms:code");
  return !!garde && egal(garde, await empreinte(code));
}
async function mms(request, env, chemin) {
  if (!env.JOURNAL) return erreurSynchro(503, "absent", "l'espace de partage n'est pas configuré");
  const origine = request.headers.get("Origin") || "";
  const hote = new URL(request.url).host;
  if (origine && new URL(origine).host !== hote) return erreurSynchro(403, "origine", "origine refusée");
  const methode = request.method;
  try {
    if (chemin === "entrer" && methode === "POST") {
      return (await mmsOuvre(request, env)) ? new Response(null, { status: 204 }) : erreurSynchro(403, "code", "mot de passe refusé");
    }
    /* T.E.C et le cabinet déposent aussi, avec le jeton du dossier, par la
       même porte (31 décembre 2026) : le rapport suit la même lecture. */
    if (chemin === "depot" && methode === "POST") {
      const parTec = !(await mmsOuvre(request, env)) && (await jetonDossier(request, env));
      if (!parTec && !(await mmsOuvre(request, env))) return erreurSynchro(403, "code", "mot de passe refusé");
      const corps = await request.arrayBuffer();
      if (!corps.byteLength) return erreurSynchro(400, "vide", "fichier vide");
      if (corps.byteLength > 25 * 1024 * 1024) return erreurSynchro(413, "plein", "fichier trop lourd (25 Mo au plus)");
      const modele = request.headers.get("x-mms-modele") === "2.2.0" ? "2.2.0" : "inconnu";
      const id = Date.now().toString(36) + "-" + Array.from(crypto.getRandomValues(new Uint8Array(6)))
        .map(function (x) { return x.toString(16).padStart(2, "0"); }).join("");
      await kvEcrire(env, "mms:depot:" + id, corps, { metadata: { quand: new Date().toISOString(), taille: corps.byteLength, modele: modele, par: parTec ? "tec" : "mms" } });
      return new Response(JSON.stringify({ id: id }), { headers: JSONH });
    }
    if (chemin === "mes-depots" && methode === "GET") {
      if (!(await mmsOuvre(request, env))) return erreurSynchro(403, "code", "mot de passe refusé");
      const A = (await kvLister(env, "mms:depot:")).keys.map(function (k) { const md = k.metadata || {}; return { id: k.name.slice(10), quand: md.quand || "", taille: md.taille || 0, modele: md.modele || "", etat: "reçu" }; });
      const T = (await kvLister(env, "mms:traite:")).keys.map(function (k) { const md = k.metadata || {}; return { id: k.name.slice(11), quand: md.quand || "", taille: md.taille || 0, modele: md.modele || "", etat: "traité", traite: md.traite || "" }; });
      return new Response(JSON.stringify(A.concat(T).sort(function (a, b) { return a.quand < b.quand ? 1 : -1; })), { headers: JSONH });
    }
    if (!(await jetonDossier(request, env))) return erreurSynchro(403, "jeton", "accès refusé");
    if (chemin === "cle" && methode === "PUT") {
      const o = await request.json();
      if (!o || !/^[0-9a-f]{64}$/.test(o.code || "")) return erreurSynchro(400, "requete", "requête invalide");
      await kvEcrire(env, "mms:code", o.code);
      return new Response(null, { status: 204 });
    }
    if (chemin === "etat" && methode === "GET") {
      return new Response(JSON.stringify({ actif: !!(await kvLire(env, "mms:code")) }), { headers: JSONH });
    }
    if (chemin === "liste" && methode === "GET") {
      return new Response(JSON.stringify((await kvLister(env, "mms:depot:")).keys.map(function (k) {
        const md = k.metadata || {}; return { id: k.name.slice(10), quand: md.quand || "", taille: md.taille || 0, modele: md.modele || "", par: md.par || "mms" };
      })), { headers: JSONH });
    }
    const m = /^(depot|traite)\/([0-9a-z]+-[0-9a-f]{12})$/.exec(chemin);
    if (m && m[1] === "depot" && methode === "GET") {
      const v = await kvLire(env, "mms:depot:" + m[2], "arrayBuffer");
      if (!v) return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
      return new Response(v, { headers: { "content-type": "application/octet-stream", "cache-control": "no-store" } });
    }
    if (m && m[1] === "depot" && methode === "DELETE") {
      await mettreALaCorbeille(env, "mms:depot:" + m[2], "mms:corbeille:" + m[2]);
      await kvRetirer(env, "mms:depot:" + m[2]);
      return new Response(null, { status: 204 });
    }
    if (m && m[1] === "traite" && methode === "POST") {
      const L = (await kvLister(env, "mms:depot:")).keys.filter(function (k) { return k.name === "mms:depot:" + m[2]; });
      if (!L.length) return new Response(null, { status: 204 });
      const md = L[0].metadata || {};
      await mettreALaCorbeille(env, "mms:depot:" + m[2], "mms:corbeille:" + m[2]);
      await kvRetirer(env, "mms:depot:" + m[2]);
      await kvEcrire(env, "mms:traite:" + m[2], "1", { expirationTtl: 400 * JOUR, metadata: { quand: md.quand || "", taille: md.taille || 0, modele: md.modele || "", traite: new Date().toISOString() } });
      return new Response(null, { status: 204 });
    }
  } catch (e) {
    return refusCloudflare(e);
  }
  return erreurSynchro(404, "chemin", "adresse inconnue");
}

/* LES PAGES ET LES FICHIERS DU SITE, PLUS VITE SUR TÉLÉPHONE (9 décembre 2026).

   Relevé ce jour-là : sur un téléphone au signal faible, un bouton de la page
   « Gérer » semblait parfois ne pas répondre. Les boutons marchaient ; c'est
   la page suivante qui tardait, pour deux raisons.

   La redirection. Les liens visent « lettres.html », et l'hébergeur répond par
   une redirection 307 vers « /lettres » : un aller-retour de plus avant même
   de recevoir la page. On sert donc directement la page demandée, sans
   redirection. Si l'adresse sans extension ne répond pas par la page, on rend
   la réponse habituelle.

   Le cache. Chaque script et chaque feuille de style était redemandé au serveur
   à chaque page (« max-age=0 »), une vingtaine de fois par écran. Or les pages
   les appellent avec « ?v=<empreinte du contenu> », que synchroniser.py
   recalcule à chaque mise à jour : un fichier modifié change d'adresse. Le
   téléphone peut donc garder sans risque ceux qui portent cette empreinte. Les
   pages elles-mêmes, et tout fichier appelé sans empreinte, restent redemandés
   à chaque fois : une mise à jour arrive toujours à la page suivante. */
async function fichierDuSite(request, env, url) {
  const lecture = request.method === "GET" || request.method === "HEAD";
  if (lecture && /\.html$/.test(url.pathname)) {
    const sans = new URL(url.toString());
    sans.pathname = /(^|\/)index\.html$/.test(url.pathname)
      ? url.pathname.replace(/index\.html$/, "")
      : url.pathname.replace(/\.html$/, "");
    const r = await env.ASSETS.fetch(new Request(sans.toString(), request));
    if (r.status === 200 || r.status === 304) return r;
    return env.ASSETS.fetch(request);
  }
  const rep = await env.ASSETS.fetch(request);
  if (lecture && rep.status === 200 && /^[0-9a-f]{8}$/.test(url.searchParams.get("v") || "") &&
      /\.(js|css)$/.test(url.pathname)) {
    const h = new Headers(rep.headers);
    h.set("cache-control", "public, max-age=31536000, immutable");
    return new Response(rep.body, { status: rep.status, statusText: rep.statusText, headers: h });
  }
  return rep;
}

/* LES EN-TÊTES DE SÉCURITÉ (19 décembre 2026). Le site ne se laisse pas
   afficher dans la page d'un autre site, le navigateur ne devine pas le type
   d'un fichier, aucune adresse ne part vers un autre site en lien sortant, et
   la connexion reste chiffrée. */
const SECURITE = {
  "strict-transport-security": "max-age=31536000",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "no-referrer",
  "permissions-policy": "geolocation=(), payment=(), usb=()",
};
function securiser(rep) {
  if (!rep || rep.status === 101) return rep;
  const h = new Headers(rep.headers);
  Object.keys(SECURITE).forEach(function (k) { if (!h.has(k)) h.set(k, SECURITE[k]); });
  return new Response(rep.body, { status: rep.status, statusText: rep.statusText, headers: h });
}

export default {
  async fetch(request, env) {
    return securiser(await repondre(request, env));
  },
};
async function repondre(request, env) {
  {
    const url = new URL(request.url);
    if (url.pathname === "/journal") return journal(request, env);
    /* L'état du coffre en Europe, sans aucune donnée : la phase du
       déménagement et le nombre d'entrées. */
    if (url.pathname === "/sante") {
      let C = null;
      try { C = coffreDe(env); } catch (e) { return new Response(JSON.stringify({ coffre: "erreur", message: String((e && e.message) || e).slice(0, 200) }), { headers: JSONH }); }
      let r = { coffre: "absent" };
      const verif = url.searchParams.get("verif");
      if (C && (verif === "kv" || verif === "reserve")) {
        try { r = await C.verifier(verif, url.searchParams.get("curseur") || ""); }
        catch (e) { r = { erreur: String((e && e.message) || e).slice(0, 200) }; }
        return new Response(JSON.stringify(r), { headers: JSONH });
      }
      if (C) { try { r = await C.sante(); r.coffre = "ok"; } catch (e) { r = { coffre: "erreur", message: String((e && e.message) || e).slice(0, 200) }; } }
      return new Response(JSON.stringify(r), { headers: JSONH });
    }
    if (url.pathname.indexOf("/synchro/") === 0) return synchro(request, env, url.pathname.slice(9));
    if (url.pathname.indexOf("/fiches/") === 0) return fiches(request, env, url.pathname.slice(8));
    if (url.pathname.indexOf("/mms/") === 0) return mms(request, env, url.pathname.slice(5));
    return fichierDuSite(request, env, url);
  }
}
