// su richiesta
/* iris - collaboratori simulati, solo in modalità prova (piano 201-204): caricato dal menu Vista al primo uso.
   Gli stati finti si uniscono solo localmente all'elenco dei cursori: nessuna scrittura nel documento, nessuna awareness inviata. */
(function (N) {
  'use strict';
  const I = N.I;
  const PERS = [['Giulia Rinaldi', '#7A6AA8'], ['Marco Ferri', '#2F9184'], ['Elisa Conti', '#B4544A'], ['Andrea Neri', '#4E7FA6']];
  let attivo = null;
  I.simula = {
    attiva: () => !!attivo,
    avvia(api) {
      if (attivo) return;
      const io = ((N.Shell.utente || {}).nome || '').split(' ')[0].toLowerCase();
      const gente = PERS.filter((p) => p[0].split(' ')[0].toLowerCase() !== io).slice(0, 3);
      const rnd = (a, b) => a + Math.random() * (b - a);
      const st = gente.map((p, i) => { const v = api.vista(); return { k: 'sim-' + i, nome: p[0], colore: p[1], x: v.x + rnd(0.2, 0.8) * v.w, y: v.y + rnd(0.2, 0.8) * v.h, tx: 0, ty: 0, prossimo: 0, selId: null, selFine: 0, prossimaSel: performance.now() + rnd(2000, 6000) }; });
      let raf = 0, ultimo = 0;
      const giro = (t) => {
        raf = requestAnimationFrame(giro); if (t - ultimo < 33) return; ultimo = t; const v = api.vista();
        st.forEach((s) => {
          if (t > s.prossimo) { s.tx = v.x + rnd(0.05, 0.95) * v.w; s.ty = v.y + rnd(0.05, 0.95) * v.h; s.prossimo = t + rnd(1500, 3000); }
          s.x += (s.tx - s.x) * 0.1; s.y += (s.ty - s.y) * 0.1;
          if (s.selId && t > s.selFine) s.selId = null;
          if (!s.selId && t > s.prossimaSel) { const ids = api.visibili(); if (ids.length) { s.selId = ids[Math.floor(Math.random() * ids.length)]; s.selFine = t + 3000; } s.prossimaSel = t + rnd(5000, 7000); }
        });
        I.simulati.imposta(st.map((s) => ({ k: s.k, sim: true, io: false, s: { utente: { id: s.k, nome: s.nome, colore: s.colore }, cursore: { x: s.x, y: s.y }, selezione: s.selId ? { ids: [s.selId] } : null } })));
      };
      attivo = () => { cancelAnimationFrame(raf); I.simulati.imposta([]); };
      raf = requestAnimationFrame(giro);
    },
    ferma() { if (attivo) { attivo(); attivo = null; } }
  };
})(window.N = window.N || {});
