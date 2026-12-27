/* nucleo - prova delle migrazioni 0.7, 0.8, 0.9 e 0.9.1. Avvio (dalla cartella server, senza server acceso): `node prove/migrazione.mjs`.
   Crea in una cartella temporanea un database con lo schema della 0.6 (prove/schema-0.6.sql) e dei dati, e prova la migrazione
   migrazioni/0.7.sql nei tre modi in cui si può applicare:
   1. tutta insieme (il file intero): nessun dato perso, struttura uguale a quella di schema.sql da zero, seconda applicazione senza danni;
   2. a gruppi, come dice la procedura del README: dopo ogni gruppo il controllo scritto nel file dà il risultato atteso;
   3. un'istruzione alla volta, con un'interruzione dopo ciascuna: in ogni punto il Worker della 0.6 continua a leggere e scrivere,
      e la ripresa (controlli, poi solo ciò che manca) porta sempre allo stesso risultato.
   I controlli e i risultati attesi si leggono dal file della migrazione: la prova usa le stesse interrogazioni della procedura.
   Non tocca il database locale di sviluppo. Variabile facoltativa: TMP_PROVE=<cartella per i database temporanei>. */
import { execFile, execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let passate = 0, fallite = 0;
const ok = (cond, nome, extra) => { if (cond) passate++; else { fallite++; console.log('FALLITA: ' + nome + (extra !== undefined ? ' -> ' + JSON.stringify(extra).slice(0, 1500) : '')); } };
const base = mkdtempSync(join(process.env.TMP_PROVE || tmpdir(), 'nucleo-migrazione-'));
const argomenti = (dir, arg) => ['wrangler', 'd1', 'execute', 'nucleo', '--local', '--persist-to', join(base, dir), '--json', ...arg], opzioni = { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: Object.assign({}, process.env, { WRANGLER_SEND_METRICS: 'false' }) };
const leggi = (out) => JSON.parse(out.slice(out.indexOf('[')));
const d1 = (dir, ...arg) => leggi(execFileSync('npx', argomenti(dir, arg), Object.assign({ stdio: ['ignore', 'pipe', 'pipe'] }, opzioni)));
/* la stessa cosa senza fermare il programma, per provare più database insieme */
const d1poi = (dir, ...arg) => new Promise((si, no) => execFile('npx', argomenti(dir, arg), opzioni, (e, out, err) => { if (e) no(Object.assign(e, { stdout: out, stderr: err })); else { try { si(leggi(out)); } catch (x) { no(x); } } }));
const file = (dir, f) => d1(dir, '--file', f);
const sql = (dir, q) => d1(dir, '--command', q)[0].results;
const fallisce = (f) => { try { f(); return false; } catch (e) { return true; } };
let n = 0; const scrivi = (righe) => { const f = join(base, 'dati-' + (++n) + '.sql'); writeFileSync(f, righe.join('\n') + '\n'); return f; }, script = (dir, righe) => file(dir, scrivi(righe));
const copia = (da, a) => cpSync(join(base, da), join(base, a), { recursive: true });
const inParallelo = async (lista, quanti, f) => { const out = []; let i = 0; await Promise.all(Array.from({ length: quanti }, async () => { while (i < lista.length) { const k = i++; out[k] = await f(lista[k], k); } })); return out; };
/* struttura di un database: colonne di ogni tabella (nell'ordine) e indici con le loro colonne */
const Q_COLONNE = 'SELECT m.name AS tabella, t.cid, t.name, t.type, t."notnull" AS obbligatoria, t.dflt_value AS predefinito, t.pk FROM sqlite_master m, pragma_table_info(m.name) t WHERE m.type = \'table\' AND m.name NOT LIKE \'sqlite_%\' AND m.name NOT LIKE \'_cf_%\' AND m.name <> \'d1_migrations\' ORDER BY m.name, t.cid';
const Q_INDICI = 'SELECT m.name AS tabella, l.name AS indice, l."unique" AS unico, l.partial AS parziale, l.origin AS origine, i.seqno, i.name AS colonna FROM sqlite_master m, pragma_index_list(m.name) l, pragma_index_info(l.name) i WHERE m.type = \'table\' AND m.name NOT LIKE \'sqlite_%\' AND m.name NOT LIKE \'_cf_%\' ORDER BY m.name, l.origin, i.name, i.seqno';
const indici = (r) => r.map((x) => Object.assign(x, { indice: /^sqlite_autoindex_/.test(x.indice) ? 'automatico' : x.indice })).sort((a, b) => JSON.stringify(a) < JSON.stringify(b) ? -1 : 1);
const struttura = (dir) => ({ colonne: sql(dir, Q_COLONNE), indici: indici(sql(dir, Q_INDICI)) });
const TABELLE = ['profili', 'codici', 'sessioni', 'documenti', 'membri', 'inviti', 'contatti', 'file', 'viste', 'contatori'];
const conta = (dir) => sql(dir, 'SELECT ' + TABELLE.map((t) => '(SELECT COUNT(*) FROM ' + t + ') AS ' + t).join(', '))[0];
/* i dati della 0.6, colonna per colonna: solo le righe che c'erano prima (quelle scritte dopo dal Worker della 0.6 hanno nomi che cominciano con "w06") */
const IMMAGINE = ['SELECT id, email, nome, avatar, preferenze, creato FROM profili WHERE id NOT LIKE \'w06%\' ORDER BY id', 'SELECT token, utente, creato, visto, scade FROM sessioni WHERE token NOT LIKE \'w06%\' ORDER BY token',
  'SELECT id, app, titolo, descrizione, proprietario, creato, modificato, eliminato FROM documenti WHERE id NOT LIKE \'w06%\' ORDER BY id', 'SELECT * FROM membri WHERE documento NOT LIKE \'w06%\' ORDER BY documento, utente',
  'SELECT codice, tipo, documento, email, ruolo, creato, scadenza, usato FROM inviti WHERE codice NOT LIKE \'w06%\' ORDER BY codice', 'SELECT * FROM contatti ORDER BY id', 'SELECT * FROM file ORDER BY id',
  'SELECT * FROM viste ORDER BY utente, id', 'SELECT * FROM codici WHERE email NOT LIKE \'w06%\'', 'SELECT * FROM contatori WHERE chiave NOT LIKE \'ip:%\''];
const immagine = (dir) => JSON.stringify(d1(dir, '--command', IMMAGINE.join('; ')).map((r) => r.results));

/* la migrazione come la legge chi la applica: i gruppi, le loro istruzioni, il controllo e il risultato atteso di ciascuno */
const leggiGruppi = (nome) => {
  const gruppi = [];
  for (const r of readFileSync(nome, 'utf8').split('\n')) {
    const g = /^-- GRUPPO (\d+)/.exec(r), c = /^-- controllo: (.+)$/.exec(r), a = /^-- atteso: (.+)$/.exec(r), G = gruppi[gruppi.length - 1];
    if (g) gruppi.push({ n: +g[1], ripetibile: /Ripetibile/.test(r), controllo: '', atteso: '', testo: [] });
    else if (G && c) G.controllo = c[1]; else if (G && a) G.atteso = a[1]; else if (G && !/^\s*--/.test(r)) G.testo.push(r);
  }
  gruppi.forEach((G) => { G.istruzioni = G.testo.join('\n').split(/;[ \t]*(?:\n|$)/).map((x) => x.trim()).filter(Boolean).map((x) => x + ';'); }); return gruppi;
};
const gruppi = leggiGruppi('migrazioni/0.7.sql');
const tutte = gruppi.flatMap((G) => G.istruzioni), [G1, G2, G3] = gruppi;
/* il risultato di un controllo è quello atteso? "N righe (a, b, c)" oppure "nome = valore, nome = valore" */
const completo = (G, righe) => { const m = /^(\d+) righe \((.+)\)$/.exec(G.atteso); if (m) return righe.length === +m[1] && m[2].split(',').map((x) => x.trim()).sort().join() === righe.map((x) => Object.values(x)[0]).sort().join(); return righe.length === 1 && G.atteso.split(',').every((x) => { const [k, v] = x.split('=').map((y) => y.trim()); return String(righe[0][k]) === v; }); };
/* la colonna che un'istruzione del gruppo 2 aggiunge, nella forma del controllo: tabella.colonna */
const colonnaDi = (istr) => { const m = /^ALTER TABLE (\w+) ADD COLUMN (\w+)/.exec(istr); return m ? m[1] + '.' + m[2] : null; };
/* ciò che il Worker della 0.6 fa sul database a ogni accesso e a ogni documento, con le sue stesse istruzioni: deve riuscire in ogni momento */
const lavoro06 = (k) => { const p = 'w06' + k, ora = '\'2026-12-26T10:00:00.000Z\''; return [
  'INSERT INTO profili (id, email, nome, avatar, preferenze, creato) VALUES (\'' + p + '\', \'' + p + '@esempio.it\', \'\', NULL, \'{}\', ' + ora + ') ON CONFLICT(email) DO NOTHING',
  'INSERT INTO sessioni (token, utente, creato, visto, scade) VALUES (\'' + p + 'a\', \'' + p + '\', 1, 1, 4000000000000)', 'INSERT INTO sessioni (token, utente, creato, visto, scade) VALUES (\'' + p + 'b\', \'' + p + '\', 1, 1, 4000000000000)', 'INSERT INTO sessioni (token, utente, creato, visto, scade) VALUES (\'' + p + 'c\', \'' + p + '\', 1, 1, 4000000000000)',
  'SELECT p.*, s.visto AS s_visto FROM sessioni s JOIN profili p ON p.id = s.utente WHERE s.token = \'' + p + 'a\' AND s.scade > 5',
  'SELECT p.*, s.visto AS s_visto FROM sessioni s JOIN profili p ON p.id = s.utente WHERE s.token = \'impronta1\' AND s.scade > 5',
  'INSERT INTO documenti (id, app, titolo, descrizione, proprietario, creato, modificato, eliminato) VALUES (\'' + p + 'd\', \'iris\', \'Nuovo\', \'\', \'' + p + '\', ' + ora + ', ' + ora + ', NULL)',
  'INSERT INTO inviti (codice, tipo, documento, email, ruolo, creato, scadenza, usato) VALUES (\'' + p + 'i\', \'email\', \'' + p + 'd\', \'x@esempio.it\', \'lettore\', ' + ora + ', NULL, NULL)',
  'INSERT INTO inviti (codice, tipo, documento, email, ruolo, creato, scadenza, usato) VALUES (\'' + p + 'l\', \'link\', \'' + p + 'd\', NULL, \'editor\', ' + ora + ', NULL, NULL)',
  'INSERT INTO membri (documento, utente, ruolo, dal) VALUES (\'' + p + 'd\', \'u1\', \'editor\', ' + ora + ') ON CONFLICT(documento, utente) DO UPDATE SET ruolo = \'editor\'',
  'SELECT d.*, m.ruolo AS m_ruolo FROM documenti d LEFT JOIN membri m ON m.documento = d.id AND m.utente = \'u1\' WHERE d.id = \'' + p + 'd\'',
  'INSERT INTO codici (email, codice, link, scade, inviato, tentativi, n, finestra, richiesta) VALUES (\'' + p + '@esempio.it\', \'c\', \'l\', 9, 9, 0, 1, 9, \'r\') ON CONFLICT(email) DO UPDATE SET codice = \'c\', tentativi = 0',
  'INSERT INTO contatori (chiave, n) VALUES (\'ip:2026-12-26:10.0.0.1\', 1) ON CONFLICT(chiave) DO UPDATE SET n = n + 1 RETURNING n',
  'DELETE FROM sessioni WHERE token = \'' + p + 'c\'', 'DELETE FROM sessioni WHERE scade < 5'
]; };
const lavoroRiuscito = (r, k) => r.length === 15 && r.every((x) => x.success) && r[4].results.length === 1 && r[4].results[0].email === 'w06' + k + '@esempio.it' && r[5].results.length === 1 && r[5].results[0].id === 'u2' && r[10].results.length === 1 && r[10].results[0].m_ruolo === 'editor' && r[10].results[0].proprietario === 'w06' + k && r[12].results[0].n >= 1;

try {
  /* un database della 0.6 con dati veri */
  file('vecchio', 'prove/schema-0.6.sql');
  const riga = [];
  for (let i = 1; i <= 40; i++) riga.push('INSERT INTO profili (id, email, nome, avatar, preferenze, creato) VALUES (\'u' + i + '\', \'p' + i + '@esempio.it\', \'Persona ' + i + '\', ' + (i % 3 ? 'NULL' : '\'data:image/png;base64,AAAA\'') + ', \'{"tema":"scuro"}\', \'2026-12-0' + (1 + i % 9) + 'T10:00:00.000Z\');');
  for (let i = 1; i <= 60; i++) riga.push('INSERT INTO sessioni (token, utente, creato, visto, scade) VALUES (\'impronta' + i + '\', \'u' + (1 + i % 40) + '\', ' + (1700000000000 + i) + ', ' + (1700000100000 + i) + ', ' + (4000000000000 + i) + ');');
  for (let i = 1; i <= 30; i++) riga.push('INSERT INTO documenti (id, app, titolo, descrizione, proprietario, creato, modificato, eliminato) VALUES (\'d' + i + '\', \'' + (i % 2 ? 'iris' : 'zeno') + '\', \'Documento ' + i + ' con l\'\'apostrofo\', \'Descrizione\', \'u' + (1 + i % 5) + '\', \'2026-12-10T08:00:00.000Z\', \'2026-12-20T09:00:00.000Z\', ' + (i % 7 ? 'NULL' : '\'2026-12-21T09:00:00.000Z\'') + ');');
  for (let i = 1; i <= 30; i++) for (let k = 10; k < 14; k++) riga.push('INSERT INTO membri (documento, utente, ruolo, dal) VALUES (\'d' + i + '\', \'u' + (k + i % 20) + '\', \'' + (k % 2 ? 'editor' : 'lettore') + '\', \'2026-12-11T08:00:00.000Z\');');
  for (let i = 1; i <= 20; i++) riga.push('INSERT INTO inviti (codice, tipo, documento, email, ruolo, creato, scadenza, usato) VALUES (\'invito' + i + '\', \'email\', \'d' + i + '\', \'nuovo' + i + '@esempio.it\', \'editor\', \'2026-12-12T08:00:00.000Z\', NULL, ' + (i % 4 ? 'NULL' : '\'2026-12-13T08:00:00.000Z\'') + ');');
  for (let i = 1; i <= 10; i++) riga.push('INSERT INTO inviti (codice, tipo, documento, email, ruolo, creato, scadenza, usato) VALUES (\'link' + i + '\', \'link\', \'d' + i + '\', NULL, \'lettore\', \'2026-12-12T08:00:00.000Z\', \'2027-01-12T08:00:00.000Z\', NULL);');
  for (let i = 1; i <= 15; i++) riga.push('INSERT INTO contatti (id, proprietario, email, nome, creato) VALUES (\'k' + i + '\', \'u1\', \'p' + (i + 1) + '@esempio.it\', \'Contatto ' + i + '\', \'2026-12-12T08:00:00.000Z\');');
  for (let i = 1; i <= 12; i++) riga.push('INSERT INTO file (id, documento, nome, tipo, dimensione, creato) VALUES (\'f' + i + '\', \'d' + i + '\', \'foto.png\', \'image/png\', ' + (1000 * i) + ', \'2026-12-12T08:00:00.000Z\');');
  for (let i = 1; i <= 8; i++) riga.push('INSERT INTO viste (utente, id, board, v) VALUES (\'u' + i + '\', \'v' + i + '\', \'d2\', \'{"id":"v' + i + '","board":"d2"}\');');
  riga.push('INSERT INTO codici (email, codice, link, scade, inviato, tentativi, n, finestra, richiesta) VALUES (\'p1@esempio.it\', \'c\', \'l\', 4000000000000, 1700000000000, 2, 3, 1700000000000, \'r\');');
  riga.push('INSERT INTO contatori (chiave, n) VALUES (\'email:2026-12-26\', 17);');
  script('vecchio', riga); copia('vecchio', 'base');
  const prima = conta('vecchio'), datiPrima = immagine('vecchio');
  ok(prima.profili === 40 && prima.sessioni === 60 && prima.documenti === 30 && prima.membri === 120 && prima.inviti === 30, 'database della 0.6 con i dati', prima);
  ok(gruppi.length === 3 && G1.ripetibile && !G2.ripetibile && G3.ripetibile && gruppi.every((G) => G.controllo && G.atteso && G.istruzioni.length >= 5) && G2.istruzioni.every(colonnaDi) && tutte.every((x) => /^(CREATE TABLE IF NOT EXISTS|CREATE (UNIQUE )?INDEX IF NOT EXISTS|ALTER TABLE \w+ ADD COLUMN|UPDATE) /.test(x)) && !tutte.some((x) => /\b(DROP|RENAME|DELETE)\b/.test(x)),
    'la migrazione è fatta di tre gruppi con il loro controllo, e solo di aggiunte: nessuna tabella viene tolta, rinominata o ricostruita', gruppi.map((G) => [G.n, G.istruzioni.length]));

  /* 1. tutta insieme */
  file('vecchio', 'migrazioni/0.7.sql');
  ok(JSON.stringify(conta('vecchio')) === JSON.stringify(prima), 'dopo la migrazione nessuna riga persa', conta('vecchio'));
  ok(immagine('vecchio') === datiPrima, 'i dati della 0.6 sono identici dopo la migrazione');
  { const s = sql('vecchio', 'SELECT COUNT(*) AS n, COUNT(DISTINCT id) AS d, SUM(length(id) = 32) AS l, SUM(persistente) AS p, SUM(verifica) AS v, SUM(app = \'\') AS a FROM sessioni')[0]; ok(s.n === 60 && s.d === 60 && s.l === 60 && s.p === 60 && s.v === 0 && s.a === 60, 'sessioni: identificativi unici, persistenti, senza verifica recente', s); }
  { const i = sql('vecchio', 'SELECT COUNT(*) AS n, SUM(i.da = d.proprietario) AS da, SUM(i.invii) AS invii, SUM(i.link IS NULL AND i.lettura IS NULL AND i.inviato IS NULL) AS vuoti FROM inviti i JOIN documenti d ON d.id = i.documento')[0]; ok(i.n === 30 && i.da === 30 && i.invii === 0 && i.vuoti === 30, 'inviti: mandati dal titolare, nessuna email inviata', i); }
  { const x = sql('vecchio', 'SELECT (SELECT COUNT(*) FROM documenti WHERE lettura = 1) AS lettura, (SELECT COUNT(*) FROM profili WHERE password IS NULL) AS senza, (SELECT COUNT(*) FROM tentativi) + (SELECT COUNT(*) FROM lasciapassare) + (SELECT COUNT(*) FROM collegamenti) + (SELECT COUNT(*) FROM registro) + (SELECT COUNT(*) FROM eliminati) + (SELECT COUNT(*) FROM inviti_spediti) AS nuove')[0]; ok(x.lettura === 30 && x.senza === 40 && x.nuove === 0, 'documenti con la lettura accesa, profili senza password, tabelle nuove vuote', x); }
  ok(gruppi.every((G) => completo(G, sql('vecchio', G.controllo))), 'dopo il file intero i controlli dei tre gruppi danno il risultato atteso', gruppi.map((G) => sql('vecchio', G.controllo)));

  /* stessa struttura dello schema della 0.7 (prove/schema-0.7.sql) applicato a un database vuoto */
  file('nuovo', 'prove/schema-0.7.sql');
  const a = struttura('vecchio'), b = struttura('nuovo'), forma = JSON.stringify(b);
  ok(a.colonne.length > 60 && JSON.stringify(a.colonne) === JSON.stringify(b.colonne), 'colonne uguali a quelle di schema.sql', a.colonne.filter((x, i) => JSON.stringify(x) !== JSON.stringify(b.colonne[i])).slice(0, 3));
  ok(a.indici.length > 15 && JSON.stringify(a.indici) === JSON.stringify(b.indici), 'indici uguali a quelli di schema.sql', [a.indici.length, b.indici.length]);
  ok(a.colonne.some((x) => x.tabella === 'sessioni' && x.name === 'id' && x.obbligatoria === 1) && a.indici.some((x) => x.tabella === 'sessioni' && x.colonna === 'id' && x.unico === 1), 'identificativo di sessione obbligatorio e unico');
  ok(fallisce(() => sql('vecchio', 'INSERT INTO sessioni (token, utente, creato, visto, scade, id) SELECT \'doppia\', utente, 1, 1, 1, id FROM sessioni WHERE token = \'impronta1\'')) && sql('vecchio', 'SELECT COUNT(*) AS n FROM sessioni WHERE token = \'doppia\'')[0].n === 0, 'due sessioni non possono avere lo stesso identificativo pubblico');

  /* schema.sql si può rieseguire sul database migrato; la migrazione una seconda volta si ferma senza toccare nulla */
  file('vecchio', 'prove/schema-0.7.sql'); file('nuovo', 'prove/schema-0.7.sql');
  ok(JSON.stringify(struttura('vecchio')) === JSON.stringify(a) && immagine('vecchio') === datiPrima, 'schema.sql rieseguito non cambia nulla');
  ok(fallisce(() => file('vecchio', 'migrazioni/0.7.sql')) && JSON.stringify(struttura('vecchio')) === JSON.stringify(a) && immagine('vecchio') === datiPrima, 'la migrazione applicata due volte si ferma senza danni');
  { const errori = G2.istruzioni.map((x) => { try { sql('vecchio', x); return 'riuscita'; } catch (e) { return /duplicate column name/.test(String(e.stdout) + String(e.stderr)) ? 'doppia' : 'altro'; } });
    ok(errori.every((x) => x === 'doppia') && JSON.stringify(struttura('vecchio')) === JSON.stringify(a) && immagine('vecchio') === datiPrima, 'ogni istruzione del gruppo 2 ripetuta risponde "duplicate column name" e non cambia nulla', errori); }

  /* il Worker della 0.6 scrive ancora sul database migrato (finestra tra migrazione e pubblicazione): le sue sessioni nascono senza
     identificativo pubblico e i suoi inviti senza "da"; ripetere il gruppo 3 dopo la pubblicazione li mette a posto */
  { const r = d1('vecchio', '--command', lavoro06('m').join('; ')); ok(lavoroRiuscito(r, 'm'), 'le scritture e le letture della 0.6 valgono ancora sul database migrato', r.map((x) => x.success));
    const s0 = sql('vecchio', 'SELECT id FROM sessioni WHERE token IN (\'w06ma\', \'w06mb\')'), i0 = sql('vecchio', 'SELECT lettura, invii, da FROM inviti WHERE codice = \'w06mi\'')[0];
    ok(s0.length === 2 && s0.every((x) => x.id === '') && sql('vecchio', 'SELECT lettura FROM documenti WHERE id = \'w06md\'')[0].lettura === 1 && i0.invii === 0 && i0.da === null && !completo(G3, sql('vecchio', G3.controllo)), 'le righe scritte dalla 0.6 prendono i valori di partenza: sessioni senza identificativo (più d\'una insieme), documenti con la lettura accesa', [s0, i0]);
    script('vecchio', G3.istruzioni); const s1 = sql('vecchio', 'SELECT id FROM sessioni WHERE token IN (\'w06ma\', \'w06mb\')');
    ok(s1.length === 2 && s1[0].id !== s1[1].id && s1.every((x) => x.id.length === 32) && sql('vecchio', 'SELECT da FROM inviti WHERE codice = \'w06mi\'')[0].da === 'w06m' && completo(G3, sql('vecchio', G3.controllo)) && immagine('vecchio') === datiPrima && JSON.stringify(struttura('vecchio')) === JSON.stringify(a), 'ripetuto il gruppo 3, ogni sessione ha il suo identificativo e ogni invito chi lo ha mandato', s1); }

  /* dalla 0.7 alla 0.8: solo tabelle nuove, ripetibile, con lo stesso risultato dello schema della 0.8 (prove/schema-0.8.sql) da zero */
  { const G8 = leggiGruppi('migrazioni/0.8.sql'), ist = G8.flatMap((G) => G.istruzioni); copia('vecchio', 'otto'); const prima8 = immagine('otto');
    ok(G8.length === 1 && G8[0].ripetibile && ist.length === 10 && ist.every((x) => /^CREATE (TABLE|(UNIQUE )?INDEX) IF NOT EXISTS /.test(x)) && !completo(G8[0], sql('otto', G8[0].controllo)), '0.8: un solo gruppo, solo tabelle e indici nuovi, e il suo controllo dice che mancano', ist.length);
    file('otto', 'migrazioni/0.8.sql'); file('da-zero8', 'prove/schema-0.8.sql'); const s8 = JSON.stringify(struttura('otto'));
    ok(s8 === JSON.stringify(struttura('da-zero8')) && s8 !== forma && completo(G8[0], sql('otto', G8[0].controllo)), '0.8: la struttura è quella dello schema della 0.8 da zero, e il controllo dà il risultato atteso', sql('otto', G8[0].controllo));
    file('otto', 'migrazioni/0.8.sql'); file('otto', 'prove/schema-0.8.sql'); ok(JSON.stringify(struttura('otto')) === s8 && immagine('otto') === prima8, '0.8: ripetuta non cambia nulla, e i dati che c\'erano sono intatti');
    ok(sql('otto', 'INSERT INTO legami (id, tipo, lavagna, oggetto, board, elemento, chi, il) VALUES (\'a\', \'postit\', \'l\', \'o\', \'b\', \'e\', \'u\', \'x\') RETURNING sospeso')[0].sospeso === 0 && fallisce(() => sql('otto', 'INSERT INTO legami (id, tipo, lavagna, oggetto, board, elemento, chi, il) VALUES (\'c\', \'voto\', \'l\', \'o\', \'b\', \'f\', \'u\', \'x\')')), '0.8: un oggetto ha un solo legame');
    /* dalla 0.8 alla 0.9: di nuovo solo tabelle nuove, con lo stesso risultato dello schema della 0.9 (prove/schema-0.9.sql) da zero */
    const G9 = leggiGruppi('migrazioni/0.9.sql'), ist9 = G9.flatMap((G) => G.istruzioni); copia('otto', 'nove'); const prima9 = immagine('nove');
    ok(G9.length === 1 && G9[0].ripetibile && ist9.length === 4 && ist9.every((x) => /^CREATE (TABLE|(UNIQUE )?INDEX) IF NOT EXISTS /.test(x)) && !completo(G9[0], sql('nove', G9[0].controllo)), '0.9: un solo gruppo, solo tabelle e indici nuovi, e il suo controllo prima dice che manca');
    file('nove', 'migrazioni/0.9.sql'); file('da-zero9', 'prove/schema-0.9.sql'); const s9 = JSON.stringify(struttura('nove'));
    ok(s9 === JSON.stringify(struttura('da-zero9')) && s9 !== s8 && completo(G9[0], sql('nove', G9[0].controllo)), '0.9: la struttura è quella dello schema della 0.9 da zero, e il controllo dà il risultato atteso', sql('nove', G9[0].controllo));
    file('nove', 'migrazioni/0.9.sql'); file('nove', 'prove/schema-0.9.sql'); ok(JSON.stringify(struttura('nove')) === s9 && immagine('nove') === prima9 && sql('nove', 'SELECT COUNT(*) AS n FROM legami')[0].n === 1, '0.9: ripetuta non cambia nulla, e i dati che c\'erano sono intatti');
    /* dalla 0.9 all'abilitazione all'assistente (0.9.1): una tabella nuova, con lo stesso risultato di schema.sql da zero. Chi aveva già attivato
       l'assistente resta con la sua attivazione, ma senza abilitazione: la tabella nasce vuota */
    sql('nove', 'INSERT INTO consensi (utente, il) VALUES (\'u\', \'x\')'); const G91 = leggiGruppi('migrazioni/0.9.1.sql'), ist91 = G91.flatMap((G) => G.istruzioni), prima91 = immagine('nove');
    ok(G91.length === 1 && G91[0].ripetibile && ist91.length === 1 && /^CREATE TABLE IF NOT EXISTS abilitati /.test(ist91[0]) && !completo(G91[0], sql('nove', G91[0].controllo)), '0.9.1: un solo gruppo, una sola tabella nuova, e il suo controllo prima dice che manca');
    file('nove', 'migrazioni/0.9.1.sql'); file('da-zero', 'schema.sql'); const s91 = JSON.stringify(struttura('nove'));
    ok(s91 === JSON.stringify(struttura('da-zero')) && s91 !== s9 && completo(G91[0], sql('nove', G91[0].controllo)), '0.9.1: la struttura è quella di schema.sql da zero, e il controllo dà il risultato atteso', sql('nove', G91[0].controllo));
    file('nove', 'migrazioni/0.9.1.sql'); file('nove', 'schema.sql'); ok(JSON.stringify(struttura('nove')) === s91 && immagine('nove') === prima91 && sql('nove', 'SELECT COUNT(*) AS n FROM consensi')[0].n === 1 && sql('nove', 'SELECT COUNT(*) AS n FROM abilitati')[0].n === 0, '0.9.1: ripetuta non cambia nulla, i dati che c\'erano sono intatti e nessuno nasce abilitato'); }

  /* 2. a gruppi, come nella procedura: un gruppo, il suo controllo, poi il successivo */
  { copia('base', 'gruppi'); const esiti = [];
    for (const G of gruppi) {
      const primaDelGruppo = G === G3 ? null : completo(G, sql('gruppi', G.controllo)); script('gruppi', G.istruzioni);
      esiti.push({ gruppo: G.n, primaIncompleto: primaDelGruppo === null ? 'non si chiede' : !primaDelGruppo, dopoCompleto: completo(G, sql('gruppi', G.controllo)), dati: immagine('gruppi') === datiPrima, lavoro06: lavoroRiuscito(d1('gruppi', '--command', lavoro06('g' + G.n).join('; ')), 'g' + G.n) });
    }
    ok(esiti.every((e) => e.primaIncompleto && e.dopoCompleto && e.dati && e.lavoro06), 'a gruppi: prima di ogni gruppo il suo controllo dice che manca, dopo dà il risultato atteso; dati intatti e Worker della 0.6 al lavoro dopo ciascuno', esiti);
    script('gruppi', G1.istruzioni); script('gruppi', G3.istruzioni);
    ok(JSON.stringify(struttura('gruppi')) === forma && immagine('gruppi') === datiPrima && gruppi.every((G) => completo(G, sql('gruppi', G.controllo))), 'a gruppi: i gruppi 1 e 3 si possono ripetere, e alla fine la struttura è quella di schema.sql'); }

  /* 3. un'istruzione alla volta, con un'interruzione dopo ciascuna. Per ogni punto: il Worker della 0.6 lavora sul database lasciato a metà,
     poi si riprende come dice il README (controllo del gruppo 1 e, se manca qualcosa, tutto il gruppo 1; controllo del gruppo 2 e solo le
     colonne che mancano; tutto il gruppo 3) e si guarda il risultato */
  { const fineDati = IMMAGINE.length, tagli = Array.from({ length: tutte.length - 1 }, (x, i) => i + 1);
    const esiti = await inParallelo(tagli, 6, async (k) => {
      const dir = 'taglio' + k, e = { taglio: k, dopo: tutte[k - 1].slice(0, 60) }; copia('base', dir);
      try {
        await d1poi(dir, '--file', scrivi(tutte.slice(0, k)));
        const r = await d1poi(dir, '--command', IMMAGINE.concat(lavoro06(k), [G1.controllo, G2.controllo]).join('; '));
        e.dati = JSON.stringify(r.slice(0, fineDati).map((x) => x.results)) === datiPrima; e.lavoro06 = lavoroRiuscito(r.slice(fineDati, fineDati + 15), k);
        const g1 = completo(G1, r[fineDati + 15].results), presenti = r[fineDati + 16].results.map((x) => Object.values(x)[0]), mancano = G2.istruzioni.filter((x) => !presenti.includes(colonnaDi(x)));
        e.previsto = g1 === (k >= G1.istruzioni.length) && mancano.length === Math.max(0, Math.min(G2.istruzioni.length, G1.istruzioni.length + G2.istruzioni.length - k));
        await d1poi(dir, '--file', scrivi((g1 ? [] : G1.istruzioni).concat(mancano, G3.istruzioni)));
        const f = await d1poi(dir, '--command', IMMAGINE.concat([G1.controllo, G2.controllo, G3.controllo, Q_COLONNE, Q_INDICI, 'SELECT COUNT(*) AS n, COUNT(DISTINCT id) AS d, SUM(id = \'\') AS vuoti FROM sessioni']).join('; '));
        e.datiDopo = JSON.stringify(f.slice(0, fineDati).map((x) => x.results)) === datiPrima; e.controlli = gruppi.every((G, i) => completo(G, f[fineDati + i].results));
        /* alla struttura si aggiungono solo le righe scritte dal Worker della 0.6 durante l'interruzione: le tabelle sono le stesse di schema.sql */
        e.struttura = JSON.stringify({ colonne: f[fineDati + 3].results, indici: indici(f[fineDati + 4].results) }) === forma; const s = f[fineDati + 5].results[0]; e.sessioni = s.n === 62 && s.d === 62 && s.vuoti === 0;
      } catch (x) { e.errore = (String(x.stdout || '') + String(x.stderr || x.message)).replace(/\s+/g, ' ').slice(0, 300); }
      return e;
    });
    const no = (campo) => esiti.filter((e) => !e[campo]).map((e) => e.taglio + ' (dopo "' + e.dopo + '"' + (e.errore ? ': ' + e.errore : '') + ')');
    console.log('  interruzioni provate: ' + esiti.length + ' (una dopo ogni istruzione, tranne l\'ultima)');
    ok(esiti.length === tutte.length - 1 && esiti.length >= 25 && no('dati').length === 0, 'interruzione dopo ogni istruzione: in ogni punto i dati della 0.6 sono intatti', no('dati').slice(0, 4));
    ok(no('lavoro06').length === 0, 'interruzione dopo ogni istruzione: in ogni punto il Worker della 0.6 continua a leggere e scrivere (accessi, sessioni, documenti, inviti, codici)', no('lavoro06').slice(0, 4));
    ok(no('previsto').length === 0, 'interruzione dopo ogni istruzione: i controlli dei gruppi 1 e 2 dicono esattamente che cosa manca', no('previsto').slice(0, 4));
    ok(no('controlli').length === 0 && no('datiDopo').length === 0, 'ripresa dopo ogni interruzione: applicando solo ciò che manca la migrazione si completa, con i dati intatti', no('controlli').concat(no('datiDopo')).slice(0, 4));
    ok(no('struttura').length === 0 && no('sessioni').length === 0, 'ripresa dopo ogni interruzione: la struttura è quella di schema.sql, e ogni sessione (anche quelle aperte nel frattempo dalla 0.6) ha il suo identificativo', no('struttura').concat(no('sessioni')).slice(0, 4)); }
} finally { rmSync(base, { recursive: true, force: true }); }

console.log(passate + ' prove passate, ' + fallite + ' fallite');
process.exit(fallite ? 1 : 0);
