// prove/controlli.js - controlli statici, senza browser. Uso: node prove/controlli.js  (dalla radice del repository)
const fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib');
const R = process.argv[2] || '.', err = [], avvisi = [], leggi = (f) => fs.readFileSync(path.join(R, f), 'utf8');
const elenca = (d) => fs.existsSync(path.join(R, d)) ? fs.readdirSync(path.join(R, d)).filter((f) => !f.startsWith('.')).map((f) => d + '/' + f) : [];
const num = (v) => v.toFixed(2).replace('.', ',');
/* 1) service worker: tutto ciò che serve all'app è in ASSETS e tutto ciò che è in ASSETS esiste */
const sw = leggi('sw.js'), assets = (sw.match(/const ASSETS = \[([\s\S]*?)\];/) || ['', ''])[1].split(',').map((s) => s.trim().replace(/['"]/g, '')).filter(Boolean);
const serviti = ['index.html', 'manifest.webmanifest'].concat(...['css', 'fonts', 'img', 'js', 'nucleo', 'vendor'].map(elenca));
serviti.filter((f) => !assets.includes(f)).forEach((f) => err.push('manca in ASSETS di sw.js: ' + f));
assets.filter((f) => !fs.existsSync(path.join(R, f))).forEach((f) => err.push('in ASSETS ma non esiste: ' + f));
const html = leggi('index.html'), inPagina = Array.from(html.matchAll(/(?:src|href)="([^"#]+)"/g)).map((m) => m[1]).filter((u) => !/^(https?:|data:)/.test(u));
inPagina.filter((f) => !fs.existsSync(path.join(R, f))).forEach((f) => err.push('index.html carica un file che non esiste: ' + f));
elenca('js').concat(elenca('nucleo')).filter((f) => f.endsWith('.js') && !inPagina.includes(f) && !/\/\/ su richiesta/.test(leggi(f).slice(0, 300))).forEach((f) => avvisi.push('non caricato da index.html: ' + f));
/* 2) testi e codice: caratteri vietati, indirizzi esterni, sintassi */
const sorgenti = serviti.filter((f) => /\.(js|css|html|webmanifest)$/.test(f) && !f.startsWith('vendor/')).concat(fs.readdirSync(R).filter((f) => f.endsWith('.md')));
const VIETATI = new RegExp('[' + String.fromCharCode(0x2014, 0xB7) + ']');
const PERMESSI = /^https?:\/\/(www\.w3\.org\/|localhost[:/]|([a-z]+\.)?nautargo\.com|nucleo\.nautargo\.workers\.dev|esempio\.it)/; /* nucleo.nautargo.workers.dev è il server comune (cartella server/) */
sorgenti.forEach((f) => leggi(f).split('\n').forEach((riga, i) => {
  if (VIETATI.test(riga)) err.push(f + ':' + (i + 1) + ' carattere vietato (lineetta lunga o punto mediano)');
  if (!f.endsWith('.md')) (riga.match(/https?:\/\/[^\s'"`)<]+/g) || []).filter((u) => !PERMESSI.test(u)).forEach((u) => err.push(f + ':' + (i + 1) + ' indirizzo esterno: ' + u));
}));
serviti.filter((f) => f.endsWith('.js') && !f.startsWith('vendor/')).forEach((f) => { try { new vm.Script(leggi(f), { filename: f }); } catch (e) { err.push(f + ' errore di sintassi: ' + e.message); } });
/* 3) template: id unici, connettori che puntano a oggetti esistenti, valori definiti, titoli delle cornici liberi */
try {
  const N = {}, ctx = { window: { N, IrisLib: {} }, console }; ctx.window.window = ctx.window; vm.createContext(ctx); vm.runInContext(leggi('js/template.js'), ctx);
  let n = 0;
  (N.I.TEMPLATE || []).forEach((fam) => (fam.varianti || [fam]).forEach((v) => {
    n++; const dove = 'template ' + fam.id + (v === fam ? '' : '/' + v.id), t = v.fai(), ids = new Set();
    t.oggetti.forEach((o) => {
      if (ids.has(o.id)) err.push(dove + ': id doppio ' + o.id); ids.add(o.id);
      ['x', 'y', 'w', 'h'].forEach((k) => { if (!Number.isFinite(o[k])) err.push(dove + ': ' + o.id + '.' + k + ' non è un numero'); });
      Object.keys(o).forEach((k) => { if (o[k] === undefined || (typeof o[k] === 'string' && /undefined|NaN/.test(o[k]))) err.push(dove + ': ' + o.id + '.' + k + ' non definito'); });
    });
    t.connettori.forEach((e) => { if (!ids.has(e.da) || !ids.has(e.a)) err.push(dove + ': connettore ' + e.id + ' verso un oggetto che non esiste'); });
    const cor = t.oggetti.filter((o) => o.tipo === 'cornice');
    cor.forEach((a) => cor.forEach((b) => { if (a !== b && b.y >= a.y + a.h && b.y - (a.y + a.h) < 44 && b.x < a.x + a.w && a.x < b.x + b.w) err.push(dove + ': il titolo di ' + b.id + ' tocca la cornice ' + a.id + ' (spazio ' + (b.y - a.y - a.h) + ' px, minimo 44)'); }));
  }));
  console.log('template controllati: ' + n);
} catch (e) { err.push('js/template.js non si carica fuori dal browser: ' + e.message); }
/* 4) peso del codice proprio (senza vendor e font) */
const propri = serviti.filter((f) => /\.(js|css|html)$/.test(f) && !f.startsWith('vendor/')), peso = (l, gz) => l.reduce((s, f) => s + (gz ? zlib.gzipSync(fs.readFileSync(path.join(R, f)), { level: 9 }).length : fs.statSync(path.join(R, f)).size), 0);
const LIMITE_KB = 250, kb = peso(propri, true) / 1000;
console.log('codice proprio: ' + num(peso(propri) / 1000) + ' kB, compresso ' + num(kb) + ' kB (limite ' + num(LIMITE_KB) + ' kB); librerie: ' + num(peso(serviti.filter((f) => f.startsWith('vendor/')), true) / 1000) + ' kB compresse');
if (kb > LIMITE_KB) err.push('codice proprio oltre il limite: ' + num(kb) + ' kB compressi');
avvisi.forEach((a) => console.log('avviso: ' + a));
if (err.length) { console.error(err.join('\n')); console.error('ERRORI: ' + err.length); process.exit(1); }
console.log('OK');
