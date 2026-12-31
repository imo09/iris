# iris + zeno - handoff 0.9 (26/12/2026)

Piano di riferimento: `iris-zeno-piano-0.7.md`, sezione sull'assistente (0.9, passi IA0-IA4). La 0.9 comprende la 0.8 (`iris-zeno-handoff-0.8.md`), pubblicate insieme il 27/12/2026. Rami di lavoro: `claude/ecstatic-galileo-0lwxnb` in iris e in zeno.

## Fatto

1. **IA0 - Fondamenta**: rotta `/assistente` e funzioni `assistente.*` nel server, un oggetto `Assistente` per persona, tetti e contatori, avvisi di spesa al master, pagina dei consumi in "Gestione piattaforma", pannello comune con attivazione e scelta del modello (Opus 5.6 iniziale, Sonnet 5.6, Haiku 5.5).
2. **IA1 - Bozza da descrizione**: in iris flussi, mappe, colonne e griglie con disposizione automatica; in zeno gruppi, elementi, sotto-elementi, stato, scadenza e priorità.
3. **IA2 - Modifica dell'esistente**: aggiungere, collegare, riordinare, raggruppare per tema, scomporre, proporre scadenze, riassumere; su tutto il documento o sulla selezione.
4. **IA3 - Voce**: dettatura del browser dove c'è, altrimenti il microfono della tastiera.
5. **IA4 - Tra le due app**: "Azioni" trova le cose da fare sulla lavagna e le manda a zeno. Con "Tieni collegati" nasce il riquadro "Azioni" con un post-it per attività: il testo di partenza non si tocca.

## Scelte

1. **Il server non tocca il documento**: la risposta è una proposta. L'app la controlla, ne calcola posizioni e operazioni, la mostra come bozza e la ricalcola sul documento com'è al momento di "Applica".
2. **Id brevi**: a Claude arrivano `o1`, `e1`, `g1`, mai gli id veri. Una risposta può toccare solo ciò che è stato mandato.
3. **Che cosa parte**: testi, forme, colori, riquadri, collegamenti e numero dei voti in iris; nomi, descrizioni, stati e valori delle colonne in zeno. Con la selezione partono anche il titolo e i nomi dei gruppi. Mai owner, email, commenti, allegati e link di zeno; di un link in iris parte solo il titolo, se non è un indirizzo.
4. **Oggetti protetti**: in iris un oggetto bloccato non si tocca e uno collegato a zeno non cambia testo e non si elimina; la bozza lo dice.
5. **Modifiche di altri**: la proposta ricorda com'erano gli oggetti alla richiesta. Ciò che qualcuno ha riscritto nel frattempo non si sovrascrive e non si elimina, e la bozza lo dice.
6. **Annulla**: in iris è un solo passo della storia; in zeno rimette i valori di prima campo per campo, tranne ciò che è cambiato dopo. Un gruppo o un elemento nato dalla proposta resta, se qualcuno ci ha messo dentro altro.
7. **Voti**: a votazione aperta non partono.
8. **Peso**: pannello e adattatori sono file su richiesta, contati a parte in `prove/controlli.js` (limite 50,00 kB compressi); il codice all'apertura resta sotto i 250,00 kB.

## Interfacce per chi prosegue

1. **Pannello**: `N.Shell.apriAssistente(pulsante, () => adattatore)`; la forma dell'adattatore è descritta in testa a `nucleo/assistente.js`.
2. **Piani**: `N.I.pianoAssistente(M, risposta, veri, centro, io, mandati)` e `N.Z.pianoAssistente(B, risposta, veri, creaColonne, mandati)` non scrivono nulla: restituiscono ciò che cambierebbe. L'ultimo argomento, `mandati`, è com'erano gli oggetti alla richiesta.
3. **Disposizioni**: `N.I.disposizioni.disponi(nodi, archi, come)`, senza legami con la lavagna.
4. **Compiti**: istruzioni, forma della risposta, ruolo e impegno stanno in `server/assistente.js` (`COMPITI`, `SCHEMI`, `TESTI`). Un compito nuovo va aggiunto lì e tra i `compiti` dell'adattatore.
5. **Prezzi**: `MODELLI` in `server/assistente.js`.

## Prove

