/* iris - gli oggetti della lavagna: post-it, testo, forme, immagini, cornici, allegati, link, disegni, emoji, scale di opinione, ancore */
(function (N) {
  'use strict';
  const I = N.I, L = window.IrisLib, React = L.React, XY = L.XY, html = I.html, U = N.U, UI = N.UI, D = N.D;
  const { useState, useEffect, useLayoutEffect, useRef, useContext, memo } = React;
  const { Handle, Position, NodeResizer } = XY;
  const POS = { t: Position.Top, r: Position.Right, b: Position.Bottom, l: Position.Left };
  const Ico = I.Ico;

  /* ---------- forme: tracciati in pixel reali (piano 139-141) ---------- */
  I.FORME = [['rett', 'Rettangolo'], ['arrotondato', 'Rettangolo arrotondato'], ['ellisse', 'Ellisse'], ['rombo', 'Rombo'], ['triangolo', 'Triangolo'], ['esagono', 'Esagono'], ['parallelogramma', 'Parallelogramma (dati)'], ['cilindro', 'Cilindro (database)'], ['documento', 'Documento'], ['stella', 'Stella'], ['freccia', 'Freccia'], ['fumetto', 'Fumetto']];
  I.tracciatoForma = (f, w, h) => {
    const r = (ww, hh, rr) => 'M' + rr + ' 0H' + (ww - rr) + 'A' + rr + ' ' + rr + ' 0 0 1 ' + ww + ' ' + rr + 'V' + (hh - rr) + 'A' + rr + ' ' + rr + ' 0 0 1 ' + (ww - rr) + ' ' + hh + 'H' + rr + 'A' + rr + ' ' + rr + ' 0 0 1 0 ' + (hh - rr) + 'V' + rr + 'A' + rr + ' ' + rr + ' 0 0 1 ' + rr + ' 0Z';
    switch (f) {
      case 'arrotondato': return r(w, h, Math.min(w, h) * 0.22);
      case 'ellisse': return `M0 ${h / 2}A${w / 2} ${h / 2} 0 1 1 ${w} ${h / 2}A${w / 2} ${h / 2} 0 1 1 0 ${h / 2}Z`;
      case 'rombo': return `M${w / 2} 0L${w} ${h / 2}L${w / 2} ${h}L0 ${h / 2}Z`;
      case 'triangolo': return `M${w / 2} 0L${w} ${h}L0 ${h}Z`;
      case 'esagono': { const k = Math.min(w * 0.25, h * 0.5); return `M${k} 0H${w - k}L${w} ${h / 2}L${w - k} ${h}H${k}L0 ${h / 2}Z`; }
      case 'parallelogramma': { const k = Math.min(w * 0.2, h * 0.6); return `M${k} 0H${w}L${w - k} ${h}H0Z`; }
      case 'cilindro': { const e = Math.min(h * 0.14, 20); return `M0 ${e}A${w / 2} ${e} 0 0 1 ${w} ${e}V${h - e}A${w / 2} ${e} 0 0 1 0 ${h - e}Z M0 ${e}A${w / 2} ${e} 0 0 0 ${w} ${e}`; }
      case 'documento': return `M0 0H${w}V${h * 0.86}Q${w * 0.75} ${h * 0.7} ${w / 2} ${h * 0.86}T0 ${h * 0.86}Z`;
      case 'stella': { const cx = w / 2, cy = h / 2, p = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? 0.45 : 1; p.push((cx + Math.cos(a) * cx * q).toFixed(1) + ' ' + (cy + Math.sin(a) * cy * q).toFixed(1)); } return 'M' + p.join('L') + 'Z'; }
      case 'freccia': { const k = Math.min(w * 0.35, h * 0.6); return `M0 ${h * 0.28}H${w - k}V0L${w} ${h / 2}L${w - k} ${h}V${h * 0.72}H0Z`; }
      case 'fumetto': { const b = h * 0.8, q = Math.min(12, w * 0.1, b * 0.2); return `M${q} 0H${w - q}A${q} ${q} 0 0 1 ${w} ${q}V${b - q}A${q} ${q} 0 0 1 ${w - q} ${b}H${w * 0.4}L${w * 0.18} ${h}L${w * 0.24} ${b}H${q}A${q} ${q} 0 0 1 0 ${b - q}V${q}A${q} ${q} 0 0 1 ${q} 0Z`; }
      default: return r(w, h, Math.min(4, w / 4, h / 4));
    }
  };
  I.iconaForma = (f, w, h) => '<svg viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="' + I.tracciatoForma(f, w - 3, h - 3) + '" transform="translate(1.5 1.5)"/></svg>';
  /* disegno a mano: lisciatura dei punti "x,y x,y ..." (piano 165) */
  I.lisciaTratto = (s) => {
    const p = String(s).split(' ').map((q) => q.split(',').map(Number));
    if (p.length < 3) return 'M' + p.map((q) => q.join(' ')).join('L');
    let d = 'M' + p[0][0] + ' ' + p[0][1];
    for (let i = 1; i < p.length - 1; i++) { const mx = (p[i][0] + p[i + 1][0]) / 2, my = (p[i][1] + p[i + 1][1]) / 2; d += 'Q' + p[i][0] + ' ' + p[i][1] + ' ' + mx.toFixed(1) + ' ' + my.toFixed(1); }
    const u = p[p.length - 1]; return d + 'L' + u[0] + ' ' + u[1];
  };
  const dashDi = (stile, k) => stile === 'tratteggiata' ? (k * 4) + ' ' + (k * 3) : stile === 'puntinata' ? '0.1 ' + (k * 2.6) : undefined;
  I.dashDi = dashDi;

  /* stile del testo: dimensione, grassetto, allineamento, colore (piano 147) */
  I.stileTesto = (d) => {
    const t = d.tipo, grass = d.grassetto != null ? d.grassetto : t === 'testo', al = d.allinea || (t === 'forma' || t === 'scala' ? 'centro' : 'sinistra');
    const s = { fontWeight: grass ? 700 : (t === 'forma' ? 500 : 400), textAlign: { sinistra: 'left', centro: 'center', destra: 'right' }[al] };
    if (typeof d.dim === 'number') s.fontSize = d.dim + 'px'; else if (t === 'forma') s.fontSize = '14px'; else if (t === 'testo') s.fontSize = '20px';
    if (d.coloreTesto) s.color = t === 'forma' && d.colore !== 'trasparente' ? d.coloreTesto : I.vivo(d.coloreTesto); /* sul riempimento chiaro di una forma il colore resta com'è */
    return s;
  };
  I.linkIn = (testo) => { const m = /\bhttps?:\/\/[^\s<>"']+/i.exec(testo || ''); return m ? m[0].replace(/[.,;:!?)]+$/, '') : null; };

  /* ---------- parti comuni ---------- */
  const Maniglie = () => html`${['t', 'r', 'b', 'l'].map((p) => html`<${Handle} key=${p} id=${p} type="source" position=${POS[p]} className="mh" />`)}`;
  I.Maniglie = Maniglie;
  function TestoMod({ id, data, campo, classe, segnaposto, stile, w, h }) {
    const c = useContext(I.Ctx), v = useContext(I.CtxVivo), k = campo || 'testo', testo = data[k] || '';
    const [ed, setEd] = useState(false), r = useRef(null), box = useRef(null), px = useRef(null), prima = useRef(''), puo = c.ed && !data.bloccato && !v.voto;
    /* il testo di un oggetto collegato a zeno si scrive là: se adesso non si può, `fermo` lo dice e la scrittura non si apre */
    const apri = () => { if (k === 'testo' && c.fermo && c.fermo(id)) return; prima.current = testo; setEd(true); };
    useEffect(() => { if (v.modTesto === id && c.ed && !data.bloccato && k === (data.tipo === 'link' ? 'titolo' : 'testo')) { apri(); c.chiudiModTesto(id); } }, [v.modTesto]);
    useEffect(() => { if (ed && r.current) { r.current.focus(); r.current.select(); } }, [ed]);
    const auto = data.tipo === 'postit' && k === 'testo' && (data.dim === 'auto' || data.dim == null);
    useLayoutEffect(() => {
      if (!auto || !box.current || !testo) { px.current = null; return; }
      px.current = I.dimAuto(testo, w - 24, h - 24, data.grassetto); box.current.style.fontSize = px.current + 'px';
    }, [auto, testo, w, h, data.grassetto, data.dim]);
    const st = Object.assign({}, I.stileTesto(data), stile || {}); if (auto && px.current) st.fontSize = px.current + 'px';
    /* il confronto è con il testo di quando si è cominciato: ciò che è arrivato da altri nel frattempo non va riscritto con la versione vecchia */
    const salva = (val) => { if (val !== prima.current) c.aggiorna(id, { [k]: val }); };
    if (ed) return html`<textarea ref=${r} className=${'tmod nodrag nowheel ' + (classe || '')} style=${st} defaultValue=${prima.current} aria-label="Testo"
      onBlur=${(e) => { setEd(false); salva(e.target.value); }}
      onKeyDown=${(e) => {
        if (e.key === 'Escape') { e.target.value = prima.current; e.target.blur(); }
        else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) e.target.blur();
        else if (e.key === 'Tab' && data.tipo === 'postit' && !e.shiftKey) { e.preventDefault(); const val = e.target.value; setEd(false); salva(val); c.prossimoPostit(id); }
        e.stopPropagation();
      }} />`;
    return html`<div ref=${box} className=${'ttx ' + (classe || '') + (testo ? '' : ' vuoto')} style=${st} onDoubleClick=${(e) => { if (puo) { e.stopPropagation(); apri(); } }}><span className="in">${testo || (c.ed ? segnaposto || '' : '')}</span></div>`;
  }
  I.TestoMod = TestoMod;
  function Segni({ id }) {
    const c = useContext(I.Ctx), v = useContext(I.CtxVivo), n = v.nCommenti[id] || 0;
    let vt = (v.voti[id] || []); if (v.anonima && v.voto) vt = vt.filter((u) => u === c.io);
    const mio = vt.includes(c.io), nv = vt.length;
    if (!n && !nv) return null;
    return html`<div className="segni">${nv ? html`<span className=${'voti' + (mio ? ' mio' : '')} title=${nv + (nv === 1 ? ' voto' : ' voti')}>${Array.from({ length: Math.min(nv, 6) }).map((_, i) => html`<i key=${i} />`)}${nv > 6 ? html`<b>+${nv - 6}</b>` : null}</span>` : null}${n ? html`<span className="ncom" title="Commenti da risolvere" onClick=${(e) => { if (e.currentTarget.getBoundingClientRect().height < 10) return; e.stopPropagation(); c.apriCommenti(id); }}><${Ico} n="chat" />${n}</span>` : null}</div>`;
  }
  function Lucchetto({ id, data, selected }) {
    const c = useContext(I.Ctx); if (!data.bloccato) return null;
    return html`<button className=${'lucchetto nodrag' + (selected ? ' vis' : '')} title=${c.ed ? 'Sblocca' : 'Bloccato'} aria-label=${c.ed ? 'Sblocca' : 'Bloccato'} onClick=${(e) => { e.stopPropagation(); if (c.ed) c.aggiorna(id, { bloccato: undefined }); }}><${Ico} n="lock" /></button>`;
  }
  const Ridim = ({ sel, data, min, aspetto }) => {
    const c = useContext(I.Ctx), v = useContext(I.CtxVivo);
    return c.ed && !data.bloccato ? html`<${NodeResizer} isVisible=${sel && !v.voto} minWidth=${(min || [60, 40])[0]} minHeight=${(min || [60, 40])[1]} keepAspectRatio=${!!aspetto} lineClassName="rl" handleClassName="rh" onResizeStart=${() => c.inizioGesto()} />` : null;
  };
  const Guscio = ({ id, data, selected, classe, stile, min, aspetto, children, senzaSegni }) => html`<div className=${'ogg ' + classe + (data.bloccato ? ' bloccato' : '')} style=${stile}><${Ridim} sel=${selected} data=${data} min=${min} aspetto=${aspetto} /><${Maniglie} />${children}${data.zeno && I.SegnoZeno ? html`<${I.SegnoZeno} data=${data} />` : null}${senzaSegni ? null : html`<${Segni} id=${id} />`}<${Lucchetto} id=${id} data=${data} selected=${selected} /></div>`;
  I.Guscio = Guscio;
  const dim = (p) => [p.width || p.data.w, p.height || p.data.h];

  /* ---------- tipi ---------- */
  const PostIt = memo((p) => { const [w, h] = dim(p), c = useContext(I.Ctx), v = useContext(I.CtxVivo), d = p.data, aut = v.mostraAutori && d.autore ? html`<small className="autore">${String(N.Shell.nome(d.autore) || '').split(' ')[0]}</small>` : null;
    return html`<${Guscio} ...${p} classe=${'postit' + (v.voto ? ' votabile' : '') + (d.zeno ? ' cz' + (I.altoZeno(d.zeno) > 22 ? ' due' : '') : '')} stile=${{ background: d.colore }} min=${[90, 70]}><${TestoMod} id=${p.id} data=${d} w=${w} h=${h - I.altoZeno(d.zeno)} segnaposto="Doppio clic per scrivere" />${aut}<//>`; });
  const Testo = memo((p) => { const [w, h] = dim(p); return html`<${Guscio} ...${p} classe="testo" min=${[60, 30]}><${TestoMod} id=${p.id} data=${p.data} w=${w} h=${h} segnaposto="Testo" /><//>`; });
  const Forma = memo((p) => {
    const [w, h] = dim(p), d = p.data, f = d.forma || 'rett', bs = d.bordoSpessore != null ? d.bordoSpessore : 1.5, bc = d.bordoColore || '#7D8C95';
    return html`<${Guscio} ...${p} classe=${'forma f-' + f} min=${[60, 40]} stile=${d.colore === 'trasparente' && !d.coloreTesto ? { color: 'var(--fg)' } : undefined}>
      <svg className="fsvg" viewBox=${'0 0 ' + w + ' ' + h} width=${w} height=${h}><path d=${I.tracciatoForma(f, w, h)} fill=${d.colore === 'trasparente' ? 'none' : (d.colore || '#fff')} style=${{ stroke: bs ? I.vivo(bc) : 'none' }} strokeWidth=${bs} strokeDasharray=${dashDi(d.bordoStile, bs)} strokeLinecap=${d.bordoStile === 'puntinata' ? 'round' : 'butt'} strokeLinejoin="round" /></svg>
      <${TestoMod} id=${p.id} data=${d} w=${w} h=${h} classe="centro" /><//>`;
  });
  const Immagine = memo((p) => { const u = I.useFile(p.data.file); return html`<${Guscio} ...${p} classe="immagine" min=${[40, 40]}>${u ? html`<img src=${u} alt="" draggable=${false} />` : html`<div className="caric">Immagine non disponibile</div>`}<//>`; });
  const Cornice = memo((p) => { const [w, h] = dim(p); return html`<div className=${'ogg cornice' + (p.data.bloccato ? ' bloccato' : '')} style=${{ '--t': p.data.colore || I.TINTE.grigio }}><${Ridim} sel=${p.selected} data=${p.data} min=${[160, 120]} /><div className="ctit"><${TestoMod} id=${p.id} data=${p.data} w=${w} h=${h} segnaposto="Cornice" stile=${{ fontWeight: 600, fontSize: '15px', textAlign: 'left' }} /></div><${Segni} id=${p.id} /><${Lucchetto} id=${p.id} data=${p.data} selected=${p.selected} /></div>`; });

  /* allegati: sigla e colore del tipo (piano 154) */
  const TIPI_FILE = [[/^pdf$/, 'PDF', '#B4544A'], [/^(docx?|odt|rtf)$/, 'DOC', '#4E7FA6'], [/^(xlsx?|ods|csv)$/, 'XLS', '#2F9184'], [/^(pptx?|odp)$/, 'PPT', '#C99A4E'], [/^(zip|rar|7z)$/, 'ZIP', '#5E6C76'], [/^(txt|md)$/, 'TXT', '#5E6C76']];
  I.tipoFile = (nome) => { const e = (String(nome).split('.').pop() || '').toLowerCase(); const t = TIPI_FILE.find((x) => x[0].test(e)); return t ? { sigla: t[1], colore: t[2] } : { sigla: 'FILE', colore: '#7D8C95' }; };
  I.scaricaFile = async (o) => { try { const u = await D.file.url(o.file); if (!u) throw new Error('File non disponibile'); U.scarica(await (await fetch(u)).blob(), o.nome || 'file'); } catch (e) { UI.errore(e); } };
  /* scaricare un allegato porta un file fuori dalla lavagna: chi legge con un link ne vede nome, tipo e peso, senza il pulsante */
  /* l'allegato è contenuto: lo scarica chiunque veda la lavagna, anche chi legge con un link (che però non esporta la lavagna) */
  const Allegato = memo((p) => { const d = p.data, t = I.tipoFile(d.nome);
    return html`<${Guscio} ...${p} classe="allegato" min=${[200, 60]}><div className="al-in" onDoubleClick=${() => I.scaricaFile(d)}><span className="al-tipo" style=${{ background: t.colore }}>${t.sigla}</span><span className="al-tx"><b title=${d.nome}>${d.nome}</b><small className="muted">${U.peso(d.dimensione || 0)}</small></span><button className="btn sm nodrag" title="Scarica" aria-label="Scarica" onClick=${(e) => { e.stopPropagation(); I.scaricaFile(d); }}><${Ico} n="down" /></button></div><//>`; });
  const dominio = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; } };
  I.dominio = dominio;
  const Link = memo((p) => { const [w, h] = dim(p), d = p.data;
    return html`<${Guscio} ...${p} classe="linkogg" min=${[200, 60]}><div className="lk-in"><span className="lk-ico"><${Ico} n="link" /></span><span className="lk-tx"><${TestoMod} id=${p.id} data=${d} campo="titolo" w=${w} h=${h} classe="lk-t" stile=${{ fontWeight: 600, fontSize: '14px', textAlign: 'left' }} /><small className="muted">${dominio(d.url)}</small></span><button className="btn sm nodrag" title=${d.url ? 'Apri il link' : 'Indirizzo non valido'} disabled=${!d.url} onClick=${(e) => { e.stopPropagation(); const u = I.urlSicuro(d.url); if (u) window.open(u, '_blank', 'noopener,noreferrer'); }}>Apri</button></div><//>`; });
  const Disegno = memo((p) => { const d = p.data; return html`<${Guscio} ...${p} classe="disegno" min=${[20, 20]} senzaSegni=${true}><svg viewBox=${'0 0 ' + d.w0 + ' ' + d.h0} preserveAspectRatio="none" width="100%" height="100%" style=${{ overflow: 'visible' }}><path className="trat" d=${I.lisciaTratto(d.punti)} fill="none" style=${{ stroke: I.vivo(d.colore) }} strokeWidth=${d.spessore} strokeLinecap="round" strokeLinejoin="round" opacity=${d.opacita} /><path className="presa" d=${I.lisciaTratto(d.punti)} fill="none" stroke="transparent" strokeWidth=${Math.max(14, d.spessore + 8)} /></svg><//>`; });
  const Emoji = memo((p) => { const [w, h] = dim(p); return html`<${Guscio} ...${p} classe="emoji" min=${[24, 24]} aspetto=${true}><div className="em" style=${{ fontSize: Math.min(w, h) * 0.8 + 'px' }}>${p.data.emoji}</div><//>`; });
  const Ancora = memo((p) => html`<div className=${'anc-box' + (p.data.bloccato ? ' bloccato' : '')}><${Maniglie} /><div className="anc" /></div>`);

  /* scala di opinione: ognuno posiziona il proprio avatar sulla barra (piano 169-172) */
  const Scala = memo((p) => {
    const c = useContext(I.Ctx), v = useContext(I.CtxVivo), d = p.data, [w, h] = dim(p), ris = v.risposte[p.id] || {}, barra = useRef(null), [anteprima, setAnteprima] = useState(null);
    const puo = c.ed && !d.bloccato;
    const valDa = (ev) => { const r = barra.current.getBoundingClientRect(); return Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)); };
    const tutti = Object.assign({}, ris); if (anteprima != null) tutti[c.io] = anteprima;
    const ordine = Object.keys(tutti).sort((a, b) => tutti[a] - tutti[b]); let ultimo = -1, riga = 0; const dy = {};
    ordine.forEach((u) => { riga = tutti[u] - ultimo < 0.04 ? riga + 1 : 0; dy[u] = riga % 2 ? 16 : (riga ? -16 : 0); ultimo = tutti[u]; });
    const n = Object.keys(ris).length;
    const giu = (e) => { if (!puo) return; e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); setAnteprima(valDa(e)); };
    const muovi = (e) => { if (anteprima != null && e.currentTarget.hasPointerCapture(e.pointerId)) setAnteprima(valDa(e)); };
    const su = (e) => { if (anteprima != null) { c.rispondi(p.id, valDa(e)); setAnteprima(null); } };
    return html`<${Guscio} ...${p} classe="scala" min=${[320, 130]} senzaSegni=${true}>
      <div className="sc-top"><${TestoMod} id=${p.id} data=${d} campo="domanda" w=${w} h=${h} classe="sc-q" stile=${{ fontWeight: 600, fontSize: '15px', textAlign: 'left' }} /><span className="sc-n muted">${n} ${n === 1 ? 'risposta' : 'risposte'}</span></div>
      <div className="sc-barra nodrag" ref=${barra} onPointerDown=${(e) => { if (puo && !e.target.closest('.sc-av')) { c.rispondi(p.id, valDa(e)); } }}>
        ${ordine.map((u) => html`<span key=${u} className=${'sc-av' + (u === c.io ? ' mio' : '')} style=${{ left: (tutti[u] * 100) + '%', top: 'calc(50% + ' + dy[u] + 'px)' }} title=${N.Shell.nome(u)}
          onPointerDown=${u === c.io ? giu : undefined} onPointerMove=${u === c.io ? muovi : undefined} onPointerUp=${u === c.io ? su : undefined} dangerouslySetInnerHTML=${{ __html: UI.avatar(I.persona(u), 26) }} />`)}</div>
      <div className="sc-et"><${TestoMod} id=${p.id} data=${d} campo="sinistra" w=${w} h=${h} stile=${{ fontSize: '12.5px', textAlign: 'left' }} /><span className="muted">Neutrale</span><${TestoMod} id=${p.id} data=${d} campo="destra" w=${w} h=${h} stile=${{ fontSize: '12.5px', textAlign: 'right' }} /></div>
      ${puo && ris[c.io] != null ? html`<button className="btn sm link nodrag sc-togli" onClick=${() => c.rispondi(p.id, null)}>Togli la mia risposta</button>` : null}<//>`;
  });

  I.TIPI = { postit: PostIt, testo: Testo, forma: Forma, immagine: Immagine, cornice: Cornice, allegato: Allegato, link: Link, disegno: Disegno, emoji: Emoji, scala: Scala, ancora: Ancora };
  /* etichette dei tipi, per pannelli e ricerca */
  I.NOMI_TIPI = { postit: 'Post-it', testo: 'Testo', forma: 'Forma', immagine: 'Immagine', cornice: 'Cornice', allegato: 'Allegato', link: 'Link', disegno: 'Disegno', emoji: 'Emoji', scala: 'Scala', ancora: 'Punto' };
  I.testoDi = (o) => o.testo || o.titolo || o.nome || o.domanda || '';
})(window.N = window.N || {});
