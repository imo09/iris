# iris + zeno - piano 0.7 (26/12/2026)

Piano di lavoro concordato per la versione 0.7 delle due app e del server comune. Il nucleo (`nucleo/`) resta identico nei due repository: si modifica in iris e si copia in zeno. Il server sta in `iris/server`.

## Decisioni prese

1. **Punti di partenza**: zeno riceve un catalogo di modelli pronti e la striscia in home; in entrambe le app la home vuota mostra un riquadro di benvenuto con partenze grandi e "Apri un esempio completo" (creato su richiesta, mai in automatico).
2. **Lessico**: "modello" in zeno, "template" in iris.
3. **Accesso**: dopo la prima verifica con codice si propone una password; si può rimandare ("Più tardi") con un avviso e un promemoria finché manca. Schermata di accesso unica: email, password, "Resta collegato", più "Entra con un codice via email".
4. **Sessioni**: un accesso nuovo non chiude gli altri (già così). "Resta collegato" acceso: 60 giorni rinnovati a ogni uso. Spento: fino alla chiusura del browser e al massimo 12 ore. Elenco dei dispositivi nel Profilo.
5. **Da un'app all'altra**: selettore "iris | zeno" nella barra in alto, con lasciapassare monouso di 30 secondi. Nella 0.8 il selettore riceve la terza posizione "iris + zeno".
6. **Ruoli sul documento**: tre ruoli da assegnare, Admin, Editor e Lettore; uno degli Admin porta il contrassegno "titolare". La lettura senza conto è un interruttore del documento, non un ruolo. Vedi "Ruoli".
7. **Master**: gestore della piattaforma, definito nella configurazione del server, mai declassabile. Vedi "Ruoli".
8. **Inviti**: da "Condividi" si scrive un'email o si sceglie dalla rubrica; parte un'email da `noreply@nautargo.com`. Invitano Admin ed Editor.
9. **Link dell'email d'invito**: apre subito il documento in sola lettura, anche se inoltrato. "Accedi per modificare" manda il codice all'indirizzo invitato e lì nasce il conto. Il link non fa entrare in un conto.
10. **Lettura con il link**: accesa per ogni invito via email; l'Admin può spegnerla per documento (cadono tutti i link di lettura). L'ospite può solo vedere: niente commenti, storico, esportazione.
11. **Collegamenti iris-zeno**: versione 0.8, senza contenitori chiusi. Ogni invio da un'app all'altra è una copia, oppure un legame vivo se si accende "Tieni collegati". Tenute le ipotesi da 1 a 5 e la 7 nella forma "Vista iris + zeno"; la 6 (home incrociate) è messa da parte. Il mock non si rifà: dove differisce vale questo piano. Mock: https://claude.ai/artifact/EMm8dVVr21XHgN9C67ujNG
12. **Cursori in iris**: cursori dal vivo con nome, "Segui", "Vai da" e "Porta tutti qui" esistono già; restano i ritocchi del task I3.
13. **Intelligenza artificiale**: versione 0.9, assistente nelle due app attraverso il server. Vedi la sezione dedicata.

## Ruoli

Nei menu si sceglie sempre e solo tra Admin, Editor e Lettore.

