/* nucleo - server comune di iris e zeno su Cloudflare.
   Un Worker (accesso con password o con codice via email, documenti, condivisione), un database D1 (conti e documenti)
   e un Durable Object per documento (contenuto, file e tempo reale).
   Le funzioni hanno gli stessi nomi dell'adattatore locale nucleo/dati.js, e le stesse regole dei ruoli. */
import { DurableObject } from 'cloudflare:workers';

const CFG = {
  cifre: 6, durataMin: 10, attesaSec: 60, tentativi: 5, codiciOra: 6, emailGiorno: 280, sessioneGiorni: 60,
  fileMax: 5 * 1024 * 1024, fileDocMax: 100 * 1024 * 1024, corpoMax: 8 * 1024 * 1024, rigaMax: 1000000,
  docMax: 1000, contattiMax: 500, opsMax: 5000, emailNuoveGiorno: 150, codiciIpGiorno: 30, fileUtenteMax: 1024 * 1024 * 1024,
  visteMax: 100, invitiMax: 50, commentiMax: 3000, righeMax: 60000, storicoValore: 2000, yupMax: 20000, upMax: 16 * 1024 * 1024, awMax: 65536, verificaMs: 300000,
  /* password: giri dell'impronta sul server, errori prima del blocco e sua durata, minuti in cui una sessione nata da un codice può impostarla
     senza quella attuale, avvisi per email al giorno. La fatica contro chi indovina la fanno i 600.000 giri nel browser: qui i giri sono pochi
     perché l'accesso resti nei 10 millisecondi di calcolo del piano gratuito di Cloudflare (10.000 giri ne chiedono circa 2; il massimo dei Worker è 100.000) */
  giri: 10000, errori: 5, bloccoMin: 15, recenteMin: 10, avvisiGiorno: 3,
  /* sessioni: durata di quella breve, ogni quanto si annota l'ultimo uso, quante per persona; durata del lasciapassare tra le app */
  breveOre: 12, vistoMs: 300000, sessioniMax: 50, passaSec: 30
};
const APP = { iris: { nome: 'iris', url: 'https://iris.nautargo.com' }, zeno: { nome: 'zeno', url: 'https://zeno.nautargo.com' } };
const RUOLI = ['lettore', 'editor', 'proprietario'];
const INVITABILI = ['lettore', 'editor'];
const livello = (r) => RUOLI.indexOf(r);
const EMAIL_OK = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const CHIAVE_OK = /^[0-9a-f]{64}$/;
const STATO = { accesso: 401, credenziali: 401, permesso: 403, origine: 403, assente: 404, attesa: 429, peso: 413, config: 503, cestino: 409 };

class Err extends Error { constructor(codice, msg, extra) { super(msg); this.codice = codice; Object.assign(this, extra || {}); } }

const ora = () => new Date().toISOString();
const uid = () => crypto.randomUUID();
const testo = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
/* identificativi che arrivano dal client: solo lettere, cifre, trattino e trattino basso, mai nomi speciali degli oggetti */
const chiave = (s) => typeof s === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(s) && s !== '__proto__' && s !== 'constructor' && s !== 'prototype';
const ha = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
/* i campi che finiscono in classi e stili delle pagine hanno una forma obbligata */
const formaOk = (d, colonna) => (d.tipo === undefined || d.tipo === null || (typeof d.tipo === 'string' && (colonna ? /^[a-z0-9_-]{1,30}$/ : /^[A-Za-z0-9_.+\/ -]{0,100}$/).test(d.tipo))) && (d.colore === undefined || d.colore === null || (typeof d.colore === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(d.colore))) &&
  (d.opzioni === undefined || (Array.isArray(d.opzioni) && d.opzioni.length <= 200 && d.opzioni.every((o) => o && typeof o === 'object' && chiave(String(o.id)) && formaOk({ colore: o.colore }))));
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
/* il profilo proprio: della password dice solo se c'è */
const profilo = (r) => r ? { id: r.id, email: r.email, nome: r.nome || '', avatar: r.avatar || null, preferenze: JSON.parse(r.preferenze || '{}'), creato: r.creato, haPassword: !!r.password } : null;
const documento = (r, ruolo) => ({ id: r.id, app: r.app, titolo: r.titolo, descrizione: r.descrizione || '', proprietario: r.proprietario, creato: r.creato, modificato: r.modificato, eliminato: r.eliminato || null, ruolo });

/* l'oggetto del documento, vincolato alla giurisdizione configurata (in produzione l'Unione Europea; in locale non è disponibile) */
const stanza = (env, id) => { const g = env.GIURISDIZIONE, ns = g && g !== 'no' ? env.DOC.jurisdiction(g) : env.DOC; return ns.get(ns.idFromName(String(id))); };
const esito = (x) => { if (x && x.errore) throw new Err(x.errore[0], x.errore[1]); return x; };

async function freno(f, k) { if (!f) return; const { success } = await f.limit({ key: k }); if (!success) throw new Err('attesa', 'Troppe richieste: riprova tra un minuto', { attesa: 60 }); }

/* sessione e ruoli */
async function io(c) {
  if (c.u !== undefined) return c.u;
  if (!c.token) return (c.u = null);
  const h = await sha(c.token), adesso = Date.now();
  const r = await uno(c.env, 'SELECT p.*, s.id AS s_id, s.visto AS s_visto, s.scade AS s_scade, s.app AS s_app, s.persistente AS s_persistente, s.verifica AS s_verifica FROM sessioni s JOIN profili p ON p.id = s.utente WHERE s.token = ? AND s.scade > ?', h, adesso);
  /* c.s: la sessione di questa chiamata (h è l'impronta del gettone, id l'identificativo pubblico) */
  c.s = r ? { h, id: r.s_id, scade: r.s_scade, persistente: !!r.s_persistente, verifica: r.s_verifica } : null;
  /* l'ultimo uso si annota ogni pochi minuti; solo la sessione persistente si rinnova, quella breve tiene la scadenza di nascita.
     Le sessioni nate prima della 0.7 ricevono app ed etichetta al primo uso */
  if (r && (adesso - r.s_visto > CFG.vistoMs || (!r.s_app && c.app))) await fai(c.env, 'UPDATE sessioni SET visto = ?1, scade = CASE WHEN persistente = 1 THEN ?2 ELSE scade END, app = CASE WHEN app = \'\' THEN ?3 ELSE app END, etichetta = CASE WHEN etichetta = \'\' THEN ?4 ELSE etichetta END WHERE token = ?5', adesso, adesso + CFG.sessioneGiorni * 86400000, c.app || '', etichetta(c.ua), h);
  return (c.u = profilo(r));
}
async function devoEssere(c) { const u = await io(c); if (!u) throw new Err('accesso', 'Accesso richiesto'); return u; }
async function serve(c, docId, minimo) {
  const u = await devoEssere(c);
  const d = await uno(c.env, 'SELECT d.*, m.ruolo AS m_ruolo FROM documenti d LEFT JOIN membri m ON m.documento = d.id AND m.utente = ?2 WHERE d.id = ?1', String(docId), u.id);
  if (!d) throw new Err('assente', 'Documento non trovato');
  const r = d.proprietario === u.id ? 'proprietario' : d.m_ruolo;
  if (!r) throw new Err('permesso', 'Non hai accesso a questo documento');
  if (livello(r) < livello(minimo)) throw new Err('permesso', 'Il tuo ruolo su questo documento non consente l\'operazione');
  return { u, r, d: documento(d, r) };
}
/* per le scritture: un documento nel cestino non si modifica finché non viene ripristinato */
async function scrive(c, docId, minimo) { const x = await serve(c, docId, minimo); if (x.d.eliminato) throw new Err('cestino', 'Il documento è nel cestino: ripristinalo per modificarlo'); return x; }
const avvisa = (c, docId, cosa) => stanza(c.env, docId).avvisa({ t: 'dati', cosa, da: c.u ? c.u.id : null }, c.tab);
const ruoliCambiati = (c, docId) => stanza(c.env, docId).ruoliCambiati(String(docId), c.tab);
const tocca = (c, docId) => fai(c.env, 'UPDATE documenti SET modificato = ? WHERE id = ?', ora(), String(docId));
const mettiMembro = (env, docId, utente, ruolo) => env.DB.prepare('INSERT INTO membri (documento, utente, ruolo, dal) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(documento, utente) DO UPDATE SET ruolo = ?3').bind(docId, utente, ruolo, ora());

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
    method: 'POST', headers: { 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ sender: { name: env.NOME_MITTENTE || 'nautargo', email: mittente(env) }, to: [{ email: a }], subject: oggetto, htmlContent: corpo.html, textContent: corpo.txt, tags: [tag] })
  });
  /* nei log solo lo stato e la sigla dell'errore: mai indirizzi o contenuti */
  if (!r.ok) { let sigla = ''; try { sigla = String((await r.json()).code || '').slice(0, 40); } catch (e) { /* */ } console.error('brevo', r.status, sigla); throw new Err('email', 'Non riesco a inviare l\'email in questo momento: riprova tra poco'); }
}
/* i contatori dei giorni passati si cancellano: indirizzi di rete e identificativi non restano oltre la giornata */
const scordaContatori = (env, giorno) => fai(env, 'DELETE FROM contatori WHERE ' + ['email', 'nuove', 'ip', 'avviso'].map((k, i) => '(chiave LIKE \'' + k + ':%\' AND chiave < ?' + (i + 1) + ')').join(' OR '), 'email:' + giorno, 'nuove:' + giorno, 'ip:' + giorno, 'avviso:' + giorno);
async function mandaEmail(c, email, codice, link) {
  const giorno = ora().slice(0, 10);
  /* tetti giornalieri: per indirizzo, per le email mai viste (così chi ha già un conto entra anche se qualcuno abusa) e in totale */
  if ((await conta(c.env, 'ip:' + giorno + ':' + ipChiave(c.ip))).n > CFG.codiciIpGiorno) throw new Err('attesa', 'Troppe richieste da questa rete oggi: riprova domani', { attesa: 3600 });
  if (!(await uno(c.env, 'SELECT 1 AS x FROM profili WHERE email = ?', email)) && (await conta(c.env, 'nuove:' + giorno)).n > CFG.emailNuoveGiorno) throw new Err('attesa', 'Troppe nuove iscrizioni oggi: riprova domani', { attesa: 3600 });
  if ((await conta(c.env, 'email:' + giorno)).n > CFG.emailGiorno) throw new Err('attesa', 'Troppi accessi richiesti oggi: riprova domani', { attesa: 3600 });
  await scordaContatori(c.env, giorno);
  const base = c.origine && origini(c.env).includes(c.origine) ? c.origine : (APP[c.app] || APP.iris).url;
  await spedisci(c.env, email, codice + ' è il tuo codice di accesso a nautargo', corpoEmail(codice, base + '/#/accesso/' + link, mittente(c.env)), 'accesso');
}
/* l'avviso del cambio di password: al massimo 3 al giorno per persona e dentro il tetto giornaliero di tutte le email.
   Se non parte, la password vale lo stesso. In modalità prova l'email non parte e l'esito torna nella risposta */
