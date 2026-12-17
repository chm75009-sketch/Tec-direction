// La lecture des PDF (pdf.js) et la reconnaissance de texte (Tesseract), sous
// la politique de sécurité. Fichiers d'essai : LECTURE_PDF et LECTURE_IMAGE.
const { chromium } = require('playwright');
const fs = require('fs');
const O = require('./outils');
(async () => {
  const b = await chromium.launch(); const c = await b.newContext(); const p = await c.newPage(); p.setDefaultTimeout(120000);
  const csp = []; p.on('console', m => { if (/Content Security Policy|Refused to/i.test(m.text())) csp.push(m.text().slice(0, 200)); });
  { const rc = await O.login(p, 'g@essai.fr', 'motdepasse-gerant', 'ESSAI'); console.log('connexion ->', rc); if (rc !== 'entré') throw new Error('connexion impossible : ' + rc); }
  await p.goto(O.B + '/audit.html'); await p.waitForTimeout(1500);
  const pdf = [...fs.readFileSync(process.env.LECTURE_PDF)], img = [...fs.readFileSync(process.env.LECTURE_IMAGE)];
  const r = await p.evaluate(async ([pdf, img]) => {
    const out = {};
    try { const f = new File([new Uint8Array(pdf)], 'essai.pdf', { type: 'application/pdf' }); const t = await window.LirePdf.texte(f); out.pdf = JSON.stringify(t).slice(0, 120); } catch (e) { out.pdf = 'ERREUR ' + e.message; }
    try { const f = new File([new Uint8Array(img)], 'essai.png', { type: 'image/png' }); const t = await window.LireOCR.texte(f); out.ocr = JSON.stringify(t).slice(0, 120); } catch (e) { out.ocr = 'ERREUR ' + e.message; }
    return out;
  }, [pdf, img]);
  console.log('pdf ->', r.pdf); console.log('ocr ->', r.ocr);
  console.log('refus de la politique ->', csp.length); csp.slice(0, 5).forEach(x => console.log('   ', x));
  await b.close();
})().catch(e => { console.log('ECHEC', e.message.split('\n')[0]); process.exit(1); });
