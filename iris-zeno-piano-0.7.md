# iris + zeno - piano 0.7 (26/12/2026)

Piano di lavoro concordato per la versione 0.7 delle due app e del server comune. Il nucleo (`nucleo/`) resta identico nei due repository: si modifica in iris e si copia in zeno. Il server sta in `iris/server`.

## Decisioni prese

1. **Punti di partenza**: zeno riceve un catalogo di modelli pronti e la striscia in home; in entrambe le app la home vuota mostra un riquadro di benvenuto con partenze grandi e "Apri un esempio completo" (creato su richiesta, mai in automatico).
2. **Lessico**: "modello" in zeno, "template" in iris.
3. **Accesso**: dopo la prima verifica con codice si propone una password; si può rimandare ("Più tardi") con un avviso e un promemoria finché manca. Schermata di accesso unica: email, password, "Resta collegato", più "Entra con un codice via email".
4. **Sessioni**: un accesso nuovo non chiude gli altri (già così). "Resta collegato" acceso: 60 giorni rinnovati a ogni uso. Spento: fino alla chiusura del browser e al massimo 12 ore. Elenco dei dispositivi nel Profilo.
5. **Da un'app all'altra**: voce "Apri zeno" / "Apri iris" con lasciapassare monouso di 30 secondi.
6. **Ruoli sul documento**: Admin, Editor, Lettore, Ospite (senza conto, sola lettura). Vedi "Ruoli".
7. **Master**: gestore della piattaforma, definito nella configurazione del server, mai declassabile. Vedi "Ruoli".
8. **Inviti**: da "Condividi" si scrive un'email o si sceglie dalla rubrica; parte un'email da `noreply@nautargo.com`. Invitano Admin ed Editor.
9. **Link dell'email d'invito**: apre subito il documento in sola lettura, anche se inoltrato. "Accedi per modificare" manda il codice all'indirizzo invitato e lì nasce il conto. Il link non fa entrare in un conto.
10. **Lettura con il link**: accesa per ogni invito via email; l'Admin può spegnerla per documento (cadono tutti i link di lettura). L'ospite può solo vedere: niente commenti, storico, esportazione.
11. **Collegamenti iris-zeno**: sospesi, versione 0.8. Mock delle sette ipotesi: https://claude.ai/artifact/EMm8dVVr21XHgN9C67ujNG

## Ruoli

1. **Admin**: invita, cambia i ruoli, promuove un Editor ad Admin, toglie persone, crea link, accende o spegne la lettura con il link, sposta nel cestino. Gli Admin possono essere più di uno.
2. **Admin titolare**: uno solo per documento, all'inizio chi lo crea. Il documento conta sul suo spazio. Solo lui elimina per sempre, declassa o toglie un altro Admin, passa la titolarità a un Admin o a un Editor (lui resta Admin). Nei dati è la colonna `documenti.proprietario`.
3. **Editor**: modifica i contenuti; invita come Editor o Lettore; ritira solo gli inviti mandati da lui.
4. **Lettore**: legge, commenta, esporta.
5. **Ospite**: chi apre un link di lettura senza conto. Vede contenuto, nomi e immagini dei collaboratori, mai le email.
6. **Master**: gli indirizzi nella variabile `MASTER` del server. Dalla pagina "Gestione piattaforma" cerca i documenti (titolo, app, titolare, numero di persone, ultima modifica) e ne cambia ruoli e titolarità. Non è scritto nel database, quindi nessuna funzione può declassarlo. Ogni sua azione finisce nel registro ed è visibile agli Admin del documento.
7. **Conto del titolare eliminato**: i documenti con altri Admin passano all'Admin più anziano; gli altri si cancellano come oggi.

## Contratto delle funzioni nuove (server e adattatore di prova)

