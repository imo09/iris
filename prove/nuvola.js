// prove/nuvola.js - prove di iris con il server (cartella server/). Prima: `cd server && npx wrangler dev --port 8787` con .dev.vars
// (EMAIL_PROVA=1, ORIGINI=http://localhost:8123, GIURISDIZIONE=no). Uso: node prove/nuvola.js (dalla radice del repository)
// Con il server su un'altra porta: API=http://localhost:8789 node prove/nuvola.js (la pagina viene servita con quella porta nella regola di sicurezza)
const fs = require('fs'), path = require('path'), { URL } = require('url'); const { chromium } = require('playwright');
const SITO = 'http://localhost:8123', API_PAGINA = 'http://localhost:8787', API = process.env.API || API_PAGINA;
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
      /* la regola di sicurezza della pagina ammette il server locale sulla porta 8787: se la prova ne usa un'altra, la regola resta la stessa con quella porta */
      if (API !== API_PAGINA && f === path.join(radice, 'index.html')) return r.fulfill({ status: 200, contentType: TIPI.html, body: fs.readFileSync(f, 'utf8').split(new URL(API_PAGINA).host).join(new URL(API).host) });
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
    /* conto senza password: dopo il codice c'è il passo "Imposta una password", che qui si rimanda */
    await p.waitForSelector('.guscio, .acard [data-dopo]', { timeout: 8000 }); if (await p.locator('.acard [data-dopo]').count()) await p.getByRole('button', { name: 'Più tardi' }).click();
    await p.waitForSelector('.guscio', { timeout: 8000 });
  };
  const nodi = (p) => p.locator('.react-flow__node').count();
  const postit = async (p, testo) => { await p.keyboard.press('Escape'); await p.getByRole('button', { name: 'Post-it' }).click(); await p.waitForSelector('textarea.tmod', { timeout: 4000 }); await p.keyboard.type(testo); await p.keyboard.press('Control+Enter'); await p.waitForTimeout(300); };
  const ea = 'anna-' + seme + '@esempio.it', eb = 'bruno-' + seme + '@esempio.it', ec = 'carla-' + seme + '@esempio.it';
  /* cursori e viste: il punto della lavagna sotto un punto dello schermo, quello dove si vede il cursore di un altro, il suo scarto dal centro, il centro e lo zoom della vista */
  const puntoSotto = (p, x, y) => p.evaluate((q) => { const l = document.querySelector('.lav .react-flow').getBoundingClientRect(), v = new DOMMatrix(getComputedStyle(document.querySelector('.react-flow__viewport')).transform); return { x: (q.x - l.left - v.e) / v.a, y: (q.y - l.top - v.f) / v.a }; }, { x, y });
  const puntoCursore = (p) => p.evaluate(() => { const m = new DOMMatrix(getComputedStyle(document.querySelector('.cursore')).transform), v = new DOMMatrix(getComputedStyle(document.querySelector('.react-flow__viewport')).transform); return { x: (m.e - v.e) / v.a, y: (m.f - v.f) / v.a }; });
  const scarto = (p) => p.evaluate(() => { const l = document.querySelector('.lav .react-flow').getBoundingClientRect(), m = new DOMMatrix(getComputedStyle(document.querySelector('.cursore')).transform); return { dx: Math.round(m.e - l.width / 2), dy: Math.round(m.f - l.height / 2) }; });
  const vistaDi = (p) => p.evaluate(() => { const m = new DOMMatrix(getComputedStyle(document.querySelector('.react-flow__viewport')).transform), l = document.querySelector('.lav .react-flow').getBoundingClientRect(); return { cx: (l.width / 2 - m.e) / m.a, cy: (l.height / 2 - m.f) / m.a, zoom: m.a }; });
  const alCentro = (p, msg) => attendi(async () => { const q = await scarto(p); return Math.abs(q.dx) <= 2 && Math.abs(q.dy) <= 2; }, msg);
  const stessaVista = (p, q, msg) => attendi(async () => { const v = await vistaDi(p), w = await vistaDi(q); return Math.abs(v.cx - w.cx) < 3 && Math.abs(v.cy - w.cy) < 3 && Math.abs(v.zoom - w.zoom) < 0.01; }, msg);
  const sposta = async (p, dx, dy) => { await p.mouse.move(400, 300); await p.mouse.down({ button: 'right' }); await p.mouse.move(400 + dx, 300 + dy, { steps: 4 }); await p.mouse.up({ button: 'right' }); await p.waitForTimeout(150); };
  const avatarAltro = (p) => p.locator('.pres-lav .pav-l:not(.io)').first();
  const ca = await contesto('a'), cb = await contesto('b'); const a = await pagina(ca), bb = await pagina(cb); let docId = null;

  console.log('Accesso');
  await prova('modalità nuvola attiva, schermata senza pulsanti di prova', async () => { await a.goto(SITO + '/'); await a.waitForSelector('.acard'); uguali(await a.evaluate(() => N.D.modo), 'nuvola', 'modo'); uguali(await a.locator('.prova').count(), 0, 'pulsanti di prova'); vero(/accesso sicuro con codice via email/.test(await a.locator('.piede').innerText()), 'piede'); });
  await prova('codice errato e poi accesso con il codice giusto; nome al primo ingresso', async () => {
    await a.fill('[name=email]', ea);
    const [risp] = await Promise.all([a.waitForResponse((r) => r.url() === API + '/rpc'), a.getByRole('button', { name: 'Ricevi il codice' }).click()]); const codice = (await risp.json()).r.codiceProva;
    await a.waitForSelector('[name=c]'); uguali(await a.locator('.nota').count(), 0, 'il codice non compare a schermo');
    await a.fill('[name=c]', codice === '111111' ? '222222' : '111111'); await attendi(async () => /Codice errato: restano 4 tentativi/.test(await a.locator('.aerr').innerText().catch(() => '')), 'messaggio di codice errato');
    await a.fill('[name=c]', codice); await a.waitForSelector('.modale input', { timeout: 8000 }); await a.fill('.modale input', 'Anna'); await a.getByRole('button', { name: 'Salva' }).click(); await a.getByRole('button', { name: 'Più tardi' }).click(); /* passo "Imposta una password" */ await a.waitForSelector('.guscio');
    uguali(await a.locator('.dcard').count(), 0, 'nessun documento di esempio');
  });
  await prova('la sessione resta dopo il ricaricamento', async () => { await a.reload(); await a.waitForSelector('.guscio'); uguali(await a.evaluate(() => N.Shell.utente.nome), 'Anna', 'nome'); });
  await prova('link dell\'email non valido: messaggio a schermo', async () => { const c = await contesto('x'), p = await pagina(c); await p.goto(SITO + '/#/accesso/non-valido'); await p.getByRole('button', { name: 'Entra', exact: true }).click(); /* con il server il link chiede conferma */ await attendi(async () => /Il link non è più valido/.test(await p.locator('.aerr').innerText().catch(() => '')), 'messaggio'); await c.close(); });
  await prova('secondo utente', async () => { await entra(bb, eb, 'Bruno'); uguali(await bb.locator('.dcard').count(), 0, 'home vuota'); });

  console.log('Benvenuto ed esempio completo con il server');
  await prova('pagina iniziale vuota: benvenuto con le partenze grandi al posto della striscia, nessuna lavagna nata da sola', async () => {
    await bb.waitForSelector('.bv'); uguali(await bb.locator('.bv-p').count(), 4, 'partenze grandi'); uguali(await bb.locator('.tp-home').count(), 0, 'striscia dei template insieme al benvenuto');
    vero(await bb.getByRole('button', { name: 'Apri un esempio completo' }).isVisible(), 'pulsante dell\'esempio'); uguali((await bb.evaluate(() => N.D.documenti.elenca('iris'))).length, 0, 'documenti sul server');
  });
  await prova('"Apri un esempio completo": la vetrina nasce su richiesta, con chi la chiede come unico autore, e resta sul server', async () => {
    const leggi = (p) => p.evaluate(async () => { const io = N.Shell.utente.id, d = N.Shell.doc, x = await N.Shell.cfg.esportaContenuto(d), c = x.contenuto;
      return { io, oggetti: c.oggetti.length, postit: c.oggetti.filter((o) => o.tipo === 'postit').length, altrui: c.oggetti.filter((o) => (o.tipo === 'postit' ? o.autore !== io : o.autore != null)).length, voti: Object.keys(c.voti).sort(), risposte: Object.keys(c.risposte), file: Object.keys(x.file).length, commenti: x.commenti.map((k) => k.autore), membri: (await N.D.condivisione.membri(d.id)).map((m) => m.utente) }; });
    const c = await contesto('c'), p = await pagina(c); await entra(p, ec, 'Carla'); await p.waitForSelector('.bv'); uguali((await p.evaluate(() => N.D.documenti.elenca('iris'))).length, 0, 'prima della richiesta non esiste');
    await p.getByRole('button', { name: 'Apri un esempio completo' }).dblclick(); await p.waitForSelector('.react-flow__node', { timeout: 20000 }); await p.waitForTimeout(800);
    uguali((await p.evaluate(() => N.D.documenti.elenca('iris'))).map((d) => d.titolo + '/' + d.ruolo).join(), 'Vetrina di iris/proprietario', 'una sola lavagna, anche con due clic');
    const r = await leggi(p); vero(r.oggetti > 80 && r.postit > 20, 'vetrina incompleta: ' + r.oggetti + ' oggetti, ' + r.postit + ' post-it'); uguali(r.altrui, 0, 'oggetti con un altro autore');
    vero(r.voti.length >= 4 && r.voti.every((k) => k.endsWith('|' + r.io)), 'voti di altri: ' + r.voti.join()); vero(r.risposte.length === 1 && r.risposte[0].endsWith('|' + r.io), 'risposte di altri: ' + r.risposte.join());
    uguali(r.commenti.join(), r.io, 'autore del commento'); uguali(r.membri.join(), r.io, 'membri'); uguali(r.file, 2, 'file allegati');
    /* dispositivo nuovo, senza copia locale: tutto arriva dal server, immagine compresa */
    const c2 = await contesto('c2'), p2 = await pagina(c2); await entra(p2, ec); await p2.waitForSelector('.dcard'); uguali(await p2.locator('.bv').count(), 0, 'benvenuto con una lavagna in elenco'); uguali(await p2.locator('.dcard').count(), 1, 'lavagne in elenco');
    await p2.locator('.dcard', { hasText: 'Vetrina di iris' }).click(); await p2.waitForSelector('.react-flow__node', { timeout: 15000 }); await attendi(async () => p2.evaluate(() => { const i = document.querySelector('.react-flow__node-immagine img'); return !!i && i.complete && i.naturalWidth > 0; }), 'immagine della vetrina dal server', 9000);
    const r2 = await leggi(p2); uguali(r2.oggetti, r.oggetti, 'oggetti sul server'); uguali(r2.voti.join(), r.voti.join(), 'voti sul server'); uguali(r2.altrui, 0, 'autori sul server'); uguali(r2.file, 2, 'file sul server'); uguali(r2.commenti.join(), r.io, 'commento sul server');
    await c.close(); await c2.close();
  });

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
  console.log('Cursori, "Segui" e "Vai da" attraverso il server');
  await prova('cursori: ciascuno vede il cursore dell\'altro con il nome, nel punto giusto della lavagna', async () => {
    await a.keyboard.press('Escape'); await bb.keyboard.press('Escape'); await bb.mouse.move(640, 430); await bb.waitForTimeout(90); await bb.mouse.move(700, 520);
    await attendi(async () => (await a.locator('.cursore').count()) === 1, 'cursore di Bruno da Anna'); uguali(await a.locator('.cursore span').innerText(), 'Bruno', 'nome sull\'etichetta');
    const vero1 = await puntoSotto(bb, 700, 520); await attendi(async () => { const q = await puntoCursore(a); return Math.abs(q.x - vero1.x) < 2 && Math.abs(q.y - vero1.y) < 2; }, 'il cursore di Bruno non è dove Bruno punta');
    await a.mouse.move(520, 380); await a.waitForTimeout(90); await a.mouse.move(560, 300); await attendi(async () => (await bb.locator('.cursore').count()) === 1, 'cursore di Anna da Bruno'); uguali(await bb.locator('.cursore span').innerText(), 'Anna', 'nome sull\'etichetta');
    const vero2 = await puntoSotto(a, 560, 300); await attendi(async () => { const q = await puntoCursore(bb); return Math.abs(q.x - vero2.x) < 2 && Math.abs(q.y - vero2.y) < 2; }, 'il cursore di Anna non è dove Anna punta');
  });
  await prova('"Vai da" dal menu dell\'avatar: la vista di Anna si centra sul cursore di Bruno, senza cambiare zoom, e il cursore lampeggia', async () => {
    await sposta(a, 150, 90); const prima = await scarto(a), z = (await vistaDi(a)).zoom; vero(Math.abs(prima.dx) > 40 || Math.abs(prima.dy) > 40, 'cursore già al centro: ' + JSON.stringify(prima));
    const vb = await vistaDi(bb); await avatarAltro(a).click(); await a.locator('.pop').getByText('Vai da Bruno', { exact: true }).click(); await a.waitForSelector('.cursore.lampo .lampo-c'); await alCentro(a, 'cursore di Bruno al centro dopo "Vai da"');
    vero(Math.abs((await vistaDi(a)).zoom - z) < 0.001, 'lo zoom è cambiato'); uguali(await a.locator('.segui-pill').count(), 0, '"Vai da" non è "Segui"'); await attendi(async () => (await a.locator('.lampo-c').count()) === 0, 'il lampo finisce', 4000);
    const vb2 = await vistaDi(bb); vero(vb.cx === vb2.cx && vb.cy === vb2.cy && vb.zoom === vb2.zoom, 'la vista di Bruno si è mossa');
  });
  await prova('"Vai da" con un clic sull\'etichetta del cursore e con un doppio clic sull\'avatar', async () => {
    await sposta(a, -130, 70); await a.locator('.cursore span').click(); await a.waitForSelector('.cursore.lampo'); await alCentro(a, 'cursore al centro dopo il clic sull\'etichetta'); await a.waitForTimeout(1700);
    await sposta(a, 110, -80); await avatarAltro(a).dblclick(); await a.waitForSelector('.cursore.lampo'); await alCentro(a, 'cursore al centro dopo il doppio clic'); uguali(await a.locator('.pop').count(), 0, 'menu rimasto aperto');
    /* il cursore si muove e "Vai da" lo ritrova nel punto nuovo */
    await bb.mouse.move(300, 640); await bb.waitForTimeout(90); await bb.mouse.move(260, 700); const dove = await puntoSotto(bb, 260, 700); await attendi(async () => { const q = await puntoCursore(a); return Math.abs(q.x - dove.x) < 2 && Math.abs(q.y - dove.y) < 2; }, 'cursore di Bruno nel punto nuovo');
    await avatarAltro(a).dblclick(); await alCentro(a, 'cursore al centro nel punto nuovo'); const v = await vistaDi(a); vero(Math.abs(v.cx - dove.x) < 3 && Math.abs(v.cy - dove.y) < 3, 'centro della vista di Anna: ' + JSON.stringify(v) + ', cursore di Bruno: ' + JSON.stringify(dove));
  });
  await prova('"Segui": la vista di Anna tiene dietro a quella di Bruno, spostamenti e zoom, finché Anna non tocca la lavagna', async () => {
    await avatarAltro(a).click(); await a.locator('.pop').getByText('Segui Bruno', { exact: true }).click(); await a.waitForSelector('.segui-pill'); vero(/Stai seguendo Bruno/.test(await a.locator('.segui-pill').innerText()), 'pillola'); await stessaVista(a, bb, 'vista di Anna su quella di Bruno');
    await sposta(bb, -160, 100); await stessaVista(a, bb, 'Anna segue lo spostamento'); await bb.getByRole('button', { name: 'Ingrandisci lo zoom' }).click(); await bb.waitForTimeout(500); await stessaVista(a, bb, 'Anna segue lo zoom');
    await a.locator('.react-flow__pane').click({ position: { x: 700, y: 760 } }); await attendi(async () => (await a.locator('.segui-pill').count()) === 0, 'smette di seguire al primo tocco'); const va = await vistaDi(a);
    await sposta(bb, 120, -60); await bb.waitForTimeout(500); const va2 = await vistaDi(a); vero(Math.abs(va.cx - va2.cx) < 1 && Math.abs(va.cy - va2.cy) < 1, 'la vista di Anna segue ancora Bruno');
  });
  await prova('"Porta tutti qui": Bruno viene portato nella vista di Anna, finché Anna non smette di farsi seguire', async () => {
    await sposta(a, 90, 140); await a.locator('.pres-lav .pav-l.io').click(); await a.locator('.pop').getByText('Porta tutti qui', { exact: true }).click();
    await bb.waitForSelector('.segui-pill'); vero(/Stai seguendo Anna/.test(await bb.locator('.segui-pill').innerText()), 'pillola da Bruno'); await attendi(async () => /Anna ti ha portato nella sua vista/.test(await bb.locator('#toasts').innerText().catch(() => '')), 'avviso a Bruno'); await stessaVista(bb, a, 'vista di Bruno su quella di Anna');
    await a.locator('.pres-lav .pav-l.io').click(); await a.locator('.pop').getByText('Smetti di farti seguire', { exact: true }).click(); await attendi(async () => (await bb.locator('.segui-pill').count()) === 0, 'Bruno non segue più');
    for (const p of [a, bb]) { await p.keyboard.press('Escape'); await p.keyboard.press('Shift+1'); } await a.waitForTimeout(500);
  });

  console.log('Persistenza, commenti, file e versioni');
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
  /* revisione 0.5: le correzioni e le funzioni nuove passano dallo stesso strato dati, quindi valgono anche con il server */
  await prova('commento eliminato dal pannello e recuperato con Annulla, anche sul server', async () => {
    await a.getByRole('button', { name: /Commenti/ }).click(); await a.waitForSelector('.pcom'); await a.locator('.pcom .pazioni .btn', { hasText: 'Elimina' }).first().click();
    await attendi(async () => (await bb.evaluate((id) => N.D.iris.commenti(id), docId)).length === 0, 'eliminato sul server'); await a.locator('#toasts .toast', { hasText: 'Commento eliminato' }).locator('.tbtn').click();
    await attendi(async () => (await bb.evaluate((id) => N.D.iris.commenti(id), docId)).length === 1 && (await a.locator('.pcom').count()) === 1, 'recuperato sul server e nel pannello'); await a.locator('.pann [aria-label=Chiudi]').click();
  });
  await prova('seleziona simili, cornice attorno alla selezione e riepilogo in testo; l\'altro vede la cornice', async () => {
    await ca.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: SITO }); await a.keyboard.press('Escape'); await a.locator('.react-flow__node-postit', { hasText: 'Di nuovo Anna' }).click({ position: { x: 12, y: 12 } });
    await a.locator('.barra-ogg').getByRole('button', { name: 'Altro' }).click(); await a.locator('.pop').getByText('Seleziona simili', { exact: true }).click(); await a.waitForTimeout(300); uguali(await a.locator('.react-flow__node.selected').count(), 3, 'post-it simili selezionati');
    await a.locator('.strumenti').getByRole('button', { name: 'Cornice', exact: true }).click(); await attendi(async () => (await bb.locator('.react-flow__node-cornice').count()) === 1, 'cornice arrivata all\'altro');
    await a.keyboard.press('Escape'); await a.getByRole('button', { name: 'Esporta' }).click(); await a.getByText('Riepilogo in testo', { exact: true }).click(); await attendi(async () => /copiato negli appunti/.test(await a.locator('#toasts').innerText().catch(() => '')), 'avviso del riepilogo');
    const t = (await a.evaluate(() => navigator.clipboard.readText())).split('\n'); vero(t[0] === 'Prova nuvola' && / - 3 post-it$/.test(t[1]) && t[3] === 'Cornice' && t.includes('- Da Bruno'), 'riepilogo: ' + t.join(' | '));
  });
  await prova('timer: chi ha l\'orologio sfasato lo vede finire insieme agli altri (ora del server)', async () => {
    vero(await a.evaluate(() => typeof N.Nuvola.scarto === 'number' && Math.abs(N.Nuvola.scarto) < 5000), 'scarto del server non ricevuto'); const prima = await bb.evaluate(() => { const p = N.Nuvola.scarto; N.Nuvola.scarto = p + 60000; return p; });
    await a.getByRole('button', { name: 'Timer' }).click(); await a.locator('.tpanel .btn', { hasText: '3 min' }).click(); await attendi(async () => /0[12]:\d\d/.test(await bb.locator('.timer-pill b').innerText().catch(() => '')), 'timer visibile all\'altro');
    await bb.waitForTimeout(600); const tb = await bb.locator('.timer-pill b').innerText(), ta = await a.locator('.timer-pill b').innerText(); vero(/^(03:00|02:5\d)$/.test(ta) && /^(02:00|01:5\d)$/.test(tb), 'tempi: ' + ta + ' e ' + tb + ' (con un minuto di scarto simulato)');
    await bb.evaluate((p) => { N.Nuvola.scarto = p; }, prima); await a.locator('.timer-pill .tb', { hasText: 'Ferma' }).click(); await attendi(async () => (await bb.locator('.timer-pill').count()) === 0, 'timer fermato');
  });
  await prova('contenuti e presenza ostili da un altro utente: la lavagna resta in piedi e non esegue nulla', async () => {
    const OSTILE = '"><img src=x onerror="window.__xss=1">', k = await nodi(a);
    await bb.evaluate(async ({ id, OSTILE }) => { const x = await N.D.iris.apri(id), o = x.doc.getMap('oggetti'); window.__x = x;
      x.doc.transact(() => { o.set('h1', { id: 'h1', tipo: 'postit', x: 900, y: 0, w: 160, h: 140, testo: OSTILE, colore: 'url(https://tracciamento.invalid/a)' }); o.set('h2', { id: 'h2', tipo: 'link', x: 900, y: 200, w: 280, h: 84, url: 'javascript:window.__xss=2', titolo: OSTILE }); o.set('h3', 7); o.set('__proto__', { tipo: 'postit' }); }, 'azione');
      x.awareness.setLocalState({ utente: { id: 'x', nome: { a: 1 }, colore: OSTILE }, cursore: 'qui', selezione: { ids: 5 }, reazione: { id: 'r', e: { a: 1 }, x: 1, y: 1 }, richiamo: { id: {} } }); }, { id: docId, OSTILE });
    await attendi(async () => (await nodi(a)) === k + 3, 'oggetti ostili arrivati: ' + k + ' -> ' + await nodi(a)); await a.waitForTimeout(400);
    uguali(await a.locator('.lav .react-flow').count(), 1, 'lavagna caduta'); vero(await a.locator('.postit', { hasText: 'onerror' }).count() === 1, 'testo mostrato come testo'); vero(await a.locator('.react-flow__node[data-id=h2] .btn', { hasText: 'Apri' }).isDisabled(), 'link javascript: apribile');
    uguali(await a.evaluate(() => window.__xss), undefined, 'codice eseguito'); uguali(await a.locator('.lav img[src=x]').count(), 0, 'elementi iniettati');
    await bb.evaluate(async () => { const x = window.__x, o = x.doc.getMap('oggetti'); x.doc.transact(() => ['h1', 'h2', 'h3', '__proto__'].forEach((q) => o.delete(q)), 'azione'); await new Promise((ok) => setTimeout(ok, 400)); x.chiudi(); });
    await attendi(async () => (await nodi(a)) === k, 'pulizia');
  });
  await prova('cambio di ruolo a Lettore: avviso, strumenti tolti, modifiche rifiutate', async () => {
    const idB = await bb.evaluate(() => N.Shell.utente.id); await a.evaluate((x) => N.D.condivisione.cambiaRuolo(x.id, x.u, 'lettore'), { id: docId, u: idB });
    await attendi(async () => (await bb.locator('.chip.ruolo').innerText().catch(() => '')).includes('Lettore'), 'chip Lettore', 9000); await bb.waitForSelector('.react-flow__node', { timeout: 15000 }); uguali(await bb.locator('.strumenti').count(), 0, 'strumenti');
  });
  await prova('accesso tolto: l\'altro torna alla pagina iniziale', async () => {
    const idB = await bb.evaluate(() => N.Shell.utente.id); await a.evaluate((x) => N.D.condivisione.rimuovi(x.id, x.u, null), { id: docId, u: idB });
    await attendi(async () => (await bb.evaluate(() => location.hash)) === '#/' && (await bb.locator('.dcard').count()) === 0, 'pagina iniziale senza la lavagna', 9000);
  });

  console.log('Dotazione comune con il server');
  await prova('Impostazioni dall\'ingranaggio: versione senza "prova"; il tema si salva nel profilo e si ritrova su un altro dispositivo', async () => {
    await a.locator('#top [data-c="impostazioni"]').click(); await a.waitForSelector('.modale .firma'); const f = await a.locator('.modale .firma').innerText(), ver = await a.evaluate(() => N.APP.versione);
    vero(f.includes(ver) && !/prova/.test(f) && /nautargo$/.test(f.trim()), 'fondo delle Impostazioni: ' + f);
    await Promise.all([a.waitForResponse((r) => r.url() === API + '/rpc' && (r.request().postData() || '').includes('profilo.salva')), a.locator('[data-seg=tema] [data-v=scuro]').click()]);
    uguali(await a.evaluate(() => document.documentElement.dataset.tema), 'scuro', 'tema applicato'); await a.keyboard.press('Escape');
    const c = await contesto('a4'), p = await pagina(c); await entra(p, ea); uguali(await p.evaluate(() => document.documentElement.dataset.tema), 'scuro', 'tema sull\'altro dispositivo'); uguali(await p.evaluate(() => localStorage.getItem('np:tema')), 'scuro', 'copia per il prossimo avvio'); await c.close();
  });
  await prova('scrittura che non arriva al server: "Non salvato" con il rimedio, anche se nessuno raccoglie l\'errore', async () => {
    stato.a = true;
    const m = await a.evaluate((id) => N.D.documenti.rinomina(id, 'Titolo che non parte').then(() => 'riuscita', (e) => e.codice + '|' + e.message), docId); uguali(m, 'rete|Non salvato: connessione assente. Riprova quando torna la rete.', 'errore della scrittura');
    const l = await a.evaluate(() => N.D.condivisione.links('non-esiste').then(() => 'riuscita', (e) => e.message)); uguali(l, 'Connessione assente: riprova tra poco', 'errore di una lettura');
    await a.evaluate((id) => { N.D.documenti.rinomina(id, 'Titolo che non parte'); }, docId); await a.waitForSelector('#toasts .toast.bad'); vero(/^Non salvato: connessione assente/.test(await a.locator('#toasts .toast.bad').last().innerText()), 'avviso a schermo');
    stato.a = false; await attendi(() => a.evaluate(() => !N.Sync.offline), 'di nuovo online', 9000);
    uguali(await a.evaluate((id) => N.D.documenti.apri(id).then((d) => d.titolo), docId), 'Prova nuvola', 'sul server resta ciò che era salvato');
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
  console.log('Cestino, uscita dal documento, conto');
  const stato401 = (p, t) => p.evaluate(async (x) => (await fetch(x.api + '/rpc', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + x.t }, body: JSON.stringify({ f: 'documenti.elenca', a: ['iris'] }) })).status, { api: API, t });
  await prova('un collaboratore esce da solo da un documento condiviso', async () => {
    const d = await a.evaluate(async (e) => { const d = await N.D.documenti.crea('iris', 'Da cui uscire'); await N.D.condivisione.invita(d.id, e, 'editor'); return d; }, eb);
    await bb.reload(); await bb.waitForSelector('.dcard'); await bb.locator('[data-m="' + d.id + '"]').click(); await bb.locator('.pop button', { hasText: 'Esci dal documento' }).click();
    await bb.locator('.modale [data-si]').click(); await attendi(async () => (await bb.locator('.dcard').count()) === 0, 'documento sparito dalla pagina iniziale');
    uguali((await a.evaluate((id) => N.D.condivisione.membri(id), d.id)).length, 1, 'resta solo il proprietario');
  });
  await prova('dal cestino un documento si elimina per sempre, con conferma', async () => {
    const d = await a.evaluate(async () => { const d = await N.D.documenti.crea('iris', 'Da distruggere'); await N.D.documenti.elimina(d.id); N.Shell.vai(''); return d; });
    await a.goto(SITO + '/#/'); await a.reload(); await a.waitForSelector('.cest'); await a.locator('.cest > summary').click(); await a.locator('[data-dd="' + d.id + '"]').click();
    vero(/Non si può annullare/.test(await a.locator('.modale').innerText()), 'la conferma dice che non si annulla'); await a.locator('.modale [data-si]').click();
    await attendi(async () => !(await a.evaluate(() => N.D.documenti.elenca('iris'))).some((x) => x.titolo === 'Da distruggere'), 'documento eliminato');
    uguali(await a.evaluate((id) => N.D.documenti.apri(id).then(() => 'aperto', (e) => e.codice), d.id), 'assente', 'non esiste più');
  });
  await prova('link di invito: con il server chiede conferma prima di aggiungere', async () => {
    const x = await a.evaluate(async () => { const d = await N.D.documenti.crea('iris', 'Con link'); const l = await N.D.condivisione.creaLink(d.id, 'lettore', 7); return { id: d.id, codice: l.codice }; });
    await bb.goto(SITO + '/#/invito/' + x.codice); await bb.waitForSelector('.modale [data-si]'); uguali((await a.evaluate((id) => N.D.condivisione.membri(id), x.id)).length, 1, 'prima della conferma nessuno è aggiunto');
    await bb.locator('.modale [data-si]').click(); await bb.waitForSelector('.lav', { timeout: 15000 }); uguali((await a.evaluate((id) => N.D.condivisione.membri(id), x.id)).length, 2, 'dopo la conferma è tra i membri');
    await bb.goto(SITO + '/#/'); await bb.waitForSelector('.dcard');
  });
  await prova('Esci da tutti i dispositivi: cade anche la sessione dell\'altro dispositivo', async () => {
    const c = await contesto('b2'), p = await pagina(c); await entra(p, eb); const t2 = await p.evaluate(() => localStorage.getItem('np:token'));
    await bb.locator('.me').click(); await bb.locator('.pop button', { hasText: 'Esci da tutti i dispositivi' }).click(); await bb.locator('.modale [data-si]').click(); await bb.waitForSelector('.acard');
    uguali(await stato401(bb, t2), 401, 'sessione dell\'altro dispositivo chiusa'); await c.close();
  });
  await prova('Elimina il conto: chiede l\'email, cancella documenti e profilo', async () => {
    await entra(bb, eb); const t = await bb.evaluate(() => localStorage.getItem('np:token')); const mio = await bb.evaluate(() => N.D.documenti.crea('iris', 'Mio, da cancellare con il conto'));
    await bb.locator('.me').click(); await bb.locator('.pop button').first().click(); await bb.locator('.modale [data-c="conto"]').click(); await bb.waitForSelector('.modale [name=email]');
    await bb.fill('.modale [name=email]', 'sbagliata@esempio.it'); await bb.locator('.modale [data-si]').click(); await bb.waitForSelector('#toasts .toast'); vero(await bb.locator('.modale [name=email]').isVisible(), 'con l\'email sbagliata non succede nulla');
    await bb.fill('.modale [name=email]', eb); await bb.locator('.modale [data-si]').click(); await bb.waitForSelector('.acard'); uguali(await stato401(bb, t), 401, 'sessione chiusa');
    await entra(bb, eb, 'Bruno di nuovo'); uguali((await bb.evaluate(() => N.D.documenti.elenca('iris'))).length, 0, 'rientrando il conto è nuovo e vuoto'); vero(mio.id.length > 10, 'documento creato prima');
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
