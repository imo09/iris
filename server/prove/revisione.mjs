/* nucleo - prove di revisione della 0.7: regole di accesso e di riservatezza scritte nel piano, nei contratti e nel README, una per una.
   Ogni controllo fallisce se la regola è violata. Avvio, dalla cartella server e con il server locale acceso (.dev.vars con EMAIL_PROVA=1):
     API=http://localhost:8787 node prove/revisione.mjs
   Variabili facoltative: SOLO=1,4 (solo alcune aree), LOG_SERVER=<file con l'uscita di wrangler dev> (controllo dei log),
   TMP_PROVE=<cartella per i database temporanei della migrazione>.
   Le aree: 1 accesso, 2 permessi, 3 inviti, 4 ospite, 5 master (anche con la variabile MASTER vuota), 6 dati in ingresso,
   7 migrazione, 8 crescita e costi. L'area 7 non usa il server; l'area 8 legge il database locale con wrangler e fa partire la pulizia
   regolare del server (in locale la sveglia non suona da sola: la si chiama all'indirizzo /cdn-cgi/local/scheduled).
   L'area 5 usa gli indirizzi fissi dei master di prova: i loro codici di accesso e i loro inviti si contano in uno spazio proprio di
   ogni lancio (la modalità prova lo consente: campo "prova" della chiamata), così la batteria si può rilanciare quante volte si vuole.
   Con il master di prova in .dev.vars l'area 5 prova il master; senza la riga MASTER prova il caso della variabile vuota.
   Il dettaglio della migrazione (a gruppi, con interruzione dopo ogni istruzione e ripresa) è in prove/migrazione.mjs. */
import { randomBytes, createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, cpSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';

const API = process.env.API || 'http://localhost:8787';
const SOLO = (process.env.SOLO || '').split(',').map((x) => x.trim()).filter(Boolean);
let passate = 0, fallite = 0; const elencoFallite = [];
const ok = (cond, nome, extra) => { if (cond) passate++; else { fallite++; elencoFallite.push(nome); console.log('FALLITA: ' + nome + (extra !== undefined ? ' -> ' + JSON.stringify(extra).slice(0, 1800) : '')); } };
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const seme = Date.now().toString(36);
const impronta = (t) => createHash('sha256').update(t).digest('hex');
const chiaveCasuale = () => randomBytes(32).toString('hex');
const mediana = (l) => { const s = l.slice().sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
const ipCasuale = () => '10.' + Math.floor(Math.random() * 250) + '.' + Math.floor(Math.random() * 250) + '.' + (1 + Math.floor(Math.random() * 250));
/* tutto ciò che non deve mai comparire in chiaro nel database o nei log */
const segreti = [];
let conto = 0;

/* dopo una lunga pausa (l'area 7 non usa il server) la connessione tenuta aperta può essere stata chiusa: la chiamata non è partita, e si ripete una volta */
const manda = async (url, opz) => { try { return await fetch(url, opz); } catch (e) { if (!e.cause || !/ECONNRESET|EPIPE|UND_ERR_SOCKET|other side closed/.test(String(e.cause.code) + String(e.cause.message))) throw e; await pausa(200); return fetch(url, opz); } };
function cliente(nome) {
  const c = { token: null, lettura: null, tab: 't' + Math.random().toString(36).slice(2, 8), nome, app: 'iris', origine: 'http://localhost:8123', ip: ipCasuale() }; /* in locale ogni cliente ha un suo indirizzo di rete */
  c.intestazioni = () => Object.assign({ 'content-type': 'application/json', 'CF-Connecting-IP': c.ip }, c.origine ? { Origin: c.origine } : {}, c.token ? { authorization: 'Bearer ' + c.token } : c.lettura ? { authorization: 'Lettura ' + c.lettura } : {});
  /* risposta per intero: stato, testo, intestazioni, tempo */
  c.grezza = async (f, a) => { const t0 = performance.now(), r = await manda(API + '/rpc', { method: 'POST', headers: c.intestazioni(), body: JSON.stringify({ f, a, app: c.app || undefined, tab: c.tab, prova: c.prova || undefined }) }), t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) { /* */ } return { stato: r.status, testo: t, j, ms: performance.now() - t0, intest: r.headers }; };
  c.rpc = async (f, ...a) => { const r = await c.grezza(f, a), j = r.j || { errore: { codice: 'forma', messaggio: r.testo.slice(0, 200) } }; if (j.errore) { const e = new Error(j.errore.messaggio); e.codice = j.errore.codice; e.stato = r.stato; e.attesa = j.errore.attesa; throw e; } return j.r; };
  c.errore = async (f, ...a) => { try { await c.rpc(f, ...a); return {}; } catch (e) { return e; } };
  c.fallisce = async (codice, f, ...a) => { const e = await c.errore(f, ...a); if (e.codice !== codice) console.log('  ' + f + ': atteso ' + codice + ', avuto ' + (e.codice ? e.codice + ' (' + e.message + ')' : 'una risposta')); return e.codice === codice; };
  c.entra = async (email, resta) => { const r = await c.rpc('accesso.inviaCodice', email), x = await c.rpc('accesso.verificaCodice', email, r.codiceProva, r.richiesta, resta); c.token = x.token; c.u = x.profilo; c.email = email; segreti.push(x.token, r.linkProva, r.richiesta); return x; };
  c.ws = (doc, opz) => new Promise((si, no) => {
    const w = new WebSocket(API.replace(/^http/, 'ws') + '/ws/' + doc, c.lettura ? ['np-lettura', c.lettura, c.tab] : ['np', c.token, (opz && opz.tab) || c.tab]); w.binaryType = 'arraybuffer'; w.msg = [];
    w.onmessage = (e) => w.msg.push(typeof e.data === 'string' ? (e.data === 'pong' ? { t: 'pong' } : JSON.parse(e.data)) : new Uint8Array(e.data));
    w.onopen = () => si(w); w.onerror = () => no(new Error('ws')); w.onclose = (e) => { w.chiuso = e.code; };
    w.testi = () => w.msg.filter((m) => !(m instanceof Uint8Array)); w.binari = (tipo) => w.msg.filter((m) => m instanceof Uint8Array && (tipo === undefined || m[0] === tipo));
    w.saluta = async (cid) => { w.send(JSON.stringify(Object.assign({ t: 'ciao', y: true }, cid === undefined ? {} : { cid }))); return aspetta(() => w.testi().some((m) => m.t === 'pronto') || w.chiuso, 3000); };
  });
  return c;
}
const aspetta = async (cond, ms) => { const fine = Date.now() + (ms || 2000); while (Date.now() < fine) { if (cond()) return true; await pausa(25); } return !!cond(); };
const nuovo = async (pref, resta) => { const c = cliente(pref); await c.entra(pref + '-' + seme + '-' + (++conto) + '@esempio.it', resta); return c; };
const conPassword = async (c) => { c.k = chiaveCasuale(); segreti.push(c.k); await c.rpc('accesso.impostaPassword', c.k); return c; };
const conChiave = async (email, k, resta) => { const c = cliente('p'); const x = await c.rpc('accesso.entra', email, k, resta); c.token = x.token; c.u = x.profilo; c.email = email; c.k = k; segreti.push(x.token); return c; };
const mai = async (c, codice, lista) => { const no = []; for (const [f, ...a] of lista) { const e = await c.errore(f, ...a); if (e.codice !== codice) no.push(f + ': ' + (e.codice || 'riuscita')); } return no; };
const ruoloDi = async (c, doc) => { const e = await c.errore('documenti.apri', doc); return e.codice ? e.codice : (await c.rpc('documenti.apri', doc)).ruolo; };
const stessi = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const contiene = (m, parte) => { for (let i = 0; i + parte.length <= m.length; i++) { let u = true; for (let k = 0; k < parte.length; k++) if (m[i + k] !== parte[k]) { u = false; break; } if (u) return true; } return false; };
/* lo stato della lavagna come lo riceve chi si collega ora: l'elenco degli aggiornamenti conservati */
const statoLavagna = async (c, doc) => { const w = await c.ws(doc, { tab: 'l' + Math.random().toString(36).slice(2, 8) }); await w.saluta(900000 + Math.floor(Math.random() * 90000)); const b = w.binari(0); w.close(); return b; };
const inParallelo = async (n, quanti, f) => { const out = []; let i = 0; await Promise.all(Array.from({ length: quanti }, async () => { while (i < n) { const k = i++; out[k] = await f(k); } })); return out; };
const d1 = (cartella, ...arg) => { const out = execFileSync('npx', ['wrangler', 'd1', 'execute', 'nucleo', '--local'].concat(cartella ? ['--persist-to', cartella] : [], ['--json'], arg), { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], env: Object.assign({}, process.env, { WRANGLER_SEND_METRICS: 'false' }) }); return JSON.parse(out.slice(out.indexOf('['))); };
const area = async (n, titolo, f) => {
  if (SOLO.length && !SOLO.includes(String(n))) return; const p0 = passate, f0 = fallite, t0 = Date.now();
  try { await f(); } catch (e) { ok(false, 'area ' + n + ' interrotta da un errore', String(e && e.stack || e)); }
  console.log('area ' + n + ' - ' + titolo + ': ' + (passate - p0) + ' passate, ' + (fallite - f0) + ' fallite (' + Math.round((Date.now() - t0) / 1000) + ' s)');
};
const FUNZIONI = Array.from(readFileSync(new URL('../worker.js', import.meta.url), 'utf8').matchAll(/^ {2}'([a-z]+\.[A-Za-z]+)': /gm), (m) => m[1]);

/* un lasciapassare chiesto ora e mai usato: a fine prova, passati 30 secondi, non deve più valere */
let passaVecchio = null;
if (!SOLO.length || SOLO.includes('1')) { const c = await nuovo('lp0'); passaVecchio = { c, gettone: (await c.rpc('accesso.lasciapassare', 'zeno')).gettone, il: Date.now() }; segreti.push(passaVecchio.gettone); }

