/* iris - connettori e linee: tipo, estremità, stile, spessore, colore, testo, barra del connettore (piano 80-98) */
(function (N) {
  'use strict';
  const I = N.I, L = window.IrisLib, React = L.React, html = I.html, XY = L.XY, U = N.U;
  const { useState, useEffect, useRef, useContext } = React;
  const { BaseEdge, EdgeLabelRenderer, EdgeToolbar, getStraightPath, getBezierPath, getSmoothStepPath } = XY;
  const Ico = I.Ico;
  I.STILE_BASE = { tipo: 'ortogonale', inizio: 'nessuna', fine: 'triangolo', stile: 'continua', spessore: 2, colore: '#7D8C95' };
  I.stileConnettore = (e) => Object.assign({}, I.STILE_BASE, e);
  /* estremità disegnate in un riquadro 10x10 con la punta verso destra; orient auto-start-reverse le gira all'inizio */
  const EST = I.ESTREMITA = {
    freccia: { d: 'M1.5 1.5L9 5L1.5 8.5', pieno: false, ref: 9 },
    triangolo: { d: 'M0 0L10 5L0 10Z', pieno: true, ref: 9 },
    cerchio: { c: true, pieno: true, ref: 8.6 },
    cerchioVuoto: { c: true, pieno: false, ref: 8.6 },
    rombo: { d: 'M0 5L5 0L10 5L5 10Z', pieno: true, ref: 9.5 },
    barra: { d: 'M8 0.5L8 9.5', pieno: false, ref: 8 }
  };
  I.NOMI_EST = { nessuna: 'Nessuna', freccia: 'Freccia', triangolo: 'Triangolo', cerchio: 'Cerchio', cerchioVuoto: 'Cerchio vuoto', rombo: 'Rombo', barra: 'Barra' };
  function Marcatore({ id, forma, colore, spessore }) {
    const f = EST[forma]; if (!f) return null;
    const lato = 8 + spessore * 3;
    return html`<marker id=${id} viewBox="-1 -1 12 12" refX=${f.ref} refY="5" markerWidth=${lato} markerHeight=${lato} markerUnits="userSpaceOnUse" orient="auto-start-reverse">
      ${f.c ? html`<circle cx="5" cy="5" r="3.6" style=${{ fill: f.pieno ? colore : 'var(--sup)', stroke: colore, strokeWidth: 1.4 }} />`
        : html`<path d=${f.d} style=${{ fill: f.pieno ? colore : 'none', stroke: colore, strokeWidth: f.pieno ? 0.8 : 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }} />`}</marker>`;
  }
  I.percorso = (s, p) => {
    const a = { sourceX: p.sourceX, sourceY: p.sourceY, targetX: p.targetX, targetY: p.targetY, sourcePosition: p.sourcePosition, targetPosition: p.targetPosition };
    if (s.tipo === 'dritta') return getStraightPath(a);
    if (s.tipo === 'curva') return getBezierPath(Object.assign({ curvature: 0.3 }, a));
    return getSmoothStepPath(Object.assign({ borderRadius: 10, offset: 24 }, a));
  };

  /* piccoli disegni per le tendine */
  const svg = (corpo, w, h) => html`<span className="ic mini-svg" dangerouslySetInnerHTML=${{ __html: '<svg viewBox="0 0 ' + (w || 28) + ' ' + (h || 14) + '" width="' + (w || 28) + '" height="' + (h || 14) + '" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' + corpo + '</svg>' }} />`;
  const miniEst = (forma, inizio) => {
    const f = EST[forma], base = '<path d="M5 7H23"/>'; if (!f) return svg(base);
    const sh = f.c ? '<circle cx="5" cy="5" r="3.6" fill="' + (f.pieno ? 'currentColor' : 'none') + '"/>' : '<path d="' + f.d + '" fill="' + (f.pieno ? 'currentColor' : 'none') + '"/>';
    return svg(base + '<g transform="' + (inizio ? 'translate(11 2) scale(-1 1)' : 'translate(14 2)') + '">' + sh + '</g>');
  };
  const miniTipo = (t) => svg(t === 'dritta' ? '<path d="M3 11L25 3"/>' : t === 'curva' ? '<path d="M3 11C12 11 16 3 25 3"/>' : '<path d="M3 11H12V3H25"/>');
  const miniStile = (s) => svg('<path d="M3 7H25"' + (s === 'tratteggiata' ? ' stroke-dasharray="5 3"' : s === 'puntinata' ? ' stroke-dasharray="0.1 4" stroke-width="2.2"' : '') + '/>');
  const miniSpessore = (k) => svg('<path d="M3 7H25" stroke-width="' + k + '"/>');
  I.miniEst = miniEst;

  I.BarraConnettore = function BarraConnettore({ id, s, modifica }) {
    const c = useContext(I.Ctx);
    const imposta = (patch) => { c.aggiornaArco(id, patch); const nuovo = Object.assign({}, s, patch); delete nuovo.testo; I.salvaPref('stileConnettore', ['tipo', 'inizio', 'fine', 'stile', 'spessore', 'colore'].reduce((o, k) => { o[k] = nuovo[k]; return o; }, {})); };
    const voce = (attivo, onClick, contenuto, titolo) => html`<button key=${titolo} className=${'tvoce' + (attivo ? ' on' : '')} data-chiudi="" title=${titolo} onClick=${onClick}>${contenuto}<span>${titolo}</span></button>`;
    return html`<div className="barra-ogg barra-con nodrag nopan">
      <${I.Tendina} titolo="Tipo di linea" testo=${miniTipo(s.tipo)}>${['dritta', 'curva', 'ortogonale'].map((t) => voce(s.tipo === t, () => imposta({ tipo: t }), miniTipo(t), { dritta: 'Dritta', curva: 'Curva', ortogonale: 'Ortogonale' }[t]))}<//>
      <${I.Tendina} titolo="Estremità di inizio" testo=${miniEst(s.inizio, true)}>${Object.keys(I.NOMI_EST).map((k) => voce(s.inizio === k, () => imposta({ inizio: k }), miniEst(k, true), I.NOMI_EST[k]))}<//>
      <button className="bo" title="Inverti direzione" aria-label="Inverti direzione" onClick=${() => imposta({ inizio: s.fine, fine: s.inizio })}><${Ico} n="flip" /></button>
      <${I.Tendina} titolo="Estremità di fine" testo=${miniEst(s.fine, false)}>${Object.keys(I.NOMI_EST).map((k) => voce(s.fine === k, () => imposta({ fine: k }), miniEst(k, false), I.NOMI_EST[k]))}<//>
      <${I.Tendina} titolo="Tratto: stile e spessore" testo=${miniStile(s.stile)}>
        <p className="tet">Stile</p>${['continua', 'tratteggiata', 'puntinata'].map((t) => voce(s.stile === t, () => imposta({ stile: t }), miniStile(t), { continua: 'Continua', tratteggiata: 'Tratteggiata', puntinata: 'Puntinata' }[t]))}
        <p className="tet">Spessore</p>${[1, 2, 3, 5].map((k) => voce(s.spessore === k, () => imposta({ spessore: k }), miniSpessore(k), k + ' px'))}<//>
      <${I.Tendina} titolo="Colore della linea" testo=${html`<span className="cs mini-cs" style=${{ background: I.vivo(s.colore) }} />`}><div className="colori-griglia">${Object.keys(I.TRATTI).map((k) => I.pastiglia(I.TRATTI[k], s.colore === I.TRATTI[k], () => imposta({ colore: I.TRATTI[k] }), k))}</div><//>
      <button className="bo" title="Testo" aria-label="Testo" onClick=${modifica}><${Ico} n="edit" /></button>
      <button className="bo rosso" title="Elimina" aria-label="Elimina" onClick=${() => c.eliminaArco(id)}><${Ico} n="trash" /></button>
    </div>`;
  };

  /* testo del connettore: Invio salva, Maiusc+Invio va a capo, Esc annulla, perdita del fuoco salva */
  I.TestoArco = function TestoArco({ id, testo, fine }) {
    const c = useContext(I.Ctx), r = useRef(null);
    useEffect(() => { if (r.current) { r.current.focus(); r.current.select(); } }, []);
    const salva = (v) => { if (v.trim() !== (testo || '')) c.aggiornaArco(id, { testo: v.trim() }); };
    return html`<textarea ref=${r} className="tmod nodrag nowheel" rows="1" defaultValue=${testo || ''} aria-label="Testo del connettore"
      onBlur=${(e) => { salva(e.target.value); fine(); }}
      onKeyDown=${(e) => { if (e.key === 'Escape') { e.target.value = testo || ''; e.target.blur(); } else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.target.blur(); } e.stopPropagation(); }} />`;
  };

  I.Connettore = function Connettore(p) {
    const c = useContext(I.Ctx), v = useContext(I.CtxVivo), s = I.stileConnettore(p.data);
    const [path, lx, ly] = I.percorso(s, p), k = s.spessore, col = I.vivo(s.colore);
    const mi = 'mk-' + p.id + '-i', mf = 'mk-' + p.id + '-f';
    const [mod, setMod] = useState(false), apri = mod || v.modArco === p.id;
    useEffect(() => { if (v.modArco === p.id) { setMod(true); c.chiudiModArco(); } }, [v.modArco]);
    const anc = c.ed ? c.ancoreDi(p.data) : [];
    return html`<g className=${'conn' + (p.selected ? ' sel' : '')}>
      <defs><${Marcatore} id=${mi} forma=${s.inizio} colore=${col} spessore=${k} /><${Marcatore} id=${mf} forma=${s.fine} colore=${col} spessore=${k} /></defs>
      ${p.selected ? html`<path d=${path} className="alone" style=${{ strokeWidth: k + 8 }} />` : null}
      <${BaseEdge} id=${p.id} path=${path} interactionWidth=${18}
        markerStart=${EST[s.inizio] ? 'url(#' + mi + ')' : undefined} markerEnd=${EST[s.fine] ? 'url(#' + mf + ')' : undefined}
        style=${{ stroke: col, strokeWidth: k, strokeDasharray: I.dashDi(s.stile, k), strokeLinecap: s.stile === 'puntinata' ? 'round' : 'butt', fill: 'none' }} />
      ${anc.length ? html`<path d=${path} className="corpo-lin" fill="none" stroke="transparent" strokeWidth="18" style=${{ pointerEvents: 'stroke', cursor: 'move' }} onPointerDown=${(e) => c.trascinaAncore(anc, e)} />` : null}
      ${s.testo || apri ? html`<${EdgeLabelRenderer}><div className="etich nodrag nopan" style=${{ transform: 'translate(-50%,-50%) translate(' + lx + 'px,' + ly + 'px)' }}
          onDoubleClick=${(e) => { if (c.ed) { e.stopPropagation(); setMod(true); } }}>
        ${apri ? html`<${I.TestoArco} id=${p.id} testo=${s.testo} fine=${() => setMod(false)} />` : s.testo}</div><//>` : null}
      ${p.selected && c.ed && v.unArcoSel ? html`<${EdgeToolbar} edgeId=${p.id} x=${lx} y=${ly - 22} alignY="bottom"><${I.BarraConnettore} id=${p.id} s=${s} modifica=${() => setMod(true)} /><//>` : null}
    </g>`;
  };
  I.TIPI_ARCHI = { connettore: I.Connettore };
  /* l'ultimo stile usato: le nuove linee nascono uguali */
  I.ultimoStile = () => Object.assign({}, I.STILE_BASE, I.pref('stileConnettore', {}));
  I.tipoLineaAnteprima = () => { const t = I.ultimoStile().tipo; return t === 'dritta' ? XY.ConnectionLineType.Straight : t === 'curva' ? XY.ConnectionLineType.Bezier : XY.ConnectionLineType.SmoothStep; };
})(window.N = window.N || {});
