# nucleo - server comune di iris e zeno

Server su Cloudflare usato dalle due app quando `N.CONFIG.api` è valorizzato (`nucleo/config.js`). Le funzioni hanno gli stessi nomi dell'adattatore locale `nucleo/dati.js`; nelle app le chiama `nucleo/dati-nuvola.js`.

## Com'è fatto

1. **Worker `nucleo`** (`worker.js`): accesso con password o con codice via email, sessioni e dispositivi, lasciapassare tra le app, documenti, ruoli e condivisione, inviti via email, lettura con il link, registro, gestione della piattaforma, rubrica. Indirizzo: `https://nucleo.nautargo.workers.dev`.
2. **Database D1 `nucleo`** (`schema.sql`, migrazioni in `migrazioni/`), giurisdizione UE: profili, codici, tentativi di password, sessioni, lasciapassare, connessioni aperte, documenti, membri, inviti, invii degli inviti, registro, contatti, schede dei file, viste di zeno, contatori.
3. **Oggetto `Documento`** (Durable Object con SQLite, giurisdizione UE), uno per documento: board di zeno, lavagna di iris (aggiornamenti Yjs), versioni, commenti, file, connessioni in tempo reale.
4. **Email**: codice di accesso, avviso di cambio password e invito partono con l'API di Brevo dal mittente `noreply@nautargo.com`. I modelli sono in `docs/email/` (gli stessi testi sono in `worker.js`).

## Accesso e sessioni

