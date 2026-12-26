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
  await prova('link dell\'email non valido: messaggio a schermo', async () => { const c = await contesto('x'), p = await pagina(c); await p.goto(SITO + '/#/accesso/non-valido'); await p.getByRole('button', { name: 'Entra', exact: true }).click(); /* con il server il link chiede conferma */ await attendi(async () => /Il link non è più valido/.test(await p.locator('.aerr').innerText().catch(() => '')), 'messaggio'); await c.close(); });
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
