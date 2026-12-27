/* nucleo - prove dei collegamenti tra iris e zeno (0.8): legami, schede, gruppi, avvisi di accesso, richieste. Vuole il server locale acceso, come
   prove/server.mjs. Uso, dalla cartella server: node prove/legami.mjs */
const API = process.env.API || 'http://localhost:8787';
let passate = 0, fallite = 0;
const ok = (cond, nome, extra) => { if (cond) passate++; else { fallite++; console.log('FALLITA: ' + nome + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); } };
const seme = Date.now().toString(36), pausa = (ms) => new Promise((r) => setTimeout(r, ms)), casuale = () => Math.random().toString(36).slice(2, 8);
function cliente(nome) {
  const c = { nome, token: null, tab: 't' + casuale(), ip: '10.' + [1, 2, 3].map(() => Math.floor(Math.random() * 250)).join('.') };
  c.rpc = async (f, ...a) => {
    const r = await fetch(API + '/rpc', { method: 'POST', headers: Object.assign({ 'content-type': 'application/json', Origin: 'http://localhost:8123', 'CF-Connecting-IP': c.ip }, c.token ? { authorization: 'Bearer ' + c.token } : c.lettura ? { authorization: 'Lettura ' + c.lettura } : {}), body: JSON.stringify({ f, a, app: 'iris', tab: c.tab }) });
    const j = await r.json(); if (j.errore) throw Object.assign(new Error(j.errore.messaggio), { codice: j.errore.codice }); return j.r;
  };
  c.no = async (codice, f, ...a) => { try { await c.rpc(f, ...a); return false; } catch (e) { return e.codice === codice || (console.log('  atteso ' + codice + ', avuto ' + e.codice + ': ' + e.message), false); } };
  c.entra = async () => { const email = nome.toLowerCase() + '-' + seme + '@esempio.it', r = await c.rpc('accesso.inviaCodice', email), x = await c.rpc('accesso.verificaCodice', email, r.codiceProva, r.richiesta); c.token = x.token; await c.rpc('profilo.salva', { nome }); c.id = x.profilo.id; c.email = email; return c; };
  c.ws = (doc) => new Promise((si, no) => { const w = new WebSocket(API.replace(/^http/, 'ws') + '/ws/' + doc, c.lettura ? ['np-lettura', c.lettura, c.tab] : ['np', c.token, c.tab]); w.msg = []; w.onmessage = (e) => { if (typeof e.data === 'string') w.msg.push(JSON.parse(e.data)); }; w.onopen = () => { w.send(JSON.stringify({ t: 'ciao' })); si(w); }; w.onerror = () => no(new Error('ws')); });
  return c;
}
const attendi = async (f) => { for (let i = 0; i < 40; i++) { if (await f()) return true; await pausa(50); } return false; };
const [A, B, C, X] = await Promise.all(['Anna', 'Bruno', 'Carla', 'Ivo'].map((n) => cliente(n).entra()));
const L = await A.rpc('documenti.crea', 'iris', 'Idee'), Z = await A.rpc('documenti.crea', 'zeno', 'Trasloco');
const crea = (tab, dati) => ({ t: 'crea', tab, dati }), cella = (el, col, v) => ({ t: 'cella', el, col, v, forza: true });
await A.rpc('zeno.applica', Z.id, [crea('gruppi', { id: 'g1', nome: 'Prima', ordine: 1 }), crea('gruppi', { id: 'g2', nome: 'Dopo', ordine: 2 }),
  crea('colonne', { id: 'st', nome: 'Stato', tipo: 'stato', ordine: 1, opzioni: [{ id: 'da', nome: 'Da fare', colore: '#888888' }, { id: 'ok', nome: 'Fatto', colore: '#2A9D8F', fatto: true }] }), crea('colonne', { id: 'chi', nome: 'Owner', tipo: 'persona', ordine: 2 }), crea('colonne', { id: 'sc', nome: 'Scadenza', tipo: 'data', ordine: 3 }),
  ...['e1', 'e2', 'e3'].map((id, i) => crea('elementi', { id, gruppo: 'g1', nome: 'Attività ' + (i + 1), ordine: i + 1 })), crea('elementi', { id: 'e4', gruppo: 'g2', nome: 'Attività 4', ordine: 1 }), crea('elementi', { id: 's1', gruppo: 'g1', nome: 'Sotto uno', ordine: 1, padre: 'e2' }), crea('elementi', { id: 's2', gruppo: 'g1', nome: 'Sotto due', ordine: 2, padre: 'e2' }),
  cella('e1', 'st', 'ok'), cella('e2', 'st', 'da'), cella('s1', 'st', 'ok'), cella('e2', 'sc', '2026-01-10'), cella('e3', 'sc', '2026-03-10'), cella('e2', 'chi', [A.id])]);

