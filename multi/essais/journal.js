// Le journal : ce qui s'y inscrit, la chaîne, et la gestion refusée sans
// séance de personne. À lancer après parcours-complet et deux-entreprises.
const { chromium } = require('playwright');
const O = require('./outils');
const B = O.B;
(async () => {
  const b = await chromium.launch(); const c = await b.newContext(); const p = await c.newPage(); p.setDefaultTimeout(90000);
  { const rc = await O.login(p, 'g@essai.fr', 'motdepasse-gerant', 'ESSAI'); console.log('connexion ->', rc); if (rc !== 'entré') throw new Error('connexion impossible : ' + rc); }
  // Une validation de fiche, notée au journal.
  await p.evaluate(() => { const F = JSON.parse(localStorage.getItem('flotte-conducteurs') || '{}'); F['martin-luc'] = { recue: { id: 'mj9xyz-00112233aabb', le: '2026-12-16' } }; localStorage.setItem('flotte-conducteurs', JSON.stringify(F)); });
  await p.goto(B + '/salaries.html?g=non&s=martin-luc'); await p.waitForTimeout(2500);
  const ok = await p.evaluate(() => window.JournalEquipe('validation', 'mj9xyz-00112233aabb'));
  console.log('validation notée ->', ok);
  await p.goto(B + '/journal-equipe.html'); await p.waitForTimeout(3000);
  console.log('état ->', await p.textContent('#etat'));
  const L = await p.$$eval('.ligne', L => L.map(x => x.querySelector('b').textContent));
  console.log('lignes ->', L.length, '|', [...new Set(L)].join(' ; '));
  console.log('contenu RH dans le journal ? ->', /DUPONT|MARTIN|Conducteur/.test(await p.textContent('#liste')) ? 'OUI' : 'non');
  console.log('retour visible en haut ->', await p.isVisible('.haut a'));
  // Sans séance de personne, la clé seule ne gère rien.
  const r = await p.evaluate(async () => {
    const u = Uint8Array.from(atob(sessionStorage.getItem('synchro-cle')), c => c.charCodeAt(0)); const t = new TextEncoder().encode('synchro-tec|'); const a = new Uint8Array(t.length + u.length); a.set(t); a.set(u, t.length);
    const j = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', a))).map(x => x.toString(16).padStart(2, '0')).join('');
    const x = await fetch('/compte/equipe', { headers: { 'x-synchro-jeton': j } }); const y = await fetch('/compte/journal', { headers: { 'x-synchro-jeton': j } });
    return x.status + ' / ' + y.status;
  });
  console.log('clé seule, équipe / journal ->', r);
  await b.close();
})().catch(e => { console.log('ECHEC', e.message.split('\n')[0], (e.stack.split('\n').find(l => /essais\//.test(l)) || '').trim()); process.exit(1); });
