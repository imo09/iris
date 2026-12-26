# Collegamenti iris-zeno (0.8) - specifica ricavata dal mock

Questo documento descrive il mock dei collegamenti tra iris (lavagna) e zeno (board di attività) in modo che si possano realizzare le ipotesi 1, 2, 3, 4, 5 e 7 senza vederlo. L'ipotesi 6 è messa da parte ed è solo riassunta.

Il riferimento che decide è il piano `iris-zeno-piano-0.7.md` (decisione 11 e sezione "Collegamenti iris-zeno (0.8)"). Il mock non si rifà: dove differisce vale il piano. Le differenze sono raccolte nella sezione 10; in ogni ipotesi la voce "Cosa il mock non mostra" segnala i punti dove la sola tavola non basta.

Convenzioni di questo documento:

1. I testi a vista sono riportati tra caporali, esattamente come scritti nel mock: «Manda a zeno». Le virgolette diritte dentro i caporali fanno parte del testo.
2. "Tavola" indica una delle sette immagini del mock. "Finestra" indica il riquadro che dentro una tavola rappresenta una schermata di iris o di zeno.
3. I colori sono dati a parole e con il codice esadecimale. Le misure sono quelle del disegno e servono per le proporzioni, non come valori obbligati.

## 0. Natura del mock

1. Il mock è un insieme di sette tavole ferme, ognuna di 1200 x 700 px, disposte su due file (quattro sopra, tre sotto). Sopra tutte sta il titolo «Collegamenti iris + zeno: sette ipotesi».
2. I titoli delle tavole sono: «1 - Da post-it ad attività», «2 - Dai voti alle priorità», «3 - Lavagna collegata», «4 - Scheda viva», «5 - Modelli a coppie», «6 - Home incrociate (messa da parte)», «7 - Vista iris + zeno».
3. Le tavole non sono cliccabili e non contengono animazioni, passaggi del puntatore, stati di errore o di caricamento. Ogni tavola disegna in un solo colpo d'occhio il "prima" e il "dopo": i passi intermedi vanno dedotti e completati con il piano.
4. Ogni tavola racconta un'ipotesi con dati d'esempio (trasloco, retrospettiva). I dati d'esempio non sono sempre coerenti tra una tavola e l'altra: vedi sezione 9.

## 1. Elementi comuni a tutte le tavole

### 1.1 Impaginazione di una tavola

