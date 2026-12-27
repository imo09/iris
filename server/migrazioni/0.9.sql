-- nucleo - migrazione del database dalla 0.8 alla 0.9.
-- Aggiunge soltanto: tre tabelle nuove con un indice. Non tocca nessuna tabella che c'è già, quindi il Worker della 0.8 continua a
-- funzionare prima, durante e dopo. Va applicata prima di pubblicare il Worker della 0.9. Un database nuovo non ne ha bisogno: schema.sql
-- crea già tutto, con lo stesso risultato. Ripetibile quante volte si vuole: crea solo ciò che manca.
--   in locale:   npx wrangler d1 execute nucleo --local --file migrazioni/0.9.sql

-- GRUPPO 1 - tabelle nuove e loro indice. Ripetibile: crea solo ciò che manca.
-- controllo: SELECT COUNT(*) AS n FROM sqlite_master WHERE (type = 'table' AND name IN ('uso', 'consensi', 'impostazioni')) OR (type = 'index' AND name IN ('uso_utente'));
-- atteso: n = 4

-- consumi dell'assistente: solo contatori, mai il testo delle richieste. Una riga per giorno, persona, app e modello. utente vuoto: conti eliminati.
-- entrata e uscita in token, costo in milionesimi di USD
CREATE TABLE IF NOT EXISTS uso (
  giorno TEXT NOT NULL,
  utente TEXT NOT NULL,
  app TEXT NOT NULL,
  modello TEXT NOT NULL,
  richieste INTEGER NOT NULL DEFAULT 0,
  entrata INTEGER NOT NULL DEFAULT 0,
  uscita INTEGER NOT NULL DEFAULT 0,
  costo INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (giorno, utente, app, modello)
);
CREATE INDEX IF NOT EXISTS uso_utente ON uso (utente, giorno);

-- chi ha attivato l'assistente, e quando: senza questa riga nessun contenuto esce verso Anthropic
CREATE TABLE IF NOT EXISTS consensi (
  utente TEXT PRIMARY KEY,
  il TEXT NOT NULL
);

-- impostazioni della piattaforma decise dal master. chiave "assistente": tetti, modello iniziale e interruttore; "avviso|AAAA-MM": soglia già segnalata
CREATE TABLE IF NOT EXISTS impostazioni (
  chiave TEXT PRIMARY KEY,
  v TEXT NOT NULL,
  chi TEXT NOT NULL,
  il TEXT NOT NULL
);
