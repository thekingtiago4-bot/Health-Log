/* Health Path 2.x: testes (computador, celular, arquivo único e janela embutida). Uso: NODE_PATH=$(npm root -g) node testes/path.js
   Serviços de rota e mapa de fundo são simulados (daqui a internet pode não responder). Planilha = FICTÍCIA, montada na hora. */
const { chromium } = require('playwright'); const path = require('path'), fs = require('fs'), os = require('os');
const { subir } = require('./servidor.js');
const { planilha, FICTICIA } = require('./xlsx-ficticio.js');
let ok = 0; const falhas = [];
const verdade = (c, m) => { if (c) { ok++; console.log('  ✔ ' + m); } else { falhas.push(m); console.log('  ✘ ' + m); } };
const igual = (a, b, m) => { const c = JSON.stringify(a) === JSON.stringify(b); if (c) { ok++; console.log('  ✔ ' + m); } else { falhas.push(m); console.log('  ✘ ' + m + '\n      esperado: ' + JSON.stringify(b) + '\n      recebido: ' + JSON.stringify(a)); } };
const enc = coords => { let lat = 0, lon = 0, s = ''; const c = v => { v = v < 0 ? ~(v << 1) : v << 1; let o = ''; while (v >= 32) { o += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } return o + String.fromCharCode(v + 63); }; for (const [x, y] of coords) { const la = Math.round(y * 1e6), lo = Math.round(x * 1e6); s += c(la - lat) + c(lo - lon); lat = la; lon = lo; } return s; };
const reta = (a, b) => { const r = Math.PI / 180, dLa = (b[1] - a[1]) * r, dLo = (b[0] - a[0]) * r, h = Math.sin(dLa / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLo / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const AQA = [-48.1753, -21.793];
(async () => {
  const xlsx = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'hp-')), 'agregados-ficticio.xlsx'); fs.writeFileSync(xlsx, planilha(FICTICIA));
  const srv = await subir(path.join(__dirname, '..'), 8123);
  const b = await chromium.launch();
  const pedidos = []; let tabelaFora = false, tabelaPedidos = 0, tiles = 0;
  const cors = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
  const rotear = async ctx => {
    await ctx.route('https://valhalla1.openstreetmap.de/**', async r => {
      const rq = r.request(); if (rq.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      const c = JSON.parse(rq.postData()); pedidos.push(c);
      const [A, B] = c.locations, daBase = Math.abs(A.lon - AQA[0]) < 1e-3 && Math.abs(A.lat - AQA[1]) < 1e-3;
      const forma = [[A.lon, A.lat], [(A.lon + B.lon) / 2 + 0.05, (A.lat + B.lat) / 2 - 0.03], [B.lon, B.lat]];
      r.fulfill({ status: 200, headers: cors, body: JSON.stringify({ trip: { legs: [{ shape: enc(forma) }], summary: { length: 95, time: 3600, has_toll: daBase } } }) });   // pedágio só no trecho que sai da base
    });
    await ctx.route('https://routing.openstreetmap.de/**', r => {
      const u = r.request().url(), pts = u.split('/driving/')[1].split('?')[0].split(';').map(p => p.split(',').map(Number));
      if (u.includes('/table/')) { tabelaPedidos++; if (tabelaFora) return r.fulfill({ status: 500, headers: cors, body: '{}' }); return r.fulfill({ status: 200, headers: cors, body: JSON.stringify({ code: 'Ok', distances: pts.map(a => pts.map(b2 => reta(a, b2) * 1300)) }) }); }
      r.fulfill({ status: 200, headers: cors, body: JSON.stringify({ code: 'Ok', routes: [{ distance: 95000, duration: 3600, geometry: { coordinates: pts } }] }) });
    });
    await ctx.route('https://server.arcgisonline.com/**', r => { tiles++; r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'image/png' }, body: PNG }); });
  };
  const pronto = p => p.waitForFunction(() => window.HP && HP.pronto());
  const cidades = async (p, l) => { for (const [i, t] of l) { await p.fill('#in-c' + i, t); await p.press('#in-c' + i, 'Enter'); } };
  const nResultados = p => p.locator('#lista-itens li').count();

  /* ---------- computador ---------- */
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  await rotear(ctx);
  const p = await ctx.newPage(); const erros = [];
  p.on('pageerror', e => erros.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_|Failed to load resource/.test(m.text())) erros.push(m.text()); });
  p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8123/path/index.html'); await pronto(p);
  console.log('\nHealth Path (computador)');
  verdade(/Health Path/.test(await p.title()), 'a página se chama Health Path');
  verdade(await p.evaluate(() => document.activeElement.id === 'in-mot'), 'o cursor já começa em "Motorista ou placa"');
  verdade(/Araraquara\/SP/.test(await p.innerText('#in-base')) && await p.locator('#in-base input, input#in-base').count() === 0, 'a base Araraquara/SP aparece fixa (cinza, não é campo de digitar)');
  igual(await p.locator('#campos .campo').count(), 5, 'de fábrica: base + 4 linhas de cidade (5 linhas)');
  verdade(await p.isDisabled('#bt-menos'), '"− Linha" não deixa ficar com menos de 5 linhas');
  await p.click('#bt-add'); igual(await p.locator('#campos .campo').count(), 6, '"+ Linha" acrescenta uma linha');
  verdade(await p.evaluate(() => document.activeElement.id === 'in-c4'), 'e o cursor vai para a linha nova');
  await p.click('#bt-menos'); igual(await p.locator('#campos .campo').count(), 5, '"− Linha" tira a linha a mais');

  console.log('\nCadastro de motoristas (planilha fictícia)');
  verdade(/Nenhum motorista/.test(await p.innerText('#cad-info')), 'sem planilha: avisa que não há motorista cadastrado');
  await p.setInputFiles('#arq-cad', xlsx);
  await p.waitForFunction(() => /motoristas cadastrados/.test(document.querySelector('#cad-info').textContent));
  igual(await p.innerText('#cad-info b'), '7', 'carregar a planilha: 7 motoristas (fiorinos, vans, vans baús e caminhões)');
  await p.click('#in-mot'); await p.keyboard.type('fgx');
  verdade(await p.locator('.campo.mot .sug li').count() === 1 && /FGX-1A11/.test(await p.innerText('.campo.mot .sug')), 'digitando o começo da placa (fgx) aparece a placa cadastrada');
  await p.keyboard.press('Enter');
  verdade(/Teste Carlos Primeiro da Silva · FGX-1A11/.test(await p.inputValue('#in-mot')), 'Enter escolhe o motorista pela placa');
  verdade(await p.evaluate(() => document.activeElement.id === 'in-c0'), 'e o cursor pula para a cidade 1');
  verdade(/Fiorino/.test(await p.innerText('#mot-sel')), 'mostra o tipo do veículo (Fiorino) e a placa');
  await p.fill('#in-mot', 'carlos');
  igual(await p.locator('.campo.mot .sug li').count(), 2, 'digitando só "carlos" aparecem todos que têm Carlos no nome');
  await p.press('#in-mot', 'ArrowDown'); await p.press('#in-mot', 'Enter');
  verdade(/Teste Carlos Segundo/.test(await p.inputValue('#in-mot')), 'seta ↓ e Enter escolhem o segundo');
  await p.fill('#in-mot', 'ana'); verdade(/&lt;b&gt;ana/i.test(await p.innerHTML('.campo.mot .sug')) && await p.locator('.campo.mot .sug b').count() === 0, 'nome da planilha com marcação (<b>) aparece como texto, sem virar código');
  await p.fill('#in-mot', 'fgx'); await p.press('#in-mot', 'Enter');

  console.log('\nOrdem arrumada pelo mapa + KM + frete');
  await cidades(p, [[0, 'Jaú/SP'], [3, 'São Carlos/SP']]);   // linhas do meio vazias e ordem "errada"
  await p.press('#in-c3', 'Enter');   // Enter sem lista aberta = calcular
  await p.waitForFunction(() => document.querySelectorAll('#lista-itens li').length === 1);
  igual(await p.evaluate(() => HP.ultimaRota), ['Araraquara', 'São Carlos', 'Jaú'], 'Jaú digitada antes de São Carlos: o app sai de Araraquara, vai primeiro a São Carlos (mais perto) e depois Jaú');
  verdade(/Araraquara.*São Carlos.*Jaú.*Araraquara/s.test(await p.innerText('#res-rota')), 'o resumo mostra a sequência certa, voltando à base');
  verdade(/Ordem arrumada/.test(await p.innerText('#res-ordem')), 'avisa que arrumou a ordem');
  igual(await p.innerText('#res-total'), '285,0', 'KM total ida e volta = 3 trechos (base → São Carlos → Jaú → base) de 95 km');
  igual([await p.innerText('#res-ida'), await p.innerText('#res-volta')], ['190,0 km', '95,0 km'], 'ida até a última cidade e volta direta para a base, separadas');
  igual(await p.innerText('#res-valor'), 'R$ 390,45', 'frete = KM total × faixa do motorista (285 × faixa) = R$ 390,45');
  verdade(/ida com pedágio · volta sem pedágio/.test(await p.innerText('#res-pedagio')), 'avisa se a ida e a volta passam por pedágio (sem inventar valor)');
  verdade(await p.locator('#res-mapa svg image').count() > 0 && tiles > 0 && await p.locator('#res-mapa .m-linha.ida').count() === 2 && await p.locator('#res-mapa .m-linha.volta').count() === 1, 'mapa com fundo, ida em linha cheia e volta tracejada');
  verdade(/Jaú/.test(await p.innerText('#res-mapa')) && /Esri/.test(await p.innerText('#res-mapa')), 'mapa com os nomes das cidades e o crédito do mapa');
  verdade(tabelaPedidos === 1, 'a ordem usa a distância pela estrada (uma consulta só para todas as cidades)');
  verdade(JSON.stringify(pedidos).match(/Carlos Primeiro|FGX|Jaú|Araraquara/i) === null, 'para o serviço de rotas só vão coordenadas (nada de nome, placa ou valor)');
  igual([await p.inputValue('#in-mot'), ...(await p.$$eval('#campos input', l => l.map(i => i.value)))], ['', '', '', '', ''], 'depois de calcular, motorista e cidades zeram sozinhos para o próximo');
  verdade(await p.evaluate(() => document.activeElement.id === 'in-mot'), 'e o cursor volta para "Motorista ou placa"');
  verdade(/R\$ 390,45/.test(await p.innerText('#lista-itens')) && /285,0 km/.test(await p.innerText('#lista-itens')) && /São Carlos → Jaú/.test(await p.innerText('#lista-itens')), 'a lista "Rotas calculadas" guarda o resumo: motorista, sequência, KM e valor');

  console.log('\nFaixa de cálculo não vaza');
  const corpo = await p.evaluate(() => document.documentElement.outerHTML);
  verdade(!/1[,.]37|2[,.]53|3[,.]19|4[,.]83/.test(corpo), 'a faixa (R$ por km) não aparece em lugar nenhum da página');
  await p.click('#bt-copiar'); const cop1 = await p.evaluate(() => navigator.clipboard.readText());
  verdade(/R\$ 390,45/.test(cop1) && !/1[,.]37/.test(cop1), '"Copiar esta rota" traz o valor total, sem a faixa');
  verdade(await p.evaluate(() => !JSON.stringify(window.HP).match(/1\.37/) && sessionStorage.getItem('hp:lista').indexOf('1.37') < 0), 'nem a lista guardada nem o objeto dos testes têm a faixa');

  console.log('\nOutros casos');
  await p.fill('#in-mot', 'QQQ'); await p.press('#in-mot', 'Enter'); await cidades(p, [[0, 'Bauru/SP']]); await p.click('#bt-calc');
  await p.waitForFunction(() => document.querySelectorAll('#lista-itens li').length === 2);
  verdade(await p.innerText('#res-valor') === '—' && /sem faixa de cálculo/.test(await p.innerText('#res-valor-r')), 'motorista sem faixa (tracinho na planilha): mostra o KM e "sem faixa de cálculo"');
  await cidades(p, [[1, 'Bauru/SP']]); await p.click('#bt-calc'); await p.waitForFunction(() => document.querySelectorAll('#lista-itens li').length === 3);
  verdade(/escolha o motorista/.test(await p.innerText('#res-valor-r')), 'sem motorista: calcula só o KM');
  await p.fill('#in-mot', 'zzzz'); await cidades(p, [[0, 'Bauru/SP']]); await p.click('#bt-calc');
  verdade(/Escolha o motorista/.test(await p.innerText('#erro')), 'motorista que não está no cadastro: pede para escolher da lista');
  await p.fill('#in-mot', ''); await p.fill('#in-c0', 'xyzxyz'); await p.click('#bt-calc');
  verdade(/Escolha a cidade 1/.test(await p.innerText('#erro')) && await p.inputValue('#in-c0') === 'xyzxyz', 'texto que não é cidade: avisa e NÃO apaga o que foi digitado');
  await p.click('#bt-limpar'); await p.click('#bt-calc');
  verdade(/pelo menos uma cidade/.test(await p.innerText('#erro')), 'nenhuma cidade: avisa');
  tabelaFora = true; await cidades(p, [[0, 'Jaú/SP'], [1, 'Bauru/SP'], [2, 'São Carlos/SP']]); await p.click('#bt-calc');
  await p.waitForFunction(() => document.querySelectorAll('#lista-itens li').length === 4); tabelaFora = false;
  igual(await p.evaluate(() => HP.ultimaRota), ['Araraquara', 'São Carlos', 'Jaú', 'Bauru'], 'se a consulta de distâncias falhar, arruma a ordem pela linha reta (sem travar)');
  await cidades(p, [[0, 'Jaú/SP'], [1, 'Jaú/SP'], [2, 'Araraquara/SP']]); await p.click('#bt-calc');
  await p.waitForFunction(() => document.querySelectorAll('#lista-itens li').length === 5);
  igual(await p.evaluate(() => HP.ultimaRota), ['Araraquara', 'Jaú'], 'cidade repetida e a própria base digitada: entram uma vez só');
  verdade(/5 rotas/.test(await p.innerText('#lista-soma')) && /R\$ 390,45/.test(await p.innerText('#lista-soma')), 'o rodapé da lista soma as rotas e o valor do frete');
  await p.click('#bt-copiar-tudo'); const tudo = await p.evaluate(() => navigator.clipboard.readText());
  verdade(/Total:/.test(tudo) && tudo.split('\n').length === 6 && !/1[,.]37/.test(tudo), '"Copiar tudo" traz as 5 rotas e o total, sem a faixa');
  await p.context().setOffline(true); await cidades(p, [[0, 'Jaú/SP']]); await p.click('#bt-calc');
  verdade(/Sem internet/.test(await p.innerText('#erro')) && await p.locator('#aviso-rede:visible').count() === 1, 'sem internet: avisa que precisa de rede e não calcula');
  await p.context().setOffline(false); await p.waitForFunction(() => document.querySelector('#aviso-rede').hidden);
  await p.click('#bt-lista-limpar'); verdade(await p.locator('#lista').isHidden(), '"Limpar lista" (com confirmação) zera as rotas calculadas');
  await p.click('#bt-cad-apagar'); verdade(/Nenhum motorista/.test(await p.innerText('#cad-info')) && await p.evaluate(() => localStorage.getItem('hp:cad') === null), '"Apagar cadastro" (com confirmação) tira os motoristas deste aparelho');
  await p.setInputFiles('#arq-cad', xlsx); await p.waitForFunction(() => /7/.test(document.querySelector('#cad-info').textContent));

  verdade(await p.locator('#bt-instalar:visible').count() === 1, 'o botão Instalar fica visível');
  const t0 = await p.evaluate(() => document.documentElement.dataset.tema); await p.click('#bt-tema');
  verdade(await p.evaluate(t => document.documentElement.dataset.tema !== t, t0), 'o botão ◐ troca o tema');
  await p.click('#bt-tema');
  const man = await p.evaluate(() => fetch('manifest.webmanifest').then(r => r.json()));
  verdade(man.name === 'Health Path' && man.display === 'standalone', 'manifest de aplicativo instalável');
  await p.waitForFunction(() => navigator.serviceWorker.getRegistration().then(r => !!r), null, { timeout: 8000 }).catch(() => {});
  verdade(await p.evaluate(() => navigator.serviceWorker.getRegistration().then(r => !!r)), 'service worker registrado (permite instalar)');
  verdade(erros.length === 0, 'nenhum erro de JavaScript/CSP' + (erros.length ? ': ' + erros[0] : ''));
  /* telas para conferir o visual (variável HP_TELAS = pasta) */
  const telas = process.env.HP_TELAS;
  if (telas) {
    await p.fill('#in-mot', 'cam'); await p.press('#in-mot', 'Enter'); await cidades(p, [[0, 'Jaú/SP'], [1, 'Franca/SP'], [2, 'São Carlos/SP'], [3, 'Ribeirão Preto/SP']]);
    await p.screenshot({ path: path.join(telas, 'pc-form.png') });
    await p.click('#bt-calc'); await p.waitForSelector('#res:not([hidden])'); await p.waitForTimeout(400);
    await p.fill('#in-mot', 'van'); await p.press('#in-mot', 'Enter'); await cidades(p, [[0, 'Bauru/SP'], [1, 'Jaú/SP']]); await p.click('#bt-calc');
    await p.waitForFunction(() => document.querySelectorAll('#lista-itens li').length === 2); await p.waitForTimeout(400);
    await p.screenshot({ path: path.join(telas, 'pc-escuro.png'), fullPage: true });
    await p.click('#bt-tema'); await p.waitForTimeout(300); await p.screenshot({ path: path.join(telas, 'pc-claro.png'), fullPage: true }); await p.click('#bt-tema');
  }

  /* ---------- janela embutida (como vai ficar no Ctrl+D de outro app do mesmo site) ---------- */
  console.log('\nDentro de outro app (janela flutuante)');
  const e = await ctx.newPage(); await e.goto('http://localhost:8123/path/manifest.webmanifest');
  await e.setContent('<iframe id="f" src="http://localhost:8123/path/index.html" style="width:900px;height:700px"></iframe>');
  await e.evaluate(() => { window.__msg = []; addEventListener('message', ev => window.__msg.push(ev.data)); });
  const fr = await (await e.$('#f')).contentFrame(); await fr.waitForFunction(() => window.HP && HP.pronto());
  verdade(await fr.evaluate(() => document.documentElement.classList.contains('embutido') && getComputedStyle(document.querySelector('.topo')).display === 'none'), 'embutido: some o topo (fica só a calculadora)');
  verdade(await fr.evaluate(() => /7/.test(document.querySelector('#cad-info').textContent)), 'embutido no mesmo site: usa o mesmo cadastro de motoristas (não precisa carregar de novo)');
  await fr.focus('#in-c0'); await e.keyboard.press('Escape');
  await e.waitForFunction(() => window.__msg.some(m => m && m.hp === 'fechar'), null, { timeout: 3000 }).catch(() => {});
  verdade(await e.evaluate(() => window.__msg.some(m => m && m.hp === 'fechar')), 'Esc dentro dela pede para o app de fora fechar a janela');

  /* ---------- celular ---------- */
  const cm = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); await rotear(cm);
  const m = await cm.newPage(); await m.goto('http://localhost:8123/path/index.html'); await pronto(m);
  console.log('\nHealth Path (celular)');
  await m.fill('#in-c0', 'Jaú'); await m.waitForSelector('#in-c0 ~ .sug li'); await m.tap('#in-c0 ~ .sug li >> nth=0');
  if (telas) await m.screenshot({ path: path.join(telas, 'cel-form.png') });
  await m.tap('#bt-calc'); await m.waitForSelector('#res:not([hidden])'); await m.waitForTimeout(400);
  igual(await m.innerText('#res-total'), '190,0', 'no celular: toque na sugestão e no botão dá o resultado (base → Jaú → base)');
  verdade(await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'sem rolagem lateral no celular');
  verdade(await m.evaluate(() => [...document.querySelectorAll('button')].filter(x => !x.hidden && x.offsetHeight).every(x => x.offsetHeight >= 38)), 'botões com tamanho bom para o toque');
  if (telas) await m.screenshot({ path: path.join(telas, 'cel-res.png'), fullPage: true });

  /* ---------- arquivo único ---------- */
  console.log('\nHealth-Path.html (arquivo único)');
  const cf = await b.newContext({ viewport: { width: 420, height: 800 } }); await rotear(cf);
  const f = await cf.newPage(); const ef = []; f.on('pageerror', x => ef.push(x.message));
  await f.goto('file://' + path.join(__dirname, '..', 'path', 'Health-Path.html')); await pronto(f);
  await cidades(f, [[0, 'Bauru']]); await f.click('#bt-calc'); await f.waitForSelector('#res:not([hidden])');
  igual(await f.innerText('#res-total'), '190,0', 'o arquivo único funciona sozinho (duplo clique), com as cidades dentro');
  verdade(ef.length === 0, 'sem erros no arquivo único');
  await b.close(); srv.close();
  console.log('\n' + (falhas.length ? 'FALHOU: ' + falhas.length + ' — ' + falhas.join(' | ') : 'OK: todos os ' + ok + ' testes passaram'));
  process.exit(falhas.length ? 1 : 0);
})().catch(e => { console.error('ERRO NO TESTE', e); process.exit(2); });
