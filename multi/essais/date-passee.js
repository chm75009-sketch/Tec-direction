// Revenir à une date passée : un salarié retiré revient d'après la copie du
// serveur, sans que rien de ce qui existe ne soit enlevé. Après parcours-complet.
const { chromium } = require('playwright');
const O = require('./outils');
const B = O.B;
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext()).newPage(); p.setDefaultTimeout(90000);
  p.on('dialog', d => d.accept()); p.on('pageerror', e => console.log('  [erreur page]', e.message)); p.on('console', m => { if (m.type() === 'error') console.log('  [console]', m.text().slice(0, 200)); });
  { const rc = await O.login(p, 'g@essai.fr', process.env.MOT_GERANT_DEBUT || 'motdepasse-gerant', 'ESSAI'); if (rc !== 'entré') throw new Error('connexion : ' + rc); }
  const noms = () => p.evaluate(() => JSON.parse(localStorage.getItem('registre-personnel') || '{"salaries":[]}').salaries.map(s => s.nom).sort().join(','));
  await p.evaluate(async () => { localStorage.setItem('registre-personnel', JSON.stringify({ salaries: [{ id: 'dupont-jean', nom: 'DUPONT', pre: 'Jean' }, { id: 'martin-luc', nom: 'MARTIN', pre: 'Luc' }] })); await window.Synchro.maintenant(); });
  await p.waitForTimeout(2000);
  await p.evaluate(async () => { const P = JSON.parse(localStorage.getItem('profil-entreprise') || '{}'); P.effectif = 44; localStorage.setItem('profil-entreprise', JSON.stringify(P)); await window.Synchro.maintenant(); });
  await p.waitForTimeout(2000);
  // Martin retiré par erreur, et un nouveau salarié ajouté depuis.
  await p.evaluate(async () => { const R = JSON.parse(localStorage.getItem('registre-personnel')); R.salaries = R.salaries.filter(s => s.id !== 'martin-luc'); R.salaries.push({ id: 'neuf-ana', nom: 'NEUF', pre: 'Ana' }); localStorage.setItem('registre-personnel', JSON.stringify(R)); await window.Synchro.maintenant(); });
  await p.waitForTimeout(2000);
  console.log('avant ->', await noms());
  await p.goto(B + '/acces.html'); await p.waitForTimeout(1500); await p.click('a[href="restaurer.html"]'); await p.waitForURL(/restaurer/); await p.waitForTimeout(3000);
  console.log('retour visible en haut ->', await p.isVisible('.haut a'));
  const opts = await p.$$eval('#copies option', L => L.map(o => o.value).filter(Boolean));
  console.log('copies ->', opts.length);
  await p.selectOption('#copies', opts[opts.length - 1]); await p.waitForTimeout(2500);
  console.log('proposé ->', (await p.textContent('#liste')).replace(/\s+/g, ' ').trim());
  // Une donnée d'un seul bloc ne se remplace que si on la coche.
  await p.check('#liste input[value="profil-entreprise"]');
  await p.click('#remettre'); await p.waitForSelector('#dit:not([hidden])'); console.log('remise ->', await p.textContent('#dit'));
  console.log('fiche de l\'entreprise remise ->', await p.evaluate(() => JSON.parse(localStorage.getItem('profil-entreprise')).effectif));
  // Le registre : la copie avait DUPONT et MARTIN ; aujourd'hui DUPONT et NEUF.
  const r = await p.evaluate(() => window.Synchro.ajouterManquants('registre-personnel', { salaries: [{ id: 'dupont-jean', nom: 'DUPONT', pre: 'Jean' }, { id: 'martin-luc', nom: 'MARTIN', pre: 'Luc' }] }));
  await p.evaluate(() => window.Synchro.maintenant()); await p.waitForTimeout(2000);
  console.log('ajoutés ->', r, '| après ->', await noms());
  const n = await (await b.newContext()).newPage(); n.setDefaultTimeout(90000);
  await O.login(n, 'g@essai.fr', process.env.MOT_GERANT_DEBUT || 'motdepasse-gerant', 'ESSAI'); await n.waitForTimeout(2000);
  console.log('autre appareil ->', await n.evaluate(() => JSON.parse(localStorage.getItem('registre-personnel')).salaries.map(s => s.nom).sort().join(',')));
  await b.close();
})().catch(e => { console.log('ECHEC', e.message.split('\n')[0], (e.stack.split('\n').find(l => /essais\//.test(l)) || '').trim()); process.exit(1); });
