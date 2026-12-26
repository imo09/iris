/* iris - modello dati della lavagna: ogni oggetto e ogni connettore è una Y.Map di campi, così due persone che
   cambiano campi diversi dello stesso oggetto non si sovrascrivono. Le voci 0.4 (JSON intero) si leggono come
   prima e diventano Y.Map alla prima modifica. Voti e risposte stanno in mappe a parte, una chiave per persona. */
(function (N) {
  'use strict';
  const I = N.I = N.I || {}, Y = window.IrisLib.Y;
  /* ---------- validazione di ciò che arriva dal documento condiviso ----------
     Il documento lo scrivono anche gli altri: prima di disegnarlo ogni campo passa da qui. Colori solo esadecimali (o "trasparente"),
     indirizzi solo http, https e mailto, numeri finiti e dentro limiti sensati, testi come testi, scelte solo fra quelle previste.
     Ciò che non è valido torna al valore predefinito; una voce illeggibile diventa un testo vuoto, che si può eliminare. */
  const fin = (v, min, max, pred) => (typeof v === 'number' && isFinite(v) ? Math.max(min, Math.min(max, v)) : pred);
  const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : typeof v === 'number' && isFinite(v) ? String(v) : undefined);
  const fra = (v, l) => (typeof v === 'string' && l.indexOf(v) >= 0 ? v : undefined);
  const metti = (o, k, v) => { if (v === undefined) delete o[k]; else o[k] = v; };
  I.colore = (c, pred) => (typeof c === 'string' && /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(c) ? c : pred);
  I.urlSicuro = (u) => { if (typeof u !== 'string' || u.length > 2000) return ''; try { const x = new URL(u); return /^(https?|mailto):$/.test(x.protocol) ? x.href : ''; } catch (e) { return ''; } };
  const LATI = ['t', 'r', 'b', 'l', 'auto'], STILI = ['continua', 'tratteggiata', 'puntinata'], ALL = ['sinistra', 'centro', 'destra'], LIM = 1e7;
  /* riferimento a un'attività di zeno: solo id ben formati; `legame` dice che è collegata, owner e scade che cosa mostrare, via che non c'è più */
  const idZ = (x) => (typeof x === 'string' && /^[\w-]{1,64}$/.test(x) ? x : '');
  const pulisciZeno = (z) => { if (!z || typeof z !== 'object' || Array.isArray(z) || !idZ(z.board) || !idZ(z.elemento)) return undefined; const n = { board: z.board, elemento: z.elemento }; if (idZ(z.legame)) n.legame = z.legame; ['owner', 'scade', 'via'].forEach((k) => { if (z[k] === true) n[k] = true; }); return n; };
  /* quanto spazio prende in fondo a un post-it il segno "in zeno": una riga, due con owner o scadenza */
  I.altoZeno = (z) => (!z ? 0 : z.legame && !z.via && (z.owner || z.scade) ? 42 : 22);
  I.pulisciOggetto = (id, v) => {
    if (!v || typeof v !== 'object' || Array.isArray(v) || !I.TIPI || !Object.prototype.hasOwnProperty.call(I.TIPI, v.tipo)) return { id, tipo: 'testo', x: fin(v && v.x, -LIM, LIM, 0), y: fin(v && v.y, -LIM, LIM, 0), w: 260, h: 44, testo: '' };
    const o = Object.assign({}, v, { id }), t = o.tipo, anc = t === 'ancora';
    o.x = fin(o.x, -LIM, LIM, 0); o.y = fin(o.y, -LIM, LIM, 0); o.w = fin(o.w, 1, 20000, anc ? 12 : 160); o.h = fin(o.h, 1, 20000, anc ? 12 : 100);
    metti(o, 'z', fin(o.z, -1e6, 1e6)); metti(o, 'ordine', fin(o.ordine, -1e6, 1e6)); metti(o, 'dim', o.dim === 'auto' ? 'auto' : fin(o.dim, 6, 200));
    metti(o, 'colore', o.colore === 'trasparente' && t === 'forma' ? o.colore : I.colore(o.colore, t === 'postit' ? '#F6E3A6' : t === 'disegno' ? '#16232E' : undefined));
    metti(o, 'coloreTesto', I.colore(o.coloreTesto)); metti(o, 'bordoColore', I.colore(o.bordoColore)); metti(o, 'bordoSpessore', fin(o.bordoSpessore, 0, 20)); metti(o, 'bordoStile', fra(o.bordoStile, STILI));
    metti(o, 'allinea', fra(o.allinea, ALL)); metti(o, 'grassetto', typeof o.grassetto === 'boolean' ? o.grassetto : undefined); metti(o, 'bloccato', o.bloccato ? true : undefined);
    ['gruppo', 'autore', 'file'].forEach((k) => metti(o, k, str(o[k], 200))); ['titolo', 'domanda', 'sinistra', 'destra', 'nome'].forEach((k) => metti(o, k, str(o[k], 500)));
    metti(o, 'testo', ['postit', 'testo', 'forma', 'cornice'].indexOf(t) >= 0 ? str(o.testo, 20000) || '' : str(o.testo, 20000));
    metti(o, 'voti', Array.isArray(o.voti) ? o.voti.filter((u) => typeof u === 'string').slice(0, 500) : undefined);
    if (t === 'forma') o.forma = fra(o.forma, (I.FORME || []).map((f) => f[0])) || 'rett';
    if (t === 'link') o.url = I.urlSicuro(o.url);
    metti(o, 'zeno', ['postit', 'testo', 'forma', 'link', 'allegato'].indexOf(t) >= 0 ? pulisciZeno(o.zeno) : undefined);
    if (t === 'scheda') { o.board = idZ(o.board); o.elemento = idZ(o.elemento); }
    if (t === 'emoji') o.emoji = str(o.emoji, 16) || '';
    if (t === 'allegato') { o.mime = typeof o.mime === 'string' && /^[\w.+-]{1,60}\/[\w.+-]{1,80}$/.test(o.mime) ? o.mime : 'application/octet-stream'; o.dimensione = fin(o.dimensione, 0, 1e12, 0); o.nome = o.nome || 'file'; }
    if (t === 'disegno') { o.punti = typeof o.punti === 'string' && o.punti.length < 200000 && /^[-\d., e]*$/.test(o.punti) ? o.punti : '0,0 0.1,0'; o.spessore = fin(o.spessore, 0.5, 64, 4); o.opacita = fin(o.opacita, 0.05, 1, 1); o.w0 = fin(o.w0, 1, 20000, o.w); o.h0 = fin(o.h0, 1, 20000, o.h); }
    return o;
  };
  I.pulisciConnettore = (id, v) => {
    const e = Object.assign({}, v && typeof v === 'object' && !Array.isArray(v) ? v : {}, { id });
    e.da = str(e.da, 200) || ''; e.a = str(e.a, 200) || ''; e.daH = fra(e.daH, LATI) || 'auto'; e.aH = fra(e.aH, LATI) || 'auto'; e.testo = str(e.testo, 500) || '';
    metti(e, 'tipo', fra(e.tipo, ['dritta', 'curva', 'ortogonale'])); metti(e, 'stile', fra(e.stile, STILI)); metti(e, 'spessore', fin(e.spessore, 0.5, 12)); metti(e, 'colore', I.colore(e.colore));
    ['inizio', 'fine'].forEach((k) => metti(e, k, e[k] === 'nessuna' || (I.ESTREMITA && Object.prototype.hasOwnProperty.call(I.ESTREMITA, e[k])) ? e[k] : undefined));
    return e;
  };
  /* la mappa "sessione" (timer, votazione, risultati) è condivisa come il resto: stessi criteri */
  I.sessioneValida = (m) => {
    const ogg = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null), tm = ogg(m.get('timer')), v = ogg(m.get('voto')), r = ogg(m.get('votoRisultati')), nn = (x) => (typeof x === 'number' && isFinite(x) ? x : null);
    const timer = tm && (nn(tm.fine) !== null || nn(tm.resto) !== null) ? { fine: nn(tm.fine), resto: nn(tm.fine) !== null ? null : Math.max(0, tm.resto), durata: fin(tm.durata, 0, 864e5, 0), da: str(tm.da, 200) || '' } : null;
    const voto = v && typeof v.id === 'string' && fra(v.stato, ['attiva', 'chiusa']) ? { id: v.id.slice(0, 100), da: str(v.da, 200) || '', stato: v.stato, votiPerPersona: Math.round(fin(v.votiPerPersona, 0, 1000, 0)), tipi: fra(v.tipi, ['postit', 'tutti']) || 'postit', anonima: !!v.anonima, fine: nn(v.fine), avviata: str(v.avviata, 40) || '', chiusa: str(v.chiusa, 40) || null } : null;
    const risultati = r ? { il: str(r.il, 40) || '', partecipanti: Math.round(fin(r.partecipanti, 0, 1e6, 0)), totale: Math.round(fin(r.totale, 0, 1e9, 0)), classifica: (Array.isArray(r.classifica) ? r.classifica : []).filter((x) => x && typeof x === 'object' && typeof x.id === 'string').slice(0, 20).map((x) => ({ id: x.id.slice(0, 200), testo: str(x.testo, 60) || '', n: Math.round(fin(x.n, 0, 1e6, 0)) })) } : null;
    return { timer, voto, risultati };
  };
  function archivio(doc, nome, pulisci) {
    const m = doc.getMap(nome), cache = new Map(), asc = new Set();
    const nuova = (o) => { const y = new Y.Map(); Object.keys(o).forEach((k) => { if (o[k] !== undefined) y.set(k, o[k]); }); return y; };
    /* una chiave che coincide con una proprietà di ogni oggetto ("__proto__", "constructor", "toString"...) non è un id valido: si ignora */
    const strano = (id) => typeof id !== 'string' || !id || id.length > 200 || id in {};
    const leggi = (id) => { if (strano(id)) return undefined; if (!cache.has(id)) { const v = m.get(id); if (v === undefined) return undefined; cache.set(id, pulisci(id, v instanceof Y.Map ? v.toJSON() : v)); } return cache.get(id); };
    m.observeDeep((eventi, tr) => {
      const ids = new Set();
      eventi.forEach((ev) => { if (ev.target === m) ev.keysChanged.forEach((k) => ids.add(k)); else if (ev.path.length) ids.add(ev.path[0]); });
      ids.forEach((id) => cache.delete(id)); asc.forEach((f) => f(ids, tr.origin));
    });
    return {
      mappa: m, leggi, ha: (id) => !strano(id) && m.has(id), tutti: () => Array.from(m.keys()).filter((id) => !strano(id)).map(leggi),
      crea: (o) => { cache.delete(o.id); m.set(o.id, nuova(o)); },
      aggiorna: (id, patch) => {
        const v = m.get(id); if (v === undefined) return; cache.delete(id);
        if (!(v instanceof Y.Map)) return void m.set(id, nuova(Object.assign({}, v, patch)));
        Object.keys(patch).forEach((k) => { if (patch[k] === undefined) v.delete(k); else if (JSON.stringify(v.get(k)) !== JSON.stringify(patch[k])) v.set(k, patch[k]); });
      },
      elimina: (id) => { cache.delete(id); m.delete(id); },
      ascolta: (f) => { asc.add(f); return () => asc.delete(f); }
    };
  }
  I.modello = (doc, opz) => {
    const oggetti = archivio(doc, 'oggetti', I.pulisciOggetto), connettori = archivio(doc, 'connettori', I.pulisciConnettore), voti = doc.getMap('voti'), risposte = doc.getMap('risposte'), sessione = doc.getMap('sessione');
    const um = opz && opz.senzaUndo ? null : new Y.UndoManager([oggetti.mappa, connettori.mappa], { trackedOrigins: new Set(['azione', 'locale']), captureTimeout: 3600000 });
    const M = {
      doc, oggetti, connettori, voti, risposte, sessione, um,
      /* un'azione dell'utente = un passo di annulla */
      azione: (fn) => { if (um) um.stopCapturing(); doc.transact(fn, 'azione'); },
      /* gesto continuo (trascinamento, ridimensionamento, frecce): inizioGesto una volta, poi gesto quante volte serve */
      inizioGesto: () => { if (um) um.stopCapturing(); }, gesto: (fn, origine) => doc.transact(fn, origine || 'locale'),
      /* voti: chiave "idOggetto|idUtente"; si uniscono ai vecchi voti 0.4 rimasti nel campo voti dell'oggetto */
      vota: (id, utente, si) => doc.transact(() => { if (si) voti.set(id + '|' + utente, 1); else { voti.delete(id + '|' + utente); const o = oggetti.leggi(id); if (o && (o.voti || []).includes(utente)) oggetti.aggiorna(id, { voti: o.voti.filter((u) => u !== utente) }); } }, 'voto'),
      indiceVoti: () => { const out = Object.create(null), metti = (id, u) => { (out[id] = out[id] || new Set()).add(u); }; voti.forEach((v, k) => { const i = k.lastIndexOf('|'); metti(k.slice(0, i), k.slice(i + 1)); }); oggetti.mappa.forEach((v, id) => { ((oggetti.leggi(id) || {}).voti || []).forEach((u) => metti(id, u)); }); Object.keys(out).forEach((k) => { out[k] = Array.from(out[k]); }); return out; },
      azzeraVoti: () => doc.transact(() => { Array.from(voti.keys()).forEach((k) => voti.delete(k)); oggetti.mappa.forEach((v, id) => { if (((oggetti.leggi(id) || {}).voti || []).length) oggetti.aggiorna(id, { voti: [] }); }); }, 'voto'),
      /* contenuto in JSON semplice (template, appunti, backup, versioni) e sua riscrittura */
      contenuto: () => ({ oggetti: oggetti.tutti(), connettori: connettori.tutti() }),
      sostituisci: (c) => M.azione(() => { Array.from(oggetti.mappa.keys()).forEach(oggetti.elimina); Array.from(connettori.mappa.keys()).forEach(connettori.elimina); c.oggetti.forEach(oggetti.crea); c.connettori.forEach(connettori.crea); }),
      /* tutto il contenuto, voti e risposte compresi (backup) */
      tutto: () => { const c = M.contenuto(), v = {}, r = {}; voti.forEach((x, k) => { v[k] = x; }); risposte.forEach((x, k) => { r[k] = x; }); return Object.assign(c, { voti: v, risposte: r }); },
      scriviTutto: (c) => doc.transact(() => { (c.oggetti || []).forEach(oggetti.crea); (c.connettori || []).forEach(connettori.crea); Object.keys(c.voti || {}).forEach((k) => voti.set(k, c.voti[k])); Object.keys(c.risposte || {}).forEach((k) => risposte.set(k, c.risposte[k])); }, 'azione'),
      chiudi: () => { if (um) um.destroy(); }
    };
    return M;
  };
  /* lato automatico: il lato del rettangolo a da cui esce la linea verso il centro di b */
  I.latoAuto = (a, b) => { const dx = (b.x + b.w / 2) - (a.x + a.w / 2), dy = (b.y + b.h / 2) - (a.y + a.h / 2); return Math.abs(dx) * a.h >= Math.abs(dy) * a.w ? (dx >= 0 ? 'r' : 'l') : (dy >= 0 ? 'b' : 't'); };
  /* semplifica un tratto (Ramer-Douglas-Peucker): p = [[x, y], ...], tol in unità della lavagna */
  I.semplificaTratto = (p, tol) => {
    if (p.length < 3) return p;
    const tieni = new Uint8Array(p.length), pila = [[0, p.length - 1]]; tieni[0] = tieni[p.length - 1] = 1;
    while (pila.length) {
      const [a, b] = pila.pop(), ax = p[a][0], ay = p[a][1], dx = p[b][0] - ax, dy = p[b][1] - ay, l2 = dx * dx + dy * dy; let max = 0, k = -1;
      for (let i = a + 1; i < b; i++) { const t = l2 ? Math.max(0, Math.min(1, ((p[i][0] - ax) * dx + (p[i][1] - ay) * dy) / l2)) : 0, ex = p[i][0] - ax - t * dx, ey = p[i][1] - ay - t * dy, d = ex * ex + ey * ey; if (d > max) { max = d; k = i; } }
      if (k >= 0 && max > tol * tol) { tieni[k] = 1; pila.push([a, k], [k, b]); }
    }
    return p.filter((_, i) => tieni[i]);
  };
  /* dimensione automatica del testo (piano 149): si misura in un elemento di prova isolato e fuori dal flusso, così la misura
     non costringe il browser a ricalcolare la pagina; una stima dall'area, poi una o due verifiche; il risultato si ricorda */
  const memDim = new Map(); let probe = null;
  I.dimAuto = (testo, w, h, grassetto) => {
    const chiave = testo + '|' + w + '|' + h + '|' + !!grassetto; if (memDim.has(chiave)) return memDim.get(chiave);
    if (!probe) { probe = document.createElement('div'); probe.className = 'dim-probe'; probe.setAttribute('aria-hidden', 'true'); const s = document.createElement('span'); s.style.cssText = 'display:block;width:100%;white-space:pre-wrap;overflow-wrap:anywhere'; probe.appendChild(s); document.body.appendChild(probe); }
    probe.style.width = Math.max(10, w) + 'px'; probe.style.height = Math.max(10, h) + 'px'; probe.style.fontWeight = grassetto ? 700 : 400; probe.firstChild.textContent = testo;
    const entra = (px) => { probe.style.fontSize = px + 'px'; return probe.scrollHeight <= probe.clientHeight + 1 && probe.scrollWidth <= probe.clientWidth + 1; };
    const stima = Math.floor(Math.sqrt((w * h) / (Math.max(1, testo.length) * 0.62 * 1.35)));
    let px = Math.max(11, Math.min(22, stima));
    if (entra(px)) { while (px < 22 && entra(px + 1)) px++; } else { while (px > 11) { px--; if (entra(px)) break; } }
    if (memDim.size > 3000) memDim.clear(); memDim.set(chiave, px); return px;
  };
})(window.N = window.N || {});
