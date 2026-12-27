-- nucleo - schema del database D1 comune a iris e zeno (conti, documenti, condivisione).
-- Il contenuto dei documenti (board, lavagne, file) sta nell'oggetto Documento di ciascun documento.
-- Lo script si può rieseguire: crea solo ciò che manca. Un database creato con lo schema della 0.6
-- va prima portato alla 0.7 con migrazioni/0.7.sql e poi alla 0.8 con migrazioni/0.8.sql: il risultato è quello di questo file
-- (stesse tabelle, stesse colonne nello stesso ordine, stessi indici).

CREATE TABLE IF NOT EXISTS profili (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  nome TEXT NOT NULL DEFAULT '',
  avatar TEXT,
  preferenze TEXT NOT NULL DEFAULT '{}',
  creato TEXT NOT NULL,
  -- impronta della password (giri, sale, impronta), assente finché la persona non ne imposta una
  password TEXT
);

-- codici di accesso: nessun indirizzo in chiaro. "email" è l'impronta dell'indirizzo; del codice, del link e della richiesta
-- (il browser che ha chiesto il codice) si conserva solo l'impronta. n e finestra contano i codici chiesti nell'ora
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

-- tentativi di password falliti e blocco, per indirizzo (di cui si conserva solo l'impronta):
-- valgono anche per gli indirizzi senza conto, così il blocco non dice chi è iscritto
CREATE TABLE IF NOT EXISTS tentativi (
  chiave TEXT PRIMARY KEY,
  errori INTEGER NOT NULL DEFAULT 0,
  blocco INTEGER NOT NULL DEFAULT 0,
  visto INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS tentativi_visto ON tentativi (visto);

-- sessioni: del gettone si conserva solo l'impronta; "id" è l'identificativo pubblico per l'elenco dei dispositivi, unico tra quelli scritti
-- (resta vuoto solo nelle sessioni aperte dal Worker della 0.6, finché non vengono usate o elencate).
-- persistente 1: 60 giorni rinnovati a ogni uso; 0: sessione breve, 12 ore dalla nascita.
-- verifica: momento della verifica via email (codice o link) da cui nasce la sessione, 0 se nata da una password
CREATE TABLE IF NOT EXISTS sessioni (
  token TEXT PRIMARY KEY,
  utente TEXT NOT NULL,
  creato INTEGER NOT NULL,
  visto INTEGER NOT NULL,
  scade INTEGER NOT NULL,
  id TEXT NOT NULL DEFAULT '',
  app TEXT NOT NULL DEFAULT '',
  etichetta TEXT NOT NULL DEFAULT '',
  persistente INTEGER NOT NULL DEFAULT 1,
  verifica INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS sessioni_utente ON sessioni (utente);
CREATE INDEX IF NOT EXISTS sessioni_scade ON sessioni (scade);
CREATE UNIQUE INDEX IF NOT EXISTS sessioni_id ON sessioni (id) WHERE id <> '';

-- lasciapassare tra le app: monouso, 30 secondi, del gettone si conserva solo l'impronta
CREATE TABLE IF NOT EXISTS lasciapassare (
  gettone TEXT PRIMARY KEY,
  sessione TEXT NOT NULL,
  utente TEXT NOT NULL,
  app TEXT NOT NULL,
  scade INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS lasciapassare_sessione ON lasciapassare (sessione);

-- connessioni in tempo reale aperte, per sessione (la sua impronta) e documento: servono a chiuderle quando la sessione finisce
CREATE TABLE IF NOT EXISTS collegamenti (
  sessione TEXT NOT NULL,
  documento TEXT NOT NULL,
  PRIMARY KEY (sessione, documento)
);
CREATE INDEX IF NOT EXISTS collegamenti_documento ON collegamenti (documento);

-- documenti: "proprietario" è il titolare; "lettura" dice se la lettura con il link (senza conto) è accesa
CREATE TABLE IF NOT EXISTS documenti (
  id TEXT PRIMARY KEY,
  app TEXT NOT NULL,
  titolo TEXT NOT NULL,
  descrizione TEXT NOT NULL DEFAULT '',
  proprietario TEXT NOT NULL,
  creato TEXT NOT NULL,
  modificato TEXT NOT NULL,
  eliminato TEXT,
  lettura INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS documenti_proprietario ON documenti (proprietario, app);

-- membri: ruolo admin, editor o lettore; il titolare non ha una riga qui
CREATE TABLE IF NOT EXISTS membri (
  documento TEXT NOT NULL,
  utente TEXT NOT NULL,
  ruolo TEXT NOT NULL,
  dal TEXT NOT NULL,
  PRIMARY KEY (documento, utente)
);
CREATE INDEX IF NOT EXISTS membri_utente ON membri (utente);

-- inviti: per email (in attesa del primo accesso), link con ruolo e scadenza, link di sola lettura.
-- link: impronta del gettone nel link dell'email d'invito; lettura: impronta del codice di lettura legato all'invito
-- (assente se la lettura da quel link non vale); da: chi ha invitato; inviato: ultimo invio dell'email; invii: quante volte
CREATE TABLE IF NOT EXISTS inviti (
  codice TEXT PRIMARY KEY,
  tipo TEXT NOT NULL,
  documento TEXT NOT NULL,
  email TEXT,
  ruolo TEXT NOT NULL,
  creato TEXT NOT NULL,
  scadenza TEXT,
  usato TEXT,
  link TEXT,
  lettura TEXT,
  da TEXT,
  inviato TEXT,
  invii INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS inviti_documento ON inviti (documento);
CREATE INDEX IF NOT EXISTS inviti_email ON inviti (email);
CREATE INDEX IF NOT EXISTS inviti_link ON inviti (link);
CREATE INDEX IF NOT EXISTS inviti_lettura ON inviti (lettura);

-- ultimo invio dell'email d'invito per coppia documento e indirizzo (di cui resta solo l'impronta): al massimo una ogni 24 ore
CREATE TABLE IF NOT EXISTS inviti_spediti (
  chiave TEXT PRIMARY KEY,
  il INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS inviti_spediti_il ON inviti_spediti (il);

-- registro delle azioni di gestione dei documenti (inviti, ruoli, cessioni, lettura, link), con il segno di quelle fatte dal master.
-- chi: la persona; nome: il suo nome in quel momento, che resta leggibile anche se il conto viene eliminato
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
-- le azioni fatte in veste di master, per l'elenco di tutta la piattaforma
CREATE INDEX IF NOT EXISTS registro_master ON registro (id) WHERE master = 1;

-- documenti eliminati per sempre dal master: il loro registro resta (per un anno), e con lui il titolo che avevano
CREATE TABLE IF NOT EXISTS eliminati (
  documento TEXT PRIMARY KEY,
  titolo TEXT NOT NULL,
  app TEXT NOT NULL,
  il TEXT NOT NULL
);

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

-- contatori giornalieri (tetti delle email, inviti per persona): la chiave comincia con il giorno, e la pulizia toglie quelli dei giorni passati
CREATE TABLE IF NOT EXISTS contatori (
  chiave TEXT PRIMARY KEY,
  n INTEGER NOT NULL
);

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

-- chi può usare l'assistente perché un master lo ha abilitato: chi (il master) e quando. I master non hanno una riga: lo possono usare sempre.
-- Senza questa riga il server rifiuta ogni richiesta della persona
CREATE TABLE IF NOT EXISTS abilitati (
  utente TEXT PRIMARY KEY,
  chi TEXT NOT NULL,
  il TEXT NOT NULL
);

-- impostazioni della piattaforma decise dal master. chiave "assistente": tetti, modello iniziale e interruttore; "avviso|AAAA-MM": soglia già segnalata
CREATE TABLE IF NOT EXISTS impostazioni (
  chiave TEXT PRIMARY KEY,
  v TEXT NOT NULL,
  chi TEXT NOT NULL,
  il TEXT NOT NULL
);
