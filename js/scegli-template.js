/* iris - finestra di scelta dei template: categorie, ricerca, varianti, "I miei template" (piano 254-267) */
(function (N) {
  'use strict';
  const I = N.I, U = N.U, UI = N.UI, KV = N.KV, esc = U.esc;
  const chiaveMiei = () => 'itpl:' + N.Shell.utente.id;
  I.mieiTemplate = async () => (await KV.get(chiaveMiei())) || [];
  I.salvaMioTemplate = (t) => KV.muta(chiaveMiei(), (l) => (l || []).concat([t]));
  const eliminaMio = (id) => KV.muta(chiaveMiei(), (l) => (l || []).filter((x) => x.id !== id));
  const cache = {};
  const prev = (chiave, fai, w, h) => cache[chiave + w] || (cache[chiave + w] = I.anteprima(fai(), w, h));
  const sceltaDa = (famiglia, variante) => { const predef = famiglia.varianti[0].id !== variante.id; return { famiglia: famiglia.id, variante: variante.id, contenuto: variante.fai(), nomeCornice: famiglia.nome + (predef ? ' - ' + variante.nome : '') }; };

  /* modo: 'nuova' (creazione) o 'inserisci' (lavagna aperta); restituisce { titolo, famiglia, variante, contenuto, cornice, nomeCornice } o null.
     esempio: solo con 'nuova', la funzione che crea e apre l'esempio completo; in fondo all'elenco compare la voce che la chiama */
  I.scegliTemplate = ({ modo, esempio }) => new Promise(async (ok) => {
    const nuova = modo === 'nuova', miei = await I.mieiTemplate(), recenti = I.pref('tplRecenti', []);
    const w = UI.modale('<div class="tp-wrap"><nav class="tp-cat" aria-label="Categorie"></nav><div class="tp-main"></div></div>', { classe: 'grande', chiusa: () => ok(null) });
    const cat = w.el.querySelector('.tp-cat'), main = w.el.querySelector('.tp-main');
    let cur = 'tutti', q = '', det = null, titolo = '', occupato = false; /* occupato: l'esempio sta nascendo, la finestra non accetta altre scelte */
    /* alcuni template hanno un modello gemello in zeno: la casella parte accesa e vale per questa finestra */
    let conGemella = true; const coppiaDi = (f) => (nuova && N.Shell.collegate() ? N.Insieme.COPPIE.find((c) => c.famiglia === f.id) || null : null);
    const voci = () => [['tutti', 'Tutti i template', null], recenti.length ? ['recenti', 'Recenti', null] : null, ['miei', 'I miei template', miei.length]].filter(Boolean);
    const disegnaCat = () => { cat.innerHTML = voci().map(([id, n, c]) => '<button data-cat="' + id + '" class="' + (cur === id && !det ? 'on' : '') + '">' + esc(n) + (c ? ' <span class="cnt">' + c + '</span>' : '') + '</button>').join('') + '<p class="ey">Casi d\'uso</p>' + I.CATEGORIE.map((c) => '<button data-cat="' + c.id + '" class="' + (cur === c.id && !det ? 'on' : '') + '">' + esc(c.nome) + '</button>').join(''); };
    const tutteFamiglie = () => I.TEMPLATE.filter((f) => nuova || f.id !== 'vuota');
    const filtra = () => {
      const n = I.normalizza(q.trim()), nomeCat = (id) => (I.CATEGORIE.find((c) => c.id === id) || {}).nome || '';
      let l = tutteFamiglie();
      if (cur === 'recenti') l = recenti.map((r) => { const [f, v] = r.split('/'); const t = I.trovaTemplate(f, v); return t ? { famiglia: t.famiglia, variante: t.variante } : null; }).filter(Boolean).map((x) => x.famiglia);
      else if (cur !== 'tutti' && cur !== 'miei') l = l.filter((f) => f.categoria === cur && f.id !== 'vuota');
      if (n) l = l.filter((f) => I.normalizza([f.nome, f.desc, nomeCat(f.categoria)].concat(f.varianti.map((v) => v.nome)).join(' ')).includes(n));
      return l;
    };
    const scheda = (f) => '<button class="tp-sch" data-fam="' + f.id + '"><span class="tp-pv">' + prev(f.id + '/' + f.varianti[0].id, f.varianti[0].fai, 320, 200) + '</span><b>' + esc(f.nome) + '</b><small class="muted">' + esc(f.desc) + '</small>' + (f.varianti.length > 1 ? '<span class="chip">' + f.varianti.length + ' varianti</span>' : '') + '</button>';
    const testa = () => '<div class="tp-testa">' + (nuova ? '<label class="campo"><span>Titolo della lavagna</span><input name="t" placeholder="' + esc(det && det.fam ? det.fam.nome : 'Senza titolo') + '" value="' + esc(titolo) + '"></label>' : '') + '<label class="campo"><span>Cerca</span><input type="search" name="q" placeholder="Cerca per nome o categoria" value="' + esc(q) + '" aria-label="Cerca per nome o categoria"></label></div>';
    const disegna = () => {
      disegnaCat();
      if (det) { const f = det.fam, v = det.mio ? null : f.varianti.find((x) => x.id === det.v) || f.varianti[0], cornice = I.pref('tplCornice', true), coppia = !det.mio && coppiaDi(f);
        main.innerHTML = testa() + '<div class="tp-det"><button class="btn sm link" data-indietro>‹ Tutti i template</button><div class="tp-grande">' + (det.mio ? I.anteprima({ oggetti: f.oggetti, connettori: f.connettori }, 640, 380) : prev(f.id + '/' + v.id, v.fai, 640, 380)) + '</div><h2>' + esc(f.nome) + '</h2><p class="muted">' + esc(det.mio ? 'Un tuo template' : v.desc || f.desc) + '</p>' +
          (!det.mio && f.varianti.length > 1 ? '<p class="ey">Varianti</p><div class="tp-var">' + f.varianti.map((x) => '<button data-v="' + x.id + '" class="' + (x.id === v.id ? 'on' : '') + '"><span class="tp-pv">' + prev(f.id + '/' + x.id, x.fai, 160, 100) + '</span><span>' + esc(x.nome) + '</span></button>').join('') + '</div>' : '') +
          (f.id !== 'vuota' ? '<label class="sw"><input type="checkbox" name="cornice"' + (cornice ? ' checked' : '') + '><span>Inserisci dentro una cornice con il nome del template</span></label>' : '') +
          (coppia ? '<label class="sw gemella"><input type="checkbox" name="gemella"' + (conGemella ? ' checked' : '') + '><span><b>Crea anche la board gemella in zeno</b><small class="muted">Modello "' + esc(coppia.nomeModello) + '": le due si aprono l\'una dall\'altra</small></span></label>' : '') +
          '<div class="azioni"><button class="btn" data-x>Annulla</button><button class="btn pri" data-conferma>' + (nuova ? (coppia && conGemella ? 'Crea lavagna e board' : 'Crea lavagna') : 'Inserisci') + '</button></div></div>'; return; }
      let h = testa();
      if (cur === 'miei') h += miei.length ? '<div class="tp-griglia">' + miei.filter((t) => !q.trim() || I.normalizza(t.nome).includes(I.normalizza(q.trim()))).map((t) => '<div class="tp-sch tp-mio" data-mio="' + esc(t.id) + '" role="button" tabindex="0"><span class="tp-pv">' + I.anteprima(t, 320, 200) + '</span><b>' + esc(t.nome) + '</b><small class="muted">' + esc(U.data(t.creato)) + '</small><button class="btn sm" data-del="' + esc(t.id) + '">Elimina</button></div>').join('') + '</div>' : '<p class="muted vuoto">Non hai ancora salvato template. Seleziona più oggetti in una lavagna e scegli "Salva come template".</p>';
      else { const l = filtra(); h += '<h3 class="h3">' + esc(cur === 'tutti' ? 'Tutti i template' : cur === 'recenti' ? 'Recenti' : (I.CATEGORIE.find((c) => c.id === cur) || {}).nome) + '</h3>' + (l.length ? '<div class="tp-griglia">' + l.map(scheda).join('') + '</div>' : '<p class="muted vuoto">Nessun template trovato.</p>'); }
      if (nuova && esempio) h += '<p class="tp-es muted"><span>Preferisci prima guardare?</span><button type="button" class="btn link" data-esempio' + (occupato ? ' disabled>Creo l\'esempio...' : '>Apri un esempio completo') + '</button></p>';
      main.innerHTML = h;
    };
    /* la stessa creazione del benvenuto: la finestra resta aperta e ferma finché l'esempio non c'è, così un secondo clic non ne crea un altro;
       se non riesce (l'errore lo mostra chi crea) la voce torna attiva */
    const apriEsempio = () => { occupato = true; disegna(); const prima = location.hash; Promise.resolve(esempio()).catch(() => { /* */ }).then(() => { occupato = false; if (location.hash !== prima) { ok(null); if (w.el.isConnected) w.el.parentNode.remove(); } else if (w.el.isConnected) disegna(); }); };
    const conferma = () => {
      if (occupato) return;
      const f = det.fam, cornice = (main.querySelector('[name=cornice]') || {}).checked !== false && f.id !== 'vuota'; I.salvaPref('tplCornice', !!(main.querySelector('[name=cornice]') || { checked: true }).checked);
      const t = (main.querySelector('[name=t]') || {}).value, base = det.mio ? { famiglia: 'miei', variante: f.id, contenuto: { oggetti: f.oggetti, connettori: f.connettori }, nomeCornice: f.nome } : sceltaDa(f, f.varianti.find((x) => x.id === det.v) || f.varianti[0]);
      if (!det.mio) { const r2 = [base.famiglia + '/' + base.variante].concat(recenti.filter((x) => x !== base.famiglia + '/' + base.variante)).slice(0, 6); I.salvaPref('tplRecenti', r2); }
      ok(Object.assign(base, { cornice, titolo: nuova ? ((t || '').trim() || (f.id === 'vuota' ? 'Senza titolo' : f.nome)) : null, gemella: !det.mio && conGemella ? coppiaDi(f) : null })); w.el.parentNode.remove();
    };
    const apriDet = (f, v, mio) => { det = { fam: f, v: v || f.varianti[0].id, mio: !!mio }; disegna(); };
    w.el.addEventListener('click', (e) => {
      if (occupato) return; if (e.target.closest('[data-esempio]')) return apriEsempio();
      const c = e.target.closest('[data-cat]'), s = e.target.closest('[data-fam]'), v = e.target.closest('[data-v]'), m = e.target.closest('[data-mio]'), d = e.target.closest('[data-del]');
      /* niente conferma: l'eliminazione si annulla dall'avviso (S30) */
      if (d) { e.stopPropagation(); const i = miei.findIndex((x) => x.id === d.dataset.del), t = miei[i]; if (!t) return; eliminaMio(t.id).then(() => { miei.splice(miei.indexOf(t), 1); disegna(); UI.toast('Template "' + t.nome + '" eliminato', '', { testo: 'Annulla', fai: () => I.salvaMioTemplate(t).then(() => { if (!miei.includes(t)) miei.splice(Math.min(i, miei.length), 0, t); if (w.el.isConnected) disegna(); }).catch(UI.errore) }); }).catch(UI.errore); return; }
      if (c) { cur = c.dataset.cat; det = null; disegna(); } else if (s) apriDet(I.TEMPLATE.find((f) => f.id === s.dataset.fam)); else if (m) { const t = miei.find((x) => x.id === m.dataset.mio); if (t) apriDet({ id: t.id, nome: t.nome, oggetti: t.oggetti, connettori: t.connettori, varianti: [] }, null, true); }
      else if (v) { det.v = v.dataset.v; const t = main.querySelector('[name=t]'); if (t) titolo = t.value; disegna(); } else if (e.target.closest('[data-indietro]')) { det = null; disegna(); } else if (e.target.closest('[data-conferma]')) conferma();
    });
    w.el.addEventListener('dblclick', (e) => { const v = e.target.closest('[data-v]'); if (v && det) { det.v = v.dataset.v; conferma(); } });
    w.el.addEventListener('input', (e) => { if (e.target.name === 'q') { q = e.target.value; const pos = e.target.selectionStart; /* scrivere nella ricerca dal dettaglio riporta all'elenco */ if (det) { det = null; if (cur === 'miei' || cur === 'recenti') cur = 'tutti'; } disegna(); const n = main.querySelector('[name=q]'); n.focus(); n.setSelectionRange(pos, pos); } if (e.target.name === 't') titolo = e.target.value; });
    w.el.addEventListener('change', (e) => { if (e.target.name === 'gemella') { conGemella = e.target.checked; main.querySelector('[data-conferma]').textContent = conGemella ? 'Crea lavagna e board' : 'Crea lavagna'; } });
    w.el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.name === 't' && det) conferma(); });
    disegna();
  });
})(window.N = window.N || {});
