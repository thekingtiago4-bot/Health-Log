const path = require('path'); const { chromium } = require('playwright'); const { subir } = require('./servidor.js'); const amostra = require('./amostra.js');
const PORTA = 8098, URL = 'http://localhost:' + PORTA + '/'; let ok = 0; const falhas = [];
const igual = (r, e, n) => { if (JSON.stringify(r) === JSON.stringify(e)) { ok++; console.log('  ✔', n); } else { falhas.push(n); console.log('  ✘', n, JSON.stringify(e), JSON.stringify(r)); } };
const verdade = (c, n) => igual(!!c, true, n);
(async () => {
  const srv = await subir(path.join(__dirname, '..'), PORTA), browser = await chromium.launch();
  const novaPagina = async o => { const ctx = await browser.newContext(Object.assign({ reducedMotion: 'reduce', viewport: { width: 1440, height: 860 } }, o || {})); await ctx.addInitScript(() => { window.__HR_TESTE = true; });
    const p = await ctx.newPage(); p.on('pageerror', e => console.log('PAGEERROR', e.message)); p.on('console', m => { if (m.type() === 'error' || /sync/.test(m.text())) console.log('CONSOLE', m.text().slice(0, 200)); }); return { ctx, p }; };
  const abrir = async p => { await p.goto(URL); await p.waitForFunction(() => window.RT && RT.pronto, null, { timeout: 20000 }); };
  await require('./sync.js')(null, { browser, URL, amostra, igual, verdade, novaPagina, abrir });
  await browser.close(); srv.close(); console.log(falhas.length ? 'FALHOU ' + falhas.join(' | ') : 'OK ' + ok); process.exit(falhas.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
