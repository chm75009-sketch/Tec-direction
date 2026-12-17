// La fiche des salariés en version multi-clients : l'employeur publié, le lien
// qui porte l'entreprise, la page publique sans rien de T.E.C, le dépôt.
// À lancer après parcours-complet.
const { chromium } = require('playwright');
const O = require('./outils');
const B = O.B;
(async () => {
  const b = await chromium.launch();
  const G = await (await b.newContext()).newPage(); G.setDefaultTimeout(90000);
  { const rc = await O.login(G, 'g@essai.fr', 'motdepasse-gerant', 'ESSAI'); console.log('connexion ->', rc); if (rc !== 'entré') throw new Error('connexion impossible : ' + rc); }
  await G.goto(B + '/acces.html'); await G.waitForTimeout(2500);
  console.log('pré-rempli depuis la fiche d\'entreprise ->', await G.inputValue('#e-nom'));
  await G.fill('#e-nom', 'ESSAI SARL'); await G.fill('#e-adresse', '1 rue de l\'Essai, 75001 Paris'); await G.fill('#e-rep', 'Paul Gérant, gérant'); await G.fill('#e-contact', 'rh@essai.fr');
  await G.click('#e-ok'); await G.waitForSelector('#e-dit:not([hidden])'); console.log('employeur ->', await G.textContent('#e-dit'));
  await G.goto(B + '/salaries.html'); await G.waitForTimeout(3000);
  const nb = await G.evaluate(() => { const b = document.querySelector('[data-fr="activer"]'); if (b) b.click(); return !!b; }); console.log('bouton « Créer le lien » ->', nb); await G.waitForTimeout(4000);
  const lien = await G.evaluate(() => location.origin + '/fiche-chauffeur.html?e=' + encodeURIComponent(localStorage.getItem('multi-entreprise')) + '#c=' + localStorage.getItem('fiches-code'));
  console.log('lien ->', lien.replace(/#c=.*/, '#c=…'));

  // Le salarié ouvre le lien, sans compte.
  const S = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const csp = []; S.on('console', m => { if (/Content Security Policy|Refused/i.test(m.text())) csp.push(m.text().slice(0, 160)); });
  await S.goto(lien); await S.waitForTimeout(3000);
  console.log('page ->', S.url().replace(B, '').replace(/#.*/, ''), '| titre', await S.title());
  await S.click('#rgpd summary').catch(() => {});
  const resp = await S.$eval('#rgpd', d => d.textContent.replace(/\s+/g, ' '));
  console.log('responsable ->', /ESSAI SARL, 1 rue de l'Essai, 75001 Paris, votre employeur, représentée par Paul Gérant, gérant/.test(resp) ? 'ESSAI SARL, adresse et représentant' : 'ANOMALIE');
  console.log('contact ->', /rh@essai\.fr/.test(resp) ? 'rh@essai.fr' : 'ANOMALIE', '| Union européenne ->', /Union européenne/.test(resp));
  const corps = await S.evaluate(() => document.body.innerText);
  console.log('T.E.C visible ->', /T\.E\.C|SAFADI|Argenteuil|tec\.contact/.test(corps) ? 'OUI' : 'non', '| verrou ->', /entrer/.test(S.url()) ? 'OUI' : 'non');
  const st = await S.evaluate(() => fetch('/fiches/cle' + location.search).then(r => r.status));
  console.log('clé du lien ->', st);
  const dep = await S.evaluate(() => { const c = /#c=([^&]+)/.exec(location.hash)[1]; return fetch('/fiches/depot' + location.search, { method: 'POST', headers: { 'x-fiche-code': c, 'content-type': 'application/octet-stream' }, body: new Uint8Array(64) }).then(r => r.status); });
  const faux = await S.evaluate(() => fetch('/fiches/depot' + location.search, { method: 'POST', headers: { 'x-fiche-code': 'FAUXCODE' }, body: new Uint8Array(8) }).then(r => r.status));
  console.log('dépôt ->', dep, '| mauvais code ->', faux);
  const autre = await S.evaluate(() => fetch('/fiches/depot?e=00000000-0000-0000-0000-000000000000', { method: 'POST', headers: { 'x-fiche-code': 'X' }, body: new Uint8Array(8) }).then(r => r.status));
  console.log('autre entreprise inconnue ->', autre);
  console.log('refus de la politique ->', csp.length);
  const n = await G.evaluate(async () => {
    const u = Uint8Array.from(atob(sessionStorage.getItem('synchro-cle')), c => c.charCodeAt(0)); const t = new TextEncoder().encode('synchro-tec|'); const a = new Uint8Array(t.length + u.length); a.set(t); a.set(u, t.length);
    const j = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', a))).map(x => x.toString(16).padStart(2, '0')).join('');
    return fetch('/fiches/liste', { headers: { 'x-synchro-jeton': j } }).then(r => r.json()).then(L => L.length);
  });
  console.log('fiches déposées vues par le gérant ->', n);
  await b.close();
})().catch(e => { console.log('ECHEC', e.message.split('\n')[0], (e.stack.split('\n').find(l => /essais\//.test(l)) || '').trim()); process.exit(1); });