/* ------------------------------------------------------------------ 1. accesso ------------------------------------------------------------------ */
await area(1, 'accesso', async () => {
  /* conto inesistente, conto senza password, password sbagliata: la stessa risposta, byte per byte */
  const P = await conPassword(await nuovo('pw')), S = await nuovo('sp'), fantasma = 'fantasma-' + seme + '@esempio.it';
  { const tre = []; for (const em of [P.email, S.email, fantasma]) tre.push(await cliente('x').grezza('accesso.entra', [em, chiaveCasuale(), true]));
    const forma = (r) => r.stato + '|' + r.testo + '|' + Array.from(r.intest.keys()).filter((k) => k !== 'date').sort().join(',') + '|' + r.intest.get('content-length');
    ok(tre.every((r) => r.stato === 401 && r.j.errore.codice === 'credenziali' && forma(r) === forma(tre[0])), 'accesso.entra: stessa risposta (stato, corpo, intestazioni) per conto con password, senza password e inesistente', tre.map(forma)); }
  { const r = await cliente('x').grezza('accesso.entra', [P.email, 'password-in-chiaro', true]), s = await cliente('x').grezza('accesso.entra', [fantasma, 'password-in-chiaro', true]); ok(r.testo === s.testo && r.j.errore.codice === 'credenziali', 'accesso.entra: una chiave di forma non valida non distingue i conti'); }
  { const a = await cliente('x').grezza('accesso.inviaCodice', [P.email]), b = await cliente('x').grezza('accesso.inviaCodice', ['mai-visto-' + seme + '@esempio.it']); const chiavi = (r) => Object.keys(r.j.r || {}).sort().join(',');
    ok(a.stato === 200 && b.stato === 200 && chiavi(a) === chiavi(b), 'accesso.inviaCodice: stessa forma di risposta per conto esistente e inesistente', [chiavi(a), chiavi(b)]); }

  /* tempi: quattro errori per indirizzo (il quinto bloccherebbe), a giro tra le tre specie */
  { const specie = { con: [], senza: [], fantasma: [] }, n = 8;
    for (let i = 0; i < n; i++) { specie.con.push((await conPassword(await nuovo('t-pw'))).email); specie.senza.push((await nuovo('t-sp')).email); specie.fantasma.push('nessuno-' + i + '-' + seme + '@esempio.it'); }
    const tempi = { con: [], senza: [], fantasma: [] };
    for (let giro = 0; giro < 4; giro++) for (let i = 0; i < n; i++) for (const k of Object.keys(specie)) { const r = await cliente('x').grezza('accesso.entra', [specie[k][i], chiaveCasuale(), true]); if (r.j.errore && r.j.errore.codice === 'credenziali') tempi[k].push(r.ms); }
    const m = Object.fromEntries(Object.keys(tempi).map((k) => [k, Math.round(mediana(tempi[k]) * 100) / 100])), scarto = Math.max(m.con, m.senza, m.fantasma) - Math.min(m.con, m.senza, m.fantasma);
    console.log('  tempi mediani di accesso.entra con chiave errata (ms): ' + JSON.stringify(m) + ', campioni ' + tempi.con.length + ' per specie');
    ok(tempi.con.length === 4 * n && tempi.fantasma.length === 4 * n && scarto < Math.max(1.5, 0.2 * m.con), 'accesso.entra: i tempi mediani non distinguono conto con password, senza password e inesistente', m); }

  /* blocco: cinque errori, poi nemmeno la password giusta; uguale per un indirizzo senza conto */
  { const B = await conPassword(await nuovo('blocco')), fb = 'fantasma-b-' + seme + '@esempio.it', serie = async (em, giusta) => { const out = []; for (let i = 0; i < 6; i++) { const e = await cliente('x').errore('accesso.entra', em, i === 5 && giusta ? giusta : chiaveCasuale(), true); out.push(e.codice + (e.attesa ? ':' + Math.round(e.attesa / 60) : '') + '|' + (e.message || '').replace(/\d+ minuti/, 'N minuti')); } return out; };
    const vero = await serie(B.email, B.k), finto = await serie(fb, null);
    ok(vero.slice(0, 4).every((x) => x.indexOf('credenziali|') === 0) && vero[4].indexOf('attesa:15|') === 0 && vero[5].indexOf('attesa:15|') === 0, 'blocco: al quinto errore la password è bloccata 15 minuti, anche per la password giusta', vero);
    ok(stessi(vero, finto), 'blocco: un indirizzo senza conto si comporta allo stesso modo (codici, messaggi, attesa)', [vero, finto]);
    /* durante il blocco il codice via email funziona, e reimpostare la password toglie il blocco */
    const c2 = cliente('b2'); await c2.entra(B.email); const k2 = chiaveCasuale(); segreti.push(k2);
    ok((await c2.rpc('accesso.impostaPassword', k2)).ok === true && (await conChiave(B.email, k2, true)).u.email === B.email && await cliente('x').fallisce('credenziali', 'accesso.entra', B.email, B.k, true), 'blocco: con il codice via email si entra lo stesso, e la password nuova toglie il blocco (quella vecchia non vale più)'); }
  /* errori in parallelo e varianti di scrittura dell'indirizzo: sempre lo stesso contatore */
  { const B = await conPassword(await nuovo('gara')), esiti = await Promise.all(Array.from({ length: 30 }, () => cliente('x').errore('accesso.entra', B.email, chiaveCasuale(), true))), valutati = esiti.filter((e) => e.codice === 'credenziali').length;
    ok(valutati <= 4 && esiti.every((e) => e.codice === 'credenziali' || e.codice === 'attesa') && await cliente('x').fallisce('attesa', 'accesso.entra', B.email, B.k, true), 'blocco: 30 prove contemporanee non superano il limite di errori', valutati);
    const V = await conPassword(await nuovo('varianti')), scritture = [V.email.toUpperCase(), '  ' + V.email + '  ', V.email, V.email.replace('@', '@').replace('esempio', 'ESEMPIO'), '\t' + V.email + '\n'], es = []; for (const em of scritture) es.push((await cliente('x').errore('accesso.entra', em, chiaveCasuale(), true)).codice);
    ok(stessi(es, ['credenziali', 'credenziali', 'credenziali', 'credenziali', 'attesa']), 'blocco: maiuscole e spazi nell\'indirizzo non danno tentativi in più', es); }
  /* il blocco scatta per gli errori, non per gli accessi riusciti: dieci accessi contemporanei con la password giusta non devono bloccarla */
  { const G = await conPassword(await nuovo('giusta')), esiti = await Promise.all(Array.from({ length: 10 }, () => cliente('x').errore('accesso.entra', G.email, G.k, true))), dopo = await cliente('x').errore('accesso.entra', G.email, G.k, true);
    ok(esiti.every((e) => !e.codice) && !dopo.codice, 'blocco: dieci accessi contemporanei con la password giusta riescono tutti e non bloccano la password', { riusciti: esiti.filter((e) => !e.codice).length, bloccati: esiti.filter((e) => e.codice === 'attesa').length, dopo: dopo.codice || 'entra' }); }
  /* gli errori sulla password attuale al cambio contano nello stesso blocco */
  { const Q = await conPassword(await nuovo('cambio')), q = await conChiave(Q.email, Q.k, true), es = []; for (let i = 0; i < 5; i++) es.push((await q.errore('accesso.impostaPassword', chiaveCasuale(), chiaveCasuale())).codice);
    ok(stessi(es, ['credenziali', 'credenziali', 'credenziali', 'credenziali', 'attesa']) && await cliente('x').fallisce('attesa', 'accesso.entra', Q.email, Q.k, true), 'cambio password: cinque errori sulla password attuale bloccano anche l\'accesso', es); }
  { const Q = await conPassword(await nuovo('attuale')), q = await conChiave(Q.email, Q.k, true);
    ok(await q.fallisce('credenziali', 'accesso.impostaPassword', chiaveCasuale()) && await q.fallisce('credenziali', 'accesso.impostaPassword', chiaveCasuale(), null) && await q.fallisce('credenziali', 'accesso.impostaPassword', chiaveCasuale(), ['x']) && await q.fallisce('password', 'accesso.impostaPassword', 'corta', Q.k),
      'cambio password: da una sessione nata con la password serve quella attuale (assente, nulla o di altro tipo non passa)'); }

  /* cambio password e chiusure: le altre sessioni finiscono davvero, anche le connessioni aperte e i lasciapassare già chiesti */
  { const U = await conPassword(await nuovo('chiudi')), d = await U.rpc('documenti.crea', 'iris', 'Sessioni'), s2 = await conChiave(U.email, U.k, true), s3 = await conChiave(U.email, U.k, false), s4 = await conChiave(U.email, U.k, true);
    const w2 = await s2.ws(d.id), w3 = await s3.ws(d.id), wU = await U.ws(d.id); await w2.saluta(1); await w3.saluta(2); await wU.saluta(3);
    const g2 = (await s2.rpc('accesso.lasciapassare', 'zeno')).gettone; segreti.push(g2);
    const elenco = await U.rpc('accesso.sessioni'); ok(elenco.length === 4 && elenco.filter((x) => x.questa).length === 1 && elenco.some((x) => x.persistente === false) && !JSON.stringify(elenco).includes(s2.token) && !JSON.stringify(elenco).includes(impronta(s2.token)), 'dispositivi: quattro sessioni, una "questa", mai il gettone né la sua impronta', elenco);
    /* chiusura da lontano di una sola sessione */
    const id4 = (await s4.rpc('accesso.sessioni')).find((x) => x.questa).id; ok((await U.rpc('accesso.chiudiSessione', id4)).ok === true && await s4.fallisce('accesso', 'documenti.elenca', 'iris') && (await s2.rpc('accesso.utente')).id === U.u.id, 'chiudiSessione chiude quella sessione e solo quella');
    { const Altro = await nuovo('altro'), idU = (await U.rpc('accesso.sessioni')).find((x) => x.questa).id; await Altro.rpc('accesso.chiudiSessione', idU); ok((await U.rpc('accesso.utente')).id === U.u.id, 'chiudiSessione non chiude la sessione di un\'altra persona'); }
    const k2 = chiaveCasuale(); segreti.push(k2); await U.rpc('accesso.impostaPassword', k2, U.k);
    ok(await s2.fallisce('accesso', 'documenti.elenca', 'iris') && await s3.fallisce('accesso', 'documenti.elenca', 'iris') && (await U.rpc('accesso.utente')).id === U.u.id, 'cambio password: le altre sessioni non valgono più, questa sì');
    ok(await aspetta(() => w2.chiuso === 4401 && w3.chiuso === 4401, 3000) && !wU.chiuso, 'cambio password: le connessioni in tempo reale delle altre sessioni cadono con 4401, la propria resta', [w2.chiuso, w3.chiuso, wU.chiuso]);
    { const z = cliente('z'); z.app = 'zeno'; ok(await z.fallisce('accesso', 'accesso.usaLasciapassare', g2), 'cambio password: il lasciapassare chiesto da una sessione chiusa non vale più'); }
    ok(await cliente('x').fallisce('credenziali', 'accesso.entra', U.email, U.k, true) && (await conChiave(U.email, k2, true)).u.id === U.u.id, 'cambio password: la vecchia non entra più, la nuova sì');
    /* esci, esciAltri, esciOvunque */
    const a = await conChiave(U.email, k2, true), b = await conChiave(U.email, k2, true), wb = await b.ws(d.id); await wb.saluta(5);
    const r = await a.rpc('accesso.esciAltri'); ok(r.chiuse >= 2 && await U.fallisce('accesso', 'accesso.sessioni') && await b.fallisce('accesso', 'accesso.sessioni') && await aspetta(() => wb.chiuso === 4401 && wU.chiuso === 4401, 3000) && (await a.rpc('accesso.sessioni')).length === 1, 'esciAltri: restano fuori tutte le altre, con le loro connessioni', r);
    const c = await conChiave(U.email, k2, true); await a.rpc('accesso.esci'); ok((await a.rpc('accesso.utente')) === null && (await c.rpc('accesso.utente')).id === U.u.id, 'esci chiude solo la sessione che lo chiede');
    await c.rpc('accesso.esciOvunque'); ok((await c.rpc('accesso.utente')) === null, 'esciOvunque chiude anche la sessione che lo chiede'); }

  /* una sessione con connessioni aperte su molti documenti: chiusa la sessione devono cadere tutte, non solo le prime */
  { const U = await conPassword(await nuovo('tante')), altra = await conChiave(U.email, U.k, true), docs = await inParallelo(46, 6, () => U.rpc('documenti.crea', 'iris', 'Tante')), aperte = [];
    for (const d of docs) { const w = await altra.ws(d.id, { tab: 'x' + aperte.length }); w.doc = d.id; aperte.push(w); } await Promise.all(aperte.map((w, i) => w.saluta(100 + i))); await pausa(300);
    const k2 = chiaveCasuale(); segreti.push(k2); await U.rpc('accesso.impostaPassword', k2, U.k); await aspetta(() => aperte.every((w) => w.chiuso), 4000);
    const rimaste = aperte.filter((w) => !w.chiuso); let ancoraLegge = false, ancoraScrive = false;
    if (rimaste.length) { const w = rimaste[0], n0 = w.binari(0).length, wu = await U.ws(w.doc); await wu.saluta(7); wu.send(new Uint8Array([0, 6, 6, 6, 6])); await pausa(400); ancoraLegge = w.binari(0).length > n0; w.send(new Uint8Array([0, 6, 6, 6, 9])); await pausa(400); ancoraScrive = wu.binari(0).some((b) => b[4] === 9); wu.close(); }
    ok((await altra.rpc('accesso.utente')) === null, 'molti documenti aperti: la sessione chiusa non vale più nelle chiamate');
    ok(rimaste.length === 0, 'cambio password: cadono le connessioni in tempo reale della sessione chiusa su tutti i documenti aperti (46), non solo su una parte', { documenti: aperte.length, connessioniRimasteAperte: rimaste.length, riceveAncoraGliAggiornamenti: ancoraLegge, scriveAncora: ancoraScrive });
    aperte.forEach((w) => { try { w.close(); } catch (e) { /* */ } }); }
  /* scadenze: sessione breve (in prova di pochi istanti), connessione aperta, lasciapassare che eredita la scadenza */
  { const U = await conPassword(await nuovo('breve')), d = await U.rpc('documenti.crea', 'iris', 'Breve'), s = await conChiave(U.email, U.k, { provaMs: 2500 }), w = await s.ws(d.id); await w.saluta(1);
    const g = (await s.rpc('accesso.lasciapassare', 'zeno')).gettone, z = cliente('z'); z.app = 'zeno'; const x = await z.rpc('accesso.usaLasciapassare', g); z.token = x.token; segreti.push(g, x.token);
    const el = await z.rpc('accesso.sessioni'); ok(el.filter((y) => !y.persistente).length === 2 && el.find((y) => y.questa).app === 'zeno', 'lasciapassare da una sessione breve: la sessione nuova è breve e porta l\'app di arrivo', el);
    for (let i = 0; i < 5; i++) { await s.rpc('accesso.utente'); await pausa(200); }
    await pausa(1900);
    ok(await s.fallisce('accesso', 'documenti.elenca', 'iris') && await z.fallisce('accesso', 'documenti.elenca', 'zeno'), 'sessione breve: alla scadenza non vale più (l\'uso non la rinnova), e nemmeno quella nata dal suo lasciapassare');
    ok(await aspetta(() => w.chiuso === 4401, 4000), 'sessione breve: alla scadenza cade anche la connessione in tempo reale', w.chiuso);
    const p = await conChiave(U.email, U.k, true), n = await conChiave(U.email, U.k, false), e2 = await U.rpc('accesso.sessioni');
    ok(e2.find((y) => y.id === (e2.find((q) => q.questa) || {}).id).persistente === true && (await p.rpc('accesso.sessioni')).find((y) => y.questa).persistente === true && (await n.rpc('accesso.sessioni')).find((y) => y.questa).persistente === false && !e2.some((y) => Date.parse(y.creata) < Date.now() - 600000), '"Resta collegato": acceso dà una sessione persistente, spento una breve; le scadute non sono in elenco'); }

  /* lasciapassare: monouso anche con usi contemporanei, legato all'app, alla sessione di partenza, mai un gettone di sessione */
  { const U = await nuovo('passa'), usa = (g, app, origine) => { const z = cliente('z'); z.app = app; if (origine !== undefined) z.origine = origine; return z.errore('accesso.usaLasciapassare', g).then((e) => e.codice || 'riuscito'); };
    const g1 = (await U.rpc('accesso.lasciapassare', 'zeno')).gettone; segreti.push(g1);
    const esiti = await Promise.all(Array.from({ length: 25 }, () => { const z = cliente('z'); z.app = 'zeno'; return z.errore('accesso.usaLasciapassare', g1); }));
    ok(esiti.filter((e) => !e.codice).length === 1 && esiti.filter((e) => e.codice === 'accesso').length === 24, 'lasciapassare: 25 usi contemporanei, una sola sessione', esiti.map((e) => e.codice || 'riuscito'));
    ok(await usa(g1, 'zeno') === 'accesso', 'lasciapassare: usato una volta non vale più');
    const g2 = (await U.rpc('accesso.lasciapassare', 'zeno')).gettone; ok(await usa(g2, 'iris') === 'accesso' && await usa(g2, 'zeno') === 'accesso', 'lasciapassare: chiesto per zeno non vale in iris, e presentato una volta è consumato');
    const g3 = (await U.rpc('accesso.lasciapassare', 'zeno')).gettone; ok(await usa(g3, undefined) === 'accesso', 'lasciapassare: senza dichiarare l\'app non vale');
    const g4 = (await U.rpc('accesso.lasciapassare', 'zeno')).gettone; ok(await usa(g4, 'zeno', 'https://iris.nautargo.com') === 'accesso', 'lasciapassare: per zeno non vale se arriva dal sito di iris');
    const g5 = (await U.rpc('accesso.lasciapassare', 'iris')).gettone; { const z = cliente('z'); z.token = g5; ok((await z.rpc('accesso.utente')) === null, 'lasciapassare: non è un gettone di sessione'); z.token = null; z.lettura = g5; ok(await z.fallisce('link', 'documenti.apri', 'x'), 'lasciapassare: non è un codice di lettura'); }
    ok(await U.fallisce('app', 'accesso.lasciapassare', 'altra') && await U.fallisce('app', 'accesso.lasciapassare', ['zeno']) && await U.fallisce('app', 'accesso.lasciapassare', '__proto__') && await cliente('x').fallisce('accesso', 'accesso.lasciapassare', 'zeno'), 'lasciapassare: solo per iris o zeno, solo da collegati');
    const U2 = cliente('u2'); await U2.entra(U.email); const g6 = (await U2.rpc('accesso.lasciapassare', 'zeno')).gettone; await U2.rpc('accesso.esci'); ok(await usa(g6, 'zeno') === 'accesso', 'lasciapassare: chiusa la sessione di partenza non vale più');
    segreti.push(g2, g3, g4, g5, g6); }

  /* freni sulle funzioni senza accesso: dallo stesso indirizzo di rete, oltre il limite al minuto, deve arrivare "attesa".
     Le chiamate sono più del doppio del limite: il freno conta a minuti interi, e una serie a cavallo di due minuti si dividerebbe */
  { const frenata = async (f, arg, quante, opz) => { const c = cliente('f'); Object.assign(c, opz || {}); const es = await inParallelo(quante, 25, async (i) => (await c.errore(f, ...arg(i))).codice || 'ok'); return es.filter((x) => x === 'attesa').length; };
    const tok = 'x'.repeat(40);
    const casi = [['accesso.inviaCodice', (i) => ['freno-' + i + '-' + seme + '-' + Math.random().toString(36).slice(2, 7) + '@esempio.it'], 12], ['accesso.verificaCodice', () => ['f-' + seme + '@esempio.it', '000000', 'r'], 42], ['accesso.verificaLink', () => [tok], 42], ['accesso.entra', (i) => ['fr-' + i + '-' + seme + '@esempio.it', chiaveCasuale(), true], 22], ['accesso.usaLasciapassare', () => [tok], 42], ['invito.leggi', () => [tok], 42], ['invito.codice', () => [tok], 42], ['invito.entra', () => [tok, '000000', 'r'], 42]];
    const senza = []; for (const [f, arg, quante] of casi) { if (!(await frenata(f, arg, quante))) senza.push(f); }
    ok(senza.length === 0, 'freno al minuto presente su ogni funzione di accesso e di invito senza sessione', senza);
    ok(await frenata('documenti.apri', () => ['x'], 1300, { lettura: 'y'.repeat(40) }) > 0, 'freno al minuto sulle chiamate dell\'ospite (600 per rete)');
    /* chiamate che non passano da nessun freno: gettone inventato, oppure nessuna credenziale */
    const libere = []; for (const [f, arg, opz] of [['accesso.esci', () => [], { token: 'inventato-' + 'z'.repeat(40) }], ['documenti.elenca', () => ['iris'], { token: 'inventato-' + 'z'.repeat(40) }], ['condivisione.revocaLink', () => [tok], {}]]) { if (!(await frenata(f, arg, 700, opz))) libere.push(f); }
    ok(libere.length === 0, 'freno al minuto anche sulle chiamate con un gettone inventato o senza credenziali (ognuna legge il database)', libere); }
});

