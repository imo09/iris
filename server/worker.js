/* nucleo - server comune di iris e zeno su Cloudflare.
   Un Worker (accesso con password o con codice via email, documenti, ruoli e condivisione, inviti, lettura con il link,
   gestione della piattaforma), un database D1 (conti e documenti)
   e un Durable Object per documento (contenuto, file e tempo reale).
   Le funzioni hanno gli stessi nomi dell'adattatore locale nucleo/dati.js, e le stesse regole dei ruoli. */
import { DurableObject } from 'cloudflare:workers';
import { MODELLI, COMPITI, esegui } from './assistente.js';

const CFG = {
  cifre: 6, durataMin: 10, attesaSec: 60, tentativi: 5, codiciOra: 6, sessioneGiorni: 60,
  fileMax: 5 * 1024 * 1024, fileDocMax: 100 * 1024 * 1024, corpoMax: 8 * 1024 * 1024, rigaMax: 1000000,
  docMax: 1000, contattiMax: 500, opsMax: 5000, fileUtenteMax: 1024 * 1024 * 1024,
  visteMax: 100, invitiMax: 50, commentiMax: 3000, righeMax: 60000, storicoValore: 2000, yupMax: 20000, upMax: 16 * 1024 * 1024, awMax: 65536,
  /* tempo reale: ogni quanto l'oggetto del documento ricontrolla chi è collegato (sessione, ruolo, link di lettura, cestino); quante volte in 10 secondi
     una connessione può farsi mandare lo stato intero della lavagna (ospite e collaboratore); in quanti rami si divide il giro tra i documenti */
  verificaMs: 300000, salutiMs: 10000, salutiOspite: 3, salutiMembro: 8, rami: 5,
  /* password: giri dell'impronta sul server, errori prima del blocco e sua durata, minuti in cui una sessione nata da un codice può impostarla
     senza quella attuale, avvisi per email al giorno. La fatica contro chi indovina la fanno i 600.000 giri nel browser: qui i giri sono pochi
     perché l'accesso resti nei 10 millisecondi di calcolo del piano gratuito di Cloudflare (10.000 giri ne chiedono circa 2; il massimo dei Worker è 100.000) */
  giri: 10000, errori: 5, bloccoMin: 15, recenteMin: 10, avvisiGiorno: 3,
  /* prove di password contemporanee oltre il limite: quante volte aspettano il loro turno prima di rinunciare */
  turni: 6,
  /* sessioni: durata di quella breve, ogni quanto si annota l'ultimo uso, quante per persona; durata del lasciapassare tra le app */
  breveOre: 12, vistoMs: 300000, sessioniMax: 50, passaSec: 30,
  /* inviti via email: quanti al giorno per persona, ore prima di un nuovo invio alla stessa coppia documento e indirizzo; ospiti collegati per documento;
     righe di registro per documento e righe lette; documenti per pagina della gestione */
  invitiGiorno: 20, rinvioOre: 24, ospitiMax: 50, registroMax: 500, registroLetto: 200, gestionePagina: 50, abilitatiPagina: 8,
  /* pulizia: righe cancellate al più da ogni istruzione a ogni passaggio; giorni in cui resta il registro di un documento eliminato per sempre dal master */
  puliziaMax: 5000, tracciaGiorni: 365,
  /* collegamenti tra iris e zeno: legami per documento e per chiamata, board interrogate da una sola chiamata (il piano gratuito concede 50 richieste
     interne), documenti avvisati quando un legame cambia, avvisi di accesso restituiti, richieste di accesso al giorno per persona, ore prima di
     poter chiedere di nuovo dopo un rifiuto, giorni in cui resta un tentativo o un rifiuto */
  legamiMax: 1000, legamiChiamata: 200, legamiBoard: 25, legamiAvvisa: 15, avvisiMax: 200, richiesteGiorno: 30, richiediOre: 24, richiesteGiorni: 90,
  /* assistente: caratteri della richiesta e del contenuto mandato, durata massima di una risposta, ogni quanto un segno di vita a chi aspetta,
     giorni in cui restano i contatori dei consumi */
  richiestaMax: 4000, contenutoMax: 150000, assistenteMs: 240000, battitoMs: 10000, usoGiorni: 400
};
/* assistente: valori di partenza, che il master può cambiare. Tetti in USD: al giorno e al mese per persona, al mese in tutto */
const ASSISTENTE = { attivo: true, modello: 'claude-opus-5-6', giorno: 1, mese: 10, totale: 80 };
const SOGLIE = [50, 80, 100];
/* tetti giornalieri delle email (il piano gratuito di Brevo ne concede 300 al giorno). email: tutte; nuove: codici verso indirizzi senza conto;
   note: codici verso indirizzi con un conto (senza tetto proprio); rete: codici chiesti da una stessa rete; inviti e avvisi (di cambio password):
   quote proprie dentro il totale, che non possono superare.
   Ai codici di accesso restano quindi sempre almeno 280 - 100 - 40 = 140 invii al giorno */
const TETTI = { email: 280, nuove: 150, note: Infinity, rete: 30, inviti: 100, avvisi: 40 };
const APP = { iris: { nome: 'iris', url: 'https://iris.nautargo.com' }, zeno: { nome: 'zeno', url: 'https://zeno.nautargo.com' } };
/* ruoli sul documento, in ordine crescente. Il titolare è un Admin con un contrassegno: è la colonna documenti.proprietario e non ha
   una riga tra i membri. I link con ruolo portano solo a Lettore o Editor */
const RUOLI = ['lettore', 'editor', 'admin'];
const RUOLI_LINK = ['lettore', 'editor'];
const NOME_RUOLO = { lettore: 'Lettore', editor: 'Editor', admin: 'Admin' };
const livello = (r) => RUOLI.indexOf(r);
const grado = (col) => 'CASE ' + col + ' WHEN \'admin\' THEN 2 WHEN \'editor\' THEN 1 ELSE 0 END';
const EMAIL_OK = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const CHIAVE_OK = /^[0-9a-f]{64}$/;
const STATO = { accesso: 401, credenziali: 401, permesso: 403, origine: 403, assente: 404, attesa: 429, peso: 413, config: 503, riprova: 503, cestino: 409, esiste: 409, spenta: 409, tetto: 429, occupato: 409, consenso: 403, conferma: 400 };

class Err extends Error { constructor(codice, msg, extra) { super(msg); this.codice = codice; Object.assign(this, extra || {}); } }

const ora = () => new Date().toISOString();
const uid = () => crypto.randomUUID();
const pausa = (ms) => new Promise((si) => setTimeout(si, ms));
/* ciò che arriva dal client può avere qualunque forma. Dove serve un testo vale un testo, oppure un numero scritto in cifre; dove serve un numero
   vale un numero finito, anche scritto come testo. Tutto il resto (oggetti, elenchi, vero e falso, niente) conta come vuoto: nessun valore viene mai
   convertito alla cieca, perché un oggetto può non avere un modo di diventare testo */
const stringa = (v) => typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
const numero = (v) => typeof v === 'number' ? (Number.isFinite(v) ? v : 0) : typeof v === 'string' && v.trim() !== '' && Number.isFinite(+v) ? +v : 0;
const testo = (v, max) => stringa(v).trim().slice(0, max);
/* identificativi che arrivano dal client: solo lettere, cifre, trattino e trattino basso, mai nomi speciali degli oggetti */
const chiave = (s) => typeof s === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(s) && s !== '__proto__' && s !== 'constructor' && s !== 'prototype';
const ha = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
/* i campi che finiscono in classi e stili delle pagine hanno una forma obbligata */
const formaOk = (d, colonna) => (d.tipo === undefined || d.tipo === null || (typeof d.tipo === 'string' && (colonna ? /^[a-z0-9_-]{1,30}$/ : /^[A-Za-z0-9_.+\/ -]{0,100}$/).test(d.tipo))) && (d.colore === undefined || d.colore === null || (typeof d.colore === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(d.colore))) &&
  (d.opzioni === undefined || (Array.isArray(d.opzioni) && d.opzioni.length <= 200 && d.opzioni.every((o) => o && typeof o === 'object' && chiave(stringa(o.id)) && formaOk({ colore: o.colore }))));
const ipChiave = (ip) => ip.indexOf(':') >= 0 ? ip.split(':').slice(0, 4).join(':') : ip; /* per IPv6 conta il blocco /64 */
const ALFA = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
function casuale(n, alfabeto) {
  alfabeto = alfabeto || ALFA; const out = [], max = 256 - (256 % alfabeto.length);
  while (out.length < n) { for (const x of crypto.getRandomValues(new Uint8Array(n * 2))) { if (x < max && out.length < n) out.push(alfabeto[x % alfabeto.length]); } }
  return out.join('');
}
const esa = (b) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
const daEsa = (s) => Uint8Array.from(s.match(/../g), (x) => parseInt(x, 16));
async function sha(t) { return esa(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))); }
const pesoDataUrl = (d) => Math.round((d.length - d.indexOf(',') - 1) * 3 / 4);
const mittente = (env) => env.MITTENTE || 'noreply@nautargo.com';
const origini = (env) => Object.values(APP).map((a) => a.url).concat(String(env.ORIGINI || '').split(',').map((s) => s.trim()).filter(Boolean));

/* database */
const uno = (env, sql, ...p) => env.DB.prepare(sql).bind(...p).first();
const tutti = async (env, sql, ...p) => (await env.DB.prepare(sql).bind(...p).all()).results;
const fai = (env, sql, ...p) => env.DB.prepare(sql).bind(...p).run();
const conta = (env, k) => uno(env, 'INSERT INTO contatori (chiave, n) VALUES (?, 1) ON CONFLICT(chiave) DO UPDATE SET n = n + 1 RETURNING n', k);
/* master: i gestori della piattaforma sono gli indirizzi della variabile MASTER (vuota: nessuno). Non sta nel database: nessuna funzione può toglierlo o darlo */
const master = (env, email) => !!email && String(env.MASTER || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean).includes(String(email).toLowerCase());
/* il profilo proprio: della password dice solo se c'è; il master porta il suo contrassegno */
const profilo = (r, env) => r ? Object.assign({ id: r.id, email: r.email, nome: r.nome || '', avatar: r.avatar || null, preferenze: JSON.parse(r.preferenze || '{}'), creato: r.creato, haPassword: !!r.password }, master(env, r.email) ? { master: true } : {}) : null;
/* il documento come lo vede una persona: il suo ruolo (admin, editor, lettore, oppure ospite per chi legge con un link) e se ne è il titolare */
const documento = (r, ruolo, uid) => ({ id: r.id, app: r.app, titolo: r.titolo, descrizione: r.descrizione || '', proprietario: r.proprietario, creato: r.creato, modificato: r.modificato, eliminato: r.eliminato || null, lettura: !!r.lettura, ruolo, titolare: !!uid && r.proprietario === uid });
const chiama = (p) => p ? p.nome || p.email || 'Utente' : 'Utente';

/* l'oggetto del documento, vincolato alla giurisdizione configurata (in produzione l'Unione Europea; in locale non è disponibile) */
const stanza = (env, id) => { const g = env.GIURISDIZIONE, ns = g && g !== 'no' ? env.DOC.jurisdiction(g) : env.DOC; return ns.get(ns.idFromName(String(id))); };
const esito = (x) => { if (x && x.errore) throw new Err(x.errore[0], x.errore[1]); return x; };

async function freno(f, k) { if (!f) return; const { success } = await f.limit({ key: k }); if (!success) throw new Err('attesa', 'Troppe richieste: riprova tra un minuto', { attesa: 60 }); }
/* freno generale, una volta per richiesta (chiamata o apertura del tempo reale): per persona se la sessione vale, altrimenti per rete.
   Vale quindi anche per gli ospiti, per le chiamate senza credenziali e per quelle con un gettone che non esiste */
async function frenoGenerale(c) { const u = c.token ? await io(c) : null; await freno(c.env.FRENO, u ? u.id : 'o:' + ipChiave(c.ip || 'locale')); }

/* sessione e ruoli */
async function io(c) {
  if (c.u !== undefined) return c.u;
  if (!c.token) return (c.u = null);
  const h = await sha(c.token), adesso = Date.now();
  const r = await uno(c.env, 'SELECT p.*, s.id AS s_id, s.visto AS s_visto, s.scade AS s_scade, s.app AS s_app, s.persistente AS s_persistente, s.verifica AS s_verifica FROM sessioni s JOIN profili p ON p.id = s.utente WHERE s.token = ? AND s.scade > ?', h, adesso);
  /* c.s: la sessione di questa chiamata (h è l'impronta del gettone, id l'identificativo pubblico) */
  c.s = r ? { h, id: r.s_id, scade: r.s_scade, persistente: !!r.s_persistente, verifica: r.s_verifica } : null;
  /* l'ultimo uso si annota ogni pochi minuti; solo la sessione persistente si rinnova, quella breve tiene la scadenza di nascita.
     Le sessioni nate con il Worker della 0.6 ricevono al primo uso l'identificativo pubblico, l'app e l'etichetta */
  if (r && (adesso - r.s_visto > CFG.vistoMs || (!r.s_app && c.app) || !r.s_id)) {
    const x = await uno(c.env, 'UPDATE sessioni SET visto = ?1, scade = CASE WHEN persistente = 1 THEN ?2 ELSE scade END, app = CASE WHEN app = \'\' THEN ?3 ELSE app END, etichetta = CASE WHEN etichetta = \'\' THEN ?4 ELSE etichetta END, id = CASE WHEN id = \'\' THEN ?6 ELSE id END WHERE token = ?5 RETURNING id', adesso, adesso + CFG.sessioneGiorni * 86400000, c.app || '', etichetta(c.ua), h, uid().replace(/-/g, ''));
    if (x) c.s.id = x.id;
  }
  return (c.u = profilo(r, c.env));
}
async function devoEssere(c) { const u = await io(c); if (!u) throw new Err('accesso', 'Accesso richiesto'); return u; }
const NO_RUOLO = 'Il tuo ruolo su questo documento non consente l\'operazione';
const rigaDoc = (c, docId, uid) => uno(c.env, 'SELECT d.*, m.ruolo AS m_ruolo FROM documenti d LEFT JOIN membri m ON m.documento = d.id AND m.utente = ?2 WHERE d.id = ?1', docId, uid);
/* contenuto e funzioni del documento: conta solo il ruolo vero della persona (il master, se non si è aggiunto, qui non passa) */
async function serve(c, docId, minimo) {
  const u = await devoEssere(c), d = await rigaDoc(c, docId, u.id);
  if (!d) throw new Err('assente', 'Documento non trovato');
  const tit = d.proprietario === u.id, r = tit ? 'admin' : d.m_ruolo;
  if (!r || livello(r) < 0) throw new Err('permesso', 'Non hai accesso a questo documento');
  if (livello(r) < livello(minimo)) throw new Err('permesso', NO_RUOLO);
  return { u, r, d: documento(d, r, u.id), titolare: tit };
}
/* gestione del documento (condivisione, registro, eliminazione definitiva): il master vale come titolare anche se non è membro.
   capo: titolare o master, i soli che toccano gli Admin; veste: 1 quando la persona agisce da master; vero: il suo ruolo vero, se ne ha uno */
async function gestisce(c, docId, minimo) {
  const u = await devoEssere(c), d = await rigaDoc(c, docId, u.id);
  if (!d) throw new Err('assente', 'Documento non trovato');
  const tit = d.proprietario === u.id, vero = tit ? 'admin' : livello(d.m_ruolo) >= 0 ? d.m_ruolo : null, r = u.master ? 'admin' : vero;
  if (!r) throw new Err('permesso', 'Non hai accesso a questo documento');
  if (livello(r) < livello(minimo)) throw new Err('permesso', NO_RUOLO);
  return { u, r, d: documento(d, r, u.id), capo: tit || !!u.master, veste: u.master && !tit ? 1 : 0, vero };
}
/* registro delle azioni di gestione di un documento: chi, quando, cosa, e se in veste di master. Restano le più recenti */
const rigaRegistro = (env, docId, u, veste, azione, dettaglio) => env.DB.prepare('INSERT INTO registro (documento, il, chi, nome, master, azione, dettaglio) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(docId, ora(), u.id, chiama(u) === 'Utente' ? '' : chiama(u), veste ? 1 : 0, azione, testo(dettaglio, 300));
const annota = (env, docId, u, veste, azione, dettaglio) => env.DB.batch([
  rigaRegistro(env, docId, u, veste, azione, dettaglio),
  env.DB.prepare('DELETE FROM registro WHERE documento = ?1 AND id <= (SELECT id FROM registro WHERE documento = ?1 ORDER BY id DESC LIMIT 1 OFFSET ' + CFG.registroMax + ')').bind(docId)
]);
const vociRegistro = (righe) => righe.map((g) => Object.assign({ quando: g.il, chi: { utente: g.chi, nome: g.oggi || g.nome || 'Utente' }, master: !!g.master, azione: g.azione, dettaglio: g.dettaglio }, g.documento === undefined ? {} : { documento: g.documento, titolo: g.titolo || '' }));
const leggiRegistro = async (env, docId) => vociRegistro(await tutti(env, 'SELECT g.il, g.chi, g.nome, g.master, g.azione, g.dettaglio, p.nome AS oggi FROM registro g LEFT JOIN profili p ON p.id = g.chi WHERE g.documento = ? ORDER BY g.id DESC LIMIT ' + CFG.registroLetto, docId));
/* per le scritture: un documento nel cestino non si modifica finché non viene ripristinato */
async function scrive(c, docId, minimo) { const x = await serve(c, docId, minimo); if (x.d.eliminato) throw new Err('cestino', 'Il documento è nel cestino: ripristinalo per modificarlo'); return x; }
const avvisa = (c, docId, cosa) => stanza(c.env, docId).avvisa({ t: 'dati', cosa, da: c.u ? c.u.id : null }, c.tab);
const ruoliCambiati = (c, docId) => stanza(c.env, docId).ruoliCambiati(docId, c.tab);
const tocca = (c, docId) => fai(c.env, 'UPDATE documenti SET modificato = ? WHERE id = ?', ora(), docId);
/* giro tra i documenti: consegna a ogni oggetto Documento dell'elenco il suo compito ({ ses, fuori, ruoli, tab, via }: sessioni chiuse, ospiti da
   scollegare, ruoli cambiati, contenuto da cancellare), per quanti siano. Chi lo avvia (il Worker, o un oggetto) chiama solo il primo documento di
   pochi rami e gli affida il resto del ramo, che quello divide a sua volta: nessuno supera le 50 richieste interne per invocazione del piano
   gratuito, e con 5 rami a ogni passaggio mille documenti si raggiungono in 5 passaggi. Se un oggetto non risponde, il suo ramo passa al
   documento successivo. Restituisce i documenti rimasti senza consegna */
async function giro(env, compiti) {
  const n = Math.min(CFG.rami, compiti.length), rami = Array.from({ length: n }, () => []); compiti.forEach((x, i) => rami[i % n].push(x));
  return (await Promise.all(rami.map(async (ramo) => {
    const saltati = [];
    for (let i = 0; i < ramo.length && saltati.length < 2; i++) {
      try { return saltati.concat(await stanza(env, ramo[i][0]).giro(ramo[i][0], ramo[i][1], ramo.slice(i + 1))); } catch (e) { console.error('giro', e && e.name); saltati.push(ramo[i][0]); }
    }
    return ramo.map((x) => x[0]);
  }))).flat();
}
/* aggiunge una persona al documento; se intanto c'è già, il ruolo può solo salire */
const mettiMembro = (env, docId, utente, ruolo) => env.DB.prepare('INSERT INTO membri (documento, utente, ruolo, dal) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(documento, utente) DO UPDATE SET ruolo = excluded.ruolo WHERE ' + grado('excluded.ruolo') + ' > ' + grado('membri.ruolo')).bind(docId, utente, ruolo, ora());

/* email, spedite con Brevo: stessa cornice per tutte. I modelli sono anche in docs/email */
function pagina(righe, mitt) {
  return '<!doctype html><html lang="it"><body style="margin:0;background:#F3F5F4;font-family:Arial,Helvetica,sans-serif;color:#16232E">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">' +
    '<table role="presentation" width="100%" style="max-width:480px;background:#FFFFFF;border:1px solid #DCE2E0;border-radius:14px" cellpadding="0" cellspacing="0">' +
    '<tr><td style="padding:28px 28px 8px;font-size:22px;font-weight:bold">nautargo</td></tr>' + righe +
    '<tr><td style="padding:16px 28px;border-top:1px solid #EBEFEE;font-size:12px;color:#5E6C76">Email automatica inviata da ' + mitt + ': non rispondere a questo indirizzo.</td></tr>' +
    '</table></td></tr></table></body></html>';
}
function corpoEmail(codice, url, mitt) {
  const html = pagina('<tr><td style="padding:8px 28px;font-size:15px;line-height:1.5">Ecco il tuo codice per entrare in iris e zeno:</td></tr>' +
    '<tr><td style="padding:12px 28px"><div style="font-family:\'Courier New\',monospace;font-size:34px;letter-spacing:8px;font-weight:bold;background:#F6EDDD;border-radius:10px;padding:14px 0;text-align:center">' + codice + '</div></td></tr>' +
    '<tr><td style="padding:8px 28px;font-size:14px;line-height:1.5;color:#5E6C76">Il codice vale ' + CFG.durataMin + ' minuti. Se non hai chiesto tu di entrare, ignora questa email: senza il codice nessuno può accedere.</td></tr>' +
    '<tr><td style="padding:12px 28px 24px"><a href="' + url + '" style="display:inline-block;background:#0E1D2A;color:#F3F5F4;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold">Entra con un clic</a></td></tr>', mitt);
  const txt = 'nautargo - Il tuo codice di accesso a iris e zeno è ' + codice + '. Vale ' + CFG.durataMin + ' minuti.\n\nPer entrare con un clic: ' + url + '\n\nSe non hai chiesto tu di entrare, ignora questa email. Email automatica inviata da ' + mitt + ': non rispondere.';
  return { html, txt };
}
/* avviso dopo un cambio di password: nessun link, solo cosa è successo e cosa fare */
function corpoAvviso(mitt) {
  const html = pagina('<tr><td style="padding:8px 28px;font-size:15px;line-height:1.5">La password del tuo conto nautargo, con cui entri in iris e zeno, è stata appena impostata o modificata. Per sicurezza gli altri dispositivi collegati al conto sono stati scollegati.</td></tr>' +
    '<tr><td style="padding:8px 28px 24px;font-size:14px;line-height:1.5;color:#5E6C76">Se sei stato tu non devi fare altro. Se non sei stato tu, entra con un codice via email e scegli subito una nuova password: nel Profilo trovi l\'elenco dei dispositivi collegati.</td></tr>', mitt);
  const txt = 'nautargo - La password del tuo conto nautargo, con cui entri in iris e zeno, è stata appena impostata o modificata. Per sicurezza gli altri dispositivi collegati al conto sono stati scollegati.\n\nSe sei stato tu non devi fare altro. Se non sei stato tu, entra con un codice via email e scegli subito una nuova password: nel Profilo trovi l\'elenco dei dispositivi collegati.\n\nEmail automatica inviata da ' + mitt + ': non rispondere.';
  return { html, txt };
}
async function spedisci(env, a, oggetto, corpo, tag) {
  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    signal: AbortSignal.timeout(15000),
    method: 'POST', headers: { 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ sender: { name: env.NOME_MITTENTE || 'nautargo', email: mittente(env) }, to: [{ email: a }], subject: oggetto, htmlContent: corpo.html, textContent: corpo.txt, tags: [tag] })
  }).catch((e) => { console.error('brevo', e && e.name); throw new Err('email', 'Non riesco a inviare l\'email in questo momento: riprova tra poco'); });
  /* nei log solo lo stato e la sigla dell'errore: mai indirizzi o contenuti */
  if (!r.ok) { let sigla = ''; try { sigla = String((await r.json()).code || '').slice(0, 40); } catch (e) { /* */ } console.error('brevo', r.status, sigla); throw new Err('email', 'Non riesco a inviare l\'email in questo momento: riprova tra poco'); }
}
/* contatori del giorno: la chiave comincia con la data, così la pulizia toglie con una sola condizione quelli dei giorni passati
   (indirizzi di rete e identificativi non restano oltre la giornata). In modalità prova una chiamata può contare in uno spazio suo */
const oggi = (c, nome) => ora().slice(0, 10) + '|' + (c.prova ? '~' + c.prova.spazio + '|' : '') + nome;
/* i tetti che valgono per la chiamata. In modalità prova le email non partono e i tetti non contano, a meno che la chiamata non ne chieda
   di propri (ridotti): è il modo di provarli senza spedire nulla. Fuori dalla modalità prova valgono sempre quelli veri */
const tetti = (c) => c.env.EMAIL_PROVA !== '1' ? TETTI : c.prova && c.prova.tetti ? Object.assign({}, TETTI, c.prova.tetti) : null;
/* conta un invio verso il suo tetto giornaliero: vero se ci sta ancora */
const entro = async (c, T, nome, di) => (await conta(c.env, oggi(c, nome + (di ? '|' + di : '')))).n <= T[nome];
/* manda l'email con il codice di accesso, dentro i tetti giornalieri: per rete di provenienza, per gli indirizzi senza conto (così chi ha già
   un conto entra anche se qualcuno abusa) e in totale. Risponde falso se l'email non è partita perché il tetto degli indirizzi senza conto
   è raggiunto: chi chiama non lo deve distinguere da un invio riuscito, altrimenti saprebbe quali indirizzi hanno un conto */
async function mandaEmail(c, email, codice, link) {
  const T = tetti(c), prova = c.env.EMAIL_PROVA === '1';
  if (T) {
    if (!(await entro(c, T, 'rete', ipChiave(c.ip)))) throw new Err('attesa', 'Troppe richieste da questa rete oggi: riprova domani', { attesa: 3600 });
    /* un conteggio in ogni caso, perché il lavoro sia lo stesso: quello degli indirizzi con un conto non ha un tetto */
    const nuovo = !(await uno(c.env, 'SELECT 1 AS x FROM profili WHERE email = ?', email));
    if (!(await entro(c, T, nuovo ? 'nuove' : 'note')) && nuovo) { if (!prova) await pausa(200 + Math.random() * 300); return false; }
    if (!(await entro(c, T, 'email'))) throw new Err('attesa', 'Troppi accessi richiesti oggi: riprova domani', { attesa: 3600 });
  }
  const base = c.origine && origini(c.env).includes(c.origine) ? c.origine : (APP[c.app] || APP.iris).url;
  if (!prova) await spedisci(c.env, email, codice + ' è il tuo codice di accesso a nautargo', corpoEmail(codice, base + '/#/accesso/' + link, mittente(c.env)), 'accesso');
  return true;
}
/* l'avviso del cambio di password: al massimo 3 al giorno per persona, dentro la quota giornaliera degli avvisi e il tetto di tutte le email
   (gli avvisi non tolgono mai spazio ai codici di accesso). Se non parte, la password vale lo stesso. In modalità prova l'email non parte
   e l'esito torna nella risposta */
async function avvisaPassword(c, u) {
  const prova = c.env.EMAIL_PROVA === '1', T = tetti(c), oggetto = 'La password del tuo conto nautargo è stata modificata';
  try {
    if (!prova && !c.env.BREVO_API_KEY) return null;
    if ((await conta(c.env, oggi(c, 'avviso|' + u.id))).n > CFG.avvisiGiorno) return null;
    if (T && !((await entro(c, T, 'avvisi')) && (await entro(c, T, 'email')))) return null;
    if (!prova) await spedisci(c.env, u.email, oggetto, corpoAvviso(mittente(c.env)), 'avviso');
    return { a: u.email, oggetto };
  } catch (e) { if (!(e instanceof Err)) console.error('avviso', e && e.name); return null; }
}

/* email d'invito: nessun testo libero. Porta solo il nome di chi invita, il titolo del documento, il ruolo, l'app e il link.
   Nome e titolo li scrivono le persone: entrano accorciati, su una riga, protetti per l'HTML e senza nulla che un programma di posta possa
   trasformare in un collegamento o che inganni l'occhio. Nell'ordine: le lettere a larghezza piena tornano normali; spariscono i caratteri
   di controllo, quelli invisibili e quelli che cambiano la direzione del testo; spariscono gli indirizzi con uno schema (qualcosa://),
   quelli che cominciano con www. e i numeri di rete seguiti da una barra o da una porta; dopo un punto stretto tra due parole si mette uno
   spazio, così nessun "nome.dominio" (e nessun indirizzo email) resta attaccato. Accenti e punteggiatura non si toccano */