1. **Accesso con il codice**: codice di 6 cifre valido 10 minuti, 60 secondi tra un invio e l'altro, 5 tentativi per codice, 6 codici all'ora per email. Il codice vale solo dal browser che lo ha chiesto (la "richiesta"): i tentativi di un estraneo non lo consumano, e il link dell'email resta valido anche a tentativi esauriti. Il conto nasce al primo accesso con il codice.
2. **Accesso con la password**: la password non arriva mai al server. Il browser ne ricava una chiave (PBKDF2-SHA-256, 600.000 giri, sale `nucleo-nautargo:` più l'email in minuscolo, 64 cifre esadecimali) e manda quella; il server ne conserva solo un'impronta con sale casuale proprio (PBKDF2-SHA-256, forma `giri$sale$impronta`) e confronta a tempo costante.
   I giri sul server sono 10.000 (`CFG.giri`). Bastano perché il costo di ogni tentativo di chi prova a indovinare lo decide la derivazione nel browser: per provare una password bisogna rifare i suoi 600.000 giri, con il sale di quel conto, e solo poi i giri del server; portarli a 100.000 aggiungerebbe un sesto di fatica a chi attacca e chiederebbe a ogni accesso circa 17 millisecondi di calcolo, oltre i 10 del piano gratuito di Cloudflare (10.000 giri ne chiedono circa 2). Il numero di giri è scritto nell'impronta: se cambia, le impronte esistenti si rinnovano da sole al primo accesso riuscito (il massimo dei Worker è 100.000).
   Conto inesistente, conto senza password e password sbagliata danno lo stesso errore (`credenziali`, "Email o password non corretti") con lo stesso lavoro. Al quinto errore la password di quell'indirizzo è bloccata 15 minuti (`attesa`, con i secondi): il conteggio vale anche per gli indirizzi senza conto, di cui resta solo un'impronta per un giorno, e comprende gli errori sulla password attuale quando la si cambia. Durante il blocco si entra con il codice via email; reimpostare la password toglie il blocco.
   La password si imposta o si cambia con `accesso.impostaPassword`: quella attuale serve sempre, tranne quando il conto non ne ha una o la sessione nasce da un codice o da un link dell'email negli ultimi 10 minuti (anche passando da un'app all'altra). Il cambio chiude le altre sessioni e manda un'email di avviso (al massimo 3 al giorno per persona).
3. **Sessioni**: del gettone si conserva solo l'impronta. Con "Resta collegato" la sessione è persistente: 60 giorni, rinnovati a ogni uso. Senza è breve: scade 12 ore dopo la nascita e non si rinnova. Un accesso nuovo non chiude gli altri; al massimo 50 sessioni per persona (oltre, cade quella usata meno di recente). Ogni sessione ha un identificativo pubblico, l'app e un'etichetta ricavata dal browser ("Chrome su Windows"): `accesso.sessioni` le elenca, `accesso.chiudiSessione` ed `accesso.esciAltri` le chiudono da lontano.
4. **Lasciapassare tra le app**: `accesso.lasciapassare(app)` dà un gettone monouso che vale 30 secondi (sul server solo l'impronta); `accesso.usaLasciapassare(gettone)`, chiamata dall'app di arrivo, apre una sessione nuova per la stessa persona con la durata di quella di partenza (la breve ne eredita la scadenza). Il gettone si consuma al primo uso, anche se rifiutato; non vale se è scaduto, se è stato chiesto per un'altra app, se arriva dal sito dell'altra app o se la sessione di partenza è stata chiusa.
5. **Tempo reale e sessioni**: quando una sessione viene chiusa (uscita, chiusura da un altro dispositivo, cambio di password, eliminazione del conto) le sue connessioni cadono subito con il codice 4401: ogni connessione è annotata per sessione e documento nella tabella `collegamenti`. Le connessioni di una sessione breve cadono alla sua scadenza. In più sessione e ruolo si ricontrollano all'apertura della connessione e poi al primo messaggio che arriva passati 5 minuti dall'ultimo controllo; chi perde l'accesso al documento viene chiuso con il codice 4403.

## Ruoli

I valori sono `lettore`, `editor`, `admin`, in ordine crescente. Il titolare è un Admin con un contrassegno: è la colonna `documenti.proprietario` e non ha una riga tra i membri. Il valore `proprietario` non compare più in nessuna risposta: i documenti portano `ruolo` (il proprio, oppure `ospite` per chi legge con un link), `titolare` (vero o falso), `proprietario` (l'identificativo del titolare) e `lettura`. Ogni regola è controllata dal Worker a ogni chiamata.

1. **Lettore**: legge, commenta, esporta. Non invita, non vede email altrui né inviti. Sulla lavagna i suoi aggiornamenti sono rifiutati.
2. **Editor**: modifica i contenuti e i file. Invita come Editor o Lettore; vede e ritira solo gli inviti mandati da lui. Non cambia ruoli, non toglie persone, non crea link, non usa il cestino, non vede il registro.
3. **Admin**: invita con ogni ruolo; cambia il ruolo di Editor e Lettori (anche promuovendoli ad Admin) e li toglie; ritira e rinvia ogni invito; crea e revoca i link con ruolo (solo Lettore o Editor) e i link di lettura; accende e spegne la lettura con il link; sposta nel cestino e ripristina; importa una board; elimina i commenti altrui; vede le email delle persone del documento e il registro; può uscire dal documento. Non declassa né toglie un altro Admin, nemmeno sé stesso.
4. **Titolare**: in più elimina per sempre (dal cestino), declassa o toglie un Admin, cede il documento con `condivisione.cedi` a un Admin o a un Editor (chi cede resta Admin). Il documento conta sul suo spazio e sul suo numero di documenti: la cessione risponde `limite` se chi lo riceve non ne ha. Non esce dal documento e il suo ruolo non si cambia.
5. **Chi scende di ruolo o lascia il documento** non lascia in giro ciò che aveva creato con poteri che non ha più: da Admin in giù cadono i link creati da lui e i suoi inviti come Admin ancora in attesa; da Editor in giù, o fuori dal documento, cadono tutti i suoi inviti in attesa. Chi lascia il documento perde anche il link del proprio invito. Un invito in attesa a cui un Admin cambia il ruolo risulta da quel momento mandato da lui.
6. **Eliminazione del conto** (`profilo.elimina`): i documenti di cui la persona è titolare passano all'Admin più anziano nel documento, se c'è (il passaggio resta a registro); gli altri si cancellano con tutto il contenuto.
7. **Riservatezza**: l'email di una persona la vedono solo lei, chi l'ha in rubrica e gli Admin dei documenti in cui è presente; gli altri collaboratori vedono nome e immagine. La rubrica non dice se un indirizzo è iscritto. Nella presenza e nei cursori in tempo reale un nome che è un indirizzo email viene accorciato dal server alla parte prima della chiocciola.
8. **Registro** (`condivisione.registro`, per gli Admin): tutte le azioni di gestione del documento, di chiunque, dalla più recente: `invita`, `ruolo`, `cedi`, `rimuovi`, `lettura`, `link`, `revoca`, `entra`, `titolare`. Ogni riga è `{ quando, chi: { utente, nome }, master, azione, dettaglio }`, con `dettaglio` già pronto da mostrare. Si conservano le ultime 500 righe per documento e se ne leggono 200.

## Inviti via email

1. `condivisione.invita(doc, email, ruolo)` risponde `{ diretto, inviata }`. Se l'indirizzo ha già un conto la persona entra subito (`diretto` vero), altrimenti nasce un invito in attesa, che si attiva al primo accesso con quell'indirizzo. In entrambi i casi parte l'email con il link `<indirizzo dell'app del documento>/#/invito/<token>`. Del token nel database resta solo l'impronta.
2. **Nessun testo libero**: l'email porta solo il nome di chi invita, il titolo del documento, il ruolo, l'app e il link. Nome e titolo li scrivono le persone, quindi entrano accorciati (40 e 80 caratteri), su una riga, senza indirizzi web e senza marcatori.
3. **Limiti**: 20 inviti al giorno per persona (ogni chiamata conta, anche verso chi ha già un conto o quando l'email non parte: è il freno a chi li usa per mandare posta o per scoprire chi è iscritto; oltre, errore `limite`); 50 tra inviti e link in attesa per documento; al massimo un'email ogni 24 ore per coppia documento e indirizzo; 100 email d'invito al giorno in tutto, dentro il tetto giornaliero di 280 email che comprende i codici di accesso (a codici di accesso e avvisi restano quindi sempre almeno 180 invii). Se l'email non parte per il tetto complessivo o per configurazione, `inviata` è falso e l'invito resta valido.
4. **Stessa coppia entro 24 ore**: ripetere un invito già in attesa con lo stesso ruolo risponde `attesa` con i secondi; negli altri casi (ruolo diverso su un invito in attesa, persona tolta e invitata di nuovo) l'invito vale subito ma l'email non riparte (`inviata` falso). Invitare chi è già nel documento risponde `esiste`, tranne quando il ruolo chiesto è più alto e chi invita è un Admin: allora vale come cambio di ruolo.
5. `condivisione.rinvia(doc, invito)`: di nuovo l'email, con un link nuovo (quello di prima non vale più), non prima di 24 ore; chi ha mandato l'invito oppure un Admin. Risponde `{ inviata }`.
6. **Il link fa leggere, non fa entrare in un conto**. `invito.leggi(token)`, senza accesso, risponde `{ documento, titolo, app, da: { nome, avatar }, ruolo, email, lettura, codiceLettura? }` con l'indirizzo invitato mascherato (`m***@dominio.it`). `invito.codice(token)` manda il codice di accesso all'indirizzo invitato, e solo a quello, con le regole e i limiti di `accesso.inviaCodice`. `invito.entra(token, codice, richiesta, resta)` verifica il codice e apre la sessione: risponde come `accesso.verificaCodice` più `documento` e `nuovo` (vero se il conto è nato ora). Chi riceve il link inoltrato legge, ma senza il codice arrivato a quell'indirizzo non entra.

## Lettura con il link (ospite)

1. È un interruttore del documento (`documenti.lettura`, acceso in partenza), non un ruolo. `condivisione.lettura(doc, accesa)` risponde `{ lettura }`. `condivisione.linkLettura(doc, giorni)` crea un link di lettura `{ codice, scadenza }` (errore `spenta` se la lettura è spenta): l'indirizzo è `<app>/#/leggi/<codice>`. I link di lettura compaiono in `condivisione.links` con `tipo: 'lettura'` e si revocano con `condivisione.revocaLink`. Anche il link di un invito via email fa leggere: `invito.leggi` ne dà il codice di lettura, che deriva dal token (nel database solo l'impronta).
2. **Il codice di lettura sostituisce il gettone**: nelle chiamate `Authorization: Lettura <codice>`, nel tempo reale i sottoprotocolli `['np-lettura', <codice>, <scheda>]`. Non è mai un gettone di sessione, e un gettone non vale come codice di lettura.
3. **Cosa può l'ospite**: solo `documenti.apri` (con `ruolo: 'ospite'`; chiamata senza identificativo, cioè `documenti.apri(null)`, risponde con il documento del suo codice, così chi arriva da `#/leggi/<codice>` ne scopre l'identificativo), `zeno.carica` (senza commenti né storico), `zeno.avanzamento`, `file.url` e `profilo.leggi` (nome e immagine dei soli collaboratori del documento, mai le email), e solo sul documento del suo link. Ogni altra funzione e ogni altro documento rispondono `accesso`. Non riceve mai email, commenti, storico, versioni, rubrica, inviti.
4. **Tempo reale**: l'ospite riceve lo stato della lavagna, gli aggiornamenti, la presenza e i cursori degli altri e gli avvisi sui dati (non quelli sui commenti). Ciò che manda si scarta: valgono solo il saluto e la richiesta delle presenze. Non ha un identificativo di presenza e non compare tra le persone; i messaggi di presenza e il saluto del server portano il numero di ospiti collegati (`ospiti`).
5. **Al massimo 50 ospiti collegati per documento**: chi non trova posto viene chiuso con il codice 4429 al suo primo messaggio (il saluto); le chiamate restano possibili.
6. **Quando la lettura finisce**: spegnere la lettura fa cadere per sempre i link di lettura e la lettura dai link d'invito già mandati (riaccenderla vale per i link e gli inviti nuovi). Lettura spenta, link revocato o scaduto, invito ritirato o rinviato, persona tolta, documento nel cestino: gli ospiti collegati vengono scollegati subito con il codice 4403 e le loro chiamate rispondono `link`. Un codice che non vale apre e chiude subito la connessione con 4403.

## Master (gestione della piattaforma)

1. I master sono gli indirizzi email della variabile `MASTER` (separati da virgola; vuota: nessuno). Non è scritto nel database: nessuna funzione può darlo o toglierlo. Il profilo proprio del master (risposte di accesso, `accesso.utente`, `profilo.salva`) porta `master: true`.
2. `master.documenti(ricerca, pagina)`: `{ documenti: [{ id, titolo, app, titolare: { utente, nome, email }, persone, modificato, eliminato }], pagina, altre }`, 50 per pagina (la prima è la 1), ricerca su titolo ed email o nome del titolare. Solo dati di gestione, mai il contenuto. `master.registro(doc)`: il registro del documento.
3. Le funzioni `condivisione.*` lo trattano come titolare anche se non è membro (vede le persone con le email, cambia i ruoli, toglie, cede, gestisce link e lettura); può eliminare per sempre un documento che è nel cestino. Nemmeno lui cambia il ruolo del titolare o lo toglie: il titolare si cambia cedendo.
4. **Per aprire un contenuto deve aggiungersi** con `condivisione.invita(doc, <la propria email>, ruolo)`: nessuna email parte. Finché non lo fa, `documenti.apri`, le funzioni del contenuto e il tempo reale gli rispondono `permesso`, e il documento non è nel suo elenco. Una volta aggiunto, sul contenuto vale il ruolo con cui si è aggiunto.
5. Ogni sua azione resta nel registro del documento con `master: true` ed è visibile agli Admin.

## Altre regole

1. **Dati dal client**: gli identificativi accettano solo lettere, cifre, trattino e trattino basso (64 caratteri); tipo delle colonne, colori e opzioni hanno una forma obbligata; la chiave `__proto__` si scarta all'ingresso. Il server non interpreta gli aggiornamenti della lavagna: li conserva e li inoltra.
2. **Cestino**: un documento nel cestino si legge ma non si modifica, non si condivide con inviti o link nuovi e non si legge con i link; da lì il titolare può eliminarlo per sempre.
3. **Origini ammesse**: `https://iris.nautargo.com` e `https://zeno.nautargo.com` (più quelle della variabile `ORIGINI`, solo in locale).
4. **Limiti**: file fino a 5 MB, 100 MB di file per documento e 1 GB per titolare, 1.000 documenti per persona, 500 contatti, 100 viste salvate, 3.000 commenti per documento, 600 chiamate al minuto per persona (e per rete, per gli ospiti).
   Tetti giornalieri delle email: 280 in tutto, 150 codici verso indirizzi mai visti, 30 codici per rete di provenienza, 100 inviti.
   Freni al minuto (`ratelimits` in `wrangler.jsonc`): 5 richieste di codice e 20 verifiche (o letture di un invito) per indirizzo di rete; 10 prove di password per indirizzo di rete e 10 cambi di password per persona; 20 lasciapassare chiesti per persona e 20 usati per indirizzo di rete.
5. **Segreti**: di codici, link dell'email, gettoni di sessione, lasciapassare, token degli inviti e codici di lettura che ne derivano il database conserva solo l'impronta; i link con ruolo e i link di lettura creati dagli Admin restano leggibili, perché gli Admin li rivedono nell'elenco dei link. Nei log non finiscono indirizzi, codici o contenuti.

## Funzioni

Le chiamate sono `POST /rpc` con `{ f, a, app, tab }` e `Authorization: Bearer <gettone>` (oppure `Lettura <codice>` per l'ospite). Gli errori hanno `codice` e `messaggio`; `attesa` porta anche i secondi.

1. **Accesso**: `accesso.inviaCodice(email)`, `accesso.verificaCodice(email, codice, richiesta, resta)`, `accesso.verificaLink(token, resta)`, `accesso.entra(email, chiave, resta)`, `accesso.usaLasciapassare(gettone)` (senza gettone di sessione, con `app` uguale all'app di arrivo). Le quattro che aprono una sessione rispondono `{ token, profilo, haPassword }`; il profilo proprio porta `haPassword` e, per il master, `master`. `resta` assente vale acceso.
2. `accesso.impostaPassword(chiave, attuale)`: `{ ok: true }`. Errori: `password` (chiave non valida), `credenziali` (password attuale mancante o sbagliata), `attesa`.
3. `accesso.sessioni()`: `[{ id, app, etichetta, creata, ultimoUso, questa, persistente }]`, dalla più recente per ultimo uso. `accesso.chiudiSessione(id)`: `{ ok: true }`. `accesso.esciAltri()`: `{ chiuse: n }`. `accesso.esci()`, `accesso.esciOvunque()`, `accesso.utente()`. `accesso.lasciapassare(app)`: `{ gettone }`.
4. **Documenti**: `documenti.elenca(app)`, `apri`, `crea`, `rinomina`, `descrivi`, `tocca` (Editor), `elimina` e `ripristina` (Admin), `distruggi` (titolare o master, dal cestino).
5. **Condivisione**: `condivisione.membri(doc)` risponde le persone `{ utente, nome, email?, avatar, ruolo, titolare? }` (il titolare per primo) e poi gli inviti in attesa `{ invito, email, nome, ruolo, inAttesa, da: { utente, nome }, inviato, invii, rinviabile, mio }`. `invita`, `rinvia`, `cambiaRuolo`, `cedi`, `rimuovi(doc, utente, invito)`, `esci`, `creaLink(doc, ruolo, giorni)`, `links`, `revocaLink(codice)`, `usaLink(codice)`, `lettura`, `linkLettura`, `registro`.
   Errori ricorrenti: `permesso` (la regola lo vieta), `ruolo`, `email`, `esiste`, `limite`, `attesa`, `assente`, `cestino`, `spenta`, `link`, `scaduto`.
6. **Inviti senza accesso**: `invito.leggi(token)`, `invito.codice(token)`, `invito.entra(token, codice, richiesta, resta)`; token sconosciuto o invito ritirato: `link`.
7. **Master**: `master.documenti(ricerca, pagina)`, `master.registro(doc)`; per chi non è master: `permesso`.
8. **Contenuto**: `file.*`, `zeno.*`, `iris.*`, `rubrica.*`, `profilo.*` come nella 0.6, con i ruoli nuovi. Gli elenchi hanno sempre un ordine esplicito: le viste salvate di zeno (`zeno.viste`) tornano nell'ordine in cui sono state salvate, e una vista salvata di nuovo va in fondo, come nell'adattatore locale.

## Configurazione

1. **Segreto `BREVO_API_KEY`**: chiave API di Brevo. Finché manca, la richiesta del codice risponde "L'invio delle email non è ancora configurato" e gli inviti nascono senza email (`inviata` falso). Si imposta dal pannello di Cloudflare (Worker `nucleo`, Impostazioni, Variabili e segreti) oppure con `npx wrangler secret put BREVO_API_KEY`.
2. **Variabili** (in `wrangler.jsonc`): `MITTENTE`, `NOME_MITTENTE`, `GIURISDIZIONE` (`eu`), `MASTER` (indirizzi dei master separati da virgola; vuota finché non vengono comunicati). Nello stesso file i freni (`ratelimits`): `FRENO_CODICI`, `FRENO_ACCESSO`, `FRENO`, `FRENO_ENTRA` (prove di password), `FRENO_PASSA` (lasciapassare).
3. **Dominio del mittente**: `nautargo.com` va autenticato in Brevo con i record DNS che Brevo indica (DKIM, codice Brevo, DMARC).

## Sviluppo in locale

1. `npm install` in questa cartella.
2. File `.dev.vars` (non va nel repository):
   ```
   EMAIL_PROVA=1
   ORIGINI=http://localhost:8123,http://localhost:8124
   GIURISDIZIONE=no
   MASTER=master@esempio.it, Secondo.Master@Esempio.it
   ```
   Con `EMAIL_PROVA=1` le email non partono e ciò che conterrebbero torna nelle risposte: il codice di accesso (`codiceProva`, `linkProva`), l'esito dell'avviso di cambio password (`avvisoProva`), il token e il testo dell'invito (`invitoProva`). Si possono inoltre chiedere una sessione breve di pochi istanti (`resta` uguale a `{ provaMs }`), un link di lettura a scadenza breve (`giorni` uguale a `{ provaMs }`) e un rinvio senza l'attesa di 24 ore (terzo argomento `{ senzaAttesa: true }`). Non va mai impostata sul server pubblicato.
   `MASTER` in locale indica il master di prova: `master@esempio.it` è l'indirizzo che usano le prove (il secondo, scritto con spazi e maiuscole, serve a provare che non contano). Senza la riga le prove controllano il caso della variabile vuota.
3. Database locale nuovo: `npx wrangler d1 execute nucleo --local --file schema.sql`. Database locale creato con la 0.6: `npx wrangler d1 execute nucleo --local --file migrazioni/0.7.sql` (una volta sola, a server fermo). Poi `npx wrangler dev --port 8787`.
4. Nel browser, sul sito servito in locale: `localStorage.setItem('np:api', 'http://localhost:8787')` e ricarica. Senza questa voce in locale l'app resta in modalità prova.

## Prove

1. `node prove/server.mjs` (in questa cartella, con il server locale acceso): 342 controlli con il master di prova in `.dev.vars`, 324 con la variabile `MASTER` vuota (le due configurazioni provano cose diverse: vanno lanciate entrambe). Coprono accesso con codice e password, blocco, sessioni e dispositivi, lasciapassare, ruoli e ogni loro divieto, cessione, inviti via email e loro limiti, lettura con il link e riservatezza dell'ospite, tempo reale, registro, master, file, zeno, iris, dati ostili, cestino, eliminazione del conto. L'ultimo gruppo legge il database locale con wrangler e controlla che non contenga segreti in chiaro. Dura circa un minuto.
2. `node prove/migrazione.mjs` (in questa cartella, anche a server spento): 13 controlli sulla migrazione 0.7. Crea in una cartella temporanea un database della 0.6 (`prove/schema-0.6.sql`) con dei dati, applica la migrazione e controlla che i dati siano intatti, che la struttura sia quella di `schema.sql` da zero e che il Worker della 0.6 possa ancora scriverci.
3. `node prove/nuvola.js` (dalla radice di iris e di zeno): le app nel browser, con due utenti, contro il server locale.

## Pubblicazione

`npx wrangler deploy` da questa cartella, dopo `npx wrangler login`. Su un database nuovo lo schema si applica con `npx wrangler d1 execute nucleo --remote --file schema.sql` (crea solo ciò che manca).

Aggiornamenti dello schema su un database già creato:

1. 25/12/2026: `ALTER TABLE codici ADD COLUMN richiesta TEXT;`.
2. Versione 0.7: `npx wrangler d1 execute nucleo --remote --file migrazioni/0.7.sql`, una volta sola e **prima** di pubblicare il Worker della 0.7. Non perde dati: aggiunge colonne e tabelle e ricostruisce la tabella delle sessioni conservandone le righe (le sessioni aperte restano valide). Tra la migrazione e la pubblicazione il Worker della 0.6 continua a funzionare. Applicata una seconda volta si ferma alla prima riga senza toccare nulla. Conviene provarla prima con `node prove/migrazione.mjs`.

Con la 0.7 vanno pubblicati insieme il Worker e le app: le app della 0.6 non conoscono i ruoli nuovi (il valore `proprietario` non c'è più). Prima della pubblicazione va decisa la variabile `MASTER`.
