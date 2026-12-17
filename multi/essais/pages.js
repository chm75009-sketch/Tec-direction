// Toutes les pages, ouvertes une à une par le gérant : aucune ne doit être
// gênée par la politique de sécurité, ni lever d'erreur. À lancer après
// parcours-complet.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const O = require('./outils');
const B = O.B;
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await c.newPage(); p.setDefaultTimeout(60000);
  let page = '';
  const csp = [], erreurs = [];
  p.on('console', m => { const t = m.text(); if (/Content Security Policy|Refused to/i.test(t)) csp.push(page + ' : ' + t.slice(0, 220)); });
  p.on('pageerror', e => erreurs.push(page + ' : ' + e.message.slice(0, 200)));
  { const rc = await O.login(p, 'g@essai.fr', 'motdepasse-gerant', 'ESSAI'); console.log('connexion ->', rc); if (rc !== 'entré') throw new Error('connexion impossible : ' + rc); }
  const r = await p.goto(B + '/index.html');
  const h = r.headers();
  console.log('en-têtes ->', ['content-security-policy', 'x-frame-options', 'x-content-type-options', 'referrer-policy', 'strict-transport-security', 'permissions-policy'].map(k => k + (h[k] ? ' oui' : ' NON')).join(', '));
  const L = fs.readdirSync(path.join(__dirname, '..', 'site')).filter(f => /\.html$/.test(f) && !/^(entrer|admin)\.html$/.test(f)).sort();
  for (const f of L) {
    page = f;
    try { await p.goto(B + '/' + f, { waitUntil: 'load' }); await p.waitForTimeout(1200); }
    catch (e) { erreurs.push(f + ' : ' + e.message.split('\n')[0]); }
  }
  console.log('pages ouvertes ->', L.length);
  console.log('refus de la politique ->', csp.length); csp.slice(0, 15).forEach(x => console.log('   ', x));
  console.log('erreurs de page ->', erreurs.length); erreurs.slice(0, 15).forEach(x => console.log('   ', x));
  // Un script injecté dans la page ne doit pas s'exécuter.
  page = 'injection';
  await p.goto(B + '/registre.html'); await p.waitForTimeout(1000);
  const x = await p.evaluate(() => { const s = document.createElement('script'); s.textContent = 'window.__injecte = 1'; document.body.appendChild(s);
    const d = document.createElement('div'); d.innerHTML = '<img src=x onerror="window.__injecte2 = 1">'; document.body.appendChild(d);
    return new Promise(ok => setTimeout(() => ok([window.__injecte, window.__injecte2]), 500)); });
  console.log('script injecté exécuté ? ->', x[0] === 1 ? 'OUI' : 'non', '| attribut injecté exécuté ? ->', x[1] === 1 ? 'OUI' : 'non');
  await b.close();
})().catch(e => { console.log('ECHEC', e.message.split('\n')[0], (e.stack.split('\n').find(l => /essais\//.test(l)) || '').trim()); process.exit(1); });
