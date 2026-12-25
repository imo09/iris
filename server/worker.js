/* nucleo - server comune di iris e zeno su Cloudflare.
   Un Worker (accesso con codice via email, documenti, condivisione), un database D1 (conti e documenti)
   e un Durable Object per documento (contenuto, file e tempo reale).
   Le funzioni hanno gli stessi nomi dell'adattatore locale nucleo/dati.js, e le stesse regole dei ruoli. */
import { DurableObject } from 'cloudflare:workers';

const CFG = {
  cifre: 6, durataMin: 10, attesaSec: 60, tentativi: 5, codiciOra: 6, emailGiorno: 280, sessioneGiorni: 60,
  fileMax: 5 * 1024 * 1024, fileDocMax: 100 * 1024 * 1024, corpoMax: 8 * 1024 * 1024, rigaMax: 1000000,
  docMax: 1000, contattiMax: 500, opsMax: 5000
};
const APP = { iris: { nome: 'iris', url: 'https://iris.nautargo.com' }, zeno: { nome: 'zeno', url: 'https://zeno.nautargo.com' } };
const RUOLI = ['lettore', 'editor', 'proprietario'];
const INVITABILI = ['lettore', 'editor'];
const livello = (r) => RUOLI.indexOf(r);
const EMAIL_OK = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const STATO = { accesso: 401, permesso: 403, origine: 403, assente: 404, attesa: 429, peso: 413, config: 503 };

class Err extends Error { constructor(codice, msg, extra) { super(msg); this.codice = codice; Object.assign(this, extra || {}); } }

const ora = () => new Date().toISOString();
const uid = () => crypto.randomUUID();
const testo = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const chiave = (s) => typeof s === 'string' && /^[^\n\r\0]{1,100}$/.test(s);
const ALFA = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
function casuale(n, alfabeto) {
  alfabeto = alfabeto || ALFA; const out = [], max = 256 - (256 % alfabeto.length);
  while (out.length < n) { for (const x of crypto.getRandomValues(new Uint8Array(n * 2))) { if (x < max && out.length < n) out.push(alfabeto[x % alfabeto.length]); } }
  return out.join('');
}
async function sha(t) { const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)); return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join(''); }
const pesoDataUrl = (d) => Math.round((d.length - d.indexOf(',') - 1) * 3 / 4);
const mittente = (env) => env.MITTENTE || 'noreply@nautargo.com';
const origini = (env) => Object.values(APP).map((a) => a.url).concat(String(env.ORIGINI || '').split(',').map((s) => s.trim()).filter(Boolean));

/* database */
const uno = (env, sql, ...p) => env.DB.prepare(sql).bind(...p).first();
const tutti = async (env, sql, ...p) => (await env.DB.prepare(sql).bind(...p).all()).results;
const fai = (env, sql, ...p) => env.DB.prepare(sql).bind(...p).run();
const profilo = (r) => r ? { id: r.id, email: r.email, nome: r.nome || '', avatar: r.avatar || null, preferenze: JSON.parse(r.preferenze || '{}'), creato: r.creato } : null;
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
  const r = await uno(c.env, 'SELECT p.*, s.visto AS s_visto FROM sessioni s JOIN profili p ON p.id = s.utente WHERE s.token = ? AND s.scade > ?', h, adesso);
  if (r && adesso - r.s_visto > 86400000) await fai(c.env, 'UPDATE sessioni SET visto = ?, scade = ? WHERE token = ?', adesso, adesso + CFG.sessioneGiorni * 86400000, h);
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
const avvisa = (c, docId, cosa) => stanza(c.env, docId).avvisa({ t: 'dati', cosa, da: c.u ? c.u.id : null }, c.tab);
const ruoliCambiati = (c, docId) => stanza(c.env, docId).ruoliCambiati(String(docId), c.tab);
const tocca = (c, docId) => fai(c.env, 'UPDATE documenti SET modificato = ? WHERE id = ?', ora(), String(docId));
const mettiMembro = (env, docId, utente, ruolo) => env.DB.prepare('INSERT INTO membri (documento, utente, ruolo, dal) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(documento, utente) DO UPDATE SET ruolo = ?3').bind(docId, utente, ruolo, ora());

