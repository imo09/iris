/* nucleo - prove del server in locale. Avvio: `npx wrangler dev --port 8787` con .dev.vars (EMAIL_PROVA=1), poi `node prove/server.mjs`
   dalla cartella server (l'ultimo controllo legge il database locale con wrangler). */
import { pbkdf2Sync, randomBytes, createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
const API = process.env.API || 'http://localhost:8787';
let passate = 0, fallite = 0;
const ok = (cond, nome, extra) => { if (cond) passate++; else { fallite++; console.log('FALLITA: ' + nome + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); } };
const tab = () => 't' + Math.random().toString(36).slice(2, 8);
function cliente(nome) {
  const c = { token: null, tab: tab(), nome, app: 'iris', origine: 'http://localhost:8123', ip: '10.' + Math.floor(Math.random() * 250) + '.' + Math.floor(Math.random() * 250) + '.' + Math.floor(Math.random() * 250) }; /* in locale ogni cliente ha un suo indirizzo, per non incappare nel freno per IP */
  c.rpc = async (f, ...a) => {
    const r = await fetch(API + '/rpc', { method: 'POST', headers: Object.assign({ 'content-type': 'application/json', Origin: c.origine, 'CF-Connecting-IP': c.ip }, c.ua ? { 'User-Agent': c.ua } : {}, c.token ? { authorization: 'Bearer ' + c.token } : c.lettura ? { authorization: 'Lettura ' + c.lettura } : {}), body: JSON.stringify({ f, a, app: c.app || undefined, tab: c.tab }) });
    const j = await r.json(); if (j.errore) { const e = new Error(j.errore.messaggio); e.codice = j.errore.codice; e.stato = r.status; e.attesa = j.errore.attesa; throw e; } return j.r;
  };
  c.fallisce = async (codice, f, ...a) => { try { await c.rpc(f, ...a); return false; } catch (e) { return e.codice === codice ? true : (console.log('  atteso ' + codice + ', avuto ' + e.codice + ': ' + e.message), false); } };
  c.errore = async (f, ...a) => { try { await c.rpc(f, ...a); return {}; } catch (e) { return e; } };
  c.entra = async (email, resta) => { const r = await c.rpc('accesso.inviaCodice', email); const x = await c.rpc('accesso.verificaCodice', email, r.codiceProva, r.richiesta, resta); c.token = x.token; c.u = x.profilo; c.x = x; return x.profilo; };
  c.ws = (doc) => new Promise((si, no) => {
    const w = new WebSocket(API.replace(/^http/, 'ws') + '/ws/' + doc, c.lettura ? ['np-lettura', c.lettura, c.tab] : ['np', c.token, c.tab]); w.binaryType = 'arraybuffer'; w.msg = [];
    w.onmessage = (e) => w.msg.push(typeof e.data === 'string' ? (e.data === 'pong' ? { t: 'pong' } : JSON.parse(e.data)) : new Uint8Array(e.data));
    w.onopen = () => si(w); w.onerror = () => no(new Error('ws')); w.onclose = (e) => { w.chiuso = e.code; };
  });
  return c;
}
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const seme = Date.now().toString(36);
const A = cliente('A'), B = cliente('B'), C = cliente('C'), X = cliente('X');
const ea = 'a-' + seme + '@esempio.it', eb = 'b-' + seme + '@esempio.it', ec = 'c-' + seme + '@esempio.it';

/* origine e funzioni sconosciute */
{ const r = await fetch(API + '/rpc', { method: 'POST', headers: { Origin: 'https://cattivo.example', 'content-type': 'application/json' }, body: '{"f":"accesso.utente","a":[]}' }); ok(r.status === 403, 'origine non ammessa rifiutata', r.status); }
ok(await X.fallisce('assente', 'costruttore'), 'funzione sconosciuta');
ok(await X.fallisce('assente', 'constructor'), 'funzione del prototipo non raggiungibile');
ok(await X.fallisce('accesso', 'documenti.elenca', 'iris'), 'senza accesso non si elenca');
ok((await X.rpc('accesso.utente')) === null, 'utente nullo senza gettone');
ok(JSON.stringify(await X.rpc('profilo.leggi')) === '{}', 'profili vuoti senza accesso');

/* accesso */
ok(await X.fallisce('email', 'accesso.inviaCodice', 'non-una-email'), 'email non valida');
const r1 = await X.rpc('accesso.inviaCodice', ea);
ok(/^\d{6}$/.test(r1.codiceProva) && r1.attesaSec === 60, 'codice a 6 cifre', r1);
ok(await X.fallisce('attesa', 'accesso.inviaCodice', ea), 'attesa tra due codici');
ok(await X.fallisce('codice', 'accesso.verificaCodice', ea, '000000', r1.richiesta), 'codice errato');
/* un estraneo che non ha chiesto il codice non può consumarne i tentativi */
for (let i = 0; i < 7; i++) await X.fallisce('codice', 'accesso.verificaCodice', ea, '000000');
ok(await X.fallisce('codice', 'accesso.verificaCodice', ea, r1.codiceProva, 'richiesta-di-un-altro'), 'codice giusto senza la richiesta: rifiutato');
ok(await X.fallisce('codice', 'accesso.verificaCodice', 'nessuno-' + seme + '@esempio.it', '123456'), 'nessun codice attivo');
const xa = await X.rpc('accesso.verificaCodice', ea, r1.codiceProva, r1.richiesta); A.token = xa.token; A.u = xa.profilo;
ok(xa.profilo.email === ea && xa.token.length >= 40, 'accesso con codice');
ok(await X.fallisce('codice', 'accesso.verificaCodice', ea, r1.codiceProva, r1.richiesta), 'codice usato una volta sola');
{ const r = await X.rpc('accesso.inviaCodice', ea); ok(/^\d{6}$/.test(r.codiceProva), 'dopo un accesso riuscito non c\'è attesa per un nuovo codice'); }
ok((await A.rpc('accesso.utente')).id === A.u.id, 'utente dalla sessione');
{ const t = cliente('T'); const em = 't-' + seme + '@esempio.it', r = await t.rpc('accesso.inviaCodice', em); let ultimo = null; for (let i = 0; i < 5; i++) { try { await t.rpc('accesso.verificaCodice', em, '111111', r.richiesta); } catch (e) { ultimo = e.message; } } ok(/Troppi tentativi/.test(ultimo), 'cinque tentativi poi blocco', ultimo); ok(await t.fallisce('codice', 'accesso.verificaCodice', em, r.codiceProva, r.richiesta), 'dopo il blocco il codice giusto non vale'); ok((await t.rpc('accesso.verificaLink', r.linkProva)).profilo.email === em, 'dopo il blocco il link dell\'email vale ancora'); }
{ const t = cliente('L'); const em = 'l-' + seme + '@esempio.it', r = await t.rpc('accesso.inviaCodice', em); const x = await t.rpc('accesso.verificaLink', r.linkProva); ok(x.profilo.email === em, 'accesso con link'); ok(await t.fallisce('link', 'accesso.verificaLink', r.linkProva), 'link usato una volta sola'); }
await B.entra(eb);
A.u = await A.rpc('profilo.salva', { nome: 'Anna', preferenze: { tema: 'scuro' } });
ok(A.u.nome === 'Anna' && A.u.preferenze.tema === 'scuro', 'profilo salvato');
ok(await A.fallisce('avatar', 'profilo.salva', { avatar: 'javascript:alert(1)' }), 'avatar non immagine rifiutato');

/* documenti e ruoli */
const d = await A.rpc('documenti.crea', 'iris', '  Lavagna di prova  ');
ok(d.titolo === 'Lavagna di prova' && d.ruolo === 'admin' && d.titolare === true && d.lettura === true && d.proprietario === A.u.id, 'documento creato: chi lo crea ne è Admin e titolare', d);
ok(await A.fallisce('app', 'documenti.crea', 'altro', 'x'), 'app sconosciuta');
ok(await B.fallisce('permesso', 'documenti.apri', d.id), 'estraneo non apre');
ok(await B.fallisce('assente', 'documenti.apri', 'non-esiste'), 'documento assente');
ok(!(await B.rpc('profilo.leggi'))[A.u.id], 'estraneo non vede il profilo');
{ const p = (await B.rpc('profilo.leggi', [A.u.id]))[A.u.id]; ok(p && p.nome === 'Anna' && p.email === undefined, 'di un id noto solo il nome, senza email', p); }
ok(await B.fallisce('permesso', 'condivisione.invita', d.id, ec, 'editor'), 'un estraneo non invita');
ok(await A.fallisce('ruolo', 'condivisione.invita', d.id, eb, 'proprietario'), 'ruolo non invitabile');
ok((await A.rpc('condivisione.invita', d.id, eb, 'lettore')).diretto === true, 'invito diretto');
ok((await A.rpc('condivisione.invita', d.id, ec, 'editor')).diretto === false, 'invito in attesa');
{ const m = await A.rpc('condivisione.membri', d.id); ok(m.length === 3 && m[0].ruolo === 'admin' && m[0].titolare === true && m[1].ruolo === 'lettore' && m[1].titolare === undefined && m[2].inAttesa && !JSON.stringify(m).includes('proprietario'), 'elenco membri: il titolare per primo, come Admin', m); }
ok((await B.rpc('documenti.apri', d.id)).ruolo === 'lettore', 'il lettore apre');
{ const p = (await B.rpc('profilo.leggi'))[A.u.id]; ok(p && p.nome === 'Anna' && p.email === undefined, 'il collaboratore vede il nome del titolare, non l\'email', p); ok((await A.rpc('profilo.leggi'))[B.u.id].email === eb, 'il titolare vede l\'email dei suoi membri'); }
{ const m = await B.rpc('condivisione.membri', d.id); ok(m.length === 2 && m[0].email === undefined && m[1].email === eb && !m.some((x) => x.inAttesa), 'il lettore non vede email altrui né inviti in attesa', m); }
ok(await B.fallisce('permesso', 'documenti.rinomina', d.id, 'x'), 'il lettore non rinomina');
ok(await B.fallisce('permesso', 'documenti.elimina', d.id), 'il lettore non elimina');
await C.entra(ec);
ok((await C.rpc('documenti.apri', d.id)).ruolo === 'editor', 'invito attivato al primo accesso');
await C.rpc('documenti.rinomina', d.id, 'Rinominata'); await C.rpc('documenti.descrivi', d.id, 'Descrizione');
{ const l = await B.rpc('documenti.elenca', 'iris'); ok(l.length === 1 && l[0].titolo === 'Rinominata' && l[0].descrizione === 'Descrizione' && l[0].membri.length === 3 && l[0].ruolo === 'lettore', 'elenco per il lettore', l); }
ok((await B.rpc('documenti.elenca', 'zeno')).length === 0, 'elenco filtrato per app');
/* link di invito */
const D2 = cliente('D'); await D2.entra('d-' + seme + '@esempio.it');
const link = await A.rpc('condivisione.creaLink', d.id, 'lettore', 7);
ok(link.codice.length === 24 && link.scadenza, 'link creato');
ok(await C.fallisce('permesso', 'condivisione.links', d.id), 'un Editor non vede i link');
ok((await D2.rpc('condivisione.usaLink', link.codice)) === d.id && (await D2.rpc('documenti.apri', d.id)).ruolo === 'lettore', 'link usato');
await C.rpc('condivisione.usaLink', link.codice); ok((await C.rpc('documenti.apri', d.id)).ruolo === 'editor', 'il link non abbassa il ruolo');
await A.rpc('condivisione.revocaLink', link.codice); ok(await D2.fallisce('link', 'condivisione.usaLink', link.codice), 'link revocato');
await A.rpc('condivisione.rimuovi', d.id, D2.u.id, null); ok(await D2.fallisce('permesso', 'documenti.apri', d.id), 'membro rimosso');
/* rubrica */
const k = await A.rpc('rubrica.aggiungi', { email: eb.toUpperCase(), nome: 'Bruno' });
ok(k.email === eb && await A.fallisce('doppio', 'rubrica.aggiungi', { email: eb }) && await A.fallisce('email', 'rubrica.aggiungi', { email: ea }), 'rubrica: aggiunta, doppione, se stessi');
{ const l = await A.rpc('rubrica.elenca'); ok(l.length === 1 && l[0].utente === B.u.id, 'rubrica elencata', l); await B.rpc('rubrica.rimuovi', k.id); ok((await A.rpc('rubrica.elenca')).length === 1, 'un altro non rimuove il mio contatto'); await A.rpc('rubrica.rimuovi', k.id); ok((await A.rpc('rubrica.elenca')).length === 0, 'contatto rimosso'); }

/* file */
const dati = 'data:text/plain;base64,' + Buffer.from('ciao '.repeat(500000)).toString('base64');
ok(await B.fallisce('permesso', 'file.carica', d.id, dati, 'a.txt', 'text/plain'), 'il lettore non carica');
const f = await C.rpc('file.carica', d.id, dati, 'a.txt', 'text/plain');
ok(Math.abs(f.dimensione - 2500000) < 4, 'file caricato (2,5 MB, a pezzi)', f.dimensione);
ok((await B.rpc('file.url', f.id)) === dati, 'file riletto identico dal lettore');
ok(await D2.fallisce('permesso', 'file.url', f.id), 'estraneo non legge il file');
ok(await C.fallisce('peso', 'file.carica', d.id, 'data:x/y;base64,' + 'A'.repeat(7200000), 'g', ''), 'oltre 5 MB rifiutato');
ok(await C.fallisce('file', 'file.carica', d.id, 'http://esempio.it/x', 'g', ''), 'non dataURL rifiutato');
await C.rpc('file.elimina', f.id); ok((await B.rpc('file.url', f.id)) === null, 'file eliminato');

/* iris: commenti e versioni */
const cm = await B.rpc('iris.commenta', d.id, 'ogg1', ' Bello ');
ok(cm.testo === 'Bello' && cm.autore === B.u.id, 'il lettore commenta');
ok(await D2.fallisce('permesso', 'iris.commenta', d.id, 'o', 'x'), 'estraneo non commenta');
const cm2 = await C.rpc('iris.commenta', d.id, 'ogg1', 'Di C');
ok(await B.fallisce('permesso', 'iris.aggiornaCommento', d.id, cm2.id, { risolto: true }), 'il lettore non tocca i commenti altrui');
await B.rpc('iris.aggiornaCommento', d.id, cm.id, { risolto: true, autore: 'finto', id: 'altro' });
{ const l = await A.rpc('iris.commenti', d.id); ok(l.length === 2 && l[0].risolto === true && l[0].autore === B.u.id && l[0].id === cm.id, 'commento aggiornato, autore protetto', l); }
ok(await C.fallisce('permesso', 'iris.aggiornaCommento', d.id, cm.id, { eliminato: true }), 'un editor non elimina i commenti altrui');
await C.rpc('iris.aggiornaCommento', d.id, cm.id, { testo: 'riscritto', risolto: false }); await B.rpc('iris.aggiornaCommento', d.id, cm.id, { testo: 'Bello davvero' });
{ const x = (await A.rpc('iris.commenti', d.id)).find((k) => k.id === cm.id); ok(x.testo === 'Bello davvero' && x.risolto === false, 'un editor non riscrive il testo altrui, l\'autore sì', x); }
await A.rpc('iris.aggiornaCommento', d.id, cm.id, { eliminato: true }); ok((await A.rpc('iris.commenti', d.id)).length === 1, 'un Admin elimina i commenti altrui');
ok(await B.fallisce('permesso', 'iris.salvaVersione', d.id, 'json:{}', 'n'), 'il lettore non salva versioni');
const grosso = { $bin: 'A'.repeat(2500000) };
await C.rpc('iris.salvaVersione', d.id, grosso, 'Grande', true); await C.rpc('iris.salvaVersione', d.id, 'json:{"a":1}', 'Piccola');
{ const l = await B.rpc('iris.versioni', d.id); ok(l.length === 2 && l[0].nota === 'Piccola' && l[1].automatica === true && l[0].stato === undefined, 'versioni elencate, la più recente prima', l); const v = await B.rpc('iris.leggiVersione', d.id, l[1].id); ok(v.stato.$bin.length === 2500000, 'versione grande riletta'); }
for (let i = 0; i < 31; i++) await C.rpc('iris.salvaVersione', d.id, 'json:' + i, 'v' + i);
{ const l = await A.rpc('iris.versioni', d.id); ok(l.length === 31 && l.filter((v) => !v.automatica).length === 30 && l.some((v) => v.automatica), 'restano le ultime 30 manuali, senza far uscire le automatiche', l.length); }

/* tempo reale */
const wa = await A.ws(d.id), wb = await B.ws(d.id), wc = await C.ws(d.id);
ok(wa.protocol === 'np', 'sottoprotocollo confermato');
{ let rif = false; try { await D2.ws(d.id); } catch (e) { rif = true; } ok(rif, 'estraneo non apre il tempo reale'); }
wa.send(JSON.stringify({ t: 'ciao', cid: 11, y: true })); wb.send(JSON.stringify({ t: 'ciao', cid: 22, y: true })); wc.send(JSON.stringify({ t: 'ciao', cid: 33, y: true })); await pausa(300);
ok(wa.msg.length === 1 && wa.msg[0].t === 'pronto' && wa.msg[0].n === 0, 'stato iniziale vuoto', wa.msg);

const aw = (cid) => new Uint8Array([1, 1, cid, 0, 2, 123, 125]); /* presenza valida: un client, il suo identificativo, orologio, stato {} */
wa.send(new Uint8Array([0, 1, 2, 3])); wb.send(new Uint8Array([0, 9, 9])); wc.send(aw(33)); wc.send(aw(11)); wc.send(new Uint8Array([1, 7])); wa.send('ping'); await pausa(300);
ok(wb.msg.some((m) => m instanceof Uint8Array && m.join() === '0,1,2,3') && wc.msg.some((m) => m instanceof Uint8Array && m.join() === '0,1,2,3'), 'aggiornamento inoltrato agli altri');
ok(!wa.msg.some((m) => m instanceof Uint8Array && m[0] === 0), 'non torna a chi lo manda');
ok(wb.msg.some((m) => m.t === 'rifiuto') && !wa.msg.some((m) => m instanceof Uint8Array && m.join() === '0,9,9'), 'il lettore non modifica la lavagna');
ok(wa.msg.some((m) => m instanceof Uint8Array && m.join() === aw(33).join()), 'presenza inoltrata');
ok(!wa.msg.some((m) => m instanceof Uint8Array && (m.join() === aw(11).join() || m.join() === '1,7')), 'presenza a nome di un altro o malformata scartata');
{ const w = await C.ws(d.id); w.send(JSON.stringify({ t: 'ciao', cid: 11 })); await pausa(200); ok(w.msg.some((m) => m.t === 'rifiuto'), 'identificativo di presenza altrui non si può prendere'); w.close(); await pausa(100); }
ok(wa.msg.some((m) => m.t === 'pong'), 'battito con risposta automatica');
wb.send(JSON.stringify({ t: 'pres', doc: d.id, tab: 'finta', u: { id: A.u.id, nome: 'Finto' } })); await pausa(200);
{ const p = wa.msg.find((m) => m.t === 'pres'); ok(p && p.u.id === B.u.id && p.tab === B.tab, 'presenza: identità imposta dal server', p); }
/* nuova connessione: riceve lo stato; poi copia compatta */
const wa2 = await A.ws(d.id); wa2.send(JSON.stringify({ t: 'ciao', cid: 12, y: true })); await pausa(300);
{ const p = wa2.msg.find((m) => m.t === 'pronto'); ok(p && p.n === 1 && wa2.msg[0].join() === '0,1,2,3', 'stato inviato a chi entra', wa2.msg); 
  const c = new Uint8Array(8); c[0] = 2; new DataView(c.buffer).setUint32(1, p.seq); c.set([5, 5, 5], 5); wb.send(c); wa2.send(c); await pausa(200); }
wa.send(new Uint8Array([0, 4, 4])); await pausa(200);
const wa3 = await A.ws(d.id); wa3.send(JSON.stringify({ t: 'ciao', cid: 13, y: true })); await pausa(300);
{ const p = wa3.msg.find((m) => m.t === 'pronto'); ok(wa3.msg[0].join() === '0,5,5,5' && wa3.msg[1].join() === '0,4,4' && p.n === 1, 'copia compatta più aggiornamenti successivi', wa3.msg); }
wa3.close(); await pausa(300); ok(wa.msg.some((m) => m.t === 'via' && m.cid === 13), 'uscita annunciata agli altri');
{ const grande = new Uint8Array(2600001); grande[0] = 0; for (let i = 1; i < grande.length; i++) grande[i] = i % 251; wa.send(grande); await pausa(900); const w = await A.ws(d.id); w.send(JSON.stringify({ t: 'ciao', cid: 14, y: true })); await pausa(900);
  const g = w.msg.find((m) => m instanceof Uint8Array && m.length === grande.length); ok(g && g[1] === 1 && g[2600000] === grande[2600000] && wc.msg.some((m) => m instanceof Uint8Array && m.length === grande.length), 'aggiornamento da 2,6 MB conservato a pezzi e inoltrato');
  const p = w.msg.find((m) => m.t === 'pronto'), c = new Uint8Array(8); c[0] = 2; new DataView(c.buffer).setUint32(1, p.seq); c.set([6, 6, 6], 5); w.send(c); await pausa(300); w.close();
  const w2 = await A.ws(d.id); w2.send(JSON.stringify({ t: 'ciao', cid: 15, y: true })); await pausa(500); ok(w2.msg.filter((m) => m instanceof Uint8Array).length === 1 && w2.msg[0].join() === '0,6,6,6', 'la copia compatta toglie anche i pezzi', w2.msg.length); w2.close(); }
/* eventi dai dati e cambio di ruolo */
wa.msg.length = 0; wb.msg.length = 0; wc.msg.length = 0;
await C.rpc('iris.commenta', d.id, 'o', 'evento'); await pausa(200);
ok(wa.msg.some((m) => m.t === 'dati' && m.cosa === 'iris-commenti') && !wc.msg.some((m) => m.t === 'dati'), 'evento ai collegati, non a chi lo causa');
await A.rpc('condivisione.cambiaRuolo', d.id, B.u.id, 'editor'); await pausa(300);
wb.msg.length = 0; wb.send(new Uint8Array([0, 8, 8])); await pausa(200);
ok(!wb.msg.some((m) => m.t === 'rifiuto') && wc.msg.some((m) => m instanceof Uint8Array && m.join() === '0,8,8'), 'ruolo aggiornato sulla connessione aperta');
await A.rpc('condivisione.rimuovi', d.id, B.u.id, null); await pausa(400);
ok(wb.chiuso === 4403, 'connessione chiusa a chi perde l\'accesso', wb.chiuso);
[wa, wa2, wc].forEach((w) => w.close());

/* zeno */
const z = await A.rpc('documenti.crea', 'zeno', 'Board'); await A.rpc('condivisione.invita', z.id, eb, 'lettore'); await A.rpc('condivisione.invita', z.id, ec, 'editor');
const ops = [{ t: 'crea', tab: 'gruppi', dati: { id: 'g1', nome: 'Gruppo', ordine: 1 } },
  { t: 'crea', tab: 'colonne', dati: { id: 'c-st', nome: 'Stato', tipo: 'stato', ordine: 1, opzioni: [{ id: 'da', nome: 'Da fare' }, { id: 'ok', nome: 'Fatto', fatto: true }] } },
  { t: 'crea', tab: 'colonne', dati: { id: 'c-chi', nome: 'Owner', tipo: 'persona', ordine: 2 } },
  { t: 'crea', tab: 'elementi', dati: { id: 'e1', gruppo: 'g1', nome: 'Uno', ordine: 1 } }, { t: 'crea', tab: 'elementi', dati: { id: 'e2', gruppo: 'g1', nome: 'Due', ordine: 2 } },
  { t: 'cella', el: 'e1', col: 'c-st', v: 'ok' }, { t: 'cella', el: 'e1', col: 'c-chi', v: [B.u.id] }];
{ const e = await A.rpc('zeno.applica', z.id, ops); ok(e.rifiutate.length === 0 && e.conflitti.length === 0 && e.celle['e1|c-st'].ver === 1, 'operazioni applicate', e); }
{ const b = await B.rpc('zeno.carica', z.id); ok(Object.keys(b.elementi).length === 2 && b.celle['e1|c-st'].v === 'ok' && b.storico.length === 2 && b.elementi.e1.da === A.u.id, 'board riletta dal lettore', b); }
{ const e = await B.rpc('zeno.applica', z.id, [{ t: 'cella', el: 'e2', col: 'c-st', v: 'ok' }, { t: 'crea', tab: 'commenti', dati: { id: 'k1', elemento: 'e1', testo: 'nota', autore: 'finto' } }, { t: 'crea', tab: 'elementi', dati: { id: 'e9', gruppo: 'g1', nome: 'No' } }]); ok(e.rifiutate.length === 2, 'il lettore può solo commentare', e); }
{ const b = await A.rpc('zeno.carica', z.id); ok(b.commenti.k1 && b.commenti.k1.autore === B.u.id && !b.elementi.e9 && !b.celle['e2|c-st'], 'commento del lettore con autore vero'); }
{ const e = await B.rpc('zeno.applica', z.id, [{ t: 'crea', tab: 'commenti', dati: { id: 'k1', testo: 'sovrascritto' } }]); ok(e.rifiutate.length === 0, 'riscrivere il proprio commento è un aggiornamento'); }
{ await C.rpc('zeno.applica', z.id, [{ t: 'crea', tab: 'commenti', dati: { id: 'k2', testo: 'di C' } }]); const e = await B.rpc('zeno.applica', z.id, [{ t: 'crea', tab: 'commenti', dati: { id: 'k2', testo: 'rubato' } }, { t: 'agg', tab: 'commenti', id: 'k2', dati: { testo: 'rubato' } }]); ok(e.rifiutate.length === 2 && (await A.rpc('zeno.carica', z.id)).commenti.k2.testo === 'di C', 'il lettore non sovrascrive i commenti altrui', e); }
{ const e1 = await C.rpc('zeno.applica', z.id, [{ t: 'cella', el: 'e1', col: 'c-st', v: 'da', base: 1 }]); const e2 = await A.rpc('zeno.applica', z.id, [{ t: 'cella', el: 'e1', col: 'c-st', v: 'ok', base: 1 }]); ok(e1.celle['e1|c-st'].ver === 2 && e2.conflitti.length === 1 && e2.conflitti[0].attuale.v === 'da', 'conflitto sulla stessa cella', e2); const e3 = await A.rpc('zeno.applica', z.id, [{ t: 'cella', el: 'e1', col: 'c-st', v: 'ok', base: 1, forza: true }]); ok(e3.celle['e1|c-st'].ver === 3, 'forzatura dopo il conflitto'); }
{ const av = await B.rpc('zeno.avanzamento', z.id); ok(av.board.totali === 2 && av.board.completati === 1 && av.board.percentuale === 50, 'avanzamento', av); }
{ const m = await B.rpc('zeno.mie'); ok(m.length === 1 && m[0].elemento === 'e1' && m[0].boardTitolo === 'Board' && m[0].stato.id === 'ok', 'le mie attività', m); ok((await C.rpc('zeno.mie')).length === 0, 'nessuna attività per chi non è assegnato'); }
{ await A.rpc('zeno.applica', z.id, [{ t: 'agg', tab: 'elementi', id: 'e2', dati: { nome: 'Due bis', id: 'cambiato' } }]); const b = await A.rpc('zeno.carica', z.id); ok(b.elementi.e2.nome === 'Due bis' && b.elementi.e2.id === 'e2' && b.storico.some((s) => s.col === 'nome'), 'aggiornamento e storico del nome'); }
{ const cattivi = [{ t: 'crea', tab: 'gruppi', dati: { id: 'g"><img src=x onerror=1>', nome: 'x' } }, { t: 'crea', tab: 'elementi', dati: { id: '__proto__', nome: 'x' } }, { t: 'crea', tab: 'elementi', dati: { id: 'constructor', nome: 'x' } }, { t: 'crea', tab: 'colonne', dati: { id: 'cx', tipo: 'stato" onclick="x', nome: 'x' } }, { t: 'crea', tab: 'gruppi', dati: { id: 'gx', colore: 'red;background:url(x)' } }, { t: 'crea', tab: 'colonne', dati: { id: 'cy', tipo: 'stato', opzioni: 5 } }, { t: 'cella', el: 'e1"x', col: 'c-st', v: 1 }, null, { t: 'boh' }];
  const e = await A.rpc('zeno.applica', z.id, cattivi); ok(e.rifiutate.length === cattivi.length, 'identificativi e campi pericolosi rifiutati', e.rifiutate.length);
  const grezza = await fetch(API + '/rpc', { method: 'POST', headers: { 'content-type': 'application/json', Origin: 'http://localhost:8123', authorization: 'Bearer ' + A.token }, body: '{"f":"zeno.applica","a":["' + z.id + '",[{"t":"crea","tab":"commenti","dati":{"id":"kp","testo":"x","__proto__":{"inquinato":1}}}]]}' });
  ok(grezza.status === 200, 'chiave __proto__ nei dati: richiesta accettata e chiave scartata'); const b = await A.rpc('zeno.carica', z.id); ok(b.commenti.kp && b.commenti.kp.inquinato === undefined && !Object.keys(b.elementi).some((k) => k === 'constructor' || k === '__proto__'), 'la board resta leggibile e pulita', Object.keys(b.commenti));
  await A.rpc('zeno.applica', z.id, [{ t: 'cella', el: 'e2', col: 'c-chi', v: 7 }, { t: 'crea', tab: 'elementi', dati: { id: 'e3', gruppo: 'g1', nome: 'Tre', padre: 'constructor' } }]); ok((await B.rpc('zeno.avanzamento', z.id)).board.totali === 2 && Array.isArray(await B.rpc('zeno.mie')), 'valori strani non rompono avanzamento e attività');
  const e2 = await B.rpc('zeno.applica', z.id, []); const m1 = (await A.rpc('documenti.apri', z.id)).modificato; await B.rpc('zeno.applica', z.id, [{ t: 'cella', el: 'e2', col: 'c-st', v: 'ok' }]); ok((await A.rpc('documenti.apri', z.id)).modificato === m1, 'operazioni rifiutate non toccano la data di modifica'); }
ok(await A.fallisce('formato', 'zeno.importa', z.id, { gruppi: { 'g<x>': { id: 'g<x>' } } }), 'importazione con identificativi non validi rifiutata');
ok(await C.fallisce('permesso', 'zeno.importa', z.id, {}), 'un Editor non importa: serve un Admin');
await A.rpc('zeno.importa', z.id, { gruppi: { g: { id: 'g', nome: 'Nuovo' } }, elementi: {}, celle: {}, storico: [{ x: 1 }], altro: 1 });
{ const b = await A.rpc('zeno.carica', z.id); ok(Object.keys(b.gruppi).join() === 'g' && b.storico.length === 0 && Object.keys(b.celle).length === 0 && b.altro === undefined, 'board importata', b); }
await B.rpc('zeno.salvaVista', { id: 'v1', board: z.id, nome: 'Mia' }); await B.rpc('zeno.salvaVista', { id: 'v1', board: z.id, nome: 'Mia 2' });
ok(await D2.fallisce('permesso', 'zeno.salvaVista', { id: 'vx', board: z.id }) && await B.fallisce('assente', 'zeno.salvaVista', { id: 'vx', board: 'non-esiste' }), 'viste solo su board accessibili');
{ const v = await B.rpc('zeno.viste', z.id); ok(v.length === 1 && v[0].nome === 'Mia 2' && (await C.rpc('zeno.viste', z.id)).length === 0, 'viste personali'); await B.rpc('zeno.eliminaVista', 'v1'); ok((await B.rpc('zeno.viste', z.id)).length === 0, 'vista eliminata'); }
/* le viste salvate tornano sempre nell'ordine in cui sono state salvate (non per identificativo); una vista salvata di nuovo va in fondo, come nell'adattatore locale */
{ const nomi = async () => (await B.rpc('zeno.viste', z.id)).map((v) => v.nome).join(); for (const [id, nome] of [['v-m', 'Prima'], ['v-a', 'Seconda'], ['v-z', 'Terza'], ['v-b', 'Quarta']]) await B.rpc('zeno.salvaVista', { id, board: z.id, nome });
  const letture = []; for (let i = 0; i < 5; i++) letture.push(await nomi()); ok(letture.every((x) => x === 'Prima,Seconda,Terza,Quarta'), 'viste salvate: nell\'ordine di salvataggio, uguale a ogni lettura', letture[0]);
  await B.rpc('zeno.salvaVista', { id: 'v-a', board: z.id, nome: 'Seconda bis' }); await B.rpc('zeno.eliminaVista', 'v-m'); await B.rpc('zeno.salvaVista', { id: 'v-m', board: z.id, nome: 'Prima' });
  ok(await nomi() === 'Terza,Quarta,Seconda bis,Prima' && (await B.rpc('zeno.viste', z.id)).length === 4, 'una vista salvata di nuovo, o eliminata e ripristinata, va in fondo', await nomi()); for (const id of ['v-m', 'v-a', 'v-z', 'v-b']) await B.rpc('zeno.eliminaVista', id); }
{ const l = []; for (let i = 0; i < 3; i++) l.push((await A.rpc('documenti.elenca', 'zeno')).find((x) => x.id === z.id).membri.join()); ok(l.every((x) => x === [A.u.id, B.u.id, C.u.id].join()), 'elenco dei documenti: le persone nell\'ordine in cui sono entrate, il titolare per primo', l[0]); }
/* eventi zeno via tempo reale, senza Yjs */
{ const w1 = await A.ws(z.id), w2 = await C.ws(z.id); w1.send(JSON.stringify({ t: 'ciao' })); await pausa(200); ok(w1.msg.some((m) => m.t === 'pronto'), 'pronto anche senza lavagna'); await C.rpc('zeno.applica', z.id, [{ t: 'crea', tab: 'elementi', dati: { id: 'e5', gruppo: 'g', nome: 'E' } }]); await pausa(200); ok(w1.msg.some((m) => m.cosa === 'zeno') && !w2.msg.some((m) => m.cosa === 'zeno'), 'evento zeno agli altri collegati'); w1.close(); w2.close(); }

/* cestino e uscita */
await A.rpc('documenti.elimina', d.id); ok((await A.rpc('documenti.apri', d.id)).eliminato, 'nel cestino'); await A.rpc('documenti.ripristina', d.id); ok(!(await A.rpc('documenti.apri', d.id)).eliminato, 'ripristinato');
ok(await A.fallisce('esiste', 'condivisione.invita', z.id, ec, 'editor') && await A.fallisce('esiste', 'condivisione.invita', z.id, ec, 'lettore') && await A.fallisce('esiste', 'condivisione.invita', z.id, ea, 'admin'), 'invitare chi è già nel documento con ruolo uguale o superiore: rifiutato');
await A.rpc('documenti.elimina', z.id);
ok(await C.fallisce('cestino', 'zeno.applica', z.id, [{ t: 'crea', tab: 'elementi', dati: { id: 'e7', nome: 'x' } }]) && await A.fallisce('cestino', 'documenti.rinomina', z.id, 'x') && (await C.rpc('zeno.carica', z.id)).gruppi.g, 'nel cestino il documento si legge ma non si modifica');
ok(await C.fallisce('permesso', 'documenti.distruggi', z.id) && await A.fallisce('cestino', 'documenti.distruggi', d.id), 'distruggere: solo il titolare e solo dal cestino');
ok(await A.fallisce('permesso', 'condivisione.esci', z.id), 'il titolare non esce dal proprio documento');
await C.rpc('condivisione.esci', z.id); ok(await C.fallisce('permesso', 'documenti.apri', z.id), 'un membro esce da solo dal documento');
{ const fz = await A.rpc('file.carica', d.id, 'data:text/plain;base64,QQ==', 'a', 'text/plain'); const wz = await C.ws(d.id); wz.send(JSON.stringify({ t: 'ciao', cid: 77 })); await pausa(200); await A.rpc('documenti.elimina', d.id); await A.rpc("documenti.distruggi", d.id); await pausa(900);
  ok(wz.chiuso === 4403 && await A.fallisce('assente', 'documenti.apri', d.id) && (await A.rpc('file.url', fz.id)) === null, 'documento distrutto: connessioni chiuse, scheda e file spariti', { chiuso: wz.chiuso || null, stato: wz.readyState, msg: wz.msg.slice(-3), apri: await A.fallisce('assente', 'documenti.apri', d.id) });
  const d3 = await A.rpc('documenti.crea', 'iris', 'Dopo'); ok((await A.rpc('iris.commenti', d3.id)).length === 0 && (await A.rpc('iris.versioni', d3.id)).length === 0, 'un documento nuovo parte vuoto'); }
/* la connessione aperta cade quando la sessione finisce (qui il ricontrollo è forzato dall'attesa breve del server di prova) */
{ const s2 = cliente('S'); await s2.entra('s-' + seme + '@esempio.it'); const ds = await s2.rpc('documenti.crea', 'iris', 'S'); const tok = s2.token; await s2.rpc('accesso.esciOvunque'); ok(await s2.fallisce('accesso', 'documenti.apri', ds.id), 'esci ovunque chiude la sessione'); let rif = false; try { await s2.ws(ds.id); } catch (e) { rif = true; } ok(rif && tok.length > 40, 'senza sessione il tempo reale non si apre'); }
{ const e1 = cliente('E'); const em = 'e-' + seme + '@esempio.it'; await e1.entra(em); const de = await e1.rpc('documenti.crea', 'zeno', 'Da eliminare'); await e1.rpc('zeno.applica', de.id, [{ t: 'crea', tab: 'gruppi', dati: { id: 'g', nome: 'G' } }]); await e1.rpc('condivisione.invita', de.id, eb, 'editor'); await e1.rpc('rubrica.aggiungi', { email: eb });
  ok(await e1.fallisce('conferma', 'profilo.elimina', 'altra@esempio.it'), 'eliminare il conto chiede la propria email'); await e1.rpc('profilo.elimina', em.toUpperCase());
  ok(await e1.fallisce('accesso', 'documenti.elenca', 'zeno') && await B.fallisce('assente', 'documenti.apri', de.id), 'conto eliminato: sessione chiusa e documenti spariti'); await e1.entra(em); ok((await e1.rpc('documenti.elenca', 'zeno')).length === 0 && e1.u.nome === '', 'rientrando con la stessa email il conto è nuovo e vuoto'); }
await A.rpc('accesso.esci'); ok(await A.fallisce('accesso', 'documenti.elenca', 'iris'), 'dopo l\'uscita la sessione non vale');

/* ---------------------------------------------------------------------------------------------
   0.7 - password, sessioni brevi, dispositivi collegati, lasciapassare tra le app
   --------------------------------------------------------------------------------------------- */
/* la chiave che il browser ricava dalla password: PBKDF2-SHA-256, 600.000 giri, sale dall'email. Il server vede solo questa */
const chiaveDi = (email, password) => pbkdf2Sync(password, 'nucleo-nautargo:' + email.trim().toLowerCase(), 600000, 32, 'sha256').toString('hex');
const chiaveCaso = () => randomBytes(32).toString('hex'), impronta = (t) => createHash('sha256').update(t).digest('hex');
const UA = { chrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1', firefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0', android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36', mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15' };
const segreti = []; /* tutto ciò che non deve mai comparire in chiaro nel database */
const nuovo = (nome, ua, app) => Object.assign(cliente(nome), ua ? { ua } : {}, app ? { app } : {});
/* un conto nuovo con la password già impostata */
const conto = async (nome) => { const c = nuovo(nome), email = nome.toLowerCase() + '-' + seme + '@esempio.it', k = chiaveCaso(); await c.entra(email); await c.rpc('accesso.impostaPassword', k); segreti.push(k, c.token); return { c, email, k }; };
const conPassword = async (email, k, resta, ua, app) => { const c = nuovo('p', ua, app), x = await c.rpc('accesso.entra', email, k, resta); c.token = x.token; c.u = x.profilo; c.x = x; segreti.push(x.token); return c; };
const fantasma = 'fantasma-' + seme + '@esempio.it';
/* come fanno le app, appena aperta la connessione si presenta */
const collega = async (c, doc) => { const w = await c.ws(doc); w.send(JSON.stringify({ t: 'ciao' })); return w; };

/* il lasciapassare che deve scadere si chiede subito e si prova in fondo, passati i 30 secondi */
const LP = await conto('LP'); const gScaduto = (await LP.c.rpc('accesso.lasciapassare', 'zeno')).gettone, gScadutoIl = Date.now(); segreti.push(gScaduto);

/* password: impostarla, entrare, nessuna differenza tra conto inesistente, conto senza password e password sbagliata */
const ep = 'p-' + seme + '@esempio.it', kp = chiaveDi(ep, 'una password lunga'), kp2 = chiaveDi(ep, 'un\'altra password'); segreti.push(kp, kp2);
const P = nuovo('P', UA.chrome); await P.entra(ep, true);
ok(/^[0-9a-f]{64}$/.test(kp) && kp !== kp2 && kp === chiaveDi(' ' + ep.toUpperCase() + ' ', 'una password lunga'), 'la chiave derivata nel browser: 64 cifre esadecimali, email normalizzata');
ok(P.x.haPassword === false && P.x.profilo.haPassword === false && (await P.rpc('accesso.utente')).haPassword === false, 'senza password: lo dicono la risposta di accesso e il profilo', P.x);
const eNo = await nuovo('x').errore('accesso.entra', fantasma, kp, true), eSenza = await nuovo('x').errore('accesso.entra', ep, kp, true);
ok(eNo.codice === 'credenziali' && eNo.stato === 401 && eNo.message === 'Email o password non corretti' && eSenza.codice === eNo.codice && eSenza.message === eNo.message && eSenza.stato === eNo.stato, 'conto inesistente e conto senza password: lo stesso errore', [eNo.codice, eSenza.codice]);
{ const x = nuovo('x'); ok(await x.fallisce('credenziali', 'accesso.entra', ep, 'una password lunga', true) && await x.fallisce('credenziali', 'accesso.entra', ep, kp.toUpperCase(), true) && await x.fallisce('credenziali', 'accesso.entra', 'non-una-email', kp, true) && await x.fallisce('credenziali', 'accesso.entra', ep) && await x.fallisce('credenziali', 'accesso.entra', ep, { a: 1 }), 'chiave o email malformate: lo stesso errore'); }
ok(await nuovo('x').fallisce('accesso', 'accesso.impostaPassword', kp) && await P.fallisce('password', 'accesso.impostaPassword', 'corta') && await P.fallisce('password', 'accesso.impostaPassword') && await P.fallisce('password', 'accesso.impostaPassword', kp + 'a'), 'impostare la password: serve la sessione e una chiave valida');
const Pb = nuovo('Pb', UA.iphone); await Pb.entra(ep);
{ const r = await P.rpc('accesso.impostaPassword', kp); ok(r.ok === true && r.avvisoProva && r.avvisoProva.a === ep && /password/.test(r.avvisoProva.oggetto), 'password impostata senza quella attuale (il conto non ne aveva), con email di avviso', r); }
ok((await P.rpc('accesso.utente')).haPassword === true && (await P.rpc('profilo.salva', { nome: 'Piera' })).haPassword === true, 'il profilo dice che la password c\'è');
ok((await Pb.rpc('accesso.utente')) === null && (await P.rpc('accesso.utente')).id === P.u.id, 'impostare la password chiude le altre sessioni, non questa');
const P3 = await conPassword(' ' + ep.toUpperCase() + ' ', kp, false, UA.firefox);
ok(P3.x.token.length >= 40 && P3.x.profilo.id === P.u.id && P3.x.haPassword === true && P3.x.profilo.haPassword === true && P3.x.profilo.password === undefined && Object.keys(P3.x).sort().join() === 'haPassword,profilo,token', 'accesso con la password: stessa risposta dell\'accesso con il codice', P3.x);
ok((await P.rpc('accesso.utente')).id === P.u.id, 'un accesso nuovo non chiude gli altri');
{ const e = await nuovo('x').errore('accesso.entra', ep, kp2, true); ok(e.codice === 'credenziali' && e.message === eNo.message && e.stato === eNo.stato && e.attesa === undefined, 'password sbagliata: lo stesso errore del conto inesistente', e.codice); }
/* cambiarla: serve quella attuale, tranne nei dieci minuti dopo un accesso con il codice */
ok(await P3.fallisce('credenziali', 'accesso.impostaPassword', kp2) && await P3.fallisce('credenziali', 'accesso.impostaPassword', kp2, 'boh') && await P3.fallisce('credenziali', 'accesso.impostaPassword', kp2, kp2), 'cambiare la password da una sessione nata con la password: serve quella attuale, giusta');
ok((await P3.rpc('accesso.impostaPassword', kp2, kp)).ok === true && (await P.rpc('accesso.utente')) === null && (await P3.rpc('accesso.utente')).haPassword, 'password cambiata con quella attuale: le altre sessioni cadono');
ok(await nuovo('x').fallisce('credenziali', 'accesso.entra', ep, kp, true) && (await conPassword(ep, kp2, true)).u.id === P.u.id, 'dopo il cambio vale solo la password nuova');
{ const d = nuovo('Pd'); await d.entra(ep); ok((await d.rpc('accesso.impostaPassword', kp)).ok === true && (await conPassword(ep, kp, true)).u.id === P.u.id, 'password dimenticata: dopo un accesso con il codice si reimposta senza quella attuale'); }

/* blocco dopo cinque errori: uguale per un conto vero e per un indirizzo senza conto; il codice via email resta possibile */
const cinque = async (email, k) => { const out = []; for (let i = 0; i < 6; i++) { const e = await nuovo('x').errore('accesso.entra', email, k, true); out.push(e.codice + (e.attesa ? ':' + (e.attesa > 890 && e.attesa <= 900) + ':' + e.stato : '') + '/' + e.message); } return out; };
{ const b1 = await cinque(ep, kp2), b2 = await cinque('b-' + fantasma, kp2);
  ok(b1.slice(0, 4).every((x) => x === 'credenziali/Email o password non corretti') && /^attesa:true:429\/Troppi tentativi/.test(b1[4]) && /^attesa:true:429\//.test(b1[5]), 'quattro errori, al quinto la password è bloccata 15 minuti', b1);
  ok(JSON.stringify(b1) === JSON.stringify(b2), 'il blocco è identico per un indirizzo senza conto', b2);
  const e = await nuovo('x').errore('accesso.entra', ep, kp, true); ok(e.codice === 'attesa' && e.attesa > 880, 'durante il blocco nemmeno la password giusta entra', e.codice);
  const d = nuovo('Pe'); await d.entra(ep); ok(d.u.id === P.u.id, 'durante il blocco si entra con il codice via email');
  ok((await d.rpc('accesso.impostaPassword', kp2)).ok && (await conPassword(ep, kp2, true)).u.id === P.u.id, 'reimpostata la password dopo il codice, il blocco cade'); }
{ const Q = await conto('Q'), q = await conPassword(Q.email, Q.k, true), out = []; for (let i = 0; i < 5; i++) out.push((await q.errore('accesso.impostaPassword', chiaveCaso(), chiaveCaso())).codice);
  ok(out.join() === 'credenziali,credenziali,credenziali,credenziali,attesa' && await q.fallisce('attesa', 'accesso.impostaPassword', chiaveCaso(), Q.k) && await nuovo('x').fallisce('attesa', 'accesso.entra', Q.email, Q.k, true), 'anche la password attuale sbagliata conta verso il blocco', out);
  ok((await q.rpc('accesso.utente')).id === Q.c.u.id, 'il blocco della password non chiude le sessioni aperte'); }
{ const R = await conto('R'), es = await Promise.all(Array.from({ length: 12 }, () => nuovo('x').errore('accesso.entra', R.email, chiaveCaso(), true))), n = (k) => es.filter((e) => e.codice === k).length;
  ok(n('credenziali') === 4 && n('attesa') === 8 && await nuovo('x').fallisce('attesa', 'accesso.entra', R.email, R.k, true), 'dodici prove in parallelo: se ne confrontano al massimo cinque, poi il blocco', es.map((e) => e.codice)); }
{ const f = nuovo('F'), out = []; for (let i = 0; i < 11; i++) out.push(await f.errore('accesso.entra', 'f' + i + '-' + fantasma, chiaveCaso(), true)); ok(out.slice(0, 10).every((e) => e.codice === 'credenziali') && out[10].codice === 'attesa' && out[10].attesa === 60, 'freno per indirizzo di rete sulle prove di password', out.map((e) => e.codice)); }
{ const T = nuovo('T'); await T.entra('t2-' + seme + '@esempio.it'); const out = []; for (let i = 0; i < 4; i++) out.push(await T.rpc('accesso.impostaPassword', chiaveCaso())); ok(out.every((r) => r.ok) && out.slice(0, 3).every((r) => r.avvisoProva) && out[3].avvisoProva === null, 'email di avviso: al massimo tre al giorno per persona, la password cambia lo stesso', out); }

/* sessioni: durata, elenco dei dispositivi, chiusura da lontano */
const S = await conto('S1'); S.c.ua = UA.chrome;
const s1 = await conPassword(S.email, S.k, true, UA.chrome), s2 = nuovo('s2', UA.iphone, 'zeno'); await s2.entra(S.email, false); const s3 = await conPassword(S.email, S.k, false, UA.edge), s4 = await conPassword(S.email, S.k, true, UA.firefox);
segreti.push(s2.token);
{ const l = await s1.rpc('accesso.sessioni'), di = (c) => l.find((x) => x.etichetta === etichette.get(c)), etichette = new Map([[s1, 'Chrome su Windows'], [s2, 'Safari su iPhone'], [s3, 'Edge su Windows'], [s4, 'Firefox su Linux']]);
  ok(l.length === 5 && l.every((x) => Object.keys(x).sort().join() === 'app,creata,etichetta,id,persistente,questa,ultimoUso') && l[0].questa === true && l.filter((x) => x.questa).length === 1 && l[0].etichetta === 'Chrome su Windows', 'elenco dei dispositivi: questa per prima, solo i campi pubblici', l);
  ok(l.every((x, i) => !i || x.ultimoUso <= l[i - 1].ultimoUso) && l.every((x) => !isNaN(Date.parse(x.creata)) && /^\d{4}-\d\d-\d\dT/.test(x.ultimoUso)), 'dal più recente per ultimo uso, con le date nella forma consueta');
  ok(di(s2) && di(s2).app === 'zeno' && di(s2).persistente === false && di(s3) && di(s3).persistente === false && di(s3).app === 'iris' && di(s4) && di(s4).persistente === true && l[0].persistente === true, 'app, etichetta dal browser e durata di ogni sessione', l);
  ok(l.find((x) => x.etichetta === 'Dispositivo sconosciuto').persistente === true, 'un accesso che non dice "Resta collegato" (le app precedenti) apre una sessione persistente');
  const t = JSON.stringify(l); ok(![s1, s2, s3, s4, S.c].some((c) => t.includes(c.token) || t.includes(impronta(c.token)) || l.some((x) => x.id === c.token)), 'l\'elenco non contiene gettoni né impronte');
  ok(await nuovo('x').fallisce('accesso', 'accesso.sessioni') && await nuovo('x').fallisce('accesso', 'accesso.chiudiSessione', l[1].id) && await nuovo('x').fallisce('accesso', 'accesso.esciAltri'), 'dispositivi: serve l\'accesso');
  /* connessioni in tempo reale di ogni sessione sullo stesso documento */
  const ds = await s1.rpc('documenti.crea', 'iris', 'Sessioni'), w1 = await collega(s1, ds.id), w2 = await collega(s2, ds.id), w3 = await collega(s3, ds.id), w4 = await collega(s4, ds.id), w4b = await collega(s4, ds.id); await pausa(300);
  ok((await B.rpc('accesso.chiudiSessione', di(s3).id)).ok === true && (await s3.rpc('accesso.utente')).id === s1.u.id && !w3.chiuso, 'nessuno chiude la sessione di un altro');
  ok((await s1.rpc('accesso.chiudiSessione', di(s2).id)).ok === true && (await s1.rpc('accesso.chiudiSessione', 'non-esiste')).ok === true, 'sessione chiusa da un altro dispositivo'); await pausa(300);
  ok((await s2.rpc('accesso.utente')) === null && await s2.fallisce('accesso', 'documenti.apri', ds.id) && w2.chiuso === 4401 && !w1.chiuso && !w3.chiuso && !w4.chiuso, 'la sessione chiusa non vale più e la sua connessione in tempo reale cade subito', { w2: w2.chiuso || null, w1: w1.chiuso || null });
  ok((await s1.rpc('accesso.sessioni')).length === 4, 'la sessione chiusa esce dall\'elenco');
  await s4.rpc('accesso.esci'); await pausa(300); ok(w4.chiuso === 4401 && w4b.chiuso === 4401 && !w1.chiuso && !w3.chiuso, 'uscire chiude tutte le connessioni di quella sessione', [w4.chiuso || null, w4b.chiuso || null]);
  const r = await s1.rpc('accesso.esciAltri'); await pausa(300);
  ok(r.chiuse === 2 && (await s3.rpc('accesso.utente')) === null && (await S.c.rpc('accesso.utente')) === null && w3.chiuso === 4401 && !w1.chiuso && (await s1.rpc('accesso.sessioni')).length === 1, 'esci dagli altri: restano solo questa sessione e la sua connessione', { r, w3: w3.chiuso || null, w1: w1.chiuso || null });
  const s5 = await conPassword(S.email, S.k, true), w5 = await collega(s5, ds.id); await pausa(200); await s5.rpc('accesso.esciOvunque'); await pausa(300);
  ok(w1.chiuso === 4401 && w5.chiuso === 4401 && (await s1.rpc('accesso.utente')) === null, 'esci ovunque: cadono tutte le sessioni e tutte le connessioni', [w1.chiuso || null, w5.chiuso || null]);
  let rif = false; try { await s1.ws(ds.id); } catch (e) { rif = true; } ok(rif, 'con la sessione chiusa il tempo reale non si riapre'); }
/* sessione breve: scade da sola, senza rinnovo, e con lei la connessione (in modalità prova si può chiederne una di pochi istanti) */
{ const V = await conto('V'), v = await conPassword(V.email, V.k, { provaMs: 2500 }), lunga = await conPassword(V.email, V.k, true), dv = await v.rpc('documenti.crea', 'iris', 'Breve'), wv = await collega(v, dv.id), wl = await collega(lunga, dv.id);
  const mia = (await v.rpc('accesso.sessioni')).find((x) => x.questa); ok(mia.persistente === false && (await v.rpc('accesso.utente')).id === v.u.id, 'sessione breve aperta', mia);
  await pausa(1200); await v.rpc('documenti.apri', dv.id); await pausa(1800);
  ok((await v.rpc('accesso.utente')) === null && await v.fallisce('accesso', 'documenti.apri', dv.id) && (await lunga.rpc('accesso.sessioni')).length === 2, 'la sessione breve scade da sola, anche se usata nel frattempo');
  ok(wv.chiuso === 4401 && !wl.chiuso && (await lunga.rpc('accesso.utente')).id === v.u.id, 'alla scadenza cade anche la connessione in tempo reale; la sessione persistente resta', [wv.chiuso || null, wl.chiuso || null]); wl.close(); }
/* anche il link dell'email rispetta "Resta collegato" e dice se c'è la password */
{ const K = await conto('K'), k = nuovo('k', UA.mac), r = await k.rpc('accesso.inviaCodice', K.email), x = await k.rpc('accesso.verificaLink', r.linkProva, false); k.token = x.token; segreti.push(x.token);
  ok(x.haPassword === true && x.profilo.haPassword === true && (await k.rpc('accesso.sessioni')).find((s) => s.questa).persistente === false, 'accesso con il link dell\'email: sessione breve se richiesta, con haPassword', x.haPassword);
  /* eliminato il conto la password sparisce con lui: chi rientra con la stessa email ha un conto nuovo, senza password */
  await K.c.rpc('profilo.elimina', K.email); ok((await k.rpc('accesso.utente')) === null && await nuovo('x').fallisce('credenziali', 'accesso.entra', K.email, K.k, true), 'conto eliminato: sessioni chiuse e password non più valida');
  const k2 = nuovo('k2'); await k2.entra(K.email); ok(k2.x.haPassword === false && await nuovo('x').fallisce('credenziali', 'accesso.entra', K.email, K.k, true), 'rientrando con la stessa email il conto nuovo non ha password'); }
/* una sessione aperta senza dire l'app la riceve al primo uso che la dichiara */
{ const N = await conto('N'), n = nuovo('n', UA.mac); n.app = null; const x = await n.rpc('accesso.entra', N.email, N.k, true); n.token = x.token; ok((await N.c.rpc('accesso.sessioni')).some((s) => s.app === '' && s.etichetta === 'Safari su Mac'), 'sessione senza app dichiarata'); n.app = 'zeno'; await n.rpc('accesso.utente'); ok((await n.rpc('accesso.sessioni')).find((s) => s.questa).app === 'zeno', 'l\'app si annota al primo uso'); }
/* al massimo 50 sessioni per persona: oltre, cade quella usata meno di recente */
{ const M = await conto('M'); let ultimo; for (let i = 0; i < 51; i++) ultimo = await conPassword(M.email, M.k, true, UA.android); const l = await ultimo.rpc('accesso.sessioni'); ok(l.length === 50 && l.every((x) => x.etichetta === 'Chrome su Android') && (await M.c.rpc('accesso.utente')) === null, 'cinquanta sessioni per persona: la meno recente cade', l.length); }

/* lasciapassare tra le app */
const L = await conto('L'); const l1 = await conPassword(L.email, L.k, true, UA.chrome, 'iris');
ok(await nuovo('x').fallisce('accesso', 'accesso.lasciapassare', 'zeno') && await l1.fallisce('app', 'accesso.lasciapassare', 'altro') && await l1.fallisce('app', 'accesso.lasciapassare', 'constructor') && await l1.fallisce('app', 'accesso.lasciapassare'), 'lasciapassare: serve l\'accesso e un\'app vera');
ok(await l1.fallisce('app', 'documenti.crea', 'constructor', 'x') && await l1.fallisce('app', 'documenti.crea', 'toString', 'x'), 'i nomi speciali degli oggetti non passano per app');
{ const g = (await l1.rpc('accesso.lasciapassare', 'zeno')).gettone; segreti.push(g); ok(typeof g === 'string' && g.length >= 40, 'lasciapassare ottenuto');
  const fin = nuovo('x'); fin.token = g; ok((await fin.rpc('accesso.utente')) === null, 'il lasciapassare non è un gettone di sessione');
  const z = nuovo('z', UA.iphone, 'zeno'), x = await z.rpc('accesso.usaLasciapassare', g); z.token = x.token; segreti.push(x.token);
  ok(x.token.length >= 40 && x.token !== l1.token && x.profilo.id === l1.u.id && x.haPassword === true && Object.keys(x).sort().join() === 'haPassword,profilo,token' && (await z.rpc('accesso.utente')).id === l1.u.id, 'l\'app di arrivo apre una sessione nuova per la stessa persona', x);
  const mia = (await z.rpc('accesso.sessioni')).find((s) => s.questa); ok(mia.app === 'zeno' && mia.etichetta === 'Safari su iPhone' && mia.persistente === true && (await l1.rpc('accesso.sessioni')).length === 3, 'sessione dell\'altra app: app di arrivo, etichetta propria, stessa durata', mia);
  const e = await nuovo('z2', null, 'zeno').errore('accesso.usaLasciapassare', g); ok(e.codice === 'accesso' && e.stato === 401, 'il lasciapassare vale una volta sola', e.codice);
  await z.rpc('accesso.esci'); ok((await l1.rpc('accesso.utente')).id === l1.u.id, 'uscire dall\'app di arrivo non chiude quella di partenza'); }
{ const g = (await l1.rpc('accesso.lasciapassare', 'zeno')).gettone; segreti.push(g); ok(await nuovo('i', null, 'iris').fallisce('accesso', 'accesso.usaLasciapassare', g) && await nuovo('z', null, 'zeno').fallisce('accesso', 'accesso.usaLasciapassare', g), 'chiesto per un\'altra app: rifiutato, e intanto consumato'); }
{ const g = (await l1.rpc('accesso.lasciapassare', 'zeno')).gettone, z = nuovo('z', null, 'zeno'); z.origine = 'https://iris.nautargo.com'; segreti.push(g); ok(await z.fallisce('accesso', 'accesso.usaLasciapassare', g), 'in produzione conta l\'origine: dal sito di iris non si usa un lasciapassare per zeno');
  const g2 = (await l1.rpc('accesso.lasciapassare', 'zeno')).gettone, z2 = nuovo('z', null, 'zeno'); z2.origine = 'https://zeno.nautargo.com'; segreti.push(g2); ok((await z2.rpc('accesso.usaLasciapassare', g2)).profilo.id === l1.u.id, 'dal sito di zeno sì'); }
{ const g = await Promise.all(Array.from({ length: 6 }, () => l1.rpc('accesso.lasciapassare', 'zeno'))), gg = g[0].gettone; segreti.push(...g.map((x) => x.gettone));
  const es = await Promise.all(Array.from({ length: 6 }, () => nuovo('z', null, 'zeno').errore('accesso.usaLasciapassare', gg))); ok(es.filter((e) => !e.codice).length === 1 && es.filter((e) => e.codice === 'accesso').length === 5, 'sei usi in parallelo dello stesso lasciapassare: ne passa uno solo', es.map((e) => e.codice || 'ok'));
  ok(await nuovo('z', null, 'zeno').fallisce('accesso', 'accesso.usaLasciapassare', 'x') && await nuovo('z', null, 'zeno').fallisce('accesso', 'accesso.usaLasciapassare') && await nuovo('z', null, 'zeno').fallisce('accesso', 'accesso.usaLasciapassare', impronta(g[1].gettone)), 'gettone sconosciuto, assente o sostituito dalla sua impronta: rifiutato'); }
{ const breve = await conPassword(L.email, L.k, { provaMs: 2500 }, UA.chrome, 'iris'), g = (await breve.rpc('accesso.lasciapassare', 'zeno')).gettone, z = nuovo('z', UA.chrome, 'zeno'), x = await z.rpc('accesso.usaLasciapassare', g); z.token = x.token; segreti.push(g, x.token);
  ok((await z.rpc('accesso.sessioni')).find((s) => s.questa).persistente === false, 'da una sessione breve nasce una sessione breve'); await pausa(2700);
  ok((await z.rpc('accesso.utente')) === null && (await breve.rpc('accesso.utente')) === null, 'la sessione nata dal lasciapassare eredita la scadenza di quella di partenza'); }
{ const via = await conPassword(L.email, L.k, true), g = (await via.rpc('accesso.lasciapassare', 'zeno')).gettone; segreti.push(g); await via.rpc('accesso.esci'); ok(await nuovo('z', null, 'zeno').fallisce('accesso', 'accesso.usaLasciapassare', g), 'chiusa la sessione di partenza, il lasciapassare non vale più'); }
/* una sessione nata dal lasciapassare porta con sé il momento della verifica via email: entro dieci minuti si reimposta la password anche dall'altra app */
{ const W = await conto('W'), w = nuovo('w'); await w.entra(W.email); const g = (await w.rpc('accesso.lasciapassare', 'zeno')).gettone, z = nuovo('z', null, 'zeno'); z.token = (await z.rpc('accesso.usaLasciapassare', g)).token; segreti.push(g, z.token);
  const dopoPassword = await conPassword(W.email, W.k, true), g2 = (await dopoPassword.rpc('accesso.lasciapassare', 'zeno')).gettone, z2 = nuovo('z', null, 'zeno'); z2.token = (await z2.rpc('accesso.usaLasciapassare', g2)).token; segreti.push(g2, z2.token);
  ok(await z2.fallisce('credenziali', 'accesso.impostaPassword', chiaveCaso()) && (await z.rpc('accesso.impostaPassword', chiaveCaso())).ok === true, 'il lasciapassare non regala il cambio di password senza quella attuale: vale la nascita della sessione di partenza'); }
{ const fr = await conto('FR'), out = []; for (let i = 0; i < 21; i++) out.push(await fr.c.errore('accesso.lasciapassare', 'zeno')); ok(out.slice(0, 20).every((e) => !e.codice) && out[20].codice === 'attesa', 'freno per persona sulle richieste di lasciapassare', out.map((e) => e.codice || 'ok').slice(18));
  const z = nuovo('z', null, 'zeno'), out2 = []; for (let i = 0; i < 21; i++) out2.push(await z.errore('accesso.usaLasciapassare', chiaveCaso())); ok(out2.slice(0, 20).every((e) => e.codice === 'accesso') && out2[20].codice === 'attesa', 'freno per indirizzo di rete sull\'uso dei lasciapassare', out2.map((e) => e.codice).slice(18)); }

/* ---------------------------------------------------------------------------------------------
   0.7 - ruoli (Admin, Editor, Lettore, titolare), inviti via email, lettura con il link, registro, master
   --------------------------------------------------------------------------------------------- */
const persona = async (nome) => { const c = nuovo(nome); c.email = nome.toLowerCase() + '-' + seme + '@esempio.it'; await c.entra(c.email); c.u = await c.rpc('profilo.salva', { nome }); segreti.push(c.token); return c; };
const ruoloDi = async (c, doc) => { try { const d = await c.rpc('documenti.apri', doc); return d.ruolo + (d.titolare ? '+titolare' : ''); } catch (e) { return e.codice; } };
const chiavi = (o) => Object.keys(o).sort().join(), posta = (n) => n + '-' + seme + '@esempio.it', anonimo = () => nuovo('x');
/* ogni chiamata dell'elenco deve fallire con quel codice: restituisce quelle che non lo fanno */
const mai = async (c, codice, lista) => { const out = []; for (const [f, ...a] of lista) { const e = await c.errore(f, ...a); if (e.codice !== codice) out.push(f + ':' + (e.codice || 'riuscita')); } return out; };
const persone = (m) => m.filter((x) => !x.inAttesa), attese = (m) => m.filter((x) => x.inAttesa);
const T = await persona('Tit'), Ad = await persona('Adm'), Ad2 = await persona('Adm2'), Ed = await persona('Edi'), Ed2 = await persona('Edi2'), Le = await persona('Let'), Es = await persona('Est');
const R = await T.rpc('documenti.crea', 'iris', 'Ruoli ' + seme);
{ const r = await T.rpc('condivisione.invita', R.id, Ad.email, 'admin'); segreti.push(r.invitoProva.token); ok(chiavi(r) === 'diretto,inviata,invitoProva' && r.diretto === true && r.inviata === true && r.invitoProva.token.length >= 40, 'il titolare invita come Admin chi ha già un conto: entra subito e parte l\'email', r); }
await pausa(5); await T.rpc('condivisione.invita', R.id, Ad2.email, 'admin'); await T.rpc('condivisione.invita', R.id, Ed.email, 'editor'); await T.rpc('condivisione.invita', R.id, Le.email, 'lettore');
ok(await ruoloDi(T, R.id) === 'admin+titolare' && await ruoloDi(Ad, R.id) === 'admin' && await ruoloDi(Ed, R.id) === 'editor' && await ruoloDi(Le, R.id) === 'lettore' && await ruoloDi(Es, R.id) === 'permesso', 'ruoli: admin (il titolare con il suo contrassegno), editor, lettore');
{ const x = (await Ad.rpc('documenti.elenca', 'iris')).find((y) => y.id === R.id); ok(x && x.ruolo === 'admin' && x.titolare === false && x.proprietario === T.u.id && x.membri.length === 5 && !JSON.stringify(await T.rpc('documenti.elenca', 'iris')).includes('"ruolo":"proprietario"'), 'elenco dei documenti: ruolo admin, titolare a parte, il ruolo "proprietario" non esiste più', x); }

/* chi invita, e con quale ruolo */
ok(await Le.fallisce('permesso', 'condivisione.invita', R.id, posta('x1'), 'lettore') && await Es.fallisce('permesso', 'condivisione.invita', R.id, posta('x1'), 'lettore'), 'il Lettore e l\'estraneo non invitano');
ok(await Ed.fallisce('ruolo', 'condivisione.invita', R.id, posta('x1'), 'admin') && await T.fallisce('ruolo', 'condivisione.invita', R.id, posta('x1'), 'proprietario') && await T.fallisce('ruolo', 'condivisione.invita', R.id, posta('x1'), 'ospite') && await T.fallisce('ruolo', 'condivisione.invita', R.id, posta('x1')) && await T.fallisce('email', 'condivisione.invita', R.id, 'non-una-email', 'lettore'), 'l\'Editor non invita come Admin; ruoli ed email non validi rifiutati');
const iEd = await Ed.rpc('condivisione.invita', R.id, posta('inv-ed'), 'editor'), iT = await T.rpc('condivisione.invita', R.id, posta('inv-t'), 'lettore'), iAd = await Ad.rpc('condivisione.invita', R.id, posta('inv-ad'), 'admin'); segreti.push(iEd.invitoProva.token, iT.invitoProva.token, iAd.invitoProva.token);
ok(iEd.diretto === false && iEd.inviata === true && iT.diretto === false && iAd.diretto === false && iAd.inviata === true, 'inviti a indirizzi senza conto: restano in attesa e parte l\'email (l\'Editor come Editor, l\'Admin anche come Admin)', iEd);
{ const mT = await T.rpc('condivisione.membri', R.id), mAd = await Ad.rpc('condivisione.membri', R.id), mEd = await Ed.rpc('condivisione.membri', R.id), mLe = await Le.rpc('condivisione.membri', R.id);
  ok(persone(mT).length === 5 && mT[0].utente === T.u.id && mT[0].titolare === true && mT.filter((x) => x.titolare).length === 1 && persone(mT).every((x) => x.email && ['admin', 'editor', 'lettore'].includes(x.ruolo) && chiavi(x).replace(',titolare', '') === 'avatar,email,nome,ruolo,utente') && JSON.stringify(mT.map((x) => [x.utente, x.email, x.ruolo, x.invito])) === JSON.stringify(mAd.map((x) => [x.utente, x.email, x.ruolo, x.invito])), 'membri: il titolare per primo; gli Admin vedono le email di tutti e tutti gli inviti', mAd);
  const x = attese(mT).find((i) => i.email === posta('inv-ed')), y = attese(mAd).find((i) => i.email === posta('inv-ed'));
  ok(attese(mT).length === 3 && chiavi(x) === 'da,email,inAttesa,inviato,invii,invito,mio,nome,rinviabile,ruolo' && chiavi(x.da) === 'nome,utente' && x.da.utente === Ed.u.id && x.da.nome === 'Edi' && x.mio === false && y.mio === false && x.invii === 1 && x.ruolo === 'editor' && Date.parse(x.rinviabile) - Date.parse(x.inviato) === 86400000 && attese(mT).find((i) => i.email === posta('inv-t')).mio === true, 'inviti in attesa: chi li ha mandati, quando, quante volte e da quando si possono rinviare', x);
  ok(persone(mEd).length === 5 && persone(mEd).filter((p) => p.email).length === 1 && persone(mEd).find((p) => p.email).utente === Ed.u.id && attese(mEd).length === 1 && attese(mEd)[0].email === posta('inv-ed') && attese(mEd)[0].mio === true && attese(mEd)[0].da.nome === 'Edi', 'l\'Editor vede la propria email e i soli inviti mandati da lui', mEd);
  ok(persone(mLe).length === 5 && persone(mLe).filter((p) => p.email).length === 1 && persone(mLe).find((p) => p.email).utente === Le.u.id && attese(mLe).length === 0 && !JSON.stringify(mLe).includes(T.email) && !JSON.stringify(mLe).includes('inv-'), 'il Lettore vede nomi e immagini, nessuna email altrui e nessun invito', mLe);
  ok(await Es.fallisce('permesso', 'condivisione.membri', R.id) && await anonimo().fallisce('accesso', 'condivisione.membri', R.id), 'un estraneo non vede i membri'); }
{ const pAd = await Ad.rpc('profilo.leggi'), pEd = await Ed.rpc('profilo.leggi'), pLe = await Le.rpc('profilo.leggi'); ok(pAd[T.u.id].email === T.email && pAd[Le.u.id].email === Le.email && pAd[Ad2.u.id].email === Ad2.email && pEd[T.u.id].email === undefined && pEd[Le.u.id].email === undefined && pEd[T.u.id].nome === 'Tit' && pLe[Ad.u.id].email === undefined, 'profili: un Admin vede le email delle persone del documento, titolare compreso; Editor e Lettore no', pEd[T.u.id]); }
ok(await Ed.fallisce('esiste', 'condivisione.invita', R.id, posta('inv-t'), 'editor') && await Ed.fallisce('esiste', 'condivisione.invita', R.id, Le.email, 'editor') && await ruoloDi(Le, R.id) === 'lettore', 'l\'Editor non tocca l\'invito di un altro, né il ruolo di chi è già nel documento');
{ const e = await T.errore('condivisione.invita', R.id, posta('inv-t'), 'lettore'); ok(e.codice === 'attesa' && e.attesa > 86000 && e.attesa <= 86400 && e.stato === 429, 'lo stesso invito allo stesso indirizzo entro 24 ore: attesa, con i secondi', [e.codice, e.attesa]); }
{ const r = await Ad.rpc('condivisione.invita', R.id, posta('inv-t'), 'editor'), x = (await T.rpc('condivisione.membri', R.id)).find((i) => i.email === posta('inv-t')); ok(r.diretto === false && r.inviata === false && r.invitoProva === null && x.ruolo === 'editor' && x.invii === 1 && x.da.utente === Ad.u.id && (await anonimo().rpc('invito.leggi', iT.invitoProva.token)).ruolo === 'editor', 'un Admin cambia il ruolo di un invito in attesa: vale subito sul link già mandato, senza una seconda email, e da quel momento l\'invito è suo', [r, x]); }
{ const r = await Ad.rpc('condivisione.invita', R.id, Le.email, 'editor'); ok(r.diretto === true && r.inviata === false && await ruoloDi(Le, R.id) === 'editor', 'invitare chi è già dentro con un ruolo più alto vale come cambio di ruolo, per un Admin', r); await T.rpc('condivisione.cambiaRuolo', R.id, Le.u.id, 'lettore'); }
/* rinvio e ritiro degli inviti */
{ const idDi = async (email) => (await T.rpc('condivisione.membri', R.id)).find((i) => i.email === email).invito, a = await idDi(posta('inv-ed')), b = await idDi(posta('inv-t')), e = await Ed.errore('condivisione.rinvia', R.id, a);
  ok(e.codice === 'attesa' && e.attesa > 86000 && await T.fallisce('attesa', 'condivisione.rinvia', R.id, a) && await Ed.fallisce('permesso', 'condivisione.rinvia', R.id, b) && await Le.fallisce('permesso', 'condivisione.rinvia', R.id, a) && await Es.fallisce('permesso', 'condivisione.rinvia', R.id, a) && await T.fallisce('assente', 'condivisione.rinvia', R.id, 'non-esiste'), 'rinvio: non prima di 24 ore, e solo per chi ha mandato l\'invito o per un Admin', e.codice);
  const r = await Ad.rpc('condivisione.rinvia', R.id, a, { senzaAttesa: true }), x = (await T.rpc('condivisione.membri', R.id)).find((i) => i.invito === a); segreti.push(r.invitoProva.token);
  ok(chiavi(r) === 'inviata,invitoProva' && r.inviata === true && r.invitoProva.token !== iEd.invitoProva.token && x.invii === 2 && x.da.utente === Ed.u.id && await anonimo().fallisce('link', 'invito.leggi', iEd.invitoProva.token) && (await anonimo().rpc('invito.leggi', r.invitoProva.token)).ruolo === 'editor', 'rinvio: parte un link nuovo e quello di prima non vale più', [r.inviata, x.invii]);
  ok(await Ed.fallisce('permesso', 'condivisione.rimuovi', R.id, null, b) && await Le.fallisce('permesso', 'condivisione.rimuovi', R.id, null, a) && await Es.fallisce('permesso', 'condivisione.rimuovi', R.id, null, a) && attese(await T.rpc('condivisione.membri', R.id)).length === 3, 'ritiro degli inviti: l\'Editor non ritira quelli degli altri, Lettore ed estraneo nessuno');
  await Ed.rpc('condivisione.rimuovi', R.id, null, a); await Ad.rpc('condivisione.rimuovi', R.id, null, b);
  ok(attese(await T.rpc('condivisione.membri', R.id)).length === 1 && await anonimo().fallisce('link', 'invito.leggi', r.invitoProva.token) && await anonimo().fallisce('link', 'invito.leggi', iT.invitoProva.token), 'l\'Editor ritira il proprio invito e l\'Admin qualunque invito: i loro link non valgono più'); }
/* invito ritirato e rifatto entro 24 ore: vale subito, ma l'email non riparte e il rinvio aspetta */
{ const r = await T.rpc('condivisione.invita', R.id, posta('inv-t'), 'lettore'), x = (await T.rpc('condivisione.membri', R.id)).find((i) => i.email === posta('inv-t')), e = await T.errore('condivisione.rinvia', R.id, x.invito);
  ok(r.diretto === false && r.inviata === false && r.invitoProva === null && x.inviato === null && x.invii === 0 && Date.parse(x.rinviabile) > Date.now() + 86000000 && e.codice === 'attesa' && e.attesa > 86000, 'stesso indirizzo invitato di nuovo entro 24 ore: l\'invito vale ma l\'email non riparte, e si può rinviare solo dopo', [r, x.rinviabile]); await T.rpc('condivisione.rimuovi', R.id, null, x.invito); }

/* cambio di ruolo: nessuno sale da solo, gli Admin non si toccano tra loro */
ok((await Ed.rpc('condivisione.invita', R.id, Ed2.email, 'editor')).diretto === true && await ruoloDi(Ed2, R.id) === 'editor', 'l\'Editor invita come Editor chi ha già un conto');
ok(await Ed.fallisce('permesso', 'condivisione.cambiaRuolo', R.id, Ed.u.id, 'admin') && await Ed.fallisce('permesso', 'condivisione.cambiaRuolo', R.id, Le.u.id, 'editor') && await Le.fallisce('permesso', 'condivisione.cambiaRuolo', R.id, Le.u.id, 'editor') && await Es.fallisce('permesso', 'condivisione.cambiaRuolo', R.id, Le.u.id, 'editor') && await ruoloDi(Ed, R.id) === 'editor' && await ruoloDi(Le, R.id) === 'lettore', 'Editor, Lettore ed estraneo non cambiano ruoli: nessuno si promuove da solo');
ok(await Ad.fallisce('permesso', 'condivisione.cambiaRuolo', R.id, Ad2.u.id, 'editor') && await Ad.fallisce('permesso', 'condivisione.cambiaRuolo', R.id, Ad.u.id, 'editor') && await Ad.fallisce('permesso', 'condivisione.cambiaRuolo', R.id, T.u.id, 'editor') && await T.fallisce('permesso', 'condivisione.cambiaRuolo', R.id, T.u.id, 'editor') && await ruoloDi(Ad2, R.id) === 'admin' && await ruoloDi(T, R.id) === 'admin+titolare', 'un Admin non declassa un altro Admin, né sé stesso, né il titolare (che si cambia solo cedendo)');
ok(await T.fallisce('ruolo', 'condivisione.cambiaRuolo', R.id, Le.u.id, 'proprietario') && await T.fallisce('ruolo', 'condivisione.cambiaRuolo', R.id, Le.u.id, 'ospite') && await T.fallisce('ruolo', 'condivisione.cambiaRuolo', R.id, Le.u.id) && await T.fallisce('assente', 'condivisione.cambiaRuolo', R.id, Es.u.id, 'editor'), 'cambio di ruolo: valori non validi e persone fuori dal documento rifiutati');
await Ad.rpc('condivisione.cambiaRuolo', R.id, Le.u.id, 'editor'); ok(await ruoloDi(Le, R.id) === 'editor', 'un Admin cambia il ruolo di un Lettore'); await Ad.rpc('condivisione.cambiaRuolo', R.id, Le.u.id, 'lettore');
await Ad.rpc('condivisione.cambiaRuolo', R.id, Ed2.u.id, 'admin'); ok(await ruoloDi(Ed2, R.id) === 'admin' && await Ad.fallisce('permesso', 'condivisione.cambiaRuolo', R.id, Ed2.u.id, 'editor') && await Ad.fallisce('permesso', 'condivisione.rimuovi', R.id, Ed2.u.id, null), 'un Admin promuove un Editor ad Admin, e da quel momento non lo declassa né lo toglie');
/* chi smette di essere Admin non lascia in giro ciò che aveva creato da Admin: i link e gli inviti come Admin ancora in attesa */
{ const lr = await Ed2.rpc('condivisione.creaLink', R.id, 'editor', 0), ll = await Ed2.rpc('condivisione.linkLettura', R.id, 0), ia = await Ed2.rpc('condivisione.invita', R.id, posta('amico-admin'), 'admin'), il = await Ed2.rpc('condivisione.invita', R.id, posta('amico-lettore'), 'lettore'); segreti.push(ia.invitoProva.token, il.invitoProva.token);
  const ie = await Ed.rpc('condivisione.invita', R.id, posta('amico-di-edi'), 'lettore'); await Ed2.rpc('condivisione.invita', R.id, posta('amico-di-edi'), 'admin'); segreti.push(ie.invitoProva.token);
  await T.rpc('condivisione.cambiaRuolo', R.id, Ed2.u.id, 'editor'); const m = await T.rpc('condivisione.membri', R.id), g = nuovo('g'); g.lettura = ll.codice;
  ok(!m.some((x) => x.email === posta('amico-di-edi')) && await anonimo().fallisce('link', 'invito.leggi', ie.invitoProva.token), 'un invito altrui che un Admin aveva portato ad Admin cade con il suo declassamento: nessuno resta Admin per interposta persona');
  ok(await ruoloDi(Ed2, R.id) === 'editor' && (await T.rpc('condivisione.links', R.id)).length === 0 && await Es.fallisce('link', 'condivisione.usaLink', lr.codice) && await g.fallisce('link', 'documenti.apri', R.id) && await anonimo().fallisce('link', 'invito.leggi', ia.invitoProva.token) && !m.some((x) => x.email === posta('amico-admin')) && m.some((x) => x.email === posta('amico-lettore')) && await ruoloDi(Es, R.id) === 'permesso', 'il titolare declassa un Admin: cadono i link che aveva creato e i suoi inviti come Admin, restano quelli che può ancora mandare', attese(m).map((x) => x.email));
  await T.rpc('condivisione.cambiaRuolo', R.id, Ed2.u.id, 'lettore'); ok(!(await T.rpc('condivisione.membri', R.id)).some((x) => x.email === posta('amico-lettore')), 'declassato a Lettore, cadono tutti i suoi inviti in attesa'); await T.rpc('condivisione.cambiaRuolo', R.id, Ed2.u.id, 'editor'); }
/* i poteri dell'Admin che non è titolare: commenti altrui, cestino, link */
{ const k = await Le.rpc('iris.commenta', R.id, 'o', 'da togliere'); ok(await Ed.fallisce('permesso', 'iris.aggiornaCommento', R.id, k.id, { eliminato: true }), 'un Editor non elimina i commenti altrui'); await Ad.rpc('iris.aggiornaCommento', R.id, k.id, { eliminato: true }); ok((await Ad.rpc('iris.commenti', R.id)).length === 0, 'un Admin non titolare elimina i commenti altrui'); }
ok(await Ed.fallisce('permesso', 'documenti.elimina', R.id) && await Le.fallisce('permesso', 'documenti.elimina', R.id) && await Es.fallisce('permesso', 'documenti.elimina', R.id), 'Editor e Lettore non spostano nel cestino');
await Ad.rpc('documenti.elimina', R.id);
ok((await T.rpc('documenti.apri', R.id)).eliminato && await Ad.fallisce('permesso', 'documenti.distruggi', R.id) && await Ed.fallisce('permesso', 'documenti.distruggi', R.id) && await Ed.fallisce('permesso', 'documenti.ripristina', R.id), 'un Admin sposta nel cestino, ma non elimina per sempre; un Editor non ripristina');
ok(await Ad.fallisce('cestino', 'condivisione.invita', R.id, posta('x2'), 'lettore') && await Ad.fallisce('cestino', 'condivisione.creaLink', R.id, 'lettore', 0) && await Ad.fallisce('cestino', 'condivisione.linkLettura', R.id, 0), 'nel cestino non si invita e non si creano link');
await Ad.rpc('documenti.ripristina', R.id); ok(!(await T.rpc('documenti.apri', R.id)).eliminato, 'un Admin ripristina dal cestino');
ok(await Ed.fallisce('permesso', 'condivisione.creaLink', R.id, 'lettore', 0) && await Le.fallisce('permesso', 'condivisione.creaLink', R.id, 'lettore', 0) && await Ad.fallisce('ruolo', 'condivisione.creaLink', R.id, 'admin', 0) && await Ad.fallisce('ruolo', 'condivisione.creaLink', R.id, 'ospite', 0), 'link con ruolo: li creano solo gli Admin, e solo per Lettore o Editor');
{ const lk = await Ad.rpc('condivisione.creaLink', R.id, 'editor', 1); ok(await Ed.fallisce('permesso', 'condivisione.revocaLink', lk.codice) && await Ed.fallisce('permesso', 'condivisione.links', R.id) && (await Ad.rpc('condivisione.links', R.id)).length === 1, 'un Editor non vede e non revoca i link');
  await Es.rpc('condivisione.usaLink', lk.codice); ok(await ruoloDi(Es, R.id) === 'editor', 'chi apre un link con ruolo entra con quel ruolo'); await Ad.rpc('condivisione.revocaLink', lk.codice); ok((await T.rpc('condivisione.links', R.id)).length === 0, 'un Admin revoca il link'); }
/* togliere persone e uscire */
ok(await Ed.fallisce('permesso', 'condivisione.rimuovi', R.id, Le.u.id, null) && await Le.fallisce('permesso', 'condivisione.rimuovi', R.id, Ed.u.id, null) && await ruoloDi(Le, R.id) === 'lettore', 'Editor e Lettore non tolgono persone');
ok(await Ad.fallisce('permesso', 'condivisione.rimuovi', R.id, Ad2.u.id, null) && await Ad.fallisce('permesso', 'condivisione.rimuovi', R.id, T.u.id, null) && await T.fallisce('permesso', 'condivisione.rimuovi', R.id, T.u.id, null) && await ruoloDi(Ad2, R.id) === 'admin', 'un Admin non toglie un altro Admin; il titolare non si toglie');
{ const mio = await Ed.rpc('condivisione.invita', R.id, Es.email, 'lettore').catch((e) => e.codice), suo = await Ed2.rpc('condivisione.invita', R.id, posta('inv-ed2'), 'lettore'); segreti.push(suo.invitoProva.token);
  ok(mio === 'esiste' && attese(await T.rpc('condivisione.membri', R.id)).length === 2, 'invito di un Editor in attesa');
  await Ad.rpc('condivisione.rimuovi', R.id, Ed2.u.id, null); const m = await T.rpc('condivisione.membri', R.id);
  ok(await ruoloDi(Ed2, R.id) === 'permesso' && !m.some((x) => x.utente === Ed2.u.id) && attese(m).length === 1 && await anonimo().fallisce('link', 'invito.leggi', suo.invitoProva.token), 'un Admin toglie un Editor: con lui cadono gli inviti che aveva mandato e non erano ancora accettati', attese(m).length); }
await T.rpc('condivisione.rimuovi', R.id, Ad2.u.id, null); ok(await ruoloDi(Ad2, R.id) === 'permesso', 'il titolare toglie un Admin');
ok(await T.fallisce('permesso', 'condivisione.esci', R.id), 'il titolare non esce dal documento'); await Es.rpc('condivisione.esci', R.id); ok(await ruoloDi(Es, R.id) === 'permesso', 'un Editor esce da solo');
/* cessione */
ok(await Ad.fallisce('permesso', 'condivisione.cedi', R.id, Ad.u.id) && await Ad.fallisce('permesso', 'condivisione.cedi', R.id, Ed.u.id) && await Ed.fallisce('permesso', 'condivisione.cedi', R.id, Ed.u.id) && await Le.fallisce('permesso', 'condivisione.cedi', R.id, Le.u.id) && await Es.fallisce('permesso', 'condivisione.cedi', R.id, Es.u.id), 'solo il titolare cede il documento: un Admin o un Editor non se lo prendono');
ok(await T.fallisce('permesso', 'condivisione.cedi', R.id, Es.u.id) && await T.fallisce('permesso', 'condivisione.cedi', R.id, Le.u.id) && await T.fallisce('permesso', 'condivisione.cedi', R.id, 'non-esiste') && await T.fallisce('esiste', 'condivisione.cedi', R.id, T.u.id) && await ruoloDi(T, R.id) === 'admin+titolare', 'il documento non si cede a un estraneo né a un Lettore');
await T.rpc('condivisione.cedi', R.id, Ed.u.id);
{ const m = await Ad.rpc('condivisione.membri', R.id); ok(await ruoloDi(Ed, R.id) === 'admin+titolare' && await ruoloDi(T, R.id) === 'admin' && m[0].utente === Ed.u.id && m[0].titolare === true && m.filter((x) => x.titolare).length === 1 && m.filter((x) => x.utente === Ed.u.id).length === 1 && m.find((x) => x.utente === T.u.id).ruolo === 'admin' && (await T.rpc('documenti.apri', R.id)).proprietario === Ed.u.id, 'cessione a un Editor: diventa titolare e Admin, chi cede resta Admin', m.map((x) => x.ruolo + (x.titolare ? '+titolare' : ''))); }
ok(await T.fallisce('permesso', 'condivisione.cedi', R.id, T.u.id) && await T.fallisce('permesso', 'condivisione.cambiaRuolo', R.id, Ad.u.id, 'editor') && await T.fallisce('permesso', 'condivisione.rimuovi', R.id, Ad.u.id, null) && await Ed.fallisce('permesso', 'condivisione.esci', R.id), 'chi ha ceduto non ha più i poteri del titolare; il nuovo titolare non può uscire');
await Ed.rpc('condivisione.cambiaRuolo', R.id, Ad.u.id, 'editor'); ok(await ruoloDi(Ad, R.id) === 'editor', 'il nuovo titolare declassa un Admin'); await Ed.rpc('condivisione.cambiaRuolo', R.id, Ad.u.id, 'admin');
await T.rpc('condivisione.esci', R.id); ok(await ruoloDi(T, R.id) === 'permesso', 'chi ha ceduto può uscire dal documento');
/* registro del documento */
{ const g = await Ad.rpc('condivisione.registro', R.id), az = new Set(g.map((x) => x.azione));
  ok(g.length > 15 && g.every((x) => chiavi(x) === 'azione,chi,dettaglio,master,quando' && chiavi(x.chi) === 'nome,utente' && x.master === false && typeof x.dettaglio === 'string' && x.dettaglio) && g.every((x, i) => !i || x.quando <= g[i - 1].quando) && g[0].azione === 'rimuovi' && g[0].chi.utente === T.u.id && g[0].chi.nome === 'Tit', 'registro del documento: chi, quando, azione e dettaglio, dal più recente', g[0]);
  ok(['invita', 'ruolo', 'rimuovi', 'link', 'revoca', 'entra', 'cedi'].every((a) => az.has(a)) && g.some((x) => x.azione === 'cedi' && /ceduto a Edi/.test(x.dettaglio)) && g.some((x) => x.azione === 'ruolo' && /da Editor a Admin/.test(x.dettaglio)), 'a registro inviti, cambi di ruolo, rimozioni, link creati e revocati, ingressi, cessione', Array.from(az));
  ok(await Le.fallisce('permesso', 'condivisione.registro', R.id) && await Es.fallisce('permesso', 'condivisione.registro', R.id) && await anonimo().fallisce('accesso', 'condivisione.registro', R.id), 'il registro lo vedono solo gli Admin');
  await Ed.rpc('condivisione.cambiaRuolo', R.id, Ad.u.id, 'editor'); ok(await Ad.fallisce('permesso', 'condivisione.registro', R.id), 'un Editor non vede il registro'); await Ed.rpc('condivisione.cambiaRuolo', R.id, Ad.u.id, 'admin'); }
/* zeno: importare è da Admin; un invito come Admin si attiva al primo accesso */
{ const zr = await T.rpc('documenti.crea', 'zeno', 'Ruoli zeno'); await T.rpc('condivisione.invita', zr.id, Ad.email, 'admin'); await T.rpc('condivisione.invita', zr.id, Ed.email, 'editor'); const r = await T.rpc('condivisione.invita', zr.id, posta('futuro-admin'), 'admin'); segreti.push(r.invitoProva.token);
  ok(await Ed.fallisce('permesso', 'zeno.importa', zr.id, {})); await Ad.rpc('zeno.importa', zr.id, { gruppi: { g: { id: 'g', nome: 'Da Admin' } } }); ok((await T.rpc('zeno.carica', zr.id)).gruppi.g.nome === 'Da Admin', 'un Admin non titolare importa una board');
  const fa = nuovo('fa'); await fa.entra(posta('futuro-admin')); const g = await T.rpc('condivisione.registro', zr.id);
  ok(await ruoloDi(fa, zr.id) === 'admin' && g[0].azione === 'entra' && /Invito accettato, come Admin/.test(g[0].dettaglio) && g[0].chi.utente === fa.u.id && attese(await T.rpc('condivisione.membri', zr.id)).length === 0, 'un invito come Admin si attiva al primo accesso con quell\'indirizzo, e resta a registro', g[0]); }
/* eliminazione del conto del titolare: il documento passa all'Admin più anziano; senza altri Admin si cancella */
{ const V = await persona('Via'), d1 = await V.rpc('documenti.crea', 'iris', 'Eredita'), d2 = await V.rpc('documenti.crea', 'iris', 'Sparisce');
  await V.rpc('condivisione.invita', d1.id, Ad2.email, 'editor'); await pausa(5); await V.rpc('condivisione.invita', d1.id, Ad.email, 'admin'); await pausa(5); await V.rpc('condivisione.invita', d1.id, Le.email, 'lettore'); await V.rpc('condivisione.cambiaRuolo', d1.id, Ad2.u.id, 'admin');
  await V.rpc('condivisione.invita', d2.id, Ed.email, 'editor'); await V.rpc('condivisione.invita', d1.id, posta('via-inv'), 'lettore'); const wv = await collega(Le, d1.id);
  await V.rpc('profilo.elimina', V.email); await pausa(300);
  const m = await Ad2.rpc('condivisione.membri', d1.id), g = await Ad2.rpc('condivisione.registro', d1.id);
  ok(await ruoloDi(Ad2, d1.id) === 'admin+titolare' && await ruoloDi(Ad, d1.id) === 'admin' && await ruoloDi(Le, d1.id) === 'lettore' && persone(m).length === 3 && !m.some((x) => x.utente === V.u.id) && !wv.chiuso && wv.msg.some((x) => x.t === 'dati' && x.cosa === 'membri'), 'conto del titolare eliminato: il documento passa all\'Admin più anziano nel documento, e chi è collegato lo viene a sapere', m.map((x) => x.ruolo));
  ok(g[0].azione === 'titolare' && g[0].chi.nome === 'Via' && /passa a Adm2/.test(g[0].dettaglio) && attese(m).length === 0, 'il passaggio resta a registro con il nome di chi non c\'è più; i suoi inviti in attesa cadono', g[0]);
  ok(await Ed.fallisce('assente', 'documenti.apri', d2.id), 'i documenti senza altri Admin si cancellano con il conto'); wv.close(); }

/* inviti via email: il contenuto dell'email, il link, il codice che va solo all'indirizzo invitato */
const Iv = await persona('Inv'); await Iv.rpc('profilo.salva', { nome: 'Ivo <b>grassetto</b> www.cattivo.example https://cattivo.example/x' });
const dI = await Iv.rpc('documenti.crea', 'zeno', 'Piano <script>x</script> http://spam.example vieni su www.spam.example "ora"'), eInv = posta('invitato');
const rI = await Iv.rpc('condivisione.invita', dI.id, ' ' + eInv.toUpperCase() + ' ', 'editor'), tok = rI.invitoProva.token; segreti.push(tok);
{ const e = rI.invitoProva, link = 'http://localhost:8123/#/invito/' + tok;
  ok(rI.diretto === false && rI.inviata === true && e.testo.includes(link) && e.html.includes('href="' + link + '"') && e.testo.includes('come Editor') && e.testo.includes('una board di zeno') && /ti ha invitato su zeno/.test(e.oggetto), 'email d\'invito: chi invita, titolo, ruolo, app e link', e.oggetto);
  ok(e.testo.split('http').length === 2 && e.html.split('href=').length === 2 && ![e.testo, e.html, e.oggetto].some((t) => /spam\.example|cattivo\.example|<script|<b>grassetto/.test(t)) && e.html.includes('Piano script') && !e.testo.includes(eInv) && !e.html.includes(Iv.email), 'email d\'invito: nessun testo libero; da nome e titolo spariscono indirizzi web e marcatori', e.testo);
  const altra = nuovo('z'); altra.token = Iv.token; altra.origine = 'https://iris.nautargo.com'; const r2 = await altra.rpc('condivisione.invita', dI.id, posta('invitato2'), 'lettore'); segreti.push(r2.invitoProva.token);
  ok(r2.invitoProva.testo.includes('https://zeno.nautargo.com/#/invito/' + r2.invitoProva.token) && r2.invitoProva.testo.includes('come Lettore'), 'in produzione il link porta all\'app del documento', r2.invitoProva.testo); }
const cLett = (await anonimo().rpc('invito.leggi', tok)).codiceLettura; segreti.push(cLett);
{ const x = anonimo(), i = await x.rpc('invito.leggi', tok), t = JSON.stringify(i);
  ok(chiavi(i) === 'app,codiceLettura,da,documento,email,lettura,ruolo,titolo' && i.documento === dI.id && i.app === 'zeno' && i.ruolo === 'editor' && i.titolo === dI.titolo && i.email === 'i***@esempio.it' && i.lettura === true && /^[0-9a-f]{40}$/.test(i.codiceLettura) && i.codiceLettura !== tok && chiavi(i.da) === 'avatar,nome' && /^Ivo/.test(i.da.nome), 'invito.leggi: documento, chi invita, ruolo, indirizzo mascherato, codice di lettura', i);
  ok(!t.includes(eInv) && !t.includes(Iv.email) && !t.includes(Iv.u.id), 'invito.leggi non rivela l\'indirizzo invitato per intero, né l\'email o l\'identificativo di chi invita');
  ok(await x.fallisce('link', 'invito.leggi', 'x') && await x.fallisce('link', 'invito.leggi') && await x.fallisce('link', 'invito.leggi', randomBytes(20).toString('hex')) && await x.fallisce('link', 'invito.leggi', i.codiceLettura) && await x.fallisce('link', 'invito.leggi', impronta(tok)) && await x.fallisce('link', 'invito.codice', impronta(tok)) && await x.fallisce('link', 'invito.entra', impronta(tok), '123456', 'r'), 'gettone d\'invito sconosciuto, o sostituito dalla sua impronta o dal codice di lettura: rifiutato');
  const a = anonimo(); a.token = tok; const b = anonimo(); b.lettura = tok; const k = anonimo(); k.token = cLett;
  ok((await a.rpc('accesso.utente')) === null && await a.fallisce('accesso', 'documenti.apri', dI.id) && await b.fallisce('link', 'documenti.apri', dI.id) && (await k.rpc('accesso.utente')) === null && await k.fallisce('accesso', 'documenti.apri', dI.id) && await Es.fallisce('link', 'condivisione.usaLink', tok) && await Es.fallisce('link', 'condivisione.usaLink', cLett), 'il gettone dell\'invito non è una sessione, non è un codice di lettura e non è un link con ruolo'); }
/* il link inoltrato: chi lo riceve legge, ma il codice parte solo verso l'indirizzo invitato */
const terzo = nuovo('terzo'), rc = await terzo.rpc('invito.codice', tok);
ok(chiavi(rc) === 'attesaSec,codiceProva,durataMin,inviato,linkProva,mittente,richiesta' && rc.inviato === true && !JSON.stringify(rc).includes('invitato') && await terzo.fallisce('attesa', 'invito.codice', tok), 'invito.codice: stessa risposta e stessi limiti di accesso.inviaCodice, senza l\'indirizzo', rc);
ok(await anonimo().fallisce('codice', 'invito.entra', tok, rc.codiceProva, 'richiesta-di-un-altro') && await anonimo().fallisce('codice', 'invito.entra', tok, rc.codiceProva) && await terzo.fallisce('codice', 'invito.entra', tok, '000000', rc.richiesta) && await anonimo().fallisce('codice', 'accesso.verificaCodice', eInv, rc.codiceProva, 'richiesta-di-un-altro'), 'chi ha solo il link non entra: serve il codice arrivato all\'indirizzo invitato, dal browser che lo ha chiesto');
const xe = await terzo.rpc('invito.entra', tok, rc.codiceProva, rc.richiesta, false); terzo.token = xe.token; segreti.push(xe.token);
ok(chiavi(xe) === 'documento,haPassword,nuovo,profilo,token' && xe.nuovo === true && xe.documento === dI.id && xe.profilo.email === eInv && xe.haPassword === false && await ruoloDi(terzo, dI.id) === 'editor' && (await terzo.rpc('accesso.sessioni'))[0].persistente === false && attese(await Iv.rpc('condivisione.membri', dI.id)).length === 1, 'invito.entra: nasce il conto dell\'indirizzo invitato, si apre la sessione e l\'invito si attiva', xe);
ok(await anonimo().fallisce('codice', 'invito.entra', tok, rc.codiceProva, rc.richiesta) && (await anonimo().rpc('invito.leggi', tok)).lettura === true, 'il codice vale una volta sola; il link continua a far leggere');
{ const r = await Iv.rpc('condivisione.invita', dI.id, Le.email, 'lettore'), t2 = r.invitoProva.token, q = nuovo('q'), k = await q.rpc('invito.codice', t2), x = await q.rpc('invito.entra', t2, k.codiceProva, k.richiesta, true); segreti.push(t2, x.token);
  ok(r.diretto === true && x.nuovo === false && x.documento === dI.id && x.profilo.id === Le.u.id && x.profilo.email === undefined === false && (await anonimo().rpc('invito.leggi', t2)).email === 'l***@esempio.it', 'invito a chi ha già un conto: entra subito nel documento, e dal link accede al proprio conto con il codice', [r.diretto, x.nuovo]);
  await Iv.rpc('condivisione.rimuovi', dI.id, Le.u.id, null); ok(await anonimo().fallisce('link', 'invito.leggi', t2) && await anonimo().fallisce('link', 'invito.codice', t2), 'tolta la persona dal documento, il link del suo invito non vale più'); }
/* limiti: 20 inviti al giorno per persona (anche verso chi ha già un conto), 50 inviti e link in attesa per documento */
{ const K = await persona('Cap'), dk = await K.rpc('documenti.crea', 'iris', 'Limiti'), out = []; for (let i = 0; i < 21; i++) out.push(await K.errore('condivisione.invita', dk.id, posta('cap' + i), 'lettore'));
  ok(out.slice(0, 20).every((e) => !e.codice) && out[20].codice === 'limite' && await K.fallisce('limite', 'condivisione.invita', dk.id, Le.email, 'lettore') && await K.fallisce('limite', 'condivisione.rinvia', dk.id, attese(await K.rpc('condivisione.membri', dk.id))[0].invito, { senzaAttesa: true }) && await ruoloDi(Le, dk.id) === 'permesso' && attese(await K.rpc('condivisione.membri', dk.id)).length === 20, 'venti inviti al giorno per persona: il ventunesimo è rifiutato, anche verso chi ha già un conto, e nemmeno un rinvio passa', out.map((e) => e.codice || 'ok').slice(18)); }
{ const P5 = await persona('Pieno'), dp = await P5.rpc('documenti.crea', 'iris', 'Pieno'); for (let i = 0; i < 50; i++) await P5.rpc('condivisione.creaLink', dp.id, 'lettore', 0);
  ok(await P5.fallisce('limite', 'condivisione.invita', dp.id, posta('oltre-il-pieno'), 'lettore') && await P5.fallisce('limite', 'condivisione.creaLink', dp.id, 'lettore', 0) && await P5.fallisce('limite', 'condivisione.linkLettura', dp.id, 0) && (await P5.rpc('condivisione.invita', dp.id, Le.email, 'lettore')).diretto === true, 'cinquanta tra inviti e link in attesa per documento: oltre, solo chi ha già un conto entra'); }

/* ospite: lettura con il link, senza conto */
const O = await persona('Osp'), dZ = await O.rpc('documenti.crea', 'zeno', 'Board aperta'), dAltro = await O.rpc('documenti.crea', 'zeno', 'Altra'), senzaNome = nuovo('sn'); await senzaNome.entra(posta('senza-nome'));
await O.rpc('condivisione.invita', dZ.id, Ed.email, 'editor'); await O.rpc('condivisione.invita', dZ.id, Le.email, 'lettore'); await O.rpc('condivisione.invita', dZ.id, posta('senza-nome'), 'lettore');
await O.rpc('zeno.applica', dZ.id, [{ t: 'crea', tab: 'gruppi', dati: { id: 'g1', nome: 'Gruppo', ordine: 1 } }, { t: 'crea', tab: 'colonne', dati: { id: 'c-st', nome: 'Stato', tipo: 'stato', ordine: 1, opzioni: [{ id: 'da', nome: 'Da fare' }, { id: 'ok', nome: 'Fatto', fatto: true }] } }, { t: 'crea', tab: 'colonne', dati: { id: 'c-chi', nome: 'Owner', tipo: 'persona', ordine: 2 } },
  { t: 'crea', tab: 'elementi', dati: { id: 'e1', gruppo: 'g1', nome: 'Uno', ordine: 1 } }, { t: 'crea', tab: 'elementi', dati: { id: 'e2', gruppo: 'g1', nome: 'Due', ordine: 2 } }, { t: 'cella', el: 'e1', col: 'c-st', v: 'ok' }, { t: 'cella', el: 'e1', col: 'c-chi', v: [Ed.u.id] }, { t: 'crea', tab: 'commenti', dati: { id: 'k1', elemento: 'e1', testo: 'segreto del commento' } }]);
const fZ = await O.rpc('file.carica', dZ.id, 'data:text/plain;base64,T0s=', 'a.txt', 'text/plain'), fAltro = await O.rpc('file.carica', dAltro.id, 'data:text/plain;base64,Tk8=', 'b.txt', 'text/plain');
ok(await Ed.fallisce('permesso', 'condivisione.linkLettura', dZ.id, 7) && await Le.fallisce('permesso', 'condivisione.linkLettura', dZ.id, 7) && await Es.fallisce('permesso', 'condivisione.linkLettura', dZ.id, 7) && await Ed.fallisce('permesso', 'condivisione.lettura', dZ.id, false) && await Le.fallisce('permesso', 'condivisione.lettura', dZ.id, false) && await Es.fallisce('permesso', 'condivisione.lettura', dZ.id, false) && (await O.rpc('documenti.apri', dZ.id)).lettura === true, 'link di lettura e interruttore della lettura: solo gli Admin');
const lk = await O.rpc('condivisione.linkLettura', dZ.id, 7);
{ const l = await O.rpc('condivisione.links', dZ.id); ok(chiavi(lk) === 'codice,scadenza' && lk.codice.length >= 32 && Date.parse(lk.scadenza) > Date.now() + 6 * 86400000 && l.length === 1 && l[0].tipo === 'lettura' && l[0].ruolo === 'ospite' && l[0].codice === lk.codice && (await O.rpc('condivisione.linkLettura', dAltro.id, 0)).scadenza === null, 'link di lettura creato: compare tra i link con il tipo "lettura"', l); }
ok(await Es.fallisce('link', 'condivisione.usaLink', lk.codice) && await ruoloDi(Es, dZ.id) === 'permesso' && await anonimo().fallisce('link', 'invito.leggi', lk.codice), 'un link di lettura non fa entrare nel documento');
const G = nuovo('G'); G.lettura = lk.codice;
{ const gd = await G.rpc('documenti.apri', dZ.id), gb = await G.rpc('zeno.carica', dZ.id), gp = await G.rpc('profilo.leggi'), gav = await G.rpc('zeno.avanzamento', dZ.id), gf = await G.rpc('file.url', fZ.id), bl = await Le.rpc('zeno.carica', dZ.id);
  ok(gd.ruolo === 'ospite' && gd.titolare === false && gd.titolo === 'Board aperta' && gd.id === dZ.id && gd.lettura === true, 'l\'ospite apre il documento con il ruolo "ospite"', gd);
  /* chi arriva da un link di lettura ha solo il codice: senza identificativo riceve il documento del suo codice */
  const g0 = await G.rpc('documenti.apri', null), g1 = await G.rpc('documenti.apri'), g2 = await G.rpc('documenti.apri', '');
  ok(JSON.stringify(g0) === JSON.stringify(gd) && JSON.stringify(g1) === JSON.stringify(gd) && JSON.stringify(g2) === JSON.stringify(gd) && g0.id === dZ.id && g0.ruolo === 'ospite', 'l\'ospite che non conosce l\'identificativo apre il documento del suo codice', g0);
  ok(await G.fallisce('accesso', 'documenti.apri', dAltro.id) && await G.fallisce('accesso', 'documenti.apri', 'null') && await G.fallisce('accesso', 'documenti.apri', 0) && await G.fallisce('accesso', 'zeno.carica', null) && await G.fallisce('accesso', 'zeno.avanzamento') && await Le.fallisce('assente', 'documenti.apri', null) && await Le.fallisce('assente', 'documenti.apri') && await anonimo().fallisce('accesso', 'documenti.apri', null) && await Object.assign(nuovo('g'), { lettura: Le.token }).fallisce('link', 'documenti.apri', null) && await Object.assign(nuovo('g'), { lettura: randomBytes(20).toString('hex') }).fallisce('link', 'documenti.apri'), 'senza identificativo: vale solo per l\'ospite e solo per aprire; un altro documento resta "accesso", chi ha una sessione o un codice finto non ottiene nulla');
  ok(Object.keys(gb.elementi).length === 2 && gb.celle['e1|c-st'].v === 'ok' && Object.keys(gb.commenti).length === 0 && gb.storico.length === 0 && Object.keys(bl.commenti).length === 1 && bl.storico.length > 0, 'la board per l\'ospite arriva senza commenti e senza storico; i membri continuano a vederli', [Object.keys(gb.commenti).length, gb.storico.length]);
  ok(gav.board.totali === 2 && gav.board.completati === 1 && gf === 'data:text/plain;base64,T0s=' && (await G.rpc('file.url', 'non-esiste')) === null, 'l\'ospite legge avanzamento e file del documento');
  ok(Object.keys(gp).length === 4 && gp[O.u.id].nome === 'Osp' && gp[senzaNome.u.id].nome === 'Utente' && Object.values(gp).every((p) => chiavi(p) === 'avatar,id,nome') && chiavi(await G.rpc('profilo.leggi', [O.u.id, Es.u.id, T.u.id, 'constructor'])) === O.u.id, 'profili per l\'ospite: nome e immagine dei soli collaboratori del documento, senza email (chi non ha un nome è "Utente")', gp);
  const tutto = JSON.stringify([gd, gb, gp, gav, gf]); ok(!tutto.includes('@') && !tutto.includes('segreto del commento') && !tutto.includes('"email"'), 'in ciò che riceve l\'ospite non ci sono email né commenti'); }
{ const viste = [['documenti.elenca', 'zeno'], ['documenti.crea', 'zeno', 'x'], ['documenti.rinomina', dZ.id, 'x'], ['documenti.descrivi', dZ.id, 'x'], ['documenti.tocca', dZ.id], ['documenti.elimina', dZ.id], ['documenti.ripristina', dZ.id], ['documenti.distruggi', dZ.id],
    ['zeno.applica', dZ.id, [{ t: 'crea', tab: 'elementi', dati: { id: 'e9', gruppo: 'g1', nome: 'No' } }]], ['zeno.mie'], ['zeno.importa', dZ.id, {}], ['zeno.viste', dZ.id], ['zeno.salvaVista', { id: 'v', board: dZ.id }], ['zeno.eliminaVista', 'v'],
    ['iris.commenti', dZ.id], ['iris.commenta', dZ.id, 'o', 'x'], ['iris.aggiornaCommento', dZ.id, 'x', {}], ['iris.versioni', dZ.id], ['iris.leggiVersione', dZ.id, 'x'], ['iris.salvaVersione', dZ.id, 'x', 'n'], ['file.carica', dZ.id, 'data:text/plain;base64,QQ==', 'a', 'text/plain'], ['file.elimina', fZ.id],
    ['condivisione.membri', dZ.id], ['condivisione.invita', dZ.id, 'x@esempio.it', 'lettore'], ['condivisione.rinvia', dZ.id, 'x'], ['condivisione.cambiaRuolo', dZ.id, O.u.id, 'lettore'], ['condivisione.cedi', dZ.id, O.u.id], ['condivisione.rimuovi', dZ.id, O.u.id, null], ['condivisione.esci', dZ.id],
    ['condivisione.creaLink', dZ.id, 'editor', 0], ['condivisione.links', dZ.id], ['condivisione.revocaLink', lk.codice], ['condivisione.usaLink', lk.codice], ['condivisione.lettura', dZ.id, true], ['condivisione.linkLettura', dZ.id, 0], ['condivisione.registro', dZ.id],
    ['rubrica.elenca'], ['rubrica.aggiungi', { email: 'x@esempio.it' }], ['rubrica.rimuovi', 'x'], ['profilo.salva', { nome: 'x' }], ['profilo.elimina', 'x'], ['accesso.sessioni'], ['accesso.chiudiSessione', 'x'], ['accesso.esciAltri'], ['accesso.esciOvunque'], ['accesso.lasciapassare', 'zeno'], ['accesso.impostaPassword', chiaveCaso()],
    ['master.documenti', '', 1], ['master.registro', dZ.id], ['documenti.apri', dAltro.id], ['zeno.carica', dAltro.id], ['zeno.avanzamento', dAltro.id], ['file.url', fAltro.id]], no = await mai(G, 'accesso', viste);
  ok(no.length === 0 && viste.length > 50 && (await G.rpc('accesso.utente')) === null, 'ogni altra funzione, e ogni altro documento, risponde "accesso" all\'ospite', no);
  ok((await G.rpc('documenti.apri', dZ.id)).titolo === 'Board aperta' && !(await O.rpc('zeno.carica', dZ.id)).elementi.e9 && (await O.rpc('condivisione.links', dZ.id)).length === 1 && persone(await O.rpc('condivisione.membri', dZ.id)).length === 4, 'dopo i tentativi dell\'ospite il documento è intatto');
  const a = anonimo(); a.token = lk.codice; const b = anonimo(); b.lettura = Le.token; const k = anonimo(); k.lettura = cLett;
  ok((await a.rpc('accesso.utente')) === null && await a.fallisce('accesso', 'documenti.apri', dZ.id) && await a.fallisce('accesso', 'zeno.carica', dZ.id) && await b.fallisce('link', 'documenti.apri', dZ.id) && await b.fallisce('link', 'zeno.carica', dZ.id) && await b.fallisce('link', 'profilo.leggi') && await k.fallisce('accesso', 'documenti.apri', dZ.id), 'il codice di lettura non vale come gettone di sessione, il gettone non vale come codice di lettura, il codice di un documento non apre un altro'); }
/* il codice di lettura che deriva dal link di un invito */
{ const k = anonimo(); k.lettura = cLett; const d = await k.rpc('documenti.apri', dI.id); ok(d.ruolo === 'ospite' && d.id === dI.id && (await k.rpc('documenti.apri', null)).id === dI.id && (await k.rpc('zeno.carica', dI.id)).gruppi && !JSON.stringify(await k.rpc('profilo.leggi')).includes('@'), 'con il codice di lettura dell\'invito si legge il documento, anche senza conto'); }

/* ospite in tempo reale: riceve contenuto e presenza degli altri, ciò che manda si scarta */
const dL = await O.rpc('documenti.crea', 'iris', 'Lavagna aperta'); await O.rpc('condivisione.invita', dL.id, Ed.email, 'editor'); await O.rpc('condivisione.invita', dL.id, Le.email, 'lettore'); const lkL = await O.rpc('condivisione.linkLettura', dL.id, 0);
const ospite = (codice) => { const c = nuovo('g'); c.lettura = codice; return c; }, GL = ospite(lkL.codice), bin = (w, t) => w.msg.filter((m) => m instanceof Uint8Array && m[0] === t), testoDi = (m) => Buffer.from(m).toString('utf8');
const numero = (n) => { const o = []; while (n > 127) { o.push((n % 128) | 128); n = Math.floor(n / 128); } o.push(n); return o; }, presenza = (cid, stato) => { const j = Buffer.from(JSON.stringify(stato)); return Uint8Array.from([1, 1, cid, 3, ...numero(j.length), ...j]); };
{ const we = await Ed.ws(dL.id), wl = await Le.ws(dL.id); we.send(JSON.stringify({ t: 'ciao', cid: 41, y: true })); wl.send(JSON.stringify({ t: 'ciao', cid: 42, y: true })); await pausa(200); we.send(new Uint8Array([0, 1, 2, 3])); await pausa(200);
  const wg = await GL.ws(dL.id); wg.send(JSON.stringify({ t: 'ciao', cid: 43, y: true })); await pausa(300);
  ok(wg.protocol === 'np-lettura' && bin(wg, 0).length === 1 && bin(wg, 0)[0].join() === '0,1,2,3' && wg.msg.some((m) => m.t === 'pronto' && m.ospiti === 1), 'l\'ospite si collega con il suo sottoprotocollo e riceve lo stato della lavagna', wg.msg);
  we.send(new Uint8Array([0, 4, 4])); we.send(presenza(41, { utente: { id: Ed.u.id, nome: Ed.email, colore: '#fff' }, cursore: { x: 1, y: 2 } })); we.send(JSON.stringify({ t: 'pres', doc: dL.id, u: { id: 'x', nome: Ed.email } })); await pausa(300);
  ok(bin(wg, 0).some((m) => m.join() === '0,4,4') && bin(wg, 1).length === 1 && bin(wl, 1).length === 1, 'l\'ospite riceve gli aggiornamenti e i cursori degli altri');
  ok([wg, wl].every((w) => { const t = testoDi(bin(w, 1)[0]); return !t.includes('@') && t.includes('"nome":"edi-' + seme + '"') && t.includes('"cursore"'); }) && [wg, wl].every((w) => { const p = w.msg.find((m) => m.t === 'pres'); return p && p.u.id === Ed.u.id && p.u.nome === 'edi-' + seme && p.ospiti === 1; }), 'presenza e cursori: se il nome è un indirizzo email arriva solo la parte prima della chiocciola, a ospiti e collaboratori; la presenza dice quanti ospiti ci sono', wg.msg.find((m) => m.t === 'pres'));
  we.msg.length = 0; wl.msg.length = 0;
  wg.send(new Uint8Array([0, 9, 9])); wg.send(presenza(43, { utente: { id: 'ospite', nome: 'Ospite' } })); wg.send(JSON.stringify({ t: 'pres', doc: dL.id, u: { id: Ed.u.id, nome: 'Finto' } })); const c2 = new Uint8Array(8); c2[0] = 2; c2.set([7, 7, 7], 5); wg.send(c2); wg.send(JSON.stringify({ t: 'awq' })); wg.send(JSON.stringify({ t: 'awq' })); await pausa(300);
  const wn = await O.ws(dL.id); wn.send(JSON.stringify({ t: 'ciao', cid: 44, y: true })); await pausa(300);
  ok(!we.msg.some((m) => m instanceof Uint8Array) && !wl.msg.some((m) => m instanceof Uint8Array) && !we.msg.some((m) => m.t === 'pres' || m.t === 'rifiuto') && bin(wn, 0).map((m) => m.join()).join(' ') === '0,1,2,3 0,4,4' && we.msg.filter((m) => m.t === 'awq').length === 1, 'ciò che manda l\'ospite (modifiche, copie compatte, presenza, cursore) si scarta: non arriva agli altri e non resta nella lavagna', we.msg);
  wg.msg.length = 0; we.msg.length = 0; await Le.rpc('iris.commenta', dL.id, 'o', 'non per gli ospiti'); await O.rpc('documenti.rinomina', dL.id, 'Lavagna aperta 2'); await pausa(300);
  ok(we.msg.some((m) => m.cosa === 'iris-commenti') && !wg.msg.some((m) => m.cosa === 'iris-commenti') && wg.msg.some((m) => m.cosa === 'documenti') && !JSON.stringify(wg.msg).includes('non per gli ospiti'), 'gli avvisi sui commenti non arrivano all\'ospite, quelli sul documento sì');
  wg.close(); await pausa(200); ok(!we.msg.some((m) => m.t === 'via'), 'l\'ospite che esce non compare tra le presenze');
  /* codici che non valgono: la connessione si apre e si chiude con 4403 */
  const stato = async (c, doc) => { try { const w = await c.ws(doc); try { w.send(JSON.stringify({ t: 'ciao' })); } catch (e) { /* */ } await pausa(300); const s = w.chiuso || (w.readyState >= 2 ? 'in chiusura' : 'aperta'); w.close(); return s; } catch (e) { return 'rifiutata'; } };
  const conGettone = ospite(Le.token), altroDoc = ospite(lk.codice), finto = ospite(randomBytes(20).toString('hex')), comeSessione = nuovo('x'); comeSessione.token = lkL.codice;
  ok(await stato(conGettone, dL.id) !== 'aperta' && await stato(altroDoc, dL.id) !== 'aperta' && await stato(finto, dL.id) !== 'aperta' && await stato(comeSessione, dL.id) === 'rifiutata' && await stato(GL, dL.id) === 'aperta', 'tempo reale: un gettone di sessione usato come codice di lettura, il codice di un altro documento o un codice finto non aprono; il codice di lettura non apre come sessione');
  [we, wl, wn].forEach((w) => w.close()); await pausa(200); }
/* lettura spenta, link revocato, invito ritirato, scadenza, cestino: l'ospite viene scollegato subito */
{ const collegaO = async (codice, doc) => { const w = await ospite(codice).ws(doc); w.send(JSON.stringify({ t: 'ciao' })); return w; }, w1 = await collegaO(lkL.codice, dL.id), wm = await collega(Le, dL.id);
  const altro = await O.rpc('condivisione.linkLettura', dL.id, 0), w2 = await collegaO(altro.codice, dL.id); await pausa(300);
  await O.rpc('condivisione.revocaLink', altro.codice); await pausa(300);
  ok(w2.chiuso === 4403 && !w1.chiuso && !wm.chiuso && await ospite(altro.codice).fallisce('link', 'documenti.apri', dL.id) && await ospite(altro.codice).fallisce('link', 'documenti.apri', null) && (await GL.rpc('documenti.apri', null)).id === dL.id && (await GL.rpc('documenti.apri', dL.id)).ruolo === 'ospite', 'link di lettura revocato: chi lo usava viene scollegato (4403) e le sue chiamate rispondono "link"; gli altri restano', [w2.chiuso || null, w1.chiuso || null]);
  const inv = await O.rpc('condivisione.invita', dL.id, posta('ospite-lav'), 'editor'), tk = inv.invitoProva.token, cl = (await anonimo().rpc('invito.leggi', tk)).codiceLettura, w3 = await collegaO(cl, dL.id); segreti.push(tk, cl); await pausa(300);
  ok(!w3.chiuso && (await ospite(cl).rpc('documenti.apri', dL.id)).ruolo === 'ospite', 'chi apre il link di un invito legge subito la lavagna, anche in tempo reale');
  const r = await O.rpc('condivisione.lettura', dL.id, false); await pausa(300);
  ok(chiavi(r) === 'lettura' && r.lettura === false && w1.chiuso === 4403 && w3.chiuso === 4403 && !wm.chiuso && wm.msg.some((m) => m.cosa === 'documenti') && (await Le.rpc('documenti.apri', dL.id)).lettura === false, 'lettura spenta: tutti gli ospiti scollegati subito (4403), i collaboratori restano e lo vengono a sapere', [w1.chiuso || null, w3.chiuso || null]);
  const dopo = await anonimo().rpc('invito.leggi', tk);
  ok(await GL.fallisce('link', 'documenti.apri', dL.id) && await GL.fallisce('link', 'documenti.apri', null) && await GL.fallisce('link', 'documenti.apri') && await ospite(cl).fallisce('link', 'documenti.apri', dL.id) && await ospite(cl).fallisce('link', 'documenti.apri', null) && await GL.fallisce('link', 'profilo.leggi') && (await O.rpc('condivisione.links', dL.id)).length === 0 && await O.fallisce('spenta', 'condivisione.linkLettura', dL.id, 0) && dopo.lettura === false && dopo.codiceLettura === undefined && dopo.titolo === 'Lavagna aperta 2' && dopo.ruolo === 'editor', 'lettura spenta: cadono i link di lettura e la lettura dai link d\'invito, non se ne creano di nuovi; il link d\'invito mostra solo titolo, chi invita e ruolo', dopo);
  { const w = await ospite(lkL.codice).ws(dL.id).catch(() => null); await pausa(300); ok(!w || w.chiuso === 4403 || w.readyState >= 2, 'con la lettura spenta il tempo reale non si apre agli ospiti', w && (w.chiuso || w.readyState)); }
  const r2 = await O.rpc('condivisione.lettura', dL.id, true), nuovoLink = await O.rpc('condivisione.linkLettura', dL.id, 0), inv2 = await O.rpc('condivisione.invita', dL.id, posta('ospite-lav2'), 'lettore'), dopo2 = await anonimo().rpc('invito.leggi', inv2.invitoProva.token); segreti.push(inv2.invitoProva.token, dopo2.codiceLettura);
  ok(r2.lettura === true && await GL.fallisce('link', 'documenti.apri', dL.id) && await GL.fallisce('link', 'documenti.apri', null) && (await ospite(nuovoLink.codice).rpc('documenti.apri', null)).id === dL.id && await ospite(cl).fallisce('link', 'documenti.apri', dL.id) && (await anonimo().rpc('invito.leggi', tk)).lettura === false && (await ospite(nuovoLink.codice).rpc('documenti.apri', dL.id)).ruolo === 'ospite' && dopo2.lettura === true && (await ospite(dopo2.codiceLettura).rpc('documenti.apri', dL.id)).ruolo === 'ospite', 'lettura riaccesa: i link caduti non tornano validi; valgono i link e gli inviti nuovi');
  /* invito ritirato e rinviato */
  const w4 = await collegaO(dopo2.codiceLettura, dL.id), idInv = attese(await O.rpc('condivisione.membri', dL.id)).find((i) => i.email === posta('ospite-lav2')).invito; await pausa(300);
  const rin = await O.rpc('condivisione.rinvia', dL.id, idInv, { senzaAttesa: true }), c3 = (await anonimo().rpc('invito.leggi', rin.invitoProva.token)).codiceLettura; segreti.push(rin.invitoProva.token, c3); await pausa(300);
  ok(w4.chiuso === 4403 && await ospite(dopo2.codiceLettura).fallisce('link', 'documenti.apri', dL.id) && (await ospite(c3).rpc('documenti.apri', dL.id)).ruolo === 'ospite', 'invito rinviato: il codice di lettura del link di prima cade, vale quello nuovo', w4.chiuso || null);
  const w5 = await collegaO(c3, dL.id); await pausa(300); await O.rpc('condivisione.rimuovi', dL.id, null, idInv); await pausa(300);
  ok(w5.chiuso === 4403 && await ospite(c3).fallisce('link', 'documenti.apri', dL.id), 'invito ritirato: chi leggeva dal suo link viene scollegato', w5.chiuso || null);
  /* scadenza del link (in modalità prova se ne può chiedere una di pochi istanti) e cestino */
  const breve = await O.rpc('condivisione.linkLettura', dL.id, { provaMs: 2000 }), w6 = await collegaO(breve.codice, dL.id), w7 = await collegaO(nuovoLink.codice, dL.id); await pausa(2600);
  ok(w6.chiuso === 4403 && !w7.chiuso && await ospite(breve.codice).fallisce('link', 'documenti.apri', dL.id) && await ospite(breve.codice).fallisce('link', 'documenti.apri', null), 'link di lettura scaduto: la connessione cade da sola (4403) e le chiamate rispondono "link"', w6.chiuso || null);
  await O.rpc('documenti.elimina', dL.id); await pausa(300);
  ok(w7.chiuso === 4403 && await ospite(nuovoLink.codice).fallisce('link', 'documenti.apri', dL.id) && await ospite(nuovoLink.codice).fallisce('link', 'documenti.apri', null) && (await anonimo().rpc('invito.leggi', rI.invitoProva.token)).lettura === true, 'documento nel cestino: gli ospiti vengono scollegati e non leggono più', w7.chiuso || null);
  await O.rpc('documenti.ripristina', dL.id); ok((await ospite(nuovoLink.codice).rpc('documenti.apri', dL.id)).ruolo === 'ospite' && (await ospite(nuovoLink.codice).rpc('documenti.apri', null)).id === dL.id, 'ripristinato il documento, il link di lettura vale di nuovo');
  wm.close();
  /* al massimo 50 ospiti collegati per documento */
  const tanti = []; for (let i = 0; i < 50; i++) tanti.push(await collegaO(nuovoLink.codice, dL.id)); await pausa(400);
  const oltre = await collegaO(nuovoLink.codice, dL.id); await pausa(400);
  ok(tanti.every((w) => !w.chiuso) && oltre.chiuso === 4429 && (await ospite(nuovoLink.codice).rpc('documenti.apri', dL.id)).ruolo === 'ospite', 'cinquanta ospiti collegati: il cinquantunesimo viene chiuso con il codice 4429, ma le sue chiamate restano possibili', oltre.chiuso || null);
  tanti[0].close(); await pausa(400); const posto = await collegaO(nuovoLink.codice, dL.id), wd = await collega(Le, dL.id); await pausa(400); ok(!posto.chiuso && !wd.chiuso, 'uscito un ospite, un altro trova posto; i collaboratori non contano nel tetto');
  await O.rpc('documenti.elimina', dL.id); await O.rpc('documenti.distruggi', dL.id); await pausa(600);
  ok(wd.chiuso === 4403 && await ospite(nuovoLink.codice).fallisce('link', 'documenti.apri', dL.id), 'documento distrutto: collaboratori e ospiti scollegati, link senza valore', wd.chiuso || null); }

/* master: gli indirizzi della variabile MASTER. Le prove valgono in entrambe le configurazioni: con master@esempio.it tra i master, oppure con la variabile vuota */
/* gli indirizzi dei master sono fissi, e i codici via email per uno stesso indirizzo sono al massimo sei all'ora: dalla seconda volta si entra con una password di prova */
const entraFisso = async (c, email) => { const k = chiaveDi(email, 'password di prova ' + email); try { c.x = await c.rpc('accesso.entra', email, k, true); c.token = c.x.token; c.u = c.x.profilo; } catch (e) { if (e.codice !== 'credenziali') throw e; await c.entra(email); await c.rpc('accesso.impostaPassword', k); } segreti.push(c.token, k); return c; };
const M = await entraFisso(nuovo('M'), 'master@esempio.it');
const dM = await O.rpc('documenti.crea', 'zeno', 'Gestione ' + seme); await O.rpc('condivisione.invita', dM.id, Ad.email, 'admin'); await O.rpc('condivisione.invita', dM.id, Ed.email, 'editor'); await O.rpc('zeno.applica', dM.id, [{ t: 'crea', tab: 'gruppi', dati: { id: 'g', nome: 'Riservato' } }]);
ok(O.x.profilo.master === undefined && (await O.rpc('accesso.utente')).master === undefined && await O.fallisce('permesso', 'master.documenti', '', 1) && await O.fallisce('permesso', 'master.registro', dM.id) && await anonimo().fallisce('accesso', 'master.documenti', '', 1) && await anonimo().fallisce('accesso', 'master.registro', dM.id), 'chi non è master non ha il contrassegno e non usa le funzioni di gestione');
if (M.x.profilo.master === true) {
  const M2 = await entraFisso(nuovo('M2'), 'secondo.master@esempio.it');
  ok((await M.rpc('accesso.utente')).master === true && (await M.rpc('profilo.salva', { nome: 'Gestore' })).master === true && M2.x.profilo.master === true, 'master: il profilo proprio porta il contrassegno (gli indirizzi della variabile valgono senza badare a spazi e maiuscole)');
  { const r = await M.rpc('master.documenti', 'gestione ' + seme, 1), x = r.documenti[0];
    ok(chiavi(r) === 'altre,documenti,pagina' && r.pagina === 1 && r.altre === false && r.documenti.length === 1 && chiavi(x) === 'app,eliminato,id,modificato,persone,titolare,titolo' && x.id === dM.id && x.app === 'zeno' && x.persone === 3 && x.eliminato === null && chiavi(x.titolare) === 'email,nome,utente' && x.titolare.email === O.email && x.titolare.nome === 'Osp', 'master.documenti: solo i dati di gestione (titolo, app, titolare, persone, ultima modifica)', x);
    ok((await M.rpc('master.documenti', O.email, 1)).documenti.some((d) => d.id === dM.id) && (await M.rpc('master.documenti', 'OSP', 1)).documenti.some((d) => d.id === dM.id) && (await M.rpc('master.documenti', 'nessun documento ha questo titolo ' + seme, 1)).documenti.length === 0 && !JSON.stringify(r).includes('Riservato'), 'master.documenti: ricerca per titolo, email o nome del titolare; mai il contenuto'); }
  { const tanti = await persona('Tanti'); for (let i = 0; i < 51; i++) await tanti.rpc('documenti.crea', 'iris', 'Pagine ' + seme + ' ' + i); const p1 = await M.rpc('master.documenti', 'pagine ' + seme, 1), p2 = await M.rpc('master.documenti', 'pagine ' + seme, 2), p0 = await M.rpc('master.documenti', 'pagine ' + seme);
    ok(p1.documenti.length === 50 && p1.altre === true && p2.documenti.length === 1 && p2.altre === false && p2.pagina === 2 && p0.pagina === 1 && !p1.documenti.some((d) => d.id === p2.documenti[0].id), 'master.documenti: cinquanta per pagina, con il segno che ce ne sono altre', [p1.documenti.length, p2.documenti.length]); }
  /* senza aggiungersi il master non apre nessun contenuto */
  { const no = await mai(M, 'permesso', [['documenti.apri', dM.id], ['zeno.carica', dM.id], ['zeno.avanzamento', dM.id], ['zeno.applica', dM.id, []], ['zeno.importa', dM.id, {}], ['zeno.salvaVista', { id: 'v', board: dM.id }], ['iris.commenti', dM.id], ['iris.versioni', dM.id], ['iris.commenta', dM.id, 'o', 'x'], ['file.url', fZ.id], ['file.carica', dM.id, 'data:text/plain;base64,QQ==', 'a', ''], ['documenti.rinomina', dM.id, 'x'], ['documenti.elimina', dM.id], ['documenti.ripristina', dM.id], ['condivisione.esci', dM.id]]);
    let rif = false; try { await M.ws(dM.id); } catch (e) { rif = true; }
    ok(no.length === 0 && rif && !(await M.rpc('documenti.elenca', 'zeno')).some((d) => d.id === dM.id) && (await M.rpc('profilo.leggi'))[O.u.id] === undefined && (await M.rpc('zeno.mie')).length === 0, 'il master che non si è aggiunto non apre il documento, non ne legge il contenuto e non lo trova nel suo elenco', no); }
  /* le funzioni di condivisione lo trattano come titolare */
  { const m = await M.rpc('condivisione.membri', dM.id); ok(persone(m).length === 3 && persone(m).every((x) => x.email) && !m.some((x) => x.utente === M.u.id) && (await M.rpc('condivisione.registro', dM.id)).length >= 2, 'il master vede le persone del documento con le email, senza comparire tra loro');
    await M.rpc('condivisione.cambiaRuolo', dM.id, Ad.u.id, 'editor'); ok(await ruoloDi(Ad, dM.id) === 'editor', 'il master declassa un Admin'); await M.rpc('condivisione.cambiaRuolo', dM.id, Ad.u.id, 'admin');
    ok(await M.fallisce('permesso', 'condivisione.cambiaRuolo', dM.id, O.u.id, 'editor') && await M.fallisce('permesso', 'condivisione.rimuovi', dM.id, O.u.id, null) && await M.fallisce('permesso', 'condivisione.cedi', dM.id, M.u.id) && await M.fallisce('permesso', 'condivisione.cedi', dM.id, Le.u.id), 'nemmeno il master declassa o toglie il titolare, né cede a chi non è Admin o Editor del documento');
    await M.rpc('condivisione.cedi', dM.id, Ed.u.id); ok(await ruoloDi(Ed, dM.id) === 'admin+titolare' && await ruoloDi(O, dM.id) === 'admin', 'il master cambia il titolare: chi lo era resta Admin');
    await M.rpc('condivisione.rimuovi', dM.id, Ad.u.id, null); ok(await ruoloDi(Ad, dM.id) === 'permesso', 'il master toglie un Admin');
    const lkm = await M.rpc('condivisione.linkLettura', dM.id, 0); await M.rpc('condivisione.revocaLink', lkm.codice); ok((await M.rpc('condivisione.lettura', dM.id, false)).lettura === false && (await M.rpc('condivisione.lettura', dM.id, true)).lettura === true, 'il master gestisce link e lettura');
    const g = await M.rpc('master.registro', dM.id), gt = await Ed.rpc('condivisione.registro', dM.id), suoi = g.filter((x) => x.master);
    ok(chiavi(g[0]) === 'azione,chi,dettaglio,master,quando' && JSON.stringify(g) === JSON.stringify(gt) && suoi.length === 8 && suoi.every((x) => x.chi.utente === M.u.id && x.chi.nome === 'Gestore') && ['ruolo', 'cedi', 'rimuovi', 'link', 'revoca', 'lettura'].every((a) => suoi.some((x) => x.azione === a)) && suoi.some((x) => /passato da Osp a Edi/.test(x.dettaglio)) && g.filter((x) => !x.master).length >= 2, 'ogni azione del master resta a registro con il suo contrassegno, e gli Admin del documento la vedono', suoi.map((x) => x.azione));
    ok(await O.fallisce('permesso', 'master.registro', dM.id) && await M.fallisce('assente', 'master.registro', 'non-esiste'), 'master.registro: solo per il master'); }
  /* per aprire il contenuto il master deve aggiungersi, e l'aggiunta resta a registro */
  { const r = await M.rpc('condivisione.invita', dM.id, 'Master@Esempio.it', 'lettore'), g = await Ed.rpc('condivisione.registro', dM.id), m = await Ed.rpc('condivisione.membri', dM.id);
    ok(chiavi(r) === 'diretto,inviata' && r.diretto === true && r.inviata === false && g[0].azione === 'entra' && g[0].master === true && g[0].chi.utente === M.u.id && /master/.test(g[0].dettaglio) && m.some((x) => x.utente === M.u.id && x.ruolo === 'lettore'), 'il master si aggiunge al documento: nessuna email, e l\'aggiunta resta a registro, visibile agli Admin', g[0]);
    ok(await ruoloDi(M, dM.id) === 'lettore' && (await M.rpc('zeno.carica', dM.id)).gruppi.g.nome === 'Riservato' && await M.fallisce('permesso', 'documenti.rinomina', dM.id, 'x') && await M.fallisce('permesso', 'zeno.importa', dM.id, {}) && (await M.rpc('zeno.applica', dM.id, [{ t: 'crea', tab: 'gruppi', dati: { id: 'g2', nome: 'No' } }])).rifiutate.length === 1, 'una volta aggiunto, sul contenuto vale il ruolo con cui si è aggiunto');
    await M.rpc('condivisione.esci', dM.id); ok(await ruoloDi(M, dM.id) === 'permesso', 'il master esce dal documento come chiunque'); }
  /* eliminazione definitiva: il titolare o il master, e solo dal cestino */
  { const dx = await O.rpc('documenti.crea', 'iris', 'Da gestire'); ok(await M.fallisce('cestino', 'documenti.distruggi', dx.id) && await M.fallisce('permesso', 'documenti.elimina', dx.id), 'il master non sposta nel cestino un documento di cui non fa parte'); await O.rpc('documenti.elimina', dx.id);
    ok((await M.rpc('master.documenti', O.email, 1)).documenti.find((d) => d.id === dx.id).eliminato !== null, 'la gestione vede quali documenti sono nel cestino'); await M.rpc('documenti.distruggi', dx.id); ok(await O.fallisce('assente', 'documenti.apri', dx.id), 'il master elimina per sempre un documento nel cestino'); }
} else {
  /* variabile MASTER vuota: nessuno è master, nemmeno l'indirizzo dedicato */
  const no = await mai(M, 'permesso', [['master.documenti', '', 1], ['master.registro', dM.id], ['condivisione.membri', dM.id], ['condivisione.cambiaRuolo', dM.id, Ad.u.id, 'editor'], ['condivisione.cedi', dM.id, Ed.u.id], ['condivisione.rimuovi', dM.id, Ad.u.id, null], ['condivisione.invita', dM.id, 'master@esempio.it', 'admin'], ['condivisione.registro', dM.id], ['condivisione.lettura', dM.id, false], ['documenti.apri', dM.id], ['documenti.distruggi', dM.id]]);
  ok(M.x.profilo.master === undefined && (await M.rpc('accesso.utente')).master === undefined && no.length === 0 && await ruoloDi(Ad, dM.id) === 'admin', 'senza la variabile MASTER nessuno è master: l\'indirizzo dedicato è una persona qualunque', no);
}

await pausa(Math.max(0, 30500 - (Date.now() - gScadutoIl)));
ok(await nuovo('z', null, 'zeno').fallisce('accesso', 'accesso.usaLasciapassare', gScaduto) && (await LP.c.rpc('accesso.utente')).id === LP.c.u.id, 'dopo 30 secondi il lasciapassare è scaduto');

/* nel database solo impronte: nessun gettone, chiave, lasciapassare o indirizzo provato compare in chiaro */
{ const da = await l1.rpc('documenti.crea', 'iris', 'Aperta'), wAperta = await collega(l1, da.id), lb = await conPassword(L.email, L.k, true), wChiusa = await collega(lb, da.id); await pausa(200); wChiusa.close(); await pausa(400);
  const out = execFileSync('npx', ['wrangler', 'd1', 'execute', 'nucleo', '--local', '--json', '--command', 'SELECT id, password FROM profili WHERE password IS NOT NULL; SELECT * FROM sessioni; SELECT * FROM lasciapassare; SELECT * FROM tentativi; SELECT * FROM collegamenti; SELECT * FROM codici; SELECT email FROM profili; SELECT chiave FROM contatori; SELECT * FROM inviti; SELECT * FROM inviti_spediti; SELECT * FROM profili WHERE email = \'master@esempio.it\'; SELECT name FROM sqlite_master WHERE type = \'table\''], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], env: Object.assign({}, process.env, { WRANGLER_SEND_METRICS: 'false' }) });
  const [pw, ses, lp, ten, col, cod, prof, cont, inv, sped, mast, tab] = JSON.parse(out.slice(out.indexOf('['))).map((r) => r.results), tutto = JSON.stringify([pw, ses, lp, ten, col, cod, cont, inv, sped]);
  ok(segreti.length > 80 && !segreti.some((x) => tutto.includes(x)), 'nessun segreto in chiaro nel database', segreti.filter((x) => tutto.includes(x)).length);
  ok(pw.length >= 10 && pw.every((r) => /^\d+\$[0-9a-f]{32}\$[0-9a-f]{64}$/.test(r.password)) && new Set(pw.map((r) => r.password.split('$')[1])).size === pw.length, 'password: solo impronte, ognuna con il suo sale', pw.length);
  ok(ses.length > 5 && ses.every((r) => /^[0-9a-f]{64}$/.test(r.token) && r.id && r.id !== r.token) && ses.some((r) => r.token === impronta(l1.token)) && lp.every((r) => /^[0-9a-f]{64}$/.test(r.gettone)), 'sessioni e lasciapassare: solo impronte');
  ok(ten.length >= 4 && ten.every((r) => /^[0-9a-f]{64}$/.test(r.chiave)) && !JSON.stringify([ten, prof, cod, cont]).includes('fantasma'), 'tentativi di password: l\'indirizzo provato non resta scritto da nessuna parte');
  const perEmail = inv.filter((r) => r.tipo === 'email');
  ok(perEmail.length > 20 && perEmail.every((r) => (r.link === null || /^[0-9a-f]{64}$/.test(r.link)) && (r.lettura === null || /^[0-9a-f]{64}$/.test(r.lettura))) && perEmail.some((r) => r.link === impronta(tok) && r.lettura === impronta(cLett)) && sped.length > 10 && sped.every((r) => /^[0-9a-f]{64}$/.test(r.chiave)) && !JSON.stringify(sped).includes('@'), 'inviti via email: del gettone del link e del codice di lettura restano solo le impronte; degli invii per coppia solo un\'impronta', perEmail.length);
  ok(mast.length === 1 && chiavi(mast[0]) === 'avatar,creato,email,id,nome,password,preferenze' && !tab.some((t) => /master|gestor/i.test(t.name)), 'il master non è scritto nel database: il suo profilo è una riga come le altre', tab.map((t) => t.name));
  const chiuse = [s1, s2, s3, s4, S.c].map((c) => impronta(c.token)); ok(!ses.some((r) => chiuse.includes(r.token)) && !col.some((r) => chiuse.includes(r.sessione)), 'delle sessioni chiuse non resta nulla, nemmeno le connessioni annotate', col.length);
  ok(col.some((r) => r.sessione === impronta(l1.token) && r.documento === da.id) && !col.some((r) => r.sessione === impronta(lb.token)) && ses.some((r) => r.token === impronta(lb.token)), 'ogni connessione aperta è annotata per sessione e documento; chiusa la connessione, l\'annotazione sparisce', col); wAperta.close(); }

console.log(passate + ' prove passate, ' + fallite + ' fallite');
process.exit(fallite ? 1 : 0);
