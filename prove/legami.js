// prove/legami.js - prove dei collegamenti tra iris e zeno. Parte A: l'adattatore locale (stesse regole del server, provate da server/prove/legami.mjs).
// Parte B: le due app insieme, con il server locale acceso (`cd server && npx wrangler dev --port 8787`, .dev.vars con le due origini 8123 e 8124).
// I file di zeno si leggono da ZENO_DIR (di norma ../zeno). Uso: node prove/legami.js  (SOLO='testo' per le sole prove con quel nome; SENZA_SERVER=1 per la sola parte A)
const fs = require('fs'), path = require('path'), { URL } = require('url'); const { chromium } = require('playwright');
const API = 'http://localhost:8787', IRIS = 'http://localhost:8123', ZENO = 'http://localhost:8124', RADICI = { [IRIS]: path.resolve('.'), [ZENO]: path.resolve(process.env.ZENO_DIR || '../zeno') };
const TIPI = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', webmanifest: 'application/manifest+json', json: 'application/json' };
const SOLO = process.env.SOLO ? new RegExp(process.env.SOLO) : null, falliti = [], errori = []; let n = 0, ipN = 0;
const prova = async (nome, fn) => { if (SOLO && !SOLO.test(nome)) return; n++; try { await fn(); console.log('  ok   ' + nome); } catch (e) { falliti.push(nome); console.log('  FAIL ' + nome + '\n       ' + String(e.message).split('\n').slice(0, 3).join(' ')); } };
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
  const pagina = async (ctx) => { const p = await ctx.newPage(); p.on('pageerror', (e) => errori.push('PAGEERR ' + e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|WebSocket connection|ERR_/.test(m.text())) errori.push('CONS ' + m.text()); }); return p; };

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

  /* --- parte B --- */

  await b.close(); if (errori.length) console.log('Errori in console:\n  ' + Array.from(new Set(errori)).slice(0, 12).join('\n  '));
  console.log('\n' + (n - falliti.length) + ' prove passate su ' + n); process.exit(falliti.length || errori.length ? 1 : 0);
})();