1. `accesso.entra(email, chiave, resta)`: accesso con password; `chiave` è la derivazione fatta nel browser (PBKDF2-SHA-256, 600.000 giri, sale dall'email); il server conserva solo l'impronta con sale proprio. Errore unico "Email o password non corretti". 5 errori: password bloccata 15 minuti per quel conto.
2. `accesso.impostaPassword(chiave, attuale)`: `attuale` assente solo se la sessione è nata da un codice negli ultimi 10 minuti. Chiude le altre sessioni e manda un'email di avviso.
3. `accesso.verificaCodice(email, codice, richiesta, resta)`, `accesso.verificaLink(token, resta)`: come oggi, più `resta`. La risposta dice `haPassword`.
4. `accesso.sessioni()`, `accesso.chiudiSessione(id)`, `accesso.esciAltri()`: dispositivi collegati (app, etichetta dal browser, ultimo uso, questa sì o no).
5. `accesso.lasciapassare(app)` restituisce un gettone; `accesso.usaLasciapassare(gettone)` apre una sessione nell'altra app.
6. `condivisione.invita(doc, email, ruolo)`: aggiunge o crea l'invito e manda l'email; risposta `{ diretto, inviata }`. `condivisione.rinvia(doc, invito)`: di nuovo dopo 24 ore.
7. `condivisione.cambiaRuolo(doc, utente, ruolo)`: accetta anche `admin`. `condivisione.passa(doc, utente)`: passa la titolarità.
8. `condivisione.lettura(doc, accesa)`, `condivisione.linkLettura(doc, giorni)`: lettura senza accesso.
9. `invito.leggi(token)`: titolo, app, chi invita, ruolo, se la lettura è accesa, codice di lettura. `invito.codice(token)`: manda il codice all'indirizzo invitato (il browser non lo conosce per intero).
10. **Ospite**: le chiamate di lettura (`documenti.apri`, `zeno.carica`, `zeno.avanzamento`, `file.url`, `profilo.leggi`) e la connessione in tempo reale accettano un codice di lettura al posto del gettone. `zeno.carica` per l'ospite non contiene commenti né storico. Al massimo 50 ospiti collegati per documento.
11. `master.documenti(ricerca, pagina)`, `master.registro(doc)`: solo per il master; le funzioni `condivisione.*` lo trattano come titolare.
12. **Limiti delle email d'invito**: 20 al giorno per persona, una per coppia documento e indirizzo ogni 24 ore, tetto complessivo che lascia sempre spazio ai codici di accesso. Nessun testo libero nell'email.

## Blocchi e task

Ogni blocco è assegnabile a un agente. I blocchi S e N lavorano ciascuno su file unici e lunghi (`server/worker.js`, `nucleo/shell.js`): dentro il blocco i task vanno in sequenza, con un solo agente.

### Blocco Z - zeno, punti di partenza (repository zeno, cartella `js/`)

1. **Z1**: `js/modelli.js` con otto modelli (Progetto a fasi, Settimana, Piano editoriale, Riunioni e azioni, Segnalazioni, Trattative, Evento, Spese e budget), ognuno come elenco di operazioni nel formato di `scheletro` in `js/app.js`, con righe di esempio facoltative; anteprima in miniatura.
2. **Z2**: striscia "Parti da un modello" in home con il gancio `introHome`; finestra "Nuova board" con titolo, griglia (Vuota, modelli, "Le tue board") e interruttore "Con righe di esempio".
3. **Z3**: riquadro di benvenuto a home vuota (dal gancio `decoraHome`, senza toccare il nucleo) e "Apri un esempio completo" che crea la board "Trasloco" con l'utente come unico autore.
4. **Z4**: Guida, `sw.js`, `prove/fumo.js`.

### Blocco I - iris, punti di partenza (repository iris, cartella `js/`)

1. **I1**: riquadro di benvenuto a home vuota e "Apri un esempio completo" che crea la lavagna "Vetrina di iris" con l'utente come unico autore.
2. **I2**: Guida, `sw.js`, `prove/fumo.js`.

### Blocco S - server (repository iris, cartella `server/`)

1. **S1**: migrazione `server/migrazioni/0.7.sql` e `schema.sql`: `profili` (password, errori, blocco), `sessioni` (id, app, etichetta, persistente), `inviti` (link, da, inviato, invii), `documenti` (lettura), ruolo `admin` in `membri`, tabelle `lasciapassare` e `registro`.
2. **S2**: password, blocco dopo gli errori, sessioni brevi, email di avviso (punti 1-3 del contratto).
3. **S3**: dispositivi e lasciapassare (punti 4-5).
4. **S4**: ruoli: Admin, titolarità, inviti degli Editor, eliminazione del conto (punti 6-7 e sezione "Ruoli").
5. **S5**: master: variabile `MASTER`, funzioni dedicate, registro (punto 11).
6. **S6**: email d'invito con modello in `docs/email/`, limiti, rinvio, `invito.leggi`, `invito.codice` (punti 6, 9, 12).
7. **S7**: ospite: lettura con il link sulle chiamate e sulla connessione in tempo reale (punti 8, 10).
8. **S8**: `server/prove/server.mjs` per ogni punto del contratto, `server/README.md`.

### Blocco N - nucleo (repository iris, cartella `nucleo/`, poi copia in zeno)

1. **N1**: `dati-nuvola.js` e `dati.js`: le funzioni del contratto, anche in modalità prova (simulate sul dispositivo).
2. **N2**: accesso in `shell.js`: schermata unica, passo "Imposta una password", "Più tardi" con avviso, promemoria nel menu.
3. **N3**: Profilo: password e "Dispositivi collegati".
4. **N4**: voce "Apri zeno" / "Apri iris" e rotta del lasciapassare.
5. **N5**: Condividi: campo unico email o rubrica, ruoli Admin, Editor e Lettore, "Passa la titolarità", inviti in attesa con "Invia di nuovo" e "invitato da", interruttore e link di lettura, regole per l'Editor.
6. **N6**: ospite: rotte del link di lettura e del link d'invito, barra ridotta con "Sola lettura", "Accedi per modificare" (codice all'indirizzo invitato, nome, password, documento).
7. **N7**: pagina "Gestione piattaforma" per il master.
8. **N8**: home ed etichette con i ruoli nuovi ("Tue" comprende i documenti di cui si è Admin), `ui.js`, `aiuto.js`, `stile.css`.
9. **N9**: `prove/guscio.js`, `prove/nuvola.js`, `prove/contrasti.js`.

