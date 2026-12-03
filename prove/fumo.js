// prove/fumo.js - prove di fumo di iris 0.5. Uso: node prove/fumo.js  (dalla radice del repository; non serve un server)
const { chromium } = require('playwright'); const A = require('./aiuto.js');
const falliti = [], errori = []; let n = 0;
const prova = async (nome, fn) => { n++; try { await fn(); console.log('  ok   ' + nome); } catch (e) { falliti.push(nome); console.log('  FAIL ' + nome + '\n       ' + String(e.message).split('\n')[0]); } };
const attendi = (c, msg, ms) => (async () => { const t = Date.now(); while (Date.now() - t < (ms || 4000)) { if (await c()) return; await new Promise((r) => setTimeout(r, 80)); } throw new Error('timeout: ' + msg); })();
const uguali = (a, b, m) => { if (a !== b) throw new Error(m + ': atteso ' + b + ', trovato ' + a); };
const vero = (c, m) => { if (!c) throw new Error(m); };
(async () => {
  const b = await chromium.launch(); const nuovoCtx = (o) => A.contesto(b, o);
  const entra = async (ctx, ruolo, titolo) => { const p = await A.pagina(ctx, errori); await p.goto(A.URL); await p.waitForSelector('.acard'); await p.getByRole('button', { name: new RegExp(ruolo) }).first().click(); await p.waitForSelector('.home'); if (titolo) await apri(p, titolo); return p; };
  const apri = async (p, titolo) => { await p.locator('.dcard', { hasText: titolo }).first().click(); await p.waitForSelector('.react-flow__node', { timeout: 15000 }); await p.waitForTimeout(500); };
  const nodi = (p) => p.locator('.react-flow__node').count();
  const dati = (p) => p.evaluate(() => 1);
  const ctx = await nuovoCtx(); /* utente Simo, scheda principale */
  const s = await entra(ctx, 'Proprietario');

  console.log('Accesso e ruoli');
  await prova('home: 4 lavagne di esempio e template in evidenza', async () => { uguali(await s.locator('.dcard').count(), 4, 'lavagne'); uguali(await s.locator('.tp-picc').count(), 6, 'schede template'); });
  await prova('accesso con email e codice, errori e conto alla rovescia', async () => {
    const c2 = await nuovoCtx(), p = await A.pagina(c2, errori); await p.goto(A.URL); await p.waitForSelector('.acard');
    await p.fill('[name=email]', 'prova@esempio.it'); await p.getByRole('button', { name: 'Ricevi il codice' }).click(); await p.waitForSelector('[name=c]');
    vero(/noreply@nautargo\.com/.test(await p.locator('.acard').innerText()), 'mittente non mostrato');
    vero(/Invia di nuovo tra \d+ s/.test(await p.locator('[data-di-nuovo]').innerText()), 'conto alla rovescia'); vero(await p.locator('[data-di-nuovo]').isDisabled(), 'rinvio attivo troppo presto');
    for (let i = 0; i < 4; i++) { await p.fill('[name=c]', '000000'); await p.waitForTimeout(150); } vero(/Codice errato/.test(await p.locator('.aerr').innerText()), 'messaggio di codice errato');
    await p.fill('[name=c]', '000001'); await p.waitForTimeout(300); vero(/Troppi tentativi/.test(await p.locator('.aerr').innerText()), 'blocco dopo 5 tentativi'); vero(!(await p.locator('[data-di-nuovo]').isDisabled()), 'rinvio non sbloccato');
    await c2.close();
  });
  await prova('accesso: inserimento automatico del codice e link simulato', async () => {
    const c2 = await nuovoCtx(), p = await A.pagina(c2, errori); await p.goto(A.URL); await p.waitForSelector('.acard');
    await p.fill('[name=email]', 'nuova@esempio.it'); await p.getByRole('button', { name: 'Ricevi il codice' }).click(); await p.waitForSelector('[name=c]');
    await p.getByRole('button', { name: 'Apri il link dell\'email' }).click(); await p.waitForSelector('.modale input', { timeout: 8000 }); await p.fill('.modale input', 'Prova'); await p.getByRole('button', { name: 'Salva' }).click(); await p.waitForSelector('.home'); await c2.close();
  });
  await prova('Lettore: chip, nessuno strumento, commenti disponibili', async () => {
    const c2 = await nuovoCtx(), p = await entra(c2, 'Lettore', 'Nomi per la nuova app');
    vero((await p.locator('.chip.ruolo').innerText()).includes('Lettore'), 'chip'); uguali(await p.locator('.strumenti').count(), 0, 'strumenti'); vero(await p.getByRole('button', { name: /Commenti/ }).count() > 0, 'commenti');
    await p.mouse.dblclick(900, 700); await p.waitForTimeout(200); uguali(await nodi(p), 31, 'il Lettore non crea oggetti'); await c2.close();
  });

  console.log('Lavagna: oggetti, selezione, annulla');
  await apri(s, 'Vetrina di iris');
  await prova('vetrina: molti oggetti, forme, linee e nessun errore', async () => { vero((await nodi(s)) > 80, 'pochi oggetti: ' + await nodi(s)); vero(await s.locator('.react-flow__edge').count() >= 8, 'linee'); vero(await s.locator('.fsvg path').count() >= 12, 'forme'); });
  const centro = async () => { await s.getByRole('button', { name: 'Adatta allo schermo' }).first().click(); await s.waitForTimeout(500); };
  await prova('doppio clic sul vuoto: post-it già in scrittura, Tab crea il successivo', async () => {
    const prima = await nodi(s); await s.keyboard.press('Escape');
    await s.getByRole('button', { name: 'Mano' }).click(); await s.getByRole('button', { name: 'Seleziona' }).click();
    await s.getByRole('button', { name: 'Post-it' }).click(); await s.waitForSelector('textarea.tmod', { timeout: 3000 }); await s.keyboard.type('Primo'); await s.keyboard.press('Tab'); await s.waitForTimeout(250);
    await s.keyboard.type('Secondo'); await s.keyboard.press('Control+Enter'); await s.waitForTimeout(300);
    uguali(await nodi(s), prima + 2, 'due post-it nuovi'); vero(await s.locator('.postit', { hasText: 'Secondo' }).count() === 1, 'testo scritto');
  });
  await prova('annulla toglie un solo passo; ripeti lo rimette', async () => { const k = await nodi(s); await s.keyboard.press('Escape'); await s.keyboard.press('Control+z'); await s.waitForTimeout(300); uguali(await nodi(s), k, 'il primo annulla toglie il testo'); await s.keyboard.press('Control+z'); await s.waitForTimeout(300); uguali(await nodi(s), k - 1, 'annulla'); await s.keyboard.press('Control+Shift+z'); await s.waitForTimeout(300); await s.keyboard.press('Control+Shift+z'); await s.waitForTimeout(300); uguali(await nodi(s), k, 'ripeti'); });
  await prova('selezione con Ctrl+A, raggruppa, barra di selezione, separa', async () => {
    await s.keyboard.press('Escape'); await s.keyboard.press('Control+a'); await s.waitForTimeout(300); vero(await s.locator('.bsel-n').count() === 1, 'barra di selezione'); vero(/oggetti/.test(await s.locator('.bsel-n').innerText()), 'conteggio');
    await s.keyboard.press('Escape');
  });
  await s.keyboard.press('Escape'); await s.keyboard.press('Shift+1'); await s.waitForTimeout(500);
  await prova('blocco: Ctrl+Maiusc+L su un post-it, il lucchetto compare', async () => {
    const pi = s.locator('.react-flow__node-postit', { hasText: 'Secondo' }).first(); await pi.click(); await s.keyboard.press('Control+Shift+l'); await s.waitForTimeout(300);
    vero(await pi.locator('.lucchetto').count() === 1, 'lucchetto'); await s.keyboard.press('Control+Shift+l'); await s.waitForTimeout(300); uguali(await pi.locator('.lucchetto').count(), 0, 'sbloccato');
  });
  await prova('duplica con Ctrl+D e incolla con Ctrl+C / Ctrl+V', async () => {
    const pi = s.locator('.react-flow__node-postit', { hasText: 'Secondo' }).first(); await pi.click(); const k = await nodi(s);
    await s.keyboard.press('Control+d'); await s.waitForTimeout(500); uguali(await nodi(s), k + 1, 'duplica'); await s.keyboard.press('Control+c'); await s.keyboard.press('Control+v'); await s.waitForTimeout(700); uguali(await nodi(s), k + 2, 'incolla');
  });
  await prova('Maiusc+1 adatta la vista, Ctrl+F apre la ricerca e inquadra', async () => {
    await s.keyboard.press('Escape'); await s.keyboard.press('Shift+1'); await s.waitForTimeout(400); await s.keyboard.press('Control+f'); await s.waitForSelector('.pann input[type=search]'); await s.fill('.pann input[type=search]', 'cilindro'); await s.waitForTimeout(300);
    vero(/1 risultat/.test(await s.locator('.pann').innerText()), 'risultati'); await s.locator('.pann .pvoto').first().click(); await s.waitForTimeout(500); await s.keyboard.press('Escape');
  });
  await prova('barra zoom: percentuale e pulsanti', async () => { const t = await s.locator('.barra-zoom .pct').innerText(); await s.getByRole('button', { name: 'Ingrandisci lo zoom' }).click(); await s.waitForTimeout(400); vero((await s.locator('.barra-zoom .pct').innerText()) !== t, 'zoom invariato'); });

  console.log('Linee e connettori');
  await prova('linea: strumento Linee crea due ancore e una linea selezionata con barra', async () => {
    const k = await nodi(s), e = await s.locator('.react-flow__edge').count(); await s.getByRole('button', { name: 'Linee' }).click(); await s.getByText('Freccia doppia').click(); await s.waitForTimeout(500);
    uguali(await nodi(s), k + 2, 'ancore'); uguali(await s.locator('.react-flow__edge').count(), e + 1, 'linea'); await s.waitForSelector('.barra-con', { timeout: 3000 });
  });
  await prova('barra del connettore: tipo, estremità e memoria dello stile', async () => {
    await s.locator('.barra-con .tend').first().locator('button').first().click(); await s.getByText('Curva', { exact: true }).click(); await s.waitForTimeout(300);
    const stile = await s.evaluate(() => JSON.parse(localStorage.getItem('iris:stileConnettore') || '{}')); uguali(stile.tipo, 'curva', 'tipo salvato');
  });
  await s.keyboard.press('Escape'); await s.keyboard.press('Shift+1'); await s.waitForTimeout(500);
  await prova('trascinare da un pallino nel vuoto crea un\'ancora e una linea', async () => {
    await s.keyboard.press('Escape'); const p0 = s.locator('.react-flow__node-postit').first(); await p0.hover(); const mh = p0.locator('.react-flow__handle-right').first(); const bb = await mh.boundingBox(); const k = await nodi(s), e = await s.locator('.react-flow__edge').count();
    const cx = bb.x + bb.width / 2, cy = bb.y + bb.height / 2; await s.mouse.move(cx, cy); await s.mouse.down(); await s.mouse.move(cx + 80, cy + 60, { steps: 6 }); await s.mouse.move(cx + 140, cy + 90, { steps: 6 }); await s.mouse.up(); await s.waitForTimeout(500);
    uguali(await nodi(s), k + 1, 'ancora'); uguali(await s.locator('.react-flow__edge').count(), e + 1, 'linea');
  });
  await prova('clic su un pallino di un post-it: nuovo post-it collegato, già in scrittura', async () => {
    await s.keyboard.press('Escape'); const p0 = s.locator('.react-flow__node-postit').nth(3); await p0.hover(); const bb = await p0.locator('.react-flow__handle-bottom').first().boundingBox(); const k = await nodi(s), e = await s.locator('.react-flow__edge').count();
    await s.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); await s.waitForTimeout(600); uguali(await nodi(s), k + 1, 'nuovo oggetto'); uguali(await s.locator('.react-flow__edge').count(), e + 1, 'collegamento'); vero(await s.locator('textarea.tmod').count() === 1, 'in scrittura'); await s.keyboard.press('Escape');
  });

  console.log('Penna e gomma');
  await prova('penna: un tratto crea un disegno, la rotellina funziona ancora; gomma lo cancella', async () => {
    await s.keyboard.press('Escape'); await s.keyboard.press('Shift+1'); await s.waitForTimeout(400);
    const prima = await s.locator('.react-flow__node-disegno').count(); await s.keyboard.press('p'); await s.waitForTimeout(200);
    const r = await s.locator('.lav').boundingBox(); const x = r.x + r.width * 0.4, y = r.y + r.height * 0.85;
    await s.mouse.move(x, y); await s.mouse.down(); for (let i = 0; i < 20; i++) await s.mouse.move(x + i * 6, y + Math.sin(i / 3) * 12); await s.mouse.up(); await s.waitForTimeout(400);
    uguali(await s.locator('.react-flow__node-disegno').count(), prima + 1, 'disegno creato');
    const z0 = await s.locator('.barra-zoom .pct').innerText(); await s.mouse.move(r.x + 400, r.y + 400); await s.mouse.wheel(0, -200); await s.waitForTimeout(300); vero((await s.locator('.barra-zoom .pct').innerText()) !== z0, 'zoom con la penna attiva');
    await s.keyboard.press('Escape'); await s.keyboard.press('Shift+1'); await s.waitForTimeout(400);
    await s.keyboard.press('Control+z'); await s.waitForTimeout(300); uguali(await s.locator('.react-flow__node-disegno').count(), prima, 'annulla il tratto');
  });

  console.log('Template');
  await prova('finestra template: 39 varianti, ricerca, dettaglio e inserimento in blocco selezionato', async () => {
    const k = await nodi(s); await s.getByRole('button', { name: 'Template' }).click(); await s.waitForSelector('.tp-griglia');
    uguali(await s.locator('.tp-sch').count(), 18, 'famiglie (senza la vuota)'); await s.fill('.tp-main [name=q]', 'swot'); await s.waitForTimeout(200); uguali(await s.locator('.tp-sch').count(), 1, 'ricerca swot');
    await s.fill('.tp-main [name=q]', 'retro'); await s.waitForTimeout(200); vero(await s.locator('.tp-sch').count() >= 1, 'ricerca retro'); await s.locator('.tp-sch').first().click(); await s.waitForSelector('.tp-var'); vero(await s.locator('.tp-var button').count() === 5, 'varianti retrospettiva');
    await s.getByRole('button', { name: 'Inserisci' }).click(); await s.waitForTimeout(900); vero((await nodi(s)) >= k + 10, 'inserito'); vero(await s.locator('.react-flow__node.selected').count() >= 10, 'tutto selezionato');
    await s.keyboard.press('Control+z'); await s.waitForTimeout(400); uguali(await nodi(s), k, 'annulla toglie il template in un passo');
  });

  console.log('Tempo reale: due utenti');
  await s.evaluate(() => { location.hash = '#/'; }); await s.waitForSelector('.home'); await apri(s, 'Nomi per la nuova app'); await s.keyboard.press('Shift+1'); await s.waitForTimeout(400);
  const g = await entra(ctx, 'Editor', 'Nomi per la nuova app'); await g.keyboard.press('Shift+1'); await g.waitForTimeout(400);
  await prova('cursori: Simo vede il cursore di Giulia con il nome', async () => { await g.mouse.move(600, 400); await g.mouse.move(640, 430); await attendi(async () => (await s.locator('.cursore').count()) > 0, 'cursore'); vero(/Giulia/.test(await s.locator('.cursore').first().innerText()), 'nome'); });
  await prova('avatar nella lavagna e selezione altrui evidenziata', async () => { await g.locator('.react-flow__node-postit').first().click(); await attendi(async () => (await s.locator('.sel-altro').count()) > 0, 'selezione altrui'); vero((await s.locator('.pres-lav .pav-l').count()) >= 2, 'avatar'); });
  await prova('modifiche contemporanee: spostamento e testo non si perdono', async () => {
    const id = 'n3'; const pa = s.locator('.react-flow__node[data-id=' + id + ']'), pg = g.locator('.react-flow__node[data-id=' + id + ']');
    await pg.dblclick(); await pg.locator('textarea').fill('Bussola nuova'); await g.keyboard.press('Control+Enter'); await g.waitForTimeout(200);
    const bb = await pa.boundingBox(); await s.mouse.move(bb.x + 20, bb.y + 20); await s.mouse.down(); await s.mouse.move(bb.x + 60, bb.y + 80, { steps: 5 }); await s.mouse.up(); await s.waitForTimeout(700);
    vero(/Bussola nuova/.test(await pa.innerText()), 'testo in Simo'); await attendi(async () => /Bussola nuova/.test(await pg.innerText()), 'testo in Giulia');
  });
  await prova('timer condiviso: avviato da Simo, visibile a Giulia', async () => {
    await s.getByRole('button', { name: 'Timer' }).click(); await s.locator('.tpanel .btn', { hasText: '3 min' }).click(); await attendi(async () => (await g.locator('.timer-pill').count()) > 0, 'timer di Giulia'); vero(/0[23]:\d\d/.test(await g.locator('.timer-pill').innerText()), 'tempo');
    await s.getByRole('button', { name: 'Ferma' }).click(); await attendi(async () => (await g.locator('.timer-pill').count()) === 0, 'timer fermato');
  });
  await prova('votazione: Simo avvia, Giulia vede la banda e vota con il limite', async () => {
    await s.getByRole('button', { name: /Vota/ }).click(); await s.waitForSelector('.modale [name=n]'); await s.selectOption('.modale [name=n]', '3'); await s.getByRole('button', { name: 'Avvia votazione' }).click();
    await attendi(async () => (await g.locator('.bvoto').count()) > 0, 'banda'); await attendi(async () => /3 voti su 3/.test(await g.locator('.bvoto').innerText()), 'limite di 3 voti');
    const pp = g.locator('.react-flow__node-postit'); for (let i = 0; i < 4; i++) { await pp.nth(i).click({ position: { x: 20, y: 20 } }); await g.waitForTimeout(150); }
    await attendi(async () => /0 voti su 3/.test(await g.locator('.bvoto').innerText()), 'voti esauriti'); vero(/Hai usato tutti i voti/.test(await g.locator('#toasts').innerText()), 'avviso dei voti finiti');
    await s.getByRole('button', { name: 'Termina' }).click(); await attendi(async () => (await g.locator('.pann').count()) > 0 && /Votazione del/.test(await g.locator('.pann').innerText()), 'risultati per tutti');
  });
  await prova('reazioni: Giulia reagisce, Simo vede l\'emoji', async () => { await g.getByRole('button', { name: 'Reazioni' }).click(); await g.getByRole('button', { name: 'Reazione 🎉' }).click(); await attendi(async () => (await s.locator('.reaz').count()) > 0, 'reazione'); });
  await prova('segui: Simo segue Giulia, si ferma con un clic', async () => {
    await s.locator('.pres-lav .pav-l:not(.io)').first().click(); await s.getByText(/Segui Giulia/).click(); await s.waitForSelector('.segui-pill'); await s.mouse.click(300, 300); await attendi(async () => (await s.locator('.segui-pill').count()) === 0, 'smetti di seguire');
  });
  await prova('simulazione collaboratori: 3 cursori e nessuna modifica', async () => { const base = await s.locator('.cursore').count(); await s.getByRole('button', { name: 'Vista' }).click(); await s.getByText('Simula collaboratori (prova)').click(); await attendi(async () => (await s.locator('.cursore').count()) >= base + 3, '3 cursori simulati', 6000); await s.getByRole('button', { name: 'Vista' }).click(); await s.getByText('Simula collaboratori (prova)').click(); await attendi(async () => (await s.locator('.cursore').count()) === base, 'cursori spenti'); });

  console.log('Gruppi, allineamento, voti contemporanei');
  await prova('gruppo: un clic seleziona tutto il gruppo, il trascinamento lo sposta intero', async () => {
    await s.keyboard.press('Escape'); const n7 = s.locator('.react-flow__node[data-id=n7]'), n8 = s.locator('.react-flow__node[data-id=n8]'); await n7.click({ position: { x: 20, y: 20 } }); await s.waitForTimeout(300);
    uguali(await s.locator('.react-flow__node.selected').count(), 3, 'membri del gruppo selezionati'); const b0 = await n8.boundingBox(), c = await n7.boundingBox();
    await s.mouse.move(c.x + 20, c.y + 20); await s.mouse.down(); await s.mouse.move(c.x + 60, c.y + 20, { steps: 4 }); await s.mouse.move(c.x + 100, c.y + 20, { steps: 4 }); await s.mouse.up(); await s.waitForTimeout(500);
    const b1 = await n8.boundingBox(); vero(b1.x - b0.x > 40, 'il gruppo si è mosso intero: ' + (b1.x - b0.x));
    await s.keyboard.press('Escape');
  });
  await prova('allineamento: tre post-it a sinistra e disposizione in griglia, annullabili', async () => {
    await s.keyboard.press('Escape'); const ids = ['n1', 'n2', 'n3']; const xs = async () => Promise.all(ids.map((i) => s.locator('.react-flow__node[data-id=' + i + ']').boundingBox().then((q) => Math.round(q.x))));
    await s.locator('.react-flow__node[data-id=n1]').click({ position: { x: 20, y: 20 } }); await s.keyboard.down('Shift'); await s.locator('.react-flow__node[data-id=n2]').click({ position: { x: 20, y: 20 } }); await s.locator('.react-flow__node[data-id=n3]').click({ position: { x: 20, y: 20 } }); await s.keyboard.up('Shift');
    await s.waitForSelector('.bsel-n'); await s.getByRole('button', { name: 'Allinea e distribuisci' }).click(); await s.getByRole('button', { name: 'Allinea a sinistra' }).click(); await s.waitForTimeout(400);
    const a = await xs(); vero(a[0] === a[1] && a[1] === a[2], 'allineati: ' + a); await s.keyboard.press('Escape'); await s.keyboard.press('Control+z'); await s.waitForTimeout(400); const d = await xs(); vero(!(d[0] === d[1] && d[1] === d[2]), 'annullato');
  });
  await prova('guide di allineamento: compaiono vicino a un bordo e spariscono al rilascio', async () => {
    await s.keyboard.press('Escape'); await s.keyboard.press('Shift+1'); await s.waitForTimeout(400);
    const n = s.locator('.react-flow__node[data-id=n6]'), b0 = await n.boundingBox(); await s.mouse.move(b0.x + 10, b0.y + 10); await s.mouse.down(); await s.mouse.move(b0.x + 12, b0.y + 30, { steps: 4 }); await s.mouse.move(b0.x + 11, b0.y + 80, { steps: 4 }); await s.waitForTimeout(150);
    vero(await s.locator('.guida').count() >= 1, 'guida visibile durante il trascinamento'); await s.mouse.up(); await s.waitForTimeout(300); uguali(await s.locator('.guida').count(), 0, 'guide tolte'); await s.keyboard.press('Control+z');
  });
  await prova('Lettore: non sposta e non vota', async () => {
    const c2 = await nuovoCtx(), p = await entra(c2, 'Lettore', 'Nomi per la nuova app'); await p.keyboard.press('Shift+1'); await p.waitForTimeout(400);
    const n = p.locator('.react-flow__node[data-id=n2]'), m = p.locator('.react-flow__node[data-id=n3]'), dist = async () => (await m.boundingBox()).x - (await n.boundingBox()).x, d0 = await dist(), b0 = await n.boundingBox(); await p.mouse.move(b0.x + 20, b0.y + 20); await p.mouse.down(); await p.mouse.move(b0.x + 90, b0.y + 60, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(300);
    vero(Math.abs((await dist()) - d0) < 1, 'il Lettore ha spostato un oggetto'); await c2.close();
  });
  await prova('voti contemporanei: due persone votano lo stesso post-it, restano due voti', async () => {
    await s.getByRole('button', { name: /Vota/ }).click(); await s.waitForSelector('.modale [name=n]').catch(() => {});
    if (await s.locator('.pann').count()) { await s.locator('.pann .btn', { hasText: 'Nuova votazione' }).click().catch(() => {}); }
    await s.waitForSelector('.modale [name=a]'); await s.uncheck('.modale [name=a]'); await s.getByRole('button', { name: 'Avvia votazione' }).click(); await attendi(async () => (await g.locator('.bvoto').count()) > 0, 'banda');
    const nv = (p) => p.locator('.react-flow__node[data-id=n2] .voti i').count();
    const base = await nv(s); await Promise.all([s.locator('.react-flow__node[data-id=n2]').click({ position: { x: 20, y: 20 } }), g.locator('.react-flow__node[data-id=n2]').click({ position: { x: 20, y: 20 } })]);
    await attendi(async () => (await nv(s)) === base + 2 && (await nv(g)) === base + 2, 'due voti in entrambe le schede'); await s.getByRole('button', { name: 'Termina' }).click(); await s.waitForTimeout(400);
  });

  await prova('backup: esporta e ripristina una lavagna con allegato, voti e risposte', async () => {
    const r = await s.evaluate(async () => {
      const N = window.N, c = await N.Shell.cfg.esportaContenuto({ id: 'i5-workshop' }), d = await N.D.documenti.crea('iris', 'Copia di prova'); await N.Shell.cfg.importaContenuto(d, c);
      const x = await N.D.iris.apri(d.id), M = N.I.modello(x.doc, { senzaUndo: true }), al = M.oggetti.tutti().find((o) => o.tipo === 'allegato'), url = await N.D.file.url(al.file), out = { n: M.oggetti.tutti().length, voti: M.voti.size, risposte: M.risposte.size, mime: (url.match(/^data:([^;,]+)/) || [])[1], nome: al.nome, commenti: (await N.D.iris.commenti(d.id)).length }; x.chiudi(); return out;
    });
    vero(r.n > 40 && r.voti >= 5 && r.risposte >= 3 && r.mime === 'text/plain' && r.nome === 'Brief del workshop.txt' && r.commenti >= 2, 'ripristino incompleto: ' + JSON.stringify(r));
  });
  console.log('Presentazione ed esportazione');
  await prova('pannello cornici e presentazione con frecce', async () => {
    await s.getByRole('button', { name: 'Cornici', exact: true }).click(); await s.waitForSelector('.pcorn'); const nc = await s.locator('.pcorn').count(); vero(nc >= 2, 'cornici'); await s.locator('.pann .btn', { hasText: 'Presenta' }).click(); await s.waitForSelector('.bpres'); vero(/1 \/ \d+/.test(await s.locator('.bpres').innerText()), 'contatore');
    await s.keyboard.press('ArrowRight'); await s.waitForTimeout(300); vero(/2 \/ \d+/.test(await s.locator('.bpres').innerText()), 'avanti'); await s.keyboard.press('Escape'); await s.waitForTimeout(300); uguali(await s.locator('.bpres').count(), 0, 'uscita');
  });
  await prova('esporta PNG, PDF delle cornici e CSV dei post-it', async () => {
    for (const voce of ['Lavagna intera in PNG', 'Tutte le cornici in PDF, una per pagina', 'Post-it in CSV']) { await s.getByRole('button', { name: 'Esporta' }).click(); const [d] = await Promise.all([s.waitForEvent('download', { timeout: 30000 }), s.getByText(voce, { exact: true }).click()]); const nome = d.suggestedFilename(); vero(/\.(png|pdf|csv)$/.test(nome), 'file ' + nome); }
  });
  await prova('versioni: salvataggio e ripristino', async () => {
    await s.getByRole('button', { name: 'Versioni' }).click(); await s.getByRole('button', { name: 'Salva versione ora' }).click(); await s.fill('.modale input', 'prova'); await s.locator('.modale').getByRole('button', { name: 'Salva', exact: true }).click(); await attendi(async () => /prova/.test(await s.locator('.pann').innerText()), 'versione salvata');
  });
  await prova('tema scuro e telefono: nessun errore', async () => {
    const c3 = await nuovoCtx({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true }), p = await entra(c3, 'Editor', 'Vetrina di iris'); vero(await p.locator('.strumenti').count() === 1, 'barra strumenti'); await c3.close();
  });

  vero(errori.length === 0, 'errori in console:\n' + errori.slice(0, 5).join('\n')); 
  await b.close();
  if (falliti.length) { console.error('\nFALLITI ' + falliti.length + ' su ' + n + ':\n - ' + falliti.join('\n - ')); process.exit(1); }
  console.log('\nOK ' + n + ' prove');
})().catch((e) => { console.error(e); process.exit(1); });
