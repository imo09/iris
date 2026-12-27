/* iris - avvio dell'app: configurazione del guscio, lavagna nuova da template, backup, home, dati di prova elaborati */
(function (N) {
  'use strict';
  const U = N.U, UI = N.UI, D = N.D, I = N.I, esc = U.esc, ico = UI.ico;
  const Y = window.IrisLib.Y;

  const LOGO = '<svg class="logo" viewBox="0 0 32 32" aria-hidden="true"><rect class="lt" x=".5" y=".5" width="31" height="31" rx="7.5" fill="#0E1D2A"/><rect x="7" y="7" width="12" height="12" rx="3" fill="#E8A867"/><rect x="13" y="13" width="12" height="12" rx="3" fill="#9FCFC6"/><path d="M16 13h3v3a3 3 0 0 1-3 3h-3v-3a3 3 0 0 1 3-3z" fill="#F6EFDD"/></svg>';
  const ICO_DOC = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="4" y="4" width="10" height="10" rx="2.5"/><rect x="10" y="10" width="10" height="10" rx="2.5"/></svg>';

  /* scrive il contenuto in una lavagna (template, dati di prova, ripristino) e ne salva l'anteprima per la home */
  async function scrivi(id, c) {
    const x = await D.iris.apri(id), M = I.modello(x.doc, { senzaUndo: true });
    M.scriviTutto(Object.assign({ oggetti: [], connettori: [] }, c));
    await new Promise((ok) => setTimeout(ok, 400)); x.chiudi();
    try { await N.KV.set('ianteprima:' + id, I.anteprima(c, 160, 100)); } catch (e) { /* */ }
  }

  /* l'esempio completo si chiede dal benvenuto o dal fondo della finestra dei template: in entrambi i casi è questa chiamata */
  const ESEMPIO = 'Vetrina di iris', apriEsempio = () => N.Shell.nuovo({ titolo: ESEMPIO, esempio: true });
  function sceltaNuovo() { return I.scegliTemplate({ modo: 'nuova', esempio: apriEsempio }); }
  const contenutoDa = (scelta) => (scelta && scelta.contenuto && (scelta.contenuto.oggetti || []).length ? I.istanzia(scelta.contenuto, 0, 0, U.uid, { contenitore: scelta.cornice ? scelta.nomeCornice : undefined }) : null);

  /* home: template in evidenza (K1) e anteprime delle lavagne (K2) */
  const IN_EVIDENZA = [['brainstorming', 'domanda'], ['retrospettiva', 'bma'], ['kanban', 'base'], ['riunione', 'agenda'], ['percorso', 'base'], ['flowchart', 'semplice']];
  const schedaTp = ([f, v], classe, W, H, conDesc) => { const t = I.trovaTemplate(f, v); return '<button class="tp-sch ' + classe + '" data-f="' + f + '" data-v="' + v + '"><span class="tp-pv">' + I.anteprima(t.variante.fai(), W, H) + '</span><b>' + esc(t.famiglia.nome) + '</b>' + (conDesc ? '<small class="muted">' + esc(t.famiglia.desc) + '</small>' : '') + '</button>'; };
  function introHome(el, Shell) {
    if (!el) return;
    el.innerHTML = '<section class="tp-home"><div class="tp-home-t"><h2 class="sez">Parti da un template</h2><button class="btn sm" data-tutti>' + ico('grid') + 'Tutti i template</button></div><div class="tp-home-l">' + IN_EVIDENZA.map((x) => schedaTp(x, 'tp-picc', 200, 120)).join('') + '</div></section>';
    let occupato = false; /* una partenza alla volta: un secondo clic durante la creazione non crea una seconda lavagna */
    el.onclick = async (e) => {
      const b = e.target.closest('[data-tutti], [data-f], [data-vuota], [data-esempio]'); if (!b || occupato) return; occupato = true;
      try {
        if (b.hasAttribute('data-tutti')) await Shell.nuovo();
        else if (b.hasAttribute('data-vuota')) await Shell.nuovo({ titolo: 'Senza titolo' });
        else if (b.hasAttribute('data-esempio')) { const testo = b.innerHTML; b.disabled = true; b.textContent = 'Creo l\'esempio...'; try { await apriEsempio(); } finally { if (b.isConnected) { b.disabled = false; b.innerHTML = testo; } } }
        else { const t = I.trovaTemplate(b.dataset.f, b.dataset.v); await Shell.nuovo({ titolo: t.famiglia.nome, famiglia: t.famiglia.id, variante: t.variante.id, contenuto: t.variante.fai(), cornice: I.pref('tplCornice', true), nomeCornice: t.famiglia.nome }); }
      } finally { occupato = false; }
    };
  }
  /* benvenuto: a home vuota (nessuna lavagna propria o condivisa) la striscia dei template lascia il posto a partenze grandi e
     all'esempio completo, che nasce solo quando lo si chiede. I clic li raccoglie il gestore di introHome */
  function benvenuto(el) {
    const dove = U.$('#intro-home', el); if (!dove) return;
    dove.innerHTML = '<section class="bv" aria-labelledby="bv-t"><div class="bv-testa"><h2 id="bv-t">Da dove vuoi partire?</h2><p class="muted">Parti da un foglio bianco o da un template: lo spazio è infinito e puoi sempre cambiare idea.</p></div>' +
      '<div class="bv-l"><button class="tp-sch bv-p" data-vuota><span class="tp-pv bv-piu">' + ico('plus') + '</span><b>Lavagna vuota</b><small class="muted">Si parte da zero</small></button>' + IN_EVIDENZA.slice(0, 3).map((x) => schedaTp(x, 'bv-p', 320, 200, true)).join('') + '</div>' +
      '<div class="bv-piede"><button class="btn" data-tutti>' + ico('grid') + 'Tutti i template</button><div class="bv-es"><p><b>Preferisci prima guardare?</b> <span class="muted">"' + esc(ESEMPIO) + '" è una lavagna già piena, con ogni funzione da provare. Diventa tua: la modifichi o la elimini quando vuoi.</span></p><button class="btn" data-esempio>' + ico('eye') + 'Apri un esempio completo</button></div></div></section>';
  }
  async function decoraHome(el, docs) {
    if (!(docs || []).some((d) => !d.eliminato)) benvenuto(el);
    for (const a of U.$$('.dcard[data-doc]', el)) { try { const p = await N.KV.get('ianteprima:' + a.dataset.doc), ic = a.querySelector('.dico'); if (typeof p === 'string' && p.indexOf('<svg') === 0 && ic) { const im = new Image(); im.alt = ''; im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(p); ic.textContent = ''; ic.appendChild(im); ic.classList.add('conanteprima'); } /* come immagine: una stringa vecchia o manomessa non esegue nulla */ } catch (e) { /* */ } }
  }

  /* ---------- dati di prova elaborati: ogni esempio mostra molte funzioni ---------- */
  const { P, F, S, T, E, Lb, M: Em, A, SC } = I.tpl, C = I.COLORI, TN = I.TINTE, TR = I.TRATTI;
  const con = (t, pre, dx, dy) => ({ oggetti: t.oggetti.map((o) => Object.assign({}, o, { id: pre + o.id, x: o.x + dx, y: o.y + dy })), connettori: t.connettori.map((e) => Object.assign({}, e, { id: pre + e.id, da: pre + e.da, a: pre + e.a })) });
  const bl = (o) => Object.assign(o, { bloccato: true });
  const aut = (o, u) => Object.assign(o, { autore: u });
  const onda = (id, x, y, w, col, sp) => { const pts = []; for (let i = 0; i <= 24; i++) pts.push((i * w / 24).toFixed(1) + ',' + (8 + Math.sin(i / 2.2) * 6).toFixed(1)); return { id, tipo: 'disegno', x, y, w, h: 16, w0: w, h0: 16, punti: pts.join(' '), colore: col || TR.ruggine, spessore: sp || 3, opacita: 1, z: 5 }; };
  const tratto = (id, x, y, w, h, pts, col, sp, op) => ({ id, tipo: 'disegno', x, y, w, h, w0: w, h0: h, punti: pts, colore: col, spessore: sp, opacita: op == null ? 1 : op, z: 5 });
  const mettiVoti = (v, l) => { Object.keys(l).forEach((id) => l[id].forEach((u) => { v[id + '|' + u] = 1; })); return v; };
  const svgData = (s) => 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(s)));
  const testoData = (s) => 'data:text/plain;base64,' + btoa(unescape(encodeURIComponent(s)));

  function contenutoNomi() {
    const pp = (id, x, y, t, c, a, w, h) => aut(P(id, x, y, t, c, w || 160, h || 130), a || 'p-simo'), o = [];
    o.push(bl(F('f1', 0, 0, 940, 640, 'Brainstorming nomi', TN.grigio)), bl(T('t1', 160, 40, 'Che nome diamo alla nuova app?', 28, 620)), onda('w1', 200, 98, 540));
    o.push(pp('n1', 40, 150, 'zeno\nbreve, si ricorda', C.giallo, 'p-simo'), pp('n2', 230, 150, 'rotta', C.verde, 'p-giulia'), pp('n3', 420, 150, 'bussola', C.azzurro, 'p-marco'), pp('n4', 610, 150, 'scia', C.rosa, 'p-simo'), pp('n9', 780, 150, 'ancora', C.lime, 'p-giulia', 130, 130));
    o.push(pp('n5', 40, 330, 'Deve funzionare anche in inglese', C.lavanda, 'p-giulia'), pp('n6', 230, 330, 'Minuscolo, come le altre app', C.ottone, 'p-simo'), pp('n10', 420, 330, 'Meglio una parola sola', C.arancio, 'p-marco'));
    o.push(Object.assign(pp('n7', 40, 500, 'rotta.app', C.giallo, 'p-giulia', 130, 110), { gruppo: 'varianti' }), Object.assign(pp('n8', 190, 500, 'zeno.app', C.giallo, 'p-simo', 130, 110), { gruppo: 'varianti' }), Object.assign(pp('n11', 340, 500, 'scia.io', C.giallo, 'p-marco', 130, 110), { gruppo: 'varianti' }), Lb('lv', 40, 475, 'Varianti di dominio (gruppo)', 300));
    o.push(Em('em1', 215, 120, '⭐', 44), Em('em2', 600, 120, '👍', 44), SC('sc1', 40, 700, 600, 170, 'Quanto ci convince "zeno"?', 'Per niente', 'Del tutto'));
    o.push(F('f2', 1020, 0, 560, 300, 'Criteri di scelta', TN.sabbia), P('k1', 1040, 60, 'Si ricorda', C.verde, 160, 110), P('k2', 1220, 60, 'Libero come dominio', C.verde, 160, 110), P('k3', 1400, 60, 'Nessun marchio simile', C.verde, 160, 110), Lb('lk', 1040, 195, 'Vale più il primo: si ricorda', 400));
    o.push(S('s1', 1020, 400, 190, 80, 'ellisse', 'Scelta finale', C.verde), S('s2', 1300, 400, 190, 80, 'rett', 'Verifica marchi'), S('s3', 1300, 560, 190, 110, 'rombo', 'Libero?', C.giallo), S('s4', 1020, 580, 190, 80, 'documento', 'Registra il nome', C.rosa), A('a1', 1600, 615), Em('em3', 1100, 330, '🎯', 56));
    o.push({ id: 'lnk', tipo: 'link', x: 1020, y: 720, w: 300, h: 84, url: 'https://nautargo.com', titolo: 'Il sito dello studio' }, tratto('sk', 1380, 730, 140, 60, '5,50 30,10 55,45 80,8 105,40 130,12', TR.blu, 4));
    const k = [E('c1', 'n4', 's1', 'b', 't', 'la preferita', { tipo: 'curva', stile: 'tratteggiata', colore: TR.blu, spessore: 3 }), E('c2', 's1', 's2', 'r', 'l', 'poi', { colore: TR.inchiostro }), E('c3', 's2', 's3', 'b', 't'), E('c4', 's3', 's4', 'l', 'r', 'sì', { tipo: 'dritta', inizio: 'cerchio', fine: 'triangolo', colore: TR.verderame }), E('c5', 's3', 'a1', 'r', 'l', 'no, ricomincia', { tipo: 'dritta', stile: 'puntinata', colore: TR.ruggine, spessore: 3 })];
    return { oggetti: o, connettori: k, voti: mettiVoti({}, { n1: ['p-simo', 'p-giulia'], n2: ['p-giulia'], n4: ['p-simo'], n6: ['p-simo', 'p-giulia', 'p-marco'], n10: ['p-marco'] }), risposte: { 'sc1|p-simo': 0.82, 'sc1|p-giulia': 0.62, 'sc1|p-marco': 0.35 } };
  }
  function contenutoRetro() {
    const t = I.trovaTemplate('retrospettiva', 'bma').variante.fai(), o = t.oggetti.map((x) => Object.assign({}, x)), per = (id) => o.find((q) => q.id === id), aggiungi = (q) => o.push(q);
    const testi = { p0_0: ['Consegne puntuali', 'p-simo'], p0_1: ['Riunioni brevi', 'p-giulia'], p1_0: ['Troppe email', 'p-marco'], p1_1: ['Documenti sparsi', 'p-giulia'], p2_0: ['Una board unica', 'p-simo'], p2_1: ['Revisione ogni venerdì', 'p-giulia'] };
    Object.keys(testi).forEach((id) => { per(id).testo = testi[id][0]; per(id).autore = testi[id][1]; });
    [['p0_2', 'Ottima collaborazione in dogfooding', 20 + 150 * 0, 'p-marco'], ['p1_2', 'Notifiche duplicate', 0, 'p-simo'], ['p2_2', 'Chiusura mensile del backlog', 0, 'p-giulia']].forEach(([id, tx, , a], i) => aggiungi(aut(P(id, 20 + i * 390, 360, tx, [C.verde, C.rosa, C.azzurro][i], 155, 130), a)));
    aggiungi(Em('e1', 300, 250, '🎉', 48)); aggiungi(Em('e2', 700, 250, '😟', 48)); aggiungi(Em('e3', 1090, 250, '🚀', 48));
    aggiungi(F('f4', 0, 650, 1200, 280, 'Impegni per novembre', TN.sabbia)); ['Una sola cartella condivisa', 'Spegnere le notifiche doppie', 'Retrospettiva ogni 2 settimane'].forEach((tx, i) => aggiungi(aut(P('i' + i, 30 + i * 270, 710, tx, C.ottone, 240, 130), 'p-simo')));
    aggiungi(SC('sc', 0, -250, 600, 170, 'Come valuti ottobre?', 'Da dimenticare', 'Da ripetere')); aggiungi(bl(T('tt', 640, -230, 'Ottobre in una frase', 20, 360)));
    const k = [E('r1', 'p1_0', 'i1', 'b', 't', 'si risolve con', { tipo: 'curva', stile: 'tratteggiata', colore: TR.verderame }), E('r2', 'p1_1', 'i0', 'b', 't', '', { tipo: 'curva', stile: 'tratteggiata', colore: TR.verderame }), E('r3', 'p2_1', 'i2', 'b', 't', '', { tipo: 'ortogonale', colore: TR.blu })];
    return { oggetti: o, connettori: k, voti: mettiVoti({}, { p1_0: ['p-simo', 'p-giulia', 'p-marco'], p1_1: ['p-simo', 'p-giulia'], p2_1: ['p-simo'], p0_0: ['p-marco'], i1: ['p-giulia', 'p-marco'], i0: ['p-simo'] }), risposte: { 'sc|p-simo': 0.7, 'sc|p-giulia': 0.55, 'sc|p-marco': 0.78 } };
  }
  function contenutoWorkshop(fileId, brief) {
    const o = [], k = [];
    o.push(bl(F('ist', 0, -260, 760, 200, 'Istruzioni', TN.sabbia)), bl(T('ist-t', 30, -190, 'Benvenuti! A sinistra il profilo del cliente, a destra il suo percorso. Aggiungete post-it, votate le idee migliori e usate il timer per i tempi.', 16, 700)));
    const pe = con(I.trovaTemplate('persona', 'base').variante.fai(), 'pe-', 0, 0), cj = con(I.trovaTemplate('percorso', 'base').variante.fai(), 'cj-', 900, 0);
    const testo = { 'pe-pn': 'Chiara Bassi', 'pe-pe': '28 anni', 'pe-po': 'Sviluppatrice', 'pe-pi': 'Viaggi zaino in spalla, fotografia, cucina locale', 'pe-ps': 'Vuole organizzare due settimane nel Sud-est asiatico ma si sente sopraffatta dalla pianificazione.', 'pe-pb': 'Strumenti semplici per pianificare e prenotare', 'pe-pp': 'Troppe opzioni, prezzi poco chiari', 'pe-pg': 'Un itinerario su misura e nel budget', 'pe-pc': 'Prima volta da sola in un viaggio con più paesi',
      'cj-p0_0': 'Cerca mete popolari', 'cj-p0_1': 'Salva i luoghi preferiti', 'cj-p0_2': 'Prenota voli e ostelli', 'cj-p0_3': 'Condivide le foto', 'cj-p3_0': 'Non so da dove cominciare', 'cj-p3_1': 'Troppe alternative', 'cj-p3_2': 'Non so se rientro nel budget', 'cj-p4_0': 'Itinerari suggeriti', 'cj-p4_2': 'Confronto prezzi chiaro' };
    pe.oggetti.concat(cj.oggetti).forEach((q) => { if (testo[q.id]) q.testo = testo[q.id]; });
    pe.oggetti.concat(cj.oggetti).forEach((q) => { if (q.id === 'pe-foto') q.testo = '👩‍💻'; });
    pe.oggetti.concat(cj.oggetti).forEach((q) => { if (q.tipo === 'cornice' && /^cj-r/.test(q.id)) q.bloccato = true; });
    o.push(...pe.oggetti, ...cj.oggetti); k.push(...pe.connettori, ...cj.connettori);
    k.push(E('ispira', 'pe-ps', 'cj-h0', 'r', 'l', 'ispira', { tipo: 'curva', stile: 'tratteggiata', inizio: 'nessuna', fine: 'triangolo', colore: TR.viola }));
    o.push(SC('scala', 0, 640, 600, 170, 'Quanto conosciamo questo cliente?', 'Per niente', 'Benissimo'));
    o.push({ id: 'brief', tipo: 'allegato', x: 0, y: 860, w: 260, h: 76, file: fileId, nome: 'Brief del workshop.txt', mime: 'text/plain', dimensione: brief });
    o.push(Object.assign(aut(P('gi0', 900, 1200, 'Pianificatore guidato', C.verde, 160, 130), 'p-giulia'), { gruppo: 'idee' }), Object.assign(aut(P('gi1', 1080, 1200, 'Avvisi sui prezzi', C.verde, 160, 130), 'p-marco'), { gruppo: 'idee' }), Object.assign(aut(P('gi2', 1260, 1200, 'Itinerari della community', C.verde, 160, 130), 'p-simo'), { gruppo: 'idee' }), Lb('gil', 900, 1170, 'Idee del workshop (gruppo)', 320));
    o.push(Em('ew', 640, 690, '💡', 64), tratto('d1', 300, 880, 200, 40, '5,30 50,8 100,30 150,8 195,30', TR.ottone, 4, 1));
    return { oggetti: o, connettori: k, voti: mettiVoti({}, { gi0: ['p-giulia', 'p-simo'], gi1: ['p-marco'], gi2: ['p-simo', 'p-giulia', 'p-marco'] }), risposte: { 'scala|p-giulia': 0.62, 'scala|p-marco': 0.35, 'scala|p-simo': 0.5 } };
  }
  function contenutoVetrina(imgId, fileId, fSize) {
    const o = [], k = [], cl = Object.values(C);
    o.push(bl(T('vt', 0, -150, 'Vetrina di iris: ogni funzione in una lavagna', 36, 900)), bl(T('vs', 0, -90, 'Prova a spostare, collegare, raggruppare, votare, disegnare, cercare e presentare. Le cornici sono bloccate: si sbloccano dal lucchetto.', 16, 900)));
    /* A: post-it */
    o.push(bl(F('A', 0, 0, 1000, 330, 'Post-it: dodici colori, testo che si adatta', TN.grigio))); cl.forEach((c, i) => o.push(aut(P('pa' + i, 20 + (i % 6) * 160, 50 + Math.floor(i / 6) * 140, ['Una idea breve', 'Un testo molto più lungo che si riduce da solo per stare nel foglietto senza uscire dai bordi', 'Medio', 'Prova a scrivere qui', 'Ok', 'Qualche parola in più per vedere come si adatta'][i % 6], c, 140, 120), ['p-simo', 'p-giulia', 'p-marco'][i % 3])));
    /* B: forme */
    o.push(bl(F('B', 0, 380, 1000, 340, 'Forme: dodici sagome, riempimento e bordo a scelta', TN.azzurro))); I.FORME.forEach(([f, n], i) => { const c = i % 4, r = Math.floor(i / 4); o.push(Object.assign(S('fo' + i, 30 + c * 240, 440 + r * 95, 200, 80, f, n, i % 3 === 0 ? 'trasparente' : cl[(i * 3) % 12]), i === 1 ? { bordoStile: 'tratteggiata', bordoSpessore: 2, bordoColore: TR.blu } : i === 5 ? { bordoSpessore: 4, bordoColore: TR.ruggine } : i === 8 ? { bordoStile: 'puntinata', bordoSpessore: 4 } : {})); });
    /* C: linee */
    o.push(bl(F('C', 1100, 0, 1020, 560, 'Linee: tipi, estremità, stili, spessori e colori', TN.sabbia)));
    const stili = [{ tipo: 'ortogonale', fine: 'triangolo' }, { tipo: 'dritta', inizio: 'triangolo', fine: 'triangolo', colore: TR.blu }, { tipo: 'curva', stile: 'tratteggiata', fine: 'freccia', colore: TR.verderame, spessore: 3 }, { tipo: 'dritta', stile: 'puntinata', spessore: 5, fine: 'cerchio', colore: TR.ruggine }, { tipo: 'curva', inizio: 'cerchioVuoto', fine: 'rombo', colore: TR.viola }, { tipo: 'ortogonale', inizio: 'barra', fine: 'barra', spessore: 3, colore: TR.inchiostro }];
    stili.forEach((s, i) => { const y = 60 + i * 76; o.push(S('l' + i, 1130, y, 120, 46, 'arrotondato', ['ortogonale', 'doppia', 'curva', 'puntinata', 'cerchio-rombo', 'barre'][i], C.bianco), S('m' + i, 1480, y, 120, 46, 'arrotondato', 'Arrivo ' + (i + 1), C.bianco)); k.push(E('lc' + i, 'l' + i, 'm' + i, 'r', 'l', i === 2 ? 'con testo' : '', s)); });
    o.push(A('fa', 1700, 120), A('fb', 1960, 240), A('fc', 1700, 400), A('fd', 1960, 400)); k.push(E('lf1', 'fa', 'fb', 'r', 'l', 'linea libera', { tipo: 'curva', fine: 'triangolo', colore: TR.verde, spessore: 3 }), E('lf2', 'fc', 'fd', 'r', 'l', '', { tipo: 'dritta', inizio: 'nessuna', fine: 'nessuna', colore: TR.ottone, spessore: 5 }));
    o.push(Lb('lct', 1700, 70, 'Linee libere con le ancore', 300));
    /* D: testo */
    o.push(bl(F('D', 1100, 620, 1020, 320, 'Testo: dimensione, grassetto, allineamento e colore', TN.lavanda)));
    o.push(T('x1', 1130, 670, 'Titolo grande', 36, 400), Object.assign(T('x2', 1130, 730, 'Testo medio in blu', 20, 300), { coloreTesto: TR.blu }), Object.assign(T('x3', 1130, 780, 'Testo piccolo, non in grassetto', 14, 300), { grassetto: false }), Object.assign(T('x4', 1520, 670, 'A destra', 24, 560), { allinea: 'destra', coloreTesto: TR.ruggine }), Object.assign(T('x5', 1520, 730, 'Al centro', 24, 560), { allinea: 'centro', coloreTesto: TR.verderame }));
    o.push(Object.assign(S('x6', 1130, 840, 220, 70, 'stella', 'Stella', C.giallo), { bordoColore: TR.ottone, bordoSpessore: 2 }), Object.assign(S('x7', 1380, 840, 220, 70, 'cilindro', 'Database', 'trasparente'), { bordoSpessore: 2 }), Object.assign(S('x8', 1630, 840, 220, 70, 'fumetto', 'Fumetto senza bordo', C.rosa), { bordoSpessore: 0 }));
    /* E: collaborare */
    o.push(bl(F('E', 0, 800, 1000, 460, 'Collaborare: voti, risposte, emoji e reazioni', TN.verde)));
    o.push(SC('es', 20, 850, 600, 170, 'Quanto è chiara questa lavagna?', 'Per niente', 'Del tutto'), Lb('el', 650, 860, 'Avvia una votazione dal pulsante Vota, o prova timer e reazioni in alto a destra.', 330));
    ['👍', '❤️', '😂', '🎉', '👏', '🤔'].forEach((e, i) => o.push(Em('em' + i, 20 + i * 80, 1060, e, 56)));
    [['v1', 'Voti con puntini', C.giallo], ['v2', 'Votato da tutti', C.verde], ['v3', 'Senza voti', C.azzurro]].forEach(([id, t, c], i) => o.push(aut(P(id, 540 + i * 150, 1050, t, c, 140, 120), 'p-giulia')));
    /* F: gruppi, blocco, ordine */
    o.push(bl(F('F', 1100, 1000, 1020, 300, 'Gruppi, blocco e ordine di sovrapposizione', TN.rosa)));
    ['Un gruppo: un clic li seleziona tutti', 'Il doppio clic modifica uno solo', 'Ctrl+Maiusc+G per separarli'].forEach((t, i) => o.push(Object.assign(aut(P('g' + i, 1130 + i * 170, 1060, t, C.lavanda, 160, 120), 'p-marco'), { gruppo: 'gv' })));
    o.push(bl(aut(P('bl', 1660, 1060, 'Bloccato: non si sposta', C.corallo, 160, 120), 'p-simo')), Object.assign(P('z1', 1850, 1060, 'Sotto', C.giallo, 130, 110), { z: 1 }), Object.assign(P('z2', 1880, 1090, 'Sopra', C.verde, 130, 110), { z: 2 }));
    /* G: allegati e link */
    o.push(bl(F('G', 0, 1310, 1000, 220, 'Allegati, link e immagini', TN.sabbia)), { id: 'gi', tipo: 'immagine', x: 20, y: 1360, w: 150, h: 120, file: imgId }, { id: 'ga', tipo: 'allegato', x: 190, y: 1370, w: 260, h: 76, file: fileId, nome: 'Note di prova.txt', mime: 'text/plain', dimensione: fSize }, { id: 'gl', tipo: 'link', x: 470, y: 1366, w: 300, h: 84, url: 'https://nautargo.com', titolo: 'nautargo' }, Lb('gt', 790, 1380, 'Trascina qui un file, incolla un\'immagine o un indirizzo', 190));
    /* H: disegno */
    o.push(bl(F('H', 1100, 1360, 1020, 300, 'Disegno a mano libera: penna, evidenziatore, gomma', TN.grigio)), onda('h1', 1140, 1430, 300, TR.blu, 4), onda('h2', 1140, 1480, 300, TR.verderame, 8), tratto('h3', 1500, 1420, 260, 120, '10,60 40,20 80,100 120,20 160,100 200,20 250,70', TR.ruggine, 4), tratto('h4', 1140, 1560, 500, 40, '5,20 500,22', C.giallo, 16, 0.35), tratto('h5', 1800, 1420, 120, 120, '60,6 100,30 112,70 90,108 40,108 8,70 20,30 60,6', TR.viola, 4));
    return { oggetti: o, connettori: k, voti: mettiVoti({}, { v1: ['p-simo', 'p-giulia'], v2: ['p-simo', 'p-giulia', 'p-marco'], pa1: ['p-marco'], g0: ['p-giulia'] }), risposte: { 'es|p-simo': 0.9, 'es|p-giulia': 0.7 } };
  }

  /* i due file della vetrina: una nota di testo e il marchio */
  const fileVetrina = async (id) => ({ fn: await D.file.carica(id, testoData('Questo è un file di prova allegato alla lavagna.\nSi scarica con il pulsante sulla scheda.'), 'Note di prova.txt', 'text/plain'),
    fi: await D.file.carica(id, svgData('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 150 120"><rect width="150" height="120" rx="10" fill="#0E1D2A"/><rect x="38" y="24" width="48" height="48" rx="12" fill="#E8A867"/><rect x="62" y="48" width="48" height="48" rx="12" fill="#9FCFC6"/><path d="M62 48h24v12a12 12 0 0 1-12 12H62V60a12 12 0 0 1 0-12z" fill="#F6EFDD"/></svg>'), 'Marchio.svg', 'image/svg+xml') });
  const COMMENTO_VETRINA = 'Il colore dei post-it si cambia dalla barra sopra l\'oggetto.';
  /* esempio completo su richiesta (benvenuto): la vetrina in una lavagna di chi la chiede, che ne è l'unico autore. Post-it, voti, risposte
     e commento portano il suo nome; nessun'altra persona compare. Se qualcosa va storto la lavagna a metà non resta in elenco */
  const soloDi = (c, io) => { const mio = (m) => { const r = {}; Object.keys(m || {}).forEach((k) => { const q = k.slice(0, k.lastIndexOf('|') + 1) + io; if (!(q in r)) r[q] = m[k]; }); return r; }; c.oggetti.forEach((o) => { if (o.tipo === 'postit') o.autore = io; else delete o.autore; }); c.voti = mio(c.voti); c.risposte = mio(c.risposte); return c; };
  async function esempioCompleto(d) {
    try { const { fn, fi } = await fileVetrina(d.id); await scrivi(d.id, soloDi(contenutoVetrina(fi.id, fn.id, fn.dimensione), N.Shell.utente.id)); await D.iris.commenta(d.id, 'A', COMMENTO_VETRINA); }
    catch (e) { try { await D.documenti.elimina(d.id); await D.documenti.distruggi(d.id); } catch (e2) { /* resta nel cestino o in elenco: l'errore che conta è il primo */ } throw e; }
  }

  async function semina({ D, entraCome, membro }) {
    /* le vecchie lavagne di esempio 0.4 vanno nel cestino del loro titolare, non si cancellano */
    await D._mutaTab('documenti', (t) => { ['i-nomi', 'i-retro'].forEach((k) => { if (t[k] && !t[k].eliminato) t[k].eliminato = U.ora(); }); });
    entraCome('p-simo');
    const nomi = await D.documenti.crea('iris', 'Nomi per la nuova app', '', 'i5-nomi'), retro = await D.documenti.crea('iris', 'Retrospettiva di ottobre', '', 'i5-retro'), work = await D.documenti.crea('iris', 'Workshop di prodotto', '', 'i5-workshop'), vet = await D.documenti.crea('iris', 'Vetrina di iris', '', 'i5-vetrina');
    const brief = 'Obiettivo: capire come aiutare chi organizza un viaggio con più tappe. Durata: 90 minuti.';
    const fb = await D.file.carica(work.id, testoData(brief), 'Brief del workshop.txt', 'text/plain');
    const { fn, fi } = await fileVetrina(vet.id);
    await scrivi(nomi.id, contenutoNomi()); await scrivi(retro.id, contenutoRetro()); await scrivi(work.id, contenutoWorkshop(fb.id, fb.dimensione)); await scrivi(vet.id, contenutoVetrina(fi.id, fn.id, fn.dimensione));
    for (const d of [nomi, retro, work, vet]) { await membro(d.id, 'p-giulia', 'editor'); await membro(d.id, 'p-marco', 'lettore'); }
    /* risultati di una votazione già conclusa nella retrospettiva, per vedere il pannello */
    const xr = await D.iris.apri(retro.id), Mr = I.modello(xr.doc, { senzaUndo: true }), iv = Mr.indiceVoti();
    Mr.doc.transact(() => Mr.sessione.set('votoRisultati', { il: U.ora(), partecipanti: 3, totale: Object.keys(iv).reduce((s, k) => s + iv[k].length, 0), classifica: I.classifica(Mr, iv) }), 'sessione');
    await new Promise((ok) => setTimeout(ok, 300)); xr.chiudi();
    await D.iris.commenta(nomi.id, 'n1', 'Mi piace perché è corto e si scrive facile.'); await D.iris.commenta(retro.id, 'p1_0', 'Proviamo a spegnere quelle di ogni commento.'); await D.iris.commenta(vet.id, 'A', COMMENTO_VETRINA);
    entraCome('p-giulia'); await D.iris.commenta(nomi.id, 'n6', 'D\'accordo, lo terrei come regola per tutte.'); await D.iris.commenta(work.id, 'pe-ps', 'Questa storia è la base di tutto il percorso.');
    entraCome('p-marco'); await D.iris.commenta(retro.id, 'i0', 'Proporrei di provarlo da subito.'); await D.iris.commenta(work.id, 'gi2', 'Questa la farei partire per prima.');
  }

  N.Shell.avvia({
    app: 'iris', nome: 'iris', versioneSemina: '0.5', aiutoHome: 'lavagne', guida: I.GUIDA, motto: 'Una lavagna semplice per pensare insieme, anche a distanza.', logo: LOGO, icoDoc: ICO_DOC,
    titoloHome: 'Lavagne', nuovo: 'Nuova lavagna', vuoto: 'Nessuna lavagna. Creane una con "Nuova lavagna".',
    profiliProva: [
      { ruolo: 'admin', utente: 'p-simo', icona: 'star', desc: 'Crea lavagne, modifica, invita e gestisce i ruoli' },
      { ruolo: 'editor', utente: 'p-giulia', icona: 'edit', desc: 'Modifica le lavagne, vota e commenta' },
      { ruolo: 'lettore', utente: 'p-marco', icona: 'eye', desc: 'Guarda, commenta ed esporta, senza modificare' }
    ],
    semina, sceltaNuovo, introHome, decoraHome, benvenuto: true,
    creaContenuto: async (d, scelta) => {
      if (scelta && scelta.esempio) return esempioCompleto(d); const c = contenutoDa(scelta); if (c) await scrivi(d.id, c);
      /* la board gemella in zeno: se non riesce la lavagna resta, e si dice */
      if (scelta && scelta.gemella) try { await I.zeno.creaGemella(d, scelta.gemella); } catch (e) { UI.errore(new Error('Lavagna creata, board gemella no: ' + (e.message || 'riprova'))); }
    },
    apri: (doc, el) => I.apriLavagna(doc, el),
    /* con il server, all'uscita e quando la sessione non c'è più: via dal dispositivo anche gli appunti copiati e le anteprime delle lavagne */
    pulisci: async () => { I.svuotaAppunti(); for (const k of await N.KV.chiavi('ianteprima:')) await N.KV.del(k); },
    esportaContenuto: async (d) => {
      const stato = await D.iris.stato(d.id), tmp = new Y.Doc(); Y.applyUpdate(tmp, stato); const c = I.modello(tmp, { senzaUndo: true }).tutto(), file = {};
      for (const o of c.oggetti) { if (o.file && !file[o.file]) { const u = await D.file.url(o.file).catch(() => null); if (u) file[o.file] = u; } }
      tmp.destroy(); return { formato: 'iris-0.5', contenuto: c, file, commenti: await D.iris.commenti(d.id) };
    },
    importaContenuto: async (d, c) => {
      let cont; if (c.contenuto) cont = c.contenuto; else { const tmp = new Y.Doc(); Y.applyUpdate(tmp, I.deb64(c.stato)); cont = I.modello(tmp, { senzaUndo: true }).tutto(); tmp.destroy(); }
      cont.oggetti = (cont.oggetti || []).map((o) => { const n = Object.assign({}, o); if (n.tipo !== 'scheda') delete n.zeno; return n; }); /* una lavagna importata non eredita i collegamenti */
      for (const o of cont.oggetti) { if (o.file && c.file && c.file[o.file]) { const dati = c.file[o.file], mime = (dati.match(/^data:([^;,]+)/) || [])[1] || 'application/octet-stream'; const f = await D.file.carica(d.id, dati, o.nome || (o.tipo === 'immagine' ? 'immagine' : 'file'), mime); o.file = f.id; } }
      await scrivi(d.id, cont);
      for (const k of (c.commenti || [])) await D.iris.commenta(d.id, k.oggetto, k.testo);
    }
  });
})(window.N = window.N || {});
