const { chromium } = require('playwright');
const O = require('./outils');
const B = 'http://127.0.0.1:8788';
(async () => {
  const b = await chromium.launch();
  const ctx = async () => { const c = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await c.newPage(); p.setDefaultTimeout(30000); p.on('pageerror', e => console.log('  [erreur page]', e.message)); return p; };
  // 1. admin
  const A = await ctx();
  await A.goto(B + '/admin.html');
  await A.fill('#a-code', 'mauvais'); await A.click('#f-code button'); await A.waitForTimeout(500);
  console.log('code faux ->', await A.textContent('#code-dit'));
  await A.fill('#a-code', 'essai-local-123'); await A.click('#f-code button'); await A.waitForSelector('#zone:not([hidden])');
  await A.fill('#n-nom', 'ESSAI SARL'); await A.fill('#g-nom', 'Paul Gérant'); await A.fill('#g-email', 'g@essai.fr');
  await A.fill('#k-nom', 'MCH'); await A.fill('#k-email', 'k@essai.fr');
  await A.click('#n-ok'); await A.waitForSelector('#liens:not([hidden])');
  const liens = await A.$$eval('#liens-liste input', L => L.map(i => i.value));
  console.log('entreprises ->', (await A.textContent('#ents')).trim());
  await A.screenshot({ path: 'admin.png', fullPage: true });
  // 2. gérant accepte
  const G = await ctx();
  await G.goto(liens[0]); await G.waitForSelector('#e-invitation:not([hidden])');
  console.log('invitation ->', await G.textContent('#i-sous'));
  await G.fill('#i-mot', 'motdepasse-gerant'); await G.fill('#i-mot2', 'motdepasse-gerant'); await G.click('#i-ok');
  console.log('gérant, double authentification mise en place ->', await O.franchir(G, 'g@essai.fr'));
  await G.waitForURL(/index/, { timeout: 60000 }); console.log('gérant entré ->', G.url());
  await G.evaluate(() => localStorage.setItem('profil-entreprise', JSON.stringify({ denomination: 'ESSAI SARL', effectif: 12, siret: '12345678900011' })));
  await G.waitForTimeout(6000); await G.reload(); await G.waitForTimeout(4000);
  // 3. cabinet accepte, doit recevoir le profil
  const K = await ctx();
  await K.goto(liens[1]); await K.waitForSelector('#e-invitation:not([hidden])');
  await K.fill('#i-mot', 'motdepasse-cabinet'); await K.fill('#i-mot2', 'motdepasse-cabinet'); await K.click('#i-ok');
  await O.franchir(K, 'k@essai.fr');
  await K.waitForURL(/index/, { timeout: 60000 }); await K.waitForTimeout(6000);
  console.log('cabinet reçoit ->', await K.evaluate(() => localStorage.getItem('profil-entreprise')));
  // 4. réutiliser le lien
  const X = await ctx(); await X.goto(liens[0]); await X.waitForTimeout(3000); console.log('lien réutilisé ->', await X.textContent('#c-dit'));
  // 5. connexion
  await X.goto(B + '/entrer.html'); await X.fill('#c-email', 'g@essai.fr'); await X.fill('#c-mot', 'faux-mot-de-passe'); await X.click('#c-ok');
  await X.waitForSelector('#c-dit:not([hidden])', { timeout: 60000 }); console.log('mauvais mot ->', await X.textContent('#c-dit'));
  await X.fill('#c-mot', 'motdepasse-gerant'); await X.click('#c-ok');
  await X.waitForSelector('#e-double:not([hidden])'); console.log('code demandé ->', await X.isVisible('#d-code'));
  await X.fill('#d-code', '000000'); await X.click('#d-ok'); await X.waitForSelector('#d-dit:not([hidden])'); console.log('code faux ->', await X.textContent('#d-dit'));
  await O.franchir(X, 'g@essai.fr');
  await X.waitForURL(/index/, { timeout: 60000 }); await X.waitForTimeout(6000);
  console.log('reconnexion, profil ->', await X.evaluate(() => localStorage.getItem('profil-entreprise')), '| nom', await X.evaluate(() => sessionStorage.getItem('seance-nom')));
  // 6. accès équipe : inviter un chef de parc
  await G.goto(B + '/acces.html'); await G.waitForTimeout(2500);
  console.log('équipe ->', (await G.textContent('#liste')).replace(/\s+/g, ' '));
  await G.fill('#v-nom', 'Jean Parc'); await G.fill('#v-email', 'p@essai.fr'); await G.selectOption('#v-role', 'parc'); await G.click('#v-ok');
  await G.waitForSelector('#v-lien:not([hidden])'); const lp = await G.inputValue('#v-lien-i');
  await G.screenshot({ path: 'acces.png', fullPage: true });
  const P = await ctx(); await P.goto(lp); await P.waitForSelector('#e-invitation:not([hidden])');
  await P.fill('#i-mot', 'motdepasse-parc'); await P.fill('#i-mot2', 'motdepasse-parc'); await P.click('#i-ok');
  await P.waitForURL(/parc-tableau/, { timeout: 60000 }); await P.waitForTimeout(5000);
  console.log('chef de parc ->', P.url(), '| voit le profil ?', await P.evaluate(() => localStorage.getItem('profil-entreprise')));
  await P.goto(B + '/registre.html'); await P.waitForTimeout(2000); console.log('chef de parc vers registre ->', P.url());
  // 7. sans séance
  const Z = await ctx(); await Z.goto(B + '/registre.html'); await Z.waitForTimeout(2000); console.log('sans séance ->', Z.url());
  await b.close();
})().catch(e => { console.log('ECHEC', e.message.split('\n')[0], (e.stack.split('\n').find(l => /essais\//.test(l)) || '').trim()); process.exit(1); });
