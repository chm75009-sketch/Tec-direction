const { chromium } = require('playwright');
const O = require('./outils');
const B = 'http://127.0.0.1:8788';
(async () => {
  const b = await chromium.launch();
  const ctx = async () => { const c = await b.newContext(); const p = await c.newPage(); p.setDefaultTimeout(60000); return p; };
  const login = async (p, email, mot) => { await O.login(p, email, mot, 'ESSAI'); };
  const G = await ctx(); await login(G, 'g@essai.fr', 'motdepasse-gerant');
  await G.goto(B + '/registre.html'); await G.waitForTimeout(2000);
  await G.evaluate(() => localStorage.setItem('registre-personnel', JSON.stringify({ salaries: [{ nom: 'DUPONT', pre: 'Jean', emploi: 'Conducteur routier', entree: '2025-01-01' }] })));
  await G.waitForTimeout(8000);
  console.log('gérant garde ->', (await G.evaluate(() => localStorage.getItem('registre-personnel'))).slice(0, 60));
  const K = await ctx(); await login(K, 'k@essai.fr', 'motdepasse-cabinet'); await K.waitForTimeout(8000);
  console.log('cabinet reçoit ->', String(await K.evaluate(() => localStorage.getItem('registre-personnel'))).slice(0, 60));
  await K.goto(B + '/salaries.html'); await K.waitForTimeout(3000);
  console.log('page salariés du cabinet ->', (await K.textContent('#sal-titre').catch(() => '?')));
  await b.close();
})().catch(e => { console.log('ECHEC', e.message.split('\n')[0], (e.stack.split('\n').find(l => /essais\//.test(l)) || '').trim()); process.exit(1); });
