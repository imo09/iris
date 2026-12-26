/* iris - navigazione e presentazione: barra dello zoom, cornici, presentazione, cerca, scorciatoie (piano 271-278) */
(function (N) {
  'use strict';
  const I = N.I, L = window.IrisLib, React = L.React, XY = L.XY, html = I.html, U = N.U, UI = N.UI;
  const { useState, useEffect, useRef, useMemo } = React;
  const Ico = I.Ico;

  I.BarraZoom = function BarraZoom({ a, pannCornici }) {
    const vp = XY.useViewport(), pct = Math.round(vp.zoom * 100) + '%';
    return html`<${XY.Panel} position="bottom-right"><div className="barra-zoom nodrag">
      <button className=${'bo' + (pannCornici ? ' on' : '')} title="Cornici" aria-label="Cornici" onClick=${a.cornici}><${Ico} n="frames" /></button>
      <button className="bo" title="Riduci" aria-label="Riduci lo zoom" onClick=${() => a.zoom(0.8)}><${Ico} n="zoomout" /></button>
      <button className="bo pct" title="Zoom" aria-label="Livello di zoom" data-pop="" onClick=${(e) => UI.menu(e.currentTarget, [{ testo: 'Adatta allo schermo', ico: 'fit', fai: () => a.adatta(false) }, { testo: 'Zoom sulla selezione', ico: 'target', fai: () => a.adatta(true) }, '-', { testo: '50%', fai: () => a.zoom(null, 0.5) }, { testo: '100%', fai: () => a.zoom(null, 1) }, { testo: '200%', fai: () => a.zoom(null, 2) }], { destra: true })}>${pct}</button>
      <button className="bo" title="Ingrandisci" aria-label="Ingrandisci lo zoom" onClick=${() => a.zoom(1.25)}><${Ico} n="zoomin" /></button>
      <button className="bo" title="Adatta allo schermo" aria-label="Adatta allo schermo" onClick=${() => a.adatta(false)}><${Ico} n="fit" /></button>
      <button className="bo" title="Scorciatoie da tastiera" aria-label="Scorciatoie da tastiera" onClick=${a.scorciatoie}>?</button></div><//>`;
  };

  /* cornici nell'ordine di presentazione: il campo "ordine" se c'è su tutte, altrimenti per righe (piano 272) */
  I.ordineCornici = (M) => {
    const f = M.oggetti.tutti().filter((o) => o.tipo === 'cornice');
    if (f.length && f.every((o) => typeof o.ordine === 'number')) return f.sort((a, b) => a.ordine - b.ordine);
    const righe = []; f.sort((a, b) => a.y - b.y || a.x - b.x).forEach((o) => { const r = righe.find((q) => Math.abs(o.y - q.y) <= 80); if (r) r.l.push(o); else righe.push({ y: o.y, l: [o] }); });
    return righe.sort((a, b) => a.y - b.y).reduce((s, r) => s.concat(r.l.sort((a, b) => a.x - b.x)), []);
  };
  I.PannelloCornici = function PannelloCornici({ cornici, ed, vai, sposta, presenta, chiudi }) {
    return html`<aside className="pann"><header><b>Cornici</b><${I.Info} id="presenta" /><span className="sp" /><button className="ib0" onClick=${chiudi} aria-label="Chiudi"><${Ico} n="x" /></button></header>
      <button className="btn sm pri" onClick=${presenta}><${Ico} n="play" />Presenta</button>
      <p className="muted small">Le cornici sono le diapositive, nell'ordine qui sotto. Un clic inquadra la cornice.</p>
      <div className="plista">${cornici.length ? cornici.map((f, i) => html`<div key=${f.id} className="pcorn"><button className="pcorn-b" onClick=${() => vai(f)}><b>${i + 1}</b><span className="pv-c" style=${{ background: f.colore }} /><span className="pv-t">${f.testo || 'Cornice senza titolo'}</span></button>
        ${ed ? html`<button className="ib0" disabled=${i === 0} aria-label="Sposta su" title="Sposta su" onClick=${() => sposta(i, -1)}><span style=${{ display: 'inline-flex', transform: 'rotate(180deg)' }}><${Ico} n="chevd" /></span></button><button className="ib0" disabled=${i === cornici.length - 1} aria-label="Sposta giù" title="Sposta giù" onClick=${() => sposta(i, 1)}><${Ico} n="chevd" /></button>` : null}</div>`) : html`<p className="muted small">${ed ? 'Nessuna cornice. Aggiungine una dalla barra degli strumenti.' : 'Nessuna cornice: per ora non c\'è nulla da presentare.'}</p>`}</div></aside>`;
  };
  I.BarraPresentazione = function BarraPresentazione({ i, n, avanti, indietro, esci }) {
    return html`<div className="bpres" role="navigation" aria-label="Presentazione"><button className="bo" onClick=${indietro} aria-label="Indietro" disabled=${i === 0}>‹</button><b>${i + 1} / ${n}</b><button className="bo" onClick=${avanti} aria-label="Avanti" disabled=${i === n - 1}>›</button><button className="btn sm" onClick=${esci}>Esci</button></div>`;
  };

  /* cerca nella lavagna (piano 277) */
  I.PannelloCerca = function PannelloCerca({ M, vai, chiudi }) {
    const [q, setQ] = useState(''), [k, setK] = useState(0), ref = useRef(null);
    useEffect(() => { if (ref.current) ref.current.focus(); }, []);
    const ris = useMemo(() => {
      const n = I.normalizza(q.trim()); if (!n) return [];
      const o = M.oggetti.tutti().filter((x) => x.tipo !== 'ancora' && I.normalizza(I.testoDi(x)).includes(n)).map((x) => ({ tipo: 'o', id: x.id, nome: I.NOMI_TIPI[x.tipo] || x.tipo, testo: I.testoDi(x) }));
      const c = M.connettori.tutti().filter((e) => e.testo && I.normalizza(e.testo).includes(n)).map((e) => ({ tipo: 'c', id: e.id, nome: 'Linea', testo: e.testo }));
      return o.concat(c);
    }, [q]);
    useEffect(() => setK(0), [q]);
    const vaiA = (i) => { setK(i); if (ris[i]) vai(ris[i]); };
    return html`<aside className="pann"><header><b>Cerca</b><${I.Info} id="cerca" /><span className="sp" /><button className="ib0" onClick=${chiudi} aria-label="Chiudi"><${Ico} n="x" /></button></header>
      <input ref=${ref} type="search" placeholder="Cerca nei testi" value=${q} aria-label="Cerca nella lavagna" onChange=${(e) => setQ(e.target.value)} onKeyDown=${(e) => { if (e.key === 'Enter' && ris.length) { e.preventDefault(); vaiA((k + 1) % ris.length); } if (e.key === 'Escape') chiudi(); e.stopPropagation(); }} />
      <p className="muted small">${q.trim() ? ris.length + (ris.length === 1 ? ' risultato' : ' risultati') : 'Scrivi per cercare. Invio passa al risultato successivo.'}</p>
      <div className="plista">${ris.map((r, i) => html`<button key=${r.id} className=${'pvoto' + (i === k ? ' on' : '')} onClick=${() => vaiA(i)}><span className="chip">${r.nome}</span><span className="pv-t">${r.testo.slice(0, 50)}</span></button>`)}</div></aside>`;
  };

  /* solo le scorciatoie che la persona può usare: tutte a chi modifica; a chi non modifica quelle per guardare, più la copia se può esportare */
  I.mostraScorciatoie = (puo) => UI.modale('<h2>Scorciatoie da tastiera</h2><table class="scort">' + I.SCORCIATOIE.filter((r) => !r[2] || (r[2] === 'ed' ? puo.ed : r[2] === 'sola' ? !puo.ed : !puo.ed && puo.copia)).map((r) => '<tr><th>' + U.esc(r[0]) + '</th><td>' + U.esc(r[1]) + '</td></tr>').join('') + '</table>', { classe: 'media' });
})(window.N = window.N || {});