1. **Admin**: invita, cambia i ruoli di Editor e Lettori, promuove un Editor ad Admin, toglie Editor e Lettori, crea link, accende o spegne la lettura con il link, sposta nel cestino. Gli Admin possono essere più di uno; non si declassano né si tolgono tra loro.
2. **Titolare**: contrassegno su un solo Admin per documento, all'inizio chi lo crea. Il documento conta sul suo spazio. Solo il titolare (e il master) elimina per sempre, declassa o toglie un Admin, cede il documento a un Admin o a un Editor (chi cede resta Admin). Nei dati è la colonna `documenti.proprietario`.
3. **Editor**: modifica i contenuti; invita come Editor o Lettore; ritira solo gli inviti mandati da lui.
4. **Lettore**: legge, commenta, esporta.
5. **Lettura con il link (ospite)**: chi apre un link di lettura senza conto vede contenuto, nomi e immagini dei collaboratori, mai le email. Non commenta, non esporta, non vede lo storico.
6. **Master**: gli indirizzi nella variabile `MASTER` del server (la posizione si crea subito, l'indirizzo si inserisce quando viene comunicato; finché è vuota nessuno è master). Dalla pagina "Gestione piattaforma" cerca i documenti e ne vede solo i dati di gestione (titolo, app, titolare, numero di persone, ultima modifica); ne cambia i ruoli e il titolare. Per aprire un contenuto deve aggiungersi al documento, e l'aggiunta resta a registro. Non è scritto nel database, quindi nessuna funzione può declassarlo. Ogni sua azione è visibile agli Admin del documento. Non compare mai nei menu dei ruoli.
7. **Conto del titolare eliminato**: i documenti con altri Admin passano all'Admin più anziano; gli altri si cancellano come oggi.

## Contratto delle funzioni nuove (server e adattatore di prova)

1. `accesso.entra(email, chiave, resta)`: accesso con password; `chiave` è la derivazione fatta nel browser (PBKDF2-SHA-256, 600.000 giri, sale dall'email); il server conserva solo l'impronta con sale proprio. Errore unico "Email o password non corretti". 5 errori: password bloccata 15 minuti per quel conto.
2. `accesso.impostaPassword(chiave, attuale)`: `attuale` assente solo se la sessione è nata da un codice negli ultimi 10 minuti. Chiude le altre sessioni e manda un'email di avviso.
3. `accesso.verificaCodice(email, codice, richiesta, resta)`, `accesso.verificaLink(token, resta)`: come oggi, più `resta`. La risposta dice `haPassword`.
4. `accesso.sessioni()`, `accesso.chiudiSessione(id)`, `accesso.esciAltri()`: dispositivi collegati (app, etichetta dal browser, ultimo uso, questa sì o no).
5. `accesso.lasciapassare(app)` restituisce un gettone; `accesso.usaLasciapassare(gettone)` apre una sessione nell'altra app.
6. `condivisione.invita(doc, email, ruolo)`: aggiunge o crea l'invito e manda l'email; risposta `{ diretto, inviata }`. `condivisione.rinvia(doc, invito)`: di nuovo dopo 24 ore.
7. `condivisione.cambiaRuolo(doc, utente, ruolo)`: accetta anche `admin`. `condivisione.cedi(doc, utente)`: cede il documento, cioè sposta il contrassegno di titolare.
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
3. **I3**: cursori: "Vai da" centra la vista sul cursore della persona (oggi sulla sua vista) con uno spostamento rapido e un lampo sul cursore; lo stesso con un clic sull'etichetta del cursore o un doppio clic sull'avatar; prova nel browser di cursori, "Segui" e "Vai da" attraverso il server in `prove/nuvola.js` (oggi sono provati solo in modalità prova).

### Blocco S - server (repository iris, cartella `server/`)

1. **S1**: migrazione `server/migrazioni/0.7.sql` e `schema.sql`: `profili` (password, errori, blocco), `sessioni` (id, app, etichetta, persistente), `inviti` (link, da, inviato, invii), `documenti` (lettura), ruolo `admin` in `membri`, tabelle `lasciapassare` e `registro`.
2. **S2**: password, blocco dopo gli errori, sessioni brevi, email di avviso (punti 1-3 del contratto).
3. **S3**: dispositivi e lasciapassare (punti 4-5).
4. **S4**: ruoli: Admin, titolare e cessione del documento, inviti degli Editor, eliminazione del conto (punti 6-7 e sezione "Ruoli").
5. **S5**: master: variabile `MASTER`, funzioni dedicate, registro (punto 11).
6. **S6**: email d'invito con modello in `docs/email/`, limiti, rinvio, `invito.leggi`, `invito.codice` (punti 6, 9, 12).
7. **S7**: ospite: lettura con il link sulle chiamate e sulla connessione in tempo reale (punti 8, 10).
8. **S8**: `server/prove/server.mjs` per ogni punto del contratto, `server/README.md`.

### Blocco N - nucleo (repository iris, cartella `nucleo/`, poi copia in zeno)

1. **N1**: `dati-nuvola.js` e `dati.js`: le funzioni del contratto, anche in modalità prova (simulate sul dispositivo).
2. **N2**: accesso in `shell.js`: schermata unica, passo "Imposta una password", "Più tardi" con avviso, promemoria nel menu.
3. **N3**: Profilo: password e "Dispositivi collegati".
4. **N4**: selettore "iris | zeno" nella barra e rotta del lasciapassare; predisposto per la terza posizione "iris + zeno".
5. **N5**: Condividi: campo unico email o rubrica, ruoli Admin, Editor e Lettore con il contrassegno "titolare", "Cedi il documento", inviti in attesa con "Invia di nuovo" e "invitato da", interruttore e link di lettura, regole per l'Editor.
6. **N6**: ospite: rotte del link di lettura e del link d'invito, barra ridotta con "Sola lettura", "Accedi per modificare" (codice all'indirizzo invitato, nome, password, documento).
7. **N7**: pagina "Gestione piattaforma" per il master.
8. **N8**: home ed etichette con i ruoli nuovi ("Tue" comprende i documenti di cui si è Admin), `ui.js`, `aiuto.js`, `stile.css`.
9. **N9**: `prove/guscio.js`, `prove/nuvola.js`, `prove/contrasti.js`.

### Blocco A - app, ruoli e ospite (dopo N6)

1. **A1** (iris): modalità ospite sulla lavagna (riusa quella del Lettore, senza commenti ed esportazione); i controlli su `proprietario` in `js/pannelli.js` e `js/lavagna.js` valgono per gli Admin; l'ospite vede i cursori degli altri ma non mostra il proprio.
2. **A2** (zeno): modalità ospite sulla board (senza commenti, storico, esportazione); controlli di ruolo aggiornati.

### Blocco C - chiusura

1. **C1**: nucleo di zeno uguale a quello di iris (`diff -rq` vuoto), versione `0.7` nei due `versione.js`, `sw.js`.
2. **C2**: `privacy.html` nelle due app: email d'invito, lettura con il link, password, master.
3. **C3**: revisione di sicurezza indipendente su password, inviti, ospite e master.
4. **C4**: tutte le prove dei due repository e del server; handoff 0.7.
5. **C5**: pubblicazione, solo con conferma: migrazione sul database di produzione, variabile `MASTER`, pubblicazione del Worker, unione dei rami.

### Ordine

1. **Onda 1, in parallelo**: Z1-Z4, I1-I3, S1-S3, N1-N4 (il nucleo lavora sul contratto; la prova con il server arriva a fine onda).
2. **Onda 2, in parallelo**: S4-S8, N5-N9.
3. **Onda 3**: A1 e A2 in parallelo, poi C1-C5.

## Collegamenti iris-zeno (0.8)

Principio: nessun contenitore chiuso. I documenti restano liberi e condivisi uno per uno. Un gruppo esiste solo perché due documenti sono uniti da almeno un legame vivo, e sparisce con l'ultimo legame.

### Regole

1. **Copia o legame**: quando si manda qualcosa da un'app all'altra compare la spunta "Tieni collegati", spenta in partenza. Spenta: copia dei valori, i due mondi restano distinti e non nasce alcun gruppo. Accesa: legame vivo.
2. **Legame vivo tra post-it e attività**: il testo si modifica da entrambe le app e cambia nell'altra. Il testo è conservato nell'attività di zeno; il post-it lo mostra e, quando lo si modifica, scrive in zeno. Con la lavagna aperta l'aggiornamento arriva dal vivo (la lavagna ascolta la board collegata); a lavagna chiusa arriva all'apertura. Modifiche contemporanee: vince l'ultima.
3. **Cosa mostra il post-it collegato**: testo e stato (sola lettura) in partenza; owner e scadenza si possono accendere.
4. **Eliminazioni**: cancellare un post-it collegato chiede "Scollega" oppure "Elimina anche l'attività". Se l'attività sparisce in zeno il post-it torna normale con il segno "attività eliminata". "Scollega" trasforma il legame in valori.
5. **Tipi**: post-it e voti hanno la spunta; lavagna collegata e modelli a coppie sono sempre un legame; la scheda viva è sempre viva (la sua forma a valori è un post-it normale).
6. **Gruppi**: formati da qualunque legame vivo. Un legame si vede solo se si ha accesso a entrambi i documenti, quindi ognuno vede gruppi diversi.
7. **Accesso intelligente**: nessun accesso si allarga da solo. Avviso "Serve" quando una persona è assegnata a qualcosa che non può aprire (owner di un'attività con lavagna collegata che non vede; chi modifica un post-it collegato a una board di cui non è membro). Avviso "Facoltativo" quando è in un documento del gruppo ma non negli altri, senza assegnazioni. Ogni avviso dice chi, cosa manca, perché e il ruolo proposto (quello che ha nel documento di partenza, al massimo Editor), con "Invita come ..." e "Ignora" (l'ignorato non torna). Compare nel gruppo ("Accessi da sistemare"), nella finestra Condividi dei documenti collegati e alla creazione di un legame. Lo vede solo chi ha accesso a entrambi i documenti e può invitare su quello mancante.
8. **Chiedi accesso**: chi incontra un documento collegato che non può aprire vede "Non hai accesso" e "Chiedi accesso"; la richiesta arriva, solo dentro l'app, tra gli avvisi degli Admin.

### Sequenza

1. **K0 - Fondamenta**: tabella dei legami (documento e oggetto di partenza, documento ed elemento di arrivo, tipo, chi, quando) e funzioni per crearli, leggerli e toglierli; ascolto della board collegata dalla lavagna aperta.
2. **K1 - Da post-it ad attività** (mock 1): "Manda a zeno" dalla selezione, con "Tieni collegati"; post-it collegato secondo le regole 2-4.
3. **K2 - Dai voti alle priorità** (mock 2): dalla classifica, con colonna "Voti" e la stessa spunta.
4. **K3 - Lavagna collegata** (mock 3): "Apri lavagna" su elemento o board.
5. **K4 - Modelli a coppie** (mock 5): template e modello gemelli creati insieme.
6. **K5 - Scheda viva** (mock 4): oggetto di iris che mostra un elemento o una board.
7. **K6 - Vista iris + zeno** (mock 7): terza posizione del selettore, pagina del nucleo uguale nelle due app. Gruppi con il motivo di ogni legame, documenti senza legami in fondo, nome del gruppo dal documento più collegato e modificabile.
8. **K7 - Accesso intelligente**: avvisi e "Chiedi accesso" (regole 7-8).
9. **Messa da parte - Home incrociate** (mock 6): attività di zeno nella home di iris e lavagne recenti nella home di zeno. Non in programma; da riconsiderare dopo K6.

## Intelligenza artificiale (0.9)

### Decisioni

1. **Uso esclusivo nella piattaforma**: la chiave delle API di Claude è un segreto del server (`ANTHROPIC_API_KEY`), mai nel browser. Le app chiamano il server, che inoltra la richiesta per gli utenti collegati. Sul server si usa la libreria ufficiale di Anthropic.
2. **Come lavora**: una chiamata per richiesta, con risposta strutturata. Il server riceve la richiesta e una descrizione compatta del contenuto (selezione o documento); Claude risponde con operazioni in formato obbligato; l'app le valida con le regole dei dati condivisi e le applica a nome dell'utente, con il suo ruolo.
3. **Anteprima**: il risultato compare sempre come bozza con "Applica" e "Scarta"; applicato, è un solo passo di Annulla.
4. **Disposizione in iris**: Claude decide la struttura (nodi, collegamenti, gruppi), l'app calcola le posizioni.
5. **Modello**: lo sceglie l'utente nel pannello tra Opus 5.6 (`claude-opus-5-6`, valore iniziale), Sonnet 5.6 (`claude-sonnet-5-6`) e Haiku 5.5 (`claude-haiku-5-5`). Il master può cambiare il valore iniziale.
6. **Chi la usa**: il master sempre, senza che nessuno lo abiliti; ogni altra persona solo dopo che un master l'ha abilitata da "Gestione piattaforma", e finché non le toglie l'abilitazione. Chi non è abilitato non vede l'assistente, e il server rifiuta ogni sua richiesta prima di chiamare Claude e di contare consumi. I master restano quelli del segreto `MASTER` del server: dall'app non si aggiungono e non si cambiano. Tra gli abilitati, gli Editor e gli Admin applicano modifiche; i Lettori chiedono solo riassunti; chi legge con il link no.
7. **Tetti**: misurati in costo reale, dai token che l'API dichiara per ogni risposta. Valori di partenza, modificabili dal master: 1,00 USD al giorno e 10,00 USD al mese per persona; 80,00 USD al mese in tutto. Raggiunto il tetto complessivo l'assistente si ferma per tutti fino al mese dopo, con un messaggio chiaro. Il master non ha tetti; a 50%, 80% e 100% del tetto complessivo riceve un avviso.
8. **Pagina consumi** (in "Gestione piattaforma"): spesa del mese, per giorno, per persona, per modello e per app; numero di richieste e di token; tetti e valore iniziale del modello; interruttore generale dell'assistente. Si registrano solo i contatori: il testo delle richieste non si conserva.
9. **Voce**: dettatura del dispositivo (riconoscimento vocale del browser dove c'è, dettatura della tastiera sul telefono). Il testo dettato si può correggere prima dell'invio.
10. **Sicurezza**: l'assistente propone solo operazioni sul documento aperto. Non invita, non manda email, non legge altri documenti. Il contenuto del documento è trattato come dato, mai come istruzione.
11. **Riservatezza**: attivazione esplicita al primo uso, con avviso che il contenuto inviato esce dal server europeo verso Anthropic; informativa aggiornata. Opus 5.6 richiede la conservazione dei dati per 30 giorni presso Anthropic.

### Sequenza

1. **IA0 - Fondamenta**: funzione del server che inoltra a Claude con risposta in streaming, tetti e contatori, pagina consumi, pannello "Assistente" nel nucleo con scelta del modello e attivazione.
2. **IA1 - Bozza da descrizione**: in iris schemi, flowchart e mappe con disposizione automatica; in zeno board da descrizione.
3. **IA2 - Modifica dell'esistente**: aggiungere, collegare, riordinare, raggruppare per tema, scomporre un'attività, proporre scadenze, riassumere.
4. **IA3 - Voce**.
5. **IA4 - Tra le due app**: estrarre le azioni da una lavagna e mandarle a zeno con le regole dei collegamenti.

### Da verificare prima di partire

1. **Chiave e fatturazione**: l'abbonamento Claude Max è di claude.ai; le chiavi delle API si creano nella Console di Anthropic, che ha fatturazione e credito propri. Va verificato nella Console quale credito è disponibile per le API.
2. **Termini**: uso dei dati inviati alle API e area geografica di elaborazione.
3. **Audio**: se le API accettano audio in ingresso (oggi il piano non lo richiede).

## Come riprendere

1. Rami di lavoro: `claude/practical-bell-a9rcwm` in iris e in zeno. Il nucleo si modifica in iris e si copia in zeno.
2. Si parte dall'onda 1 della 0.7 ("Blocchi e task", "Ordine"). I blocchi S e N vanno a un solo agente ciascuno.
3. Nulla si pubblica senza conferma: migrazione del database, variabili e segreti del server, pubblicazione del Worker, unione dei rami.

## Punti aperti

1. Indirizzo o indirizzi da mettere in `MASTER`.
2. Chiave delle API di Claude e credito disponibile (vedi "Da verificare prima di partire").
