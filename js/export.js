/* iris - esportazione: PNG, PDF (anche multipagina), CSV dei post-it, riepilogo in testo, lavagna in un file (piano 279-281) */
(function (N) {
  'use strict';
  const I = N.I, L = window.IrisLib, XY = L.XY, U = N.U, UI = N.UI;
  /* PDF minimo con una pagina per immagine JPEG, senza librerie: pagine = [{ dataUrl, wPx, hPx, wPt, hPt }] */
  I.pdfDaPagine = (pagine) => {
    const parti = [], off = []; let len = 0; const add = (s) => { parti.push(s); len += s.length; };
    const obj = (k, corpo) => { off[k] = len; add(k + ' 0 obj\n' + corpo + '\nendobj\n'); };
    const n = pagine.length, tot = 3 + 3 * n;
    add('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'); obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, '<< /Type /Pages /Kids [' + pagine.map((p, i) => (3 + 3 * i) + ' 0 R').join(' ') + '] /Count ' + n + ' >>');
    pagine.forEach((p, i) => {
      const kp = 3 + 3 * i, ki = kp + 1, kc = kp + 2, bin = atob(p.dataUrl.split(',')[1]);
      obj(kp, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + p.wPt + ' ' + p.hPt + '] /Resources << /XObject << /Im' + i + ' ' + ki + ' 0 R >> >> /Contents ' + kc + ' 0 R >>');
      off[ki] = len; add(ki + ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + p.wPx + ' /Height ' + p.hPx + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + bin.length + ' >>\nstream\n'); add(bin); add('\nendstream\nendobj\n');
      const cs = 'q ' + p.wPt + ' 0 0 ' + p.hPt + ' 0 0 cm /Im' + i + ' Do Q'; obj(kc, '<< /Length ' + cs.length + ' >>\nstream\n' + cs + '\nendstream');
    });
    let x = 'xref\n0 ' + tot + '\n0000000000 65535 f \n'; for (let k = 1; k < tot; k++) x += String(off[k]).padStart(10, '0') + ' 00000 n \n';
    const inizioXref = len; add(x); add('trailer\n<< /Size ' + tot + ' /Root 1 0 R >>\nstartxref\n' + inizioXref + '\n%%EOF');
    const s = parti.join(''), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255;
    return new Blob([u], { type: 'application/pdf' });
  };
  /* consegna di un file (S54): sui dispositivi a tocco la condivisione di sistema, altrove lo scaricamento; se la condivisione
     non è disponibile o non parte, si scarica. Restituisce 'condiviso', 'annullato' o 'scaricato' */
  I.consegna = async (contenuto, nome, tipo) => {
    const blob = contenuto instanceof Blob ? contenuto : new Blob([contenuto], { type: tipo || 'application/octet-stream' });
    if (I.tocco() && navigator.share && navigator.canShare && typeof File !== 'undefined') {
      try { const f = new File([blob], nome, { type: blob.type }); if (navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: nome }); return 'condiviso'; } }
      catch (e) { if (e && e.name === 'AbortError') return 'annullato'; }
    }
    U.scarica(blob, nome, tipo); return 'scaricato';
  };
  const nomeFile = (info, extra) => (info.titolo || 'lavagna').replace(/[^\w\- àèéìòù]+/gi, '').trim() + (extra ? ' - ' + extra : '');
  const filtro = (n) => !(n.classList && (n.classList.contains('cursore') || n.classList.contains('react-flow__resize-control') || n.classList.contains('strato')));
  /* disegna una zona (riquadro in coordinate lavagna) e restituisce l'immagine */
  async function disegna(wrap, riquadro, jpeg) {
    const b = riquadro, pad = 40, w = Math.round(b.width + pad * 2), h = Math.round(b.height + pad * 2), scala = Math.min(2, 4000 / Math.max(w, h));
    const el = wrap.querySelector('.react-flow__viewport'), sfondo = getComputedStyle(document.documentElement).getPropertyValue('--sup').trim() || '#ffffff';
    const opz = { backgroundColor: sfondo, width: w, height: h, pixelRatio: scala, style: { width: w + 'px', height: h + 'px', transform: 'translate(' + (pad - b.x) + 'px,' + (pad - b.y) + 'px) scale(1)' }, filter: filtro };
    const u = jpeg ? await L.toJpeg(el, Object.assign({}, opz, { quality: 0.92 })) : await L.toPng(el, opz);
    return { dataUrl: u, w, h };
  }
  const riquadroDi = (M, ids) => { const o = ids.map((id) => M.oggetti.leggi(id)).filter(Boolean); if (!o.length) return null; const x0 = Math.min(...o.map((a) => a.x)), y0 = Math.min(...o.map((a) => a.y - (a.tipo === 'cornice' ? 34 : 0))), x1 = Math.max(...o.map((a) => a.x + a.w)), y1 = Math.max(...o.map((a) => a.y + a.h)); return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }; };
  /* o: { M, wrap, info, formato: 'png'|'pdf'|'csv'|'json', ambito: 'tutto'|'selezione'|'cornice'|'cornici', ids, cornice, cornici, esportaContenuto } */
  I.esporta = async (o) => {
    const { M, wrap, info } = o; const tutti = M.oggetti.tutti().filter((x) => x.tipo !== 'ancora' || true);
    if (!tutti.length) return UI.toast('La lavagna è vuota');
    wrap.classList.add('esporta'); let esito = '';
    try {
      const jpeg = o.formato === 'pdf';
      if (o.ambito === 'cornici') {
        const pagine = []; for (const f of o.cornici) { const ids = [f.id].concat(M.oggetti.tutti().filter((x) => x.id !== f.id && I.dentro(f, x)).map((x) => x.id)); const r = await disegna(wrap, riquadroDi(M, ids), true); const img = new Image(); await new Promise((ok) => { img.onload = ok; img.src = r.dataUrl; }); pagine.push({ dataUrl: r.dataUrl, wPx: img.naturalWidth, hPx: img.naturalHeight, wPt: Math.round(r.w * 0.75), hPt: Math.round(r.h * 0.75) }); }
        esito = await I.consegna(I.pdfDaPagine(pagine), nomeFile(info, 'cornici') + '.pdf');
      } else {
        const ids = o.ambito === 'cornice' ? [o.cornice.id].concat(M.oggetti.tutti().filter((x) => x.id !== o.cornice.id && I.dentro(o.cornice, x)).map((x) => x.id)) : o.ambito === 'selezione' ? o.ids : tutti.map((x) => x.id);
        const r = await disegna(wrap, riquadroDi(M, ids), jpeg), nome = nomeFile(info, o.ambito === 'cornice' ? (o.cornice.testo || 'cornice') : o.ambito === 'selezione' ? 'selezione' : '');
        if (!jpeg) esito = await I.consegna(await (await fetch(r.dataUrl)).blob(), nome + '.png');
        else { const img = new Image(); await new Promise((ok) => { img.onload = ok; img.src = r.dataUrl; }); esito = await I.consegna(I.pdfDaPagine([{ dataUrl: r.dataUrl, wPx: img.naturalWidth, hPx: img.naturalHeight, wPt: Math.round(r.w * 0.75), hPt: Math.round(r.h * 0.75) }]), nome + '.pdf'); }
      }
      if (esito === 'scaricato') UI.toast('Esportazione pronta');
    } catch (e) { UI.errore(e); } finally { wrap.classList.remove('esporta'); }
  };
  /* post-it raggruppati per cornice, nell'ordine del pannello Cornici e poi quelli fuori: serve al CSV e al riepilogo */
  I.postitPerCornice = (M) => {
    const cornici = I.ordineCornici(M), post = M.oggetti.tutti().filter((o) => o.tipo === 'postit');
    const dentroDi = (o) => cornici.slice().reverse().find((f) => I.dentro(f, o)), ordine = (a, b) => a.y - b.y || a.x - b.x;
    return cornici.map((f) => ({ cornice: f, postit: post.filter((o) => dentroDi(o) === f).sort(ordine) })).concat([{ cornice: null, postit: post.filter((o) => !dentroDi(o)).sort(ordine) }]).filter((g) => g.postit.length);
  };
  /* post-it in CSV: cornice, testo, colore, voti, autore (piano J7). I testi li scrivono anche gli altri: nessuno arriva al foglio di calcolo come formula */
  I.esportaCsv = async (M, voti, info) => {
    const nomeColore = (c) => (Object.keys(I.COLORI).find((k) => I.COLORI[k].toLowerCase() === String(c).toLowerCase()) || c), righe = [['Cornice', 'Testo', 'Colore', 'Voti', 'Autore']];
    I.postitPerCornice(M).forEach((g) => g.postit.forEach((o) => righe.push([g.cornice ? g.cornice.testo || '' : '', o.testo || '', nomeColore(o.colore), (voti[o.id] || []).length, o.autore ? N.Shell.nome(o.autore) : ''].map((v) => (typeof v === 'string' ? U.csvSicuro(v) : v)))));
    if (righe.length === 1) return UI.toast('Non ci sono post-it da esportare');
    if (await I.consegna(U.csvScrivi(righe), nomeFile(info, 'post-it') + '.csv', 'text/csv;charset=utf-8') === 'scaricato') UI.toast((righe.length - 1) + ' post-it esportati');
  };
  /* riepilogo in testo: i post-it cornice per cornice, i più votati per primi; pronto da incollare in un'email o in un verbale */
  I.riepilogo = (M, voti, info) => {
    const nv = (o) => (voti[o.id] || []).length, gruppi = I.postitPerCornice(M).map((g) => ({ cornice: g.cornice, postit: g.postit.filter((o) => (o.testo || '').trim()) })).filter((g) => g.postit.length);
    const n = gruppi.reduce((s, g) => s + g.postit.length, 0), righe = [info.titolo || 'Lavagna', 'Riepilogo del ' + U.dataOra(U.ora()) + ' - ' + n + ' post-it'];
    gruppi.forEach((g) => {
      righe.push('', g.cornice ? g.cornice.testo || 'Cornice senza titolo' : gruppi.length > 1 ? 'Fuori dalle cornici' : 'Post-it');
      g.postit.slice().sort((a, b) => nv(b) - nv(a)).forEach((o) => { const v = nv(o); righe.push('- ' + o.testo.trim().replace(/\s*\n\s*/g, ' / ') + (v ? ' (' + v + (v === 1 ? ' voto)' : ' voti)') : '')); });
    });
    return { testo: righe.join('\n'), n };
  };
  I.esportaRiepilogo = async (M, voti, info) => {
    const r = I.riepilogo(M, voti, info); if (!r.n) return UI.toast('Non ci sono post-it con un testo da riepilogare');
    const scarica = () => U.scarica(r.testo + '\n', nomeFile(info, 'riepilogo') + '.txt', 'text/plain;charset=utf-8');
    if (I.tocco() && navigator.share) { try { await navigator.share({ title: info.titolo || 'Lavagna', text: r.testo }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(r.testo); UI.toast('Riepilogo di ' + r.n + ' post-it copiato negli appunti', '', { testo: 'Scarica', fai: scarica }); }
    catch (e) { scarica(); UI.toast('Riepilogo scaricato in un file di testo'); }
  };
  /* la lavagna in un file: un backup con un solo documento, da reimportare con "Ripristina da file" */
  I.esportaFile = async (info, esportaContenuto) => {
    const cont = await esportaContenuto({ id: info.id }), u = N.Shell.utente || {};
    const dati = { formato: 'nautargo-backup', versione: 1, app: 'iris', data: U.ora(), utente: u.email || '', documenti: [{ documento: { id: info.id, titolo: info.titolo, creato: info.creato, modificato: info.modificato, ruolo: info.ruolo }, contenuto: cont }] };
    if (await I.consegna(JSON.stringify(dati, null, 1), nomeFile(info) + '.json', 'application/json') === 'scaricato') UI.toast('Lavagna salvata in un file');
  };
})(window.N = window.N || {});
