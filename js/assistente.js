// su richiesta: arriva con il pannello dell'assistente (nucleo/assistente.js), non con la pagina
/* iris - assistente: che cosa si manda a Claude di una lavagna e come la sua proposta diventa oggetti. Claude decide la struttura (oggetti,
   collegamenti, riquadri), qui si controllano i dati e si calcolano le posizioni. La proposta diventa un piano, disegnato nella bozza e
   ricalcolato sulla lavagna com'è al momento di "Applica": tutto in una sola azione, un solo passo di Annulla */
(function (N) {
  'use strict';
  const I = N.I, U = N.U, UI = N.UI, esc = U.esc, C = I.COLORI, TN = I.TINTE, Zn = I.zeno;
  const LETTI = ['postit', 'forma', 'testo', 'cornice', 'link', 'scala'], SCRIVIBILI = ['postit', 'forma', 'testo', 'cornice'], MAX = 300, FORME = { rettangolo: 'rett', arrotondato: 'arrotondato', rombo: 'rombo', ellisse: 'ellisse' };
  const POST = { giallo: C.giallo, arancio: C.arancio, rosa: C.rosa, viola: C.lavanda, blu: C.azzurro, verde: C.verde, grigio: C.grigio }, TINTA = { giallo: TN.sabbia, arancio: TN.sabbia, rosa: TN.rosa, viola: TN.lavanda, blu: TN.azzurro, verde: TN.verde, grigio: TN.grigio };
  const NOMI = { ottone: 'arancio', corallo: 'rosa', lavanda: 'viola', azzurro: 'blu', lime: 'verde', bianco: 'grigio', sabbia: 'giallo' };
  const nomeColore = (o) => { const t = o.tipo === 'cornice' ? TN : C, k = Object.keys(t).find((x) => t[x].toLowerCase() === String(o.colore).toLowerCase()); return k ? NOMI[k] || k : ''; };
  const tinta = (tipo, nome) => (tipo === 'cornice' ? TINTA[nome] : tipo === 'forma' && nome === 'grigio' ? C.bianco : POST[nome]);
  const valida = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d)) && new Date(d + 'T12:00:00Z').toISOString().slice(0, 10) === d;
  const lista = (v, n) => (Array.isArray(v) ? v.slice(0, n || MAX) : []), testo = (v, n) => (typeof v === 'string' ? v.replace(/\r/g, '').trim().slice(0, n) : ''), quanti = (n, uno, tanti) => (n === 1 ? '1 ' + uno : n + ' ' + tanti);

  /* ---------- disposizioni: ricevono nodi { id, w, h } e archi [da, a], restituiscono Map id -> { x, y } a partire da 0, 0 ---------- */
  const misura = (p, n) => { const r = n.map((x) => Object.assign({}, x, p.get(x.id))), x0 = Math.min(...r.map((x) => x.x)), y0 = Math.min(...r.map((x) => x.y)); p.forEach((v) => { v.x -= x0; v.y -= y0; }); return { p, w: Math.max(...r.map((x) => x.x + x.w)) - x0, h: Math.max(...r.map((x) => x.y + x.h)) - y0 }; };
  function griglia(nodi, colonne, sp) {
    const col = colonne || Math.max(1, Math.ceil(Math.sqrt(nodi.length))), larg = [], p = new Map(); let y = 0; nodi.forEach((n, i) => { larg[i % col] = Math.max(larg[i % col] || 0, n.w); });
    for (let i = 0; i < nodi.length; i += col) { let x = 0; const r = nodi.slice(i, i + col); r.forEach((n, k) => { p.set(n.id, { x, y }); x += larg[k] + sp; }); y += Math.max(...r.map((n) => n.h)) + sp + (r.some((n) => n.titolo) ? 34 : 0); }
    return misura(p, nodi);
  }
  /* posizioni più vicine possibile a quelle desiderate, nell'ordine dato e senza sovrapporsi (regressione isotona). I passaggi delle frecce lunghe
     pesano di più: così la freccia resta dritta e sono gli oggetti a farle posto */
  const peso = (n) => (n.id ? 1 : 8);
  function accosta(nodi, voluta, sp) {
    let o = 0; const b = nodi.map((n, i) => { if (i) o += (nodi[i - 1].l + n.l) / 2 + sp; return { s: (voluta(n) - o) * peso(n), n: peso(n), o: [o] }; }), pila = [];
    b.forEach((x) => { pila.push(x); while (pila.length > 1 && pila[pila.length - 2].s / pila[pila.length - 2].n > pila[pila.length - 1].s / pila[pila.length - 1].n) { const u = pila.pop(), v = pila[pila.length - 1]; v.s += u.s; v.n += u.n; v.o = v.o.concat(u.o); } });
    let i = 0; pila.forEach((x) => x.o.forEach((d) => { nodi[i++].c = x.s / x.n + d; }));
  }
  /* flusso a livelli: cicli aperti, livello = cammino più lungo, archi lunghi con nodi di passaggio, ordine per baricentri. giu: dall'alto in basso */
  function livelli(nodi, archi, giu) {
    const per = new Map(nodi.map((n) => [n.id, { id: n.id, l: giu ? n.w : n.h, s: giu ? n.h : n.w, liv: 0, su: [], sotto: [], c: 0 }])), stato = {}, buoni = [];
    const esce = {}; archi.forEach(([a, b]) => { (esce[a] = esce[a] || []).push(b); });
    const visita = (id) => { const pila = [[id, 0]]; stato[id] = 1; while (pila.length) { const t = pila[pila.length - 1], f = (esce[t[0]] || [])[t[1]++]; if (f === undefined) { stato[t[0]] = 2; pila.pop(); } else if (stato[f] !== 1) { buoni.push([t[0], f]); if (!stato[f]) { stato[f] = 1; pila.push([f, 0]); } } } };
    const entra = new Set(archi.map((x) => x[1])); nodi.filter((n) => !entra.has(n.id)).concat(nodi).forEach((n) => { if (!stato[n.id]) visita(n.id); });
    const gradi = {}; buoni.forEach(([, b]) => { gradi[b] = (gradi[b] || 0) + 1; }); const coda = nodi.filter((n) => !gradi[n.id]).map((n) => n.id), va = {}; buoni.forEach(([a, b]) => { (va[a] = va[a] || []).push(b); });
    for (let i = 0; i < coda.length; i++) (va[coda[i]] || []).forEach((b) => { per.get(b).liv = Math.max(per.get(b).liv, per.get(coda[i]).liv + 1); if (!--gradi[b]) coda.push(b); });
    const strati = []; nodi.forEach((n) => { const x = per.get(n.id); (strati[x.liv] = strati[x.liv] || []).push(x); });
    buoni.forEach(([a, b]) => { let p = per.get(a); const f = per.get(b); for (let l = p.liv + 1; l < f.liv; l++) { const d = { l: 20, s: 0, liv: l, su: [p], sotto: [], c: 0 }; p.sotto.push(d); strati[l].push(d); p = d; } p.sotto.push(f); f.su.push(p); });
    const numera = () => strati.forEach((s) => s.forEach((x, i) => { x.i = i; })), media = (l, k) => l.reduce((t, x) => t + x[k] * peso(x), 0) / l.reduce((t, x) => t + peso(x), 0); numera();
    for (let g = 0; g < 6; g++) { const scende = g % 2 === 0; (scende ? strati : strati.slice().reverse()).forEach((s) => { s.forEach((x) => { const v = scende ? x.su : x.sotto; x.b = v.length ? media(v, 'i') : x.i; }); s.sort((a, b) => a.b - b.b || a.i - b.i); s.forEach((x, i) => { x.i = i; }); }); }
    strati.forEach((s) => accosta(s, () => 0, 50)); for (let g = 0; g < 8; g++) (g % 2 ? strati.slice().reverse() : strati).forEach((s) => accosta(s, (x) => { const v = g % 2 ? x.sotto : x.su; return v.length ? media(v, 'c') : x.c; }, 50));
    const p = new Map(); let da = 0; strati.forEach((s) => { const alto = Math.max(...s.map((x) => x.s)); s.forEach((x) => { if (!x.id) return; const c = da + (alto - x.s) / 2; p.set(x.id, giu ? { x: x.c - x.l / 2, y: c } : { x: c, y: x.c - x.l / 2 }); }); da += alto + (giu ? 80 : 110); });
    return misura(p, nodi);
  }
  /* mappa: il primo nodo al centro, i rami divisi sui due lati in modo che pesino uguale */
  function mappa(nodi, archi) {
    const per = new Map(nodi.map((n) => [n.id, n])), vicini = {}, figli = {}, visti = new Set([nodi[0].id]), lato = {}; archi.forEach(([a, b]) => { (vicini[a] = vicini[a] || []).push(b); (vicini[b] = vicini[b] || []).push(a); });
    const coda = [nodi[0].id]; for (let i = 0; i < coda.length; i++) { figli[coda[i]] = (vicini[coda[i]] || []).filter((x) => !visti.has(x) && visti.add(x)); coda.push(...figli[coda[i]]); }
    const alto = {}; coda.slice().reverse().forEach((id) => { const f = figli[id]; alto[id] = Math.max(per.get(id).h, f.reduce((t, x) => t + alto[x] + 26, -26)); });
    const p = new Map(), r = nodi[0], rami = figli[r.id], tot = rami.reduce((t, x) => t + alto[x], 0); p.set(r.id, { x: -r.w / 2, y: -r.h / 2 }); let fatto = 0; const lati = [[], []];
    rami.forEach((x) => { lati[fatto < tot / 2 || rami.length < 3 ? 0 : 1].push(x); fatto += alto[x]; });
    const posa = (ids, x, cy, v) => { let y = cy - ids.reduce((t, k) => t + alto[k] + 26, -26) / 2; ids.forEach((k) => { const n = per.get(k), c = y + alto[k] / 2; lato[k] = v; p.set(k, { x: v > 0 ? x : x - n.w, y: c - n.h / 2 }); posa(figli[k], v > 0 ? x + n.w + 90 : x - n.w - 90, c, v); y += alto[k] + 26; }); };
    posa(lati[0], r.w / 2 + 110, 0, 1); posa(lati[1], -r.w / 2 - 110, 0, -1);
    return Object.assign(misura(p, nodi.filter((n) => p.has(n.id))), { lato, soli: nodi.filter((n) => !p.has(n.id)), figli });
  }
  /* un blocco di nodi con la disposizione chiesta; chi non ha collegamenti va in una griglia sotto, chi forma una mappa sta attorno al primo */
  function disponi(nodi, archi, come) {
    const ids = new Set(nodi.map((n) => n.id)), a = archi.filter(([x, y]) => ids.has(x) && ids.has(y) && x !== y), legati = new Set(a.flat());
    if (!a.length || come === 'griglia' || come === 'colonne') return griglia(nodi, come === 'colonne' ? nodi.length : 0, 40);
    let r, soli; if (come === 'mappa') { r = mappa(nodi, a); soli = r.soli; } else { const n = nodi.filter((x) => legati.has(x.id)); r = livelli(n, a, come !== 'da_sinistra'); soli = nodi.filter((x) => !legati.has(x.id)); }
    if (soli.length) { const g = griglia(soli, 0, 40), dy = r.h + 80; g.p.forEach((v, k) => r.p.set(k, { x: v.x, y: v.y + dy })); r.w = Math.max(r.w, g.w); r.h = dy + g.h; } return r;
  }

  /* ---------- il piano: dalla risposta di Claude a ciò che cambia sulla lavagna ---------- */
  const PAD = 30, MARG = 50;
  const taglia = (tipo, t, forma) => { const n = t.length; if (tipo === 'postit') return n > 110 ? { w: 210, h: 190 } : { w: 160, h: 140 }; if (tipo === 'testo') return { w: n > 60 ? 420 : 300, h: Math.max(44, Math.ceil(n * 9.5 / (n > 60 ? 420 : 300)) * 26 + 12) }; if (forma === 'rombo') return { w: n > 40 ? 250 : 200, h: n > 40 ? 150 : 120 }; return { w: 190, h: n > 60 ? 110 : 80 }; };
  const scatola = (l) => { const x = Math.min(...l.map((o) => o.x)), y = Math.min(...l.map((o) => o.y)); return { x, y, w: Math.max(...l.map((o) => o.x + o.w)) - x, h: Math.max(...l.map((o) => o.y + o.h)) - y }; };
  const tocca = (a, b, m) => a.x < b.x + b.w + m && a.x + a.w + m > b.x && a.y < b.y + b.h + m && a.y + a.h + m > b.y;
  /* il posto libero più vicino a un punto di riferimento, tra quelli accanto agli ostacoli */
  function posto(w, h, rif, ostacoli) {
    const cx = rif.x + rif.w / 2, cy = rif.y + rif.h / 2, dist = (o) => Math.hypot(o.x + o.w / 2 - cx, o.y + o.h / 2 - cy), v = ostacoli.slice().sort((a, b) => dist(a) - dist(b)).slice(0, 60);
    const xs = [cx - w / 2, rif.x], ys = [cy - h / 2, rif.y]; v.concat(rif.w ? [rif] : []).forEach((o) => { xs.push(o.x + o.w + MARG, o.x - w - MARG, o.x); ys.push(o.y + o.h + MARG, o.y - h - MARG, o.y); });
    let m = null; xs.forEach((x) => ys.forEach((y) => { const d = Math.hypot(x + w / 2 - cx, (y + h / 2 - cy) * 1.2); if ((!m || d < m.d) && !ostacoli.some((o) => tocca({ x, y, w, h }, o, MARG - 1))) m = { x, y, d }; }));
    if (m) return m; const s = scatola(ostacoli); return { x: s.x + s.w + MARG * 2, y: s.y };
  }
  /* veri: Map id breve -> id vero (quelli mandati a Claude); centro: dove sta guardando la persona; mandati: Map id vero -> { testo, colore }
     com'erano alla richiesta. Ciò che nel frattempo qualcuno ha riscritto non si sovrascrive e non si elimina */
  I.pianoAssistente = function (M, r, veri, centro, io, mandati) {
    const altrui = (o, c) => { const m = mandati && mandati.get(o.id); return !!m && (c === 'testo' ? String(I.testoDi(o)) !== m.testo : o.colore !== m.colore); };
    const tutti = M.oggetti.tutti().filter((o) => o.tipo !== 'ancora'), ora = new Map(tutti.map((o) => [o.id, Object.assign({}, o)])), nuovi = new Map(), id = (k) => (typeof k !== 'string' ? null : nuovi.has(k) ? nuovi.get(k).id : veri.has(k) && ora.has(veri.get(k)) ? veri.get(k) : null);
    const crea = [], patch = new Map(), via = new Set(), note = { legati: 0, bloccati: 0, altrui: 0, pieni: 0, ordine: 0 }, come = r.disposizione, cambia = (k, p) => { patch.set(k, Object.assign(patch.get(k) || {}, p)); Object.assign(ora.get(k), p); };
    /* si tocca solo ciò che esiste ancora, non è bloccato e non è legato a zeno (là il testo e l'eliminazione seguono altre regole) */
    const libero = (k, legami) => { const v = veri.get(k), o = v && ora.get(v); if (!o || via.has(v)) return null; if (o.bloccato) { note.bloccati++; return null; } if (legami && o.zeno && o.zeno.legame) { note.legati++; return null; } return o; };
    lista(r.elimina).forEach((k) => { const o = libero(k, true); if (o && altrui(o, 'testo')) note.altrui++; else if (o) via.add(o.id); }); via.forEach((k) => ora.delete(k));
    lista(r.nuovi).forEach((x) => {
      if (!x || typeof x.id !== 'string' || nuovi.has(x.id) || veri.has(x.id)) return; const tipo = x.tipo === 'riquadro' ? 'cornice' : ['postit', 'forma', 'testo'].includes(x.tipo) ? x.tipo : null, t = testo(x.testo, tipo === 'cornice' ? 200 : 2000); if (!tipo || !t) return;
      const o = Object.assign({ id: U.uid(), tipo, x: 0, y: 0, testo: t }, tipo === 'cornice' ? { w: 160, h: 120, colore: TINTA[x.colore] || TN.grigio } : taglia(tipo, t, x.forma)); if (tipo === 'forma') Object.assign(o, { forma: FORME[x.forma] || 'rett', colore: tinta(tipo, x.colore) || C.bianco }); if (tipo === 'postit') Object.assign(o, { colore: POST[x.colore] || C.giallo, autore: io }); if (tipo === 'testo') o.dim = 18;
      nuovi.set(x.id, o); crea.push(o); ora.set(o.id, o);
    });
    /* in quale riquadro sta ogni oggetto: quello più piccolo che lo contiene, sulla lavagna; quello indicato, per nuovi e spostati */
    const cornici = tutti.filter((o) => o.tipo === 'cornice' && !via.has(o.id)), casa = (o) => { const f = cornici.filter((c) => c.id !== o.id && I.dentro(c, o)).sort((a, b) => a.w * a.h - b.w * b.h)[0]; return f ? f.id : ''; };
    const entra = new Map(), sposta = new Set(), riquadro = (k) => { const f = k && id(k); return f && ora.get(f).tipo === 'cornice' ? f : ''; }, mette = (f, o) => { if (!entra.has(f)) entra.set(f, []); entra.get(f).push(o); };
    lista(r.nuovi).forEach((x) => { const o = x && nuovi.get(x.id); if (!o || o.tipo === 'cornice' || o.messo) return; o.messo = true; const f = riquadro(x.dentro); if (f) { mette(f, o); o.in = f; } });
    lista(r.modifiche).forEach((x) => {
      if (!x) return; const base = libero(x.id); if (!base || patch.has(base.id)) return; const p = {}, t = testo(x.testo, 200001);
      if (t && SCRIVIBILI.includes(base.tipo) && t !== String(base.testo || '').trim()) { if (base.zeno && base.zeno.legame) note.legati++; else if (altrui(base, 'testo')) note.altrui++; else if (t.length <= 200000) p.testo = t; }
      const c = ['postit', 'forma', 'cornice'].includes(base.tipo) && typeof x.colore === 'string' ? tinta(base.tipo, x.colore) : null; if (c && nomeColore(base) !== x.colore && !altrui(base, 'colore')) p.colore = c;
      if (typeof x.dentro === 'string' && base.tipo !== 'cornice') { const f = riquadro(x.dentro); if ((f || !x.dentro) && f !== casa(base)) { sposta.add(base.id); ora.get(base.id).in = f; if (f) mette(f, ora.get(base.id)); } }
      if (Object.keys(p).length) cambia(base.id, p); else if (sposta.has(base.id)) patch.set(base.id, patch.get(base.id) || {});
    });
    /* collegamenti: tra oggetti che ci sono, una volta sola, mai con un riquadro */
    const archi = [], gia = new Set(M.connettori.tutti().map((e) => e.da + '|' + e.a));
    lista(r.collegamenti, 600).forEach((x) => { const a = x && id(x.da), b = x && id(x.a); if (!a || !b || a === b || gia.has(a + '|' + b) || [a, b].some((k) => ora.get(k).tipo === 'cornice' || !LETTI.includes(ora.get(k).tipo))) return; gia.add(a + '|' + b); archi.push({ da: a, a: b, testo: testo(x.testo, 200) }); });
    const coppie = archi.map((e) => [e.da, e.a]), nuovo = new Set(crea.map((o) => o.id)), muovi = (o, x, y) => { o.x = Math.round(x); o.y = Math.round(y); if (!nuovo.has(o.id)) patch.set(o.id, Object.assign(patch.get(o.id) || {}, { x: o.x, y: o.y })); };
    const inMovimento = (o) => nuovo.has(o.id) || sposta.has(o.id), flusso = come === 'dall_alto' || come === 'da_sinistra';
    /* 1) dentro i riquadri nuovi: una colonna se i riquadri sono colonne, un flusso se ci sono frecce, altrimenti una griglia; il riquadro prende la misura */
    crea.filter((o) => o.tipo === 'cornice').forEach((f) => { const l = entra.get(f.id) || []; if (!l.length) { f.w = 260; f.h = come === 'colonne' ? 420 : 200; return; } const ids = new Set(l.map((o) => o.id)), interni = coppie.some(([a, b]) => ids.has(a) && ids.has(b)), g = interni ? disponi(l, coppie, flusso ? come : 'dall_alto') : griglia(l, come === 'colonne' && l.length < 9 ? 1 : 0, 20); f.w = g.w + PAD * 2; f.h = g.h + PAD * 2; f.rel = g.p; });
    if (come === 'colonne') { const l = crea.filter((o) => o.tipo === 'cornice'), h = Math.max(0, ...l.map((o) => o.h)); l.forEach((o) => { o.h = h; }); }
    /* 2) dentro i riquadri che c'erano già: sotto ciò che contengono, e se non basta il riquadro cresce in basso o a destra, senza coprire i vicini
       né uscire dal riquadro che lo contiene; se non può (o è bloccato) gli oggetti restano accanto */
    const accanto = [];
    entra.forEach((l, f) => {
      const c = ora.get(f); if (nuovo.has(f)) return; const sta = Array.from(ora.values()).filter((o) => !inMovimento(o) && o.id !== f && I.dentro(c, o)), base = sta.length ? scatola(sta) : null, largo = Math.max(c.w - PAD * 2, ...l.map((o) => o.w));
      const vicini = Array.from(ora.values()).filter((o) => !inMovimento(o) && o.id !== f && !I.dentro(c, o) && !(o.tipo === 'cornice' && I.dentro(o, c))), attorno = Array.from(ora.values()).filter((o) => o.tipo === 'cornice' && o.id !== f && !nuovo.has(o.id) && I.dentro(o, c) && !I.dentro(c, o));
      const cresce = (w, h) => { const q = { x: c.x, y: c.y, w, h }; return (w <= c.w && h <= c.h) || (!c.bloccato && !vicini.some((o) => tocca(q, o, 10)) && attorno.every((o) => I.dentro(o, q))); };
      const righe = [[]]; let x = 0; l.forEach((o) => { if (x && x + o.w > largo) { righe.push([]); x = 0; } righe[righe.length - 1].push(o); x += o.w + 20; }); let y = base ? base.y + base.h + 20 : c.y + PAD;
      const alto = righe.reduce((t, q) => t + Math.max(...q.map((o) => o.h)) + 20, -20), h = Math.max(c.h, Math.round(y + alto + PAD - c.y)), w = Math.max(c.w, Math.round(largo + PAD * 2));
      if (!cresce(w, h)) {
        const g = griglia(l, Math.max(1, Math.ceil(l.length * 160 / Math.max(160, c.h - PAD * 2))), 20), da = base ? c.w - PAD + 20 : PAD, w2 = Math.max(c.w, Math.round(da + g.w + PAD));
        if (g.h <= c.h - PAD * 2 && cresce(w2, c.h)) { l.forEach((o) => { const q = g.p.get(o.id); muovi(o, c.x + da + q.x, c.y + PAD + q.y); }); if (w2 > c.w) cambia(f, { w: w2 }); return; }
        note.pieni++; return l.forEach((o) => { o.in = ''; accanto.push(c); });
      }
      righe.forEach((q) => { let k = c.x + PAD; q.forEach((o) => { muovi(o, k, y); k += o.w + 20; }); y += Math.max(...q.map((o) => o.h)) + 20; }); if (h > c.h || w > c.w) cambia(f, { h, w });
    });
    /* 3) il blocco nuovo: riquadri nuovi e oggetti sciolti, vicino a ciò a cui si collegano, o a ciò che si è spostato, o a dove si guarda */
    const sciolti = Array.from(ora.values()).filter((o) => inMovimento(o) && !o.in), sale = (k) => { const o = ora.get(k); return o.in && nuovo.has(o.in) ? o.in : k; };
    if (sciolti.length) {
      const nodi = sciolti.map((o) => ({ id: o.id, w: o.w, h: o.h, titolo: o.tipo === 'cornice' })), a = Array.from(new Set(coppie.map(([x, y]) => sale(x) + '|' + sale(y)))).map((s) => s.split('|'));
      const testa = come === 'colonne' ? nodi.filter((n) => !n.titolo) : [], corpo = come === 'colonne' ? nodi.filter((n) => n.titolo) : nodi; let g = corpo.length ? disponi(corpo, a, come) : null;
      if (testa.length) { const t = griglia(testa, 0, 30); if (g) { const dy = t.h + 80; g.p.forEach((v) => { v.y += dy; }); t.p.forEach((v, k) => g.p.set(k, v)); g.w = Math.max(g.w, t.w); g.h += dy; } else g = t; }
      const fermi = Array.from(ora.values()).filter((o) => !inMovimento(o)), bloccoIds = new Set(sciolti.map((o) => o.id)), agganci = fermi.filter((o) => archi.some((e) => (e.da === o.id && bloccoIds.has(sale(e.a))) || (e.a === o.id && bloccoIds.has(sale(e.da))))), mossi = Array.from(sposta).map((k) => tutti.find((o) => o.id === k));
      const rif = accanto.length ? scatola(accanto) : agganci.length ? scatola(agganci) : mossi.length ? scatola(mossi) : { x: centro.x, y: centro.y, w: 0, h: 0 }, q = posto(g.w, g.h + (nodi.some((n) => n.titolo) ? 34 : 0), rif, fermi), y0 = q.y + (nodi.some((n) => n.titolo) ? 34 : 0);
      sciolti.forEach((o) => { const v = g.p.get(o.id); muovi(o, q.x + v.x, y0 + v.y); if (o.rel) o.rel.forEach((z, k) => muovi(ora.get(k), o.x + PAD + z.x, o.y + PAD + z.y)); }); r.lati = g.lato;
    }
    /* 4) riordino: gli oggetti si scambiano i posti che già occupano, letti da sinistra a destra e dall'alto in basso. Se hanno misure diverse e
       scambiandosi si coprirebbero, si mettono in griglia nella stessa zona; se non c'è spazio restano dove sono */
    const ord = Array.from(new Set(lista(r.riordina).map((k) => { const o = veri.has(k) && ora.get(veri.get(k)); return o && !o.bloccato && o.tipo !== 'cornice' && !sposta.has(o.id) ? o : null; }).filter(Boolean))), posti = Zn.inOrdine(ord.map((o) => ({ x: o.x, y: o.y, w: o.w, h: o.h }))); if (ord.length > 1) {
      const mio = new Set(ord.map((o) => o.id)), altri = Array.from(ora.values()).filter((o) => !mio.has(o.id)), qui = (l) => ord.map((o, i) => ({ id: o.id, w: o.w, h: o.h, x: l[i].x, y: l[i].y }));
      const coperti = (l) => l.reduce((n, a, i) => n + l.slice(i + 1).filter((b) => tocca(a, b, 0)).length + altri.filter((b) => tocca(a, b, 0) && (b.tipo !== 'cornice' || !I.dentro(b, a))).length, 0), prima = coperti(qui(ord)); let l = qui(posti);
      if (coperti(l) > prima) { const s = scatola(ord), col = Math.max(1, posti.filter((q) => Math.abs(q.y - posti[0].y) < 40).length), g = griglia(ord, col, 20); l = qui(ord.map((o) => { const q = g.p.get(o.id); return { x: s.x + q.x, y: s.y + q.y }; })); if (coperti(l) > prima) { l = null; note.ordine = ord.length; } }
      if (l) ord.forEach((o, i) => { if (o.x !== l[i].x || o.y !== l[i].y) muovi(o, l[i].x, l[i].y); });
    }
    /* frecce: lati e forma secondo la disposizione */
    const centroDi = (k) => { const o = ora.get(k); return { x: o.x + o.w / 2, y: o.y + o.h / 2, o }; };
    const stile = I.ultimoStile(), conn = archi.map((e) => { const a = centroDi(e.da), b = centroDi(e.a), n = Object.assign({ id: U.uid(), da: e.da, a: e.a, daH: 'auto', aH: 'auto', testo: e.testo }, stile); if (come === 'mappa') return Object.assign(n, { tipo: 'curva', inizio: 'nessuna', fine: 'nessuna', daH: b.x > a.x ? 'r' : 'l', aH: b.x > a.x ? 'l' : 'r' }); if (!flusso) return n; Object.assign(n, { tipo: 'ortogonale' }); if (come === 'dall_alto') return Object.assign(n, b.o.y >= a.o.y + a.o.h ? { daH: 'b', aH: 't' } : { daH: 'r', aH: 'r' }); return Object.assign(n, b.o.x >= a.o.x + a.o.w ? { daH: 'r', aH: 'l' } : { daH: 'b', aH: 'b' }); });
    const pulito = (o) => { const n = Object.assign({}, o); ['in', 'rel', 'messo'].forEach((k) => delete n[k]); return n; }, mod = []; patch.forEach((p, k) => { const o = M.oggetti.leggi(k), q = {}; Object.keys(p).forEach((c) => { if (p[c] !== o[c]) q[c] = p[c]; }); if (Object.keys(q).length) mod.push({ id: k, p: q, prima: o }); });
    return { crea: crea.map(pulito), conn, mod, via: Array.from(via), note, dopo: Array.from(ora.values()).map(pulito), n: crea.length + conn.length + mod.length + via.size };
  };

  /* ---------- la bozza disegnata: la zona che cambia, con ciò che resta fermo in trasparenza ---------- */
  function disegno(M, p) {
    const tocchi = new Set(p.crea.map((o) => o.id).concat(p.mod.map((x) => x.id), p.conn.flatMap((e) => [e.da, e.a]))), zona = p.dopo.filter((o) => tocchi.has(o.id)); if (!zona.length) return '';
    const s = scatola(zona), v = { x: s.x - 40, y: s.y - 60, w: s.w + 80, h: s.h + 100 }, l = p.dopo.filter((o) => tocca(o, v, 0)).sort((a, b) => (b.tipo === 'cornice') - (a.tipo === 'cornice') || (a.tipo === 'cornice' ? b.w * b.h - a.w * a.h : 0)), per = new Map(p.dopo.map((o) => [o.id, o])), via = new Set(p.via), f = (n) => n.toFixed(1);
    const lato = (o, q, h) => { const k = h === 'auto' || !h ? I.latoAuto(o, q) : h; return k === 'r' ? [o.x + o.w, o.y + o.h / 2, 1, 0] : k === 'l' ? [o.x, o.y + o.h / 2, -1, 0] : k === 't' ? [o.x + o.w / 2, o.y, 0, -1] : [o.x + o.w / 2, o.y + o.h, 0, 1]; };
    const linea = (e, nuova) => { const a = per.get(e.da), b = per.get(e.a); if (!a || !b) return ''; const x = lato(a, b, e.daH), y = lato(b, a, e.aH), d = Math.max(30, Math.hypot(y[0] - x[0], y[1] - x[1]) / 3); return '<path d="M' + f(x[0]) + ' ' + f(x[1]) + 'C' + f(x[0] + x[2] * d) + ' ' + f(x[1] + x[3] * d) + ' ' + f(y[0] + y[2] * d) + ' ' + f(y[1] + y[3] * d) + ' ' + f(y[0]) + ' ' + f(y[1]) + '" fill="none" stroke="#7D8C95" stroke-width="2.5"' + (nuova ? '' : ' opacity=".4"') + (e.fine && e.fine !== 'nessuna' ? ' marker-end="url(#ass-fr)"' : '') + '/>' + (e.testo ? '<text x="' + f((x[0] + y[0]) / 2 + (x[2] + y[2]) * d * 0.375) + '" y="' + f((x[1] + y[1]) / 2 + (x[3] + y[3]) * d * 0.375 + 5) + '" text-anchor="middle" font-size="15" fill="currentColor" class="ass-et">' + esc(e.testo) + '</text>' : ''); };
    const scritta = (o, t, stile, k) => '<foreignObject x="' + f(o.x + 8 + (o.w - 16) * (1 - (k || 1)) / 2) + '" y="' + f(o.y + 6 + (o.h - 12) * (1 - (k || 1)) / 2) + '" width="' + f(Math.max(1, (o.w - 16) * (k || 1))) + '" height="' + f(Math.max(1, (o.h - 12) * (k || 1))) + '"><div xmlns="http://www.w3.org/1999/xhtml" class="ass-tx" style="' + stile + '">' + esc(t) + '</div></foreignObject>';
    const stretta = (o) => (o.forma === 'rombo' ? 0.66 : o.forma === 'ellisse' ? 0.76 : 1);
    const uno = (o) => { const t = o.tipo === 'cornice' ? o.testo : I.testoDi(o), q = o.tipo === 'cornice' ? '<rect x="' + f(o.x) + '" y="' + f(o.y) + '" width="' + f(o.w) + '" height="' + f(o.h) + '" rx="10" fill="' + I.colore(o.colore, TN.grigio) + '" stroke="#7D8C95" stroke-width="1"/><text x="' + f(o.x + 4) + '" y="' + f(o.y - 10) + '" font-size="17" font-weight="600" fill="currentColor">' + esc(String(t).slice(0, 60)) + '</text>'
      : o.tipo === 'forma' ? '<path transform="translate(' + f(o.x) + ' ' + f(o.y) + ')" d="' + I.tracciatoForma(o.forma || 'rett', o.w, o.h) + '" fill="' + (o.colore === 'trasparente' ? 'none' : I.colore(o.colore, '#FFFFFF')) + '" stroke="#7D8C95" stroke-width="1.5"/>' + scritta(o, t, 'text-align:center;color:#16232E;font-size:' + I.dimAuto(t, (o.w - 16) * stretta(o), (o.h - 12) * stretta(o)) + 'px', stretta(o))
      : o.tipo === 'postit' ? '<rect x="' + f(o.x) + '" y="' + f(o.y) + '" width="' + f(o.w) + '" height="' + f(o.h) + '" rx="3" fill="' + I.colore(o.colore, C.giallo) + '"/>' + scritta(o, t, 'color:#16232E;font-size:' + I.dimAuto(t, o.w - 16, o.h - 12) + 'px') : o.tipo === 'testo' ? scritta(o, t, 'font-size:18px') : '<rect x="' + f(o.x) + '" y="' + f(o.y) + '" width="' + f(o.w) + '" height="' + f(o.h) + '" rx="4" fill="#C9D1D3"/>'; return tocchi.has(o.id) ? q : '<g opacity=".4">' + q + '</g>'; };
    const vecchie = M.connettori.tutti().filter((e) => !via.has(e.da) && !via.has(e.a) && per.has(e.da) && per.has(e.a) && (tocca(per.get(e.da), v, 0) || tocca(per.get(e.a), v, 0)));
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + [v.x, v.y, v.w, v.h].map(f).join(' ') + '" role="img" aria-label="Anteprima della proposta"><defs><marker id="ass-fr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#7D8C95"/></marker></defs>' + l.filter((o) => o.tipo === 'cornice').map(uno).join('') + vecchie.map((e) => linea(e, false)).join('') + p.conn.map((e) => linea(e, true)).join('') + l.filter((o) => o.tipo !== 'cornice').map(uno).join('') + '</svg>';
  }
  const corto = (t, k) => { const s = String(t == null ? '' : t).replace(/\s+/g, ' ').trim(), n = k || 90; return esc(s.length > n ? s.slice(0, n - 3) + '...' : s || 'Senza testo'); };
  function elenco(M, p) {
    const fr = p.crea.filter((o) => o.tipo !== 'cornice').length, ri = p.crea.length - fr, mossi = p.mod.filter((x) => 'x' in x.p || 'y' in x.p).length, colori = p.mod.filter((x) => x.p.colore).length, testi = p.mod.filter((x) => x.p.testo !== undefined);
    const somma = [fr && quanti(fr, 'oggetto nuovo', 'oggetti nuovi'), ri && quanti(ri, 'riquadro nuovo', 'riquadri nuovi'), p.conn.length && quanti(p.conn.length, 'collegamento', 'collegamenti'), mossi && quanti(mossi, 'oggetto spostato', 'oggetti spostati'), testi.length && quanti(testi.length, 'testo cambiato', 'testi cambiati'), colori && quanti(colori, 'colore cambiato', 'colori cambiati'), p.via.length && quanti(p.via.length, 'oggetto eliminato', 'oggetti eliminati')].filter(Boolean).join(', ');
    const note = [p.note.legati && (p.note.legati === 1 ? 'Un oggetto collegato a zeno resta' : p.note.legati + ' oggetti collegati a zeno restano') + ' com\'è: si cambia da lì o a mano.', p.note.bloccati && (p.note.bloccati === 1 ? 'Un oggetto bloccato non si tocca.' : p.note.bloccati + ' oggetti bloccati non si toccano.'), p.note.altrui && (p.note.altrui === 1 ? 'Un oggetto è stato cambiato dopo la richiesta: resta' : p.note.altrui + ' oggetti sono stati cambiati dopo la richiesta: restano') + ' com\'è adesso.', p.note.pieni && 'Dove il riquadro non può crescere, gli oggetti stanno accanto.', p.note.ordine && 'L\'ordine non cambia: scambiandosi il posto gli oggetti si coprirebbero.'].filter(Boolean);
    return '<p class="muted small ass-somma">' + somma + '</p>' + (testi.length ? '<h4>Testi cambiati</h4><ul class="ass-l">' + testi.map((x) => '<li><s>' + corto(x.prima.testo) + '</s><br>' + corto(x.p.testo, 400) + '</li>').join('') + '</ul>' : '') + (p.via.length ? '<h4>Eliminati</h4><ul class="ass-l">' + p.via.map((k) => '<li class="via"><s>' + corto(I.testoDi(M.oggetti.leggi(k) || {})) + '</s></li>').join('') + '</ul>' : '') + note.map((t) => '<p class="muted small">' + t + '</p>').join('');
  }

  /* ---------- l'adattatore per il pannello ----------
     x: { M, m (collegamenti con zeno, se ci sono), docId, info, ed, io, ids() (selezione), centro(), mostra(ids) (da chiamare prima di
     scrivere: seleziona e porta in vista), annulla(voce) } */
  I.assistente = ({ M, m, docId, info, ed, io, ids, centro, mostra, annulla }) => {
    let veri = new Map(), mandati = new Map(); const buono = (o) => o && LETTI.includes(o.tipo) && !!String(I.testoDi(o)).trim() && !(o.tipo === 'link' && /^\s*(https?:|www\.)/i.test(I.testoDi(o))), scelti = () => I.raccogli(M, ids()).oggetti.filter(buono), tutti = () => M.oggetti.tutti().filter(buono);
    const compiti = ed ? [['proponi', 'Proponi']].concat(m ? [['azioni', 'Azioni']] : [], [['riassumi', 'Riassumi']]) : [['riassumi', 'Riassumi']];
    const ultima = () => M.um && M.um.undoStack[M.um.undoStack.length - 1], fatto = (t) => { const v = ultima(); return { testo: t, annulla: v ? () => annulla(v) : null }; };
    const applica = (r) => {
      const p = I.pianoAssistente(M, r, veri, centro(), io, mandati); if (!p.n) throw new Error('Nel frattempo la lavagna è cambiata: non c\'è più nulla da applicare');
      let z = I.maxZ(M); const via = new Set(p.via);
      mostra(p.crea.map((o) => o.id).concat(p.mod.filter((x) => 'x' in x.p).map((x) => x.id)));
      M.azione(() => {
        M.connettori.tutti().forEach((e) => { if (via.has(e.da) || via.has(e.a)) M.connettori.elimina(e.id); }); const altre = M.connettori.tutti().flatMap((e) => [e.da, e.a]), usate = new Set(altre); p.via.forEach((k) => M.oggetti.elimina(k)); if (via.size) M.oggetti.tutti().forEach((o) => { if (o.tipo === 'ancora' && !usate.has(o.id)) M.oggetti.elimina(o.id); });
        p.mod.forEach((x) => M.oggetti.aggiorna(x.id, x.p)); p.crea.forEach((o) => M.oggetti.crea(Object.assign(o, { z: o.tipo === 'cornice' ? 0 : ++z }))); p.conn.forEach((e) => M.connettori.crea(e));
      }); return fatto('Proposta applicata');
    };
    /* riassunto e azioni non hanno bisogno di una struttura: bastano testo, riquadro e collegamenti */
    return {
      app: 'iris', ed, doc: docId, compiti,
      ambito: () => ({ selezione: ids().length ? scelti().length : 0, tutto: tutti().length, nome: 'Tutta la lavagna' }),
      segnaposto: (c) => (c === 'proponi' ? 'Per esempio: uno schema del flusso di approvazione di una spesa, con chi decide e che cosa succede se è respinta' : c === 'azioni' ? 'Per esempio: solo quelle da fare entro il mese' : 'Per esempio: in tre punti, per chi non c\'era'),
      esempi: (c) => (c !== 'proponi' ? [] : !tutti().length ? ['Il flusso di approvazione di un preventivo', 'Una mappa mentale per organizzare un evento', 'Una retrospettiva in tre colonne'] : ids().length > 1 ? ['Raggruppa per tema', 'Metti in ordine di importanza', 'Aggiungi altre tre idee'] : ['Raggruppa i post-it per tema', 'Collega ciò che dipende da altro', 'Aggiungi i passaggi che mancano']),
      leggi(c, soloSel) {
        const l = Zn.inOrdine(soloSel ? scelti() : tutti()), cor = M.oggetti.tutti().filter((o) => o.tipo === 'cornice'), brevi = new Map(); veri = new Map(); mandati = new Map(l.map((o) => [o.id, { testo: String(I.testoDi(o)), colore: o.colore }])); if (!l.length && c !== 'proponi') return { errore: 'La lavagna non ha ancora testo su cui lavorare' };
        /* a votazione aperta i voti non partono: chi vota non deve sapere come sta andando */
        const aperta = (I.sessioneValida(M.sessione).voto || {}).stato === 'attiva', voti = aperta ? {} : M.indiceVoti(), dato = (o) => { const f = cor.filter((q) => q.id !== o.id && I.dentro(q, o)).sort((a, b) => a.w * a.h - b.w * b.h)[0], v = (voti[o.id] || []).length, n = { id: brevi.get(o.id), tipo: o.tipo === 'cornice' ? 'riquadro' : o.tipo, testo: String(I.testoDi(o)) }; if (o.tipo === 'forma') n.forma = Object.keys(FORME).find((k) => FORME[k] === o.forma) || o.forma; const k = nomeColore(o); if (k && ['postit', 'forma', 'cornice'].includes(o.tipo)) n.colore = k; if (f && brevi.has(f.id) && o.tipo !== 'cornice') n.dentro = brevi.get(f.id); if (v) n.voti = v; if (o.zeno && o.zeno.legame && !(m && m.attiva(o) === null)) n.collegato = true; return n; };
        l.forEach((o, i) => { brevi.set(o.id, 'o' + (i + 1)); veri.set('o' + (i + 1), o.id); }); const contenuto = { titolo: info.titolo, parte: soloSel ? 'solo gli oggetti selezionati' : 'tutta la lavagna', oggetti: l.map(dato), collegamenti: M.connettori.tutti().filter((e) => brevi.has(e.da) && brevi.has(e.a)).map((e) => Object.assign({ da: brevi.get(e.da), a: brevi.get(e.a) }, e.testo ? { testo: e.testo } : {})) };
        return JSON.stringify(contenuto).length > 140000 ? { errore: 'C\'è troppo contenuto per una richiesta sola: seleziona una parte della lavagna' } : { contenuto, n: l.length };
      },
      bozza(c, r) {
        if (c === 'azioni') return bozzaAzioni(r); if (c === 'riassumi') return null;
        const p = I.pianoAssistente(M, r, veri, centro(), io, mandati), d = p.n ? disegno(M, p) : '';
        return { vuota: !p.n, html: p.n ? (d ? '<button type="button" class="ass-pv" data-sceltabozza aria-label="Ingrandisci l\'anteprima">' + d + '</button>' : '') + elenco(M, p) : '<p class="muted">La lavagna resta com\'è.</p>', applica: () => applica(r), scelta: () => { UI.modale('<h2>Anteprima</h2><div class="ass-pv grande">' + d.replace(/ass-fr/g, 'ass-fr2') + '</div>', { classe: 'larga' }); } };
      },
      riassunto: ed ? { nome: 'Metti sulla lavagna', fai(s) {
        const t = s.titolo + '\n\n' + s.punti.map((x) => '- ' + x).join('\n'), righe = t.split('\n').reduce((n, q) => n + Math.max(1, Math.ceil(q.length / 44)), 0), o = { id: U.uid(), tipo: 'postit', w: 380, h: Math.max(180, righe * 24 + 40), colore: C.grigio, testo: t, autore: io, z: I.maxZ(M) + 1 }, k = centro(), q = posto(o.w, o.h, { x: k.x, y: k.y, w: 0, h: 0 }, M.oggetti.tutti().filter((y) => y.tipo !== 'ancora'));
        o.x = Math.round(q.x); o.y = Math.round(q.y); mostra([o.id]); M.azione(() => M.oggetti.crea(o)); return fatto('Riassunto sulla lavagna');
      } } : null
    };
    /* le azioni trovate: si sceglie quali mandare, poi la finestra di sempre chiede dove */
    function bozzaAzioni(r) {
      const oggi = U.oggi(), l = lista(r.azioni, 100).map((a) => ({ nome: Zn.nomeDa(a && a.nome), descrizione: testo(a && a.descrizione, 5000), scadenza: a && valida(a.scadenza) ? a.scadenza : '', priorita: a && Number.isInteger(a.priorita) && a.priorita >= 1 && a.priorita <= 5 ? a.priorita : 0, o: a && veri.get(a.origine) || '' })).filter((a) => a.nome);
      return { vuota: !l.length, ok: 'Manda a zeno...', html: '<ul class="ass-l">' + l.map((a, i) => { const o = a.o && M.oggetti.leggi(a.o), da = o ? corto(I.testoDi(o)) : ''; return '<li><label><input type="checkbox" checked data-az="' + i + '"><span><b>' + esc(a.nome) + '</b>' + (a.descrizione ? '<small>' + esc(a.descrizione) + '</small>' : '') + (a.scadenza || a.priorita ? '<small>' + [a.scadenza ? 'Scadenza ' + U.data(a.scadenza) + (a.scadenza < oggi ? ' (già passata)' : '') : '', a.priorita ? 'Priorità ' + a.priorita + ' su 5' : ''].filter(Boolean).join(', ') + '</small>' : '') + (da && da !== esc(a.nome) ? '<small>Da: ' + da + '</small>' : '') + '</span></label></li>'; }).join('') + '</ul>',
        async applica(el) { const si = Array.from(el.querySelectorAll('[data-az]')).filter((x) => x.checked).map((x) => l[+x.dataset.az]); if (!si.length) { UI.toast('Scegli almeno un\'azione'); return null; } return (await Zn.finestraInvio({ M, m, docId, info, ids: [], azioni: si, centro: centro() })) ? {} : null; } };
    }
  };
  I.postoLibero = posto; I.disposizioni = { griglia, livelli, mappa, disponi }; /* a disposizione delle prove e dell'invio a zeno */
})(window.N = window.N || {});
