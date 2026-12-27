/* iris - selezione: gruppi, blocco, allineamento, ordine, appunti, tastiera, menu contestuale (piano 103-134) */
(function (N) {
  'use strict';
  const I = N.I, U = N.U, UI = N.UI, D = N.D;
  const leggi = (M, id) => M.oggetti.leggi(id);
  const lista = (M, ids) => ids.map((id) => leggi(M, id)).filter(Boolean);
  const mobili = (M, ids) => lista(M, ids).filter((o) => o.tipo !== 'ancora' && !o.bloccato);
  const arr = (n) => Math.round(n);
  I.dentro = (f, o) => o.x >= f.x && o.y >= f.y && o.x + o.w <= f.x + f.w && o.y + o.h <= f.y + f.h;
  I.maxZ = (M) => Math.max(1, ...M.oggetti.tutti().map((o) => o.z || 1));
  I.minZ = (M) => Math.min(0, ...M.oggetti.tutti().map((o) => o.z == null ? 1 : o.z));

  /* ---- gruppi e blocco ---- */
  I.raggruppa = (M, ids) => { const l = mobili(M, ids); if (l.length < 2) return false; const g = U.uid(); M.azione(() => l.forEach((o) => M.oggetti.aggiorna(o.id, { gruppo: g }))); return true; };
  I.separa = (M, ids) => { const gs = new Set(lista(M, ids).map((o) => o.gruppo).filter(Boolean)); if (!gs.size) return false; M.azione(() => M.oggetti.tutti().forEach((o) => { if (gs.has(o.gruppo)) M.oggetti.aggiorna(o.id, { gruppo: undefined }); })); return true; };
  I.blocca = (M, ids, si) => { const l = lista(M, ids).filter((o) => o.tipo !== 'ancora'); if (!l.length) return; M.azione(() => l.forEach((o) => M.oggetti.aggiorna(o.id, { bloccato: si ? true : undefined }))); };
  /* oggetti che si muovono insieme a quelli dati: contenuto delle cornici e membri dei gruppi, esclusi i bloccati */
  I.accompagnatori = (M, ids) => {
    const dati = new Set(ids), tutti = M.oggetti.tutti(), out = new Map();
    const gruppi = new Set(ids.map((id) => (leggi(M, id) || {}).gruppo).filter(Boolean));
    ids.forEach((id) => { const f = leggi(M, id); if (f && f.tipo === 'cornice') tutti.forEach((o) => { if (o.id !== id && I.dentro(f, o)) out.set(o.id, o); }); });
    tutti.forEach((o) => { if (o.gruppo && gruppi.has(o.gruppo)) out.set(o.id, o); });
    return Array.from(out.values()).filter((o) => !dati.has(o.id) && !o.bloccato);
  };

  /* ---- allineamento, distribuzione, griglia ---- */
  I.allinea = (M, ids, modo) => {
    const l = mobili(M, ids); if (l.length < 2) return;
    const x0 = Math.min(...l.map((o) => o.x)), x1 = Math.max(...l.map((o) => o.x + o.w)), y0 = Math.min(...l.map((o) => o.y)), y1 = Math.max(...l.map((o) => o.y + o.h));
    M.azione(() => l.forEach((o) => {
      const p = { sx: { x: x0 }, cx: { x: arr((x0 + x1) / 2 - o.w / 2) }, dx: { x: x1 - o.w }, su: { y: y0 }, cm: { y: arr((y0 + y1) / 2 - o.h / 2) }, giu: { y: y1 - o.h } }[modo];
      M.oggetti.aggiorna(o.id, p);
    }));
  };
  I.distribuisci = (M, ids, asse) => {
    const l = mobili(M, ids); if (l.length < 3) return; const o = asse === 'v' ? ['y', 'h'] : ['x', 'w'];
    l.sort((a, b) => a[o[0]] - b[o[0]]); const min = l[0][o[0]], max = Math.max(...l.map((q) => q[o[0]] + q[o[1]])), somma = l.reduce((s, q) => s + q[o[1]], 0), vuoto = (max - min - somma) / (l.length - 1);
    let pos = min; M.azione(() => l.forEach((q) => { M.oggetti.aggiorna(q.id, { [o[0]]: arr(pos) }); pos += q[o[1]] + vuoto; }));
  };
  I.disponiInGriglia = (M, ids) => {
    const l = mobili(M, ids); if (l.length < 3) return;
    const x0 = Math.min(...l.map((o) => o.x)), y0 = Math.min(...l.map((o) => o.y)), col = Math.ceil(Math.sqrt(l.length)); l.sort((a, b) => a.y - b.y || a.x - b.x);
    const righe = []; l.forEach((o, i) => { (righe[Math.floor(i / col)] = righe[Math.floor(i / col)] || []).push(o); });
    const largCol = []; righe.forEach((r) => r.forEach((o, c) => { largCol[c] = Math.max(largCol[c] || 0, o.w); }));
    let y = y0; M.azione(() => righe.forEach((r) => { let x = x0; r.forEach((o, c) => { M.oggetti.aggiorna(o.id, { x: arr(x), y: arr(y) }); x += largCol[c] + 20; }); y += Math.max(...r.map((o) => o.h)) + 20; }));
  };
  I.ordina = (M, ids, avanti) => { const l = lista(M, ids).filter((o) => o.tipo !== 'cornice' && o.tipo !== 'ancora'); if (!l.length) return; let z = avanti ? I.maxZ(M) : I.minZ(M); M.azione(() => l.forEach((o) => M.oggetti.aggiorna(o.id, { z: avanti ? ++z : --z }))); };

  /* ---- appunti interni (piano 126-128, 161) ---- */
  I.raccogli = (M, ids) => {
    const base = lista(M, ids), set = new Map(base.map((o) => [o.id, o])), tutti = M.oggetti.tutti();
    base.filter((o) => o.tipo === 'cornice').forEach((f) => tutti.forEach((o) => { if (o.id !== f.id && I.dentro(f, o)) set.set(o.id, o); }));
    const oggetti = Array.from(set.values());
    return { oggetti, connettori: M.connettori.tutti().filter((e) => set.has(e.da) && set.has(e.a)) };
  };
  let memAppunti = null;
  I.leggiAppunti = () => { try { const s = localStorage.getItem('iris:appunti'); if (s) return JSON.parse(s); } catch (e) { /* */ } return memAppunti; };
  /* all'uscita gli appunti copiati non restano sul dispositivo: portano con sé tutto il testo degli oggetti */
  I.svuotaAppunti = () => { memAppunti = null; try { localStorage.removeItem('iris:appunti'); } catch (e) { /* */ } };
  I.scriviAppunti = (c, docId) => {
    const a = { v: 1, id: U.uid(), da: docId, oggetti: c.oggetti, connettori: c.connettori }; memAppunti = a;
    try { localStorage.setItem('iris:appunti', JSON.stringify(a)); } catch (e) { UI.toast('Appunti troppo grandi: si possono incollare solo in questa scheda'); }
    return a;
  };
  /* testo e HTML per chi incolla fuori da iris; l'HTML porta il marcatore per riconoscere gli appunti interni */
  I.versioniAppunti = (a) => { const t = a.oggetti.map((o) => I.testoDi(o)).filter(Boolean), esc = U.esc; return { testo: t.join('\n'), html: '<span data-iris-appunti="' + a.id + '"></span>' + t.map((x) => '<p>' + esc(x) + '</p>').join('') }; };
  I.idAppuntiDa = (html) => { const m = /data-iris-appunti="([^"]+)"/.exec(html || ''); return m ? m[1] : null; };
  const mimeDa = (u) => (/^data:([^;,]+)/.exec(u || '') || [])[1] || 'application/octet-stream';
  /* incolla un contenuto con id nuovi; dx, dy = spostamento; se manca, centra su pos o sposta di 24 px */
  I.incollaContenuto = async (api, a, pos) => {
    let ogg = a.oggetti.slice(), saltati = 0;
    if (a.da && a.da !== api.docId) {
      for (let i = 0; i < ogg.length; i++) { const o = ogg[i]; if (!o.file) continue; try { const u = await D.file.url(o.file); if (!u) throw new Error('assente'); const f = await D.file.carica(api.docId, u, o.nome || 'immagine', o.mime || mimeDa(u)); ogg[i] = Object.assign({}, o, { file: f.id }); I.cacheFile[f.id] = u; } catch (e) { ogg[i] = null; saltati++; } }
      ogg = ogg.filter(Boolean); if (saltati) UI.toast(saltati + (saltati === 1 ? ' file non leggibile: oggetto saltato' : ' file non leggibili: oggetti saltati'), 'bad');
    }
    if (!ogg.length) return [];
    const ids = new Set(ogg.map((o) => o.id)), con = a.connettori.filter((e) => ids.has(e.da) && ids.has(e.a));
    const x0 = Math.min(...ogg.map((o) => o.x)), y0 = Math.min(...ogg.map((o) => o.y)), x1 = Math.max(...ogg.map((o) => o.x + o.w)), y1 = Math.max(...ogg.map((o) => o.y + o.h));
    const dx = pos ? arr(pos.x - (x0 + x1) / 2) : 24, dy = pos ? arr(pos.y - (y0 + y1) / 2) : 24;
    const nuovo = I.istanzia({ oggetti: ogg, connettori: con }, dx, dy, U.uid), z = I.maxZ(api.M);
    nuovo.oggetti.forEach((o, i) => { if (o.tipo !== 'cornice') o.z = z + 1 + i; });
    api.M.azione(() => { nuovo.oggetti.forEach((o) => api.M.oggetti.crea(o)); nuovo.connettori.forEach((e) => api.M.connettori.crea(e)); });
    return nuovo.oggetti.map((o) => o.id);
  };

  /* ---- tastiera: un solo gestore (piano 130-132) ---- */
  /* il terzo campo dice a chi serve la riga: "ed" a chi modifica, "legge" a chi non modifica ma può copiare (il Lettore); senza, a tutti */
  I.SCORCIATOIE = [
    ['V / H', 'Strumento Seleziona / Mano', 'ed'], ['N, T, S, L, P, E, F', 'Post-it, testo, forma (ultima usata), linee, penna, gomma, cornice (attorno alla selezione, se ci sono più oggetti)', 'ed'],
    ['Ctrl+Z / Ctrl+Maiusc+Z o Ctrl+Y', 'Annulla / ripeti', 'ed'], ['Ctrl+C, Ctrl+X, Ctrl+V, Ctrl+D', 'Copia, taglia, incolla, duplica', 'ed'], ['Ctrl+C', 'Copia', 'legge'], ['Ctrl+A', 'Seleziona tutto'],
    ['Canc o Backspace', 'Elimina (non gli oggetti bloccati)', 'ed'], ['Esc', 'Deseleziona, chiude il gruppo aperto, torna a Seleziona', 'ed'], ['Esc', 'Deseleziona', 'sola'], ['Frecce / Maiusc+frecce', 'Sposta di 1 px / 10 px', 'ed'],
    ['Invio o F2', 'Modifica il testo', 'ed'], ['Tab, mentre scrivi in un post-it', 'Post-it successivo', 'ed'], ['Ctrl+Invio', 'Fine della scrittura', 'ed'],
    ['Ctrl+G / Ctrl+Maiusc+G', 'Raggruppa / separa', 'ed'], ['Ctrl+Maiusc+L', 'Blocca o sblocca', 'ed'], ['PagSu / PagGiù', 'Primo piano / sfondo', 'ed'],
    ['Maiusc+1 / Maiusc+2', 'Adatta allo schermo / zoom sulla selezione'], ['Ctrl++ / Ctrl+- / Ctrl+0', 'Zoom avanti / indietro / 100%'], ['Spazio premuto + trascina', 'Sposta la vista', 'ed'], ['Trascina', 'Sposta la vista', 'sola'], ['Ctrl+F', 'Cerca nella lavagna'], ['?', 'Questa finestra']
  ];
  I.fuocoInCampo = () => { const a = document.activeElement || {}; return /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName || '') || a.isContentEditable; };
  I.tastiera = (api) => (e) => {
    if (I.fuocoInCampo() || document.querySelector('.mfondo')) return;
    const m = e.ctrlKey || e.metaKey, k = (e.key || '').toLowerCase(), ed = api.ed;
    if (m && k === 'z') { if (!ed) return; e.preventDefault(); if (e.shiftKey) api.ripeti(); else api.annulla(); return; }
    if (m && k === 'y') { if (!ed) return; e.preventDefault(); api.ripeti(); return; }
    if (m && k === 'a') { e.preventDefault(); api.selezionaTutto(); return; }
    if (m && k === 'd') { e.preventDefault(); if (ed) api.duplica(); return; }
    if (m && k === 'g') { e.preventDefault(); if (ed) { if (e.shiftKey) api.separa(); else api.raggruppa(); } return; }
    if (m && e.shiftKey && k === 'l') { e.preventDefault(); if (ed) api.bloccaSblocca(); return; }
    if (m && k === 'f') { e.preventDefault(); api.cerca(); return; }
    if (m && (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd')) { e.preventDefault(); api.zoom(1.25); return; }
    if (m && (e.key === '-' || e.code === 'NumpadSubtract')) { e.preventDefault(); api.zoom(0.8); return; }
    if (m && e.key === '0') { e.preventDefault(); api.zoom(null, 1); return; }
    if (m || e.altKey) return;
    if (e.shiftKey && e.code === 'Digit1') { e.preventDefault(); api.adatta(false); return; }
    if (e.shiftKey && e.code === 'Digit2') { e.preventDefault(); api.adatta(true); return; }
    if (e.key === '?') { e.preventDefault(); api.scorciatoie(); return; }
    if (e.key === 'Escape') { api.esc(); return; }
    if (e.key === 'Enter' || e.key === 'F2') { if (ed && api.modificaTesto()) e.preventDefault(); return; }
    if (e.key === 'PageUp') { if (ed) { e.preventDefault(); api.ordine(true); } return; }
    if (e.key === 'PageDown') { if (ed) { e.preventDefault(); api.ordine(false); } return; }
    if (e.key.indexOf('Arrow') === 0) { if (ed && api.haSelezione()) { e.preventDefault(); const p = e.shiftKey ? 10 : 1; api.muovi({ ArrowLeft: [-p, 0], ArrowRight: [p, 0], ArrowUp: [0, -p], ArrowDown: [0, p] }[e.key]); } api.fermaSegui(); return; }
    if (e.shiftKey) return;
    const f = { v: () => api.strumento('seleziona'), h: () => api.strumento('mano'), n: () => ed && api.aggiungi('postit'), t: () => ed && api.aggiungi('testo'), s: () => ed && api.aggiungi('forma'), l: () => ed && api.linea(), p: () => ed && api.strumento('penna'), e: () => ed && api.strumento('gomma'), f: () => ed && api.aggiungi('cornice') }[k];
    if (f) { e.preventDefault(); f(); }
  };

  /* ---- menu contestuale (piano 133-134) ---- */
  I.ancoraTemp = (x, y) => { const a = document.createElement('div'); a.style.cssText = 'position:fixed;width:1px;height:1px;left:' + x + 'px;top:' + y + 'px'; document.body.appendChild(a); setTimeout(() => a.remove(), 50); return a; };
  I.vociMenu = (api, sulOggetto) => {
    if (!sulOggetto) return [api.haAppunti() && api.ed ? { testo: 'Incolla', ico: 'copy', fai: api.incolla } : null, { testo: 'Seleziona tutto', ico: 'check', fai: api.selezionaTutto }, { testo: 'Adatta allo schermo', ico: 'fit', fai: () => api.adatta(false) }].filter(Boolean);
    /* chi legge con un link non copia (vale come esportare) e non commenta: gli resta "Seleziona simili" */
    const v = api.puoCopiare ? [{ testo: 'Copia', ico: 'copy', fai: api.copia }] : [];
    const simili = { testo: 'Seleziona simili', ico: 'check', fai: api.simili };
    if (!api.ed) return v.concat([simili], api.puoCommentare ? [{ testo: 'Commenta', ico: 'chat', fai: api.commenta }] : [], api.vociZeno ? api.vociZeno() : []);
    v.push({ testo: 'Taglia', ico: 'trash', fai: api.taglia }, { testo: 'Incolla', ico: 'copy', fai: api.incolla, disab: !api.haAppunti() }, { testo: 'Duplica', ico: 'copy', fai: api.duplica }, '-', simili,
      api.inGruppo() ? { testo: 'Separa', ico: 'ungroup', fai: api.separa } : { testo: 'Raggruppa', ico: 'group', fai: api.raggruppa, disab: api.nSel() < 2 },
      { testo: api.tuttiBloccati() ? 'Sblocca' : 'Blocca', ico: api.tuttiBloccati() ? 'unlock' : 'lock', fai: api.bloccaSblocca },
      { testo: 'Primo piano', ico: 'front', fai: () => api.ordine(true) }, { testo: 'Sfondo', ico: 'dietro', fai: () => api.ordine(false) }, ...(api.vociZeno ? api.vociZeno() : []), '-',
      { testo: 'Commenta', ico: 'chat', fai: api.commenta }, '-', { testo: 'Elimina', ico: 'trash', pericolo: true, fai: api.elimina });
    return v;
  };
})(window.N = window.N || {});