const perEmail = (t, max) => Array.from(stringa(t).normalize('NFC').replace(/[\uFF01-\uFF5E]/g, (x) => String.fromCharCode(x.charCodeAt(0) - 0xFEE0))
  .replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ').replace(/[\p{Cf}\p{Co}\p{Cn}\u115F\u1160\u3164\uFFA0\u2800]+/gu, '')
  .replace(/[a-z][a-z0-9+.-]*:\/\/\S*/gi, ' ').replace(/(^|[^\p{L}\p{N}])www\.\S*/giu, '$1 ').replace(/(^|[^\p{L}\p{N}.])\d{1,3}(?:\.\d{1,3}){3}(?=[:/])\S*/gu, '$1 ')
  .replace(/([\p{L}\p{N}])[.\u2024\u3002\uFF61](?=\p{L}{2})/gu, '$1. ').replace(/[<>]/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, max).join('').trim();
const perHtml = (t) => String(t).replace(/[&<>"']/g, (x) => '&#' + x.charCodeAt(0) + ';');
const COSA = { iris: 'una lavagna di iris', zeno: 'una board di zeno' };
function corpoInvito(chi, titolo, ruolo, app, url, mitt) {
  const cosa = COSA[app] || COSA.iris, nota = 'Il link apre il documento. Per entrare con il tuo ruolo scegli "Accedi per modificare" nella pagina: riceverai un codice a questo indirizzo. Se non conosci chi ti invita, ignora questa email.';
  const html = pagina('<tr><td style="padding:8px 28px;font-size:15px;line-height:1.5"><b>' + perHtml(chi) + '</b> ti ha invitato come ' + NOME_RUOLO[ruolo] + ' su <b>' + perHtml(titolo) + '</b>, ' + cosa + '.</td></tr>' +
    '<tr><td style="padding:12px 28px"><a href="' + url + '" style="display:inline-block;background:#0E1D2A;color:#F3F5F4;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold">Apri il documento</a></td></tr>' +
    '<tr><td style="padding:8px 28px 24px;font-size:14px;line-height:1.5;color:#5E6C76">' + perHtml(nota) + '</td></tr>', mitt);
  const txt = 'nautargo - ' + chi + ' ti ha invitato come ' + NOME_RUOLO[ruolo] + ' su ' + titolo + ', ' + cosa + '.\n\nApri il documento: ' + url + '\n\n' + nota + ' Email automatica inviata da ' + mitt + ': non rispondere.';
  return { html, txt };
}
const maschera = (email) => email.slice(0, 1) + '***' + email.slice(email.indexOf('@'));
/* il codice con cui l'ospite legge dal link di un invito si ricava dal gettone del link: nel database restano solo le due impronte */
const codiceLettura = async (token) => (await sha('lettura|' + token)).slice(0, 40);
const coppia = (docId, email) => sha('invito|' + docId + '|' + email);
/* identificativo pubblico di un link con ruolo o di lettura: lo indica senza rivelarne il codice */
const idLink = async (codice) => (await sha('link|' + codice)).slice(0, 24);
/* quanti secondi mancano prima di poter mandare un'altra email alla stessa coppia documento e indirizzo (0: si può) */
async function attesaInvito(env, docId, email) {
  const r = await uno(env, 'SELECT il FROM inviti_spediti WHERE chiave = ?', await coppia(docId, email)), resta = r ? r.il + CFG.rinvioOre * 3600000 - Date.now() : 0;
  return resta > 0 ? Math.ceil(resta / 1000) : 0;
}
const troppoPresto = (s) => new Err('attesa', 'A questo indirizzo è già stato mandato un invito per questo documento: si può inviare di nuovo tra ' + (s > 3600 ? Math.ceil(s / 3600) + ' ore' : Math.ceil(s / 60) + ' minuti'), { attesa: s });
/* ogni invito conta verso il tetto giornaliero di chi invita, anche quando poi non parte: è il freno a chi li usa per mandare posta o per scoprire chi ha un conto */
async function contaInvito(c, u) { if ((await conta(c.env, oggi(c, 'invita|' + u.id))).n > CFG.invitiGiorno) throw new Err('limite', 'Hai raggiunto il numero di inviti di oggi: riprova domani'); }
/* manda l'email d'invito. Risponde falso, senza errore, se non parte per configurazione, perché la quota giornaliera degli inviti è finita
   o perché lo è il tetto di tutte le email: l'invito resta valido e si potrà inviare di nuovo. In modalità prova l'email non parte e vale come inviata */
async function mandaInvito(c, u, d, email, ruolo, token) {
  const prova = c.env.EMAIL_PROVA === '1', T = tetti(c);
  try {
    if (!prova && !c.env.BREVO_API_KEY) return false;
    if (T && !((await entro(c, T, 'inviti')) && (await entro(c, T, 'email')))) return false;
    /* il link porta all'app del documento; l'origine di chi invita vale solo in locale */
    const base = c.origine && origini(c.env).includes(c.origine) && !appDi(c.origine) ? c.origine : (ha(APP, d.app) ? APP[d.app] : APP.iris).url, app = ha(APP, d.app) ? d.app : 'iris';
    /* chi non ha scritto un nome compare con la parte del suo indirizzo prima della chiocciola, come nella presenza: mai con l'indirizzo intero */
    const chi = perEmail(u.nome, 40) || perEmail(u.email.split('@')[0], 40) || 'Una persona', titolo = perEmail(d.titolo, 80) || 'Senza titolo';
    const oggetto = chi + ' ti ha invitato su ' + app + ': ' + titolo, corpo = corpoInvito(chi, titolo, ruolo, app, base + '/#/invito/' + token, mittente(c.env));
    if (!prova) await spedisci(c.env, email, oggetto, corpo, 'invito');
    await fai(c.env, 'INSERT INTO inviti_spediti (chiave, il) VALUES (?1, ?2) ON CONFLICT(chiave) DO UPDATE SET il = ?2', await coppia(d.id, email), Date.now());
    return prova ? { oggetto, testo: corpo.txt, html: corpo.html } : true;
  } catch (e) { if (!(e instanceof Err)) console.error('invito', e && e.name); return false; }
}
/* un invito per email appena creato o rinviato: gettone nuovo per il link (nel database solo l'impronta) e, se la lettura con il link è accesa,
   l'impronta del codice di lettura che ne deriva. Se l'email non parte il link non esiste */
async function linkInvito(c, u, d, email, ruolo) {
  const token = casuale(40), esito = await mandaInvito(c, u, d, email, ruolo, token), inviata = !!esito;
  return { inviata, esito, token: inviata ? token : null, link: inviata ? await sha(token) : null, lettura: inviata && d.lettura ? await sha(await codiceLettura(token)) : null, inviato: inviata ? ora() : null };
}
const provaInvito = (c, x) => c.env.EMAIL_PROVA === '1' ? { invitoProva: x.token ? Object.assign({ token: x.token }, x.esito) : null } : {};

/* password: dal browser arriva una chiave già derivata dalla password (PBKDF2, 600.000 giri, sale dall'email); qui se ne conserva
   solo un'impronta con sale casuale proprio, nella forma giri$sale$impronta. Chi legge il database non ricava la chiave */
async function improntaChiave(chiave, sale, giri) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(chiave), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sale, iterations: giri }, k, 256));
}
async function nuovaImpronta(chiave) { const sale = crypto.getRandomValues(new Uint8Array(16)); return CFG.giri + '$' + esa(sale) + '$' + esa(await improntaChiave(chiave, sale, CFG.giri)); }
/* confronto a tempo costante. Senza un'impronta conservata si fa lo stesso lavoro su un sale finto: i tempi non dicono se il conto esiste o se ha una password */
async function chiaveGiusta(chiave, conservata) {
  const p = /^(\d{1,6})\$([0-9a-f]{32})\$([0-9a-f]{64})$/.exec(conservata || '');
  const calcolata = await improntaChiave(chiave, p ? daEsa(p[2]) : new Uint8Array(16), p ? Math.max(1, Math.min(+p[1], 100000)) : CFG.giri);
  return crypto.subtle.timingSafeEqual(calcolata, p ? daEsa(p[3]) : new Uint8Array(32)) && !!p;
}
const chiaveTentativi = (email) => sha('password|' + email);
/* una prova di password per un indirizzo. Ogni prova prende posto prima del confronto, così quelle in parallelo non superano il limite:
   al quinto errore la password resta bloccata 15 minuti. Una prova riuscita libera tutti i posti. Chi arriva quando i posti sono tutti presi
   da prove ancora in corso non viene confrontato e non fa scattare il blocco: lascia il posto, aspetta un attimo e riprova, così più accessi
   contemporanei con la password giusta riescono tutti, mentre contro chi indovina le prove confrontate restano cinque.
   Vale allo stesso modo per gli indirizzi senza conto o senza password: né l'errore né il blocco dicono chi è iscritto.
   Gli errori più vecchi di un giorno non contano */
async function provaPassword(c, email, chiave, conservata) {
  const k = await chiaveTentativi(email), bloccata = (s) => new Err('attesa', 'Troppi tentativi: la password è bloccata per ' + Math.ceil(s / 60) + ' minuti. Puoi entrare con un codice via email', { attesa: s });
  for (let turno = 0; ; turno++) {
    const adesso = Date.now();
    const t = await uno(c.env, 'INSERT INTO tentativi (chiave, errori, blocco, visto) VALUES (?1, 1, 0, ?2) ON CONFLICT(chiave) DO UPDATE SET errori = CASE WHEN blocco > ?2 THEN errori WHEN visto < ?3 THEN 1 ELSE errori + 1 END, visto = ?2 RETURNING errori, blocco', k, adesso, adesso - 86400000);
    if (t.blocco > adesso) throw bloccata(Math.ceil((t.blocco - adesso) / 1000));
    if (t.errori <= CFG.errori) {
      if (await chiaveGiusta(chiave, conservata)) { await fai(c.env, 'DELETE FROM tentativi WHERE chiave = ?', k); return true; }
      if (t.errori < CFG.errori) return false;
      /* il blocco lo scrive solo la prova confrontata e sbagliata che porta gli errori a cinque */
      await fai(c.env, 'UPDATE tentativi SET blocco = ?, errori = 0 WHERE chiave = ?', adesso + CFG.bloccoMin * 60000, k); throw bloccata(CFG.bloccoMin * 60);
    }
    await fai(c.env, 'UPDATE tentativi SET errori = MAX(errori - 1, 0) WHERE chiave = ?1 AND blocco <= ?2', k, adesso);
    if (turno >= CFG.turni) throw new Err('attesa', 'Troppi accessi nello stesso momento: riprova tra qualche secondo', { attesa: 5 });
    await pausa(60 + Math.random() * 80);
  }
}

/* etichetta del dispositivo per l'elenco delle sessioni, ricavata dal browser che apre la sessione: solo parole fisse, mai il testo ricevuto */
function etichetta(ua) {
  ua = String(ua || '').slice(0, 400);
  const b = /Edg(e|A|iOS)?\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /SamsungBrowser\//.test(ua) ? 'Samsung Internet' : /Firefox\/|FxiOS\//.test(ua) ? 'Firefox' : /Chrome\/|CriOS\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  const s = /iPhone|iPod/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /CrOS/.test(ua) ? 'ChromeOS' : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /Linux|X11/.test(ua) ? 'Linux' : '';
  return b && s ? b + ' su ' + s : b || (s ? 'Browser su ' + s : 'Dispositivo sconosciuto');
}
const appDi = (origine) => Object.keys(APP).find((k) => APP[k].url === origine) || null;
/* "Resta collegato": acceso (o assente, come nelle app precedenti) la sessione è persistente; spento è breve.
   Solo in modalità prova si può chiedere una sessione breve di pochi istanti, per provarne la scadenza */
function durata(c, resta) {
  if (c.env.EMAIL_PROVA === '1' && resta && typeof resta === 'object' && numero(resta.provaMs) > 0) return { persistente: false, scade: Date.now() + Math.min(numero(resta.provaMs), CFG.breveOre * 3600000) };
  return { persistente: resta === undefined || resta === null || !!resta };
}

/* chiude le sessioni che rispettano una condizione sulla tabella delle sessioni: con loro cadono i lasciapassare che hanno chiesto
   e, subito, le connessioni in tempo reale che hanno aperto, su tutti i documenti (il giro tra i documenti). Restituisce quante ne ha chiuse */
async function chiudi(env, cond, ...p) {
  const [aperte] = await env.DB.batch([
    env.DB.prepare('SELECT s.token, k.documento FROM sessioni s LEFT JOIN collegamenti k ON k.sessione = s.token WHERE ' + cond).bind(...p),
    env.DB.prepare('DELETE FROM collegamenti WHERE sessione IN (SELECT token FROM sessioni WHERE ' + cond + ')').bind(...p),
    env.DB.prepare('DELETE FROM lasciapassare WHERE sessione IN (SELECT id FROM sessioni WHERE ' + cond + ')').bind(...p),
    env.DB.prepare('DELETE FROM sessioni WHERE ' + cond).bind(...p)
  ]);
  const chiuse = new Set(), perDoc = new Map();
  aperte.results.forEach((r) => { chiuse.add(r.token); if (r.documento) perDoc.set(r.documento, (perDoc.get(r.documento) || []).concat(r.token)); });
  /* un documento che non si raggiunge ora chiude comunque la connessione al suo prossimo ricontrollo, entro pochi minuti */
  await giro(env, Array.from(perDoc, ([doc, ses]) => [doc, { ses }]));
  return chiuse.size;
}
/* apre una sessione per una persona. opz: persistente, scade (solo per la breve: quella che nasce da un lasciapassare eredita la scadenza),
   verifica (momento della verifica via email da cui nasce, 0 se nasce da una password) */
