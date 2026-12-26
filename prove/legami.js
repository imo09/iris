// prove/legami.js - prove dei collegamenti tra iris e zeno. Parte A: l'adattatore locale (stesse regole del server, provate da server/prove/legami.mjs).
// Parte B: le due app insieme, con il server locale acceso (`cd server && npx wrangler dev --port 8787`, .dev.vars con le due origini 8123 e 8124).
// I file di zeno si leggono da ZENO_DIR (di norma ../zeno). Uso: node prove/legami.js  (SOLO='testo' per le sole prove con quel nome; SENZA_SERVER=1 per la sola parte A; FOTO=cartella per le schermate delle prove fallite)
const fs = require('fs'), path = require('path'), { URL } = require('url'); const { chromium } = require('playwright');
const API = 'http://localhost:8787', IRIS = 'http://localhost:8123', ZENO = 'http://localhost:8124', RADICI = { [IRIS]: path.resolve('.'), [ZENO]: path.resolve(process.env.ZENO_DIR || '../zeno') };
const TIPI = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', webmanifest: 'application/manifest+json', json: 'application/json' };
const SOLO = process.env.SOLO ? new RegExp(process.env.SOLO) : null, falliti = [], errori = [], vive = []; let n = 0, ipN = 0;
const prova = async (nome, fn) => { if (SOLO && !SOLO.test(nome)) return; n++; try { await fn(); console.log('  ok   ' + nome); } catch (e) { falliti.push(nome); if (process.env.FOTO) for (const [i, p] of vive.entries()) await p.screenshot({ path: path.join(process.env.FOTO, 'k' + n + '-' + i + '.png') }).catch(() => { /* */ }); console.log('  FAIL ' + nome + '\n       ' + String(e.message).split('\n').slice(0, 3).join(' ')); } };
const attendi = async (c, msg, ms) => { const t = Date.now(); while (Date.now() - t < (ms || 6000)) { if (await c()) return; await new Promise((r) => setTimeout(r, 80)); } throw new Error('timeout: ' + msg); };
const uguali = (a, b, m) => { if (a !== b) throw new Error(m + ': atteso ' + b + ', trovato ' + a); }, vero = (c, m) => { if (!c) throw new Error(m); };
const seme = Date.now().toString(36);
(async () => {
  const b = await chromium.launch({ args: ['--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests'] });
  const contesto = async (nuvola, opz) => {
    const ctx = await b.newContext(Object.assign({ viewport: { width: 1360, height: 860 } }, opz)), ip = '10.7.' + Math.floor(Math.random() * 250) + '.' + (++ipN);
    if (nuvola) await ctx.addInitScript(([api, i, z]) => { try { localStorage.setItem('np:api', api); localStorage.setItem('np:app:iris', i); localStorage.setItem('np:app:zeno', z); } catch (e) { /* */ } }, [API, IRIS, ZENO]);
    await ctx.route('**/*', (r) => {
      const u = new URL(r.request().url()); if (u.origin === API) return r.continue({ headers: Object.assign({}, r.request().headers(), { 'cf-connecting-ip': ip }) });
      const radice = RADICI[u.origin]; if (!radice) return r.abort(); const f = path.join(radice, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname));
      if (!f.startsWith(radice) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.fulfill({ status: 404, body: '' });
      r.fulfill({ status: 200, contentType: TIPI[f.split('.').pop()] || 'application/octet-stream', body: fs.readFileSync(f) });
    }); return ctx;
  };
  const pagina = async (ctx) => { const p = await ctx.newPage(); p.setDefaultTimeout(8000); vive.push(p); p.on('pageerror', (e) => errori.push('PAGEERR ' + e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|WebSocket connection|ERR_/.test(m.text())) errori.push('CONS ' + m.text()); }); return p; };

  console.log('A. Adattatore locale');
  await prova('adattatore locale: legami, schede, sospensione, gruppi, avvisi e richieste come sul server', async () => {
    const c = await contesto(false), p = await pagina(c); await p.goto(IRIS + '/'); await p.waitForSelector('.acard');
    const e = await p.evaluate(async () => {
      const N = window.N, D = N.D, no = []; let n = 0; const ok = (c, t, x) => { n++; if (!c) no.push(t + (x !== undefined ? ' ' + JSON.stringify(x) : '')); }, come = async (id, f) => { const prima = D._sess._semina; D._sess._semina = id; try { return await f(); } finally { D._sess._semina = prima; } };
      const cade = async (cod, f) => { try { await f(); return false; } catch (x) { return x.codice === cod; } };
      const pr = Object.values(await D._tab('profili')).filter((x) => x.prova).map((x) => x.id), [A, B, C, X] = pr; D._sess._semina = A;
      const L = await D.documenti.crea('iris', 'Idee', 'retrospettiva/bma'), Z = await D.documenti.crea('zeno', 'Trasloco'), g = (tab, dati) => ({ t: 'crea', tab, dati }), cella = (el, col, v) => ({ t: 'cella', el, col, v, forza: true });
      await D.zeno.applica(Z.id, [g('gruppi', { id: 'g1', nome: 'G', ordine: 1 }), g('colonne', { id: 'st', tipo: 'stato', nome: 'Stato', ordine: 1, opzioni: [{ id: 'da', nome: 'Da fare', colore: '#888' }, { id: 'ok', nome: 'Fatto', colore: '#2a9', fatto: true }] }), g('colonne', { id: 'chi', tipo: 'persona', nome: 'Owner', ordine: 2 }), g('colonne', { id: 'sc', tipo: 'data', nome: 'Scadenza', ordine: 3 }),
        g('elementi', { id: 'e1', gruppo: 'g1', nome: 'Uno', ordine: 1 }), g('elementi', { id: 'e2', gruppo: 'g1', nome: 'Due', ordine: 2 }), g('elementi', { id: 's1', gruppo: 'g1', nome: 'S', ordine: 1, padre: 'e2' }), cella('e1', 'st', 'ok'), cella('e2', 'sc', '2026-01-10'), cella('e2', 'chi', [A])]);
      const s = await D.zeno.schede(Z.id, ['e1', 'e2', 'no'], '2026-02-01'); ok(s.board.totali === 2 && s.board.completati === 1 && s.board.ritardi === 1 && s.elementi.e1.stato.fatto && s.elementi.e2.ritardo && s.elementi.e2.sotto === 1 && s.elementi.e2.owner[0] === A && s.elementi.no === null, 'schede', s);
      const l = await D.legami.crea('postit', L.id, Z.id, [{ oggetto: 'o1', elemento: 'e1' }, { oggetto: 'o2', elemento: 'e2' }]); ok(l.length === 2 && l[0].board.titolo === 'Trasloco', 'crea', l);
      ok(await cade('esiste', () => D.legami.crea('postit', L.id, Z.id, [{ oggetto: 'o1', elemento: 'e2' }])) && await cade('assente', () => D.legami.crea('postit', L.id, Z.id, [{ oggetto: 'o3', elemento: 'zz' }])) && await cade('legame', () => D.legami.crea('postit', L.id, Z.id, [{ oggetto: 'o3' }])) && await cade('app', () => D.legami.crea('coppia', Z.id, L.id, [])), 'regole');
      await D.legami.crea('lavagna', L.id, Z.id, [{ elemento: 'e1' }]);
      await D.zeno.applica(Z.id, [{ t: 'agg', tab: 'elementi', id: 'e2', dati: { eliminato: 'x' } }]); ok((await D.legami.documento(L.id)).find((x) => x.oggetto === 'o2').sospeso, 'sospeso'); await D.zeno.applica(Z.id, [{ t: 'agg', tab: 'elementi', id: 'e2', dati: { eliminato: null } }]); ok(!(await D.legami.documento(L.id)).some((x) => x.sospeso), 'ripreso');
      await D._mutaTab('membri', (m) => { m[L.id + '|' + B] = { documento: L.id, utente: B, ruolo: 'editor', dal: 'x' }; m[Z.id + '|' + C] = { documento: Z.id, utente: C, ruolo: 'lettore', dal: 'x' }; });
      const v = await come(B, () => D.legami.documento(L.id)); ok(v.length === 3 && v.every((x) => x.board.titolo === null) && (await come(B, () => D.legami.tutti())).legami.length === 0, 'senza accesso', v);
      ok(await come(C, () => cade('permesso', () => D.legami.crea('coppia', L.id, Z.id, []))) && (await come(C, () => D.legami.togli([l[0].id]))).tolti.length === 0, 'Lettore');
      await D.zeno.applica(Z.id, [cella('e1', 'chi', [C])]); let a = await D.accessi.avvisi(L.id); const di = (chi) => a.find((x) => x.persona.id === chi); ok(a.length === 2 && di(C).tipo === 'serve' && di(C).ruolo === 'lettore' && di(B).tipo === 'facoltativo' && di(B).ruolo === 'editor', 'avvisi', a);
      await come(B, () => D.accessi.segna(Z.id)); a = await D.accessi.avvisi(''); ok(di(B).tipo === 'serve', 'tentativo', a); await D.accessi.ignora(Z.id, B, 'serve'); a = await D.accessi.avvisi(''); ok(!di(B), 'ignorato', a);
      ok(X === undefined || await cade('assente', () => D.accessi.invita(Z.id, X, 'editor')), 'invita estraneo'); await D.accessi.invita(Z.id, B, 'editor'); ok((await come(B, () => D.legami.tutti())).legami.length === 3, 'invitato');
      ok((await come(C, () => D.accessi.chiedi(L.id))).chiesta && (await D.accessi.richieste('')).length === 1 && (await come(B, () => D.accessi.richieste(''))).length === 0, 'richiesta'); await D.accessi.rispondi(L.id, C, ''); ok(await come(C, () => cade('attesa', () => D.accessi.chiedi(L.id))), 'rifiutata');
      await D.legami.nome(L.id, ' Casa '); ok((await D.legami.tutti()).nomi[0].nome === 'Casa', 'nome'); ok((await D.documenti.avvio(L.id)) === 'retrospettiva/bma' && (await D.documenti.avvio(L.id)) === null, 'avvio');
      await D.documenti.elimina(L.id); ok((await D.legami.tutti()).legami.length === 0, 'cestino'); await D.documenti.distruggi(L.id); ok((await D.legami.documento(Z.id)).length === 0 && !Object.keys(await D._tab('richieste')).some((k) => k.startsWith(L.id)), 'distrutto'); return { n, no };
    }); vero(!e.no.length, e.no.join(' | ')); vero(e.n >= 18, 'controlli eseguiti: ' + e.n); await c.close();
  });

  if (!process.env.SENZA_SERVER) {
    console.log('B. Le due app con il server');
    const ferma = (p, ms) => p.waitForTimeout(ms || 250);
    const entra = async (p, sito, email, nome) => {
      await p.goto(sito + '/'); await p.waitForSelector('.acard'); await p.fill('[name=email]', email);
      const [r] = await Promise.all([p.waitForResponse((x) => x.url() === API + '/rpc' && (x.request().postData() || '').includes('accesso.inviaCodice')), p.getByRole('button', { name: 'Ricevi il codice' }).click()]);
      await p.waitForSelector('[name=c]'); await p.fill('[name=c]', (await r.json()).r.codiceProva); if (nome) { await p.waitForSelector('.modale input'); await p.fill('.modale input', nome); await p.getByRole('button', { name: 'Salva' }).click(); }
      await p.waitForSelector('.guscio, .acard [data-dopo]'); if (await p.locator('.acard [data-dopo]').count()) await p.getByRole('button', { name: 'Più tardi' }).click(); await p.waitForSelector('.guscio .home');
    };
    const apre = async (p, coda, sel) => { await p.evaluate((h) => { location.hash = '#/' + h; }, coda); await p.waitForSelector(sel); await ferma(p, 500); };
    const LAV = '.strumenti', BOA = '.zb .zt';
    const postit = async (p, testi) => { for (const [i, t] of testi.entries()) { await p.mouse.dblclick(330 + i * 210, 320); await p.waitForSelector('textarea.tmod'); await p.keyboard.type(t); await p.keyboard.press('Control+Enter'); await ferma(p, 120); await p.keyboard.press('Escape'); await ferma(p, 80); } };
    const nodo = (p, t) => p.locator('.react-flow__node', { hasText: t }).first(), riga = (p, t) => p.locator('.zt tbody tr[data-el]:not(.sub)', { hasText: t });
    const manda = async (p, collega, board) => { await p.waitForSelector('#zinv [data-ok]:not([disabled])'); if (board) { await p.selectOption('#zinv [name=board]', { label: board }); await p.waitForSelector('#zinv [data-ok]:not([disabled])'); } if (collega) await p.check('#zinv [name=collega]'); await p.click('#zinv [data-ok]'); await p.waitForSelector('#zinv', { state: 'detached' }); };
    const leggi = (p, f, x) => p.evaluate(([c, v]) => (0, eval)('(' + c + ')')(v), [f.toString(), x]);
    const riscrivi = async (p, vecchio, nuovo) => { await nodo(p, vecchio).dblclick(); await p.waitForSelector('textarea.tmod'); await p.keyboard.press('Control+a'); await p.keyboard.type(nuovo); await p.keyboard.press('Control+Enter'); await ferma(p); await p.keyboard.press('Escape'); };
    const rinomina = async (z, vecchio, nuovo) => { await riga(z, vecchio).locator('.ntx').click(); await z.waitForSelector('.zn input, .zn textarea'); await z.keyboard.press('Control+a'); await z.keyboard.type(nuovo); await z.keyboard.press('Enter'); };
    const altro = async (p, voce) => { await p.locator('.barra-ogg [aria-label=Altro]').click(); await p.locator('.pop').getByText(voce).click(); };
    const ea = 'anna-' + seme + '@esempio.it', eb = 'bruno-' + seme + '@esempio.it', ca = await contesto(true), cb = await contesto(true), i = await pagina(ca), z = await pagina(ca), i2 = await pagina(cb);
    await entra(i, IRIS, ea, 'Anna Blu'); await entra(z, ZENO, ea); await entra(i2, IRIS, eb, 'Bruno Verdi'); let L, Z;

    await prova('selettore: tre posizioni, la terza apre la pagina dei documenti collegati', async () => {
      uguali((await i.locator('#selapp [data-pos]').allInnerTexts()).map((t) => t.trim()).join('|'), 'iris|zeno|iris + zeno', 'posizioni'); await i.locator('#selapp [data-pos=insieme]').click(); await i.waitForSelector('.insieme'); await attendi(() => i.locator('.insieme .vuoto', { hasText: 'Ancora nessun documento collegato' }).count(), 'pagina vuota');
    });
    await prova('manda a zeno, copia: board nuova, stato, owner, origine; il post-it porta il segno e resta libero', async () => {
      L = await leggi(i, async () => (await N.D.documenti.crea('iris', 'Retrospettiva di dicembre')).id); await apre(i, 'd/' + L, LAV); await postit(i, ['Una sola cartella', 'Meno notifiche']); await i.keyboard.press('Control+a'); await ferma(i);
      await i.locator('.barra-ogg').getByRole('button', { name: 'Manda a zeno' }).click(); await i.waitForSelector('#zinv [data-ok]:not([disabled])'); uguali(await i.locator('#zinv [name=collega]').isChecked(), false, '"Tieni collegati" in partenza'); await manda(i, false);
      await attendi(async () => (await i.locator('.zs').count()) === 2, 'segni'); uguali(await i.locator('.zst').count(), 0, 'nessuno stato su una copia'); uguali((await leggi(i, (d) => N.D.legami.documento(d), L)).length, 0, 'nessun legame');
      Z = (await leggi(i, () => N.D.documenti.elenca('zeno')))[0].id; await apre(z, 'd/' + Z, BOA); const r = await riga(z, 'Una sola cartella').innerText(); vero(/Da fare/i.test(r) && /Lavagna: Retrospettiva di dicembre/.test(r), 'riga: ' + r); uguali(await z.locator('tr.nuova').count(), 2, 'righe in evidenza');
      await rinomina(z, 'Una sola cartella', 'Cartella unica'); await attendi(() => riga(z, 'Cartella unica').count(), 'nome cambiato in zeno'); await ferma(i, 900); uguali(await nodo(i, 'Una sola cartella').count(), 1, 'la copia non segue');
    });
    await prova('post-it collegato: testo nei due versi, stato dal vivo, owner e scadenza a richiesta', async () => {
      await postit(i, ['', '', 'Riunione breve']); await nodo(i, 'Riunione breve').click(); await ferma(i); await i.locator('.barra-ogg').getByRole('button', { name: 'Manda a zeno' }).click(); await manda(i, true, 'Retrospettiva di dicembre');
      await attendi(async () => /Da fare/.test(await nodo(i, 'Riunione breve').innerText()), 'stato sul post-it'); await attendi(() => riga(z, 'Riunione breve').count(), 'riga arrivata a board aperta'); vero(await riga(z, 'Riunione breve').evaluate((e) => e.classList.contains('nuova')), 'riga nuova in evidenza');
      await rinomina(z, 'Riunione breve', 'Riunione di quindici minuti'); await attendi(() => nodo(i, 'Riunione di quindici minuti').count(), 'da zeno a iris'); await riscrivi(i, 'Riunione di quindici minuti', 'Riunione in piedi'); await attendi(() => riga(z, 'Riunione in piedi').count(), 'da iris a zeno');
      await leggi(z, async () => { const B = N.Z.aperta, st = B.colonne().find((c) => c.tipo === 'stato'), sc = B.colonne().find((c) => c.tipo === 'data'), e = B.elementi().find((x) => x.nome === 'Riunione in piedi'); B.invia([{ t: 'cella', el: e.id, col: st.id, v: st.opzioni.find((o) => o.fatto).id }, { t: 'cella', el: e.id, col: sc.id, v: '2030-01-10' }]); });
      await attendi(async () => /Fatto/.test(await nodo(i, 'Riunione in piedi').innerText()), 'stato aggiornato'); await nodo(i, 'Riunione in piedi').click(); await altro(i, 'Mostra la scadenza'); await attendi(async () => /gen|01\/2030/.test(await nodo(i, 'Riunione in piedi').innerText()), 'scadenza sul post-it');
    });
    await prova('eliminare un post-it collegato: Annulla, Scollega, oppure anche l\'attività; attività eliminata in zeno lascia il segno', async () => {
      await i.keyboard.press('Escape'); await nodo(i, 'Riunione in piedi').click(); await i.keyboard.press('Delete'); await i.waitForSelector('.modale [data-r=scollega]'); await i.locator('.modale .azioni [data-x]').click(); await ferma(i); uguali(await nodo(i, 'Riunione in piedi').count(), 1, 'con Annulla resta');
      await nodo(i, 'Riunione in piedi').click(); await i.keyboard.press('Delete'); await i.locator('.modale [data-r=elimina]').click(); await attendi(async () => !(await nodo(i, 'Riunione in piedi').count()), 'post-it tolto'); await attendi(async () => !(await riga(z, 'Riunione in piedi').count()), 'attività eliminata'); uguali((await leggi(i, (d) => N.D.legami.documento(d), L)).length, 0, 'legame tolto');
      await postit(i, ['', '', 'Turni fissi']); await nodo(i, 'Turni fissi').click(); await ferma(i); await i.locator('.barra-ogg').getByRole('button', { name: 'Manda a zeno' }).click(); await manda(i, true); await attendi(() => riga(z, 'Turni fissi').count(), 'arrivata');
      await leggi(z, () => { const B = N.Z.aperta, e = B.elementi().find((x) => x.nome === 'Turni fissi'); B.invia({ t: 'agg', tab: 'elementi', id: e.id, dati: { eliminato: new Date().toISOString() } }); }); await attendi(async () => /attività eliminata/.test(await nodo(i, 'Turni fissi').innerText()), 'segno'); uguali(await nodo(i, 'Turni fissi').count(), 1, 'il post-it resta');
    });
    await prova('scheda viva: board intera ed elemento, dal vivo; trasformata in post-it diventa una copia', async () => {
      await i.keyboard.press('Escape'); await i.locator('.da-zeno').click(); await i.locator('.zscelta [data-b]').first().click(); await i.locator('.zscelta [data-intera]').click(); await i.waitForSelector('.scheda.intera .zv-p'); uguali((await i.locator('.zv-p').innerText()).trim(), '0%', 'percentuale');
      await leggi(z, () => { const B = N.Z.aperta, st = B.colonne().find((c) => c.tipo === 'stato'), e = B.elementi().find((x) => x.nome === 'Cartella unica'); B.invia({ t: 'cella', el: e.id, col: st.id, v: st.opzioni.find((o) => o.fatto).id }); }); await attendi(async () => (await i.locator('.zv-p').innerText()).trim() === '50%', 'percentuale dal vivo');
      await i.keyboard.press('Escape'); await i.locator('.da-zeno').click(); await i.fill('.modale [name=q]', await leggi(z, (d) => N.Shell.linkDoc('zeno', d, N.Z.aperta.elementi().find((x) => x.nome === 'Cartella unica').id), Z)); await i.waitForSelector('.scheda:not(.intera) .zv-t'); await attendi(async () => /Cartella unica[\s\S]*Fatto/.test(await i.locator('.scheda:not(.intera)').innerText()), 'elemento'); await attendi(async () => (await leggi(i, (d) => N.D.legami.documento(d), L)).filter((g) => g.tipo === 'scheda').length === 2, 'legami delle schede');
      await i.locator('.scheda:not(.intera) .zv-r').click(); await altro(i, 'Trasforma in post-it'); await attendi(async () => (await i.locator('.scheda').count()) === 1 && (await i.locator('.postit', { hasText: 'Cartella unica' }).count()) === 1, 'post-it'); await attendi(async () => (await leggi(i, (d) => N.D.legami.documento(d), L)).filter((g) => g.tipo === 'scheda').length === 1, 'legame tolto', 9000);
      await i.keyboard.press('Escape'); await i.locator('.postit', { hasText: 'Cartella unica' }).click(); await i.keyboard.press('Delete'); await ferma(i);
    });
    await prova('votazione: i primi diventano "Priorità votate" con i voti', async () => {
      await i.keyboard.press('Escape'); await i.getByRole('button', { name: 'Vota', exact: true }).click(); await ferma(i); const avvia = i.getByRole('button', { name: /^(Avvia|Inizia)/ }); await avvia.first().click(); await ferma(i, 400);
      await nodo(i, 'Meno notifiche').click({ position: { x: 30, y: 60 } }); await ferma(i); await nodo(i, 'Turni fissi').click({ position: { x: 30, y: 60 } }); await ferma(i); await i.getByRole('button', { name: /^(Chiudi|Termina|Concludi)/ }).first().click(); await i.waitForSelector('.pzeno'); await i.fill('.pzeno [name=quanti]', '2'); await i.locator('.pzeno .btn.pri:not([disabled])').click();
      await attendi(async () => (await z.locator('section.zg', { hasText: 'Priorità votate' }).locator('tbody tr[data-el]').count()) === 2, 'gruppo delle priorità'); const t = await z.locator('section.zg', { hasText: 'Priorità votate' }).locator('tbody tr[data-el]').first().innerText(); vero(/Meno notifiche|Turni fissi/.test(t) && /\b1\b/.test(t), 'prima riga: ' + t); await attendi(async () => !/attività eliminata/.test(await nodo(i, 'Turni fissi').innerText()), 'l\'attività eliminata è stata sostituita da quella nuova');
    });
    await prova('lavagna di un elemento: nasce da zeno con il template, porta la striscia con lo stato e riporta all\'elemento', async () => {
      await riga(z, 'Cartella unica').locator('[data-c=apri]').click({ force: true }); await z.waitForSelector('.dlav [data-lav=crea]'); await z.click('.dlav [data-lav=crea]'); await z.check('.lpart input[value="matrice/procontro"]', { force: true }); await z.locator('.modale [data-si]').click();
      await z.waitForURL((u) => u.origin === IRIS, { timeout: 15000 }); await z.waitForSelector('.stz'); await attendi(async () => /Collegata a Retrospettiva di dicembre, elemento Cartella unica/.test((await z.locator('.stz').innerText()).replace(/\s+/g, ' ')) && /Fatto/.test(await z.locator('.stz').innerText()), 'striscia'); await attendi(async () => (await z.locator('.react-flow__node').count()) > 2, 'template applicato');
      await z.locator('.stz a').click(); await z.waitForURL((u) => u.origin === ZENO, { timeout: 15000 }); await z.waitForSelector('.dlav [data-lav=apri]'); uguali(await z.locator('.zdet .dnome').inputValue(), 'Cartella unica', 'dettaglio aperto'); uguali((await z.locator('.dlav b').innerText()).trim(), 'Cartella unica', 'nome della lavagna');
    });
    await prova('modelli a coppie: da iris e da zeno i due documenti nascono insieme e si nominano a vicenda', async () => {
      await apre(i, '', '.home'); await i.locator('[data-c=nuovo]').first().click(); await i.locator('.modale').getByText('Retrospettive').first().click().catch(() => {}); await i.locator('.modale').getByText('Retrospettiva', { exact: true }).first().click(); await i.waitForSelector('.gemella input'); uguali(await i.locator('.gemella input').isChecked(), true, 'casella accesa'); uguali((await i.locator('.modale [data-conferma]').innerText()).trim(), 'Crea lavagna e board', 'pulsante');
      await i.locator('.modale input[name=titolo], .modale .campo input').first().fill('Retrospettiva di gennaio'); await i.locator('.modale [data-conferma]').click(); await i.waitForSelector('.stz'); await attendi(async () => /Board gemella: Azioni di gennaio/.test(await i.locator('.stz').innerText()), 'striscia in iris');
      const g = (await leggi(i, () => N.D.documenti.elenca('zeno'))).find((d) => d.titolo === 'Azioni di gennaio'); await apre(z, 'd/' + g.id, '.zlega:not([hidden])'); vero(/Lavagna gemella: Retrospettiva di gennaio/.test(await z.locator('.zlega').innerText()), 'striscia in zeno'); vero(await z.getByText('Le azioni arrivano dalla lavagna').count(), 'testo della board vuota');
      await apre(z, '', '.home'); await z.locator('.home [data-c=nuovo]').click(); await z.fill('.modale [name=titolo]', 'Riunioni e azioni di marzo'); await z.locator('.modale .mo-sch[data-p=riunioni]').click(); uguali((await z.locator('.modale [data-si]').innerText()).trim(), 'Crea board e lavagna', 'pulsante in zeno'); await z.locator('.modale [data-si]').click(); await z.waitForSelector('.zlega:not([hidden])'); vero(/Lavagna gemella: Riunione di marzo/.test(await z.locator('.zlega').innerText()), 'gemella creata da zeno');
    });
    await prova('iris + zeno: gruppi con motivi e avanzamento, documenti soli in fondo, nome del gruppo personale', async () => {
      await leggi(i, () => N.D.documenti.crea('iris', 'Lavagna sola')); await apre(i, 'p/insieme', '.gru'); uguali(await i.locator('.gru').count(), 3, 'gruppi'); const g = i.locator('.gru', { hasText: 'Cartella unica' }); vero(/lavagna collegata a un elemento/.test(await g.innerText()) && /scheda viva/.test(await g.innerText()), 'motivi: ' + await g.innerText()); await attendi(async () => /%/.test(await g.innerText()), 'avanzamento'); vero(/Lavagna sola/.test(await i.locator('.solitari').innerText()), 'documento solo');
      await g.locator('[data-nome]').click(); await i.fill('.modale input', 'Ufficio più leggero'); await i.locator('.modale .btn.pri').click(); await attendi(() => i.locator('.gru h2', { hasText: 'Ufficio più leggero' }).count(), 'nome cambiato');
    });
    await prova('accessi: chi manca vede "Non hai accesso", lo chiede, l\'Admin lo trova in Condividi della board e accetta', async () => {
      await leggi(i, ([d, e]) => N.D.condivisione.invita(d, e, 'editor'), [L, eb]); const inv = await leggi(i2, () => N.D.documenti.elenca('iris')); if (!inv.some((d) => d.id === L)) throw new Error('invito non arrivato');
      await apre(i2, 'd/' + L, '.scheda'); await attendi(async () => /Non hai accesso/.test(await i2.locator('.scheda').innerText()), 'scheda chiusa'); vero(!/Retrospettiva di dicembre/.test(await i2.locator('.scheda').innerText()), 'il titolo non trapela'); await i2.locator('.scheda').getByRole('button', { name: 'Chiedi accesso' }).click(); await attendi(async () => /Richiesta inviata/.test(await i2.locator('.scheda').innerText()), 'richiesta');
      await apre(i, '', '.home'); await apre(i, 'p/insieme', '.insieme'); await i.waitForSelector('[data-ric] .acc-r'); vero(/Bruno Verdi chiede accesso a "Retrospettiva di dicembre"/.test(await i.locator('[data-ric] .acc-r').first().innerText()), 'richiesta nella pagina iris + zeno'); await apre(z, 'd/' + Z, BOA); await attendi(() => z.locator('#top [data-c=condividi].punto').count(), 'segno su Condividi', 9000); await z.locator('#top [data-c=condividi]').click(); await z.locator('#cacc [data-ric=editor]').click(); await attendi(async () => /%/.test(await i2.locator('.scheda').innerText()), 'la scheda si apre a chi è stato accettato', 40000);
    });
    await ca.close(); await cb.close();
  }

  await b.close(); if (errori.length) console.log('Errori in console:\n  ' + Array.from(new Set(errori)).slice(0, 12).join('\n  '));
  console.log('\n' + (n - falliti.length) + ' prove passate su ' + n); process.exit(falliti.length || errori.length ? 1 : 0);
})();