console.log('Schede');
{ const s = await A.rpc('zeno.schede', Z.id, ['e1', 'e2', 'nulla', '__proto__'], '2026-02-01');
  ok(s.titolo === 'Trasloco' && s.ruolo === 'admin' && s.board.totali === 4 && s.board.completati === 1 && s.board.ritardi === 1, 'board in breve', s.board);
  ok(s.elementi.e1.stato.nome === 'Fatto' && s.elementi.e1.stato.fatto && s.elementi.e1.avanzamento === 100 && !s.elementi.e1.ritardo, 'elemento completato', s.elementi.e1);
  ok(s.elementi.e2.scadenza === '2026-01-10' && s.elementi.e2.ritardo && s.elementi.e2.owner[0] === A.id && s.elementi.e2.fatti === 1 && s.elementi.e2.sotto === 2 && s.elementi.e2.avanzamento === 50, 'elemento con sotto-elementi, in ritardo', s.elementi.e2);
  ok(s.elementi.nulla === null && Object.keys(s.elementi).length === 3, 'un elemento che non c\'è vale null, un identificativo strano si scarta', Object.keys(s.elementi));
  ok(await B.no('permesso', 'zeno.schede', Z.id, ['e1']) && await A.no('app', 'zeno.schede', L.id, []) && (await A.rpc('zeno.schede', Z.id)).board.totali === 4, 'schede: serve l\'accesso alla board, e solo di zeno'); }

console.log('Legami');
const wl = await A.ws(L.id), wz = await cliente('altra').rpc && await A.ws(Z.id); A.tab = 't' + casuale();
let l1;
{ const r = await A.rpc('legami.crea', 'postit', L.id, Z.id, [{ oggetto: 'o1', elemento: 'e1' }, { oggetto: 'o2', elemento: 'e2' }]); l1 = r[0];
  ok(r.length === 2 && l1.tipo === 'postit' && l1.lavagna.titolo === 'Idee' && l1.board.id === Z.id && l1.chi === A.id && l1.sospeso === false, 'due post-it collegati', r);
  ok(await attendi(() => wl.msg.some((m) => m.cosa === 'legami')) && await attendi(() => wz.msg.some((m) => m.cosa === 'legami')), 'chi ha aperto i due documenti lo viene a sapere');
  ok(await A.no('esiste', 'legami.crea', 'postit', L.id, Z.id, [{ oggetto: 'o1', elemento: 'e3' }]), 'un oggetto ha un solo legame');
  ok(await A.no('assente', 'legami.crea', 'postit', L.id, Z.id, [{ oggetto: 'o9', elemento: 'zzz' }]), 'l\'elemento deve esserci');
  const strani = [['boh', [{ oggetto: 'a', elemento: 'e1' }]], ['postit', [{ oggetto: 'a' }]], ['postit', []], ['postit', [{ elemento: 'e1' }]], ['lavagna', [{ oggetto: 'a', elemento: 'e1' }]], ['coppia', [{ elemento: 'e1' }]], ['scheda', [{ elemento: 'e1' }]], ['postit', [{ oggetto: 'a b', elemento: 'e1' }]], ['postit', [{ oggetto: { a: 1 }, elemento: 'e1' }]], ['constructor', []]]; const passati = [];
  for (const [t, c] of strani) if (!(await A.no('legame', 'legami.crea', t, L.id, Z.id, c))) passati.push([t, c]); ok(!passati.length, 'forme sbagliate rifiutate', passati);
  ok(await A.no('app', 'legami.crea', 'coppia', Z.id, L.id, []) && await A.no('assente', 'legami.crea', 'coppia', 'x', Z.id, []), 'la lavagna è di iris e la board è di zeno'); }
{ const s = await A.rpc('legami.crea', 'scheda', L.id, Z.id, [{ oggetto: 'sc1' }]), g = await A.rpc('legami.crea', 'lavagna', L.id, Z.id, [{ elemento: 'e3' }]);
  ok(s[0].elemento === '' && g[0].oggetto === '' && g[0].elemento === 'e3', 'scheda della board e lavagna collegata a un elemento');
  const L2 = await A.rpc('documenti.crea', 'iris', 'Altra'); ok(await A.no('esiste', 'legami.crea', 'lavagna', L2.id, Z.id, [{ elemento: 'e3' }]) && (await A.rpc('legami.crea', 'lavagna', L2.id, Z.id, [])).length === 1, 'una sola lavagna per elemento, un\'altra per la board');
  ok((await A.rpc('legami.documento', L.id)).length === 4 && (await A.rpc('legami.documento', Z.id)).length === 5, 'legami di un documento, da tutte e due le parti');
  await A.rpc('documenti.elimina', L2.id); ok((await A.rpc('legami.tutti')).legami.length === 4, 'un documento nel cestino esce dai gruppi');
  ok(await A.no('cestino', 'legami.crea', 'coppia', L2.id, Z.id, []), 'nel cestino non si collega nulla'); await A.rpc('documenti.distruggi', L2.id); ok((await A.rpc('legami.documento', Z.id)).length === 4, 'eliminato per sempre: i suoi legami cadono'); }