1. **Server** (`wrangler dev` e `prove/finto-claude.mjs` accesi): `server.mjs` 431 su 431, `legami.mjs` 55 su 55, `assistente.mjs` 62 su 62, `migrazione.mjs` 32 su 32, `revisione.mjs` 160 su 160.
2. **iris**: `assistente` 25 su 25 (iris e zeno, con il server), `fumo` 71 su 71, `legami` 15 su 15, `nuvola` 57 su 57, `guscio` 74 su 74, `controlli` e `contrasti` a posto.
3. **zeno**: `fumo` 60 su 60, `nuvola` 28 su 28, `guscio` 74 su 74, `contrasti` a posto.

## Revisione

Revisione indipendente con 20 difetti, nessuno di gravità alta: 19 corretti, uno accettato. I principali, con la prova che li copre in `prove/assistente.js`:

1. **Lavoro di altri**: la bozza sovrascriveva ciò che un collega aveva scritto nel frattempo.
2. **Annulla in zeno**: un elemento poteva restare in un gruppo eliminato, quindi sparire.
3. **Testi lunghi**: oltre 4.000 caratteri venivano mandati tagliati e poi riscritti tagliati. Ora partono interi.
4. **Riquadri**: crescendo potevano coprire i vicini, o ingrandirsi anche se bloccati.
5. **Voti nascosti**: con un riassunto si potevano leggere a votazione aperta.
6. **Pannello**: seguiva la selezione ridisegnandosi, e perdeva modello scelto, fuoco e dettatura.
7. **Rete**: una connessione caduta in silenzio lasciava il pannello in attesa; ora si ferma dopo 40 secondi senza segni dal server.

Accettato: chi elimina il conto e si registra di nuovo riparte con il tetto personale a zero. Per evitarlo si dovrebbe conservare un'impronta dell'indirizzo dopo l'eliminazione; il tetto complessivo limita comunque la spesa.

## Pubblicazione

Fatta il 27/12/2026 insieme alla 0.8, nell'ordine: `server/migrazioni/0.8.sql` (controllo `n = 10`), `server/migrazioni/0.9.sql` (controllo `n = 4`), Worker con `npx wrangler deploy`, unione dei rami in `main`. In `wrangler.jsonc` c'è ora `preview_urls` a `false`: senza, `wrangler deploy` riaccende gli indirizzi di anteprima.

Restano due impostazioni. Il segreto `ANTHROPIC_API_KEY`: finché manca l'assistente non compare; il resto della versione funziona. La variabile `MASTER`, vuota: senza, nessuno vede i consumi, cambia i tetti o riceve gli avvisi di spesa.

## Abilitazione all'assistente (27/12/2026)

Modifica dentro la 0.9, dopo la pubblicazione. Ramo `claude/stoic-galileo-7bjpi0` in iris e in zeno, non ancora pubblicata.

