// L'export complet, puis la fin du contrat (tout s'efface). À lancer en
// dernier : ESSAI SARL n'existe plus ensuite.
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const O = require('./outils');
const B = O.B;
(async () => {
  const b = await chromium.launch();
  const G = await (await b.newContext({ acceptDownloads: true })).newPage(); G.setDefaultTimeout(120000);
  const mot = process.env.MOT_GERANT || 'motdepasse-gerant';
  { const rc = await O.login(G, 'g@essai.fr', mot, 'ESSAI'); console.log('connexion ->', rc); if (rc !== 'entré') throw new Error('connexion impossible : ' + rc); }
  await G.goto(B + '/mes-documents.html'); await G.waitForTimeout(2000);
  await G.evaluate(async () => { await window.Documents.enregistrer('essai-export', { nom: 'piece.txt', contenu: 'pièce à exporter' }); });
  await G.goto(B + '/acces.html'); await G.waitForTimeout(1500);
  await G.click('a[href="export.html"]'); await G.waitForURL(/export/); await G.waitForTimeout(1500);
  const [dl] = await Promise.all([G.waitForEvent('download'), G.click('#x-ok')]);
  const chemin = await dl.path();
  console.log('fichier ->', dl.suggestedFilename());
  const liste = execFileSync('unzip', ['-l', chemin]).toString();
  console.log('contenu ->', ['LISEZMOI.txt', 'donnees.json', 'documents/essai-export/piece.txt'].map(n => n + (liste.includes(n) ? ' oui' : ' NON')).join(', '));
  const js = JSON.parse(execFileSync('unzip', ['-p', chemin, 'donnees.json']).toString());
  console.log('données ->', Object.keys(js).length, 'rubriques | clés ou séance dans l\'export ?', Object.keys(js).some(k => /^(synchro-|seance-)/.test(k)) ? 'OUI' : 'non');
  console.log('pièce intacte ->', execFileSync('unzip', ['-p', chemin, 'documents/essai-export/piece.txt']).toString() === 'pièce à exporter');
  await G.waitForSelector('#x-dit:not([hidden])'); console.log('message ->', await G.textContent('#x-dit'));

  // La fin du contrat.
  const jeton = await G.evaluate(async () => {
    const u = Uint8Array.from(atob(sessionStorage.getItem('synchro-cle')), c => c.charCodeAt(0)); const t = new TextEncoder().encode('synchro-tec|'); const a = new Uint8Array(t.length + u.length); a.set(t); a.set(u, t.length);
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', a))).map(x => x.toString(16).padStart(2, '0')).join('');
  });
  const A = await (await b.newContext()).newPage(); A.setDefaultTimeout(60000);
  let reponse = 'ESSAI'; A.on('dialog', d => { if (d.type() === 'prompt') d.accept(reponse); else { console.log('administration dit ->', d.message().slice(0, 110)); d.accept(); } });
  await A.goto(B + '/admin.html'); await A.fill('#a-code', 'essai-local-123'); await A.click('#f-code button'); await A.waitForSelector('#zone:not([hidden])');
  await A.locator('.ent-l', { hasText: 'ESSAI SARL' }).locator('button.clore').click(); await A.waitForTimeout(2000);
  reponse = 'ESSAI SARL';
  await A.locator('.ent-l', { hasText: 'ESSAI SARL' }).locator('button.clore').click(); await A.waitForTimeout(3000);
  console.log('liste ->', (await A.textContent('#ents')).replace(/\s+/g, ' '));
  await A.waitForTimeout(5000);
  const st = await G.evaluate(async (j) => { const r = await fetch('/synchro/etat', { headers: { 'x-synchro-jeton': j } }); return r.status; }, jeton);
  console.log('ancien jeton ->', st);
  const L = await (await b.newContext()).newPage();
  console.log('le gérant se reconnecte ->', await O.login(L, 'g@essai.fr', mot, 'ESSAI'));
  console.log('le cabinet se reconnecte ->', await O.login(L, 'k@essai.fr', 'motdepasse-cabinet'), '| entreprise', await L.evaluate(() => localStorage.getItem('multi-entreprise-nom')));
  await b.close();
})().catch(e => { console.log('ECHEC', e.message.split('\n')[0], (e.stack.split('\n').find(l => /essais\//.test(l)) || '').trim()); process.exit(1); });