console.log('Lavagna nel cestino, ruoli per la lavagna di un elemento');
{ const D = await A.rpc('documenti.crea', 'zeno', 'Prove'), L3 = await A.rpc('documenti.crea', 'iris', 'Prima'), L4 = await A.rpc('documenti.crea', 'iris', 'Seconda'), LB = await B.rpc('documenti.crea', 'iris', 'Di Bruno'), ZB = await B.rpc('documenti.crea', 'zeno', 'Board di Bruno');
  await A.rpc('zeno.applica', D.id, [crea('gruppi', { id: 'k1', nome: 'G', ordine: 1 }), crea('colonne', { id: 'kc', nome: 'Owner', tipo: 'persona', ordine: 1 }), crea('elementi', { id: 'k2', gruppo: 'k1', nome: 'Voce', ordine: 1 })]);
  await A.rpc('legami.crea', 'lavagna', L3.id, D.id, [{ elemento: 'k2' }]); await A.rpc('documenti.elimina', L3.id); ok((await A.rpc('legami.crea', 'lavagna', L4.id, D.id, [{ elemento: 'k2' }])).length === 1 && (await A.rpc('legami.documento', D.id)).length === 1, 'una lavagna nel cestino lascia il posto a quella nuova');
  await B.rpc('condivisione.invita', LB.id, C.email, 'lettore'); const ZC = await C.rpc('documenti.crea', 'zeno', 'Board di Carla'); ok(await C.no('permesso', 'legami.crea', 'lavagna', LB.id, ZC.id, []) && (await B.rpc('legami.crea', 'lavagna', LB.id, ZB.id, [])).length === 1, 'un Lettore non attacca le sue board a una lavagna altrui');
  /* un owner che non sta in nessuno dei documenti collegati non si può invitare da qui: niente avviso a vuoto */
  await A.rpc('condivisione.invita', D.id, X.email, 'lettore'); await A.rpc('zeno.applica', D.id, [cella('k2', 'kc', [X.id])]); ok((await A.rpc('accessi.avvisi', D.id)).some((a) => a.persona.id === X.id && a.tipo === 'serve'), 'owner nella board: avviso'); await A.rpc('condivisione.rimuovi', D.id, X.id); ok(!(await A.rpc('accessi.avvisi', D.id)).some((a) => a.persona.id === X.id), 'owner uscito da tutti i documenti: nessun avviso');
  for (const [c, d] of [[A, L3], [A, L4], [A, D], [B, LB], [B, ZB], [C, ZC]]) { try { await c.rpc('documenti.elimina', d.id); } catch (e) { /* già nel cestino */ } await c.rpc('documenti.distruggi', d.id); } }

