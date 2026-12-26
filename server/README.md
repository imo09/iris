# nucleo - server comune di iris e zeno

Server su Cloudflare usato dalle due app quando `N.CONFIG.api` è valorizzato (`nucleo/config.js`). Le funzioni hanno gli stessi nomi dell'adattatore locale `nucleo/dati.js`; nelle app le chiama `nucleo/dati-nuvola.js`.

## Com'è fatto

1. **Worker `nucleo`** (`worker.js`): accesso con password o con codice via email, sessioni e dispositivi, lasciapassare tra le app, documenti, condivisione, rubrica. Indirizzo: `https://nucleo.nautargo.workers.dev`.
2. **Database D1 `nucleo`** (`schema.sql`, migrazioni in `migrazioni/`), giurisdizione UE: profili, codici, tentativi di password, sessioni, lasciapassare, connessioni aperte, documenti, membri, inviti, registro, contatti, schede dei file, viste di zeno.
3. **Oggetto `Documento`** (Durable Object con SQLite, giurisdizione UE), uno per documento: board di zeno, lavagna di iris (aggiornamenti Yjs), versioni, commenti, file, connessioni in tempo reale.
4. **Email**: il codice di accesso e l'avviso di cambio password partono con l'API di Brevo dal mittente `noreply@nautargo.com`. I modelli sono in `docs/email/` (gli stessi testi sono in `worker.js`).

## Regole principali

1. **Accesso con il codice**: codice di 6 cifre valido 10 minuti, 60 secondi tra un invio e l'altro, 5 tentativi per codice, 6 codici all'ora per email. Il codice vale solo dal browser che lo ha chiesto (la "richiesta"): i tentativi di un estraneo non lo consumano, e il link dell'email resta valido anche a tentativi esauriti. Il conto nasce al primo accesso con il codice.
   Tetti giornalieri delle email: 280 in tutto, 150 verso indirizzi mai visti, 30 per rete di provenienza.
