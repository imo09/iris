-- nucleo - migrazione del database dalla 0.6 alla 0.7.
-- Si applica una volta sola a un database creato con lo schema della 0.6 (una seconda volta si ferma alla prima riga, senza toccare nulla):
--   in locale   npx wrangler d1 execute nucleo --local --file migrazioni/0.7.sql
--   in remoto   npx wrangler d1 execute nucleo --remote --file migrazioni/0.7.sql
-- Non perde dati: aggiunge colonne e tabelle e ricostruisce la sola tabella delle sessioni, conservandone le righe.
-- Va applicata prima di pubblicare il Worker della 0.7; nel frattempo il Worker della 0.6 continua a funzionare sul database migrato.
-- Un database nuovo non ne ha bisogno: schema.sql crea già tutto, con lo stesso risultato.

-- profili: impronta della password (giri, sale, impronta), assente finché la persona non ne imposta una
ALTER TABLE profili ADD COLUMN password TEXT;

-- tentativi di password falliti e blocco, per indirizzo (di cui si conserva solo l'impronta)
CREATE TABLE IF NOT EXISTS tentativi (
  chiave TEXT PRIMARY KEY,
  errori INTEGER NOT NULL DEFAULT 0,
  blocco INTEGER NOT NULL DEFAULT 0,
  visto INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS tentativi_visto ON tentativi (visto);

-- sessioni: identificativo pubblico, app, etichetta del dispositivo, durata e momento della verifica via email.
-- La tabella si ricostruisce perché una colonna obbligatoria e unica non si può aggiungere a una tabella esistente;
-- le sessioni aperte restano valide e ricevono un identificativo nuovo. App ed etichetta si riempiono al primo uso.
CREATE TABLE sessioni_07 (
  token TEXT PRIMARY KEY,
  utente TEXT NOT NULL,
  creato INTEGER NOT NULL,
  visto INTEGER NOT NULL,
  scade INTEGER NOT NULL,
  id TEXT NOT NULL UNIQUE DEFAULT (lower(hex(randomblob(16)))),
  app TEXT NOT NULL DEFAULT '',
  etichetta TEXT NOT NULL DEFAULT '',
  persistente INTEGER NOT NULL DEFAULT 1,
  verifica INTEGER NOT NULL DEFAULT 0
);
INSERT INTO sessioni_07 (token, utente, creato, visto, scade) SELECT token, utente, creato, visto, scade FROM sessioni;
DROP TABLE sessioni;
ALTER TABLE sessioni_07 RENAME TO sessioni;
CREATE INDEX IF NOT EXISTS sessioni_utente ON sessioni (utente);
CREATE INDEX IF NOT EXISTS sessioni_scade ON sessioni (scade);

-- lasciapassare tra le app: monouso, 30 secondi, del gettone si conserva solo l'impronta
CREATE TABLE IF NOT EXISTS lasciapassare (
  gettone TEXT PRIMARY KEY,
  sessione TEXT NOT NULL,
  utente TEXT NOT NULL,
  app TEXT NOT NULL,
  scade INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS lasciapassare_sessione ON lasciapassare (sessione);

-- connessioni in tempo reale aperte, per sessione e documento
CREATE TABLE IF NOT EXISTS collegamenti (
  sessione TEXT NOT NULL,
  documento TEXT NOT NULL,
  PRIMARY KEY (sessione, documento)
);
CREATE INDEX IF NOT EXISTS collegamenti_documento ON collegamenti (documento);

-- documenti: lettura con il link, accesa in partenza
ALTER TABLE documenti ADD COLUMN lettura INTEGER NOT NULL DEFAULT 1;

-- membri: il ruolo non ha vincoli nel database, quindi il nuovo valore "admin" non chiede modifiche alla tabella

-- inviti: link dell'email, codice di lettura, chi ha invitato, ultimo invio e numero di invii.
-- Gli inviti già in attesa li ha mandati il titolare (nella 0.6 invitava solo lui) e non hanno ancora un'email inviata
ALTER TABLE inviti ADD COLUMN link TEXT;
ALTER TABLE inviti ADD COLUMN lettura TEXT;
ALTER TABLE inviti ADD COLUMN da TEXT;
ALTER TABLE inviti ADD COLUMN inviato TEXT;
ALTER TABLE inviti ADD COLUMN invii INTEGER NOT NULL DEFAULT 0;
UPDATE inviti SET da = (SELECT proprietario FROM documenti WHERE documenti.id = inviti.documento) WHERE da IS NULL;
CREATE INDEX IF NOT EXISTS inviti_link ON inviti (link);
CREATE INDEX IF NOT EXISTS inviti_lettura ON inviti (lettura);

-- ultimo invio dell'email d'invito per coppia documento e indirizzo (di cui resta solo l'impronta): al massimo una ogni 24 ore
CREATE TABLE IF NOT EXISTS inviti_spediti (
  chiave TEXT PRIMARY KEY,
  il INTEGER NOT NULL
);

-- registro delle azioni di gestione dei documenti (chi le ha fatte, con il nome di quel momento, e se in veste di master)
CREATE TABLE IF NOT EXISTS registro (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  documento TEXT NOT NULL,
  il TEXT NOT NULL,
  chi TEXT NOT NULL,
  nome TEXT NOT NULL DEFAULT '',
  master INTEGER NOT NULL DEFAULT 0,
  azione TEXT NOT NULL,
  dettaglio TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS registro_documento ON registro (documento, id);