console.log('Elementi eliminati');
{ await A.rpc('zeno.applica', Z.id, [{ t: 'agg', tab: 'elementi', id: 'e1', dati: { eliminato: '2026-01-01' } }]);
  const di = async (o) => (await A.rpc('legami.documento', L.id)).find((x) => x.oggetto === o); ok((await di('o1')).sospeso && !(await di('o2')).sospeso && (await A.rpc('legami.tutti')).legami.length === 3, 'elemento eliminato: il legame si sospende');
  await A.rpc('zeno.applica', Z.id, [{ t: 'agg', tab: 'elementi', id: 'e1', dati: { eliminato: null } }]); ok(!(await di('o1')).sospeso, 'elemento ripristinato: il legame riprende');
  await A.rpc('zeno.applica', Z.id, [{ t: 'agg', tab: 'gruppi', id: 'g1', dati: { eliminato: '2026-01-01' } }]); ok((await di('o1')).sospeso && (await di('o2')).sospeso, 'gruppo eliminato: si sospendono tutti');
  await A.rpc('zeno.applica', Z.id, [{ t: 'agg', tab: 'gruppi', id: 'g1', dati: { eliminato: null } }]); ok(!(await di('o1')).sospeso && !(await di('o2')).sospeso, 'gruppo ripristinato: riprendono'); }

console.log('Ruoli');
{ await A.rpc('condivisione.invita', L.id, B.email, 'editor');
  const v = await B.rpc('legami.documento', L.id); ok(v.length === 4 && v.every((x) => x.board.titolo === null && x.board.ruolo === null && x.board.id === Z.id && x.lavagna.titolo === 'Idee') && !JSON.stringify(v).includes('Trasloco'), 'chi non può aprire la board sa solo che c\'è un legame', v[0]);
  ok((await B.rpc('legami.tutti')).legami.length === 0, 'e non lo vede nei gruppi');
  ok(await B.no('permesso', 'legami.crea', 'postit', L.id, Z.id, [{ oggetto: 'o5', elemento: 'e3' }]) && await B.no('permesso', 'legami.crea', 'scheda', L.id, Z.id, [{ oggetto: 'o5' }]) && await X.no('permesso', 'legami.documento', L.id), 'non crea legami verso ciò che non può aprire');
  await A.rpc('condivisione.invita', Z.id, C.email, 'lettore'); ok(await C.no('permesso', 'legami.crea', 'lavagna', L.id, Z.id, []) && (await C.rpc('legami.togli', [l1.id])).tolti.length === 0 && (await X.rpc('legami.togli', [l1.id])).tolti.length === 0, 'il Lettore e l\'estraneo non tolgono nulla');
  const o5 = await A.rpc('legami.crea', 'postit', L.id, Z.id, [{ oggetto: 'o5', elemento: 'e4' }]); ok((await B.rpc('legami.togli', [o5[0].id, 'nulla'])).tolti.length === 1, 'l\'Editor della lavagna scollega anche senza vedere la board'); }

console.log('Ospite');
{ const k = await A.rpc('condivisione.linkLettura', L.id, 0), o = cliente('ospite'); o.lettura = k.codice; const w = await o.ws(L.id); await pausa(100);
  const s = await A.rpc('legami.crea', 'postit', L.id, Z.id, [{ oggetto: 'o6', elemento: 'e4' }]); await attendi(() => wl.msg.filter((m) => m.cosa === 'legami').length > 5); await pausa(150);
  ok(!w.msg.some((m) => m.cosa === 'legami' || m.cosa === 'richieste'), 'l\'ospite non riceve gli avvisi sui legami', w.msg); await A.rpc('legami.togli', [s[0].id]); w.close();
  const no = []; for (const [f, ...a] of [['legami.documento', L.id], ['legami.tutti'], ['zeno.schede', Z.id, []], ['accessi.chiedi', Z.id], ['accessi.avvisi', L.id], ['accessi.richieste', ''], ['documenti.avvio', L.id]]) if (!(await o.no('accesso', f, ...a))) no.push(f); ok(!no.length, 'e non chiama nessuna funzione dei collegamenti', no); }