async function avvisaPassword(c, u) {
  const prova = c.env.EMAIL_PROVA === '1', giorno = ora().slice(0, 10), oggetto = 'La password del tuo conto nautargo è stata modificata';
  try {
    if (!prova && !c.env.BREVO_API_KEY) return null;
    if ((await conta(c.env, 'avviso:' + giorno + ':' + u.id)).n > CFG.avvisiGiorno) return null;
    if (!prova && (await conta(c.env, 'email:' + giorno)).n > CFG.emailGiorno) return null;
    if (!prova) await spedisci(c.env, u.email, oggetto, corpoAvviso(mittente(c.env)), 'avviso');
    return { a: u.email, oggetto };
  } catch (e) { if (!(e instanceof Err)) console.error('avviso', e && e.name); return null; }
}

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
/* una prova di password per un indirizzo. Si conta prima del confronto, così le prove in parallelo non superano il limite;
   al quinto errore la password resta bloccata 15 minuti. Vale allo stesso modo per gli indirizzi senza conto o senza password:
   né l'errore né il blocco dicono chi è iscritto. Gli errori più vecchi di un giorno non contano */
async function provaPassword(c, email, chiave, conservata) {
  const k = await chiaveTentativi(email), adesso = Date.now();
  const t = await uno(c.env, 'INSERT INTO tentativi (chiave, errori, blocco, visto) VALUES (?1, 1, 0, ?2) ON CONFLICT(chiave) DO UPDATE SET errori = CASE WHEN blocco > ?2 THEN errori WHEN visto < ?3 THEN 1 ELSE errori + 1 END, visto = ?2 RETURNING errori, blocco', k, adesso, adesso - 86400000);
  const bloccata = (s) => new Err('attesa', 'Troppi tentativi: la password è bloccata per ' + Math.ceil(s / 60) + ' minuti. Puoi entrare con un codice via email', { attesa: s });
  if (t.blocco > adesso) throw bloccata(Math.ceil((t.blocco - adesso) / 1000));
  if (t.errori <= CFG.errori && await chiaveGiusta(chiave, conservata)) { await fai(c.env, 'DELETE FROM tentativi WHERE chiave = ?', k); return true; }
  if (t.errori < CFG.errori) return false;
  await fai(c.env, 'UPDATE tentativi SET blocco = ?, errori = 0 WHERE chiave = ?', adesso + CFG.bloccoMin * 60000, k); throw bloccata(CFG.bloccoMin * 60);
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
  if (c.env.EMAIL_PROVA === '1' && resta && typeof resta === 'object' && resta.provaMs > 0) return { persistente: false, scade: Date.now() + Math.min(+resta.provaMs, CFG.breveOre * 3600000) };
  return { persistente: resta === undefined || resta === null || !!resta };
}

/* chiude le sessioni che rispettano una condizione sulla tabella delle sessioni: con loro cadono i lasciapassare che hanno chiesto
   e, subito, le connessioni in tempo reale che hanno aperto. Restituisce quante ne ha chiuse */
async function chiudi(env, cond, ...p) {
  const [aperte] = await env.DB.batch([
    env.DB.prepare('SELECT s.token, k.documento FROM sessioni s LEFT JOIN collegamenti k ON k.sessione = s.token WHERE ' + cond).bind(...p),
    env.DB.prepare('DELETE FROM collegamenti WHERE sessione IN (SELECT token FROM sessioni WHERE ' + cond + ')').bind(...p),
    env.DB.prepare('DELETE FROM lasciapassare WHERE sessione IN (SELECT id FROM sessioni WHERE ' + cond + ')').bind(...p),
    env.DB.prepare('DELETE FROM sessioni WHERE ' + cond).bind(...p)
  ]);
  const chiuse = new Set(), perDoc = new Map();
  aperte.results.forEach((r) => { chiuse.add(r.token); if (r.documento) perDoc.set(r.documento, (perDoc.get(r.documento) || []).concat(r.token)); });
  await Promise.allSettled(Array.from(perDoc).slice(0, 40).map(([doc, lista]) => stanza(env, doc).sessioniChiuse(lista)));
  return chiuse.size;
}
/* apre una sessione per una persona. opz: persistente, scade (solo per la breve: quella che nasce da un lasciapassare eredita la scadenza),
   verifica (momento della verifica via email da cui nasce, 0 se nasce da una password) */
