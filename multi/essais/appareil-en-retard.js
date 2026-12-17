// Deux appareils du même gérant, dont l'un reste en retard (hors ligne), puis un
// troisième appareil neuf. Rien ne doit recouvrir une donnée plus récente.
// À lancer après parcours-complet (le compte g@essai.fr existe).
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8788';
(async () => {
  const b = await chromium.launch();
  const ctx = async () => { const c = await b.newContext(); const p = await c.newPage(); p.setDefaultTimeout(60000); return { c, p }; };
  const login = async (p) => { await p.goto(B + '/entrer.html'); await p.fill('#c-email', 'g@essai.fr'); await p.fill('#c-mot', 'motdepasse-gerant'); await p.click('#c-ok'); await p.waitForURL(/index/); await p.waitForTimeout(6000); };
  const lire = (p, k) => p.evaluate(k => localStorage.getItem(k), k);
  const profil = async (p) => JSON.parse(await lire(p, 'profil-entreprise') || '{}').effectif;
  const noms = async (p) => (JSON.parse(await lire(p, 'registre-personnel') || '{"salaries":[]}').salaries || []).map(s => s.nom).sort().join(',');

  const A = await ctx(); await login(A.p);
  await A.p.evaluate(() => {
    const P = JSON.parse(localStorage.getItem('profil-entreprise') || '{}'); P.effectif = 20; localStorage.setItem('profil-entreprise', JSON.stringify(P));
    localStorage.setItem('registre-personnel', JSON.stringify({ salaries: [{ nom: 'DUPONT', pre: 'Jean', emploi: 'Conducteur routier', entree: '2025-01-01' }] }));
  });
  await A.p.waitForTimeout(6000);
  const R = await ctx(); await login(R.p);
  console.log('en retard, au départ -> effectif', await profil(R.p), '| registre', await noms(R.p));

  await R.c.setOffline(true);
  await A.p.reload(); await A.p.waitForTimeout(3000);
  await A.p.evaluate(() => {
    const P = JSON.parse(localStorage.getItem('profil-entreprise')); P.effectif = 21; localStorage.setItem('profil-entreprise', JSON.stringify(P));
    const Rg = JSON.parse(localStorage.getItem('registre-personnel')); Rg.salaries.push({ nom: 'MARTIN', pre: 'Luc', emploi: 'Conducteur routier', entree: '2026-12-01' }); localStorage.setItem('registre-personnel', JSON.stringify(Rg));
  });
  await A.p.waitForTimeout(6000);
  console.log('à jour -> effectif', await profil(A.p), '| registre', await noms(A.p));

  // L'appareil en retard touche à autre chose, hors ligne, sur sa copie ancienne.
  await R.p.evaluate(() => {
    const F = JSON.parse(localStorage.getItem('flotte-conducteurs') || '{}'); F['dupont-jean'] = { recue: { id: 'mj0abc-0123456789ab', le: '2026-12-15' } };
    localStorage.setItem('flotte-conducteurs', JSON.stringify(F));
    const Rg = JSON.parse(localStorage.getItem('registre-personnel')); Rg.salaries[0].emploi = 'Conducteur grand routier'; localStorage.setItem('registre-personnel', JSON.stringify(Rg));
  });
  await R.c.setOffline(false);
  await R.p.reload(); await R.p.waitForTimeout(9000);
  console.log('en retard, revenu -> effectif', await profil(R.p), '| registre', await noms(R.p));

  await A.p.reload(); await A.p.waitForTimeout(9000);
  console.log('à jour, après -> effectif', await profil(A.p), '| registre', await noms(A.p), '| fiche venue du retard', !!JSON.parse(await lire(A.p, 'flotte-conducteurs') || '{}')['dupont-jean']);

  const N = await ctx(); await login(N.p); await N.p.waitForTimeout(3000);
  console.log('appareil neuf -> effectif', await profil(N.p), '| registre', await noms(N.p));
  await b.close();
})().catch(e => { console.log('ECHEC', e.message.split('\n')[0]); process.exit(1); });
