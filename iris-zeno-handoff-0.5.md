# iris + zeno - handoff 0.5 (03/12/2026)

## Fatto

1. **Blocco A**: lavagna suddivisa in moduli (`js/base.js`, `modello.js`, `oggetti.js`, `connettori.js`, `selezione.js`, `collabora.js`, `presenta.js`, `pannelli.js`, `export.js`, `scegli-template.js`, `lavagna.js`, `simula.js` su richiesta); prove in `prove/` (`fumo.js` con 36 controlli, `controlli.js`, `carico.js`, `icone.js`).
2. **Blocco M (fondamenta)**: oggetti e connettori come `Y.Map` di campi (niente più perdite se due persone toccano lo stesso oggetto); voti, risposte della scala e "ho finito" in mappe a una chiave per persona; annulla con confini espliciti; ridisegno incrementale con gestori stabili; versioni salvate in JSON; presenza leggera.
3. **Blocco B**: logo nuovo (due quadrati con sovrapposizione crema), favicon, icone PNG rigenerate.
4. **Blocco C**: accesso con email e codice di 6 cifre da `noreply@nautargo.com` (scadenza, attesa, tentativi, link), un pulsante per ruolo in prova, esempi coerenti con i ruoli, modelli email in `docs/email/`.
5. **Blocco D**: connettori con tipo, estremità, stile, spessore e colore; linee libere con ancore; lato automatico; riaggancio; aggiunta rapida dal pallino; sposta una linea libera; strumento Linee; memoria dell'ultimo stile.
6. **Blocco E**: Seleziona e Mano, riquadro di selezione, gruppi, blocco, allineamento, distribuzione, disposizione in griglia, ordine di sovrapposizione, appunti interni e di sistema, duplica, tastiera completa, menu contestuale.
7. **Blocco F**: dodici forme in pixel reali, stile di riempimento e bordo, formato del testo con adattamento automatico nel post-it, autore, tavolozze, allegati, link, trascina e rilascia, incolla da altre app, penna, evidenziatore, gomma, emoji, scala di opinione, backup con tipi corretti.
8. **Blocco N**: oggetto nuovo già in scrittura, Tab per il post-it successivo, Invio per modificare, incolla di un elenco (un post-it per riga), guide di allineamento durante il trascinamento.
9. **Blocco G**: cursori fluidi con nome, selezioni altrui, avatar nella lavagna, segui, porta tutti qui, nascondere i cursori, collaboratori simulati (in prova).
10. **Blocco H**: timer condiviso con suono, votazione condivisa (limiti, durata, voti nascosti, "ho finito", risultati per tutti), reazioni.
11. **Blocco I**: 18 famiglie e 39 varianti di template, finestra con categorie, ricerca, varianti e anteprime generate, inserimento in blocco con cornice contenitore, "I miei template".
12. **Blocco J**: barra dello zoom, pannello cornici con riordino, presentazione a schermo intero, cerca nella lavagna, finestra delle scorciatoie, export PNG e PDF (anche una pagina per cornice), CSV dei post-it, lavagna in un file.
13. **Blocco K**: template in evidenza nella home e anteprime delle lavagne.
14. **Blocco L**: Guida aggiornata, quattro lavagne di esempio elaborate ("Nomi per la nuova app", "Retrospettiva di ottobre", "Workshop di prodotto", "Vetrina di iris"), versione `0.5`, `sw.js` aggiornato.
15. **Decisioni** (dal piano consolidato `iris-piano-0.5.md`): campi per oggetto, tutto in 0.5, guide di allineamento incluse, vecchi esempi nel cestino, limite di peso del codice a 250,00 kB compressi.

## Misure

1. **Peso del codice proprio** (senza librerie e font): 377,64 kB, 122,49 kB compressi (limite 250,00 kB); partenza 0.4: 167,40 kB, 53,92 kB compressi. Librerie invariate: 149,58 kB compressi.
2. **Lavagna da 1.000 oggetti** (browser di prova, valori indicativi, due giri affiancati): apertura 0,30-0,34 s contro 0,27-0,34 s della 0.4; 60 passi di trascinamento 3,28-3,72 s contro 5,03-5,16 s della 0.4.
3. **Lavagna da 300 oggetti**: apertura 0,12 s; trascinamento 2,14 s (0.4: 2,64 s).

