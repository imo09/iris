/* iris - base comune ai moduli della lavagna: htm legato a React, contesti, icone, preferenze, tendina, suono */
(function (N) {
  'use strict';
  const I = N.I = N.I || {}, L = window.IrisLib, React = L.React, UI = N.UI, U = N.U, D = N.D;
  const { useState, useEffect, useRef, createContext } = React;
  const html = I.html = L.htm.bind(React.createElement);
  I.Ctx = createContext(null);        /* stabile: ruolo, funzioni */
  I.CtxVivo = createContext({});      /* cambia: voti, sessione, selezioni, opzioni di Vista */
  I.Ico = ({ n }) => html`<span className="ic" dangerouslySetInnerHTML=${{ __html: UI.ico(n) }} />`;
  I.Info = ({ id }) => (N.Aiuto && N.Aiuto.attive() && N.Aiuto.trova(id) ? html`<button className="ibtn" data-aiuto=${id} data-pop="" aria-label="Spiegazione" title="Spiegazione">i</button>` : null);
  /* persone: nome e immagine, mai l'indirizzo email. Chi non ha un nome prende la parte dell'indirizzo prima della chiocciola, come nel guscio.
     nomeBreve è il nome che si mostra agli altri (presenza, cursori); persona è ciò che serve a un avatar, con il nome dichiarato da chi è
     presente quando il profilo non è tra quelli noti */
  I.nomeBreve = (u) => (String((u && u.nome) || '').trim() || String((u && u.email) || '')).split('@')[0].trim().split(/\s+/)[0] || 'Utente';
  I.persona = (id, nome) => { const p = N.Shell.profiloDi(id), n = N.Shell.nome(id); return { id, nome: n === 'Utente' && nome ? nome : n, avatar: p.avatar || null }; };
  const cache = I.cacheFile = {};
  I.useFile = function useFile(id) {
    const [u, setU] = useState(cache[id]);
    useEffect(() => { if (!id || cache[id]) return; D.file.url(id).then((x) => { cache[id] = x; setU(x); }).catch(() => {}); }, [id]);
    return u || cache[id];
  };
  I.b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); };
  I.deb64 = (s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
  /* preferenze personali in localStorage, sempre con try/catch */
  I.pref = (k, d) => { try { const v = localStorage.getItem('iris:' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
  I.salvaPref = (k, v) => { try { localStorage.setItem('iris:' + k, JSON.stringify(v)); } catch (e) { /* */ } };
  I.normalizza = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  /* ritmi di aggiornamento (millisecondi): in fase 2 si alzano da qui */
  I.RITMI = { cursore: 40, vista: 150, trascina: 60 };
  I.tocco = () => { try { return matchMedia('(pointer: coarse)').matches; } catch (e) { return false; } };
  /* con "riduci movimento" attivo nel sistema le animazioni della vista durano zero (B2) */
  I.dur = (ms) => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : ms; } catch (e) { return ms; } };
  /* l'ora comune a tutti: con il server si corregge lo scarto dell'orologio del dispositivo, così timer e votazioni finiscono insieme */
  I.adesso = () => Date.now() + ((N.Nuvola && N.Nuvola.scarto) || 0);
  /* colori dei tratti adattati al tema (S44): il valore salvato resta uno solo; nel tema scuro inchiostro e tinte medie si schiariscono
     con le variabili --tr-* di css/iris.css. Vale per linee, disegni, bordi e testi che stanno sul fondo della lavagna */
  const VIVI = { '#7D8C95': 'grigio', '#16232E': 'inchiostro', '#1E2A33': 'inchiostro', '#0E1D2A': 'inchiostro', '#B4544A': 'ruggine', '#2F9184': 'verderame', '#4E7FA6': 'blu', '#7A6AA8': 'viola', '#5E8C4A': 'verde' };
  I.vivo = (c) => { const n = VIVI[String(c || '').toUpperCase()]; return n ? 'var(--tr-' + n + ', ' + c + ')' : c; };
  I.bip = () => { try { const a = new (window.AudioContext || window.webkitAudioContext)(); [0, 0.25].forEach((t) => { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = 880; g.gain.setValueAtTime(0.0001, a.currentTime + t); g.gain.exponentialRampToValueAtTime(0.2, a.currentTime + t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + t + 0.18); o.connect(g).connect(a.destination); o.start(a.currentTime + t); o.stop(a.currentTime + t + 0.2); }); setTimeout(() => a.close(), 800); } catch (e) { /* audio non disponibile */ } };
  /* tendina riusabile nelle barre: pulsante che apre un pannello, chiuso da clic esterno o Esc */
  I.Tendina = function Tendina({ titolo, icona, testo, children, classe, disattiva }) {
    const [ap, setAp] = useState(false), r = useRef(null);
    useEffect(() => {
      if (!ap) return;
      const f = (e) => { if (r.current && !r.current.contains(e.target)) setAp(false); }, k = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setAp(false); } };
      document.addEventListener('mousedown', f, true); document.addEventListener('keydown', k, true);
      return () => { document.removeEventListener('mousedown', f, true); document.removeEventListener('keydown', k, true); };
    }, [ap]);
    return html`<span className=${'tend nodrag nopan ' + (classe || '')} ref=${r}><button className=${'bo' + (ap ? ' on' : '')} title=${titolo} aria-label=${titolo} aria-expanded=${ap} disabled=${disattiva} onClick=${() => setAp(!ap)}>${icona ? html`<${I.Ico} n=${icona} />` : null}${testo ? html`<span className="bt">${testo}</span>` : null}<${I.Ico} n="chevd" /></button>
      ${ap ? html`<div className="tpanel" onClick=${(e) => { if (e.target.closest('[data-chiudi]')) setAp(false); }}>${typeof children === 'function' ? children(() => setAp(false)) : children}</div>` : null}</span>`;
  };
  I.pastiglia = (colore, attivo, onClick, titolo) => html`<button key=${colore} className=${'cs' + (attivo ? ' on' : '') + (colore === 'trasparente' ? ' trasp' : '')} style=${{ background: colore === 'trasparente' ? undefined : I.vivo(colore) }} title=${titolo || colore} aria-label=${titolo || colore} onClick=${onClick} />`;
})(window.N = window.N || {});
