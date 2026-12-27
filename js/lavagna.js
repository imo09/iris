/* iris - la lavagna: canvas React Flow, tempo reale, strumenti, selezione, facilitazione, presentazione.
   Il codice è JavaScript senza build: htm al posto di JSX. I moduli stanno in js/*.js e si pubblicano su N.I. */
(function (N) {
  'use strict';
  const L = window.IrisLib, React = L.React, XY = L.XY, Y = L.Y, I = N.I, html = I.html;
  const { useState, useEffect, useRef, useCallback, useMemo } = React;
  const { ReactFlow, ReactFlowProvider, Background, MiniMap, ViewportPortal, useReactFlow, applyNodeChanges, applyEdgeChanges, ConnectionMode, SelectionMode, useStoreApi } = XY;
  const U = N.U, UI = N.UI, D = N.D, Ico = I.Ico, Info = I.Info;
  const ID_LINEA = { dritta: ['dritta', 'nessuna', 'nessuna'], freccia: ['dritta', 'nessuna', 'triangolo'], doppia: ['dritta', 'triangolo', 'triangolo'], curva: ['curva', 'nessuna', 'nessuna'], ortogonale: ['ortogonale', 'nessuna', 'triangolo'] };
  const BASI = { postit: { w: 160, h: 140, colore: I.COLORI.giallo, testo: '' }, testo: { w: 260, h: 44, testo: '' }, forma: { w: 170, h: 90, forma: 'rett', colore: I.COLORI.bianco, testo: '' }, cornice: { w: 640, h: 420, testo: 'Cornice', colore: I.TINTE.grigio }, immagine: { w: 320, h: 220 }, emoji: { w: 64, h: 64 }, scala: { w: 600, h: 170, domanda: 'Quanto sei d\'accordo?', sinistra: 'Per niente', destra: 'Del tutto' }, link: { w: 280, h: 84 }, allegato: { w: 260, h: 76 }, scheda: { w: 280, h: 150 } };
  const FIT = { padding: 0.2, maxZoom: 1 }, PRO = { hideAttribution: true }, GRID = [10, 10], MULTI = ['Shift', 'Meta', 'Control'], CANC = ['Backspace', 'Delete'], PAN_DX = [1, 2];
  const pos = (e) => (e.changedTouches && e.changedTouches[0]) || (e.touches && e.touches[0]) || e;
  /* un menu o un pannello a comparsa accanto alla barra degli strumenti */
  const latoBarra = (ancora) => { const p = Array.from(document.querySelectorAll('.pop')).pop(); if (!p) return; const r = ancora.getBoundingClientRect(); if (innerWidth <= 720) { p.style.top = Math.max(8, r.top - p.offsetHeight - 8) + 'px'; p.style.left = Math.max(8, Math.min(r.left, innerWidth - p.offsetWidth - 8)) + 'px'; } else { p.style.left = (r.right + 8) + 'px'; p.style.top = Math.max(8, Math.min(r.top, innerHeight - p.offsetHeight - 8)) + 'px'; } };

  function Lavagna({ conn, info, porta }) {
    /* che cosa si può fare lo dice il guscio, dal ruolo: Admin ed Editor modificano; il Lettore guarda, commenta, esporta e reagisce;
       chi legge con un link (ospite) guarda soltanto, non ha un'identità (io è vuoto) e non mostra nulla di sé agli altri */
    const { doc, awareness } = conn, docId = info.id, P = N.Shell.permessi(info), ed = P.modifica, osp = P.ospite, admin = P.admin, puoCommentare = P.commenta, puoEsportare = P.esporta, io = osp || !N.Shell.utente ? '' : N.Shell.utente.id;
    const pubblica = (k, v) => { if (!osp) awareness.setLocalStateField(k, v); };
    /* l'ospite non ha una copia sul dispositivo né la barra con lo stato della rete: se il collegamento manca glielo dice la lavagna */
    const [colleg, setColleg] = useState(() => (osp ? conn.stato() : 'pronta'));
    useEffect(() => { if (!osp) return; setColleg(conn.stato()); return conn.suStato(setColleg); }, []);
    const M = useMemo(() => I.modello(doc), [doc]);
    /* collegamenti con zeno: il motore (null se le due app non si vedono o se si legge con un link) e ciò che mostra */
    const zn = I.useZeno({ M, conn, docId, ed, osp }), zm = zn.m;
    const rf = useReactFlow(), store = useStoreApi(), wrap = useRef(null), daSel = useRef(null), daSelArco = useRef(null), gruppoAperto = useRef(null), tocco = useMemo(() => I.tocco(), []);
    /* preferenze personali */
    const [griglia, setGriglia] = useState(I.pref('griglia', true)), [mappa, setMappa] = useState(I.pref('mappa', false)), [mostraCursori, setMostraCursori] = useState(I.pref('cursori', true)), [mostraAutori, setMostraAutori] = useState(I.pref('autori', false)), [suoni, setSuoni] = useState(I.pref('suoni', true)), [nav, setNav] = useState(I.pref('navigazione', 'mouse')), [simula, setSimula] = useState(false);
    const [strumento, setStrumento] = useState('seleziona'), [pen, setPen] = useState(I.pref('penna', { colore: I.TRATTI.inchiostro, spessore: 4 })), [multi, setMulti] = useState(false), [riceve, setRiceve] = useState(false);
    const [pann, setPann] = useState(null), [focus, setFocus] = useState(null), [commenti, setCommenti] = useState([]), [modTesto, setModTesto] = useState(null), [modArco, setModArco] = useState(null), [muove, setMuove] = useState(false);
    const [sess, setSess] = useState({ timer: null, voto: null, risultati: null, finiti: [] }), [voti, setVoti] = useState({}), [risposte, setRisposte] = useState({}), [pres, setPres] = useState(null), [seguito, setSeguito] = useState(null), [cornici, setCornici] = useState([]);
    const voto = sess.voto && sess.voto.stato === 'attiva' ? sess.voto : null;
    const pennaAttiva = ed && ['penna', 'evid', 'gomma'].includes(strumento);
    const mano = strumento === 'mano' || tocco || !ed;

    /* ---------- nodi e archi ---------- */
    /* la dimensione del testo dei post-it si calcola subito per tutti, in un ciclo senza modifiche alla pagina: così le misure restano economiche */
    const preMisura = (o) => { if (o.tipo === 'postit' && o.testo && (o.dim === 'auto' || o.dim == null)) I.dimAuto(o.testo, o.w - 24, o.h - 24 - I.altoZeno(o.zeno), o.grassetto); return o; };
    const nodo = (o, sel) => ({ id: o.id, type: o.tipo, position: { x: o.x, y: o.y }, width: o.w, height: o.h, data: o, selected: !!sel, draggable: ed && !o.bloccato ? undefined : false, deletable: ed && !o.bloccato ? undefined : false,
      zIndex: o.tipo === 'cornice' ? -1 - Math.min(998, Math.floor((o.w * o.h) / 20000)) : o.tipo === 'ancora' ? 3000 : 1000 + (o.z || 1), dragHandle: o.tipo === 'cornice' ? '.ctit' : undefined });
    const arco = (e, sel) => ({ id: e.id, source: e.da, target: e.a, sourceHandle: e.daH === 'auto' ? 't' : e.daH, targetHandle: e.aH === 'auto' ? 't' : e.aH, type: 'connettore', data: e, selected: !!sel });
    const applicaNodi = (prev, ids) => {
      const per = new Map(prev.map((n) => [n.id, n])), sel = daSel.current, out = []; daSel.current = null;
      M.oggetti.mappa.forEach((_, id) => {
        const v = per.get(id);
        if (v && !ids.has(id)) { const s = sel ? sel.has(id) : v.selected; out.push(s === !!v.selected ? v : Object.assign({}, v, { selected: s })); return; }
        const o0 = M.oggetti.leggi(id); if (!o0) return; const o = preMisura(o0), n = nodo(o, sel ? sel.has(id) : !!(v && v.selected)); out.push(v && v.dragging ? Object.assign(n, { position: v.position, dragging: true }) : n);
      });
      return out;
    };
    const applicaArchi = (prev, ids) => {
      const per = new Map(prev.map((n) => [n.id, n])), sel = daSelArco.current, out = []; daSelArco.current = null;
      M.connettori.mappa.forEach((_, id) => { const v = per.get(id); if (v && !ids.has(id) && !sel) { out.push(v); return; } const e = M.connettori.leggi(id); if (e) out.push(arco(e, sel ? sel === id : !!(v && v.selected))); });
      return out;
    };
    const guideRef = useRef(null), altRef = useRef(false), nodiRef = useRef([]), [guide, setGuide] = useState([]);
    useEffect(() => { const d = (e) => { altRef.current = e.altKey; }; addEventListener('keydown', d); addEventListener('keyup', d); return () => { removeEventListener('keydown', d); removeEventListener('keyup', d); }; }, []);
    const [nodi, setNodi] = useState(() => applicaNodi([], new Set())), [archi, setArchi] = useState(() => applicaArchi([], new Set()));
    useEffect(() => {
      const fo = M.oggetti.ascolta((ids, origine) => { if (origine !== 'locale') setNodi((p) => applicaNodi(p, ids)); });
      const fc = M.connettori.ascolta((ids, origine) => { if (origine !== 'locale') { setArchi((p) => applicaArchi(p, ids)); } });
      return () => { fo(); fc(); M.chiudi(); };
    }, [M]);
    nodiRef.current = nodi;
    const sel = useMemo(() => nodi.filter((n) => n.selected), [nodi]);
    const selId = useMemo(() => sel.map((n) => n.id), [sel]), selIdRef = useRef(selId); selIdRef.current = selId;
    const [conAssistente, setConAssistente] = useState(false); useEffect(() => { let si = true; N.Shell.assistente().then((x) => { if (si) setConAssistente(x); }); return () => { si = false; }; }, []);
    useEffect(() => { if (N.Assistente) N.Assistente.ambito(); }, [selId]); /* il pannello aperto segue la selezione */
    const selOgg = useMemo(() => sel.filter((n) => n.type !== 'ancora'), [sel]);
    const archiSel = useMemo(() => archi.filter((e) => e.selected), [archi]);
    const unArcoSel = archiSel.length === 1 && sel.length === 0;

    /* lato automatico: la linea sceglie da sola il lato rivolto verso l'altro oggetto (piano D7) */
    const ultimi = useRef(new Map());
    const archiVivi = useMemo(() => {
      const per = new Map(nodi.map((n) => [n.id, n])), r = (n) => ({ x: n.position.x, y: n.position.y, w: n.width || (n.measured || {}).width || 0, h: n.height || (n.measured || {}).height || 0 });
      return archi.map((a) => {
        const e = a.data; if (e.daH !== 'auto' && e.aH !== 'auto') return a;
        const s = per.get(e.da), t = per.get(e.a); if (!s || !t) return a;
        const sh = e.daH === 'auto' ? I.latoAuto(r(s), r(t)) : e.daH, th = e.aH === 'auto' ? I.latoAuto(r(t), r(s)) : e.aH, u = ultimi.current.get(a.id);
        if (u && u.base === a && u.sh === sh && u.th === th) return u.arco;
        const x = Object.assign({}, a, { sourceHandle: sh, targetHandle: th }); ultimi.current.set(a.id, { base: a, sh, th, arco: x }); return x;
      });
    }, [archi, nodi]);

    /* ---------- indici di voti e risposte, sessione ---------- */
    useEffect(() => {
      let att = 0;
      const ricalcola = () => { att = 0; setVoti(M.indiceVoti()); const r = Object.create(null); M.risposte.forEach((v, k) => { const i = k.lastIndexOf('|'); if (i > 0 && !(k.slice(i + 1) in {}) && typeof v === 'number' && v >= 0 && v <= 1) (r[k.slice(0, i)] = r[k.slice(0, i)] || Object.create(null))[k.slice(i + 1)] = v; }); setRisposte(r); };
      const f = () => { if (!att) att = requestAnimationFrame(ricalcola); };
      M.voti.observe(f); M.risposte.observe(f); const u = M.oggetti.ascolta((ids, o) => { if (o !== 'locale') f(); }); ricalcola();
      return () => { M.voti.unobserve(f); M.risposte.unobserve(f); u(); cancelAnimationFrame(att); };
    }, [M]);
    useEffect(() => {
      const snap = () => { const s = I.sessioneValida(M.sessione), v = s.voto, finiti = []; M.sessione.forEach((x, k) => { if (k.indexOf('finito|') === 0 && v && x === v.id) finiti.push(k.slice(7, 107)); }); setSess({ timer: s.timer, voto: v, risultati: s.risultati, finiti }); };
      M.sessione.observe(snap); snap(); return () => M.sessione.unobserve(snap);
    }, [M]);
    const statoVoto = useRef(null);
    useEffect(() => { const s = sess.voto ? sess.voto.stato + sess.voto.id : null; if (statoVoto.current && statoVoto.current.indexOf('attiva') === 0 && sess.voto && sess.voto.stato === 'chiusa') setPann('voti'); statoVoto.current = s; }, [sess.voto]);

    /* ---------- presenza e vista ---------- */
    useEffect(() => { const u = N.Shell.utente; if (u) pubblica('utente', { id: u.id, nome: I.nomeBreve(u), colore: U.colore(u.id) }); }, []);
    const ultimoCursore = useRef(null);
    const muoviCursore = useMemo(() => { let t = 0; return (e) => { const ora = Date.now(); if (ora - t < I.RITMI.cursore) return; t = ora; const p = { x: e.clientX, y: e.clientY }; ultimoCursore.current = rf.screenToFlowPosition(p); pubblica('cursore', rf.screenToFlowPosition(p, { snapToGrid: false })); }; }, [rf]); /* il punto per incollare segue la griglia; il cursore mostrato agli altri no: lo vedono dove punta davvero */
    const pubblicaVista = useMemo(() => { let t = 0, att = null; return (vp) => { const f = () => { const r = wrap.current && wrap.current.getBoundingClientRect(); if (!r) return; pubblica('vista', { x: -vp.x / vp.zoom, y: -vp.y / vp.zoom, w: r.width / vp.zoom, h: r.height / vp.zoom }); t = Date.now(); }; clearTimeout(att); if (Date.now() - t >= I.RITMI.vista) f(); else att = setTimeout(f, I.RITMI.vista); }; }, []);
    useEffect(() => { const ids = selId.slice(0, 200); let s = null; if (ids.length) { if (ids.length <= 12) s = { ids }; else { const o = ids.map((i) => M.oggetti.leggi(i)).filter(Boolean), x0 = Math.min(...o.map((a) => a.x)), y0 = Math.min(...o.map((a) => a.y)); s = { n: selId.length, x: x0, y: y0, w: Math.max(...o.map((a) => a.x + a.w)) - x0, h: Math.max(...o.map((a) => a.y + a.h)) - y0 }; } } pubblica('selezione', s); }, [selId]);
    const vistaAttuale = () => { const vp = rf.getViewport(), r = wrap.current.getBoundingClientRect(); return { x: -vp.x / vp.zoom, y: -vp.y / vp.zoom, w: r.width / vp.zoom, h: r.height / vp.zoom }; };

    /* ---------- segui, porta tutti qui, presentazione ---------- */
    const ultimaVistaSeguita = useRef(null), richiamiVisti = useRef(null);
    const vaiAlla = (v) => { const r = wrap.current.getBoundingClientRect(), zoom = Math.max(0.1, Math.min(3, Math.min(r.width / v.w, r.height / v.h))); rf.setCenter(v.x + v.w / 2, v.y + v.h / 2, { zoom, duration: I.dur(180) }); };
    const fermaSegui = () => { if (seguito) { setSeguito(null); ultimaVistaSeguita.current = null; } };
    useEffect(() => {
      const f = () => {
        const stati = new Map(); awareness.getStates().forEach((g, k) => { const s = I.statoValido(g); if (s) stati.set(k, s); }); /* presenza difensiva: vedi js/collabora.js */
        if (richiamiVisti.current === null) { richiamiVisti.current = new Set(); stati.forEach((s) => { if (s.richiamo) richiamiVisti.current.add(s.richiamo.id); }); }
        stati.forEach((s, k) => {
          if (k === awareness.clientID || !s.richiamo || richiamiVisti.current.has(s.richiamo.id)) return;
          richiamiVisti.current.add(s.richiamo.id); ultimaVistaSeguita.current = null; setSeguito({ k, nome: s.utente.nome, colore: s.utente.colore, motivo: 'richiamo' }); UI.toast(s.utente.nome + ' ti ha portato nella sua vista');
        });
        if (seguito) { const s = stati.get(seguito.k); if (!s) return setSeguito(null); if (seguito.motivo === 'richiamo' && !s.richiamo) return setSeguito(null); const v = s.vista, u = ultimaVistaSeguita.current; if (v && !(u && Math.abs(u.x - v.x) < 2 && Math.abs(u.y - v.y) < 2 && Math.abs(u.w - v.w) < 2 && Math.abs(u.h - v.h) < 2)) { ultimaVistaSeguita.current = v; vaiAlla(v); } }
      };
      awareness.on('change', f); f(); return () => awareness.off('change', f);
    }, [seguito, awareness]);
    /* "Vai da": la vista si centra sul cursore della persona, con lo zoom che si ha già, e il cursore lampeggia per farsi trovare.
       Se in quel momento non ha il cursore sulla lavagna si va alla sua vista. Lo stato si rilegge: quello del menu può essere di qualche istante prima */
    const [lampo, setLampo] = useState(null), tLampo = useRef(0);
    useEffect(() => () => clearTimeout(tLampo.current), []);
    const vaiDa = (x) => {
      const s = I.statoValido(awareness.getStates().get(x.k)) || x.s, c = s.cursore; fermaSegui();
      if (c) { rf.setCenter(c.x, c.y, { zoom: rf.getZoom(), duration: I.dur(220) }); setLampo({ k: x.k, n: U.uid() }); clearTimeout(tLampo.current); tLampo.current = setTimeout(() => setLampo(null), 1600); }
      else if (s.vista) vaiAlla(s.vista); else UI.toast(s.utente.nome + ' non ha ancora una posizione sulla lavagna');
    };
    const segui = (x) => { ultimaVistaSeguita.current = null; setSeguito({ k: x.k, nome: x.s.utente.nome, colore: x.s.utente.colore, motivo: 'segui' }); };
    const portaTutti = () => { if (osp) return; pubblica('richiamo', { id: U.uid(), vista: vistaAttuale() }); UI.toast('Gli altri ora seguono la tua vista'); };
    const lista = useMemo(() => I.ordineCornici(M), [nodi]);
    useEffect(() => { setCornici(lista); }, [lista]);
    const inquadra = (ids, opz) => rf.fitView(Object.assign({ nodes: ids.map((id) => ({ id })), duration: I.dur(300), maxZoom: 1.2, padding: 0.6 }, opz || {}));
    const vaiOggetto = (id) => { if (!rf.getNode(id)) return; rf.setNodes((ns) => ns.map((x) => (x.selected === (x.id === id) ? x : Object.assign({}, x, { selected: x.id === id })))); inquadra([id]); };
    const passoPres = (lista2, i) => { const f = lista2[i]; if (!f) return; const ids = [f.id].concat(M.oggetti.tutti().filter((x) => x.id !== f.id && I.dentro(f, x)).map((x) => x.id)); rf.fitView({ nodes: ids.map((id) => ({ id })), padding: 0.04, duration: I.dur(400) }); pubblica('presenta', { cornice: f.id }); }; /* l'ospite presenta per sé: gli altri non lo vedono */
    const avviaPres = () => { const l = I.ordineCornici(M); if (!l.length) return UI.toast(ed ? 'Per presentare aggiungi almeno una cornice' : 'Non ci sono cornici da presentare'); setPann(null); setPres({ i: 0, lista: l }); try { wrap.current.requestFullscreen && wrap.current.requestFullscreen().catch(() => {}); } catch (e) { /* */ } setTimeout(() => passoPres(l, 0), 120); };
    const vaiPres = (d) => setPres((p) => { if (!p) return p; const i = d === 'inizio' ? 0 : d === 'fine' ? p.lista.length - 1 : Math.max(0, Math.min(p.lista.length - 1, p.i + d)); if (i !== p.i) setTimeout(() => passoPres(p.lista, i), 0); return Object.assign({}, p, { i }); });
    const esciPres = () => { setPres(null); pubblica('presenta', null); try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) { /* */ } setTimeout(() => rf.fitView({ duration: I.dur(300), padding: 0.15 }), 100); };
    useEffect(() => {
      if (!pres) return;
      const k = (e) => { const m = { ArrowRight: 1, ArrowDown: 1, ' ': 1, PageDown: 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1, Home: 'inizio', End: 'fine' }[e.key]; if (m != null) { e.preventDefault(); vaiPres(m); } else if (e.key === 'Escape') esciPres(); };
      const fs = () => { if (!document.fullscreenElement) esciPres(); };
      addEventListener('keydown', k, true); document.addEventListener('fullscreenchange', fs); return () => { removeEventListener('keydown', k, true); document.removeEventListener('fullscreenchange', fs); };
    }, [!!pres]);
    useEffect(() => () => { pubblica('presenta', null); }, []);

    /* ---------- commenti, versioni ---------- */
    /* anche i commenti arrivano da altri: ogni campo torna del tipo atteso prima di essere mostrato */
    const caricaCommenti = useCallback(() => (!puoCommentare ? Promise.resolve() : D.iris.commenti(docId).then((l) => setCommenti((Array.isArray(l) ? l : []).filter((x) => x && typeof x === 'object' && x.id != null).map((x) => ({ id: String(x.id), oggetto: typeof x.oggetto === 'string' ? x.oggetto : '', testo: typeof x.testo === 'string' ? x.testo.slice(0, 5000) : '', autore: typeof x.autore === 'string' ? x.autore : '', il: typeof x.il === 'string' ? x.il : '', risolto: !!x.risolto })))).catch(() => {})), [docId]);
    useEffect(() => { if (!puoCommentare) return; caricaCommenti(); return D.on((m) => { if (m.cosa === 'iris-commenti' && m.doc === docId && !N.Sync.offline) caricaCommenti(); }); }, []);
    const nCommenti = useMemo(() => { const o = Object.create(null); commenti.forEach((x) => { if (!x.risolto) o[x.oggetto] = (o[x.oggetto] || 0) + 1; }); return o; }, [commenti]);
    const apertura = useRef(null);
    useEffect(() => {
      const k = 'iris:auto:' + docId; let fatto = false, ult = null; try { ult = localStorage.getItem(k); } catch (e) { /* */ }
      if (ed && ult !== U.oggi() && M.oggetti.mappa.size) apertura.current = 'json:' + JSON.stringify(M.contenuto());
      const f = (u, origine) => {
        if (fatto || !ed || (origine !== 'azione' && origine !== 'locale') || !apertura.current) return; fatto = true;
        try { localStorage.setItem(k, U.oggi()); } catch (e) { /* */ }
        D.iris.salvaVersione(docId, apertura.current, 'Inizio giornata', true).catch(() => {});
      };
      doc.on('update', f); return () => doc.off('update', f);
    }, []);
    const salvaVersione = (nota) => D.iris.salvaVersione(docId, 'json:' + JSON.stringify(M.contenuto()), nota).then(() => UI.toast('Versione salvata')).catch(UI.errore);
    const ripristina = async (v) => {
      if (!(await UI.conferma('Ripristina versione', 'La lavagna torna com\'era il ' + U.dataOra(v.il) + '. Prima salvo una versione dello stato attuale.', 'Ripristina'))) return;
      try {
        await D.iris.salvaVersione(docId, 'json:' + JSON.stringify(M.contenuto()), 'Prima del ripristino', true);
        const full = await D.iris.leggiVersione(docId, v.id); let c;
        if (String(full.stato).indexOf('json:') === 0) c = JSON.parse(full.stato.slice(5));
        else { const tmp = new Y.Doc(); Y.applyUpdate(tmp, I.deb64(full.stato)); c = I.modello(tmp, { senzaUndo: true }).contenuto(); tmp.destroy(); }
        M.sostituisci(c); if (zm) zm.sistema(); UI.toast('Versione ripristinata'); setTimeout(() => rf.fitView({ duration: I.dur(300), padding: 0.15 }), 80);
      } catch (e) { UI.errore(e); }
    };

    /* ---------- scrittura durante il trascinamento ---------- */
    const pendenti = useRef({}), timer = useRef(null);
    const scriviPendenti = useCallback(() => {
      const p = pendenti.current; pendenti.current = {}; timer.current = null; if (!Object.keys(p).length) return;
      M.gesto(() => { Object.keys(p).forEach((id) => M.oggetti.aggiorna(id, p[id])); });
    }, [M]);
    const accoda = (id, patch, subito) => { pendenti.current[id] = Object.assign(pendenti.current[id] || {}, patch); if (subito) scriviPendenti(); else if (!timer.current) timer.current = setTimeout(scriviPendenti, I.RITMI.trascina); };

    /* ---------- eliminazione ---------- */
    const pulisciAncore = () => { const usate = new Set(); M.connettori.tutti().forEach((e) => { usate.add(e.da); usate.add(e.a); }); M.oggetti.tutti().forEach((o) => { if (o.tipo === 'ancora' && !usate.has(o.id)) M.oggetti.elimina(o.id); }); };
    /* con il tasto Canc la libreria toglie prima le linee e poi gli oggetti, in due chiamate: le due scritture diventano un solo passo di annulla */
    const ultimaElim = useRef(0), insieme = (fn) => { if (Date.now() - ultimaElim.current < 120) M.doc.transact(fn, 'azione'); else M.azione(fn); ultimaElim.current = Date.now(); };
    /* "Annulla" dentro l'avviso (S30): vale finché l'eliminazione è l'ultima modifica */
    const annullaSeUltima = (voce) => { const p = M.um.undoStack; if (voce && p[p.length - 1] === voce) M.um.undo(); else UI.toast('Dopo ci sono state altre modifiche: usa Annulla nella barra degli strumenti'); };
    /* oggetti collegati a zeno: prima si chiede che fine fanno le attività. Con il tasto Canc le linee sono già state tolte: finché non si è
       risposto tornano al loro posto, e se si annulla restano */
    const chiedeElim = useRef(false);
    const eliminaCollegati = async (ids, zitto, legati) => {
      if (chiedeElim.current) return; chiedeElim.current = true; let linee = [];
      if (Date.now() - ultimaElim.current < 120) { const prima = new Set(M.connettori.tutti().map((e) => e.id)); M.um.undo(); ultimaElim.current = 0; linee = M.connettori.tutti().map((e) => e.id).filter((id) => !prima.has(id)); }
      try {
        const r = await I.zeno.chiediElimina(legati, zm); if (!r) return; const l = legati.map((o) => o.id);
        if (r === 'elimina') await zm.eliminaAttivita(l); await zm.scollega(l, false);
        elimina(ids, zitto); if (linee.length) { ultimaElim.current = Date.now(); insieme(() => { linee.forEach((id) => M.connettori.elimina(id)); pulisciAncore(); }); }
        if (r === 'elimina') UI.toast(legati.length === 1 ? 'Eliminata anche l\'attività: è nel cestino della board' : 'Eliminate anche le attività: sono nel cestino della board');
      } catch (e) { UI.errore(e); } finally { chiedeElim.current = false; }
    };
    const elimina = useCallback((ids, zitto) => {
      const veri = ids.filter((id) => M.oggetti.leggi(id)), vive = veri.filter((id) => !M.oggetti.leggi(id).bloccato), s = new Set(vive);
      if (!vive.length) { if (veri.length && !zitto) UI.toast('Gli oggetti bloccati non si eliminano: sbloccali dal lucchetto'); return; }
      if (zm) { const legati = vive.map((id) => M.oggetti.leggi(id)).filter((o) => o.zeno && o.zeno.legame && zm.attiva(o) !== null); if (legati.length) return void eliminaCollegati(ids, zitto, legati); }
      const n = vive.filter((id) => M.oggetti.leggi(id).tipo !== 'ancora').length;
      insieme(() => { vive.forEach((id) => M.oggetti.elimina(id)); M.connettori.tutti().forEach((e) => { if (s.has(e.da) || s.has(e.a)) M.connettori.elimina(e.id); }); pulisciAncore(); });
      if (n > 1 && !zitto) { const voce = M.um.undoStack[M.um.undoStack.length - 1]; UI.toast(n + ' oggetti eliminati', '', { testo: 'Annulla', fai: () => annullaSeUltima(voce) }); }
    }, [M]);
    const eliminaArco = (id) => { if (!ed) return; M.azione(() => { M.connettori.elimina(id); pulisciAncore(); }); };
    const aggiorna = useCallback((id, patch) => { const o = M.oggetti.leggi(id); if (o && o.bloccato && !('bloccato' in patch)) return;
      if (zm && typeof patch.testo === 'string' && zm.attiva(o)) return void zm.testo(id, patch.testo);
      /* attività o board nel cestino: il post-it è libero, e chi lo riscrive lo scioglie, così un ripristino non gli rimette il testo di prima */
      if (zm && typeof patch.testo === 'string' && patch.testo !== o.testo && zm.attiva(o) === null) zm.scollega([id], true).catch((e) => console.warn(e));
      M.azione(() => M.oggetti.aggiorna(id, patch)); }, [M]);
    const aggiornaArco = useCallback((id, patch) => M.azione(() => M.connettori.aggiorna(id, patch)), [M]);

    /* ---------- selezione dal tocco e dal riquadro, gruppi ---------- */
    const onNodesChange = useCallback((ch) => {
      const rimossi = ch.filter((c) => c.type === 'remove').map((c) => c.id);
      if (rimossi.length) { if (ed) elimina(rimossi); return; }
      /* guide di allineamento (piano N3): durante il trascinamento la posizione si aggancia a bordi e centri vicini */
      const pc = ch.filter((c) => c.type === 'position' && c.position && c.dragging), gr = guideRef.current;
      if (pc.length && gr && !altRef.current) {
        const per = new Map(nodiRef.current.map((n) => [n.id, n])), b = pc.map((c) => { const n = per.get(c.id); return n ? { x: c.position.x, y: c.position.y, w: n.width || 0, h: n.height || 0 } : null; }).filter(Boolean);
        if (b.length) {
          const x0 = Math.min(...b.map((o) => o.x)), y0 = Math.min(...b.map((o) => o.y)), x1 = Math.max(...b.map((o) => o.x + o.w)), y1 = Math.max(...b.map((o) => o.y + o.h)), thr = 6 / rf.getZoom();
          let dx = null, dy = null, lx = null, ly = null;
          gr.forEach((o) => { [o.x, o.x + o.w / 2, o.x + o.w].forEach((cx) => [x0, (x0 + x1) / 2, x1].forEach((ex) => { const d = cx - ex; if (Math.abs(d) < thr && (dx === null || Math.abs(d) < Math.abs(dx))) { dx = d; lx = { pos: cx, o }; } }));
            [o.y, o.y + o.h / 2, o.y + o.h].forEach((cy) => [y0, (y0 + y1) / 2, y1].forEach((ey) => { const d = cy - ey; if (Math.abs(d) < thr && (dy === null || Math.abs(d) < Math.abs(dy))) { dy = d; ly = { pos: cy, o }; } })); });
          if (dx !== null || dy !== null) pc.forEach((c) => { c.position = { x: c.position.x + (dx || 0), y: c.position.y + (dy || 0) }; });
          const g = []; const bx0 = x0 + (dx || 0), bx1 = x1 + (dx || 0), by0 = y0 + (dy || 0), by1 = y1 + (dy || 0);
          if (lx) g.push({ v: true, pos: lx.pos, a: Math.min(by0, lx.o.y) - 10, b: Math.max(by1, lx.o.y + lx.o.h) + 10 }); if (ly) g.push({ v: false, pos: ly.pos, a: Math.min(bx0, ly.o.x) - 10, b: Math.max(bx1, ly.o.x + ly.o.w) + 10 });
          setGuide((p) => (p.length === 0 && g.length === 0 ? p : g));
        }
      }
      setNodi((n) => {
        let nuovi = applyNodeChanges(ch, n); const gr = new Set();
        ch.forEach((c) => { if (c.type === 'select' && c.selected) { const nd = nuovi.find((x) => x.id === c.id); if (nd && nd.data.gruppo && gruppoAperto.current !== nd.data.gruppo) gr.add(nd.data.gruppo); } });
        if (gr.size) nuovi = nuovi.map((x) => (x.data.gruppo && gr.has(x.data.gruppo) && !x.selected ? Object.assign({}, x, { selected: true }) : x));
        return nuovi;
      });
      if (!ed) return;
      ch.forEach((c) => {
        if (c.type === 'position' && c.position) accoda(c.id, { x: Math.round(c.position.x), y: Math.round(c.position.y) }, c.dragging === false);
        if (c.type === 'dimensions' && c.dimensions && c.resizing !== undefined) accoda(c.id, { w: Math.round(c.dimensions.width), h: Math.round(c.dimensions.height) }, c.resizing === false);
      });
    }, [ed]);
    const onEdgesChange = useCallback((ch) => {
      const rimossi = ch.filter((c) => c.type === 'remove').map((c) => c.id);
      if (rimossi.length && ed) insieme(() => { rimossi.forEach((id) => M.connettori.elimina(id)); pulisciAncore(); });
      setArchi((e) => applyEdgeChanges(ch.filter((c) => c.type !== 'remove'), e));
    }, [ed]);

    /* ---------- connettori: creazione, riaggancio, estremità libere ---------- */
    const nuovoConn = (da, daH, a, aH, extra) => Object.assign({ id: U.uid(), da, a, daH, aH, testo: '' }, I.ultimoStile(), extra || {});
    const collega = (da, daH, a, aH) => { const e = nuovoConn(da, daH, a, aH); M.azione(() => M.connettori.crea(e)); return e.id; };
    const onConnect = useCallback((p) => { if (!ed || p.source === p.target) return; collega(p.source, p.sourceHandle, p.target, p.targetHandle); }, [ed]);
    const creaAncora = (p) => { const id = U.uid(); M.oggetti.crea({ id, tipo: 'ancora', x: Math.round(p.x - 6), y: Math.round(p.y - 6), w: 12, h: 12 }); return id; };
    const inizioLinea = useRef(null);
    const onConnectStart = (ev) => { const p = pos(ev); inizioLinea.current = { x: p.clientX, y: p.clientY }; };
    const oggettoSotto = (p) => { const el = document.elementFromPoint(p.clientX, p.clientY), nd = el && el.closest && el.closest('.react-flow__node'); return nd ? M.oggetti.leggi(nd.dataset.id) : null; };
    const aggiuntaRapida = (idNodo, idMan) => {
      const o = M.oggetti.leggi(idNodo); if (!o || !['postit', 'forma'].includes(o.tipo)) return;
      const d = { t: [0, -1], r: [1, 0], b: [0, 1], l: [-1, 0] }[idMan] || [1, 0], opp = { t: 'b', r: 'l', b: 't', l: 'r' }[idMan] || 'l';
      const n = Object.assign({}, o, { id: U.uid(), testo: '', zeno: undefined, gruppo: undefined, bloccato: undefined, autore: o.tipo === 'postit' ? io : undefined, x: o.x + d[0] * (o.w + 80), y: o.y + d[1] * (o.h + 80), z: I.maxZ(M) + 1 }); Object.keys(n).forEach((k) => { if (n[k] === undefined) delete n[k]; });
      const e = nuovoConn(o.id, idMan || 'r', n.id, opp); daSel.current = new Set([n.id]); M.azione(() => { M.oggetti.crea(n); M.connettori.crea(e); }); setModTesto(n.id);
    };
    const onConnectEnd = (ev, st) => {
      if (!ed || st.isValid || !st.fromNode) return;
      const p = pos(ev), i = inizioLinea.current || { x: p.clientX, y: p.clientY };
      if (Math.hypot(p.clientX - i.x, p.clientY - i.y) < 6) return aggiuntaRapida(st.fromNode.id, st.fromHandle && st.fromHandle.id);
      const sotto = oggettoSotto(p);
      if (sotto && sotto.id !== st.fromNode.id && !['cornice', 'ancora', 'disegno'].includes(sotto.tipo)) return void collega(st.fromNode.id, st.fromHandle.id, sotto.id, 'auto');
      const q = rf.screenToFlowPosition({ x: p.clientX, y: p.clientY }), fn = M.oggetti.leggi(st.fromNode.id) || { x: q.x, y: q.y, w: 0, h: 0 }, dx = q.x - (fn.x + fn.w / 2), dy = q.y - (fn.y + fn.h / 2);
      const hA = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'l' : 'r') : (dy > 0 ? 't' : 'b');
      M.azione(() => { const a = creaAncora(q); M.connettori.crea(nuovoConn(st.fromNode.id, st.fromHandle.id, a, hA)); });
    };
    const onReconnect = (vecchio, n) => { if (!ed) return; M.azione(() => M.connettori.aggiorna(vecchio.id, { da: n.source, a: n.target, daH: n.sourceHandle, aH: n.targetHandle })); riagganciato.current = vecchio.id; };
    const riagganciato = useRef(null);
    const onReconnectEnd = (ev, a, tipoMan, st) => {
      if (riagganciato.current === a.id) { riagganciato.current = null; return; }
      if (!ed || st.isValid) return; const p = pos(ev), sotto = oggettoSotto(p), q = rf.screenToFlowPosition({ x: p.clientX, y: p.clientY }), lato = tipoMan === 'source' ? 'da' : 'a';
      M.azione(() => { if (sotto && !['cornice', 'ancora', 'disegno'].includes(sotto.tipo) && sotto.id !== (lato === 'da' ? a.target : a.source)) M.connettori.aggiorna(a.id, { [lato]: sotto.id, [lato + 'H']: 'auto' }); else { const id = creaAncora(q); M.connettori.aggiorna(a.id, { [lato]: id, [lato + 'H']: 'l' }); } pulisciAncore(); });
    };
    const ancoreDi = useCallback((e) => [e.da, e.a].filter((id) => (M.oggetti.leggi(id) || {}).tipo === 'ancora'), [M]);
    const trascinaAncore = useCallback((ids, ev) => {
      if (ev.button !== 0) return; const s = { x: ev.clientX, y: ev.clientY }, p0 = ids.map((id) => M.oggetti.leggi(id)).filter((o) => o && !o.bloccato); let mosso = false; if (!p0.length) return;
      const mv = (e) => { const z = rf.getZoom(), dx = (e.clientX - s.x) / z, dy = (e.clientY - s.y) / z; if (!mosso && Math.hypot(e.clientX - s.x, e.clientY - s.y) < 4) return; if (!mosso) { mosso = true; M.inizioGesto(); } const np = {}; p0.forEach((q) => { np[q.id] = { x: Math.round(q.x + dx), y: Math.round(q.y + dy) }; accoda(q.id, np[q.id]); }); setNodi((ns) => ns.map((n) => (np[n.id] ? Object.assign({}, n, { position: np[n.id] }) : n))); };
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); if (mosso) scriviPendenti(); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up);
    }, [M]);

    /* ---------- trascinamento: cornici e gruppi portano con sé i contenuti ---------- */
    const trasc = useRef(null);
    const onNodeDragStart = useCallback((e, n, nodes) => {
      M.inizioGesto(); const ids = (nodes && nodes.length ? nodes : [n]).map((x) => x.id), acc = I.accompagnatori(M, ids);
      trasc.current = { da: Object.assign({}, n.position), l: acc.map((o) => ({ id: o.id, p: { x: o.x, y: o.y } })) };
      const dati = new Set(ids.concat(acc.map((o) => o.id))), v = vistaAttuale(), mx = v.w * 0.1, my = v.h * 0.1, cx = n.position.x, cy = n.position.y;
      guideRef.current = M.oggetti.tutti().filter((o) => !dati.has(o.id) && !['ancora', 'disegno'].includes(o.tipo) && o.x < v.x + v.w + mx && o.x + o.w > v.x - mx && o.y < v.y + v.h + my && o.y + o.h > v.y - my).sort((a1, b1) => Math.hypot(a1.x - cx, a1.y - cy) - Math.hypot(b1.x - cx, b1.y - cy)).slice(0, 150);
    }, [M]);
    const onNodeDrag = useCallback((e, n) => {
      const f = trasc.current; if (!f || !f.l.length) return;
      const dx = n.position.x - f.da.x, dy = n.position.y - f.da.y, np = {};
      f.l.forEach((x) => { np[x.id] = { x: Math.round(x.p.x + dx), y: Math.round(x.p.y + dy) }; accoda(x.id, np[x.id]); });
      setNodi((ns) => ns.map((x) => (np[x.id] ? Object.assign({}, x, { position: np[x.id] }) : x)));
    }, []);
    const onNodeDragStop = useCallback(() => { trasc.current = null; guideRef.current = null; setGuide([]); scriviPendenti(); }, []);

    /* ---------- aggiunta di oggetti ---------- */
    const centro = () => { const r = wrap.current.getBoundingClientRect(); return rf.screenToFlowPosition({ x: r.left + r.width / 2, y: r.top + r.height / 2 }); };
    const aggiungi = useCallback((tipo, extra, dove, senzaModifica) => {
      const base = Object.assign({}, BASI[tipo]); if (tipo === 'forma') base.forma = I.pref('ultimaForma', 'rett'); if (tipo === 'postit') base.autore = io;
      const o = Object.assign({ id: U.uid(), tipo }, base, extra || {}), c = dove || centro();
      o.x = Math.round(c.x - o.w / 2 + (dove ? 0 : (Math.random() * 30 - 15))); o.y = Math.round(c.y - o.h / 2 + (dove ? 0 : (Math.random() * 30 - 15)));
      o.z = tipo === 'cornice' ? 0 : I.maxZ(M) + 1; daSel.current = new Set([o.id]); M.azione(() => M.oggetti.crea(o));
      if (!senzaModifica && ['postit', 'testo', 'forma'].includes(tipo) && !(extra && extra.testo)) setModTesto(o.id);
      if (strumento !== 'seleziona') setStrumento('seleziona');
      return o.id;
    }, [M, strumento]);
    /* con più oggetti selezionati la cornice nasce attorno a loro, invece che al centro della vista */
    const aggiungiCornice = () => {
      const d = selOgg.filter((n) => n.type !== 'cornice').map((n) => n.data); if (d.length < 2) return aggiungi('cornice');
      const m = 30, x0 = Math.min(...d.map((o) => o.x)) - m, y0 = Math.min(...d.map((o) => o.y)) - m, w = Math.max(160, Math.max(...d.map((o) => o.x + o.w)) + m - x0), h = Math.max(120, Math.max(...d.map((o) => o.y + o.h)) + m - y0);
      return aggiungi('cornice', { w, h }, { x: x0 + w / 2, y: y0 + h / 2 });
    };
    const prossimoPostit = (id) => {
      const o = M.oggetti.leggi(id); if (!o) return;
      const catena = useRefCatena.current, x0 = catena && catena.id === id ? catena.x0 : o.x, libero = (x, y) => !M.oggetti.tutti().some((q) => q.tipo !== 'cornice' && q.tipo !== 'ancora' && x < q.x + q.w && x + o.w > q.x && y < q.y + q.h && y + o.h > q.y);
      let x = o.x + o.w + 20, y = o.y; if (!libero(x, y)) { x = x0; y = o.y + o.h + 20; }
      const n = Object.assign({}, o, { id: U.uid(), x, y, testo: '', zeno: undefined, gruppo: undefined, bloccato: undefined, autore: io, z: I.maxZ(M) + 1 }); Object.keys(n).forEach((k) => { if (n[k] === undefined) delete n[k]; });
      useRefCatena.current = { id: n.id, x0 }; daSel.current = new Set([n.id]); M.azione(() => M.oggetti.crea(n)); setModTesto(n.id);
    };
    const useRefCatena = useRef(null);
    const creaLinea = (spec) => {
      const c = centro(), [tipo, inizio, fine] = ID_LINEA[spec], id = U.uid(); let a1, a2; daSelArco.current = id; daSel.current = new Set();
      M.azione(() => { a1 = creaAncora({ x: c.x - 100, y: c.y }); a2 = creaAncora({ x: c.x + 100, y: c.y }); M.connettori.crea(Object.assign(nuovoConn(a1, 'r', a2, 'l'), { id, tipo, inizio, fine })); });
      I.salvaPref('stileConnettore', Object.assign({}, I.ultimoStile(), { tipo, inizio, fine }));
    };
    const aggiungiFile = async (f, dove, i) => {
      try {
        const p = dove ? { x: dove.x + (i || 0) * 24, y: dove.y + (i || 0) * 24 } : null;
        if (/^image\//.test(f.type)) { const r = await U.riduciImmagine(f, 1600), k = Math.min(1, 360 / Math.max(r.larghezza, r.altezza)); const fl = await D.file.carica(docId, r.dataUrl, f.name, f.type === 'image/png' ? 'image/png' : 'image/jpeg'); I.cacheFile[fl.id] = r.dataUrl; aggiungi('immagine', { file: fl.id, w: Math.round(r.larghezza * k), h: Math.round(r.altezza * k) }, p, true); }
        else { const du = await U.leggiDataUrl(f); const fl = await D.file.carica(docId, du, f.name, f.type || 'application/octet-stream'); aggiungi('allegato', { file: fl.id, nome: f.name, mime: f.type || 'application/octet-stream', dimensione: fl.dimensione }, p, true); }
      } catch (e) { UI.errore(e); }
    };
    const aggiungiLink = async (testo, dove) => {
      let u = testo; if (u == null) u = await UI.chiedi('Aggiungi un link', '', 'Indirizzo'); if (!u || !u.trim()) return; u = u.trim(); if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = 'https://' + u;
      /* l'indirizzo di una board o di un elemento di zeno diventa una scheda viva, se chi lo incolla la può aprire */
      const z = zm && N.Shell.leggiLink(u); if (z && z.app === 'zeno') try { const s = await D.zeno.schede(z.doc, z.obj ? [z.obj] : [], U.oggi()); if (!s.eliminato && (!z.obj || s.elementi[z.obj])) return void aggiungiScheda({ board: z.doc, elemento: z.obj || '' }, dove); } catch (e) { /* resta un link normale */ }
      try { const url = new URL(u); if (!/^https?:$/.test(url.protocol)) throw 0; aggiungi('link', { url: url.href, titolo: I.dominio(url.href) }, dove, true); } catch (e) { UI.toast('Indirizzo non valido: servono http o https', 'bad'); }
    };

    /* ---------- schede vive e invio a zeno ---------- */
    const aggiungiScheda = (x, dove) => aggiungi('scheda', x, dove, true);
    const daZeno = async () => { const x = await I.zeno.scegliScheda(); if (x) aggiungiScheda(x); };
    const mandaZeno = () => I.zeno.finestraInvio({ M, m: zm, docId, info, ids: selId });
    /* la forma a valori: un post-it al posto della scheda, con le stesse linee */
    const inPostit = (o) => { const t = I.zeno.inPostit(o, zm.schede); if (!t) return; const id = U.uid(); daSel.current = new Set([id]); M.azione(() => { M.oggetti.crea({ id, tipo: 'postit', x: o.x, y: o.y, w: 200, h: 140, colore: I.COLORI.giallo, testo: t, autore: io, z: o.z || 1 }); M.connettori.tutti().forEach((e) => { if (e.da === o.id || e.a === o.id) M.connettori.aggiorna(e.id, Object.assign({}, e.da === o.id ? { da: id } : {}, e.a === o.id ? { a: id } : {})); }); M.oggetti.elimina(o.id); }); };
    /* lavagna nata da zeno (gemella di una board, o di un'attività): il template scelto là si applica alla prima apertura */
    useEffect(() => {
      if (!ed || !zm || M.oggetti.mappa.size) return; let n = 0; const t = setInterval(async () => {
        if (M.oggetti.mappa.size || ++n > 100) return clearInterval(t); if (!conn.allineata()) return; clearInterval(t);
        try { const v = await D.documenti.avvio(docId); if (!v || M.oggetti.mappa.size) return; const [f, k] = String(v).split('/'), x = I.trovaTemplate(f, k); if (!x || x.famiglia.id === 'vuota') return; const c = I.istanzia(x.variante.fai(), 0, 0, U.uid, {}); M.doc.transact(() => { c.oggetti.forEach((o) => M.oggetti.crea(o)); c.connettori.forEach((e) => M.connettori.crea(e)); }, 'legame'); setTimeout(() => rf.fitView({ duration: I.dur(300), padding: 0.15 }), 120); } catch (e) { /* resta la lavagna vuota */ }
      }, 300); return () => clearInterval(t);
    }, []);

    /* ---------- timer, votazione, reazioni ---------- */
    const sessione = (fn) => M.doc.transact(fn, 'sessione');
    const timerA = useMemo(() => ({
      avvia: (m) => sessione(() => M.sessione.set('timer', { fine: I.adesso() + m * 60000, resto: null, durata: m * 60000, da: io })),
      pausa: () => sessione(() => { const t = I.sessioneValida(M.sessione).timer; if (t && t.fine) M.sessione.set('timer', Object.assign({}, t, { fine: null, resto: Math.max(0, t.fine - I.adesso()) })); }),
      riprendi: () => sessione(() => { const t = I.sessioneValida(M.sessione).timer; if (t && !t.fine) M.sessione.set('timer', Object.assign({}, t, { fine: I.adesso() + t.resto, resto: null })); }),
      piuUno: () => sessione(() => { const t = I.sessioneValida(M.sessione).timer; if (t) M.sessione.set('timer', t.fine ? Object.assign({}, t, { fine: t.fine + 60000 }) : Object.assign({}, t, { resto: t.resto + 60000 })); }),
      ferma: () => sessione(() => M.sessione.delete('timer'))
    }), [M]);
    const nSessione = () => Array.from(M.sessione.keys()).filter((k) => k.indexOf('finito|') === 0);
    const avviaVoto = async () => {
      if (!ed || voto) return; const r = await I.modaleVoto(); if (!r) return; if (r.azzera) M.azzeraVoti();
      sessione(() => { nSessione().forEach((k) => M.sessione.delete(k)); M.sessione.delete('votoRisultati'); M.sessione.set('voto', { id: U.uid(), da: io, stato: 'attiva', votiPerPersona: r.votiPerPersona, tipi: r.tipi, anonima: r.anonima, fine: r.durata ? I.adesso() + r.durata * 60000 : null, avviata: U.ora(), chiusa: null }); });
      setPann(null);
    };
    const terminaVoto = () => {
      const v = I.sessioneValida(M.sessione).voto; if (!v || v.stato !== 'attiva') return; const iv = M.indiceVoti(), part = new Set(); Object.keys(iv).forEach((k) => iv[k].forEach((u) => part.add(u)));
      sessione(() => { M.sessione.set('votoRisultati', { il: U.ora(), partecipanti: part.size, totale: Object.keys(iv).reduce((s, k) => s + iv[k].length, 0), classifica: I.classifica(M, iv) }); M.sessione.set('voto', Object.assign({}, v, { stato: 'chiusa', chiusa: U.ora() })); });
    };
    const vota = (id) => {
      if (!ed || !voto) return; const o = M.oggetti.leggi(id); if (!o) return;
      if (['ancora', 'disegno'].includes(o.tipo) || (voto.tipi === 'postit' && o.tipo !== 'postit')) return UI.toast('In questa votazione si votano solo i post-it');
      const mio = (voti[id] || []).includes(io);
      if (!mio && voto.votiPerPersona && Object.keys(voti).filter((k) => voti[k].includes(io)).length >= voto.votiPerPersona) return UI.toast('Hai usato tutti i voti: togline uno per votare altro');
      M.vota(id, io, !mio);
    };
    useEffect(() => {
      if (!voto || !voto.fine) return; let t2 = null;
      const t = setInterval(() => { if (!ed || I.adesso() < voto.fine) return; clearInterval(t); if (voto.da === io) terminaVoto(); else t2 = setTimeout(() => { const v = I.sessioneValida(M.sessione).voto; if (v && v.stato === 'attiva') terminaVoto(); }, 1000 + Math.random() * 2000); }, 1000);
      return () => { clearInterval(t); clearTimeout(t2); };
    }, [voto && voto.id]);
    const ultimaReaz = useRef(0);
    const reagisci = (e) => { const ora = Date.now(); if (osp || ora - ultimaReaz.current < 300) return; ultimaReaz.current = ora; const p = ultimoCursore.current || centro(); pubblica('reazione', { id: U.uid(), e, x: p.x, y: p.y }); setTimeout(() => pubblica('reazione', null), 3000); };
    const rispondi = (id, v) => ed && M.doc.transact(() => { if (v == null) M.risposte.delete(id + '|' + io); else M.risposte.set(id + '|' + io, v); }, 'voto');

    /* ---------- appunti, duplica, ordine ---------- */
    const selezionaId = (ids) => { const s = new Set(ids); setNodi((ns) => ns.map((n) => (n.selected === s.has(n.id) ? n : Object.assign({}, n, { selected: !n.selected })))); };
    /* stesso tipo e stesso colore (o stessa emoji) degli oggetti selezionati */
    const simili = () => {
      const chiave = (n) => n.type + '|' + (n.data.colore || '') + '|' + (n.data.emoji || ''), k = new Set(selOgg.map(chiave)); if (!k.size) return;
      const ids = nodi.filter((n) => n.type !== 'ancora' && k.has(chiave(n))).map((n) => n.id); gruppoAperto.current = null; selezionaId(ids);
      if (ids.length <= selOgg.length) UI.toast('Non ci sono altri oggetti simili');
    };
    const selezionaTutto = () => { const ids = nodi.filter((n) => n.type !== 'ancora').map((n) => n.id); selezionaId(ids); };
    /* copiare porta il contenuto fuori dalla lavagna (appunti di sistema e appunti di iris): vale come esportare, quindi l'ospite non copia */
    const copia = (taglia, ev) => {
      if (!puoEsportare || !selId.length) return false; const a = I.scriviAppunti(I.raccogli(M, selId), docId);
      try { if (ev && ev.clipboardData) { const v = I.versioniAppunti(a); ev.clipboardData.setData('text/plain', v.testo || 'iris-appunti:' + a.id); ev.clipboardData.setData('text/html', v.html); ev.preventDefault(); } else if (navigator.clipboard) navigator.clipboard.writeText('iris-appunti:' + a.id).catch(() => {}); } catch (e) { /* */ }
      if (taglia && ed) elimina(selId, true); else UI.toast('Copiato'); return true;
    };
    const incollaInterno = async (p) => { const a = I.leggiAppunti(); if (!a || !ed) return; const ids = await I.incollaContenuto({ M, docId }, a, p || ultimoCursore.current); if (ids.length) { daSel.current = new Set(ids); setNodi((ns) => ns.map((n) => (n.selected ? Object.assign({}, n, { selected: false }) : n))); setTimeout(() => selezionaId(ids), 30); } };
    const duplica = async () => { if (!ed || !selId.length) return; const a = Object.assign({}, I.scriviAppunti(I.raccogli(M, selId), docId)); const ids = await I.incollaContenuto({ M, docId }, a, null); if (ids.length) setTimeout(() => selezionaId(ids), 30); };
    const bloccaSblocca = () => { const ids = selId.filter((id) => (M.oggetti.leggi(id) || {}).tipo !== 'ancora'); const tutti = ids.every((id) => (M.oggetti.leggi(id) || {}).bloccato); I.blocca(M, ids, !tutti); };
    const muovi = (d) => {
      const base = selId.filter((id) => { const o = M.oggetti.leggi(id); return o && !o.bloccato; }), tutti = base.concat(I.accompagnatori(M, base).map((o) => o.id)); if (!tutti.length) return;
      const ora = Date.now(); if (ora - ultimoMuovi.current > 800) M.inizioGesto(); ultimoMuovi.current = ora;
      M.gesto(() => tutti.forEach((id) => { const o = M.oggetti.leggi(id); M.oggetti.aggiorna(id, { x: o.x + d[0], y: o.y + d[1] }); }), 'azione');
    };
    const ultimoMuovi = useRef(0);
    const modificaTesto = () => { if (selOgg.length !== 1) return false; const o = selOgg[0].data; if (o.bloccato || !['postit', 'testo', 'forma', 'cornice', 'link'].includes(o.tipo)) return false; setModTesto(o.id); return true; };
    const zoom = (f, a) => { if (a) rf.zoomTo(a, { duration: I.dur(150) }); else if (f > 1) rf.zoomIn({ duration: I.dur(150) }); else rf.zoomOut({ duration: I.dur(150) }); };
    const adatta = (conSel) => { if (conSel && selOgg.length) inquadra(selId, { padding: 0.3, maxZoom: 2 }); else rf.fitView({ duration: I.dur(300), padding: 0.15 }); };
    const esc = () => {
      if (pres) return; gruppoAperto.current = null; if (multi) { setMulti(false); store.setState({ multiSelectionActive: false }); } if (strumento !== 'seleziona') setStrumento('seleziona');
      setNodi((ns) => ns.map((n) => (n.selected ? Object.assign({}, n, { selected: false }) : n))); setArchi((es) => es.map((e) => (e.selected ? Object.assign({}, e, { selected: false }) : e)));
    };
    const menuAltro = (ancora) => { const v = I.vociMenu(api, true).concat(selOgg.length > 1 && ed ? ['-', { testo: 'Salva come template', ico: 'grid', fai: salvaTemplate }] : []); UI.menu(ancora, v, { destra: true }); };
    const salvaTemplate = async () => {
      const nome = await UI.chiedi('Salva come template', '', 'Nome'); if (!nome || !nome.trim()) return;
      const c = I.raccogli(M, selId); const fuori = ['immagine', 'allegato', 'scheda'], senza = c.oggetti.filter((o) => fuori.includes(o.tipo)); let ogg = c.oggetti.filter((o) => !fuori.includes(o.tipo)); if (senza.length) UI.toast('Immagini, allegati e schede di zeno non vengono salvati nel template');
      if (!ogg.length) return; const x0 = Math.min(...ogg.map((o) => o.x)), y0 = Math.min(...ogg.map((o) => o.y)), ids = new Set(ogg.map((o) => o.id));
      ogg = ogg.map((o) => { const n = Object.assign({}, o, { x: o.x - x0, y: o.y - y0 }); delete n.voti; delete n.zeno; return n; });
      await I.salvaMioTemplate({ id: U.uid(), nome: nome.trim(), creato: U.ora(), oggetti: ogg, connettori: c.connettori.filter((e) => ids.has(e.da) && ids.has(e.a)) }); UI.toast('Template salvato in "I miei template"');
    };
    const scorciatoie = () => I.mostraScorciatoie({ ed, copia: puoEsportare });
    const commentaSel = () => { if (puoCommentare && selId.length) { setPann('commenti'); setFocus({ id: selId[0], nuovo: true }); } };
    const api = {
      ed, puoCommentare, puoCopiare: puoEsportare, M, docId, io, annulla: () => M.um.undo(), ripeti: () => M.um.redo(), selezionaTutto, duplica, raggruppa: () => I.raggruppa(M, selId), separa: () => I.separa(M, selId), bloccaSblocca, cerca: () => setPann('cerca'), zoom, adatta, scorciatoie, esc,
      modificaTesto, ordine: (av) => I.ordina(M, selId, av), haSelezione: () => selId.length > 0, muovi, fermaSegui, strumento: (s) => { if (s === 'seleziona' || s === 'mano' || ed) setStrumento(s); }, aggiungi: (t) => (t === 'cornice' ? aggiungiCornice() : aggiungi(t)), linea: () => creaLinea('dritta'), simili,
      haAppunti: () => !!I.leggiAppunti(), copia: () => copia(false), taglia: () => copia(true), incolla: () => incollaInterno(), commenta: commentaSel, elimina: () => elimina(selId), inGruppo: () => selOgg.some((n) => n.data.gruppo), nSel: () => selOgg.length, tuttiBloccati: () => selOgg.length > 0 && selOgg.every((n) => n.data.bloccato),
      allinea: (m) => I.allinea(M, selId, m), distribuisci: (a) => I.distribuisci(M, selId, a), griglia: () => I.disponiInGriglia(M, selId), colora: (k) => M.azione(() => selOgg.forEach((n) => { if (n.data.colore && !n.data.bloccato && ['postit', 'forma'].includes(n.type)) M.oggetti.aggiorna(n.id, { colore: k }); })),
      blocca: (si) => I.blocca(M, selId, si), duplicaSel: duplica, menuAltro, mandaZeno: zm && ed ? mandaZeno : null, vociZeno: () => I.zeno.voci({ M, m: zm, ed, selId: selOgg.map((n) => n.id), schede: zn.schede, aggiorna, manda: mandaZeno, trasforma: inPostit }),
      /* le risposte non passano dall'annulla della lavagna: l'avviso offre di rimetterle (P9) */
      azzeraRisposte: (id) => {
        const prima = []; M.risposte.forEach((v, k) => { if (k.indexOf(id + '|') === 0) prima.push([k, v]); }); if (!prima.length) return UI.toast('Non ci sono risposte da azzerare');
        M.doc.transact(() => prima.forEach(([k]) => M.risposte.delete(k)), 'voto');
        UI.toast(prima.length === 1 ? '1 risposta azzerata' : prima.length + ' risposte azzerate', '', { testo: 'Annulla', fai: () => M.doc.transact(() => prima.forEach(([k, v]) => { if (!M.risposte.has(k)) M.risposte.set(k, v); }), 'voto') });
      }
    };
    const apiRef = useRef(api); apiRef.current = api;
    const [pile, setPile] = useState([false, false]);
    useEffect(() => { const um = M.um, ev = ['stack-item-added', 'stack-item-popped', 'stack-cleared'], f = () => { const a = um.undoStack.length > 0, b = um.redoStack.length > 0; setPile((p) => (p[0] === a && p[1] === b ? p : [a, b])); }; ev.forEach((e) => um.on(e, f)); f(); return () => ev.forEach((e) => um.off(e, f)); }, [M]);
    useEffect(() => { const h = I.tastiera({ get ed() { return apiRef.current.ed; }, annulla: () => apiRef.current.annulla(), ripeti: () => apiRef.current.ripeti(), selezionaTutto: () => apiRef.current.selezionaTutto(), duplica: () => apiRef.current.duplica(), separa: () => apiRef.current.separa(), raggruppa: () => apiRef.current.raggruppa(), bloccaSblocca: () => apiRef.current.bloccaSblocca(), cerca: () => apiRef.current.cerca(), zoom: (f, a) => apiRef.current.zoom(f, a), adatta: (s) => apiRef.current.adatta(s), scorciatoie: () => apiRef.current.scorciatoie(), esc: () => apiRef.current.esc(), modificaTesto: () => apiRef.current.modificaTesto(), ordine: (a) => apiRef.current.ordine(a), muovi: (d) => apiRef.current.muovi(d), haSelezione: () => apiRef.current.haSelezione(), fermaSegui: () => apiRef.current.fermaSegui(), strumento: (s) => apiRef.current.strumento(s), aggiungi: (t) => apiRef.current.aggiungi(t), linea: () => apiRef.current.linea() });
      const g = (e) => { if (apiRef.current && !document.querySelector('.react-flow__pane') ) return; h(e); };
      addEventListener('keydown', g); return () => removeEventListener('keydown', g); }, []);
    /* eventi del browser per gli appunti: copia, taglia e incolla anche da altre app (piano 161) */
    useEffect(() => {
      const ok = () => !I.fuocoInCampo() && !document.querySelector('.mfondo');
      const c1 = (e) => { if (ok() && puoEsportare) apiRef.current && copia(false, e); }, c2 = (e) => { if (ok() && ed) copia(true, e); };
      const p1 = (e) => {
        if (!ok() || !ed) return; const cd = e.clipboardData; if (!cd) return; const htmlTesto = cd.getData('text/html'), idA = I.idAppuntiDa(htmlTesto), a = I.leggiAppunti();
        if (idA && a && a.id === idA) { e.preventDefault(); return void incollaInterno(); }
        const files = Array.from(cd.files || []); const dove = ultimoCursore.current || centro();
        if (files.length) { e.preventDefault(); files.forEach((f, i) => aggiungiFile(f, dove, i)); return; }
        const t = (cd.getData('text/plain') || '').trim(); if (!t) return;
        if (/^iris-appunti:/.test(t) && a && 'iris-appunti:' + a.id === t) { e.preventDefault(); return void incollaInterno(); }
        e.preventDefault();
        if (/^https?:\/\/\S+$/i.test(t)) return void aggiungiLink(t, dove);
        const righe = t.split(/\r?\n/).filter((x) => x.trim()), lungo = t.length > 2000 ? 'Testo lungo: nel post-it ci sono i primi 2.000 caratteri' : '';
        if (righe.length >= 2 && righe.length <= 50) { const id = aggiungi('postit', { testo: t.slice(0, 2000) }, dove, true); UI.toast(lungo || 'Testo incollato in un post-it', '', { testo: 'Un post-it per riga', fai: () => { const x0 = dove.x - 400; if (righe.some((r) => r.trim().length > 500)) UI.toast('Le righe più lunghe sono state accorciate a 500 caratteri'); M.azione(() => { M.oggetti.elimina(id); righe.forEach((r, i) => M.oggetti.crea({ id: U.uid(), tipo: 'postit', x: Math.round(x0 + (i % 5) * 180), y: Math.round(dove.y - 70 + Math.floor(i / 5) * 160), w: 160, h: 140, testo: r.trim().slice(0, 500), colore: I.COLORI.giallo, z: I.maxZ(M) + 1 + i, autore: io })); }); } }); return; }
        aggiungi('postit', { testo: t.slice(0, 2000) }, dove, true); if (lungo) UI.toast(lungo);
      };
      document.addEventListener('copy', c1); document.addEventListener('cut', c2); document.addEventListener('paste', p1);
      return () => { document.removeEventListener('copy', c1); document.removeEventListener('cut', c2); document.removeEventListener('paste', p1); };
    }, [selId, ed]);

    /* ---------- penna, evidenziatore, gomma (piano 162-166, 393-397) ---------- */
    const tratto = useRef(null), anteprima = useRef(null), gomma = useRef(null);
    /* il tratto a mano libera non si allinea alla griglia, nemmeno quando è accesa: altrimenti penna ed evidenziatore escono a gradini. La gomma lavora sullo schermo */
    const puntoPenna = (e) => rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }, { snapToGrid: false });
    const penGiu = (e) => {
      if (!pennaAttiva || e.button !== 0 || !e.target.closest || !e.target.closest('.react-flow__renderer') || e.target.closest('.react-flow__panel')) return;
      e.preventDefault(); try { wrap.current.setPointerCapture(e.pointerId); } catch (er) { /* */ }
      if (strumento === 'gomma') { gomma.current = new Set(); cancella(e); return; }
      const p = puntoPenna(e); tratto.current = { pts: [[p.x, p.y]], evid: strumento === 'evid' };
    };
    const cancella = (e) => { document.elementsFromPoint(e.clientX, e.clientY).forEach((el) => { if (el.classList && el.classList.contains('presa')) { const nd = el.closest('.react-flow__node'); if (nd && !gomma.current.has(nd.dataset.id)) { gomma.current.add(nd.dataset.id); nd.classList.add('cancellando'); } } }); };
    const penMuovi = (e) => {
      if (gomma.current) return cancella(e);
      const t = tratto.current; if (!t) return; const p = puntoPenna(e), u = t.pts[t.pts.length - 1];
      if (t.pts.length >= 3000 || Math.hypot(p.x - u[0], p.y - u[1]) < 1.5 / rf.getZoom()) return; t.pts.push([p.x, p.y]);
      if (anteprima.current) anteprima.current.setAttribute('d', 'M' + t.pts.map((q) => q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join('L'));
    };
    const penSu = () => {
      if (gomma.current) { const ids = Array.from(gomma.current); gomma.current = null; document.querySelectorAll('.cancellando').forEach((n) => n.classList.remove('cancellando')); if (ids.length) elimina(ids, true); return; }
      const t = tratto.current; tratto.current = null; if (anteprima.current) anteprima.current.setAttribute('d', ''); if (!t) return;
      const sp = t.evid ? 16 : pen.spessore; let pts = t.pts.length < 2 ? [t.pts[0], [t.pts[0][0] + 0.1, t.pts[0][1]]] : I.semplificaTratto(t.pts, 0.75 / rf.getZoom());
      const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]), x = Math.min(...xs) - sp / 2, y = Math.min(...ys) - sp / 2, w = Math.max(Math.max(...xs) - Math.min(...xs) + sp, 1), h = Math.max(Math.max(...ys) - Math.min(...ys) + sp, 1);
      const o = { id: U.uid(), tipo: 'disegno', x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), w0: Math.round(w), h0: Math.round(h), punti: pts.map((q) => (q[0] - Math.round(x)).toFixed(1) + ',' + (q[1] - Math.round(y)).toFixed(1)).join(' '), colore: pen.colore, spessore: sp, opacita: t.evid ? 0.35 : 1, z: I.maxZ(M) + 1 };
      M.azione(() => M.oggetti.crea(o));
    };

    /* ---------- menu degli strumenti ---------- */
    const menuForme = (e) => { const p = UI.pop(e.currentTarget, '<div class="forme-griglia">' + I.FORME.map(([f, n]) => '<button class="bo" data-f="' + f + '" title="' + n + '" aria-label="' + n + '">' + I.iconaForma(f, 28, 20) + '</button>').join('') + '</div>', { noFocus: true }); latoBarra(e.currentTarget); p.onclick = (ev) => { const b = ev.target.closest('[data-f]'); if (b) { UI.chiudiPop(); I.salvaPref('ultimaForma', b.dataset.f); aggiungi('forma', { forma: b.dataset.f }); } }; };
    const menuLaterale = (e, voci) => { UI.menu(e.currentTarget, voci, { destra: false }); latoBarra(e.currentTarget); };
    const menuLinee = (e) => menuLaterale(e, [{ testo: 'Linea dritta', ico: 'line', fai: () => creaLinea('dritta') }, { testo: 'Freccia', ico: 'arrow', fai: () => creaLinea('freccia') }, { testo: 'Freccia doppia', ico: 'arrow', fai: () => creaLinea('doppia') }, { testo: 'Linea curva', ico: 'line', fai: () => creaLinea('curva') }, { testo: 'Connettore ortogonale', ico: 'line', fai: () => creaLinea('ortogonale') }]);
    const menuPenna = (e) => {
      const c = Object.values(I.TRATTI), nomi = Object.keys(I.TRATTI);
      const p = UI.pop(e.currentTarget, '<div class="menu"><button data-s="penna" class="' + (strumento === 'penna' ? 'on' : '') + '">' + UI.ico('pen') + '<span>Penna</span></button><button data-s="evid" class="' + (strumento === 'evid' ? 'on' : '') + '">' + UI.ico('highlight') + '<span>Evidenziatore</span></button><button data-s="gomma" class="' + (strumento === 'gomma' ? 'on' : '') + '">' + UI.ico('eraser') + '<span>Gomma</span></button><hr><div class="pen-col">' + c.map((k, i) => '<button class="cs' + (pen.colore === k ? ' on' : '') + '" data-c="' + k + '" style="background:' + I.vivo(k) + '" title="' + nomi[i] + '" aria-label="Colore ' + nomi[i] + '"></button>').join('') + '</div><div class="pen-sp">' + [2, 4, 8].map((k) => '<button class="btn sm' + (pen.spessore === k ? ' attivo' : '') + '" data-k="' + k + '">' + k + ' px</button>').join('') + '</div></div>', { noFocus: true }); latoBarra(e.currentTarget);
      p.onclick = (ev) => { const s = ev.target.closest('[data-s]'), cc = ev.target.closest('[data-c]'), kk = ev.target.closest('[data-k]'); if (s) { UI.chiudiPop(); setStrumento(s.dataset.s); } else if (cc) { const n = Object.assign({}, pen, { colore: cc.dataset.c }); setPen(n); I.salvaPref('penna', n); p.querySelectorAll('.cs').forEach((x) => x.classList.toggle('on', x === cc)); } else if (kk) { const n = Object.assign({}, pen, { spessore: +kk.dataset.k }); setPen(n); I.salvaPref('penna', n); p.querySelectorAll('[data-k]').forEach((x) => x.classList.toggle('attivo', x === kk)); } };
    };
    const menuAllega = (e) => menuLaterale(e, [{ testo: 'Immagine', ico: 'image', fai: async () => { const [f] = await U.scegliFile('image/*'); if (f) aggiungiFile(f, null, 0); } }, { testo: 'File', ico: 'file', fai: async () => { const fs = await U.scegliFile('', true); fs.forEach((f, i) => aggiungiFile(f, i ? (() => { const c = centro(); return { x: c.x + i * 24, y: c.y + i * 24 }; })() : null, 0)); } }, { testo: 'Link', ico: 'link', fai: () => aggiungiLink(null) }].concat(zm ? [{ testo: 'Da zeno', ico: 'table', fai: daZeno }] : []));
    const menuAltroStr = (e) => {
      const p = UI.pop(e.currentTarget, '<div class="menu"><button data-t="scala">' + UI.ico('sort') + '<span>Scala di opinione</span></button><hr><p class="tet">Emoji</p><div class="emoji-griglia">' + I.EMOJI.map((m) => '<button class="bo" data-e="' + m + '">' + m + '</button>').join('') + '</div></div>', { noFocus: true }); latoBarra(e.currentTarget);
      p.onclick = (ev) => { const m = ev.target.closest('[data-e]'), s = ev.target.closest('[data-t]'); if (m) { UI.chiudiPop(); aggiungi('emoji', { emoji: m.dataset.e }); } else if (s) { UI.chiudiPop(); aggiungi('scala'); } };
    };
    const menuTemplate = async () => { const r = await I.scegliTemplate({ modo: 'inserisci' }); if (r) inserisci(r); };
    const inserisci = (r) => {
      const t0 = I.istanzia(r.contenuto, 0, 0, U.uid, { contenitore: r.cornice ? r.nomeCornice : undefined }); if (!t0.oggetti.length) return;
      const minX = Math.min(...t0.oggetti.map((o) => o.x)), minY = Math.min(...t0.oggetti.map((o) => o.y)), maxX = Math.max(...t0.oggetti.map((o) => o.x + o.w)), maxY = Math.max(...t0.oggetti.map((o) => o.y + o.h));
      const c = centro(), dx = Math.round(c.x - (minX + maxX) / 2), dy = Math.round(c.y - (minY + maxY) / 2), z = I.maxZ(M);
      daSel.current = new Set(t0.oggetti.map((o) => o.id));
      M.azione(() => { t0.oggetti.forEach((o) => M.oggetti.crea(Object.assign({}, o, { x: o.x + dx, y: o.y + dy, z: o.tipo === 'cornice' ? 0 : z + (o.z || 1) }))); t0.connettori.forEach((e) => M.connettori.crea(e)); });
      setTimeout(() => rf.fitView({ nodes: t0.oggetti.map((o) => ({ id: o.id })), duration: I.dur(300), padding: 0.15 }), 80); UI.toast('Template inserito: trascinalo per spostarlo tutto insieme');
    };
    /* durante una votazione a voti nascosti nemmeno gli export mostrano i voti degli altri */
    const votiVisibili = () => { if (!(voto && voto.anonima)) return voti; const o = {}; Object.keys(voti).forEach((k) => { if (voti[k].includes(io)) o[k] = [io]; }); return o; };
    const menuEsporta = (e) => {
      if (!puoEsportare) return;
      const f = (formato, ambito, extra) => () => I.esporta(Object.assign({ M, wrap: wrap.current, info, formato, ambito }, extra || {}));
      const corn = selOgg.length === 1 && selOgg[0].type === 'cornice' ? selOgg[0].data : null;
      UI.menu(e.currentTarget, [{ testo: 'Lavagna intera in PNG', ico: 'image', fai: f('png', 'tutto') }, { testo: 'Lavagna intera in PDF', ico: 'file', fai: f('pdf', 'tutto') }, '-',
        { testo: 'Selezione in PNG', ico: 'image', disab: !selOgg.length, fai: f('png', 'selezione', { ids: selId }) },
        corn ? { testo: 'Cornice selezionata in PNG', ico: 'image', fai: f('png', 'cornice', { cornice: corn }) } : { testo: 'Per una cornice, selezionala prima', disab: true, fai: () => {} },
        corn ? { testo: 'Cornice selezionata in PDF', ico: 'file', fai: f('pdf', 'cornice', { cornice: corn }) } : null,
        { testo: 'Tutte le cornici in PDF, una per pagina', ico: 'file', disab: !cornici.length, fai: f('pdf', 'cornici', { cornici: cornici }) }, '-',
        { testo: 'Riepilogo in testo', ico: 'list', fai: () => I.esportaRiepilogo(M, votiVisibili(), info) }, { testo: 'Post-it in CSV', ico: 'table', fai: () => I.esportaCsv(M, votiVisibili(), info) }, { testo: 'Lavagna in un file (.json)', ico: 'down', fai: () => I.esportaFile(info, N.Shell.cfg.esportaContenuto).catch(UI.errore) }].filter(Boolean));
    };
    const menuVista = (e) => UI.menu(e.currentTarget, [
      { testo: 'Cerca nella lavagna', ico: 'search', fai: () => setPann('cerca') }, { testo: 'Cornici e presentazione', ico: 'frames', fai: () => setPann('cornici') }, '-',
      { testo: 'Mostra la griglia', ico: 'grid', attiva: griglia, fai: () => { I.salvaPref('griglia', !griglia); setGriglia(!griglia); } }, { testo: 'Mostra la minimappa', ico: 'image', attiva: mappa, fai: () => { I.salvaPref('mappa', !mappa); setMappa(!mappa); } },
      { testo: 'Mostra i cursori degli altri', ico: 'eye', attiva: mostraCursori, fai: () => { I.salvaPref('cursori', !mostraCursori); setMostraCursori(!mostraCursori); } }, { testo: 'Mostra gli autori dei post-it', ico: 'user', attiva: mostraAutori, fai: () => { I.salvaPref('autori', !mostraAutori); setMostraAutori(!mostraAutori); } },
      { testo: 'Suoni del timer', ico: 'timer', attiva: suoni, fai: () => { I.salvaPref('suoni', !suoni); setSuoni(!suoni); } }, { testo: 'Navigazione con il trackpad', ico: 'hand', attiva: nav === 'trackpad', fai: () => { const n = nav === 'mouse' ? 'trackpad' : 'mouse'; I.salvaPref('navigazione', n); setNav(n); } },
      D.modo === 'prova' && !osp ? { testo: 'Simula collaboratori (prova)', ico: 'users', attiva: simula, fai: () => setSimula(!simula) } : null, '-',
      { testo: 'Adatta allo schermo', ico: 'fit', fai: () => adatta(false) }, { testo: 'Scorciatoie da tastiera', ico: 'keyboard', fai: scorciatoie }].filter(Boolean));
    useEffect(() => {
      if (!simula) { if (I.simula) I.simula.ferma(); return; }
      const avvia = () => I.simula.avvia({ vista: vistaAttuale, visibili: () => { const v = vistaAttuale(); return M.oggetti.tutti().filter((o) => o.tipo !== 'ancora' && o.x < v.x + v.w && o.x + o.w > v.x && o.y < v.y + v.h && o.y + o.h > v.y).map((o) => o.id); } });
      if (I.simula) avvia(); else { const s = document.createElement('script'); s.src = 'js/simula.js'; s.onload = avvia; s.onerror = () => { UI.toast('Simulazione non disponibile', 'bad'); setSimula(false); }; document.body.appendChild(s); }
      return () => { if (I.simula) I.simula.ferma(); };
    }, [simula]);

    /* ---------- contesti ---------- */
    const f = useRef({}); f.current = { aggiorna, aggiornaArco, eliminaArco, ancoreDi, trascinaAncore, rispondi, prossimoPostit, caricaCommenti, fermo: (id) => !!zm && zm.fermo(id) };
    const ctx = useMemo(() => ({ ed, io, admin, ospite: osp, commenta: puoCommentare, esporta: puoEsportare, docId, aggiorna: (...a) => f.current.aggiorna(...a), aggiornaArco: (...a) => f.current.aggiornaArco(...a), eliminaArco: (...a) => f.current.eliminaArco(...a), ancoreDi: (e) => f.current.ancoreDi(e), trascinaAncore: (...a) => f.current.trascinaAncore(...a), rispondi: (...a) => f.current.rispondi(...a), prossimoPostit: (...a) => f.current.prossimoPostit(...a), fermo: (id) => f.current.fermo(id),
      apriCommenti: (id, nuovo) => { if (!puoCommentare) return; setPann('commenti'); setFocus({ id, nuovo: !!nuovo }); }, ricarica: () => f.current.caricaCommenti(), inizioGesto: () => M.inizioGesto(), chiudiModTesto: (id) => setModTesto((m) => (m === id ? null : m)), chiudiModArco: () => setModArco(null) }), [ed, io, admin, osp, puoCommentare, puoEsportare, docId, M]);
    const vivo = useMemo(() => ({ voto: !!voto, anonima: !!(voto && voto.anonima), voti, risposte, nCommenti, unArcoSel, modArco, modTesto, mostraAutori, schede: zn.schede, legami: zn.legami }), [voto, voti, risposte, nCommenti, unArcoSel, modArco, modTesto, mostraAutori, zn.schede, zn.legami]);

    /* ---------- gruppi selezionati: contorno tratteggiato ---------- */
    const contorni = useMemo(() => {
      const gs = new Set(selOgg.map((n) => n.data.gruppo).filter(Boolean)); if (!gs.size) return [];
      return Array.from(gs).map((g) => { const m = nodi.filter((n) => n.data.gruppo === g), w = (n) => n.width || 0, h = (n) => n.height || 0, x0 = Math.min(...m.map((n) => n.position.x)), y0 = Math.min(...m.map((n) => n.position.y)); return { x: x0, y: y0, w: Math.max(...m.map((n) => n.position.x + w(n))) - x0, h: Math.max(...m.map((n) => n.position.y + h(n))) - y0 }; });
    }, [nodi, selOgg]);

    /* i gestori passano da proxy stabili: se cambiassero a ogni render, React Flow ridisegnerebbe tutti i nodi a ogni movimento */
    const gest = useRef({}), proxy = useRef(null);
    gest.current = { onNodesChange, onEdgesChange, onConnect, onConnectStart, onConnectEnd, onReconnect, onReconnectEnd, onNodeDragStart, onNodeDrag, onNodeDragStop,
      onNodeClick: (e, n) => { if (voto) { e.stopPropagation(); vota(n.id); } else if (gruppoAperto.current && n.data.gruppo !== gruppoAperto.current) gruppoAperto.current = null; },
      onNodeDoubleClick: (e, n) => { if (n.data.gruppo && ed) gruppoAperto.current = n.data.gruppo; },
      onPaneClick: () => { gruppoAperto.current = null; if (multi) { setMulti(false); store.setState({ multiSelectionActive: false }); } },
      onNodeContextMenu: (e, n) => { e.preventDefault(); const apri = () => UI.menu(I.ancoraTemp(e.clientX, e.clientY), I.vociMenu(apiRef.current, true), { destra: false }); if (n.selected) return apri(); vaiOggettoSel(n.id); setTimeout(apri, 30); /* le voci dipendono da ciò che è selezionato */ },
      onSelectionContextMenu: (e) => { e.preventDefault(); UI.menu(I.ancoraTemp(e.clientX, e.clientY), I.vociMenu(api, true), { destra: false }); },
      onPaneContextMenu: (e) => { e.preventDefault(); UI.menu(I.ancoraTemp(e.clientX, e.clientY), I.vociMenu(api, false), { destra: false }); },
      onEdgeDoubleClick: (e, a) => { if (ed) setModArco(a.id); },
      onMoveStart: (ev) => { if (ev) setMuove(true); }, onMoveEnd: () => setMuove(false), onMove: (ev, vp) => pubblicaVista(vp) };
    if (!proxy.current) { proxy.current = {}; Object.keys(gest.current).forEach((k) => { proxy.current[k] = (...a) => gest.current[k](...a); }); }
    const G = proxy.current;
    const tipoLinea = useMemo(() => I.tipoLineaAnteprima(), [archi]);
    const barraUna = !voto && !pres && selOgg.length === 1 && sel.length === 1;
    const barraMulti = !voto && !pres && selOgg.length > 1;
    const miei = Object.keys(voti).filter((k) => voti[k].includes(io)).length;
    const vuota = !nodi.length;
    const striscia = !pres && !!zm && zn.legami.some((g) => (g.tipo === 'lavagna' || g.tipo === 'coppia') && g.lavagna.id === docId && !g.board.eliminato);
    const classeLav = 'lav' + (ed ? '' : ' sola') + (osp ? ' osp' : '') + (voto ? ' in-voto' : '') + (pann ? ' con-pann' : '') + (pres ? ' presenta' : '') + (pennaAttiva ? ' disegna' : '') + (strumento === 'mano' ? ' mano' : '') + (seguito ? ' seguendo' : '') + (riceve ? ' riceve' : '') + (archiSel.length ? ' con-arco-sel' : '') + (striscia ? ' con-striscia' : '');
    /* assistente: il pannello è del nucleo, qui c'è il pulsante e ciò che gli serve della lavagna */
    const conAss = !osp && !pres && !voto && conAssistente;
    const apriAss = (e) => N.Shell.apriAssistente(e.currentTarget, () => I.assistente({ M, m: zm, docId, info, ed, io, ids: () => selIdRef.current, centro, annulla: annullaSeUltima, mostra: (l) => { daSel.current = new Set(l); setTimeout(() => { rf.fitView({ nodes: l.map((id) => ({ id })), duration: I.dur(400), padding: 0.25, maxZoom: 1 }); }, 120); } }));
    porta.vai = vaiOggetto; porta.M = M; porta.ha = (id) => !!rf.getNode(id);
    return html`<${I.Ctx.Provider} value=${ctx}><${I.CtxVivo.Provider} value=${vivo}><div className=${classeLav} ref=${wrap} style=${seguito ? { '--col-seguito': seguito.colore } : undefined}
        onPointerDownCapture=${(e) => { if (seguito && !e.target.closest('.segui-pill')) fermaSegui(); penGiu(e); }} onPointerMove=${(e) => { muoviCursore(e); penMuovi(e); }} onPointerUp=${penSu} onPointerLeave=${() => pubblica('cursore', null)} onWheel=${() => { if (seguito) fermaSegui(); }}
        onDoubleClick=${(e) => { if (ed && !voto && !pennaAttiva && e.target.classList && e.target.classList.contains('react-flow__pane')) aggiungi('postit', null, rf.screenToFlowPosition({ x: e.clientX, y: e.clientY })); }}
        onDragOver=${(e) => { if (ed && e.dataTransfer && Array.from(e.dataTransfer.types).some((t) => t === 'Files' || t === 'iris/strumento')) { e.preventDefault(); if (!riceve) setRiceve(true); } }} onDragLeave=${(e) => { if (e.currentTarget === e.target || !e.currentTarget.contains(e.relatedTarget)) setRiceve(false); }}
        onDrop=${(e) => { setRiceve(false); if (!ed) return; const dove = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }); if (e.dataTransfer.getData('iris/strumento') === 'postit') { e.preventDefault(); aggiungi('postit', null, dove); return; } const fs = Array.from(e.dataTransfer.files || []); if (fs.length) { e.preventDefault(); fs.forEach((x, i) => aggiungiFile(x, dove, i)); } }}>
      <${ReactFlow} nodes=${nodi} edges=${archiVivi} nodeTypes=${I.TIPI} edgeTypes=${I.TIPI_ARCHI} onNodesChange=${G.onNodesChange} onEdgesChange=${G.onEdgesChange} onConnect=${G.onConnect} onConnectStart=${G.onConnectStart} onConnectEnd=${G.onConnectEnd}
        onReconnect=${G.onReconnect} onReconnectEnd=${G.onReconnectEnd} edgesReconnectable=${ed} connectOnClick=${false} connectionDragThreshold=${0} connectionRadius=${40} connectionLineType=${tipoLinea}
        onNodeDragStart=${G.onNodeDragStart} onNodeDrag=${G.onNodeDrag} onNodeDragStop=${G.onNodeDragStop}
        onNodeClick=${G.onNodeClick} onNodeDoubleClick=${G.onNodeDoubleClick} onPaneClick=${G.onPaneClick}
        onNodeContextMenu=${G.onNodeContextMenu} onSelectionContextMenu=${G.onSelectionContextMenu} onPaneContextMenu=${G.onPaneContextMenu}
        onEdgeDoubleClick=${ed ? G.onEdgeDoubleClick : undefined}
        onMoveStart=${G.onMoveStart} onMoveEnd=${G.onMoveEnd} onMove=${G.onMove}
        connectionMode=${ConnectionMode.Loose} nodesDraggable=${ed && !voto && !pennaAttiva} nodesConnectable=${ed && !voto && !pennaAttiva} elementsSelectable=${!pennaAttiva} deleteKeyCode=${ed ? CANC : null}
        panOnDrag=${pennaAttiva ? PAN_DX : (mano ? true : PAN_DX)} selectionOnDrag=${!mano && !pennaAttiva} selectionMode=${SelectionMode.Full} selectionKeyCode=${mano && !pennaAttiva ? 'Shift' : null} multiSelectionKeyCode=${MULTI} panActivationKeyCode="Space"
        zoomOnScroll=${nav === 'mouse'} panOnScroll=${nav === 'trackpad'} zoomOnDoubleClick=${false} elevateNodesOnSelect=${false} minZoom=${0.1} maxZoom=${3} fitView=${true} fitViewOptions=${FIT} proOptions=${PRO}
        snapToGrid=${griglia} snapGrid=${GRID}>
        ${griglia ? html`<${Background} gap=${20} size=${1.2} />` : null}
        ${mappa ? html`<${MiniMap} pannable=${true} zoomable=${true} nodeColor=${(n) => n.data.colore || '#C9D1D3'} />` : null}
        <${I.BarraZoom} a=${{ cornici: () => setPann(pann === 'cornici' ? null : 'cornici'), zoom, adatta, scorciatoie }} pannCornici=${pann === 'cornici'} />
        <${I.Strato} awareness=${awareness} M=${M} mostra=${mostraCursori} contorni=${contorni} muove=${muove} guide=${guide} lampo=${lampo} vaiDa=${vaiDa} />
        ${pennaAttiva ? html`<${ViewportPortal}><svg className="pen-anteprima" style=${{ position: 'absolute', left: 0, top: 0, overflow: 'visible', pointerEvents: 'none' }}><path ref=${anteprima} d="" fill="none" style=${{ stroke: I.vivo(pen.colore) }} strokeWidth=${strumento === 'evid' ? 16 : pen.spessore} strokeLinecap="round" strokeLinejoin="round" opacity=${strumento === 'evid' ? 0.35 : 1} /></svg><//>` : null}
        ${barraUna ? html`<${I.BarraOggetto} n=${sel[0]} a=${{ duplica, elimina: () => elimina(selId), blocca: (s) => I.blocca(M, selId, s), azzeraRisposte: api.azzeraRisposte, menuAltro, mandaZeno: api.mandaZeno }} />` : null}
        ${barraMulti ? html`<${I.BarraSelezione} ids=${selOgg.map((n) => n.id)} nOggetti=${selOgg.length} raggruppati=${selOgg.some((n) => n.data.gruppo)} bloccati=${api.tuttiBloccati()} colori=${selOgg.some((n) => ['postit', 'forma'].includes(n.type))} a=${Object.assign({}, api, { commenta: commentaSel, elimina: () => elimina(selId) })} />` : null}
      <//>
      ${ed && !pres ? html`<div className="strumenti" role="toolbar" aria-label="Strumenti">
        <button className=${strumento === 'seleziona' ? 'on' : ''} title="Seleziona (V)" aria-label="Seleziona" onClick=${() => setStrumento('seleziona')}><${Ico} n="pointer" /><small>Seleziona</small></button>
        <button className=${strumento === 'mano' ? 'on' : ''} title="Mano (H)" aria-label="Mano" onClick=${() => setStrumento('mano')}><${Ico} n="hand" /><small>Mano</small></button>
        ${tocco ? html`<button className=${multi ? 'on' : ''} title="Più oggetti: ogni tocco aggiunge alla selezione" aria-label="Più oggetti" onClick=${() => { store.setState({ multiSelectionActive: !multi }); setMulti(!multi); }}><${Ico} n="check" /><small>Più</small></button>` : null}
        <hr /><button title="Template" aria-label="Template" onClick=${menuTemplate}><${Ico} n="grid" /><small>Template</small></button>
        <button title="Post-it (N)" aria-label="Post-it" draggable=${true} onDragStart=${(e) => { e.dataTransfer.setData('iris/strumento', 'postit'); }} onClick=${() => aggiungi('postit')}><span className="tpost" /><small>Post-it</small></button>
        <button title="Testo (T)" aria-label="Testo" onClick=${() => aggiungi('testo')}><b className="ttxt">T</b><small>Testo</small></button>
        <button title="Forme (S)" aria-label="Forme" data-pop="" onClick=${menuForme}><span className="tforma" /><small>Forme</small></button>
        <button title="Linee (L)" aria-label="Linee" data-pop="" onClick=${menuLinee}><${Ico} n="line" /><small>Linee</small></button>
        <button className=${pennaAttiva ? 'on' : ''} title="Penna (P)" aria-label="Penna" data-pop="" onClick=${menuPenna}><${Ico} n=${strumento === 'evid' ? 'highlight' : strumento === 'gomma' ? 'eraser' : 'pen'} /><small>Penna</small></button>
        <button title=${selOgg.length > 1 ? 'Cornice attorno alla selezione (F)' : 'Cornice (F)'} aria-label="Cornice" onClick=${aggiungiCornice}><span className="tcorn" /><small>Cornice</small></button>
        <button title="Allega" aria-label="Allega" data-pop="" onClick=${menuAllega}><${Ico} n="attach" /><small>Allega</small></button>
        <button title="Altro" aria-label="Altro" data-pop="" onClick=${menuAltroStr}><${Ico} n="more" /><small>Altro</small></button>
        <hr /><button title="Annulla (Ctrl+Z)" aria-label="Annulla" disabled=${!pile[0]} onClick=${() => M.um.undo()}><${Ico} n="undo" /><small>Annulla</small></button>
        <button title="Ripeti (Ctrl+Maiusc+Z)" aria-label="Ripeti" disabled=${!pile[1]} onClick=${() => M.um.redo()}><${Ico} n="redo" /><small>Ripeti</small></button><span className="si"><${Info} id="strumenti" /></span></div>` : null}
      ${striscia ? html`<${I.StrisciaZeno} legami=${zn.legami} schede=${zn.schede} docId=${docId} ed=${ed} m=${zm} />` : null}
      <div className="azlav">
        <${I.Presenza} awareness=${awareness} a=${{ ed, segui, vaiDa, portaTutti, smettiRichiamo: () => pubblica('richiamo', null) }} />
        <${I.Timer} timer=${sess.timer} ed=${ed} a=${timerA} />${osp ? null : html`<${I.MenuReazioni} reagisci=${reagisci} />`}
        ${ed ? html`<button className=${'btn sm' + (voto ? ' attivo' : '')} onClick=${() => (voto ? setPann('voti') : (sess.risultati && pann !== 'voti' ? setPann('voti') : avviaVoto()))}><${Ico} n="star" /><span className="solo-l">${voto ? 'Votazione attiva' : 'Vota'}</span></button>` : (sess.risultati || voto ? html`<button className="btn sm" onClick=${() => setPann('voti')}><${Ico} n="star" /><span className="solo-l">Voti</span></button>` : null)}
        ${puoCommentare ? html`<button className=${'btn sm' + (pann === 'commenti' ? ' attivo' : '')} onClick=${() => { setPann(pann === 'commenti' ? null : 'commenti'); setFocus(null); }}><${Ico} n="chat" /><span className="solo-l">Commenti</span>${commenti.filter((x) => !x.risolto).length ? html`<span className="cnt">${commenti.filter((x) => !x.risolto).length}</span>` : null}</button>` : null}
        ${osp ? null : html`<button className=${'btn sm' + (pann === 'versioni' ? ' attivo' : '')} onClick=${() => setPann(pann === 'versioni' ? null : 'versioni')}><${Ico} n="clock" /><span className="solo-l">Versioni</span></button>`}
        ${ed && zm ? html`<button className="btn sm da-zeno" title="Inserisci da zeno" onClick=${daZeno}><span dangerouslySetInnerHTML=${{ __html: N.Insieme.marchio('zeno') }} /><span className="solo-l">Inserisci da zeno</span></button>` : null}
        ${conAss ? html`<button className="btn sm con-ass" title="Assistente" onClick=${apriAss}><${Ico} n="spark" /><span className="solo-l">Assistente</span></button>` : null}
        <button className="btn sm" onClick=${avviaPres} title="Presenta"><${Ico} n="play" /><span className="solo-l">Presenta</span></button>
        ${puoEsportare ? html`<button className="btn sm" data-pop="" onClick=${menuEsporta}><${Ico} n="down" /><span className="solo-l">Esporta</span></button>` : null}
        <button className="ib0" data-pop="" title="Vista" aria-label="Vista" onClick=${menuVista}><${Ico} n="menu" /></button><${Info} id="lavagna" />
      </div>
      ${seguito ? html`<div className="segui-pill" style=${{ borderColor: seguito.colore }}><span className="sp-tx">Stai seguendo ${seguito.nome}</span> <button className="btn sm" onClick=${fermaSegui}>Smetti</button></div>` : null}
      <${I.PillolaPresentatore} awareness=${awareness} nascosta=${!!pres || !!seguito} segui=${segui} />
      ${riceve ? html`<div className="drop-msg">Rilascia per aggiungere</div>` : null}
      ${colleg !== 'pronta' && !pres ? html`<div className=${'stato-osp' + (vuota ? ' centro' : '')} role="status">${colleg === 'pieno' ? html`<p><b>Troppe persone stanno leggendo questa lavagna con il link.</b> ${vuota ? 'Appena si libera un posto si apre da sola.' : 'Quello che vedi può non essere aggiornato: appena si libera un posto riprende da sola.'}</p><button className="btn sm" onClick=${() => location.reload()}>Riprova ora</button>`
        : colleg === 'collego' ? html`<p>Collego la lavagna...</p>` : html`<p><b>Collegamento interrotto.</b> ${vuota ? 'La lavagna si apre appena torna.' : 'Quello che vedi può non essere aggiornato: riprende da sola appena torna.'}</p>`}</div>` : null}
      ${vuota && !pres && colleg === 'pronta' ? html`<div className="suggerimento">${ed ? html`<p>${(tocco ? 'Tocca due volte la lavagna' : 'Doppio clic sulla lavagna') + ' per un post-it, oppure scegli uno strumento o un template dalla barra.'}</p><div className="sug-az"><button className="btn sm" onClick=${() => aggiungi('postit')}>Scrivi la prima idea</button></div>` : 'La lavagna è vuota: quando qualcuno aggiunge qualcosa lo vedi comparire qui.'}</div>` : null}
      ${voto ? html`<${I.BandaVoto} voto=${voto} miei=${miei} awareness=${awareness} finiti=${sess.finiti} io=${io} ed=${ed} puoGestire=${ed && (voto.da === io || admin)} a=${{ hoFinito: () => sessione(() => M.sessione.set('finito|' + io, voto.id)), termina: terminaVoto }} />` : null}
      ${pres ? html`<${I.BarraPresentazione} i=${pres.i} n=${pres.lista.length} avanti=${() => vaiPres(1)} indietro=${() => vaiPres(-1)} esci=${esciPres} />` : null}
      ${pann === 'commenti' && puoCommentare ? html`<${I.PannelloCommenti} commenti=${commenti} M=${M} focus=${focus} setFocus=${setFocus} docId=${docId} vai=${vaiOggetto} chiudi=${() => setPann(null)} />` : null}
      ${pann === 'voti' ? html`<${I.PannelloVoti} voto=${sess.voto} risultati=${sess.risultati} voti=${voti} M=${M} ed=${ed} admin=${admin} vai=${vaiOggetto} nuova=${avviaVoto} azzera=${async () => { if (await UI.conferma('Azzera i voti', 'Tutti i voti su tutti gli oggetti verranno tolti.', 'Azzera', true)) M.azzeraVoti(); }} chiudi=${() => setPann(null)} invio=${zm ? { m: zm, docId, info } : null} />` : null}
      ${pann === 'versioni' && !osp ? html`<${I.PannelloVersioni} docId=${docId} ed=${ed} salva=${salvaVersione} ripristina=${ripristina} chiudi=${() => setPann(null)} />` : null}
      ${pann === 'cornici' ? html`<${I.PannelloCornici} cornici=${cornici} ed=${ed} vai=${(f) => { vaiOggetto(f.id); }} presenta=${avviaPres} sposta=${(i, d) => { const l = cornici.slice(), x = l.splice(i, 1)[0]; l.splice(i + d, 0, x); M.azione(() => l.forEach((f, k) => M.oggetti.aggiorna(f.id, { ordine: k + 1 }))); }} chiudi=${() => setPann(null)} />` : null}
      ${pann === 'cerca' ? html`<${I.PannelloCerca} M=${M} vai=${(r) => { if (r.tipo === 'o') vaiOggetto(r.id); else { const e = M.connettori.leggi(r.id); if (e) inquadra([e.da, e.a]); } }} chiudi=${() => setPann(null)} />` : null}
    </div><//><//>`;
    function vaiOggettoSel(id) { setNodi((ns) => ns.map((x) => (x.selected === (x.id === id) ? x : Object.assign({}, x, { selected: x.id === id })))); }
  }

  I.apriLavagna = async function (info, el) {
    el.innerHTML = '<div class="iris-root"><div class="boot"><p>Apro la lavagna...</p></div></div>';
    const conn = await D.iris.apri(info.id);
    const box = el.querySelector('.iris-root'); box.innerHTML = '';
    const root = L.ReactDOMClient.createRoot(box);
    const porta = I.aperta = {}; let via = false; /* la lavagna aperta, a disposizione anche delle prove */
    root.render(html`<${ReactFlowProvider}><${Lavagna} conn=${conn} info=${info} porta=${porta} /><//>`);
    /* alla chiusura l'anteprima per la pagina iniziale segue il contenuto (piano 377); resta sul dispositivo */
    const anteprima = () => { try { const c = I.modello(conn.doc, { senzaUndo: true }).contenuto(), k = 'ianteprima:' + info.id; (c.oggetti.length ? N.KV.set(k, I.anteprima(c, 160, 100)) : N.KV.del(k)).catch(() => {}); } catch (e) { /* l'anteprima è un di più */ } };
    /* chi legge con un link non ha una pagina iniziale: della lavagna non gli resta nulla sul dispositivo. I menu aperti si chiudono con la lavagna */
    return {
      /* oggetto indicato dall'indirizzo: può arrivare dopo l'apertura, quando la lavagna finisce di caricarsi */
      vai(id) { let n = 0; const f = () => { if (via) return; if (porta.ha && porta.ha(id)) return setTimeout(() => { if (!via) porta.vai(id); }, 150); if (++n < 40) setTimeout(f, 200); else UI.toast('Questo oggetto non c\'è più sulla lavagna'); }; f(); },
      chiudi() { via = true; UI.chiudiPop(); if (!N.Shell.permessi(info).ospite) anteprima(); root.unmount(); conn.chiudi(); } };
  };
})(window.N = window.N || {});
