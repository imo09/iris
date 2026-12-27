-- nucleo - migrazione del database dalla 0.9 alla 0.9 con l'abilitazione all'assistente (0.9.1).
-- Aggiunge soltanto: una tabella nuova. Non tocca nessuna tabella che c'è già, quindi il Worker di prima continua a funzionare prima, durante
-- e dopo. Va applicata prima di pubblicare il Worker che la usa. Un database nuovo non ne ha bisogno: schema.sql crea già tutto, con lo
-- stesso risultato. Ripetibile quante volte si vuole: crea solo ciò che manca.
--   in locale:   npx wrangler d1 execute nucleo --local --file migrazioni/0.9.1.sql

-- GRUPPO 1 - tabella nuova. Ripetibile: crea solo ciò che manca.
-- controllo: SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN ('abilitati');
-- atteso: n = 1

-- chi può usare l'assistente perché un master lo ha abilitato: chi (il master) e quando. I master non hanno una riga: lo possono usare sempre.
-- Senza questa riga il server rifiuta ogni richiesta della persona
CREATE TABLE IF NOT EXISTS abilitati (
  utente TEXT PRIMARY KEY,
  chi TEXT NOT NULL,
  il TEXT NOT NULL
);