2. **Accesso con la password**: la password non arriva mai al server. Il browser ne ricava una chiave (PBKDF2-SHA-256, 600.000 giri, sale `nucleo-nautargo:` più l'email in minuscolo, 64 cifre esadecimali) e manda quella; il server ne conserva solo un'impronta con sale casuale proprio (PBKDF2-SHA-256, forma `giri$sale$impronta`) e confronta a tempo costante. I giri sul server sono 10.000 (`CFG.giri`): la fatica contro chi indovina la fanno i giri nel browser, e così l'accesso resta nei 10 millisecondi di calcolo del piano gratuito di Cloudflare; con un piano a pagamento si possono portare fino a 100.000 (il massimo dei Worker), e le impronte esistenti si rinnovano da sole al primo accesso riuscito.
   Conto inesistente, conto senza password e password sbagliata danno lo stesso errore (`credenziali`, "Email o password non corretti") con lo stesso lavoro. Al quinto errore la password di quell'indirizzo è bloccata 15 minuti (`attesa`, con i secondi): il conteggio vale anche per gli indirizzi senza conto, di cui resta solo un'impronta per un giorno, e comprende gli errori sulla password attuale quando la si cambia. Durante il blocco si entra con il codice via email; reimpostare la password toglie il blocco.
   La password si imposta o si cambia con `accesso.impostaPassword`: quella attuale serve sempre, tranne quando il conto non ne ha una o la sessione nasce da un codice o da un link dell'email negli ultimi 10 minuti (anche passando da un'app all'altra). Il cambio chiude le altre sessioni e manda un'email di avviso (al massimo 3 al giorno per persona, dentro il tetto giornaliero).
3. **Sessioni**: del gettone si conserva solo l'impronta. Con "Resta collegato" la sessione è persistente: 60 giorni, rinnovati a ogni uso. Senza è breve: scade 12 ore dopo la nascita e non si rinnova. Un accesso nuovo non chiude gli altri; al massimo 50 sessioni per persona (oltre, cade quella usata meno di recente). Ogni sessione ha un identificativo pubblico, l'app e un'etichetta ricavata dal browser ("Chrome su Windows"): `accesso.sessioni` le elenca, `accesso.chiudiSessione` ed `accesso.esciAltri` le chiudono da lontano.
4. **Lasciapassare tra le app**: `accesso.lasciapassare(app)` dà un gettone monouso che vale 30 secondi (sul server solo l'impronta); `accesso.usaLasciapassare(gettone)`, chiamata dall'app di arrivo, apre una sessione nuova per la stessa persona con la durata di quella di partenza (la breve ne eredita la scadenza). Il gettone si consuma al primo uso, anche se rifiutato; non vale se è scaduto, se è stato chiesto per un'altra app, se arriva dal sito dell'altra app o se la sessione di partenza è stata chiusa.
5. **Ruoli**: Proprietario, Editor, Lettore, controllati dal Worker a ogni chiamata. Il Lettore legge, commenta e non modifica; sulla lavagna i suoi aggiornamenti sono rifiutati.
6. **Tempo reale e sessioni**: quando una sessione viene chiusa (uscita, chiusura da un altro dispositivo, cambio di password, eliminazione del conto) le sue connessioni cadono subito con il codice 4401: ogni connessione è annotata per sessione e documento nella tabella `collegamenti`. Le connessioni di una sessione breve cadono alla sua scadenza. In più sessione e ruolo si ricontrollano all'apertura della connessione e poi al primo messaggio che arriva passati 5 minuti dall'ultimo controllo; chi perde l'accesso al documento viene chiuso con il codice 4403.
7. **Riservatezza**: l'email di una persona la vedono solo lei, chi l'ha in rubrica e il proprietario dei documenti di cui è membro; gli altri collaboratori vedono nome e immagine. La rubrica non dice se un indirizzo è iscritto.
8. **Dati dal client**: gli identificativi accettano solo lettere, cifre, trattino e trattino basso (64 caratteri); tipo delle colonne, colori e opzioni hanno una forma obbligata; la chiave `__proto__` si scarta all'ingresso. Il server non interpreta gli aggiornamenti della lavagna: li conserva e li inoltra.
9. **Cestino**: un documento nel cestino si legge ma non si modifica; da lì il proprietario può eliminarlo per sempre.
10. **Origini ammesse**: `https://iris.nautargo.com` e `https://zeno.nautargo.com` (più quelle della variabile `ORIGINI`, solo in locale).
11. **Limiti**: file fino a 5 MB, 100 MB di file per documento e 1 GB per proprietario, 1.000 documenti per persona, 500 contatti, 100 viste salvate, 50 inviti in attesa per documento, 3.000 commenti per documento, 600 chiamate al minuto per persona.
    Freni al minuto (`ratelimits` in `wrangler.jsonc`): 5 richieste di codice e 20 verifiche per indirizzo di rete; 10 prove di password per indirizzo di rete e 10 cambi di password per persona; 20 lasciapassare chiesti per persona e 20 usati per indirizzo di rete.
12. **Funzioni oltre l'adattatore locale**: `condivisione.esci` (uscire da un documento), `documenti.distruggi` (eliminazione definitiva dal cestino), `profilo.elimina` (eliminazione del conto), `accesso.esciOvunque` (chiude tutte le sessioni).

## Funzioni di accesso

Le chiamate sono `POST /rpc` con `{ f, a, app, tab }` e il gettone in `Authorization: Bearer`. Gli errori hanno `codice` e `messaggio`; `attesa` porta anche i secondi.

1. `accesso.inviaCodice(email)`, `accesso.verificaCodice(email, codice, richiesta, resta)`, `accesso.verificaLink(token, resta)`: come nella 0.6, più `resta` ("Resta collegato": assente vale acceso).
2. `accesso.entra(email, chiave, resta)`: accesso con la password. Errori: `credenziali`, `attesa`.
3. Le quattro funzioni che aprono una sessione (`entra`, `verificaCodice`, `verificaLink`, `usaLasciapassare`) rispondono `{ token, profilo, haPassword }`. Il profilo proprio, anche in `accesso.utente` e in `profilo.salva`, porta `haPassword`.
4. `accesso.impostaPassword(chiave, attuale)`: risponde `{ ok: true }`. Errori: `password` (chiave non valida), `credenziali` (password attuale mancante o sbagliata), `attesa` (password bloccata).
5. `accesso.sessioni()`: `[{ id, app, etichetta, creata, ultimoUso, questa, persistente }]`, dalla più recente per ultimo uso; mai gettoni né impronte. L'ultimo uso si annota ogni 5 minuti.
6. `accesso.chiudiSessione(id)`: `{ ok: true }` (anche se l'identificativo non è di una propria sessione: in quel caso non chiude nulla). `accesso.esciAltri()`: `{ chiuse: n }`. `accesso.esci()` e `accesso.esciOvunque()` come prima.
7. `accesso.lasciapassare(app)`: `{ gettone }`; errore `app` se l'app non esiste. `accesso.usaLasciapassare(gettone)`: senza gettone di sessione, con `app` uguale all'app di arrivo; errore `accesso` in tutti i casi in cui non vale.

## Configurazione

1. **Segreto `BREVO_API_KEY`**: chiave API di Brevo. Finché manca, la richiesta del codice risponde "L'invio delle email non è ancora configurato". Si imposta dal pannello di Cloudflare (Worker `nucleo`, Impostazioni, Variabili e segreti) oppure con `npx wrangler secret put BREVO_API_KEY`.
2. **Variabili** (in `wrangler.jsonc`): `MITTENTE`, `NOME_MITTENTE`, `GIURISDIZIONE` (`eu`). Nello stesso file i freni (`ratelimits`): `FRENO_CODICI`, `FRENO_ACCESSO`, `FRENO`, `FRENO_ENTRA` (prove di password), `FRENO_PASSA` (lasciapassare).
3. **Dominio del mittente**: `nautargo.com` va autenticato in Brevo con i record DNS che Brevo indica (DKIM, codice Brevo, DMARC).

## Sviluppo in locale

1. `npm install` in questa cartella.
2. File `.dev.vars` (non va nel repository):
   ```
   EMAIL_PROVA=1
   ORIGINI=http://localhost:8123,http://localhost:8124
   GIURISDIZIONE=no
   ```
   Con `EMAIL_PROVA=1` le email non partono: il codice torna nella risposta, come l'esito dell'avviso di cambio password (`avvisoProva`), e si può chiedere una sessione breve di pochi istanti per provarne la scadenza (`resta` uguale a `{ provaMs }`). Non va mai impostata sul server pubblicato.
3. Database locale nuovo: `npx wrangler d1 execute nucleo --local --file schema.sql`. Database locale creato con la 0.6: `npx wrangler d1 execute nucleo --local --file migrazioni/0.7.sql` (una volta sola, a server fermo). Poi `npx wrangler dev --port 8787`.
4. Nel browser, sul sito servito in locale: `localStorage.setItem('np:api', 'http://localhost:8787')` e ricarica. Senza questa voce in locale l'app resta in modalità prova.

## Prove

1. `node prove/server.mjs` (in questa cartella, con il server locale acceso): 203 controlli su accesso, ruoli, riservatezza, condivisione, file, zeno, iris, tempo reale, dati ostili, cestino ed eliminazione, password e blocco, sessioni e dispositivi, lasciapassare. L'ultimo gruppo legge il database locale con wrangler e controlla che non contenga segreti in chiaro. Dura meno di un minuto (aspetta la scadenza vera di un lasciapassare).
2. `node prove/migrazione.mjs` (in questa cartella, anche a server spento): 13 controlli sulla migrazione 0.7. Crea in una cartella temporanea un database della 0.6 (`prove/schema-0.6.sql`) con dei dati, applica la migrazione e controlla che i dati siano intatti, che la struttura sia quella di `schema.sql` da zero e che il Worker della 0.6 possa ancora scriverci.
3. `node prove/nuvola.js` (dalla radice di iris e di zeno): le app nel browser, con due utenti, contro il server locale.

## Pubblicazione

`npx wrangler deploy` da questa cartella, dopo `npx wrangler login`. Su un database nuovo lo schema si applica con `npx wrangler d1 execute nucleo --remote --file schema.sql` (crea solo ciò che manca).

Aggiornamenti dello schema su un database già creato:

1. 25/12/2026: `ALTER TABLE codici ADD COLUMN richiesta TEXT;`.
2. Versione 0.7: `npx wrangler d1 execute nucleo --remote --file migrazioni/0.7.sql`, una volta sola e **prima** di pubblicare il Worker della 0.7. Non perde dati: aggiunge colonne e tabelle e ricostruisce la tabella delle sessioni conservandone le righe (le sessioni aperte restano valide). Tra la migrazione e la pubblicazione il Worker della 0.6 continua a funzionare. Applicata una seconda volta si ferma alla prima riga senza toccare nulla. Conviene provarla prima con `node prove/migrazione.mjs`.