/* email con il codice, spedita con Brevo */
function corpoEmail(codice, url, mitt) {
  const html = '<!doctype html><html lang="it"><body style="margin:0;background:#F3F5F4;font-family:Arial,Helvetica,sans-serif;color:#16232E">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">' +
    '<table role="presentation" width="100%" style="max-width:480px;background:#FFFFFF;border:1px solid #DCE2E0;border-radius:14px" cellpadding="0" cellspacing="0">' +
    '<tr><td style="padding:28px 28px 8px;font-size:22px;font-weight:bold">nautargo</td></tr>' +
    '<tr><td style="padding:8px 28px;font-size:15px;line-height:1.5">Ecco il tuo codice per entrare in iris e zeno:</td></tr>' +
    '<tr><td style="padding:12px 28px"><div style="font-family:\'Courier New\',monospace;font-size:34px;letter-spacing:8px;font-weight:bold;background:#F6EDDD;border-radius:10px;padding:14px 0;text-align:center">' + codice + '</div></td></tr>' +
    '<tr><td style="padding:8px 28px;font-size:14px;line-height:1.5;color:#5E6C76">Il codice vale ' + CFG.durataMin + ' minuti. Se non hai chiesto tu di entrare, ignora questa email: senza il codice nessuno può accedere.</td></tr>' +
    '<tr><td style="padding:12px 28px 24px"><a href="' + url + '" style="display:inline-block;background:#0E1D2A;color:#F3F5F4;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold">Entra con un clic</a></td></tr>' +
    '<tr><td style="padding:16px 28px;border-top:1px solid #EBEFEE;font-size:12px;color:#5E6C76">Email automatica inviata da ' + mitt + ': non rispondere a questo indirizzo.</td></tr>' +
    '</table></td></tr></table></body></html>';
  const txt = 'nautargo - Il tuo codice di accesso a iris e zeno è ' + codice + '. Vale ' + CFG.durataMin + ' minuti.\n\nPer entrare con un clic: ' + url + '\n\nSe non hai chiesto tu di entrare, ignora questa email. Email automatica inviata da ' + mitt + ': non rispondere.';
  return { html, txt };
}
async function mandaEmail(c, email, codice, link) {
  const cnt = await uno(c.env, 'INSERT INTO contatori (chiave, n) VALUES (?, 1) ON CONFLICT(chiave) DO UPDATE SET n = n + 1 RETURNING n', 'email:' + ora().slice(0, 10));
  if (cnt.n > CFG.emailGiorno) throw new Err('attesa', 'Troppi accessi richiesti oggi: riprova domani', { attesa: 3600 });
  const base = c.origine && origini(c.env).includes(c.origine) ? c.origine : (APP[c.app] || APP.iris).url, mitt = mittente(c.env);
  const corpo = corpoEmail(codice, base + '/#/accesso/' + link, mitt);
  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST', headers: { 'api-key': c.env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ sender: { name: c.env.NOME_MITTENTE || 'nautargo', email: mitt }, to: [{ email }], subject: codice + ' è il tuo codice di accesso a nautargo', htmlContent: corpo.html, textContent: corpo.txt, tags: ['accesso'] })
  });
  if (!r.ok) { console.error('brevo', r.status, (await r.text()).slice(0, 300)); throw new Err('email', 'Non riesco a inviare l\'email in questo momento: riprova tra poco'); }
}

async function entra(c, email) {
  let p = await uno(c.env, 'SELECT * FROM profili WHERE email = ?', email);
  if (!p) {
    await fai(c.env, 'INSERT INTO profili (id, email, nome, avatar, preferenze, creato) VALUES (?, ?, \'\', NULL, ?, ?) ON CONFLICT(email) DO NOTHING', uid(), email, JSON.stringify({ tema: 'sistema' }), ora());
    p = await uno(c.env, 'SELECT * FROM profili WHERE email = ?', email);
  }
  /* inviti per email in attesa: si attivano al primo accesso con quella email */
  const inv = await tutti(c.env, 'SELECT i.codice, i.documento, i.ruolo FROM inviti i JOIN documenti d ON d.id = i.documento WHERE i.tipo = \'email\' AND i.usato IS NULL AND i.email = ? AND d.proprietario <> ?', email, p.id);
  for (const i of inv) await c.env.DB.batch([mettiMembro(c.env, i.documento, p.id, i.ruolo), c.env.DB.prepare('UPDATE inviti SET usato = ? WHERE codice = ?').bind(ora(), i.codice)]);
  const token = casuale(48), adesso = Date.now();
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM sessioni WHERE scade < ?').bind(adesso),
    c.env.DB.prepare('INSERT INTO sessioni (token, utente, creato, visto, scade) VALUES (?, ?, ?, ?, ?)').bind(await sha(token), p.id, adesso, adesso, adesso + CFG.sessioneGiorni * 86400000)
  ]);
  return { profilo: profilo(p), token };
}

/* i documenti a cui l'utente ha accesso, come sottoquery */
const MIEI = '(SELECT id FROM documenti WHERE proprietario = ?1 UNION SELECT documento FROM membri WHERE utente = ?1)';

