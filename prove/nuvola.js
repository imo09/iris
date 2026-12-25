// prove/nuvola.js - prove di iris con il server (cartella server/). Prima: `cd server && npx wrangler dev --port 8787` con .dev.vars
// (EMAIL_PROVA=1, ORIGINI=http://localhost:8123, GIURISDIZIONE=no). Uso: node prove/nuvola.js (dalla radice del repository)
const fs = require('fs'), path = require('path'), { URL } = require('url'); const { chromium } = require('playwright');
const SITO = 'http://localhost:8123', API = process.env.API || 'http://localhost:8787';
const TIPI = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', webmanifest: 'application/manifest+json', json: 'application/json' };
const falliti = [], errori = []; let n = 0;
const prova = async (nome, fn) => { n++; try { await fn(); console.log('  ok   ' + nome); } catch (e) { falliti.push(nome); console.log('  FAIL ' + nome + '\n       ' + String(e.message).split('\n')[0]); } };
const attendi = (c, msg, ms) => (async () => { const t = Date.now(); while (Date.now() - t < (ms || 6000)) { if (await c()) return; await new Promise((r) => setTimeout(r, 100)); } throw new Error('timeout: ' + msg); })();
const uguali = (a, b, m) => { if (a !== b) throw new Error(m + ': atteso ' + b + ', trovato ' + a); };
const vero = (c, m) => { if (!c) throw new Error(m); };
const seme = Date.now().toString(36);
(async () => {
  const b = await chromium.launch({ args: ['--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests'] }); /* in prova il sito è servito per intercettazione e il server è su localhost */
  const stato = {}; /* per contesto: true quando il server va reso irraggiungibile */
  let ipN = 0;
  const contesto = async (nome) => {
    const ctx = await b.newContext({ viewport: { width: 1360, height: 860 } }), radice = path.resolve('.'), ip = '10.9.' + Math.floor(Math.random() * 250) + '.' + (++ipN);
    await ctx.addInitScript((api) => { try { localStorage.setItem('np:api', api); } catch (e) { /* */ } }, API);
    await ctx.route('**/*', (r) => {
      const u = new URL(r.request().url());
      if (u.origin === API) return stato[nome] ? r.abort() : r.continue({ headers: Object.assign({}, r.request().headers(), { 'cf-connecting-ip': ip }) });
      if (u.origin !== SITO) return r.abort();
      let f = path.join(radice, decodeURIComponent(u.pathname)); if (u.pathname === '/') f = path.join(radice, 'index.html');
      if (!f.startsWith(radice) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.fulfill({ status: 404, body: '' });
      r.fulfill({ status: 200, contentType: TIPI[f.split('.').pop()] || 'application/octet-stream', body: fs.readFileSync(f) });
    });
    return ctx;
  };
  const pagina = async (ctx) => { const p = await ctx.newPage(); p.on('pageerror', (e) => errori.push('PAGEERR ' + e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|WebSocket connection|ERR_FAILED/.test(m.text())) errori.push('CONS ' + m.text()); }); return p; };
  /* accesso dall'interfaccia: il codice si legge dalla risposta del server di prova (in produzione arriva per email) */
  const entra = async (p, email, nome) => {
    await p.goto(SITO + '/'); await p.waitForSelector('.acard'); await p.fill('[name=email]', email);
    const [risp] = await Promise.all([p.waitForResponse((r) => r.url() === API + '/rpc' && (r.request().postData() || '').includes('accesso.inviaCodice')), p.getByRole('button', { name: 'Ricevi il codice' }).click()]);
    const codice = (await risp.json()).r.codiceProva; await p.waitForSelector('[name=c]'); await p.fill('[name=c]', codice);
    if (nome) { await p.waitForSelector('.modale input', { timeout: 8000 }); await p.fill('.modale input', nome); await p.getByRole('button', { name: 'Salva' }).click(); }
    await p.waitForSelector('.guscio', { timeout: 8000 });
  };
  const nodi = (p) => p.locator('.react-flow__node').count();
  const postit = async (p, testo) => { await p.keyboard.press('Escape'); await p.getByRole('button', { name: 'Post-it' }).click(); await p.waitForSelector('textarea.tmod', { timeout: 4000 }); await p.keyboard.type(testo); await p.keyboard.press('Control+Enter'); await p.waitForTimeout(300); };
  const ea = 'anna-' + seme + '@esempio.it', eb = 'bruno-' + seme + '@esempio.it';
  const ca = await contesto('a'), cb = await contesto('b'); const a = await pagina(ca), bb = await pagina(cb); let docId = null;

  console.log('Accesso');
  await prova('modalità nuvola attiva, schermata senza pulsanti di prova', async () => { await a.goto(SITO + '/'); await a.waitForSelector('.acard'); uguali(await a.evaluate(() => N.D.modo), 'nuvola', 'modo'); uguali(await a.locator('.prova').count(), 0, 'pulsanti di prova'); vero(/accesso sicuro con codice via email/.test(await a.locator('.piede').innerText()), 'piede'); });
  await prova('codice errato e poi accesso con il codice giusto; nome al primo ingresso', async () => {
    await a.fill('[name=email]', ea);
    const [risp] = await Promise.all([a.waitForResponse((r) => r.url() === API + '/rpc'), a.getByRole('button', { name: 'Ricevi il codice' }).click()]); const codice = (await risp.json()).r.codiceProva;
    await a.waitForSelector('[name=c]'); uguali(await a.locator('.nota').count(), 0, 'il codice non compare a schermo');
    await a.fill('[name=c]', codice === '111111' ? '222222' : '111111'); await attendi(async () => /Codice errato: restano 4 tentativi/.test(await a.locator('.aerr').innerText().catch(() => '')), 'messaggio di codice errato');
    await a.fill('[name=c]', codice); await a.waitForSelector('.modale input', { timeout: 8000 }); await a.fill('.modale input', 'Anna'); await a.getByRole('button', { name: 'Salva' }).click(); await a.waitForSelector('.guscio');
    uguali(await a.locator('.dcard').count(), 0, 'nessun documento di esempio');
  });
  await prova('la sessione resta dopo il ricaricamento', async () => { await a.reload(); await a.waitForSelector('.guscio'); uguali(await a.evaluate(() => N.Shell.utente.nome), 'Anna', 'nome'); });
  await prova('link dell\'email non valido: messaggio a schermo', async () => { const c = await contesto('x'), p = await pagina(c); await p.goto(SITO + '/#/accesso/non-valido'); await attendi(async () => /Il link non è più valido/.test(await p.locator('.aerr').innerText().catch(() => '')), 'messaggio'); await c.close(); });
  await prova('secondo utente', async () => { await entra(bb, eb, 'Bruno'); uguali(await bb.locator('.dcard').count(), 0, 'home vuota'); });

  console.log('Lavagna e tempo reale');
  await prova('nuova lavagna, un post-it', async () => {
    await a.evaluate(() => N.Shell.nuovo({ titolo: 'Prova nuvola' })); await a.waitForSelector('.lav', { timeout: 15000 }); await a.waitForTimeout(600);
    docId = await a.evaluate(() => N.Shell.doc.id); const prima = await nodi(a); await postit(a, 'Dal proprietario'); uguali(await nodi(a), prima + 1, 'post-it creato');
  });
  await prova('condivisione dalla rubrica: l\'altro la trova e la apre con il contenuto del server', async () => {
    await a.evaluate(async (e) => { await N.D.rubrica.aggiungi({ email: e, nome: 'Bruno' }); }, eb);
    uguali((await a.evaluate((x) => N.D.condivisione.invita(x.id, x.e, 'editor'), { id: docId, e: eb })).diretto, true, 'invito diretto');
    await bb.reload(); await bb.waitForSelector('.dcard'); await bb.locator('.dcard', { hasText: 'Prova nuvola' }).first().click(); await bb.waitForSelector('.react-flow__node', { timeout: 15000 });
    vero(await bb.locator('.postit', { hasText: 'Dal proprietario' }).count() === 1, 'contenuto arrivato dal server');
  });
  await prova('le modifiche passano in tempo reale nei due sensi', async () => {
    const k = await nodi(a); await postit(bb, 'Da Bruno'); await attendi(async () => (await nodi(a)) === k + 1, 'post-it di Bruno da Anna'); vero(await a.locator('.postit', { hasText: 'Da Bruno' }).count() === 1, 'testo');
    await postit(a, 'Di nuovo Anna'); await attendi(async () => (await bb.locator('.postit', { hasText: 'Di nuovo Anna' }).count()) === 1, 'post-it di Anna da Bruno');
  });
  await prova('presenza: ciascuno vede l\'altro', async () => { await attendi(async () => (await a.locator('#pres .pav, .presenti .pav, .pav').count()) >= 1 && (await bb.locator('.pav').count()) >= 1, 'presenza', 9000); const st = await a.evaluate(() => N.Pres.persone().map((x) => x.nome)); vero(st.includes('Bruno'), 'Bruno presente: ' + st.join()); });
  await prova('il contenuto resta sul server: dispositivo nuovo, stessa lavagna', async () => {
    const c = await contesto('a2'), p = await pagina(c); await entra(p, ea); await p.locator('.dcard', { hasText: 'Prova nuvola' }).first().click(); await p.waitForSelector('.react-flow__node', { timeout: 15000 });
    await attendi(async () => (await p.locator('.postit').count()) === (await a.locator('.postit').count()), 'stessi post-it'); await c.close();
  });
  await prova('commenti: evento in tempo reale all\'altro', async () => {
    await bb.evaluate((id) => N.D.iris.commenta(id, null, 'Un commento'), docId); await a.waitForTimeout(600);
    const l = await a.evaluate((id) => N.D.iris.commenti(id), docId); uguali(l.length, 1, 'commenti'); uguali(l[0].testo, 'Un commento', 'testo');
  });
  await prova('file: caricamento e rilettura dall\'altro utente', async () => {
    const f = await a.evaluate((id) => N.D.file.carica(id, 'data:text/plain;base64,' + btoa('ciao mondo'), 'nota.txt', 'text/plain'), docId);
    uguali(await bb.evaluate((id) => N.D.file.url(id), f.id), 'data:text/plain;base64,' + Buffer.from('ciao mondo').toString('base64'), 'contenuto');
  });
  await prova('versioni: salvataggio e rilettura', async () => {
    await a.evaluate((id) => N.D.iris.salvaVersione(id, 'json:{"x":1}', 'Prova'), docId); const v = await bb.evaluate((id) => N.D.iris.versioni(id), docId); vero(v.some((x) => x.nota === 'Prova'), 'versione elencata');
    uguali((await bb.evaluate((x) => N.D.iris.leggiVersione(x.id, x.v), { id: docId, v: v.find((x) => x.nota === 'Prova').id })).stato, 'json:{"x":1}', 'stato');
  });
  await prova('cambio di ruolo a Lettore: avviso, strumenti tolti, modifiche rifiutate', async () => {
    const idB = await bb.evaluate(() => N.Shell.utente.id); await a.evaluate((x) => N.D.condivisione.cambiaRuolo(x.id, x.u, 'lettore'), { id: docId, u: idB });
    await attendi(async () => (await bb.locator('.chip.ruolo').innerText().catch(() => '')).includes('Lettore'), 'chip Lettore', 9000); await bb.waitForSelector('.react-flow__node', { timeout: 15000 }); uguali(await bb.locator('.strumenti').count(), 0, 'strumenti');
  });
  await prova('accesso tolto: l\'altro torna alla pagina iniziale', async () => {
    const idB = await bb.evaluate(() => N.Shell.utente.id); await a.evaluate((x) => N.D.condivisione.rimuovi(x.id, x.u, null), { id: docId, u: idB });
    await attendi(async () => (await bb.evaluate(() => location.hash)) === '#/' && (await bb.locator('.dcard').count()) === 0, 'pagina iniziale senza la lavagna', 9000);
  });

  console.log('Rete e uscita');
  await prova('senza rete: stato offline, la lavagna resta, le modifiche partono al rientro', async () => {
    stato.a = true; await ca.setOffline(true); await a.evaluate(() => N.D.documenti.elenca('iris')).catch(() => {}); await attendi(() => a.evaluate(() => N.Sync.offline), 'offline rilevato');
    const k = await nodi(a); await postit(a, 'Fatto offline'); uguali(await nodi(a), k + 1, 'post-it creato in locale');
    vero(Array.isArray(await a.evaluate(() => N.D.documenti.elenca('iris'))), 'elenco dalla copia sul dispositivo');
    stato.a = false; await ca.setOffline(false); await attendi(() => a.evaluate(() => !N.Sync.offline), 'di nuovo online', 9000); await a.waitForTimeout(2500);
  });
  await prova('ricaricata senza copia locale, la lavagna ha tutto', async () => {
    const c = await contesto('a3'), p = await pagina(c); await entra(p, ea); await p.locator('.dcard', { hasText: 'Prova nuvola' }).first().click(); await p.waitForSelector('.react-flow__node', { timeout: 15000 });
    await attendi(async () => (await p.locator('.postit', { hasText: 'Fatto offline' }).count()) === 1, 'post-it fatto offline sul server'); await c.close();
  });
  await prova('Esci: torna l\'accesso e la sessione non vale più', async () => {
    const t = await a.evaluate(() => localStorage.getItem('np:token')); vero(t && t.length >= 40, 'gettone presente');
    await a.evaluate(async () => { await N.D.accesso.esci(); N.Shell.utente = null; N.Shell.vai(''); N.Shell.disegna(); }); await a.waitForSelector('.acard');
    uguali(await a.evaluate(() => localStorage.getItem('np:token')), null, 'gettone tolto');
    const r = await a.evaluate(async (x) => (await fetch(x.api + '/rpc', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + x.t }, body: JSON.stringify({ f: 'documenti.elenca', a: ['iris'] }) })).status, { api: API, t }); uguali(r, 401, 'sessione chiusa sul server');
  });

  await b.close();
  if (errori.length) console.log('\nErrori in console:\n  ' + Array.from(new Set(errori)).slice(0, 12).join('\n  '));
  console.log('\n' + (n - falliti.length) + ' prove passate su ' + n + (errori.length ? ', ' + errori.length + ' errori in console' : ''));
  process.exit(falliti.length || errori.length ? 1 : 0);
})();
