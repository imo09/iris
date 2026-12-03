/* iris - modello dati della lavagna: ogni oggetto e ogni connettore è una Y.Map di campi, così due persone che
   cambiano campi diversi dello stesso oggetto non si sovrascrivono. Le voci 0.4 (JSON intero) si leggono come
   prima e diventano Y.Map alla prima modifica. Voti e risposte stanno in mappe a parte, una chiave per persona. */
(function (N) {
  'use strict';
  const I = N.I = N.I || {}, Y = window.IrisLib.Y;
  function archivio(doc, nome) {
    const m = doc.getMap(nome), cache = new Map(), asc = new Set();
    const nuova = (o) => { const y = new Y.Map(); Object.keys(o).forEach((k) => { if (o[k] !== undefined) y.set(k, o[k]); }); return y; };
    const leggi = (id) => { if (!cache.has(id)) { const v = m.get(id); if (v === undefined) return undefined; cache.set(id, v instanceof Y.Map ? v.toJSON() : v); } return cache.get(id); };
    m.observeDeep((eventi, tr) => {
      const ids = new Set();
      eventi.forEach((ev) => { if (ev.target === m) ev.keysChanged.forEach((k) => ids.add(k)); else if (ev.path.length) ids.add(ev.path[0]); });
      ids.forEach((id) => cache.delete(id)); asc.forEach((f) => f(ids, tr.origin));
    });
    return {
      mappa: m, leggi, ha: (id) => m.has(id), tutti: () => Array.from(m.keys()).map(leggi),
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
    const oggetti = archivio(doc, 'oggetti'), connettori = archivio(doc, 'connettori'), voti = doc.getMap('voti'), risposte = doc.getMap('risposte'), sessione = doc.getMap('sessione');
    const um = opz && opz.senzaUndo ? null : new Y.UndoManager([oggetti.mappa, connettori.mappa], { trackedOrigins: new Set(['azione', 'locale']), captureTimeout: 3600000 });
    const M = {
      doc, oggetti, connettori, voti, risposte, sessione, um,
      /* un'azione dell'utente = un passo di annulla */
      azione: (fn) => { if (um) um.stopCapturing(); doc.transact(fn, 'azione'); },
      /* gesto continuo (trascinamento, ridimensionamento, frecce): inizioGesto una volta, poi gesto quante volte serve */
      inizioGesto: () => { if (um) um.stopCapturing(); }, gesto: (fn, origine) => doc.transact(fn, origine || 'locale'),
      /* voti: chiave "idOggetto|idUtente"; si uniscono ai vecchi voti 0.4 rimasti nel campo voti dell'oggetto */
      vota: (id, utente, si) => doc.transact(() => { if (si) voti.set(id + '|' + utente, 1); else { voti.delete(id + '|' + utente); const o = oggetti.leggi(id); if (o && (o.voti || []).includes(utente)) oggetti.aggiorna(id, { voti: o.voti.filter((u) => u !== utente) }); } }, 'voto'),
      indiceVoti: () => { const out = {}, metti = (id, u) => { (out[id] = out[id] || new Set()).add(u); }; voti.forEach((v, k) => { const i = k.lastIndexOf('|'); metti(k.slice(0, i), k.slice(i + 1)); }); oggetti.mappa.forEach((v, id) => { ((oggetti.leggi(id) || {}).voti || []).forEach((u) => metti(id, u)); }); Object.keys(out).forEach((k) => { out[k] = Array.from(out[k]); }); return out; },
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
