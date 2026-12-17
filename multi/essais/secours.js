// La clé de récupération, le changement de mot de passe, la déconnexion et la
// fin de séance après inactivité. À lancer après parcours-complet.
const { chromium } = require('playwright');
const O = require('./outils');
const B = O.B;
(async () => {
  const b = await chromium.launch();
  const ctx = async () => { const c = await b.newContext(); const p = await c.newPage(); p.setDefaultTimeout(90000); p.on('dialog', d => d.accept()); return { c, p }; };
  const noms = async (p) => (JSON.parse(await p.evaluate(() => localStorage.getItem('registre-personnel')) || '{"salaries":[]}').salaries || []).map(s => s.nom).sort().join(',');

  const G = await ctx();
  console.log('connexion ->', await O.login(G.p, 'g@essai.fr', 'motdepasse-gerant', 'ESSAI'));
  await G.p.evaluate(() => localStorage.setItem('registre-personnel', JSON.stringify({ salaries: [{ nom: 'DURAND', pre: 'Anne', emploi: 'Comptable', entree: '2024-03-01' }] })));
  await G.p.waitForTimeout(6000);

  // 1. Créer la clé de récupération.
  await G.p.goto(B + '/acces.html'); await G.p.waitForTimeout(2500);
  console.log('avant ->', await G.p.textContent('#rc-etat'));
  await G.p.click('#rc-ok'); await G.p.waitForSelector('#rc-zone:not([hidden])');
  const R1 = await G.p.textContent('#rc-code');
  console.log('clé de récupération ->', R1.length, 'caractères |', await G.p.textContent('#rc-etat'));

  // 2. Changer de mot de passe.
  await G.p.goto(B + '/mon-compte.html'); await G.p.waitForTimeout(1500);
  await G.p.fill('#m-ancien', 'motdepasse-gerant'); await G.p.fill('#m-neuf', 'nouveau-mot-1234'); await G.p.fill('#m-neuf2', 'nouveau-mot-1234');
  await G.p.click('#m-ok'); await G.p.waitForSelector('#m-l-code:not([hidden])');
  await G.p.fill('#m-code', await O.codeNeuf('g@essai.fr')); await G.p.click('#m-ok');
  await G.p.waitForFunction(() => /changé|Rien|incorrect|pas le bon/.test(document.getElementById('m-dit').textContent));
  console.log('changement ->', await G.p.textContent('#m-dit'));
  const X = await ctx();
  console.log('ancien mot ->', await O.login(X.p, 'g@essai.fr', 'motdepasse-gerant', 'ESSAI'));
  console.log('nouveau mot ->', await O.login(X.p, 'g@essai.fr', 'nouveau-mot-1234', 'ESSAI'), '| registre', await noms(X.p));

  // 3. Retirer le chef de parc : la clé change, la récupération doit suivre.
  await G.p.goto(B + '/acces.html'); await G.p.waitForTimeout(2500);
  await G.p.locator('.p-l', { hasText: 'p@essai.fr' }).locator('button').click();
  await G.p.waitForFunction(() => { const d = document.getElementById('r-dit'); return d && !d.hidden && /n'a plus accès|Rien n'a changé/.test(d.textContent); }, null, { timeout: 180000 });
  console.log('retrait du chef de parc ->', await G.p.textContent('#r-dit'));

  // 4. Mot de passe oublié, avec la clé de récupération.
  const Y = await ctx();
  await Y.p.goto(B + '/entrer.html'); await Y.p.click('#vers-recup');
  await Y.p.fill('#r-email', 'g@essai.fr'); await Y.p.fill('#r-code', 'AAAAA-' + R1.slice(6)); await Y.p.fill('#r-mot', 'recupere-mot-999'); await Y.p.fill('#r-mot2', 'recupere-mot-999');
  await Y.p.click('#r-ok'); await Y.p.waitForSelector('#r-dit:not([hidden])'); console.log('mauvaise clé ->', await Y.p.textContent('#r-dit'));
  await Y.p.fill('#r-email', 'p@essai.fr'); await Y.p.fill('#r-code', R1.toLowerCase());
  await Y.p.click('#r-ok'); await Y.p.waitForFunction(() => !document.getElementById('e-recup').hidden && !document.getElementById('r-dit').hidden && /adresse/.test(document.getElementById('r-dit').textContent)); console.log('adresse du chef de parc ->', await Y.p.textContent('#r-dit'));
  await Y.p.fill('#r-email', 'g@essai.fr'); await Y.p.fill('#r-code', R1.toLowerCase());
  await Y.p.click('#r-ok'); await Y.p.waitForSelector('#e-recup-fin:not([hidden])');
  const R2 = await Y.p.textContent('#rf-code');
  console.log('récupération ->', R2 !== R1 && R2.length === R1.length ? 'nouvelle clé donnée' : 'ANOMALIE', '|', await Y.p.textContent('#rf-dit'));
  await Y.p.click('#rf-ok');
  console.log('connexion au mot récupéré ->', await O.login(Y.p, 'g@essai.fr', 'recupere-mot-999', 'ESSAI'), '| registre', await noms(Y.p));
  const Z = await ctx();
  await Z.p.goto(B + '/entrer.html'); await Z.p.click('#vers-recup');
  await Z.p.fill('#r-email', 'g@essai.fr'); await Z.p.fill('#r-code', R1); await Z.p.fill('#r-mot', 'encore-un-mot-77'); await Z.p.fill('#r-mot2', 'encore-un-mot-77');
  await Z.p.click('#r-ok'); await Z.p.waitForSelector('#r-dit:not([hidden])'); console.log('ancienne clé réutilisée ->', await Z.p.textContent('#r-dit'));
  console.log('mot d\'avant la récupération ->', await O.login(Z.p, 'g@essai.fr', 'nouveau-mot-1234', 'ESSAI'));

  // 5. Fin de séance après inactivité.
  await Y.p.evaluate(() => localStorage.setItem('seance-geste', String(Date.now() - 16 * 60 * 1000)));
  await Y.p.goto(B + '/registre.html'); await Y.p.waitForTimeout(2000);
  console.log('après 16 minutes sans geste ->', Y.p.url().replace(B, ''), '|', await Y.p.textContent('#c-dit').catch(() => ''));
  console.log('clé encore dans la séance ?', await Y.p.evaluate(() => !!sessionStorage.getItem('synchro-cle')));

  // 6. Se déconnecter, puis se déconnecter en effaçant.
  console.log('reconnexion ->', await O.login(Y.p, 'g@essai.fr', 'recupere-mot-999', 'ESSAI'));
  await Y.p.goto(B + '/mon-compte.html'); await Y.p.waitForTimeout(1000);
  await Y.p.click('#sortir'); await Y.p.waitForURL(/entrer/);
  await Y.p.goto(B + '/registre.html'); await Y.p.waitForTimeout(1500);
  console.log('déconnecté, registre ->', Y.p.url().replace(B, ''), '| données restées', !!(await Y.p.evaluate(() => localStorage.getItem('registre-personnel'))));
  console.log('reconnexion ->', await O.login(Y.p, 'g@essai.fr', 'recupere-mot-999', 'ESSAI'));
  await Y.p.goto(B + '/mon-compte.html'); await Y.p.waitForTimeout(1000);
  await Y.p.click('#effacer'); await Y.p.waitForURL(/entrer/); await Y.p.waitForTimeout(1000);
  console.log('effacé ->', await Y.p.evaluate(() => localStorage.length), 'clés locales |', await Y.p.evaluate(() => new Promise(ok => { const r = indexedDB.open('jurisprudence-documents'); r.onupgradeneeded = () => { r.transaction.abort(); ok('base absente'); }; r.onsuccess = () => ok('base présente'); r.onerror = () => ok('base absente'); })));
  await b.close();
})().catch(e => { console.log('ECHEC', e.message.split('\n')[0], (e.stack.split('\n').find(l => /essais\//.test(l)) || '').trim()); process.exit(1); });
