-- nucleo - schema del database D1 comune a iris e zeno (conti, documenti, condivisione).
-- Il contenuto dei documenti (board, lavagne, file) sta nell'oggetto Documento di ciascun documento.
-- Lo script si può rieseguire: crea solo ciò che manca.

CREATE TABLE IF NOT EXISTS profili (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  nome TEXT NOT NULL DEFAULT '',
  avatar TEXT,
  preferenze TEXT NOT NULL DEFAULT '{}',
  creato TEXT NOT NULL
);

-- codici di accesso: del codice e del link si conserva solo l'impronta
CREATE TABLE IF NOT EXISTS codici (
  email TEXT PRIMARY KEY,
  codice TEXT,
  link TEXT,
  scade INTEGER NOT NULL,
  inviato INTEGER NOT NULL,
  tentativi INTEGER NOT NULL DEFAULT 0,
  n INTEGER NOT NULL DEFAULT 0,
  finestra INTEGER NOT NULL DEFAULT 0,
  richiesta TEXT
);
CREATE INDEX IF NOT EXISTS codici_link ON codici (link);

-- sessioni: del gettone si conserva solo l'impronta
CREATE TABLE IF NOT EXISTS sessioni (
  token TEXT PRIMARY KEY,
  utente TEXT NOT NULL,
  creato INTEGER NOT NULL,
  visto INTEGER NOT NULL,
  scade INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessioni_utente ON sessioni (utente);
CREATE INDEX IF NOT EXISTS sessioni_scade ON sessioni (scade);

CREATE TABLE IF NOT EXISTS documenti (
  id TEXT PRIMARY KEY,
  app TEXT NOT NULL,
  titolo TEXT NOT NULL,
  descrizione TEXT NOT NULL DEFAULT '',
  proprietario TEXT NOT NULL,
  creato TEXT NOT NULL,
  modificato TEXT NOT NULL,
  eliminato TEXT
);
CREATE INDEX IF NOT EXISTS documenti_proprietario ON documenti (proprietario, app);

CREATE TABLE IF NOT EXISTS membri (
  documento TEXT NOT NULL,
  utente TEXT NOT NULL,
  ruolo TEXT NOT NULL,
  dal TEXT NOT NULL,
  PRIMARY KEY (documento, utente)
);
CREATE INDEX IF NOT EXISTS membri_utente ON membri (utente);

-- inviti: per email (in attesa del primo accesso) e link con ruolo e scadenza
CREATE TABLE IF NOT EXISTS inviti (
  codice TEXT PRIMARY KEY,
  tipo TEXT NOT NULL,
  documento TEXT NOT NULL,
  email TEXT,
  ruolo TEXT NOT NULL,
  creato TEXT NOT NULL,
  scadenza TEXT,
  usato TEXT
);
CREATE INDEX IF NOT EXISTS inviti_documento ON inviti (documento);
CREATE INDEX IF NOT EXISTS inviti_email ON inviti (email);

CREATE TABLE IF NOT EXISTS contatti (
  id TEXT PRIMARY KEY,
  proprietario TEXT NOT NULL,
  email TEXT NOT NULL,
  nome TEXT NOT NULL,
  creato TEXT NOT NULL,
  UNIQUE (proprietario, email)
);

CREATE TABLE IF NOT EXISTS file (
  id TEXT PRIMARY KEY,
  documento TEXT NOT NULL,
  nome TEXT NOT NULL,
  tipo TEXT NOT NULL DEFAULT '',
  dimensione INTEGER NOT NULL,
  creato TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS file_documento ON file (documento);

-- viste salvate di zeno, personali
CREATE TABLE IF NOT EXISTS viste (
  utente TEXT NOT NULL,
  id TEXT NOT NULL,
  board TEXT NOT NULL,
  v TEXT NOT NULL,
  PRIMARY KEY (utente, id)
);

-- contatori giornalieri (tetto delle email inviate)
CREATE TABLE IF NOT EXISTS contatori (
  chiave TEXT PRIMARY KEY,
  n INTEGER NOT NULL
);