1. **Regola**: il master usa l'assistente in partenza. Ogni altra persona solo dopo che un master l'ha abilitata, e finché non le toglie l'abilitazione. L'attivazione con l'avviso di riservatezza resta, per tutti gli abilitati e per il master.
2. **Server**: tabella `abilitati` (persona, chi l'ha abilitata, quando); i master non hanno una riga. `assistente.stato` porta `abilitato`. `POST /assistente` e `assistente.consenso(true)` rispondono `abilitazione` a chi non lo è: il controllo viene prima del documento, di Claude e del conto, e l'oggetto `Assistente` lo ripete a turno preso. Per il master: `assistente.persone(ricerca, pagina)` e `assistente.abilita(persona, sì o no)`.
3. **Togliere l'abilitazione** ferma anche la richiesta in corso (ciò che ha consumato si conta) e rifiuta le successive. Consumi e attivazione restano; eliminando il conto la riga sparisce.
4. **App**: senza abilitazione il pulsante "Assistente" non c'è; il pannello, se era già aperto, dice che serve l'abilitazione. In "Gestione piattaforma", scheda "Assistente", sopra i consumi c'è "Chi può usarlo": ricerca per nome o email, un interruttore per persona, stato a vista. Chi viene abilitato vede il pulsante alla prossima apertura della pagina.
5. **Master**: si decidono solo fuori dall'app. `MASTER` in produzione è un segreto del Worker e non sta più tra le variabili di `wrangler.jsonc` (scritta in tutti e due i posti, la pubblicazione fallirebbe). Nessuna funzione e nessuna schermata li aggiunge o li cambia: lo fissano `server/prove/assistente.mjs` e `server/prove/revisione.mjs`.
6. **Registro**: abilitare e togliere non sono azioni su un documento, quindi non vanno nel registro del master, che è per documento. Resta scritto chi ha abilitato e quando; di un'abilitazione tolta non resta traccia.
7. **Pubblicazione**, nell'ordine: `server/migrazioni/0.9.1.sql` (controllo `n = 1`), Worker, app. Dopo la pubblicazione nessuno, tranne i master, vede più l'assistente finché non viene abilitato: chi lo aveva già attivato conserva attivazione e consumi.
8. **Prove**: server `server.mjs` 431 su 431, `revisione.mjs` 161 su 161 (con `LOG_SERVER`), `legami.mjs` 55 su 55, `migrazione.mjs` 35 su 35, `assistente.mjs` 80 su 80; con `MASTER` assente `server.mjs` 393 su 393 e `revisione.mjs` 147 su 147 (senza `LOG_SERVER`, che ne aggiunge due). iris: `assistente` 27 su 27, `guscio` 75 su 75, `fumo` 71 su 71, `nuvola` 57 su 57, `legami` 15 su 15, `controlli` e `contrasti` a posto. zeno: `guscio` 75 su 75, `fumo` 60 su 60, `nuvola` 28 su 28, `contrasti` a posto.

## Non verificato

1. **Claude vero**: tutte le prove usano un servizio finto. Mancano una prova con la chiave vera (qualità delle proposte, tempi, costo dichiarato) e una con un rifiuto e la sua riserva.
2. **Migrazioni sui dati veri di produzione**: provate su database locali.
3. **Dettatura con un microfono vero**: provata con un riconoscimento simulato.
4. **Dispositivi veri**: telefono e tablet sono provati solo come larghezza di schermo.

## Marchi nuovi (31/12/2026)

Modifica dentro la 0.9, solo grafica: il numero di versione resta uguale, cambia il `build`.

1. **Disegno**: il segno occupa tutta la piastrella. In iris due quadrati con la zona comune chiara, in zeno una Z con la diagonale chiara. Stessi colori nelle due app: Ottone `#F2A64B`, Verderame `#58B9A8`, Crema `#FFF4DE`, Inchiostro `#0E1D2A`.
2. **Due versioni**: in rilievo (`img/marchio.svg`) per caricamento, accesso e icone installate; piatta (`img/favicon.svg`) per la scheda del browser e per le misure fino a 32 px.
3. **Nel codice**: i tracciati piatti delle due app stanno solo in `nucleo/insieme.js`; `Insieme.logo(app)` è il marchio della barra, `Insieme.marchio(app)` quello piccolo dei collegamenti.
4. **Icone PNG**: si rigenerano con `node prove/icone.js` dalla radice (per zeno: `node ../iris/prove/icone.js` dalla radice di zeno). `img/maskable.svg` è il marchio in rilievo a tutto campo, senza angoli: serve per Android e iPhone, che li tagliano da soli.
5. **Modello "Trattative"** (build 20261231-2): creato l'ultimo giorno del mese apriva il calendario vuoto, perché le date di esempio cadevano tutte nel mese dopo. Ora il primo contatto di esempio è oggi.

## Schermata di avvio animata (31/12/2026, build 20261231-3)

1. **Scena**: in iris due post-it, portati da due cursori, si toccano e la zona comune si accende. In zeno tre righe entrano, si compattano e la diagonale le attraversa. Dura 1,70 secondi; la schermata "a tempo" ne resta 2,10 (prima 1,60).
2. **File**: gli strati stanno in `js/scena.js` di ogni app (`N.SCENA`), i movimenti in fondo a `css/iris.css` e `css/zeno.css`, le parti comuni in `nucleo/stile.css` e `nucleo/avvio.js`. Si muovono solo posizione e trasparenza, che il browser anima senza aspettare il codice dell'app.
3. **Da ferma** la scena dà lo stesso disegno di `img/marchio.svg`, usato solo se `js/scena.js` manca. Chi cambia il marchio cambia anche la scena.
4. **Tempo**: si conta da quando la scena si muove, così un avvio lento non la taglia. Resta il conteggio dall'apertura se la scena non parte.
5. **"Riduci movimento"**: a tempo non compare; a tocco si vede subito il marchio finito.
