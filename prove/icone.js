// prove/icone.js - rigenera le icone PNG. Uso: node prove/icone.js  (dalla radice del repository)
const { chromium } = require('playwright'); const fs = require('fs');
const fav = fs.readFileSync('img/favicon.svg', 'utf8'), mask = fs.readFileSync('img/maskable.svg', 'utf8');
const apple = fav.replace('rx="8" fill="#0E1D2A"', 'fill="#0E1D2A"');
const lista = [['img/icon-192.png', fav, 192], ['img/icon-512.png', fav, 512], ['img/icon-maskable-512.png', mask, 512], ['img/apple-touch-icon.png', apple, 180]];
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ deviceScaleFactor: 1 });
  for (const [file, svg, n] of lista) {
    await p.setViewportSize({ width: n, height: n });
    await p.setContent('<html><body style="margin:0;background:transparent">' + svg.replace('<svg ', '<svg width="' + n + '" height="' + n + '" ') + '</body></html>');
    await p.screenshot({ path: file, omitBackground: true, clip: { x: 0, y: 0, width: n, height: n } });
  }
  await b.close(); console.log('icone rigenerate');
})();
