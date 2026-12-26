/* iris - pannelli laterali e barre degli oggetti: commenti, risultati della votazione, versioni, barra dell'oggetto e della selezione.
   Ciò che è riservato agli Admin (titolare compreso) si legge dal contesto: eliminare i commenti altrui, azzerare voti e risposte.
   "Risolvi" e "Riapri" sul commento di un altro sono di Editor e Admin: il Lettore li trova solo sui propri */
(function (N) {
  'use strict';
  const I = N.I, L = window.IrisLib, React = L.React, XY = L.XY, html = I.html, U = N.U, UI = N.UI, D = N.D;
  const { useState, useEffect, useRef, useContext } = React;
  const { NodeToolbar, Position } = XY;
  const Ico = I.Ico, Info = I.Info;
  const Chiudi = ({ chiudi }) => html`<button className="ib0" onClick=${chiudi} aria-label="Chiudi"><${Ico} n="x" /></button>`;

  I.PannelloCommenti = function PannelloCommenti({ commenti, M, focus, setFocus, docId, chiudi, vai }) {
    const c = useContext(I.Ctx); const [aperti, setAperti] = useState(true); const ta = useRef(null);
    useEffect(() => { if (focus && focus.nuovo && ta.current) ta.current.focus(); }, [focus]);
    const nomeOgg = (id) => { const o = M.oggetti.leggi(id); if (!o) return 'oggetto eliminato'; const t = I.testoDi(o).trim(); return (I.NOMI_TIPI[o.tipo] || 'Oggetto') + (t ? ': ' + t.slice(0, 40) : ''); };
    const lista = commenti.filter((x) => (!aperti || !x.risolto) && (!focus || !focus.id || x.oggetto === focus.id));
    return html`<aside className="pann"><header><b>Commenti</b><${Info} id="commenti" /><span className="sp" /><${Chiudi} chiudi=${chiudi} /></header>
      <div className="pfiltro"><label className="sw"><input type="checkbox" checked=${aperti} onChange=${(e) => setAperti(e.target.checked)} /><span>Solo da risolvere</span></label>${focus && focus.id ? html`<button className="chip ch" onClick=${() => setFocus(null)}>${nomeOgg(focus.id)} <${Ico} n="x" /></button>` : null}</div>
      <div className="plista">${lista.length ? lista.map((x) => html`<div key=${x.id} className=${'pcom' + (x.risolto ? ' ris' : '')}>
        <div className="pct"><span dangerouslySetInnerHTML=${{ __html: UI.avatar(I.persona(x.autore), 24) }} /><b>${N.Shell.nome(x.autore)}</b><small className="muted">${U.fa(x.il)}</small></div>
        <button className="pogg" onClick=${() => vai(x.oggetto)}>${nomeOgg(x.oggetto)}</button><p>${x.testo}</p>
        <div className="pazioni">${x.autore === c.io || c.ed ? html`<button className="btn sm link" onClick=${() => D.iris.aggiornaCommento(docId, x.id, { risolto: !x.risolto }).then(c.ricarica).catch(UI.errore)}>${x.risolto ? 'Riapri' : 'Risolvi'}</button>` : null}${x.autore === c.io || c.admin ? html`<button className="btn sm link" onClick=${() => D.iris.aggiornaCommento(docId, x.id, { eliminato: U.ora() }).then(() => { c.ricarica(); UI.toast('Commento eliminato', '', { testo: 'Annulla', fai: () => D.iris.aggiornaCommento(docId, x.id, { eliminato: null }).then(c.ricarica).catch(UI.errore) }); }).catch(UI.errore)}>Elimina</button>` : null}</div></div>`) : html`<p className="muted small">Nessun commento${aperti ? ' da risolvere' : ''}. Seleziona un oggetto e premi il fumetto per commentarlo.</p>`}</div>
      ${focus && focus.id && M.oggetti.leggi(focus.id) ? html`<form className="pnuovo" onSubmit=${(e) => { e.preventDefault(); const t = e.target.t.value; D.iris.commenta(docId, focus.id, t).then(() => { e.target.t.value = ''; c.ricarica(); }).catch(UI.errore); }}>
        <textarea ref=${ta} name="t" rows="2" placeholder="Scrivi un commento" onKeyDown=${(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) e.target.form.requestSubmit(); }} /><button className="btn sm pri">Invia</button></form>` : null}</aside>`;
  };

  /* classifica e risultati della votazione (piano 221) */
  I.classifica = (M, voti) => M.oggetti.tutti().filter((o) => (voti[o.id] || []).length).map((o) => ({ id: o.id, testo: (I.testoDi(o) || (I.NOMI_TIPI[o.tipo] || 'Oggetto') + ' senza testo').slice(0, 60), n: voti[o.id].length })).sort((a, b) => b.n - a.n).slice(0, 20);
  I.PannelloVoti = function PannelloVoti({ voto, risultati, voti, M, ed, admin, azzera, nuova, vai, chiudi, invio }) {
    const [quanti, setQuanti] = useState(3);
    const attiva = voto && voto.stato === 'attiva', lista = attiva ? I.classifica(M, voti) : (risultati ? risultati.classifica : []), porta = !attiva && ed && invio && lista.length > 0, n = Math.min(quanti, lista.length);
    return html`<aside className="pann"><header><b>${attiva ? 'Votazione' : 'Risultati'}</b><${Info} id="voto" /><span className="sp" /><${Chiudi} chiudi=${chiudi} /></header>
      ${attiva ? html`<p className="muted small">${ed ? 'Votazione in corso: un clic su un oggetto aggiunge o toglie il tuo voto.' : 'Votazione in corso: vota chi modifica la lavagna. I risultati arrivano alla fine.'}</p>` : risultati ? html`<p className="small"><b>Votazione del ${U.dataOra(risultati.il)}</b> - ${risultati.partecipanti} ${risultati.partecipanti === 1 ? 'partecipante' : 'partecipanti'}, ${risultati.totale} ${risultati.totale === 1 ? 'voto' : 'voti'}</p>` : html`<p className="muted small">Nessuna votazione ancora. ${ed ? 'Premi Vota per avviarne una.' : ''}</p>`}
      <div className="plista">${lista.length ? lista.map((r, i) => html`<button key=${r.id} className=${'pvoto' + (porta && i >= n ? ' oltre' : '')} onClick=${() => vai(r.id)}><b>${i + 1}</b><span className="pv-t">${r.testo}</span><span className="chip">${r.n}</span></button>`) : (attiva ? html`<p className="muted small">Ancora nessun voto.</p>` : null)}</div>
      ${porta ? html`<${I.InvioVoti} key=${risultati.il} lista=${lista} quanti=${n} setQuanti=${setQuanti} M=${M} ...${invio} />` : null}
      ${ed && !attiva ? html`<button className="btn sm pri" onClick=${nuova}><${Ico} n="star" />Nuova votazione</button>` : null}
      ${admin && !attiva ? html`<button className="btn sm" onClick=${azzera}>Azzera tutti i voti</button>` : null}</aside>`;
  };

  I.PannelloVersioni = function PannelloVersioni({ docId, ed, salva, ripristina, chiudi }) {
    const [l, setL] = useState(null);
    const carica = () => D.iris.versioni(docId).then(setL);
    useEffect(() => { carica(); }, []);
    return html`<aside className="pann"><header><b>Versioni</b><${Info} id="versioni" /><span className="sp" /><${Chiudi} chiudi=${chiudi} /></header>
      <p className="muted small">Una versione si salva in automatico alla prima modifica di ogni giorno; si tengono le ultime 30.</p>
      ${ed ? html`<button className="btn sm" onClick=${async () => { const n = await UI.chiedi('Salva versione', '', 'Nota (facoltativa)'); if (n !== null) { await salva(n); carica(); } }}><${Ico} n="plus" />Salva versione ora</button>` : null}
      <div className="plista">${!l ? html`<p className="muted">Carico...</p>` : l.length ? l.map((v) => html`<div key=${v.id} className="pver"><div><b>${U.dataOra(v.il)}</b><small className="muted">${N.Shell.nome(v.da)}${v.nota ? ' - ' + v.nota : ''}${v.automatica ? ' (automatica)' : ''}</small></div>${ed ? html`<button className="btn sm" onClick=${() => ripristina(v).then(carica)}>Ripristina</button>` : null}</div>`) : html`<p className="muted small">Nessuna versione salvata.</p>`}</div></aside>`;
  };

  /* ---- barre ---- */
  const griglia = (colori, attivo, scegli, trasp) => html`<div className="colori-griglia">${trasp ? I.pastiglia('trasparente', attivo === 'trasparente', () => scegli('trasparente'), 'Trasparente') : null}${colori.map(([n, k]) => I.pastiglia(k, attivo === k, () => scegli(k), n))}</div>`;
  const lista = (o) => Object.keys(o).map((n) => [n, o[n]]);
  const DIM = { postit: [['auto', 'Auto'], [13, 'Piccolo 13'], [16, 'Medio 16'], [22, 'Grande 22'], [32, 'Enorme 32']], altro: [12, 14, 16, 20, 28, 36, 48, 64].map((n) => [n, String(n)]) };
  function PannelloTesto({ o, agg }) {
    const dims = o.tipo === 'postit' ? DIM.postit : DIM.altro, dimV = o.dim == null ? (o.tipo === 'postit' ? 'auto' : o.tipo === 'forma' ? 14 : 20) : o.dim;
    const grass = o.grassetto != null ? o.grassetto : o.tipo === 'testo', al = o.allinea || (o.tipo === 'forma' ? 'centro' : 'sinistra');
    return html`<div className="tm-pann"><p className="tet">Dimensione</p><div className="tm-pre">${dims.map(([v, n]) => html`<button key=${v} className=${'btn sm' + (dimV === v ? ' attivo' : '')} onClick=${() => agg({ dim: v })}>${n}</button>`)}</div>
      <div className="riga"><button className=${'bo' + (grass ? ' on' : '')} title="Grassetto" aria-label="Grassetto" onClick=${() => agg({ grassetto: !grass })}><${Ico} n="bold" /></button>
      ${[['sinistra', 'textL'], ['centro', 'textC'], ['destra', 'textR']].map(([k, ic]) => html`<button key=${k} className=${'bo' + (al === k ? ' on' : '')} title=${'Allinea ' + k} aria-label=${'Allinea ' + k} onClick=${() => agg({ allinea: k })}><${Ico} n=${ic} /></button>`)}</div>
      ${o.tipo === 'testo' || o.tipo === 'forma' ? html`<p className="tet">Colore del testo</p>${griglia(lista(I.TRATTI).concat([['Scuro', '#1E2A33']]), o.coloreTesto, (k) => agg({ coloreTesto: k }))}` : null}</div>`;
  }
  const PannelloBordo = ({ o, agg }) => html`<div className="tm-pann"><p className="tet">Colore</p>${griglia(lista(I.TRATTI), o.bordoColore || '#7D8C95', (k) => agg({ bordoColore: k }))}
    <p className="tet">Spessore</p><div className="tm-pre">${[[0, 'Nessuno'], [1, '1'], [2, '2'], [4, '4']].map(([v, n]) => html`<button key=${v} className=${'btn sm' + ((o.bordoSpessore != null ? o.bordoSpessore : 1.5) === v ? ' attivo' : '')} onClick=${() => agg({ bordoSpessore: v })}>${n}</button>`)}</div>
    <p className="tet">Stile</p><div className="tm-pre">${[['continua', 'Continuo'], ['tratteggiata', 'Tratteggiato'], ['puntinata', 'Puntinato']].map(([v, n]) => html`<button key=${v} className=${'btn sm' + ((o.bordoStile || 'continua') === v ? ' attivo' : '')} onClick=${() => agg({ bordoStile: v })}>${n}</button>`)}</div></div>`;
  const GrigliaForme = ({ o, agg }) => html`<div className="forme-griglia">${I.FORME.map(([f, n]) => html`<button key=${f} className=${'bo' + ((o.forma || 'rett') === f ? ' on' : '')} data-chiudi="" title=${n} aria-label=${n} onClick=${() => agg({ forma: f })} dangerouslySetInnerHTML=${{ __html: I.iconaForma(f, 28, 20) }} />`)}</div>`;
  I.EMOJI = ['👍', '👎', '❤️', '🎉', '😀', '🙂', '😐', '😟', '😢', '😡', '🤔', '🤯', '😍', '🔥', '⭐', '✅', '❌', '❓', '❗', '💡', '🚀', '🎯', '📌', '📎', '🏁', '⚠️', '🛑', '💬', '👀', '🙌', '👏', '💪', '🧠', '🕐', '📅', '💰', '📈', '📉', '🐞', '⛵'];

  I.BarraOggetto = function BarraOggetto({ n, a }) {
    const c = useContext(I.Ctx), o = n.data, agg = (p) => c.aggiorna(o.id, p), ed = c.ed, blocc = !!o.bloccato, link = I.linkIn(o.testo);
    const stile = [];
    if (ed && !blocc) {
      if (o.tipo === 'postit') stile.push(html`<${I.Tendina} key="c" titolo="Colore" testo=${html`<span className="cs mini-cs" style=${{ background: o.colore }} />`}>${griglia(lista(I.COLORI), o.colore, (k) => agg({ colore: k }))}<//>`);
      if (o.tipo === 'forma') stile.push(html`<${I.Tendina} key="r" titolo="Riempimento" testo=${html`<span className=${'cs mini-cs' + (o.colore === 'trasparente' ? ' trasp' : '')} style=${{ background: o.colore === 'trasparente' ? undefined : o.colore }} />`}>${griglia(lista(I.COLORI), o.colore, (k) => agg({ colore: k }), true)}<//>`, html`<${I.Tendina} key="b" titolo="Bordo" icona="shape">${html`<${PannelloBordo} o=${o} agg=${agg} />`}<//>`, html`<${I.Tendina} key="f" titolo="Forma" icona="shape" testo="Forma">${html`<${GrigliaForme} o=${o} agg=${agg} />`}<//>`);
      if (o.tipo === 'cornice') stile.push(html`<${I.Tendina} key="t" titolo="Tinta" testo=${html`<span className="cs mini-cs" style=${{ background: o.colore }} />`}>${griglia(lista(I.TINTE), o.colore, (k) => agg({ colore: k }))}<//>`);
      if (o.tipo === 'disegno') stile.push(html`<${I.Tendina} key="d" titolo="Colore" testo=${html`<span className="cs mini-cs" style=${{ background: I.vivo(o.colore) }} />`}>${griglia(lista(I.TRATTI), o.colore, (k) => agg({ colore: k }))}<//>`);
      if (['postit', 'testo', 'forma'].includes(o.tipo)) stile.push(html`<${I.Tendina} key="x" titolo="Testo" icona="text">${html`<${PannelloTesto} o=${o} agg=${agg} />`}<//>`);
      if (o.tipo === 'emoji') stile.push(html`<${I.Tendina} key="e" titolo="Cambia emoji" testo=${o.emoji}><div className="emoji-griglia">${I.EMOJI.map((e) => html`<button key=${e} className="bo" data-chiudi="" onClick=${() => agg({ emoji: e })}>${e}</button>`)}</div><//>`);
      if (o.tipo === 'scala' && c.admin) stile.push(html`<button key="z" className="btn sm" onClick=${() => a.azzeraRisposte(o.id)}>Azzera risposte</button>`);
    }
    return html`<${NodeToolbar} nodeId=${n.id} isVisible=${true} position=${Position.Top} offset=${12}><div className="barra-ogg nodrag nopan">
      ${blocc && ed ? html`<button className="btn sm" onClick=${() => a.blocca(false)}><${Ico} n="unlock" />Sblocca</button>` : stile}
      ${link ? html`<button className="bo" title="Apri il link" aria-label="Apri il link" onClick=${() => { const u = I.urlSicuro(link); if (u) window.open(u, '_blank', 'noopener,noreferrer'); }}><${Ico} n="link" /></button>` : null}
      <span className="gr">${a.mandaZeno && ed && !blocc && o.tipo === 'postit' && !(o.zeno && o.zeno.legame) && (o.testo || '').trim() ? html`<button className="bo" title="Manda a zeno" aria-label="Manda a zeno" onClick=${a.mandaZeno}><${Ico} n="send" /></button>` : null}${c.commenta ? html`<button className="bo" title="Commenta" aria-label="Commenta" onClick=${() => c.apriCommenti(o.id, true)}><${Ico} n="chat" /></button>` : null}
      ${ed && !blocc ? html`<button className="bo" title="Duplica" aria-label="Duplica" onClick=${a.duplica}><${Ico} n="copy" /></button><button className="bo rosso" title="Elimina" aria-label="Elimina" onClick=${a.elimina}><${Ico} n="trash" /></button>` : null}
      <button className="bo" title="Altro" aria-label="Altro" data-pop="" onClick=${(e) => a.menuAltro(e.currentTarget)}><${Ico} n="more" /></button><${Info} id="oggetti" /></span>
    </div><//>`;
  };

  I.BarraSelezione = function BarraSelezione({ ids, a, nOggetti, raggruppati, bloccati, colori }) {
    const c = useContext(I.Ctx);
    return html`<${NodeToolbar} nodeId=${ids} isVisible=${true} position=${Position.Top} offset=${12}><div className="barra-ogg nodrag nopan">
      <b className="bsel-n">${nOggetti} oggetti</b>
      ${c.ed && a.mandaZeno ? html`<button className="btn sm pri" onClick=${a.mandaZeno}>Manda a zeno</button>` : null}
      ${c.ed ? html`<button className="bo" title=${raggruppati ? 'Separa' : 'Raggruppa'} aria-label=${raggruppati ? 'Separa' : 'Raggruppa'} onClick=${raggruppati ? a.separa : a.raggruppa}><${Ico} n=${raggruppati ? 'ungroup' : 'group'} /></button>
      <button className="bo" title=${bloccati ? 'Sblocca' : 'Blocca'} aria-label=${bloccati ? 'Sblocca' : 'Blocca'} onClick=${a.bloccaSblocca}><${Ico} n=${bloccati ? 'unlock' : 'lock'} /></button>
      <${I.Tendina} titolo="Allinea e distribuisci" icona="alignL"><div className="tm-pann"><p className="tet">Allinea</p><div className="riga">${[['sx', 'alignL', 'a sinistra'], ['cx', 'alignC', 'al centro'], ['dx', 'alignR', 'a destra'], ['su', 'alignT', 'in alto'], ['cm', 'alignM', 'al centro in verticale'], ['giu', 'alignB', 'in basso']].map(([k, ic, n]) => html`<button key=${k} className="bo" title=${'Allinea ' + n} aria-label=${'Allinea ' + n} onClick=${() => a.allinea(k)}><${Ico} n=${ic} /></button>`)}</div>
        <p className="tet">Distribuisci${nOggetti < 3 ? ' (servono almeno 3 oggetti)' : ''}</p><div className="riga"><button className="bo" disabled=${nOggetti < 3} title="Distribuisci in orizzontale" aria-label="Distribuisci in orizzontale" onClick=${() => a.distribuisci('h')}><${Ico} n="distH" /></button><button className="bo" disabled=${nOggetti < 3} title="Distribuisci in verticale" aria-label="Distribuisci in verticale" onClick=${() => a.distribuisci('v')}><${Ico} n="distV" /></button><button className="btn sm" disabled=${nOggetti < 3} onClick=${a.griglia}><${Ico} n="grid3" />Disponi in griglia</button></div></div><//>
      ${colori ? html`<${I.Tendina} titolo="Colore" testo=${html`<span className="cs mini-cs rainbow" />`}>${griglia(lista(I.COLORI), null, (k) => a.colora(k))}<//>` : null}
      <button className="bo" title="Duplica" aria-label="Duplica" onClick=${a.duplica}><${Ico} n="copy" /></button><button className="bo rosso" title="Elimina" aria-label="Elimina" onClick=${a.elimina}><${Ico} n="trash" /></button>` : c.commenta ? html`<button className="bo" title="Commenta" aria-label="Commenta" onClick=${a.commenta}><${Ico} n="chat" /></button>` : null}
      <button className="bo" title="Altro" aria-label="Altro" data-pop="" onClick=${(e) => a.menuAltro(e.currentTarget)}><${Ico} n="more" /></button></div><//>`;
  };
})(window.N = window.N || {});
