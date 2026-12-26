/* iris - apertura del documento Yjs di una lavagna (punti 145, 184, 280).
   La copia sul dispositivo è sempre di y-indexeddb. Il tempo reale e i cursori passano, in modalità prova,
   tra schede dello stesso browser con BroadcastChannel (ProviderSchede); con il server, dalla connessione
   del documento (ProviderNuvola). Il resto di iris non cambia.
   Chi legge con un link (ospite) riceve soltanto: non manda modifiche, né presenza, né cursore, e non tiene una copia sul dispositivo. */
(function (N) {
  'use strict';
  const L = window.IrisLib, Y = L.Y, AW = L.awareness;
  const D = N.D;

  class ProviderSchede {
    constructor(doc, stanza, awareness, ospite) {
      this.doc = doc; this.aw = awareness; this.muto = !!ospite; this.stato = 'pronta'; this.id = N.TAB + '-' + Math.random().toString(36).slice(2, 6);
      this.bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('iris:' + stanza) : null;
      this.online = !N.Sync.offline;
      this.suUp = (u, origine) => { if (origine !== this && this.online && !this.muto) this.manda({ t: 'up', u }); };
      this.suAw = ({ added, updated, removed }, origine) => { if (origine === 'local' && this.online && !this.muto) this.manda({ t: 'aw', u: AW.encodeAwarenessUpdate(this.aw, added.concat(updated, removed)) }); };
      doc.on('update', this.suUp); awareness.on('update', this.suAw);
      if (this.bc) this.bc.onmessage = (e) => this.ricevi(e.data);
      this.suSync = () => { const on = !N.Sync.offline; if (on === this.online) return; this.online = on; if (on) this.saluta(); else this.esciAw(); };
      N.Sync.on(this.suSync);
      this.saluta();
    }
    manda(m) { if (this.bc) try { this.bc.postMessage(Object.assign({ da: this.id }, m)); } catch (e) { /* */ } }
    /* l'ospite chiede soltanto: ciò che manca a lui (senza offrire il proprio stato) e la presenza degli altri */
    saluta() { this.manda({ t: 'sv', sv: Y.encodeStateVector(this.doc), risposta: this.muto }); if (!this.muto) this.manda({ t: 'aw', u: AW.encodeAwarenessUpdate(this.aw, [this.doc.clientID]) }); this.manda({ t: 'awq' }); }
    ricevi(m) {
      if (!this.online || !m || m.da === this.id) return;
      if (m.t === 'up') Y.applyUpdate(this.doc, m.u, this);
      if (m.t === 'sv' && !this.muto) { this.manda({ t: 'up', u: Y.encodeStateAsUpdate(this.doc, m.sv) }); if (!m.risposta) this.manda({ t: 'sv', sv: Y.encodeStateVector(this.doc), risposta: true }); }
      if (m.t === 'aw') AW.applyAwarenessUpdate(this.aw, m.u, this);
      if (m.t === 'awq' && !this.muto) this.manda({ t: 'aw', u: AW.encodeAwarenessUpdate(this.aw, [this.doc.clientID]) });
    }
    esciAw() { const stato = this.aw.getLocalState(); if (!this.muto) this.manda({ t: 'aw', u: AW.encodeAwarenessUpdate(this.aw, [this.doc.clientID], new Map([[this.doc.clientID, null]])) }); const altri = Array.from(this.aw.getStates().keys()).filter((k) => k !== this.doc.clientID); AW.removeAwarenessStates(this.aw, altri, this); if (stato) this.aw.setLocalState(stato); }
    chiudi() { this.esciAw(); this.doc.off('update', this.suUp); this.aw.off('update', this.suAw); N.Sync.asc = N.Sync.asc.filter((f) => f !== this.suSync); if (this.bc) this.bc.close(); }
  }

  /* tempo reale con il server (server/worker.js, oggetto Documento). Messaggi binari: il primo byte è il tipo,
     0 aggiornamento Yjs, 1 presenza, 2 copia compatta (4 byte di sequenza e poi lo stato completo).
     Il server conserva gli aggiornamenti senza interpretarli: quando sono molti, un client gli manda la copia compatta.
     L'ospite saluta con { t: 'ciao', y } e chiede le presenze; non manda altro. Il suo stato ("collego", "pronta", "staccata", "pieno")
     serve alla lavagna per dire che cosa succede: senza allineamento un ospite non ha nulla da mostrare. */
  const COMPATTA = 150, PIENO = 4429, ATTESA_PIENO = 5000, SENZA_CODICE = (c) => c == null || c === 1005 || c === 1006; /* 1005 e 1006: la connessione è caduta senza dire perché */
  const cornice = (tipo, dati) => { const o = new Uint8Array(dati.length + 1); o[0] = tipo; o.set(dati, 1); return o; };
  class ProviderNuvola {
    constructor(doc, stanza, awareness, puoScrivere, ospite) {
      this.doc = doc; this.aw = awareness; this.stanza = stanza; this.muto = !!ospite; this.scrive = puoScrivere && !ospite; this.stato = 'collego'; this.asc = []; this.tPieno = null; this.sinc = false; this.attesa = false; this.rotti = 0; this.detti = {}; this.iniz = []; this.coda = []; this.tUp = null; this.awIds = new Set(); this.tAw = null;
      this.pronto = new Promise((ok) => { this.fatto = ok; });
      this.ch = N.Nuvola.canale(stanza);
      /* gli aggiornamenti locali partono a gruppi; quelli fatti senza rete li recupera il confronto alla riconnessione */
      this.suUp = (u, origine) => { if (origine === this || !this.sinc || !this.scrive) return; this.coda.push(u); if (!this.tUp) this.tUp = setTimeout(() => this.svuota(), 60); };
      this.suAw = ({ added, updated, removed }, origine) => { if (origine !== 'local' || this.muto) return; added.concat(updated, removed).forEach((id) => this.awIds.add(id)); if (!this.tAw) this.tAw = setTimeout(() => this.svuotaAw(), 80); };
      doc.on('update', this.suUp); awareness.on('update', this.suAw);
      this.stacca = this.ch.on((m) => this.ricevi(m));
      if (this.ch.aperto) this.saluta();
      this.veglia();
    }
    saluta() { this.sinc = false; this.attesa = true; this.rotti = 0; this.iniz = []; this.ch.invia(this.muto ? { t: 'ciao', y: true } : { t: 'ciao', cid: this.doc.clientID, y: true }); }
    dici(s) { if (s === this.stato) return; this.stato = s; this.asc.slice().forEach((f) => { try { f(s); } catch (e) { console.error(e); } }); }
    suStato(f) { this.asc.push(f); return () => { this.asc = this.asc.filter((x) => x !== f); }; }
    /* troppi ospiti collegati (chiusura 4429): il server accetta la connessione e la chiude al primo messaggio, poi il canale riprova di
       rado. Il canale dice il codice della chiusura e di norma basta quello; se manca (o la connessione cade senza dirlo) lo si riconosce così: l'ospite è senza allineamento, la
       connessione non si riapre per qualche secondo, e intanto il link vale ancora (la chiamata di lettura riesce). Con il saluto in
       corso si aspetta ancora: lo stato può essere grande. Un link caduto lo gestisce il guscio */
    veglia() { clearTimeout(this.tPieno); if (this.muto && !this.chiuso) this.tPieno = setTimeout(() => this.forsePieno(), ATTESA_PIENO); }
    async forsePieno() {
      if (this.chiuso || this.sinc) return; if (this.ch.aperto) return this.veglia();
      try { await D.documenti.apri(this.stanza); } catch (e) { if (e.codice === 'rete') this.dici('staccata'); return; }
      if (!this.chiuso && !this.sinc && !this.ch.aperto) this.dici('pieno');
    }
    /* un aggiornamento che non si legge si scarta, senza fermare gli altri: una lavagna non deve restare bloccata da un dato rotto */
    applica(d) { try { Y.applyUpdate(this.doc, d, this); return true; } catch (e) { this.rotti++; console.warn('iris: aggiornamento non leggibile scartato'); return false; } }
    svuota() { clearTimeout(this.tUp); this.tUp = null; if (!this.coda.length) return; const u = this.coda.length === 1 ? this.coda[0] : Y.mergeUpdates(this.coda); this.coda = []; if (this.sinc) this.ch.invia(cornice(0, u)); }
    svuotaAw() { clearTimeout(this.tAw); this.tAw = null; const ids = Array.from(this.awIds); this.awIds.clear(); if (ids.length && this.ch.aperto) this.ch.invia(cornice(1, AW.encodeAwarenessUpdate(this.aw, ids))); }
    mioStato() { if (!this.muto && this.aw.getLocalState()) this.ch.invia(cornice(1, AW.encodeAwarenessUpdate(this.aw, [this.doc.clientID]))); }
    ricevi(m) {
      if (m.t === 'aperto') return this.saluta();
      if (m.t === 'chiuso') {
        const senzaRisposta = this.attesa; this.sinc = false; this.attesa = false; AW.removeAwarenessStates(this.aw, Array.from(this.aw.getStates().keys()).filter((k) => k !== this.doc.clientID), this);
        if (this.muto && m.codice === PIENO) this.dici('pieno');
        else if (this.muto && senzaRisposta && SENZA_CODICE(m.codice)) this.veglia();
        else this.dici('staccata');
        return;
      }
      if (m.t === 'bin') {
        const d = m.dati.subarray(1);
        if (m.dati[0] === 0) { if (this.applica(d) && this.attesa) this.iniz.push(d); }
        else if (m.dati[0] === 1) { try { AW.applyAwarenessUpdate(this.aw, d, this); } catch (e) { /* presenza non leggibile: si ignora */ } }
        return;
      }
      if (m.t === 'pronto') {
        /* risponde solo al proprio saluto: se un'altra apertura della stessa lavagna chiede lo stato, questa non rimanda nulla */
        if (!this.attesa) return; this.attesa = false;
        /* ricostruisce ciò che il server ha, per mandargli solo ciò che gli manca (per esempio le modifiche fatte senza rete) */
        const srv = new Y.Doc(); this.iniz.forEach((u) => { try { Y.applyUpdate(srv, u); } catch (e) { /* già scartato sopra */ } }); this.iniz = [];
        const uguali = Y.equalSnapshots(Y.snapshot(srv), Y.snapshot(this.doc)), sv = Y.encodeStateVector(srv); srv.destroy();
        this.coda = []; clearTimeout(this.tUp); this.tUp = null; this.sinc = true;
        if (this.scrive) {
          if (!uguali) this.ch.invia(cornice(0, Y.encodeStateAsUpdate(this.doc, sv)));
          /* la copia compatta parte quando gli aggiornamenti sono molti, o quando ce n'era uno rotto da togliere di mezzo */
          if (m.n > COMPATTA || this.rotti) { const s = Y.encodeStateAsUpdate(this.doc), c = new Uint8Array(s.length + 5); c[0] = 2; new DataView(c.buffer).setUint32(1, m.seq); c.set(s, 5); this.ch.invia(c); }
        }
        if (typeof m.ora === 'number') N.Nuvola.scarto = m.ora - Date.now();
        clearTimeout(this.tPieno); this.mioStato(); this.ch.invia({ t: 'awq' }); this.dici('pronta'); this.fatto(true); return;
      }
      if (m.t === 'awq') return this.mioStato();
      if (m.t === 'via' && m.cid != null) return AW.removeAwarenessStates(this.aw, [m.cid], this);
      /* una modifica rifiutata non è sul server: lo si dice (una volta per motivo) e lo stato torna "non allineato", così al prossimo collegamento si riprova */
      if (m.t === 'rifiuto') { const k = m.motivo || 'Modifica rifiutata dal server'; this.rifiutato = true; if (!this.detti[k]) { this.detti[k] = 1; if (N.UI) N.UI.toast(k + ': questa modifica non è stata salvata sul server', 'bad'); } }
    }
    chiudi() {
      this.chiuso = true; this.asc = []; this.svuota(); clearTimeout(this.tAw); clearTimeout(this.tPieno);
      if (!this.muto) this.ch.invia(cornice(1, AW.encodeAwarenessUpdate(this.aw, [this.doc.clientID], new Map([[this.doc.clientID, null]]))));
      this.doc.off('update', this.suUp); this.aw.off('update', this.suAw); this.stacca(); this.ch.chiudi(); this.fatto(false);
    }
  }

  /* apre la lavagna: restituisce il documento già collegato, la presenza (awareness) e una funzione di chiusura */
  D.iris.apri = async function (id) {
    const info = await D.documenti.apri(id), nuvola = D.modo === 'nuvola', P = D.permessi(info), ospite = P.ospite;
    const doc = new Y.Doc();
    /* con il server l'ospite non tiene la lavagna sul dispositivo: caduto il link, non gli resta nulla. In prova il dispositivo è l'unico archivio */
    /* con il server l'archivio della lavagna è una copia: il nucleo ne tiene il nome, per cancellarla all'uscita */
    if (nuvola && !ospite && N.Nuvola.tieni) N.Nuvola.tieni('iris-lavagna:' + id);
    const idb = ospite && nuvola ? null : new L.IndexeddbPersistence('iris-lavagna:' + id, doc);
    if (idb) await Promise.race([idb.whenSynced, new Promise((ok) => setTimeout(ok, 2500))]);
    const awareness = new AW.Awareness(doc);
    if (ospite) awareness.setLocalState(null); /* l'ospite non ha una presenza: né nome, né cursore, né selezione */
    const prov = nuvola ? new ProviderNuvola(doc, id, awareness, P.modifica, ospite) : new ProviderSchede(doc, id, awareness, ospite);
    /* con il server si aspetta il primo allineamento, così la lavagna non si apre vuota; senza rete si lavora sulla copia locale */
    if (nuvola) await Promise.race([prov.pronto, new Promise((ok) => setTimeout(ok, 4000))]);
    const staccaRuolo = nuvola && !ospite ? D.on(async (m) => { if (m.cosa === 'membri' && m.doc === id) { try { prov.scrive = D.permessi(await D.documenti.apri(id)).modifica; } catch (e) { prov.scrive = false; } } }) : null;
    let tocco = null;
    const suModifica = (u, origine) => { if (origine === 'azione' || origine === 'locale') { clearTimeout(tocco); tocco = setTimeout(() => D.documenti.tocca(id).catch(() => {}), 1500); } };
    doc.on('update', suModifica);
    return { doc, awareness, allineata: () => !nuvola || (prov.sinc && !prov.rifiutato), stato: () => prov.stato, suStato: (f) => (prov.suStato ? prov.suStato(f) : () => { /* tra schede lo stato non cambia */ }),
      chiudi() { doc.off('update', suModifica); if (staccaRuolo) staccaRuolo(); prov.chiudi(); awareness.destroy(); if (idb) idb.destroy(); doc.destroy(); } };
  };
  /* stato completo (per backup e versioni) e scrittura di uno stato in una lavagna nuova */
  /* senza allineamento con il server e senza copia sul dispositivo lo stato non si conosce: meglio un errore che un backup vuoto */
  D.iris.stato = async function (id) {
    const x = await D.iris.apri(id); const s = Y.encodeStateAsUpdate(x.doc), ok = x.allineata() || s.length > 2; x.chiudi();
    if (!ok) throw Object.assign(new Error('Lavagna non raggiungibile: riprova quando la rete è attiva'), { codice: 'rete' });
    return s;
  };
  D.iris.scriviStato = async function (id, stato) { const x = await D.iris.apri(id); Y.applyUpdate(x.doc, stato, 'azione'); await new Promise((ok) => setTimeout(ok, 300)); x.chiudi(); };
  N.IrisSync = { ProviderSchede, ProviderNuvola };
})(window.N = window.N || {});
