/* iris - tavolozze e template (piano 151-153, 228-252): 18 famiglie con 39 varianti, anteprime generate, istanziazione.
   Ogni variante è un elenco di oggetti e connettori con coordinate relative; all'inserimento gli id diventano nuovi. */
(function (N) {
  'use strict';
  const I = N.I = N.I || {};
  const C = I.COLORI = { giallo: '#F6E3A6', ottone: '#F1D2A9', arancio: '#F5C7A1', corallo: '#F0B9B0', rosa: '#EDCBD0', lavanda: '#D9D0EA', azzurro: '#C9DCEB', blu: '#AFCBEA', verde: '#BFE3DA', lime: '#DDEBB4', grigio: '#E2E6E5', bianco: '#FFFFFF' };
  I.TRATTI = { grigio: '#7D8C95', inchiostro: '#16232E', ottone: '#C99A4E', ruggine: '#B4544A', verderame: '#2F9184', blu: '#4E7FA6', viola: '#7A6AA8', verde: '#5E8C4A', bianco: '#FFFFFF' };
  const TN = I.TINTE = { grigio: '#ECEFEE', verde: '#E3F1ED', rosa: '#F6E7E8', azzurro: '#E5EDF5', sabbia: '#F7EEDC', lavanda: '#ECE8F4', bianco: '#FAFBFB' };
  I.TINTE_SEQ = [TN.verde, TN.rosa, TN.azzurro, TN.sabbia, TN.lavanda, TN.grigio];
  const P = (id, x, y, testo, colore, w, h) => ({ id, tipo: 'postit', x, y, w: w || 160, h: h || 140, testo: testo || '', colore: colore || C.giallo });
  const F = (id, x, y, w, h, testo, colore) => ({ id, tipo: 'cornice', x, y, w, h, testo, colore: colore || TN.grigio });
  const S = (id, x, y, w, h, forma, testo, colore) => ({ id, tipo: 'forma', x, y, w, h, forma, testo, colore: colore || C.bianco });
  const T = (id, x, y, testo, dim, w) => ({ id, tipo: 'testo', x, y, w: w || 360, h: dim > 24 ? 56 : 40, testo, dim: dim || 18 });
  const E = (id, da, a, daH, aH, testo, stile) => Object.assign({ id, da, a, daH: daH || 'r', aH: aH || 'l', testo: testo || '' }, stile || {});
  const Lb = (id, x, y, testo, w) => ({ id, tipo: 'testo', x, y, w: w || 155, h: 24, testo, dim: 14, grassetto: true });
  const M = (id, x, y, emoji, lato) => ({ id, tipo: 'emoji', x, y, w: lato || 64, h: lato || 64, emoji });
  const A = (id, x, y) => ({ id, tipo: 'ancora', x, y, w: 12, h: 12 });
  const SC = (id, x, y, w, h, domanda, sinistra, destra) => ({ id, tipo: 'scala', x, y, w, h, domanda, sinistra, destra });
  I.tpl = { P, F, S, T, E, Lb, M, A, SC };

  /* colonne affiancate con post-it vuoti; o: { w, h, n (numero o array), tinte, colori, titolo } */
  function colonne(titoli, o) {
    o = o || {}; const w = o.w || 360, h = o.h || 560, gap = 30, y0 = o.titolo ? 90 : 0, out = { oggetti: [], connettori: [] };
    if (o.titolo) out.oggetti.push(T('tit', 0, 0, o.titolo, 28, titoli.length * (w + gap) - gap));
    titoli.forEach((t, i) => {
      const x = i * (w + gap), n = Array.isArray(o.n) ? o.n[i] : (o.n == null ? 2 : o.n), pw = Math.floor((w - 50) / 2);
      out.oggetti.push(F('c' + i, x, y0, w, h, t, (o.tinte || [])[i] || I.TINTE_SEQ[i % I.TINTE_SEQ.length]));
      for (let k = 0; k < n; k++) out.oggetti.push(P('p' + i + '_' + k, x + 20 + (k % 2) * (pw + 10), y0 + 60 + Math.floor(k / 2) * 150, '', (o.colori || [])[i] || C.giallo, pw, 130));
    });
    return out;
  }
  /* cornici libere: ogni cella è [x, y, w, h, titolo, tinta, numeroPostit, colorePostit]; o: { titolo, larghezza, pre } */
  function griglia(celle, o) {
    o = o || {}; const y0 = o.titolo ? 90 : 0, g = o.pre || 'g', out = { oggetti: [], connettori: [] };
    if (o.titolo) out.oggetti.push(T('tit', 0, 0, o.titolo, 28, o.larghezza || 900));
    celle.forEach((c, i) => {
      out.oggetti.push(F(g + i, c[0], c[1] + y0, c[2], c[3], c[4], c[5] || I.TINTE_SEQ[i % I.TINTE_SEQ.length]));
      const n = c[6] == null ? 2 : c[6], col = c[7] || C.giallo, perRiga = Math.max(1, Math.floor((c[2] - 30) / 170));
      for (let k = 0; k < n; k++) out.oggetti.push(P(g + i + '_' + k, c[0] + 20 + (k % perRiga) * 170, c[1] + y0 + 60 + Math.floor(k / perRiga) * 150, '', col, 155, 130));
    });
    return out;
  }
  /* matrice 2x2: q = 4 titoli (alto sx, alto dx, basso sx, basso dx), assi = [asseY, asseX] o null */
  const matrice = (q, assi, tinte, n) => {
    const t = griglia([[0, 0, 420, 320, q[0], tinte[0], n], [450, 0, 420, 320, q[1], tinte[1], n], [0, 370, 420, 320, q[2], tinte[2], n], [450, 370, 420, 320, q[3], tinte[3], n]]);
    if (assi) t.oggetti.push(T('ay', 0, -84, '↑ ' + assi[0], 16, 300), T('ax', 570, 704, assi[1] + ' →', 16, 300));
    return t;
  };
  /* canvas a 9 blocchi (Business Model Canvas, Lean Canvas) */
  const canvas9 = (t) => griglia([
    [0, 0, 230, 520, t[0], TN.grigio, 2], [250, 0, 230, 238, t[1], TN.grigio, 1], [250, 282, 230, 238, t[2], TN.grigio, 1],
    [500, 0, 230, 520, t[3], TN.sabbia, 2], [750, 0, 230, 238, t[4], TN.grigio, 1], [750, 282, 230, 238, t[5], TN.grigio, 1],
    [1000, 0, 230, 520, t[6], TN.grigio, 2], [0, 564, 605, 260, t[7], TN.grigio, 3], [625, 564, 605, 260, t[8], TN.grigio, 3]
  ]);
  const unisci = (...l) => ({ oggetti: [].concat(...l.map((x) => x.oggetti)), connettori: [].concat(...l.map((x) => x.connettori)) });
  const V = (id, nome, desc, fai) => ({ id, nome, desc, fai });
  const forme = (oggetti, connettori) => () => ({ oggetti, connettori: connettori || [] });

  I.CATEGORIE = [['idee', 'Idee e brainstorming'], ['riunioni', 'Riunioni e workshop'], ['retro', 'Retrospettive'], ['strategia', 'Strategia e pianificazione'], ['ricerca', 'Ricerca e design'], ['agile', 'Agile e progetti'], ['diagrammi', 'Diagrammi e mappe']].map(([id, nome]) => ({ id, nome }));

  const famiglie = [];
  const fam = (id, nome, categoria, desc, varianti) => { famiglie.push({ id, nome, categoria, desc, varianti, fai: varianti[0].fai }); };

  fam('brainstorming', 'Brainstorming', 'idee', 'Una domanda e tante idee', [
    V('domanda', 'Domanda al centro', 'Una domanda al centro e idee intorno', () => ({ oggetti: [F('f', 0, 0, 980, 640, 'Brainstorming', TN.grigio), T('t', 290, 40, 'Qual è la domanda di oggi?', 28, 420),
      P('p1', 60, 140, '', C.giallo), P('p2', 260, 140, '', C.verde), P('p3', 460, 140, '', C.azzurro), P('p4', 660, 140, '', C.rosa),
      P('p5', 60, 340, '', C.lavanda), P('p6', 260, 340, '', C.ottone), P('p7', 460, 340, '', C.giallo), P('p8', 660, 340, '', C.verde)], connettori: [] })),
    V('brainwriting', 'Brainwriting 6-3-5', '6 persone, 3 idee, 5 minuti a giro', () => {
      const col = [C.giallo, C.verde, C.azzurro, C.rosa, C.lavanda, C.ottone], o = [T('tit', 0, 0, 'Brainwriting 6-3-5: 6 persone, 3 idee, 5 minuti a giro', 24, 740)];
      for (let i = 0; i < 3; i++) o.push(S('h' + i, 180 + i * 180, 60, 160, 44, 'arrotondato', 'Idea ' + (i + 1), C.grigio));
      for (let r = 0; r < 6; r++) { o.push(Lb('r' + r, 0, 124 + r * 150 + 53, 'Persona ' + (r + 1), 160)); for (let i = 0; i < 3; i++) o.push(P('p' + r + '_' + i, 180 + i * 180, 124 + r * 150, '', col[r], 160, 130)); }
      return { oggetti: o, connettori: [] };
    }),
    V('crazy8', 'Crazy 8', '8 schizzi in 8 minuti', () => { const o = [T('tit', 0, 0, 'Crazy 8: 8 schizzi in 8 minuti', 24, 980)]; for (let k = 0; k < 8; k++) o.push(F('s' + k, (k % 4) * 250, 100 + Math.floor(k / 4) * 290, 220, 230, 'Schizzo ' + (k + 1), TN.bianco)); return { oggetti: o, connettori: [] }; }),
    V('affinita', 'Mappa di affinità', 'Raggruppa le idee per somiglianza', () => griglia([[0, 0, 760, 400, 'Idee da raggruppare', TN.grigio, 8, C.giallo], [0, 460, 370, 300, 'Gruppo 1', TN.verde, 0], [395, 460, 370, 300, 'Gruppo 2', TN.azzurro, 0], [790, 460, 370, 300, 'Gruppo 3', TN.rosa, 0], [1185, 460, 370, 300, 'Gruppo 4', TN.lavanda, 0]]))
  ]);
  fam('mappa', 'Mappa mentale', 'idee', 'Un tema e i suoi rami', [
    V('radiale', 'Radiale', 'Il tema al centro, i rami intorno', () => ({ oggetti: [S('c', 330, 220, 200, 100, 'ellisse', 'Tema centrale', C.ottone), S('r1', 0, 40, 170, 60, 'rett', 'Ramo 1', C.verde), S('r2', 0, 380, 170, 60, 'rett', 'Ramo 2', C.azzurro),
      S('r3', 690, 40, 170, 60, 'rett', 'Ramo 3', C.rosa), S('r4', 690, 380, 170, 60, 'rett', 'Ramo 4', C.lavanda), S('r5', 345, 470, 170, 60, 'rett', 'Ramo 5', C.giallo)],
    connettori: [E('e1', 'c', 'r1', 'l', 'r'), E('e2', 'c', 'r2', 'l', 'r'), E('e3', 'c', 'r3', 'r', 'l'), E('e4', 'c', 'r4', 'r', 'l'), E('e5', 'c', 'r5', 'b', 't')] })),
    V('albero', 'Ad albero', 'Da sinistra a destra, per livelli', () => {
      const o = [S('c', 0, 260, 200, 80, 'arrotondato', 'Tema', C.ottone)], k = [], by = [60, 280, 500], col = [C.verde, C.azzurro, C.rosa], st = { tipo: 'curva', fine: 'nessuna' };
      for (let i = 0; i < 3; i++) { o.push(S('b' + i, 320, by[i], 170, 60, 'rett', 'Ramo ' + (i + 1), col[i])); k.push(E('e' + i, 'c', 'b' + i, 'r', 'l', '', st)); for (let j = 0; j < 2; j++) { o.push(S('f' + i + j, 600, by[i] - 40 + j * 100, 160, 50, 'rett', 'Idea', C.bianco)); k.push(E('g' + i + j, 'b' + i, 'f' + i + j, 'r', 'l', '', st)); } }
      return { oggetti: o, connettori: k };
    })
  ]);
  fam('retrospettiva', 'Retrospettiva', 'retro', 'Guardarsi indietro per migliorare', [
    V('bma', 'Bene, migliorare, azioni', 'Il formato più semplice', () => colonne(['Cosa è andato bene', 'Cosa migliorare', 'Azioni'], { tinte: [TN.verde, TN.rosa, TN.azzurro], colori: [C.verde, C.rosa, C.azzurro] })),
    V('ssc', 'Start, stop, continue', 'Cosa iniziare, smettere, continuare', () => colonne(['Inizia a fare', 'Smetti di fare', 'Continua a fare'], { tinte: [TN.verde, TN.rosa, TN.azzurro], colori: [C.verde, C.corallo, C.azzurro] })),
    V('4l', '4L', 'Piaciuto, imparato, mancato, voluto', () => colonne(['Mi è piaciuto', 'Ho imparato', 'Mi è mancato', 'Avrei voluto'], { tinte: [TN.verde, TN.azzurro, TN.rosa, TN.lavanda], colori: [C.verde, C.azzurro, C.rosa, C.lavanda] })),
    V('msg', 'Arrabbiato, deluso, contento', 'Le emozioni del periodo', () => colonne(['Mi ha fatto arrabbiare', 'Mi ha deluso', 'Mi ha fatto piacere'], { tinte: [TN.rosa, TN.azzurro, TN.verde], colori: [C.corallo, C.azzurro, C.verde] })),
    V('barca', 'Barca a vela', 'Vento, isola, àncore e scogli', () => unisci(matrice(['Vento: cosa ci spinge', 'Isola: dove vogliamo arrivare', 'Àncore: cosa ci frena', 'Scogli: i rischi davanti'], null, [TN.verde, TN.azzurro, TN.sabbia, TN.rosa], 2), { oggetti: [M('barca', 403, 313, '⛵', 64)], connettori: [] }))
  ]);
  fam('riunione', 'Riunione', 'riunioni', 'Riunioni utili e decisioni chiare', [
    V('agenda', 'Agenda e decisioni', 'Agenda, note, decisioni e azioni', () => griglia([[0, 0, 380, 560, 'Agenda', TN.grigio, 3, C.bianco], [410, 0, 380, 560, 'Note', TN.azzurro, 2, C.azzurro], [820, 0, 380, 560, 'Decisioni', TN.verde, 2, C.verde], [1230, 0, 380, 560, 'Azioni: chi, cosa, entro quando', TN.sabbia, 2, C.ottone], [0, 620, 1610, 230, 'Parcheggio delle idee', TN.lavanda, 4, C.lavanda]])),
    V('leancoffee', 'Lean Coffee', 'Si decide insieme cosa discutere', () => colonne(['Argomenti proposti', 'Da discutere', 'In discussione', 'Discusso'], { n: [4, 0, 0, 0], tinte: [TN.sabbia, TN.azzurro, TN.lavanda, TN.verde], colori: [C.giallo] })),
    V('checkin', 'Check-in', 'Come arriva ciascuno', () => unisci(griglia([[0, 300, 640, 360, 'Una parola per oggi', TN.sabbia, 6, C.giallo]]), { oggetti: [T('tit', 0, 0, 'Check-in: come arrivi oggi?', 28, 640), SC('sc', 0, 70, 640, 170, 'Quanta energia hai oggi?', 'Poca', 'Tanta')], connettori: [] })),
    V('kickoff', 'Kick-off di progetto', 'Obiettivo, perimetro, ruoli e rischi', () => griglia(['Obiettivo', 'Perimetro: dentro e fuori', 'Chi fa cosa', 'Rischi', 'Tappe principali', 'Domande aperte'].map((t, i) => [(i % 3) * 430, Math.floor(i / 3) * 350, 400, 300, t, I.TINTE_SEQ[i % 6], 2])))
  ]);
  fam('matrice', 'Matrice 2x2', 'strategia', 'Decidere su due assi', [
    V('eisenhower', 'Urgente e importante', 'La matrice di Eisenhower', () => matrice(['Importante, non urgente: pianifica', 'Urgente e importante: fai subito', 'Né urgente né importante: elimina', 'Urgente, non importante: delega'], ['Importanza', 'Urgenza'], [TN.azzurro, TN.rosa, TN.grigio, TN.sabbia], 0)),
    V('impatto', 'Impatto e sforzo', 'Cosa fare prima', () => matrice(['Vittorie rapide: molto impatto, poco sforzo', 'Grandi progetti: molto impatto, molto sforzo', 'Riempitivi: poco impatto, poco sforzo', 'Da evitare: poco impatto, molto sforzo'], ['Impatto', 'Sforzo'], [TN.verde, TN.azzurro, TN.grigio, TN.rosa], 2)),
    V('swot', 'SWOT', 'Forze, debolezze, opportunità, minacce', () => matrice(['Punti di forza', 'Debolezze', 'Opportunità', 'Minacce'], null, [TN.verde, TN.rosa, TN.azzurro, TN.sabbia], 2)),
    V('procontro', 'Pro e contro', 'Per decidere tra due strade', () => colonne(['Pro', 'Contro', 'Decisione'], { n: [4, 4, 1], tinte: [TN.verde, TN.rosa, TN.sabbia], colori: [C.verde, C.corallo, C.giallo] }))
  ]);
  fam('roadmap', 'Roadmap', 'strategia', 'Dove andiamo e quando', [
    V('opp', 'Ora, prossimo, poi', 'Tre orizzonti, senza date', () => colonne(['Ora', 'Prossimo', 'Poi'], { n: 4, tinte: [TN.verde, TN.azzurro, TN.lavanda], colori: [C.verde, C.azzurro, C.lavanda] })),
    V('trimestri', 'Per trimestre', 'Righe per area, colonne per trimestre', () => {
      const o = [], nomi = ['Prodotto', 'Marketing', 'Operazioni'], tn = [TN.verde, TN.sabbia, TN.azzurro], cl = [C.verde, C.ottone, C.azzurro];
      for (let i = 0; i < 4; i++) o.push(S('q' + i, i * 320, 0, 300, 50, 'arrotondato', 'T' + (i + 1), C.grigio));
      nomi.forEach((n, r) => { o.push(F('r' + r, 0, 100 + r * 240, 1260, 190, n, tn[r])); for (let i = 0; i < 4; i++) o.push(P('p' + r + '_' + i, i * 320 + 72, 130 + r * 240, '', cl[r], 155, 130)); });
      return { oggetti: o, connettori: [] };
    })
  ]);
  fam('okr', 'OKR', 'strategia', 'Obiettivo e risultati chiave', [
    V('base', 'Obiettivo e risultati chiave', 'Un obiettivo, tre risultati, le iniziative', () => {
      const o = [S('o', 0, 0, 1000, 90, 'arrotondato', 'Obiettivo: cosa vogliamo ottenere', C.ottone)], k = [];
      for (let i = 0; i < 3; i++) { o.push(S('k' + i, i * 350, 170, 300, 80, 'rett', 'Risultato chiave ' + (i + 1) + ': come lo misuriamo', C.azzurro), P('a' + i, i * 350 + 72, 300, '', C.giallo, 155, 130), P('b' + i, i * 350 + 72, 450, '', C.giallo, 155, 130)); k.push(E('e' + i, 'o', 'k' + i, 'b', 't')); }
      return { oggetti: o, connettori: k };
    })
  ]);
  fam('canvas', 'Canvas', 'strategia', 'Il modello di business su una pagina', [
    V('bmc', 'Business Model Canvas', 'I nove blocchi del modello', () => canvas9(['Partner chiave', 'Attività chiave', 'Risorse chiave', 'Proposta di valore', 'Relazioni con i clienti', 'Canali', 'Segmenti di clientela', 'Struttura dei costi', 'Flussi di ricavi'])),
    V('lean', 'Lean Canvas', 'Per idee e startup', () => canvas9(['Problema', 'Soluzione', 'Metriche chiave', 'Proposta di valore unica', 'Vantaggio competitivo', 'Canali', 'Segmenti di clientela', 'Struttura dei costi', 'Flussi di ricavi']))
  ]);
  fam('persona', 'Persona', 'ricerca', 'Chi è il nostro cliente', [
    V('base', 'Profilo del cliente', 'Una persona tipo, con bisogni e obiettivi', () => ({ oggetti: [
      S('foto', 0, 0, 180, 180, 'ellisse', 'Foto', C.grigio),
      Lb('ln', 220, 0, 'Nome'), P('pn', 220, 28, '', C.lavanda, 155, 72), Lb('le', 395, 0, 'Età'), P('pe', 395, 28, '', C.lavanda, 155, 72),
      Lb('lo', 220, 112, 'Occupazione'), P('po', 220, 140, '', C.lavanda, 155, 72), Lb('li', 395, 112, 'Interessi'), P('pi', 395, 140, '', C.lavanda, 155, 72),
      Lb('ls', 0, 240, 'Storia', 330), P('ps', 0, 268, '', C.bianco, 330, 262),
      Lb('lb', 370, 240, 'Bisogni'), P('pb', 370, 268, '', C.giallo, 155, 110), Lb('lp', 545, 240, 'Problemi'), P('pp', 545, 268, '', C.giallo, 155, 110),
      Lb('lg', 370, 400, 'Obiettivi'), P('pg', 370, 428, '', C.rosa, 155, 110), Lb('lc', 545, 400, 'Scenario'), P('pc', 545, 428, '', C.azzurro, 155, 110)], connettori: [] }))
  ]);
  fam('percorso', 'Customer journey map', 'ricerca', 'Il percorso del cliente, fase per fase', [
    V('base', 'Percorso in quattro fasi', 'Azioni, contatti, emozioni, problemi, opportunità', () => {
      const o = [], k = [], righe = [['Azioni', TN.lavanda, C.lavanda], ['Punti di contatto', TN.grigio, C.bianco], ['Emozioni', TN.sabbia, null], ['Problemi', TN.azzurro, C.azzurro], ['Opportunità', TN.verde, C.verde]];
      for (let i = 0; i < 4; i++) o.push(S('h' + i, i * 260, 0, 240, 50, 'arrotondato', 'Fase ' + (i + 1) + ': ' + ['Scoperta', 'Scelta', 'Acquisto', 'Uso'][i], C.grigio));
      righe.forEach(([n, tn, cl], r) => { o.push(F('r' + r, -20, 100 + r * 220, 1060, 170, n, tn)); if (cl) for (let i = 0; i < 4; i++) o.push(P('p' + r + '_' + i, i * 260 + 42, 120 + r * 220, '', cl, 155, 130)); });
      for (let i = 0; i < 4; i++) o.push(M('m' + i, i * 260 + 88, 120 + 440 + [40, 0, 76, 16][i], ['🙂', '🤩', '😟', '😀'][i], 64));
      for (let i = 0; i < 3; i++) k.push(E('em' + i, 'm' + i, 'm' + (i + 1), 'r', 'l', '', { tipo: 'curva', fine: 'nessuna', stile: 'tratteggiata', colore: '#16232E' }));
      return { oggetti: o, connettori: k };
    })
  ]);
  fam('empatia', 'Mappa dell\'empatia', 'ricerca', 'Cosa dice, pensa, fa e prova', [
    V('base', 'Dice, pensa, fa, prova', 'Con difficoltà e desideri', () => unisci(matrice(['Dice', 'Pensa', 'Fa', 'Prova'], null, [TN.azzurro, TN.lavanda, TN.verde, TN.rosa], 2), { oggetti: [S('u', 335, 270, 200, 150, 'ellisse', 'Utente', C.ottone)], connettori: [] },
      griglia([[0, 740, 420, 240, 'Difficoltà', TN.sabbia, 2], [450, 740, 420, 240, 'Desideri', TN.verde, 2]], { pre: 'x' })))
  ]);
  fam('sprintdesign', 'Design sprint', 'ricerca', 'Cinque giorni dall\'idea al test', [
    V('base', 'Cinque giorni', 'Dal lunedì al venerdì', () => colonne(['Lunedì: capire', 'Martedì: ideare', 'Mercoledì: decidere', 'Giovedì: prototipare', 'Venerdì: testare'], { w: 320, n: 2 }))
  ]);
  fam('kanban', 'Kanban', 'agile', 'Il flusso del lavoro a colonne', [
    V('base', 'Da fare, in corso, fatto', 'Tre colonne', () => colonne(['Da fare', 'In corso', 'Fatto'], { n: [4, 2, 2], tinte: [TN.grigio, TN.azzurro, TN.verde], colori: [C.giallo, C.azzurro, C.verde] })),
    V('revisione', 'Con revisione', 'Quattro colonne', () => colonne(['Da fare', 'In corso', 'In revisione', 'Fatto'], { n: [4, 2, 1, 1], tinte: [TN.grigio, TN.azzurro, TN.lavanda, TN.verde], colori: [C.giallo, C.azzurro, C.lavanda, C.verde] })),
    V('wip', 'Con limiti di lavoro in corso', 'Massimo di schede per colonna', () => colonne(['Da fare', 'In corso (massimo 3)', 'In revisione (massimo 2)', 'Fatto'], { n: [4, 2, 1, 1], tinte: [TN.grigio, TN.azzurro, TN.lavanda, TN.verde], colori: [C.giallo, C.azzurro, C.lavanda, C.verde] }))
  ]);
  fam('sprint', 'Sprint', 'agile', 'Pianificare e seguire lo sprint', [
    V('pianificazione', 'Pianificazione', 'Obiettivo, backlog, capacità e rischi', () => griglia([[0, 0, 1250, 200, 'Obiettivo dello sprint', TN.sabbia, 1, C.ottone], [0, 250, 400, 610, 'Backlog', TN.grigio, 6, C.giallo], [430, 250, 400, 610, 'Selezionati per lo sprint', TN.azzurro, 2, C.azzurro], [860, 250, 390, 280, 'Capacità del team', TN.verde, 1, C.verde], [860, 580, 390, 280, 'Rischi e dipendenze', TN.rosa, 1, C.corallo]])),
    V('daily', 'Stand-up quotidiano', 'Ieri, oggi, ostacoli', () => colonne(['Ieri', 'Oggi', 'Ostacoli'], { n: 4, tinte: [TN.grigio, TN.azzurro, TN.rosa], colori: [C.grigio, C.azzurro, C.corallo] })),
    V('storymap', 'Mappa delle storie utente', 'Attività e versioni', () => {
      const o = [];
      for (let i = 0; i < 4; i++) o.push(S('a' + i, i * 300, 0, 260, 70, 'arrotondato', 'Attività ' + (i + 1), C.azzurro));
      o.push(F('v1', -20, 130, 1220, 330, 'Versione 1', TN.verde), F('v2', -20, 510, 1220, 190, 'Versione 2', TN.lavanda));
      for (let i = 0; i < 4; i++) { for (let k = 0; k < 2; k++) o.push(P('s' + i + k, i * 300 + 52, 160 + k * 150, '', C.giallo, 155, 130)); o.push(P('t' + i, i * 300 + 52, 540, '', C.giallo, 155, 130)); }
      return { oggetti: o, connettori: [] };
    })
  ]);
  fam('perche', '5 perché', 'diagrammi', 'Risalire alla causa di un problema', [
    V('base', 'Cinque domande a catena', 'Dal problema alla causa radice', () => {
      const o = [S('p', 0, 0, 360, 80, 'arrotondato', 'Problema', C.rosa)], k = []; let prec = 'p';
      for (let i = 1; i <= 5; i++) { o.push(S('w' + i, 0, 140 + (i - 1) * 130, 360, 80, 'rett', 'Perché? ' + i, C.bianco)); k.push(E('e' + i, prec, 'w' + i, 'b', 't')); prec = 'w' + i; }
      o.push(S('r', 0, 790, 360, 80, 'arrotondato', 'Causa radice', C.giallo)); k.push(E('e6', prec, 'r', 'b', 't'));
      return { oggetti: o, connettori: k };
    })
  ]);
  fam('flowchart', 'Flowchart', 'diagrammi', 'Passi e decisioni di un processo', [
    V('semplice', 'Semplice', 'Inizio, passi, una decisione', () => ({ oggetti: [S('s1', 0, 40, 150, 70, 'ellisse', 'Inizio', C.verde), S('s2', 220, 40, 170, 70, 'rett', 'Primo passo'), S('s3', 460, 15, 170, 120, 'rombo', 'Va bene?', C.giallo),
      S('s4', 700, 40, 170, 70, 'rett', 'Passo successivo'), S('s5', 460, 220, 170, 70, 'rett', 'Correggi'), S('s6', 940, 40, 150, 70, 'ellisse', 'Fine', C.rosa)],
    connettori: [E('e1', 's1', 's2'), E('e2', 's2', 's3'), E('e3', 's3', 's4', 'r', 'l', 'Sì'), E('e4', 's3', 's5', 'b', 't', 'No'), E('e5', 's5', 's2', 'l', 'b'), E('e6', 's4', 's6')] })),
    V('corsie', 'Con corsie', 'Chi fa cosa, per ruolo', () => ({ oggetti: [F('l1', 0, 0, 1120, 200, 'Cliente', TN.azzurro), F('l2', 0, 250, 1120, 200, 'Vendite', TN.sabbia), F('l3', 0, 500, 1120, 200, 'Magazzino', TN.verde),
      S('s1', 40, 65, 150, 70, 'ellisse', 'Ordine', C.verde), S('s2', 240, 315, 170, 70, 'rett', 'Verifica ordine'), S('s3', 470, 295, 170, 110, 'rombo', 'Disponibile?', C.giallo), S('s4', 740, 565, 170, 70, 'rett', 'Prepara la spedizione'),
      S('s5', 930, 65, 150, 70, 'ellisse', 'Consegna', C.rosa), S('s6', 740, 315, 170, 70, 'rett', 'Avvisa il cliente')],
    connettori: [E('e1', 's1', 's2', 'b', 't'), E('e2', 's2', 's3', 'r', 'l'), E('e3', 's3', 's4', 'b', 'l', 'Sì'), E('e4', 's3', 's6', 'r', 'l', 'No'), E('e5', 's4', 's5', 'r', 'b'), E('e6', 's6', 's5', 't', 'l')] }))
  ]);
  fam('organigramma', 'Organigramma', 'diagrammi', 'Chi fa parte di cosa', [
    V('base', 'Direzione, aree, ruoli', 'Tre livelli', () => {
      const o = [S('d', 500, 0, 200, 70, 'arrotondato', 'Direzione', C.ottone)], k = [], st = { fine: 'nessuna' };
      for (let i = 0; i < 3; i++) { o.push(S('a' + i, 105 + i * 400, 150, 190, 70, 'rett', 'Area ' + (i + 1), C.azzurro)); k.push(E('e' + i, 'd', 'a' + i, 'b', 't', '', st)); for (let j = 0; j < 2; j++) { o.push(S('r' + i + j, 15 + i * 400 + j * 190, 300, 180, 60, 'rett', 'Ruolo', C.bianco)); k.push(E('f' + i + j, 'a' + i, 'r' + i + j, 'b', 't', '', st)); } }
      return { oggetti: o, connettori: k };
    })
  ]);
  fam('lisca', 'Lisca di pesce', 'diagrammi', 'Diagramma di Ishikawa: cause ed effetto', [
    V('base', 'Sei categorie di cause', 'Metodi, macchine, materiali, persone, misure, ambiente', () => {
      const st = { tipo: 'dritta', colore: '#16232E' }, nomi = ['Metodi', 'Macchine', 'Materiali', 'Persone', 'Misure', 'Ambiente'], xs = [100, 350, 600, 100, 350, 600];
      const o = [S('t', 1000, 230, 200, 100, 'arrotondato', 'Problema', C.rosa), A('a0', 0, 274), A('s1', 250, 274), A('s2', 500, 274), A('s3', 750, 274)], k = [E('sp', 'a0', 't', 'r', 'l', '', { tipo: 'dritta', spessore: 3, colore: '#16232E' })];
      nomi.forEach((n, i) => { o.push(S('c' + (i + 1), xs[i], i < 3 ? 40 : 460, 160, 60, 'rett', n)); k.push(i < 3 ? E('k' + i, 'c' + (i + 1), 's' + (i + 1), 'b', 't', '', st) : E('k' + i, 'c' + (i + 1), 's' + (i - 2), 't', 'b', '', st)); });
      return { oggetti: o, connettori: k };
    })
  ]);

  I.TEMPLATE = [{ id: 'vuota', nome: 'Lavagna vuota', categoria: 'idee', desc: 'Si parte da zero', varianti: [V('vuota', 'Vuota', 'Si parte da zero', () => ({ oggetti: [], connettori: [] }))], fai: () => ({ oggetti: [], connettori: [] }) }].concat(famiglie);
  I.trovaTemplate = (idFamiglia, idVariante) => { const f = I.TEMPLATE.find((x) => x.id === idFamiglia); if (!f) return null; return { famiglia: f, variante: f.varianti.find((v) => v.id === idVariante) || f.varianti[0] }; };
  I.contaVarianti = () => I.TEMPLATE.filter((f) => f.id !== 'vuota').reduce((s, f) => s + f.varianti.length, 0);

  /* copia con id nuovi, spostata di (dx, dy); rimappa gruppi e connettori; aggiunge, se richiesto, la cornice contenitore (piano 261) */
  I.istanzia = (fonte, dx, dy, uid, opz) => {
    const t = typeof fonte.fai === 'function' ? fonte.fai() : fonte, mappa = {}, gr = {};
    const oggetti = t.oggetti.map((o, i) => { const id = uid(); mappa[o.id] = id; const n = Object.assign({}, o, { id, x: o.x + (dx || 0), y: o.y + (dy || 0), z: o.tipo === 'cornice' ? 0 : (o.z || i + 1) }); delete n.voti; delete n.zeno; /* una copia non è l'attività di zeno a cui l'originale è collegato */ if (o.gruppo) { gr[o.gruppo] = gr[o.gruppo] || uid(); n.gruppo = gr[o.gruppo]; } return n; });
    const connettori = t.connettori.map((e) => Object.assign({}, e, { id: uid(), da: mappa[e.da], a: mappa[e.a] }));
    if (opz && typeof opz.contenitore === 'string' && oggetti.length) {
      const b = (o) => ({ x0: o.x, y0: o.y - (o.tipo === 'cornice' ? 34 : 0), x1: o.x + o.w, y1: o.y + o.h });
      const tutti = oggetti.map(b), x0 = Math.min(...tutti.map((a) => a.x0)), y0 = Math.min(...tutti.map((a) => a.y0)), x1 = Math.max(...tutti.map((a) => a.x1)), y1 = Math.max(...tutti.map((a) => a.y1));
      const gia = oggetti.some((f) => f.tipo === 'cornice' && oggetti.every((o) => o === f || (o.x >= f.x && o.y >= f.y && o.x + o.w <= f.x + f.w && o.y + o.h <= f.y + f.h)));
      if (!gia) oggetti.unshift({ id: uid(), tipo: 'cornice', x: x0 - 40, y: y0 - 40 + 34, w: x1 - x0 + 80, h: y1 - y0 + 80 - 34, testo: opz.contenitore, colore: TN.bianco, z: 0 });
    }
    return { oggetti, connettori };
  };

  /* anteprima SVG disegnata dagli oggetti, senza immagini preparate a mano */
  /* l'anteprima è una stringa SVG fatta anche con contenuti di altri (lavagne condivise, file importati): i numeri passano dai calcoli,
     i colori da questo controllo; nient'altro del contenuto entra nella stringa */
  const col = (c, pred) => (typeof c === 'string' && /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(c) ? c : pred);
  I.anteprima = (t, W, H) => {
    const o = (t.oggetti || []).filter((a) => a && typeof a === 'object'); if (!o.length) return '<svg viewBox="0 0 ' + W + ' ' + H + '"></svg>';
    const x0 = Math.min(...o.map((a) => a.x)), y0 = Math.min(...o.map((a) => a.y - (a.tipo === 'cornice' ? 34 : 0)));
    const x1 = Math.max(...o.map((a) => a.x + a.w)), y1 = Math.max(...o.map((a) => a.y + a.h));
    const k = Math.min((W - 12) / (x1 - x0), (H - 12) / (y1 - y0)), ox = (W - (x1 - x0) * k) / 2, oy = (H - (y1 - y0) * k) / 2;
    const X = (v) => ((v - x0) * k + ox).toFixed(1), Y = (v) => ((v - y0) * k + oy).toFixed(1), Lg = (v) => (v * k).toFixed(1), id = Object.create(null);
    o.forEach((a) => { id[a.id] = a; }); let s = '';
    o.filter((a) => a.tipo === 'cornice').sort((a, b) => b.w * b.h - a.w * a.h).forEach((a) => { s += '<rect x="' + X(a.x) + '" y="' + Y(a.y) + '" width="' + Lg(a.w) + '" height="' + Lg(a.h) + '" rx="' + Lg(10) + '" fill="' + col(a.colore, TN.grigio) + '" stroke="rgba(14,29,42,.14)" stroke-width=".6"/>'; });
    (t.connettori || []).forEach((e) => { if (!e || typeof e !== 'object') return; const a = id[e.da], b = id[e.a]; if (a && b) s += '<line x1="' + X(a.x + a.w / 2) + '" y1="' + Y(a.y + a.h / 2) + '" x2="' + X(b.x + b.w / 2) + '" y2="' + Y(b.y + b.h / 2) + '" stroke="' + col(e.colore, '#9AA6AD') + '" stroke-width="1"/>'; });
    o.forEach((a) => {
      if (a.tipo === 'postit') s += '<rect x="' + X(a.x) + '" y="' + Y(a.y) + '" width="' + Lg(a.w) + '" height="' + Lg(a.h) + '" rx="1.5" fill="' + col(a.colore, C.giallo) + '"/>';
      if (a.tipo === 'forma') s += '<path transform="translate(' + X(a.x) + ' ' + Y(a.y) + ')" d="' + (I.tracciatoForma ? I.tracciatoForma(a.forma || 'rett', a.w * k, a.h * k) : '') + '" fill="' + (a.colore === 'trasparente' ? 'none' : col(a.colore, '#fff')) + '" stroke="#7D8C95" stroke-width=".7"/>';
      if (a.tipo === 'testo') s += '<rect x="' + X(a.x) + '" y="' + Y(a.y + a.h * 0.3) + '" width="' + Lg(a.w * 0.7) + '" height="' + Math.max(2, a.h * k * 0.35).toFixed(1) + '" rx="1" fill="#5E6C76" opacity=".45"/>';
      if (a.tipo === 'emoji') s += '<circle cx="' + X(a.x + a.w / 2) + '" cy="' + Y(a.y + a.h / 2) + '" r="' + Lg(a.w * 0.4) + '" fill="#F6E3A6"/>';
      if (a.tipo === 'scala') s += '<rect x="' + X(a.x) + '" y="' + Y(a.y + a.h * 0.35) + '" width="' + Lg(a.w) + '" height="' + Lg(a.h * 0.35) + '" rx="2" fill="#F6E3A6"/>';
      if (a.tipo === 'immagine' || a.tipo === 'allegato' || a.tipo === 'link' || a.tipo === 'scheda') s += '<rect x="' + X(a.x) + '" y="' + Y(a.y) + '" width="' + Lg(a.w) + '" height="' + Lg(a.h) + '" rx="2" fill="#DCE2E0"/>';
    });
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="100%">' + s + '</svg>';
  };
})(window.N = window.N || {});