async function apri(c, p, opz) {
  const token = casuale(48), adesso = Date.now(), scade = opz.persistente ? adesso + CFG.sessioneGiorni * 86400000 : opz.scade || adesso + CFG.breveOre * 3600000;
  const r = await c.env.DB.batch([
    c.env.DB.prepare('INSERT INTO sessioni (token, utente, creato, visto, scade, id, app, etichetta, persistente, verifica) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(await sha(token), p.id, adesso, adesso, scade, uid(), c.app || appDi(c.origine) || '', etichetta(c.ua), opz.persistente ? 1 : 0, opz.verifica || 0),
    c.env.DB.prepare('SELECT COUNT(*) AS n FROM sessioni WHERE utente = ?1 AND scade > ?2').bind(p.id, adesso)
  ]);
  /* oltre il numero massimo per persona si chiudono le sessioni usate meno di recente (quelle scadute le toglie la pulizia) */
  if (r[1].results[0].n > CFG.sessioniMax) await chiudi(c.env, 'utente = ?1 AND token IN (SELECT token FROM sessioni WHERE utente = ?1 AND scade > ?2 ORDER BY visto DESC, creato DESC LIMIT -1 OFFSET ' + CFG.sessioniMax + ')', p.id, adesso);
  return { token, profilo: profilo(p, c.env), haPassword: !!p.password };
}
/* gli inviti per email in attesa si attivano all'accesso con quella email: non abbassano un ruolo già più alto, e l'ingresso resta a registro
   (con il segno del master, se chi entra è un master: ogni suo ingresso in un documento lo porta) */
const attivaInviti = (c, p) => { const dove = 'FROM inviti i JOIN documenti d ON d.id = i.documento WHERE i.tipo = \'email\' AND i.usato IS NULL AND i.email = ?2 AND d.proprietario <> ?1 AND i.ruolo IN (\'lettore\', \'editor\', \'admin\')'; return c.env.DB.batch([
  c.env.DB.prepare('INSERT INTO registro (documento, il, chi, nome, master, azione, dettaglio) SELECT i.documento, ?3, ?1, ?4, ?5, \'entra\', \'Invito accettato, come \' || (CASE i.ruolo WHEN \'admin\' THEN \'Admin\' WHEN \'editor\' THEN \'Editor\' ELSE \'Lettore\' END) ' + dove).bind(p.id, p.email, ora(), p.nome || p.email, master(c.env, p.email) ? 1 : 0),
  c.env.DB.prepare('INSERT INTO membri (documento, utente, ruolo, dal) SELECT i.documento, ?1, i.ruolo, ?3 ' + dove + ' ON CONFLICT(documento, utente) DO UPDATE SET ruolo = excluded.ruolo WHERE ' + grado('excluded.ruolo') + ' > ' + grado('membri.ruolo')).bind(p.id, p.email, ora()),
  c.env.DB.prepare('UPDATE inviti SET usato = ? WHERE tipo = \'email\' AND usato IS NULL AND email = ?').bind(ora(), p.email)
]); };
/* accesso riuscito con il codice o con il link dell'email: nasce il conto se manca, poi la sessione. Risponde anche se il conto è nato ora */
async function entra(c, email, resta) {
  let p = await uno(c.env, 'SELECT * FROM profili WHERE email = ?', email); const nuovo = !p;
  if (!p) {
    await fai(c.env, 'INSERT INTO profili (id, email, nome, avatar, preferenze, creato) VALUES (?, ?, \'\', NULL, ?, ?) ON CONFLICT(email) DO NOTHING', uid(), email, JSON.stringify({ tema: 'sistema' }), ora());
    p = await uno(c.env, 'SELECT * FROM profili WHERE email = ?', email);
  }
  await attivaInviti(c, p);
  return { x: await apri(c, p, Object.assign(durata(c, resta), { verifica: Date.now() })), nuovo };
}

/* codici di accesso. Nella tabella non c'è l'indirizzo: ogni riga è indicata dalla sua impronta, e di codice, link e richiesta restano le impronte.
   Il link dell'email porta un segreto e, scritto in cifre esadecimali, l'indirizzo a cui è stato mandato: così chi lo apre viene riconosciuto
   senza che il database conservi indirizzi (nemmeno quelli di chi non completa mai l'accesso).
   In modalità prova una chiamata con uno spazio suo conta lì anche i codici di un indirizzo (attesa e tetto all'ora) */
const chiaveCodice = (c, email) => sha('codice|' + (c.prova ? '~' + c.prova.spazio + '|' : '') + email);
/* manda il codice di accesso a un indirizzo: attesa tra un invio e l'altro, tetto all'ora, tetti giornalieri. La risposta non dice se il conto esiste */
async function mandaCodice(c, email) {
  await freno(c.env.FRENO_CODICI, c.ip);
  const k = await chiaveCodice(c, email), adesso = Date.now(), es = await uno(c.env, 'SELECT inviato, n, finestra FROM codici WHERE email = ?', k);
  if (es && adesso - es.inviato < CFG.attesaSec * 1000) { const s = Math.ceil((CFG.attesaSec * 1000 - (adesso - es.inviato)) / 1000); throw new Err('attesa', 'Puoi chiedere un nuovo codice tra ' + s + ' secondi', { attesa: s }); }
  const nuova = !es || adesso - es.finestra > 3600000, n = nuova ? 1 : es.n + 1;
  if (n > CFG.codiciOra) { const s = Math.ceil((es.finestra + 3600000 - adesso) / 1000); throw new Err('attesa', 'Troppi codici richiesti per questa email: riprova tra ' + Math.ceil(s / 60) + ' minuti', { attesa: s }); }
  const prova = c.env.EMAIL_PROVA === '1';
  if (!prova && !c.env.BREVO_API_KEY) throw new Err('config', 'L\'invio delle email non è ancora configurato');
  /* la richiesta lega il codice al browser che lo ha chiesto: senza, i tentativi di un estraneo non consumano il codice */
  const codice = casuale(1, '123456789') + casuale(CFG.cifre - 1, '0123456789'), segreto = casuale(40), link = segreto + esa(new TextEncoder().encode(email)), richiesta = casuale(24);
  await fai(c.env, 'INSERT INTO codici (email, codice, link, scade, inviato, tentativi, n, finestra, richiesta) VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6, ?7, ?8) ON CONFLICT(email) DO UPDATE SET codice = ?2, link = ?3, scade = ?4, inviato = ?5, tentativi = 0, n = ?6, finestra = ?7, richiesta = ?8',
    k, await sha(email + '|' + codice), await sha('link|' + segreto), adesso + CFG.durataMin * 60000, adesso, n, nuova ? adesso : es.finestra, await sha(richiesta));
  let partita; try { partita = await mandaEmail(c, email, codice, link); } catch (e) { await fai(c.env, 'UPDATE codici SET codice = NULL, link = NULL, inviato = 0 WHERE email = ?', k); throw e; }
  /* in modalità prova il codice torna nella risposta solo se l'email sarebbe partita: è così che le prove vedono i tetti */
  return Object.assign({ inviato: true, richiesta, mittente: mittente(c.env), durataMin: CFG.durataMin, attesaSec: CFG.attesaSec }, prova && partita ? { codiceProva: codice, linkProva: link } : {});
}
/* verifica il codice per un indirizzo: se è giusto lo consuma, altrimenti lancia l'errore */
async function verificaCodice(c, email, codice, richiesta) {
  const k = await chiaveCodice(c, email);
  /* il tentativo si conta prima del confronto, così le prove in parallelo non superano il limite; conta solo per chi ha chiesto il codice */
  const r = await uno(c.env, 'UPDATE codici SET tentativi = tentativi + 1 WHERE email = ? AND codice IS NOT NULL AND richiesta = ? RETURNING codice, scade, tentativi', k, await sha(testo(richiesta, 60)));
  /* esauriti i tentativi cade solo il codice: il link dell'email resta valido fino alla scadenza */
  const consuma = () => fai(c.env, 'UPDATE codici SET codice = NULL WHERE email = ?', k);
  if (!r) throw new Err('codice', 'Nessun codice attivo per questa email su questo dispositivo: chiedine uno nuovo');
  if (r.scade < Date.now()) { await consuma(); throw new Err('codice', 'Codice scaduto: chiedine uno nuovo'); }
  if (r.tentativi > CFG.tentativi || r.codice !== await sha(email + '|' + testo(codice, 12))) {
    if (r.tentativi >= CFG.tentativi) { await consuma(); throw new Err('codice', 'Troppi tentativi: chiedi un nuovo codice'); }
    const resto = CFG.tentativi - r.tentativi; throw new Err('codice', 'Codice errato: ' + (resto === 1 ? 'resta 1 tentativo' : 'restano ' + resto + ' tentativi'));
  }
  /* a codice usato l'attesa si azzera: chi entra da un secondo dispositivo non deve aspettare. La riga resta fino alla pulizia, perché porta il conto dei codici dell'ora */
  await fai(c.env, 'UPDATE codici SET codice = NULL, link = NULL, inviato = 0 WHERE email = ?', k);
}
/* l'invito dietro il gettone di un link d'invito (di cui il database conosce solo l'impronta), con il suo documento e chi lo ha mandato */
async function invitoDi(c, token) {
  token = testo(token, 80);
  const i = token.length >= 20 ? await uno(c.env, 'SELECT i.documento, i.email, i.ruolo, i.lettura, d.titolo, d.app, d.eliminato, d.lettura AS d_lettura, p.nome AS da_nome, p.avatar AS da_avatar FROM inviti i JOIN documenti d ON d.id = i.documento LEFT JOIN profili p ON p.id = i.da WHERE i.link = ? AND i.tipo = \'email\'', await sha(token)) : null;
  if (!i || !i.email) throw new Err('link', 'Questo invito non è più valido');
  return i;
}
async function devoMaster(c) { const u = await devoEssere(c); if (!u.master) throw new Err('permesso', 'Funzione riservata a chi gestisce la piattaforma'); return u; }
/* ospite: chi legge con un codice di lettura, senza conto. Il codice è quello di un link di lettura oppure quello che deriva dal link di un invito;
   vale per un solo documento, finché la lettura è accesa, il link esiste e non è scaduto, e il documento non è nel cestino. Non è mai un gettone di sessione */
async function ospite(c) {
  if (c.o) return c.o;
  const codice = testo(c.lettura, 80), no = () => new Err('link', 'Il link di lettura non è più valido'); if (codice.length < 20) throw no();
  const r = await uno(c.env, 'SELECT d.*, i.codice AS i_codice, i.scadenza AS i_scadenza, i.tipo AS i_tipo, i.lettura AS i_lettura FROM inviti i JOIN documenti d ON d.id = i.documento WHERE ((i.tipo = \'lettura\' AND i.codice = ?1) OR (i.tipo = \'email\' AND i.lettura = ?2)) AND d.lettura = 1 AND d.eliminato IS NULL', codice, await sha(codice));
  const scade = r && r.i_scadenza ? Date.parse(r.i_scadenza) : 0;
  if (!r || (scade && scade < Date.now())) throw no();
  /* impronta: quella del codice di lettura, quando deriva dal link di un invito (cambia a ogni nuovo invio, mentre l'invito resta lo stesso) */
  return (c.o = { doc: r.id, link: r.i_codice, impronta: r.i_tipo === 'email' ? r.i_lettura : null, scade, d: documento(r, 'ospite') });
}
/* lettura del documento: chi ha una sessione passa dal suo ruolo; chi ha un codice di lettura è ospite, e solo del documento del suo link */
async function legge(c, docId) {
  if (c.token || !c.lettura) return serve(c, docId, 'lettore');
  const o = await ospite(c); if (o.doc !== docId) throw new Err('accesso', 'Accesso richiesto');
  return { u: null, r: 'ospite', d: o.d, ospite: true };
}
/* quando una persona scende di ruolo o lascia il documento, cade ciò che aveva messo in giro con poteri che non ha più.
   resta 'editor' (era Admin, ora è Editor): cadono i link creati da lei e i suoi inviti come Admin ancora in attesa;
   resta 'niente' (ora è Lettore, o è fuori): cadono i link e tutti i suoi inviti in attesa; resta 'tutto': non cade nulla di ciò che ha mandato.
   Con l'indirizzo (chi lascia il documento) cade anche il link del suo invito. Gli ospiti che leggevano da ciò che cade vengono scollegati */
async function ritira(env, docId, utente, resta, email) {
  const r = await tutti(env, 'DELETE FROM inviti WHERE documento = ?1 AND ((?3 <> \'tutto\' AND da = ?2 AND (tipo IN (\'link\', \'lettura\') OR (tipo = \'email\' AND usato IS NULL AND (?3 = \'niente\' OR ruolo = \'admin\')))) OR (?4 <> \'\' AND tipo = \'email\' AND email = ?4)) RETURNING codice', docId, utente, resta, email || '');
  if (r.length) await stanza(env, docId).ospitiFuori(r.map((x) => x.codice));
}

/* i documenti a cui l'utente ha accesso, come sottoquery */
const MIEI = '(SELECT id FROM documenti WHERE proprietario = ?1 UNION SELECT documento FROM membri WHERE utente = ?1)';

/* ---------- legami vivi tra lavagne di iris e board di zeno ----------
   Un legame unisce una lavagna (o un suo oggetto) a una board (o a un suo elemento). Non apre nessun accesso: chi non può aprire uno dei due
   documenti continua a non poterlo aprire, e dei legami vede soltanto che esistono, senza il titolo dell'altro documento.
   Per ogni tipo: se vuole l'oggetto e l'elemento (1 sì, 0 no, 2 facoltativo) e il ruolo minimo sulla lavagna e sulla board per crearlo */
const TIPI_LEGAME = { postit: [1, 1, 'editor', 'editor'], voto: [1, 1, 'editor', 'editor'], scheda: [1, 2, 'editor', 'lettore'], lavagna: [0, 2, 'editor', 'editor'], coppia: [0, 0, 'editor', 'editor'] };
const presenza = (v, regola) => regola === 2 || !!v === !!regola;
/* i legami che rispettano una condizione, con i due documenti e il ruolo che la persona (?1) ha su ciascuno */
const legamiDove = (env, uid, cond, ...p) => tutti(env, 'SELECT g.*, l.titolo AS l_titolo, l.eliminato AS l_eliminato, l.modificato AS l_modificato, CASE WHEN l.proprietario = ?1 THEN \'admin\' ELSE ml.ruolo END AS l_ruolo, b.titolo AS b_titolo, b.eliminato AS b_eliminato, b.modificato AS b_modificato, CASE WHEN b.proprietario = ?1 THEN \'admin\' ELSE mb.ruolo END AS b_ruolo ' +
  'FROM legami g JOIN documenti l ON l.id = g.lavagna JOIN documenti b ON b.id = g.board LEFT JOIN membri ml ON ml.documento = l.id AND ml.utente = ?1 LEFT JOIN membri mb ON mb.documento = b.id AND mb.utente = ?1 WHERE ' + cond + ' ORDER BY g.il, g.rowid', uid, ...p);
/* un legame come lo vede una persona: del documento che non può aprire resta solo l'identificativo, con cui può chiedere l'accesso */
const capo = (id, titolo, ruolo, eliminato, modificato) => livello(ruolo) >= 0 ? { id, titolo, ruolo, eliminato: !!eliminato, modificato } : { id, titolo: null, ruolo: null, eliminato: false, modificato: null };
const vistaLegame = (g) => ({ id: g.id, tipo: g.tipo, lavagna: capo(g.lavagna, g.l_titolo, g.l_ruolo, g.l_eliminato, g.l_modificato), oggetto: g.oggetto, board: capo(g.board, g.b_titolo, g.b_ruolo, g.b_eliminato, g.b_modificato), elemento: g.elemento, chi: g.chi, il: g.il, sospeso: !!g.sospeso });
/* a chi ha aperto un documento collegato a questo: gli accessi sono cambiati, le schede chiuse si possono rileggere */
const avvisaLegati = async (c, docId) => avvisaDoc(c, (await tutti(c.env, 'SELECT DISTINCT CASE WHEN lavagna = ?1 THEN board ELSE lavagna END AS id FROM legami WHERE lavagna = ?1 OR board = ?1 LIMIT 20', docId)).map((x) => x.id), 'legami');
/* un documento da scrivere, della app giusta */
async function scriveApp(c, docId, app, minimo) { const x = await scrive(c, docId, minimo); if (x.d.app !== app) throw new Err('app', app === 'iris' ? 'Serve una lavagna di iris' : 'Serve una board di zeno'); return x; }
/* chi ha aperto uno dei documenti viene a sapere che i suoi legami (o le richieste di accesso) sono cambiati. Un avviso che non parte non ferma nulla */
const avvisaDoc = (c, ids, cosa) => Promise.allSettled(Array.from(new Set(ids)).slice(0, CFG.legamiAvvisa).map((id) => avvisa(c, id, cosa)));
/* dopo che in una board sono spariti o tornati elementi o gruppi: i loro legami si sospendono o riprendono */
async function aggiornaSospesi(env, board) {
  const el = (await tutti(env, 'SELECT DISTINCT elemento FROM legami WHERE board = ? AND elemento <> \'\'', board)).map((r) => r.elemento); if (!el.length) return;
  await fai(env, 'UPDATE legami SET sospeso = CASE WHEN elemento IN (SELECT value FROM json_each(?2)) THEN 0 ELSE 1 END WHERE board = ?1 AND elemento <> \'\'', board, JSON.stringify(await stanza(env, board).zVivi(el)));
}
/* documenti uniti da legami, a gruppi: restituisce per ogni documento il nome del suo gruppo (l'identificativo di uno di loro) */
function gruppiDi(legami) {
  const capi = new Map(), radice = (x) => { let r = x; while (capi.has(r) && capi.get(r) !== r) r = capi.get(r); return r; };
  legami.forEach((g) => { [g.lavagna, g.board].forEach((x) => { if (!capi.has(x)) capi.set(x, x); }); const a = radice(g.lavagna), b = radice(g.board); if (a !== b) capi.set(a, b); });
  return new Map(Array.from(capi.keys(), (x) => [x, radice(x)]));
}
const meno = (a, b) => livello(a) <= livello(b) ? a : b;

/* ---------- assistente: conti e tetti ---------- */
/* i costi sono interi, in milionesimi di USD; alle app arrivano in USD. I giorni e i mesi sono quelli del server (UTC) */
const usd = (micro) => micro / 1e6;
const SOMMA_USO = 'ON CONFLICT(giorno, utente, app, modello) DO UPDATE SET richieste = richieste + excluded.richieste, entrata = entrata + excluded.entrata, uscita = uscita + excluded.uscita, costo = costo + excluded.costo';
const scriviImp = (env, k, v, chi) => fai(env, 'INSERT INTO impostazioni (chiave, v, chi, il) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(chiave) DO UPDATE SET v = ?2, chi = ?3, il = ?4', k, v, chi, ora());
async function impostazioni(env) { const r = await uno(env, 'SELECT v FROM impostazioni WHERE chiave = \'assistente\''), v = r ? JSON.parse(r.v) : {}; return Object.assign({}, ASSISTENTE, v, ha(MODELLI, v.modello || '') ? {} : { modello: ASSISTENTE.modello }); }
/* quanto ha speso una persona oggi e nel mese, e quanto tutta la piattaforma nel mese */
async function speso(env, utente) {
  const g = ora().slice(0, 10), m = g.slice(0, 7) + '-01';
  return uno(env, 'SELECT COALESCE(SUM(CASE WHEN utente = ?1 AND giorno = ?2 THEN costo END), 0) AS giorno, COALESCE(SUM(CASE WHEN utente = ?1 THEN costo END), 0) AS mese, COALESCE(SUM(costo), 0) AS totale FROM uso WHERE giorno >= ?3', utente, g, m);
}
/* quale tetto ferma la persona: '' nessuno. Il master non ha tetti */
const pieno = (imp, s, capo) => capo ? '' : usd(s.totale) >= imp.totale ? 'totale' : usd(s.mese) >= imp.mese ? 'mese' : usd(s.giorno) >= imp.giorno ? 'giorno' : '';
const PIENO = { totale: 'L\'assistente ha raggiunto il tetto di spesa del mese per tutti: torna disponibile il primo del mese prossimo', mese: 'Hai raggiunto il tuo tetto di spesa del mese: l\'assistente torna disponibile il primo del mese prossimo', giorno: 'Hai raggiunto il tuo tetto di spesa di oggi: l\'assistente torna disponibile domani' };
const soglia = (imp, s) => SOGLIE.filter((x) => usd(s.totale) >= imp.totale * x / 100).pop() || 0;
/* a 50, 80 e 100 per cento del tetto complessivo il master riceve un'email, una volta per soglia e per mese; lo vede anche nella pagina dei consumi */
async function avvisaSoglia(env) {
  const imp = await impostazioni(env), s = await speso(env, ''), x = soglia(imp, s), mese = ora().slice(0, 7); if (!x) return null;
  const prima = await uno(env, 'SELECT v FROM impostazioni WHERE chiave = ?', 'avviso|' + mese);
  const r = await uno(env, 'INSERT INTO impostazioni (chiave, v, chi, il) VALUES (?1, ?2, \'\', ?3) ON CONFLICT(chiave) DO UPDATE SET v = ?2, il = ?3 WHERE CAST(v AS INTEGER) < ?4 RETURNING v', 'avviso|' + mese, String(x), ora(), x);
  if (!r || env.EMAIL_PROVA === '1' || !env.BREVO_API_KEY) return r ? x : null;
  const it = (n) => n.toFixed(2).replace('.', ','), frase = 'Questo mese l\'assistente di iris e zeno ha speso ' + it(usd(s.totale)) + ' USD, il ' + x + '% o più del tetto di ' + it(imp.totale) + ' USD.' + (x === 100 ? ' Fino al mese prossimo è fermo per tutti, tranne che per chi gestisce la piattaforma.' : ''), coda = 'Consumi e tetti sono in "Gestione piattaforma", scheda "Assistente".';
  let partite = 0; const master = String(env.MASTER || '').split(',').map((v) => v.trim()).filter(Boolean);
  for (const a of master) {
    try { await spedisci(env, a, 'Assistente: raggiunto il ' + x + '% del tetto del mese', { html: pagina('<tr><td style="padding:8px 28px;font-size:15px;line-height:1.5">' + frase + '</td></tr><tr><td style="padding:8px 28px 24px;font-size:14px;line-height:1.5;color:#5E6C76">' + coda + '</td></tr>', mittente(env)), txt: 'nautargo - ' + frase + '\n\n' + coda + '\n\nEmail automatica inviata da ' + mittente(env) + ': non rispondere.' }, 'soglia'); partite++; } catch (e) { if (!(e instanceof Err)) console.error('soglia', e && e.name); }
  }
  /* nessuna email partita: la soglia torna da avvisare, con la prossima richiesta */
  if (master.length && !partite) await fai(env, 'UPDATE impostazioni SET v = ? WHERE chiave = ? AND v = ?', prima ? prima.v : '0', 'avviso|' + mese, String(x));
  return x;
}
/* l'oggetto dell'assistente di una persona */
const aiuto = (env, id) => { const g = env.GIURISDIZIONE, ns = g && g !== 'no' ? env.AIUTO.jurisdiction(g) : env.AIUTO; return ns.get(ns.idFromName(id)); };
/* chi può usare l'assistente: il master sempre, ogni altra persona solo se un master l'ha abilitata (tabella abilitati) */
const NON_ABILITATO = 'L\'assistente non è abilitato per il tuo conto: lo abilita chi gestisce la piattaforma';
const abilitato = async (env, id, capo) => !!capo || !!(await uno(env, 'SELECT 1 AS x FROM abilitati WHERE utente = ?', id));
/* una richiesta all'assistente: qui si controllano persona, abilitazione, ruolo, attivazione e misura; tetti e conto li tiene l'oggetto della persona.
   La risposta è un flusso di righe JSON: { t: 'battito' }, { t: 'avanti', n }, e alla fine { t: 'fine', r } oppure { t: 'errore', codice, messaggio } */
async function assistente(c, corpo) {
  const u = await devoEssere(c), k = stringa(corpo.compito), x = ha(COMPITI, k) ? COMPITI[k] : null, richiesta = stringa(corpo.richiesta).trim(), contenuto = corpo.contenuto;
  /* prima di ogni altra cosa: chi non è abilitato non arriva né al documento né a Claude */
  if (!(await abilitato(c.env, u.id, u.master))) throw new Err('abilitazione', NON_ABILITATO);
  if (!x || !contenuto || typeof contenuto !== 'object') throw new Err('richiesta', 'Richiesta non valida');
  const { d } = await (x.ruolo === 'lettore' ? serve : scrive)(c, stringa(corpo.doc), x.ruolo); if (d.app !== x.app) throw new Err('richiesta', 'Richiesta non valida');
  if (richiesta.length > CFG.richiestaMax) throw new Err('peso', 'La richiesta è troppo lunga: al massimo ' + CFG.richiestaMax + ' caratteri');
  if (JSON.stringify(contenuto).length > CFG.contenutoMax) throw new Err('peso', 'Il contenuto è troppo per una sola richiesta: selezionane una parte');
  const imp = await impostazioni(c.env); if (!c.env.ANTHROPIC_API_KEY || !imp.attivo) throw new Err('config', 'L\'assistente non è attivo su questa piattaforma');
  if (!(await uno(c.env, 'SELECT il FROM consensi WHERE utente = ?', u.id))) throw new Err('consenso', 'Prima di usare l\'assistente va attivato');
  const oggi = /^\d{4}-\d{2}-\d{2}$/.test(stringa(corpo.oggi)) ? corpo.oggi : ora().slice(0, 10), modello = ha(MODELLI, stringa(corpo.modello)) ? corpo.modello : imp.modello;
  return aiuto(c.env, u.id).fetch('https://assistente/', { method: 'POST', body: JSON.stringify({ utente: u.id, capo: !!u.master, app: d.app, compito: k, modello, richiesta, contenuto, oggi }) });
}

const API = {
  /* accesso con la password: un solo errore per conto inesistente, conto senza password e password sbagliata */
  'accesso.entra': async (c, email, chiave, resta) => {
    email = testo(email, 254).toLowerCase(); await freno(c.env.FRENO_ENTRA, ipChiave(c.ip));
    const no = () => new Err('credenziali', 'Email o password non corretti');
    if (!EMAIL_OK.test(email) || !CHIAVE_OK.test(chiave)) throw no();
    /* prima del confronto si legge solo l'impronta: il resto del profilo (che può pesare) dopo, così i tempi non cambiano tra conto vero e inesistente */
    const x = await uno(c.env, 'SELECT id, password FROM profili WHERE email = ?', email);
    if (!(await provaPassword(c, email, chiave, x && x.password))) throw no();
    /* un'impronta nata con un numero di giri diverso da quello di oggi si rinnova al primo accesso riuscito */
    if (x.password.indexOf(CFG.giri + '$') !== 0) await fai(c.env, 'UPDATE profili SET password = ? WHERE id = ?', await nuovaImpronta(chiave), x.id);
    const p = await uno(c.env, 'SELECT * FROM profili WHERE id = ?', x.id); if (!p) throw no();
    await attivaInviti(c, p);
    return apri(c, p, durata(c, resta));
  },
  /* imposta o cambia la password. Quella attuale non serve se il conto non ne ha una, o se la sessione nasce da un codice o da un link
     dell'email negli ultimi 10 minuti (password dimenticata). Chiude le altre sessioni e avvisa per email */
  'accesso.impostaPassword': async (c, chiave, attuale) => {
    const u = await devoEssere(c); await freno(c.env.FRENO_ENTRA, 'u:' + u.id);
    if (!CHIAVE_OK.test(chiave)) throw new Err('password', 'Password non valida');
    const p = await uno(c.env, 'SELECT password FROM profili WHERE id = ?', u.id);
    if (p.password && !(c.s.verifica > 0 && Date.now() - c.s.verifica <= CFG.recenteMin * 60000)) {
      if (!CHIAVE_OK.test(attuale)) throw new Err('credenziali', 'Scrivi la password attuale');
      if (!(await provaPassword(c, u.email, attuale, p.password))) throw new Err('credenziali', 'La password attuale non è corretta');
    }
    await c.env.DB.batch([c.env.DB.prepare('UPDATE profili SET password = ? WHERE id = ?').bind(await nuovaImpronta(chiave), u.id), c.env.DB.prepare('DELETE FROM tentativi WHERE chiave = ?').bind(await chiaveTentativi(u.email))]);
    await chiudi(c.env, 'utente = ?1 AND token <> ?2', u.id, c.s.h);
    const avviso = await avvisaPassword(c, u);
    return Object.assign({ ok: true }, c.env.EMAIL_PROVA === '1' ? { avvisoProva: avviso } : {});
  },
  /* accesso con il codice: scadenza, attesa tra un invio e l'altro, numero massimo di tentativi */
  'accesso.inviaCodice': async (c, email) => {
    email = testo(email, 254).toLowerCase();
    if (!EMAIL_OK.test(email)) throw new Err('email', 'Indirizzo email non valido');
    return mandaCodice(c, email);
  },
  'accesso.verificaCodice': async (c, email, codice, richiesta, resta) => {
    email = testo(email, 254).toLowerCase(); await freno(c.env.FRENO_ACCESSO, c.ip);
    await verificaCodice(c, email, codice, richiesta); return (await entra(c, email, resta)).x;
  },
  'accesso.verificaLink': async (c, token, resta) => {
    await freno(c.env.FRENO_ACCESSO, c.ip);
    /* il link porta il suo segreto e l'indirizzo a cui è stato mandato; la riga si trova con le due impronte insieme, e si consuma in un colpo solo */
    const no = () => new Err('link', 'Il link non è più valido: chiedi un nuovo codice'), m = /^([A-Za-z0-9]{40})((?:[0-9a-f]{2}){3,254})$/.exec(testo(token, 600)); if (!m) throw no();
    let email = ''; try { email = new TextDecoder('utf-8', { fatal: true }).decode(daEsa(m[2])); } catch (e) { /* non è un indirizzo */ }
    if (!EMAIL_OK.test(email) || !(await uno(c.env, 'UPDATE codici SET codice = NULL, link = NULL, inviato = 0 WHERE email = ? AND link = ? AND scade >= ? RETURNING scade', await chiaveCodice(c, email), await sha('link|' + m[1]), Date.now()))) throw no();
    return (await entra(c, email, resta)).x;
  },
  'accesso.utente': (c) => io(c),
  /* un gettone che non vale non chiude nulla (e non costa scritture) */
  'accesso.esci': async (c) => { if (await io(c)) await chiudi(c.env, 'token = ?1', c.s.h); },
  /* chiude tutte le sessioni della persona, su ogni dispositivo (anche questa) */
  'accesso.esciOvunque': async (c) => { const u = await devoEssere(c); await chiudi(c.env, 'utente = ?1', u.id); },
  /* dispositivi collegati: le sessioni aperte della persona, dalla più recente per ultimo uso. Mai il gettone né la sua impronta */
  'accesso.sessioni': async (c) => {
    const u = await devoEssere(c), adesso = Date.now(), data = (ms) => new Date(ms).toISOString();
    /* le sessioni aperte con il Worker della 0.6 e mai più usate ricevono qui il loro identificativo pubblico */
    const [, l] = await c.env.DB.batch([c.env.DB.prepare('UPDATE sessioni SET id = lower(hex(randomblob(16))) WHERE utente = ? AND id = \'\'').bind(u.id),
      c.env.DB.prepare('SELECT id, app, etichetta, creato, visto, persistente FROM sessioni WHERE utente = ? AND scade > ? ORDER BY visto DESC, creato DESC, id').bind(u.id, adesso)]);
    return l.results.map((x) => ({ id: x.id, app: x.app, etichetta: x.etichetta || 'Dispositivo sconosciuto', creata: data(x.creato), ultimoUso: data(x.id === c.s.id ? adesso : x.visto), questa: x.id === c.s.id, persistente: !!x.persistente }))
      .sort((a, b) => a.ultimoUso < b.ultimoUso ? 1 : a.ultimoUso > b.ultimoUso ? -1 : 0);
  },
  'accesso.chiudiSessione': async (c, id) => { const u = await devoEssere(c); if (id) await chiudi(c.env, 'utente = ?1 AND id = ?2', u.id, testo(id, 64)); return { ok: true }; },
  'accesso.esciAltri': async (c) => { const u = await devoEssere(c); return { chiuse: await chiudi(c.env, 'utente = ?1 AND token <> ?2', u.id, c.s.h) }; },
  /* lasciapassare per l'altra app: un gettone monouso che vale 30 secondi, di cui si conserva solo l'impronta */
  'accesso.lasciapassare': async (c, app) => {
    const u = await devoEssere(c); if (!ha(APP, app)) throw new Err('app', 'App sconosciuta');
    await freno(c.env.FRENO_PASSA, 'u:' + u.id);
    const gettone = casuale(48);
    await fai(c.env, 'INSERT INTO lasciapassare (gettone, sessione, utente, app, scade) VALUES (?, ?, ?, ?, ?)', await sha(gettone), c.s.id, u.id, app, Date.now() + CFG.passaSec * 1000);
    return { gettone };
  },
  /* l'app di arrivo apre una sessione nuova per la stessa persona, con la durata di quella di partenza (la breve ne eredita la scadenza) */
  'accesso.usaLasciapassare': async (c, gettone) => {
    await freno(c.env.FRENO_PASSA, 'ip:' + ipChiave(c.ip));
    const no = () => new Err('accesso', 'Passaggio non più valido: accedi di nuovo'), adesso = Date.now(), daOrigine = appDi(c.origine);
    /* il gettone si consuma in un colpo solo, anche quando poi non vale: presentato una volta, non si può ripresentare */
    const l = await uno(c.env, 'DELETE FROM lasciapassare WHERE gettone = ? RETURNING sessione, utente, app, scade', await sha(testo(gettone, 80)));
    if (!l || l.scade < adesso || l.app !== c.app || (daOrigine && daOrigine !== l.app)) throw no();
    /* la sessione di partenza deve valere ancora */
    const r = await uno(c.env, 'SELECT p.*, s.persistente AS s_persistente, s.scade AS s_scade, s.verifica AS s_verifica FROM sessioni s JOIN profili p ON p.id = s.utente WHERE s.id = ? AND s.utente = ? AND s.scade > ?', l.sessione, l.utente, adesso);
    if (!r) throw no();
    return apri(c, r, { persistente: !!r.s_persistente, scade: r.s_scade, verifica: r.s_verifica });
  },

  'profilo.salva': async (c, dati) => {
    const u = await devoEssere(c), nome = dati.nome != null ? testo(dati.nome, 80) : u.nome;
    let avatar = u.avatar;
    if (dati.avatar !== undefined) { avatar = dati.avatar || null; if (avatar && (typeof avatar !== 'string' || avatar.length > 200000 || !/^data:image\//.test(avatar))) throw new Err('avatar', 'Immagine del profilo non valida o troppo grande'); }
    const pref = Object.assign({}, u.preferenze, dati.preferenze && typeof dati.preferenze === 'object' && !Array.isArray(dati.preferenze) ? dati.preferenze : {});
    if (JSON.stringify(pref).length > 4000) throw new Err('preferenze', 'Preferenze troppo grandi');
    await fai(c.env, 'UPDATE profili SET nome = ?, avatar = ?, preferenze = ? WHERE id = ?', nome, avatar, JSON.stringify(pref), u.id);
    return Object.assign({}, u, { nome, avatar, preferenze: pref });
  },
  /* elimina il conto: le partecipazioni, la rubrica, le sessioni e i documenti di cui è titolare, con tutto il contenuto.
     Un documento che ha altri Admin non si cancella: passa all'Admin più anziano nel documento. Non si annulla.
     Il lavoro non dipende dal numero dei documenti: le righe si scrivono tutte insieme, e gli oggetti dei documenti si raggiungono con il giro */
  'profilo.elimina': async (c, conferma) => {
    const u = await devoEssere(c), DB = c.env.DB; if (testo(conferma, 254).toLowerCase() !== u.email) throw new Err('conferma', 'Per eliminare il conto scrivi la tua email');
    const erede = '(SELECT m.utente FROM membri m WHERE m.documento = d.id AND m.ruolo = \'admin\' ORDER BY m.dal, m.rowid LIMIT 1)', MIEI_SOLI = '(SELECT id FROM documenti WHERE proprietario = ?1)';
    const docs = await tutti(c.env, 'SELECT d.id, ' + erede + ' AS erede FROM documenti d WHERE d.proprietario = ?', u.id), passano = docs.filter((d) => d.erede).map((d) => d.id);
    /* prima il contenuto dei documenti che spariscono con il conto: se un oggetto non risponde ci si ferma qui, senza avere cancellato nulla a metà */
    if ((await giro(c.env, docs.filter((d) => !d.erede).map((d) => [d.id, { via: 1 }]))).length) throw new Err('riprova', 'Non riesco a eliminare tutti i documenti in questo momento: riprova tra poco');
    const DA_LI = 15; /* la posizione delle due istruzioni che restituiscono righe: i documenti da cui esce e gli inviti caduti */
    /* una richiesta all'assistente ancora in corso si ferma, e il suo conto si scrive prima di togliere il nome */
    await aiuto(c.env, u.id).fetch('https://assistente/ferma', { method: 'POST' }).catch(() => {});
    const r = await DB.batch([
      /* i documenti con un altro Admin passano a lui: il passaggio resta a registro, e il nuovo titolare esce dall'elenco dei membri */
      DB.prepare('INSERT INTO registro (documento, il, chi, nome, master, azione, dettaglio) SELECT d.id, ?2, ?1, ?3, 0, \'titolare\', \'Conto del titolare eliminato: il documento passa a \' || COALESCE(NULLIF(p.nome, \'\'), p.email, \'Utente\') FROM documenti d JOIN profili p ON p.id = ' + erede + ' WHERE d.proprietario = ?1').bind(u.id, ora(), chiama(u) === 'Utente' ? '' : chiama(u)),
      DB.prepare('UPDATE documenti AS d SET proprietario = ' + erede + ' WHERE d.proprietario = ?1 AND ' + erede + ' IS NOT NULL').bind(u.id),
      DB.prepare('DELETE FROM membri WHERE documento IN (SELECT value FROM json_each(?1)) AND utente = (SELECT proprietario FROM documenti WHERE id = membri.documento)').bind(JSON.stringify(passano)),
      /* quelli rimasti suoi si cancellano con tutte le loro righe */
      ...['file', 'membri', 'inviti', 'collegamenti', 'registro', 'avvii', 'nomi_gruppi', 'avvisi_ignorati', 'richieste'].map((t) => DB.prepare('DELETE FROM ' + t + ' WHERE documento IN ' + MIEI_SOLI).bind(u.id)),
      DB.prepare('DELETE FROM viste WHERE board IN ' + MIEI_SOLI).bind(u.id), DB.prepare('DELETE FROM legami WHERE lavagna IN ' + MIEI_SOLI + ' OR board IN ' + MIEI_SOLI).bind(u.id), DB.prepare('DELETE FROM documenti WHERE proprietario = ?1').bind(u.id),
      /* dai documenti degli altri esce: cadono i link dei suoi inviti, i link creati da lui e gli inviti in attesa mandati da lui */
      DB.prepare('SELECT documento FROM membri WHERE utente = ?').bind(u.id),
      DB.prepare('DELETE FROM inviti WHERE (tipo = \'email\' AND email = ?1) OR (da = ?2 AND usato IS NULL) RETURNING codice, documento').bind(u.email, u.id),
      DB.prepare('DELETE FROM membri WHERE utente = ?').bind(u.id), DB.prepare('DELETE FROM contatti WHERE proprietario = ?').bind(u.id),
      DB.prepare('DELETE FROM viste WHERE utente = ?').bind(u.id), DB.prepare('DELETE FROM tentativi WHERE chiave = ?').bind(await chiaveTentativi(u.email)),
      DB.prepare('DELETE FROM nomi_gruppi WHERE utente = ?').bind(u.id), DB.prepare('DELETE FROM avvisi_ignorati WHERE utente = ?1 OR persona = ?1').bind(u.id), DB.prepare('DELETE FROM richieste WHERE utente = ?').bind(u.id),
      /* i consumi dell'assistente restano nei totali della piattaforma, senza più dire di chi erano */
      DB.prepare('INSERT INTO uso (giorno, utente, app, modello, richieste, entrata, uscita, costo) SELECT giorno, \'\', app, modello, richieste, entrata, uscita, costo FROM uso WHERE utente = ? ' + SOMMA_USO).bind(u.id), DB.prepare('DELETE FROM uso WHERE utente = ?').bind(u.id), DB.prepare('DELETE FROM consensi WHERE utente = ?').bind(u.id), DB.prepare('DELETE FROM abilitati WHERE utente = ?').bind(u.id),
      DB.prepare('DELETE FROM codici WHERE email = ?').bind(await chiaveCodice(c, u.email)), DB.prepare('DELETE FROM profili WHERE id = ?').bind(u.id)
    ]);
    await chiudi(c.env, 'utente = ?1', u.id);
    /* chi è collegato ai documenti toccati lo viene a sapere; gli ospiti che leggevano dai link caduti vengono scollegati */
    const [usciti, caduti] = r.slice(DA_LI, DA_LI + 2);
    const perDoc = new Map(usciti.results.map((m) => [m.documento, { ruoli: 1, tab: c.tab }]).concat(passano.map((id) => [id, { ruoli: 1, tab: c.tab }])));
    caduti.results.forEach((x) => { const k = perDoc.get(x.documento) || { ruoli: 1, tab: c.tab }; k.fuori = (k.fuori || []).concat(x.codice); perDoc.set(x.documento, k); });
    await giro(c.env, Array.from(perDoc));
  },
  /* si vedono per intero solo le persone con cui si condivide un documento e i contatti in rubrica;
     di un identificativo noto ma estraneo tornano solo nome e immagine, mai l'email */
  'profilo.leggi': async (c, ids) => {
    const u = await io(c), o = {};
    if (!u) {
      /* l'ospite vede nome e immagine dei soli collaboratori del documento che sta leggendo, mai le email */
      if (c.token || !c.lettura) return o; const g = await ospite(c);
      (await tutti(c.env, 'SELECT id, nome, avatar FROM profili WHERE id = (SELECT proprietario FROM documenti WHERE id = ?1) OR id IN (SELECT utente FROM membri WHERE documento = ?1) ORDER BY id', g.doc)).forEach((p) => { o[p.id] = { id: p.id, nome: p.nome || 'Utente', avatar: p.avatar || null }; });
      if (!Array.isArray(ids)) return o; const out = {}; ids.filter((x) => typeof x === 'string').slice(0, 90).forEach((id) => { if (ha(o, id)) out[id] = o[id]; }); return out;
    }
    /* l'email si vede solo per sé, per i propri contatti e per le persone dei documenti di cui si è Admin; degli altri collaboratori solo nome e immagine */
    const AMMINISTRO = '(SELECT id FROM documenti WHERE proprietario = ?1 UNION SELECT documento FROM membri WHERE utente = ?1 AND ruolo = \'admin\')';
    const noti = await tutti(c.env, 'SELECT id, email, nome, avatar, (id = ?1 OR email IN (SELECT email FROM contatti WHERE proprietario = ?1) OR id IN (SELECT utente FROM membri WHERE documento IN ' + AMMINISTRO + ') OR id IN (SELECT proprietario FROM documenti WHERE id IN ' + AMMINISTRO + ')) AS vedo FROM profili WHERE id = ?1 OR id IN (SELECT proprietario FROM documenti WHERE id IN ' + MIEI + ') OR id IN (SELECT utente FROM membri WHERE documento IN ' + MIEI + ') OR email IN (SELECT email FROM contatti WHERE proprietario = ?1) ORDER BY id', u.id);
    noti.forEach((p) => { o[p.id] = p.vedo ? { id: p.id, nome: p.nome || p.email, email: p.email, avatar: p.avatar || null } : { id: p.id, nome: p.nome || 'Utente', avatar: p.avatar || null }; });
    if (!Array.isArray(ids)) return o;
    ids = ids.filter((x) => typeof x === 'string').slice(0, 90);
    const altri = ids.filter((id) => !o[id]), out = {};
    if (altri.length) (await tutti(c.env, 'SELECT id, nome, avatar FROM profili WHERE id IN (' + altri.map(() => '?').join(',') + ') ORDER BY id', ...altri)).forEach((p) => { o[p.id] = { id: p.id, nome: p.nome || 'Utente', avatar: p.avatar || null }; });
    ids.forEach((id) => { if (o[id]) out[id] = o[id]; });
    return out;
  },

  'rubrica.elenca': async (c) => {
    const u = await devoEssere(c);
    /* il legame con il profilo compare solo se c'è già un documento in comune: la rubrica non dice chi è iscritto */
    return tutti(c.env, 'SELECT k.id, k.proprietario, k.email, k.nome, k.creato, p.id AS utente, COALESCE(p.nome, \'\') AS nomeProfilo FROM contatti k LEFT JOIN profili p ON p.email = k.email AND (p.id IN (SELECT proprietario FROM documenti WHERE id IN ' + MIEI + ') OR p.id IN (SELECT utente FROM membri WHERE documento IN ' + MIEI + ')) WHERE k.proprietario = ?1 ORDER BY lower(k.nome), k.email', u.id);
  },
  'rubrica.aggiungi': async (c, dati) => {
    const u = await devoEssere(c), email = testo(dati.email, 254).toLowerCase();
    if (!EMAIL_OK.test(email)) throw new Err('email', 'Indirizzo email non valido');
    if (email === u.email) throw new Err('email', 'È il tuo indirizzo');
    if ((await uno(c.env, 'SELECT COUNT(*) AS n FROM contatti WHERE proprietario = ?', u.id)).n >= CFG.contattiMax) throw new Err('limite', 'La rubrica è piena');
    const k = { id: uid(), proprietario: u.id, email, nome: testo(dati.nome, 80) || email.split('@')[0], creato: ora() };
    const r = await fai(c.env, 'INSERT INTO contatti (id, proprietario, email, nome, creato) VALUES (?, ?, ?, ?, ?) ON CONFLICT(proprietario, email) DO NOTHING', k.id, k.proprietario, k.email, k.nome, k.creato);
    if (!r.meta.changes) throw new Err('doppio', 'Contatto già in rubrica');
    return k;
  },
  'rubrica.rimuovi': async (c, id) => { const u = await devoEssere(c); await fai(c.env, 'DELETE FROM contatti WHERE id = ? AND proprietario = ?', id, u.id); },

  'documenti.elenca': async (c, app) => {
    const u = await devoEssere(c), filtro = 'd.app = ?2 AND (d.proprietario = ?1 OR m.utente IS NOT NULL)', unione = 'FROM documenti d LEFT JOIN membri m ON m.documento = d.id AND m.utente = ?1 WHERE ' + filtro;
    const [docs, mem] = await c.env.DB.batch([
      c.env.DB.prepare('SELECT d.*, m.ruolo AS m_ruolo ' + unione + ' ORDER BY d.modificato DESC, d.id').bind(u.id, app),
      c.env.DB.prepare('SELECT x.documento, x.utente FROM membri x WHERE x.documento IN (SELECT d.id ' + unione + ') ORDER BY x.dal, x.rowid').bind(u.id, app)
    ]);
    const perDoc = {}; mem.results.forEach((m) => { (perDoc[m.documento] = perDoc[m.documento] || []).push(m.utente); });
    return docs.results.filter((d) => d.proprietario === u.id || livello(d.m_ruolo) >= 0).map((d) => Object.assign(documento(d, d.proprietario === u.id ? 'admin' : d.m_ruolo, u.id), { membri: [d.proprietario].concat(perDoc[d.id] || []) }));
  },
  /* l'ospite che ha solo il codice del suo link non conosce l'identificativo: senza identificativo riceve il documento del suo codice (e solo quello) */
  'documenti.apri': async (c, id) => (!c.token && c.lettura && (id === null || id === '') ? await ospite(c) : await legge(c, stringa(id))).d,
  /* avvio (facoltativo): il template o il modello con cui il documento parte. Lo applica l'app a cui appartiene, alla prima apertura */
  'documenti.crea': async (c, app, titolo, avvio) => {
    const u = await devoEssere(c); if (!ha(APP, app)) throw new Err('app', 'App sconosciuta');
    if ((await uno(c.env, 'SELECT COUNT(*) AS n FROM documenti WHERE proprietario = ?', u.id)).n >= CFG.docMax) throw new Err('limite', 'Hai raggiunto il numero massimo di documenti');
    const d = { id: uid(), app, titolo: testo(titolo, 200) || 'Senza titolo', descrizione: '', proprietario: u.id, creato: ora(), modificato: ora(), eliminato: null };
    await fai(c.env, 'INSERT INTO documenti (id, app, titolo, descrizione, proprietario, creato, modificato, eliminato) VALUES (?, ?, ?, \'\', ?, ?, ?, NULL)', d.id, d.app, d.titolo, d.proprietario, d.creato, d.modificato);
    if (/^[A-Za-z0-9_-]{1,40}(\/[A-Za-z0-9_-]{1,40})?$/.test(avvio)) await fai(c.env, 'INSERT OR REPLACE INTO avvii (documento, v) VALUES (?, ?)', d.id, avvio);
    return Object.assign(d, { lettura: true, ruolo: 'admin', titolare: true });
  },
  /* il contenuto con cui il documento deve partire, una volta sola: chi lo riceve lo scrive. Nulla se non ce n'è (o se è già stato preso) */
  'documenti.avvio': async (c, id) => { const { d } = await scrive(c, id, 'editor'), r = await uno(c.env, 'DELETE FROM avvii WHERE documento = ? RETURNING v', d.id); return r ? r.v : null; },
  'documenti.rinomina': async (c, id, titolo) => { const { d } = await scrive(c, id, 'editor'); await fai(c.env, 'UPDATE documenti SET titolo = ?, modificato = ? WHERE id = ?', testo(titolo, 200) || d.titolo, ora(), d.id); await avvisa(c, d.id, 'documenti'); },
  'documenti.descrivi': async (c, id, t) => { const { d } = await scrive(c, id, 'editor'); await fai(c.env, 'UPDATE documenti SET descrizione = ?, modificato = ? WHERE id = ?', testo(t, 2000), ora(), d.id); await avvisa(c, d.id, 'documenti'); },
  'documenti.tocca': async (c, id) => { const { d } = await serve(c, id, 'editor'); if (!d.eliminato) await tocca(c, d.id); },
  /* cestino: lo usano gli Admin. Nel cestino il documento non si legge più con i link e non si modifica: lo viene a sapere anche l'oggetto del
     documento, che scollega gli ospiti e da quel momento rifiuta le modifiche in tempo reale, anche sulle connessioni già aperte */
  'documenti.elimina': async (c, id) => { const { u, d } = await serve(c, id, 'admin'); await fai(c.env, 'UPDATE documenti SET eliminato = ? WHERE id = ?', ora(), d.id); await stanza(c.env, d.id).cestino(true, u.id, c.tab); },
  'documenti.ripristina': async (c, id) => { const { u, d } = await serve(c, id, 'admin'); await fai(c.env, 'UPDATE documenti SET eliminato = NULL WHERE id = ?', d.id); await stanza(c.env, d.id).cestino(false, u.id, c.tab); },
  /* eliminazione definitiva, solo dal cestino e solo per il titolare (o il master): cancella il documento con contenuto, file, membri, inviti e registro.
     Non si annulla. Se a eliminare è il master in veste di master, il registro del documento resta, con una riga in più che dice chi lo ha eliminato */
  'documenti.distruggi': async (c, id) => {
    const { u, d, capo, veste } = await gestisce(c, id, 'admin'); if (!capo) throw new Err('permesso', 'Solo il titolare può eliminare per sempre il documento');
    if (!d.eliminato) throw new Err('cestino', 'Prima sposta il documento nel cestino'); await distruggi(c.env, d, veste ? u : null);
  },

  /* condivisione. Chi può fare cosa: l'Admin invita con ogni ruolo, cambia e toglie Editor e Lettori, ritira ogni invito, gestisce link e lettura;
     solo il titolare (o il master) tocca gli altri Admin e cede il documento; l'Editor invita come Editor o Lettore e ritira solo i propri inviti;
     il Lettore non invita. Ogni azione resta nel registro del documento */
  'condivisione.membri': async (c, docId) => {
    const { u, r, d } = await gestisce(c, docId, 'lettore'), tutto = r === 'admin', adesso = Date.now();
    const scheda = (p, ruolo, tit) => Object.assign({ utente: p.id, nome: p.nome || p.email || '?', email: p.email, avatar: p.avatar || null, ruolo }, tit ? { titolare: true } : {});
    const [prop, mem, inv] = await c.env.DB.batch([
      c.env.DB.prepare('SELECT id, nome, email, avatar FROM profili WHERE id = ?').bind(d.proprietario),
      c.env.DB.prepare('SELECT p.id, p.nome, p.email, p.avatar, m.ruolo FROM membri m JOIN profili p ON p.id = m.utente WHERE m.documento = ? ORDER BY m.dal, m.rowid').bind(d.id),
      c.env.DB.prepare('SELECT i.codice, i.email, i.ruolo, i.da, i.creato, i.inviato, i.invii, p.nome AS da_nome, p.email AS da_email FROM inviti i LEFT JOIN profili p ON p.id = i.da WHERE i.documento = ? AND i.tipo = \'email\' AND i.usato IS NULL ORDER BY i.creato, i.rowid').bind(d.id)
    ]);
    /* le email delle persone e tutti gli inviti li vedono solo gli Admin; l'Editor vede i soli inviti mandati da lui; ciascuno vede comunque la propria email */
    const vista = (x) => tutto || x.utente === u.id ? x : Object.assign(x, { email: undefined, nome: x.nome === x.email ? 'Utente' : x.nome });
    const miei = inv.results.filter((i) => tutto || (r === 'editor' && i.da === u.id)), chiavi = await Promise.all(miei.map((i) => coppia(d.id, i.email))), ultimo = {};
    /* da quando si può inviare di nuovo: 24 ore dopo l'ultima email partita verso quell'indirizzo per questo documento */
    if (chiavi.length) (await tutti(c.env, 'SELECT chiave, il FROM inviti_spediti WHERE chiave IN (' + chiavi.map(() => '?').join(',') + ')', ...chiavi)).forEach((x) => { ultimo[x.chiave] = x.il; });
    const invito = (i, n) => ({ invito: i.codice, nome: i.email, email: i.email, ruolo: i.ruolo, inAttesa: true, da: { utente: i.da || null, nome: i.da_nome || (tutto || i.da === u.id ? i.da_email : null) || 'Utente' }, inviato: i.inviato || null, invii: i.invii,
      rinviabile: new Date(Math.max(Date.parse(i.inviato) || 0, ultimo[chiavi[n]] || 0) ? Math.max(Date.parse(i.inviato) || 0, ultimo[chiavi[n]] || 0) + CFG.rinvioOre * 3600000 : Math.min(Date.parse(i.creato) || adesso, adesso)).toISOString(), mio: i.da === u.id });
    return prop.results.map((p) => vista(scheda(p, 'admin', true))).concat(mem.results.filter((p) => livello(p.ruolo) >= 0).map((p) => vista(scheda(p, p.ruolo))), miei.map(invito));
  },
  'condivisione.invita': async (c, docId, email, ruolo) => {
    const { u, r, d, veste, vero } = await gestisce(c, docId, 'editor'); email = testo(email, 254).toLowerCase();
    if (!EMAIL_OK.test(email)) throw new Err('email', 'Indirizzo email non valido');
    if (!RUOLI.includes(ruolo)) throw new Err('ruolo', 'Ruolo non valido');
    if (r === 'editor' && ruolo === 'admin') throw new Err('ruolo', 'Un Editor può invitare solo come Editor o Lettore');
    /* il master che non è nel documento si aggiunge da solo, per poterne aprire il contenuto: nessuna email, e l'aggiunta resta a registro */
    if (veste && !vero && email === u.email) {
      await mettiMembro(c.env, d.id, u.id, ruolo).run(); await annota(c.env, d.id, u, 1, 'entra', 'Aggiunta al documento come ' + NOME_RUOLO[ruolo] + ', in veste di master');
      await ruoliCambiati(c, d.id); return { diretto: true, inviata: false };
    }
    if (d.eliminato) throw new Err('cestino', 'Il documento è nel cestino: ripristinalo per invitare');
    await contaInvito(c, u);
    const giaDentro = () => new Err('esiste', 'È già nel documento');
    const p = await uno(c.env, 'SELECT p.id, p.nome, p.email, m.ruolo AS m_ruolo FROM profili p LEFT JOIN membri m ON m.utente = p.id AND m.documento = ?2 WHERE p.email = ?1', email, d.id);
    if (p && (p.id === d.proprietario || livello(p.m_ruolo) >= livello(ruolo))) throw giaDentro();
    if (p && livello(p.m_ruolo) >= 0) {
      /* è già nel documento con un ruolo più basso: l'invito vale come cambio di ruolo, per chi quel cambio lo può fare */
      if (r !== 'admin') throw new Err('esiste', 'È già nel documento con un altro ruolo: lo può cambiare un Admin');
      await fai(c.env, 'UPDATE membri SET ruolo = ? WHERE documento = ? AND utente = ?', ruolo, d.id, p.id);
      await annota(c.env, d.id, u, veste, 'ruolo', 'Ruolo di ' + chiama(p) + ': da ' + NOME_RUOLO[p.m_ruolo] + ' a ' + NOME_RUOLO[ruolo]); await ruoliCambiati(c, d.id); return { diretto: true, inviata: false };
    }
    const es = p ? null : await uno(c.env, 'SELECT codice, ruolo, da, invii FROM inviti WHERE documento = ? AND tipo = \'email\' AND email = ? AND usato IS NULL', d.id, email), presto = await attesaInvito(c.env, d.id, email);
    /* un invito in attesa lo tocca chi lo ha mandato oppure un Admin. Stesso ruolo: è un nuovo invio, non prima di 24 ore */
    if (es && r !== 'admin' && es.da !== u.id) throw new Err('esiste', 'Questa persona è già stata invitata');
    if (es && es.ruolo === ruolo && presto) throw troppoPresto(presto);
    if (!p && !es && (await uno(c.env, 'SELECT COUNT(*) AS n FROM inviti WHERE documento = ? AND usato IS NULL', d.id)).n >= CFG.invitiMax) throw new Err('limite', 'Troppi inviti in attesa su questo documento');
    /* alla stessa coppia documento e indirizzo va al massimo un'email ogni 24 ore: prima, l'invito vale lo stesso ma l'email non parte */
    const x = presto ? { inviata: false, token: null, link: null, lettura: null, inviato: null } : await linkInvito(c, u, d, email, ruolo);
    /* chi cambia il ruolo di un invito in attesa ne risponde da quel momento: l'invito risulta mandato da lui */
    const da = es && es.ruolo === ruolo ? es.da : u.id;
    if (es && !x.inviata) await fai(c.env, 'UPDATE inviti SET ruolo = ?, da = ? WHERE codice = ?', ruolo, da, es.codice);
    else await c.env.DB.batch([
      c.env.DB.prepare('DELETE FROM inviti WHERE documento = ? AND tipo = \'email\' AND email = ?').bind(d.id, email)].concat(
      p ? [mettiMembro(c.env, d.id, p.id, ruolo)] : [],
      /* per chi ha già un conto la riga serve solo a far valere il link dell'email: senza email non serve */
      p && !x.inviata ? [] : [c.env.DB.prepare('INSERT INTO inviti (codice, tipo, documento, email, ruolo, creato, scadenza, usato, link, lettura, da, inviato, invii) VALUES (?, \'email\', ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)').bind(es ? es.codice : casuale(16), d.id, email, ruolo, ora(), p ? ora() : null, x.link, x.lettura, da, x.inviato, (es ? es.invii : 0) + (x.inviata ? 1 : 0))]));
    /* con il link nuovo quello di prima non vale più, nemmeno per chi lo stava usando per leggere */
    if (es && x.inviata) await stanza(c.env, d.id).ospitiFuori([es.codice]);
    await annota(c.env, d.id, u, veste, 'invita', 'Invito a ' + email + ' come ' + NOME_RUOLO[ruolo] + (x.inviata ? '' : ', senza email'));
    await ruoliCambiati(c, d.id); return Object.assign({ diretto: !!p, inviata: x.inviata }, provaInvito(c, x));
  },
  /* manda di nuovo l'email di un invito in attesa, con un link nuovo (quello di prima non vale più): chi lo ha mandato oppure un Admin, non prima di 24 ore */
  'condivisione.rinvia': async (c, docId, invito, prova) => {
    const { u, r, d, veste } = await gestisce(c, docId, 'editor');
    const i = await uno(c.env, 'SELECT codice, email, ruolo, da FROM inviti WHERE codice = ? AND documento = ? AND tipo = \'email\' AND usato IS NULL', testo(invito, 80), d.id);
    if (!i || (r !== 'admin' && i.da !== u.id)) throw new Err(i ? 'permesso' : 'assente', i ? 'Puoi inviare di nuovo solo gli inviti mandati da te' : 'Invito non trovato');
    if (d.eliminato) throw new Err('cestino', 'Il documento è nel cestino: ripristinalo per invitare');
    /* solo in modalità prova l'attesa di 24 ore si può saltare, per provare il nuovo invio */
    const presto = c.env.EMAIL_PROVA === '1' && prova && typeof prova === 'object' && prova.senzaAttesa === true ? 0 : await attesaInvito(c.env, d.id, i.email); if (presto) throw troppoPresto(presto);
    await contaInvito(c, u);
    const x = await linkInvito(c, u, d, i.email, i.ruolo);
    if (x.inviata) {
      await fai(c.env, 'UPDATE inviti SET link = ?, lettura = ?, inviato = ?, invii = invii + 1 WHERE codice = ? AND usato IS NULL', x.link, x.lettura, x.inviato, i.codice);
      await stanza(c.env, d.id).ospitiFuori([i.codice]); await annota(c.env, d.id, u, veste, 'invita', 'Invito a ' + i.email + ' inviato di nuovo'); await ruoliCambiati(c, d.id);
    }
    return Object.assign({ inviata: x.inviata }, provaInvito(c, x));
  },
  'condivisione.cambiaRuolo': async (c, docId, utente, ruolo) => {
    const { u, d, capo, veste } = await gestisce(c, docId, 'admin'); if (!RUOLI.includes(ruolo)) throw new Err('ruolo', 'Ruolo non valido');
    if (utente === d.proprietario) throw new Err('permesso', 'Il ruolo del titolare non si cambia: il documento si cede');
    const m = await uno(c.env, 'SELECT m.ruolo, p.nome, p.email FROM membri m LEFT JOIN profili p ON p.id = m.utente WHERE m.documento = ? AND m.utente = ?', d.id, utente);
    if (!m) throw new Err('assente', 'Questa persona non è nel documento');
    /* gli Admin non si declassano tra loro: lo fa solo il titolare (o il master) */
    if (m.ruolo === 'admin' && !capo) throw new Err('permesso', 'Solo il titolare può cambiare il ruolo di un Admin');
    if (m.ruolo === ruolo) return;
    /* la condizione sul ruolo di partenza chiude la gara con un cambio contemporaneo */
    const x = await fai(c.env, 'UPDATE membri SET ruolo = ?1 WHERE documento = ?2 AND utente = ?3 AND ruolo = ?4', ruolo, d.id, utente, m.ruolo);
    if (!x.meta.changes) throw new Err('permesso', 'Il ruolo è appena cambiato: riprova');
    if (livello(ruolo) < livello(m.ruolo)) await ritira(c.env, d.id, utente, ruolo === 'editor' ? 'editor' : 'niente');
    await annota(c.env, d.id, u, veste, 'ruolo', 'Ruolo di ' + chiama(m) + ': da ' + (NOME_RUOLO[m.ruolo] || m.ruolo) + ' a ' + NOME_RUOLO[ruolo]); await ruoliCambiati(c, d.id);
  },
  /* cede il documento: l'altra persona, già Admin o Editor, ne diventa titolare e chi cede resta Admin. Solo il titolare (o il master).
     Il documento conta da subito sullo spazio e sul numero di documenti del nuovo titolare */
  'condivisione.cedi': async (c, docId, utente) => {
    const { u, d, capo, veste } = await gestisce(c, docId, 'admin');
    if (!capo) throw new Err('permesso', 'Solo il titolare può cedere il documento');
    if (utente === d.proprietario) throw new Err('esiste', 'È già il titolare');
    const m = await uno(c.env, 'SELECT m.ruolo, p.nome, p.email FROM membri m JOIN profili p ON p.id = m.utente WHERE m.documento = ? AND m.utente = ?', d.id, utente);
    if (!m || livello(m.ruolo) < livello('editor')) throw new Err('permesso', 'Il documento si cede a un Admin o a un Editor del documento');
    if ((await uno(c.env, 'SELECT COUNT(*) AS n FROM documenti WHERE proprietario = ?', utente)).n >= CFG.docMax) throw new Err('limite', 'Questa persona ha già il numero massimo di documenti');
    const peso = await uno(c.env, 'SELECT COALESCE(SUM(CASE WHEN x.id = ?2 THEN f.dimensione END), 0) AS suo, COALESCE(SUM(CASE WHEN x.proprietario = ?1 THEN f.dimensione END), 0) AS loro FROM file f JOIN documenti x ON x.id = f.documento WHERE x.id = ?2 OR x.proprietario = ?1', utente, d.id);
    if (peso.suo + peso.loro > CFG.fileUtenteMax) throw new Err('limite', 'Questa persona non ha spazio per i file del documento');
    /* tutto insieme, e solo se il titolare e il ruolo dell'altro sono ancora quelli: chi cede diventa Admin tra i membri, il nuovo titolare ne esce */
    const vecchio = await uno(c.env, 'SELECT nome, email FROM profili WHERE id = ?', d.proprietario);
    const x = await c.env.DB.batch([
      c.env.DB.prepare('UPDATE documenti SET proprietario = ?2, modificato = ?4 WHERE id = ?1 AND proprietario = ?3 AND EXISTS (SELECT 1 FROM membri WHERE documento = ?1 AND utente = ?2 AND ruolo IN (\'admin\', \'editor\'))').bind(d.id, utente, d.proprietario, ora()),
      c.env.DB.prepare('INSERT INTO membri (documento, utente, ruolo, dal) SELECT ?1, ?3, \'admin\', ?4 WHERE EXISTS (SELECT 1 FROM documenti WHERE id = ?1 AND proprietario = ?2) ON CONFLICT(documento, utente) DO UPDATE SET ruolo = \'admin\'').bind(d.id, utente, d.proprietario, d.creato),
      c.env.DB.prepare('DELETE FROM membri WHERE documento = ?1 AND utente = (SELECT proprietario FROM documenti WHERE id = ?1)').bind(d.id)
    ]);
    if (!x[0].meta.changes) throw new Err('permesso', 'Il documento è appena cambiato: riprova');
    await annota(c.env, d.id, u, veste, 'cedi', veste ? 'Documento passato da ' + chiama(vecchio) + ' a ' + chiama(m) : 'Documento ceduto a ' + chiama(m)); await ruoliCambiati(c, d.id);
  },
  'condivisione.rimuovi': async (c, docId, utente, invito) => {
    const { u, r, d, capo, veste } = await gestisce(c, docId, invito ? 'editor' : 'admin');
    if (invito) {
      /* un invito in attesa lo ritira chi lo ha mandato oppure un Admin */
      const i = await uno(c.env, 'SELECT codice, email, da FROM inviti WHERE codice = ? AND documento = ? AND tipo = \'email\' AND usato IS NULL', testo(invito, 80), d.id); if (!i) return;
      if (r !== 'admin' && i.da !== u.id) throw new Err('permesso', 'Puoi ritirare solo gli inviti mandati da te');
      await fai(c.env, 'DELETE FROM inviti WHERE codice = ? AND documento = ?', i.codice, d.id); await stanza(c.env, d.id).ospitiFuori([i.codice]);
      await annota(c.env, d.id, u, veste, 'rimuovi', 'Invito a ' + i.email + ' ritirato');
    } else {
      if (utente === d.proprietario) throw new Err('permesso', 'Il titolare non si toglie dal documento');
      const m = await uno(c.env, 'SELECT m.ruolo, p.nome, p.email FROM membri m LEFT JOIN profili p ON p.id = m.utente WHERE m.documento = ? AND m.utente = ?', d.id, utente); if (!m) return;
      if (m.ruolo === 'admin' && !capo) throw new Err('permesso', 'Solo il titolare può togliere un Admin');
      const x = await fai(c.env, 'DELETE FROM membri WHERE documento = ? AND utente = ? AND ruolo = ?', d.id, utente, m.ruolo); if (!x.meta.changes) throw new Err('permesso', 'Il ruolo è appena cambiato: riprova');
      await ritira(c.env, d.id, utente, 'niente', m.email); await annota(c.env, d.id, u, veste, 'rimuovi', chiama(m) + ' non è più nel documento');
    }
    await ruoliCambiati(c, d.id);
  },
  /* chiunque tranne il titolare può uscire da solo da un documento */
  'condivisione.esci': async (c, docId) => {
    const { u, d, titolare } = await serve(c, docId, 'lettore'); if (titolare) throw new Err('permesso', 'Il titolare non può uscire dal documento: prima lo cede');
    await fai(c.env, 'DELETE FROM membri WHERE documento = ? AND utente = ?', d.id, u.id); await ritira(c.env, d.id, u.id, u.master ? 'tutto' : 'niente', u.email);
    await annota(c.env, d.id, u, 0, 'rimuovi', 'Uscita dal documento'); await ruoliCambiati(c, d.id);
  },
  /* link con ruolo: li creano gli Admin, portano a Lettore o Editor chi li apre da collegato */
  'condivisione.creaLink': async (c, docId, ruolo, giorni) => {
    const { u, d, veste } = await gestisce(c, docId, 'admin'); if (!RUOLI_LINK.includes(ruolo)) throw new Err('ruolo', 'Ruolo non valido');
    if (d.eliminato) throw new Err('cestino', 'Il documento è nel cestino: ripristinalo per creare un link');
    if ((await uno(c.env, 'SELECT COUNT(*) AS n FROM inviti WHERE documento = ? AND usato IS NULL', d.id)).n >= CFG.invitiMax) throw new Err('limite', 'Troppi inviti in attesa su questo documento');
    giorni = Math.max(0, Math.min(365, Math.floor(giorni)));
    const i = { codice: casuale(24), tipo: 'link', documento: d.id, ruolo, creato: ora(), scadenza: giorni ? new Date(Date.now() + giorni * 86400000).toISOString() : null, usato: null };
    await fai(c.env, 'INSERT INTO inviti (codice, tipo, documento, email, ruolo, creato, scadenza, usato, da) VALUES (?, \'link\', ?, NULL, ?, ?, ?, NULL, ?)', i.codice, i.documento, i.ruolo, i.creato, i.scadenza, u.id);
    await annota(c.env, d.id, u, veste, 'link', 'Link con ruolo ' + NOME_RUOLO[ruolo] + ' creato' + (giorni ? ', valido ' + giorni + ' giorni' : ''));
    return i;
  },
  /* i link del documento, con chi li ha creati e un identificativo pubblico (che non è il codice). Al master che non è nel documento il codice
     non arriva: con il codice di un link leggerebbe o entrerebbe senza essersi aggiunto. Vede che il link esiste, e lo può revocare */
  'condivisione.links': async (c, docId) => {
    const { d, veste, vero } = await gestisce(c, docId, 'admin'), celato = !!veste && !vero;
    const l = await tutti(c.env, 'SELECT i.codice, i.tipo, i.documento, i.ruolo, i.creato, i.scadenza, i.usato, i.da, p.nome AS da_nome, p.email AS da_email FROM inviti i LEFT JOIN profili p ON p.id = i.da WHERE i.documento = ? AND i.tipo IN (\'link\', \'lettura\') ORDER BY i.creato, i.rowid', d.id);
    return Promise.all(l.map(async (i) => ({ id: await idLink(i.codice), codice: celato ? null : i.codice, tipo: i.tipo, documento: i.documento, ruolo: i.ruolo, creato: i.creato, scadenza: i.scadenza, usato: i.usato, da: { utente: i.da || null, nome: i.da_nome || i.da_email || 'Utente' } })));
  },
  /* revoca un link: con il suo codice, oppure (per chi il codice non lo vede) con il documento e l'identificativo pubblico del link */
  'condivisione.revocaLink': async (c, codice, docId) => {
    await devoEssere(c); codice = testo(codice, 80); let g = null, i = null;
    if (docId) { g = await gestisce(c, docId, 'admin'); for (const x of await tutti(c.env, 'SELECT codice, documento, tipo, ruolo FROM inviti WHERE documento = ? AND tipo IN (\'link\', \'lettura\') ORDER BY creato, rowid', g.d.id)) { if (x.codice === codice || await idLink(x.codice) === codice) { i = x; break; } } }
    else i = await uno(c.env, 'SELECT codice, documento, tipo, ruolo FROM inviti WHERE codice = ? AND tipo IN (\'link\', \'lettura\')', codice);
    if (!i) return; g = g || await gestisce(c, i.documento, 'admin');
    await fai(c.env, 'DELETE FROM inviti WHERE codice = ? AND tipo IN (\'link\', \'lettura\')', i.codice);
    if (i.tipo === 'lettura') await stanza(c.env, i.documento).ospitiFuori([i.codice]);
    await annota(c.env, i.documento, g.u, g.veste, 'revoca', i.tipo === 'lettura' ? 'Link di lettura revocato' : 'Link con ruolo ' + (NOME_RUOLO[i.ruolo] || i.ruolo) + ' revocato');
  },
  /* chi apre un link con ruolo da collegato entra nel documento con quel ruolo. Se è un master, l'ingresso porta il suo segno come ogni altro suo ingresso */
  'condivisione.usaLink': async (c, codice) => {
    const u = await devoEssere(c), i = await uno(c.env, 'SELECT i.documento, i.ruolo, i.scadenza, d.proprietario FROM inviti i JOIN documenti d ON d.id = i.documento WHERE i.codice = ? AND i.tipo = \'link\'', testo(codice, 80));
    if (!i || !RUOLI_LINK.includes(i.ruolo)) throw new Err('link', 'Link non valido o revocato');
    if (i.scadenza && new Date(i.scadenza) < new Date()) throw new Err('scaduto', 'Il link è scaduto');
    if (i.proprietario !== u.id) {
      const m = await uno(c.env, 'SELECT ruolo FROM membri WHERE documento = ? AND utente = ?', i.documento, u.id);
      if (!m || livello(m.ruolo) < livello(i.ruolo)) { await mettiMembro(c.env, i.documento, u.id, i.ruolo).run(); await annota(c.env, i.documento, u, u.master ? 1 : 0, 'entra', 'Ingresso con un link, come ' + NOME_RUOLO[i.ruolo] + (u.master ? ', da master' : '')); await ruoliCambiati(c, i.documento); }
    }
    return i.documento;
  },
  /* lettura con il link, senza conto: è un interruttore del documento. Spegnerla fa cadere per sempre i link di lettura e la lettura dai link
     d'invito già mandati, e scollega gli ospiti; riaccenderla vale per i link e gli inviti nuovi */
  'condivisione.lettura': async (c, docId, accesa) => {
    const { u, d, veste } = await gestisce(c, docId, 'admin');
    if (accesa) await fai(c.env, 'UPDATE documenti SET lettura = 1 WHERE id = ?', d.id);
    else {
      await c.env.DB.batch([c.env.DB.prepare('UPDATE documenti SET lettura = 0 WHERE id = ?').bind(d.id), c.env.DB.prepare('DELETE FROM inviti WHERE documento = ? AND tipo = \'lettura\'').bind(d.id), c.env.DB.prepare('UPDATE inviti SET lettura = NULL WHERE documento = ?').bind(d.id)]);
      await stanza(c.env, d.id).ospitiFuori(null);
    }
    if (accesa !== d.lettura) { await annota(c.env, d.id, u, veste, 'lettura', accesa ? 'Lettura con il link accesa' : 'Lettura con il link spenta'); await avvisa(c, d.id, 'documenti'); }
    return { lettura: accesa };
  },
  'condivisione.linkLettura': async (c, docId, giorni) => {
    const { u, d, veste } = await gestisce(c, docId, 'admin');
    if (!d.lettura) throw new Err('spenta', 'La lettura con il link è spenta per questo documento');
    if (d.eliminato) throw new Err('cestino', 'Il documento è nel cestino: ripristinalo per creare un link');
    if ((await uno(c.env, 'SELECT COUNT(*) AS n FROM inviti WHERE documento = ? AND usato IS NULL', d.id)).n >= CFG.invitiMax) throw new Err('limite', 'Troppi inviti in attesa su questo documento');
    /* solo in modalità prova la scadenza si può chiedere a pochi istanti, per provarla */
    const breve = c.env.EMAIL_PROVA === '1' && giorni && typeof giorni === 'object' && numero(giorni.provaMs) > 0 ? Math.min(numero(giorni.provaMs), 86400000) : 0; giorni = breve ? 0 : Math.max(0, Math.min(365, Math.floor(numero(giorni))));
    const i = { codice: casuale(40), scadenza: breve || giorni ? new Date(Date.now() + (breve || giorni * 86400000)).toISOString() : null };
    /* la condizione sull'interruttore chiude la gara con chi lo spegne nello stesso momento */
    const x = await fai(c.env, 'INSERT INTO inviti (codice, tipo, documento, email, ruolo, creato, scadenza, usato, da) SELECT ?1, \'lettura\', ?2, NULL, \'ospite\', ?3, ?4, NULL, ?5 WHERE EXISTS (SELECT 1 FROM documenti WHERE id = ?2 AND lettura = 1)', i.codice, d.id, ora(), i.scadenza, u.id);
    if (!x.meta.changes) throw new Err('spenta', 'La lettura con il link è spenta per questo documento');
    await annota(c.env, d.id, u, veste, 'link', 'Link di lettura creato' + (giorni ? ', valido ' + giorni + ' giorni' : ''));
    return i;
  },
  /* il registro del documento, per i suoi Admin: così vedono anche ogni azione del master */
  'condivisione.registro': async (c, docId) => { const { d } = await gestisce(c, docId, 'admin'); return leggiRegistro(c.env, d.id); },

  /* invito via email, per chi apre il link senza accesso. Il link fa leggere (se la lettura è accesa), mai entrare in un conto:
     il codice di accesso parte sempre e solo verso l'indirizzo invitato, che il browser non conosce per intero */
  'invito.leggi': async (c, token) => {
    await freno(c.env.FRENO_ACCESSO, c.ip); const i = await invitoDi(c, token), lettura = !!(i.d_lettura && i.lettura && !i.eliminato);
    return Object.assign({ documento: i.documento, titolo: i.titolo, app: i.app, da: { nome: i.da_nome || 'Una persona', avatar: i.da_avatar || null }, ruolo: i.ruolo, email: maschera(i.email), lettura }, lettura ? { codiceLettura: await codiceLettura(testo(token, 80)) } : {});
  },
  'invito.codice': async (c, token) => { await freno(c.env.FRENO_ACCESSO, c.ip); const i = await invitoDi(c, token); return mandaCodice(c, i.email); },
  /* verifica il codice arrivato all'indirizzo invitato: apre la sessione (il conto nasce se manca) e con l'accesso l'invito si attiva */
  'invito.entra': async (c, token, codice, richiesta, resta) => {
    await freno(c.env.FRENO_ACCESSO, c.ip); const i = await invitoDi(c, token);
    await verificaCodice(c, i.email, codice, richiesta);
    const e = await entra(c, i.email, resta); await stanza(c.env, i.documento).ruoliCambiati(i.documento, c.tab); return Object.assign(e.x, { documento: i.documento, nuovo: e.nuovo });
  },

  /* gestione della piattaforma, solo per il master: dei documenti vede i dati di gestione, mai il contenuto */
  'master.documenti': async (c, ricerca, pagina) => {
    await devoMaster(c); ricerca = testo(ricerca, 100).toLowerCase(); pagina = Math.max(1, Math.min(100000, Math.floor(pagina)));
    const r = await tutti(c.env, 'SELECT d.id, d.titolo, d.app, d.modificato, d.eliminato, d.proprietario, p.nome, p.email, 1 + (SELECT COUNT(*) FROM membri m WHERE m.documento = d.id) AS persone FROM documenti d LEFT JOIN profili p ON p.id = d.proprietario ' +
      'WHERE ?1 = \'\' OR instr(lower(d.titolo), ?1) > 0 OR instr(lower(COALESCE(p.email, \'\')), ?1) > 0 OR instr(lower(COALESCE(p.nome, \'\')), ?1) > 0 ORDER BY d.modificato DESC, d.id LIMIT ?2 OFFSET ?3', ricerca, CFG.gestionePagina + 1, (pagina - 1) * CFG.gestionePagina);
    return { documenti: r.slice(0, CFG.gestionePagina).map((d) => ({ id: d.id, titolo: d.titolo, app: d.app, titolare: { utente: d.proprietario, nome: d.nome || '', email: d.email || '' }, persone: d.persone, modificato: d.modificato, eliminato: d.eliminato || null })), pagina, altre: r.length > CFG.gestionePagina };
  },
  /* il registro di un documento, anche di uno che il master ha eliminato per sempre. Senza documento: le ultime azioni fatte in veste di master
     su tutta la piattaforma, ciascuna con il documento e il suo titolo */
  'master.registro': async (c, docId) => {
    await devoMaster(c);
    if (!docId) return vociRegistro(await tutti(c.env, 'SELECT g.il, g.chi, g.nome, g.master, g.azione, g.dettaglio, g.documento, p.nome AS oggi, COALESCE(d.titolo, e.titolo, \'\') AS titolo FROM registro g LEFT JOIN profili p ON p.id = g.chi LEFT JOIN documenti d ON d.id = g.documento LEFT JOIN eliminati e ON e.documento = g.documento WHERE g.master = 1 ORDER BY g.id DESC LIMIT ' + CFG.registroLetto));
    if (!(await uno(c.env, 'SELECT 1 AS x FROM documenti WHERE id = ?1 UNION ALL SELECT 1 FROM eliminati WHERE documento = ?1', docId))) throw new Err('assente', 'Documento non trovato');
    return leggiRegistro(c.env, docId);
  },

  /* file: il contenuto sta nell'oggetto del documento, qui solo la scheda */
  'file.carica': async (c, docId, dataUrl, nome, tipo) => {
    const { d } = await scrive(c, docId, 'editor');
    if (dataUrl.indexOf('data:') !== 0 || dataUrl.indexOf(',') < 0) throw new Err('file', 'File non valido');
    const dim = pesoDataUrl(dataUrl); if (dim > CFG.fileMax) throw new Err('peso', 'Il file supera 5 MB');
    if ((await uno(c.env, 'SELECT COALESCE(SUM(dimensione), 0) AS n FROM file WHERE documento = ?', d.id)).n + dim > CFG.fileDocMax) throw new Err('peso', 'Lo spazio per i file di questo documento è esaurito');
    if ((await uno(c.env, 'SELECT COALESCE(SUM(f.dimensione), 0) AS n FROM file f JOIN documenti x ON x.id = f.documento WHERE x.proprietario = ?', d.proprietario)).n + dim > CFG.fileUtenteMax) throw new Err('peso', 'Lo spazio per i file del titolare del documento è esaurito');
    const f = { id: uid(), documento: d.id, nome: testo(nome, 200) || 'file', tipo: testo(tipo, 100), dimensione: dim, creato: ora() };
    /* prima la scheda, poi il contenuto: se il contenuto non si scrive la scheda si toglie, così non restano file senza scheda */
    await fai(c.env, 'INSERT INTO file (id, documento, nome, tipo, dimensione, creato) VALUES (?, ?, ?, ?, ?, ?)', f.id, f.documento, f.nome, f.tipo, f.dimensione, f.creato);
    try { await stanza(c.env, d.id).fileScrivi(f.id, dataUrl); } catch (e) { await fai(c.env, 'DELETE FROM file WHERE id = ?', f.id); throw e; }
    return f;
  },
  'file.url': async (c, id) => { if (c.token || !c.lettura) await devoEssere(c); else await ospite(c); const f = await uno(c.env, 'SELECT documento FROM file WHERE id = ?', id); if (!f) return null; await legge(c, f.documento); return stanza(c.env, f.documento).fileLeggi(id); },
  'file.elimina': async (c, id) => { await devoEssere(c); const f = await uno(c.env, 'SELECT documento FROM file WHERE id = ?', id); if (!f) return; await scrive(c, f.documento, 'editor'); await stanza(c.env, f.documento).fileElimina(id); await fai(c.env, 'DELETE FROM file WHERE id = ?', id); },

  /* per l'ospite la board arriva senza commenti e senza storico */
  'zeno.carica': async (c, id) => { const x = await legge(c, id); return stanza(c.env, x.d.id).zCarica(!!x.ospite); },
  'zeno.applica': async (c, id, ops) => {
    const { u, r, d } = await scrive(c, id, 'lettore');
    if (!ops || ops.length > CFG.opsMax) throw new Err('ops', 'Operazioni non valide');
    const x = await stanza(c.env, d.id).zApplica(u.id, r, ops, c.tab);
    if (x.applicate) await tocca(c, d.id);
    /* un elemento (o un gruppo) eliminato o ripristinato sospende o riprende i suoi legami; se non riesce si riprova una volta */
    if (x.applicate && ops.some((o) => o && o.t === 'agg' && (o.tab === 'elementi' || o.tab === 'gruppi') && o.dati && typeof o.dati === 'object' && ha(o.dati, 'eliminato'))) { try { await aggiornaSospesi(c.env, d.id).catch(() => aggiornaSospesi(c.env, d.id)); } catch (e) { console.error('sospesi', e && e.name); } }
    return x.esito;
  },
  'zeno.mie': async (c) => {
    const u = await devoEssere(c);
    const docs = await tutti(c.env, 'SELECT d.id, d.titolo FROM documenti d LEFT JOIN membri m ON m.documento = d.id AND m.utente = ?1 WHERE d.app = \'zeno\' AND d.eliminato IS NULL AND (d.proprietario = ?1 OR m.utente IS NOT NULL) ORDER BY d.modificato DESC, d.id LIMIT 40', u.id);
    /* una board che non risponde non toglie le attività delle altre */
    return (await Promise.allSettled(docs.map((d) => stanza(c.env, d.id).zMie(u.id, d.id, d.titolo)))).flatMap((x) => x.status === 'fulfilled' ? x.value : []);
  },
  'zeno.avanzamento': async (c, id) => { const { d } = await legge(c, id); return stanza(c.env, d.id).zAvanzamento(); },
  'zeno.importa': async (c, id, b) => { const { d } = await scrive(c, id, 'admin'); esito(await stanza(c.env, d.id).zImporta(b, c.tab)); await tocca(c, d.id); },
  /* ciò che serve a mostrare da fuori una board e alcuni suoi elementi (post-it collegati, schede vive), senza caricarla tutta. Senza elenco: solo la
     board. oggi è la data di chi chiede, per i ritardi. Un elemento che non c'è più vale null */
  'zeno.schede': async (c, id, elementi, oggi) => {
    const { d, r } = await serve(c, id, 'lettore'); if (d.app !== 'zeno') throw new Err('app', 'Serve una board di zeno');
    return Object.assign({ id: d.id, titolo: d.titolo, ruolo: r, eliminato: !!d.eliminato }, await stanza(c.env, d.id).zSchede((elementi || []).filter(chiave).slice(0, CFG.legamiMax), /^\d{4}-\d{2}-\d{2}$/.test(oggi) ? oggi : ora().slice(0, 10)));
  },
  /* le viste salvate tornano nell'ordine in cui sono state salvate, come nell'adattatore locale: una vista salvata di nuovo va in fondo */
  'zeno.viste': async (c, boardId) => { const u = await devoEssere(c); return (await tutti(c.env, 'SELECT v FROM viste WHERE utente = ? AND board = ? ORDER BY rowid', u.id, boardId)).map((r) => JSON.parse(r.v)); },
  'zeno.salvaVista': async (c, v) => {
    if (!chiave(v.id) || !chiave(v.board)) throw new Err('vista', 'Vista non valida');
    const { u } = await serve(c, v.board, 'lettore');
    const t = JSON.stringify(v); if (t.length > 20000) throw new Err('peso', 'Vista troppo grande');
    if ((await uno(c.env, 'SELECT COUNT(*) AS n FROM viste WHERE utente = ? AND id <> ?', u.id, v.id)).n >= CFG.visteMax) throw new Err('limite', 'Hai raggiunto il numero massimo di viste salvate');
    await c.env.DB.batch([c.env.DB.prepare('DELETE FROM viste WHERE utente = ? AND id = ?').bind(u.id, v.id), c.env.DB.prepare('INSERT INTO viste (utente, id, board, v) VALUES (?, ?, ?, ?)').bind(u.id, v.id, v.board, t)]);
  },
  'zeno.eliminaVista': async (c, id) => { const u = await devoEssere(c); await fai(c.env, 'DELETE FROM viste WHERE utente = ? AND id = ?', u.id, id); },

  'iris.versioni': async (c, id) => { const { d } = await serve(c, id, 'lettore'); return stanza(c.env, d.id).irisVersioni(); },
  'iris.salvaVersione': async (c, id, stato, nota, automatica) => { const { u, d } = await scrive(c, id, 'editor'); await stanza(c.env, d.id).irisSalvaVersione(u.id, stato, testo(nota, 200), automatica); },
  'iris.leggiVersione': async (c, id, vid) => { const { d } = await serve(c, id, 'lettore'); return stanza(c.env, d.id).irisLeggiVersione(vid); },
  'iris.commenti': async (c, id) => { const { d } = await serve(c, id, 'lettore'); return stanza(c.env, d.id).irisCommenti(); },
  'iris.commenta': async (c, id, oggetto, t) => { const { u, d } = await scrive(c, id, 'lettore'); return esito(await stanza(c.env, d.id).irisCommenta(u.id, oggetto, testo(t, 5000), c.tab)); },
  'iris.aggiornaCommento': async (c, id, cid, dati) => { const { u, r, d } = await scrive(c, id, 'lettore'); esito(await stanza(c.env, d.id).irisAggiornaCommento(u.id, r, cid, dati, c.tab)); },

  /* crea dei legami, tutti dello stesso tipo e tra gli stessi due documenti. coppie: [{ oggetto, elemento }]. Restituisce i legami creati */
  'legami.crea': async (c, tipo, lavagna, board, coppie) => {
    await devoEssere(c); const T = ha(TIPI_LEGAME, tipo) ? TIPI_LEGAME[tipo] : null; if (!T) throw new Err('legame', 'Tipo di collegamento non valido');
    const l = await scriveApp(c, lavagna, 'iris', T[2]), b = await scriveApp(c, board, 'zeno', T[3]);
    const lista = (coppie && coppie.length ? coppie : [{}]).map((x) => ({ id: uid(), oggetto: stringa(x && x.oggetto), elemento: stringa(x && x.elemento) }));
    if (lista.length > CFG.legamiChiamata || (!T[0] && lista.length > 1) || lista.some((x) => (x.oggetto && !/^[^\s\u0000-\u001f]{1,200}$/.test(x.oggetto)) || (x.elemento && !chiave(x.elemento)) || !presenza(x.oggetto, T[0]) || !presenza(x.elemento, T[1]))) throw new Err('legame', 'Collegamento non valido');
    const el = Array.from(new Set(lista.map((x) => x.elemento).filter(Boolean)));
    if (el.length && (await stanza(c.env, b.d.id).zVivi(el)).length !== el.length) throw new Err('assente', 'L\'elemento non è più nella board');
    if ((await uno(c.env, 'SELECT MAX((SELECT COUNT(*) FROM legami WHERE lavagna = ?1), (SELECT COUNT(*) FROM legami WHERE board = ?2)) AS n', l.d.id, b.d.id)).n + lista.length > CFG.legamiMax) throw new Err('limite', 'Troppi collegamenti su questo documento');
    /* una lavagna finita nel cestino non occupa il posto: lo lascia a quella nuova */
    if (tipo === 'lavagna') await fai(c.env, 'DELETE FROM legami WHERE tipo = \'lavagna\' AND board = ? AND elemento = ? AND lavagna IN (SELECT id FROM documenti WHERE eliminato IS NOT NULL)', b.d.id, lista[0].elemento);
    const x = await tutti(c.env, 'INSERT OR IGNORE INTO legami (id, tipo, lavagna, oggetto, board, elemento, chi, il) SELECT json_extract(value, \'$.id\'), ?2, ?3, json_extract(value, \'$.oggetto\'), ?4, json_extract(value, \'$.elemento\'), ?5, ?6 FROM json_each(?1) RETURNING id', JSON.stringify(lista), tipo, l.d.id, b.d.id, l.u.id, ora());
    if (!x.length) throw new Err('esiste', tipo === 'lavagna' ? 'C\'è già una lavagna collegata' : 'È già collegato');
    await avvisaDoc(c, [l.d.id, b.d.id], 'legami');
    return (await legamiDove(c.env, l.u.id, 'g.id IN (SELECT value FROM json_each(?2))', JSON.stringify(x.map((r) => r.id)))).map(vistaLegame);
  },
  /* toglie dei legami: basta poter modificare uno dei due documenti. Quelli che la persona non può toccare restano dove sono */
  'legami.togli': async (c, ids) => {
    const u = await devoEssere(c), r = (await legamiDove(c.env, u.id, 'g.id IN (SELECT value FROM json_each(?2))', JSON.stringify((ids || []).filter(chiave).slice(0, CFG.legamiMax)))).filter((g) => (livello(g.l_ruolo) >= 1 && !g.l_eliminato) || (livello(g.b_ruolo) >= 1 && !g.b_eliminato));
    if (r.length) { await fai(c.env, 'DELETE FROM legami WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(r.map((g) => g.id))); await avvisaDoc(c, r.flatMap((g) => [g.lavagna, g.board]), 'legami'); }
    return { tolti: r.map((g) => g.id) };
  },
  /* i legami di un documento, anche quelli con un documento che la persona non può aprire (di cui non si dice il titolo) */
  'legami.documento': async (c, docId) => { const { u, d } = await serve(c, docId, 'lettore'); return (await legamiDove(c.env, u.id, 'g.lavagna = ?2 OR g.board = ?2', d.id)).map(vistaLegame); },
  /* i legami vivi della persona: solo quelli di cui può aprire entrambi i documenti. Con i nomi che ha dato ai suoi gruppi */
  'legami.tutti': async (c) => {
    const u = await devoEssere(c), l = await legamiDove(c.env, u.id, 'g.sospeso = 0 AND l.eliminato IS NULL AND b.eliminato IS NULL AND l_ruolo IS NOT NULL AND b_ruolo IS NOT NULL');
    return { legami: l.map(vistaLegame), nomi: await tutti(c.env, 'SELECT documento, nome FROM nomi_gruppi WHERE utente = ? ORDER BY il DESC, documento', u.id) };
  },
  /* il nome che la persona dà a un gruppo, legato a uno dei suoi documenti. Un nome vuoto torna a quello di partenza */
  'legami.nome': async (c, docId, nome) => {
    const { u, d } = await serve(c, docId, 'lettore'); nome = testo(nome, 80);
    if (nome) await fai(c.env, 'INSERT INTO nomi_gruppi (utente, documento, nome, il) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(utente, documento) DO UPDATE SET nome = ?3, il = ?4', u.id, d.id, nome, ora()); else await fai(c.env, 'DELETE FROM nomi_gruppi WHERE utente = ? AND documento = ?', u.id, d.id);
  },

  /* accesso intelligente: nessun accesso si allarga da solo. Gli avvisi dicono chi, tra le persone dei documenti collegati, non può aprirne un altro
     dello stesso gruppo. "serve": la persona è assegnata a qualcosa che non può aprire, o ci ha provato; "facoltativo": è solo in un documento collegato.
     Li vede chi può aprire entrambi i documenti e invitare su quello mancante. Con un documento: solo gli avvisi del suo gruppo */
  'accessi.avvisi': async (c, docId) => {
    const u = await devoEssere(c); if (docId) await serve(c, docId, 'lettore');
    let l = await legamiDove(c.env, u.id, 'g.sospeso = 0 AND l.eliminato IS NULL AND b.eliminato IS NULL AND l_ruolo IS NOT NULL AND b_ruolo IS NOT NULL'); if (!l.length) return [];
    const gruppo = gruppiDi(l); if (docId) { if (!gruppo.has(docId)) return []; l = l.filter((g) => gruppo.get(g.lavagna) === gruppo.get(docId)); }
    const docs = new Map(), vicini = new Map(); /* documento -> { titolo, app, ruolo mio, gruppo }; documento -> documenti a cui è unito da un legame */
    l.forEach((g) => {
      docs.set(g.lavagna, { id: g.lavagna, app: 'iris', titolo: g.l_titolo, mio: g.l_ruolo, gruppo: gruppo.get(g.lavagna) }); docs.set(g.board, { id: g.board, app: 'zeno', titolo: g.b_titolo, mio: g.b_ruolo, gruppo: gruppo.get(g.board) });
      [[g.lavagna, g.board], [g.board, g.lavagna]].forEach(([a, b]) => { if (!vicini.has(a)) vicini.set(a, new Set()); vicini.get(a).add(b); });
    });
    const ids = JSON.stringify(Array.from(docs.keys())), DB = c.env.DB, SUI = ' IN (SELECT value FROM json_each(?1))';
    const [prop, mem, prove, ign] = (await DB.batch([DB.prepare('SELECT id AS documento, proprietario AS utente FROM documenti WHERE id' + SUI).bind(ids), DB.prepare('SELECT documento, utente, ruolo FROM membri WHERE documento' + SUI).bind(ids),
      DB.prepare('SELECT documento, utente FROM richieste WHERE stato = \'tentativo\' AND documento' + SUI).bind(ids), DB.prepare('SELECT documento, persona, tipo FROM avvisi_ignorati WHERE utente = ?').bind(u.id)])).map((x) => x.results);
    const dentro = new Map(); const metti = (doc, chi, ruolo) => { if (!dentro.has(chi)) dentro.set(chi, new Map()); dentro.get(chi).set(doc, ruolo); };
    mem.forEach((m) => { if (livello(m.ruolo) >= 0) metti(m.documento, m.utente, m.ruolo); }); prop.forEach((d) => metti(d.documento, d.utente, 'admin'));
    const ruolo = (chi, doc) => (dentro.get(chi) || new Map()).get(doc), out = new Map(), posso = (doc) => livello(docs.get(doc).mio) >= livello('editor');
    /* da: il documento di partenza, da cui viene il ruolo proposto (al massimo Editor) */
    const avviso = (tipo, chi, doc, da, perche) => { const k = chi + '|' + doc; if (chi === u.id || out.has(k) || !dentro.has(chi) || ruolo(chi, doc) || !posso(doc)) return; out.set(k, { tipo, persona: chi, documento: doc, da, ruolo: meno(ruolo(chi, da) || 'lettore', 'editor'), perche }); };
    /* chi è assegnato agli elementi collegati lo sa la board */
    const perBoard = new Map(); l.forEach((g) => { if (g.elemento && g.tipo !== 'scheda') { if (!perBoard.has(g.board)) perBoard.set(g.board, []); perBoard.get(g.board).push(g); } });
    await Promise.allSettled(Array.from(perBoard).slice(0, CFG.legamiBoard).map(async ([board, lista]) => {
      const own = await stanza(c.env, board).zOwner(lista.map((g) => g.elemento));
      lista.forEach((g) => { const o = own[g.elemento]; if (o) o.owner.forEach((chi) => { if (g.tipo === 'lavagna') avviso('serve', chi, g.lavagna, board, 'È owner di "' + testo(o.nome, 80) + '", che ha questa lavagna collegata'); else avviso('serve', chi, board, g.lavagna, 'È owner di "' + testo(o.nome, 80) + '", che è in questa board'); }); });
    }));
    const partenza = (chi, doc) => Array.from(vicini.get(doc) || []).filter((x) => ruolo(chi, x)).sort((a, b) => livello(ruolo(chi, b)) - livello(ruolo(chi, a)))[0];
    prove.forEach((x) => { const da = partenza(x.utente, x.documento); if (da) avviso('serve', x.utente, x.documento, da, 'Ha provato a modificare un post-it collegato a questa board'); });
    for (const chi of dentro.keys()) for (const d of docs.values()) {
      if (ruolo(chi, d.id)) continue; let da = partenza(chi, d.id); const vicino = !!da; if (!da) da = Array.from(dentro.get(chi).keys()).find((x) => docs.get(x).gruppo === d.gruppo); if (!da) continue;
      avviso('facoltativo', chi, d.id, da, 'È in "' + testo(docs.get(da).titolo, 80) + '"' + (vicino ? ', che è collegata a questo documento' : ', dello stesso gruppo'));
    }
    const no = new Set(ign.map((x) => x.persona + '|' + x.documento + '|' + x.tipo)), lista = Array.from(out.values()).filter((a) => !no.has(a.persona + '|' + a.documento + '|' + a.tipo)).sort((a, b) => (a.tipo === 'serve' ? 0 : 1) - (b.tipo === 'serve' ? 0 : 1)).slice(0, CFG.avvisiMax);
    const chi = new Map((lista.length ? await tutti(c.env, 'SELECT id, nome, avatar FROM profili WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(lista.map((a) => a.persona))) : []).map((p) => [p.id, p]));
    const breve = (id) => { const d = docs.get(id); return { id, app: d.app, titolo: d.titolo }; };
    return lista.filter((a) => chi.has(a.persona)).map((a) => ({ tipo: a.tipo, persona: { id: a.persona, nome: chi.get(a.persona).nome || 'Utente', avatar: chi.get(a.persona).avatar || null }, documento: breve(a.documento), da: breve(a.da), ruolo: a.ruolo, perche: a.perche }));
  },
  'accessi.ignora': async (c, docId, persona, tipo) => { const { u, d } = await serve(c, docId, 'lettore'); if (!['serve', 'facoltativo'].includes(tipo) || !persona) throw new Err('avviso', 'Avviso non valido'); await fai(c.env, 'INSERT OR IGNORE INTO avvisi_ignorati (utente, documento, persona, tipo) VALUES (?, ?, ?, ?)', u.id, d.id, testo(persona, 64), tipo); },
  /* invita una persona di cui non si conosce l'indirizzo: solo chi sta in un documento collegato a questo che si può aprire. Valgono tutte le regole degli inviti */
  'accessi.invita': async (c, docId, persona, ruolo) => {
    const { u, d } = await serve(c, docId, 'editor');
    const p = await uno(c.env, 'SELECT p.email FROM profili p WHERE p.id = ?2 AND EXISTS (SELECT 1 FROM legami g JOIN documenti x ON x.id = CASE WHEN g.lavagna = ?3 THEN g.board ELSE g.lavagna END WHERE (g.lavagna = ?3 OR g.board = ?3) AND x.id IN ' + MIEI + ')' +
      ' AND EXISTS (SELECT 1 FROM documenti x WHERE x.id IN ' + MIEI + ' AND (x.proprietario = p.id OR EXISTS (SELECT 1 FROM membri m WHERE m.documento = x.id AND m.utente = p.id)))', u.id, persona, d.id);
    if (!p) throw new Err('assente', 'Questa persona non è in un documento collegato');
    const x = await API['condivisione.invita'](c, d.id, p.email, ruolo); await fai(c.env, 'DELETE FROM richieste WHERE documento = ? AND utente = ?', d.id, persona); if (x.diretto) await avvisaLegati(c, d.id); return { diretto: x.diretto, inviata: x.inviata };
  },
  /* chi incontra un documento che non può aprire chiede l'accesso: lo vedono i suoi Admin, dentro l'app. La risposta non dice nulla del documento */
  'accessi.chiedi': async (c, docId) => {
    const u = await devoEssere(c), d = await rigaDoc(c, docId, u.id); if (!d || d.eliminato) throw new Err('assente', 'Il documento non c\'è più');
    if (d.proprietario === u.id || livello(d.m_ruolo) >= 0) throw new Err('esiste', 'Hai già accesso a questo documento');
    const r = await uno(c.env, 'SELECT stato, il FROM richieste WHERE documento = ? AND utente = ?', d.id, u.id); if (r && r.stato === 'chiesta') return { chiesta: true, il: r.il };
    const resta = r && r.stato === 'rifiutata' ? Date.parse(r.il) + CFG.richiediOre * 3600000 - Date.now() : 0; if (resta > 0) throw new Err('attesa', 'Hai già chiesto l\'accesso da poco: puoi chiederlo di nuovo tra ' + Math.ceil(resta / 3600000) + ' ore', { attesa: Math.ceil(resta / 1000) });
    if ((await conta(c.env, oggi(c, 'chiede|' + u.id))).n > CFG.richiesteGiorno) throw new Err('limite', 'Hai raggiunto il numero di richieste di oggi: riprova domani');
    const il = ora(); await fai(c.env, 'INSERT INTO richieste (documento, utente, stato, il) VALUES (?1, ?2, \'chiesta\', ?3) ON CONFLICT(documento, utente) DO UPDATE SET stato = \'chiesta\', il = ?3', d.id, u.id, il);
    await avvisaDoc(c, [d.id], 'richieste'); return { chiesta: true, il };
  },
  /* la persona ha provato a modificare un post-it collegato a una board che non può aprire: diventa un avviso "serve" per chi può invitarla */
  'accessi.segna': async (c, board) => {
    const u = await devoEssere(c), x = await uno(c.env, 'SELECT 1 AS x FROM legami WHERE board = ?2 AND lavagna IN ' + MIEI + ' AND board NOT IN ' + MIEI + ' LIMIT 1', u.id, board);
    if (x) await fai(c.env, 'INSERT OR IGNORE INTO richieste (documento, utente, stato, il) VALUES (?, ?, \'tentativo\', ?)', board, u.id, ora());
  },
  /* le richieste di accesso in attesa sui documenti di cui la persona è Admin (o su uno solo) */
  'accessi.richieste': async (c, docId) => {
    const u = await devoEssere(c);
    return (await tutti(c.env, 'SELECT r.documento, r.il, d.titolo, d.app, p.id, p.nome, p.email, p.avatar FROM richieste r JOIN documenti d ON d.id = r.documento JOIN profili p ON p.id = r.utente WHERE r.stato = \'chiesta\' AND d.eliminato IS NULL AND (?2 = \'\' OR d.id = ?2) AND (d.proprietario = ?1 OR EXISTS (SELECT 1 FROM membri m WHERE m.documento = d.id AND m.utente = ?1 AND m.ruolo = \'admin\'))' +
      ' AND d.proprietario <> p.id AND NOT EXISTS (SELECT 1 FROM membri m WHERE m.documento = d.id AND m.utente = p.id) ORDER BY r.il, r.rowid LIMIT 100', u.id, docId)).map((r) => ({ documento: { id: r.documento, app: r.app, titolo: r.titolo }, persona: { id: r.id, nome: r.nome || r.email, email: r.email, avatar: r.avatar || null }, il: r.il }));
  },
  /* risposta di un Admin: con un ruolo la persona entra nel documento, senza ruolo la richiesta sparisce (e non si può ripetere per un giorno) */
  'accessi.rispondi': async (c, docId, persona, ruolo) => {
    const { u, r, d, veste } = await gestisce(c, docId, 'admin'); if (ruolo && !RUOLI_LINK.includes(ruolo)) throw new Err('ruolo', 'Una richiesta si accetta come Editor o come Lettore');
    if (d.eliminato) throw new Err('cestino', 'Il documento è nel cestino: ripristinalo per invitare');
    const x = await uno(c.env, ruolo ? 'DELETE FROM richieste WHERE documento = ?1 AND utente = ?2 AND stato = \'chiesta\' RETURNING utente' : 'UPDATE richieste SET stato = \'rifiutata\', il = ?3 WHERE documento = ?1 AND utente = ?2 AND stato = \'chiesta\' RETURNING utente', ...[d.id, persona].concat(ruolo ? [] : [ora()])); if (!x) throw new Err('assente', 'La richiesta non c\'è più');
    if (ruolo) {
      const p = await uno(c.env, 'SELECT nome, email FROM profili WHERE id = ?', persona); if (!p) throw new Err('assente', 'Questa persona non c\'è più');
      await mettiMembro(c.env, d.id, persona, ruolo).run(); await annota(c.env, d.id, u, veste, 'invita', 'Richiesta di accesso di ' + chiama(p) + ' accettata, come ' + NOME_RUOLO[ruolo]); await ruoliCambiati(c, d.id); await avvisaLegati(c, d.id);
    }
    await avvisaDoc(c, [d.id], 'richieste');
  },
  /* ---------- assistente ---------- */
  /* ciò che serve al pannello: se è acceso, se la persona è abilitata e lo ha attivato, i modelli, quanto ha speso e se un tetto lo ferma */
  'assistente.stato': async (c) => {
    const u = await devoEssere(c), imp = await impostazioni(c.env), s = await speso(c.env, u.id), si = await uno(c.env, 'SELECT il FROM consensi WHERE utente = ?', u.id);
    return Object.assign({
      acceso: !!c.env.ANTHROPIC_API_KEY && imp.attivo, abilitato: await abilitato(c.env, u.id, u.master), consenso: !!si, modello: imp.modello, modelli: Object.keys(MODELLI).map((id) => ({ id, nome: MODELLI[id].nome, nota: MODELLI[id].nota })),
      giorno: { speso: usd(s.giorno), tetto: imp.giorno }, mese: { speso: usd(s.mese), tetto: imp.mese }, pieno: pieno(imp, s, u.master)
    }, u.master ? { master: true, soglia: soglia(imp, s) } : {});
  },
  /* l'attivazione con l'avviso di riservatezza: la dà solo chi è abilitato, la ritira chiunque */
  'assistente.consenso': async (c, si) => {
    const u = await devoEssere(c); if (si && !(await abilitato(c.env, u.id, u.master))) throw new Err('abilitazione', NON_ABILITATO);
    if (si) await fai(c.env, 'INSERT INTO consensi (utente, il) VALUES (?, ?) ON CONFLICT(utente) DO NOTHING', u.id, ora()); else await fai(c.env, 'DELETE FROM consensi WHERE utente = ?', u.id);
  },
  /* interrompe la richiesta in corso, se c'è, e risponde quando il turno è di nuovo libero e il conto è scritto: chiudere la connessione può non
     bastare, perché qualcuno a metà strada può tenerla aperta */
  'assistente.ferma': async (c) => {
    const u = await devoEssere(c); await aiuto(c.env, u.id).fetch('https://assistente/ferma', { method: 'POST' });
  },
  /* pagina dei consumi, per il master: un mese alla volta, solo contatori */
  'assistente.consumi': async (c, mese) => {
    const u = await devoEssere(c); if (!u.master) throw new Err('permesso', 'Solo per chi gestisce la piattaforma');
    const m = /^\d{4}-(0[1-9]|1[0-2])$/.test(mese) ? mese : ora().slice(0, 7), imp = await impostazioni(c.env), S = 'SUM(richieste) AS richieste, SUM(entrata) AS entrata, SUM(uscita) AS uscita, SUM(costo) AS costo FROM uso', DOVE = ' WHERE giorno >= ?1 AND giorno <= ?2 ';
    const q = (sql) => c.env.DB.prepare(sql).bind(m + '-01', m + '-31'), r = await c.env.DB.batch([
      q('SELECT ' + S + DOVE), q('SELECT giorno, ' + S + DOVE + 'GROUP BY giorno ORDER BY giorno'), q('SELECT x.*, p.nome, p.email FROM (SELECT utente AS id, ' + S + DOVE + 'GROUP BY utente) x LEFT JOIN profili p ON p.id = x.id ORDER BY x.costo DESC LIMIT 200'),
      q('SELECT modello AS id, ' + S + DOVE + 'GROUP BY modello ORDER BY costo DESC'), q('SELECT app AS id, ' + S + DOVE + 'GROUP BY app ORDER BY costo DESC')
    ]), voce = (x) => Object.assign({}, x, { richieste: x.richieste || 0, entrata: x.entrata || 0, uscita: x.uscita || 0, costo: usd(x.costo || 0) }), l = r.map((x) => x.results.map(voce)), questo = m === ora().slice(0, 7);
    return { mese: m, chiave: !!c.env.ANTHROPIC_API_KEY, impostazioni: imp, modelli: Object.keys(MODELLI).map((id) => ({ id, nome: MODELLI[id].nome })), totale: l[0][0], giorni: l[1], persone: l[2].map((p) => Object.assign(p, { nome: p.id ? p.nome || '' : 'Conti eliminati', email: p.email || '' })), perModello: l[3], perApp: l[4], soglia: questo ? soglia(imp, { totale: Math.round(l[0][0].costo * 1e6) }) : 0 };
  },
  'assistente.imposta': async (c, dati) => {
    const u = await devoEssere(c); if (!u.master) throw new Err('permesso', 'Solo per chi gestisce la piattaforma');
    const imp = await impostazioni(c.env), n = Object.assign({}, imp);
    if (typeof dati.attivo === 'boolean') n.attivo = dati.attivo;
    if (dati.modello !== undefined) { if (typeof dati.modello !== 'string' || !ha(MODELLI, dati.modello)) throw new Err('valore', 'Modello sconosciuto'); n.modello = dati.modello; }
    for (const k of ['giorno', 'mese', 'totale']) if (dati[k] !== undefined) { if (typeof dati[k] !== 'number' || !(dati[k] >= 0 && dati[k] <= 10000)) throw new Err('valore', 'Un tetto è un numero tra 0 e 10.000 USD'); n[k] = Math.round(dati[k] * 100) / 100; }
    await scriviImp(c.env, 'assistente', JSON.stringify(n), u.id);
    /* con un tetto nuovo le soglie ripartono: valgono come già segnalate solo quelle superate anche adesso, che il master sta guardando */
    if (n.totale !== imp.totale) await scriviImp(c.env, 'avviso|' + ora().slice(0, 7), String(soglia(n, await speso(c.env, u.id))), u.id);
    return n;
  },
  /* chi può usare l'assistente, per il master: le persone della piattaforma con il loro stato, prima le abilitate; ricerca su nome ed email.
     Di un master dice solo che lo è: lo decide la variabile MASTER, qui non si cambia */
  'assistente.persone': async (c, ricerca, pagina) => {
    await devoMaster(c); ricerca = testo(ricerca, 100).toLowerCase(); pagina = Math.max(1, Math.min(100000, Math.floor(pagina)));
    const [r, n] = await c.env.DB.batch([c.env.DB.prepare('SELECT p.id, p.nome, p.email, a.il, COALESCE(NULLIF(m.nome, \'\'), m.email, \'\') AS da FROM profili p LEFT JOIN abilitati a ON a.utente = p.id LEFT JOIN profili m ON m.id = a.chi ' +
      'WHERE ?1 = \'\' OR instr(lower(p.email), ?1) > 0 OR instr(lower(COALESCE(p.nome, \'\')), ?1) > 0 ORDER BY (a.utente IS NULL), lower(COALESCE(NULLIF(p.nome, \'\'), p.email)), p.id LIMIT ?2 OFFSET ?3').bind(ricerca, CFG.abilitatiPagina + 1, (pagina - 1) * CFG.abilitatiPagina),
      c.env.DB.prepare('SELECT COUNT(*) AS n FROM abilitati')]);
    return { persone: r.results.slice(0, CFG.abilitatiPagina).map((p) => Object.assign({ id: p.id, nome: p.nome || '', email: p.email, abilitato: !!p.il || master(c.env, p.email) }, master(c.env, p.email) ? { master: true } : {}, p.il ? { il: p.il, da: p.da || '' } : {})), pagina, altre: r.results.length > CFG.abilitatiPagina, abilitate: n.results[0].n };
  },
  /* abilita una persona o le toglie l'abilitazione, solo per il master. Togliere ferma anche la richiesta in corso (ciò che ha consumato fin lì si
     conta) e non cancella né i consumi né l'attivazione che la persona aveva dato. Un master non si abilita e non si toglie: lo può usare sempre */
  'assistente.abilita': async (c, id, si) => {
    const u = await devoMaster(c), p = id && await uno(c.env, 'SELECT id, email FROM profili WHERE id = ?', id); if (!p) throw new Err('assente', 'Persona non trovata');
    if (master(c.env, p.email)) { if (si) return { id: p.id, abilitato: true, master: true }; throw new Err('valore', 'Chi gestisce la piattaforma può sempre usare l\'assistente'); }
    if (si) await fai(c.env, 'INSERT INTO abilitati (utente, chi, il) VALUES (?, ?, ?) ON CONFLICT(utente) DO NOTHING', p.id, u.id, ora());
    else { await fai(c.env, 'DELETE FROM abilitati WHERE utente = ?', p.id); await aiuto(c.env, p.id).fetch('https://assistente/ferma', { method: 'POST' }).catch(() => {}); }
    return { id: p.id, abilitato: !!si };
  }
};

/* cancella un documento per sempre: contenuto nell'oggetto (che chiude chi è collegato, ospiti compresi), poi le righe nel database.
   traccia: il master, quando elimina in veste di master. Allora il registro del documento resta, con la riga dell'eliminazione (titolo e titolare),
   e del documento si conserva il titolo: lo leggono master.registro e l'elenco delle azioni dei master. La pulizia li toglie dopo un anno */
async function distruggi(env, d, traccia) {
  const DB = env.DB, t = traccia ? await uno(env, 'SELECT nome, email FROM profili WHERE id = ?', d.proprietario) : null;
  await stanza(env, d.id).distruggi();
  /* chi ha aperto un documento collegato viene a sapere che il legame è caduto */
  const uniti = (await tutti(env, 'SELECT DISTINCT CASE WHEN lavagna = ?1 THEN board ELSE lavagna END AS x FROM legami WHERE lavagna = ?1 OR board = ?1 LIMIT ' + CFG.legamiAvvisa, d.id)).map((r) => r.x);
  await DB.batch(['file', 'membri', 'inviti', 'collegamenti', 'avvii', 'nomi_gruppi', 'avvisi_ignorati', 'richieste'].concat(traccia ? [] : ['registro']).map((x) => DB.prepare('DELETE FROM ' + x + ' WHERE documento = ?').bind(d.id)).concat(
    [DB.prepare('DELETE FROM viste WHERE board = ?').bind(d.id), DB.prepare('DELETE FROM legami WHERE lavagna = ?1 OR board = ?1').bind(d.id), DB.prepare('DELETE FROM documenti WHERE id = ?').bind(d.id)],
    traccia ? [rigaRegistro(env, d.id, traccia, 1, 'elimina', 'Documento "' + testo(d.titolo, 120) + '" eliminato per sempre. Titolare: ' + (t ? [t.nome, t.email].filter(Boolean).join(', ') : 'conto non più presente')),
      DB.prepare('INSERT INTO eliminati (documento, titolo, app, il) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(documento) DO UPDATE SET titolo = ?2, il = ?4').bind(d.id, d.titolo, d.app, ora())] : []));
  await Promise.allSettled(uniti.map((id) => stanza(env, id).avvisa({ t: 'dati', cosa: 'legami' })));
}

/* pulizia regolare, a ogni ora (triggers in wrangler.jsonc): toglie ciò che è scaduto e non serve più. Un solo gruppo di istruzioni, ciascuna
   su un indice o su una tabella piccola, e ciascuna cancella al più CFG.puliziaMax righe: un arretrato si smaltisce nei passaggi seguenti.
   Nell'ordine: sessioni scadute; lasciapassare scaduti; connessioni annotate per sessioni che non ci sono più; codici di accesso scaduti da più
   di un'ora (è la finestra del loro conto orario; qui spariscono anche le righe lasciate dal Worker della 0.6, che portavano l'indirizzo);
   errori di password più vecchi di un giorno; contatori dei giorni passati (e quelli della 0.6, che cominciano con una lettera); invii degli
   inviti più vecchi di 24 ore; registro e titolo dei documenti eliminati dal master da più di un anno;
   richieste di accesso di chi intanto è entrato, e i tentativi e i rifiuti più vecchi di 90 giorni; consumi dell'assistente e avvisi di soglia più vecchi di 400 giorni.
   Il registro dei documenti vivi si accorcia da solo a ogni riga nuova (annota) */
async function pulizia(env) {
  const DB = env.DB, adesso = Date.now(), L = ' LIMIT ' + CFG.puliziaMax, vecchi = new Date(adesso - CFG.tracciaGiorni * 86400000).toISOString();
  const r = await DB.batch([
    DB.prepare('DELETE FROM sessioni WHERE scade < ?' + L).bind(adesso),
    DB.prepare('DELETE FROM lasciapassare WHERE scade < ?' + L).bind(adesso),
    DB.prepare('DELETE FROM collegamenti WHERE sessione NOT IN (SELECT token FROM sessioni)' + L),
    DB.prepare('DELETE FROM codici WHERE scade < ?1 AND finestra < ?1' + L).bind(adesso - 3600000),
    DB.prepare('DELETE FROM tentativi WHERE visto < ?1 AND blocco < ?2' + L).bind(adesso - 86400000, adesso),
    DB.prepare('DELETE FROM contatori WHERE chiave < ?1 OR chiave >= \'a\'' + L).bind(ora().slice(0, 10)),
    DB.prepare('DELETE FROM inviti_spediti WHERE il < ?' + L).bind(adesso - CFG.rinvioOre * 3600000),
    DB.prepare('DELETE FROM registro WHERE documento IN (SELECT documento FROM eliminati WHERE il < ?)' + L).bind(vecchi),
    DB.prepare('DELETE FROM eliminati WHERE il < ? AND documento NOT IN (SELECT documento FROM registro)' + L).bind(vecchi),
    DB.prepare('DELETE FROM richieste WHERE (stato <> \'chiesta\' AND il < ?) OR EXISTS (SELECT 1 FROM membri m WHERE m.documento = richieste.documento AND m.utente = richieste.utente)' + L).bind(new Date(adesso - CFG.richiesteGiorni * 86400000).toISOString()),
    DB.prepare('DELETE FROM uso WHERE giorno < ?' + L).bind(new Date(adesso - CFG.usoGiorni * 86400000).toISOString().slice(0, 10)),
    DB.prepare('DELETE FROM impostazioni WHERE chiave LIKE \'avviso|%\' AND chiave < ?' + L).bind('avviso|' + new Date(adesso - CFG.usoGiorni * 86400000).toISOString().slice(0, 7))
  ]);
  return r.map((x) => x.meta.changes);
}

/* tempo reale: il gettone viaggia nel sottoprotocollo, mai nell'indirizzo. L'ospite si presenta con il sottoprotocollo "np-lettura" e il suo codice di lettura */
async function socket(req, env, url) {
  if ((req.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') throw new Err('ws', 'Serve una connessione WebSocket');
  const prot = (req.headers.get('Sec-WebSocket-Protocol') || '').split(',').map((s) => s.trim()), lettura = prot[0] === 'np-lettura';
  if ((prot[0] !== 'np' && !lettura) || !prot[1]) throw new Err('accesso', 'Accesso richiesto');
  let docId; try { docId = decodeURIComponent(url.pathname.slice(4)); } catch (e) { throw new Err('assente', 'Documento non trovato'); }
  const c = { env, ip: req.headers.get('CF-Connecting-IP') || 'locale', tab: testo(prot[2], 40), token: lettura ? null : prot[1], lettura: lettura ? prot[1] : null, app: appDi(req.headers.get('Origin')), ua: req.headers.get('User-Agent') };
  await frenoGenerale(c);
  /* solo in modalità prova la connessione può chiedere un ricontrollo più frequente di quello normale, per provarlo */
  const ogni = env.EMAIL_PROVA === '1' && numero(url.searchParams.get('provaMs')) >= 200 ? numero(url.searchParams.get('provaMs')) : undefined;
  if (lettura) {
    /* un codice che non vale (lettura spenta, link revocato o scaduto, altro documento) apre e chiude subito con il codice 4403, così il client sa che non deve riprovare */
    let o = null; try { o = await ospite(c); } catch (e) { if (!(e instanceof Err) || e.codice !== 'link') throw e; }
    if (!o || o.doc !== docId) { const coppia = new WebSocketPair(); coppia[1].accept(); coppia[1].close(4403, 'lettura non valida'); return new Response(null, { status: 101, webSocket: coppia[0], headers: { 'Sec-WebSocket-Protocol': 'np-lettura' } }); }
    return stanza(env, o.doc).fetch(new Request('https://stanza/ws', { headers: { Upgrade: 'websocket', 'x-np': JSON.stringify({ ospite: true, ruolo: 'ospite', link: o.link, lh: o.impronta || undefined, tab: c.tab, doc: o.doc, scade: o.scade || 0, visto: Date.now(), ogni, cestino: false }) } }));
  }
  const { u, r, d } = await serve(c, docId, 'lettore');
  /* l'oggetto riceve anche l'impronta della sessione, per chiudere la connessione quando la sessione finisce, la scadenza di quella breve
     e se il documento è nel cestino (dove non si modifica) */
  return stanza(env, d.id).fetch(new Request('https://stanza/ws', { headers: { Upgrade: 'websocket', 'x-np': JSON.stringify({ uid: u.id, ruolo: r, tab: c.tab, doc: d.id, ses: c.s.h, scade: c.s.persistente ? 0 : c.s.scade, visto: Date.now(), ogni, cestino: !!d.eliminato }) } }));
}

/* forma dei parametri di ogni funzione, nell'ordine: è l'unico punto in cui entrano i valori mandati dal client, prima di ogni altra cosa.
   t: testo o identificativo (un numero vale scritto in cifre; ogni altra cosa è testo vuoto); n: numero finito (altrimenti 0); b: vero o falso;
   o: oggetto semplice (altrimenti vuoto); l: elenco (altrimenti nulla); x: qualunque valore, che la funzione legge da sé senza convertirlo
   (ciò che si conserva così com'è, e i pochi parametri in cui "assente" e "sbagliato" non sono la stessa cosa).
   Gli argomenti oltre la forma dichiarata non arrivano alla funzione: una funzione senza forma non ne riceve nessuno */
const TIPI = { t: stringa, n: numero, b: (v) => !!v, o: (v) => v && typeof v === 'object' && !Array.isArray(v) ? v : {}, l: (v) => Array.isArray(v) ? v : null, x: (v) => v === undefined ? null : v };
const FORMA = {
    'accesso.entra': 'ttx', 'accesso.impostaPassword': 'tt', 'accesso.inviaCodice': 't', 'accesso.verificaCodice': 'tttx', 'accesso.verificaLink': 'tx', 'accesso.utente': '', 'accesso.esci': '',
    'accesso.esciOvunque': '', 'accesso.sessioni': '', 'accesso.chiudiSessione': 't', 'accesso.esciAltri': '', 'accesso.lasciapassare': 't', 'accesso.usaLasciapassare': 't',
    'profilo.salva': 'o', 'profilo.elimina': 't', 'profilo.leggi': 'l', 'rubrica.elenca': '', 'rubrica.aggiungi': 'o', 'rubrica.rimuovi': 't',
    'documenti.elenca': 't', 'documenti.apri': 'x', 'documenti.crea': 'ttt', 'documenti.avvio': 't', 'documenti.rinomina': 'tt', 'documenti.descrivi': 'tt', 'documenti.tocca': 't', 'documenti.elimina': 't', 'documenti.ripristina': 't', 'documenti.distruggi': 't',
    'condivisione.membri': 't', 'condivisione.invita': 'ttt', 'condivisione.rinvia': 'ttx', 'condivisione.cambiaRuolo': 'ttt', 'condivisione.cedi': 'tt', 'condivisione.rimuovi': 'ttx', 'condivisione.esci': 't',
    'condivisione.creaLink': 'ttn', 'condivisione.links': 't', 'condivisione.revocaLink': 'tt', 'condivisione.usaLink': 't', 'condivisione.lettura': 'tb', 'condivisione.linkLettura': 'tx', 'condivisione.registro': 't',
    'invito.leggi': 't', 'invito.codice': 't', 'invito.entra': 'tttx', 'master.documenti': 'tn', 'master.registro': 't',
    'file.carica': 'tttt', 'file.url': 't', 'file.elimina': 't',
    'zeno.carica': 't', 'zeno.applica': 'tl', 'zeno.mie': '', 'zeno.avanzamento': 't', 'zeno.importa': 'to', 'zeno.schede': 'tlt', 'zeno.viste': 't', 'zeno.salvaVista': 'o', 'zeno.eliminaVista': 't',
    'legami.crea': 'tttl', 'legami.togli': 'l', 'legami.documento': 't', 'legami.tutti': '', 'legami.nome': 'tt',
    'accessi.avvisi': 't', 'accessi.ignora': 'ttt', 'accessi.invita': 'ttt', 'accessi.chiedi': 't', 'accessi.segna': 't', 'accessi.richieste': 't', 'accessi.rispondi': 'ttt',
    'iris.versioni': 't', 'iris.salvaVersione': 'txtb', 'iris.leggiVersione': 'tt', 'iris.commenti': 't', 'iris.commenta': 'txt', 'iris.aggiornaCommento': 'tto',
    'assistente.stato': '', 'assistente.ferma': '', 'assistente.consenso': 'b', 'assistente.consumi': 't', 'assistente.imposta': 'o', 'assistente.persone': 'tn', 'assistente.abilita': 'tb'
};
const ingresso = (f, a) => Array.from(FORMA[f] || '', (t, i) => TIPI[t](Array.isArray(a) ? a[i] : undefined));
/* solo in modalità prova una chiamata può chiedere tetti giornalieri suoi (ridotti) e uno spazio suo in cui contarli */
const provaDi = (p) => p && typeof p === 'object' ? { spazio: chiave(p.spazio) ? p.spazio : 'prova', tetti: p.tetti && typeof p.tetti === 'object' ? Object.fromEntries(Object.keys(TETTI).filter((k) => typeof p.tetti[k] === 'number' && p.tetti[k] >= 0).map((k) => [k, p.tetti[k]])) : null } : null;

/* ciò che ogni chiamata porta con sé: il corpo, letto e misurato, e chi chiama. Restituisce [chiamata, corpo] */
async function entrata(req, env, o) {
  if ((+req.headers.get('content-length') || 0) > CFG.corpoMax) throw new Err('peso', 'Richiesta troppo grande');
  const grezzo = await req.text(); if (grezzo.length > CFG.corpoMax) throw new Err('peso', 'Richiesta troppo grande');
  /* la chiave __proto__ si scarta all'ingresso: copiata in un oggetto ne cambierebbe il prototipo */
  let corpo; try { corpo = JSON.parse(grezzo, (k, v) => k === '__proto__' ? undefined : v); } catch (e) { throw new Err('richiesta', 'Richiesta non valida'); }
  if (!corpo || typeof corpo !== 'object') corpo = {};
  const aut = req.headers.get('Authorization') || '';
  const c = { env, ip: req.headers.get('CF-Connecting-IP') || 'locale', app: typeof corpo.app === 'string' && ha(APP, corpo.app) ? corpo.app : null, tab: testo(corpo.tab, 40), token: aut.indexOf('Bearer ') === 0 ? aut.slice(7) : null, lettura: aut.indexOf('Lettura ') === 0 ? aut.slice(8) : null, origine: o, ua: req.headers.get('User-Agent'), prova: env.EMAIL_PROVA === '1' ? provaDi(corpo.prova) : null };
  await frenoGenerale(c);
  return [c, corpo];
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), o = req.headers.get('Origin'), ammessa = !!o && origini(env).includes(o);
    const cors = ammessa ? { 'Access-Control-Allow-Origin': o, Vary: 'Origin', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'content-type, authorization', 'Access-Control-Max-Age': '86400' } : {};
    const json = (x, stato) => new Response(JSON.stringify(x), { status: stato || 200, headers: Object.assign({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }, cors) });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    try {
      /* un browser dichiara sempre l'origine: se c'è, deve essere una di quelle ammesse */
      if (o && !ammessa) throw new Err('origine', 'Origine non consentita');
      if (url.pathname === '/rpc' && req.method === 'POST') {
        const [c, corpo] = await entrata(req, env, o);
        const f = typeof corpo.f === 'string' && ha(API, corpo.f) ? corpo.f : null;
        if (!f) throw new Err('assente', 'Funzione sconosciuta');
        const r = await API[f](c, ...ingresso(f, corpo.a));
        return json({ r: r === undefined ? null : r });
      }
      if (url.pathname === '/assistente' && req.method === 'POST') {
        const r = await assistente(...(await entrata(req, env, o)));
        return new Response(r.body, { status: 200, headers: Object.assign({ 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' }, cors) });
      }
      if (url.pathname.indexOf('/ws/') === 0) return await socket(req, env, url);
      if (url.pathname === '/') return json({ servizio: 'nucleo', ok: true, ora: Date.now() });
      throw new Err('assente', 'Risorsa non trovata');
    } catch (e) {
      if (e instanceof Err) return json({ errore: { codice: e.codice, messaggio: e.message, attesa: e.attesa } }, STATO[e.codice] || 400);
      console.error(e && e.stack ? e.stack : e);
      return json({ errore: { codice: 'server', messaggio: 'Errore del server: riprova tra poco' } }, 500);
    }
  },
  /* la sveglia di ogni ora: la pulizia */
  async scheduled(evento, env) { await pulizia(env); }
};

/* ---------------------------------------------------------------------------------------------
   Documento: un oggetto per documento. Tiene il contenuto (board di zeno, lavagna di iris, versioni,
   commenti, file) e le connessioni in tempo reale di chi lo ha aperto. I permessi li ha già
   controllati il Worker: qui arrivano l'utente e il suo ruolo.
   --------------------------------------------------------------------------------------------- */
const TAB_Z = ['gruppi', 'colonne', 'elementi', 'commenti', 'allegati'];
const vuotaZ = () => ({ gruppi: {}, colonne: {}, elementi: {}, celle: {}, commenti: {}, allegati: {}, storico: [] });
/* l'ordine lo scrivono i client: ciò che non è un numero vale zero */
const ordina = (l) => l.slice().sort((a, b) => numero(a.ordine) - numero(b.ordine));
const PEZZO = 1024 * 1024, VERSIONI = 30, UP_MAX = 1900000;
const cornice = (tipo, dati) => { const o = new Uint8Array(dati.length + 1); o[0] = tipo; o.set(dati, 1); return o; };

/* presenza binaria: restituisce gli identificativi dei client contenuti in un aggiornamento, o null se è malformato */
function awCid(b) {
  let i = 0; const vu = () => { let n = 0, m = 1; for (;;) { if (i >= b.length || m > 2 ** 49) throw new Error('aw'); const x = b[i++]; n += (x & 127) * m; if (x < 128) return n; m *= 128; } };
  try { const tot = vu(), ids = []; if (tot > 20) return null; for (let k = 0; k < tot; k++) { ids.push(vu()); vu(); const l = vu(); i += l; if (i > b.length) return null; } return i === b.length ? ids : null; } catch (e) { return null; }
}

/* presenza binaria: se tra i dati di una persona il nome è il suo indirizzo email (lo usano le app quando il nome manca), se ne inoltra solo
   la parte prima della chiocciola. Restituisce l'aggiornamento riscritto, null se non c'è nulla da cambiare, false se non si legge */
function awSenzaEmail(b) {
  if (b.indexOf(64) < 0) return null;
  let i = 0, cambiato = false; const vu = () => { let n = 0, m = 1; for (;;) { if (i >= b.length || m > 2 ** 49) throw new Error('aw'); const x = b[i++]; n += (x & 127) * m; if (x < 128) return n; m *= 128; } };
  const out = [], metti = (n) => { while (n > 127) { out.push((n % 128) | 128); n = Math.floor(n / 128); } out.push(n); };
  try {
    const tot = vu(); metti(tot);
    for (let k = 0; k < tot; k++) {
      metti(vu()); metti(vu()); const l = vu(); let t = new TextDecoder().decode(b.subarray(i, i + l)); i += l;
      const st = JSON.parse(t, (c, v) => c === '__proto__' ? undefined : v);
      if (st && st.utente && typeof st.utente === 'object' && typeof st.utente.nome === 'string' && st.utente.nome.indexOf('@') >= 0) { st.utente.nome = st.utente.nome.split('@')[0] || 'Utente'; t = JSON.stringify(st); cambiato = true; }
      const bt = new TextEncoder().encode(t); metti(bt.length); for (const x of bt) out.push(x);
    }
    return cambiato ? Uint8Array.from(out) : null;
  } catch (e) { return false; }
}

/* avanzamento di una board: stessa regola dell'app (un elemento è completato quando il suo stato conta come "fatto").
   I dati arrivano dai client: ogni lettura regge anche forme inattese */
const opzioni = (c) => c && Array.isArray(c.opzioni) ? c.opzioni.filter((o) => o && typeof o === 'object') : [];
function calcola(b) {
  const cols = ordina(Object.values(b.colonne).filter((c) => c && !c.eliminato));
  const st = cols.find((c) => c.tipo === 'stato' && opzioni(c).some((o) => o.fatto)) || cols.find((c) => c.tipo === 'stato');
  const opz = opzioni(st), esplicite = opz.some((o) => o.fatto);
  const fatte = new Set(opz.filter((o) => esplicite ? o.fatto : /^(fatto|completat|done|chiuso|pubblicat)/i.test(stringa(o.nome))).map((o) => o.id));
  const gruppo = (e) => typeof e.gruppo === 'string' && ha(b.gruppi, e.gruppo) ? b.gruppi[e.gruppo] : null, elem = (id) => typeof id === 'string' && ha(b.elementi, id) ? b.elementi[id] : null;
  const vivo = (e) => !!e && !e.eliminato && !!gruppo(e) && !gruppo(e).eliminato;
  const tutti = Object.values(b.elementi).filter((e) => e && typeof e === 'object' && typeof e.id === 'string');
  const top = tutti.filter((e) => vivo(e) && !e.padre);
  const sub = tutti.filter((e) => vivo(e) && e.padre && vivo(elem(e.padre)) && !elem(e.padre).padre);
  const ok = (e) => !!st && fatte.has((b.celle[e.id + '|' + st.id] || {}).v);
  const figli = new Map(); sub.forEach((e) => { if (!figli.has(e.padre)) figli.set(e.padre, []); figli.get(e.padre).push(e); });
  const el = {};
  sub.forEach((e) => { el[e.id] = ok(e) ? 100 : 0; });
  top.forEach((e) => { const f = figli.get(e.id) || []; el[e.id] = ok(e) ? 100 : f.length ? Math.round(100 * f.filter(ok).length / f.length) : 0; });
  const somma = (l) => ({ completati: l.filter((e) => el[e.id] === 100).length, totali: l.length, percentuale: l.length ? Math.round(l.reduce((s, e) => s + el[e.id], 0) / l.length) : 0 });
  const gruppi = {}; Object.values(b.gruppi).filter((g) => g && !g.eliminato && typeof g.id === 'string').forEach((g) => { gruppi[g.id] = somma(top.filter((e) => e.gruppo === g.id)); });
  return { colonnaStato: st ? st.id : null, fatte: Array.from(fatte), board: somma(top), gruppi, elementi: el };
}

/* ---------------------------------------------------------------------------------------------
   Assistente: un oggetto per persona. Tiene una richiesta per volta, controlla abilitazione e tetti subito prima di chiamare Claude e scrive il conto
   appena la risposta finisce, si interrompe o fallisce. Non conserva nulla: né richieste né contenuti né risposte.
   --------------------------------------------------------------------------------------------- */
export class Assistente extends DurableObject {
  async fetch(req) {
    if (new URL(req.url).pathname === '/ferma') { const x = this.corso; if (x) { x.ferma.abort(); await Promise.race([x.finita, new Promise((ok) => setTimeout(ok, 5000))]); } return new Response('ok'); }
    const dati = await req.json(), enc = new TextEncoder(), no = (codice, messaggio) => new Response(JSON.stringify({ t: 'errore', codice, messaggio }) + '\n');
    if (this.occupato) return no('occupato', 'L\'assistente sta già lavorando a una tua richiesta: aspetta che finisca o interrompila');
    this.occupato = true; const ferma = new AbortController(); let tardi = false, chiuso = false, battito, tempo;
    try {
      /* l'abilitazione si guarda di nuovo qui, a turno preso: tolta un istante prima, la richiesta non parte */
      if (!(await abilitato(this.env, dati.utente, dati.capo))) { this.occupato = false; return no('abilitazione', NON_ABILITATO); }
      const x = pieno(await impostazioni(this.env), await speso(this.env, dati.utente), dati.capo);
      if (x) { this.occupato = false; return no('tetto', PIENO[x]); }
    } catch (e) { this.occupato = false; throw e; }
    let finita; this.corso = { ferma, finita: new Promise((ok) => { finita = ok; }) };
    const flusso = new ReadableStream({
      start: (con) => {
        const riga = (o) => { if (!chiuso) try { con.enqueue(enc.encode(JSON.stringify(o) + '\n')); } catch (e) { chiuso = true; } };
        riga({ t: 'battito' }); battito = setInterval(() => riga({ t: 'battito' }), CFG.battitoMs); tempo = setTimeout(() => { tardi = true; ferma.abort(); }, CFG.assistenteMs);
        let detto = 0; const avanti = (n) => { const t = Date.now(); if (t - detto > 300) { detto = t; riga({ t: 'avanti', n }); } };
        this.ctx.waitUntil((async () => {
          let e; try { e = await esegui(this.env, dati, { avanti, segnale: ferma.signal }); } catch (er) { console.error('assistente', er && er.name); e = { errore: ['servizio', 'L\'assistente non risponde in questo momento: riprova tra poco'], uso: null }; }
          clearInterval(battito); clearTimeout(tempo);
          try { await this.segna(dati, e.uso); } catch (er) { console.error('assistente conto', er && er.name); }
          this.occupato = false; this.corso = null; finita();
          if (e.errore) riga({ t: 'errore', codice: tardi ? 'tempo' : e.errore[0], messaggio: tardi ? 'La risposta ha richiesto troppo tempo: chiedi una cosa per volta o seleziona meno contenuto' : e.errore[1] }); else riga({ t: 'fine', r: e.r, costo: usd(e.uso.costo) });
          if (!chiuso) { chiuso = true; try { con.close(); } catch (er) { /* già chiuso da chi leggeva */ } }
          /* l'avviso di spesa per ultimo: chi aspetta la risposta non aspetta anche l'email */
          if (e.uso) try { await avvisaSoglia(this.env); } catch (er) { console.error('soglia', er && er.name); }
        })());
      },
      /* chi aspettava ha chiuso o ha premuto Interrompi: si ferma anche Claude, e si segna ciò che è stato consumato */
      cancel: () => { chiuso = true; ferma.abort(); }
    });
    return new Response(flusso);
  }
  async segna(d, uso) {
    if (!uso || (!uso.costo && !uso.entrata)) return;
    await fai(this.env, 'INSERT INTO uso (giorno, utente, app, modello, richieste, entrata, uscita, costo) VALUES (?, COALESCE((SELECT id FROM profili WHERE id = ?), \'\'), ?, ?, 1, ?, ?, ?) ' + SOMMA_USO, ora().slice(0, 10), d.utente, d.app, d.modello, uso.entrata, uso.uscita, uso.costo);
  }
}

export class Documento extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql; this.b = null; this.tabelle();
    /* il battito non sveglia l'oggetto */
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }
  tabelle() {
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS z (tab TEXT NOT NULL, id TEXT NOT NULL, v TEXT NOT NULL, PRIMARY KEY (tab, id)) WITHOUT ROWID;' +
      'CREATE TABLE IF NOT EXISTS storico (n INTEGER PRIMARY KEY AUTOINCREMENT, il TEXT NOT NULL, v TEXT NOT NULL);' +
      'CREATE TABLE IF NOT EXISTS yup (seq INTEGER PRIMARY KEY AUTOINCREMENT, dati BLOB NOT NULL);' +
      'CREATE TABLE IF NOT EXISTS pezzi (k TEXT NOT NULL, n INTEGER NOT NULL, dati BLOB NOT NULL, PRIMARY KEY (k, n)) WITHOUT ROWID;' +
      'CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT) WITHOUT ROWID;' +
      'CREATE TABLE IF NOT EXISTS versioni (id TEXT PRIMARY KEY, il TEXT NOT NULL, da TEXT, nota TEXT, automatica INTEGER NOT NULL DEFAULT 0);' +
      'CREATE TABLE IF NOT EXISTS commenti (id TEXT PRIMARY KEY, v TEXT NOT NULL) WITHOUT ROWID;'
    );
  }
  /* cancella tutto il contenuto del documento e chiude chi è collegato */
  async distruggi() {
    for (const ws of this.ctx.getWebSockets()) { try { ws.send(JSON.stringify({ t: 'dati', cosa: 'membri' })); ws.close(4403, 'documento eliminato'); } catch (e) { /* */ } }
    this.b = null; this.cest = undefined; await this.ctx.storage.deleteAll(); this.tabelle();
  }
  /* il documento è nel cestino? Lo dice il Worker: quando lo sposta o lo ripristina, a ogni connessione che apre, e a ogni ricontrollo.
     Nel cestino il documento si legge ma non si modifica, nemmeno in tempo reale */
  nelCestino() { if (this.cest === undefined) this.cest = this.meta('cestino') === '1'; return this.cest; }
  segnaCestino(si) { if (this.nelCestino() !== !!si) { this.cest = !!si; this.metti('cestino', si ? 1 : 0); } }
  /* dal Worker: il documento entra nel cestino o ne esce. Nel cestino non si legge più con i link: gli ospiti collegati vengono scollegati */
  cestino(si, da, tab) { this.segnaCestino(si); if (si) this.ospitiFuori(null); this.diffondi({ t: 'dati', cosa: 'documenti', da }, tab); }
  /* un passaggio del giro tra i documenti (vedi giro): fa la propria parte e affida il resto agli altri. Restituisce chi è rimasto senza consegna */
  async giro(docId, cosa, resto) {
    const [mio, altri] = await Promise.allSettled([this.compito(docId, cosa), giro(this.env, resto)]);
    return (mio.status === 'rejected' ? [docId] : []).concat(altri.status === 'fulfilled' ? altri.value : resto.map((x) => x[0]));
  }
  async compito(docId, cosa) {
    if (cosa.ses) this.sessioniChiuse(cosa.ses);
    if (cosa.fuori) this.ospitiFuori(cosa.fuori);
    if (cosa.ruoli) await this.ruoliCambiati(docId, cosa.tab);
    if (cosa.via) await this.distruggi();
  }

  /* contenuti grandi a pezzi (una riga non può superare 2 MB) */
  scrivi(k, dati) {
    const b = typeof dati === 'string' ? new TextEncoder().encode(dati) : dati;
    this.sql.exec('DELETE FROM pezzi WHERE k = ?', k);
    for (let i = 0, n = 0; i < b.length || n === 0; i += PEZZO, n++) this.sql.exec('INSERT INTO pezzi (k, n, dati) VALUES (?, ?, ?)', k, n, b.slice(i, i + PEZZO).buffer);
  }
  leggi(k, comeTesto) {
    const r = this.sql.exec('SELECT dati FROM pezzi WHERE k = ? ORDER BY n', k).toArray(); if (!r.length) return null;
    const out = new Uint8Array(r.reduce((s, x) => s + x.dati.byteLength, 0)); let o = 0;
    r.forEach((x) => { out.set(new Uint8Array(x.dati), o); o += x.dati.byteLength; });
    return comeTesto ? new TextDecoder().decode(out) : out;
  }
  meta(k) { const r = this.sql.exec('SELECT v FROM meta WHERE k = ?', k).toArray()[0]; return r ? r.v : null; }
  metti(k, v) { this.sql.exec('INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)', k, String(v)); }

  /* file */
  fileScrivi(id, dataUrl) { this.scrivi('f:' + id, dataUrl); }
  fileLeggi(id) { return this.leggi('f:' + id, true); }
  fileElimina(id) { this.sql.exec('DELETE FROM pezzi WHERE k = ?', 'f:' + id); }

  /* zeno: la board resta in memoria finché l'oggetto è sveglio; su disco una riga per gruppo, colonna, elemento, cella */
  board() {
    if (this.b) return this.b;
    const b = vuotaZ();
    for (const r of this.sql.exec('SELECT tab, id, v FROM z ORDER BY tab, id')) { if (b[r.tab]) b[r.tab][r.id] = JSON.parse(r.v); }
    b.storico = this.sql.exec('SELECT v FROM storico ORDER BY n').toArray().map((r) => JSON.parse(r.v));
    return (this.b = b);
  }
  /* all'ospite la board arriva senza commenti e senza storico (la copia in memoria non si tocca) */
  zCarica(ospite) { const b = this.board(); return ospite ? Object.assign({}, b, { commenti: {}, storico: [] }) : b; }
  zApplica(chi, r, ops, tab) {
    const b = this.board(), adesso = ora(), es = { conflitti: [], celle: {}, rifiutate: [] }, sporchi = new Map(), nuovi = [];
    const rifiuta = (op, motivo) => es.rifiutate.push({ op, motivo });
    const peso = (x) => JSON.stringify(x).length, breve = (v) => peso(v === undefined ? null : v) > CFG.storicoValore ? '[valore lungo]' : v;
    let righe = TAB_Z.concat(['celle']).reduce((n, t) => n + Object.keys(b[t]).length, 0), scritte = 0;
    for (const op of ops) {
      if (!op || typeof op !== 'object') { rifiuta(op, 'Operazione non valida'); continue; }
      let dati = op.dati && typeof op.dati === 'object' && !Array.isArray(op.dati) ? op.dati : null; const tabOk = TAB_Z.includes(op.tab);
      const mio = op.tab === 'commenti' && ((op.t === 'crea' && dati && chiave(dati.id) && (!ha(b.commenti, dati.id) || b.commenti[dati.id].autore === chi)) || (op.t === 'agg' && chiave(op.id) && ha(b.commenti, op.id) && b.commenti[op.id].autore === chi));
      if (r === 'lettore' && !mio) { rifiuta(op, 'Ruolo Lettore: puoi solo commentare'); continue; }
      /* commenti: li modifica solo il loro autore. Sul commento di un altro, Editor e Admin possono soltanto segnarlo risolto o riaprirlo,
         e il solo Admin (titolare compreso) eliminarlo o ripristinarlo: ogni altro campo si scarta, e riscriverlo creandolo di nuovo non vale */
      if (op.tab === 'commenti' && !mio && (op.t === 'crea' ? dati && chiave(dati.id) && ha(b.commenti, dati.id) : op.t === 'agg' && chiave(op.id) && ha(b.commenti, op.id))) {
        const resta = {}; if (op.t === 'agg' && dati && typeof dati.risolto === 'boolean') resta.risolto = dati.risolto; if (op.t === 'agg' && dati && r === 'admin' && ha(dati, 'eliminato')) resta.eliminato = dati.eliminato;
        if (!Object.keys(resta).length) { rifiuta(op, dati && ha(dati, 'eliminato') ? 'Puoi eliminare solo i tuoi commenti' : 'Puoi modificare solo i tuoi commenti'); continue; }
        dati = resta;
      }
      if (op.t === 'cella') {
        if (!chiave(op.el) || !chiave(op.col)) { rifiuta(op, 'Operazione non valida'); continue; }
        const k = op.el + '|' + op.col, cur = ha(b.celle, k) ? b.celle[k] : null;
        if (cur && !op.forza && (cur.ver || 0) !== (op.base || 0) && JSON.stringify(cur.v) !== JSON.stringify(op.v)) { es.conflitti.push({ op, attuale: cur }); continue; }
        const nuova = { v: op.v, ver: (cur ? cur.ver || 0 : 0) + 1, da: chi, il: adesso };
        if (peso(nuova) > CFG.rigaMax) { rifiuta(op, 'Valore troppo grande'); continue; }
        if (!cur && ++righe > CFG.righeMax) { rifiuta(op, 'La board ha raggiunto la dimensione massima'); continue; }
        b.celle[k] = nuova; es.celle[k] = nuova; sporchi.set('celle\n' + k, ['celle', k]); scritte++;
        nuovi.push({ id: uid(), el: op.el, col: op.col, prima: cur ? breve(cur.v) : null, dopo: breve(op.v), da: chi, il: adesso });
      } else if (op.t === 'crea' && tabOk) {
        if (!dati || !chiave(dati.id) || !formaOk(dati, op.tab === 'colonne')) { rifiuta(op, 'Operazione non valida'); continue; }
        const prima = ha(b[op.tab], dati.id) ? b[op.tab][dati.id] : null;
        const n = Object.assign({}, dati, { creato: dati.creato || adesso, da: chi }); if (op.tab === 'commenti') n.autore = prima ? prima.autore : chi;
        if (peso(n) > (op.tab === 'commenti' ? 20000 : CFG.rigaMax)) { rifiuta(op, 'Contenuto troppo grande'); continue; }
        if (!prima && (++righe > CFG.righeMax || (op.tab === 'commenti' && Object.keys(b.commenti).length >= CFG.commentiMax))) { rifiuta(op, 'La board ha raggiunto la dimensione massima'); continue; }
        b[op.tab][n.id] = n; sporchi.set(op.tab + '\n' + n.id, [op.tab, n.id]); scritte++;
      } else if (op.t === 'agg' && tabOk) {
        if (!chiave(op.id) || !formaOk(dati || {}, op.tab === 'colonne')) { rifiuta(op, 'Operazione non valida'); continue; }
        if (!ha(b[op.tab], op.id)) continue; /* come l'adattatore locale: un aggiornamento su ciò che non c'è non fa nulla */
        const prima = b[op.tab][op.id], n = Object.assign({}, prima, dati || {}, { id: prima.id }); if (op.tab === 'commenti') n.autore = prima.autore;
        if (peso(n) > (op.tab === 'commenti' ? 20000 : CFG.rigaMax)) { rifiuta(op, 'Contenuto troppo grande'); continue; }
        if (op.tab === 'elementi' && dati && dati.nome !== undefined && dati.nome !== prima.nome) nuovi.push({ id: uid(), el: op.id, col: 'nome', prima: breve(prima.nome), dopo: breve(dati.nome), da: chi, il: adesso });
        b[op.tab][op.id] = n; sporchi.set(op.tab + '\n' + op.id, [op.tab, op.id]); scritte++;
      } else rifiuta(op, 'Operazione non valida');
    }
    /* tutto o niente: se una scrittura fallisce si torna a ciò che è su disco */
    try {
      this.ctx.storage.transactionSync(() => {
        for (const [t, id] of sporchi.values()) this.sql.exec('INSERT OR REPLACE INTO z (tab, id, v) VALUES (?, ?, ?)', t, id, JSON.stringify(b[t][id]));
        for (const x of nuovi) this.sql.exec('INSERT INTO storico (il, v) VALUES (?, ?)', x.il, JSON.stringify(x));
      });
    } catch (e) { this.b = null; throw e; }
    nuovi.forEach((x) => b.storico.push(x));
    const limite = new Date(Date.now() - 90 * 86400000).toISOString();
    if (b.storico.length && b.storico[0].il < limite) { b.storico = b.storico.filter((x) => x.il >= limite); this.sql.exec('DELETE FROM storico WHERE il < ?', limite); }
    if (scritte) this.diffondi({ t: 'dati', cosa: 'zeno', da: chi }, tab);
    return { esito: es, applicate: scritte > 0 };
  }
  zImporta(dati, tab) {
    const n = vuotaZ(), no = { errore: ['formato', 'La board contiene identificativi o campi non validi'] }; dati = dati && typeof dati === 'object' ? dati : {}; let righe = 0;
    for (const t of TAB_Z.concat(['celle'])) {
      if (!dati[t] || typeof dati[t] !== 'object') continue;
      for (const id of Object.keys(dati[t])) {
        const v = dati[t][id];
        if (!v || typeof v !== 'object' || Array.isArray(v)) return no;
        if (t === 'celle' ? !(id.split('|').length === 2 && id.split('|').every(chiave)) : !(chiave(id) && v.id === id && formaOk(v, t === 'colonne'))) return no;
        if (JSON.stringify(v).length > CFG.rigaMax || ++righe > CFG.righeMax) return { errore: ['peso', 'La board è troppo grande o contiene un elemento troppo grande'] };
        n[t][id] = v;
      }
    }
    this.b = null;
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('DELETE FROM z'); this.sql.exec('DELETE FROM storico');
      for (const t of TAB_Z.concat(['celle'])) for (const id of Object.keys(n[t])) this.sql.exec('INSERT OR REPLACE INTO z (tab, id, v) VALUES (?, ?, ?)', t, id, JSON.stringify(n[t][id]));
    });
    this.b = n; this.diffondi({ t: 'dati', cosa: 'zeno' }, tab);
    return {};
  }
  zAvanzamento() { const c = calcola(this.board()); return { board: c.board, gruppi: c.gruppi, elementi: c.elementi }; }
  /* tra gli elementi indicati, quelli che ci sono ancora (non eliminati, né loro né il gruppo né il padre) */
  zVivi(ids) { const el = calcola(this.board()).elementi; return ids.filter((id) => ha(el, id)); }
  /* chi è assegnato agli elementi indicati, in qualunque colonna di tipo persona */
  zOwner(ids) {
    const b = this.board(), el = calcola(b).elementi, pers = Object.values(b.colonne).filter((c) => c && c.tipo === 'persona' && !c.eliminato).map((c) => c.id), out = {};
    ids.forEach((id) => { if (ha(el, id)) out[id] = { nome: stringa(b.elementi[id].nome), owner: Array.from(new Set(pers.flatMap((c) => { const v = (b.celle[id + '|' + c] || {}).v; return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; }))).slice(0, 20) }; });
    return out;
  }
  /* la board e alcuni suoi elementi in breve, per chi li mostra da fuori: stato, owner, scadenza (la prima data che ha un valore, o la fine del periodo),
     avanzamento e sotto-elementi. La regola del ritardo è quella dell'app: una data passata o un periodo finito su un elemento non completato */
  zSchede(ids, oggi) {
    const b = this.board(), calc = calcola(b), col = (t) => ordina(Object.values(b.colonne).filter((c) => c && !c.eliminato && t.includes(c.tipo))), st = calc.colonnaStato && ha(b.colonne, calc.colonnaStato) ? b.colonne[calc.colonnaStato] : null;
    const pers = col(['persona']), date = col(['data', 'timeline']), cella = (e, c) => (b.celle[e + '|' + c.id] || {}).v, giorno = (v) => { const x = v && typeof v === 'object' ? v.a || v.da : v; return typeof x === 'string' && /^\d{4}-\d{2}-\d{2}/.test(x) ? x.slice(0, 10) : null; };
    const tardi = (id) => calc.elementi[id] !== 100 && date.some((c) => { const g = giorno(cella(id, c)); return !!g && g < oggi; }), figli = new Map(), vivi = Object.keys(calc.elementi);
    vivi.forEach((id) => { const p = b.elementi[id].padre; if (p) figli.set(p, (figli.get(p) || []).concat(id)); });
    const scheda = (id) => {
      const e = b.elementi[id], f = figli.get(id) || [], o = st ? opzioni(st).find((x) => x.id === cella(id, st)) : null, dc = date.find((c) => giorno(cella(id, c))), pc = pers.find((c) => { const v = cella(id, c); return Array.isArray(v) && v.length; });
      return { nome: stringa(e.nome), stato: o ? { nome: stringa(o.nome), colore: stringa(o.colore), fatto: calc.fatte.includes(o.id) } : null, owner: pc ? cella(id, pc).filter((x) => typeof x === 'string').slice(0, 10) : [], scadenza: dc ? giorno(cella(id, dc)) : null, ritardo: tardi(id), avanzamento: calc.elementi[id], fatti: f.filter((x) => calc.elementi[x] === 100).length, sotto: f.length };
    };
    const elementi = {}; ids.forEach((id) => { elementi[id] = ha(calc.elementi, id) ? scheda(id) : null; });
    return { board: Object.assign({ ritardi: vivi.filter((id) => !b.elementi[id].padre && [id].concat(figli.get(id) || []).some(tardi)).length }, calc.board), elementi };
  }
  /* gli elementi assegnati a una persona, per la pagina "Le mie attività" */
  zMie(chi, docId, titolo) {
    const b = this.board(), calc = calcola(b), out = [];
    const pers = Object.values(b.colonne).filter((c) => c && c.tipo === 'persona' && !c.eliminato).map((c) => c.id);
    const date = ordina(Object.values(b.colonne).filter((c) => c && (c.tipo === 'data' || c.tipo === 'timeline') && !c.eliminato));
    const stato = calc.colonnaStato && ha(b.colonne, calc.colonnaStato) ? b.colonne[calc.colonnaStato] : null, cella = (e, c) => (b.celle[e + '|' + c] || {}).v;
    Object.values(b.elementi).forEach((e) => {
      if (!e || typeof e.id !== 'string' || calc.elementi[e.id] === undefined) return;
      if (!pers.some((c) => { const v = cella(e.id, c); return Array.isArray(v) && v.includes(chi); })) return;
      const dc = date.find((c) => cella(e.id, c.id)), dv = dc ? cella(e.id, dc.id) : null, padre = typeof e.padre === 'string' && ha(b.elementi, e.padre) ? b.elementi[e.padre] : null, gr = typeof e.gruppo === 'string' && ha(b.gruppi, e.gruppo) ? b.gruppi[e.gruppo] : null;
      out.push({ board: docId, boardTitolo: titolo, elemento: e.id, nome: e.nome, padre: padre ? padre.nome : null, gruppo: gr ? gr.nome : undefined, data: dv && dv.da ? dv.da : dv, avanzamento: calc.elementi[e.id], stato: (stato ? opzioni(stato).find((o) => o.id === cella(e.id, stato.id)) : null) || null });
    });
    return out;
  }

  /* iris: versioni salvate (le ultime 30) e commenti, fuori dal documento Yjs */
  irisVersioni() { return this.sql.exec('SELECT id, il, da, nota, automatica FROM versioni ORDER BY il DESC, rowid DESC').toArray().map((v) => Object.assign(v, { automatica: !!v.automatica })); }
  irisSalvaVersione(chi, stato, nota, automatica) {
    const id = uid(); this.scrivi('v:' + id, JSON.stringify(stato));
    this.sql.exec('INSERT INTO versioni (id, il, da, nota, automatica) VALUES (?, ?, ?, ?, ?)', id, ora(), chi, nota || '', automatica ? 1 : 0);
    /* si tengono le ultime 30 salvate a mano e le ultime 30 automatiche: le une non fanno uscire le altre */
    for (const v of this.sql.exec('SELECT id FROM versioni WHERE automatica = ? ORDER BY il DESC, rowid DESC LIMIT -1 OFFSET ' + VERSIONI, automatica ? 1 : 0).toArray()) { this.sql.exec('DELETE FROM versioni WHERE id = ?', v.id); this.sql.exec('DELETE FROM pezzi WHERE k = ?', 'v:' + v.id); }
  }
  irisLeggiVersione(vid) {
    const v = this.sql.exec('SELECT id, il, da, nota, automatica FROM versioni WHERE id = ?', vid).toArray()[0]; if (!v) return null;
    return Object.assign(v, { automatica: !!v.automatica, stato: JSON.parse(this.leggi('v:' + vid, true) || 'null') });
  }
  irisCommenti() { return this.sql.exec('SELECT v FROM commenti ORDER BY id').toArray().map((r) => JSON.parse(r.v)).filter((c) => !c.eliminato).sort((a, b) => stringa(a.il).localeCompare(stringa(b.il))); }
  irisCommenta(chi, oggetto, t, tab) {
    if (!t) return null;
    const c = { id: uid(), oggetto, testo: t, autore: chi, il: ora(), risolto: false };
    if (JSON.stringify(oggetto === undefined ? null : oggetto).length > 2000) return { errore: ['peso', 'Commento non valido'] };
    if (this.sql.exec('SELECT COUNT(*) AS n FROM commenti').one().n >= CFG.commentiMax) return { errore: ['limite', 'Troppi commenti su questa lavagna'] };
    this.sql.exec('INSERT INTO commenti (id, v) VALUES (?, ?)', c.id, JSON.stringify(c));
    this.diffondi({ t: 'dati', cosa: 'iris-commenti', da: chi }, tab); return c;
  }
  irisAggiornaCommento(chi, r, cid, dati, tab) {
    const riga = this.sql.exec('SELECT v FROM commenti WHERE id = ?', cid).toArray()[0]; if (!riga) return {};
    const c = JSON.parse(riga.v);
    /* un commento lo modifica solo il suo autore. Sul commento di un altro, Editor e Admin possono soltanto segnarlo risolto o riaprirlo,
       e il solo Admin (titolare compreso) eliminarlo o ripristinarlo; il Lettore tocca solo i propri */
    if (c.autore !== chi && r === 'lettore') return { errore: ['permesso', 'Puoi modificare solo i tuoi commenti'] };
    if (dati.eliminato !== undefined && c.autore !== chi && r !== 'admin') return { errore: ['permesso', 'Puoi eliminare solo i tuoi commenti'] };
    const n = Object.assign({}, c);
    if (typeof dati.risolto === 'boolean') n.risolto = dati.risolto;
    if (dati.eliminato !== undefined) n.eliminato = dati.eliminato ? ora() : null;
    if (c.autore === chi && typeof dati.testo === 'string' && dati.testo.trim()) n.testo = dati.testo.trim().slice(0, 5000);
    this.sql.exec('INSERT OR REPLACE INTO commenti (id, v) VALUES (?, ?)', cid, JSON.stringify(n));
    this.diffondi({ t: 'dati', cosa: 'iris-commenti', da: chi }, tab); return {};
  }

  /* tempo reale */
  async fetch(req) {
    const info = JSON.parse(req.headers.get('x-np') || '{}'), coppia = new WebSocketPair();
    if (typeof info.cestino === 'boolean') this.segnaCestino(info.cestino);
    /* ospiti: al massimo 50 collegati per documento (le chiamate restano possibili). Chi non trova posto viene chiuso con il codice 4429
       al suo primo messaggio, il saluto: una connessione chiusa prima che il client abbia parlato gli resterebbe a metà. Fino ad allora
       non riceve nulla: i messaggi vanno solo alle connessioni con l'etichetta "dentro" */
    const pieno = !!info.ospite && this.ospiti() >= CFG.ospitiMax;
    this.ctx.acceptWebSocket(coppia[1], [pieno ? 'attesa' : 'dentro']); coppia[1].serializeAttachment(pieno ? { ospite: true, via: true, pieno: true } : info);
    if (pieno && this.ctx.getWebSockets('attesa').length > 20) coppia[1].close(4429, 'troppi ospiti');
    else if (!pieno) this.ctx.waitUntil(this.registra(coppia[1], info));
    return new Response(null, { status: 101, webSocket: coppia[0], headers: { 'Sec-WebSocket-Protocol': info.ospite ? 'np-lettura' : 'np' } });
  }
  ospiti() { let n = 0; for (const ws of this.ctx.getWebSockets()) { const a = ws.deserializeAttachment() || {}; if (a.ospite && !a.via) n++; } return n; }
  /* scollega gli ospiti: tutti (lettura spenta, documento nel cestino) oppure quelli che leggono dai link indicati (revocati, ritirati, rinnovati) */
  ospitiFuori(lista) {
    for (const ws of this.ctx.getWebSockets()) { const a = ws.deserializeAttachment() || {}; if (a.ospite && (a.pieno ? !lista : !a.via && (!lista || lista.includes(a.link)))) { a.via = true; a.pieno = false; try { ws.serializeAttachment(a); ws.close(4403, 'lettura terminata'); } catch (e) { /* */ } } }
  }
  /* la sveglia dell'oggetto suona al primo tra i termini fissi (sessione breve, link di lettura a scadenza) e il prossimo ricontrollo */
  async punta(quando) { const s = await this.ctx.storage.getAlarm(); if (!s || s > quando) await this.ctx.storage.setAlarm(quando); }
  /* appena aperta, la connessione si annota per la sua sessione (così cade subito quando la sessione viene chiusa) e la sessione si
     ricontrolla: se è stata chiusa mentre la connessione nasceva, cade ora. Poi si punta la sveglia */
  async registra(ws, a) {
    try {
      await this.punta(Math.min(a.scade || Infinity, Date.now() + (a.ogni || CFG.verificaMs)));
      if (a.ses) await this.rivalida(ws, a, true);
    } catch (e) { /* connessione già chiusa */ }
  }
  /* alla sveglia: cadono le connessioni arrivate al loro termine fisso, e chi è collegato si ricontrolla. Così anche una connessione che
     ascolta soltanto, senza mai mandare nulla, non sopravvive più di qualche minuto alla sua sessione, al suo ruolo o al suo link */
  async alarm() {
    const adesso = Date.now(); let vive = [], prossima = 0;
    for (const ws of this.ctx.getWebSockets('dentro')) {
      const a = ws.deserializeAttachment() || {}; if (a.via) continue;
      if (a.scade && a.scade <= adesso) { try { ws.close(a.ospite ? 4403 : 4401, a.ospite ? 'link scaduto' : 'sessione scaduta'); } catch (e) { /* */ } } else vive.push(ws);
    }
    if (vive.some((ws) => { const a = ws.deserializeAttachment() || {}; return adesso - (a.visto || 0) >= (a.ogni || CFG.verificaMs) - 1000; })) vive = await this.ricontrolla(vive, adesso);
    for (const ws of vive) { const a = ws.deserializeAttachment() || {}, t = Math.min(a.scade || Infinity, Math.max(adesso + 200, (a.visto || 0) + (a.ogni || CFG.verificaMs))); if (!prossima || t < prossima) prossima = t; }
    if (prossima) await this.ctx.storage.setAlarm(prossima);
  }
  /* ricontrolla tutte le connessioni con un solo gruppo di letture: le sessioni che valgono ancora, il documento (titolare, cestino, lettura
     con il link), i ruoli, i link di lettura. Chiude chi non ha più titolo, aggiorna i ruoli cambiati e restituisce le connessioni rimaste */
  async ricontrolla(vive, adesso) {
    const DB = this.env.DB, dati = vive.map((ws) => ws.deserializeAttachment() || {}), doc = (dati.find((a) => a.doc) || {}).doc, elenco = (f) => JSON.stringify(Array.from(new Set(dati.map(f).filter(Boolean)))); let r;
    try {
      r = await DB.batch([
        DB.prepare('SELECT token, utente FROM sessioni WHERE scade > ?1 AND token IN (SELECT value FROM json_each(?2))').bind(adesso, elenco((a) => a.ses)),
        DB.prepare('SELECT proprietario, eliminato, lettura FROM documenti WHERE id = ?').bind(doc || ''), DB.prepare('SELECT utente, ruolo FROM membri WHERE documento = ?').bind(doc || ''),
        DB.prepare('SELECT codice, tipo, lettura FROM inviti WHERE documento = ?1 AND (scadenza IS NULL OR scadenza > ?2) AND ((tipo = \'lettura\' AND codice IN (SELECT value FROM json_each(?3))) OR (tipo = \'email\' AND lettura IN (SELECT value FROM json_each(?4))))').bind(doc || '', new Date(adesso).toISOString(), elenco((a) => a.ospite && !a.lh && a.link), elenco((a) => a.ospite && a.lh))
      ]);
    } catch (e) {
      /* database non raggiungibile: si riprova tra poco */
      for (const ws of vive) { const b = ws.deserializeAttachment() || {}; b.visto = adesso - (b.ogni || CFG.verificaMs) + 30000; try { ws.serializeAttachment(b); } catch (x) { /* */ } }
      return vive;
    }
    const sessioni = new Set(r[0].results.map((x) => x.token + '|' + x.utente)), d = r[1].results[0], ruoli = {}, link = new Set(r[3].results.map((x) => x.tipo === 'email' ? x.lettura : x.codice));
    r[2].results.forEach((m) => { if (livello(m.ruolo) >= 0) ruoli[m.utente] = m.ruolo; }); if (d) { ruoli[d.proprietario] = 'admin'; this.segnaCestino(!!d.eliminato); }
    return vive.filter((ws) => {
      /* durante l'attesa del database la connessione può avere annotato altro: si parte da ciò che c'è ora */
      const a = ws.deserializeAttachment() || {}; let codice = 0;
      if (a.ospite) { if (!d || !d.lettura || d.eliminato || !link.has(a.lh || a.link)) codice = 4403; }
      else if (a.ses && !sessioni.has(a.ses + '|' + a.uid)) codice = 4401;
      else if (!ruoli[a.uid]) codice = 4403;
      try {
        if (codice) { if (a.ospite) { a.via = true; ws.serializeAttachment(a); } else if (codice === 4403) ws.send(JSON.stringify({ t: 'dati', cosa: 'membri' })); ws.close(codice, 'accesso terminato'); return false; }
        if (!a.ospite) a.ruolo = ruoli[a.uid]; a.visto = adesso; ws.serializeAttachment(a);
      } catch (e) { return false; }
      return true;
    });
  }
  /* chiude le connessioni aperte dalle sessioni appena chiuse (ne arriva l'impronta) */
  sessioniChiuse(lista) {
    for (const ws of this.ctx.getWebSockets()) { if (lista.includes((ws.deserializeAttachment() || {}).ses)) { try { ws.close(4401, 'sessione chiusa'); } catch (e) { /* */ } } }
  }
  diffondi(m, tranneTab, tranne) {
    const s = typeof m === 'string' || m instanceof ArrayBuffer || ArrayBuffer.isView(m) ? m : JSON.stringify(m);
    /* gli ospiti ricevono contenuto e presenza degli altri, non gli avvisi su ciò che non possono leggere (commenti, legami con altri documenti, richieste di accesso) */
    const soloPersone = !!m && m.t === 'dati' && (m.cosa === 'iris-commenti' || m.cosa === 'legami' || m.cosa === 'richieste');
    for (const ws of this.ctx.getWebSockets('dentro')) {
      if (ws === tranne) continue;
      const a = tranneTab || soloPersone ? ws.deserializeAttachment() || {} : null;
      if (soloPersone && a.ospite) continue;
      if (tranneTab && !a.ospite && a.tab === tranneTab) continue;
      try { ws.send(s); } catch (e) { /* connessione già chiusa */ }
    }
  }
  avvisa(m, tranneTab) { this.diffondi(m, tranneTab); }
  /* dopo un cambio di membri: aggiorna il ruolo di chi è collegato e chiude chi non ha più accesso */
  async ruoliCambiati(docId, tab) {
    const aperte = this.ctx.getWebSockets();
    if (aperte.length) {
      const [d, mem] = await this.env.DB.batch([this.env.DB.prepare('SELECT proprietario FROM documenti WHERE id = ?').bind(docId), this.env.DB.prepare('SELECT utente, ruolo FROM membri WHERE documento = ?').bind(docId)]);
      const ruoli = {}; mem.results.forEach((m) => { if (livello(m.ruolo) >= 0) ruoli[m.utente] = m.ruolo; }); if (d.results[0]) ruoli[d.results[0].proprietario] = 'admin';
      for (const ws of aperte) {
        const a = ws.deserializeAttachment() || {}, r = ruoli[a.uid]; if (a.ospite) continue; /* gli ospiti seguono il loro link, non i ruoli */
        try {
          if (!r) { ws.send(JSON.stringify({ t: 'dati', cosa: 'membri' })); ws.close(4403, 'accesso revocato'); }
          else if (r !== a.ruolo) { a.ruolo = r; ws.serializeAttachment(a); }
        } catch (e) { /* */ }
      }
    }
    this.diffondi({ t: 'dati', cosa: 'membri' }, tab);
  }
  /* ogni tanto si ricontrolla che la sessione valga ancora e che il ruolo non sia cambiato: chi è uscito o è stato tolto perde la connessione */
  async rivalida(ws, a, nuova) {
    a.visto = Date.now(); ws.serializeAttachment(a);
    try {
      const DB = this.env.DB, [ses, d, m] = (await DB.batch((nuova ? [DB.prepare('INSERT OR IGNORE INTO collegamenti (sessione, documento) SELECT ?1, ?2 WHERE EXISTS (SELECT 1 FROM sessioni WHERE token = ?1 AND utente = ?3 AND scade > ?4)').bind(a.ses, a.doc, a.uid, Date.now())] : []).concat([
        DB.prepare('SELECT 1 AS x FROM sessioni WHERE token = ? AND utente = ? AND scade > ?').bind(a.ses, a.uid, Date.now()),
        DB.prepare('SELECT proprietario FROM documenti WHERE id = ?').bind(a.doc), DB.prepare('SELECT ruolo FROM membri WHERE documento = ? AND utente = ?').bind(a.doc, a.uid)
      ]))).slice(-3);
      const rm = (m.results[0] || {}).ruolo, r = d.results[0] ? (d.results[0].proprietario === a.uid ? 'admin' : livello(rm) >= 0 ? rm : null) : null;
      if (!ses.results[0] || !r) { try { ws.close(ses.results[0] ? 4403 : 4401, 'accesso terminato'); } catch (e) { /* */ } return false; }
      /* durante l'attesa del database la connessione può avere annotato altro (l'identificativo di presenza): si aggiorna ciò che c'è ora */
      if (r !== a.ruolo) { a.ruolo = r; const b = ws.deserializeAttachment() || a; b.ruolo = r; ws.serializeAttachment(b); }
    } catch (e) { const b = ws.deserializeAttachment() || a; a.visto = b.visto = Date.now() - CFG.verificaMs + 30000; ws.serializeAttachment(b); /* database non raggiungibile: si riprova tra poco */ }
    return true;
  }
  /* il saluto che chiede lo stato intero costa una lettura di tutta la lavagna: ogni connessione ne ha pochi ogni 10 secondi (l'ospite meno
     del collaboratore). Oltre, la connessione si chiude con il codice 4408: il client si ricollega da solo e si riallinea, e chi insiste
     incontra il freno al minuto delle aperture. Restituisce vero se lo stato si può mandare */
  saluto(ws, a) {
    const adesso = Date.now(); if (adesso - (a.s0 || 0) > CFG.salutiMs) { a.s0 = adesso; a.sn = 0; }
    a.sn = (a.sn || 0) + 1; ws.serializeAttachment(a);
    if (a.sn <= (a.ospite ? CFG.salutiOspite : CFG.salutiMembro)) return true;
    try { ws.close(4408, 'troppe richieste dello stato'); } catch (e) { /* */ } return false;
  }
  /* stato della lavagna: l'ultima copia compatta più gli aggiornamenti arrivati dopo (quelli grandi stanno a pezzi) */
  mandaStato(ws) {
    const copia = this.leggi('ysnap'); if (copia && copia.length) ws.send(cornice(0, copia));
    let seq = +(this.meta('snapSeq') || 0), n = 0;
    for (const r of this.sql.exec('SELECT seq, dati FROM yup ORDER BY seq')) { const d = r.dati.byteLength ? new Uint8Array(r.dati) : this.leggi('yu:' + r.seq); if (d && d.length) ws.send(cornice(0, d)); seq = r.seq; n++; }
    ws.send(JSON.stringify({ t: 'pronto', seq, n, ora: Date.now(), ospiti: this.ospiti() }));
  }
  async webSocketMessage(ws, msg) {
    const a = ws.deserializeAttachment() || {};
    if (a.ospite) {
      /* l'ospite riceve soltanto. Di ciò che manda valgono il saluto (per avere lo stato, poche volte: vedi saluto) e la richiesta delle presenze,
         non più di una ogni 5 secondi; modifiche, presenza e cursore si scartano, e non prende mai un identificativo di presenza */
      if (a.pieno) { try { ws.close(4429, 'troppi ospiti'); } catch (e) { /* */ } return; }
      if (a.via || typeof msg !== 'string' || msg.length > 2000) return;
      let m; try { m = JSON.parse(msg); } catch (e) { return; }
      if (m && m.t === 'ciao') { if (!m.y) ws.send(JSON.stringify({ t: 'pronto', ora: Date.now(), ospiti: this.ospiti() })); else if (this.saluto(ws, a)) this.mandaStato(ws); }
      else if (m && m.t === 'awq' && Date.now() - (a.q || 0) > 5000) { a.q = Date.now(); ws.serializeAttachment(a); this.diffondi({ t: 'awq' }, null, ws); }
      return;
    }
    if (a.ses && Date.now() - (a.visto || 0) > CFG.verificaMs && !(await this.rivalida(ws, a))) return;
    const no = (motivo) => { try { ws.send(JSON.stringify({ t: 'rifiuto', motivo })); } catch (e) { /* */ } };
    if (typeof msg === 'string') {
      if (msg.length > 20000) return;
      let m; try { m = JSON.parse(msg, (k, v) => k === '__proto__' ? undefined : v); } catch (e) { return; }
      if (!m || typeof m !== 'object') return;
      if (m.t === 'ciao') {
        /* l'identificativo di presenza resta legato a chi lo dichiara: nessun altro può usarlo per parlare o per farlo sparire */
        const cid = Number.isSafeInteger(m.cid) && m.cid >= 0 ? m.cid : null;
        if (cid !== null && this.ctx.getWebSockets().some((x) => { const y = x !== ws && x.deserializeAttachment(); return y && y.cid === cid && y.uid !== a.uid; })) return no('Identificativo di presenza già in uso');
        a.cid = cid; ws.serializeAttachment(a);
        if (!m.y) ws.send(JSON.stringify({ t: 'pronto', ora: Date.now(), ospiti: this.ospiti() })); else if (this.saluto(ws, a)) this.mandaStato(ws);
      }
      /* presenza: l'identità la mette il server; un nome che è un indirizzo email si accorcia alla parte prima della chiocciola. Porta anche quanti ospiti sono collegati */
      else if (m.t === 'pres') { m.tab = a.tab; if (m.u && typeof m.u === 'object') m.u = { id: a.uid, nome: testo(m.u.nome, 80).split('@')[0] || 'Utente' }; this.diffondi({ t: 'pres', doc: a.doc, tab: a.tab, u: m.u || undefined, via: m.via ? true : undefined, ts: typeof m.ts === 'number' ? m.ts : undefined, ospiti: this.ospiti() }, null, ws); }
      else if (m.t === 'awq') this.diffondi({ t: 'awq' }, null, ws);
      return;
    }
    const b = new Uint8Array(msg), tipo = b[0];
    if (tipo === 1) {
      if (b.length > CFG.awMax) return;
      const ids = awCid(b.subarray(1)); if (!ids || a.cid == null || ids.some((x) => x !== a.cid)) return;
      const pulita = awSenzaEmail(b.subarray(1)); if (pulita === false) return;
      this.diffondi(pulita ? cornice(1, pulita) : msg, null, ws); return;
    }
    if (livello(a.ruolo) < livello('editor')) return no('Il tuo ruolo non consente di modificare la lavagna');
    /* nel cestino la lavagna si legge ma non si modifica: né aggiornamenti né copie compatte, da connessioni nuove come da quelle già aperte */
    if ((tipo === 0 || tipo === 2) && this.nelCestino()) return no('Il documento è nel cestino: ripristinalo per modificarlo');
    if (tipo === 0) {
      if (b.length < 3 || b.length > CFG.upMax) return no('Modifica troppo grande');
      if (this.sql.exec('SELECT COUNT(*) AS n FROM yup').one().n >= CFG.yupMax) return no('Troppe modifiche in attesa sul server: ricarica la pagina');
      const dati = b.slice(1);
      if (dati.length <= PEZZO) this.sql.exec('INSERT INTO yup (dati) VALUES (?)', dati.buffer);
      else this.ctx.storage.transactionSync(() => { const seq = this.sql.exec('INSERT INTO yup (dati) VALUES (?) RETURNING seq', new ArrayBuffer(0)).one().seq; this.scrivi('yu:' + seq, dati); });
      this.diffondi(msg, null, ws);
    } else if (tipo === 2 && b.length > 5 && b.length <= 2 * CFG.upMax) {
      /* copia compatta mandata da un client che ha già ricevuto tutto fino a seq: sostituisce gli aggiornamenti fino a lì.
         La copia precedente resta da parte ("ysnap0"), come rete di sicurezza */
      const seq = new DataView(b.buffer).getUint32(1), fatta = +(this.meta('snapSeq') || 0), ultimo = this.sql.exec('SELECT COALESCE(MAX(seq), 0) AS m FROM yup').one().m;
      if (seq < fatta || seq > Math.max(ultimo, fatta)) return;
      this.ctx.storage.transactionSync(() => {
        this.sql.exec('DELETE FROM pezzi WHERE k = ?', 'ysnap0'); this.sql.exec('UPDATE pezzi SET k = ? WHERE k = ?', 'ysnap0', 'ysnap');
        this.scrivi('ysnap', b.slice(5));
        for (const r of this.sql.exec('SELECT seq FROM yup WHERE seq <= ? AND length(dati) = 0', seq).toArray()) this.sql.exec('DELETE FROM pezzi WHERE k = ?', 'yu:' + r.seq);
        this.sql.exec('DELETE FROM yup WHERE seq <= ?', seq); this.metti('snapSeq', seq);
      });
    }
  }
  webSocketClose(ws, codice) {
    const a = ws.deserializeAttachment() || {};
    if (!a.ospite) this.diffondi({ t: 'via', tab: a.tab, cid: a.cid }, null, ws);
    try { ws.close(codice === 1005 || codice === 1006 ? 1000 : codice, 'chiuso'); } catch (e) { /* */ }
    /* chiusa l'ultima connessione di una sessione su questo documento, se ne toglie l'annotazione */
    if (a.ses && a.doc && !this.ctx.getWebSockets().some((x) => x !== ws && (x.deserializeAttachment() || {}).ses === a.ses)) this.ctx.waitUntil(this.env.DB.prepare('DELETE FROM collegamenti WHERE sessione = ? AND documento = ?').bind(a.ses, a.doc).run().catch(() => { /* resta fino alla fine della sessione */ }));
  }
  webSocketError(ws) { this.webSocketClose(ws, 1011); }
}