### Blocco A - app, ruoli e ospite (dopo N6)

1. **A1** (iris): modalità ospite sulla lavagna (riusa quella del Lettore, senza commenti ed esportazione); i controlli su `proprietario` in `js/pannelli.js` e `js/lavagna.js` diventano "Admin".
2. **A2** (zeno): modalità ospite sulla board (senza commenti, storico, esportazione); controlli di ruolo aggiornati.

### Blocco C - chiusura

1. **C1**: nucleo di zeno uguale a quello di iris (`diff -rq` vuoto), versione `0.7` nei due `versione.js`, `sw.js`.
2. **C2**: `privacy.html` nelle due app: email d'invito, lettura con il link, password, master.
3. **C3**: revisione di sicurezza indipendente su password, inviti, ospite e master.
4. **C4**: tutte le prove dei due repository e del server; handoff 0.7.
5. **C5**: pubblicazione, solo con conferma: migrazione sul database di produzione, variabile `MASTER`, pubblicazione del Worker, unione dei rami.

### Ordine

1. **Onda 1, in parallelo**: Z1-Z4, I1-I2, S1-S3, N1-N4 (il nucleo lavora sul contratto; la prova con il server arriva a fine onda).
2. **Onda 2, in parallelo**: S4-S8, N5-N9.
3. **Onda 3**: A1 e A2 in parallelo, poi C1-C5.

## Collegamenti iris-zeno (0.8, in sospeso)

Sequenza proposta, da confermare dopo la scelta sui mock:

1. **K0 - Fondamenta**: tabella dei legami tra documenti e oggetti (lavagna, oggetto, board, elemento) e funzioni per crearli e leggerli; usa il lasciapassare della 0.7.
2. **K1 - Da post-it ad attività** (mock 1): "Manda a zeno" dalla selezione; segno "in zeno" sul post-it.
3. **K2 - Dai voti alle priorità** (mock 2): dalla classifica, con colonna "Voti".
4. **K3 - Lavagna collegata** (mock 3): "Apri lavagna" su elemento o board, collaboratori allineati.
5. **K4 - Modelli a coppie** (mock 5): template e modello gemelli creati insieme.
6. **K5 - Home incrociate** (mock 6): attività di zeno in iris, lavagne recenti in zeno.
7. **K6 - Scheda viva** (mock 4): oggetto di iris che mostra un elemento o una board.
8. **K7 - Progetto comune** (mock 7): contenitore con una sola condivisione; decisione a parte, perché cambia dati e permessi.

## Punti aperti

1. Un Admin può declassare o togliere un altro Admin, o solo il titolare e il master (proposta: solo loro).
2. Il master vede solo i dati di gestione (proposta) oppure può anche aprire il contenuto di ogni documento.
3. Indirizzo o indirizzi da mettere in `MASTER`.
4. Scelta tra le ipotesi di collegamento e loro ordine.
