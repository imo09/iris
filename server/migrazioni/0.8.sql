-- nucleo - migrazione del database dalla 0.7 alla 0.8.
-- Aggiunge soltanto: cinque tabelle nuove con i loro indici. Non tocca nessuna tabella che c'è già, quindi il Worker della 0.7 continua a
-- funzionare prima, durante e dopo. Va applicata prima di pubblicare il Worker della 0.8. Un database nuovo non ne ha bisogno: schema.sql
-- crea già tutto, con lo stesso risultato. Ripetibile quante volte si vuole: crea solo ciò che manca.
--   in locale:   npx wrangler d1 execute nucleo --local --file migrazioni/0.8.sql

-- GRUPPO 1 - tabelle nuove e loro indici. Ripetibile: crea solo ciò che manca.
-- controllo: SELECT COUNT(*) AS n FROM sqlite_master WHERE (type = 'table' AND name IN ('legami', 'avvii', 'nomi_gruppi', 'avvisi_ignorati', 'richieste')) OR (type = 'index' AND name IN ('legami_unico', 'legami_board', 'legami_oggetto', 'legami_lavagna', 'richieste_utente'))
-- atteso: n = 10

-- legami vivi tra una lavagna di iris e una board di zeno. tipo: postit (post-it e attività), voto (oggetto votato e priorità), lavagna (lavagna collegata
-- a un elemento o alla board), coppia (template e modello gemelli), scheda (scheda viva). oggetto: l'oggetto della lavagna, vuoto se il legame è della
-- lavagna intera; elemento: l'elemento della board, vuoto se è della board intera. chi e il: chi lo ha creato e quando.
-- sospeso 1: l'elemento è stato eliminato in zeno (se torna, il legame torna)
CREATE TABLE IF NOT EXISTS legami (
  id TEXT PRIMARY KEY,
  tipo TEXT NOT NULL,
  lavagna TEXT NOT NULL,
  oggetto TEXT NOT NULL DEFAULT '',
  board TEXT NOT NULL,
  elemento TEXT NOT NULL DEFAULT '',
  chi TEXT NOT NULL,
  il TEXT NOT NULL,
  sospeso INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS legami_unico ON legami (lavagna, oggetto, board, elemento, tipo);
CREATE INDEX IF NOT EXISTS legami_board ON legami (board, elemento);
-- un oggetto della lavagna ha un solo legame; un elemento, o una board, ha una sola lavagna collegata
CREATE UNIQUE INDEX IF NOT EXISTS legami_oggetto ON legami (lavagna, oggetto) WHERE oggetto <> '';
CREATE UNIQUE INDEX IF NOT EXISTS legami_lavagna ON legami (board, elemento) WHERE tipo = 'lavagna';

-- contenuto con cui parte un documento creato dall'altra app: il template o il modello da applicare alla prima apertura, che lo consuma
CREATE TABLE IF NOT EXISTS avvii (
  documento TEXT PRIMARY KEY,
  v TEXT NOT NULL
);

-- nomi dati ai gruppi di documenti collegati: ognuno vede i suoi gruppi e dà loro il suo nome, che resta legato a un documento del gruppo
CREATE TABLE IF NOT EXISTS nomi_gruppi (
  utente TEXT NOT NULL,
  documento TEXT NOT NULL,
  nome TEXT NOT NULL,
  il TEXT NOT NULL,
  PRIMARY KEY (utente, documento)
);

-- avvisi di accesso che una persona ha scelto di ignorare: chi (persona) non può aprire che cosa (documento), e di che tipo era l'avviso (serve, facoltativo)
CREATE TABLE IF NOT EXISTS avvisi_ignorati (
  utente TEXT NOT NULL,
  documento TEXT NOT NULL,
  persona TEXT NOT NULL,
  tipo TEXT NOT NULL,
  PRIMARY KEY (utente, documento, persona, tipo)
);

-- richieste di accesso a un documento, viste dai suoi Admin dentro l'app. stato: chiesta, rifiutata (si può chiedere di nuovo dopo un giorno),
-- tentativo (la persona ha provato a modificare un post-it collegato a quella board, senza chiedere nulla)
CREATE TABLE IF NOT EXISTS richieste (
  documento TEXT NOT NULL,
  utente TEXT NOT NULL,
  stato TEXT NOT NULL,
  il TEXT NOT NULL,
  PRIMARY KEY (documento, utente)
);
CREATE INDEX IF NOT EXISTS richieste_utente ON richieste (utente);
