# iris + zeno - handoff 0.8 (26/12/2026)

Piano di riferimento: `iris-zeno-piano-0.7.md`, sezione "Collegamenti iris-zeno (0.8)", e `iris-zeno-mock-0.8.md`. Rami di lavoro: `claude/ecstatic-galileo-0lwxnb` in iris e in zeno. Il nucleo si modifica in iris e si copia in zeno (`diff -rq nucleo ../zeno/nucleo` vuoto).

## Fatto

1. **K0 - Fondamenta**: tabelle `legami`, `richieste`, `avvisi_ignorati`, `nomi_gruppi`, `avvii`; funzioni `legami.*`, `accessi.*`, `zeno.schede` nel server e nell'adattatore locale, con le stesse regole.
2. **K1 - Post-it verso zeno**: "Manda a zeno" copia, oppure tiene collegati testo e stato. Il segno sul post-it porta all'attività.
3. **K2 - Voti**: i primi di una votazione diventano il gruppo "Priorità votate", con i voti.
4. **K3 - Lavagna di un elemento**: nasce dal dettaglio in zeno, con template a scelta, e porta una striscia che riporta all'elemento.
5. **K4 - Modelli a coppie**: lavagna e board nascono insieme e si nominano a vicenda.
6. **K5 - Scheda viva**: un elemento o una board intera di zeno sulla lavagna, letti ogni volta e mai copiati.
7. **K6 - iris + zeno**: terza posizione del selettore, documenti collegati a gruppi con il motivo di ogni legame.
8. **K7 - Accessi da sistemare**: avvisi "serve" e "facoltativo", "Invita come", richieste di accesso agli Admin.

## Interfacce per chi prosegue

1. **Legami**: `N.D.legami.{ documento, tutti, crea, togli, nome }`; un legame ha `tipo` (`postit`, `scheda`, `lavagna`, `coppia`), `lavagna`, `board`, `oggetto`, `elemento`, `sospeso`. `N.Insieme.lega(...)` crea il legame di un documento appena nato e, se non riesce, elimina quel documento.
2. **Oggetti di iris**: `o.zeno = { board, elemento, legame?, via?, owner?, scade? }`. Senza `legame` è una copia; `via` dice che l'attività o la board non c'è più.
3. **Invio**: `N.I.zeno.invia({ m, docId, titolo, x })` crea board, gruppo, attività e legami in quest'ordine.
4. **Testo**: `N.I.zeno.nomeDa(testo)` è l'unico modo di confrontare il testo di un post-it e il nome di un'attività (una riga, 200 caratteri). Il testo più lungo resta intero sul post-it e va nella descrizione, se è libera.
5. **Avvisi in tempo reale**: `{ t: 'dati', cosa: 'legami' }` e `'richieste'`, mai agli ospiti.

## Prove

1. **Server** (`cd server && npm run prova`, con `wrangler dev` acceso): `server.mjs` 431 su 431, `legami.mjs` 55 su 55, `migrazione.mjs` 29 su 29, `revisione.mjs` 158 su 158.
2. **iris**: `fumo` 71 su 71, `legami` 15 su 15 (iris e zeno insieme, con il server), `nuvola` 57 su 57, `guscio` 74 su 74, `controlli` e `contrasti` a posto.
3. **zeno**: `fumo` 60 su 60, `nuvola` 28 su 28, `guscio` 74 su 74, `contrasti` a posto.

## Revisione

Revisione indipendente con 13 difetti, tutti corretti. I principali, con la prova che li copre:

1. **Testo lungo**: oltre 200 caratteri il post-it collegato veniva accorciato.
2. **Annulla dopo il collegamento**: toglieva il post-it e lasciava l'attività. Un collegamento ora esce dalla storia di Annulla.
3. **Cestino**: una lavagna nel cestino occupava il posto di quella nuova; un post-it riscritto mentre la board era nel cestino perdeva il testo al ripristino.
4. **Board eliminata per sempre**: i post-it restavano bloccati. Ora tornano normali.
5. **Senza rete**: ciò che si scrive in un post-it collegato si può riprovare.
6. **Ruoli**: per legare una lavagna a una board serve essere Editor in tutte e due.

## Pubblicazione

Non ancora fatta. Ordine: migrazione `server/migrazioni/0.8.sql` (di sole aggiunte, con controllo finale), Worker, unione dei rami in `main`. A ogni pubblicazione va alzata `build` in `versione.js`.

## Non verificato

1. Migrazione sui dati veri di produzione: provata su un database locale con la struttura della 0.7.
2. Avvisi di accesso con oltre 25 board collegate alla stessa lavagna.
3. Dispositivi veri: telefono e tablet sono provati solo come larghezza di schermo.
