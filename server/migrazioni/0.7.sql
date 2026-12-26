-- nucleo - migrazione del database dalla 0.6 alla 0.7.
-- Aggiunge soltanto: tabelle, colonne e indici nuovi. Non cancella, non rinomina e non ricostruisce nulla, quindi in nessun momento
-- manca una tabella o un dato, e dopo ogni singola istruzione il Worker della 0.6 continua a funzionare sul database.
-- Va applicata prima di pubblicare il Worker della 0.7. Un database nuovo non ne ha bisogno: schema.sql crea già tutto, con lo stesso risultato.
--
-- Tre gruppi, da applicare in ordine. Ogni istruzione finisce con un punto e virgola a fine riga e vale da sola (tutto o niente).
-- Sotto ogni gruppo: "controllo" è l'interrogazione da lanciare dopo il gruppo, "atteso" il suo risultato quando il gruppo è completo.
-- La procedura per il database remoto, il controllo dopo ogni gruppo e la ripresa dopo un'interruzione sono in README.md ("Pubblicazione").
--   in locale, tutto insieme:   npx wrangler d1 execute nucleo --local --file migrazioni/0.7.sql
-- Applicato una seconda volta per intero, il file si ferma alla prima istruzione del gruppo 2 senza toccare nulla.

-- GRUPPO 1 - tabelle nuove e loro indici. Ripetibile: crea solo ciò che manca.
-- controllo: SELECT COUNT(*) AS n FROM sqlite_master WHERE (type = 'table' AND name IN ('tentativi', 'lasciapassare', 'collegamenti', 'inviti_spediti', 'registro', 'eliminati')) OR (type = 'index' AND name IN ('tentativi_visto', 'lasciapassare_sessione', 'collegamenti_documento', 'inviti_spediti_il', 'registro_documento', 'registro_master'))
-- atteso: n = 12

-- tentativi di password falliti e blocco, per indirizzo (di cui si conserva solo l'impronta)
CREATE TABLE IF NOT EXISTS tentativi (
  chiave TEXT PRIMARY KEY,
  errori INTEGER NOT NULL DEFAULT 0,
  blocco INTEGER NOT NULL DEFAULT 0,
  visto INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS tentativi_visto ON tentativi (visto);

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

-- ultimo invio dell'email d'invito per coppia documento e indirizzo (di cui resta solo l'impronta): al massimo una ogni 24 ore
CREATE TABLE IF NOT EXISTS inviti_spediti (
  chiave TEXT PRIMARY KEY,
  il INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS inviti_spediti_il ON inviti_spediti (il);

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
CREATE INDEX IF NOT EXISTS registro_master ON registro (id) WHERE master = 1;

-- documenti eliminati per sempre dal master: il loro registro resta (per un anno), e con lui il titolo che avevano
CREATE TABLE IF NOT EXISTS eliminati (
  documento TEXT PRIMARY KEY,
  titolo TEXT NOT NULL,
  app TEXT NOT NULL,
  il TEXT NOT NULL
);

-- GRUPPO 2 - colonne nuove. Ogni istruzione si applica una volta sola: ripetuta, risponde "duplicate column name" e non cambia nulla.
-- Alla ripresa dopo un'interruzione si saltano le istruzioni la cui colonna è già nell'elenco del controllo.
-- controllo: SELECT 'profili.' || name AS colonna FROM pragma_table_info('profili') WHERE name = 'password' UNION ALL SELECT 'sessioni.' || name FROM pragma_table_info('sessioni') WHERE name IN ('id', 'app', 'etichetta', 'persistente', 'verifica') UNION ALL SELECT 'documenti.' || name FROM pragma_table_info('documenti') WHERE name = 'lettura' UNION ALL SELECT 'inviti.' || name FROM pragma_table_info('inviti') WHERE name IN ('link', 'lettura', 'da', 'inviato', 'invii')
-- atteso: 12 righe (profili.password, sessioni.id, sessioni.app, sessioni.etichetta, sessioni.persistente, sessioni.verifica, documenti.lettura, inviti.link, inviti.lettura, inviti.da, inviti.inviato, inviti.invii)

-- profili: impronta della password (giri, sale, impronta), assente finché la persona non ne imposta una
ALTER TABLE profili ADD COLUMN password TEXT;

-- sessioni: identificativo pubblico, app, etichetta del dispositivo, durata e momento della verifica via email.
-- Le sessioni già aperte restano valide. L'identificativo nasce vuoto e lo riempie il gruppo 3; app ed etichetta si riempiono al primo uso
ALTER TABLE sessioni ADD COLUMN id TEXT NOT NULL DEFAULT '';
ALTER TABLE sessioni ADD COLUMN app TEXT NOT NULL DEFAULT '';
ALTER TABLE sessioni ADD COLUMN etichetta TEXT NOT NULL DEFAULT '';
ALTER TABLE sessioni ADD COLUMN persistente INTEGER NOT NULL DEFAULT 1;
ALTER TABLE sessioni ADD COLUMN verifica INTEGER NOT NULL DEFAULT 0;

-- documenti: lettura con il link, accesa in partenza
ALTER TABLE documenti ADD COLUMN lettura INTEGER NOT NULL DEFAULT 1;

-- membri: il ruolo non ha vincoli nel database, quindi il nuovo valore "admin" non chiede modifiche alla tabella

-- inviti: link dell'email, codice di lettura, chi ha invitato, ultimo invio e numero di invii
ALTER TABLE inviti ADD COLUMN link TEXT;
ALTER TABLE inviti ADD COLUMN lettura TEXT;
ALTER TABLE inviti ADD COLUMN da TEXT;
ALTER TABLE inviti ADD COLUMN inviato TEXT;
ALTER TABLE inviti ADD COLUMN invii INTEGER NOT NULL DEFAULT 0;

-- GRUPPO 3 - dati e indici sulle colonne nuove. Ripetibile, e da ripetere una volta dopo la pubblicazione del Worker della 0.7:
-- tra la migrazione e la pubblicazione il Worker della 0.6 apre ancora sessioni senza identificativo e crea inviti senza "da".
-- controllo: SELECT (SELECT COUNT(*) FROM sessioni WHERE id = '') AS sessioni_senza_id, (SELECT COUNT(*) FROM inviti i JOIN documenti d ON d.id = i.documento WHERE i.da IS NULL) AS inviti_senza_da, (SELECT COUNT(*) FROM sqlite_master WHERE type = 'index' AND name IN ('sessioni_id', 'inviti_link', 'inviti_lettura')) AS indici
-- atteso: sessioni_senza_id = 0, inviti_senza_da = 0, indici = 3

-- ogni sessione aperta riceve il suo identificativo pubblico, unico tra quelli scritti
UPDATE sessioni SET id = lower(hex(randomblob(16))) WHERE id = '';
CREATE UNIQUE INDEX IF NOT EXISTS sessioni_id ON sessioni (id) WHERE id <> '';

-- gli inviti già in attesa li ha mandati il titolare (nella 0.6 invitava solo lui) e non hanno ancora un'email inviata
UPDATE inviti SET da = (SELECT proprietario FROM documenti WHERE documenti.id = inviti.documento) WHERE da IS NULL;
CREATE INDEX IF NOT EXISTS inviti_link ON inviti (link);
CREATE INDEX IF NOT EXISTS inviti_lettura ON inviti (lettura);
