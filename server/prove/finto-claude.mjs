/* nucleo - servizio finto delle API di Claude, per provare l'assistente senza chiave e senza spesa. Risponde a POST /v1/messages in streaming, con gli
   stessi eventi di quello vero. Che cosa risponde lo dicono le prove: POST /prepara { r, uscita, entrata, iterazioni, stop, stato, ogniMs, testo }
   vale per la richiesta seguente (r: l'oggetto della risposta; testo: testo grezzo al suo posto; stato: errore HTTP). GET /viste: le richieste arrivate.
   Uso, dalla cartella server: node prove/finto-claude.mjs (porta 8790, oppure PORTA=...). In .dev.vars: ANTHROPIC_API_KEY=prova e
   ANTHROPIC_BASE_URL=http://localhost:8790 */
import http from 'node:http';
let pronte = [], viste = [], interrotte = 0; const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const corpo = (req) => new Promise((si) => { let s = ''; req.on('data', (x) => { s += x; }); req.on('end', () => si(s ? JSON.parse(s) : {})); });
http.createServer(async (req, res) => {
  const json = (x, stato) => { res.writeHead(stato || 200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); res.end(JSON.stringify(x)); };
  if (req.url === '/prepara') { pronte.push(await corpo(req)); return json({ ok: true }); }
  if (req.url === '/viste') return json({ viste, interrotte });
  if (req.url === '/azzera') { pronte = []; viste = []; interrotte = 0; return json({ ok: true }); }
  if (!req.url.startsWith('/v1/messages')) return json({ type: 'error', error: { type: 'not_found_error', message: req.url } }, 404);
  const q = await corpo(req), p = pronte.shift() || {}; viste.push({ q, chiave: req.headers['x-api-key'], beta: req.headers['anthropic-beta'] || '' });
  if (p.stato) return json({ type: 'error', error: { type: p.tipo || 'api_error', message: 'finto' } }, p.stato);
  let finita = false; res.on('close', () => { if (!finita) interrotte++; });
  const manda = (x) => res.write('event: ' + x.type + '\ndata: ' + JSON.stringify(x) + '\n\n'), testo = p.testo !== undefined ? p.testo : JSON.stringify(p.r || { messaggio: '' }), entrata = p.entrata === undefined ? 1000 : p.entrata, uscita = p.uscita === undefined ? 500 : p.uscita;
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  manda({ type: 'message_start', message: { id: 'msg_finto', type: 'message', role: 'assistant', model: q.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: entrata, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } });
  manda({ type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } }); manda({ type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'x' } }); manda({ type: 'content_block_stop', index: 0 });
  manda({ type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } });
  for (let i = 0; i < testo.length && !res.destroyed; i += 40) { manda({ type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: testo.slice(i, i + 40) } }); await pausa(p.ogniMs || 5); }
  if (res.destroyed) return;
  manda({ type: 'content_block_stop', index: 1 });
  manda({ type: 'message_delta', delta: { stop_reason: p.stop || 'end_turn', stop_sequence: null }, usage: Object.assign({ input_tokens: entrata, output_tokens: uscita, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }, p.iterazioni ? { iterations: p.iterazioni } : {}) });
  manda({ type: 'message_stop' }); finita = true; res.end();
}).listen(+process.env.PORTA || 8790, () => console.log('servizio finto acceso'));
