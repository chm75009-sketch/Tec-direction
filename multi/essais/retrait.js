// Le retrait d'une personne : la clé de l'entreprise change.
// À lancer après parcours-complet (g@essai.fr gérant, k@essai.fr cabinet,
// p@essai.fr chef de parc, entreprise ESSAI SARL).
const { chromium } = require('playwright');
const O = require('./outils');
const B = 'http://127.0.0.1:8788';
(async () => {
  const b = await chromium.launch();
  const ctx = async () => { const c = await b.newContext(); const p = await c.newPage(); p.setDefaultTimeout(90000); p.on('dialog', d => d.accept()); return { c, p }; };
  const login = async (p, email, mot, attendu) => {
    const r = await O.login(p, email, mot, 'ESSAI');
    if (r !== 'entré') throw new Error('connexion ' + email + ' : ' + r);
    await p.waitForURL(attendu || /:8788\/(index(\.html)?)?(\?.*)?$/, { timeout: 20000 }).catch(() => { throw new Error('après connexion de ' + email + ', page : ' + p.url()); }); await p.waitForTimeout(1000);
  };
  const lire = (p, k) => p.evaluate(k => localStorage.getItem(k), k);
  const noms = async (p) => (JSON.parse(await lire(p, 'registre-personnel') || '{"salaries":[]}').salaries || []).map(s => s.nom).sort().join(',');
  const docs = (p) => p.evaluate(async () => {
    const L = await window.Documents.liste('essai');
    const out = [];
    for (const l of L) { const d = await window.Documents.lire(l.id); out.push(d && typeof d.contenu === 'string' ? d.contenu : 'ILLISIBLE'); }
    return out.join('|');
  });

  // Le gérant pose des données et un document ; un second gérant est invité.
  const G = await ctx(); await login(G.p, 'g@essai.fr', 'motdepasse-gerant');
  await G.p.goto(B + '/mes-documents.html'); await G.p.waitForTimeout(2000);
  await G.p.evaluate(async () => {
    localStorage.setItem('registre-personnel', JSON.stringify({ salaries: [{ nom: 'DUPONT', pre: 'Jean', emploi: 'Conducteur', entree: '2025-01-01' }] }));
    await window.Documents.enregistrer('essai', { nom: 'note.txt', contenu: 'contenu secret 1' });
  });
  await G.p.waitForTimeout(9000);
  await G.p.goto(B + '/acces.html'); await G.p.waitForTimeout(2500);
  await G.p.fill('#v-nom', 'Gina Second'); await G.p.fill('#v-email', 'g2@essai.fr'); await G.p.selectOption('#v-role', 'gerant'); await G.p.click('#v-ok');
  await G.p.waitForSelector('#v-lien:not([hidden])'); const lien = await G.p.inputValue('#v-lien-i');
  const G2 = await ctx(); await G2.p.goto(lien); await G2.p.waitForSelector('#e-invitation:not([hidden])');
  await G2.p.fill('#i-mot', 'motdepasse-g2-xx'); await G2.p.fill('#i-mot2', 'motdepasse-g2-xx'); await G2.p.click('#i-ok'); await O.franchir(G2.p, 'g2@essai.fr'); await G2.p.waitForURL(/index/); await G2.p.waitForTimeout(6000);
  await G2.p.goto(B + '/mes-documents.html'); await G2.p.waitForTimeout(8000);
  console.log('second gérant, avant -> registre', await noms(G2.p), '| documents', await docs(G2.p));

  // Le cabinet et le chef de parc, connectés avec l'ancienne clé.
  const K = await ctx(); await login(K.p, 'k@essai.fr', 'motdepasse-cabinet');
  const jetonK = await K.p.evaluate(async () => { const u = Uint8Array.from(atob(sessionStorage.getItem('synchro-cle')), c => c.charCodeAt(0)); const t = new TextEncoder().encode('synchro-tec|'); const a = new Uint8Array(t.length + u.length); a.set(t); a.set(u, t.length); return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', a))).map(x => x.toString(16).padStart(2, '0')).join(''); });
  const P = await ctx(); await login(P.p, 'p@essai.fr', 'motdepasse-parc', /parc-tableau/);

  // Le second gérant travaille hors ligne pendant le retrait.
  await G2.c.setOffline(true);
  await G2.p.evaluate(() => { const R = JSON.parse(localStorage.getItem('registre-personnel')); R.salaries.push({ nom: 'MARTIN', pre: 'Luc', emploi: 'Conducteur', entree: '2026-12-01' }); localStorage.setItem('registre-personnel', JSON.stringify(R)); });

  // Retirer le cabinet.
  await G.p.goto(B + '/acces.html'); await G.p.waitForTimeout(2500);
  const t0 = Date.now();
  await G.p.locator('.p-l', { hasText: 'k@essai.fr' }).locator('button').click();
  await G.p.waitForFunction(() => { const d = document.getElementById('r-dit'); return d && !d.hidden && /n'a plus accès|Rien n'a changé/.test(d.textContent); }, null, { timeout: 180000 });
  console.log('retrait ->', await G.p.textContent('#r-dit'), '(' + Math.round((Date.now() - t0) / 1000) + ' s)');
  console.log('équipe après ->', (await G.p.textContent('#liste')).replace(/\s+/g, ' '));

  // L'ancien jeton du cabinet ne lit plus rien.
  const r = await K.p.evaluate(async (j) => { const x = await fetch('/synchro/etat', { headers: { 'x-synchro-jeton': j } }); return x.status + ' ' + (await x.text()).slice(0, 60); }, jetonK);
  console.log('ancien jeton du cabinet ->', r);
  await K.p.reload(); await K.p.waitForTimeout(5000);
  console.log('cabinet, page rechargée ->', K.p.url());
  await K.p.fill('#c-email', 'k@essai.fr'); await K.p.fill('#c-mot', 'motdepasse-cabinet'); await K.p.click('#c-ok');
  await K.p.waitForFunction(() => !/entrer/.test(location.pathname) || !document.getElementById('c-dit').hidden || !document.getElementById('e-double').hidden);
  if (await K.p.isVisible('#e-double')) { await K.p.fill('#d-code', await O.codeNeuf('k@essai.fr')); await K.p.click('#d-ok'); }
  await K.p.waitForFunction(() => !/entrer/.test(location.pathname) || !document.getElementById('c-dit').hidden || !document.getElementById('e-choix').hidden);
  if (/entrer/.test(K.p.url())) {
    const choix = await K.p.isVisible('#e-choix');
    console.log('cabinet se reconnecte ->', choix ? 'choix : ' + (await K.p.textContent('#choix-liste')) : await K.p.textContent('#c-dit'));
  } else console.log('cabinet se reconnecte -> entre dans', await lire(K.p, 'multi-entreprise-nom'), '(seule entreprise restante)');

  // Le gérant qui a retiré : ses données et son document, avec la nouvelle clé.
  await G.p.goto(B + '/mes-documents.html'); await G.p.waitForTimeout(8000);
  console.log('gérant, après -> url', G.p.url().replace(B, ''), '| registre', await noms(G.p), '| documents', await docs(G.p));

  // Le chef de parc : renvoyé à la porte, puis de nouveau dans le parc.
  await P.p.reload(); await P.p.waitForTimeout(5000);
  console.log('chef de parc, page rechargée ->', P.p.url().replace(B, ''));
  await P.p.fill('#c-email', 'p@essai.fr'); await P.p.fill('#c-mot', 'motdepasse-parc'); await P.p.click('#c-ok'); await P.p.waitForURL(/parc-tableau/); await P.p.waitForTimeout(5000);
  console.log('chef de parc, reconnecté ->', P.p.url().replace(B, ''));

  // Le second gérant revient en ligne : sa modification doit partir.
  await G2.c.setOffline(false);
  await G2.p.reload(); await G2.p.waitForTimeout(5000);
  console.log('second gérant, revenu ->', G2.p.url().replace(B, ''));
  await G2.p.fill('#c-email', 'g2@essai.fr'); await G2.p.fill('#c-mot', 'motdepasse-g2-xx'); await G2.p.click('#c-ok');
  await O.franchir(G2.p, 'g2@essai.fr', 'ESSAI');
  await G2.p.waitForURL(u => !/entrer/.test(u.toString())); await G2.p.waitForTimeout(9000);
  console.log('second gérant, reconnecté -> url', G2.p.url().replace(B, ''), '| registre', await noms(G2.p), '| documents', await docs(G2.p));
  await G.p.reload(); await G.p.waitForTimeout(9000);
  console.log('gérant voit MARTIN ->', await noms(G.p));

  // Un appareil neuf.
  const N = await ctx(); await login(N.p, 'g@essai.fr', 'motdepasse-gerant');
  await N.p.goto(B + '/mes-documents.html'); await N.p.waitForTimeout(9000);
  console.log('appareil neuf -> registre', await noms(N.p), '| documents', await docs(N.p));
  await b.close();
})().catch(e => { console.log('ECHEC', e.message.split('\n')[0], (e.stack.split('\n').find(l => /essais\//.test(l)) || '').trim()); process.exit(1); });
