// Les durées de conservation : un salarié parti depuis plus de cinq ans est
// montré, puis effacé sur décision ; un salarié parti depuis quatre ans reste.
// À lancer après parcours-complet.
const { chromium } = require('playwright');
const O = require('./outils');
const B = O.B;
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext()).newPage(); p.setDefaultTimeout(90000);
  p.on('dialog', d => d.accept());
  { const rc = await O.login(p, 'g@essai.fr', process.env.MOT_GERANT_DEBUT || 'motdepasse-gerant', 'ESSAI'); if (rc !== 'entré') throw new Error('connexion : ' + rc); }
  await p.goto(B + '/mes-documents.html'); await p.waitForTimeout(2000);
  const y = new Date().getFullYear();
  await p.evaluate(async (y) => {
    localStorage.setItem('registre-personnel', JSON.stringify({ salaries: [
      { id: 'ancien-paul', nom: 'ANCIEN', pre: 'Paul', emploi: 'Conducteur', entree: '2010-01-01', sor: (y - 6) + '-03-31' },
      { id: 'recent-lea', nom: 'RECENT', pre: 'Léa', emploi: 'Conducteur', entree: '2015-01-01', sor: (y - 4) + '-03-31' },
      { id: 'present-jo', nom: 'PRESENT', pre: 'Jo', emploi: 'Conducteur', entree: '2020-01-01' } ] }));
    localStorage.setItem('flotte-conducteurs', JSON.stringify({ 'ancien-paul': { recue: { id: 'mj1aaa-000000000001', le: '2019-01-01' } }, 'recent-lea': { recue: { id: 'mj1aaa-000000000002', le: '2021-01-01' } } }));
    localStorage.setItem('heures-decompte', JSON.stringify({ ['present-jo|' + (y - 2) + '-05']: { jours: {} }, ['present-jo|' + y + '-01']: { jours: {} } }));
    localStorage.setItem('forfait-jours', JSON.stringify({ accord: {}, gens: { 'present-jo': { suivi: { [(y - 4) + '-02']: { j: {} }, [(y - 1) + '-02']: { j: {} } } } } }));
    localStorage.setItem('flotte-contraventions', JSON.stringify([{ id: 'c1', le: (y - 2) + '-01-10', designeLe: (y - 2) + '-01-20' }, { id: 'c2', le: y + '-01-10', designeLe: '' }]));
    await window.Documents.enregistrer('suivi-tachygraphe', { nom: 'carte.ddd', contenu: 'ddd' });
    await window.Documents.enregistrer('suivi-tachygraphe', { nom: 'vieille-carte.ddd', contenu: 'vieux ddd' });
    // Le second fichier, antidaté de deux ans, directement dans la base.
    await new Promise(ok => { const r = indexedDB.open('jurisprudence-documents'); r.onsuccess = () => { const m = r.result.transaction('documents', 'readwrite').objectStore('documents'); const g = m.getAll(); g.onsuccess = () => { const l = g.result.find(x => x.nom === 'vieille-carte.ddd'); l.date = (y - 2) + '-06-01T10:00:00.000Z'; m.put(l).onsuccess = () => ok(); }; }; });
    await window.Documents.enregistrer('salarie-ancien-paul', { nom: 'permis.txt', contenu: 'permis de Paul' });
    await window.Documents.enregistrer('salarie-recent-lea', { nom: 'permis.txt', contenu: 'permis de Léa' });
    await window.Synchro.maintenant();
  }, y);
  await p.waitForTimeout(3000);
  await p.goto(B + '/acces.html'); await p.waitForTimeout(1500);
  await p.click('a[href="conservation.html"]'); await p.waitForURL(/conservation/); await p.waitForTimeout(2500);
  console.log('retour visible en haut ->', await p.isVisible('.haut a'));
  console.log('à effacer ->', (await p.textContent('#dus')).replace(/\s+/g, ' ').trim());
  console.log('durées affichées ->', await p.$$eval('.duree', L => L.length));
  await p.click('#effacer'); await p.waitForSelector('#dit:not([hidden])'); console.log('effacement ->', await p.textContent('#dit'));
  await p.waitForTimeout(3000);
  const etat = await p.evaluate(async () => ({
    registre: JSON.parse(localStorage.getItem('registre-personnel')).salaries.map(s => s.nom).join(','),
    fiches: Object.keys(JSON.parse(localStorage.getItem('flotte-conducteurs'))).join(','),
    docsPaul: (await window.Documents.liste('salarie-ancien-paul')).length, docsLea: (await window.Documents.liste('salarie-recent-lea')).length,
    heures: Object.keys(JSON.parse(localStorage.getItem('heures-decompte'))).join(','), forfait: Object.keys(JSON.parse(localStorage.getItem('forfait-jours')).gens['present-jo'].suivi).join(','),
    amendes: JSON.parse(localStorage.getItem('flotte-contraventions')).map(a => a.id).join(','), tachy: (await window.Documents.liste('suivi-tachygraphe')).length }));
  console.log('reste ->', JSON.stringify(etat));
  console.log('après ->', (await p.textContent('#dus')).replace(/\s+/g, ' ').trim());
  // Un autre appareil reçoit l'effacement.
  const n = await (await b.newContext()).newPage(); n.setDefaultTimeout(90000);
  await O.login(n, 'g@essai.fr', process.env.MOT_GERANT_DEBUT || 'motdepasse-gerant', 'ESSAI');
  await n.goto(B + '/mes-documents.html'); await n.waitForTimeout(6000);
  console.log('autre appareil ->', JSON.stringify(await n.evaluate(async () => ({ registre: JSON.parse(localStorage.getItem('registre-personnel') || '{"salaries":[]}').salaries.map(s => s.nom).join(','), docsPaul: (await window.Documents.liste('salarie-ancien-paul')).length }))));
  await p.goto(B + '/journal-equipe.html'); await p.waitForTimeout(2500);
  console.log('journal ->', (await p.$$eval('.ligne b', L => L.map(x => x.textContent))).filter(x => /conservation/.test(x)).length, 'ligne(s) de conservation');
  await b.close();
})().catch(e => { console.log('ECHEC', e.message.split('\n')[0], (e.stack.split('\n').find(l => /essais\//.test(l)) || '').trim()); process.exit(1); });
