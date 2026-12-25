# iris

Lavagna collaborativa di nautargo, PWA statica pubblicata con GitHub Pages su `iris.nautargo.com`. Nessun passaggio di build: i file del repository sono quelli serviti.

- `iris-piano-0.5.md`: piano consolidato della versione 0.5.
- `iris-zeno-handoff-0.5.md`: stato, misure, modifiche al nucleo e cose da fare.
- Prove: `node prove/fumo.js`, `node prove/controlli.js`, `node prove/carico.js 1000` (dalla radice, serve Playwright).
- `server/`: server comune di iris e zeno su Cloudflare (accesso con codice via email, documenti, tempo reale); vedi `server/README.md`.
- Prove con il server: `node prove/nuvola.js` (serve il server locale avviato).
- Prove della dotazione comune (linee guida fabbrica): `node prove/contrasti.js` (contrasti dei due temi) e `node prove/guscio.js` (avvio, versione, ingranaggio, larghezze, salvataggio, versione nuova). La versione si scrive solo in `versione.js`.
