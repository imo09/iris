/* nucleo - prova della migrazione 0.7. Avvio (dalla cartella server, senza server acceso): `node prove/migrazione.mjs`.
   Crea in una cartella temporanea un database con lo schema della 0.6 (prove/schema-0.6.sql) e dei dati, applica
   migrazioni/0.7.sql e controlla che nessun dato sia perso, che la struttura sia la stessa di schema.sql da zero
   e che il Worker della 0.6 possa ancora scrivere sul database migrato. Non tocca il database locale di sviluppo. */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let passate = 0, fallite = 0;
const ok = (cond, nome, extra) => { if (cond) passate++; else { fallite++; console.log('FALLITA: ' + nome + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); } };
const base = mkdtempSync(join(tmpdir(), 'nucleo-migrazione-'));
const d1 = (dir, ...arg) => {
  const out = execFileSync('npx', ['wrangler', 'd1', 'execute', 'nucleo', '--local', '--persist-to', join(base, dir), '--json', ...arg], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: Object.assign({}, process.env, { WRANGLER_SEND_METRICS: 'false' }) });
  return JSON.parse(out.slice(out.indexOf('[')));
};
const file = (dir, f) => d1(dir, '--file', f);
const sql = (dir, q) => d1(dir, '--command', q)[0].results;
const fallisce = (f) => { try { f(); return false; } catch (e) { return true; } };
let n = 0; const script = (dir, righe) => { const f = join(base, 'dati-' + (++n) + '.sql'); writeFileSync(f, righe.join('\n') + '\n'); return file(dir, f); };
/* struttura di un database: colonne di ogni tabella (nell'ordine) e indici con le loro colonne */
const struttura = (dir) => ({
  colonne: sql(dir, 'SELECT m.name AS tabella, t.cid, t.name, t.type, t."notnull" AS obbligatoria, t.dflt_value AS predefinito, t.pk FROM sqlite_master m, pragma_table_info(m.name) t WHERE m.type = \'table\' AND m.name NOT LIKE \'sqlite_%\' AND m.name NOT LIKE \'_cf_%\' AND m.name <> \'d1_migrations\' ORDER BY m.name, t.cid'),
  indici: sql(dir, 'SELECT m.name AS tabella, l.name AS indice, l."unique" AS unico, l.origin AS origine, i.seqno, i.name AS colonna FROM sqlite_master m, pragma_index_list(m.name) l, pragma_index_info(l.name) i WHERE m.type = \'table\' AND m.name NOT LIKE \'sqlite_%\' AND m.name NOT LIKE \'_cf_%\' ORDER BY m.name, l.origin, i.name, i.seqno')
    .map((x) => Object.assign(x, { indice: /^sqlite_autoindex_/.test(x.indice) ? 'automatico' : x.indice })).sort((a, b) => JSON.stringify(a) < JSON.stringify(b) ? -1 : 1)
});
const conta = (dir) => sql(dir, 'SELECT ' + ['profili', 'codici', 'sessioni', 'documenti', 'membri', 'inviti', 'contatti', 'file', 'viste', 'contatori'].map((t) => '(SELECT COUNT(*) FROM ' + t + ') AS ' + t).join(', '))[0];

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
  script('vecchio', riga);
  const prima = conta('vecchio');
  const immagine = (dir) => JSON.stringify(d1(dir, '--command', [
    'SELECT id, email, nome, avatar, preferenze, creato FROM profili ORDER BY id', 'SELECT token, utente, creato, visto, scade FROM sessioni ORDER BY token',
    'SELECT id, app, titolo, descrizione, proprietario, creato, modificato, eliminato FROM documenti ORDER BY id', 'SELECT * FROM membri ORDER BY documento, utente',
    'SELECT codice, tipo, documento, email, ruolo, creato, scadenza, usato FROM inviti ORDER BY codice', 'SELECT * FROM contatti ORDER BY id', 'SELECT * FROM file ORDER BY id',
    'SELECT * FROM viste ORDER BY utente, id', 'SELECT * FROM codici', 'SELECT * FROM contatori'
  ].join('; ')).map((r) => r.results));
  const datiPrima = immagine('vecchio');
  ok(prima.profili === 40 && prima.sessioni === 60 && prima.documenti === 30 && prima.membri === 120 && prima.inviti === 30, 'database della 0.6 con i dati', prima);

  /* la migrazione */
  file('vecchio', 'migrazioni/0.7.sql');
  ok(JSON.stringify(conta('vecchio')) === JSON.stringify(prima), 'dopo la migrazione nessuna riga persa', conta('vecchio'));
  ok(immagine('vecchio') === datiPrima, 'i dati della 0.6 sono identici dopo la migrazione');
  { const s = sql('vecchio', 'SELECT COUNT(*) AS n, COUNT(DISTINCT id) AS d, SUM(length(id) = 32) AS l, SUM(persistente) AS p, SUM(verifica) AS v, SUM(app = \'\') AS a FROM sessioni')[0]; ok(s.n === 60 && s.d === 60 && s.l === 60 && s.p === 60 && s.v === 0 && s.a === 60, 'sessioni: identificativi unici, persistenti, senza verifica recente', s); }
  { const i = sql('vecchio', 'SELECT COUNT(*) AS n, SUM(i.da = d.proprietario) AS da, SUM(i.invii) AS invii, SUM(i.link IS NULL AND i.lettura IS NULL AND i.inviato IS NULL) AS vuoti FROM inviti i JOIN documenti d ON d.id = i.documento')[0]; ok(i.n === 30 && i.da === 30 && i.invii === 0 && i.vuoti === 30, 'inviti: mandati dal titolare, nessuna email inviata', i); }
  { const x = sql('vecchio', 'SELECT (SELECT COUNT(*) FROM documenti WHERE lettura = 1) AS lettura, (SELECT COUNT(*) FROM profili WHERE password IS NULL) AS senza, (SELECT COUNT(*) FROM tentativi) + (SELECT COUNT(*) FROM lasciapassare) + (SELECT COUNT(*) FROM collegamenti) + (SELECT COUNT(*) FROM registro) AS nuove')[0]; ok(x.lettura === 30 && x.senza === 40 && x.nuove === 0, 'documenti con la lettura accesa, profili senza password, tabelle nuove vuote', x); }

  /* stessa struttura di schema.sql applicato a un database vuoto */
  file('nuovo', 'schema.sql');
  const a = struttura('vecchio'), b = struttura('nuovo');
  ok(a.colonne.length > 60 && JSON.stringify(a.colonne) === JSON.stringify(b.colonne), 'colonne uguali a quelle di schema.sql', a.colonne.filter((x, i) => JSON.stringify(x) !== JSON.stringify(b.colonne[i])).slice(0, 3));
  ok(a.indici.length > 15 && JSON.stringify(a.indici) === JSON.stringify(b.indici), 'indici uguali a quelli di schema.sql', [a.indici.length, b.indici.length]);
  ok(a.colonne.some((x) => x.tabella === 'sessioni' && x.name === 'id' && x.obbligatoria === 1) && a.indici.some((x) => x.tabella === 'sessioni' && x.colonna === 'id' && x.unico === 1), 'identificativo di sessione obbligatorio e unico');

  /* schema.sql si può rieseguire sul database migrato; la migrazione una seconda volta si ferma senza toccare nulla */
  file('vecchio', 'schema.sql'); file('nuovo', 'schema.sql');
  ok(JSON.stringify(struttura('vecchio')) === JSON.stringify(a) && immagine('vecchio') === datiPrima, 'schema.sql rieseguito non cambia nulla');
  ok(fallisce(() => file('vecchio', 'migrazioni/0.7.sql')) && JSON.stringify(struttura('vecchio')) === JSON.stringify(a) && immagine('vecchio') === datiPrima, 'la migrazione applicata due volte si ferma senza danni');

  /* il Worker della 0.6 scrive ancora sul database migrato (finestra tra migrazione e pubblicazione) */
  script('vecchio', [
    'INSERT INTO sessioni (token, utente, creato, visto, scade) VALUES (\'impronta-a\', \'u1\', 1, 1, 4000000000000);', 'INSERT INTO sessioni (token, utente, creato, visto, scade) VALUES (\'impronta-b\', \'u1\', 1, 1, 4000000000000);',
    'INSERT INTO profili (id, email, nome, avatar, preferenze, creato) VALUES (\'u99\', \'p99@esempio.it\', \'\', NULL, \'{}\', \'2026-12-26T10:00:00.000Z\');',
    'INSERT INTO documenti (id, app, titolo, descrizione, proprietario, creato, modificato, eliminato) VALUES (\'d99\', \'iris\', \'Nuovo\', \'\', \'u99\', \'2026-12-26T10:00:00.000Z\', \'2026-12-26T10:00:00.000Z\', NULL);',
    'INSERT INTO inviti (codice, tipo, documento, email, ruolo, creato, scadenza, usato) VALUES (\'invito99\', \'email\', \'d99\', \'x@esempio.it\', \'lettore\', \'2026-12-26T10:00:00.000Z\', NULL, NULL);'
  ]);
  { const s = sql('vecchio', 'SELECT id FROM sessioni WHERE token IN (\'impronta-a\', \'impronta-b\')'); ok(s.length === 2 && s[0].id !== s[1].id && s[0].id.length === 32, 'le scritture della 0.6 valgono ancora: sessione con identificativo proprio', s); }
  ok(sql('vecchio', 'SELECT lettura FROM documenti WHERE id = \'d99\'')[0].lettura === 1 && sql('vecchio', 'SELECT invii FROM inviti WHERE codice = \'invito99\'')[0].invii === 0, 'le scritture della 0.6 valgono ancora: documenti e inviti');
} finally { rmSync(base, { recursive: true, force: true }); }

console.log(passate + ' prove passate, ' + fallite + ' fallite');
process.exit(fallite ? 1 : 0);
