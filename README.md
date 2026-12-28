# iris

Lavagna collaborativa di nautargo, PWA statica pubblicata con GitHub Pages su `iris.nautargo.com`. Nessun passaggio di build: i file del repository sono quelli serviti.

- `iris-piano-0.5.md`: piano consolidato della versione 0.5. `iris-zeno-handoff-0.5.md`: stato, misure, modifiche al nucleo e cose da fare fino alla 0.5. `iris-zeno-piano-0.7.md`: piano della 0.7 e delle versioni seguenti. `iris-zeno-handoff-0.8.md` e `iris-zeno-handoff-0.9.md`: stato della 0.8 e della 0.9.
- `nucleo/`: guscio comune a zeno, identico nei due repository (accesso, impostazioni, condivisione, aiuto, stile, strato dati): si modifica qui e si copia in zeno.
- `server/`: server comune di iris e zeno su Cloudflare (accesso con password o con codice via email, documenti, ruoli, inviti, lettura con il link, tempo reale); vedi `server/README.md`.
- `versione.js`: l'unico punto in cui si scrivono nome, versione e `build`. `sw.js`: elenco dei file tenuti per l'uso senza rete, informativa compresa.
- `privacy.html`: informativa sulla privacy, uguale nelle due app.
- Sicurezza della pagina: `index.html` e `privacy.html` dichiarano la regola di sicurezza dei contenuti in un `meta`. Il divieto di mostrare l'app nella cornice di un altro sito (`frame-ancestors`) vale solo come intestazione del server, e GitHub Pages non permette di aggiungerne: per questo `nucleo/avvio.js` controlla `window.top` e dentro una cornice l'app non parte. `connect-src` ammette anche il server locale sulla porta 8787: serve allo sviluppo in locale e alle prove, che usano la pagina così com'è.

## Novità della 0.9

1. **Assistente**: dal pulsante "Assistente" si chiede a parole una proposta o un riassunto a Claude, un servizio di Anthropic. La risposta è una bozza con anteprima: cambia la lavagna solo chi preme "Applica", e si torna indietro con un solo Annulla.
2. **Proposte**: flussi, mappe, colonne e griglie disposti dall'app; testi corretti, oggetti raggruppati per tema, collegati o rimessi in ordine, su tutta la lavagna o sulla selezione.
3. **Azioni**: le cose da fare scritte sulla lavagna diventano attività in zeno. Con "Tieni collegati" nasce il riquadro "Azioni" con un post-it per attività.
4. **Voce**: la richiesta si può dettare e correggere prima di mandarla.
5. **Consumi**: tetti di spesa per persona e per tutti, modello iniziale, interruttore e consumi in "Gestione piattaforma".
6. **Chi può usarlo**: il master sempre; ogni altra persona solo dopo che il master l'ha abilitata, dalla stessa pagina.

Il pannello è `nucleo/assistente.js`, uguale nelle due app; `js/assistente.js` legge la lavagna, controlla la proposta e calcola le posizioni. Sono file su richiesta: arrivano alla prima apertura. L'assistente c'è solo con il server, se il master lo tiene acceso e se il server ha la chiave delle API. Lo vede e lo usa il master, e chi il master ha abilitato da "Gestione piattaforma", scheda "Assistente": per tutti gli altri il pulsante non c'è e il server rifiuta ogni richiesta.

## Novità della 0.8

1. **Manda a zeno**: post-it e risultati di una votazione diventano attività di una board, con owner e origine. "Tieni collegati", spento in partenza, tiene uguali il testo e il nome e mostra lo stato sul post-it.
2. **Scheda viva**: un elemento o una board di zeno sulla lavagna, sempre aggiornati e mai copiati.
3. **Lavagna collegata e documenti gemelli**: un elemento di zeno può avere la sua lavagna; quattro template e quattro modelli nascono in coppia.
4. **iris + zeno**: la terza posizione del selettore mostra i documenti collegati, a gruppi, con il motivo di ogni legame.
5. **Accessi da sistemare**: chi manca in un documento collegato si vede in "Condividi"; chi incontra un documento chiuso può chiedere l'accesso. Nessun accesso si allarga da solo.

I collegamenti sono in `js/zeno.js` (motore, invio, scheda viva), `nucleo/insieme.js` (pagina, avvisi, richieste) e `nucleo/modelli.js` (catalogo dei modelli di zeno, che iris carica solo quando crea una board).

## Novità della 0.7

1. **Accesso**: password accanto al codice via email, "Resta collegato", dispositivi collegati nel Profilo, passaggio tra iris e zeno dal selettore nella barra.
2. **Ruoli**: Admin, Editor e Lettore; uno degli Admin è il titolare, che può cedere la lavagna. "Condividi" invita per email e mostra inviti in attesa, link e attività di gestione.
3. **Lettura con il link**: chi apre il link di un invito o un link di lettura vede la lavagna senza conto, con nomi e immagini dei collaboratori e mai le email; scarica gli allegati; non commenta, non vota, non esporta, non vede le versioni, e sul suo dispositivo non resta nulla. Un Admin la spegne da "Condividi".
4. **Gestione piattaforma**, per il master indicato nella configurazione del server: documenti con i soli dati di gestione, persone e ruoli, "Registro del master".
5. **Lavagna**: benvenuto a pagina iniziale vuota ed esempio completo su richiesta; ritocchi a cursori, "Segui", "Vai da" e "Porta tutti qui".
6. **Commenti**: il testo lo cambia solo l'autore; "Risolvi" e "Riapri" sono dell'autore, degli Editor e degli Admin; elimina l'autore o un Admin.

## Prove

Dalla radice, con Playwright installato. Le prove del browser servono i file da sole (`prove/aiuto.js`), senza un server web.

- `node prove/fumo.js`: la lavagna in modalità prova, con la matrice dei comandi per Admin, Editor, Lettore e ospite.
- `node prove/controlli.js`: controlli sui file (elenco di `sw.js`, versione scritta solo in `versione.js`, testi, guida, peso).
- `node prove/carico.js 1000`: una lavagna con 1000 oggetti.
- `node prove/guscio.js` e `node prove/contrasti.js`: dotazione comune (avvio, accesso, profilo, condivisione, ruoli, lettura con il link, gestione della piattaforma, larghezze, salvataggio, versione nuova; contrasti dei due temi). Sono le stesse di zeno.
- `node prove/nuvola.js`: con il server locale acceso (`cd server && npx wrangler dev`, vedi `server/README.md`); con un'altra porta `API=http://localhost:8788 node prove/nuvola.js`. Per le prove del passaggio tra le app serve una copia di zeno: `ZENO_DIR=<cartella di zeno>` (se manca vale `../zeno`).
- `node prove/legami.js`: le due app insieme, con il server locale acceso e le sue origini 8123 e 8124 (`SENZA_SERVER=1` per il solo adattatore locale; `FOTO=<cartella>` salva le schermate delle prove fallite). Serve una copia di zeno in `../zeno` o in `ZENO_DIR`.
- `node prove/assistente.js`: l'assistente nelle due app, con il server locale e il servizio finto accesi (`server/prove/finto-claude.mjs`: nessuna chiamata a pagamento). `PARTE=A` prova da sole le disposizioni, senza server; `API`, `FINTO`, `ZENO_DIR`, `SOLO`, `FOTO` come sopra.
- Prove del server: `cd server && npm run prova`.