console.log('Nomi dei gruppi');
{ await A.rpc('legami.nome', L.id, '  Casa nuova  '); await A.rpc('condivisione.invita', Z.id, B.email, 'lettore');
  ok((await A.rpc('legami.tutti')).nomi[0].nome === 'Casa nuova' && (await B.rpc('legami.tutti')).nomi.length === 0, 'il nome è di chi lo dà'); await A.rpc('legami.nome', L.id, ''); ok((await A.rpc('legami.tutti')).nomi.length === 0 && await X.no('permesso', 'legami.nome', L.id, 'x'), 'un nome vuoto torna a quello di partenza');
  await A.rpc('condivisione.rimuovi', Z.id, B.id); }

console.log('Avvisi di accesso');
{ let a = await A.rpc('accessi.avvisi', ''); const di = (l, chi, doc) => l.find((x) => x.persona.id === chi.id && x.documento.id === doc.id);
  ok(a.length === 2 && di(a, B, Z).tipo === 'facoltativo' && di(a, B, Z).ruolo === 'editor' && di(a, C, L).ruolo === 'lettore' && di(a, C, L).da.id === Z.id && !JSON.stringify(a).includes('@'), 'facoltativi: chi è in un documento e non nell\'altro, con il ruolo di partenza e senza indirizzi', a);
  await A.rpc('zeno.applica', Z.id, [cella('e2', 'chi', [B.id]), cella('e3', 'chi', [C.id])]); a = await A.rpc('accessi.avvisi', L.id);
  ok(a.length === 2 && di(a, B, Z).tipo === 'serve' && di(a, C, L).tipo === 'serve' && /Attività 3/.test(di(a, C, L).perche) && /Attività 2/.test(di(a, B, Z).perche), 'serve: owner di un\'attività con lavagna collegata, owner che non può aprire la board', a);
  ok((await B.rpc('accessi.avvisi', '')).length === 0 && (await C.rpc('accessi.avvisi', '')).length === 0 && await X.no('permesso', 'accessi.avvisi', L.id), 'li vede solo chi può aprire entrambi i documenti');
  await A.rpc('zeno.applica', Z.id, [cella('e2', 'chi', [A.id])]); ok(di(await A.rpc('accessi.avvisi', L.id), B, Z).tipo === 'facoltativo', 'tolto l\'owner torna facoltativo'); await B.rpc('accessi.segna', Z.id); await B.rpc('accessi.segna', Z.id); await X.rpc('accessi.segna', Z.id); a = await A.rpc('accessi.avvisi', L.id);
  ok(di(a, B, Z).tipo === 'serve' && /post-it/.test(di(a, B, Z).perche) && !a.some((x) => x.persona.id === X.id), 'serve: chi ha provato a modificare un post-it collegato', a);
  await A.rpc('accessi.ignora', Z.id, B.id, 'serve'); ok(!di(await A.rpc('accessi.avvisi', L.id), B, Z), 'ignorato non torna'); ok(await A.no('avviso', 'accessi.ignora', Z.id, B.id, 'boh'), 'tipo di avviso non valido');
  ok(await A.no('assente', 'accessi.invita', Z.id, X.id, 'editor') && await C.no('permesso', 'accessi.invita', L.id, B.id, 'editor'), 'si invita solo chi è in un documento collegato, e solo se si può invitare');
  const r = await A.rpc('accessi.invita', Z.id, B.id, 'editor'); ok(r.diretto === true && (await B.rpc('documenti.apri', Z.id)).ruolo === 'editor' && (await B.rpc('legami.tutti')).legami.length === 4, 'invitato: apre la board e vede il gruppo', r);
  ok((await B.rpc('accessi.avvisi', '')).some((x) => x.persona.id === C.id && x.documento.id === L.id), 'ora gli avvisi li vede anche lui, che è Editor'); }

