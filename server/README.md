# nucleo - server comune di iris e zeno

Server su Cloudflare usato dalle due app quando `N.CONFIG.api` è valorizzato (`nucleo/config.js`). Le funzioni hanno gli stessi nomi dell'adattatore locale `nucleo/dati.js`; nelle app le chiama `nucleo/dati-nuvola.js`.

## Com'è fatto

1. **Worker `nucleo`** (`worker.js`): accesso con codice via email, sessioni, documenti, condivisione, rubrica. Indirizzo: `https://nucleo.nautargo.workers.dev`.
2. **Database D1 `nucleo`** (`schema.sql`), giurisdizione UE: profili, codici, sessioni, documenti, membri, inviti, contatti, schede dei file, viste di zeno.
3. **Oggetto `Documento`** (Durable Object con SQLite, giurisdizione UE), uno per documento: board di zeno, lavagna di iris (aggiornamenti Yjs), versioni, commenti, file, connessioni in tempo reale.
4. **Email**: il codice parte con l'API di Brevo dal mittente `noreply@nautargo.com`.

## Regole principali

1. **Accesso**: codice di 6 cifre valido 10 minuti, 60 secondi tra un invio e l'altro, 5 tentativi per codice, 6 codici all'ora per email. Il codice vale solo dal browser che lo ha chiesto (la "richiesta"): i tentativi di un estraneo non lo consumano, e il link dell'email resta valido anche a tentativi esauriti. Di codici, link e sessioni si conserva solo l'impronta. La sessione dura 60 giorni dall'ultimo uso.
   Tetti giornalieri delle email: 280 in tutto, 150 verso indirizzi mai visti, 30 per rete di provenienza.
2. **Ruoli**: Proprietario, Editor, Lettore, controllati dal Worker a ogni chiamata. Il Lettore legge, commenta e non modifica; sulla lavagna i suoi aggiornamenti sono rifiutati. Una connessione in tempo reale si chiude quando la sessione finisce o l'accesso viene tolto (ricontrollo ogni 5 minuti).
3. **Riservatezza**: l'email di una persona la vedono solo lei, chi l'ha in rubrica e il proprietario dei documenti di cui è membro; gli altri collaboratori vedono nome e immagine. La rubrica non dice se un indirizzo è iscritto.
4. **Dati dal client**: gli identificativi accettano solo lettere, cifre, trattino e trattino basso (64 caratteri); tipo delle colonne, colori e opzioni hanno una forma obbligata; la chiave `__proto__` si scarta all'ingresso. Il server non interpreta gli aggiornamenti della lavagna: li conserva e li inoltra.
5. **Cestino**: un documento nel cestino si legge ma non si modifica; da lì il proprietario può eliminarlo per sempre.
6. **Origini ammesse**: `https://iris.nautargo.com` e `https://zeno.nautargo.com` (più quelle della variabile `ORIGINI`, solo in locale).
7. **Limiti**: file fino a 5 MB, 100 MB di file per documento e 1 GB per proprietario, 1.000 documenti per persona, 500 contatti, 100 viste salvate, 50 inviti in attesa per documento, 3.000 commenti per documento, 600 chiamate al minuto per persona.
8. **Funzioni oltre l'adattatore locale**: `condivisione.esci` (uscire da un documento), `documenti.distruggi` (eliminazione definitiva dal cestino), `profilo.elimina` (eliminazione del conto), `accesso.esciOvunque` (chiude tutte le sessioni).

## Configurazione

1. **Segreto `BREVO_API_KEY`**: chiave API di Brevo. Finché manca, la richiesta del codice risponde "L'invio delle email non è ancora configurato". Si imposta dal pannello di Cloudflare (Worker `nucleo`, Impostazioni, Variabili e segreti) oppure con `npx wrangler secret put BREVO_API_KEY`.
2. **Variabili** (in `wrangler.jsonc`): `MITTENTE`, `NOME_MITTENTE`, `GIURISDIZIONE` (`eu`).
3. **Dominio del mittente**: `nautargo.com` va autenticato in Brevo con i record DNS che Brevo indica (DKIM, codice Brevo, DMARC).

## Sviluppo in locale

1. `npm install` in questa cartella.
2. File `.dev.vars` (non va nel repository):
   ```
   EMAIL_PROVA=1
   ORIGINI=http://localhost:8123,http://localhost:8124
   GIURISDIZIONE=no
   ```
   Con `EMAIL_PROVA=1` l'email non parte e il codice torna nella risposta. Non va mai impostata sul server pubblicato.
3. `npx wrangler d1 execute nucleo --local --file schema.sql`, poi `npx wrangler dev --port 8787`.
4. Nel browser, sul sito servito in locale: `localStorage.setItem('np:api', 'http://localhost:8787')` e ricarica. Senza questa voce in locale l'app resta in modalità prova.

## Prove

1. `node prove/server.mjs` (in questa cartella): 129 controlli su accesso, ruoli, riservatezza, condivisione, file, zeno, iris, tempo reale, dati ostili, cestino ed eliminazione.
2. `node prove/nuvola.js` (dalla radice di iris e di zeno): le app nel browser, con due utenti, contro il server locale.

## Pubblicazione

`npx wrangler deploy` da questa cartella, dopo `npx wrangler login`. Lo schema si riapplica con `npx wrangler d1 execute nucleo --remote --file schema.sql` (crea solo ciò che manca).

Aggiornamenti dello schema su un database già creato: 25/12/2026, `ALTER TABLE codici ADD COLUMN richiesta TEXT;`.
