const { chromium } = require('playwright');
const O = require('./outils');
const B = 'http://127.0.0.1:8788';
(async () => {
  const b = await chromium.launch(); const c = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await c.newPage(); p.setDefaultTimeout(60000);
  // La seconde entreprise, où le même cabinet est invité (à lancer après parcours-complet et partage-gerant-cabinet).
  const A = await (await b.newContext()).newPage(); A.setDefaultTimeout(60000);
  await A.goto(B + '/admin.html'); await A.fill('#a-code', 'essai-local-123'); await A.click('#f-code button'); await A.waitForSelector('#zone:not([hidden])');
  await A.fill('#n-nom', 'AUTRE SAS'); await A.fill('#g-nom', 'Anne Autre'); await A.fill('#g-email', 'a@autre.fr');
  await A.fill('#k-nom', 'MCH'); await A.fill('#k-email', 'k@essai.fr');
  await A.click('#n-ok'); await A.waitForSelector('#liens:not([hidden])');
  const liens = await A.$$eval('#liens-liste input', L => L.map(i => i.value));
  const K = await (await b.newContext()).newPage(); K.setDefaultTimeout(60000);
  await K.goto(liens[1]); await K.waitForSelector('#e-invitation:not([hidden])');
  await K.fill('#i-mot', 'motdepasse-cabinet'); if (await K.isVisible('#i-mot2')) await K.fill('#i-mot2', 'motdepasse-cabinet'); await K.click('#i-ok');
  console.log('cabinet rejoint AUTRE SAS ->', await O.franchir(K, 'k@essai.fr', 'AUTRE'), K.url());
  const choix = async () => { await p.waitForSelector('#e-choix:not([hidden])'); return p.$$eval('#choix-liste button', L => L.map(x => x.textContent.trim())); };
  await p.goto(B + '/entrer.html'); await p.fill('#c-email', 'k@essai.fr'); await p.fill('#c-mot', 'motdepasse-cabinet'); await p.click('#c-ok');
  await p.waitForSelector('#e-double:not([hidden])'); await p.fill('#d-code', await O.codeNeuf('k@essai.fr')); await p.click('#d-ok');
  { const L = await choix(); console.log('choix ->', L.join(' | ')); await p.click('#choix-liste button:nth-child(' + (L.findIndex(x => /ESSAI/.test(x)) + 1) + ')'); }
  await p.waitForURL(u => !/entrer/.test(u.toString())); await p.waitForTimeout(7000);
  console.log('ESSAI SARL, registre ->', String(await p.evaluate(() => localStorage.getItem('registre-personnel'))).slice(0, 40));
  await p.evaluate(() => { const F = JSON.parse(localStorage.getItem('flotte-conducteurs') || '{}'); F['dupont-jean'] = { recue: { id: 'mj0abc-0123456789ab', le: '2026-12-15' } }; localStorage.setItem('flotte-conducteurs', JSON.stringify(F)); });
  await p.goto(B + '/salaries.html?g=non&s=dupont-jean'); await p.waitForTimeout(2500);
  await p.click('details.p-fiche > summary'); await p.click('a[data-voir="fiche"]'); await p.waitForTimeout(1000);
  await p.click('.fp-valider'); await p.waitForTimeout(800);
  console.log('validation ->', await p.textContent('.fp-ok'));
  console.log('signée par ->', await p.evaluate(() => JSON.parse(localStorage.getItem('flotte-conducteurs'))['dupont-jean'].validee.par));
  // l'autre entreprise ne voit pas ESSAI SARL
  await p.goto(B + '/entrer.html'); await p.fill('#c-email', 'k@essai.fr'); await p.fill('#c-mot', 'motdepasse-cabinet'); await p.click('#c-ok');
  await p.waitForSelector('#e-double:not([hidden])'); await p.fill('#d-code', await O.codeNeuf('k@essai.fr')); await p.click('#d-ok');
  { const L = await choix(); await p.click('#choix-liste button:nth-child(' + (L.findIndex(x => /AUTRE/.test(x)) + 1) + ')'); }
  await p.waitForURL(u => !/entrer/.test(u.toString())); await p.waitForTimeout(7000);
  console.log('AUTRE SAS, registre ->', await p.evaluate(() => localStorage.getItem('registre-personnel')), '| fiches ->', await p.evaluate(() => localStorage.getItem('flotte-conducteurs')));
  await b.close();
})().catch(e => { console.log('ECHEC', e.message.split('\n')[0], (e.stack.split('\n').find(l => /essais\//.test(l)) || '').trim()); process.exit(1); });
