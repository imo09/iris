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
    const r = await fetch(API + '/rpc', { method: 'POST', headers: Object.assign({ 'content-type': 'application/json', Origin: c.origine, 'CF-Connecting-IP': c.ip }, c.ua ? { 'User-Agent': c.ua } : {}, c.token ? { authorization: 'Bearer ' + c.token } : {}), body: JSON.stringify({ f, a, app: c.app || undefined, tab: c.tab }) });
    const j = await r.json(); if (j.errore) { const e = new Error(j.errore.messaggio); e.codice = j.errore.codice; e.stato = r.status; e.attesa = j.errore.attesa; throw e; } return j.r;
  };
  c.fallisce = async (codice, f, ...a) => { try { await c.rpc(f, ...a); return false; } catch (e) { return e.codice === codice ? true : (console.log('  atteso ' + codice + ', avuto ' + e.codice + ': ' + e.message), false); } };
  c.errore = async (f, ...a) => { try { await c.rpc(f, ...a); return {}; } catch (e) { return e; } };
  c.entra = async (email, resta) => { const r = await c.rpc('accesso.inviaCodice', email); const x = await c.rpc('accesso.verificaCodice', email, r.codiceProva, r.richiesta, resta); c.token = x.token; c.u = x.profilo; c.x = x; return x.profilo; };
  c.ws = (doc) => new Promise((si, no) => {
    const w = new WebSocket(API.replace(/^http/, 'ws') + '/ws/' + doc, ['np', c.token, c.tab]); w.binaryType = 'arraybuffer'; w.msg = [];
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
ok(d.titolo === 'Lavagna di prova' && d.ruolo === 'proprietario', 'documento creato');
ok(await A.fallisce('app', 'documenti.crea', 'altro', 'x'), 'app sconosciuta');
ok(await B.fallisce('permesso', 'documenti.apri', d.id), 'estraneo non apre');
ok(await B.fallisce('assente', 'documenti.apri', 'non-esiste'), 'documento assente');
ok(!(await B.rpc('profilo.leggi'))[A.u.id], 'estraneo non vede il profilo');
{ const p = (await B.rpc('profilo.leggi', [A.u.id]))[A.u.id]; ok(p && p.nome === 'Anna' && p.email === undefined, 'di un id noto solo il nome, senza email', p); }
ok(await B.fallisce('permesso', 'condivisione.invita', d.id, ec, 'editor'), 'solo il proprietario invita');
ok(await A.fallisce('ruolo', 'condivisione.invita', d.id, eb, 'proprietario'), 'ruolo non invitabile');
ok((await A.rpc('condivisione.invita', d.id, eb, 'lettore')).diretto === true, 'invito diretto');
ok((await A.rpc('condivisione.invita', d.id, ec, 'editor')).diretto === false, 'invito in attesa');
{ const m = await A.rpc('condivisione.membri', d.id); ok(m.length === 3 && m[0].ruolo === 'proprietario' && m[1].ruolo === 'lettore' && m[2].inAttesa, 'elenco membri', m); }
ok((await B.rpc('documenti.apri', d.id)).ruolo === 'lettore', 'il lettore apre');
{ const p = (await B.rpc('profilo.leggi'))[A.u.id]; ok(p && p.nome === 'Anna' && p.email === undefined, 'il collaboratore vede il nome del proprietario, non l\'email', p); ok((await A.rpc('profilo.leggi'))[B.u.id].email === eb, 'il proprietario vede l\'email dei suoi membri'); }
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
ok(await C.fallisce('permesso', 'condivisione.links', d.id), 'solo il proprietario vede i link');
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
await A.rpc('iris.aggiornaCommento', d.id, cm.id, { eliminato: true }); ok((await A.rpc('iris.commenti', d.id)).length === 1, 'il proprietario elimina');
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
ok(await C.fallisce('permesso', 'zeno.importa', z.id, {}), 'solo il proprietario importa');
await A.rpc('zeno.importa', z.id, { gruppi: { g: { id: 'g', nome: 'Nuovo' } }, elementi: {}, celle: {}, storico: [{ x: 1 }], altro: 1 });
{ const b = await A.rpc('zeno.carica', z.id); ok(Object.keys(b.gruppi).join() === 'g' && b.storico.length === 0 && Object.keys(b.celle).length === 0 && b.altro === undefined, 'board importata', b); }
await B.rpc('zeno.salvaVista', { id: 'v1', board: z.id, nome: 'Mia' }); await B.rpc('zeno.salvaVista', { id: 'v1', board: z.id, nome: 'Mia 2' });
ok(await D2.fallisce('permesso', 'zeno.salvaVista', { id: 'vx', board: z.id }) && await B.fallisce('assente', 'zeno.salvaVista', { id: 'vx', board: 'non-esiste' }), 'viste solo su board accessibili');
{ const v = await B.rpc('zeno.viste', z.id); ok(v.length === 1 && v[0].nome === 'Mia 2' && (await C.rpc('zeno.viste', z.id)).length === 0, 'viste personali'); await B.rpc('zeno.eliminaVista', 'v1'); ok((await B.rpc('zeno.viste', z.id)).length === 0, 'vista eliminata'); }
/* eventi zeno via tempo reale, senza Yjs */
{ const w1 = await A.ws(z.id), w2 = await C.ws(z.id); w1.send(JSON.stringify({ t: 'ciao' })); await pausa(200); ok(w1.msg.some((m) => m.t === 'pronto'), 'pronto anche senza lavagna'); await C.rpc('zeno.applica', z.id, [{ t: 'crea', tab: 'elementi', dati: { id: 'e5', gruppo: 'g', nome: 'E' } }]); await pausa(200); ok(w1.msg.some((m) => m.cosa === 'zeno') && !w2.msg.some((m) => m.cosa === 'zeno'), 'evento zeno agli altri collegati'); w1.close(); w2.close(); }

/* cestino e uscita */
await A.rpc('documenti.elimina', d.id); ok((await A.rpc('documenti.apri', d.id)).eliminato, 'nel cestino'); await A.rpc('documenti.ripristina', d.id); ok(!(await A.rpc('documenti.apri', d.id)).eliminato, 'ripristinato');
await A.rpc('condivisione.invita', z.id, ec, 'editor');
await A.rpc('documenti.elimina', z.id);
ok(await C.fallisce('cestino', 'zeno.applica', z.id, [{ t: 'crea', tab: 'elementi', dati: { id: 'e7', nome: 'x' } }]) && await A.fallisce('cestino', 'documenti.rinomina', z.id, 'x') && (await C.rpc('zeno.carica', z.id)).gruppi.g, 'nel cestino il documento si legge ma non si modifica');
ok(await C.fallisce('permesso', 'documenti.distruggi', z.id) && await A.fallisce('cestino', 'documenti.distruggi', d.id), 'distruggere: solo il proprietario e solo dal cestino');
ok(await A.fallisce('permesso', 'condivisione.esci', z.id), 'il proprietario non esce dal proprio documento');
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
await pausa(Math.max(0, 30500 - (Date.now() - gScadutoIl)));
ok(await nuovo('z', null, 'zeno').fallisce('accesso', 'accesso.usaLasciapassare', gScaduto) && (await LP.c.rpc('accesso.utente')).id === LP.c.u.id, 'dopo 30 secondi il lasciapassare è scaduto');

/* nel database solo impronte: nessun gettone, chiave, lasciapassare o indirizzo provato compare in chiaro */
{ const da = await l1.rpc('documenti.crea', 'iris', 'Aperta'), wAperta = await collega(l1, da.id), lb = await conPassword(L.email, L.k, true), wChiusa = await collega(lb, da.id); await pausa(200); wChiusa.close(); await pausa(400);
  const out = execFileSync('npx', ['wrangler', 'd1', 'execute', 'nucleo', '--local', '--json', '--command', 'SELECT id, password FROM profili WHERE password IS NOT NULL; SELECT * FROM sessioni; SELECT * FROM lasciapassare; SELECT * FROM tentativi; SELECT * FROM collegamenti; SELECT * FROM codici; SELECT email FROM profili; SELECT chiave FROM contatori'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], env: Object.assign({}, process.env, { WRANGLER_SEND_METRICS: 'false' }) });
  const [pw, ses, lp, ten, col, cod, prof, cont] = JSON.parse(out.slice(out.indexOf('['))).map((r) => r.results), tutto = JSON.stringify([pw, ses, lp, ten, col, cod, cont]);
  ok(segreti.length > 80 && !segreti.some((x) => tutto.includes(x)), 'nessun segreto in chiaro nel database', segreti.filter((x) => tutto.includes(x)).length);
  ok(pw.length >= 10 && pw.every((r) => /^\d+\$[0-9a-f]{32}\$[0-9a-f]{64}$/.test(r.password)) && new Set(pw.map((r) => r.password.split('$')[1])).size === pw.length, 'password: solo impronte, ognuna con il suo sale', pw.length);
  ok(ses.length > 5 && ses.every((r) => /^[0-9a-f]{64}$/.test(r.token) && r.id && r.id !== r.token) && ses.some((r) => r.token === impronta(l1.token)) && lp.every((r) => /^[0-9a-f]{64}$/.test(r.gettone)), 'sessioni e lasciapassare: solo impronte');
  ok(ten.length >= 4 && ten.every((r) => /^[0-9a-f]{64}$/.test(r.chiave)) && !JSON.stringify([ten, prof, cod, cont]).includes('fantasma'), 'tentativi di password: l\'indirizzo provato non resta scritto da nessuna parte');
  const chiuse = [s1, s2, s3, s4, S.c].map((c) => impronta(c.token)); ok(!ses.some((r) => chiuse.includes(r.token)) && !col.some((r) => chiuse.includes(r.sessione)), 'delle sessioni chiuse non resta nulla, nemmeno le connessioni annotate', col.length);
  ok(col.some((r) => r.sessione === impronta(l1.token) && r.documento === da.id) && !col.some((r) => r.sessione === impronta(lb.token)) && ses.some((r) => r.token === impronta(lb.token)), 'ogni connessione aperta è annotata per sessione e documento; chiusa la connessione, l\'annotazione sparisce', col); wAperta.close(); }

console.log(passate + ' prove passate, ' + fallite + ' fallite');
process.exit(fallite ? 1 : 0);
