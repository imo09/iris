/* iris - collegamenti con zeno: "Manda a zeno" (post-it e voti), post-it collegati, schede vive, lavagna collegata e board gemella.
   Un oggetto della lavagna porta con sé solo il riferimento all'attività: zeno: { board, elemento, legame?, owner?, scade?, via? }. Con
   `legame` è collegato: il testo è il nome dell'attività e si scrive in zeno, stato, owner e scadenza si leggono ogni volta e non si copiano.
   Senza `legame` dice solo da dove viene la copia. I legami veri stanno sul server (D.legami), con le regole di accesso: qui si leggono.
   Le scritture di questo modulo hanno origine 'legame': arrivano agli altri ma non entrano in Annulla */
(function (N) {
  'use strict';
  const I = N.I, L = window.IrisLib, React = L.React, html = I.html, U = N.U, UI = N.UI, D = N.D, esc = U.esc;
  const { useState, useEffect, useMemo, useContext, memo } = React;
  const Zn = I.zeno = {};
  /* oggetti che si possono mandare a zeno, e quelli il cui testo segue l'attività collegata */
  const MANDABILI = ['postit', 'testo', 'forma', 'link', 'allegato'], TESTO = ['postit', 'testo', 'forma'], CANALI = 8, OGNI = 60000;
  /* il nome di un'attività sta su una riga: gli a capo del post-it diventano spazi (il post-it li tiene finché il nome non cambia in zeno) */
  const unaRiga = Zn.unaRiga = (t) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim();
  const NOME_MAX = 200, breve = (t, n) => (t.length > n ? t.slice(0, n - 3).trim() + '...' : t);
    /* il testo di un oggetto come nome di un'attività: una riga, al massimo 200 caratteri. È l'unico modo in cui i due si confrontano: un testo più
     lungo del nome non è "diverso" finché l'attività non cambia nome */
  const nomeDa = Zn.nomeDa = (t) => breve(unaRiga(t), NOME_MAX);
  const voce = (n, uno, tanti) => (n === 1 ? '1 ' + uno : n + ' ' + tanti);
  /* il catalogo dei modelli di zeno si carica solo quando serve creare una board */
  Zn.modelli = () => N.Shell.carica('nucleo/modelli.js').then(() => N.Z);
  Zn.scadenza = (iso, ritardo) => { if (!iso) return ''; const g = Math.round((new Date(iso + 'T12:00:00') - new Date(U.oggi() + 'T12:00:00')) / 86400000); return g === 0 ? 'scade oggi' : g > 0 || !ritardo ? U.data(iso) : g === -1 ? 'scaduto ieri' : 'scaduto il ' + U.data(iso); };

  /* ---------- il motore: una lavagna aperta, i suoi legami, le board che guarda ---------- */
  function motore({ M, conn, docId, ed, dico }) {
    const schede = {}, giri = {}, inCorso = {}, inVolo = new Map(), canali = {}; let vivo = true, legami = null, tSporche = 0, tSistema = 0, tentativi = 0; const sporche = new Set(), staccare = [];
    const mostra = () => { if (vivo) dico({ schede: Object.assign({}, schede), legami: legami || [] }); };
    const scrivi = (fn) => M.doc.transact(fn, 'legame');
    /* quali elementi di quali board servono: oggetti collegati, schede vive, l'elemento a cui è collegata la lavagna */
    const usi = () => {
      const u = new Map(), metti = (b, e) => { if (!b) return; if (!u.has(b)) u.set(b, new Set()); if (e) u.get(b).add(e); };
      M.oggetti.tutti().forEach((o) => { if (o.tipo === 'scheda') metti(o.board, o.elemento); else if (o.zeno && o.zeno.legame) metti(o.zeno.board, o.zeno.elemento); });
      (legami || []).forEach((g) => { if ((g.tipo === 'lavagna' || g.tipo === 'coppia') && g.lavagna.id === docId) metti(g.board.id, g.elemento); });
      return u;
    };
    const segna = (b, ms) => { sporche.add(b); if (!tSporche) tSporche = setTimeout(() => { tSporche = 0; const l = Array.from(sporche); sporche.clear(); l.forEach(leggi); }, ms == null ? 300 : ms); };
    async function leggi(b) {
      if (!vivo) return; const u = usi().get(b); if (!u) return; if (inCorso[b]) { inCorso[b].ancora = true; return inCorso[b].p; }
      const io = inCorso[b] = { ancora: false }, giro = giri[b] || 0;
      io.p = (async () => {
        try { const r = await D.zeno.schede(b, Array.from(u), U.oggi()); if ((giri[b] || 0) !== giro) io.ancora = true; else schede[b] = r; }
        catch (e) { if (e.codice === 'permesso' || e.codice === 'assente') schede[b] = { chiuso: true, id: b, perso: e.codice === 'assente' }; else if (!schede[b]) schede[b] = { lontano: true, id: b }; /* senza rete resta ciò che si sapeva */ }
        delete inCorso[b]; if (!vivo) return; mostra(); ascolti(); if (io.ancora) return segna(b, 150); testi(b);
      })();
      return io.p;
    }
    /* il testo segue l'attività: chi modifica la lavagna e può leggere la board lo riporta nel post-it, che così lo mostra a tutti */
    function testi(b) {
      const s = schede[b]; if (!ed || !s || !s.elementi || s.eliminato || !conn.allineata()) return;
      const l = M.oggetti.tutti().filter((o) => o.zeno && o.zeno.legame && o.zeno.board === b && TESTO.includes(o.tipo) && !inVolo.has(o.id) && s.elementi[o.zeno.elemento] && nomeDa(o.testo) !== nomeDa(s.elementi[o.zeno.elemento].nome));
      if (l.length) scrivi(() => l.forEach((o) => M.oggetti.aggiorna(o.id, { testo: s.elementi[o.zeno.elemento].nome })));
    }
    /* canali in tempo reale: per le prime board; le altre si rileggono al ritorno sulla scheda e a intervalli */
    function ascolti() {
      const u = Array.from(usi().keys()); if (!(N.Nuvola && N.Nuvola.canale)) return;
      Object.keys(canali).forEach((b) => { if (!u.includes(b) || (schede[b] || {}).chiuso) { canali[b].chiudi(); delete canali[b]; } });
      u.forEach((b) => { if (canali[b] || Object.keys(canali).length >= CANALI || !schede[b] || schede[b].chiuso) return; const c = canali[b] = N.Nuvola.canale(b); c.on((m) => { if (m && m.t === 'aperto') segna(b); }); });
    }
    const viste = () => { const u = usi(); u.forEach((el, b) => { const s = schede[b]; if (!s || s.lontano || (s.elementi && Array.from(el).some((e) => !U.ha(s.elementi, e)))) segna(b, 60); }); ascolti(); };
    const tutte = () => usi().forEach((_, b) => segna(b, 60));
    async function rileggiLegami() { try { const l = await D.legami.documento(docId); if (!vivo) return; legami = l; mostra(); viste(); const vivi = new Set(l.map((g) => g.id)); if (ed && !tSistema && M.oggetti.tutti().some((o) => o.zeno && o.zeno.legame && !vivi.has(o.zeno.legame))) dopo(null, 1500); } catch (e) { /* si riprova al prossimo avviso */ } }
    /* mette d'accordo lavagna e legami: dopo una versione ripristinata, una copia, un Annulla, un'eliminazione dal telefono di un altro.
       toccati: gli oggetti cambiati da qui (il loro legame si toglie subito); per gli altri si aspetta un minuto, che l'oggetto arrivi */
    async function sistema(toccati) {
      if (!ed || !vivo) return; if (!conn.allineata()) { if (tentativi++ < 60) dopo(null, 1000); return; }
      let l; try { l = await D.legami.documento(docId); } catch (e) { return; } if (!vivo) return;
      const miei = l.filter((g) => g.lavagna.id === docId && g.oggetto), per = new Map(miei.map((g) => [g.oggetto, g]));
      const orfani = miei.filter((g) => !M.oggetti.ha(g.oggetto) && ((toccati && toccati.has(g.oggetto)) || Date.now() - Date.parse(g.il) > 60000)).map((g) => g.id);
      const senza = M.oggetti.tutti().filter((o) => o.zeno && o.zeno.legame && !per.has(o.id)); for (const b of new Set(senza.map((o) => o.zeno.board))) await leggi(b); if (!vivo) return;
      scrivi(() => {
        /* l'elenco dei legami comprende anche quelli verso board che non si possono aprire: chi non c'è è davvero sciolto, e il testo torna libero */
        senza.forEach((o) => { const x = M.oggetti.leggi(o.id), s = schede[o.zeno.board]; if (!x || !x.zeno || x.zeno.legame !== o.zeno.legame) return; const via = !!s && (s.perso || (!!s.elementi && s.elementi[o.zeno.elemento] === null)); M.oggetti.aggiorna(o.id, { zeno: Object.assign({ board: o.zeno.board, elemento: o.zeno.elemento }, via ? { via: true } : {}) }); });
        miei.forEach((g) => { const o = M.oggetti.leggi(g.oggetto); if (o && g.tipo !== 'scheda' && (!o.zeno || o.zeno.legame !== g.id)) M.oggetti.aggiorna(o.id, { zeno: Object.assign({}, o.zeno, { board: g.board.id, elemento: g.elemento, legame: g.id, via: undefined }) }); });
      });
      /* ogni scheda viva ha il suo legame: lo ottiene appena nasce, o quando torna con Annulla o Incolla */
      const nuove = M.oggetti.tutti().filter((o) => o.tipo === 'scheda' && o.board && !per.has(o.id)), gruppi = {}; nuove.forEach((o) => { (gruppi[o.board] = gruppi[o.board] || []).push(o); });
      let creati = false; for (const b of Object.keys(gruppi)) { await leggi(b); const s = schede[b]; if (!vivo) return; if (!s || !s.elementi || s.eliminato) continue; const ok = gruppi[b].filter((o) => !o.elemento || s.elementi[o.elemento]).slice(0, 200); if (ok.length) try { await D.legami.crea('scheda', docId, b, ok.map((o) => ({ oggetto: o.id, elemento: o.elemento || '' }))); creati = true; } catch (e) { if (e.codice !== 'esiste') console.warn('scheda', e.message); } }
      if (orfani.length) try { await D.legami.togli(orfani); } catch (e) { /* restano: si riprova alla prossima apertura */ }
      if (vivo) await rileggiLegami(); return creati;
    }
    let daToccare = null; const dopo = (ids, ms) => { if (ids) { daToccare = daToccare || new Set(); ids.forEach((x) => daToccare.add(x)); } clearTimeout(tSistema); tSistema = setTimeout(() => { tSistema = 0; const t = daToccare; daToccare = null; sistema(t).catch((e) => console.warn(e)); }, ms || 1200); };
    const m = {
      schede, get legami() { return legami || []; }, leggi, rileggi: tutte, sistema: () => dopo(null, 50),
      scheda: (o) => (o && o.zeno && schede[o.zeno.board]) || null,
      /* l'attività di un oggetto collegato c'è ancora? undefined: non lo si sa */
      attiva(o) { const s = m.scheda(o); return !o || !o.zeno || !o.zeno.legame || !s ? undefined : s.perso ? null : !s.elementi ? undefined : s.eliminato ? null : s.elementi[o.zeno.elemento]; },
      /* vero se il testo di questo oggetto non si può cambiare qui: dice perché, e se manca l'accesso offre di chiederlo */
      fermo(id) {
        const o = M.oggetti.leggi(id); if (!o || !o.zeno || !o.zeno.legame || !TESTO.includes(o.tipo)) return false; const s = m.scheda(o);
        if (!s || s.lontano) { UI.toast('Il testo è quello dell\'attività in zeno, che ora non si raggiunge: riprova tra poco', 'bad'); segna(o.zeno.board, 0); return true; }
        if (s.perso) return false;
        if (s.chiuso) { D.accessi.segna(o.zeno.board).catch(() => { /* */ }); N.Insieme.senzaAccesso(o.zeno.board, 'zeno', 'Il testo di questo oggetto è quello di un\'attività in una board di zeno a cui non hai accesso: per cambiarlo serve il ruolo Editor in quella board.'); return true; }
        if (s.eliminato || s.elementi[o.zeno.elemento] === null) return false;
        if (s.ruolo === 'lettore') { UI.toast('Il testo è quello dell\'attività in zeno: per cambiarlo serve il ruolo Editor nella board "' + s.titolo + '"'); return true; }
        return false;
      },
      /* scrivere nel post-it collegato è scrivere il nome dell'attività: vince l'ultima modifica. Se zeno non la accetta il testo torna com'era */
      async testo(id, nuovo) {
        const o = M.oggetti.leggi(id); if (!o) return; const nome = nomeDa(nuovo), b = o.zeno.board, prima = o.testo;
        if (!nome) return void UI.toast('Un post-it collegato ha sempre un testo: è il nome dell\'attività in zeno');
        inVolo.set(id, 1); scrivi(() => M.oggetti.aggiorna(id, { testo: nuovo }));
        try {
          /* il nome di un'attività è corto: un testo più lungo resta intero sul post-it e, se la descrizione è libera, anche lì */
          const tutto = nuovo.trim(), dati = { nome }; if (unaRiga(tutto).length > NOME_MAX) { const e = (await D.zeno.carica(b)).elementi[o.zeno.elemento] || {}, d = String(e.descrizione || '').trim(); if (!d || d === prima.trim()) dati.descrizione = tutto; else UI.toast('In zeno il nome è accorciato a ' + NOME_MAX + ' caratteri: il testo intero resta su questa lavagna finché il nome non cambia in zeno'); }
          const r = await D.zeno.applica(b, [{ t: 'agg', tab: 'elementi', id: o.zeno.elemento, dati }]); if ((r.rifiutate || []).length) throw new Error(r.rifiutate[0].motivo || 'zeno non ha accettato la modifica');
        } catch (e) { if ((M.oggetti.leggi(id) || {}).testo === nuovo) scrivi(() => M.oggetti.aggiorna(id, { testo: prima })); if (e.codice === 'permesso') D.accessi.segna(b).catch(() => { /* */ });
          /* senza rete ciò che si è scritto non si butta: l'avviso resta e permette di riprovare */
          if (e.codice === 'rete') UI.toast('Testo non salvato: zeno non si raggiunge', 'bad', { testo: 'Riprova', fai: () => { const x = M.oggetti.leggi(id); if (vivo && x && m.attiva(x)) m.testo(id, nuovo); } }, { durata: 60 }); else UI.errore(e); }
        giri[b] = (giri[b] || 0) + 1; inVolo.delete(id); segna(b, 0);
      },
      /* toglie il legame: il post-it resta com'è adesso, con la sola traccia dell'attività (o senza, se sta per sparire) */
      async scollega(ids, traccia) {
        const l = ids.map((id) => M.oggetti.leggi(id)).filter((o) => o && o.zeno && o.zeno.legame); if (!l.length) return;
        await D.legami.togli(l.map((o) => o.zeno.legame));
        scrivi(() => l.forEach((o) => { const via = m.attiva(o) === null; M.oggetti.aggiorna(o.id, { zeno: traccia ? Object.assign({ board: o.zeno.board, elemento: o.zeno.elemento }, via ? { via: true } : {}) : undefined }); }));
        rileggiLegami();
      },
      async eliminaAttivita(ids) {
        const l = ids.map((id) => M.oggetti.leggi(id)).filter((o) => o && o.zeno && o.zeno.legame), per = {}; l.forEach((o) => { (per[o.zeno.board] = per[o.zeno.board] || []).push(o.zeno.elemento); });
        for (const b of Object.keys(per)) { const r = await D.zeno.applica(b, per[b].map((id) => ({ t: 'agg', tab: 'elementi', id, dati: { eliminato: U.ora() } }))); if ((r.rifiutate || []).length) throw new Error(r.rifiutate[0].motivo || 'zeno non ha accettato l\'eliminazione'); }
      },
      /* di alcuni oggetti, come sono adesso, quelli che si possono ancora mandare: nel frattempo un altro può averli collegati o eliminati */
      liberi: (voci) => voci.map((y) => Object.assign({}, y, { o: M.oggetti.leggi(y.o.id) })).filter((y) => y.o && !legato(m, y.o)),
      /* un collegamento esce dalla storia di Annulla: tornare a prima toglierebbe il post-it e lascerebbe l'attività in zeno */
      collegato(coppie) { const legate = coppie.some((c) => c.legame); scrivi(() => coppie.forEach((c) => { const o = M.oggetti.leggi(c.oggetto); if (o && (c.legame || !legato(m, o))) M.oggetti.aggiorna(c.oggetto, { zeno: Object.assign({ board: c.board, elemento: c.elemento }, c.legame ? { legame: c.legame } : {}) }); })); if (legate && M.um) M.um.clear(); rileggiLegami(); dopo(null, 1500); },
      avvia() {
        staccare.push(D.on((x) => { if (!x || N.Sync.offline) return; if (['zeno', 'membri', 'documenti'].includes(x.cosa) && x.doc && x.doc !== docId && usi().has(x.doc)) segna(x.doc); else if (x.cosa === 'legami' && (!x.doc || x.doc === docId)) { rileggiLegami(); Object.keys(schede).forEach((b) => { if (schede[b].chiuso) segna(b); }); /* un accesso appena dato apre le schede chiuse */ } }));
        staccare.push(M.oggetti.ascolta((ids, origine) => {
          if (origine === 'legame') return viste(); if (origine === 'locale') return; let serve = false, mia = origine === 'azione' || origine === M.um; ids.forEach((id) => { const o = M.oggetti.leggi(id); if (!o || o.tipo === 'scheda' || o.zeno) serve = true; if (o && o.zeno && o.zeno.legame && !inVolo.has(id)) segna(o.zeno.board, 600); });
          if (serve) { viste(); if (mia && ed) { const l = Array.from(ids).filter((id) => { const o = M.oggetti.leggi(id); return o ? o.tipo === 'scheda' || !!o.zeno : (legami || []).some((g) => g.oggetto === id); }); if (l.length) dopo(l); } }
        }));
        const torna = () => { if (!document.hidden) { tutte(); rileggiLegami(); } }, t = setInterval(() => { if (!document.hidden && !N.Sync.offline) usi().forEach((_, b) => { if (!canali[b]) segna(b); }); }, OGNI); document.addEventListener('visibilitychange', torna); staccare.push(() => { document.removeEventListener('visibilitychange', torna); clearInterval(t); });
        rileggiLegami().then(() => { tutte(); if (ed && (M.oggetti.tutti().some((o) => o.tipo === 'scheda' || (o.zeno && o.zeno.legame)) || (legami || []).some((g) => g.oggetto))) dopo(null, 1500); });
      },
      ferma() { vivo = false; clearTimeout(tSporche); clearTimeout(tSistema); staccare.forEach((f) => f()); Object.values(canali).forEach((c) => c.chiudi()); }
    };
    return m;
  }
  const VUOTO = { schede: {}, legami: [] };
  /* per la lavagna: { schede, legami } da mostrare e il motore (null per chi legge con un link, o se le due app non si vedono) */
  I.useZeno = ({ M, conn, docId, ed, osp }) => {
    const [x, setX] = useState(VUOTO), m = useMemo(() => (osp || !N.Shell.utente || !N.Shell.collegate() || !D.legami ? null : motore({ M, conn, docId, ed, dico: setX })), [M]);
    useEffect(() => { if (!m) return; m.avvia(); return () => m.ferma(); }, [m]);
    return Object.assign({ m }, x);
  };

  /* ---------- il segno sugli oggetti: "in zeno", con lo stato se sono collegati ---------- */
  const Stato = ({ s }) => (s ? html`<span className="zst" style=${{ background: I.colore(s.colore, '#C9D1D3') }}>${s.nome || 'Senza stato'}</span>` : null);
  const Persone = ({ ids, px }) => html`<span className="zow">${ids.slice(0, 3).map((u) => html`<span key=${u} title=${N.Shell.nome(u)} dangerouslySetInnerHTML=${{ __html: UI.avatar(I.persona(u), px) }} />`)}${ids.length > 3 ? html`<small>+${ids.length - 3}</small>` : null}</span>`;
  I.SegnoZeno = ({ data }) => {
    const c = useContext(I.Ctx), v = useContext(I.CtxVivo), z = data.zeno; if (!z) return null;
    const b = z.legame ? (v.schede || {})[z.board] : null, e = b && b.elementi ? b.elementi[z.elemento] : undefined, via = z.via || e === null || (b && (b.eliminato || b.perso));
    if (via) return html`<span className="zseg"><span className="zs via">${b && b.eliminato ? 'board nel cestino' : 'attività eliminata'}</span></span>`;
    const segno = c.ospite || !N.Shell.collegate() ? html`<span className="zs">in zeno</span>` : b && b.chiuso && !b.perso ? html`<button className="zs nodrag nopan" title="Non hai accesso alla board" onClick=${(ev) => { ev.stopPropagation(); N.Insieme.senzaAccesso(z.board, 'zeno'); }}>in zeno</button>`
      : html`<a className="zs nodrag nopan" href=${N.Shell.linkDoc('zeno', z.board, z.elemento)} draggable=${false} title=${b && b.titolo ? 'Apri in zeno, ' + b.titolo : 'Apri in zeno'}>in zeno</a>`;
    return html`<span className=${'zseg' + (z.legame ? ' vivo' : '')}>${segno}${e ? html`<${Stato} s=${e.stato} />` : null}${e && (z.owner || z.scade) ? html`<span className="zs2">${z.owner ? (e.owner.length ? html`<${Persone} ids=${e.owner} px=${18} />` : html`<span className="zsc">senza owner</span>`) : null}${z.scade ? html`<span className=${'zsc' + (e.ritardo ? ' tardi' : '')}>${e.scadenza ? Zn.scadenza(e.scadenza, e.ritardo) : 'senza scadenza'}</span>` : null}</span>` : null}</span>`;
  };

  /* ---------- scheda viva: un elemento o una board di zeno, letti ogni volta e mai copiati ---------- */
  const Barra = ({ p }) => html`<span className="zv-b"><i style=${{ width: Math.max(0, Math.min(100, Math.round(p || 0))) + '%' }} /></span>`;
  function CorpoScheda({ d }) {
    const c = useContext(I.Ctx), v = useContext(I.CtxVivo), b = (v.schede || {})[d.board], e = d.elemento && b && b.elementi ? b.elementi[d.elemento] : undefined;
    const vuota = (titolo, testo, az) => html`<div className="zv chiusa"><small className="zv-da"><span dangerouslySetInnerHTML=${{ __html: N.Insieme.marchio('zeno') }} />zeno</small><b>${titolo}</b><span className="zv-n">${testo}</span>${az || null}</div>`;
    if (c.ospite) return vuota('Scheda di zeno', 'La vede chi ha accesso alla board.');
    if (!N.Shell.collegate()) return vuota('Scheda di zeno', 'Si vede quando iris e zeno condividono i dati.');
    if (!d.board) return vuota('Scheda non valida', 'Non dice più quale board mostrare: eliminala e inseriscila di nuovo.');
    if (!b) return vuota('Un momento...', 'Leggo da zeno');
    if (b.lontano) return vuota('Zeno non risponde', 'La scheda si aggiorna appena torna la rete.');
    if (b.perso) return vuota('Board eliminata', 'La board di questa scheda non c\'è più.');
    if (b.chiuso) return vuota('Non hai accesso', 'La scheda mostra una board di zeno che non è condivisa con te.', html`<button className="btn sm nodrag" onClick=${(ev) => { ev.stopPropagation(); N.Insieme.chiedi(d.board, ev.currentTarget); }}>Chiedi accesso</button>`);
    if (b.eliminato) return vuota(b.titolo, 'La board è nel cestino.');
    if (d.elemento && !e) return e === null ? vuota('Elemento eliminato', 'Non è più nella board "' + b.titolo + '".') : vuota('Un momento...', 'Leggo da zeno');
    const apri = (nome) => html`<a className="zv-t nodrag nopan" draggable=${false} href=${N.Shell.linkDoc('zeno', d.board, d.elemento)} title="Apri in zeno">${nome}</a>`;
    if (!d.elemento) { const x = b.board, p = Math.round(x.percentuale || 0); return html`<div className="zv intera"><small className="zv-da"><span dangerouslySetInnerHTML=${{ __html: N.Insieme.marchio('zeno') }} />zeno, board intera</small>${apri(b.titolo)}<span className="zv-p mono">${p}%</span><${Barra} p=${p} /><span className="zv-n">${x.completati} di ${x.totali} completati${x.ritardi ? ', ' + x.ritardi + ' in ritardo' : ''}</span></div>`; }
    return html`<div className="zv"><small className="zv-da"><span dangerouslySetInnerHTML=${{ __html: N.Insieme.marchio('zeno') }} />zeno, ${b.titolo}</small>${apri(e.nome || 'Senza nome')}
      <span className="zv-r"><${Stato} s=${e.stato} />${e.owner.length ? html`<${Persone} ids=${e.owner} px=${22} />` : null}${e.scadenza ? html`<span className=${'zv-s' + (e.ritardo ? ' tardi' : '')}>${Zn.scadenza(e.scadenza, e.ritardo)}</span>` : null}</span>
      ${e.sotto ? html`<${Barra} p=${100 * e.fatti / e.sotto} /><span className="zv-n">${e.fatti} di ${e.sotto} ${e.sotto === 1 ? 'sotto-elemento' : 'sotto-elementi'}</span>` : null}</div>`;
  }
  I.TIPI.scheda = memo((p) => html`<${I.Guscio} ...${p} classe=${'scheda' + (p.data.elemento ? '' : ' intera')} min=${[200, 110]}><${CorpoScheda} d=${p.data} /><//>`);
  I.NOMI_TIPI.scheda = 'Scheda di zeno';

  /* ---------- la striscia della lavagna collegata e della board gemella ---------- */
  I.StrisciaZeno = ({ legami, schede, docId, ed, m }) => {
    const l = legami.filter((g) => g.lavagna.id === docId && (g.tipo === 'lavagna' || g.tipo === 'coppia') && !g.board.eliminato); if (!l.length) return null;
    const uno = (g) => {
      const s = schede[g.board.id], aperta = !!g.board.ruolo && !(s && s.chiuso), nome = (s && s.titolo) || g.board.titolo || 'una board di zeno', e = g.elemento && s && s.elementi ? s.elementi[g.elemento] : undefined;
      return html`<span className="stz-v" key=${g.id}><span dangerouslySetInnerHTML=${{ __html: N.Insieme.marchio('zeno') }} />
        ${!aperta ? html`<span className="stz-t">${g.tipo === 'coppia' ? 'Ha una board gemella in zeno' : 'Collegata a una board di zeno'} a cui non hai accesso</span><button className="btn sm" onClick=${(ev) => N.Insieme.chiedi(g.board.id, ev.currentTarget)}>Chiedi accesso</button>`
          : g.tipo === 'coppia' ? html`<span className="stz-t">Board gemella: <a href=${N.Shell.linkDoc('zeno', g.board.id)}>${nome}</a></span>`
            : g.elemento ? html`<span className="stz-t">Collegata a <b>${nome}</b>, elemento ${e === null ? html`<i>eliminato</i>` : html`<a href=${N.Shell.linkDoc('zeno', g.board.id, g.elemento)}>${e ? e.nome || 'Senza nome' : '...'}</a>`}</span>${e ? html`<${Stato} s=${e.stato} />` : null}`
              : html`<span className="stz-t">Collegata alla board <a href=${N.Shell.linkDoc('zeno', g.board.id)}>${nome}</a></span>`}
        ${ed ? html`<button className="ib0" title="Togli il collegamento" aria-label="Togli il collegamento" onClick=${async () => { if (await UI.conferma('Togliere il collegamento?', 'I due documenti restano come sono, ma non saranno più collegati.', 'Togli')) D.legami.togli([g.id]).then(() => m.sistema()).catch(UI.errore); }}><${I.Ico} n="x" /></button>` : null}</span>`;
    };
    return html`<div className="stz" role="note">${l.map(uno)}</div>`;
  };

  /* ---------- mandare a zeno ---------- */
  /* ordine di lettura: a righe dall'alto, e in ogni riga da sinistra */
  Zn.inOrdine = (l) => { const r = []; l.slice().sort((a, b) => a.y - b.y || a.x - b.x).forEach((o) => { const u = r[r.length - 1]; if (u && o.y < u.y + u.h / 2) u.l.push(o); else r.push({ y: o.y, h: o.h, l: [o] }); }); return r.flatMap((x) => x.l.sort((a, b) => a.x - b.x)); };
  /* della selezione: quali oggetti possono partire, quali sono vuoti, quali già collegati */
  /* un oggetto la cui attività è stata eliminata in zeno si può mandare di nuovo */
  const legato = (m, o) => !!(o.zeno && o.zeno.legame) && !(m && m.attiva(o) === null);
  Zn.scegli = (M, ids, m) => { const l = I.raccogli(M, ids).oggetti.filter((o) => MANDABILI.includes(o.tipo)), pieni = l.filter((o) => unaRiga(I.testoDi(o))); return { da: Zn.inOrdine(pieni.filter((o) => !legato(m, o))), vuoti: l.length - pieni.length, legati: pieni.filter((o) => legato(m, o)).length, soloPostit: l.every((o) => o.tipo === 'postit') }; };
  const colonna = (b, tipo, nome) => U.ordina(Object.values(b.colonne).filter((c) => !c.eliminato && c.tipo === tipo)).find((c) => !nome || c.nome.trim().toLowerCase() === nome);
  const gruppiDi = Zn.gruppiDi = (b) => U.ordina(Object.values(b.gruppi).filter((g) => !g.eliminato));
  /* crea le attività: { board (id) o nuova (titolo), gruppo (id) o nuovoGruppo (nome), owner: 'autore' | 'io' | '', collega, tipo: 'postit' | 'voto',
     voci: [{ o, n (voti) }] }. Con `azioni` (trovate dall'assistente) le voci sono { nome, descrizione, scadenza, priorita, o (id dell'oggetto di
     origine) }: se si tengono collegate, ognuna ha un post-it suo in un riquadro nuovo, così il testo di partenza resta com'è. Prima le attività in zeno, poi i legami, poi il segno sugli oggetti: se si ferma a metà non resta nulla di finto */
  Zn.invia = async ({ m, docId, titolo, x }) => {
    const azioni = x.tipo === 'azioni', nuove = azioni && x.collega, tipo = azioni ? 'postit' : x.tipo, voci = azioni ? x.voci : m.liberi(x.voci); if (!voci.length) throw new Error('Questi oggetti sono già collegati a zeno'); x = Object.assign({}, x, { voci });
    let id = x.board, creata = null, b; const io = N.Shell.utente.id, ops = [];
    if (id) b = await D.zeno.carica(id); else { const Z = await Zn.modelli(); creata = await D.documenti.crea('zeno', x.nuova); id = creata.id; b = { gruppi: {}, colonne: {}, elementi: {}, celle: {} }; ops.push({ t: 'crea', tab: 'colonne', dati: { id: U.uid(), nome: 'Stato', tipo: 'stato', ordine: 1, opzioni: Z.statoPredefinito() } }, { t: 'crea', tab: 'colonne', dati: { id: U.uid(), nome: 'Owner', tipo: 'persona', ordine: 2 } }, { t: 'crea', tab: 'colonne', dati: { id: U.uid(), nome: 'Scadenza', tipo: 'data', ordine: 3 } }); ops.forEach((o) => { b.colonne[o.dati.id] = o.dati; }); }
    const max = (l) => l.reduce((n, y) => Math.max(n, +y.ordine || 0), 0); let gr = x.gruppo; const Zc = ['#EBC583', '#93CDBF'];
    if (!gr || !b.gruppi[gr] || b.gruppi[gr].eliminato) { const nome = (x.nuovoGruppo || 'Da fare').trim(), gia = gruppiDi(b).find((g) => g.nome.trim().toLowerCase() === nome.toLowerCase()); if (gia) gr = gia.id; else { gr = U.uid(); ops.push({ t: 'crea', tab: 'gruppi', dati: { id: gr, nome, colore: Zc[x.tipo === 'voto' ? 1 : 0], ordine: max(Object.values(b.gruppi)) + 1 } }); } }
    let no = max(Object.values(b.colonne)); const col = (chiave, nome, tipo, extra) => { const c = b.colonne[chiave] || colonna(b, tipo, nome.toLowerCase()); if (c && c.tipo === tipo) { if (c.eliminato) ops.push({ t: 'agg', tab: 'colonne', id: c.id, dati: { eliminato: null } }); return c.id; } ops.push({ t: 'crea', tab: 'colonne', dati: Object.assign({ id: c ? U.uid() : chiave, nome, tipo, ordine: ++no }, extra) }); return ops[ops.length - 1].dati.id; };
    const st = colonna(b, 'stato'), prima = st && ((st.opzioni || []).find((o) => /^da fare$/i.test(o.nome || '')) || (st.opzioni || []).find((o) => !o.fatto)), voti = x.tipo === 'voto' ? col('voti', 'Voti', 'numero', { decimali: 0, descrizione: 'I voti presi sulla lavagna' }) : null;
    const pers = x.owner ? (colonna(b, 'persona', 'owner') || colonna(b, 'persona') || { id: col('owner', 'Owner', 'persona') }).id : null, ori = col('origine', 'Origine', 'link', { descrizione: 'Da dove arriva l\'elemento', larghezza: 200 });
    const una = (tipo, chiave, nome) => (azioni && x.voci.some((y) => y[chiave]) ? (colonna(b, tipo, nome.toLowerCase()) || colonna(b, tipo) || { id: col(chiave, nome, tipo) }).id : null), scad = una('data', 'scadenza', 'Scadenza'), prio = una('valutazione', 'priorita', 'Priorità');
    /* con una copia l'owner deve poter aprire la board; con un legame no: chi manca compare tra gli accessi da sistemare */
    const dentro = new Set([io]); if (x.owner === 'autore' && !x.collega && !creata) (await D.condivisione.membri(id).catch(() => [])).forEach((p) => { if (p.utente) dentro.add(p.utente); });
    let pos = max(Object.values(b.elementi).filter((e) => e.gruppo === gr && !e.padre)), fuori = 0; const fatti = [];
    x.voci.forEach((voce) => {
      const { n } = voce, o = azioni ? { id: nuove ? U.uid() : voce.o || '' } : voce.o, tutto = azioni ? voce.nome : String(I.testoDi(o)).trim(), riga = unaRiga(tutto), e = U.uid(), chi = x.owner === 'io' ? io : x.owner === 'autore' ? o.autore : ''; fatti.push({ oggetto: o.id, elemento: e });
      ops.push({ t: 'crea', tab: 'elementi', dati: { id: e, gruppo: gr, nome: nomeDa(riga), descrizione: azioni ? voce.descrizione || '' : riga.length > NOME_MAX ? tutto : '', ordine: ++pos } });
      if (prima) ops.push({ t: 'cella', el: e, col: st.id, v: prima.id }); if (chi) { if (x.collega || dentro.has(chi)) ops.push({ t: 'cella', el: e, col: pers, v: [chi] }); else fuori++; }
      if (scad && voce.scadenza) ops.push({ t: 'cella', el: e, col: scad, v: voce.scadenza }); if (prio && voce.priorita) ops.push({ t: 'cella', el: e, col: prio, v: voce.priorita });
      if (voti) ops.push({ t: 'cella', el: e, col: voti, v: n }); ops.push({ t: 'cella', el: e, col: ori, v: { url: N.Shell.linkDoc('iris', docId, o.id), testo: 'Lavagna: ' + titolo } });
    });
    try { const r = await D.zeno.applica(id, ops); if ((r.rifiutate || []).length) throw new Error(r.rifiutate[0].motivo || 'zeno non ha accettato tutte le attività'); }
    catch (e) { if (creata) await D.documenti.elimina(id).catch(() => { /* resta una board vuota */ }); throw e; }
    if (nuove) x.pronte(fatti.map((f, i) => ({ id: f.oggetto, testo: x.voci[i].nome })));
    let legati = 0; const per = {}; let errore = null; const morti = azioni ? [] : x.voci.filter((y) => y.o.zeno && y.o.zeno.legame).map((y) => y.o.id); if (morti.length) try { await m.scollega(morti, false); } catch (e) { errore = e; }
    if (x.collega && !errore) for (let i = 0; i < fatti.length; i += 200) try { (await D.legami.crea(tipo, docId, id, fatti.slice(i, i + 200))).forEach((g) => { per[g.oggetto] = g.id; legati++; }); } catch (e) { errore = e; break; }
    m.collegato(fatti.map((f) => Object.assign({ board: id, legame: per[f.oggetto] }, f)));
    return { board: id, titolo: creata ? creata.titolo : x.titoloBoard, n: fatti.length, legati, fuori, errore, primo: fatti[0].elemento };
  };
  Zn.dopoInvio = (r, docId) => {
    if (r.errore) UI.toast('Attività create in "' + r.titolo + '", ma non collegate: ' + (r.errore.message || 'riprova'), 'bad');
    UI.toast(voce(r.n, 'attività creata', 'attività create') + ' in "' + r.titolo + '"' + (r.fuori ? ': ' + voce(r.fuori, 'è rimasta', 'sono rimaste') + ' senza owner, perché l\'autore non è nella board' : ''), '', { testo: 'Apri in zeno', fai: () => N.Shell.versoApp('zeno', 'd/' + r.board) }, { durata: 8 });
    if (r.legati) N.Insieme.dopoLegame(docId);
  };
  /* le board in cui si può scrivere, la più adatta per prima: quella già collegata a questa lavagna, l'ultima usata, la più recente */
  Zn.board = async (legami) => {
    const l = (await D.documenti.elenca('zeno')).filter((d) => !d.eliminato && ['admin', 'editor'].includes(d.ruolo)).sort((a, b) => String(b.modificato).localeCompare(String(a.modificato))), u = I.pref('zenoBoard', '');
    const g = (legami || []).filter((x) => l.some((d) => d.id === x.board.id)), pref = (g.find((x) => x.tipo === 'coppia') || g.find((x) => x.tipo === 'postit' || x.tipo === 'voto') || g[0]); return { lista: l, scelta: pref ? pref.board.id : l.some((d) => d.id === u) ? u : l.length ? l[0].id : '' };
  };
  const opzBoard = (x) => x.lista.map((d) => '<option value="' + esc(d.id) + '"' + (d.id === x.scelta ? ' selected' : '') + '>' + esc(d.titolo) + '</option>').join('') + '<option value=""' + (x.scelta ? '' : ' selected') + '>Nuova board...</option>';
  /* si conclude con true se le attività sono nate, con false se si è chiusa la finestra */
  Zn.finestraInvio = (y) => new Promise((fine) => { apriInvio(y, fine).catch((e) => { UI.errore(e); fine(false); }); });
  /* il riquadro "Azioni" con un post-it per ogni attività, nel posto libero più vicino a dove si guarda */
  const riquadroAzioni = (M, centro, l) => {
    const col = Math.max(1, Math.ceil(Math.sqrt(l.length))), w = col * 180 + 40, h = Math.ceil(l.length / col) * 160 + 40, q = I.postoLibero(w, h + 34, { x: centro.x, y: centro.y, w: 0, h: 0 }, M.oggetti.tutti().filter((o) => o.tipo !== 'ancora')), x = Math.round(q.x), y = Math.round(q.y) + 34; let z = I.maxZ(M);
    M.azione(() => { M.oggetti.crea({ id: U.uid(), tipo: 'cornice', x, y, w, h, z: 0, testo: 'Azioni', colore: I.TINTE.verde }); l.forEach((p, i) => M.oggetti.crea({ id: p.id, tipo: 'postit', x: x + 30 + (i % col) * 180, y: y + 30 + Math.floor(i / col) * 160, w: 160, h: 140, z: ++z, colore: I.COLORI.giallo, testo: p.testo, autore: N.Shell.utente.id })); });
  };
  const apriInvio = async ({ M, m, docId, info, ids, azioni, centro }, fine) => {
    const s = azioni ? { da: azioni, vuoti: 0, legati: 0 } : Zn.scegli(M, ids, m), n = s.da.length, cosa = s.soloPostit ? 'post-it' : 'oggetti';
    if (!n || n > 500) fine(false);
    if (!n) return UI.toast(s.legati ? (s.legati === 1 ? 'È già collegato a zeno' : 'Sono già collegati a zeno') : 'Non c\'è testo da mandare: scrivi qualcosa nei post-it');
    if (n > 500) return UI.toast('Si mandano al massimo 500 oggetti per volta', 'bad');
    const w = UI.modale('<h2>Manda ' + (azioni ? voce(n, 'azione', 'azioni') : n === 1 ? (s.da[0].tipo === 'postit' ? '1 post-it' : '1 oggetto') : n + ' ' + cosa) + ' a zeno ' + N.Shell.i('mandazeno') + '</h2>' + (s.vuoti || s.legati ? '<p class="muted small">' + [s.vuoti ? voce(s.vuoti, 'vuoto non parte', 'vuoti non partono') : '', s.legati ? voce(s.legati, 'è già collegato e resta com\'è', 'sono già collegati e restano come sono') : ''].filter(Boolean).join('; ') + '.</p>' : '') +
      '<form id="zinv"><label class="campo"><span>Board</span><select name="board"><option>Carico...</option></select></label><label class="campo" data-nb hidden><span>Nome della nuova board</span><input name="nuova" maxlength="200" value="' + esc(info.titolo) + '"></label><label class="campo"><span>Gruppo</span><select name="gruppo"></select></label><label class="campo" data-ng hidden><span>Nome del nuovo gruppo</span><input name="ngruppo" maxlength="100" value="Da fare"></label>' +
      '<label class="campo"><span>Owner</span><select name="owner">' + (azioni ? '' : '<option value="autore">Autore del post-it</option>') + '<option value="io">Io</option><option value="">Nessuno</option></select></label><label class="sw zlega"><input type="checkbox" name="collega"><span><b>Tieni collegati</b><small class="muted" data-sp></small></span></label>' +
      '<div class="azioni"><button type="button" class="btn" data-x>Annulla</button><button class="btn pri" data-ok disabled>' + (n === 1 ? 'Crea 1 elemento' : 'Crea ' + n + ' elementi') + '</button></div></form>', { classe: 'stretta', chiusa: () => fine(false), occupata: () => manda }); let manda = false;
    const f = w.el.querySelector('#zinv'), ok = f.querySelector('[data-ok]'), spiega = () => { f.querySelector('[data-sp]').textContent = f.collega.checked ? (azioni ? 'Sulla lavagna nasce il riquadro "Azioni", con un post-it per attività. ' : '') + 'Testo e stato restano allineati: chi cambia da una parte lo vede dall\'altra.' : 'Se è spento gli elementi sono copie, che poi vivono per conto loro.'; };
    const nuovoGr = () => { f.querySelector('[data-ng]').hidden = f.gruppo.value !== ''; };
    const gruppi = async () => {
      const b = f.board.value; f.querySelector('[data-nb]').hidden = b !== ''; ok.disabled = true; if (!b) { f.gruppo.innerHTML = '<option value="">Nuovo gruppo...</option>'; nuovoGr(); ok.disabled = false; return; }
      f.gruppo.innerHTML = '<option value="">Carico...</option>'; let l = []; try { l = gruppiDi(await D.zeno.carica(b)); } catch (e) { UI.errore(e); return; } if (f.board.value !== b) return;
      const u = I.pref('zenoGruppo', {})[b], sc = l.find((g) => g.id === u) || l.find((g) => /^da fare$/i.test(String(g.nome).trim())) || l[0]; f.gruppo.innerHTML = l.map((g) => '<option value="' + esc(g.id) + '"' + (g === sc ? ' selected' : '') + '>' + esc(g.nome) + '</option>').join('') + '<option value="">Nuovo gruppo...</option>'; nuovoGr(); ok.disabled = false;
    };
    f.board.onchange = gruppi; f.gruppo.onchange = nuovoGr; f.collega.onchange = spiega; spiega(); if (azioni || !s.da.some((o) => o.autore)) f.owner.value = '';
    f.onsubmit = async (e) => {
      e.preventDefault(); if (ok.disabled) return; const board = f.board.value, testo = ok.textContent; if (!board && !f.nuova.value.trim()) return f.nuova.focus(); if (!f.gruppo.value && !f.ngruppo.value.trim()) return f.ngruppo.focus(); ok.disabled = manda = true; ok.textContent = 'Un momento...';
      try {
        const r = await Zn.invia({ m, docId, titolo: info.titolo, x: { board, nuova: f.nuova.value.trim(), titoloBoard: f.board.selectedOptions[0].textContent, gruppo: f.gruppo.value, nuovoGruppo: f.ngruppo.value, owner: f.owner.value, collega: f.collega.checked, tipo: azioni ? 'azioni' : 'postit', voci: azioni || s.da.map((o) => ({ o })), pronte: (l) => riquadroAzioni(M, centro, l) } });
        I.salvaPref('zenoBoard', r.board); if (f.gruppo.value) I.salvaPref('zenoGruppo', Object.assign({}, I.pref('zenoGruppo', {}), { [board]: f.gruppo.value })); fine(true); manda = false; w.chiudi(); Zn.dopoInvio(r, docId);
      } catch (er) { UI.errore(er); ok.disabled = manda = false; ok.textContent = testo; }
    };
    try { const x = await Zn.board(m.legami); f.board.innerHTML = opzBoard(x); await gruppi(); } catch (e) { UI.errore(e); w.chiudi(); }
  };

  /* ---------- dai voti alle priorità: la parte in fondo ai risultati di una votazione chiusa ---------- */
  I.InvioVoti = ({ lista, quanti, setQuanti, M, m, docId, info }) => {
    const [x, setX] = useState(null), [b, setB] = useState(''), [nome, setNome] = useState('Priorità - ' + info.titolo), [col, setCol] = useState(false), [att, setAtt] = useState(false);
    useEffect(() => { let si = true; Zn.board(m.legami).then((r) => { if (si) { setX(r); setB(r.scelta); } }).catch(() => { if (si) setX({ lista: [], scelta: '' }); }); return () => { si = false; }; }, []);
    const scelti = lista.slice(0, quanti).map((r) => ({ r, o: M.oggetti.leggi(r.id) })), buoni = scelti.filter((y) => y.o && unaRiga(I.testoDi(y.o)) && !legato(m, y.o)), gia = scelti.filter((y) => y.o && legato(m, y.o)).length;
    const manda = async (e) => {
      e.preventDefault(); if (att || !buoni.length || (!b && !nome.trim())) return; setAtt(true);
      try { const r = await Zn.invia({ m, docId, titolo: info.titolo, x: { board: b, nuova: nome.trim(), titoloBoard: ((x.lista.find((d) => d.id === b)) || {}).titolo, nuovoGruppo: 'Priorità votate', owner: '', collega: col, tipo: 'voto', voci: buoni.map((y) => ({ o: y.o, n: y.r.n })) } }); I.salvaPref('zenoBoard', r.board); Zn.dopoInvio(r, docId); } catch (er) { UI.errore(er); } setAtt(false);
    };
    return html`<form className="pzeno" onSubmit=${manda}><p className="pz-t"><span dangerouslySetInnerHTML=${{ __html: N.Insieme.marchio('zeno') }} /><b>Dai voti alle priorità</b><${I.Info} id="mandazeno" /></p>
      <label className="pz-r"><span>Quanti portarne</span><input type="number" name="quanti" min="1" max=${lista.length} value=${quanti} onChange=${(e) => setQuanti(Math.max(1, Math.min(lista.length, Math.round(+e.target.value) || 1)))} /></label>
      <label className="pz-r"><span>Board</span><select name="board" value=${b} onChange=${(e) => setB(e.target.value)} disabled=${!x}>${x ? x.lista.map((d) => html`<option key=${d.id} value=${d.id}>${d.titolo}</option>`) : null}<option value="">Nuova board...</option></select></label>
      ${x && !b ? html`<label className="pz-r"><span>Nome</span><input name="nuova" maxLength="200" value=${nome} onChange=${(e) => setNome(e.target.value)} /></label>` : null}
      <label className="sw"><input type="checkbox" name="collega" checked=${col} onChange=${(e) => setCol(e.target.checked)} /><span>Tieni collegati</span></label>${gia ? html`<p className="muted small">${voce(gia, 'è già collegato a zeno e resta com\'è', 'sono già collegati a zeno e restano come sono')}.</p>` : null}
      <button className="btn sm pri" disabled=${att || !x || !buoni.length}>${att ? 'Un momento...' : quanti === 1 ? 'Porta il primo in zeno' : 'Porta i primi ' + quanti + ' in zeno'}</button></form>`;
  };

  /* ---------- eliminare oggetti collegati: che fine fanno le attività ---------- */
  Zn.chiediElimina = (oggetti, m) => new Promise((ok) => {
    const n = oggetti.length, puo = oggetti.every((o) => { const s = m.scheda(o); return s && s.elementi && !s.eliminato && ['admin', 'editor'].includes(s.ruolo); });
    const w = UI.modale('<h2>' + (n === 1 ? 'Questo oggetto è collegato a zeno' : n + ' oggetti sono collegati a zeno') + '</h2><p class="muted">' + (n === 1 ? 'L\'attività collegata' : 'Le attività collegate') + ' in zeno ' + (puo ? (n === 1 ? 'può restare, oppure finire nel cestino della sua board.' : 'possono restare, oppure finire nel cestino della loro board.') : (n === 1 ? 'resta com\'è' : 'restano come sono') + ': per eliminarle serve il ruolo Editor nella board.') + '</p><div class="azioni"><button class="btn" data-x>Annulla</button>' +
      (puo ? '<button class="btn pericolo" data-r="elimina">' + (n === 1 ? 'Elimina anche l\'attività' : 'Elimina anche le attività') + '</button>' : '') + '<button class="btn pri" data-r="scollega">Scollega</button></div>', { classe: 'stretta', chiusa: () => ok(null) });
    w.el.addEventListener('click', (e) => { const b = e.target.closest('[data-r]'); if (b) { ok(b.dataset.r); w.chiudi(true); } });
  });

  /* ---------- inserire una scheda viva ---------- */
  /* si sceglie una board, poi la board intera o uno dei suoi elementi; oppure si incolla l'indirizzo. Restituisce { board, elemento } o null */
  Zn.scegliScheda = () => new Promise(async (ok) => {
    const w = UI.modale('<h2>Inserisci da zeno ' + N.Shell.i('schedaviva') + '</h2><p class="muted small">Una scheda viva mostra stato, owner, scadenza e avanzamento, e si aggiorna da sola.</p><label class="campo"><span>Cerca, o incolla l\'indirizzo di un elemento o di una board</span><input type="search" name="q" autocomplete="off" autofocus></label><div class="zscelta" data-l><p class="muted">Carico...</p></div>', { classe: 'media', chiusa: () => ok(null) });
    const q = w.el.querySelector('[name=q]'), el = w.el.querySelector('[data-l]'), fine = (x) => { ok(x); w.chiudi(true); }; let docs = [], b = null, mie = 0;
    const riga = (at, titolo, sotto, ic) => '<button type="button" class="zsc-r" ' + at + '>' + ic + '<span class="ptx"><b>' + esc(titolo) + '</b>' + (sotto ? '<small class="muted">' + esc(sotto) + '</small>' : '') + '</span></button>', cont = (t) => { const s = I.normalizza(q.value.trim()); return !s || I.normalizza(t).includes(s); };
    const disegna = () => {
      if (!b) { const l = docs.filter((d) => cont(d.titolo)); el.innerHTML = l.length ? l.slice(0, 100).map((d) => riga('data-b="' + esc(d.id) + '"', d.titolo, 'modificata ' + U.fa(d.modificato), N.Insieme.marchio('zeno'))).join('') : '<p class="muted vuoto">' + (docs.length ? 'Nessuna board con questo nome.' : 'Non hai ancora board in zeno.') + '</p>'; return; }
      const l = b.elementi.filter((e) => cont(e.nome)); el.innerHTML = '<button type="button" class="btn sm link" data-tutte>‹ Tutte le board</button>' + riga('data-intera', b.titolo, 'La board intera: percentuale, completati, in ritardo', N.Insieme.marchio('zeno')) + (l.length ? l.slice(0, 200).map((e) => riga('data-e="' + esc(e.id) + '"', e.nome || 'Senza nome', e.dove, UI.ico('check'))).join('') : '<p class="muted vuoto">Nessun elemento con questo nome.</p>');
    };
    const apri = async (id) => { const giro = ++mie; el.innerHTML = '<p class="muted">Carico...</p>'; try { const z = await D.zeno.carica(id), calc = D.zeno.calcola(z); if (giro !== mie) return; const ord = gruppiDi(z).flatMap((g) => U.ordina(Object.values(z.elementi).filter((e) => e.gruppo === g.id && !e.padre && calc.elementi[e.id] !== undefined)).flatMap((e) => [{ id: e.id, nome: e.nome, dove: g.nome }].concat(U.ordina(Object.values(z.elementi).filter((f) => f.padre === e.id && calc.elementi[f.id] !== undefined)).map((f) => ({ id: f.id, nome: f.nome, dove: 'in ' + (e.nome || 'Senza nome') }))))); b = { id, titolo: (docs.find((d) => d.id === id) || {}).titolo || '', elementi: ord }; q.value = ''; disegna(); q.focus(); } catch (e) { UI.errore(e); b = null; disegna(); } };
    q.oninput = () => { const l = N.Shell.leggiLink(q.value); if (l) { if (l.app !== 'zeno') return UI.toast('È l\'indirizzo di una lavagna di iris: qui serve una board o un elemento di zeno', 'bad'); return fine({ board: l.doc, elemento: l.obj }); } disegna(); };
    el.onclick = (e) => { const x = e.target.closest('button'); if (!x) return; if (x.dataset.b) apri(x.dataset.b); else if (x.hasAttribute('data-tutte')) { mie++; b = null; q.value = ''; disegna(); } else if (x.hasAttribute('data-intera')) fine({ board: b.id, elemento: '' }); else if (x.dataset.e) fine({ board: b.id, elemento: x.dataset.e }); };
    try { docs = (await D.documenti.elenca('zeno')).filter((d) => !d.eliminato).sort((x, y) => String(y.modificato).localeCompare(String(x.modificato))); disegna(); } catch (e) { UI.errore(e); w.chiudi(); }
  });
  /* la forma a valori di una scheda: un post-it normale con ciò che la scheda dice adesso */
  Zn.inPostit = (o, schede) => { const s = schede[o.board], e = o.elemento && s && s.elementi ? s.elementi[o.elemento] : null; if (!s || !s.board || (o.elemento && !e)) return null; return e ? [e.nome || 'Senza nome', [e.stato ? e.stato.nome : '', e.owner.map((u) => N.Shell.nome(u)).join(', '), Zn.scadenza(e.scadenza, e.ritardo)].filter(Boolean).join(' - '), e.sotto ? e.fatti + ' di ' + e.sotto + ' sotto-elementi' : ''].filter(Boolean).join('\n') : [s.titolo, Math.round(s.board.percentuale || 0) + '%', s.board.completati + ' di ' + s.board.totali + ' completati' + (s.board.ritardi ? ', ' + s.board.ritardi + ' in ritardo' : '')].join('\n'); };

  /* ---------- modelli a coppie ---------- */
  Zn.creaGemella = async (d, coppia) => { const Z = await Zn.modelli(), b = await Z.modelli.crea(N.Insieme.titoloGemello(d.titolo, coppia.nomeTemplate, coppia.nomeModello), coppia.modello, false); await N.Insieme.lega('coppia', d.id, b.id, '', b.id); UI.toast('Creata anche la board gemella "' + b.titolo + '" in zeno', '', { testo: 'Apri in zeno', fai: () => N.Shell.versoApp('zeno', 'd/' + b.id) }, { durata: 8 }); return b; };

  /* voci del menu dell'oggetto e della selezione */
  Zn.voci = ({ M, m, ed, selId, schede, aggiorna, manda, trasforma }) => {
    if (!m) return []; const l = selId.map((id) => M.oggetti.leggi(id)).filter(Boolean), uno = l.length === 1 ? l[0] : null, z = uno && uno.zeno, out = [], legati = l.filter((o) => o.zeno && o.zeno.legame), apri = (b, e) => ({ testo: 'Apri in zeno', ico: 'flip', fai: () => N.Shell.versoApp('zeno', 'd/' + b + (e ? '/' + e : '')) });
    if (z && !z.via && m.attiva(uno) !== null) out.push(apri(z.board, z.elemento)); if (uno && uno.tipo === 'scheda') out.push(apri(uno.board, uno.elemento));
    if (!ed) return out.length ? ['-'].concat(out) : [];
    if (uno && uno.tipo === 'scheda' && Zn.inPostit(uno, schede)) out.push({ testo: 'Trasforma in post-it', ico: 'sticky', fai: () => trasforma(uno) });
    if (z && z.legame) out.push({ testo: 'Mostra l\'owner', ico: 'user', attiva: !!z.owner, fai: () => aggiorna(uno.id, { zeno: Object.assign({}, z, { owner: z.owner ? undefined : true }) }) }, { testo: 'Mostra la scadenza', ico: 'clock', attiva: !!z.scade, fai: () => aggiorna(uno.id, { zeno: Object.assign({}, z, { scade: z.scade ? undefined : true }) }) });
    if (Zn.scegli(M, selId, m).da.length) out.push({ testo: 'Manda a zeno', ico: 'send', fai: manda });
    if (legati.length) out.push({ testo: 'Scollega da zeno', ico: 'link', fai: () => m.scollega(legati.map((o) => o.id), true).then(() => UI.toast('Scollegato: il testo resta com\'è, da una parte e dall\'altra')).catch(UI.errore) });
    return out.length ? ['-'].concat(out) : [];
  };
})(window.N = window.N || {});