1. Fondo grigio chiarissimo freddo (#F3F5F4), testo blu notte (#16232E), margine interno 36 px sopra e sotto, 40 px ai lati.
2. In alto una testata su una riga: un quadrato arrotondato blu notte (#0E1D2A, 38 px, raggio 10 px) con il numero dell'ipotesi in ambra (#E8A867, carattere a spaziatura fissa); il titolo dell'ipotesi (30 px, grassetto); due etichette a pillola con bordo grigio (#7D8990) e fondo bianco: la prima dice la direzione del collegamento, la seconda la stima del lavoro.
3. Sotto, una riga di colonne: a sinistra una colonna descrittiva larga 250 px, poi una o più finestre. Quando le finestre sono due e rappresentano "prima" e "dopo", tra loro sta una freccia verso destra verde acqua (#2F9184, 34 px), centrata in verticale.
4. La colonna descrittiva contiene quattro blocchi. Ogni blocco ha un'intestazione piccola in maiuscolo, a spaziatura fissa, grigia (#5E6C76, 11 px) e un paragrafo (14 px). Le intestazioni sono quasi sempre «Cosa fai», «Cosa ottieni», «Quando serve», «Richiede». Questa colonna è spiegazione del mock, non interfaccia del prodotto; i suoi testi sono riportati in ogni ipotesi perché dichiarano le intenzioni.

### 1.2 Caratteri

1. Testo: Space Grotesk (pesi 400, 500, 600, 700).
2. Numeri in evidenza, intestazioni piccole, intestazioni di tabella e contrassegni: Space Mono.

### 1.3 Colori ricorrenti

1. Blu notte #0E1D2A: marchio di zeno, pulsanti principali, bordo delle schede vive, fondo della scheda viva di una board.
2. Ambra #E8A867: marchio di iris, percentuale e barra nella scheda viva di una board.
3. Verde acqua #2F9184: contorno della selezione, frecce, barre di avanzamento e dei voti, pallini dei legami, bordo dei riquadri in evidenza.
4. Verde scuro #24766B: link, titolo del gruppo in zeno, spunta della casella.
5. Verde chiarissimo #E1F0ED: fondo di tutto ciò che è "nuovo o collegato" (righe appena create in zeno, riquadro della lavagna collegata, striscia di collegamento, riquadro della spunta della board gemella).
6. Grigi: #5E6C76 testo secondario; #7D8990 bordi di pillole e pulsanti secondari; #DCE2E0 bordo delle finestre; #EBEFEE separatori di riga; #F8FAF9 fondo della lavagna e delle intestazioni di tabella.
7. Stati: «Da fare» grigio #5E6C76; «In corso» ocra #876427; ritardi e scadenze passate in rosso mattone #A8463D.
8. Post-it: giallo #F6E3A1, verde acqua chiaro #BFE0D9, rosa salmone #F3C3B8.
9. Fondo dell'avviso sugli accessi: crema #F7EEDC.

### 1.4 Componenti ricorrenti

1. **Finestra**: riquadro bianco con bordo sottile #DCE2E0 e angoli di 12 px. In alto una barra con: il marchio dell'app (quadratino di 18 px con angoli di 5 px, ambra per iris e blu notte per zeno), il nome dell'app in grassetto («iris» o «zeno»), il titolo del documento o della schermata in grigio e peso normale.
2. **Pulsante principale**: fondo blu notte, testo chiaro (#F3F5F4), angoli di 8 px, testo 12,5 px semigrassetto. **Pulsante secondario**: fondo bianco, testo blu notte, bordo grigio #7D8990.
3. **Post-it**: rettangolo 96 x 84 px, angoli appena arrotondati (3 px), ombra leggera, testo 12 px. **Post-it selezionato**: contorno verde acqua di 2 px staccato di 3 px dal bordo.
4. **Tabella di zeno**: righe a griglia con separatore #EBEFEE, testo 12,5 px. Riga di intestazione in maiuscolo a spaziatura fissa, grigia, su fondo #F8FAF9. Sopra la tabella il nome del gruppo in grassetto verde scuro (13,5 px).
5. **Stato**: etichetta rettangolare con angoli di 4 px, testo bianco semigrassetto 11,5 px, colore secondo lo stato.
6. **Owner**: cerchio di 22 px con l'iniziale bianca in grassetto; il colore del cerchio distingue la persona (nel mock: S ocra #876427, G verde scuro #24766B, M rosso mattone #A8463D).
7. **Link**: testo verde scuro, semigrassetto, sottolineato.
8. **Riga etichetta-valore** (nei pannelli e nel dettaglio): etichetta grigia a sinistra, valore in grassetto a destra, sulla stessa riga, 12,5 px.

## 2. Ipotesi 1 - Da post-it ad attività

### 2.1 Scopo

Trasformare in attività di zeno i post-it scelti su una lavagna di iris: un elemento per ogni post-it, con un segno sul post-it che riporta all'elemento.

Testata della tavola: numero «1», titolo «Da post-it ad attività», etichette «da iris a zeno» e «Lavoro: piccolo».

Testi della colonna descrittiva:

1. «Cosa fai»: «In iris selezioni uno o più post-it e scegli "Manda a zeno", poi la board e il gruppo.»
2. «Cosa ottieni»: «Un elemento per post-it: il testo diventa il nome, l'autore diventa owner, resta il link alla lavagna. Sul post-it compare il segno "in zeno".»
3. «Quando serve»: «Dopo una retrospettiva, una riunione o un brainstorming: le idee scelte diventano lavoro da seguire.»
4. «Richiede»: «Il passaggio diretto tra le app. Nessuna modifica al server.»

### 2.2 Dove nasce il comando

1. **iris**: nella barra delle azioni che compare quando c'è una selezione di post-it. Il mock la disegna sotto i post-it selezionati, con tre pulsanti in fila: «Colore» (secondario), «Raggruppa» (secondario), «Manda a zeno» (principale, l'unico scuro, quindi in evidenza).
2. **zeno**: nessun comando. In zeno si vede solo il risultato (righe nuove e colonna «Origine»).

### 2.3 Finestra di iris (a sinistra, larga 340 px)

Barra: marchio di iris, «iris», titolo «Retrospettiva di ottobre». Corpo su fondo #F8FAF9, in colonna dall'alto:

1. **Tre post-it gialli selezionati**, in fila: «Una sola cartella condivisa», «Spegnere le notifiche doppie», «Retro ogni 2 settimane».
2. **Barra della selezione**: «Colore», «Raggruppa», «Manda a zeno».
3. **Riquadro di invio** (scheda bianca con bordo sottile, angoli di 10 px e ombra morbida, come un pannello a comparsa ancorato alla barra della selezione):
   1. Titolo in grassetto: «Manda 3 post-it a zeno» (il numero è quello dei post-it selezionati).
   2. Riga «Board» con valore «Azioni della retrospettiva».
   3. Riga «Gruppo» con valore «Da fare».
   4. Riga «Owner» con valore «Autore del post-it».
   5. Pulsante principale allineato a destra: «Crea 3 elementi» (stesso numero del titolo).
4. **Stato dopo l'invio**: un post-it giallo con il testo (abbreviato nel disegno in «Una sola cartella») e, sotto il testo, il contrassegno «in zeno»: piccola etichetta a spaziatura fissa (10 px), fondo blu notte, testo chiaro, angoli di 3 px. Accanto, la didascalia grigia: «Dopo l'invio il post-it porta il segno con il link all'elemento.»

Il mock mostra i tre valori del riquadro come già scelti, senza disegnare i controlli di scelta (elenco delle board, elenco dei gruppi, alternative per l'owner).

### 2.4 Finestra di zeno (a destra, occupa lo spazio rimanente)

Barra: marchio di zeno, «zeno», titolo «Azioni della retrospettiva». Sotto:

1. Nome del gruppo: «Da fare».
2. Intestazione della tabella, quattro colonne: «Elemento», «Stato», «Owner», «Origine» (la prima larga, «Stato» 78 px, «Owner» 44 px, «Origine» elastica).
3. Tre righe nuove, su fondo verde chiarissimo, con il nome in grassetto:
   1. «Una sola cartella condivisa», stato «Da fare», owner S, origine «Lavagna: Retrospettiva» (link).
   2. «Spegnere le notifiche doppie», stato «Da fare», owner G, origine «Lavagna: Retrospettiva» (link).
   3. «Retro ogni 2 settimane», stato «Da fare», owner S, origine «Lavagna: Retrospettiva» (link).
4. Una riga già esistente, su fondo bianco e con il nome in peso normale: «Archiviare le vecchie cartelle», stato «In corso», owner M, origine «creato in zeno» in grigio e senza link.
5. Nota in fondo, grigia: «Le tre righe in verde sono nate dai post-it. Da qui seguono la vita normale di zeno: stato, scadenza, "Le mie attività".»

### 2.5 Flusso

1. In iris si selezionano uno o più post-it.
2. Nella barra della selezione si sceglie «Manda a zeno».
3. Si apre il riquadro «Manda N post-it a zeno»: si scelgono la board, il gruppo e la regola per l'owner.
4. Si conferma con «Crea N elementi».
5. In zeno nascono N elementi nel gruppo scelto, nell'ordine dei post-it.
6. In iris ogni post-it inviato riceve il contrassegno «in zeno», che è un link all'elemento creato.

### 2.6 Dati che passano e come si vedono

1. Testo del post-it: diventa il nome dell'elemento.
2. Autore del post-it: diventa l'owner dell'elemento (valore «Autore del post-it» nel riquadro).
3. Stato: l'elemento nasce «Da fare».
4. Lavagna di provenienza: finisce nella colonna «Origine» come link «Lavagna: [nome della lavagna]». Nel mock il nome è accorciato («Lavagna: Retrospettiva» per la lavagna «Retrospettiva di ottobre»). Gli elementi nati in zeno mostrano nella stessa colonna «creato in zeno».
5. Colonna «Origine»: il mock la disegna come colonna della board di arrivo, presente anche per le righe non nate dai post-it.
6. Ritorno verso iris: il solo contrassegno «in zeno» sul post-it, con il link all'elemento.

### 2.7 Dettagli visibili

1. Le righe appena create hanno il fondo verde chiarissimo e il nome in grassetto: è l'evidenza del "nuovo", non uno stato permanente dichiarato.
2. Il pulsante «Manda a zeno» è l'unico principale della barra della selezione.
3. I numeri nei testi del riquadro seguono la selezione («3 post-it», «3 elementi»).

### 2.8 Cosa il mock non mostra

1. La spunta «Tieni collegati» nel riquadro di invio.
2. Il post-it collegato con stato, owner e scadenza; la modifica del testo dalle due app.
3. Cosa succede eliminando il post-it o l'elemento.
4. La scelta di una board nuova, di un gruppo nuovo o di un owner diverso dall'autore; il caso in cui l'autore del post-it non è membro della board.
5. Il caso di un solo post-it (forma singolare dei testi), di post-it vuoti o già inviati.
6. Il comportamento per oggetti diversi dai post-it dentro la selezione.

## 3. Ipotesi 2 - Dai voti alle priorità

### 3.1 Scopo

A votazione chiusa, portare in zeno gli oggetti più votati come elementi già ordinati, conservando il numero dei voti in una colonna.

Testata: numero «2», titolo «Dai voti alle priorità», etichette «da iris a zeno» e «Lavoro: piccolo, dopo la 1».

Testi della colonna descrittiva:

1. «Cosa fai»: «A votazione chiusa, nel pannello dei risultati scegli "Porta i primi in zeno" e quanti portarne.»
2. «Cosa ottieni»: «Gli oggetti più votati diventano elementi, già in ordine, con una colonna "Voti" che conserva il numero.»
3. «Quando serve»: «Per decidere insieme le priorità sulla lavagna e ritrovarle subito come elenco di lavoro.»
4. «Richiede»: «L'ipotesi 1: usa lo stesso invio, partendo dalla classifica invece che dalla selezione.»

### 3.2 Dove nasce il comando

1. **iris**: nel pannello dei risultati di una votazione chiusa, sotto la classifica. Il comando si chiama «Porta i primi in zeno»; sul pulsante compare con il numero scelto: «Porta i primi 3 in zeno».
2. **zeno**: nessun comando. Si vede il risultato (gruppo, righe e colonna «Voti»).

### 3.3 Finestra di iris (a sinistra, larga 340 px)

Barra: marchio di iris, «iris», titolo «Risultati della votazione». Corpo su fondo bianco, in colonna:

1. Riga di riepilogo grigia: «3 partecipanti, 12 voti».
2. **Classifica**, una riga per oggetto con quattro parti: posizione in grassetto, testo dell'oggetto (occupa lo spazio), barra orizzontale arrotondata alta 10 px e lunga in proporzione ai voti (nel disegno 18 px per voto), numero dei voti in grassetto.
   1. «1», «Una board unica», barra verde acqua, «5».
   2. «2», «Troppe email», barra verde acqua, «4».
   3. «3», «Documenti sparsi», barra verde acqua, «2».
   4. «4», «Revisione ogni venerdì», barra grigia, «1». Tutta la riga è in grigio: è fuori dai primi tre, cioè non verrà portata.
3. Una linea di separazione, poi la parte di invio:
   1. Riga «Quanti portarne» con, a destra, una casella numerica con bordo grigio e angoli di 6 px che contiene «3».
   2. Riga «Board» con valore «Miglioramenti di novembre».
   3. Pulsante principale allineato a destra: «Porta i primi 3 in zeno».

### 3.4 Finestra di zeno (a destra)

Barra: marchio di zeno, «zeno», titolo «Miglioramenti di novembre». Sotto:

1. Nome del gruppo: «Priorità votate».
2. Intestazione, quattro colonne: «Elemento», «Stato», «Voti», «Origine» («Stato» 78 px, «Voti» 50 px).
3. Tre righe nuove su fondo verde chiarissimo, nome in grassetto, nell'ordine della classifica:
   1. «Una board unica», «Da fare», voti «5», origine «Lavagna: Retrospettiva» (link).
   2. «Troppe email», «Da fare», voti «4», origine «Lavagna: Retrospettiva» (link).
   3. «Documenti sparsi», «Da fare», voti «2», origine «Lavagna: Retrospettiva» (link).
4. Il numero dei voti è in grassetto a spaziatura fissa.
5. Nota in fondo, grigia: «La colonna "Voti" è una normale colonna numerica: si può ordinare, filtrare e usare nelle viste.»

### 3.5 Flusso

1. In iris la votazione viene chiusa e si apre il pannello dei risultati con la classifica.
2. In «Quanti portarne» si sceglie il numero N; le righe oltre la N-esima diventano grigie.
3. In «Board» si sceglie la board di arrivo.
4. Si conferma con «Porta i primi N in zeno».
5. In zeno nascono N elementi nel gruppo «Priorità votate», nell'ordine della classifica, con il numero dei voti nella colonna «Voti».

### 3.6 Dati che passano e come si vedono

1. Testo dell'oggetto votato: nome dell'elemento.
2. Numero dei voti: colonna «Voti», numerica e normale (ordinabile, filtrabile, usabile nelle viste). Se la board non ha la colonna, l'invio la crea.
3. Posizione in classifica: ordine delle righe.
4. Stato iniziale: «Da fare».
5. Lavagna di provenienza: colonna «Origine» con il link «Lavagna: [nome]».
6. Il gruppo di arrivo nel mock è «Priorità votate»: il pannello di iris non ne chiede la scelta, quindi il gruppo viene creato o scelto dall'invio.
7. In questa tavola non c'è la colonna «Owner» e il pannello non ha la riga «Owner».

### 3.7 Dettagli visibili

1. La somma dei voti delle righe (5 + 4 + 2 + 1) coincide con il riepilogo «12 voti».
2. La riga esclusa è distinta due volte: testo grigio e barra grigia invece che verde acqua.
3. Il numero sul pulsante segue la casella «Quanti portarne».

### 3.8 Cosa il mock non mostra

1. La spunta «Tieni collegati».
2. Un segno sugli oggetti della lavagna dopo l'invio (nell'ipotesi 1 c'è «in zeno», qui non è disegnato).
3. I pareggi sulla soglia (per esempio due oggetti a pari voti al terzo posto), il limite massimo di «Quanti portarne», gli oggetti con zero voti.
4. La scelta del gruppo e dell'owner.
5. Il caso di una votazione ancora aperta (il comando è dichiarato solo per la votazione chiusa).

## 4. Ipotesi 3 - Lavagna collegata

### 4.1 Scopo

Dare a un elemento di zeno (o a una board intera) una lavagna di iris dedicata, creata al primo uso e poi riaperta dallo stesso punto, con un'etichetta in iris che riporta all'elemento.

Testata: numero «3», titolo «Lavagna collegata», etichette «da zeno a iris» e «Lavoro: medio».

Testi della colonna descrittiva:

1. «Cosa fai»: «Nel dettaglio di un elemento (o dal menu della board) scegli "Apri lavagna".»
2. «Cosa ottieni»: «La prima volta nasce una lavagna in iris con lo stesso nome e gli stessi collaboratori. Poi il pulsante la riapre. In iris un'etichetta riporta all'elemento.»
3. «Quando serve»: «Quando un'attività ha bisogno di spazio per pensare: schizzi, confronto tra alternative, schema di un processo.»
4. «Richiede»: «Il passaggio diretto tra le app e una funzione del server che allinea i collaboratori.»

### 4.2 Dove nasce il comando

1. **zeno**: nel dettaglio di un elemento, in una sezione intitolata «Lavagna», con il pulsante «Apri lavagna»; se la lavagna non esiste ancora il pulsante dice «Crea lavagna». Lo stesso comando «Apri lavagna» sta nel menu della board per collegare una lavagna alla board intera (dichiarato nel testo, non disegnato).
2. **iris**: nessun comando di creazione. Sulla lavagna collegata c'è una striscia fissa sotto la barra, con il link che riporta all'elemento in zeno.

### 4.3 Finestra di zeno (a sinistra, larga 350 px): dettaglio dell'elemento

Barra: marchio di zeno, «zeno», titolo «Trasloco». Corpo in colonna:

1. Nome dell'elemento in grassetto, 16 px: «Preventivi ditte di trasloco».
2. Riga «Stato» con l'etichetta «In corso» (ocra).
3. Riga «Owner» con il cerchio S.
4. Riga «Scadenza» con «30/12/2026».
5. Intestazione piccola in maiuscolo: «Lavagna».
6. **Riquadro della lavagna collegata**: fondo verde chiarissimo, bordo verde acqua di 1 px, angoli di 10 px. Dentro, in riga:
   1. A sinistra una miniatura (96 x 62 px, fondo bianco, bordo sottile) con tre quadratini colorati in fila (giallo, verde acqua chiaro, rosa salmone) che richiamano i post-it della lavagna.
   2. A destra, in colonna: il nome della lavagna in grassetto «Preventivi ditte di trasloco»; la riga «modificata 2 ore fa»; il pulsante principale «Apri lavagna».
7. Nota grigia sotto il riquadro: «Se la lavagna non esiste ancora, il pulsante dice "Crea lavagna" e la prepara vuota o da un template.»

### 4.4 Finestra di iris (a destra): la lavagna collegata

Barra: marchio di iris, «iris», titolo «Preventivi ditte di trasloco». Subito sotto la barra:

1. **Striscia di collegamento**, larga quanto la finestra, fondo verde chiarissimo, separatore sotto. Da sinistra: marchio di zeno; il testo «Collegata a Trasloco, elemento Preventivi ditte di trasloco», dove «Trasloco» (nome della board) è in grassetto e «Preventivi ditte di trasloco» (nome dell'elemento) è un link; allineata a destra, l'etichetta di stato dell'elemento: «In corso» (ocra).
2. **Area della lavagna** su fondo #F8FAF9 con contenuti d'esempio:
   1. Tre post-it in fila: giallo «Ditta A / 1.250,50 € / con montaggio»; verde acqua chiaro «Ditta B / 980,00 € / senza cucina»; rosa salmone «Ditta C / 1.400,00 € / tutto compreso» (ogni barra indica un a capo).
   2. Un riquadro bianco con bordo tratteggiato grigio: «Criteri di scelta» in grassetto e, a capo, «Prezzo, data disponibile, smontaggio della cucina».
3. Nota grigia in fondo: «L'etichetta in alto mostra lo stato dell'elemento e riporta a zeno con un clic.»

### 4.5 Flusso

1. In zeno si apre il dettaglio di un elemento (oppure il menu della board).
2. Prima volta: nella sezione «Lavagna» il pulsante dice «Crea lavagna». Premendolo si prepara una lavagna in iris, vuota o da un template, con lo stesso nome dell'elemento.
3. Dalla seconda volta: la sezione mostra miniatura, nome, ultima modifica e il pulsante «Apri lavagna», che riapre la stessa lavagna in iris.
4. In iris la lavagna si apre con la striscia di collegamento in alto.
5. Un clic sul nome dell'elemento nella striscia riporta a zeno, sull'elemento.

### 4.6 Dati che passano e come si vedono

1. Da zeno a iris alla creazione: nome dell'elemento (diventa il titolo della lavagna); nel mock anche l'elenco dei collaboratori (vedi sezione 10, regola 7).
2. Da zeno a iris in modo continuo: nome della board, nome dell'elemento e stato dell'elemento, mostrati nella striscia di collegamento. Lo stato è in sola lettura.
3. Da iris a zeno: esistenza della lavagna, suo nome, miniatura e momento dell'ultima modifica («modificata 2 ore fa»), mostrati nel riquadro del dettaglio.

### 4.7 Dettagli visibili

1. Il riquadro della lavagna nel dettaglio usa lo stesso verde chiarissimo e lo stesso bordo verde acqua degli altri elementi "collegati" del mock.
2. La miniatura è schematica: tre quadratini con i colori dei post-it presenti.
3. La striscia in iris porta il marchio di zeno, non quello di iris: dice a colpo d'occhio che il collegamento va verso l'altra app.

### 4.8 Cosa il mock non mostra

1. Lo stato "prima" del riquadro (senza miniatura, con «Crea lavagna») e la scelta tra lavagna vuota e template.
2. La variante sulla board intera: voce «Apri lavagna» nel menu della board e testo della striscia senza elemento.
3. Cosa succede se la lavagna viene eliminata, rinominata o spostata nel cestino, o se l'elemento viene eliminato o rinominato.
4. Cosa vede chi apre l'elemento senza avere accesso alla lavagna, e viceversa.
5. Più lavagne per lo stesso elemento (il disegno ne prevede una sola).

## 5. Ipotesi 4 - Scheda viva

### 5.1 Scopo

Mettere sulla lavagna di iris un oggetto che mostra un elemento o una board intera di zeno e che si aggiorna da solo: la lavagna resta la vista d'insieme, i numeri arrivano da zeno.

Testata: numero «4», titolo «Scheda viva», etichette «zeno dentro iris» e «Lavoro: medio».

Testi della colonna descrittiva:

1. «Cosa fai»: «In iris scegli "Inserisci da zeno" e indichi un elemento o una board intera. Oppure incolli il loro indirizzo.»
2. «Cosa ottieni»: «Un oggetto sulla lavagna che mostra stato, owner, scadenza e avanzamento, e si aggiorna da solo quando in zeno cambia qualcosa.»
3. «Quando serve»: «Riunioni di avanzamento e mappe di progetto: la lavagna resta la vista d'insieme, i numeri arrivano da zeno.»
4. «Richiede»: «Un nuovo tipo di oggetto in iris. Chi non ha accesso alla board vede la scheda chiusa.»

### 5.2 Dove nasce il comando

1. **iris**: pulsante secondario «Inserisci da zeno» nella barra in alto della lavagna, allineato a destra. Seconda via: incollare sulla lavagna l'indirizzo di un elemento o di una board di zeno.
2. **zeno**: nessun comando.

### 5.3 Finestra di iris (unica, occupa tutto lo spazio a destra della colonna descrittiva)

Barra: marchio di iris, «iris», titolo «Piano del trasloco», a destra il pulsante «Inserisci da zeno». Area della lavagna su fondo #F8FAF9 con sei oggetti su una griglia di tre colonne:

1. **Scheda viva di un elemento** (prima): fondo bianco, bordo blu notte di 1,5 px, angoli di 10 px, contenuto in colonna:
   1. Riga di provenienza, piccola e grigia (11,5 px): marchio di zeno e «zeno, Trasloco» (app e nome della board).
   2. Nome dell'elemento in grassetto, 14 px: «Cambio di residenza».
   3. Riga con: stato «In corso» (ocra), owner S, scadenza scritta in rosso mattone semigrassetto «scaduto ieri».
   4. Barra di avanzamento alta 8 px, fondo #EBEFEE, riempimento verde acqua al 50%.
   5. Testo: «1 di 2 sotto-elementi».
2. **Scheda viva di un elemento** (seconda), stessa forma: «zeno, Trasloco»; «Smontare armadio camera»; stato «In corso», due owner (S e G, due cerchi affiancati), scadenza «04/01/2027» in colore normale; barra al 33%; «1 di 3 sotto-elementi».
3. **Scheda viva di una board intera**: forma uguale ma colori invertiti, fondo blu notte e testo chiaro, senza bordo:
   1. Riga di provenienza: un quadratino chiaro e «zeno, board intera».
   2. Nome della board in grassetto: «Trasloco».
   3. Percentuale grande in ambra, a spaziatura fissa, 30 px: «42%».
   4. Barra di avanzamento su fondo blu più chiaro (#24394A), riempimento ambra al 42%.
   5. Testo: «4 di 10 completati, 1 in ritardo».
4. Post-it giallo: «Prima i documenti, poi i mobili».
5. Post-it verde acqua chiaro: «Chiedere le chiavi entro il 02/01».
6. Didascalia grigia nella griglia: «Le schede si spostano, si collegano con le linee e stanno nelle cornici come ogni altro oggetto.»

In fondo alla finestra, una fascia con separatore e il testo grigio: «Un clic sulla scheda apre l'elemento in zeno. I dati non si copiano nella lavagna: si leggono ogni volta.»

### 5.4 Flusso

1. In iris si sceglie «Inserisci da zeno» e si indica un elemento o una board intera; in alternativa si incolla il loro indirizzo sulla lavagna.
2. Sulla lavagna compare una scheda viva: forma chiara con bordo scuro per un elemento, forma scura per una board.
3. La scheda si comporta come ogni altro oggetto: si sposta, si collega con le linee, sta nelle cornici.
4. Quando in zeno cambia qualcosa, la scheda si aggiorna da sola.
5. Un clic sulla scheda apre l'elemento (o la board) in zeno.

### 5.5 Dati che passano e come si vedono

1. Per un elemento: nome della board, nome dell'elemento, stato, owner (uno o più), scadenza, avanzamento dei sotto-elementi (barra e testo «X di Y sotto-elementi»).
2. Per una board: nome, percentuale di avanzamento, conteggio «X di Y completati» e numero degli elementi «in ritardo».
3. Nessun dato viene copiato nella lavagna: la lavagna conserva solo il riferimento e legge i valori ogni volta.
4. La scadenza passata è scritta a parole e in rosso («scaduto ieri»); quella futura come data normale («04/01/2027»).

### 5.6 Dettagli visibili

1. La differenza tra scheda di elemento e scheda di board è affidata al contrasto (chiara con bordo scuro contro scura piena) e al numero grande in ambra.
2. La riga di provenienza dice sempre l'app («zeno») e poi la board oppure «board intera».
3. Le schede hanno la stessa larghezza di una colonna della griglia e altezze simili; i post-it accanto sono più bassi.

### 5.7 Cosa il mock non mostra

1. La finestra di scelta di «Inserisci da zeno» (elenco delle board, degli elementi, ricerca).
2. La «scheda chiusa» per chi non ha accesso alla board: è nominata nel testo ma non disegnata.
3. La scheda quando l'elemento o la board vengono eliminati, o quando zeno non è raggiungibile.
4. Lo stato di aggiornamento in corso e il momento dell'ultimo aggiornamento.
5. Una scheda di elemento senza sotto-elementi, senza owner o senza scadenza.
6. Come si ottiene la forma "a valori" della scheda (nel piano è un post-it normale).

## 6. Ipotesi 5 - Modelli a coppie

### 6.1 Scopo

Creare in un solo gesto una lavagna di iris e una board di zeno già collegate: la lavagna per discutere, la board per seguire le azioni.

Testata: numero «5», titolo «Modelli a coppie», etichette «iris e zeno insieme» e «Lavoro: piccolo, dopo la 3».

Testi della colonna descrittiva (qui la terza intestazione cambia):

1. «Cosa fai»: «Creando una lavagna da un template (o una board da un modello) lasci acceso "Crea anche la board gemella".»
2. «Cosa ottieni»: «Due documenti già collegati: la lavagna per discutere, la board per seguire le azioni, con gli stessi collaboratori.»
3. «Coppie previste»: «Retrospettiva con Azioni. Riunione con Riunioni e azioni. Workshop di prodotto con Progetto a fasi. Brainstorming con Segnalazioni.»
4. «Richiede»: «I modelli di zeno (versione 0.7) e il collegamento dell'ipotesi 3.»

### 6.2 Dove nasce il comando

1. **iris**: nella finestra «Nuova lavagna», quando si parte da un template che ha una board gemella: una casella con spunta, già accesa, «Crea anche la board gemella in zeno». Il pulsante di conferma cambia in «Crea lavagna e board».
2. **zeno**: il caso speculare (creare una board da un modello e avere anche la lavagna gemella) è dichiarato solo nel testo «(o una board da un modello)» e non è disegnato. Va costruito a specchio nella finestra «Nuova board».

### 6.3 Finestra di iris «Nuova lavagna» (a sinistra, larga 360 px)

Barra: marchio di iris, «iris», titolo «Nuova lavagna». Corpo in colonna:

1. **Anteprima del template**: riquadro alto 110 px, bordo sottile, fondo #F8FAF9, con tre colonne colorate affiancate e un titoletto in ciascuna: «Bene» (verde chiarissimo #E1F0ED), «Male» (rosa chiarissimo #F8E5E2), «Azioni» (crema #F7EEDC).
2. Nome del template in grassetto, 15 px: «Retrospettiva».
3. Riga «Titolo» con valore «Retrospettiva di dicembre».
4. **Casella della board gemella**: riquadro con fondo verde chiarissimo, bordo verde acqua di 1 px, angoli di 8 px. A sinistra la casella con spunta (accesa, spunta verde scuro); a destra due righe: in grassetto «Crea anche la board gemella in zeno»; sotto, in peso normale, «Modello "Azioni della retrospettiva", stessi collaboratori».
5. Pulsante principale in basso a destra: «Crea lavagna e board».

### 6.4 Risultato (a destra, due finestre una sopra l'altra, della stessa altezza)

**Finestra di iris** (sopra). Barra: «iris», titolo «Retrospettiva di dicembre». Area della lavagna su fondo #F8FAF9:

1. Tre colonne colorate come nell'anteprima, con i titoli per esteso: «Cosa è andato bene», «Cosa è andato male», «Azioni».
2. Sotto, una riga piccola (12 px): marchio di zeno, il testo «Board gemella: » e il link «Azioni della retrospettiva di dicembre».

**Finestra di zeno** (sotto). Barra: «zeno», titolo «Azioni della retrospettiva di dicembre».

1. Intestazione della tabella: «Elemento», «Stato», «Owner», «Scadenza».
2. Una sola riga, in grigio, con testo solo nella prima colonna: «Le azioni arrivano dalla lavagna». È lo stato vuoto della board gemella.
3. In fondo, una riga piccola (12 px): marchio di iris, il testo «Lavagna gemella: » e il link «Retrospettiva di dicembre».

### 6.5 Flusso

1. In iris si sceglie un template che ha una coppia prevista e si apre «Nuova lavagna».
2. Si scrive il titolo.
3. La casella «Crea anche la board gemella in zeno» è già accesa; sotto dice quale modello verrà usato.
4. Si conferma con «Crea lavagna e board».
5. Nascono la lavagna (dal template) e la board (dal modello), già collegate.
6. Ognuno dei due documenti mostra un link all'altro: «Board gemella: ...» in iris, «Lavagna gemella: ...» in zeno.

### 6.6 Dati che passano e come si vedono

1. Titolo: la lavagna prende il titolo scritto; la board prende il nome del modello seguito dalla parte finale del titolo (nel mock «Azioni della retrospettiva» + «di dicembre» = «Azioni della retrospettiva di dicembre»). La regola di composizione non è dichiarata: va decisa.
2. Legame reciproco: nome e link dell'altro documento, in entrambe le app.
3. Collaboratori: nel mock la board nasce con «stessi collaboratori» (vedi sezione 10, regola 7).
4. Coppie previste (template di iris con modello di zeno): Retrospettiva con Azioni; Riunione con Riunioni e azioni; Workshop di prodotto con Progetto a fasi; Brainstorming con Segnalazioni.
5. Il testo vuoto «Le azioni arrivano dalla lavagna» dichiara che la board gemella si riempie con l'invio dei post-it dell'ipotesi 1.

### 6.7 Dettagli visibili

1. La casella della board gemella è l'unico elemento colorato della finestra «Nuova lavagna»: è messa in evidenza.
2. Con la casella accesa il pulsante nomina entrambi i documenti («Crea lavagna e board»). Con la casella spenta il pulsante torna quello abituale della finestra (non disegnato).
3. La riga del legame porta il marchio dell'altra app: zeno nella lavagna, iris nella board.

### 6.8 Cosa il mock non mostra

1. La finestra speculare di zeno e il nome della sua casella.
2. Il pulsante e la finestra con la casella spenta, e i template senza coppia prevista.
3. Dove si trovano in modo stabile le righe «Board gemella» e «Lavagna gemella» nelle due app reali (nel disegno stanno in fondo al contenuto).
4. Cosa succede se uno dei due documenti viene eliminato o se il legame viene tolto.

## 7. Ipotesi 6 - Home incrociate (messa da parte)

1. Nella pagina iniziale di iris, sopra l'elenco «Tue», un riquadro in evidenza «Le tue attività in zeno» con il link «Tutte» e tre attività in scadenza (pallino colorato, nome, scadenza: «in ritardo», «oggi», una data).
2. Nella pagina iniziale di zeno, sopra l'elenco «Tue», un riquadro in evidenza «Lavagne recenti in iris» con due miniature e il nome delle lavagne; un clic porta nell'altra app.
3. Non è in programma: si riconsidera dopo la vista «iris + zeno». Non va realizzata.

## 8. Ipotesi 7 - Vista iris + zeno

### 8.1 Scopo

Una pagina che mostra insieme i documenti delle due app: quelli uniti da un legame compaiono raggruppati da soli, con il motivo di ogni legame; quelli senza legami restano in fondo. Non si creano contenitori.

Testata: numero «7», titolo «Vista iris + zeno», etichette «iris e zeno insieme» e «Lavoro: medio».

Testi della colonna descrittiva (la terza intestazione cambia):

1. «Cosa fai»: «Dal selettore in alto passi da iris a zeno, oppure scegli "iris + zeno". Non crei contenitori: colleghi i documenti lavorando.»
2. «Cosa ottieni»: «I documenti collegati compaiono raggruppati da soli, con il motivo di ogni legame. Quelli senza legami restano in fondo.»
3. «Regole»: «Un gruppo esiste solo finché esiste un legame. Ognuno vede i documenti a cui ha accesso: la condivisione resta per documento.»
4. «Richiede»: «I legami delle tavole da 1 a 5. Nessun nuovo livello di permessi.»

### 8.2 Dove nasce il comando

1. **iris e zeno**: nella barra in alto, il selettore tra le app. È un controllo a tre posizioni dentro un unico bordo grigio con angoli di 8 px, separate da una linea verticale:
   1. «iris», preceduta dal marchio di iris.
   2. «zeno», preceduta dal marchio di zeno.
   3. «iris + zeno», senza marchio.
2. La posizione scelta ha fondo blu notte e testo chiaro; le altre fondo bianco e testo scuro. Nel mock è scelta «iris + zeno».
3. Accanto al selettore, in grigio e peso normale, il titolo della pagina: «Documenti collegati».
4. La pagina è la stessa nelle due app.

### 8.3 Pagina «Documenti collegati»

Corpo in colonna, dall'alto:

**A. Gruppi**, su una griglia di due colonne. Ogni gruppo è una scheda con bordo sottile #DCE2E0 e angoli di 10 px, con questo contenuto in colonna:

1. **Riga del titolo**: nome del gruppo in grassetto (15 px) e, accanto, in piccolo e grigio, il conteggio dei documenti per tipo.
2. **Riga dei documenti**: una pillola rettangolare per documento (bordo grigio #7D8990, angoli di 6 px, testo 12 px semigrassetto) con il marchio dell'app e il titolo. Le pillole vanno a capo se non stanno su una riga. Per una board il titolo può essere seguito dalla percentuale di avanzamento.
3. Intestazione piccola in maiuscolo: «Legami».
4. **Elenco dei legami**: una riga per coppia di documenti collegati, con un pallino verde acqua pieno (8 px) e una frase nella forma «[documento] con [documento]: [motivo]», con i due nomi in grassetto.
5. **Avviso sugli accessi** (solo se serve): striscia con fondo crema #F7EEDC e angoli di 6 px; a sinistra il testo, a destra il link «Invita».

Primo gruppo del mock:

1. Titolo «Trasloco», conteggio «1 board, 2 lavagne».
2. Documenti: marchio di zeno «Trasloco 42%»; marchio di iris «Piano del trasloco»; marchio di iris «Preventivi delle ditte».
3. Legami:
   1. «Trasloco con Piano del trasloco: 2 schede vive».
   2. «Trasloco con Preventivi delle ditte: lavagna collegata a un elemento».
4. Avviso: «[Nome] è nella board ma non in "Preventivi delle ditte"» con il link «Invita». Nel mock al posto di [Nome] c'è il nome di battesimo di una collaboratrice d'esempio (quella con l'iniziale G).

Secondo gruppo del mock:

1. Titolo «Retrospettiva di dicembre», conteggio «2 board, 1 lavagna».
2. Documenti: marchio di iris «Retrospettiva di dicembre»; marchio di zeno «Azioni della retrospettiva»; marchio di zeno «Miglioramenti di novembre».
3. Legami:
   1. «Retrospettiva con Azioni: gemelle, 3 post-it inviati».
   2. «Retrospettiva con Miglioramenti: 3 priorità dai voti».
4. Nessun avviso.

**B. Documenti senza legami**. Intestazione piccola in maiuscolo «Senza collegamenti» e, sotto, una riga di pillole come quelle dei gruppi ma con il bordo più chiaro (#DCE2E0): marchio di zeno «Spese e budget»; marchio di iris «Nomi per la nuova app»; marchio di iris «Workshop di prodotto».

**C. Nota in fondo**, grigia: «Togliendo l'ultimo legame il documento torna tra quelli senza collegamenti. Il nome del gruppo viene dal documento più collegato e si può cambiare.»

### 8.4 Flusso

1. Dal selettore nella barra in alto si sceglie «iris + zeno» (da una qualunque delle due app).
2. Si apre «Documenti collegati»: in alto i gruppi, in basso i documenti senza legami.
3. I gruppi non si creano a mano: nascono lavorando con i comandi delle ipotesi da 1 a 5 e spariscono quando sparisce l'ultimo legame.
4. Il nome del gruppo è proposto dal documento più collegato e si può cambiare.
5. Un clic su una pillola apre il documento nella sua app (dedotto: il mock non lo dichiara).
6. Dall'avviso sugli accessi, «Invita» aggiunge la persona al documento dove manca.

### 8.5 Dati che passano e come si vedono

1. Per ogni gruppo: i documenti delle due app raggiungibili l'uno dall'altro attraverso i legami; il conteggio per tipo («1 board, 2 lavagne»); il nome.
2. Per ogni board dentro un gruppo: la percentuale di avanzamento accanto al titolo («Trasloco 42%»). Nel mock la porta solo la board che ha una scheda viva; le altre due board non hanno percentuale.
3. Per ogni coppia di documenti collegati: una frase di motivo che somma i legami tra i due. Formule usate nel mock, una per tipo:
   1. Scheda viva (ipotesi 4): «2 schede vive».
   2. Lavagna collegata (ipotesi 3): «lavagna collegata a un elemento».
   3. Modelli a coppie (ipotesi 5): «gemelle».
   4. Post-it inviati (ipotesi 1): «3 post-it inviati».
   5. Voti (ipotesi 2): «3 priorità dai voti».
   6. Più motivi sulla stessa coppia sono separati da una virgola: «gemelle, 3 post-it inviati».
4. Nelle frasi dei legami i nomi dei documenti sono abbreviati («Retrospettiva», «Azioni», «Miglioramenti») rispetto alle pillole.
5. Per gli accessi: chi è in un documento del gruppo ma non in un altro, e in quale.

### 8.6 Dettagli visibili

1. I gruppi hanno bordo pieno e contenuto ricco; i documenti senza legami sono solo pillole con bordo chiaro: la gerarchia visiva mette i gruppi in evidenza.
2. Un gruppo può contenere più documenti della stessa app (2 lavagne e 1 board; 2 board e 1 lavagna): il gruppo è la componente connessa dei legami, non una coppia.
3. L'avviso sugli accessi sta dentro il gruppo, dopo i legami, ed è l'unico elemento a fondo crema della pagina.
4. La posizione «iris + zeno» del selettore non ha marchio: è la sola voce fatta di testo.

### 8.7 Cosa il mock non mostra

1. La pagina vuota (nessun legame, nessun documento) e la pagina con molti gruppi.
2. Come si modifica il nome del gruppo.
3. L'ordine dei gruppi e dei documenti dentro un gruppo.
4. La forma completa degli avvisi sugli accessi («Serve», «Facoltativo», ruolo proposto, «Ignora», titolo «Accessi da sistemare»).
5. Cosa vede chi ha accesso a uno solo dei due documenti di un legame.
6. La pagina a larghezza di telefono (i due gruppi affiancati devono andare in colonna).
7. Come si toglie un legame da questa pagina, se si può.

## 9. Incoerenze interne al mock

Sono dati d'esempio che cambiano da una tavola all'altra. Non vanno riprodotti: servono per non farsi sviare.

1. La lavagna dell'ipotesi 1 si chiama «Retrospettiva di ottobre», la board dell'ipotesi 2 «Miglioramenti di novembre», la coppia dell'ipotesi 5 «Retrospettiva di dicembre»; nella tavola 7 stanno tutte nello stesso gruppo come se fossero legate alla stessa lavagna.
2. Nelle tavole 1 e 2 la colonna «Origine» dice «Lavagna: Retrospettiva»: il nome della lavagna è accorciato. La regola di abbreviazione non è dichiarata; conviene il titolo intero, troncato dalla larghezza della colonna.
3. La lavagna collegata dell'ipotesi 3 si chiama «Preventivi ditte di trasloco» (uguale all'elemento); nella tavola 7 è «Preventivi delle ditte».
4. La board gemella dell'ipotesi 5 si chiama «Azioni della retrospettiva di dicembre»; nella tavola 7 è «Azioni della retrospettiva» (che nella tavola 1 è il nome di una board e nella tavola 5 il nome del modello).
5. Nella scheda viva della board «Trasloco» la percentuale è «42%» e il testo dice «4 di 10 completati» (che darebbe 40%): la percentuale va presa dalla funzione di avanzamento di zeno, non ricalcolata dal conteggio.
6. Nella tavola 1 il post-it dopo l'invio mostra «Una sola cartella» invece di «Una sola cartella condivisa»: è solo un'abbreviazione del disegno.
7. Tra le coppie previste, il modello «Azioni» (o «Azioni della retrospettiva») non è tra gli otto modelli di zeno della 0.7 (Progetto a fasi, Settimana, Piano editoriale, Riunioni e azioni, Segnalazioni, Trattative, Evento, Spese e budget): va aggiunto o sostituito. Anche i nomi dei template di iris delle coppie vanno confrontati con il catalogo reale.

## 10. Differenze tra mock e piano

Vale sempre il piano. Per ogni regola e per ogni passo della sequenza: cosa dice il piano, cosa fa il mock, cosa fare.

### 10.1 Principio: nessun contenitore chiuso

1. Nella versione letta, il mock è allineato al piano: la tavola 7 si intitola «Vista iris + zeno», dice «Non crei contenitori: colleghi i documenti lavorando» e «Un gruppo esiste solo finché esiste un legame». Non ci sono spazi, progetti o cartelle da creare, né un pulsante per creare un gruppo.
2. Resta una differenza di sostanza su cosa forma un gruppo: vedi regola 6.

### 10.2 Regola 1 - Copia o legame («Tieni collegati»)

1. **Piano**: a ogni invio compare la spunta «Tieni collegati», spenta in partenza. Spenta: copia dei valori, nessun gruppo. Accesa: legame vivo.
2. **Mock**: la spunta non c'è né nel riquadro «Manda 3 post-it a zeno» (tavola 1) né nel pannello dei risultati (tavola 2). Il mock disegna una sola forma, a metà strada: i valori sono copiati ma restano un link nella colonna «Origine» e il contrassegno «in zeno» sul post-it.
3. **Da fare**: aggiungere la spunta «Tieni collegati», spenta, nei due riquadri, prima del pulsante di conferma. Va deciso, perché il mock non lo copre, se con la spunta spenta restano comunque la colonna «Origine» e il contrassegno «in zeno» come semplice traccia della provenienza. Secondo il piano la copia tiene "i due mondi distinti" e non fa nascere gruppi: una traccia, se resta, non deve contare come legame.

### 10.3 Regola 2 - Legame vivo tra post-it e attività

1. **Piano**: il testo si modifica da entrambe le app; è conservato nell'attività di zeno; il post-it lo mostra e scrive in zeno; aggiornamento dal vivo a lavagna aperta, all'apertura altrimenti; in caso di modifiche contemporanee vince l'ultima.
2. **Mock**: nessuna sincronia. Dopo l'invio gli elementi «seguono la vita normale di zeno» e il post-it resta com'era, con il solo contrassegno. Il mock dichiara «Nessuna modifica al server».
3. **Da fare**: tutto il comportamento del legame vivo va costruito dal piano; il mock non dà alcuna indicazione visiva per la modifica del testo, per l'arrivo di un aggiornamento o per il conflitto.

### 10.4 Regola 3 - Cosa mostra il post-it collegato

1. **Piano**: testo e stato in sola lettura in partenza; owner e scadenza si possono accendere.
2. **Mock**: il post-it inviato mostra solo il testo e il contrassegno «in zeno».
3. **Da fare**: disegnare il post-it collegato con lo stato (si può riusare l'etichetta di stato della striscia della tavola 3 e delle schede vive) e i due interruttori per owner e scadenza (cerchio con iniziale e data, come nelle schede vive). Il contrassegno «in zeno» può restare come segno e link del legame.

### 10.5 Regola 4 - Eliminazioni

1. **Piano**: cancellando un post-it collegato si sceglie tra «Scollega» ed «Elimina anche l'attività»; se l'attività sparisce in zeno il post-it torna normale con il segno «attività eliminata»; «Scollega» trasforma il legame in valori.
2. **Mock**: non copre nessuno di questi casi, per nessuna ipotesi.
3. **Da fare**: finestra di conferma con i due pulsanti, segno «attività eliminata», comando «Scollega». Per analogia vanno definiti i casi equivalenti di lavagna collegata, coppie e scheda viva (sezioni 4.8, 5.7 e 6.8).

### 10.6 Regola 5 - Tipi

1. **Piano**: post-it e voti hanno la spunta; lavagna collegata e modelli a coppie sono sempre un legame; la scheda viva è sempre viva e la sua forma a valori è un post-it normale.
2. **Mock**: coerente per lavagna collegata, coppie e scheda viva («I dati non si copiano nella lavagna: si leggono ogni volta»). Manca la spunta per post-it e voti. Manca il passaggio dalla scheda viva al post-it normale.
3. **Nota**: la casella «Crea anche la board gemella in zeno» della tavola 5 non è la spunta «Tieni collegati»: decide se creare la coppia, e la coppia creata è sempre un legame.

### 10.7 Regola 6 - Gruppi

1. **Piano**: un gruppo è formato da qualunque legame vivo; un legame si vede solo se si ha accesso a entrambi i documenti, quindi ognuno vede gruppi diversi.
2. **Mock**: nella tavola 7 contano come legami anche «3 post-it inviati» e «3 priorità dai voti», che nelle tavole 1 e 2 sono invii senza spunta. Inoltre la regola scritta è più larga: «Ognuno vede i documenti a cui ha accesso».
3. **Da fare**: nel gruppo entrano solo gli invii fatti con «Tieni collegati» acceso; le copie non uniscono i documenti. Le frasi di motivo vanno riformulate per i legami vivi (per esempio contando i post-it collegati, non quelli inviati). Un legame compare solo a chi può aprire entrambi i documenti: chi ne vede uno solo trova quel documento tra i «Senza collegamenti» o in un gruppo più piccolo.

### 10.8 Regola 7 - Accesso intelligente

1. **Piano**: nessun accesso si allarga da solo. Avvisi «Serve» e «Facoltativo» con chi, cosa manca, perché e ruolo proposto (quello del documento di partenza, al massimo Editor), con «Invita come ...» e «Ignora» (l'ignorato non torna). Gli avvisi compaiono nel gruppo sotto «Accessi da sistemare», nella finestra Condividi dei documenti collegati e alla creazione di un legame. Li vede solo chi ha accesso a entrambi i documenti e può invitare su quello mancante.
2. **Mock, punto in contrasto**: la tavola 3 crea la lavagna «con lo stesso nome e gli stessi collaboratori» e richiede «una funzione del server che allinea i collaboratori»; la tavola 5 crea la board gemella con «stessi collaboratori». Sono allargamenti automatici dell'accesso: il piano li vieta.
3. **Mock, punto incompleto**: la tavola 7 ha un solo avviso su una riga («[Nome] è nella board ma non in "Preventivi delle ditte"») con il link «Invita». Mancano: la distinzione «Serve» e «Facoltativo», il perché, il ruolo proposto, «Invita come ...», «Ignora», il titolo «Accessi da sistemare», la presenza in Condividi e alla creazione del legame, la condizione su chi vede l'avviso.
4. **Mock, punto non considerato**: nella tavola 1 «l'autore diventa owner». Se l'autore del post-it non è membro della board, per il piano nasce un avviso «Serve» (persona assegnata a qualcosa che non può aprire); il mock non lo prevede.
5. **Da fare**: il documento nuovo nasce con il solo creatore; gli altri collaboratori sono proposti con gli avvisi, mai aggiunti da soli. Togliere dai testi «stessi collaboratori» e non realizzare la funzione che allinea i collaboratori. La striscia crema della tavola 7 si può tenere come base grafica dell'avviso, completandola secondo il piano.

### 10.9 Regola 8 - Chiedi accesso

1. **Piano**: chi incontra un documento collegato che non può aprire vede «Non hai accesso» e «Chiedi accesso»; la richiesta arriva, solo dentro l'app, tra gli avvisi degli Admin.
2. **Mock**: l'unico accenno è nella tavola 4: «Chi non ha accesso alla board vede la scheda chiusa», senza disegno e senza comando.
3. **Da fare**: la scheda chiusa mostra «Non hai accesso» e «Chiedi accesso». Lo stesso vale per il contrassegno «in zeno», per il link della colonna «Origine», per la striscia della lavagna collegata, per il riquadro «Lavagna» del dettaglio e per le righe «Board gemella» e «Lavagna gemella».

### 10.10 K0 - Fondamenta

1. **Piano**: tabella dei legami (documento e oggetto di partenza, documento ed elemento di arrivo, tipo, chi, quando), funzioni per creare, leggere e togliere i legami, ascolto della board collegata dalla lavagna aperta.
2. **Mock**: la tavola 1 dichiara «Nessuna modifica al server»; la tavola 6 dice che il server ha già quello che serve; la tavola 3 chiede al server solo l'allineamento dei collaboratori (che il piano esclude).
3. **Da fare**: seguire il piano. Le frasi di motivo e i conteggi della tavola 7 si ricavano dalla tabella dei legami (tipo e numero per coppia di documenti).

### 10.11 K1 - Da post-it ad attività (mock 1)

1. Etichetta del comando: coincide («Manda a zeno», dalla selezione).
2. Manca «Tieni collegati» (regola 1) e manca il post-it collegato secondo le regole da 2 a 4.
3. Il mock aggiunge cose che il piano non nomina e non vieta: la scelta di «Board», «Gruppo» e «Owner», la colonna «Origine», il valore «creato in zeno», il contrassegno «in zeno». Si possono tenere, nel rispetto delle regole 1 e 7.

### 10.12 K2 - Dai voti alle priorità (mock 2)

1. Coincide: si parte dalla classifica e nasce la colonna «Voti».
2. Manca «la stessa spunta». Con la spunta accesa valgono le regole da 2 a 4 anche per gli oggetti votati; il mock non disegna alcun segno su di essi.
3. Il mock aggiunge «Quanti portarne», il gruppo «Priorità votate» e la colonna «Origine».

### 10.13 K3 - Lavagna collegata (mock 3)

1. Coincide: «Apri lavagna» su elemento o board; in più il mock precisa «Crea lavagna» al primo uso e la striscia in iris.
2. In contrasto: «stessi collaboratori» e la funzione che li allinea (regola 7).
3. Per il piano l'owner di un'attività con lavagna collegata che non la vede genera un avviso «Serve»: nel mock non c'è.

### 10.14 K4 - Modelli a coppie (mock 5)

1. Coincide: template e modello gemelli creati insieme. Lessico rispettato: «template» in iris, «modello» in zeno.
2. In contrasto: «stessi collaboratori» (regola 7).
3. Non coperto: la finestra speculare di zeno; il modello «Azioni» fuori dal catalogo della 0.7 (sezione 9, punto 7).
4. La numerazione è scambiata rispetto alla sequenza: il mock 5 è il passo K4, il mock 4 è il passo K5.

### 10.15 K5 - Scheda viva (mock 4)

1. Coincide: oggetto di iris che mostra un elemento o una board, sempre vivo.
2. Non coperto: la scheda chiusa con «Non hai accesso» e «Chiedi accesso» (regola 8); la forma a valori come post-it normale (regola 5).
3. L'ascolto dal vivo previsto in K0 serve anche alle schede: il mock dice solo che la scheda «si aggiorna da solo».

### 10.16 K6 - Vista iris + zeno (mock 7)

1. Coincide: terza posizione del selettore, gruppi con il motivo di ogni legame, documenti senza legami in fondo, nome del gruppo dal documento più collegato e modificabile.
2. Da correggere: quali invii formano un gruppo e chi vede un legame (regola 6).
3. Da precisare: per il piano la pagina è del nucleo ed è uguale nelle due app; il mock la disegna una volta sola e non dice a quale app appartiene. Il titolo «Documenti collegati» accanto al selettore è del mock; il piano chiama la pagina «Vista iris + zeno».
4. Il selettore della 0.7 ha due posizioni («iris | zeno») e usa un lasciapassare monouso per cambiare app; la terza posizione non cambia app e non ne ha bisogno. Il mock non tratta questo punto.

### 10.17 K7 - Accesso intelligente

1. Il mock lo copre solo con la striscia crema della tavola 7 e con la frase sulla scheda chiusa della tavola 4. Tutto il resto (due tipi di avviso, ruolo proposto, «Invita come ...», «Ignora», «Accessi da sistemare», Condividi, creazione del legame, «Chiedi accesso» e arrivo tra gli avvisi degli Admin) si costruisce dal piano.

### 10.18 Messa da parte - Home incrociate (mock 6)

1. Mock e piano coincidono: la tavola è intitolata «6 - Home incrociate (messa da parte)». Non si realizza.

### 10.19 Riepilogo delle cinque differenze maggiori

1. Manca la spunta «Tieni collegati» negli invii di post-it e voti: il mock conosce una sola forma, il piano due (copia e legame vivo).
2. Manca tutto il legame vivo del post-it: testo modificabile dalle due app, stato sul post-it, owner e scadenza accendibili, eliminazioni con «Scollega» ed «Elimina anche l'attività».
3. Il mock allarga gli accessi da solo («stessi collaboratori» per lavagna collegata e coppie, con una funzione del server dedicata); il piano lo vieta e mette al suo posto gli avvisi.
4. L'accesso intelligente è ridotto a una riga con «Invita»; mancano «Serve», «Facoltativo», ruolo proposto, «Ignora», «Accessi da sistemare» e «Chiedi accesso».
5. Nei gruppi della vista «iris + zeno» il mock conta come legami anche i semplici invii e mostra i documenti a chiunque vi abbia accesso; per il piano contano solo i legami vivi e un legame si vede solo con l'accesso a entrambi i documenti. In più il mock dichiara «Nessuna modifica al server», mentre il piano parte dalla tabella dei legami (K0).
