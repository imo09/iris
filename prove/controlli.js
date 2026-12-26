// prove/controlli.js - controlli statici, senza browser. Uso: node prove/controlli.js  (dalla radice del repository)
// Comprende le regole di testo della dotazione comune: caratteri vietati, nome dello studio, versione da un'unica fonte, rimandi alla Guida
const fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib');
const R = process.argv[2] || '.', err = [], avvisi = [], leggi = (f) => fs.readFileSync(path.join(R, f), 'utf8');
const elenca = (d) => fs.existsSync(path.join(R, d)) ? fs.readdirSync(path.join(R, d)).filter((f) => !f.startsWith('.')).map((f) => d + '/' + f) : [];
const num = (v) => v.toFixed(2).replace('.', ',');
/* 1) service worker: tutto ciò che serve all'app è in ASSETS e tutto ciò che è in ASSETS esiste */
const sw = leggi('sw.js'), assets = (sw.match(/const ASSETS = \[([\s\S]*?)\];/) || ['', ''])[1].split(',').map((s) => s.trim().replace(/['"]/g, '')).filter(Boolean);
const serviti = ['index.html', 'manifest.webmanifest', 'privacy.html', 'versione.js'].concat(...['css', 'fonts', 'img', 'js', 'nucleo', 'vendor'].map(elenca));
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
/* ciò che la pagina carica all'apertura ha un limite; i file su richiesta (modelli di zeno, simulazione, assistente) arrivano solo a chi li usa e si contano a parte */
const RICHIESTA = ['nucleo/modelli.js', 'nucleo/assistente.js', 'nucleo/assistente.css', 'js/assistente.js', 'js/simula.js'].filter((f) => propri.includes(f)); RICHIESTA.filter((f) => inPagina.includes(f)).forEach((f) => err.push('dichiarato su richiesta ma caricato da index.html: ' + f));
const LIMITE_KB = 250, LIMITE_RICHIESTA_KB = 50, kb = peso(propri.filter((f) => !RICHIESTA.includes(f)), true) / 1000, kbR = peso(RICHIESTA, true) / 1000; console.log('su richiesta: ' + num(kbR) + ' kB compressi (limite ' + num(LIMITE_RICHIESTA_KB) + ' kB)'); if (kbR > LIMITE_RICHIESTA_KB) err.push('file su richiesta oltre il limite: ' + num(kbR) + ' kB compressi');
console.log('codice proprio all\'apertura: ' + num(peso(propri.filter((f) => !RICHIESTA.includes(f))) / 1000) + ' kB, compresso ' + num(kb) + ' kB (limite ' + num(LIMITE_KB) + ' kB); librerie: ' + num(peso(serviti.filter((f) => f.startsWith('vendor/')), true) / 1000) + ' kB compresse');
if (kb > LIMITE_KB) err.push('codice proprio oltre il limite: ' + num(kb) + ' kB compressi');
/* 5) dotazione comune (linee guida fabbrica): nome dello studio, versione da un'unica fonte, rimandi alla Guida */
const propriTesti = serviti.filter((f) => /\.(js|css|html)$/.test(f) && !f.startsWith('vendor/'));
/* R7: "nautargo" sempre minuscolo e, nei testi dell'interfaccia, in grassetto. Non contano commenti, indirizzi e nomi tecnici
   (nautargo.com, nautargo-backup), le stringhe fatte del solo nome (finiscono in un elemento <b> o in una configurazione) e la testa della pagina */
propriTesti.concat(['manifest.webmanifest']).forEach((f) => {
  let commento = false;
  leggi(f).split('\n').forEach((riga, i) => {
    for (const m of riga.matchAll(/nautargo/gi)) {
      const prima = riga.slice(0, m.index), dopo = riga.slice(m.index + 8);
      const apre = Math.max(prima.lastIndexOf('/*'), prima.lastIndexOf('<!--')), chiude = Math.max(prima.lastIndexOf('*/'), prima.lastIndexOf('-->'));
      if ((apre < 0 ? commento : apre > chiude) || /(^|\s)\/\/ /.test(prima)) continue;
      if (m[0] !== 'nautargo') { err.push(f + ':' + (i + 1) + ' il nome dello studio si scrive minuscolo: ' + m[0]); continue; }
      if (/[\w@./:-]$/.test(prima) || /^[\w.-]*[\w]/.test(dopo) && /^[.\w-]/.test(dopo)) continue;
      if (/['"`]$/.test(prima) && /^['"`]/.test(dopo)) continue;
      if (f.endsWith('.webmanifest') || /<(meta|title)\b/.test(prima)) continue;
      if (!(/<b(\s[^>]*)?>$/.test(prima) && /^<\/b>/.test(dopo))) err.push(f + ':' + (i + 1) + ' "nautargo" va in grassetto: <b>nautargo</b>');
    }
    const a = Math.max(riga.lastIndexOf('/*'), riga.lastIndexOf('<!--')), c = Math.max(riga.lastIndexOf('*/'), riga.lastIndexOf('-->'));
    if (a >= 0 || c >= 0) commento = a > c && (a === 0 || /\s/.test(riga[a - 1]));
  });
});
/* R11: il numero di versione è scritto solo in versione.js; da lì lo prendono la pagina (schermata di avvio, Impostazioni) e il service worker */
try {
  const amb = { self: {} }; vm.runInNewContext(leggi('versione.js'), amb); const APP = (amb.self.N || {}).APP || {};
  if (!APP.id || !APP.nome || !/^\d+\.\d+(\.\d+)?$/.test(APP.versione || '') || !APP.build) err.push('versione.js deve definire N.APP con id, nome, versione (es. 0.6) e build');
  if (!/importScripts\('versione\.js', 'nucleo\/servizio\.js'\)/.test(sw) || /N\.servizio\(ASSETS\)/.test(sw) === false) err.push('sw.js deve caricare versione.js e nucleo/servizio.js e chiamare N.servizio(ASSETS)');
  const testa = html.slice(0, html.indexOf('</head>')), iv = testa.indexOf('src="versione.js"'), ia = testa.indexOf('src="nucleo/avvio.js"');
  if (iv < 0 || ia < iv || testa.indexOf('nucleo/stile.css') > ia) err.push('index.html: nella testa servono, in ordine, lo stile, versione.js e nucleo/avvio.js');
  const v = String(APP.versione).replace(/\./g, '\\.'), aMano = new RegExp('[\'"`>]' + v + '[\'"`<]|[a-z]-' + v + '(?![\\d.])|\\bv' + v + '(?![\\d.])|ersione ' + v + '(?![\\d.])');
  propriTesti.concat(['sw.js', 'manifest.webmanifest']).filter((f) => f !== 'versione.js').forEach((f) => leggi(f).split('\n').forEach((riga, i) => {
    if (aMano.test(riga) || /\bversione:\s*['"`]\d/.test(riga) || /const VERSION\s*=/.test(riga)) err.push(f + ':' + (i + 1) + ' numero di versione scritto a mano: va solo in versione.js');
  }));
  console.log('versione ' + APP.versione + ' (build ' + APP.build + '), scritta solo in versione.js');
} catch (e) { err.push('versione.js non si legge: ' + e.message); }
/* S15: ogni rimando "i" porta a una voce esistente della Guida; ogni voce ha titolo e testo breve */
const jsPropri = serviti.filter((f) => f.endsWith('.js') && !f.startsWith('vendor/'));
const voci = new Set(); ['nucleo/aiuto.js', 'js/guida.js'].filter((f) => fs.existsSync(path.join(R, f))).forEach((f) => { for (const m of leggi(f).matchAll(/\{ id: '([\w-]+)', titolo: '[^']+', breve: /g)) voci.add(m[1]); });
let rimandi = 0;
jsPropri.forEach((f) => leggi(f).split('\n').forEach((riga, i) => {
  for (const m of riga.matchAll(/\.i\('([\w-]+)'\)|Info\} id="([\w-]+)"|aiutoHome: '([\w-]+)'|data-aiuto="([\w-]+)"|\.guida\('([\w-]+)'\)|\baiuto: '([\w-]+)'/g)) {
    const id = m.slice(1).find(Boolean); rimandi++;
    if (!voci.has(id)) err.push(f + ':' + (i + 1) + ' il rimando "' + id + '" non ha una voce nella Guida');
  }
}));
console.log('guida: ' + voci.size + ' voci, ' + rimandi + ' rimandi controllati');
if (voci.size < 5) err.push('guida: non trovo le voci (nucleo/aiuto.js, js/guida.js)');
avvisi.forEach((a) => console.log('avviso: ' + a));
if (err.length) { console.error(err.join('\n')); console.error('ERRORI: ' + err.length); process.exit(1); }
console.log('OK');