async function apri(c, p, opz) {
  const token = casuale(48), adesso = Date.now(), scade = opz.persistente ? adesso + CFG.sessioneGiorni * 86400000 : opz.scade || adesso + CFG.breveOre * 3600000;
  const r = await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM sessioni WHERE scade < ?').bind(adesso), c.env.DB.prepare('DELETE FROM lasciapassare WHERE scade < ?').bind(adesso),
    c.env.DB.prepare('DELETE FROM collegamenti WHERE sessione NOT IN (SELECT token FROM sessioni)'), c.env.DB.prepare('DELETE FROM tentativi WHERE visto < ?1 AND blocco < ?2').bind(adesso - 86400000, adesso),
    c.env.DB.prepare('INSERT INTO sessioni (token, utente, creato, visto, scade, id, app, etichetta, persistente, verifica) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(await sha(token), p.id, adesso, adesso, scade, uid(), c.app || appDi(c.origine) || '', etichetta(c.ua), opz.persistente ? 1 : 0, opz.verifica || 0),
    c.env.DB.prepare('SELECT COUNT(*) AS n FROM sessioni WHERE utente = ?').bind(p.id)
  ]);
  /* oltre il numero massimo per persona si chiudono le sessioni usate meno di recente */
  if (r[5].results[0].n > CFG.sessioniMax) await chiudi(c.env, 'utente = ?1 AND token IN (SELECT token FROM sessioni WHERE utente = ?1 ORDER BY visto DESC, creato DESC LIMIT -1 OFFSET ' + CFG.sessioniMax + ')', p.id);
  return { token, profilo: profilo(p), haPassword: !!p.password };
}
/* gli inviti per email in attesa si attivano all'accesso con quella email */
const attivaInviti = (c, p) => c.env.DB.batch([
  c.env.DB.prepare('INSERT INTO membri (documento, utente, ruolo, dal) SELECT i.documento, ?1, i.ruolo, ?3 FROM inviti i JOIN documenti d ON d.id = i.documento WHERE i.tipo = \'email\' AND i.usato IS NULL AND i.email = ?2 AND d.proprietario <> ?1 ON CONFLICT(documento, utente) DO UPDATE SET ruolo = excluded.ruolo').bind(p.id, p.email, ora()),
  c.env.DB.prepare('UPDATE inviti SET usato = ? WHERE tipo = \'email\' AND usato IS NULL AND email = ?').bind(ora(), p.email)
]);
/* accesso riuscito con il codice o con il link dell'email: nasce il conto se manca, poi la sessione */
async function entra(c, email, resta) {
  let p = await uno(c.env, 'SELECT * FROM profili WHERE email = ?', email);
  if (!p) {
    await fai(c.env, 'INSERT INTO profili (id, email, nome, avatar, preferenze, creato) VALUES (?, ?, \'\', NULL, ?, ?) ON CONFLICT(email) DO NOTHING', uid(), email, JSON.stringify({ tema: 'sistema' }), ora());
    p = await uno(c.env, 'SELECT * FROM profili WHERE email = ?', email);
  }
  await attivaInviti(c, p);
  return apri(c, p, Object.assign(durata(c, resta), { verifica: Date.now() }));
}

/* i documenti a cui l'utente ha accesso, come sottoquery */
const MIEI = '(SELECT id FROM documenti WHERE proprietario = ?1 UNION SELECT documento FROM membri WHERE utente = ?1)';

