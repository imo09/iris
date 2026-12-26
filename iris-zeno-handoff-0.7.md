# iris + zeno - handoff 0.7 (26/12/2026)

Piano di riferimento: `iris-zeno-piano-0.7.md`. Rami di lavoro: `claude/stoic-galileo-7bjpi0` in iris e in zeno. Il nucleo si modifica in iris e si copia in zeno (`diff -rq nucleo ../zeno/nucleo` vuoto).

## Fatto

1. **Blocco Z - zeno, punti di partenza**: otto modelli più "Trasloco" in `js/modelli.js` (`N.Z.modelli`), scelta del punto di partenza in `js/partenze.js`, benvenuto al primo ingresso.
2. **Blocco I - iris, punti di partenza**: benvenuto e "Apri un esempio completo" (Vetrina di iris), "Vai da" sul cursore di un collaboratore, penna non allineata alla griglia.
3. **Blocco S - server** (`server/`): password (impronta con sale per persona), sessioni brevi o persistenti, dispositivi collegati, lasciapassare monouso tra le app, ruoli `lettore`, `editor`, `admin` e titolare, lettura con il link (ospite), inviti via email, link con ruolo, master da variabile `MASTER`, registro delle azioni di gestione, pulizia oraria, quote separate per le email.
4. **Blocco N - nucleo**: accesso con password o codice, "Resta collegato", "Imposta una password" come passo dell'accesso con "Più tardi", profilo con password e dispositivi, Condividi con ruoli, inviti e link, modalità ospite, "Gestione piattaforma" con "Registro del master", selettore tra le app con lasciapassare, `N.Shell.permessi(doc)`.
5. **Blocco A - app**: iris e zeno leggono i permessi dal nucleo; matrice dei comandi per Admin, Editor, Lettore e ospite; l'ospite non lascia copie del documento sul dispositivo; in zeno rilettura dopo la riconnessione.
6. **Blocco C - chiusura**: versione `0.7`, `sw.js`, README, `privacy.html` uguale nelle due app (ruoli, email, lettura con il link, password, dispositivi, registro, master, tempi di conservazione).

## Interfacce per chi prosegue

1. **Permessi**: `N.Shell.permessi(doc?)` restituisce `{ ruolo, ospite, titolare, admin, legge, modifica, commenta, esporta, invita }`; `N.Shell.ospite` dice se si legge con il link.
2. **Gestione piattaforma**: `N.Shell.schedeGestione.push({ id, nome, disegna })` aggiunge una scheda (la pagina dei consumi della 0.9 entra da qui).
3. **Selettore tra le app**: `N.CONFIG.selettore` ha già la terza posizione `insieme`, spenta (serve a K6 della 0.8).
4. **Condivisione**: `N.D.condivisione.*` (membri, inviti, link, `revocaLink(id, doc)`, registro), `N.D.master.registro(doc|null)`.
5. **Server**: `POST /rpc { f, a, app, tab }`, WebSocket `/ws/<doc>`; l'ospite si presenta con `Authorization: Lettura <codice>`. Chiusura 4408 quando la sessione finisce, errore `riprova` quando una scrittura va ripetuta.
6. **Commenti**: modifica solo l'autore; elimina e ripristina l'autore o un Admin; "Risolto" Editor e Admin, il Lettore solo sui propri.

## Prove

Corsa completa sul ramo unito, 26/12/2026.

1. **Server** (`cd server && npm run prova`): `server.mjs` 431 su 431 con il master di prova (393 su 393 con `MASTER` vuota), `revisione.mjs` 158 su 158, `migrazione.mjs` 25 su 25.
2. **iris**: `fumo` 71 su 71, `controlli` a posto, `guscio` 74 su 74, `contrasti` a posto, `nuvola` 57 su 57, `carico 1000` senza errori (apertura 0,29 s, fotogrammi p95 17 ms).
3. **zeno**: `fumo` 60 su 60, `guscio` 74 su 74, `contrasti` a posto, `nuvola` 28 su 28. Le prove di zeno vogliono i file serviti sulla porta 8124 (`python3 -m http.server 8124`).
4. **Attenzione**: prima di ricreare il database locale (`.wrangler/state`) va fermato ogni `wrangler dev` rimasto acceso, altrimenti il server risponde 500.