const API = {
  /* accesso: codice a scadenza, attesa tra un invio e l'altro, numero massimo di tentativi */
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
    const codice = casuale(1, '123456789') + casuale(CFG.cifre - 1, '0123456789'), link = casuale(40);
    await fai(c.env, 'INSERT INTO codici (email, codice, link, scade, inviato, tentativi, n, finestra) VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6, ?7) ON CONFLICT(email) DO UPDATE SET codice = ?2, link = ?3, scade = ?4, inviato = ?5, tentativi = 0, n = ?6, finestra = ?7',
      email, await sha(email + '|' + codice), await sha(link), adesso + CFG.durataMin * 60000, adesso, n, nuova ? adesso : es.finestra);
    if (!prova) { try { await mandaEmail(c, email, codice, link); } catch (e) { await fai(c.env, 'UPDATE codici SET codice = NULL, link = NULL, inviato = 0 WHERE email = ?', email); throw e; } }
    return Object.assign({ inviato: true, mittente: mittente(c.env), durataMin: CFG.durataMin, attesaSec: CFG.attesaSec }, prova ? { codiceProva: codice, linkProva: link } : {});
  },
  'accesso.verificaCodice': async (c, email, codice) => {
    email = testo(email, 254).toLowerCase(); await freno(c.env.FRENO_ACCESSO, c.ip);
    /* il tentativo si conta prima del confronto, così le prove in parallelo non superano il limite */
    const r = await uno(c.env, 'UPDATE codici SET tentativi = tentativi + 1 WHERE email = ? AND codice IS NOT NULL RETURNING codice, scade, tentativi', email);
    const consuma = () => fai(c.env, 'UPDATE codici SET codice = NULL, link = NULL WHERE email = ?', email);
    if (!r) throw new Err('codice', 'Nessun codice attivo per questa email: chiedine uno nuovo');
    if (r.scade < Date.now()) { await consuma(); throw new Err('codice', 'Codice scaduto: chiedine uno nuovo'); }
    if (r.tentativi > CFG.tentativi || r.codice !== await sha(email + '|' + testo(codice, 12))) {
      if (r.tentativi >= CFG.tentativi) { await consuma(); throw new Err('codice', 'Troppi tentativi: chiedi un nuovo codice'); }
      const resto = CFG.tentativi - r.tentativi; throw new Err('codice', 'Codice errato: ' + (resto === 1 ? 'resta 1 tentativo' : 'restano ' + resto + ' tentativi'));
    }
    /* a codice usato l'attesa si azzera: chi entra da un secondo dispositivo non deve aspettare */
    await fai(c.env, 'UPDATE codici SET codice = NULL, link = NULL, inviato = 0 WHERE email = ?', email); return entra(c, email);
  },
  'accesso.verificaLink': async (c, token) => {
    await freno(c.env.FRENO_ACCESSO, c.ip);
    const r = await uno(c.env, 'UPDATE codici SET codice = NULL, link = NULL, inviato = 0 WHERE link = ? AND scade >= ? RETURNING email', await sha(testo(token, 80)), Date.now());
    if (!r) throw new Err('link', 'Il link non è più valido: chiedi un nuovo codice');
    return entra(c, r.email);
  },
  'accesso.utente': (c) => io(c),
  'accesso.esci': async (c) => { if (c.token) await fai(c.env, 'DELETE FROM sessioni WHERE token = ?', await sha(c.token)); },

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
  /* si vedono per intero solo le persone con cui si condivide un documento e i contatti in rubrica;
     di un identificativo noto ma estraneo tornano solo nome e immagine, mai l'email */
  'profilo.leggi': async (c, ids) => {
    const u = await io(c), o = {}; if (!u) return o;
    const noti = await tutti(c.env, 'SELECT id, email, nome, avatar FROM profili WHERE id = ?1 OR id IN (SELECT proprietario FROM documenti WHERE id IN ' + MIEI + ') OR id IN (SELECT utente FROM membri WHERE documento IN ' + MIEI + ') OR email IN (SELECT email FROM contatti WHERE proprietario = ?1)', u.id);
    noti.forEach((p) => { o[p.id] = { id: p.id, nome: p.nome || p.email, email: p.email, avatar: p.avatar || null }; });
    if (!Array.isArray(ids)) return o;
    ids = ids.filter((x) => typeof x === 'string').slice(0, 90);
    const altri = ids.filter((id) => !o[id]), out = {};
    if (altri.length) (await tutti(c.env, 'SELECT id, nome, avatar FROM profili WHERE id IN (' + altri.map(() => '?').join(',') + ')', ...altri)).forEach((p) => { o[p.id] = { id: p.id, nome: p.nome || 'Utente', avatar: p.avatar || null }; });
    ids.forEach((id) => { if (o[id]) out[id] = o[id]; });
    return out;
  },

  'rubrica.elenca': async (c) => {
    const u = await devoEssere(c);
    return tutti(c.env, 'SELECT k.id, k.proprietario, k.email, k.nome, k.creato, p.id AS utente, COALESCE(p.nome, \'\') AS nomeProfilo FROM contatti k LEFT JOIN profili p ON p.email = k.email WHERE k.proprietario = ? ORDER BY lower(k.nome), k.email', u.id);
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
    const u = await devoEssere(c); if (!APP[app]) throw new Err('app', 'App sconosciuta');
    if ((await uno(c.env, 'SELECT COUNT(*) AS n FROM documenti WHERE proprietario = ?', u.id)).n >= CFG.docMax) throw new Err('limite', 'Hai raggiunto il numero massimo di documenti');
    const d = { id: uid(), app, titolo: testo(titolo, 200) || 'Senza titolo', descrizione: '', proprietario: u.id, creato: ora(), modificato: ora(), eliminato: null };
    await fai(c.env, 'INSERT INTO documenti (id, app, titolo, descrizione, proprietario, creato, modificato, eliminato) VALUES (?, ?, ?, \'\', ?, ?, ?, NULL)', d.id, d.app, d.titolo, d.proprietario, d.creato, d.modificato);
    return Object.assign(d, { ruolo: 'proprietario' });
  },
  'documenti.rinomina': async (c, id, titolo) => { const { d } = await serve(c, id, 'editor'); await fai(c.env, 'UPDATE documenti SET titolo = ?, modificato = ? WHERE id = ?', testo(titolo, 200) || d.titolo, ora(), d.id); await avvisa(c, d.id, 'documenti'); },
  'documenti.descrivi': async (c, id, t) => { const { d } = await serve(c, id, 'editor'); await fai(c.env, 'UPDATE documenti SET descrizione = ?, modificato = ? WHERE id = ?', testo(t, 2000), ora(), d.id); await avvisa(c, d.id, 'documenti'); },
  'documenti.tocca': async (c, id) => { const { d } = await serve(c, id, 'lettore'); await tocca(c, d.id); },
  'documenti.elimina': async (c, id) => { const { d } = await serve(c, id, 'proprietario'); await fai(c.env, 'UPDATE documenti SET eliminato = ? WHERE id = ?', ora(), d.id); await avvisa(c, d.id, 'documenti'); },
  'documenti.ripristina': async (c, id) => { const { d } = await serve(c, id, 'proprietario'); await fai(c.env, 'UPDATE documenti SET eliminato = NULL WHERE id = ?', d.id); await avvisa(c, d.id, 'documenti'); },

  'condivisione.membri': async (c, docId) => {
    const { d } = await serve(c, docId, 'lettore');
    const scheda = (p, ruolo) => ({ utente: p.id, nome: p.nome || p.email || '?', email: p.email, avatar: p.avatar || null, ruolo });
    const [prop, mem, inv] = await c.env.DB.batch([
      c.env.DB.prepare('SELECT id, nome, email, avatar FROM profili WHERE id = ?').bind(d.proprietario),
      c.env.DB.prepare('SELECT p.id, p.nome, p.email, p.avatar, m.ruolo FROM membri m JOIN profili p ON p.id = m.utente WHERE m.documento = ? ORDER BY m.dal').bind(d.id),
      c.env.DB.prepare('SELECT codice, email, ruolo FROM inviti WHERE documento = ? AND tipo = \'email\' AND usato IS NULL ORDER BY creato').bind(d.id)
    ]);
    return prop.results.map((p) => scheda(p, 'proprietario')).concat(mem.results.map((p) => scheda(p, p.ruolo)), inv.results.map((i) => ({ invito: i.codice, nome: i.email, email: i.email, ruolo: i.ruolo, inAttesa: true })));
  },
  'condivisione.invita': async (c, docId, email, ruolo) => {
    const { u, d } = await serve(c, docId, 'proprietario'); email = testo(email, 254).toLowerCase();
    if (!EMAIL_OK.test(email)) throw new Err('email', 'Indirizzo email non valido');
    if (!INVITABILI.includes(ruolo)) throw new Err('ruolo', 'Ruolo non valido');
    if (email === u.email) throw new Err('email', 'Sei già il proprietario');
    const p = await uno(c.env, 'SELECT id FROM profili WHERE email = ?', email);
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
  'condivisione.creaLink': async (c, docId, ruolo, giorni) => {
    const { d } = await serve(c, docId, 'proprietario'); if (!INVITABILI.includes(ruolo)) throw new Err('ruolo', 'Ruolo non valido');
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
    const { d } = await serve(c, docId, 'editor');
    if (typeof dataUrl !== 'string' || dataUrl.indexOf('data:') !== 0 || dataUrl.indexOf(',') < 0) throw new Err('file', 'File non valido');
    const dim = pesoDataUrl(dataUrl); if (dim > CFG.fileMax) throw new Err('peso', 'Il file supera 5 MB');
    if ((await uno(c.env, 'SELECT COALESCE(SUM(dimensione), 0) AS n FROM file WHERE documento = ?', d.id)).n + dim > CFG.fileDocMax) throw new Err('peso', 'Lo spazio per i file di questo documento è esaurito');
    const f = { id: uid(), documento: d.id, nome: testo(nome, 200) || 'file', tipo: testo(tipo, 100), dimensione: dim, creato: ora() };
    await stanza(c.env, d.id).fileScrivi(f.id, dataUrl);
    await fai(c.env, 'INSERT INTO file (id, documento, nome, tipo, dimensione, creato) VALUES (?, ?, ?, ?, ?, ?)', f.id, f.documento, f.nome, f.tipo, f.dimensione, f.creato);
    return f;
  },
  'file.url': async (c, id) => { await devoEssere(c); const f = await uno(c.env, 'SELECT documento FROM file WHERE id = ?', String(id)); if (!f) return null; await serve(c, f.documento, 'lettore'); return stanza(c.env, f.documento).fileLeggi(String(id)); },
  'file.elimina': async (c, id) => { await devoEssere(c); const f = await uno(c.env, 'SELECT documento FROM file WHERE id = ?', String(id)); if (!f) return; await serve(c, f.documento, 'editor'); await stanza(c.env, f.documento).fileElimina(String(id)); await fai(c.env, 'DELETE FROM file WHERE id = ?', String(id)); },

  'zeno.carica': async (c, id) => { const { d } = await serve(c, id, 'lettore'); return stanza(c.env, d.id).zCarica(); },
  'zeno.applica': async (c, id, ops) => {
    const { u, r, d } = await serve(c, id, 'lettore');
    if (!Array.isArray(ops) || ops.length > CFG.opsMax) throw new Err('ops', 'Operazioni non valide');
    const x = await stanza(c.env, d.id).zApplica(u.id, r, ops, c.tab);
    if (x.applicate) await tocca(c, d.id);
    return x.esito;
  },
  'zeno.mie': async (c) => {
    const u = await devoEssere(c);
    const docs = await tutti(c.env, 'SELECT d.id, d.titolo FROM documenti d LEFT JOIN membri m ON m.documento = d.id AND m.utente = ?1 WHERE d.app = \'zeno\' AND d.eliminato IS NULL AND (d.proprietario = ?1 OR m.utente IS NOT NULL) ORDER BY d.modificato DESC LIMIT 40', u.id);
    return (await Promise.all(docs.map((d) => stanza(c.env, d.id).zMie(u.id, d.id, d.titolo)))).flat();
  },
  'zeno.avanzamento': async (c, id) => { const { d } = await serve(c, id, 'lettore'); return stanza(c.env, d.id).zAvanzamento(); },
  'zeno.importa': async (c, id, b) => { const { d } = await serve(c, id, 'proprietario'); esito(await stanza(c.env, d.id).zImporta(b, c.tab)); await tocca(c, d.id); },
  'zeno.viste': async (c, boardId) => { const u = await devoEssere(c); return (await tutti(c.env, 'SELECT v FROM viste WHERE utente = ? AND board = ?', u.id, String(boardId))).map((r) => JSON.parse(r.v)); },
  'zeno.salvaVista': async (c, v) => {
    const u = await devoEssere(c); if (!v || !chiave(v.id) || !chiave(v.board)) throw new Err('vista', 'Vista non valida');
    const t = JSON.stringify(v); if (t.length > 50000) throw new Err('peso', 'Vista troppo grande');
    await fai(c.env, 'INSERT INTO viste (utente, id, board, v) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(utente, id) DO UPDATE SET board = ?3, v = ?4', u.id, v.id, v.board, t);
  },
  'zeno.eliminaVista': async (c, id) => { const u = await devoEssere(c); await fai(c.env, 'DELETE FROM viste WHERE utente = ? AND id = ?', u.id, String(id)); },

  'iris.versioni': async (c, id) => { const { d } = await serve(c, id, 'lettore'); return stanza(c.env, d.id).irisVersioni(); },
  'iris.salvaVersione': async (c, id, stato, nota, automatica) => { const { u, d } = await serve(c, id, 'editor'); await stanza(c.env, d.id).irisSalvaVersione(u.id, stato === undefined ? null : stato, testo(nota, 200), !!automatica); },
  'iris.leggiVersione': async (c, id, vid) => { const { d } = await serve(c, id, 'lettore'); return stanza(c.env, d.id).irisLeggiVersione(String(vid)); },
  'iris.commenti': async (c, id) => { const { d } = await serve(c, id, 'lettore'); return stanza(c.env, d.id).irisCommenti(); },
  'iris.commenta': async (c, id, oggetto, t) => { const { u, d } = await serve(c, id, 'lettore'); return esito(await stanza(c.env, d.id).irisCommenta(u.id, oggetto === undefined ? null : oggetto, testo(t, 5000), c.tab)); },
  'iris.aggiornaCommento': async (c, id, cid, dati) => { const { u, r, d } = await serve(c, id, 'lettore'); esito(await stanza(c.env, d.id).irisAggiornaCommento(u.id, r, String(cid), dati && typeof dati === 'object' ? dati : {}, c.tab)); }
};