console.log('Richieste di accesso');
{ const w = await A.ws(L.id); ok(await A.no('esiste', 'accessi.chiedi', L.id) && await C.no('assente', 'accessi.chiedi', 'nulla'), 'non si chiede ciò che si ha già, né ciò che non c\'è');
  const r = await C.rpc('accessi.chiedi', L.id), r2 = await C.rpc('accessi.chiedi', L.id); ok(r.chiesta && r2.il === r.il && !JSON.stringify(r).includes('Idee'), 'richiesta mandata, una volta sola'); ok(await attendi(() => w.msg.some((m) => m.cosa === 'richieste')), 'arriva dal vivo');
  const q = await A.rpc('accessi.richieste', ''); ok(q.length === 1 && q[0].persona.id === C.id && q[0].documento.titolo === 'Idee' && (await A.rpc('accessi.richieste', Z.id)).length === 0 && (await B.rpc('accessi.richieste', '')).length === 0, 'la vedono solo gli Admin', q);
  ok(await B.no('permesso', 'accessi.rispondi', L.id, C.id, 'editor') && await A.no('ruolo', 'accessi.rispondi', L.id, C.id, 'admin'), 'rispondono solo gli Admin, al massimo come Editor');
  await A.rpc('accessi.rispondi', L.id, C.id, ''); ok((await A.rpc('accessi.richieste', '')).length === 0 && await C.no('attesa', 'accessi.chiedi', L.id) && await A.no('assente', 'accessi.rispondi', L.id, C.id, 'lettore'), 'rifiutata: non torna e non si ripete subito');
  await X.rpc('accessi.chiedi', L.id); await A.rpc('accessi.rispondi', L.id, X.id, 'lettore'); ok((await X.rpc('documenti.apri', L.id)).ruolo === 'lettore' && (await A.rpc('condivisione.registro', L.id)).some((x) => /Richiesta di accesso di Ivo accettata, come Lettore/.test(x.dettaglio)), 'accettata: entra con il ruolo scelto, e resta a registro'); w.close(); }

console.log('Avvio e coppie');
{ const n = await A.rpc('documenti.crea', 'iris', 'Gemella', 'retrospettiva/bma'), z = await A.rpc('documenti.crea', 'zeno', 'Strana', '<script>'); ok(await B.no('permesso', 'documenti.avvio', n.id) && (await A.rpc('documenti.avvio', n.id)) === 'retrospettiva/bma' && (await A.rpc('documenti.avvio', n.id)) === null && (await A.rpc('documenti.avvio', z.id)) === null, 'il contenuto di partenza si prende una volta sola, e solo se è ben scritto');
  const g = await A.rpc('legami.crea', 'coppia', n.id, z.id, []); ok(g.length === 1 && await A.no('esiste', 'legami.crea', 'coppia', n.id, z.id, []), 'coppia di gemelli');
  /* conto eliminato: cadono i legami dei suoi documenti, i nomi e le richieste */
  const D = await cliente('Dora').entra(), dl = await D.rpc('documenti.crea', 'iris', 'Di Dora'); await A.rpc('condivisione.invita', Z.id, D.email, 'editor'); await D.rpc('legami.crea', 'scheda', dl.id, Z.id, [{ oggetto: 'q' }]); await D.rpc('accessi.chiedi', L.id); await D.rpc('legami.nome', dl.id, 'Suo');
  ok((await A.rpc('legami.documento', Z.id)).length === 5 && (await A.rpc('legami.documento', Z.id)).find((x) => x.lavagna.id === dl.id).lavagna.titolo === null, 'il legame di un\'altra persona, senza il titolo'); await D.rpc('profilo.elimina', D.email);
  ok((await A.rpc('legami.documento', Z.id)).length === 4 && (await A.rpc('accessi.richieste', '')).length === 0, 'conto eliminato: legami e richieste cadono'); }
[wl, wz].forEach((w) => w.close());
console.log(passate + ' prove passate, ' + fallite + ' fallite'); process.exit(fallite ? 1 : 0);