## Revisione

1. **Server**: revisione indipendente con 13 non conformità (nessuna critica, 1 alta, 4 medie, 8 basse), tutte corrette e coperte da `server/prove/revisione.mjs`.
2. **Migrazione**: di sole aggiunte, in tre gruppi con controllo dopo ognuno; `server/prove/migrazione.mjs` la interrompe in 28 punti e verifica che il Worker della 0.6 continui a funzionare e che la ripresa arrivi alla struttura di `schema.sql`.
3. **App e nucleo**: revisione indipendente del lato browser con 17 non conformità (nessuna critica o alta, 5 medie, 12 basse), corrette con le loro prove. Le medie: il lasciapassare chiede conferma quando non arriva dall'altra app e mostra "Collegato come"; a sessione breve finita le copie sul dispositivo si cancellano all'avvio; la pulizia non dipende più da `indexedDB.databases`; dopo `#/link/` si passa al documento senza ricaricare; i codici escono dall'indirizzo appena letti (l'ospite usa `#/ospite` con il codice nella sola scheda). Lasciato com'è: `connect-src` ammette `localhost`, perché sviluppo e prove usano la pagina così com'è.
4. **Interfacce nate dalla revisione**: `cfg.pulisci` (pulizia dell'app a "Esci"), `N.Nuvola.tieni(nome)`, `D.dimentica(doc)`, `U.csvSicuro`.

## Differenze dal piano

1. **"Imposta una password"**: è un passo dell'accesso, non un riquadro in home.
2. **Ospite**: `documenti.apri(null)` risponde con il documento del codice di lettura (dal link non si conosce l'identificativo).
3. **Tabella dei codici**: non conserva più l'indirizzo in chiaro, solo la sua impronta.
4. **Pillola "Stai seguendo"** su telefono: sotto le azioni per tutti i ruoli.
5. **`privacy.html`** è tra i file tenuti senza rete.

## Pubblicazione

1. **Migrazione**: applicata al database di produzione il 26/12/2026 alle 21:03 UTC, nei tre gruppi di `server/migrazioni/0.7.sql`, con i controlli attesi (12, 12 colonne, `0, 0, 3`). Il gruppo 3 è stato ripetuto dopo la pubblicazione del Worker.
2. **Worker `nucleo`**: versione 0.7 pubblicata il 26/12/2026 alle 21:52 UTC, con i freni nuovi (`FRENO_ENTRA`, `FRENO_PASSA`), la sveglia oraria e `MASTER` vuota. Il segreto `BREVO_API_KEY` è rimasto al suo posto.
3. **App**: unione dei rami di lavoro in `main` nei due repository, subito dopo il Worker.
4. **Dopo ogni pubblicazione** va alzata `build` in `versione.js`: è ciò che porta i file nuovi a chi ha l'app aperta.

## Non verificabile in locale

1. Sveglia oraria del Worker, limite di 50 richieste interne per chiamata, transazioni dell'API di D1: poggiano sulla documentazione di Cloudflare.
2. Invio vero delle email d'invito e di avviso con Brevo.

## Da fare

1. **`MASTER`**: decidere l'indirizzo o gli indirizzi; finché la variabile è vuota nessuno vede "Gestione piattaforma".
2. **Prova su dispositivi veri**: accesso con password, "Resta collegato", passaggio tra le app, invito via email letto su Gmail, Outlook e iCloud.
3. **Scelte di prodotto da confermare**: l'indirizzo di un invito ritirato resta nel registro del documento finché il documento esiste; il nome di chi elimina il conto resta nei registri altrui; "Esci" lascia sul dispositivo le preferenze e l'ultimo indirizzo usato. Sono dichiarate nell'informativa.
4. **0.8 - Collegamenti iris-zeno** (K0-K7) e **0.9 - Intelligenza artificiale** (IA0-IA4): vedi il piano. Per la 0.9 servono la chiave delle API di Claude come segreto `ANTHROPIC_API_KEY` del Worker e la verifica del credito nella Console.
