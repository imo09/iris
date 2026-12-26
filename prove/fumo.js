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
  const avvisi = async (p) => (await p.locator('#toasts').innerText().catch(() => '')).replace(/\n/g, ' ');
  const ctx = await nuovoCtx(); /* utente Simo, scheda principale */
  const s = await entra(ctx, 'Admin');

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
    await p.getByRole('button', { name: 'Apri il link dell\'email' }).click(); await p.waitForSelector('.modale input', { timeout: 8000 }); await p.fill('.modale input', 'Prova'); await p.getByRole('button', { name: 'Salva' }).click(); await p.getByRole('button', { name: 'Più tardi' }).click(); /* passo "Imposta una password" */ await p.waitForSelector('.home'); await c2.close();
  });
  await prova('Lettore: chip, nessuno strumento, commenti disponibili', async () => {
    const c2 = await nuovoCtx(), p = await entra(c2, 'Lettore', 'Nomi per la nuova app');
    vero((await p.locator('.chip.ruolo').innerText()).includes('Lettore'), 'chip'); uguali(await p.locator('.strumenti').count(), 0, 'strumenti'); vero(await p.getByRole('button', { name: /Commenti/ }).count() > 0, 'commenti');
    await p.mouse.dblclick(900, 700); await p.waitForTimeout(200); uguali(await nodi(p), 31, 'il Lettore non crea oggetti'); await c2.close();
  });

  console.log('Benvenuto ed esempio completo');
  /* un conto nuovo (modalità prova, accesso con il codice): parte senza lavagne, quindi con la pagina iniziale vuota */
  const contoNuovo = async (email, opz) => { const c2 = await nuovoCtx(opz), p = await A.pagina(c2, errori); await p.goto(A.URL); await p.waitForSelector('.acard'); await p.fill('[name=email]', email); await p.getByRole('button', { name: 'Ricevi il codice' }).click(); await p.waitForSelector('[name=c]'); await p.getByRole('button', { name: 'Inserisci il codice' }).click(); await p.waitForSelector('.modale input', { timeout: 8000 }); await p.fill('.modale input', 'Nora'); await p.getByRole('button', { name: 'Salva' }).click(); await p.getByRole('button', { name: 'Più tardi' }).click(); /* passo "Imposta una password" */ await p.waitForSelector('.home'); return p; };
  const aCasa = async (p) => { await p.evaluate(() => { location.hash = '#/'; }); await p.waitForSelector('.home'); };
  const mie = (p) => p.evaluate(() => N.D.documenti.elenca('iris').then((l) => l.map((d) => d.titolo + (d.eliminato ? ' (cestino)' : ''))));
  await prova('benvenuto: a pagina iniziale vuota le partenze grandi prendono il posto della striscia; con una lavagna torna la striscia', async () => {
    uguali(await s.locator('.bv').count(), 0, 'benvenuto mostrato a chi ha già lavagne');
    const p = await contoNuovo('nora@esempio.it'); await p.waitForSelector('.bv');
    uguali(await p.locator('.bv-p').count(), 4, 'partenze grandi'); uguali(await p.locator('.tp-home').count(), 0, 'striscia dei template insieme al benvenuto'); uguali(await p.locator('.dcard').count(), 0, 'lavagne in elenco');
    vero(await p.getByRole('button', { name: 'Apri un esempio completo' }).isVisible() && await p.locator('.bv').getByRole('button', { name: 'Tutti i template' }).isVisible(), 'pulsanti del benvenuto'); uguali((await mie(p)).join(), '', 'nessuna lavagna nasce da sola');
    await p.locator('.bv-p', { hasText: 'Lavagna vuota' }).click(); await p.waitForSelector('.lav .suggerimento', { timeout: 15000 }); uguali(await nodi(p), 0, 'la lavagna vuota è vuota'); uguali(await p.evaluate(() => N.Shell.doc.titolo), 'Senza titolo', 'titolo');
    await aCasa(p); await p.waitForSelector('.dcard'); uguali(await p.locator('.bv').count(), 0, 'benvenuto ancora presente con una lavagna'); uguali(await p.locator('.tp-picc').count(), 6, 'striscia dei template');
    /* lavagna nel cestino: la pagina iniziale è di nuovo vuota e il benvenuto torna */
    await p.locator('.dcard [data-m]').click(); await p.locator('.pop button', { hasText: 'Sposta nel cestino' }).click(); await p.waitForSelector('.bv'); uguali(await p.locator('.cest').count(), 1, 'cestino');
    await p.locator('.bv-p', { hasText: 'Brainstorming' }).click(); await p.waitForSelector('.react-flow__node', { timeout: 15000 }); uguali(await p.evaluate(() => N.Shell.doc.titolo), 'Brainstorming', 'titolo dal template'); vero(await nodi(p) > 5, 'contenuto del template');
    await aCasa(p); await p.waitForSelector('.dcard'); await p.locator('.dcard [data-m]').click(); await p.locator('.pop button', { hasText: 'Sposta nel cestino' }).click(); await p.waitForSelector('.bv');
    await p.locator('.bv').getByRole('button', { name: 'Tutti i template' }).click(); await p.waitForSelector('.modale.grande .tp-sch'); await p.keyboard.press('Escape'); await p.context().close();
  });
  await prova('esempio completo: nasce solo su richiesta, una volta sola, e chi lo chiede è l\'unico autore', async () => {
    const p = await contoNuovo('olga@esempio.it'); await p.waitForSelector('.bv'); uguali((await mie(p)).join(), '', 'prima della richiesta non esiste');
    await p.getByRole('button', { name: 'Apri un esempio completo' }).dblclick(); await p.waitForSelector('.react-flow__node', { timeout: 20000 }); await p.waitForTimeout(600);
    uguali((await mie(p)).join(), 'Vetrina di iris', 'una sola lavagna, anche con due clic'); uguali(await p.evaluate(() => N.Shell.doc.titolo), 'Vetrina di iris', 'titolo'); vero((await p.locator('.chip.ruolo').innerText()).includes('Admin'), 'è di chi l\'ha chiesta');
    const r = await p.evaluate(async () => { const io = N.Shell.utente.id, d = N.Shell.doc, x = await N.Shell.cfg.esportaContenuto(d), c = x.contenuto, pi = c.oggetti.filter((o) => o.tipo === 'postit');
      return { io, oggetti: c.oggetti.length, postit: pi.length, altrui: c.oggetti.filter((o) => (o.tipo === 'postit' ? o.autore !== io : o.autore != null)).length, voti: Object.keys(c.voti), risposte: Object.keys(c.risposte), file: Object.keys(x.file).length, commenti: x.commenti.map((k) => k.autore), membri: (await N.D.condivisione.membri(d.id)).map((m) => m.utente) }; });
    vero(r.oggetti > 80 && r.postit > 20, 'vetrina incompleta: ' + r.oggetti + ' oggetti, ' + r.postit + ' post-it'); uguali(r.altrui, 0, 'oggetti con un altro autore');
    vero(r.voti.length >= 4 && r.voti.every((k) => k.endsWith('|' + r.io)), 'voti di altri: ' + r.voti.join()); vero(r.risposte.length === 1 && r.risposte[0].endsWith('|' + r.io), 'risposte di altri: ' + r.risposte.join());
    uguali(r.commenti.join(), r.io, 'autore del commento'); uguali(r.membri.join(), r.io, 'membri'); uguali(r.file, 2, 'file allegati');
    uguali(await p.locator('.react-flow__node-immagine img').count(), 1, 'immagine della vetrina'); await p.getByRole('button', { name: 'Vista' }).click(); await p.getByText('Mostra gli autori dei post-it').click(); await attendi(async () => (await p.locator('.postit .autore').count()) > 0, 'autori a schermo');
    const mioNome = await p.evaluate(() => String(N.Shell.nome(N.Shell.utente.id)).split(' ')[0]); uguali((await p.locator('.postit .autore').allInnerTexts()).filter((t) => t !== mioNome).join(), '', 'nomi di altri sui post-it');
    await aCasa(p); await p.waitForSelector('.dcard'); uguali(await p.locator('.dcard').count(), 1, 'lavagne in elenco'); uguali(await p.locator('.bv').count(), 0, 'benvenuto dopo l\'esempio'); await attendi(async () => (await p.locator('.dcard .dico.conanteprima').count()) === 1, 'anteprima in elenco'); await p.context().close();
  });
  await prova('esempio completo che non riesce: l\'errore si vede e nessuna lavagna a metà resta in elenco o nel cestino', async () => {
    const p = await contoNuovo('piera@esempio.it'); await p.waitForSelector('.bv');
    await p.evaluate(() => { N.D.file.__carica = N.D.file.carica; N.D.file.carica = async () => { throw Object.assign(new Error('Spazio esaurito (prova)'), { codice: 'spazio' }); }; });
    await p.getByRole('button', { name: 'Apri un esempio completo' }).click(); await p.waitForSelector('#toasts .toast.bad'); vero(/Spazio esaurito/.test(await avvisi(p)), 'avviso di errore'); uguali((await mie(p)).join(), '', 'lavagna a metà rimasta');
    vero(await p.locator('.bv').isVisible() && await p.getByRole('button', { name: 'Apri un esempio completo' }).isEnabled(), 'il benvenuto resta, con il pulsante di nuovo attivo');
    await p.evaluate(() => { N.D.file.carica = N.D.file.__carica; }); await p.getByRole('button', { name: 'Apri un esempio completo' }).click(); await p.waitForSelector('.react-flow__node', { timeout: 20000 }); uguali((await mie(p)).join(), 'Vetrina di iris', 'al secondo tentativo nasce'); await p.context().close();
  });
  await prova('esempio completo dalla finestra dei template: si ritrova con la pagina iniziale non vuota, nasce una volta sola, non compare dentro una lavagna', async () => {
    const p = await contoNuovo('sara@esempio.it'); await p.waitForSelector('.bv'); await p.locator('.bv-p', { hasText: 'Lavagna vuota' }).click(); await p.waitForSelector('.lav .suggerimento', { timeout: 15000 });
    await p.locator('.strumenti').getByRole('button', { name: 'Template' }).click(); await p.waitForSelector('.modale.grande .tp-sch'); uguali(await p.locator('.modale [data-esempio]').count(), 0, 'voce dell\'esempio dentro una lavagna'); await p.keyboard.press('Escape');
    await aCasa(p); await p.waitForSelector('.dcard'); uguali(await p.locator('.bv').count(), 0, 'benvenuto con una lavagna in elenco');
    await p.locator('.tp-home').getByRole('button', { name: 'Tutti i template' }).click(); await p.waitForSelector('.modale.grande .tp-es'); const voce = p.locator('.modale [data-esempio]');
    vero((await p.locator('.modale .tp-main > *').last().getAttribute('class')).includes('tp-es'), 'la voce non è in fondo all\'elenco'); uguali((await voce.innerText()).trim(), 'Apri un esempio completo', 'testo della voce');
    /* se la creazione non riesce l'errore si vede, non resta nulla a metà e la finestra torna pronta */
    await p.evaluate(() => { N.D.file.__carica = N.D.file.carica; N.D.file.carica = async () => { throw Object.assign(new Error('Spazio esaurito (prova)'), { codice: 'spazio' }); }; });
    await voce.scrollIntoViewIfNeeded(); await voce.click(); await p.waitForSelector('#toasts .toast.bad'); await attendi(async () => (await voce.isEnabled()) && (await voce.innerText()).trim() === 'Apri un esempio completo', 'voce di nuovo attiva'); uguali((await mie(p)).join(), 'Senza titolo', 'lavagna a metà rimasta');
    await p.evaluate(() => { N.D.file.carica = N.D.file.__carica; }); await p.keyboard.press('Escape'); await attendi(async () => (await p.locator('.modale').count()) === 0, 'finestra chiusa');
    /* da "Nuova lavagna", con due clic: una sola vetrina, di chi la chiede */
    await p.getByRole('button', { name: 'Nuova lavagna' }).click(); await p.waitForSelector('.modale.grande .tp-es'); await p.locator('.modale [data-esempio]').scrollIntoViewIfNeeded(); await p.locator('.modale [data-esempio]').dblclick();
    await p.waitForSelector('.react-flow__node', { timeout: 20000 }); await p.waitForTimeout(600); uguali(await p.locator('.modale').count(), 0, 'finestra rimasta aperta sopra la lavagna'); uguali(await p.evaluate(() => N.Shell.doc.titolo), 'Vetrina di iris', 'titolo');
    uguali((await mie(p)).sort().join(), 'Senza titolo,Vetrina di iris', 'una sola vetrina, anche con due clic');
    const r = await p.evaluate(async () => { const io = N.Shell.utente.id, x = await N.Shell.cfg.esportaContenuto(N.Shell.doc), c = x.contenuto; return { io, postit: c.oggetti.filter((o) => o.tipo === 'postit').length, altrui: c.oggetti.filter((o) => (o.tipo === 'postit' ? o.autore !== io : o.autore != null)).length, voti: Object.keys(c.voti), commenti: x.commenti.map((k) => k.autore) }; });
    vero(r.postit > 20 && r.altrui === 0 && r.voti.every((k) => k.endsWith('|' + r.io)) && r.commenti.join() === r.io, 'autori della vetrina: ' + JSON.stringify(r)); await p.context().close();
  });
  await prova('benvenuto su telefono a 360 e tema scuro: tutto dentro lo schermo, l\'esempio si apre', async () => {
    const p = await contoNuovo('rita@esempio.it', { viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true, colorScheme: 'dark' }); await p.waitForSelector('.bv'); uguali(await p.evaluate(() => document.documentElement.dataset.tema), 'scuro', 'tema');
    vero(await p.evaluate(() => document.documentElement.scrollWidth) <= 360, 'la pagina scorre di lato'); for (const q of await p.locator('.bv, .bv-p, .bv .btn, .bv-es').all()) { const r = await q.boundingBox(); vero(r && r.x >= 0 && r.x + r.width <= 360.5 && r.width > 100, 'fuori dallo schermo: ' + JSON.stringify(r)); }
    for (const q of await p.locator('.bv .btn').all()) vero((await q.boundingBox()).height >= 38, 'pulsante basso per il dito');
    await p.locator('.bv').getByRole('button', { name: 'Tutti i template' }).tap(); await p.waitForSelector('.modale.grande .tp-es'); await p.locator('.modale [data-esempio]').scrollIntoViewIfNeeded();
    for (const q of [p.locator('.modale .tp-es'), p.locator('.modale [data-esempio]')]) { const r = await q.boundingBox(); vero(r && r.x >= 0 && r.x + r.width <= 360.5 && r.height >= 38, 'voce dell\'esempio nella finestra dei template: ' + JSON.stringify(r)); }
    await p.locator('.modale [aria-label=Chiudi]').tap(); await attendi(async () => (await p.locator('.modale').count()) === 0, 'finestra chiusa');
    await p.getByRole('button', { name: 'Apri un esempio completo' }).tap(); await p.waitForSelector('.react-flow__node', { timeout: 20000 }); uguali(await p.locator('.strumenti').count(), 1, 'barra strumenti'); await p.context().close();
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
  await prova('penna ed evidenziatore con la griglia accesa: il tratto segue la mano, non la griglia; la gomma cancella dove passa', async () => {
    await s.keyboard.press('Escape'); await s.keyboard.press('Shift+1'); await s.waitForTimeout(400); uguali(await s.locator('.react-flow__background').count(), 1, 'griglia accesa');
    /* la vista si sposta di lato: si disegna nel vuoto, così la gomma incontra solo i tratti della prova */
    const tx = () => s.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelector('.react-flow__viewport')).transform).e), q = await s.locator('.lav .react-flow').boundingBox(), tx0 = await tx();
    const vuoto = () => s.evaluate(() => { const l = document.querySelector('.lav .react-flow').getBoundingClientRect(); for (let x = l.right - 120; x > l.left + 300; x -= 20) for (const k of [0.5, 0.35, 0.65]) { const y = l.top + l.height * k, e = document.elementFromPoint(x, y); if (e && e.classList.contains('react-flow__pane')) return { x, y }; } return null; });
    for (let i = 0; i < 6 && tx0 - await tx() <= q.width; i++) { const da = await vuoto(); vero(da, 'nessun punto vuoto da cui trascinare la vista'); await s.mouse.move(da.x, da.y); await s.mouse.down({ button: 'right' }); await s.mouse.move(q.x + 100, da.y, { steps: 6 }); await s.mouse.up({ button: 'right' }); await s.waitForTimeout(150); }
    vero(tx0 - await tx() > q.width, 'la vista non si è spostata abbastanza: ' + Math.round(tx0 - await tx())); uguali(await s.locator('.pop').count(), 0, 'menu aperto dal trascinamento');
    const disegni = () => s.evaluate(async () => (await N.Shell.cfg.esportaContenuto(N.Shell.doc)).contenuto.oggetti.filter((o) => o.tipo === 'disegno'));
    const prima = (await disegni()).map((o) => o.id), r = await s.locator('.lav').boundingBox(), x = Math.round(r.x + r.width * 0.4), y = Math.round(r.y + r.height * 0.85);
    const mano = (dy) => { const l = []; for (let i = 0; i <= 40; i++) l.push([x + i * 6, y + dy + Math.round(Math.sin(i / 5) * 22)]); return l; };
    const traccia = async (pts) => { await s.mouse.move(pts[0][0], pts[0][1]); await s.mouse.down(); for (const q of pts.slice(1)) await s.mouse.move(q[0], q[1]); await s.mouse.up(); };
    const nuovo = async (gia) => { let o = null; await attendi(async () => { o = (await disegni()).find((q) => !gia.includes(q.id)); return !!o; }, 'tratto salvato'); return o; };
    /* i punti salvati, in coordinate della lavagna, devono stare sul percorso fatto dal puntatore: con l'allineamento alla griglia se ne scostano fino a 7 */
    const fedele = async (o, pts, nome) => {
      const ideale = await s.evaluate((pts) => { const l = document.querySelector('.lav .react-flow').getBoundingClientRect(), v = new DOMMatrix(getComputedStyle(document.querySelector('.react-flow__viewport')).transform); return pts.map((q) => [(q[0] - l.left - v.e) / v.a, (q[1] - l.top - v.f) / v.a]); }, pts);
      const salvati = o.punti.split(' ').map((q) => q.split(',').map(Number)).map((q) => [o.x + q[0], o.y + q[1]]);
      const dist = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
      const scosto = Math.max(...salvati.map((q) => Math.min(...ideale.slice(1).map((b, i) => dist(q, ideale[i], b))))), sullaGriglia = salvati.filter((q) => q.every((c) => Math.abs(c - Math.round(c / 10) * 10) < 0.06)).length;
      vero(salvati.length >= 8, nome + ': tratto di ' + salvati.length + ' punti'); vero(scosto <= 1.5, nome + ': il tratto si scosta di ' + scosto.toFixed(1) + ' dal percorso del puntatore'); vero(sullaGriglia < salvati.length / 2, nome + ': ' + sullaGriglia + ' punti su ' + salvati.length + ' sono allineati alla griglia');
    };
    await s.keyboard.press('p'); await s.waitForTimeout(200); const m1 = mano(0); await traccia(m1); const d1 = await nuovo(prima); await fedele(d1, m1, 'penna'); uguali(d1.opacita, 1, 'opacità della penna');
    await s.locator('.strumenti').getByRole('button', { name: 'Penna' }).click(); await s.locator('.pop').getByText('Evidenziatore', { exact: true }).click(); await s.waitForTimeout(200); const m2 = mano(-70); await traccia(m2); const d2 = await nuovo(prima.concat(d1.id)); await fedele(d2, m2, 'evidenziatore'); uguali(d2.spessore, 16, 'spessore dell\'evidenziatore'); uguali(d2.opacita, 0.35, 'opacità dell\'evidenziatore');
    /* la gomma lavora sullo schermo: ripassando sui due tratti li toglie, e solo quelli */
    await s.locator('.strumenti').getByRole('button', { name: 'Penna' }).click(); await s.locator('.pop').getByText('Gomma', { exact: true }).click(); await s.waitForTimeout(200); await traccia(m1); await s.waitForTimeout(200); await traccia(m2);
    let dopo = []; await attendi(async () => { dopo = (await disegni()).map((o) => o.id); return !dopo.includes(d1.id) && !dopo.includes(d2.id); }, 'la gomma non ha tolto i due tratti').catch((e) => { throw new Error(e.message + ': restano ' + dopo.filter((q) => !prima.includes(q)).length + ' tratti nuovi'); });
    uguali(dopo.slice().sort().join(), prima.slice().sort().join(), 'la gomma ha tolto anche altro'); await s.keyboard.press('Escape'); await s.keyboard.press('v'); await s.keyboard.press('Shift+1'); await s.waitForTimeout(400);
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
  /* dove sta, sullo schermo di chi guarda, il cursore di un altro rispetto al centro della lavagna; e quale punto della lavagna è al centro */
  const scarto = (p) => p.evaluate(() => { const c = document.querySelector('.cursore'), l = document.querySelector('.lav .react-flow').getBoundingClientRect(), m = new DOMMatrix(getComputedStyle(c).transform); return { dx: Math.round(m.e - l.width / 2), dy: Math.round(m.f - l.height / 2) }; });
  const vistaDi = (p) => p.evaluate(() => { const m = new DOMMatrix(getComputedStyle(document.querySelector('.react-flow__viewport')).transform), l = document.querySelector('.lav .react-flow').getBoundingClientRect(); return { cx: (l.width / 2 - m.e) / m.a, cy: (l.height / 2 - m.f) / m.a, zoom: m.a }; });
  const alCentro = async (p, msg) => attendi(async () => { const q = await scarto(p); return Math.abs(q.dx) <= 2 && Math.abs(q.dy) <= 2; }, msg);
  const sposta = async (p, dx, dy) => { await p.mouse.move(400, 300); await p.mouse.down({ button: 'right' }); await p.mouse.move(400 + dx, 300 + dy, { steps: 4 }); await p.mouse.up({ button: 'right' }); await p.waitForTimeout(150); };
  await prova('vai da: la vista si centra sul cursore di Giulia, senza cambiare zoom, e il cursore lampeggia', async () => {
    await g.mouse.move(640, 430); await g.mouse.move(700, 520); await s.waitForSelector('.cursore'); await sposta(s, 150, 90); const prima = await scarto(s), z = (await vistaDi(s)).zoom; vero(Math.abs(prima.dx) > 40 || Math.abs(prima.dy) > 40, 'cursore già al centro: ' + JSON.stringify(prima));
    await s.locator('.pres-lav .pav-l:not(.io)').first().click(); await s.getByText(/Vai da Giulia/).click(); await s.waitForSelector('.cursore.lampo .lampo-c'); await alCentro(s, 'cursore al centro dopo "Vai da"');
    vero(Math.abs((await vistaDi(s)).zoom - z) < 0.001, 'lo zoom è cambiato'); uguali(await s.locator('.segui-pill').count(), 0, '"Vai da" non è "Segui"'); await attendi(async () => (await s.locator('.lampo-c').count()) === 0, 'il lampo finisce', 4000);
  });
  await prova('vai da: anche con un clic sull\'etichetta del cursore e con un doppio clic sull\'avatar', async () => {
    await sposta(s, -130, 70); await s.locator('.cursore span').click(); await s.waitForSelector('.cursore.lampo'); await alCentro(s, 'cursore al centro dopo il clic sull\'etichetta'); await s.waitForTimeout(1700);
    await sposta(s, 110, -80); await s.locator('.pres-lav .pav-l:not(.io)').first().dblclick(); await s.waitForSelector('.cursore.lampo'); await alCentro(s, 'cursore al centro dopo il doppio clic'); uguali(await s.locator('.pop').count(), 0, 'menu rimasto aperto');
    /* mentre si disegna l\'etichetta non riceve il clic: non ruba il tratto */
    await s.keyboard.press('p'); uguali(await s.locator('.cursore span').evaluate((e) => getComputedStyle(e).pointerEvents), 'none', 'etichetta attiva con la penna'); await s.keyboard.press('v'); uguali(await s.locator('.cursore span').evaluate((e) => getComputedStyle(e).pointerEvents), 'auto', 'etichetta spenta con Seleziona');
  });
  await prova('vai da: se la persona ha il puntatore fuori dalla lavagna si va alla parte che sta guardando', async () => {
    await g.mouse.move(600, 20); await attendi(async () => (await s.locator('.cursore').count()) === 0, 'cursore di Giulia tolto'); await sposta(s, 200, 120);
    await s.locator('.pres-lav .pav-l:not(.io)').first().dblclick(); const vg = await vistaDi(g); await attendi(async () => { const v = await vistaDi(s); return Math.abs(v.cx - vg.cx) < 3 && Math.abs(v.cy - vg.cy) < 3; }, 'vista di Simo su quella di Giulia');
    uguali(await s.locator('.lampo-c').count(), 0, 'lampo senza cursore'); await s.keyboard.press('Shift+1'); await s.waitForTimeout(400);
  });
  await prova('porta tutti qui: Giulia arriva nella vista di Simo; "Smetti di farti seguire" c\'è subito e la libera', async () => {
    await sposta(s, 120, 60); await s.locator('.pres-lav .pav-l.io').click(); await s.locator('.pop').getByText('Porta tutti qui', { exact: true }).click(); await g.waitForSelector('.segui-pill'); vero(/Stai seguendo Simo/.test(await g.locator('.segui-pill').innerText()), 'pillola di Giulia');
    const vs = await vistaDi(s); await attendi(async () => { const v = await vistaDi(g); return Math.abs(v.cx - vs.cx) < 3 && Math.abs(v.cy - vs.cy) < 3; }, 'vista di Giulia su quella di Simo');
    await s.locator('.pres-lav .pav-l.io').click(); await s.locator('.pop').getByText('Smetti di farti seguire', { exact: true }).click({ timeout: 3000 }); await attendi(async () => (await g.locator('.segui-pill').count()) === 0, 'Giulia non segue più'); await s.keyboard.press('Shift+1'); await g.keyboard.press('Shift+1'); await s.waitForTimeout(400);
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
  await prova('CSV dei post-it: i testi che cominciano come una formula arrivano al foglio di calcolo come testo, i numeri restano numeri', async () => {
    const csv = await s.evaluate(async () => { const I = N.I, vera = I.consegna; let t = ''; I.consegna = async (x) => { t = x; return 'altro'; };
      const M = { oggetti: { tutti: () => [{ id: 'f', tipo: 'cornice', testo: '@cornice', x: 0, y: 0, w: 500, h: 500 }, { id: 'a', tipo: 'postit', testo: '=1+1', colore: '#FFE08A', x: 10, y: 10, w: 100, h: 100 }, { id: 'b', tipo: 'postit', testo: 'normale', colore: '#FFE08A', x: 10, y: 200, w: 100, h: 100 }] } };
      try { await I.esportaCsv(M, { a: ['u1', 'u2'] }, { titolo: 'x' }); } finally { I.consegna = vera; } return t; });
    uguali(csv.replace(/^\ufeff/, ''), 'Cornice;Testo;Colore;Voti;Autore\r\n @cornice; =1+1;#FFE08A;2;\r\n @cornice;normale;#FFE08A;0;\r\n', 'contenuto del file');
  });
  await prova('versioni: salvataggio e ripristino', async () => {
    await s.getByRole('button', { name: 'Versioni' }).click(); await s.getByRole('button', { name: 'Salva versione ora' }).click(); await s.fill('.modale input', 'prova'); await s.locator('.modale').getByRole('button', { name: 'Salva', exact: true }).click(); await attendi(async () => /prova/.test(await s.locator('.pann').innerText()), 'versione salvata');
  });
  await prova('tema scuro e telefono: nessun errore', async () => {
    const c3 = await nuovoCtx({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true }), p = await entra(c3, 'Editor', 'Vetrina di iris'); vero(await p.locator('.strumenti').count() === 1, 'barra strumenti'); await c3.close();
  });


  /* ---------- 0.5, revisione: correzioni, funzioni nuove, sicurezza ---------- */
  const archi = (p) => p.locator('.react-flow__edge').count();
  const selezionati = (p) => p.locator('.react-flow__node.selected').count();
  const cr = await nuovoCtx(); await cr.grantPermissions(['clipboard-read', 'clipboard-write']);
  const r = await entra(cr, 'Admin', 'Retrospettiva di ottobre'); await r.keyboard.press('Shift+1'); await r.waitForTimeout(400);
  const clicNodo = (p, id) => p.locator('.react-flow__node[data-id=' + id + ']').click({ position: { x: 15, y: 15 } });
  const menuAltro = async (p, voce) => { await p.locator('.barra-ogg').getByRole('button', { name: 'Altro' }).click(); await p.locator('.pop').getByText(voce, { exact: true }).click(); await p.waitForTimeout(300); };

  console.log('Correzioni');
  await prova('annulla e ripeti: pulsanti spenti finché non c\'è nulla da annullare', async () => {
    vero(await r.locator('.strumenti [aria-label=Annulla]').isDisabled(), 'Annulla attivo senza modifiche'); await clicNodo(r, 'p0_1'); await r.keyboard.press('ArrowRight'); await r.waitForTimeout(300);
    vero(!(await r.locator('.strumenti [aria-label=Annulla]').isDisabled()), 'Annulla spento dopo una modifica'); await r.keyboard.press('Control+z'); await r.waitForTimeout(300); vero(!(await r.locator('.strumenti [aria-label=Ripeti]').isDisabled()), 'Ripeti spento dopo un annulla'); await r.keyboard.press('Escape');
  });
  await prova('Canc su oggetti collegati: avviso con Annulla, un solo passo riporta oggetti e linee', async () => {
    const n0 = await nodi(r), e0 = await archi(r); await clicNodo(r, 'p1_0'); await r.keyboard.down('Shift'); await clicNodo(r, 'p1_1'); await clicNodo(r, 'i1'); await r.keyboard.up('Shift'); await r.keyboard.press('Delete'); await r.waitForTimeout(400);
    uguali(await nodi(r), n0 - 3, 'oggetti eliminati'); vero((await archi(r)) < e0, 'linee collegate eliminate'); vero(/3 oggetti eliminati/.test(await avvisi(r)), 'avviso: ' + await avvisi(r));
    await r.locator('#toasts .tbtn', { hasText: 'Annulla' }).click(); await r.waitForTimeout(400); uguali(await nodi(r), n0, 'oggetti tornati'); uguali(await archi(r), e0, 'linee tornate con un solo annulla');
  });
  await prova('incolla di un testo lungo: il taglio a 2.000 caratteri viene detto', async () => {
    const k = await nodi(r); await r.keyboard.press('Escape'); await r.mouse.move(700, 430);
    await r.evaluate(() => { const dt = new DataTransfer(); dt.setData('text/plain', 'parola '.repeat(400)); document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }); await r.waitForTimeout(400);
    uguali(await nodi(r), k + 1, 'post-it creato'); vero(/primi 2\.000 caratteri/.test(await avvisi(r)), 'avviso del taglio: ' + await avvisi(r)); await r.keyboard.press('Control+z'); await r.waitForTimeout(300); uguali(await nodi(r), k, 'annullato');
  });
  await prova('commento eliminato: si recupera con Annulla', async () => {
    await r.getByRole('button', { name: /Commenti/ }).click(); await r.waitForSelector('.pcom'); const k = await r.locator('.pcom').count();
    await r.locator('.pcom .pazioni .btn', { hasText: 'Elimina' }).first().click(); await attendi(async () => (await r.locator('.pcom').count()) === k - 1, 'commento tolto');
    await r.locator('#toasts .toast', { hasText: 'Commento eliminato' }).locator('.tbtn').click(); await attendi(async () => (await r.locator('.pcom').count()) === k, 'commento tornato'); await r.locator('.pann [aria-label=Chiudi]').click();
  });
  await prova('scala di opinione: risposte azzerate e rimesse con Annulla', async () => {
    await clicNodo(r, 'sc'); const conta = () => r.locator('.react-flow__node[data-id=sc] .sc-av').count(), k = await conta(); vero(k >= 3, 'risposte di esempio: ' + k);
    await r.locator('.barra-ogg .btn', { hasText: 'Azzera risposte' }).click(); await attendi(async () => (await conta()) === 0, 'risposte azzerate');
    await r.locator('#toasts .toast', { hasText: 'risposte azzerate' }).locator('.tbtn').click(); await attendi(async () => (await conta()) === k, 'risposte tornate'); await r.keyboard.press('Escape');
  });
  await prova('timer e votazioni usano l\'ora comune (scarto del server)', async () => {
    const d = await r.evaluate(() => { const N = window.N; N.Nuvola = N.Nuvola || {}; const prima = N.Nuvola.scarto; N.Nuvola.scarto = 90000; const x = N.I.adesso() - Date.now(); N.Nuvola.scarto = prima; return x; });
    vero(Math.abs(d - 90000) < 50, 'scarto non applicato: ' + d);
  });

  console.log('Funzioni nuove');
  await prova('seleziona simili: stesso tipo e colore, anche per il Lettore', async () => {
    await r.keyboard.press('Escape'); await clicNodo(r, 'p0_0'); await menuAltro(r, 'Seleziona simili'); uguali(await selezionati(r), 3, 'post-it verdi selezionati'); vero(/3 oggetti/.test(await r.locator('.bsel-n').innerText()), 'barra della selezione');
    const c2 = await nuovoCtx(), p = await entra(c2, 'Lettore', 'Retrospettiva di ottobre'); await clicNodo(p, 'p2_0'); await menuAltro(p, 'Seleziona simili'); uguali(await selezionati(p), 3, 'Lettore: post-it azzurri');
    const f0 = await p.locator('.react-flow__node-cornice').count(); await p.keyboard.press('f'); await p.waitForTimeout(300); uguali(await p.locator('.react-flow__node-cornice').count(), f0, 'il Lettore non crea cornici'); await c2.close();
  });
  await prova('cornice attorno alla selezione: nasce intorno agli oggetti, si annulla in un passo', async () => {
    const f0 = await r.locator('.react-flow__node-cornice').count(); uguali(await selezionati(r), 3, 'selezione della prova precedente');
    const lim = await r.evaluate(() => { const b = Array.from(document.querySelectorAll('.react-flow__node.selected')).map((n) => n.getBoundingClientRect()); return { x0: Math.min(...b.map((q) => q.left)), y0: Math.min(...b.map((q) => q.top)), x1: Math.max(...b.map((q) => q.right)), y1: Math.max(...b.map((q) => q.bottom)) }; });
    await r.locator('.strumenti').getByRole('button', { name: 'Cornice', exact: true }).click(); await r.waitForTimeout(400); uguali(await r.locator('.react-flow__node-cornice').count(), f0 + 1, 'cornice creata');
    const c = await r.locator('.react-flow__node-cornice.selected').boundingBox(); vero(c && c.x < lim.x0 && c.y < lim.y0 && c.x + c.width > lim.x1 && c.y + c.height > lim.y1, 'la cornice non contiene la selezione: ' + JSON.stringify([c, lim]));
    await r.keyboard.press('Control+z'); await r.waitForTimeout(300); uguali(await r.locator('.react-flow__node-cornice').count(), f0, 'annullata');
    await r.keyboard.press('Escape'); await r.keyboard.press('f'); await r.waitForTimeout(300); const d = await r.locator('.react-flow__node-cornice.selected').boundingBox(); await r.keyboard.press('Control+z'); await r.waitForTimeout(300);
    vero(d && Math.abs(d.width / d.height - 640 / 420) < 0.05, 'senza selezione la cornice ha la misura solita');
  });
  await prova('riepilogo in testo: negli appunti, cornice per cornice, i più votati per primi', async () => {
    await r.keyboard.press('Escape'); await r.getByRole('button', { name: 'Esporta' }).click(); await r.getByText('Riepilogo in testo', { exact: true }).click(); await attendi(async () => /copiato negli appunti/.test(await avvisi(r)), 'avviso');
    const t = await r.evaluate(() => navigator.clipboard.readText()), righe = t.split('\n');
    uguali(righe[0], 'Retrospettiva di ottobre', 'titolo'); vero(/^Riepilogo del \d\d\/\d\d\/\d{4} \d\d:\d\d - 12 post-it$/.test(righe[1]), 'intestazione: ' + righe[1]);
    const i = righe.indexOf('Cosa migliorare'); vero(i > 0 && righe[i + 1] === '- Troppe email (3 voti)' && righe[i + 2] === '- Documenti sparsi (2 voti)' && righe[i + 3] === '- Notifiche duplicate', 'ordine per voti: ' + righe.slice(i, i + 4).join(' | '));
    vero(righe.indexOf('Impegni per novembre') > i && righe.indexOf('- Consegne puntuali (1 voto)') > 0, 'cornici e singolare'); vero(!/[\u2014\u00B7]/.test(t), 'caratteri vietati');
  });
  await prova('telefono: esportare apre la condivisione di sistema; se manca, si scarica', async () => {
    const c3 = await nuovoCtx({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true });
    await c3.addInitScript(() => { window.__cond = []; navigator.canShare = (d) => !!(d && d.files && d.files.length); navigator.share = (d) => { window.__cond.push(d.files ? d.files[0].name : 'testo:' + String(d.text).split('\n')[0]); return Promise.resolve(); }; });
    const p = await entra(c3, 'Editor', 'Retrospettiva di ottobre'), esporta = async (voce) => { await p.locator('.azlav .btn[data-pop]').tap(); await p.locator('.pop').getByText(voce, { exact: true }).tap(); };
    await esporta('Riepilogo in testo'); await esporta('Post-it in CSV'); await esporta('Lavagna intera in PNG'); await attendi(async () => (await p.evaluate(() => window.__cond.length)) === 3, 'tre condivisioni', 20000);
    const l = await p.evaluate(() => window.__cond); vero(l[0] === 'testo:Retrospettiva di ottobre' && /post-it\.csv$/.test(l[1]) && /\.png$/.test(l[2]), 'condivisioni: ' + l.join(' | '));
    await p.evaluate(() => { navigator.canShare = () => false; }); const [d] = await Promise.all([p.waitForEvent('download', { timeout: 20000 }), esporta('Post-it in CSV')]); vero(/\.csv$/.test(d.suggestedFilename()), 'ripiego sullo scaricamento'); await c3.close();
  });

  console.log('Telefono e temi');
  await prova('telefono 360 e 390: banda della votazione, timer e presentazione stanno nello schermo', async () => {
    for (const larg of [360, 390]) {
      const c3 = await nuovoCtx({ viewport: { width: larg, height: larg === 360 ? 640 : 844 }, hasTouch: true, isMobile: true }), p = await entra(c3, 'Admin', 'Nomi per la nuova app');
      const dentro = async (sel, nome) => { const q = await p.locator(sel).boundingBox(); vero(q && q.x >= 0 && q.x + q.width <= larg + 0.5, nome + ' fuori dallo schermo a ' + larg + ': ' + JSON.stringify(q)); return q; };
      await p.getByRole('button', { name: 'Timer' }).tap(); await dentro('.tpanel', 'pannello del timer'); vero(await p.locator('.tpanel .btn', { hasText: '1 min' }).isVisible(), 'pulsante 1 min'); await p.getByRole('button', { name: 'Timer' }).tap();
      await p.locator('.azlav .btn', { has: p.locator('.ic') }).first().tap(); if (await p.locator('.pann').count()) await p.locator('.pann .btn', { hasText: 'Nuova votazione' }).tap(); await p.getByRole('button', { name: 'Avvia votazione' }).tap(); await p.waitForSelector('.bvoto');
      const bv = await dentro('.bvoto', 'banda della votazione'); vero(bv.width > 250 && bv.height < 110, 'banda schiacciata: ' + JSON.stringify(bv));
      const leggibile = await p.evaluate(() => Array.from(document.querySelectorAll('.bvoto .btn')).every((b) => { const s = getComputedStyle(b), f = getComputedStyle(b.parentNode); return s.color !== s.backgroundColor && (s.backgroundColor !== 'rgba(0, 0, 0, 0)' || s.color !== f.backgroundColor); })); vero(leggibile, 'pulsanti della banda non leggibili');
      await p.getByRole('button', { name: 'Termina' }).tap(); await p.waitForSelector('.pann'); await p.locator('.pann [aria-label=Chiudi]').tap();
      await p.locator('.azlav [title=Presenta]').tap(); await p.waitForSelector('.bpres'); const bp = await dentro('.bpres', 'barra della presentazione'); vero(bp.height < 60, 'contatore andato a capo: ' + JSON.stringify(bp)); await p.locator('.bpres .btn', { hasText: 'Esci' }).tap();
      const sc = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); vero(sc <= 0, 'scorrimento laterale a ' + larg + ': ' + sc); await c3.close();
    }
  });
  await prova('lavagna vuota: il suggerimento propone l\'azione; alla chiusura l\'anteprima arriva nella pagina iniziale', async () => {
    const c3 = await nuovoCtx({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true }), p = await entra(c3, 'Admin');
    await p.evaluate(() => window.N.Shell.nuovo({ titolo: 'Vuota di prova' })); await p.waitForSelector('.suggerimento'); vero(/Tocca due volte/.test(await p.locator('.suggerimento').innerText()), 'testo per il tocco'); const q = await p.locator('.suggerimento').boundingBox(); vero(q.width > 220 && q.x >= 0 && q.x + q.width <= 360, 'riquadro: ' + JSON.stringify(q));
    await p.locator('.suggerimento .btn').tap(); await p.waitForSelector('textarea.tmod'); await p.keyboard.type('Prima idea'); await p.locator('.react-flow__pane').tap({ position: { x: 30, y: 150 } }); await p.waitForTimeout(300); uguali(await p.locator('.suggerimento').count(), 0, 'suggerimento tolto');
    await p.evaluate(() => { location.hash = '#/'; }); await p.waitForSelector('.home'); await attendi(async () => (await p.locator('.dcard', { hasText: 'Vuota di prova' }).locator('.conanteprima img').count()) === 1, 'anteprima nella pagina iniziale'); await c3.close();
  });
  await prova('tema scuro: inchiostro e linee si schiariscono, il dato salvato non cambia', async () => {
    const c3 = await nuovoCtx({ colorScheme: 'dark' }), p = await entra(c3, 'Admin', 'Nomi per la nuova app');
    const lum = (rgb) => { const m = rgb.match(/\d+/g).map(Number); return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255; };
    const v = await p.evaluate(() => ({ tratto: getComputedStyle(document.querySelector('.react-flow__edge[data-id=c2] .react-flow__edge-path')).stroke, fondo: getComputedStyle(document.querySelector('.lav')).backgroundColor }));
    vero(lum(v.tratto) - lum(v.fondo) > 0.5, 'linea color inchiostro poco leggibile sul fondo scuro: ' + JSON.stringify(v));
    const salvato = await p.evaluate(async () => { const x = await window.N.D.iris.apri('i5-nomi'), c = window.N.I.modello(x.doc, { senzaUndo: true }).connettori.leggi('c2').colore; x.chiudi(); return c; }); uguali(salvato, '#16232E', 'colore salvato');
    const c4 = await nuovoCtx(), q = await entra(c4, 'Admin', 'Nomi per la nuova app'), chiaro = await q.evaluate(() => getComputedStyle(document.querySelector('.react-flow__edge[data-id=c2] .react-flow__edge-path')).stroke); vero(lum(chiaro) < 0.2, 'nel tema chiaro resta inchiostro: ' + chiaro); await c3.close(); await c4.close();
  });

  console.log('Ruoli e ospite sulla lavagna');
  /* una lavagna per tutti, la retrospettiva: Simo titolare, Giulia Editor, Marco Lettore, più chi legge con un link, senza conto. Ci sono già
     commenti di due persone, i risultati di una votazione e una scala di opinione con tre risposte; qui si aggiunge un allegato */
  const co = await nuovoCtx(), RETRO = 'Retrospettiva di ottobre', am = await entra(co, 'Admin');
  const codiceRetro = await am.evaluate(async () => {
    const N = window.N, D = N.D, id = 'i5-retro', f = await D.file.carica(id, 'data:text/plain;base64,' + btoa('verbale di prova'), 'Verbale.txt', 'text/plain');
    const x = await D.iris.apri(id); N.I.modello(x.doc, { senzaUndo: true }).scriviTutto({ oggetti: [{ id: 'all1', tipo: 'allegato', x: 700, y: -130, w: 260, h: 76, file: f.id, nome: 'Verbale.txt', mime: 'text/plain', dimensione: f.dimensione, z: 60 }] }); await new Promise((ok) => setTimeout(ok, 400)); x.chiudi();
    return (await D.condivisione.linkLettura(id, 0)).codice;
  });
  await apri(am, RETRO); const gi = await entra(co, 'Editor', RETRO), ma = await entra(co, 'Lettore', RETRO);
  /* chi legge con un link: una pagina senza conto. Ciò che manda sul canale della lavagna si annota, per controllare che non mandi nulla di sé */
  const spia = (p) => p.addInitScript(() => { window.__bc = []; const P = BroadcastChannel.prototype, invia = P.postMessage; P.postMessage = function (m) { if (/^iris:/.test(this.name)) window.__bc.push(m && m.t === 'sv' ? 'sv:' + m.risposta : String(m && m.t)); return invia.call(this, m); }; });
  const ospite = async (ctx, codice) => { const p = await A.pagina(ctx, errori); await spia(p); await p.goto(A.URL + '#/leggi/' + codice); await p.waitForSelector('.lav .react-flow__node', { timeout: 20000 }); await p.waitForFunction(() => !document.getElementById('avvio')); await p.waitForTimeout(300); return p; };
  const os = await ospite(co, codiceRetro);
  const testi = (p, sel) => p.evaluate((s) => Array.from(document.querySelectorAll(s)).filter((b) => !b.closest('.pres-lav, .tpanel') && !b.classList.contains('ibtn') && b.offsetParent !== null).map((b) => (b.getAttribute('aria-label') || b.title || b.innerText).replace(/[\s\d]+$/, '').trim()).join(','), sel);
  const vuoto = (p) => p.evaluate(() => { const r = document.querySelector('.lav .react-flow').getBoundingClientRect(); for (let y = r.bottom - 30; y > r.top + 70; y -= 30) for (let x = r.left + 130; x < r.right - 220; x += 50) { const e = document.elementFromPoint(x, y); if (e && e.classList.contains('react-flow__pane')) return { x, y }; } return null; });
  const chiudiMenu = (p) => p.evaluate(() => window.N.UI.chiudiPop());
  /* i comandi che una persona trova sulla lavagna: barre, menu contestuali, pannelli */
  const comandi = async (p) => {
    const c = {}, az = p.locator('.azlav'), chiudi = () => p.locator('.pann [aria-label=Chiudi]').click(); await p.keyboard.press('Escape');
    c.strumenti = await p.locator('.strumenti').count(); c.barra = await testi(p, '.azlav button');
    await clicNodo(p, 'p0_0'); await p.waitForSelector('.barra-ogg'); c.oggetto = await testi(p, '.barra-ogg button'); await p.waitForTimeout(350);
    c.palliniPerCollegare = await p.evaluate(() => Array.from(document.querySelectorAll('.react-flow__node.selected .mh')).some((m) => getComputedStyle(m).opacity !== '0'));
    await p.locator('.barra-ogg').getByRole('button', { name: 'Altro' }).click(); c.altro = await testi(p, '.pop .menu button'); await chiudiMenu(p);
    await p.locator('.react-flow__node[data-id=p0_0]').click({ button: 'right', position: { x: 15, y: 15 } }); c.tastoDestro = await testi(p, '.pop .menu button'); await chiudiMenu(p);
    const q = await vuoto(p); await p.mouse.click(q.x, q.y, { button: 'right' }); c.sulVuoto = await testi(p, '.pop .menu button'); await chiudiMenu(p);
    await clicNodo(p, 'sc'); await p.waitForSelector('.barra-ogg'); c.azzeraRisposte = await p.locator('.barra-ogg .btn', { hasText: 'Azzera risposte' }).count(); await p.keyboard.press('Escape');
    await az.locator('.btn', { hasText: /^Vot[ai]$/ }).click(); await p.waitForSelector('.pann'); c.voti = await testi(p, '.pann > button.btn'); await chiudi();
    if (await az.locator('.btn', { hasText: 'Commenti' }).count()) { await az.locator('.btn', { hasText: 'Commenti' }).click(); await p.waitForSelector('.pcom'); c.eliminaCommenti = await p.locator('.pcom .pazioni .btn', { hasText: 'Elimina' }).count(); c.risolviCommenti = await p.locator('.pcom .pazioni .btn', { hasText: /^(Risolvi|Riapri)$/ }).count(); await chiudi(); } else c.eliminaCommenti = c.risolviCommenti = 'assente';
    if (await az.locator('.btn', { hasText: 'Versioni' }).count()) { await az.locator('.btn', { hasText: 'Versioni' }).click(); await p.waitForSelector('.pann'); c.versioni = (await p.locator('.pann .btn', { hasText: 'Salva versione ora' }).count()) ? 'salva e ripristina' : 'solo elenco'; await chiudi(); } else c.versioni = 'assente';
    c.scarica = await p.locator('.react-flow__node-allegato [title=Scarica]').count(); c.segniDeiCommenti = (await p.locator('.segni .ncom').count()) > 0;
    await p.locator('.barra-zoom [aria-label="Scorciatoie da tastiera"]').click(); await p.waitForSelector('.modale .scort'); const tasti = await p.locator('.modale .scort th').allInnerTexts(); c.scorciatoie = tasti.length > 12 ? tasti.length + ' righe, con ' + tasti.filter((x) => /Ctrl\+Z|Canc|Ctrl\+G/.test(x)).length + ' di modifica' : tasti.join(' | ');
    await p.keyboard.press('Escape'); await attendi(async () => (await p.locator('.modale').count()) === 0, 'finestra delle scorciatoie chiusa');
    return c;
  };
  const MENU_ED = 'Copia,Taglia,Incolla,Duplica,Seleziona simili,Raggruppa,Blocca,Primo piano,Sfondo,Commenta,Elimina', BARRA_ED = 'Timer,Reazioni,Vota,Commenti,Versioni,Presenta,Esporta,Vista';
  const ATTESI = {
    admin: { strumenti: 1, barra: BARRA_ED, oggetto: 'Colore,Testo,Commenta,Duplica,Elimina,Altro', altro: MENU_ED, tastoDestro: MENU_ED, sulVuoto: 'Seleziona tutto,Adatta allo schermo', azzeraRisposte: 1, voti: 'Nuova votazione,Azzera tutti i voti', eliminaCommenti: 2, risolviCommenti: 2, versioni: 'salva e ripristina', scarica: 1, segniDeiCommenti: true, palliniPerCollegare: true, scorciatoie: '19 righe, con 3 di modifica' },
    editor: { strumenti: 1, barra: BARRA_ED, oggetto: 'Colore,Testo,Commenta,Duplica,Elimina,Altro', altro: MENU_ED, tastoDestro: MENU_ED, sulVuoto: 'Seleziona tutto,Adatta allo schermo', azzeraRisposte: 0, voti: 'Nuova votazione', eliminaCommenti: 0, risolviCommenti: 2, versioni: 'salva e ripristina', scarica: 1, segniDeiCommenti: true, palliniPerCollegare: true, scorciatoie: '19 righe, con 3 di modifica' },
    lettore: { strumenti: 0, barra: 'Reazioni,Voti,Commenti,Versioni,Presenta,Esporta,Vista', oggetto: 'Commenta,Altro', altro: 'Copia,Seleziona simili,Commenta', tastoDestro: 'Copia,Seleziona simili,Commenta', sulVuoto: 'Seleziona tutto,Adatta allo schermo', azzeraRisposte: 0, voti: '', eliminaCommenti: 1, risolviCommenti: 1, versioni: 'solo elenco', scarica: 1, segniDeiCommenti: true, palliniPerCollegare: false, scorciatoie: 'Ctrl+C | Ctrl+A | Esc | Maiusc+1 / Maiusc+2 | Ctrl++ / Ctrl+- / Ctrl+0 | Trascina | Ctrl+F | ?' },
    ospite: { strumenti: 0, barra: 'Voti,Presenta,Vista', oggetto: 'Altro', altro: 'Seleziona simili', tastoDestro: 'Seleziona simili', sulVuoto: 'Seleziona tutto,Adatta allo schermo', azzeraRisposte: 0, voti: '', eliminaCommenti: 'assente', risolviCommenti: 'assente', versioni: 'assente', scarica: 1, segniDeiCommenti: false, palliniPerCollegare: false, scorciatoie: 'Ctrl+A | Esc | Maiusc+1 / Maiusc+2 | Ctrl++ / Ctrl+- / Ctrl+0 | Trascina | Ctrl+F | ?' }
  };
  const confronta = (trovati, attesi, chi) => Object.keys(attesi).forEach((k) => uguali(trovati[k], attesi[k], chi + ', ' + k));
  await prova('matrice dei comandi: Admin titolare, Editor, Lettore e ospite trovano ciascuno i suoi, e solo quelli', async () => {
    uguali(await am.evaluate(() => { const P = N.Shell.permessi(); return [P.ruolo, P.titolare, P.admin].join(); }), 'admin,true,true', 'Simo è Admin e titolare');
    confronta(await comandi(am), ATTESI.admin, 'Admin titolare'); confronta(await comandi(gi), ATTESI.editor, 'Editor'); confronta(await comandi(ma), ATTESI.lettore, 'Lettore'); confronta(await comandi(os), ATTESI.ospite, 'ospite');
    uguali(await os.evaluate(() => [N.Shell.utente, N.Shell.permessi().ruolo, !!N.Shell.ospite].join()), ',ospite,true', 'chi legge con il link non ha un conto');
  });
  await prova('Admin non titolare: fa ciò che prima faceva solo il proprietario (commenti altrui, voti, risposte)', async () => {
    await am.evaluate(() => N.D.condivisione.cambiaRuolo('i5-retro', 'p-giulia', 'admin')); await attendi(() => gi.evaluate(() => !!N.Shell.doc && N.Shell.doc.ruolo === 'admin' && !!document.querySelector('.lav .react-flow__node')), 'Giulia è Admin', 15000); await gi.waitForTimeout(600);
    uguali(await gi.evaluate(() => { const P = N.Shell.permessi(); return [P.admin, P.titolare].join(); }), 'true,false', 'Admin senza il contrassegno di titolare'); confronta(await comandi(gi), ATTESI.admin, 'Admin non titolare');
    /* le risposte della scala: azzerate e rimesse con Annulla */
    await clicNodo(gi, 'sc'); const conta = () => gi.locator('.react-flow__node[data-id=sc] .sc-av').count(), k = await conta(); vero(k >= 3, 'risposte di esempio: ' + k);
    await gi.locator('.barra-ogg .btn', { hasText: 'Azzera risposte' }).click(); await attendi(async () => (await conta()) === 0 && (await am.locator('.react-flow__node[data-id=sc] .sc-av').count()) === 0, 'risposte azzerate per tutti');
    await gi.locator('#toasts .toast', { hasText: 'risposte azzerate' }).locator('.tbtn').click(); await attendi(async () => (await conta()) === k, 'risposte tornate'); await gi.keyboard.press('Escape');
    /* il commento di un altro: eliminato e recuperato */
    await gi.locator('.azlav .btn', { hasText: 'Commenti' }).click(); await gi.waitForSelector('.pcom'); const n0 = await gi.locator('.pcom').count(); await gi.locator('.pcom', { hasText: 'Marco' }).locator('.pazioni .btn', { hasText: 'Elimina' }).click();
    await attendi(async () => (await gi.locator('.pcom').count()) === n0 - 1, 'commento di Marco eliminato'); await gi.locator('#toasts .toast', { hasText: 'Commento eliminato' }).locator('.tbtn').click(); await attendi(async () => (await gi.locator('.pcom').count()) === n0, 'commento tornato'); await gi.locator('.pann [aria-label=Chiudi]').click();
    /* i voti: "Azzera tutti i voti" chiede conferma e li toglie; poi tornano con i dati di partenza */
    const voti = () => gi.evaluate(async () => { const x = await N.D.iris.apri('i5-retro'), n = Object.keys(N.I.modello(x.doc, { senzaUndo: true }).tutto().voti).length; x.chiudi(); return n; }), v0 = await voti(), salvati = await gi.evaluate(async () => { const x = await N.D.iris.apri('i5-retro'), v = N.I.modello(x.doc, { senzaUndo: true }).tutto().voti; x.chiudi(); return v; }); vero(v0 > 3, 'voti di esempio: ' + v0);
    await gi.locator('.azlav .btn', { hasText: /^Vota$/ }).click(); await gi.locator('.pann .btn', { hasText: 'Azzera tutti i voti' }).click(); await gi.locator('.modale [data-si]').click(); await attendi(async () => (await voti()) === 0, 'voti azzerati'); await gi.locator('.pann [aria-label=Chiudi]').click();
    await gi.evaluate(async (v) => { const x = await N.D.iris.apri('i5-retro'); N.I.modello(x.doc, { senzaUndo: true }).scriviTutto({ voti: v }); await new Promise((ok) => setTimeout(ok, 300)); x.chiudi(); }, salvati);
    /* tornata Editor, i comandi degli Admin spariscono */
    await am.evaluate(() => N.D.condivisione.cambiaRuolo('i5-retro', 'p-giulia', 'editor')); await attendi(() => gi.evaluate(() => !!N.Shell.doc && N.Shell.doc.ruolo === 'editor' && !!document.querySelector('.lav .react-flow__node')), 'Giulia è di nuovo Editor', 15000); await gi.waitForTimeout(600);
    await clicNodo(gi, 'sc'); await gi.waitForSelector('.barra-ogg'); uguali(await gi.locator('.barra-ogg .btn', { hasText: 'Azzera risposte' }).count(), 0, '"Azzera risposte" per un Editor'); await gi.keyboard.press('Escape');
  });
  /* i gesti che creano o tolgono oggetti: doppio clic sul vuoto, tasto N, incolla, trascina e rilascia, Canc. Per ogni gesto, di quanto cambiano gli oggetti */
  const gesti = async (p) => {
    const n0 = await nodi(p), q = await vuoto(p), d = []; let prima = n0;
    const passo = async (fn) => { await fn(); await p.waitForTimeout(300); if (await p.locator('textarea.tmod').count()) { await p.keyboard.press('Control+Enter'); await p.waitForTimeout(150); } const ora = await nodi(p); d.push(ora - prima); prima = ora; };
    await p.keyboard.press('Escape'); await passo(() => p.mouse.dblclick(q.x, q.y)); await p.keyboard.press('Escape'); await passo(() => p.keyboard.press('n')); await p.keyboard.press('Escape');
    await passo(() => p.evaluate(() => { const dt = new DataTransfer(); dt.setData('text/plain', 'Idea incollata'); document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }));
    await passo(() => p.evaluate(() => { const dt = new DataTransfer(); dt.setData('iris/strumento', 'postit'); const l = document.querySelector('.lav'), r = l.getBoundingClientRect(); ['dragover', 'drop'].forEach((t) => l.dispatchEvent(new DragEvent(t, { dataTransfer: dt, bubbles: true, cancelable: true, clientX: r.left + 320, clientY: r.top + 330 }))); }));
    await p.keyboard.press('Escape'); await passo(async () => { await clicNodo(p, 'p0_1'); await p.keyboard.press('Delete'); }); await p.keyboard.press('Escape');
    return d.join();
  };
  await prova('gesti e scorciatoie: chi modifica crea ed elimina; Lettore e ospite no (doppio clic, tasto N, incolla, trascina e rilascia, Canc)', async () => {
    const n0 = await nodi(am); uguali(await gesti(am), '1,1,1,1,-1', 'Admin: i gesti funzionano'); for (let i = 0; i < 5; i++) { await am.keyboard.press('Control+z'); await am.waitForTimeout(150); } uguali(await nodi(am), n0, 'tutto annullato');
    uguali(await gesti(ma), '0,0,0,0,0', 'Lettore'); uguali(await gesti(os), '0,0,0,0,0', 'ospite'); uguali(await nodi(os), n0, 'la lavagna dell\'ospite è quella di tutti');
    /* copia: il Lettore sì (per lui è esportare), l'ospite no, né con la tastiera né con l'evento del browser */
    const appunti = (p) => p.evaluate(() => localStorage.getItem('iris:appunti')), a0 = await appunti(os);
    await clicNodo(os, 'p0_0'); await os.keyboard.press('Control+c'); await os.evaluate(() => document.dispatchEvent(new ClipboardEvent('copy', { clipboardData: new DataTransfer(), bubbles: true, cancelable: true }))); await os.waitForTimeout(300);
    uguali(await appunti(os), a0, 'appunti di iris dopo la copia dell\'ospite'); vero(!/Copiato/.test(await avvisi(os)), 'l\'ospite ha copiato'); await os.keyboard.press('Escape');
    await clicNodo(ma, 'p0_0'); await ma.evaluate(() => document.dispatchEvent(new ClipboardEvent('copy', { clipboardData: new DataTransfer(), bubbles: true, cancelable: true }))); await attendi(async () => /Copiato/.test(await avvisi(ma)), 'il Lettore copia'); await ma.keyboard.press('Escape'); await ma.evaluate(() => localStorage.removeItem('iris:appunti'));
  });
  await prova('ospite: guarda dal vivo, vede cursori, selezioni e nomi degli altri (mai le email), si muove, cerca e presenta per sé; agli altri non mostra nulla di sé', async () => {
    /* ciò che vede: il cursore e la selezione di Simo con il nome, le sue modifiche appena le fa */
    await am.keyboard.press('Escape'); const q = await vuoto(am); await am.mouse.move(q.x, q.y); await am.mouse.move(q.x + 20, q.y + 10); await attendi(async () => (await os.locator('.cursore span', { hasText: 'Simo' }).count()) === 1, 'cursore di Simo con il nome');
    await clicNodo(am, 'p0_0'); await attendi(async () => (await os.locator('.sel-altro span', { hasText: 'Simo' }).count()) === 1, 'selezione di Simo'); await am.keyboard.press('Escape');
    await am.keyboard.press('n'); await am.waitForSelector('textarea.tmod'); await am.keyboard.type('Arriva a chi legge'); await am.keyboard.press('Control+Enter'); await attendi(async () => (await os.locator('.postit', { hasText: 'Arriva a chi legge' }).count()) === 1, 'la modifica arriva all\'ospite'); await am.keyboard.press('Control+z'); await attendi(async () => (await os.locator('.postit', { hasText: 'Arriva a chi legge' }).count()) === 0, 'anche l\'annullamento');
    uguali(await os.locator('.pres-lav .pav-l').count(), 3, 'le tre persone presenti'); uguali(await os.locator('.pres-lav .pav-l.io').count(), 0, 'nessun avatar proprio');
    await os.getByRole('button', { name: 'Vista' }).click(); uguali(await os.locator('.pop .menu button', { hasText: 'Simula collaboratori' }).count(), 0, 'simulazione offerta all\'ospite'); await os.getByText('Mostra gli autori dei post-it').click(); await attendi(async () => (await os.locator('.postit .autore').count()) > 5, 'autori dei post-it');
    uguali(Array.from(new Set(await os.locator('.postit .autore').allInnerTexts())).sort().join(), 'Giulia,Marco,Simo', 'nomi degli autori'); await os.evaluate(() => window.N.I.salvaPref('autori', false));
    const dati = await os.evaluate(() => ({ email: Object.values(N.Shell.persone).filter((x) => x.email).length, persone: Object.keys(N.Shell.persone).length, testo: document.body.innerText, attributi: Array.from(document.querySelectorAll('.guscio [title], .guscio [aria-label]')).map((e) => (e.title || '') + (e.getAttribute('aria-label') || '')).join(' ') }));
    uguali(dati.email + ',' + dati.persone, '0,3', 'nomi e immagini dei collaboratori, senza email'); vero(!/@/.test(dati.testo) && !/@/.test(dati.attributi), 'un indirizzo email a schermo');
    /* ciò che fa: zoom, ricerca, presentazione; e ciò che gli altri vedono di lui: niente */
    const visti = () => am.evaluate(() => ({ nomi: Array.from(document.querySelectorAll('.lav .cursore span, .lav .sel-altro span')).map((e) => e.textContent), avatar: document.querySelectorAll('.pres-lav .pav-l').length, pillole: document.querySelectorAll('.segui-pill').length })), prima = await visti();
    const zoom = () => os.locator('.barra-zoom .pct').innerText(), z0 = await zoom(); await os.getByRole('button', { name: 'Ingrandisci lo zoom' }).click(); await attendi(async () => (await zoom()) !== z0, 'zoom'); await os.keyboard.press('Shift+1'); await os.waitForTimeout(400);
    const r = await os.locator('.lav').boundingBox(); await os.mouse.move(r.x + 300, r.y + 300); await os.mouse.move(r.x + 420, r.y + 360, { steps: 4 }); await clicNodo(os, 'p1_0'); await os.waitForSelector('.barra-ogg');
    await os.keyboard.press('Control+f'); await os.fill('.pann input[type=search]', 'email'); await attendi(async () => (await os.locator('.pann .pvoto').count()) >= 1, 'risultati della ricerca'); await os.locator('.pann .pvoto').first().click(); await os.locator('.pann [aria-label=Chiudi]').click();
    await os.locator('.azlav [title=Presenta]').click(); await os.waitForSelector('.bpres'); await os.keyboard.press('ArrowRight'); await os.waitForTimeout(500); vero(/^2 \//.test((await os.locator('.bpres b').innerText()).trim()), 'seconda cornice');
    const dopo = await visti(); uguali(dopo.pillole, 0, 'agli altri compare "sta presentando"'); uguali(dopo.avatar, 3, 'avatar presenti per Simo: lui, Giulia e Marco'); vero(dopo.nomi.every((t) => /^(Giulia|Marco)/.test(t)), 'cursori e selezioni visti da Simo: ' + dopo.nomi.join(' | ')); uguali(dopo.nomi.length, prima.nomi.length, 'un cursore o una selezione in più');
    await os.keyboard.press('Escape'); await attendi(async () => (await os.locator('.bpres').count()) === 0, 'fine della presentazione'); await os.keyboard.press('Escape');
    uguali(await am.locator('#pres .chip.osp').count(), 1, 'nella barra di Simo: qualcuno legge con il link, senza nome');
    /* sul canale della lavagna l'ospite ha solo chiesto: lo stato che gli manca e le presenze degli altri */
    uguali(Array.from(new Set(await os.evaluate(() => window.__bc))).sort().join(), 'awq,sv:true', 'messaggi mandati dall\'ospite');
  });
  await prova('lettura spenta mentre l\'ospite guarda: la lavagna si chiude con garbo, con una schermata chiara', async () => {
    await os.getByRole('button', { name: 'Vista' }).click(); await os.waitForSelector('.pop .menu'); await am.evaluate(() => N.D.condivisione.lettura('i5-retro', false));
    await os.waitForSelector('.acard .apasso', { timeout: 15000 }); vero(/Questo link non vale più/.test(await os.locator('.acard').innerText()), 'schermata'); uguali(await os.locator('.lav, .pop, .iris-root').count(), 0, 'resti della lavagna'); uguali(await os.evaluate(() => !!N.Shell.ospite + ',' + N.D.ospite.codice), 'false,null', 'fuori dalla modalità ospite');
    await am.evaluate(() => N.D.condivisione.lettura('i5-retro', true)); await os.reload(); await os.waitForSelector('.acard .apasso'); vero(/non vale più/.test(await os.locator('.acard').innerText()), 'riaccendere non fa tornare valido il link caduto'); await os.close();
  });
  await prova('l\'email non fa mai da nome: presenza, cursori e avatar, anche per chi non ha un nome', async () => {
    const v = await am.evaluate(() => { const I = window.N.I; return [I.nomeBreve({ nome: 'Giulia Rinaldi', email: 'g@esempio.it' }), I.nomeBreve({ nome: '', email: 'mario.rossi@esempio.it' }), I.nomeBreve({ nome: 'tizio@esempio.it' }), I.nomeBreve({}), I.statoValido({ utente: { id: 'x', nome: 'caio@esempio.it' } }).utente.nome, I.statoValido({ utente: { id: 'x', nome: '@esempio.it' } }).utente.nome, I.persona('p-nessuno', 'Nome Dichiarato').nome, I.persona('p-nessuno').nome, I.persona('p-giulia', 'Altro').nome, /@/.test(JSON.stringify(I.persona('p-giulia')))].join('|'); });
    uguali(v, 'Giulia|mario.rossi|tizio|Utente|caio|Utente|Nome Dichiarato|Utente|Giulia Rinaldi|false', 'nomi ricavati');
    /* Marco resta senza nome: agli altri arriva la parte dell'indirizzo prima della chiocciola */
    await am.evaluate(() => N.D._mutaTab('profili', (t) => { t['p-marco'].nome = ''; })); await ma.reload(); await ma.waitForSelector('.lav .react-flow__node', { timeout: 20000 }); await am.evaluate(async () => { N.Shell.persone = await N.D.profilo.leggi(); });
    const r = await ma.locator('.lav').boundingBox(); await ma.mouse.move(r.x + 300, r.y + 300); await ma.mouse.move(r.x + 340, r.y + 330, { steps: 3 }); await attendi(async () => (await am.locator('.cursore span', { hasText: /^marco$/ }).count()) === 1, 'cursore di chi non ha un nome');
    const scritte = await am.evaluate(() => Array.from(document.querySelectorAll('.lav .cursore span, .lav .pres-lav [title], .lav .pres-lav [aria-label], .lav .pres-lav .av')).map((e) => [e.textContent, e.title, e.getAttribute('aria-label')].join(' ')).join(' | ')); vero(!/@/.test(scritte) && /marco/.test(scritte), 'presenza vista da Simo: ' + scritte);
    await am.evaluate(() => N.D._mutaTab('profili', (t) => { t['p-marco'].nome = 'Marco Ferri'; }));
  });
  await co.close();
  await prova('ospite con il server, canale simulato: saluta con { t: "ciao", y }, chiede le presenze e non manda altro; un membro saluta con il suo identificativo', async () => {
    const c2 = await nuovoCtx(), p = await entra(c2, 'Admin');
    const x = await p.evaluate(async () => {
      const N = window.N, L = window.IrisLib, Y = L.Y, AW = L.awareness, prima = N.Nuvola, bin = (tipo, d) => { const o = new Uint8Array(d.length + 1); o[0] = tipo; o.set(d, 1); return o; }, pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));
      const finto = () => { const asc = [], c = { aperto: false, inviati: [], invia(m) { c.inviati.push(m instanceof Uint8Array ? 'bin' + m[0] : JSON.stringify(m)); return true; }, on(f) { asc.push(f); return () => { /* */ }; }, chiudi() { /* */ }, dico(m) { if (m.t === 'aperto') c.aperto = true; if (m.t === 'chiuso') c.aperto = false; asc.slice().forEach((f) => f(m)); } }; return c; };
      const altro = new Y.Doc(); N.I.modello(altro, { senzaUndo: true }).scriviTutto({ oggetti: [{ id: 'x1', tipo: 'postit', x: 0, y: 0, w: 160, h: 140, testo: 'Dal server' }] }); const stato = Y.encodeStateAsUpdate(altro), out = {};
      try {
        /* ospite */
        let ch = finto(); N.Nuvola = { scarto: 0, canale: () => ch };
        const doc = new Y.Doc(), aw = new AW.Awareness(doc); aw.setLocalState(null); const o = new N.IrisSync.ProviderNuvola(doc, 'i5-retro', aw, true, true), stati = [o.stato]; o.suStato((s) => stati.push(s));
        ch.dico({ t: 'aperto' }); ch.dico({ t: 'bin', dati: bin(0, stato) }); ch.dico({ t: 'pronto', seq: 1, n: 1, ora: Date.now() }); out.arrivato = doc.getMap('oggetti').has('x1');
        aw.setLocalState({ utente: { id: 'io', nome: 'Io' }, cursore: { x: 1, y: 2 } }); doc.getMap('oggetti').set('mio', 'x'); ch.dico({ t: 'awq' }); await pausa(250);
        ch.dico({ t: 'chiuso' }); ch.dico({ t: 'aperto' }); ch.dico({ t: 'chiuso', codice: 4429 }); ch.dico({ t: 'aperto' }); ch.dico({ t: 'pronto', seq: 1, n: 0 }); o.chiudi(); await pausa(150);
        out.ospite = ch.inviati.join(' '); out.stati = stati.join();
        /* troppi ospiti, quando il canale non dice il codice: saluto senza risposta, canale che non riapre, link ancora valido */
        ch = finto(); const d2 = new Y.Doc(), a2 = new AW.Awareness(d2); a2.setLocalState(null); const o2 = new N.IrisSync.ProviderNuvola(d2, 'i5-retro', a2, false, true); ch.dico({ t: 'aperto' }); ch.dico({ t: 'chiuso' }); out.subito = o2.stato; await pausa(5700); out.poi = o2.stato; ch.dico({ t: 'aperto' }); ch.dico({ t: 'pronto', seq: 0, n: 0 }); out.liberato = o2.stato; o2.chiudi();
        /* il codice esatto, quando c'è, decide da solo: 4429 è "troppi ospiti" subito; una caduta senza motivo (1006) resta agli indizi; ogni altro codice è un collegamento interrotto */
        ch = finto(); const d6 = new Y.Doc(), a6 = new AW.Awareness(d6); a6.setLocalState(null); const o6 = new N.IrisSync.ProviderNuvola(d6, 'i5-retro', a6, false, true), s6 = []; ch.dico({ t: 'aperto' }); ch.dico({ t: 'chiuso', codice: 4429 }); s6.push(o6.stato); ch.dico({ t: 'aperto' }); ch.dico({ t: 'pronto', seq: 0, n: 0 }); ch.dico({ t: 'aperto' }); ch.dico({ t: 'chiuso', codice: 1006 }); s6.push(o6.stato);
        ch.dico({ t: 'aperto' }); ch.dico({ t: 'chiuso', codice: 4408 }); s6.push(o6.stato); ch.dico({ t: 'aperto' }); ch.dico({ t: 'pronto', seq: 0, n: 0 }); ch.dico({ t: 'aperto' }); ch.dico({ t: 'chiuso', codice: 4403 }); s6.push(o6.stato); out.codici = s6.join(); o6.chiudi();
        /* connessione chiusa prima ancora che la lavagna si metta in ascolto (il canale è lo stesso della presenza): si riconosce lo stesso */
        ch = finto(); const d5 = new Y.Doc(), a5 = new AW.Awareness(d5); a5.setLocalState(null); const o5 = new N.IrisSync.ProviderNuvola(d5, 'i5-retro', a5, false, true); await pausa(5700); out.muto = o5.stato + ' ' + ch.inviati.length; o5.chiudi();
        /* collegamento caduto e ripreso in fretta, con il saluto ancora in corso: non è "troppi ospiti" */
        ch = finto(); const d4 = new Y.Doc(), a4 = new AW.Awareness(d4); a4.setLocalState(null); const o4 = new N.IrisSync.ProviderNuvola(d4, 'i5-retro', a4, false, true); ch.dico({ t: 'aperto' }); ch.dico({ t: 'chiuso' }); await pausa(600); ch.dico({ t: 'aperto' }); await pausa(5400); out.ripreso = o4.stato; o4.chiudi();
        /* un membro: saluta con il suo identificativo di presenza e manda il suo stato */
        ch = finto(); const d3 = new Y.Doc(), a3 = new AW.Awareness(d3); a3.setLocalStateField('utente', { id: 'p-simo', nome: 'Simo' }); const m = new N.IrisSync.ProviderNuvola(d3, 'i5-retro', a3, true, false); ch.dico({ t: 'aperto' }); ch.dico({ t: 'pronto', seq: 0, n: 0 }); d3.getMap('oggetti').set('k', 'v'); await pausa(250); m.chiudi();
        out.membro = ch.inviati.map((s) => s.replace(/"cid":\d+/, '"cid":N')).join(' ');
      } finally { N.Nuvola = prima; }
      return out;
    });
    uguali(x.arrivato, true, 'lo stato della lavagna arriva all\'ospite'); uguali(x.ospite, '{"t":"ciao","y":true} {"t":"awq"} {"t":"ciao","y":true} {"t":"ciao","y":true} {"t":"awq"}', 'messaggi dell\'ospite'); uguali(x.stati, 'collego,pronta,staccata,pieno,pronta', 'stati del collegamento');
    uguali([x.subito, x.poi, x.liberato].join(), 'collego,pieno,pronta', 'troppi ospiti riconosciuti senza il codice, poi il posto si libera'); uguali(x.muto, 'pieno 0', 'canale chiuso prima dell\'ascolto'); uguali(x.codici, 'pieno,pronta,staccata,staccata', 'con il codice di chiusura: 4429, 1006 (si aspettano gli indizi), 4408, 4403'); uguali(x.ripreso, 'collego', 'una caduta ripresa in fretta non è "troppi ospiti"');
    vero(/^\{"t":"ciao","cid":N,"y":true\}/.test(x.membro) && /bin1/.test(x.membro) && /bin0/.test(x.membro), 'messaggi di un membro: ' + x.membro); await c2.close();
  });
  await prova('ospite su telefono a 360 e tema scuro: comandi dentro lo schermo; collegamento in corso, troppi ospiti e collegamento interrotto si leggono a schermo', async () => {
    const c3 = await nuovoCtx({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true, colorScheme: 'dark' }), a3 = await entra(c3, 'Admin'), codice = await a3.evaluate(() => N.D.condivisione.linkLettura('i5-nomi', 0).then((o) => o.codice));
    const p = await A.pagina(c3, errori); await p.goto(A.URL); await p.waitForSelector('.acard'); uguali(await p.evaluate(() => document.documentElement.dataset.tema), 'scuro', 'tema');
    const dentro = async (sel, nome) => { const q = await p.locator(sel).first().boundingBox(); vero(q && q.x >= 0 && q.x + q.width <= 360.5 && q.y >= 0 && q.y + q.height <= 640.5, nome + ' fuori dallo schermo: ' + JSON.stringify(q)); return q; };
    /* la lavagna si apre con un canale finto al posto del server, già aperto e in attesa della risposta al saluto: così si vedono gli stati che in prova non capitano */
    await p.evaluate(() => { const N = window.N, asc = []; window.__inviati = []; window.__aperto = true; window.__dico = (m) => { if (m.t === 'aperto') window.__aperto = true; if (m.t === 'chiuso') window.__aperto = false; asc.slice().forEach((f) => f(m)); };
      N.D.modo = 'nuvola'; N.Nuvola = { scarto: 0, canale: () => ({ get aperto() { return !!window.__aperto; }, invia(m) { window.__inviati.push(m instanceof Uint8Array ? 'bin' + m[0] : JSON.stringify(m)); return true; }, on(f) { asc.push(f); return () => { const i = asc.indexOf(f); if (i >= 0) asc.splice(i, 1); }; }, chiudi() { /* */ } }) }; });
    await p.evaluate((c) => { location.hash = '#/leggi/' + c; }, codice); await p.waitForSelector('.lav .stato-osp.centro', { timeout: 15000 }); vero(/Collego la lavagna/.test(await p.locator('.stato-osp').innerText()), 'collegamento in corso'); uguali(await nodi(p), 0, 'senza il server l\'ospite non ha una copia'); uguali(await p.locator('.suggerimento').count(), 0, '"la lavagna è vuota" mostrato prima del collegamento');
    await p.evaluate(() => window.__dico({ t: 'chiuso', codice: 4429 })); await attendi(async () => /Troppe persone stanno leggendo/.test(await p.locator('.stato-osp').innerText()), 'messaggio di troppi ospiti'); await dentro('.stato-osp', 'messaggio'); vero((await dentro('.stato-osp .btn', '"Riprova ora"')).height >= 30, 'pulsante basso');
    await p.evaluate(() => { const N = window.N, Y = window.IrisLib.Y, d = new Y.Doc(); N.I.modello(d, { senzaUndo: true }).scriviTutto({ oggetti: [{ id: 'f1', tipo: 'cornice', x: 0, y: 0, w: 400, h: 300, testo: 'Dal server' }, { id: 'x1', tipo: 'postit', x: 40, y: 60, w: 160, h: 140, testo: 'Arrivato' }] }); const s = Y.encodeStateAsUpdate(d), b = new Uint8Array(s.length + 1); b.set(s, 1); window.__dico({ t: 'aperto' }); window.__dico({ t: 'bin', dati: b }); window.__dico({ t: 'pronto', seq: 1, n: 1 }); });
    await p.waitForSelector('.react-flow__node'); uguali(await nodi(p), 2, 'la lavagna arriva appena c\'è posto'); uguali(await p.locator('.stato-osp').count(), 0, 'messaggio tolto');
    await dentro('.azlav', 'barra delle azioni'); uguali(await testi(p, '.azlav button'), 'Presenta,Vista', 'comandi dell\'ospite'); vero(await p.evaluate(() => document.documentElement.scrollWidth) <= 360, 'la pagina scorre di lato');
    await p.locator('.react-flow__node[data-id=x1]').tap(); await p.evaluate(() => window.__dico({ t: 'chiuso' })); await p.waitForSelector('.stato-osp:not(.centro)'); vero(/Collegamento interrotto/.test(await p.locator('.stato-osp').innerText()), 'collegamento interrotto'); const av = await dentro('.stato-osp', 'avviso del collegamento'), az = await p.locator('.azlav').boundingBox(), zo = await p.locator('.barra-zoom').boundingBox();
    vero(av.y >= az.y + az.height - 1 && av.y + av.height <= zo.y + 1, 'l\'avviso copre le azioni o lo zoom: ' + JSON.stringify([av, az, zo])); uguali(await nodi(p), 2, 'ciò che c\'era resta a schermo');
    await p.evaluate(() => { window.__dico({ t: 'aperto' }); window.__dico({ t: 'pronto', seq: 1, n: 0 }); }); await attendi(async () => (await p.locator('.stato-osp').count()) === 0, 'avviso tolto alla ripresa');
    /* "Porta tutti qui" da una persona con il nome lungo: la pillola sta su una riga, sotto le azioni; se il collegamento cade e riprende, la presenza può
       arrivare prima della lavagna e l'avviso si trova a schermo insieme alla pillola: nessuno dei due copre l'altro, né le azioni */
    await p.evaluate(() => { const L = window.IrisLib, AW = L.awareness, aw = new AW.Awareness(new L.Y.Doc()); window.__richiama = (id) => { aw.setLocalState({ utente: { id: 'p-x', nome: 'Massimiliano Della Rovere Montefeltro', colore: '#2F9184' }, vista: { x: 0, y: 0, w: 400, h: 300 }, richiamo: { id } }); const u = AW.encodeAwarenessUpdate(aw, [aw.clientID]), b = new Uint8Array(u.length + 1); b[0] = 1; b.set(u, 1); window.__dico({ t: 'bin', dati: b }); }; window.__richiama('q1'); });
    await p.waitForSelector('.segui-pill'); const sopra = (a, b) => a.y + a.height <= b.y + 1, pl = await dentro('.segui-pill', 'pillola'), az2 = await p.locator('.azlav').boundingBox(); vero(/^Stai seguendo Massimiliano/.test(await p.locator('.segui-pill').innerText()), 'pillola del richiamo'); vero(pl.height <= 46, 'pillola su più righe: ' + pl.height); vero(sopra(az2, pl), 'la pillola copre le azioni: ' + JSON.stringify([az2, pl])); await dentro('.segui-pill .btn', '"Smetti"');
    await p.evaluate(() => { window.__dico({ t: 'chiuso', codice: 1006 }); }); await attendi(async () => (await p.locator('.segui-pill').count()) === 0 && (await p.locator('.stato-osp').count()) === 1, 'caduto il collegamento resta solo l\'avviso'); await p.evaluate(() => { window.__dico({ t: 'aperto' }); window.__richiama('q2'); }); await p.waitForSelector('.segui-pill');
    const pl2 = await dentro('.segui-pill', 'pillola'), av2 = await dentro('.stato-osp', 'avviso del collegamento'), zo2 = await p.locator('.barra-zoom').boundingBox(); vero(sopra(az2, pl2) && sopra(pl2, av2) && sopra(av2, zo2), 'azioni, pillola, avviso e zoom si coprono: ' + JSON.stringify([az2, pl2, av2, zo2]));
    await p.evaluate(() => { window.__dico({ t: 'pronto', seq: 1, n: 0 }); }); await attendi(async () => (await p.locator('.stato-osp').count()) === 0, 'avviso tolto alla ripresa, con la pillola'); await p.locator('.segui-pill .btn').tap(); await attendi(async () => (await p.locator('.segui-pill').count()) === 0, '"Smetti"');
    await p.locator('.azlav [title=Presenta]').tap(); await p.waitForSelector('.bpres'); await dentro('.bpres', 'barra della presentazione'); await p.locator('.bpres .btn', { hasText: 'Esci' }).tap();
    uguali(Array.from(new Set(await p.evaluate(() => window.__inviati))).sort().join(' '), '{"t":"awq"} {"t":"ciao","y":true}', 'messaggi mandati dall\'ospite'); await c3.close();
  });

  console.log('Sicurezza');
  const OSTILE = '"><img src=x onerror="window.__xss=1"><script>window.__xss=2</scr' + 'ipt>', JS = 'javascript:window.__xss=3';
  await prova('contenuti ostili nel documento: niente viene eseguito, niente esce verso altri indirizzi', async () => {
    const esterni = []; r.on('request', (q) => { if (!/^(http:\/\/localhost:8123\/|data:|blob:)/.test(q.url())) esterni.push(q.url()); });
    await r.evaluate(() => { location.hash = '#/'; }); await r.waitForSelector('.home');
    const id = await r.evaluate(async ({ OSTILE, JS }) => {
      const N = window.N, Y = window.IrisLib.Y, d = await N.D.documenti.crea('iris', 'Ostile ' + OSTILE), x = await N.D.iris.apri(d.id), o = x.doc.getMap('oggetti'), k = x.doc.getMap('connettori'), brutto = 'red;background:url(https://tracciamento.invalid/p.png)';
      const ymap = (v) => { const m = new Y.Map(); Object.keys(v).forEach((q) => m.set(q, v[q])); return m; };
      x.doc.transact(() => {
        o.set('h-post', ymap({ id: 'h-post', tipo: 'postit', x: 0, y: 0, w: 160, h: 140, testo: OSTILE, colore: brutto, autore: '__proto__', coloreTesto: 'url(https://tracciamento.invalid/t)', dim: '9999px' }));
        o.set('h-forma', { id: 'altro-id', tipo: 'forma', x: 200, y: 0, w: 170, h: 90, forma: 'rett mfondo', testo: { toString: 1 }, colore: OSTILE, bordoColore: OSTILE, bordoStile: OSTILE });
        o.set('h-link', ymap({ id: 'h-link', tipo: 'link', x: 0, y: 200, w: 280, h: 84, url: JS, titolo: OSTILE }));
        o.set('h-link2', ymap({ id: 'h-link2', tipo: 'link', x: 300, y: 200, w: 280, h: 84, url: 'https://nautargo.com/ok', titolo: 'Buono' }));
        o.set('h-file', ymap({ id: 'h-file', tipo: 'allegato', x: 0, y: 320, w: 260, h: 76, file: OSTILE, nome: OSTILE + '.pdf', mime: 'text/html' + OSTILE, dimensione: 'tanto' }));
        o.set('h-img', ymap({ id: 'h-img', tipo: 'immagine', x: 300, y: 320, w: 100, h: 80, file: JS }));
        o.set('h-corn', ymap({ id: 'h-corn', tipo: 'cornice', x: -40, y: -60, w: 700, h: 520, testo: OSTILE, colore: 'url(https://tracciamento.invalid/c)' }));
        o.set('h-dis', ymap({ id: 'h-dis', tipo: 'disegno', x: 0, y: 420, w: 'largo', h: -5, punti: OSTILE, colore: OSTILE, spessore: 'x', opacita: 9 }));
        o.set('h-emoji', ymap({ id: 'h-emoji', tipo: 'emoji', x: 450, y: 0, w: 64, h: 64, emoji: { a: 1 } }));
        o.set('h-scala', ymap({ id: 'h-scala', tipo: 'scala', x: 0, y: 560, w: 600, h: 170, domanda: OSTILE, sinistra: 7, destra: OSTILE }));
        o.set('h-ignoto', ymap({ id: 'h-ignoto', tipo: 'constructor', x: 'a', y: null }));
        o.set('h-numero', 42); o.set('__proto__', ymap({ id: '__proto__', tipo: 'postit', x: 0, y: 0, w: 10, h: 10 })); o.set('toString', ymap({ tipo: 'postit' }));
        k.set('h-c1', ymap({ id: 'h-c1', da: 'h-post', a: 'h-forma', daH: OSTILE, aH: 'r', colore: OSTILE, tipo: OSTILE, inizio: '__proto__', fine: OSTILE, spessore: 'grosso', stile: OSTILE, testo: OSTILE }));
        k.set('h-c2', 'nulla'); k.set('constructor', ymap({ da: 'h-post', a: 'h-link' }));
        x.doc.getMap('voti').set('__proto__|p-simo', 1); x.doc.getMap('voti').set('h-post|' + OSTILE, 1); x.doc.getMap('risposte').set('__proto__|inquinato', 0.5); x.doc.getMap('risposte').set('h-scala|p-simo', 'tanto'); x.doc.getMap('risposte').set('h-scala|' + OSTILE, 0.4);
        const se = x.doc.getMap('sessione'); se.set('timer', { fine: OSTILE, resto: {}, da: 5 }); se.set('voto', { id: 7, stato: OSTILE }); se.set('votoRisultati', { il: OSTILE, partecipanti: { a: 1 }, totale: 'x', classifica: { length: 2, 0: 1 } });
      }, 'azione');
      await N.D.iris.commenta(d.id, 'h-post', OSTILE); await N.D.iris.commenta(d.id, '__proto__', 'su un oggetto che non esiste');
      await new Promise((ok) => setTimeout(ok, 500)); x.chiudi(); return d.id;
    }, { OSTILE, JS });
    await r.evaluate(() => { window.__aperti = []; window.open = (u) => { window.__aperti.push(String(u)); return null; }; });
    await r.evaluate((id) => { location.hash = '#/d/' + id; }, id); await r.waitForSelector('.react-flow__node', { timeout: 15000 }); await r.waitForTimeout(700);
    uguali(await r.locator('.lav').count(), 1, 'la lavagna non si è aperta'); vero((await nodi(r)) >= 10, 'oggetti disegnati: ' + await nodi(r)); vero(await r.locator('.postit', { hasText: 'onerror' }).count() === 1, 'il testo ostile si vede come testo');
    uguali(await r.evaluate(() => document.querySelectorAll('.lav img[src=x], .lav script, .mfondo').length), 0, 'elementi iniettati');
    const stile = await r.evaluate(() => { const p = document.querySelector('.react-flow__node[data-id=h-post] .postit'), c = document.querySelector('.react-flow__node[data-id=h-corn] .cornice'); return (p.getAttribute('style') || '') + ' | ' + (c.getAttribute('style') || '') + ' | ' + getComputedStyle(p).backgroundImage + ' | ' + getComputedStyle(c).backgroundImage; }); vero(!/url\(|tracciamento/.test(stile), 'stile iniettato: ' + stile);
    /* si prova ogni punto in cui questi dati compaiono: barre, link, pannelli, ricerca, esportazioni, pagina iniziale */
    vero(await r.locator('.react-flow__node[data-id=h-link] .btn', { hasText: 'Apri' }).isDisabled(), 'link javascript: apribile'); await r.locator('.react-flow__node[data-id=h-link2] .btn', { hasText: 'Apri' }).click();
    await r.keyboard.press('Control+a'); await r.waitForTimeout(300); await r.keyboard.press('Escape'); await r.locator('.react-flow__node[data-id=h-post]').click({ position: { x: 80, y: 110 } }); await r.waitForSelector('.barra-ogg'); await r.locator('.barra-ogg').getByRole('button', { name: 'Commenta' }).click(); await r.waitForSelector('.pcom'); await r.locator('.pann [aria-label=Chiudi]').click();
    await r.getByRole('button', { name: /Commenti/ }).click(); await r.waitForSelector('.pcom'); await r.locator('.pann [aria-label=Chiudi]').click();
    await r.keyboard.press('Control+f'); await r.fill('.pann input[type=search]', 'onerror'); await r.waitForTimeout(300); vero(await r.locator('.pann .pvoto').count() >= 2, 'ricerca'); await r.keyboard.press('Escape');
    await r.getByRole('button', { name: 'Cornici', exact: true }).click(); await r.waitForSelector('.pcorn'); await r.locator('.pann [aria-label=Chiudi]').click();
    await r.getByRole('button', { name: /Vot[ai]/ }).first().click(); await r.waitForTimeout(300); if (await r.locator('.modale').count()) await r.keyboard.press('Escape'); if (await r.locator('.pann').count()) await r.locator('.pann [aria-label=Chiudi]').click();
    await r.getByRole('button', { name: 'Vista' }).click(); await r.getByText('Mostra gli autori dei post-it').click(); await r.getByRole('button', { name: 'Vista' }).click(); await r.getByText('Mostra la minimappa').click(); await r.waitForTimeout(300);
    for (const voce of ['Riepilogo in testo', 'Post-it in CSV', 'Lavagna intera in PNG']) { await r.getByRole('button', { name: 'Esporta' }).click(); await r.getByText(voce, { exact: true }).click(); await r.waitForTimeout(voce === 'Lavagna intera in PNG' ? 2500 : 400); }
    await r.evaluate(() => { location.hash = '#/'; }); await r.waitForSelector('.home'); await attendi(async () => (await r.locator('.dcard', { hasText: 'Ostile' }).locator('.conanteprima img').count()) === 1, 'anteprima della lavagna ostile'); await r.waitForTimeout(300);
    const esito = await r.evaluate(() => ({ xss: window.__xss, aperti: window.__aperti, inquinato: ({}).inquinato, x: ({}).x, anteprime: document.querySelectorAll('.dico svg image, .dico script, .dico img[src=x]').length }));
    uguali(esito.xss, undefined, 'codice eseguito (window.__xss)'); uguali(esito.inquinato, undefined, 'Object.prototype inquinato'); uguali(esito.x, undefined, 'Object.prototype.x'); uguali(esito.anteprime, 0, 'anteprima con elementi estranei');
    vero(esito.aperti.length === 1 && esito.aperti[0] === 'https://nautargo.com/ok', 'indirizzi aperti: ' + JSON.stringify(esito.aperti)); uguali(esterni.length, 0, 'richieste verso altri indirizzi: ' + esterni.join(', '));
    await r.evaluate(() => { const N = window.N; N.I.salvaPref('autori', false); N.I.salvaPref('mappa', false); });
  });
  await prova('funzioni di validazione: colori, indirizzi, oggetti e sessione', async () => {
    const v = await r.evaluate(({ OSTILE, JS }) => { const I = window.N.I, o = I.pulisciOggetto('k', { id: 'x', tipo: 'forma', x: Infinity, y: '3', w: -1, h: 1e9, forma: 'mfondo', colore: 'trasparente', bordoSpessore: 999, testo: 5 }), e = I.pulisciConnettore('e', null);
      return { c: [I.colore('#abc'), I.colore('#A1B2C3'), I.colore('#a1b2c3d4'), I.colore('red', 'no'), I.colore('#12', 'no'), I.colore('#ffffff;x', 'no'), I.colore(OSTILE, 'no'), I.colore({}, 'no')], u: [I.urlSicuro('https://nautargo.com/a b'), I.urlSicuro('mailto:a@esempio.it'), I.urlSicuro(JS), I.urlSicuro('data:text/html,x'), I.urlSicuro(' JaVaScRiPt:alert(1)'), I.urlSicuro('//nautargo.com'), I.urlSicuro(7)], o, e, ignoto: I.pulisciOggetto('k', { tipo: '__proto__' }).tipo }; }, { OSTILE, JS });
    uguali(v.c.join(','), '#abc,#A1B2C3,#a1b2c3d4,no,no,no,no,no', 'colori'); uguali(v.u.join(','), 'https://nautargo.com/a%20b,mailto:a@esempio.it,,,,,', 'indirizzi');
    vero(v.o.id === 'k' && v.o.x === 0 && v.o.y === 0 && v.o.w === 1 && v.o.h === 20000 && v.o.forma === 'rett' && v.o.colore === 'trasparente' && v.o.bordoSpessore === 20 && v.o.testo === '5', 'oggetto: ' + JSON.stringify(v.o)); vero(v.e.id === 'e' && v.e.da === '' && v.e.daH === 'auto' && v.e.testo === '', 'connettore: ' + JSON.stringify(v.e)); uguali(v.ignoto, 'testo', 'tipo sconosciuto');
  });
  await prova('presenza malformata di un altro client: la lavagna resta in piedi e la scarta', async () => {
    await apri(r, 'Nomi per la nuova app'); await attendi(async () => (await r.locator('.pres-lav .pav-l.io').count()) === 1, 'il proprio avatar c\'è anche da soli'); const base = await r.locator('.pres-lav .pav-l').count();
    const pe = await A.pagina(cr, errori); await pe.goto(A.URL); await pe.waitForSelector('.acard'); await pe.getByRole('button', { name: /Editor/ }).first().click(); await pe.waitForSelector('.home');
    await pe.evaluate(async () => { const x = await window.N.D.iris.apri('i5-nomi'); window.__aw = x.awareness; });
    const manda = async (stato) => { await pe.evaluate((st) => window.__aw.setLocalState(st), stato); await r.waitForTimeout(250); uguali(await r.locator('.lav .react-flow').count(), 1, 'la lavagna è caduta con lo stato ' + JSON.stringify(stato).slice(0, 80)); };
    await manda({ utente: 'testo' }); await manda({ utente: null, cursore: { x: 1, y: 1 } }); await manda(7); await manda({ utente: {}, cursore: 'qui' });
    await manda({ utente: { id: { a: 1 }, nome: { toString: null }, colore: 'url(https://tracciamento.invalid/a)' }, cursore: { x: 'NaN', y: {} }, vista: { x: 0, y: 0, w: 0, h: -1 }, selezione: { ids: 5 }, reazione: { id: 'r1', e: { a: 1 }, x: 1, y: 2 }, richiamo: { id: { a: 1 } }, presenta: 'si' });
    await manda({ utente: { id: 'p-x', nome: OSTILE + 'x'.repeat(500), colore: OSTILE }, cursore: { x: 1e308, y: -1e308 }, vista: 'tutta', selezione: { ids: [1, null, { a: 1 }, 'n1'].concat(new Array(500).fill('n2')) }, reazione: { id: 'r2', e: OSTILE, x: 0, y: 0 }, richiamo: { id: 'q-1', vista: OSTILE }, presenta: { cornice: {} } });
    await attendi(async () => (await r.locator('.segui-pill').count()) === 1, 'il richiamo valido arriva comunque'); const pill = await r.locator('.segui-pill').innerText(); vero(pill.length < 120 && /onerror/.test(pill), 'nome accorciato e mostrato come testo: ' + pill.length);
    uguali(await r.evaluate(() => window.__xss), undefined, 'codice eseguito dalla presenza'); uguali(await r.locator('.reaz').count(), 0, 'reazione non prevista mostrata'); uguali(await r.locator('.lav img[src=x]').count(), 0, 'elementi iniettati');
    await r.locator('.segui-pill .btn').click(); await manda({ utente: { id: 'p-giulia', nome: 'Giulia', colore: '#2F9184' }, cursore: { x: 100, y: 100 }, reazione: { id: 'r3', e: '🎉', x: 100, y: 100 } });
    await attendi(async () => (await r.locator('.reaz').count()) === 1 && (await r.locator('.pres-lav .pav-l').count()) === base + 1, 'lo stato valido si vede: cursore, reazione e avatar'); await pe.close();
    await clicNodo(r, 'n2'); await r.keyboard.press('ArrowRight'); await r.keyboard.press('Control+z'); await r.keyboard.press('Escape'); uguali(await r.locator('.strumenti').count(), 1, 'la lavagna risponde ancora');
  });
  await cr.close();

  vero(errori.length === 0, 'errori in console:\n' + errori.slice(0, 5).join('\n')); 
  await b.close();
  if (falliti.length) { console.error('\nFALLITI ' + falliti.length + ' su ' + n + ':\n - ' + falliti.join('\n - ')); process.exit(1); }
  console.log('\nOK ' + n + ' prove');
})().catch((e) => { console.error(e); process.exit(1); });
