// prove/carico.js - apertura e trascinamento su una lavagna da N oggetti. Uso: node prove/carico.js [N]  (dalla radice del repository)
/* Nessun server: i file del repository sono serviti al browser di prova dall'intercettazione delle richieste. */
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const RADICE = path.resolve(process.env.IRIS_DIR || '.'), URL = 'http://localhost:8123/', N_OGG = +(process.argv[2] || 1000);
const TIPI = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', webmanifest: 'application/manifest+json' };
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1360, height: 860 } });
  await ctx.route('**/*', (r) => { const u = new (require('url').URL)(r.request().url()); let f = path.join(RADICE, decodeURIComponent(u.pathname)); if (u.pathname === '/') f = path.join(RADICE, 'index.html'); if (!f.startsWith(RADICE) || !fs.existsSync(f)) return r.fulfill({ status: 404, body: '' }); r.fulfill({ status: 200, contentType: TIPI[f.split('.').pop()] || 'application/octet-stream', body: fs.readFileSync(f) }); });
  const p = await ctx.newPage(); const err = []; p.on('pageerror', (e) => err.push(e.message));
  await p.goto(URL); await p.waitForSelector('.acard'); await p.getByRole('button', { name: /Simo|Proprietario/ }).first().click(); await p.waitForSelector('.home');
  await p.evaluate(async (n) => {
    const D = window.N.D, d = await D.documenti.crea('iris', 'Carico ' + n, 'i-carico-' + n), x = await D.iris.apri(d.id), m = x.doc.getMap('oggetti'), c = x.doc.getMap('connettori'), col = Object.values(window.N.I.COLORI);
    x.doc.transact(() => { for (let i = 0; i < n; i++) { const o = { id: 'o' + i, tipo: 'postit', x: (i % 40) * 180, y: Math.floor(i / 40) * 160, w: 160, h: 140, testo: 'Idea numero ' + i + ' con un testo di media lunghezza', colore: col[i % col.length], z: i + 1, voti: [] }; m.set(o.id, o); if (i % 10 === 1) c.set('c' + i, { id: 'c' + i, da: 'o' + (i - 1), a: 'o' + i, daH: 'r', aH: 'l', testo: '' }); } }, 'azione');
    await new Promise((ok) => setTimeout(ok, 600)); x.chiudi();
  }, N_OGG);
  const t0 = Date.now(); await p.evaluate((n) => { location.hash = '#/d/i-carico-' + n; }, N_OGG);
  await p.waitForFunction((n) => document.querySelectorAll('.react-flow__node').length >= n, N_OGG, { timeout: 60000 }); const apertura = Date.now() - t0;
  await p.waitForTimeout(800);
  const conta = () => p.evaluate(() => { window.__f = []; let u = performance.now(); const g = (t) => { window.__f.push(t - u); u = t; window.__raf = requestAnimationFrame(g); }; window.__raf = requestAnimationFrame(g); });
  const leggi = () => p.evaluate(() => { cancelAnimationFrame(window.__raf); const a = window.__f.slice().sort((x, y) => x - y); return { n: a.length, mediana: Math.round(a[Math.floor(a.length / 2)]), p95: Math.round(a[Math.floor(a.length * 0.95)]), max: Math.round(a[a.length - 1]) }; });
  const box = await p.locator('.react-flow__node').first().boundingBox(); const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await conta(); const t1 = Date.now(); await p.mouse.move(cx, cy); await p.mouse.down(); for (let i = 1; i <= 60; i++) { await p.mouse.move(cx + i * 2, cy + i); await p.waitForTimeout(16); } await p.mouse.up(); const trascina = Date.now() - t1; const f = await leggi();
  await conta(); await p.mouse.move(900, 500); for (let i = 0; i < 20; i++) { await p.mouse.wheel(0, 120); await p.waitForTimeout(30); } const z = await leggi();
  const dom = await p.evaluate(() => document.querySelectorAll('.lav *').length);
  console.log(JSON.stringify({ oggetti: N_OGG, aperturaMs: apertura, trascinamentoMs: trascina, fotogrammiTrascina: f, fotogrammiZoom: z, elementiDom: dom, errori: err.slice(0, 3) }));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