## Modifiche al nucleo (da replicare in zeno)

1. `nucleo/config.js` (nuovo): `N.CONFIG` con mittente e parametri del codice; da caricare dopo `nucleo/util.js` in `index.html` e in `sw.js`.
2. `nucleo/dati.js`: `D.accesso` con tabella `codici` (condivisa tra schede), `inviaCodice`, `verificaCodice`, `verificaLink`; messaggi d'errore del piano.
3. `nucleo/shell.js`: `Shell.entrato`, nuova `Shell.accesso` (passi email e codice, un pulsante per ruolo con `cfg.profiliProva`, ripiego sull'elenco attuale), rotta `#/accesso/<token>`, voce "Cambia utente (prova)" o "Esci" secondo la modalità, `Shell.nuovo(preimpostata)`, ganci `cfg.introHome` e `cfg.decoraHome`, `data-doc` sulle schede, spazio usato in Impostazioni, `navigator.storage.persist()` dopo l'accesso.
4. `nucleo/ui.js`: icone nuove (lucchetto, gruppo, mano, puntatore, linee, penna, zoom, allineamenti e altre).
5. `nucleo/aiuto.js`: capitolo "Accesso" aggiornato.
6. `nucleo/util.js`: `U.peso` con due decimali per i megabyte.
7. `nucleo/stile.css`: bordo del logo nel tema scuro (classe `lt`), stile dell'accesso e del campo codice.

## Differenze dal piano

1. **Server locale**: lo script di prova non usa `python3 -m http.server`; `prove/aiuto.js` serve i file del repository intercettando le richieste del browser (si può comunque usare `IRIS_URL`).
2. **Anteprime del logo** (`docs/logo-iris-*.png`) non prodotte: la scelta è la variante A.
3. **Connessione con un clic**: la libreria non avvia la connessione se non si trascina; si usa `connectionDragThreshold=0` e l'aggiunta rapida si riconosce da uno spostamento sotto i 6 px.
4. **Selezione e trascinamento**: i gestori di React Flow passano da proxy stabili, altrimenti ogni render ridisegnava tutti i nodi.
5. **Adattamento del testo**: si misura in un elemento di prova isolato e si precalcola per tutti i post-it prima del disegno.
6. **Barra del connettore**: 8 comandi (tipo, inizio, inverti, fine, tratto, colore, testo, elimina); barra dell'oggetto e della selezione con il menu "Altro".
7. **Cornici nel tema scuro**: le tinte si mescolano allo sfondo (`color-mix`) invece di restare chiare.
8. **Backup**: nuovo formato `iris-0.5` con contenuto in JSON; i backup 0.4 si importano ancora.
9. **Controlli statici**: `prove/controlli.js` verifica `sw.js`, caratteri vietati, indirizzi esterni, sintassi, 40 template e il peso.

## Da fare

1. **Simo, email e dominio**, prima di mettere in linea la versione con il server: in Brevo autenticare il dominio `nautargo.com` e creare una chiave API; su Aruba aggiungere i record DNS che Brevo indica (DKIM, codice Brevo, DMARC con `p=none` all'inizio); nel Worker `nucleo` impostare il segreto `BREVO_API_KEY`; prova di consegna a Gmail, Outlook e iCloud. I passi sono in `server/README.md`.
2. **Pubblicazione**: verificare con il sito in https che compaia il toast "Nuova versione disponibile" al secondo caricamento; provare su un telefono vero tocco, disegno e selezione multipla.
3. **Dati della modalità prova**: chi ha lavagne o board solo sul dispositivo le porta sul server con Backup (scarica prima dell'aggiornamento, ripristina dopo l'accesso).
4. **Rimasti dalla fase 2**: pulizia dei file orfani, "I miei template" e anteprime della home sul server (oggi restano sul dispositivo), accesso unico tra iris e zeno (oggi si entra una volta per app), voto del Lettore.
5. **Da decidere**: informativa sulla privacy da collegare alla schermata di accesso; protezione delle richieste di codice con una verifica anti-automatismi, se l'abuso dovesse presentarsi; tasto Indietro del telefono che chiude le finestre (S33); prova su telefono vero.

## Versione 0.6 - dotazione comune e revisione (25/12/2026)

Costruita con fabbrica 0.5 (`linee-guida.md` della repo fabbrica). Le app esistenti non hanno obbligo di adeguamento: qui si è applicata la dotazione comune lasciando a ogni app palette, marchio e lessico.

1. **Regole di fabbrica nel nucleo**: schermata di avvio con tre scelte (R1), versione a vista e scritta solo in `versione.js` (R2, R11), Impostazioni dall'ingranaggio in barra (R3), "i" con "Approfondisci" e Guida a voci chiudibili (R4, R5), contrasti misurati nei due temi (R6, `prove/contrasti.js`), nome dello studio (R7), schermate strette senza scorrimento laterale (R8), avviso di versione nuova che salva prima di ricaricare (R9), esito del salvataggio dichiarato (R10). Prove in `prove/guscio.js`.
2. **Sicurezza, da revisione indipendente**: dati condivisi validati in un punto solo in ogni app e sul server, regola di sicurezza dei contenuti nelle pagine (niente script in linea), codice di accesso legato a chi lo chiede, link dell'email e di invito con conferma, email visibili solo a chi serve, limiti di dimensione e di invio.
3. **Funzioni comuni nuove**: uscire da un documento condiviso, eliminazione definitiva dal cestino, eliminazione del conto, uscita da tutti i dispositivi (le ultime due solo con il server).
4. **iris**: riepilogo in testo, cornice attorno alla selezione, seleziona simili, condivisione di sistema sul telefono; timer con l'ora del server; tema scuro e telefono rivisti; eliminazioni annullabili.
5. **zeno**: elementi in ritardo, "Le mie attività" per scadenza, scadenze in un file di calendario (.ics), board da un modello, cestino della board; coda delle modifiche riscritta.
6. **Deroghe dichiarate**: marchio dello splash a comparsa semplice e non disegnato (B1, L2); ripristino da backup che aggiunge copie invece di "Sostituisci / Unisci" (B22); dati sul server nautargo e accesso con conto (P6), perché la collaborazione lo richiede; app in più file (B27).

### Scelte orizzontali

1. Service worker comune (`nucleo/servizio.js`) con memoria nominata da versione e build, e versione nuova che entra solo su richiesta.
2. Misura dei contrasti con aggiunte dichiarate dall'app (`prove/contrasti-app.js`).
3. Server senza stato della lavagna: conserva e inoltra gli aggiornamenti, la copia compatta la manda un client; regge il piano gratuito.
4. Codice di accesso legato al browser che lo chiede, con il link come via di riserva.
5. Validazione dei dati condivisi in ingresso (una funzione per tipo) più escape in uscita.

## Fase 2 - server su Cloudflare (fatta)

1. **Scelta**: al posto di Supabase, un Worker con database D1 e un Durable Object per documento; il codice è in `server/`, la descrizione in `server/README.md`.
2. **Nelle app**: `nucleo/dati-nuvola.js` (stesse funzioni di `nucleo/dati.js`), `ProviderNuvola` in `js/sync.js`, indirizzo del server in `nucleo/config.js`. In locale le app restano in modalità prova, salvo `localStorage['np:api']`.
3. **zeno**: nucleo allineato alla 0.5 e identico a quello di iris; prove in `prove/fumo.js` e `prove/nuvola.js` del suo repository.
4. **Prove**: `server/prove/server.mjs`, `prove/nuvola.js`.

## Punti aperti

1. Fornitore SMTP e GDPR (punti 372 e 374 delle istruzioni 0.4).
2. Per R4: come Meridian riconosce l'utente (punto 365 delle istruzioni 0.4).
3. Voto del Lettore: sul server il Lettore non modifica la lavagna, quindi non vota; valutare una funzione del server.