/* tempo reale: il gettone viaggia nel sottoprotocollo, mai nell'indirizzo */
async function socket(req, env, url) {
  if ((req.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') throw new Err('ws', 'Serve una connessione WebSocket');
  const prot = (req.headers.get('Sec-WebSocket-Protocol') || '').split(',').map((s) => s.trim());
  if (prot[0] !== 'np' || !prot[1]) throw new Err('accesso', 'Accesso richiesto');
  const c = { env, token: prot[1], tab: testo(prot[2], 40) };
  const { u, r, d } = await serve(c, decodeURIComponent(url.pathname.slice(4)), 'lettore');
  return stanza(env, d.id).fetch(new Request('https://stanza/ws', { headers: { Upgrade: 'websocket', 'x-np': JSON.stringify({ uid: u.id, ruolo: r, tab: c.tab }) } }));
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
        let corpo; try { corpo = JSON.parse(grezzo); } catch (e) { throw new Err('richiesta', 'Richiesta non valida'); }
        const fn = corpo && Object.prototype.hasOwnProperty.call(API, corpo.f) ? API[corpo.f] : null;
        if (!fn) throw new Err('assente', 'Funzione sconosciuta');
        const aut = req.headers.get('Authorization') || '';
        const c = { env, ip: req.headers.get('CF-Connecting-IP') || 'locale', app: APP[corpo.app] ? corpo.app : null, tab: testo(corpo.tab, 40), token: aut.indexOf('Bearer ') === 0 ? aut.slice(7) : null, origine: o };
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

/* avanzamento di una board: stessa regola dell'app (un elemento è completato quando il suo stato conta come "fatto") */
function calcola(b) {
  const cols = ordina(Object.values(b.colonne).filter((c) => !c.eliminato));
  const st = cols.find((c) => c.tipo === 'stato' && (c.opzioni || []).some((o) => o.fatto)) || cols.find((c) => c.tipo === 'stato');
  const opz = st ? st.opzioni || [] : [], esplicite = opz.some((o) => o.fatto);
  const fatte = new Set(opz.filter((o) => esplicite ? o.fatto : /^(fatto|completat|done|chiuso|pubblicat)/i.test(o.nome)).map((o) => o.id));
  const vivo = (e) => e && !e.eliminato && b.gruppi[e.gruppo] && !b.gruppi[e.gruppo].eliminato;
  const top = Object.values(b.elementi).filter((e) => vivo(e) && !e.padre);
  const sub = Object.values(b.elementi).filter((e) => vivo(e) && e.padre && vivo(b.elementi[e.padre]) && !b.elementi[e.padre].padre);
  const ok = (e) => !!st && fatte.has((b.celle[e.id + '|' + st.id] || {}).v);
  const figli = {}; sub.forEach((e) => { (figli[e.padre] = figli[e.padre] || []).push(e); });
  const el = {};
  sub.forEach((e) => { el[e.id] = ok(e) ? 100 : 0; });
  top.forEach((e) => { const f = figli[e.id] || []; el[e.id] = ok(e) ? 100 : f.length ? Math.round(100 * f.filter(ok).length / f.length) : 0; });
  const somma = (l) => ({ completati: l.filter((e) => el[e.id] === 100).length, totali: l.length, percentuale: l.length ? Math.round(l.reduce((s, e) => s + el[e.id], 0) / l.length) : 0 });
  const gruppi = {}; Object.values(b.gruppi).filter((g) => !g.eliminato).forEach((g) => { gruppi[g.id] = somma(top.filter((e) => e.gruppo === g.id)); });
  return { colonnaStato: st ? st.id : null, fatte: Array.from(fatte), board: somma(top), gruppi, elementi: el };
}

export class Documento extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql; this.b = null;
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS z (tab TEXT NOT NULL, id TEXT NOT NULL, v TEXT NOT NULL, PRIMARY KEY (tab, id)) WITHOUT ROWID;' +
      'CREATE TABLE IF NOT EXISTS storico (n INTEGER PRIMARY KEY AUTOINCREMENT, il TEXT NOT NULL, v TEXT NOT NULL);' +
      'CREATE TABLE IF NOT EXISTS yup (seq INTEGER PRIMARY KEY AUTOINCREMENT, dati BLOB NOT NULL);' +
      'CREATE TABLE IF NOT EXISTS pezzi (k TEXT NOT NULL, n INTEGER NOT NULL, dati BLOB NOT NULL, PRIMARY KEY (k, n)) WITHOUT ROWID;' +
      'CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT) WITHOUT ROWID;' +
      'CREATE TABLE IF NOT EXISTS versioni (id TEXT PRIMARY KEY, il TEXT NOT NULL, da TEXT, nota TEXT, automatica INTEGER NOT NULL DEFAULT 0);' +
      'CREATE TABLE IF NOT EXISTS commenti (id TEXT PRIMARY KEY, v TEXT NOT NULL) WITHOUT ROWID;'
    );
    /* il battito non sveglia l'oggetto */
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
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
    const grande = (x) => JSON.stringify(x).length > CFG.rigaMax;
    for (const op of ops) {
      if (!op || typeof op !== 'object') { rifiuta(op, 'Operazione non valida'); continue; }
      const mio = op.tab === 'commenti' && ((op.t === 'crea' && op.dati && (!b.commenti[op.dati.id] || b.commenti[op.dati.id].autore === chi)) || (op.t === 'agg' && b.commenti[op.id] && b.commenti[op.id].autore === chi));
      if (r === 'lettore' && !mio) { rifiuta(op, 'Ruolo Lettore: puoi solo commentare'); continue; }
      if (op.t === 'cella') {
        if (!chiave(op.el) || !chiave(op.col)) { rifiuta(op, 'Operazione non valida'); continue; }
        const k = op.el + '|' + op.col, cur = b.celle[k];
        if (cur && !op.forza && (cur.ver || 0) !== (op.base || 0) && JSON.stringify(cur.v) !== JSON.stringify(op.v)) { es.conflitti.push({ op, attuale: cur }); continue; }
        const nuova = { v: op.v, ver: (cur ? cur.ver || 0 : 0) + 1, da: chi, il: adesso };
        if (grande(nuova)) { rifiuta(op, 'Valore troppo grande'); continue; }
        b.celle[k] = nuova; es.celle[k] = nuova; sporchi.set('celle\n' + k, ['celle', k]);
        nuovi.push({ id: uid(), el: op.el, col: op.col, prima: cur ? cur.v : null, dopo: op.v, da: chi, il: adesso });
      } else if (op.t === 'crea' && TAB_Z.includes(op.tab) && op.dati && chiave(op.dati.id)) {
        const n = Object.assign({}, op.dati, { creato: op.dati.creato || adesso, da: chi }); if (op.tab === 'commenti') n.autore = chi;
        if (grande(n)) { rifiuta(op, 'Contenuto troppo grande'); continue; }
        b[op.tab][n.id] = n; sporchi.set(op.tab + '\n' + n.id, [op.tab, n.id]);
      } else if (op.t === 'agg' && TAB_Z.includes(op.tab) && chiave(op.id) && b[op.tab][op.id]) {
        const prima = b[op.tab][op.id], dati = op.dati && typeof op.dati === 'object' ? op.dati : {};
        const n = Object.assign({}, prima, dati, { id: prima.id }); if (op.tab === 'commenti') n.autore = prima.autore;
        if (grande(n)) { rifiuta(op, 'Contenuto troppo grande'); continue; }
        if (op.tab === 'elementi' && dati.nome !== undefined && dati.nome !== prima.nome) nuovi.push({ id: uid(), el: op.id, col: 'nome', prima: prima.nome, dopo: dati.nome, da: chi, il: adesso });
        b[op.tab][op.id] = n; sporchi.set(op.tab + '\n' + op.id, [op.tab, op.id]);
      }
    }
    for (const [t, id] of sporchi.values()) this.sql.exec('INSERT OR REPLACE INTO z (tab, id, v) VALUES (?, ?, ?)', t, id, JSON.stringify(b[t][id]));
    for (const s of nuovi) { b.storico.push(s); this.sql.exec('INSERT INTO storico (il, v) VALUES (?, ?)', s.il, JSON.stringify(s)); }
    const limite = new Date(Date.now() - 90 * 86400000).toISOString();
    if (b.storico.length && b.storico[0].il < limite) { b.storico = b.storico.filter((s) => s.il >= limite); this.sql.exec('DELETE FROM storico WHERE il < ?', limite); }
    const applicate = ops.length > es.rifiutate.length;
    if (applicate) this.diffondi({ t: 'dati', cosa: 'zeno', da: chi }, tab);
    return { esito: es, applicate };
  }
  zImporta(dati, tab) {
    const n = vuotaZ(); dati = dati && typeof dati === 'object' ? dati : {};
    for (const t of TAB_Z.concat(['celle'])) {
      if (!dati[t] || typeof dati[t] !== 'object') continue;
      for (const id of Object.keys(dati[t])) { if (id.length > 220 || JSON.stringify(dati[t][id]).length > CFG.rigaMax) return { errore: ['peso', 'La board contiene un elemento troppo grande'] }; n[t][id] = dati[t][id]; }
    }
    this.sql.exec('DELETE FROM z'); this.sql.exec('DELETE FROM storico');
    for (const t of TAB_Z.concat(['celle'])) for (const id of Object.keys(n[t])) this.sql.exec('INSERT OR REPLACE INTO z (tab, id, v) VALUES (?, ?, ?)', t, id, JSON.stringify(n[t][id]));
    this.b = n; this.diffondi({ t: 'dati', cosa: 'zeno' }, tab);
    return {};
  }
  zAvanzamento() { const c = calcola(this.board()); return { board: c.board, gruppi: c.gruppi, elementi: c.elementi }; }
  /* gli elementi assegnati a una persona, per la pagina "Le mie attività" */
  zMie(chi, docId, titolo) {
    const b = this.board(), calc = calcola(b), out = [];
    const pers = Object.values(b.colonne).filter((c) => c.tipo === 'persona' && !c.eliminato).map((c) => c.id);
    const date = ordina(Object.values(b.colonne).filter((c) => (c.tipo === 'data' || c.tipo === 'timeline') && !c.eliminato));
    const stato = calc.colonnaStato ? b.colonne[calc.colonnaStato] : null;
    Object.values(b.elementi).forEach((e) => {
      if (calc.elementi[e.id] === undefined) return;
      if (!pers.some((c) => ((b.celle[e.id + '|' + c] || {}).v || []).includes(chi))) return;
      const dc = date.find((c) => (b.celle[e.id + '|' + c.id] || {}).v), dv = dc ? b.celle[e.id + '|' + dc.id].v : null;
      out.push({ board: docId, boardTitolo: titolo, elemento: e.id, nome: e.nome, padre: e.padre ? (b.elementi[e.padre] || {}).nome : null, gruppo: (b.gruppi[e.gruppo] || {}).nome, data: dv && dv.da ? dv.da : dv, avanzamento: calc.elementi[e.id], stato: (stato ? (stato.opzioni || []).find((o) => o.id === (b.celle[e.id + '|' + stato.id] || {}).v) : null) || null });
    });
    return out;
  }

  /* iris: versioni salvate (le ultime 30) e commenti, fuori dal documento Yjs */
  irisVersioni() { return this.sql.exec('SELECT id, il, da, nota, automatica FROM versioni ORDER BY il DESC, rowid DESC').toArray().map((v) => Object.assign(v, { automatica: !!v.automatica })); }
  irisSalvaVersione(chi, stato, nota, automatica) {
    const id = uid(); this.scrivi('v:' + id, JSON.stringify(stato));
    this.sql.exec('INSERT INTO versioni (id, il, da, nota, automatica) VALUES (?, ?, ?, ?, ?)', id, ora(), chi, nota || '', automatica ? 1 : 0);
    for (const v of this.sql.exec('SELECT id FROM versioni ORDER BY il DESC, rowid DESC LIMIT -1 OFFSET ' + VERSIONI).toArray()) { this.sql.exec('DELETE FROM versioni WHERE id = ?', v.id); this.sql.exec('DELETE FROM pezzi WHERE k = ?', 'v:' + v.id); }
  }
  irisLeggiVersione(vid) {
    const v = this.sql.exec('SELECT id, il, da, nota, automatica FROM versioni WHERE id = ?', vid).toArray()[0]; if (!v) return null;
    return Object.assign(v, { automatica: !!v.automatica, stato: JSON.parse(this.leggi('v:' + vid, true) || 'null') });
  }
  irisCommenti() { return this.sql.exec('SELECT v FROM commenti').toArray().map((r) => JSON.parse(r.v)).filter((c) => !c.eliminato).sort((a, b) => String(a.il).localeCompare(String(b.il))); }
  irisCommenta(chi, oggetto, t, tab) {
    if (!t) return null;
    const c = { id: uid(), oggetto, testo: t, autore: chi, il: ora(), risolto: false };
    if (JSON.stringify(c).length > 50000) return { errore: ['peso', 'Commento troppo grande'] };
    this.sql.exec('INSERT INTO commenti (id, v) VALUES (?, ?)', c.id, JSON.stringify(c));
    this.diffondi({ t: 'dati', cosa: 'iris-commenti', da: chi }, tab); return c;
  }
  irisAggiornaCommento(chi, r, cid, dati, tab) {
    const riga = this.sql.exec('SELECT v FROM commenti WHERE id = ?', cid).toArray()[0]; if (!riga) return {};
    const c = JSON.parse(riga.v);
    if (c.autore !== chi && r === 'lettore') return { errore: ['permesso', 'Puoi modificare solo i tuoi commenti'] };
    if (dati.eliminato && c.autore !== chi && r !== 'proprietario') return { errore: ['permesso', 'Puoi eliminare solo i tuoi commenti'] };
    const n = Object.assign({}, c, dati, { id: c.id, autore: c.autore, il: c.il });
    if (JSON.stringify(n).length > 50000) return { errore: ['peso', 'Commento troppo grande'] };
    this.sql.exec('INSERT OR REPLACE INTO commenti (id, v) VALUES (?, ?)', cid, JSON.stringify(n));
    this.diffondi({ t: 'dati', cosa: 'iris-commenti', da: chi }, tab); return {};
  }

  /* tempo reale */
  async fetch(req) {
    const info = JSON.parse(req.headers.get('x-np') || '{}'), coppia = new WebSocketPair();
    this.ctx.acceptWebSocket(coppia[1]); coppia[1].serializeAttachment(info);
    return new Response(null, { status: 101, webSocket: coppia[0], headers: { 'Sec-WebSocket-Protocol': 'np' } });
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
  /* stato della lavagna: l'ultima copia compatta più gli aggiornamenti arrivati dopo */
  mandaStato(ws) {
    const copia = this.leggi('ysnap'); if (copia && copia.length) ws.send(cornice(0, copia));
    let seq = +(this.meta('snapSeq') || 0), n = 0;
    for (const r of this.sql.exec('SELECT seq, dati FROM yup ORDER BY seq')) { ws.send(cornice(0, new Uint8Array(r.dati))); seq = r.seq; n++; }
    ws.send(JSON.stringify({ t: 'pronto', seq, n, ora: Date.now() }));
  }
  webSocketMessage(ws, msg) {
    const a = ws.deserializeAttachment() || {};
    if (typeof msg === 'string') {
      if (msg.length > 300000) return;
      let m; try { m = JSON.parse(msg); } catch (e) { return; }
      if (!m || typeof m !== 'object') return;
      if (m.t === 'ciao') { a.cid = m.cid; ws.serializeAttachment(a); if (m.y) this.mandaStato(ws); else ws.send(JSON.stringify({ t: 'pronto', ora: Date.now() })); }
      else if (m.t === 'pres') { m.tab = a.tab; if (m.u && typeof m.u === 'object') m.u.id = a.uid; this.diffondi(m, null, ws); }
      else if (m.t === 'awq') this.diffondi({ t: 'awq' }, null, ws);
      return;
    }
    const b = new Uint8Array(msg), tipo = b[0];
    if (tipo === 1) { this.diffondi(msg, null, ws); return; }
    if (a.ruolo !== 'editor' && a.ruolo !== 'proprietario') { ws.send(JSON.stringify({ t: 'rifiuto', motivo: 'Il tuo ruolo non consente di modificare la lavagna' })); return; }
    if (tipo === 0) {
      if (b.length > UP_MAX) { ws.send(JSON.stringify({ t: 'rifiuto', motivo: 'Modifica troppo grande' })); return; }
      this.sql.exec('INSERT INTO yup (dati) VALUES (?)', b.slice(1).buffer);
      this.diffondi(msg, null, ws);
    } else if (tipo === 2 && b.length > 5) {
      /* copia compatta mandata da un client che ha già ricevuto tutto fino a seq: sostituisce gli aggiornamenti fino a lì */
      const seq = new DataView(b.buffer).getUint32(1), fatta = +(this.meta('snapSeq') || 0), ultimo = this.sql.exec('SELECT COALESCE(MAX(seq), 0) AS m FROM yup').one().m;
      if (seq < fatta || seq > Math.max(ultimo, fatta)) return;
      this.scrivi('ysnap', b.slice(5)); this.sql.exec('DELETE FROM yup WHERE seq <= ?', seq); this.metti('snapSeq', seq);
    }
  }
  webSocketClose(ws, codice) {
    const a = ws.deserializeAttachment() || {};
    this.diffondi({ t: 'via', tab: a.tab, cid: a.cid }, null, ws);
    try { ws.close(codice === 1005 || codice === 1006 ? 1000 : codice, 'chiuso'); } catch (e) { /* */ }
  }
  webSocketError(ws) { this.webSocketClose(ws, 1011); }
}
