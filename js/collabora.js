/* iris - collaborazione in tempo reale: strato a coordinate schermo, cursori, selezioni altrui, reazioni, presenza,
   timer e votazione condivisi (piano 183-227) */
(function (N) {
  'use strict';
  const I = N.I, L = window.IrisLib, React = L.React, XY = L.XY, html = I.html, U = N.U, UI = N.UI;
  const { useState, useEffect, useRef, useContext } = React;
  const Ico = I.Ico;

  /* collaboratori simulati (solo prova): stati finti uniti solo localmente, caricati da js/simula.js */
  I.simulati = { lista: [], asc: new Set(), imposta(l) { I.simulati.lista = l; I.simulati.asc.forEach((f) => f()); }, ascolta(f) { I.simulati.asc.add(f); return () => I.simulati.asc.delete(f); } };

  /* ---- presenza difensiva: lo stato lo scrive ogni client, quindi quello degli altri si legge con sospetto. Tipi attesi, numeri finiti,
     testi accorciati, colori validi; ciò che non torna si scarta, e uno stato senza utente non esiste. Così un client difettoso
     (o malevolo) non fa cadere la lavagna degli altri. Un nome che è un indirizzo email si ferma alla chiocciola: l'email non si mostra mai.
     Chi legge con un link (ospite) non ha uno stato: vede quelli degli altri e non compare. */
  I.REAZIONI = ['👍', '❤️', '😂', '🎉', '👏', '🤔'];
  const LIM = 1e7, num = (v) => typeof v === 'number' && isFinite(v) && Math.abs(v) <= LIM, txt = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  const rett = (r) => (r && typeof r === 'object' && num(r.x) && num(r.y) && num(r.w) && num(r.h) && r.w > 0 && r.h > 0 ? { x: r.x, y: r.y, w: r.w, h: r.h } : null);
  I.statoValido = (s) => {
    if (!s || typeof s !== 'object' || !s.utente || typeof s.utente !== 'object') return null;
    const nome = txt(s.utente.nome, 40).split('@')[0].replace(/\s+/g, ' ').trim(), o = { utente: { id: txt(s.utente.id, 100), nome: nome || 'Utente', colore: I.colore(s.utente.colore, '#7D8C95') } };
    const c = s.cursore, v = rett(s.vista), sel = s.selezione, r = s.reazione, q = s.richiamo;
    if (c && typeof c === 'object' && num(c.x) && num(c.y)) o.cursore = { x: c.x, y: c.y };
    if (v) o.vista = v;
    if (sel && typeof sel === 'object') { if (Array.isArray(sel.ids)) o.selezione = { ids: sel.ids.filter((i) => typeof i === 'string').slice(0, 12) }; else if (rett(sel)) o.selezione = Object.assign(rett(sel), { n: num(sel.n) ? Math.round(sel.n) : 0 }); }
    if (r && typeof r === 'object' && typeof r.id === 'string' && I.REAZIONI.indexOf(r.e) >= 0 && num(r.x) && num(r.y)) o.reazione = { id: r.id.slice(0, 100), e: r.e, x: r.x, y: r.y };
    if (q && typeof q === 'object' && typeof q.id === 'string') o.richiamo = { id: q.id.slice(0, 100) };
    if (s.presenta && typeof s.presenta === 'object') o.presenta = { cornice: txt(s.presenta.cornice, 200) };
    return o;
  };
  /* stati dell'awareness, con un solo ridisegno per fotogramma */
  I.useStati = function useStati(awareness, conMio) {
    const [st, setSt] = useState([]);
    useEffect(() => {
      let att = 0, hoMio = false; /* finché il proprio stato non è in elenco, anche un cambio solo proprio va letto: così il proprio avatar c'è anche da soli */
      const leggi = () => { att = 0; const out = []; awareness.getStates().forEach((g, k) => { const s = I.statoValido(g); if (s) out.push({ k, s, io: k === awareness.clientID }); }); I.simulati.lista.forEach((x) => out.push(x)); hoMio = out.some((x) => x.io); setSt(out); };
      const f = (ch) => { if (!conMio && hoMio && ch && !ch.added.length && !ch.removed.length && ch.updated.every((x) => x === awareness.clientID)) return; if (!att) att = requestAnimationFrame(leggi); };
      awareness.on('change', f); const u = I.simulati.ascolta(f); leggi();
      return () => { awareness.off('change', f); u(); cancelAnimationFrame(att); };
    }, [awareness]);
    return st;
  };
  const nomeSt = (x) => x.s.utente.nome + (x.sim ? ' (simulato)' : '');
  I.ora = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  I.useOra = function useOra(attivo, ms) { const [o, setO] = useState(I.adesso()); useEffect(() => { if (!attivo) return; setO(I.adesso()); const t = setInterval(() => setO(I.adesso()), ms || 250); return () => clearInterval(t); }, [attivo]); return o; };

  /* ---- strato in coordinate schermo: non si ingrandisce con lo zoom e non finisce nell'export ---- */
  I.Strato = function Strato({ awareness, M, mostra, contorni, muove, guide, lampo, vaiDa }) {
    const stati = I.useStati(awareness, true), vp = XY.useViewport(), [, forza] = useState(0), ultimo = useRef({}), [reaz, setReaz] = useState([]), visti = useRef(null), ora = I.useOra(mostra && stati.some((x) => !x.io && x.s.cursore), 2000);
    useEffect(() => { let att = 0; const f = () => { if (!att) att = requestAnimationFrame(() => { att = 0; forza((n) => n + 1); }); }; const u = M.oggetti.ascolta(f); return () => { u(); cancelAnimationFrame(att); }; }, [M]);
    useEffect(() => {
      const t = I.adesso(), nuove = [];
      stati.forEach((x) => { const c = x.s.cursore, u = ultimo.current[x.k]; if (c && (!u || u.x !== c.x || u.y !== c.y)) ultimo.current[x.k] = { x: c.x, y: c.y, t }; });
      if (visti.current === null) { visti.current = new Set(stati.map((x) => x.s.reazione && x.s.reazione.id).filter(Boolean)); return; }
      stati.forEach((x) => { const r = x.s.reazione; if (r && !visti.current.has(r.id)) { visti.current.add(r.id); nuove.push(Object.assign({}, r, { nome: x.s.utente.nome })); } });
      if (nuove.length) { setReaz((l) => l.concat(nuove)); setTimeout(() => setReaz((l) => l.filter((q) => !nuove.includes(q))), 2700); }
    }, [stati]);
    const X = (x) => x * vp.zoom + vp.x, Y = (y) => y * vp.zoom + vp.y;
    const box = (o) => o && { x: X(o.x), y: Y(o.y), w: o.w * vp.zoom, h: o.h * vp.zoom };
    const altri = stati.filter((x) => !x.io);
    return html`<div className=${'strato' + (muove ? ' muove' : '')} aria-hidden="true">
      ${(guide || []).map((g, i) => (g.v ? html`<div key=${'gd' + i} className="guida" style=${{ left: X(g.pos), top: Y(g.a), width: 1, height: (g.b - g.a) * vp.zoom }} />` : html`<div key=${'gd' + i} className="guida" style=${{ left: X(g.a), top: Y(g.pos), height: 1, width: (g.b - g.a) * vp.zoom }} />`))}
      ${contorni.map((b, i) => { const q = box(b); return html`<div key=${'g' + i} className="g-cont" style=${{ left: q.x - 8, top: q.y - 8, width: q.w + 16, height: q.h + 16 }}><small>Gruppo</small></div>`; })}
      ${altri.map((x) => { const s = x.s, col = s.utente.colore, caselle = s.selezione ? (s.selezione.ids ? s.selezione.ids.map((id) => M.oggetti.leggi(id)).filter(Boolean) : [s.selezione]) : [];
        return caselle.map((o, i) => { const q = box(o); return html`<div key=${x.k + 's' + i} className="sel-altro" style=${{ left: q.x, top: q.y, width: q.w, height: q.h, borderColor: col }}>${i === 0 ? html`<span style=${{ background: col }}>${s.selezione.ids ? nomeSt(x) : nomeSt(x) + ' - ' + s.selezione.n + ' oggetti'}</span>` : null}</div>`; }); })}
      ${mostra ? altri.filter((x) => x.s.cursore).map((x) => { const c = x.s.cursore, col = x.s.utente.colore, u = ultimo.current[x.k], lam = lampo && lampo.k === x.k, fermo = !lam && u && ora - u.t > 8000;
        /* l'etichetta è l'unica parte del cursore che riceve il clic: porta la vista su quel cursore, come "Vai da" nel menu dell'avatar */
        return html`<div key=${x.k} className=${'cursore' + (lam ? ' lampo' : '')} style=${{ transform: 'translate(' + X(c.x) + 'px,' + Y(c.y) + 'px)', color: col, opacity: fermo ? 0.35 : 1 }}>
          ${lam ? html`<i key=${lampo.n} className="lampo-c" />` : null}<svg viewBox="0 0 20 20" width="20" height="20"><path d="M2 2l7 17 2.6-7L19 9.4z" fill="currentColor" stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" /></svg><span style=${{ background: col }} title=${'Vai da ' + x.s.utente.nome.split(' ')[0]} onClick=${() => vaiDa(x)}>${nomeSt(x)}</span></div>`; }) : null}
      ${reaz.map((r) => html`<div key=${r.id} className="reaz" style=${{ left: X(r.x), top: Y(r.y) }}><b>${r.e}</b><small>${r.nome}</small></div>`)}
    </div>`;
  };

  /* ---- persone presenti (piano 193-195) ---- */
  I.Presenza = function Presenza({ awareness, a }) {
    const stati = I.useStati(awareness);
    const ordine = stati.slice().sort((x, y) => (y.io ? 1 : 0) - (x.io ? 1 : 0));
    const clic = (e, x) => {
      /* il richiamo si legge al momento del clic: così "Smetti di farti seguire" c'è già subito dopo "Porta tutti qui" */
      const voci = x.io ? [{ testo: 'Porta tutti qui', ico: 'target', fai: a.portaTutti, disab: !a.ed }, (awareness.getLocalState() || {}).richiamo ? { testo: 'Smetti di farti seguire', ico: 'x', fai: a.smettiRichiamo } : null].filter(Boolean)
        : [{ testo: 'Segui ' + x.s.utente.nome.split(' ')[0], ico: 'eye', fai: () => a.segui(x) }, { testo: 'Vai da ' + x.s.utente.nome.split(' ')[0], ico: 'target', fai: () => a.vaiDa(x) }];
      UI.menu(e.currentTarget, voci, { destra: true });
    };
    return html`<span className="pres-lav">${ordine.slice(0, 5).map((x) => html`<button key=${x.k} className=${'pav-l' + (x.io ? ' io' : '')} style=${{ boxShadow: '0 0 0 2px var(--sup), 0 0 0 4px ' + x.s.utente.colore }} title=${x.io ? 'Tu - sta guardando' : nomeSt(x) + ' - sta guardando. Doppio clic per andare al suo cursore'} aria-label=${x.io ? 'Tu' : nomeSt(x)} data-pop="" onClick=${(e) => clic(e, x)} onDoubleClick=${() => { if (!x.io) { UI.chiudiPop(); a.vaiDa(x); } }}
        dangerouslySetInnerHTML=${{ __html: UI.avatar(x.sim ? { id: x.k, nome: x.s.utente.nome } : I.persona(x.s.utente.id, x.s.utente.nome), 28) }} />`)}${ordine.length > 5 ? html`<span className="chip">+${ordine.length - 5}</span>` : null}</span>`;
  };

  /* ---- timer condiviso (piano 210-214) ---- */
  I.Timer = function Timer({ timer, ed, a }) {
    const [min, setMin] = useState(5), ora = I.useOra(!!timer, 250), finito = useRef(null), [lampeggia, setLamp] = useState(false);
    const resto = timer ? (timer.fine ? timer.fine - ora : timer.resto) : 0, scaduto = !!timer && timer.fine && resto <= 0;
    useEffect(() => {
      if (!scaduto || finito.current === timer.fine) return; finito.current = timer.fine; setLamp(true); setTimeout(() => setLamp(false), 5000);
      UI.toast('Tempo scaduto'); if (I.pref('suoni', true)) I.bip();
    }, [scaduto, timer && timer.fine]);
    if (!timer) return ed ? html`<${I.Tendina} titolo="Timer" icona="timer" testo="Timer" classe="tend-az"><div className="tm-pann"><p className="tet">Avvia un timer per tutti</p><div className="tm-pre">${[1, 3, 5, 10, 15].map((m) => html`<button key=${m} className="btn sm" data-chiudi="" onClick=${() => a.avvia(m)}>${m} min</button>`)}</div>
      <div className="riga"><input type="number" min="1" max="120" value=${min} aria-label="Minuti" onChange=${(e) => setMin(e.target.value)} /><span className="muted">minuti</span><button className="btn sm pri" data-chiudi="" onClick=${() => a.avvia(Math.max(1, Math.min(120, +min || 1)))}>Avvia</button></div></div><//>` : null;
    const in_pausa = !timer.fine;
    return html`<span className=${'timer-pill' + (!in_pausa && resto <= 10000 && resto > 0 ? ' warn' : '') + (lampeggia ? ' lamp' : '') + (scaduto ? ' fine' : '')} role="timer" aria-label="Timer">
      <${Ico} n="timer" /><b>${lampeggia ? 'Tempo!' : I.ora(resto)}</b>${in_pausa ? html`<small>in pausa</small>` : null}
      ${ed ? html`${scaduto ? html`<button className="tb" title="Chiudi" aria-label="Chiudi il timer" onClick=${a.ferma}>Chiudi</button>` : html`<button className="tb" title="Aggiungi un minuto" onClick=${a.piuUno}>+1 min</button><button className="tb" onClick=${in_pausa ? a.riprendi : a.pausa}>${in_pausa ? 'Riprendi' : 'Pausa'}</button><button className="tb" onClick=${a.ferma}>Ferma</button>`}` : null}</span>`;
  };

  /* ---- reazioni (piano 223) ---- */
  I.MenuReazioni = function MenuReazioni({ reagisci }) {
    return html`<${I.Tendina} titolo="Reazioni" icona="smile" classe="tend-az"><div className="reaz-menu">${I.REAZIONI.map((e) => html`<button key=${e} className="bo" onClick=${() => reagisci(e)} aria-label=${'Reazione ' + e}>${e}</button>`)}</div><//>`;
  };

  /* ---- votazione condivisa (piano 215-222) ---- */
  I.modaleVoto = () => new Promise((ok) => {
    const w = UI.modale('<h2>Nuova votazione ' + N.Aiuto.i('voto') + '</h2>' +
      '<label class="campo"><span>Voti per persona</span><select name="n"><option value="3">3</option><option value="5" selected>5</option><option value="10">10</option><option value="0">Illimitati</option></select></label>' +
      '<label class="campo"><span>Cosa si vota</span><select name="t"><option value="postit">Solo i post-it</option><option value="tutti">Tutti gli oggetti</option></select></label>' +
      '<label class="campo"><span>Durata</span><select name="d"><option value="0">Nessuna</option><option value="3">3 minuti</option><option value="5">5 minuti</option><option value="10">10 minuti</option></select></label>' +
      '<label class="sw"><input type="checkbox" name="a" checked><span>Nascondi i voti degli altri fino alla fine</span></label><label class="sw"><input type="checkbox" name="z" checked><span>Azzera i voti precedenti</span></label>' +
      '<div class="azioni"><button class="btn" data-x>Annulla</button><button class="btn pri" data-avvia>Avvia votazione</button></div>', { classe: 'stretta', chiusa: () => ok(null) });
    w.el.querySelector('[data-avvia]').onclick = () => { const f = (n) => w.el.querySelector('[name=' + n + ']'); const r = { votiPerPersona: +f('n').value, tipi: f('t').value, durata: +f('d').value, anonima: f('a').checked, azzera: f('z').checked }; ok(r); w.el.parentNode.remove(); };
  });
  I.BandaVoto = function BandaVoto({ voto, miei, awareness, finiti, io, ed, puoGestire, a }) {
    const presenti = awareness.getStates().size;
    const ora = I.useOra(!!voto.fine, 500), resto = voto.fine ? voto.fine - ora : null;
    const ancora = voto.votiPerPersona ? 'ti restano ' + Math.max(0, voto.votiPerPersona - miei) + ' voti su ' + voto.votiPerPersona : 'hai dato ' + miei + ' voti';
    return html`<div className="bvoto" role="status"><span>Votazione in corso - ${ed ? ancora : 'solo chi modifica può votare'}${resto != null ? ' - ' + I.ora(resto) : ''}</span>
      ${ed && !finiti.includes(io) ? html`<button className="btn sm" onClick=${a.hoFinito}>Ho finito</button>` : null}
      ${puoGestire ? html`<span className="bv-fin">Hanno finito ${finiti.length} su ${Math.max(presenti, finiti.length)}</span><button className="btn sm pri" onClick=${a.termina}>Termina</button>` : null}</div>`;
  };
})(window.N = window.N || {});

(function (N) {
  const I = N.I, html = I.html;
  /* pillola "X sta presentando" */
  I.PillolaPresentatore = function PillolaPresentatore({ awareness, nascosta, segui }) {
    const st = I.useStati(awareness), p = st.find((x) => !x.io && x.s.presenta);
    return p && !nascosta ? html`<div className="segui-pill"><span className="sp-tx">${p.s.utente.nome} sta presentando</span> <button className="btn sm" onClick=${() => segui(p)}>Segui</button></div>` : null;
  };
})(window.N = window.N || {});