/* ------------------------------------------------------------------ 2. permessi ------------------------------------------------------------------ */
await area(2, 'permessi', async () => {
  const T = await nuovo('tit'), Ad = await nuovo('adm'), Ad2 = await nuovo('adm2'), Ed = await nuovo('edi'), Ed2 = await nuovo('edi2'), Le = await nuovo('let'), Es = await nuovo('est');
  const d = await T.rpc('documenti.crea', 'zeno', 'Permessi');
  for (const [c, r] of [[Ad, 'admin'], [Ad2, 'admin'], [Ed, 'editor'], [Ed2, 'editor'], [Le, 'lettore']]) await T.rpc('condivisione.invita', d.id, c.email, r);
  const ruoli = async () => { const m = (await T.rpc('condivisione.membri', d.id)).filter((x) => !x.inAttesa); return [T, Ad, Ad2, Ed, Ed2, Le].map((c) => { const x = m.find((y) => y.utente === c.u.id); return x ? x.ruolo + (x.titolare ? '*' : '') : 'fuori'; }).join(',') + (m.length === 6 ? '' : ',altri'); }, inizio = 'admin*,admin,admin,editor,editor,lettore';
  ok(await ruoli() === inizio, 'documento di prova: un titolare, due Admin, due Editor, un Lettore', await ruoli());
  const sconosciuto = 'ignoto-' + seme + '@esempio.it', linkT = await T.rpc('condivisione.creaLink', d.id, 'editor', 0), invT = (await T.rpc('condivisione.invita', d.id, 'attesa-t-' + seme + '@esempio.it', 'admin'), (await T.rpc('condivisione.membri', d.id)).find((m) => m.inAttesa));
  /* Editor */
  { const no = await mai(Ed, 'permesso', [['condivisione.cambiaRuolo', d.id, Le.u.id, 'editor'], ['condivisione.cambiaRuolo', d.id, Ed.u.id, 'admin'], ['condivisione.cambiaRuolo', d.id, Ed2.u.id, 'lettore'], ['condivisione.rimuovi', d.id, Le.u.id, null], ['condivisione.rimuovi', d.id, Le.u.id], ['condivisione.rimuovi', d.id, Le.u.id, 0], ['condivisione.rimuovi', d.id, Le.u.id, ''], ['condivisione.rimuovi', d.id, null, invT.invito], ['condivisione.rinvia', d.id, invT.invito],
      ['condivisione.creaLink', d.id, 'lettore', 0], ['condivisione.links', d.id], ['condivisione.revocaLink', linkT.codice], ['condivisione.lettura', d.id, false], ['condivisione.linkLettura', d.id, 0], ['condivisione.registro', d.id], ['condivisione.cedi', d.id, Ed.u.id], ['documenti.elimina', d.id], ['documenti.ripristina', d.id], ['documenti.distruggi', d.id], ['zeno.importa', d.id, {}]]);
    ok(no.length === 0 && await Ed.fallisce('ruolo', 'condivisione.invita', d.id, sconosciuto, 'admin') && await Ed.fallisce('esiste', 'condivisione.invita', d.id, Le.email, 'editor') && await Ed.fallisce('esiste', 'condivisione.invita', d.id, invT.email, 'lettore') && await ruoli() === inizio, 'Editor: non cambia ruoli (nemmeno invitando), non toglie, non crea né vede link, non tocca lettura, registro, cestino, inviti altrui', no);
    /* una persona tolta con "invito" vero ma inesistente non deve sparire */
    await Ed.rpc('condivisione.rimuovi', d.id, Le.u.id, 'non-esiste'); await Ed.rpc('condivisione.rimuovi', d.id, Le.u.id, { a: 1 }); ok(await ruoli() === inizio, 'Editor: rimuovi con un invito inventato non toglie la persona'); }
  /* Lettore */
  { const no = await mai(Le, 'permesso', [['condivisione.invita', d.id, sconosciuto, 'lettore'], ['condivisione.rinvia', d.id, invT.invito], ['condivisione.rimuovi', d.id, null, invT.invito], ['documenti.rinomina', d.id, 'x'], ['documenti.descrivi', d.id, 'x'], ['documenti.tocca', d.id], ['file.carica', d.id, 'data:text/plain;base64,QUJD', 'a.txt', 'text/plain'], ['zeno.importa', d.id, {}], ['condivisione.cambiaRuolo', d.id, Le.u.id, 'editor']]);
    const es = await Le.rpc('zeno.applica', d.id, [{ t: 'crea', tab: 'gruppi', dati: { id: 'gx', nome: 'G' } }, { t: 'cella', el: 'e1', col: 'c1', v: 'x' }]);
    ok(no.length === 0 && es.rifiutate.length === 2 && Object.keys((await T.rpc('zeno.carica', d.id)).gruppi).length === 0, 'Lettore: non invita, non rinomina, non carica file, non modifica la board', [no, es]); }
  /* Admin */
  { const no = await mai(Ad, 'permesso', [['condivisione.cambiaRuolo', d.id, Ad2.u.id, 'editor'], ['condivisione.cambiaRuolo', d.id, Ad2.u.id, 'lettore'], ['condivisione.rimuovi', d.id, Ad2.u.id, null], ['condivisione.cambiaRuolo', d.id, T.u.id, 'editor'], ['condivisione.rimuovi', d.id, T.u.id, null], ['condivisione.cambiaRuolo', d.id, Ad.u.id, 'lettore'], ['condivisione.rimuovi', d.id, Ad.u.id, null], ['condivisione.cedi', d.id, Ad.u.id], ['condivisione.cedi', d.id, Ed.u.id], ['documenti.distruggi', d.id]]);
    ok(no.length === 0 && await Ad.fallisce('esiste', 'condivisione.invita', d.id, Ad2.email, 'lettore') && await Ad.fallisce('esiste', 'condivisione.invita', d.id, Ad2.email, 'editor') && await Ad.fallisce('esiste', 'condivisione.invita', d.id, T.email, 'lettore') && await ruoli() === inizio, 'Admin: non declassa né toglie un Admin (nemmeno sé stesso o con un invito), non tocca il titolare, non cede, non elimina per sempre', no);
    ok(await Ad.fallisce('ruolo', 'condivisione.creaLink', d.id, 'admin', 0) && await T.fallisce('ruolo', 'condivisione.creaLink', d.id, 'admin', 0) && await T.fallisce('ruolo', 'condivisione.creaLink', d.id, 'ospite', 0) && await T.fallisce('ruolo', 'condivisione.creaLink', d.id, ['editor'], 0) && !(await T.rpc('condivisione.links', d.id)).some((l) => l.ruolo === 'admin'), 'nessun link con ruolo admin, per nessuno'); }
  /* titolare */
  { const no = await mai(T, 'permesso', [['condivisione.esci', d.id], ['condivisione.cedi', d.id, Le.u.id], ['condivisione.cedi', d.id, Es.u.id], ['condivisione.cedi', d.id, 'nessuno'], ['condivisione.cedi', d.id, invT.invito], ['condivisione.cedi', d.id, null], ['condivisione.cedi', d.id, [Ed.u.id, Ad.u.id]], ['condivisione.cambiaRuolo', d.id, T.u.id, 'editor'], ['condivisione.rimuovi', d.id, T.u.id, null]]);
    ok(no.length === 0 && await T.fallisce('esiste', 'condivisione.cedi', d.id, T.u.id) && await ruoli() === inizio && (await T.rpc('documenti.apri', d.id)).titolare === true, 'titolare: non esce, il suo ruolo non si cambia, cede solo a un Admin o a un Editor del documento', no);
    await T.rpc('condivisione.cedi', d.id, Ed.u.id); const m = await T.rpc('condivisione.membri', d.id);
    ok(m[0].utente === Ed.u.id && m[0].titolare === true && m.find((x) => x.utente === T.u.id).ruolo === 'admin' && (await T.rpc('documenti.apri', d.id)).titolare === false && await T.fallisce('permesso', 'condivisione.cedi', d.id, T.u.id) && await T.fallisce('permesso', 'condivisione.cambiaRuolo', d.id, Ad.u.id, 'editor'), 'cessione a un Editor: diventa titolare, chi cede resta Admin e perde i poteri del titolare');
    await Ed.rpc('condivisione.cedi', d.id, T.u.id); await T.rpc('condivisione.cambiaRuolo', d.id, Ed.u.id, 'editor'); ok(await ruoli() === inizio, 'cessione di ritorno: tutto come prima', await ruoli()); }
  /* estraneo: nessuna funzione del documento */
  { const no = await mai(Es, 'permesso', [['documenti.apri', d.id], ['zeno.carica', d.id], ['zeno.avanzamento', d.id], ['zeno.applica', d.id, []], ['condivisione.membri', d.id], ['condivisione.invita', d.id, sconosciuto, 'lettore'], ['condivisione.registro', d.id], ['condivisione.links', d.id], ['condivisione.esci', d.id], ['condivisione.lettura', d.id, false], ['documenti.elimina', d.id], ['zeno.salvaVista', { id: 'v1', board: d.id }], ['iris.versioni', d.id], ['iris.commenti', d.id]]);
    ok(no.length === 0 && !(await Es.rpc('documenti.elenca', 'zeno')).some((x) => x.id === d.id), 'estraneo: nessuna funzione del documento gli risponde', no); }
  /* inviti dell'Editor: vede e tocca solo i suoi */
  { const mioE = 'attesa-e-' + seme + '@esempio.it'; ok((await Ed.rpc('condivisione.invita', d.id, mioE, 'editor')).diretto === false, 'Editor: invita come Editor');
    const vEd = await Ed.rpc('condivisione.membri', d.id), vEd2 = await Ed2.rpc('condivisione.membri', d.id), suo = vEd.find((x) => x.inAttesa);
    ok(vEd.filter((x) => x.inAttesa).length === 1 && suo.email === mioE && suo.mio === true && vEd2.filter((x) => x.inAttesa).length === 0 && vEd.filter((x) => !x.inAttesa && x.email).length === 1 && !JSON.stringify(vEd2).includes(mioE) && !JSON.stringify(vEd).includes(invT.email), 'Editor: vede solo la propria email e i soli inviti mandati da lui', [vEd, vEd2]);
    ok(await Ed2.fallisce('permesso', 'condivisione.rimuovi', d.id, null, suo.invito) && await Ed2.fallisce('permesso', 'condivisione.rinvia', d.id, suo.invito) && await Ed2.fallisce('esiste', 'condivisione.invita', d.id, mioE, 'lettore') && (await T.rpc('condivisione.membri', d.id)).find((x) => x.invito === suo.invito).ruolo === 'editor', 'Editor: non ritira, non rinvia e non cambia l\'invito di un altro Editor');
    await T.rpc('condivisione.cambiaRuolo', d.id, Ed.u.id, 'lettore'); ok(!(await T.rpc('condivisione.membri', d.id)).some((x) => x.invito === suo.invito), 'Editor declassato a Lettore: i suoi inviti in attesa cadono'); await T.rpc('condivisione.cambiaRuolo', d.id, Ed.u.id, 'editor'); }
  /* Admin declassato: i link che ha creato e i suoi inviti come Admin cadono */
  { const l = await Ad2.rpc('condivisione.creaLink', d.id, 'editor', 0); await Ad2.rpc('condivisione.invita', d.id, 'attesa-a-' + seme + '@esempio.it', 'admin'); await T.rpc('condivisione.cambiaRuolo', d.id, Ad2.u.id, 'editor');
    ok(await Es.fallisce('link', 'condivisione.usaLink', l.codice) && !(await T.rpc('condivisione.membri', d.id)).some((x) => x.inAttesa && x.email === 'attesa-a-' + seme + '@esempio.it') && await ruoloDi(Es, d.id) === 'permesso', 'Admin declassato: cadono i link creati da lui e i suoi inviti come Admin');
    await T.rpc('condivisione.cambiaRuolo', d.id, Ad2.u.id, 'admin'); }

  /* identificativi di altri documenti: sempre ricontrollati */
  { const dz = await Es.rpc('documenti.crea', 'zeno', 'Di un altro'), di = await T.rpc('documenti.crea', 'iris', 'Lavagna T'), diE = await Es.rpc('documenti.crea', 'iris', 'Lavagna E');
    const f = await T.rpc('file.carica', d.id, 'data:text/plain;base64,U0VHUkVUTw==', 'segreto.txt', 'text/plain'); await T.rpc('iris.salvaVersione', di.id, { segreto: 1 }, 'v', false); const vid = (await T.rpc('iris.versioni', di.id))[0].id, com = await T.rpc('iris.commenta', di.id, null, 'commento riservato');
    ok(await Es.fallisce('permesso', 'file.url', f.id) && await Es.fallisce('permesso', 'file.elimina', f.id) && (await T.rpc('file.url', f.id)).includes('U0VHUkVUTw=='), 'file di un altro documento: né lettura né eliminazione');
    ok(await Es.fallisce('assente', 'condivisione.rinvia', dz.id, invT.invito) && (await Es.rpc('condivisione.rimuovi', dz.id, null, invT.invito), (await T.rpc('condivisione.membri', d.id)).some((x) => x.invito === invT.invito)) && await Es.fallisce('permesso', 'condivisione.revocaLink', linkT.codice) && (await T.rpc('condivisione.links', d.id)).some((x) => x.codice === linkT.codice), 'inviti e link di un altro documento: non si rinviano, non si ritirano, non si revocano');
    ok((await Es.rpc('iris.leggiVersione', diE.id, vid)) === null && await Es.fallisce('permesso', 'iris.leggiVersione', di.id, vid) && (await Es.rpc('iris.aggiornaCommento', diE.id, com.id, { eliminato: true }), (await T.rpc('iris.commenti', di.id)).length === 1) && await Es.fallisce('permesso', 'zeno.salvaVista', { id: 'v1', board: d.id }), 'versioni, commenti e viste di un altro documento: non raggiungibili passando da un documento proprio'); }

  /* cestino: si legge ma non si modifica, nemmeno sulla connessione in tempo reale */
  { const dz = await T.rpc('documenti.crea', 'zeno', 'Nel cestino'); await T.rpc('condivisione.invita', dz.id, Ed.email, 'editor'); await T.rpc('zeno.applica', dz.id, [{ t: 'crea', tab: 'gruppi', dati: { id: 'g1', nome: 'G' } }]);
    const f = await T.rpc('file.carica', dz.id, 'data:text/plain;base64,QUJD', 'a.txt', 'text/plain'); await T.rpc('documenti.elimina', dz.id);
    const no = await mai(Ed, 'cestino', [['documenti.rinomina', dz.id, 'x'], ['documenti.descrivi', dz.id, 'x'], ['zeno.applica', dz.id, [{ t: 'crea', tab: 'gruppi', dati: { id: 'g2', nome: 'G2' } }]], ['file.carica', dz.id, 'data:text/plain;base64,QUJD', 'b.txt', 'text/plain'], ['file.elimina', f.id], ['condivisione.invita', dz.id, sconosciuto, 'lettore']]);
    const noT = await mai(T, 'cestino', [['zeno.importa', dz.id, {}], ['condivisione.creaLink', dz.id, 'lettore', 0], ['condivisione.linkLettura', dz.id, 0], ['condivisione.invita', dz.id, sconosciuto, 'lettore']]);
    ok(no.length === 0 && noT.length === 0 && Object.keys((await Ed.rpc('zeno.carica', dz.id)).gruppi).join() === 'g1', 'cestino: board, titolo, file e condivisione non si modificano (zeno)', [no, noT]);
    const di = await T.rpc('documenti.crea', 'iris', 'Lavagna nel cestino'); await T.rpc('condivisione.invita', di.id, Ed.email, 'editor'); const w = await Ed.ws(di.id); await w.saluta(21); w.send(new Uint8Array([0, 7, 7, 7, 1])); await pausa(150);
    await T.rpc('documenti.elimina', di.id); await pausa(150);
    const noI = await mai(Ed, 'cestino', [['iris.commenta', di.id, null, 'x'], ['iris.salvaVersione', di.id, { a: 1 }, 'n', false]]);
    w.send(new Uint8Array([0, 7, 7, 7, 2])); await pausa(200); const w2 = await Ed.ws(di.id, { tab: 'altra' }); await w2.saluta(22); w2.send(new Uint8Array([0, 7, 7, 7, 3])); await pausa(200);
    const stato = await statoLavagna(T, di.id), scritti = [2, 3].filter((n) => stato.some((b) => b.length === 5 && b[4] === n && b[1] === 7));
    ok(noI.length === 0 && stato.some((b) => b[4] === 1), 'cestino: commenti e versioni della lavagna non si modificano, il contenuto di prima resta', noI);
    ok(scritti.length === 0, 'cestino: gli aggiornamenti della lavagna in tempo reale sono rifiutati (connessione già aperta e connessione nuova)', { scrittiNelCestino: scritti.map((n) => n === 2 ? 'connessione già aperta' : 'connessione nuova') }); w.close(); w2.close(); }

  /* il ruolo cambiato vale sulla connessione già aperta */
  { const di = await T.rpc('documenti.crea', 'iris', 'Ruoli dal vivo'); await T.rpc('condivisione.invita', di.id, Ed.email, 'editor'); await T.rpc('condivisione.invita', di.id, Le.email, 'lettore');
    const w = await Ed.ws(di.id); await w.saluta(31); const wl = await Le.ws(di.id); await wl.saluta(32); w.send(new Uint8Array([0, 5, 5, 5, 1])); wl.send(new Uint8Array([0, 5, 5, 5, 9])); await pausa(200);
    await T.rpc('condivisione.cambiaRuolo', di.id, Ed.u.id, 'lettore'); w.send(new Uint8Array([0, 5, 5, 5, 2])); w.send(new Uint8Array([2, 0, 0, 0, 1, 5, 5, 5, 8])); await pausa(250);
    await T.rpc('condivisione.cambiaRuolo', di.id, Le.u.id, 'editor'); wl.send(new Uint8Array([0, 5, 5, 5, 3])); await pausa(250);
    const stato = (await statoLavagna(T, di.id)).filter((b) => b[1] === 5).map((b) => b[4]).sort().join();
    ok(stato === '1,3' && w.testi().filter((m) => m.t === 'rifiuto').length === 2 && wl.testi().filter((m) => m.t === 'rifiuto').length === 1, 'tempo reale: declassato a Lettore non scrive più sulla connessione aperta, promosso a Editor sì, senza ricollegarsi', stato);
    await T.rpc('condivisione.rimuovi', di.id, Ed.u.id, null); ok(await aspetta(() => w.chiuso === 4403, 3000), 'tempo reale: tolto dal documento, la connessione aperta cade con 4403', w.chiuso);
    await Le.rpc('condivisione.esci', di.id); ok(await aspetta(() => wl.chiuso === 4403, 3000) && await ruoloDi(Le, di.id) === 'permesso', 'tempo reale: chi esce dal documento perde la connessione');
    const wT = await T.ws(di.id); await wT.saluta(33); const r = await new Promise((si) => { const q = http.request(API + '/ws/' + di.id, { headers: { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': randomBytes(16).toString('base64'), 'Sec-WebSocket-Protocol': 'np, ' + Es.token + ', t1' } }); q.on('response', (x) => { si(x.statusCode); x.resume(); }); q.on('upgrade', (x, s) => { si(101); s.destroy(); }); q.on('error', () => si(0)); q.end(); });
    ok(r === 403, 'tempo reale: un estraneo non apre la connessione', r); wT.close(); }
  /* zeno: il Lettore commenta ma non tocca i commenti altrui */
  { await T.rpc('zeno.applica', d.id, [{ t: 'crea', tab: 'commenti', dati: { id: 'kT', testo: 'del titolare' } }]); const es = await Le.rpc('zeno.applica', d.id, [{ t: 'crea', tab: 'commenti', dati: { id: 'kL', testo: 'del lettore' } }, { t: 'agg', tab: 'commenti', id: 'kT', dati: { testo: 'manomesso' } }, { t: 'crea', tab: 'commenti', dati: { id: 'kT', testo: 'sovrascritto' } }]), b = await T.rpc('zeno.carica', d.id);
    ok(es.rifiutate.length === 2 && b.commenti.kT.testo === 'del titolare' && b.commenti.kL.autore === Le.u.id, 'zeno: il Lettore aggiunge commenti suoi, non modifica né sovrascrive quelli altrui', es); }
});

/* ------------------------------------------------------------------ 3. inviti ------------------------------------------------------------------ */
await area(3, 'inviti', async () => {
  const T = await nuovo('inv'); await T.rpc('profilo.salva', { nome: 'Tina' }); const d = await T.rpc('documenti.crea', 'iris', 'Progetto'), dest = 'dest-' + seme + '@esempio.it';
  const r = await T.rpc('condivisione.invita', d.id, dest, 'editor'), tok = r.invitoProva && r.invitoProva.token; segreti.push(tok);
  ok(r.diretto === false && r.inviata === true && typeof tok === 'string' && tok.length >= 40 && r.invitoProva.testo.includes('/#/invito/' + tok), 'invito: parte l\'email con il link', r);
  /* link inoltrato: chi lo riceve legge, ma non entra e non viene a sapere l\'indirizzo */
  const F = cliente('inoltro'), l = await F.rpc('invito.leggi', tok);
  ok(l.documento === d.id && l.lettura === true && l.email === dest[0] + '***@esempio.it' && !JSON.stringify(l).includes(dest) && !JSON.stringify(l).includes(T.email) && l.da.nome === 'Tina', 'invito.leggi: indirizzo mascherato, nessuna email per intero', l);
  { const g = cliente('g'); g.lettura = l.codiceLettura; segreti.push(l.codiceLettura); ok((await g.rpc('documenti.apri', d.id)).ruolo === 'ospite', 'link inoltrato: apre il documento in sola lettura'); }
  const cod = await F.rpc('invito.codice', tok), senzaProva = Object.assign({}, cod, { codiceProva: undefined, linkProva: undefined }); segreti.push(cod.linkProva, cod.richiesta);
  ok(cod.inviato === true && !JSON.stringify(senzaProva).includes('@esempio.it') && !JSON.stringify(senzaProva).includes(dest.split('@')[0]), 'invito.codice: la risposta non porta l\'indirizzo invitato', senzaProva);
  ok(await cliente('altro').fallisce('attesa', 'invito.codice', tok) && await cliente('altro').fallisce('attesa', 'accesso.inviaCodice', dest), 'invito.codice: stessa attesa di 60 secondi di accesso.inviaCodice, per indirizzo e non per chi chiede');
  { const furbo = 'furbo-' + seme + '@esempio.it', rc = await F.rpc('accesso.inviaCodice', furbo);
    ok(await F.fallisce('codice', 'invito.entra', tok, rc.codiceProva, rc.richiesta) && await F.fallisce('codice', 'accesso.verificaCodice', furbo, cod.codiceProva, cod.richiesta) && await F.fallisce('codice', 'invito.entra', tok, cod.codiceProva, 'richiesta-inventata') && await F.fallisce('codice', 'invito.entra', tok, '000000', cod.richiesta) && await F.fallisce('codice', 'invito.entra', tok, { codice: cod.codiceProva }, cod.richiesta),
      'link inoltrato: senza il codice arrivato all\'indirizzo invitato non si entra (né con un codice proprio, né portando quel codice su un altro indirizzo)');
    const d2 = await T.rpc('documenti.crea', 'iris', 'Altro'); ok((await T.rpc('condivisione.invita', d2.id, dest, 'lettore')).diretto === false && (await T.rpc('condivisione.invita', d2.id, furbo, 'lettore')).diretto === false, 'leggere l\'invito, chiedere il codice e sbagliarlo non crea nessun conto'); }
  { const x = await F.rpc('invito.entra', tok, cod.codiceProva, cod.richiesta); F.token = x.token; segreti.push(x.token);
    ok(x.profilo.email === dest && x.nuovo === true && x.documento === d.id && await ruoloDi(F, d.id) === 'editor' && (await F.rpc('documenti.elenca', 'iris')).length === 2, 'invito.entra: con il codice giusto nasce il conto dell\'indirizzo invitato, e solo quello, con il ruolo dell\'invito', x.profilo);
    ok(await cliente('y').fallisce('codice', 'invito.entra', tok, cod.codiceProva, cod.richiesta), 'invito.entra: il codice vale una volta sola'); }
  { const no = []; for (const t of ['', 'x', tok.slice(0, 39), tok + 'x', tok.toUpperCase() === tok ? tok.toLowerCase() : tok.toUpperCase(), null, [tok, tok], { token: tok }, impronta(tok), 'a'.repeat(5000)]) for (const f of ['invito.leggi', 'invito.codice', 'invito.entra']) { const e = await cliente('x').errore(f, t, '123456', 'r'); if (e.codice !== 'link') no.push(f + ' ' + JSON.stringify(t).slice(0, 30) + ': ' + (e.codice || 'riuscita')); }
    ok(no.length === 0, 'invito: token vuoto, troncato, allungato, di altro tipo o la sua impronta rispondono "link"', no); }
  /* invito ritirato: il link cade per tutto */
  { const e2 = 'ritirato-' + seme + '@esempio.it', r2 = await T.rpc('condivisione.invita', d.id, e2, 'lettore'), t2 = r2.invitoProva.token, cl = (await cliente('x').rpc('invito.leggi', t2)).codiceLettura, g = cliente('g'); g.lettura = cl; const w = await g.ws(d.id); await w.saluta();
    await T.rpc('condivisione.rimuovi', d.id, null, (await T.rpc('condivisione.membri', d.id)).find((m) => m.email === e2).invito);
    ok(await cliente('x').fallisce('link', 'invito.leggi', t2) && await cliente('x').fallisce('link', 'invito.codice', t2) && await g.fallisce('link', 'documenti.apri', d.id) && await aspetta(() => w.chiuso === 4403, 3000), 'invito ritirato: il link non legge, non manda codici e l\'ospite collegato cade'); }

  /* limiti: una email per coppia documento e indirizzo ogni 24 ore, comunque la si giri */
  { const L = await nuovo('limiti'), dl = await L.rpc('documenti.crea', 'iris', 'Limiti'), e1 = 'coppia-' + seme + '@esempio.it', primo = await L.rpc('condivisione.invita', dl.id, e1, 'lettore');
    const es = [await L.errore('condivisione.invita', dl.id, e1, 'lettore'), await L.errore('condivisione.invita', dl.id, e1.toUpperCase(), 'lettore'), await L.errore('condivisione.invita', dl.id, '  ' + e1 + ' ', 'lettore')];
    ok(primo.inviata === true && es.every((e) => e.codice === 'attesa' && e.attesa > 86000 && e.attesa <= 86400), 'limite per coppia: stesso invito entro 24 ore risponde "attesa" con i secondi (maiuscole e spazi non contano)', es.map((e) => e.codice));
    const inv = () => L.rpc('condivisione.membri', dl.id).then((m) => m.find((x) => x.inAttesa && x.email === e1));
    const cambio = await L.rpc('condivisione.invita', dl.id, e1, 'editor'); ok(cambio.inviata === false && cambio.invitoProva === null && (await inv()).ruolo === 'editor' && (await inv()).invii === 1, 'limite per coppia: cambiare ruolo a un invito in attesa non fa ripartire l\'email', cambio);
    ok(await L.fallisce('attesa', 'condivisione.rinvia', dl.id, (await inv()).invito), 'limite per coppia: il rinvio prima di 24 ore risponde "attesa"');
    await L.rpc('condivisione.rimuovi', dl.id, null, (await inv()).invito); const dopo = await L.rpc('condivisione.invita', dl.id, e1, 'lettore'); ok(dopo.inviata === false && dopo.invitoProva === null, 'limite per coppia: ritirare e invitare di nuovo non fa ripartire l\'email', dopo);
    /* chi ha già un conto: tolto e invitato di nuovo, nessuna seconda email */
    const C = await nuovo('conto'), a1 = await L.rpc('condivisione.invita', dl.id, C.email, 'lettore'); await L.rpc('condivisione.rimuovi', dl.id, C.u.id, null); const a2 = await L.rpc('condivisione.invita', dl.id, C.email, 'editor');
    ok(a1.diretto === true && a1.inviata === true && a2.diretto === true && a2.inviata === false && await ruoloDi(C, dl.id) === 'editor', 'limite per coppia: vale anche per chi ha già un conto', [a1.inviata, a2.inviata]);
    ok(await cliente('x').fallisce('link', 'invito.leggi', a1.invitoProva.token), 'persona tolta dal documento: il link del suo invito non vale più');
    /* 20 inviti al giorno per persona: contano tutte le chiamate, anche quelle che rispondono "esiste" o che non mandano email, e i rinvii */
    let fatti = 8, limite = null; /* fin qui otto chiamate: la prima, tre ripetute, il cambio di ruolo, il nuovo invito dopo il ritiro, due verso chi ha un conto */ for (let i = 0; i < 20 && !limite; i++) { const e = await L.errore('condivisione.invita', dl.id, i % 3 === 0 ? C.email : 'venti-' + i + '-' + seme + '@esempio.it', 'editor'); if (e.codice === 'limite') limite = fatti + 1; else fatti++; }
    ok(limite === 21, 'limite per persona: la ventunesima chiamata del giorno risponde "limite" (contano anche "esiste" e gli inviti senza email)', limite);
    const dl2 = await L.rpc('documenti.crea', 'iris', 'Limiti 2'); ok(await L.fallisce('limite', 'condivisione.invita', dl2.id, 'nuovo-doc-' + seme + '@esempio.it', 'lettore') && await L.fallisce('limite', 'condivisione.rinvia', dl.id, (await L.rpc('condivisione.membri', dl.id)).find((x) => x.inAttesa).invito, { senzaAttesa: true }), 'limite per persona: non si aggira cambiando documento né con i rinvii'); }
  /* 50 tra inviti e link in attesa per documento */
  { const U1 = await nuovo('cin1'), U2 = await nuovo('cin2'), U3 = await nuovo('cin3'), dc = await U1.rpc('documenti.crea', 'iris', 'Cinquanta'); await U1.rpc('condivisione.invita', dc.id, U2.email, 'admin'); await U1.rpc('condivisione.invita', dc.id, U3.email, 'admin');
    let n = 0; for (const [c, quanti] of [[U1, 18], [U2, 19], [U3, 13]]) for (let i = 0; i < quanti; i++) { const e = await c.errore('condivisione.invita', dc.id, 'c-' + (++n) + '-' + seme + '@esempio.it', 'lettore'); if (e.codice) { n--; break; } }
    ok(n === 50 && await U3.fallisce('limite', 'condivisione.invita', dc.id, 'c-51-' + seme + '@esempio.it', 'lettore') && await U3.fallisce('limite', 'condivisione.creaLink', dc.id, 'lettore', 0) && await U3.fallisce('limite', 'condivisione.linkLettura', dc.id, 0), 'limite per documento: 50 tra inviti e link in attesa', n); }

  /* testi scritti dalle persone dentro l'email: su una riga, senza marcatori, senza indirizzi web */
  { const V = await nuovo('testi'); await V.rpc('profilo.salva', { nome: 'Eva\r\nBcc: spia@esempio.it<b>x</b>' }); const dv = await V.rpc('documenti.crea', 'iris', 'Titolo\nseconda riga\u2028terza <script>alert(1)</script> "q" \'a\' & <a href=x>');
    const p = (await V.rpc('condivisione.invita', dv.id, 't1-' + seme + '@esempio.it', 'lettore')).invitoProva;
    ok(p && !/[\r\n\u2028\u2029\u0000-\u001f]/.test(p.oggetto) && p.oggetto.length < 200, 'email d\'invito: l\'oggetto sta su una riga anche con a capo nel nome e nel titolo', p && p.oggetto);
    ok(p && !/<script|<b>x|<a href=x|<\/script/i.test(p.html) && !/<script/i.test(p.testo) && p.html.includes('&#34;q&#34;') && p.html.includes('&#38;'), 'email d\'invito: nome e titolo entrano nell\'HTML protetti, senza marcatori');
    await V.rpc('profilo.salva', { nome: 'Banca http://male.example/a' }); await V.rpc('documenti.rinomina', dv.id, 'Vinci HTTPS://male.example/b www.male.example ora');
    const q = (await V.rpc('condivisione.invita', dv.id, 't2-' + seme + '@esempio.it', 'lettore')).invitoProva; ok(q && !(q.oggetto + q.testo.split('Apri il documento')[0] + q.html.split('<a href')[0]).includes('male.example'), 'email d\'invito: gli indirizzi web con http, https e www sono tolti da nome e titolo', q && q.oggetto);
    /* forme che i programmi di posta trasformano lo stesso in un collegamento, o che ingannano l\'occhio */
    const passano = []; for (const [nomeCaso, titolo] of [['dominio senza http', 'Conferma su male.example/premio'], ['schema spezzato da un carattere invisibile', 'Vai su h\u200Bttps://male.example/x'], ['altro schema', 'Scarica ftp://male.example/f'], ['carattere di inversione del testo', 'Fattura \u202Egnp.exe']]) {
      await V.rpc('documenti.rinomina', dv.id, titolo); const x = (await V.rpc('condivisione.invita', dv.id, 't3-' + passano.length + '-' + Math.random().toString(36).slice(2, 6) + '-' + seme + '@esempio.it', 'lettore')).invitoProva; if (!x || /male\.example|\u202E|\u200B/.test(x.oggetto + x.html.split('<a href')[0])) passano.push(nomeCaso); }
    ok(passano.length === 0, 'email d\'invito: nel titolo non passano indirizzi web scritti senza http, con altri schemi o con caratteri invisibili', passano); }

  /* cosa rivelano "diretto" ed "esiste" */
  { const A = await nuovo('riv-a'), E = await nuovo('riv-e'), M = await nuovo('riv-m'), X = await nuovo('riv-x'), dr = await A.rpc('documenti.crea', 'iris', 'Rivela'); await A.rpc('condivisione.invita', dr.id, E.email, 'editor'); await A.rpc('condivisione.invita', dr.id, M.email, 'admin');
    const e1 = await E.errore('condivisione.invita', dr.id, M.email, 'lettore'), r2 = await E.rpc('condivisione.invita', dr.id, X.email, 'lettore'), r3 = await E.rpc('condivisione.invita', dr.id, 'nessun-conto-' + seme + '@esempio.it', 'lettore');
    console.log('  nota: a un Editor "esiste" conferma che un indirizzo è già nel documento (' + e1.codice + '), "diretto" dice se un indirizzo ha un conto (' + r2.diretto + ' / ' + r3.diretto + '): lo prevede il contratto, entro 20 chiamate al giorno');
    ok(e1.codice === 'esiste' && r2.diretto === true && r3.diretto === false && !JSON.stringify(await E.rpc('condivisione.membri', dr.id)).includes(M.email), '"diretto" ed "esiste": rispondono come da contratto, e l\'elenco delle persone non dà all\'Editor le email altrui'); }
});

/* ------------------------------------------------------------------ 4. ospite ------------------------------------------------------------------ */
await area(4, 'ospite', async () => {
  const T = await nuovo('osp-t'), E = await nuovo('osp-e'); await T.rpc('profilo.salva', { nome: 'Titolare Ospiti' });
  const dz = await T.rpc('documenti.crea', 'zeno', 'Board letta'), di = await T.rpc('documenti.crea', 'iris', 'Lavagna letta'), altro = await T.rpc('documenti.crea', 'zeno', 'Altra board');
  for (const x of [dz, di, altro]) await T.rpc('condivisione.invita', x.id, E.email, 'editor');
  await T.rpc('zeno.applica', dz.id, [{ t: 'crea', tab: 'gruppi', dati: { id: 'g1', nome: 'Gruppo' } }, { t: 'crea', tab: 'colonne', dati: { id: 'c1', tipo: 'testo', nome: 'Nota' } }, { t: 'crea', tab: 'elementi', dati: { id: 'e1', gruppo: 'g1', nome: 'Compito' } }, { t: 'cella', el: 'e1', col: 'c1', v: 'visibile' }, { t: 'crea', tab: 'commenti', dati: { id: 'k1', elemento: 'e1', testo: 'commento riservato' } }]);
  const f = await T.rpc('file.carica', dz.id, 'data:text/plain;base64,QUJD', 'a.txt', 'text/plain'), fAltro = await T.rpc('file.carica', altro.id, 'data:text/plain;base64,U0VHUkVUTw==', 's.txt', 'text/plain');
  await T.rpc('iris.commenta', di.id, null, 'commento riservato'); await T.rpc('iris.salvaVersione', di.id, { a: 1 }, 'versione riservata', false); await T.rpc('condivisione.invita', dz.id, 'in-attesa-' + seme + '@esempio.it', 'lettore'); await T.rpc('rubrica.aggiungi', { email: 'rubrica-' + seme + '@esempio.it', nome: 'Contatto' });
  const lz = await T.rpc('condivisione.linkLettura', dz.id, 0), li = await T.rpc('condivisione.linkLettura', di.id, 0), G = cliente('ospite'); G.lettura = lz.codice; const Gi = cliente('ospite-i'); Gi.lettura = li.codice;
  /* ogni funzione del server, una per una: all'ospite rispondono solo le cinque ammesse */
  { const ammesse = ['documenti.apri', 'zeno.carica', 'zeno.avanzamento', 'file.url', 'profilo.leggi'], libere = ['accesso.inviaCodice', 'accesso.verificaCodice', 'accesso.verificaLink', 'accesso.entra', 'accesso.usaLasciapassare', 'invito.leggi', 'invito.codice', 'invito.entra'], aperte = [];
    for (const fn of FUNZIONI.filter((x) => !ammesse.includes(x) && !libere.includes(x))) for (const a of [[dz.id, T.u.id, 'lettore'], [{ id: 'v1', board: dz.id }], [f.id], []]) { const r = await G.grezza(fn, a), cod = r.j && r.j.errore && r.j.errore.codice;
      /* una sola eccezione innocua: zeno.salvaVista controlla la forma della vista prima dell'accesso, e a una vista malformata risponde "vista" */
      if (cod !== 'accesso' && !(fn === 'zeno.salvaVista' && cod === 'vista' && a[0] !== undefined && typeof a[0] !== 'object' || fn === 'zeno.salvaVista' && cod === 'vista' && a.length === 0) && !((fn === 'accesso.utente' || fn === 'accesso.esci') && r.j && r.j.r === null)) aperte.push(fn + ' ' + r.testo.slice(0, 80)); }
    ok(FUNZIONI.length > 55 && aperte.length === 0, 'ospite: ogni funzione non ammessa risponde "accesso" (' + FUNZIONI.length + ' funzioni provate)', aperte); }
  /* solo il suo documento */
  { const no = await mai(G, 'accesso', [['documenti.apri', altro.id], ['documenti.apri', di.id], ['zeno.carica', altro.id], ['zeno.avanzamento', altro.id], ['file.url', fAltro.id], ['documenti.apri', 'non-esiste'], ['documenti.apri', [dz.id, dz.id]], ['documenti.apri', { id: dz.id }], ['documenti.apri', 0], ['documenti.apri', false], ['zeno.carica', null]]);
    /* senza identificativo (chi arriva da #/leggi/<codice> non lo conosce) l'ospite riceve il documento del suo codice, e solo quello: README, "Lettura con il link", punto 3 */
    const suo = await G.rpc('documenti.apri', null), suoI = await Gi.rpc('documenti.apri', null);
    ok(no.length === 0 && suo.id === dz.id && suo.ruolo === 'ospite' && suoI.id === di.id && (await G.rpc('file.url', f.id)).includes('QUJD') && (await G.rpc('file.url', 'non-esiste')) === null, 'ospite: il codice vale solo per il suo documento e per i suoi file', [no, suo.id === dz.id]); }
  /* niente email, commenti, storico */
  { const ap = await G.rpc('documenti.apri', dz.id), b = await G.rpc('zeno.carica', dz.id), pr = await G.rpc('profilo.leggi'), pr2 = await G.rpc('profilo.leggi', [T.u.id, E.u.id, 'x', (await nuovo('fuori')).u.id]), av = await G.rpc('zeno.avanzamento', dz.id), tutto = JSON.stringify([ap, b, pr, pr2, av]);
    ok(ap.ruolo === 'ospite' && ap.titolare === false && Object.keys(b.commenti).length === 0 && b.storico.length === 0 && b.celle['e1|c1'].v === 'visibile' && !tutto.includes('@') && !tutto.includes('commento riservato') && Object.keys(pr).length === 2 && Object.keys(pr2).length === 2 && pr[T.u.id].nome === 'Titolare Ospiti' && pr[E.u.id].nome === 'Utente',
      'ospite: contenuto e nomi sì; email, commenti, storico e persone estranee al documento no', { chiavi: Object.keys(b), profili: pr });
    ok((await T.rpc('zeno.carica', dz.id)).storico.length > 0 && Object.keys((await T.rpc('zeno.carica', dz.id)).commenti).length === 1, 'ospite: la copia senza commenti non tocca quella dei membri'); }
  /* gettoni e codici non si scambiano */
  { const x = cliente('x'); x.lettura = T.token; const y = cliente('y'); y.token = lz.codice; const lr = await T.rpc('condivisione.creaLink', dz.id, 'editor', 0), z = cliente('z'); z.lettura = lr.codice; const inv = (await T.rpc('condivisione.membri', dz.id)).find((m) => m.inAttesa), q = cliente('q'); q.lettura = inv.invito + inv.invito;
    ok(await x.fallisce('link', 'documenti.apri', dz.id) && (await y.rpc('accesso.utente')) === null && await y.fallisce('accesso', 'documenti.apri', dz.id) && await z.fallisce('link', 'documenti.apri', dz.id) && await q.fallisce('link', 'documenti.apri', dz.id), 'ospite: un gettone di sessione non è un codice di lettura e viceversa; un link con ruolo o un invito non fanno leggere'); }

  /* tempo reale */
  const wg = await Gi.ws(di.id), wt = await T.ws(di.id), we = await E.ws(di.id); await wt.saluta(41); wt.send(new Uint8Array([0, 4, 4, 4, 1])); await pausa(150); await wg.saluta(); await we.saluta(42);
  ok(wg.binari(0).some((b) => b[4] === 1) && wg.testi().find((m) => m.t === 'pronto').ospiti === 1, 'ospite in tempo reale: riceve lo stato della lavagna e il numero di ospiti');
  { /* ciò che manda si scarta */
    const prima = wt.msg.length + we.msg.length; wg.send(new Uint8Array([0, 4, 4, 4, 2])); wg.send(new Uint8Array([2, 0, 0, 0, 1, 4, 4, 4, 3])); wg.send(new Uint8Array([1, 1, 41, 1, 2, 123, 125])); wg.send(JSON.stringify({ t: 'pres', u: { nome: 'Ospite' } })); wg.send(JSON.stringify({ t: 'ciao', cid: 41 })); wg.send(JSON.stringify({ t: 'dati', cosa: 'membri' })); await pausa(300);
    const stato = (await statoLavagna(T, di.id)).filter((b) => b[1] === 4).map((b) => b[4]).join();
    ok(stato === '1' && wt.msg.length + we.msg.length === prima && !wg.chiuso, 'ospite in tempo reale: modifiche, copia compatta, presenza e cursore che manda sono scartati', { stato, arrivati: wt.msg.slice(prima) }); }
  { /* ciò che riceve: presenza e cursori senza email, nessun avviso sui commenti */
    const n0 = wg.msg.length, st = new TextEncoder().encode(JSON.stringify({ utente: { id: T.u.id, nome: T.email }, cursore: { x: 1, y: 2 } })); wt.send(JSON.stringify({ t: 'pres', u: { nome: T.email, email: T.email }, email: T.email }));
    wt.send(new Uint8Array([1, 1, 41, 1, st.length].concat(Array.from(st)))); await T.rpc('iris.commenta', di.id, null, 'altro commento riservato'); wt.send(new Uint8Array([0, 4, 4, 4, 5])); await T.rpc('documenti.rinomina', di.id, 'Lavagna letta 2'); await pausa(400);
    const ric = wg.msg.slice(n0), testi = ric.filter((m) => !(m instanceof Uint8Array)), bin = ric.filter((m) => m instanceof Uint8Array), chiocciola = testi.some((m) => JSON.stringify(m).includes('@')) || bin.some((b) => b[0] === 1 && b.includes(64));
    ok(testi.some((m) => m.t === 'pres' && m.u.nome === T.email.split('@')[0] && m.ospiti === 1) && bin.some((b) => b[0] === 1) && bin.some((b) => b[0] === 0 && b[4] === 5) && !chiocciola, 'ospite in tempo reale: riceve aggiornamenti, presenza e cursori degli altri, mai un indirizzo email', testi);
    ok(!testi.some((m) => m.cosa === 'iris-commenti') && we.testi().some((m) => m.cosa === 'iris-commenti') && testi.some((m) => m.cosa === 'documenti'), 'ospite in tempo reale: non riceve gli avvisi sui commenti (i membri sì)', testi); }
  { /* lettura spenta: scollegato subito, e non torna riaccendendo */
    const ospiteE = cliente('g-e'); const inv = await T.rpc('condivisione.invita', di.id, 'letto-da-invito-' + seme + '@esempio.it', 'lettore'); ospiteE.lettura = (await cliente('x').rpc('invito.leggi', inv.invitoProva.token)).codiceLettura; const wi = await ospiteE.ws(di.id); await wi.saluta();
    ok((await T.rpc('condivisione.lettura', di.id, false)).lettura === false && await aspetta(() => wg.chiuso === 4403 && wi.chiuso === 4403, 3000) && !wt.chiuso && !we.chiuso, 'lettura spenta: gli ospiti collegati cadono con 4403, i membri restano', [wg.chiuso, wi.chiuso]);
    ok(await Gi.fallisce('link', 'documenti.apri', di.id) && await ospiteE.fallisce('link', 'documenti.apri', di.id) && await T.fallisce('spenta', 'condivisione.linkLettura', di.id, 0) && (await cliente('x').rpc('invito.leggi', inv.invitoProva.token)).codiceLettura === undefined, 'lettura spenta: le chiamate rispondono "link", non nascono link nuovi, il link d\'invito non dà più il codice');
    await T.rpc('condivisione.lettura', di.id, true); const w2 = await Gi.ws(di.id); ok(await Gi.fallisce('link', 'documenti.apri', di.id) && await ospiteE.fallisce('link', 'documenti.apri', di.id) && await aspetta(() => w2.chiuso === 4403, 3000), 'lettura riaccesa: i link caduti non tornano validi'); }
  { /* link revocato, link a scadenza, cestino */
    const l1 = await T.rpc('condivisione.linkLettura', di.id, 0), l2 = await T.rpc('condivisione.linkLettura', di.id, { provaMs: 1500 }), g1 = cliente('g1'), g2 = cliente('g2'); g1.lettura = l1.codice; g2.lettura = l2.codice; const w1 = await g1.ws(di.id), w2 = await g2.ws(di.id); await w1.saluta(); await w2.saluta();
    await E.fallisce('permesso', 'condivisione.revocaLink', l1.codice); ok(!w1.chiuso && (await g1.rpc('documenti.apri', di.id)).ruolo === 'ospite', 'link di lettura: un Editor non lo revoca');
    await T.rpc('condivisione.revocaLink', l1.codice); ok(await aspetta(() => w1.chiuso === 4403, 3000) && await g1.fallisce('link', 'documenti.apri', di.id), 'link revocato: ospite scollegato e chiamate "link"');
    ok(await aspetta(() => w2.chiuso === 4403, 4000) && await g2.fallisce('link', 'documenti.apri', di.id), 'link scaduto: ospite scollegato alla scadenza e chiamate "link"', w2.chiuso);
    const l3 = await T.rpc('condivisione.linkLettura', di.id, 0), g3 = cliente('g3'); g3.lettura = l3.codice; const w3 = await g3.ws(di.id); await w3.saluta(); await T.rpc('documenti.elimina', di.id);
    ok(await aspetta(() => w3.chiuso === 4403, 3000) && await g3.fallisce('link', 'documenti.apri', di.id), 'documento nel cestino: ospite scollegato e chiamate "link"'); await T.rpc('documenti.ripristina', di.id);
    const wAltro = await g3.ws(dz.id); ok(await aspetta(() => wAltro.chiuso === 4403, 3000), 'ospite in tempo reale: il codice di un documento non apre la connessione di un altro'); }
  { /* al massimo 50 ospiti collegati */
    const dc = await T.rpc('documenti.crea', 'iris', 'Cinquanta ospiti'), lc = await T.rpc('condivisione.linkLettura', dc.id, 0), g = cliente('folla'); g.lettura = lc.codice; const aperti = [];
    for (let i = 0; i < 50; i++) { const w = await g.ws(dc.id); if (i % 2) await w.saluta(); aperti.push(w); } await pausa(300);
    const in51 = await g.ws(dc.id); in51.send(JSON.stringify({ t: 'ciao', y: true })); const wm = await T.ws(dc.id); await wm.saluta(51);
    ok(await aspetta(() => in51.chiuso === 4429, 3000) && aperti.every((w) => !w.chiuso) && wm.testi().find((m) => m.t === 'pronto').ospiti === 50, 'tetto degli ospiti: il cinquantunesimo è rifiutato con 4429 (contano anche le connessioni mute), gli altri restano', [in51.chiuso, wm.testi().find((m) => m.t === 'pronto')]);
    ok((await g.rpc('documenti.apri', dc.id)).ruolo === 'ospite' && in51.msg.length === 0, 'tetto degli ospiti: le chiamate restano possibili, e chi non ha posto non riceve nulla');
    aperti[0].close(); await pausa(300); const nuovoPosto = await g.ws(dc.id); ok(await nuovoPosto.saluta() && !nuovoPosto.chiuso, 'tetto degli ospiti: liberato un posto, si entra di nuovo');
    /* un ospite che ripete il saluto: ogni volta il server rilegge e rimanda tutto lo stato */
    const wT2 = wm; for (let i = 0; i < 20; i++) wT2.send(new Uint8Array([0, 3, 3, 3, i])); await pausa(300); const o = aperti[1], n0 = o.testi().filter((m) => m.t === 'pronto').length; for (let i = 0; i < 200; i++) o.send(JSON.stringify({ t: 'ciao', y: true })); await pausa(1500);
    const risposte = o.testi().filter((m) => m.t === 'pronto').length - n0; ok(risposte < 50, 'ospite in tempo reale: il saluto ripetuto ha un freno (200 saluti in un secondo non ottengono 200 volte lo stato)', { saluti: 200, stati: risposte, messaggi: o.msg.length });
    aperti.concat([nuovoPosto, wm]).forEach((w) => { try { w.close(); } catch (e) { /* */ } }); }
  [wt, we].forEach((w) => w.close());
});

/* ------------------------------------------------------------------ 5. master ------------------------------------------------------------------ */
await area(5, 'master', async () => {
  const M = cliente('master'); M.prova = { spazio: 'r' + seme }; await M.entra('master@esempio.it'); const O = await nuovo('m-tit'), Am = await nuovo('m-adm'), Em = await nuovo('m-edi'); await O.rpc('profilo.salva', { nome: 'Olga' });
  const d = await O.rpc('documenti.crea', 'zeno', 'Riservato ' + seme); await O.rpc('condivisione.invita', d.id, Am.email, 'admin'); await O.rpc('condivisione.invita', d.id, Em.email, 'editor');
  await O.rpc('zeno.applica', d.id, [{ t: 'crea', tab: 'gruppi', dati: { id: 'g1', nome: 'Contenuto riservato' } }]); const f = await O.rpc('file.carica', d.id, 'data:text/plain;base64,QUJD', 'a.txt', 'text/plain');
  const registro = () => O.rpc('condivisione.registro', d.id);
  if (!M.u.master) {
    /* variabile MASTER vuota: nessuno è master, nemmeno l'indirizzo dedicato */
    const no = await mai(M, 'permesso', [['master.documenti', '', 1], ['master.registro', d.id], ['condivisione.membri', d.id], ['condivisione.links', d.id], ['condivisione.registro', d.id], ['condivisione.invita', d.id, 'master@esempio.it', 'admin'], ['condivisione.cambiaRuolo', d.id, Am.u.id, 'editor'], ['condivisione.cedi', d.id, Em.u.id], ['condivisione.rimuovi', d.id, Am.u.id, null], ['condivisione.lettura', d.id, false], ['condivisione.linkLettura', d.id, 0], ['documenti.apri', d.id], ['documenti.distruggi', d.id]]);
    const S2 = cliente('m2'); S2.prova = M.prova; await S2.entra('secondo.master@esempio.it'); const V = cliente('v'); await V.entra('vuoto-' + seme + '@esempio.it');
    ok(M.u.master === undefined && (await M.rpc('accesso.utente')).master === undefined && S2.u.master === undefined && V.u.master === undefined && no.length === 0 && await V.fallisce('permesso', 'master.documenti', '', 1), 'MASTER vuota: nessuno è master, nemmeno gli indirizzi dedicati, e ogni funzione di gestione risponde "permesso"', no);
    /* e senza master nessuno abilita nessuno: l'assistente resta chiuso per tutti, anche per l'indirizzo dedicato */
    { const st = await M.rpc('assistente.stato'), no2 = await mai(M, 'permesso', [['assistente.persone', '', 1], ['assistente.abilita', M.u.id, true], ['assistente.abilita', V.u.id, true], ['assistente.consumi', ''], ['assistente.imposta', { attivo: true }]]);
      ok(st.abilitato === false && st.master === undefined && no2.length === 0 && await M.fallisce('abilitazione', 'assistente.consenso', true) && (await V.rpc('assistente.stato')).abilitato === false, 'MASTER vuota: nessuno può abilitare, e nessuno è abilitato all\'assistente', [st, no2]); }
    console.log('  (variabile MASTER vuota: provato solo questo caso)'); return;
  }
  /* riconoscimento dell'indirizzo */
  { const S2 = cliente('m2'); S2.prova = M.prova; await S2.entra('  SECONDO.master@Esempio.IT ');
    ok(M.u.master === true && S2.u.master === true && S2.u.email === 'secondo.master@esempio.it' && (await S2.rpc('accesso.utente')).master === true, 'master: maiuscole e spazi nella variabile e nell\'indirizzo non contano', S2.u); }
  { const no = []; for (const em of ['x' + seme + 'master@esempio.it', 'master@esempio.it.' + seme + '.example', 'master@esempio.it' + seme, 'master+' + seme + '@esempio.it', seme + '.secondo.master@esempio.it', 'mast\u00e9r' + seme + '@esempio.it', 'master@esempio.it,' + seme + '@esempio.it', 'master%40esempio.it' + seme + '@esempio.it', 'master@esempio.it@' + seme + '.example']) { const c = cliente('q'), x = await c.entra(em).catch((e) => ({ errore: e.codice })); if (x.profilo && (x.profilo.master || !(await c.fallisce('permesso', 'master.documenti', '', 1)))) no.push(em); }
    ok(no.length === 0 && await Am.fallisce('permesso', 'master.documenti', '', 1) && await Am.fallisce('permesso', 'master.registro', d.id) && await cliente('x').fallisce('accesso', 'master.documenti', '', 1), 'master: indirizzi simili a quello del master non lo sono; le funzioni di gestione rispondono "permesso" agli altri', no); }
  /* i master si decidono solo fuori dall'app: nessuna funzione ne crea uno, e l'abilitazione all'assistente non lo fa diventare */
  { const no = await mai(Am, 'assente', [['master.aggiungi', Am.email], ['master.imposta', [Am.email]], ['master.nomina', Am.u.id], ['master.togli', M.u.id], ['profilo.master', true], ['assistente.master', Am.u.id, true], ['impostazioni.salva', { MASTER: Am.email }]]);
    await Am.rpc('profilo.salva', { master: true, email: 'master@esempio.it', preferenze: { master: true } }); const io = await Am.rpc('accesso.utente');
    const solo = await mai(Am, 'permesso', [['assistente.abilita', Am.u.id, true], ['assistente.persone', '', 1], ['assistente.imposta', { master: Am.email }]]);
    await M.rpc('assistente.imposta', { master: Am.email, MASTER: Am.email }); const ab = await M.rpc('assistente.abilita', Am.u.id, true), poi = await Am.rpc('accesso.utente'), st = await Am.rpc('assistente.stato');
    ok(no.length === 0 && solo.length === 0 && io.master === undefined && io.email === Am.email && ab.abilitato === true && ab.master === undefined && poi.master === undefined && st.abilitato === true && st.master === undefined && await Am.fallisce('permesso', 'master.documenti', '', 1) && await Am.fallisce('permesso', 'assistente.abilita', Em.u.id, true) && (await M.rpc('accesso.utente')).master === true,
      'master: nessuna funzione ne crea o ne cambia uno; chi viene abilitato all\'assistente non diventa master e non abilita altri', [no, solo, io.master, ab, st.master]); await M.rpc('assistente.abilita', Am.u.id, false); }
  /* cosa legge senza aggiungersi: dati di gestione sì, contenuto no */
  { const el = await M.rpc('master.documenti', 'riservato ' + seme, 1), v = el.documenti.find((x) => x.id === d.id), chiavi = Object.keys(v || {}).sort().join();
    ok(v && chiavi === 'app,eliminato,id,modificato,persone,titolare,titolo' && v.persone === 3 && v.titolare.email === O.email && !JSON.stringify(el).includes('Contenuto riservato'), 'master.documenti: solo dati di gestione', chiavi);
    const no = await mai(M, 'permesso', [['documenti.apri', d.id], ['zeno.carica', d.id], ['zeno.avanzamento', d.id], ['zeno.applica', d.id, []], ['file.url', f.id], ['file.elimina', f.id], ['documenti.rinomina', d.id, 'x'], ['documenti.elimina', d.id], ['iris.versioni', d.id], ['iris.commenti', d.id], ['condivisione.esci', d.id], ['zeno.salvaVista', { id: 'v', board: d.id }]]);
    const r = await new Promise((si) => { const q = http.request(API + '/ws/' + d.id, { headers: { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': randomBytes(16).toString('base64'), 'Sec-WebSocket-Protocol': 'np, ' + M.token + ', t1' } }); q.on('response', (x) => { si(x.statusCode); x.resume(); }); q.on('upgrade', (x, s) => { si(101); s.destroy(); }); q.on('error', () => si(0)); q.end(); });
    ok(no.length === 0 && r === 403 && !(await M.rpc('documenti.elenca', 'zeno')).some((x) => x.id === d.id) && !(await M.rpc('zeno.mie')).length, 'master non aggiunto: documenti.apri, contenuto, file e tempo reale rispondono "permesso"', [no, r]);
    const m = await M.rpc('condivisione.membri', d.id); ok(m.length === 3 && m.every((x) => x.email) && (await registro()).every((x) => !x.master), 'master non aggiunto: vede le persone con le email (come da contratto), e leggere non lascia righe'); }
  /* il contenuto non deve essere raggiungibile senza una riga di registro con il segno del master */
  { const ll = await O.rpc('condivisione.linkLettura', d.id, 0), lr = await O.rpc('condivisione.creaLink', d.id, 'editor', 0), prima = (await registro()).filter((x) => x.master).length;
    const visti = await M.rpc('condivisione.links', d.id).catch(() => null), codiceL = Array.isArray(visti) ? (visti.find((x) => x.tipo === 'lettura') || {}).codice : null, codiceR = Array.isArray(visti) ? (visti.find((x) => x.tipo === 'link') || {}).codice : null;
    let letto = false; if (codiceL) { const g = cliente('m-ospite'); g.lettura = codiceL; letto = JSON.stringify(await g.rpc('zeno.carica', d.id).catch(() => '')).includes('Contenuto riservato'); }
    ok(!letto || (await registro()).filter((x) => x.master).length > prima, 'master: non legge il contenuto senza aggiungersi e senza una riga di registro (i codici dei link di lettura elencati da condivisione.links)', { codiceVistoDalMaster: !!codiceL, contenutoLetto: letto, righeDelMaster: (await registro()).filter((x) => x.master).length - prima });
    let dentro = null; if (codiceR) { await M.rpc('condivisione.usaLink', codiceR).catch(() => null); dentro = await ruoloDi(M, d.id); }
    const riga = (await registro()).find((x) => x.chi.utente === M.u.id && x.azione === 'entra');
    ok(dentro !== 'editor' || (riga && riga.master === true), 'master: se entra nel documento con un link con ruolo visto in veste di master, l\'ingresso è a registro con il segno del master', { ruolo: dentro, riga });
    if (dentro === 'editor') await O.rpc('condivisione.rimuovi', d.id, M.u.id, null); await O.rpc('condivisione.revocaLink', ll.codice); await O.rpc('condivisione.revocaLink', lr.codice); }
  /* ogni azione di gestione fatta in veste di master: a registro con master: true */
  { const prima = (await registro()).length, X = await nuovo('m-x'), azioni = [];
    const fa = async (nome, f2, ...a) => { const n0 = (await registro()).filter((x) => x.master && x.chi.utente === M.u.id).length; await M.rpc(f2, ...a); const n1 = (await registro()).filter((x) => x.master && x.chi.utente === M.u.id).length; if (n1 !== n0 + 1) azioni.push(nome); };
    await fa('invita', 'condivisione.invita', d.id, X.email, 'lettore'); await fa('invita in attesa', 'condivisione.invita', d.id, 'm-attesa-' + seme + '@esempio.it', 'lettore'); const inv = (await M.rpc('condivisione.membri', d.id)).find((x) => x.inAttesa);
    await fa('rinvia', 'condivisione.rinvia', d.id, inv.invito, { senzaAttesa: true }); await fa('ritira invito', 'condivisione.rimuovi', d.id, null, inv.invito); await fa('cambia ruolo', 'condivisione.cambiaRuolo', d.id, X.u.id, 'editor'); await fa('declassa Admin', 'condivisione.cambiaRuolo', d.id, Am.u.id, 'editor');
    await fa('cedi', 'condivisione.cedi', d.id, Em.u.id); await fa('toglie', 'condivisione.rimuovi', d.id, X.u.id, null); await fa('lettura spenta', 'condivisione.lettura', d.id, false); await fa('lettura accesa', 'condivisione.lettura', d.id, true);
    const n0 = (await Em.rpc('condivisione.registro', d.id)).filter((x) => x.master).length, l1 = await M.rpc('condivisione.creaLink', d.id, 'lettore', 0), l2 = await M.rpc('condivisione.linkLettura', d.id, 0); await M.rpc('condivisione.revocaLink', l1.codice); await M.rpc('condivisione.revocaLink', l2.codice); if ((await Em.rpc('condivisione.registro', d.id)).filter((x) => x.master).length !== n0 + 4) azioni.push('link creati e revocati');
    await fa('si aggiunge', 'condivisione.invita', d.id, 'master@esempio.it', 'editor');
    const reg = await Em.rpc('condivisione.registro', d.id), mr = await M.rpc('master.registro', d.id);
    ok(azioni.length === 0 && JSON.stringify(reg) === JSON.stringify(mr) && reg.length > prima && (await M.rpc('documenti.apri', d.id)).ruolo === 'editor', 'master: ogni azione di gestione in veste di master lascia una riga con master: true, visibile agli Admin', azioni);
    ok((await M.rpc('zeno.carica', d.id)).gruppi.g1.nome === 'Contenuto riservato' && await M.fallisce('permesso', 'documenti.elimina', d.id), 'master aggiunto come Editor: apre il contenuto, e sul contenuto vale quel ruolo');
    ok(await M.fallisce('permesso', 'condivisione.cambiaRuolo', d.id, Em.u.id, 'editor') && await M.fallisce('permesso', 'condivisione.rimuovi', d.id, Em.u.id, null), 'master: nemmeno lui cambia il ruolo del titolare o lo toglie'); }
  /* per aprire un contenuto il master si aggiunge: nessuna email, nessun invito in attesa, una riga di registro con il suo segno */
  { const O3 = await nuovo('m-tit3'), d3 = await O3.rpc('documenti.crea', 'iris', 'Aggiunta'), r = await M.rpc('condivisione.invita', d3.id, ' MASTER@esempio.it ', 'lettore'), reg = await O3.rpc('condivisione.registro', d3.id);
    ok(r.diretto === true && r.inviata === false && r.invitoProva === undefined && reg.length === 1 && reg[0].master === true && reg[0].azione === 'entra' && reg[0].chi.utente === M.u.id && await ruoloDi(M, d3.id) === 'lettore' && !(await O3.rpc('condivisione.membri', d3.id)).some((x) => x.inAttesa), 'master: si aggiunge senza email e l\'aggiunta è a registro con il suo segno; poi vale il ruolo scelto', [r, reg]);
    ok(await M.fallisce('permesso', 'documenti.rinomina', d3.id, 'x') && (await M.rpc('condivisione.membri', d3.id)).every((x) => x.email), 'master aggiunto come Lettore: sul contenuto è un Lettore, sulla gestione resta master'); }
  /* eliminazione definitiva da parte del master: deve restarne traccia per gli Admin */
  { const O2 = await nuovo('m-tit2'), A2 = await nuovo('m-adm2'), dx = await O2.rpc('documenti.crea', 'zeno', 'Da eliminare ' + seme); await O2.rpc('condivisione.invita', dx.id, A2.email, 'admin'); await O2.rpc('documenti.elimina', dx.id);
    await M.rpc('documenti.distruggi', dx.id); const dopo = await M.rpc('master.registro', dx.id).catch((e) => e), el = await M.rpc('master.documenti', 'da eliminare ' + seme, 1), perAdmin = await A2.rpc('condivisione.registro', dx.id).catch((e) => e);
    ok(Array.isArray(dopo) && dopo.some((x) => x.master) || Array.isArray(perAdmin), 'master: l\'eliminazione definitiva di un documento altrui lascia una traccia leggibile (registro)', { registroDopo: dopo.codice || 'presente', perAdmin: perAdmin.codice || 'presente', inElenco: el.documenti.length }); }
});

/* ------------------------------------------------------------------ 6. dati in ingresso ------------------------------------------------------------------ */
await area(6, 'dati in ingresso', async () => {
  /* origini e CORS */
  { const chiama = (origine, metodo) => fetch(API + '/rpc', Object.assign({ method: metodo || 'POST', headers: Object.assign({ 'content-type': 'application/json' }, origine === null ? {} : { Origin: origine }) }, metodo === 'OPTIONS' ? {} : { body: '{"f":"accesso.utente","a":[]}' }));
    const cattive = ['https://cattivo.example', 'null', 'https://iris.nautargo.com.cattivo.example', 'https://iris.nautargo.com:8443', 'http://iris.nautargo.com', 'https://IRIS.nautargo.com.', 'http://localhost:8123.cattivo.example', 'http://localhost:9999', 'https://xiris.nautargo.com', 'https://iris.nautargo.com/', 'https://iris.nautargo.com https://cattivo.example'], passate2 = [];
    for (const o of cattive) { const r = await chiama(o), p = await chiama(o, 'OPTIONS'); if (r.status !== 403 || r.headers.get('access-control-allow-origin') || p.headers.get('access-control-allow-origin')) passate2.push(o); await r.text(); }
    ok(passate2.length === 0, 'origini: ogni origine non ammessa è rifiutata con 403 e senza intestazioni CORS (anche nella richiesta preliminare)', passate2);
    const buone = []; for (const o of ['https://iris.nautargo.com', 'https://zeno.nautargo.com', 'http://localhost:8123']) { const r = await chiama(o); buone.push(r.status === 200 && r.headers.get('access-control-allow-origin') === o && /origin/i.test(r.headers.get('vary') || '') && !r.headers.get('access-control-allow-credentials') && r.headers.get('cache-control') === 'no-store'); await r.text(); }
    const senza = await chiama(null); ok(buone.every(Boolean) && senza.status === 200 && !senza.headers.get('access-control-allow-origin'), 'origini: quelle ammesse ricevono solo la propria origine (mai "*", mai credenziali), risposte non conservabili', buone);
    const r = await new Promise((si) => { const q = http.request(API + '/ws/x', { headers: { Connection: 'Upgrade', Upgrade: 'websocket', Origin: 'https://cattivo.example', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': randomBytes(16).toString('base64'), 'Sec-WebSocket-Protocol': 'np, x, t' } }); q.on('response', (x) => { si(x.statusCode); x.resume(); }); q.on('upgrade', (x, s) => { si(101); s.destroy(); }); q.on('error', () => si(0)); q.end(); });
    ok(r === 403, 'origini: anche la connessione in tempo reale rifiuta un\'origine non ammessa', r); }
  /* richieste malformate e nomi speciali */
  { const corpo = async (b, tipo) => { const r = await fetch(API + '/rpc', { method: 'POST', headers: { 'content-type': tipo || 'application/json', 'CF-Connecting-IP': ipCasuale() }, body: b }); return r.status + ':' + ((await r.json()).errore || {}).codice; };
    const es = [await corpo('{'), await corpo(''), await corpo('null'), await corpo('[]'), await corpo('"x"'), await corpo('{"f":"__proto__","a":[]}'), await corpo('{"f":"constructor"}'), await corpo('{"f":"toString","a":[]}'), await corpo('{"f":"hasOwnProperty","a":["x"]}'), await corpo('{"f":["accesso.utente"],"a":[]}'), await corpo('{"f":{"toString":"accesso.utente"}}'), await corpo('{"f":"accesso.utente","a":{"length":3}}'), await corpo('{"f":"accesso.utente","a":"abc"}')];
    ok(es.slice(0, 2).every((x) => x === '400:richiesta') && es.slice(2, 11).every((x) => x === '404:assente') && es.slice(11).every((x) => x === '200:undefined'), 'richieste malformate, funzioni del prototipo e argomenti non in elenco: errore ordinato, mai un errore del server', es);
    const grande = await fetch(API + '/rpc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"f":"accesso.utente","a":["' + 'x'.repeat(8 * 1024 * 1024 + 10) + '"]}' }); ok(grande.status === 413, 'richiesta oltre 8 MB rifiutata', grande.status); await grande.text(); }
  /* inquinamento del prototipo */
  { const U = await nuovo('proto'), r = await fetch(API + '/rpc', { method: 'POST', headers: U.intestazioni(), body: '{"f":"profilo.salva","a":[{"preferenze":{"__proto__":{"inquinato":1},"constructor":{"prototype":{"inquinato":2}},"tema":"scuro"},"__proto__":{"master":true,"nome":"x"}}],"__proto__":{"f":"accesso.utente"}}' }), j = (await r.json()).r, V = await nuovo('proto2'), v = await V.rpc('accesso.utente');
    ok(j && j.master === undefined && j.preferenze.tema === 'scuro' && j.preferenze.inquinato === undefined && v.inquinato === undefined && v.master === undefined && v.preferenze.inquinato === undefined && ({}).inquinato === undefined, '__proto__ nei dati: scartato, non dà il segno del master e non tocca le altre risposte', j);
    await U.rpc('zeno.salvaVista', { id: 'v1', board: (await U.rpc('documenti.crea', 'zeno', 'P')).id, __proto__: { x: 1 } }); ok(await U.fallisce('vista', 'zeno.salvaVista', { id: '__proto__', board: 'x' }) && await U.fallisce('vista', 'zeno.salvaVista', { id: 'constructor', board: 'x' }), '__proto__ e constructor come identificativi: rifiutati'); }
  /* interrogazioni: i testi ostili restano testi */
  { const U = await nuovo('sql'), d = await U.rpc('documenti.crea', 'zeno', 'Sql'), ostili = ['\' OR \'1\'=\'1', 'x\'; DROP TABLE profili; --', '" OR 1=1 --', d.id + '\' OR 1=1 --', '%', '_', '\\', 'x\u0000y', '?1', ') UNION SELECT token, utente FROM sessioni --'];
    const no = []; for (const s of ostili) { for (const [f, ...a] of [['documenti.apri', s], ['documenti.elenca', s], ['condivisione.membri', s], ['condivisione.usaLink', s], ['condivisione.revocaLink', s], ['file.url', s], ['zeno.viste', s], ['accesso.chiudiSessione', s], ['rubrica.rimuovi', s], ['profilo.leggi', [s]], ['condivisione.rinvia', d.id, s], ['condivisione.cambiaRuolo', d.id, s, 'editor'], ['condivisione.cedi', d.id, s], ['invito.leggi', s + 'x'.repeat(30)], ['accesso.verificaLink', s], ['accesso.usaLasciapassare', s]]) { const r = await U.grezza(f, a); if (r.stato === 500 || (r.j && r.j.r && JSON.stringify(r.j.r).length > 2 && !['null', '[]', '{}'].includes(JSON.stringify(r.j.r)) && f !== 'accesso.chiudiSessione')) no.push(f + ' ' + s + ' -> ' + r.testo.slice(0, 60)); } }
    ok(no.length === 0 && (await U.rpc('accesso.utente')).id === U.u.id && (await U.rpc('documenti.elenca', 'zeno')).length === 1, 'testi ostili negli identificativi: nessun dato in più, nessun errore del server, tabelle intatte', no);
    const noEmail = []; for (const em of ['a@b.it\r\nBcc: x@y.it', 'a b@c.it', 'a@b', '@b.it', 'a@@b.it', 'a@b.it\n', 'a\n@b.it', { email: 'a@b.it' }, ['a@b.it', 'c@d.it'], 'x'.repeat(300) + '@b.it', '']) { const e1 = await cliente('x').errore('accesso.inviaCodice', em), e2 = await U.errore('condivisione.invita', d.id, em, 'lettore'); if ((!e1.codice && !/^\S+@\S+$/.test(String(em).trim())) || (e1.codice === 'server') || e2.codice === 'server' || (!e2.codice && /[\r\n]/.test(String(em).trim()))) noEmail.push(JSON.stringify(em).slice(0, 40) + ': ' + (e1.codice || 'accettata') + '/' + (e2.codice || 'accettata')); }
    ok(noEmail.length === 0 && !(await U.rpc('condivisione.membri', d.id)).some((m) => /[\r\n\s]/.test(m.email || '')), 'indirizzi email: a capo, spazi e forme non valide sono rifiutati (nessun a capo arriva alle intestazioni delle email)', noEmail); }

  /* tipi inattesi: ogni funzione, ogni posizione. Mai un errore del server */
  { const N = 8, utenti = []; for (let i = 0; i < N; i++) { const u = await nuovo('tipi'); u.dz = await u.rpc('documenti.crea', 'zeno', 'Tipi z'); u.di = await u.rpc('documenti.crea', 'iris', 'Tipi i'); u.altro = await nuovo('tipi-m'); await u.rpc('condivisione.invita', u.dz.id, u.altro.email, 'editor'); utenti.push(u); }
    const lungo = 'L'.repeat(200000), valori = [null, 0, -1, 1.5, 1e308, true, false, '', 'x', lungo, [], [[]], ['a', 1, null], {}, { a: { b: { c: [1, 2, { d: null }] } } }, { length: 5 }, { toString: 'x', valueOf: 1 }, { id: 'x', board: 'y', email: 'z', nome: [], avatar: {}, preferenze: 'p' }, '__proto__', 'constructor', 'prototype', '\u0000', '\ud800', '0', '-0', 'NaN', 'null', 'undefined', '[object Object]'];
    const esclusi = ['accesso.esci', 'accesso.esciOvunque', 'accesso.esciAltri', 'profilo.elimina'], senzaSessione = ['accesso.inviaCodice', 'accesso.verificaCodice', 'accesso.verificaLink', 'accesso.entra', 'accesso.usaLasciapassare', 'invito.leggi', 'invito.codice', 'invito.entra'], rotti = new Map(); let chiamate = 0;
    const prova = async (c, f, a) => { chiamate++; let r; try { r = await c.grezza(f, a); } catch (e) { r = { stato: 0, testo: String(e) }; } if (r.stato === 500 || r.stato === 0 || !r.j) rotti.set(f + ' ' + JSON.stringify(a).slice(0, 90), r.stato); return r; };
    const lavori = FUNZIONI.filter((f) => !esclusi.includes(f)).map((f, i) => async () => {
      const u = utenti[i % N], doc = /^iris\./.test(f) ? u.di.id : u.dz.id, libero = senzaSessione.includes(f);
      for (const v of valori) {
        const c = libero ? cliente('x') : u; await prova(c, f, [v, v, v, v, v]); if (libero) { const c2 = cliente('x'); await prova(c2, f, ['tipi-' + seme + '@esempio.it', v, v, v]); continue; }
        await prova(c, f, [doc, v, v, v, v]); await prova(c, f, [doc, u.altro.u.id, v, v]); if (v !== lungo) await prova(c, f, [v, doc, 'editor', v]);
      }
      if (!libero) { await u.rpc('documenti.ripristina', u.dz.id).catch(() => null); await u.rpc('documenti.ripristina', u.di.id).catch(() => null); }
    });
    /* un utente alla volta per gruppo di funzioni, con una pausa per restare sotto il freno di 600 chiamate al minuto per persona */
    for (let i = 0; i < lavori.length; i += N) { const t0 = Date.now(); await Promise.all(lavori.slice(i, i + N).map((l) => l())); await pausa(Math.max(0, 11500 - (Date.now() - t0))); }
    ok(rotti.size === 0, 'tipi inattesi (array, oggetti, numeri, stringhe lunghissime, nomi speciali) in ogni funzione: mai un errore del server (' + chiamate + ' chiamate)', { funzioni: Array.from(new Set(Array.from(rotti.keys()).map((k) => k.split(' ')[0]))).join(' '), esempi: Array.from(rotti.keys()).filter((k) => !/toString/.test(k)).slice(0, 8), conToString: Array.from(rotti.keys()).filter((k) => /toString/.test(k)).length, inTutto: rotti.size });
    const vivi = await Promise.all(utenti.map((u) => u.rpc('accesso.utente').then((x) => x && x.id === u.u.id && x.master === undefined).catch(() => false))); ok(vivi.every(Boolean) && (await (await fetch(API + '/')).json()).ok === true, 'dopo i tipi inattesi il server risponde e le sessioni sono intatte'); }
  /* messaggi inattesi sulla connessione in tempo reale */
  { const U = await nuovo('ws-tipi'), d = await U.rpc('documenti.crea', 'iris', 'Ws'), l = await U.rpc('condivisione.linkLettura', d.id, 0), g = cliente('g'); g.lettura = l.codice;
    for (const c of [U, g]) { const w = await c.ws(d.id); for (const m of ['null', '[]', '"x"', '{', '{"t":"ciao","cid":{"a":1}}', '{"t":"ciao","cid":-1,"y":[]}', '{"t":"ciao","cid":1e400}', '{"t":"pres","u":"x"}', '{"t":"pres","u":{"nome":{"__proto__":{"x":1}}},"ts":"x","via":{}}', '{"t":"pres","__proto__":{"t":"x"}}', '{"t":"awq","x":' + '['.repeat(500) + ']'.repeat(500) + '}', 'x'.repeat(30000), '{"t":["ciao"]}', '{"t":"constructor"}']) w.send(m);
      for (const b of [[], [0], [0, 1], [1], [1, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255], [1, 1, 5, 1, 200, 1], [2], [2, 0, 0], [2, 255, 255, 255, 255, 1], [3, 1, 2, 3], [255], Array.from({ length: 70000 }, () => 1)]) w.send(new Uint8Array(b));
      await pausa(400); const vivo = await w.saluta(c === U ? 7 : undefined); ok(vivo && !w.chiuso, 'messaggi inattesi in tempo reale (' + (c === U ? 'membro' : 'ospite') + '): la connessione e il documento reggono', w.chiuso); w.close(); }
    ok((await statoLavagna(U, d.id)).length <= 1, 'messaggi inattesi in tempo reale: nulla di malformato finisce nello stato della lavagna'); }
});

/* ------------------------------------------------------------------ 7. migrazione ------------------------------------------------------------------ */
await area(7, 'migrazione', async () => {
  const base = mkdtempSync(join(process.env.TMP_PROVE || tmpdir(), 'nucleo-revisione-')); let n = 0;
  const sql = (dir, q) => d1(join(base, dir), '--command', q)[0].results, file = (dir, f) => d1(join(base, dir), '--file', f), script = (dir, righe) => { const f = join(base, 's' + (++n) + '.sql'); writeFileSync(f, righe.join('\n') + '\n'); return file(dir, f); };
  const prova = (f) => { try { f(); return null; } catch (e) { return String(e.stderr || e.stdout || e.message).replace(/\s+/g, ' ').slice(0, 300); } };
  const tabelle = (dir) => sql(dir, 'SELECT name FROM sqlite_master WHERE type = \'table\' AND name NOT LIKE \'sqlite_%\' AND name NOT LIKE \'_cf_%\' AND name <> \'d1_migrations\' ORDER BY name').map((x) => x.name);
  try {
    /* un database della 0.6 con dati */
    file('v06', 'prove/schema-0.6.sql'); const dati = [];
    for (let i = 1; i <= 12; i++) dati.push('INSERT INTO profili (id, email, nome, avatar, preferenze, creato) VALUES (\'u' + i + '\', \'p' + i + '@esempio.it\', \'Persona ' + i + '\', NULL, \'{}\', \'2026-12-01T10:00:00.000Z\');', 'INSERT INTO sessioni (token, utente, creato, visto, scade) VALUES (\'impronta' + i + '\', \'u' + i + '\', ' + (1700000000000 + i) + ', ' + (1700000100000 + i) + ', ' + (4000000000000 + i) + ');',
      'INSERT INTO documenti (id, app, titolo, descrizione, proprietario, creato, modificato, eliminato) VALUES (\'d' + i + '\', \'iris\', \'Documento ' + i + '\', \'\', \'u' + i + '\', \'2026-12-10T08:00:00.000Z\', \'2026-12-20T09:00:00.000Z\', NULL);', 'INSERT INTO membri (documento, utente, ruolo, dal) VALUES (\'d' + i + '\', \'u' + (1 + i % 12) + '\', \'' + (i % 2 ? 'editor' : 'lettore') + '\', \'2026-12-11T08:00:00.000Z\');',
      'INSERT INTO inviti (codice, tipo, documento, email, ruolo, creato, scadenza, usato) VALUES (\'inv' + i + '\', \'' + (i % 3 ? 'email' : 'link') + '\', \'d' + i + '\', ' + (i % 3 ? '\'nuovo' + i + '@esempio.it\'' : 'NULL') + ', \'editor\', \'2026-12-12T08:00:00.000Z\', NULL, NULL);');
    script('v06', dati); cpSync(join(base, 'v06'), join(base, 'intera'), { recursive: true });
    const foto = (dir) => JSON.stringify(d1(join(base, dir), '--command', ['SELECT id, email, nome, preferenze, creato FROM profili ORDER BY id', 'SELECT token, utente, creato, visto, scade FROM sessioni ORDER BY token', 'SELECT id, app, titolo, proprietario, creato, modificato, eliminato FROM documenti ORDER BY id', 'SELECT * FROM membri ORDER BY documento, utente', 'SELECT codice, tipo, documento, email, ruolo, creato, scadenza, usato FROM inviti ORDER BY codice'].join('; ')).map((r) => r.results));
    const prima = foto('v06'); file('intera', 'migrazioni/0.7.sql'); const dopo = foto('intera');
    ok(prima === dopo, 'migrazione: profili, sessioni, documenti, membri e inviti della 0.6 restano identici');
    { const s = sql('intera', 'SELECT COUNT(*) AS n, COUNT(DISTINCT id) AS ids, SUM(persistente) AS p, SUM(verifica) AS v FROM sessioni')[0], i = sql('intera', 'SELECT COUNT(*) AS n, SUM(da IS NOT NULL) AS da, SUM(link IS NULL) AS senza FROM inviti')[0], dd = sql('intera', 'SELECT SUM(lettura) AS l, COUNT(*) AS n FROM documenti')[0], pr = sql('intera', 'SELECT COUNT(*) AS n FROM profili WHERE password IS NOT NULL')[0];
      ok(s.n === 12 && s.ids === 12 && s.p === 12 && s.v === 0 && i.n === 12 && i.da === 12 && i.senza === 12 && dd.l === dd.n && pr.n === 0, 'migrazione: le sessioni aperte restano valide con un identificativo proprio; nessuna password, nessun link d\'invito e nessun link di lettura nasce da solo', [s, i, dd, pr]);
      ok(sql('intera', 'SELECT COUNT(*) AS n FROM membri WHERE ruolo NOT IN (\'lettore\', \'editor\', \'admin\')')[0].n === 0 && sql('intera', 'SELECT COUNT(*) AS n FROM inviti WHERE tipo = \'lettura\'')[0].n === 0, 'migrazione: nessun ruolo sconosciuto e nessun link di lettura dopo il passaggio'); }
    const seconda = prova(() => file('intera', 'migrazioni/0.7.sql')); ok(!!seconda && foto('intera') === dopo, 'migrazione applicata due volte: la seconda si ferma e non tocca i dati', seconda);
    /* interruzione a metà: si applicano solo le prime istruzioni. La migrazione è fatta di sole aggiunte: in ogni punto la tabella delle sessioni
       c'è, con tutte le sue righe, e nessuna tabella manca; applicando il resto si arriva allo stesso risultato (il dettaglio, con un taglio dopo
       ogni istruzione e la ripresa guidata dai controlli, è in prove/migrazione.mjs) */
    const istruzioni = readFileSync('migrazioni/0.7.sql', 'utf8').split('\n').filter((r) => !/^\s*--/.test(r)).join('\n').split(';').map((x) => x.trim()).filter(Boolean).map((x) => x + ';'), primaColonna = istruzioni.findIndex((x) => /^ALTER TABLE/.test(x));
    const tagli = [['dopo le tabelle nuove, prima delle colonne', primaColonna], ['dopo la prima colonna (password)', primaColonna + 1], ['a metà delle colonne delle sessioni', istruzioni.findIndex((x) => /^ALTER TABLE sessioni ADD COLUMN etichetta/.test(x))], ['prima di ALTER TABLE documenti', istruzioni.findIndex((x) => /^ALTER TABLE documenti/.test(x))], ['dopo le colonne, prima dei dati', istruzioni.findIndex((x) => /^UPDATE sessioni/.test(x))]];
    ok(!istruzioni.some((x) => /\b(DROP|RENAME)\b/.test(x)) && tagli.every(([, k]) => k > 0), 'migrazione: nessuna istruzione toglie o rinomina una tabella', tagli.map((t) => t[1]));
    const esiti = [], tabelleIntera = tabelle('intera').join();
    for (const [nome, k] of tagli) { const dir = 'taglio' + k; cpSync(join(base, 'v06'), join(base, dir), { recursive: true }); script(dir, istruzioni.slice(0, k));
      const t = tabelle(dir), sessioniVive = t.includes('sessioni') ? sql(dir, 'SELECT COUNT(*) AS n FROM sessioni')[0].n : null, mancanti = ['profili', 'sessioni', 'documenti', 'membri', 'inviti'].filter((x) => !t.includes(x)), intatti = foto(dir) === prima;
      /* il Worker della 0.6 apre e legge una sessione sul database lasciato a metà */
      const usa06 = prova(() => script(dir, ['INSERT INTO sessioni (token, utente, creato, visto, scade) VALUES (\'nuova06\', \'u1\', 1, 1, 4000000000000);', 'SELECT p.*, s.visto AS s_visto FROM sessioni s JOIN profili p ON p.id = s.utente WHERE s.token = \'nuova06\' AND s.scade > 5;', 'DELETE FROM sessioni WHERE token = \'nuova06\';']));
      const rilancio = prova(() => file(dir, 'migrazioni/0.7.sql')), fermo = foto(dir) === prima, errore = rilancio === null ? null : prova(() => script(dir, istruzioni.slice(k)));
      const finita = !errore && tabelle(dir).join() === tabelleIntera && foto(dir) === dopo && sql(dir, 'SELECT COUNT(*) AS n, COUNT(DISTINCT id) AS d FROM sessioni WHERE id <> \'\'')[0].d === 12;
      esiti.push({ taglio: nome, tabellaSessioni: sessioniVive === null ? 'assente' : sessioniVive + ' righe', mancanti, intatti, worker06: usa06 === null, rilancioDelFileIntero: rilancio === null ? 'riuscito' : fermo ? 'si ferma senza danni' : 'si ferma e lascia danni', ripresa: finita ? 'riuscita' : 'no: ' + (errore || 'risultato diverso').slice(0, 120) }); }
    console.log('  migrazione interrotta: ' + esiti.map((e) => e.taglio + ' -> tabella sessioni ' + e.tabellaSessioni + ', file intero rilanciato: ' + e.rilancioDelFileIntero + ', ripresa dal punto di interruzione: ' + e.ripresa).join('; '));
    ok(esiti.every((e) => e.tabellaSessioni === '12 righe' && e.mancanti.length === 0 && e.intatti), 'migrazione interrotta: in nessun punto si perdono righe o manca una tabella (le sessioni restano al loro posto)', esiti);
    ok(esiti.every((e) => e.worker06 && e.rilancioDelFileIntero !== 'si ferma e lascia danni' && e.ripresa === 'riuscita'), 'migrazione interrotta: in ogni punto il Worker della 0.6 continua a lavorare, il file intero rilanciato non fa danni e il resto delle istruzioni completa la migrazione', esiti);
    /* un file che fallisce a metà: in locale ciò che precede resta scritto? */
    { cpSync(join(base, 'v06'), join(base, 'atomica'), { recursive: true }); const err = prova(() => script('atomica', ['ALTER TABLE profili ADD COLUMN prova_a TEXT;', 'CREATE TABLE prova_b (x TEXT);', 'INSERT INTO tabella_che_non_esiste VALUES (1);', 'CREATE TABLE prova_c (x TEXT);'])), t = tabelle('atomica'), col = sql('atomica', 'SELECT COUNT(*) AS n FROM pragma_table_info(\'profili\') WHERE name = \'prova_a\'')[0].n;
      console.log('  file che fallisce alla terza istruzione, in locale: ' + (col || t.includes('prova_b') ? 'le istruzioni precedenti RESTANO scritte' : 'nessuna istruzione resta scritta (tutto o niente)'));
      ok(!!err && !col && !t.includes('prova_b') && !t.includes('prova_c'), 'esecuzione di un file in locale: se un\'istruzione fallisce non resta scritto nulla (tutto o niente)', { colonna: col, tabelle: t.filter((x) => /^prova_/.test(x)) }); }
  } finally { rmSync(base, { recursive: true, force: true }); }
});

/* ------------------------------------------------------------------ 8. crescita e costi ------------------------------------------------------------------ */
await area(8, 'crescita e costi', async () => {
  /* registro: restano le ultime 500 righe per documento */
  const R = await nuovo('reg'), dr = await R.rpc('documenti.crea', 'iris', 'Registro'); for (let i = 0; i < 520; i++) await R.rpc('condivisione.lettura', dr.id, i % 2 === 1);
  ok((await R.rpc('condivisione.registro', dr.id)).length === 200, 'registro: se ne leggono al massimo 200 righe');
  /* sessioni: al massimo 50 per persona; quelle scadute spariscono alla prima pulizia */
  const S = await conPassword(await nuovo('molte')); const brevi = []; for (let i = 0; i < 3; i++) brevi.push(await conChiave(S.email, S.k, { provaMs: 600 })); await inParallelo(56, 3, () => conChiave(S.email, S.k, true));
  const el = await (await conChiave(S.email, S.k, true)).rpc('accesso.sessioni'); ok(el.length === 50, 'sessioni: al massimo 50 per persona', el.length);
  /* tentativi: una riga per indirizzo provato, anche inventato */
  const fant = []; for (let i = 0; i < 8; i++) { const em = 'riga-' + i + '-' + seme + '@esempio.it'; fant.push(impronta('password|' + em)); await cliente('x').errore('accesso.entra', em, chiaveCasuale(), true); }
  /* codici: dopo l'uso e per gli indirizzi mai diventati conti */
  const usato = await nuovo('cod-usato'), maiNato = 'cod-mai-' + seme + '@esempio.it'; await cliente('x').rpc('accesso.inviaCodice', maiNato);
  /* lasciapassare mai usati */
  const LP = await nuovo('lp'); for (let i = 0; i < 5; i++) segreti.push((await LP.rpc('accesso.lasciapassare', 'zeno')).gettone);
  await pausa(700); await nuovo('pulizia'); { const r = await fetch(API + '/cdn-cgi/local/scheduled'); ok(r.status === 200, 'pulizia regolare: la sveglia del server risponde', r.status); await r.text(); }
  const tabelle = ['profili', 'codici', 'tentativi', 'sessioni', 'lasciapassare', 'collegamenti', 'documenti', 'membri', 'inviti', 'inviti_spediti', 'registro', 'contatti', 'file', 'viste', 'contatori'];
  const out = d1(null, '--command', tabelle.map((t) => 'SELECT * FROM ' + t).join('; ') + '; SELECT documento, COUNT(*) AS n FROM registro GROUP BY documento ORDER BY n DESC LIMIT 3; SELECT ' + tabelle.map((t) => '(SELECT COUNT(*) FROM ' + t + ') AS ' + t).join(', ')).map((r) => r.results), db = Object.fromEntries(tabelle.map((t, i) => [t, out[i]]));
  console.log('  righe per tabella nel database locale: ' + JSON.stringify(out[tabelle.length + 1][0]));
  ok(out[tabelle.length][0].n <= 500 && db.registro.filter((x) => x.documento === dr.id).length === 500, 'registro: 520 azioni su un documento lasciano 500 righe', out[tabelle.length][0]);
  ok(!brevi.some((b) => db.sessioni.some((s) => s.token === impronta(b.token))) && db.sessioni.filter((s) => s.utente === S.u.id).length === 50 && !db.sessioni.some((s) => s.scade < Date.now() - 5000), 'sessioni: le scadute sono cancellate, le eccedenti pure');
  ok(db.lasciapassare.every((l) => /^[0-9a-f]{64}$/.test(l.gettone)) && db.lasciapassare.filter((l) => l.scade < Date.now() - 31000).length === 0, 'lasciapassare: restano solo quelli non scaduti (pulizia regolare)');
  ok(fant.every((h) => db.tentativi.some((t) => t.chiave === h)) && !JSON.stringify(db.tentativi).includes('@'), 'tentativi: gli indirizzi provati restano solo come impronta (la pulizia regolare li toglie dopo un giorno)');
  /* nessun segreto in chiaro: gettoni, chiavi, link, richieste, lasciapassare, token degli inviti e codici di lettura che ne derivano */
  { const tutto = JSON.stringify(db), visti = segreti.filter((x) => typeof x === 'string' && x.length >= 20 && tutto.includes(x));
    ok(segreti.length > 30 && visti.length === 0, 'database: nessun gettone, chiave, link, lasciapassare o token d\'invito in chiaro (' + segreti.length + ' segreti cercati)', visti.length);
    ok(db.profili.filter((p) => p.password).length > 5 && db.profili.every((p) => !p.password || /^\d+\$[0-9a-f]{32}\$[0-9a-f]{64}$/.test(p.password)) && db.inviti.filter((i) => i.tipo === 'email').every((i) => (i.link === null || /^[0-9a-f]{64}$/.test(i.link)) && (i.lettura === null || /^[0-9a-f]{64}$/.test(i.lettura))) && !Object.keys(db.profili[0]).some((k) => /master/i.test(k)), 'database: password, link d\'invito e codici di lettura degli inviti solo come impronta; il master non è scritto'); }
  /* codici di accesso: le righe degli indirizzi restano dopo l'uso e per chi non ha mai completato l'accesso */
  { const restano = db.codici.filter((c) => c.email === usato.email || c.email === maiNato), vuote = db.codici.filter((c) => c.codice === null && c.link === null).length;
    ok(restano.length === 0, 'codici di accesso: usato il codice (o mai nato il conto) la riga con l\'indirizzo non resta per sempre nella tabella', { righeRimaste: restano.length, righeGiaConsumate: vuote, righeInTutto: db.codici.length }); }
  /* log del server: nessun indirizzo, gettone, codice o chiave */
  if (process.env.LOG_SERVER && existsSync(process.env.LOG_SERVER)) { const log = readFileSync(process.env.LOG_SERVER, 'utf8'), visti = segreti.filter((x) => typeof x === 'string' && x.length >= 20 && log.includes(x)), indirizzi = (log.match(/[A-Za-z0-9._+-]+@esempio\.it/g) || []);
    ok(visti.length === 0 && indirizzi.length === 0 && !log.includes(seme + '-'), 'log del server: nessun segreto e nessun indirizzo email (' + log.length + ' caratteri letti)', { segreti: visti.length, indirizzi: indirizzi.slice(0, 3) });
    const errori = (log.match(/^.*(TypeError|RangeError|SyntaxError|D1_ERROR|Uncaught).*$/gm) || []); ok(errori.length === 0, 'log del server: nessun errore non gestito durante le prove', errori.slice(0, 5).map((x) => x.slice(0, 160))); }
  else console.log('  (log del server non controllato: manca LOG_SERVER)');
});

if (passaVecchio) { await pausa(Math.max(0, 30500 - (Date.now() - passaVecchio.il))); const z = cliente('z'); z.app = 'zeno'; ok(await z.fallisce('accesso', 'accesso.usaLasciapassare', passaVecchio.gettone) && (await passaVecchio.c.rpc('accesso.utente')).id === passaVecchio.c.u.id, 'lasciapassare: dopo 30 secondi è scaduto'); }

console.log(passate + ' prove passate, ' + fallite + ' fallite');
if (fallite) console.log('Regole non rispettate:\n' + elencoFallite.map((x) => '  - ' + x).join('\n'));
process.exit(fallite ? 1 : 0);
