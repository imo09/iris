/* nucleo 0.5: configurazione comune; il mittente delle email di accesso è deciso (punto 372 delle istruzioni 0.4) */
(function (N) {
  'use strict';
  N.CONFIG = {
    mittente: 'noreply@nautargo.com', nomeMittente: 'nautargo',
    codice: { cifre: 6, durataMin: 10, attesaSec: 60, tentativi: 5 }
  };
})(typeof window !== 'undefined' ? (window.N = window.N || {}) : (globalThis.N = globalThis.N || {}));
