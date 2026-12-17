// Outils communs aux essais : la porte (connexion, choix de l'entreprise,
// double authentification, sa mise en place) et l'acceptation d'une
// invitation. Les secrets de la double authentification sont gardés dans
// SECRETS (fichier remis à zéro à chaque démarrage du serveur d'essai).
const crypto = require('crypto');
const fs = require('fs');
const SECRETS = process.env.SECRETS_ESSAI || '/tmp/secrets-essai.json';
const B = 'http://127.0.0.1:8788';

function lireSecrets() { try { return JSON.parse(fs.readFileSync(SECRETS, 'utf8')); } catch (e) { return {}; } }
function noterSecret(email, s) { const S = lireSecrets(); S[email] = s; fs.writeFileSync(SECRETS, JSON.stringify(S)); }
function base32(s) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = 0, val = 0; const out = [];
  for (const ch of s.replace(/[^A-Z2-7]/g, '')) { val = (val << 5) | A.indexOf(ch); bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}
function totp(secret, pas) {
  const m = Buffer.alloc(8); m.writeBigUInt64BE(BigInt(pas));
  const h = crypto.createHmac('sha1', base32(secret)).update(m).digest();
  const o = h[19] & 15;
  return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1000000).padStart(6, '0');
}
// Un code neuf : le serveur refuse un pas déjà servi, on attend donc le
// suivant quand il le faut.
const servis = {};
async function codeNeuf(email) {
  const s = lireSecrets()[email];
  let pas = Math.floor(Date.now() / 30000);
  if (servis[email] !== undefined && pas <= servis[email]) {
    await new Promise(r => setTimeout(r, (servis[email] + 1) * 30000 - Date.now() + 500));
    pas = Math.floor(Date.now() / 30000);
  }
  servis[email] = pas;
  return totp(s, pas);
}

// Après « Se connecter » ou « Accepter » : choix, code, mise en place.
async function franchir(p, email, entreprise) {
  for (let i = 0; i < 6; i++) {
    await p.waitForFunction(() => !/entrer/.test(location.pathname) ||
      ['e-choix', 'e-double', 'e-config', 'e-secours'].some(id => !document.getElementById(id).hidden) ||
      !document.getElementById('c-dit').hidden || !document.getElementById('i-dit').hidden, null, { timeout: 90000 });
    if (!/entrer/.test(p.url())) return 'entré';
    if (await p.isVisible('#e-config')) {
      const s = (await p.textContent('#g-secret')).replace(/-/g, '');
      noterSecret(email, s);
      await p.fill('#g-code', await codeNeuf(email)); await p.click('#g-ok');
      await p.waitForSelector('#e-secours:not([hidden])');
      const n = await p.$$eval('#s-liste li', L => L.length);
      if (n !== 10) throw new Error('codes de secours : ' + n);
      await p.click('#s-ok');
      continue;
    }
    if (await p.isVisible('#e-double')) {
      await p.fill('#d-code', await codeNeuf(email)); await p.click('#d-ok');
      await p.waitForFunction(() => document.getElementById('e-double').hidden || !document.getElementById('d-dit').hidden);
      continue;
    }
    if (await p.isVisible('#e-choix')) {
      const b = p.locator('#choix-liste button', { hasText: entreprise || '' }).first();
      await b.click();
      continue;
    }
    if (await p.isVisible('#e-secours')) { await p.click('#s-ok'); continue; }
    return 'refus : ' + ((await p.isVisible('#c-dit')) ? await p.textContent('#c-dit') : await p.textContent('#i-dit'));
  }
  return 'bloqué';
}
async function login(p, email, mot, entreprise) {
  await p.goto(B + '/entrer.html'); await p.fill('#c-email', email); await p.fill('#c-mot', mot); await p.click('#c-ok');
  const r = await franchir(p, email, entreprise);
  if (r === 'entré') await p.waitForTimeout(5000);
  return r;
}
async function accepter(p, lien, email, mot) {
  await p.goto(lien); await p.waitForSelector('#e-invitation:not([hidden])');
  await p.fill('#i-mot', mot); if (await p.isVisible('#i-mot2')) await p.fill('#i-mot2', mot); await p.click('#i-ok');
  const r = await franchir(p, email);
  if (r === 'entré') await p.waitForTimeout(5000);
  return r;
}
module.exports = { B, login, accepter, franchir, totp, codeNeuf, lireSecrets };
