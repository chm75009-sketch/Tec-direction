// La restauration réelle : un document retiré, retrouvé dans la corbeille du
// serveur et remis à tous. À lancer après parcours-complet. Un second
// document reste sur l'appareil : une base qui se retrouve vide ne retire
// rien du serveur (garde-fou du 4 décembre 2026, synchro.js).
const { chromium } = require('playwright');
const O = require('./outils');
const B = O.B;
(async () => {
  const b = await chromium.launch();
  const ctx = async () => { const p = await (await b.newContext()).newPage(); p.setDefaultTimeout(120000); return p; };
  const docs = (p) => p.evaluate(async () => (await window.Documents.liste('essai-restau')).map(l => l.nom).join(','));
  const G = await ctx(); { const rc = await O.login(G, 'g@essai.fr', process.env.MOT_GERANT_DEBUT || 'motdepasse-gerant', 'ESSAI'); if (rc !== 'entré') throw new Error('connexion : ' + rc); }
  await G.goto(B + '/mes-documents.html'); await G.waitForTimeout(2000);
  await G.evaluate(async () => { await window.Documents.enregistrer('essai-autre', { nom: 'garde.txt', contenu: 'un autre document' }); await window.Documents.enregistrer('essai-restau', { nom: 'bulletin.txt', contenu: 'bulletin de décembre' }); await window.Synchro.maintenant(); });
  await G.waitForTimeout(3000);
  // Un second appareil du gérant (le cabinet a pu être retiré par un essai précédent).
  const K = await ctx(); { const rc = await O.login(K, 'g@essai.fr', process.env.MOT_GERANT_DEBUT || 'motdepasse-gerant', 'ESSAI'); if (rc !== 'entré') throw new Error('connexion : ' + rc); }
  await K.goto(B + '/mes-documents.html'); await K.waitForTimeout(3000); await K.evaluate(() => window.Synchro.maintenant()); await K.waitForTimeout(2000);
  console.log('le second appareil a le document ->', await docs(K));
  console.log('connus chez le gérant avant ->', await G.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('synchro-docs') || '{}')).length));
  // Retiré par erreur sur le poste du gérant.
  await G.evaluate(async () => { const L = await window.Documents.liste('essai-restau'); for (const l of L) await window.Documents.supprimer(l.id); await window.Synchro.maintenant(); });
  await G.waitForTimeout(3000); await G.evaluate(() => window.Synchro.maintenant()); await G.waitForTimeout(2000);
  console.log('connus chez le gérant après ->', await G.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('synchro-docs') || '{}')).length), '| base', await docs(G));
  await K.evaluate(() => window.Synchro.maintenant()); await K.waitForTimeout(2000);
  console.log('après le retrait, sur le second appareil ->', (await docs(K)) || '(rien)');
  // Retrouvé depuis la corbeille.
  const r = await G.evaluate(() => window.Synchro.retrouverDocs('essai-restau', () => {}));
  console.log('corbeille ->', JSON.stringify({ corbeille: r.corbeille, remis: r.remis.length, deja: r.deja.length }));
  await G.evaluate(() => window.Synchro.maintenant()); await G.waitForTimeout(2000);
  await K.evaluate(() => window.Synchro.maintenant()); await K.waitForTimeout(3000);
  console.log('après la restauration -> gérant', await docs(G), '| second appareil', await docs(K));
  const contenu = await K.evaluate(async () => { const L = await window.Documents.liste('essai-restau'); const d = L[0] && await window.Documents.lire(L[0].id); return d && d.contenu; });
  console.log('contenu intact ->', contenu === 'bulletin de décembre');
  await b.close();
})().catch(e => { console.log('ECHEC', e.message.split('\n')[0], (e.stack.split('\n').find(l => /essais\//.test(l)) || '').trim()); process.exit(1); });