const API = {
  /* accesso con la password: un solo errore per conto inesistente, conto senza password e password sbagliata */
  'accesso.entra': async (c, email, chiave, resta) => {
    email = testo(email, 254).toLowerCase(); await freno(c.env.FRENO_ENTRA, ipChiave(c.ip));
    const no = () => new Err('credenziali', 'Email o password non corretti');
    if (!EMAIL_OK.test(email) || typeof chiave !== 'string' || !CHIAVE_OK.test(chiave)) throw no();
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
    if (typeof chiave !== 'string' || !CHIAVE_OK.test(chiave)) throw new Err('password', 'Password non valida');
    const p = await uno(c.env, 'SELECT password FROM profili WHERE id = ?', u.id);
    if (p.password && !(c.s.verifica > 0 && Date.now() - c.s.verifica <= CFG.recenteMin * 60000)) {
      if (typeof attuale !== 'string' || !CHIAVE_OK.test(attuale)) throw new Err('credenziali', 'Scrivi la password attuale');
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
    await freno(c.env.FRENO_CODICI, c.ip);
    const adesso = Date.now(), es = await uno(c.env, 'SELECT inviato, n, finestra FROM codici WHERE email = ?', email);
    if (es && adesso - es.inviato < CFG.attesaSec * 1000) { const s = Math.ceil((CFG.attesaSec * 1000 - (adesso - es.inviato)) / 1000); throw new Err('attesa', 'Puoi chiedere un nuovo codice tra ' + s + ' secondi', { attesa: s }); }
    const nuova = !es || adesso - es.finestra > 3600000, n = nuova ? 1 : es.n + 1;
    if (n > CFG.codiciOra) { const s = Math.ceil((es.finestra + 3600000 - adesso) / 1000); throw new Err('attesa', 'Troppi codici richiesti per questa email: riprova tra ' + Math.ceil(s / 60) + ' minuti', { attesa: s }); }
    const prova = c.env.EMAIL_PROVA === '1';
    if (!prova && !c.env.BREVO_API_KEY) throw new Err('config', 'L\'invio delle email non è ancora configurato');
    /* la richiesta lega il codice al browser che lo ha chiesto: senza, i tentativi di un estraneo non consumano il codice */
    const codice = casuale(1, '123456789') + casuale(CFG.cifre - 1, '0123456789'), link = casuale(40), richiesta = casuale(24);
    await fai(c.env, 'INSERT INTO codici (email, codice, link, scade, inviato, tentativi, n, finestra, richiesta) VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6, ?7, ?8) ON CONFLICT(email) DO UPDATE SET codice = ?2, link = ?3, scade = ?4, inviato = ?5, tentativi = 0, n = ?6, finestra = ?7, richiesta = ?8',
      email, await sha(email + '|' + codice), await sha(link), adesso + CFG.durataMin * 60000, adesso, n, nuova ? adesso : es.finestra, await sha(richiesta));
    if (!prova) { try { await mandaEmail(c, email, codice, link); } catch (e) { await fai(c.env, 'UPDATE codici SET codice = NULL, link = NULL, inviato = 0 WHERE email = ?', email); throw e; } }
    return Object.assign({ inviato: true, richiesta, mittente: mittente(c.env), durataMin: CFG.durataMin, attesaSec: CFG.attesaSec }, prova ? { codiceProva: codice, linkProva: link } : {});
  },
  'accesso.verificaCodice': async (c, email, codice, richiesta, resta) => {
    email = testo(email, 254).toLowerCase(); await freno(c.env.FRENO_ACCESSO, c.ip);
    /* il tentativo si conta prima del confronto, così le prove in parallelo non superano il limite; conta solo per chi ha chiesto il codice */
    const r = await uno(c.env, 'UPDATE codici SET tentativi = tentativi + 1 WHERE email = ? AND codice IS NOT NULL AND richiesta = ? RETURNING codice, scade, tentativi', email, await sha(testo(richiesta, 60)));
    /* esauriti i tentativi cade solo il codice: il link dell'email resta valido fino alla scadenza */
    const consuma = () => fai(c.env, 'UPDATE codici SET codice = NULL WHERE email = ?', email);
    if (!r) throw new Err('codice', 'Nessun codice attivo per questa email su questo dispositivo: chiedine uno nuovo');
    if (r.scade < Date.now()) { await consuma(); throw new Err('codice', 'Codice scaduto: chiedine uno nuovo'); }
    if (r.tentativi > CFG.tentativi || r.codice !== await sha(email + '|' + testo(codice, 12))) {
      if (r.tentativi >= CFG.tentativi) { await consuma(); throw new Err('codice', 'Troppi tentativi: chiedi un nuovo codice'); }
      const resto = CFG.tentativi - r.tentativi; throw new Err('codice', 'Codice errato: ' + (resto === 1 ? 'resta 1 tentativo' : 'restano ' + resto + ' tentativi'));
    }
    /* a codice usato l'attesa si azzera: chi entra da un secondo dispositivo non deve aspettare */
    await fai(c.env, 'UPDATE codici SET codice = NULL, link = NULL, inviato = 0 WHERE email = ?', email); return entra(c, email, resta);
  },
  'accesso.verificaLink': async (c, token, resta) => {
    await freno(c.env.FRENO_ACCESSO, c.ip);
    const r = await uno(c.env, 'UPDATE codici SET codice = NULL, link = NULL, inviato = 0 WHERE link = ? AND scade >= ? RETURNING email', await sha(testo(token, 80)), Date.now());
    if (!r) throw new Err('link', 'Il link non è più valido: chiedi un nuovo codice');
    return entra(c, r.email, resta);
  },
  'accesso.utente': (c) => io(c),
  'accesso.esci': async (c) => { if (c.token) await chiudi(c.env, 'token = ?1', await sha(c.token)); },
  /* chiude tutte le sessioni della persona, su ogni dispositivo (anche questa) */
  'accesso.esciOvunque': async (c) => { const u = await devoEssere(c); await chiudi(c.env, 'utente = ?1', u.id); },
  /* dispositivi collegati: le sessioni aperte della persona, dalla più recente per ultimo uso. Mai il gettone né la sua impronta */
  'accesso.sessioni': async (c) => {
    const u = await devoEssere(c), adesso = Date.now(), data = (ms) => new Date(ms).toISOString();
    return (await tutti(c.env, 'SELECT id, app, etichetta, creato, visto, persistente FROM sessioni WHERE utente = ? AND scade > ?', u.id, adesso))
      .map((x) => ({ id: x.id, app: x.app, etichetta: x.etichetta || 'Dispositivo sconosciuto', creata: data(x.creato), ultimoUso: data(x.id === c.s.id ? adesso : x.visto), questa: x.id === c.s.id, persistente: !!x.persistente }))
      .sort((a, b) => a.ultimoUso < b.ultimoUso ? 1 : a.ultimoUso > b.ultimoUso ? -1 : 0);
  },
  'accesso.chiudiSessione': async (c, id) => { const u = await devoEssere(c); await chiudi(c.env, 'utente = ?1 AND id = ?2', u.id, testo(id, 64)); return { ok: true }; },
  'accesso.esciAltri': async (c) => { const u = await devoEssere(c); return { chiuse: await chiudi(c.env, 'utente = ?1 AND token <> ?2', u.id, c.s.h) }; },
  /* lasciapassare per l'altra app: un gettone monouso che vale 30 secondi, di cui si conserva solo l'impronta */
  'accesso.lasciapassare': async (c, app) => {
    const u = await devoEssere(c); if (typeof app !== 'string' || !ha(APP, app)) throw new Err('app', 'App sconosciuta');
    await freno(c.env.FRENO_PASSA, 'u:' + u.id);
    const gettone = casuale(48), adesso = Date.now();
    await c.env.DB.batch([c.env.DB.prepare('DELETE FROM lasciapassare WHERE scade < ?').bind(adesso), c.env.DB.prepare('INSERT INTO lasciapassare (gettone, sessione, utente, app, scade) VALUES (?, ?, ?, ?, ?)').bind(await sha(gettone), c.s.id, u.id, app, adesso + CFG.passaSec * 1000)]);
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
    const u = await devoEssere(c); dati = dati && typeof dati === 'object' ? dati : {};
    const nome = dati.nome != null ? testo(dati.nome, 80) : u.nome;
    let avatar = u.avatar;
    if (dati.avatar !== undefined) { avatar = dati.avatar || null; if (avatar && (typeof avatar !== 'string' || avatar.length > 200000 || !/^data:image\//.test(avatar))) throw new Err('avatar', 'Immagine del profilo non valida o troppo grande'); }
    const pref = Object.assign({}, u.preferenze, dati.preferenze && typeof dati.preferenze === 'object' ? dati.preferenze : {});
    if (JSON.stringify(pref).length > 4000) throw new Err('preferenze', 'Preferenze troppo grandi');
    await fai(c.env, 'UPDATE profili SET nome = ?, avatar = ?, preferenze = ? WHERE id = ?', nome, avatar, JSON.stringify(pref), u.id);
    return Object.assign({}, u, { nome, avatar, preferenze: pref });
  },
  /* elimina il conto: i propri documenti con tutto il contenuto, le partecipazioni, la rubrica, le sessioni. Non si annulla */
  'profilo.elimina': async (c, conferma) => {
    const u = await devoEssere(c); if (testo(conferma, 254).toLowerCase() !== u.email) throw new Err('conferma', 'Per eliminare il conto scrivi la tua email');
    const docs = await tutti(c.env, 'SELECT id FROM documenti WHERE proprietario = ?', u.id);
    for (const d of docs) await distruggi(c.env, d.id);
    await chiudi(c.env, 'utente = ?1', u.id);
    await c.env.DB.batch([
      c.env.DB.prepare('DELETE FROM membri WHERE utente = ?').bind(u.id), c.env.DB.prepare('DELETE FROM contatti WHERE proprietario = ?').bind(u.id),
      c.env.DB.prepare('DELETE FROM viste WHERE utente = ?').bind(u.id), c.env.DB.prepare('DELETE FROM lasciapassare WHERE utente = ?').bind(u.id),
      c.env.DB.prepare('DELETE FROM tentativi WHERE chiave = ?').bind(await chiaveTentativi(u.email)),
      c.env.DB.prepare('DELETE FROM codici WHERE email = ?').bind(u.email), c.env.DB.prepare('DELETE FROM profili WHERE id = ?').bind(u.id)
    ]);
  },
  /* si vedono per intero solo le persone con cui si condivide un documento e i contatti in rubrica;
     di un identificativo noto ma estraneo tornano solo nome e immagine, mai l'email */
  'profilo.leggi': async (c, ids) => {
    const u = await io(c), o = {}; if (!u) return o;
    /* l'email si vede solo per sé, per i propri contatti e per i membri dei propri documenti; degli altri collaboratori solo nome e immagine */
    const noti = await tutti(c.env, 'SELECT id, email, nome, avatar, (id = ?1 OR email IN (SELECT email FROM contatti WHERE proprietario = ?1) OR id IN (SELECT utente FROM membri WHERE documento IN (SELECT id FROM documenti WHERE proprietario = ?1))) AS vedo FROM profili WHERE id = ?1 OR id IN (SELECT proprietario FROM documenti WHERE id IN ' + MIEI + ') OR id IN (SELECT utente FROM membri WHERE documento IN ' + MIEI + ') OR email IN (SELECT email FROM contatti WHERE proprietario = ?1)', u.id);
    noti.forEach((p) => { o[p.id] = p.vedo ? { id: p.id, nome: p.nome || p.email, email: p.email, avatar: p.avatar || null } : { id: p.id, nome: p.nome || 'Utente', avatar: p.avatar || null }; });
    if (!Array.isArray(ids)) return o;
    ids = ids.filter((x) => typeof x === 'string').slice(0, 90);
    const altri = ids.filter((id) => !o[id]), out = {};
    if (altri.length) (await tutti(c.env, 'SELECT id, nome, avatar FROM profili WHERE id IN (' + altri.map(() => '?').join(',') + ')', ...altri)).forEach((p) => { o[p.id] = { id: p.id, nome: p.nome || 'Utente', avatar: p.avatar || null }; });
    ids.forEach((id) => { if (o[id]) out[id] = o[id]; });
    return out;
  },

  'rubrica.elenca': async (c) => {
    const u = await devoEssere(c);
    /* il legame con il profilo compare solo se c'è già un documento in comune: la rubrica non dice chi è iscritto */
    return tutti(c.env, 'SELECT k.id, k.proprietario, k.email, k.nome, k.creato, p.id AS utente, COALESCE(p.nome, \'\') AS nomeProfilo FROM contatti k LEFT JOIN profili p ON p.email = k.email AND (p.id IN (SELECT proprietario FROM documenti WHERE id IN ' + MIEI + ') OR p.id IN (SELECT utente FROM membri WHERE documento IN ' + MIEI + ')) WHERE k.proprietario = ?1 ORDER BY lower(k.nome), k.email', u.id);
  },
  'rubrica.aggiungi': async (c, dati) => {
    const u = await devoEssere(c), email = testo((dati || {}).email, 254).toLowerCase();
    if (!EMAIL_OK.test(email)) throw new Err('email', 'Indirizzo email non valido');
    if (email === u.email) throw new Err('email', 'È il tuo indirizzo');
    if ((await uno(c.env, 'SELECT COUNT(*) AS n FROM contatti WHERE proprietario = ?', u.id)).n >= CFG.contattiMax) throw new Err('limite', 'La rubrica è piena');
    const k = { id: uid(), proprietario: u.id, email, nome: testo((dati || {}).nome, 80) || email.split('@')[0], creato: ora() };
    const r = await fai(c.env, 'INSERT INTO contatti (id, proprietario, email, nome, creato) VALUES (?, ?, ?, ?, ?) ON CONFLICT(proprietario, email) DO NOTHING', k.id, k.proprietario, k.email, k.nome, k.creato);
    if (!r.meta.changes) throw new Err('doppio', 'Contatto già in rubrica');
    return k;
  },
  'rubrica.rimuovi': async (c, id) => { const u = await devoEssere(c); await fai(c.env, 'DELETE FROM contatti WHERE id = ? AND proprietario = ?', String(id), u.id); },

  'documenti.elenca': async (c, app) => {
    const u = await devoEssere(c), filtro = 'd.app = ?2 AND (d.proprietario = ?1 OR m.utente IS NOT NULL)', unione = 'FROM documenti d LEFT JOIN membri m ON m.documento = d.id AND m.utente = ?1 WHERE ' + filtro;
    const [docs, mem] = await c.env.DB.batch([
      c.env.DB.prepare('SELECT d.*, m.ruolo AS m_ruolo ' + unione + ' ORDER BY d.modificato DESC').bind(u.id, String(app)),
      c.env.DB.prepare('SELECT x.documento, x.utente FROM membri x WHERE x.documento IN (SELECT d.id ' + unione + ')').bind(u.id, String(app))
    ]);
    const perDoc = {}; mem.results.forEach((m) => { (perDoc[m.documento] = perDoc[m.documento] || []).push(m.utente); });
    return docs.results.map((d) => Object.assign(documento(d, d.proprietario === u.id ? 'proprietario' : d.m_ruolo), { membri: [d.proprietario].concat(perDoc[d.id] || []) }));
  },
  'documenti.apri': async (c, id) => (await serve(c, id, 'lettore')).d,
  'documenti.crea': async (c, app, titolo) => {
    const u = await devoEssere(c); if (typeof app !== 'string' || !ha(APP, app)) throw new Err('app', 'App sconosciuta');
    if ((await uno(c.env, 'SELECT COUNT(*) AS n FROM documenti WHERE proprietario = ?', u.id)).n >= CFG.docMax) throw new Err('limite', 'Hai raggiunto il numero massimo di documenti');
    const d = { id: uid(), app, titolo: testo(titolo, 200) || 'Senza titolo', descrizione: '', proprietario: u.id, creato: ora(), modificato: ora(), eliminato: null };
    await fai(c.env, 'INSERT INTO documenti (id, app, titolo, descrizione, proprietario, creato, modificato, eliminato) VALUES (?, ?, ?, \'\', ?, ?, ?, NULL)', d.id, d.app, d.titolo, d.proprietario, d.creato, d.modificato);
    return Object.assign(d, { ruolo: 'proprietario' });
  },
  'documenti.rinomina': async (c, id, titolo) => { const { d } = await scrive(c, id, 'editor'); await fai(c.env, 'UPDATE documenti SET titolo = ?, modificato = ? WHERE id = ?', testo(titolo, 200) || d.titolo, ora(), d.id); await avvisa(c, d.id, 'documenti'); },
  'documenti.descrivi': async (c, id, t) => { const { d } = await scrive(c, id, 'editor'); await fai(c.env, 'UPDATE documenti SET descrizione = ?, modificato = ? WHERE id = ?', testo(t, 2000), ora(), d.id); await avvisa(c, d.id, 'documenti'); },
  'documenti.tocca': async (c, id) => { const { d } = await serve(c, id, 'editor'); if (!d.eliminato) await tocca(c, d.id); },
  'documenti.elimina': async (c, id) => { const { d } = await serve(c, id, 'proprietario'); await fai(c.env, 'UPDATE documenti SET eliminato = ? WHERE id = ?', ora(), d.id); await avvisa(c, d.id, 'documenti'); },
  'documenti.ripristina': async (c, id) => { const { d } = await serve(c, id, 'proprietario'); await fai(c.env, 'UPDATE documenti SET eliminato = NULL WHERE id = ?', d.id); await avvisa(c, d.id, 'documenti'); },
  /* eliminazione definitiva, solo dal cestino: cancella il documento con contenuto, file, membri e inviti. Non si annulla */
  'documenti.distruggi': async (c, id) => { const { d } = await serve(c, id, 'proprietario'); if (!d.eliminato) throw new Err('cestino', 'Prima sposta il documento nel cestino'); await distruggi(c.env, d.id); },

  'condivisione.membri': async (c, docId) => {
    const { u, r, d } = await serve(c, docId, 'lettore'), tutto = r === 'proprietario';
    const scheda = (p, ruolo) => ({ utente: p.id, nome: p.nome || p.email || '?', email: p.email, avatar: p.avatar || null, ruolo });
    const [prop, mem, inv] = await c.env.DB.batch([
      c.env.DB.prepare('SELECT id, nome, email, avatar FROM profili WHERE id = ?').bind(d.proprietario),
      c.env.DB.prepare('SELECT p.id, p.nome, p.email, p.avatar, m.ruolo FROM membri m JOIN profili p ON p.id = m.utente WHERE m.documento = ? ORDER BY m.dal').bind(d.id),
      c.env.DB.prepare('SELECT codice, email, ruolo FROM inviti WHERE documento = ? AND tipo = \'email\' AND usato IS NULL ORDER BY creato').bind(d.id)
    ]);
    /* email e inviti in attesa li vede solo il proprietario; ciascuno vede comunque la propria email */
    const vista = (x) => tutto || x.utente === u.id ? x : Object.assign(x, { email: undefined, nome: x.nome === x.email ? 'Utente' : x.nome });
    return prop.results.map((p) => vista(scheda(p, 'proprietario'))).concat(mem.results.map((p) => vista(scheda(p, p.ruolo))), tutto ? inv.results.map((i) => ({ invito: i.codice, nome: i.email, email: i.email, ruolo: i.ruolo, inAttesa: true })) : []);
  },
  'condivisione.invita': async (c, docId, email, ruolo) => {
    const { u, d } = await serve(c, docId, 'proprietario'); email = testo(email, 254).toLowerCase();
    if (!EMAIL_OK.test(email)) throw new Err('email', 'Indirizzo email non valido');
    if (!INVITABILI.includes(ruolo)) throw new Err('ruolo', 'Ruolo non valido');
    if (email === u.email) throw new Err('email', 'Sei già il proprietario');
    const p = await uno(c.env, 'SELECT id FROM profili WHERE email = ?', email);
    if (!p && (await uno(c.env, 'SELECT COUNT(*) AS n FROM inviti WHERE documento = ? AND usato IS NULL', d.id)).n >= CFG.invitiMax) throw new Err('limite', 'Troppi inviti in attesa su questo documento');
    if (p) await mettiMembro(c.env, d.id, p.id, ruolo).run();
    else await c.env.DB.batch([
      c.env.DB.prepare('DELETE FROM inviti WHERE documento = ? AND tipo = \'email\' AND email = ? AND usato IS NULL').bind(d.id, email),
      c.env.DB.prepare('INSERT INTO inviti (codice, tipo, documento, email, ruolo, creato, scadenza, usato) VALUES (?, \'email\', ?, ?, ?, ?, NULL, NULL)').bind(casuale(16), d.id, email, ruolo, ora())
    ]);
    await ruoliCambiati(c, d.id); return { diretto: !!p };
  },
  'condivisione.cambiaRuolo': async (c, docId, utente, ruolo) => {
    const { d } = await serve(c, docId, 'proprietario'); if (!INVITABILI.includes(ruolo)) throw new Err('ruolo', 'Ruolo non valido');
    await fai(c.env, 'UPDATE membri SET ruolo = ? WHERE documento = ? AND utente = ?', ruolo, d.id, String(utente)); await ruoliCambiati(c, d.id);
  },
  'condivisione.rimuovi': async (c, docId, utente, invito) => {
    const { d } = await serve(c, docId, 'proprietario');
    if (invito) await fai(c.env, 'DELETE FROM inviti WHERE codice = ? AND documento = ?', String(invito), d.id);
    else await fai(c.env, 'DELETE FROM membri WHERE documento = ? AND utente = ?', d.id, String(utente));
    await ruoliCambiati(c, d.id);
  },
  /* chi non è proprietario può uscire da solo da un documento condiviso con lui */
  'condivisione.esci': async (c, docId) => {
    const { u, r, d } = await serve(c, docId, 'lettore'); if (r === 'proprietario') throw new Err('permesso', 'Il proprietario non può uscire dal proprio documento');
    await fai(c.env, 'DELETE FROM membri WHERE documento = ? AND utente = ?', d.id, u.id); await ruoliCambiati(c, d.id);
  },
  'condivisione.creaLink': async (c, docId, ruolo, giorni) => {
    const { d } = await serve(c, docId, 'proprietario'); if (!INVITABILI.includes(ruolo)) throw new Err('ruolo', 'Ruolo non valido');
    if ((await uno(c.env, 'SELECT COUNT(*) AS n FROM inviti WHERE documento = ? AND usato IS NULL', d.id)).n >= CFG.invitiMax) throw new Err('limite', 'Troppi inviti in attesa su questo documento');
    giorni = Math.max(0, Math.min(365, Math.floor(+giorni || 0)));
    const i = { codice: casuale(24), tipo: 'link', documento: d.id, ruolo, creato: ora(), scadenza: giorni ? new Date(Date.now() + giorni * 86400000).toISOString() : null, usato: null };
    await fai(c.env, 'INSERT INTO inviti (codice, tipo, documento, email, ruolo, creato, scadenza, usato) VALUES (?, \'link\', ?, NULL, ?, ?, ?, NULL)', i.codice, i.documento, i.ruolo, i.creato, i.scadenza);
    return i;
  },
  'condivisione.links': async (c, docId) => { const { d } = await serve(c, docId, 'proprietario'); return tutti(c.env, 'SELECT codice, tipo, documento, ruolo, creato, scadenza, usato FROM inviti WHERE documento = ? AND tipo = \'link\' ORDER BY creato', d.id); },
  'condivisione.revocaLink': async (c, codice) => {
    const i = await uno(c.env, 'SELECT documento FROM inviti WHERE codice = ? AND tipo = \'link\'', testo(codice, 80)); await devoEssere(c); if (!i) return;
    await serve(c, i.documento, 'proprietario'); await fai(c.env, 'DELETE FROM inviti WHERE codice = ?', testo(codice, 80));
  },
  'condivisione.usaLink': async (c, codice) => {
    const u = await devoEssere(c), i = await uno(c.env, 'SELECT i.documento, i.ruolo, i.scadenza, d.proprietario FROM inviti i JOIN documenti d ON d.id = i.documento WHERE i.codice = ? AND i.tipo = \'link\'', testo(codice, 80));
    if (!i) throw new Err('link', 'Link non valido o revocato');
    if (i.scadenza && new Date(i.scadenza) < new Date()) throw new Err('scaduto', 'Il link è scaduto');
    if (i.proprietario !== u.id) {
      const m = await uno(c.env, 'SELECT ruolo FROM membri WHERE documento = ? AND utente = ?', i.documento, u.id);
      if (!m || livello(m.ruolo) < livello(i.ruolo)) { await mettiMembro(c.env, i.documento, u.id, i.ruolo).run(); await ruoliCambiati(c, i.documento); }
    }
    return i.documento;
  },

  /* file: il contenuto sta nell'oggetto del documento, qui solo la scheda */
  'file.carica': async (c, docId, dataUrl, nome, tipo) => {
    const { d } = await scrive(c, docId, 'editor');
    if (typeof dataUrl !== 'string' || dataUrl.indexOf('data:') !== 0 || dataUrl.indexOf(',') < 0) throw new Err('file', 'File non valido');
    const dim = pesoDataUrl(dataUrl); if (dim > CFG.fileMax) throw new Err('peso', 'Il file supera 5 MB');
    if ((await uno(c.env, 'SELECT COALESCE(SUM(dimensione), 0) AS n FROM file WHERE documento = ?', d.id)).n + dim > CFG.fileDocMax) throw new Err('peso', 'Lo spazio per i file di questo documento è esaurito');
    if ((await uno(c.env, 'SELECT COALESCE(SUM(f.dimensione), 0) AS n FROM file f JOIN documenti x ON x.id = f.documento WHERE x.proprietario = ?', d.proprietario)).n + dim > CFG.fileUtenteMax) throw new Err('peso', 'Lo spazio per i file del proprietario è esaurito');
    const f = { id: uid(), documento: d.id, nome: testo(nome, 200) || 'file', tipo: testo(tipo, 100), dimensione: dim, creato: ora() };
    /* prima la scheda, poi il contenuto: se il contenuto non si scrive la scheda si toglie, così non restano file senza scheda */
    await fai(c.env, 'INSERT INTO file (id, documento, nome, tipo, dimensione, creato) VALUES (?, ?, ?, ?, ?, ?)', f.id, f.documento, f.nome, f.tipo, f.dimensione, f.creato);
    try { await stanza(c.env, d.id).fileScrivi(f.id, dataUrl); } catch (e) { await fai(c.env, 'DELETE FROM file WHERE id = ?', f.id); throw e; }
    return f;
  },
  'file.url': async (c, id) => { await devoEssere(c); const f = await uno(c.env, 'SELECT documento FROM file WHERE id = ?', String(id)); if (!f) return null; await serve(c, f.documento, 'lettore'); return stanza(c.env, f.documento).fileLeggi(String(id)); },
  'file.elimina': async (c, id) => { await devoEssere(c); const f = await uno(c.env, 'SELECT documento FROM file WHERE id = ?', String(id)); if (!f) return; await scrive(c, f.documento, 'editor'); await stanza(c.env, f.documento).fileElimina(String(id)); await fai(c.env, 'DELETE FROM file WHERE id = ?', String(id)); },

  'zeno.carica': async (c, id) => { const { d } = await serve(c, id, 'lettore'); return stanza(c.env, d.id).zCarica(); },
  'zeno.applica': async (c, id, ops) => {
    const { u, r, d } = await scrive(c, id, 'lettore');
    if (!Array.isArray(ops) || ops.length > CFG.opsMax) throw new Err('ops', 'Operazioni non valide');
    const x = await stanza(c.env, d.id).zApplica(u.id, r, ops, c.tab);
    if (x.applicate) await tocca(c, d.id);
    return x.esito;
  },
  'zeno.mie': async (c) => {
    const u = await devoEssere(c);
    const docs = await tutti(c.env, 'SELECT d.id, d.titolo FROM documenti d LEFT JOIN membri m ON m.documento = d.id AND m.utente = ?1 WHERE d.app = \'zeno\' AND d.eliminato IS NULL AND (d.proprietario = ?1 OR m.utente IS NOT NULL) ORDER BY d.modificato DESC LIMIT 40', u.id);
    /* una board che non risponde non toglie le attività delle altre */
    return (await Promise.allSettled(docs.map((d) => stanza(c.env, d.id).zMie(u.id, d.id, d.titolo)))).flatMap((x) => x.status === 'fulfilled' ? x.value : []);
  },
  'zeno.avanzamento': async (c, id) => { const { d } = await serve(c, id, 'lettore'); return stanza(c.env, d.id).zAvanzamento(); },
  'zeno.importa': async (c, id, b) => { const { d } = await scrive(c, id, 'proprietario'); esito(await stanza(c.env, d.id).zImporta(b, c.tab)); await tocca(c, d.id); },
  'zeno.viste': async (c, boardId) => { const u = await devoEssere(c); return (await tutti(c.env, 'SELECT v FROM viste WHERE utente = ? AND board = ?', u.id, String(boardId))).map((r) => JSON.parse(r.v)); },
  'zeno.salvaVista': async (c, v) => {
    if (!v || !chiave(v.id) || !chiave(v.board)) throw new Err('vista', 'Vista non valida');
    const { u } = await serve(c, v.board, 'lettore');
    const t = JSON.stringify(v); if (t.length > 20000) throw new Err('peso', 'Vista troppo grande');
    if ((await uno(c.env, 'SELECT COUNT(*) AS n FROM viste WHERE utente = ? AND id <> ?', u.id, v.id)).n >= CFG.visteMax) throw new Err('limite', 'Hai raggiunto il numero massimo di viste salvate');
    await fai(c.env, 'INSERT INTO viste (utente, id, board, v) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(utente, id) DO UPDATE SET board = ?3, v = ?4', u.id, v.id, v.board, t);
  },
  'zeno.eliminaVista': async (c, id) => { const u = await devoEssere(c); await fai(c.env, 'DELETE FROM viste WHERE utente = ? AND id = ?', u.id, String(id)); },

  'iris.versioni': async (c, id) => { const { d } = await serve(c, id, 'lettore'); return stanza(c.env, d.id).irisVersioni(); },
  'iris.salvaVersione': async (c, id, stato, nota, automatica) => { const { u, d } = await scrive(c, id, 'editor'); await stanza(c.env, d.id).irisSalvaVersione(u.id, stato === undefined ? null : stato, testo(nota, 200), !!automatica); },
  'iris.leggiVersione': async (c, id, vid) => { const { d } = await serve(c, id, 'lettore'); return stanza(c.env, d.id).irisLeggiVersione(String(vid)); },
  'iris.commenti': async (c, id) => { const { d } = await serve(c, id, 'lettore'); return stanza(c.env, d.id).irisCommenti(); },
  'iris.commenta': async (c, id, oggetto, t) => { const { u, d } = await scrive(c, id, 'lettore'); return esito(await stanza(c.env, d.id).irisCommenta(u.id, oggetto === undefined ? null : oggetto, testo(t, 5000), c.tab)); },
  'iris.aggiornaCommento': async (c, id, cid, dati) => { const { u, r, d } = await scrive(c, id, 'lettore'); esito(await stanza(c.env, d.id).irisAggiornaCommento(u.id, r, String(cid), dati && typeof dati === 'object' ? dati : {}, c.tab)); }
};

/* cancella un documento per sempre: contenuto nell'oggetto, poi le righe nel database */
async function distruggi(env, docId) {
  await stanza(env, docId).distruggi();
  await env.DB.batch(['file', 'membri', 'inviti', 'collegamenti'].map((t) => env.DB.prepare('DELETE FROM ' + t + ' WHERE documento = ?').bind(docId)).concat([env.DB.prepare('DELETE FROM viste WHERE board = ?').bind(docId), env.DB.prepare('DELETE FROM documenti WHERE id = ?').bind(docId)]));
}

/* tempo reale: il gettone viaggia nel sottoprotocollo, mai nell'indirizzo */
async function socket(req, env, url) {
  if ((req.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') throw new Err('ws', 'Serve una connessione WebSocket');
  const prot = (req.headers.get('Sec-WebSocket-Protocol') || '').split(',').map((s) => s.trim());
  if (prot[0] !== 'np' || !prot[1]) throw new Err('accesso', 'Accesso richiesto');
  const c = { env, token: prot[1], tab: testo(prot[2], 40), app: appDi(req.headers.get('Origin')), ua: req.headers.get('User-Agent') };
  let docId; try { docId = decodeURIComponent(url.pathname.slice(4)); } catch (e) { throw new Err('assente', 'Documento non trovato'); }
  const { u, r, d } = await serve(c, docId, 'lettore');
  /* l'oggetto riceve anche l'impronta della sessione, per chiudere la connessione quando la sessione finisce, e la scadenza di quella breve */
  return stanza(env, d.id).fetch(new Request('https://stanza/ws', { headers: { Upgrade: 'websocket', 'x-np': JSON.stringify({ uid: u.id, ruolo: r, tab: c.tab, doc: d.id, ses: c.s.h, scade: c.s.persistente ? 0 : c.s.scade, visto: Date.now() }) } }));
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
        if ((+req.headers.get('content-length') || 0) > CFG.corpoMax) throw new Err('peso', 'Richiesta troppo grande');
        const grezzo = await req.text(); if (grezzo.length > CFG.corpoMax) throw new Err('peso', 'Richiesta troppo grande');
        /* la chiave __proto__ si scarta all'ingresso: copiata in un oggetto ne cambierebbe il prototipo */
        let corpo; try { corpo = JSON.parse(grezzo, (k, v) => k === '__proto__' ? undefined : v); } catch (e) { throw new Err('richiesta', 'Richiesta non valida'); }
        const fn = corpo && Object.prototype.hasOwnProperty.call(API, corpo.f) ? API[corpo.f] : null;
        if (!fn) throw new Err('assente', 'Funzione sconosciuta');
        const aut = req.headers.get('Authorization') || '';
        const c = { env, ip: req.headers.get('CF-Connecting-IP') || 'locale', app: typeof corpo.app === 'string' && ha(APP, corpo.app) ? corpo.app : null, tab: testo(corpo.tab, 40), token: aut.indexOf('Bearer ') === 0 ? aut.slice(7) : null, origine: o, ua: req.headers.get('User-Agent') };
        if (c.token && env.FRENO) { const u = await io(c); if (u) await freno(env.FRENO, u.id); }
        const r = await fn(c, ...(Array.isArray(corpo.a) ? corpo.a : []));
        return json({ r: r === undefined ? null : r });
      }
      if (url.pathname.indexOf('/ws/') === 0) return await socket(req, env, url);
      if (url.pathname === '/') return json({ servizio: 'nucleo', ok: true, ora: Date.now() });
      throw new Err('assente', 'Risorsa non trovata');
    } catch (e) {
      if (e instanceof Err) return json({ errore: { codice: e.codice, messaggio: e.message, attesa: e.attesa } }, STATO[e.codice] || 400);
      console.error(e && e.stack ? e.stack : e);
      return json({ errore: { codice: 'server', messaggio: 'Errore del server: riprova tra poco' } }, 500);
    }
  }
};

/* ---------------------------------------------------------------------------------------------
   Documento: un oggetto per documento. Tiene il contenuto (board di zeno, lavagna di iris, versioni,
   commenti, file) e le connessioni in tempo reale di chi lo ha aperto. I permessi li ha già
   controllati il Worker: qui arrivano l'utente e il suo ruolo.
   --------------------------------------------------------------------------------------------- */
const TAB_Z = ['gruppi', 'colonne', 'elementi', 'commenti', 'allegati'];
const vuotaZ = () => ({ gruppi: {}, colonne: {}, elementi: {}, celle: {}, commenti: {}, allegati: {}, storico: [] });
const ordina = (l) => l.slice().sort((a, b) => (a.ordine || 0) - (b.ordine || 0));
const PEZZO = 1024 * 1024, VERSIONI = 30, UP_MAX = 1900000;
const cornice = (tipo, dati) => { const o = new Uint8Array(dati.length + 1); o[0] = tipo; o.set(dati, 1); return o; };

/* presenza binaria: restituisce gli identificativi dei client contenuti in un aggiornamento, o null se è malformato */
function awCid(b) {
  let i = 0; const vu = () => { let n = 0, m = 1; for (;;) { if (i >= b.length || m > 2 ** 49) throw new Error('aw'); const x = b[i++]; n += (x & 127) * m; if (x < 128) return n; m *= 128; } };
  try { const tot = vu(), ids = []; if (tot > 20) return null; for (let k = 0; k < tot; k++) { ids.push(vu()); vu(); const l = vu(); i += l; if (i > b.length) return null; } return i === b.length ? ids : null; } catch (e) { return null; }
}

/* avanzamento di una board: stessa regola dell'app (un elemento è completato quando il suo stato conta come "fatto").
   I dati arrivano dai client: ogni lettura regge anche forme inattese */
const opzioni = (c) => c && Array.isArray(c.opzioni) ? c.opzioni.filter((o) => o && typeof o === 'object') : [];
function calcola(b) {
  const cols = ordina(Object.values(b.colonne).filter((c) => c && !c.eliminato));
  const st = cols.find((c) => c.tipo === 'stato' && opzioni(c).some((o) => o.fatto)) || cols.find((c) => c.tipo === 'stato');
  const opz = opzioni(st), esplicite = opz.some((o) => o.fatto);
  const fatte = new Set(opz.filter((o) => esplicite ? o.fatto : /^(fatto|completat|done|chiuso|pubblicat)/i.test(String(o.nome))).map((o) => o.id));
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
    this.b = null; await this.ctx.storage.deleteAll(); this.tabelle();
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
    for (const r of this.sql.exec('SELECT tab, id, v FROM z')) { if (b[r.tab]) b[r.tab][r.id] = JSON.parse(r.v); }
    b.storico = this.sql.exec('SELECT v FROM storico ORDER BY n').toArray().map((r) => JSON.parse(r.v));
    return (this.b = b);
  }
  zCarica() { return this.board(); }
  zApplica(chi, r, ops, tab) {
    const b = this.board(), adesso = ora(), es = { conflitti: [], celle: {}, rifiutate: [] }, sporchi = new Map(), nuovi = [];
    const rifiuta = (op, motivo) => es.rifiutate.push({ op, motivo });
    const peso = (x) => JSON.stringify(x).length, breve = (v) => peso(v === undefined ? null : v) > CFG.storicoValore ? '[valore lungo]' : v;
    let righe = TAB_Z.concat(['celle']).reduce((n, t) => n + Object.keys(b[t]).length, 0), scritte = 0;
    for (const op of ops) {
      if (!op || typeof op !== 'object') { rifiuta(op, 'Operazione non valida'); continue; }
      const dati = op.dati && typeof op.dati === 'object' && !Array.isArray(op.dati) ? op.dati : null, tabOk = TAB_Z.includes(op.tab);
      const mio = op.tab === 'commenti' && ((op.t === 'crea' && dati && chiave(dati.id) && (!ha(b.commenti, dati.id) || b.commenti[dati.id].autore === chi)) || (op.t === 'agg' && chiave(op.id) && ha(b.commenti, op.id) && b.commenti[op.id].autore === chi));
      if (r === 'lettore' && !mio) { rifiuta(op, 'Ruolo Lettore: puoi solo commentare'); continue; }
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
  irisCommenti() { return this.sql.exec('SELECT v FROM commenti').toArray().map((r) => JSON.parse(r.v)).filter((c) => !c.eliminato).sort((a, b) => String(a.il).localeCompare(String(b.il))); }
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
    if (c.autore !== chi && r === 'lettore') return { errore: ['permesso', 'Puoi modificare solo i tuoi commenti'] };
    if (dati.eliminato && c.autore !== chi && r !== 'proprietario') return { errore: ['permesso', 'Puoi eliminare solo i tuoi commenti'] };
    /* campi modificabili: risolto ed eliminato per chi ne ha il ruolo, il testo solo per l'autore */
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
    this.ctx.acceptWebSocket(coppia[1]); coppia[1].serializeAttachment(info);
    if (info.ses) this.ctx.waitUntil(this.registra(coppia[1], info));
    return new Response(null, { status: 101, webSocket: coppia[0], headers: { 'Sec-WebSocket-Protocol': 'np' } });
  }
  /* appena aperta, la connessione si annota per la sua sessione (così cade subito quando la sessione viene chiusa) e la sessione si
     ricontrolla: se è stata chiusa mentre la connessione nasceva, cade ora. Per la sessione breve si punta la sveglia sulla scadenza */
  async registra(ws, a) {
    try {
      if (a.scade) { const sveglia = await this.ctx.storage.getAlarm(); if (!sveglia || sveglia > a.scade) await this.ctx.storage.setAlarm(a.scade); }
      await this.rivalida(ws, a, true);
    } catch (e) { /* connessione già chiusa */ }
  }
  /* le sessioni brevi hanno una scadenza fissa: quando arriva, le loro connessioni cadono da sole */
  async alarm() {
    const adesso = Date.now(); let prossima = 0;
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment() || {}; if (!a.scade) continue;
      if (a.scade <= adesso) { try { ws.close(4401, 'sessione scaduta'); } catch (e) { /* */ } }
      else if (!prossima || a.scade < prossima) prossima = a.scade;
    }
    if (prossima) await this.ctx.storage.setAlarm(prossima);
  }
  /* chiude le connessioni aperte dalle sessioni appena chiuse (ne arriva l'impronta) */
  sessioniChiuse(lista) {
    for (const ws of this.ctx.getWebSockets()) { if (lista.includes((ws.deserializeAttachment() || {}).ses)) { try { ws.close(4401, 'sessione chiusa'); } catch (e) { /* */ } } }
  }
  diffondi(m, tranneTab, tranne) {
    const s = typeof m === 'string' || m instanceof ArrayBuffer || ArrayBuffer.isView(m) ? m : JSON.stringify(m);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === tranne) continue;
      if (tranneTab && (ws.deserializeAttachment() || {}).tab === tranneTab) continue;
      try { ws.send(s); } catch (e) { /* connessione già chiusa */ }
    }
  }
  avvisa(m, tranneTab) { this.diffondi(m, tranneTab); }
  /* dopo un cambio di membri: aggiorna il ruolo di chi è collegato e chiude chi non ha più accesso */
  async ruoliCambiati(docId, tab) {
    const aperte = this.ctx.getWebSockets();
    if (aperte.length) {
      const [d, mem] = await this.env.DB.batch([this.env.DB.prepare('SELECT proprietario FROM documenti WHERE id = ?').bind(docId), this.env.DB.prepare('SELECT utente, ruolo FROM membri WHERE documento = ?').bind(docId)]);
      const ruoli = {}; mem.results.forEach((m) => { ruoli[m.utente] = m.ruolo; }); if (d.results[0]) ruoli[d.results[0].proprietario] = 'proprietario';
      for (const ws of aperte) {
        const a = ws.deserializeAttachment() || {}, r = ruoli[a.uid];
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
      const r = d.results[0] ? (d.results[0].proprietario === a.uid ? 'proprietario' : (m.results[0] || {}).ruolo) : null;
      if (!ses.results[0] || !r) { try { ws.close(ses.results[0] ? 4403 : 4401, 'accesso terminato'); } catch (e) { /* */ } return false; }
      /* durante l'attesa del database la connessione può avere annotato altro (l'identificativo di presenza): si aggiorna ciò che c'è ora */
      if (r !== a.ruolo) { a.ruolo = r; const b = ws.deserializeAttachment() || a; b.ruolo = r; ws.serializeAttachment(b); }
    } catch (e) { const b = ws.deserializeAttachment() || a; a.visto = b.visto = Date.now() - CFG.verificaMs + 30000; ws.serializeAttachment(b); /* database non raggiungibile: si riprova tra poco */ }
    return true;
  }
  /* stato della lavagna: l'ultima copia compatta più gli aggiornamenti arrivati dopo (quelli grandi stanno a pezzi) */
  mandaStato(ws) {
    const copia = this.leggi('ysnap'); if (copia && copia.length) ws.send(cornice(0, copia));
    let seq = +(this.meta('snapSeq') || 0), n = 0;
    for (const r of this.sql.exec('SELECT seq, dati FROM yup ORDER BY seq')) { const d = r.dati.byteLength ? new Uint8Array(r.dati) : this.leggi('yu:' + r.seq); if (d && d.length) ws.send(cornice(0, d)); seq = r.seq; n++; }
    ws.send(JSON.stringify({ t: 'pronto', seq, n, ora: Date.now() }));
  }
  async webSocketMessage(ws, msg) {
    const a = ws.deserializeAttachment() || {};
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
        if (m.y) this.mandaStato(ws); else ws.send(JSON.stringify({ t: 'pronto', ora: Date.now() }));
      }
      else if (m.t === 'pres') { m.tab = a.tab; if (m.u && typeof m.u === 'object') m.u = { id: a.uid, nome: testo(m.u.nome, 80) }; this.diffondi({ t: 'pres', doc: a.doc, tab: a.tab, u: m.u || undefined, via: m.via ? true : undefined, ts: typeof m.ts === 'number' ? m.ts : undefined }, null, ws); }
      else if (m.t === 'awq') this.diffondi({ t: 'awq' }, null, ws);
      return;
    }
    const b = new Uint8Array(msg), tipo = b[0];
    if (tipo === 1) {
      if (b.length > CFG.awMax) return;
      const ids = awCid(b.subarray(1)); if (!ids || a.cid == null || ids.some((x) => x !== a.cid)) return;
      this.diffondi(msg, null, ws); return;
    }
    if (a.ruolo !== 'editor' && a.ruolo !== 'proprietario') return no('Il tuo ruolo non consente di modificare la lavagna');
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
    this.diffondi({ t: 'via', tab: a.tab, cid: a.cid }, null, ws);
    try { ws.close(codice === 1005 || codice === 1006 ? 1000 : codice, 'chiuso'); } catch (e) { /* */ }
    /* chiusa l'ultima connessione di una sessione su questo documento, se ne toglie l'annotazione */
    if (a.ses && a.doc && !this.ctx.getWebSockets().some((x) => x !== ws && (x.deserializeAttachment() || {}).ses === a.ses)) this.ctx.waitUntil(this.env.DB.prepare('DELETE FROM collegamenti WHERE sessione = ? AND documento = ?').bind(a.ses, a.doc).run().catch(() => { /* resta fino alla fine della sessione */ }));
  }
  webSocketError(ws) { this.webSocketClose(ws, 1011); }
}
