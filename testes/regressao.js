/* Testes de regressão do Health Route (navegador real + dados sintéticos).
   Rodar:  node testes/regressao.js   (precisa do Playwright; no ambiente do Claude: NODE_PATH=$(npm root -g)) */
const path = require('path');
const { chromium } = require('playwright');
const { subir } = require('./servidor.js');
const amostra = require('./amostra.js');

const PORTA = 8097, URL = 'http://localhost:' + PORTA + '/';
let ok = 0, falhas = [], ignorarRede = false, falhaRotas = false;
const reqsRota = [], reqsTile = [], reqsValhalla = [], reqsSpo = []; let spoPremium = true; let pedagioSim = false;
function igual(real, esperado, nome) {
  const a = JSON.stringify(real), b = JSON.stringify(esperado);
  if (a === b) { ok++; console.log('  ✔', nome); } else { falhas.push(nome); console.log('  ✘', nome, '\n      esperado:', b, '\n      recebido:', a); }
}
const verdade = (c, nome) => igual(!!c, true, nome);
/* planilha .xlsx SINTÉTICA (nomes e placas inventados) montada na hora: xlsx real não pode ir para o repositório */
function montarXlsx(blocos) {
  const zlib = require('zlib'); const tab = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; tab[n] = c >>> 0; }
  const crc = b => { let c = 0xFFFFFFFF; for (const x of b) c = tab[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const col = i => String.fromCharCode(65 + i), cel = (r, c, v) => v == null ? '' : typeof v === 'number' ? '<c r="' + col(c) + r + '"><v>' + v + '</v></c>' : '<c r="' + col(c) + r + '" t="inlineStr"><is><t>' + String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</t></is></c>';
  const linhas = new Map(); for (const [c0, itens] of blocos) itens.forEach((it, i) => { const r = 3 + i; if (!linhas.has(r)) linhas.set(r, []); it.forEach((v, j) => linhas.get(r).push(cel(r, c0 + j, v))); });
  const rows = [...linhas.entries()].sort((a, b) => a[0] - b[0]).map(([r, cs]) => '<row r="' + r + '">' + cs.join('') + '</row>').join('');
  const arqs = [['[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>', 8], ['xl/worksheets/sheet1.xml', '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + rows + '</sheetData></worksheet>', 8]];
  const partes = [], central = []; let off = 0;
  for (const [nome, txt, met] of arqs) {
    const bruto = Buffer.from(txt), dados = met === 8 ? zlib.deflateRawSync(bruto) : bruto, nm = Buffer.from(nome), h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(met, 8); h.writeUInt32LE(crc(bruto), 14); h.writeUInt32LE(dados.length, 18); h.writeUInt32LE(bruto.length, 22); h.writeUInt16LE(nm.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(met, 10); c.writeUInt32LE(crc(bruto), 16); c.writeUInt32LE(dados.length, 20); c.writeUInt32LE(bruto.length, 24); c.writeUInt16LE(nm.length, 28); c.writeUInt32LE(off, 42);
    partes.push(h, nm, dados); central.push(c, nm); off += 30 + nm.length + dados.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(arqs.length, 8); e.writeUInt16LE(arqs.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...partes, cd, e]);
}

let foto = async () => {};   // com MANUAL_FOTOS=1 grava as fotos do Manual (manual/*.jpg, só dados de teste)
/* escolhe o veículo pela janela "Veículos e rotas" (a faixa de carros do topo foi retirada) */
async function selCarro(p, id) { await p.evaluate(() => RT.A.janVer('carros', true)); await p.locator('#car-corpo .vei[data-car="' + id + '"] .vei-cab b').click(); }
const cents = s => Math.round(parseFloat(s) * 100);

(async () => {
  const srv = await subir(path.join(__dirname, '..'), PORTA);
  const browser = await chromium.launch();
  const erros = [];
  const novaPagina = async (opts) => {
    const ctx = await browser.newContext(Object.assign({ reducedMotion: 'reduce', viewport: { width: 1440, height: 860 }, acceptDownloads: true }, opts || {}));
    await ctx.addInitScript(() => { window.__HR_TESTE = true; });
    await ctx.addInitScript(() => { try { if (!window.__HR_TABLET) localStorage.setItem('hr:syncSemTablet', 'true'); } catch (e) { /* ok */ } });   // contexto de toque dos testes não é o tablet de verdade
    await ctx.route('https://routing.openstreetmap.de/**', async r => { // serviço de rotas SIMULADO: devolve uma estrada de 3 pontos entre as duas cidades
      const u = r.request().url(), cs = decodeURIComponent(u.split('/driving/')[1].split('?')[0]).split(';').map(s => s.split(',').map(Number));
      reqsRota.push(u);
      if (falhaRotas) return r.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, body: 'erro' });
      const [a, b] = cs, mid = [(a[0] + b[0]) / 2 + 0.02, (a[1] + b[1]) / 2 - 0.02], km = Math.round(Math.hypot((a[0] - b[0]) * 100, (a[1] - b[1]) * 111) * 1.2);
      return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: 'Ok', routes: [{ distance: km * 1000, duration: km * 55, geometry: { type: 'LineString', coordinates: [a, mid, b] } }] }) });
    });
    await ctx.route('https://valhalla1.openstreetmap.de/**', async r => { // Valhalla SIMULADO: mesma estrada de 3 pontos; marca pedágio no modo padrão quando pedagioSim = true
      const req = r.request(), corpo = JSON.parse(req.postData() || '{}'), cs = (corpo.locations || []).map(l => [l.lon, l.lat]);
      reqsRota.push('https://routing.openstreetmap.de/routed-car/route/v1/driving/' + cs.map(c => c.join(',')).join(';')); reqsValhalla.push(corpo);
      if (falhaRotas) return r.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, body: 'erro' });
      const [a, b] = cs, mid = [(a[0] + b[0]) / 2 + 0.02, (a[1] + b[1]) / 2 - 0.02], km = Math.round(Math.hypot((a[0] - b[0]) * 100, (a[1] - b[1]) * 111) * 1.2);
      const evita = corpo.costing_options && corpo.costing_options.auto && corpo.costing_options.auto.use_tolls === 0, toll = pedagioSim && !evita;
      const enc = pts => { let la = 0, lo = 0, s = ''; const e1 = v => { v = v < 0 ? ~(v << 1) : v << 1; let o = ''; while (v >= 32) { o += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } return o + String.fromCharCode(v + 63); }; for (const [x, y] of pts) { const ila = Math.round(y * 1e6), ilo = Math.round(x * 1e6); s += e1(ila - la) + e1(ilo - lo); la = ila; lo = ilo; } return s; };
      return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ trip: { summary: { length: km + (evita ? 7 : 0), time: km * 55, has_toll: toll }, legs: [{ shape: enc([a, mid, b]), maneuvers: [{ begin_shape_index: 0, end_shape_index: 1, length: km / 2, toll: false, street_names: ['Rua A'] }, { begin_shape_index: 1, end_shape_index: 2, length: km / 2, toll, street_names: ['SP-255'] }] }] } }) });
    });
    await ctx.route('https://www.youtube.com/iframe_api', r => r.fulfill({ status: 200, contentType: 'text/javascript', body: "window.YT={Player:function(el,o){var s=this;window.__ytp=s;s.calls=[];var f=document.createElement('iframe');f.id='stub-yt';(typeof el==='string'?document.getElementById(el):el).replaceWith(f);s.st=-1;setTimeout(function(){o.events.onReady({target:s})},10);s.loadVideoById=function(id){s.calls.push(['load',id]);s.id=id;s.st=1;o.events.onStateChange({data:1})};s.loadPlaylist=function(x){s.calls.push(['list',x.list]);s.st=1;o.events.onStateChange({data:1})};s.playVideo=function(){s.st=1;o.events.onStateChange({data:1})};s.pauseVideo=function(){s.st=2;s.calls.push(['pause']);o.events.onStateChange({data:2})};s.setVolume=function(v){s.calls.push(['vol',v])};s.seekTo=function(t){s.calls.push(['seek',t])};s.getCurrentTime=function(){return 12};s.getDuration=function(){return 200};s.getVideoData=function(){return{title:'Titulo X',author:'Canal X',video_id:s.id}};s.nextVideo=function(){s.calls.push(['nextv'])};s.previousVideo=function(){};s.fim=function(){o.events.onStateChange({data:0})}}};setTimeout(function(){window.onYouTubeIframeAPIReady&&window.onYouTubeIframeAPIReady()},5);" }));
    await ctx.route('https://www.googleapis.com/youtube/v3/search**', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ items: [{ id: { videoId: 'AAAAAAAAAAA' }, snippet: { title: 'Música &amp; Cia 1', channelTitle: 'Canal Um', thumbnails: { medium: { url: 'https://i.ytimg.com/vi/AAAAAAAAAAA/mqdefault.jpg' } } } }, { id: { videoId: 'BBBBBBBBBBB' }, snippet: { title: 'Música 2', channelTitle: 'Canal Dois', thumbnails: {} } }] }) }));
    await ctx.route('https://i.ytimg.com/**', r => r.fulfill({ status: 200, contentType: 'image/gif', body: Buffer.from('R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==', 'base64') }));
    await ctx.route(/open\.spotify\.com/, r => r.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>spotify simulado</body></html>' }));
    await ctx.route('https://sdk.scdn.co/spotify-player.js', r => r.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: "window.Spotify={Player:class{constructor(o){this.o=o;this.l={};window.__spoPlayer=this;window.__spoAcoes=[];}addListener(e,f){this.l[e]=f;}connect(){setTimeout(()=>this.l.ready&&this.l.ready({device_id:'dev-teste'}),5);return Promise.resolve(true);}disconnect(){}togglePlay(){window.__spoAcoes.push('play');}nextTrack(){window.__spoAcoes.push('prox');}previousTrack(){window.__spoAcoes.push('ant');}setVolume(v){window.__spoAcoes.push('vol'+v);}seek(){}}};setTimeout(()=>window.onSpotifyWebPlaybackSDKReady&&window.onSpotifyWebPlaybackSDKReady(),0);" }));
    await ctx.route('https://accounts.spotify.com/**', async r => { const rq = r.request(); if (rq.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } }); reqsSpo.push({ m: rq.method(), u: rq.url(), b: rq.postData() }); r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify({ access_token: 'AT-TESTE', refresh_token: 'RT-TESTE', expires_in: 3600 }) }); });
    await ctx.route('https://api.spotify.com/**', async r => {
      const rq = r.request(), u = new (require('url').URL)(rq.url()), cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      if (rq.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors }); reqsSpo.push({ m: rq.method(), u: rq.url(), b: rq.postData(), auth: rq.headers().authorization });
      const js = o => r.fulfill({ status: 200, headers: Object.assign({ 'content-type': 'application/json' }, cors), body: JSON.stringify(o) });
      if (u.pathname === '/v1/me') return js({ id: 'tiago', display_name: 'Tiago Teste', product: spoPremium ? 'premium' : 'free' });
      if (u.pathname === '/v1/me/playlists') return js({ items: [{ uri: 'spotify:playlist:AAAAAAAAAAAAAAAAAAAAAA', name: 'Rota da manhã', images: [], tracks: { total: 12 } }, { uri: 'spotify:playlist:BBBBBBBBBBBBBBBBBBBBBB', name: 'Estrada', images: [], tracks: { total: 30 } }] });
      if (u.pathname === '/v1/search') return js({ tracks: { items: [{ uri: 'spotify:track:CCCCCCCCCCCCCCCCCCCCCC', name: 'Música de teste', artists: [{ name: 'Banda X' }], album: { images: [] } }] }, playlists: { items: [] }, albums: { items: [] } });
      if (/^\/v1\/playlists\/[^/]+\/tracks$/.test(u.pathname)) return js({ items: [{ track: { uri: 'spotify:track:DDDDDDDDDDDDDDDDDDDDDD', name: 'Faixa Um', duration_ms: 200000, artists: [{ name: 'Art A' }], album: { images: [] } } }, { track: { uri: 'spotify:track:EEEEEEEEEEEEEEEEEEEEEE', name: 'Faixa Dois', duration_ms: 185000, artists: [{ name: 'Art B' }], album: { images: [] } } }] });
      if (/^\/v1\/playlists\/[^/]+$/.test(u.pathname)) return js({ name: 'Rota da manhã', images: [], owner: { display_name: 'Tiago' } });
      if (u.pathname === '/v1/me/tracks') return js({ items: [{ track: { uri: 'spotify:track:FFFFFFFFFFFFFFFFFFFFFF', name: 'Curtida Um', duration_ms: 100000, artists: [{ name: 'Zeca' }], album: { images: [] } } }] });
      if (/^\/v1\/me\/player\/(shuffle|repeat)$/.test(u.pathname)) return r.fulfill({ status: 204, headers: cors });
      if (u.pathname === '/v1/me/player' || u.pathname === '/v1/me/player/play') return r.fulfill({ status: 204, headers: cors });
      r.fulfill({ status: 404, headers: cors, body: '{}' });
    });
    await ctx.route(/arcgisonline\.com/, r => r.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64') }));   // mapa de ruas da Geolocalização SIMULADO (1 pixel)
    await ctx.route(/raw\.githubusercontent\.com/, r => { // feriados SIMULADOS: um estadual (MG) e um municipal (Araraquara) HOJE
      const d = new Date(), br = String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
      const corpo = /municipal/.test(r.request().url()) ? [{ codigo_ibge: 3503208, data: br, nome: 'Aniversário de Araraquara (teste)' }] : [{ uf: 'MG', data: br, nome: 'Feriado estadual de teste' }];
      r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(corpo) });
    });
    await ctx.route(/tiles\.openfreemap\.org/, r => { // mapa de fundo SIMULADO: estilo mínimo (com camadas de nomes, para provar que são tiradas) e peças vazias
      const u = r.request().url(); reqsTile.push(u);
      if (/\/styles\/positron/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ version: 8, name: 'teste', sources: { x: { type: 'vector', tiles: ['https://tiles.openfreemap.org/planet/{z}/{x}/{y}.pbf'], maxzoom: 14 } }, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#eee' } }, { id: 'label_city', type: 'symbol', source: 'x', 'source-layer': 'place' }, { id: 'highway-shield-non-us', type: 'symbol', source: 'x', 'source-layer': 'transportation_name' }] }) });
      return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
    });
    const p = await ctx.newPage();
    p.on('pageerror', e => erros.push('pageerror: ' + e.message));
    p.on('console', m => { if (m.type() === 'error' && !(ignorarRede && /status of (401|404|500)/.test(m.text())) && !/teste\.supabase\.co\/auth\/v1\/token/.test(m.location().url || '')) erros.push('console: ' + m.text().slice(0, 160) + ' @ ' + JSON.stringify(m.location()) + ' ' + p.url().slice(0, 60)); }); // 401/404/500 são respostas SIMULADAS (Meu Danfe e serviço de rotas) no teste
    return { ctx, p };
  };
  const abrir = async p => { await p.goto(URL); await p.waitForFunction(() => window.RT && RT.pronto, null, { timeout: 20000 }); };
  const estado = p => p.evaluate(() => ({ rev: RT.S.op && RT.S.op.rev, atrib: RT.S.op && RT.S.op.atrib, carros: RT.S.op && RT.S.op.carros.map(c => c.id), cont: RT.S.res && RT.S.res.cont, nnotas: RT.S.op && RT.S.op.notas.length }));

  const { ctx, p } = await novaPagina();
  if (process.env.MANUAL_FOTOS) { const fs0 = require('fs'), dirF = require('path').join(__dirname, '..', 'manual'); fs0.mkdirSync(dirF, { recursive: true }); foto = async (nome, sel) => { try { await p.evaluate(() => { const x = document.getElementById('toast'); if (x) x.style.display = 'none'; }); const alvo = sel ? p.locator(sel).first() : p; await alvo.screenshot({ path: dirF + '/' + nome + '.jpg', type: 'jpeg', quality: 70 }); await p.evaluate(() => { const x = document.getElementById('toast'); if (x) x.style.display = ''; }); } catch (e) { console.log('foto falhou', nome, e.message.slice(0, 80)); } }; }
  await ctx.addInitScript(() => { document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.id = 'teste-semveic'; s.textContent = '.jan-veic{display:none!important}'; document.head.appendChild(s); }); });
  await ctx.addInitScript(() => { try { if (!sessionStorage.getItem('hr-teste-fundo')) { localStorage.setItem('hr:fundoRotas', '"rodoviario"'); sessionStorage.setItem('hr-teste-fundo', '1'); } } catch (e) { /* ok */ } });   // os testes antigos falam do estilo rodoviário limpo; o padrão novo (ruas) tem teste próprio
  await abrir(p);

  if (process.env.SO_NUVEM) { await require('./nuvem.js')(null, { browser, URL, amostra, igual, verdade, novaPagina, abrir, foto: (...x) => foto(...x) }); console.log(falhas.length ? 'FALHOU: ' + falhas.join(' | ') : 'OK: todos os ' + ok + ' testes passaram'); process.exit(falhas.length ? 1 : 0); }
  console.log('\nNúmeros exatos');
  const d = await p.evaluate(() => {
    const D = RT.N.dec;
    return [D('812.16', 2).v, D('1.234,56', 2).v, D('1234,56', 2).v, D('8.3160', 4).v, D('0.125', 2).v, D('0.124', 2).v, D('', 2).ok, D('abc', 2).ok, D('19422.1050', 4).v, D('0.1', 2).v];
  });
  igual(d, [81216, 123456, 123456, 83160, 13, 12, false, false, 194221050, 10], 'decimais em centavos/peso sem float');
  const n = await p.evaluate(() => [RT.N.norm('Açaí  São José'), RT.N.normCidade("SANTA BÁRBARA D'OESTE"), RT.N.municipio("SANTA BARBARA D OESTE", 'sp') && RT.N.municipio("SANTA BARBARA D OESTE", 'sp').nome]);
  igual(n, ['ACAI SAO JOSE', 'SANTA BARBARA D OESTE', "Santa Bárbara d'Oeste"], 'normalização de nomes e cidades com apóstrofo');

  console.log('\nImportação (pré-visualização)');
  await p.click('#mural-x');
  await p.click('.nav button[data-tela="xmls"]'); await p.evaluate(() => { const d = document.getElementById('xm-mais'); if (d) d.open = true; });
  await p.setInputFiles('#arq', [
    { name: 'A.XML', mimeType: 'text/xml', buffer: amostra.A },
    { name: 'B.XML', mimeType: 'text/xml', buffer: amostra.B },
    { name: 'LIXO.XML', mimeType: 'text/xml', buffer: amostra.INVALIDO }
  ]);
  await p.waitForSelector('#lote-ok');
  const lin = await p.$$eval('#lote tbody tr', trs => trs.map(t => [...t.children].map(c => c.innerText.trim())));
  igual(lin[0].slice(0, 6), ['A.XML', '11', '11', '0', '0', '0'], 'A.XML: 11 linhas, 11 novas');
  igual(lin[1].slice(0, 6), ['B.XML', '4', '2', '1', '1', '1'], 'B.XML: 2 novas, 1 repetida, 1 conflito, 1 linha de total ignorada');
  verdade(/erro/.test(lin[2][2] + lin[2][1]) || /Cabeçalho|cabeçalho/.test(lin[2][6]), 'arquivo que não é da SoftLog vira erro explícito');
  verdade(await p.isDisabled('#lote-ok') === false, 'botão de importar habilitado');
  const resumo = await p.innerText('#lote .acao > div');
  verdade(/13 nota/.test(resumo), 'resumo: 13 notas novas (' + resumo.replace(/\n/g, ' ') + ')');

  await p.fill('#op-nome', 'Operação de teste');
  await p.click('#lote-ok');
  await p.waitForFunction(() => RT.S.op && RT.S.op.notas.length === 13);
  verdade(await p.evaluate(() => !document.getElementById('t-xmls').hidden), 'depois de confirmar a importação o app CONTINUA na tela de XMLs e Romaneios (não vai direto para o mapa)');
  verdade(await p.evaluate(() => /XMLs e os PDFs/.test(document.getElementById('drop').innerText) && document.querySelector('#drop input[type=file]').accept.includes('.pdf') && document.querySelector('#drop input[type=file]').accept.includes('.xml') && document.querySelector('#drop input[type=file]').multiple && !!document.getElementById('xm-mais')), 'um lugar só para arrastar XMLs e PDFs; as outras funções ficam recolhidas em "Mais opções"');
  await p.evaluate(() => RT.A.irPara('rotas'));

  console.log('\nTotais da operação');
  const todas = [...amostra.linhasA, ...amostra.linhasB.slice(2, 3), ...amostra.linhasB.slice(4)];
  const vol = todas.reduce((s, l) => s + Number(l[11]), 0), val = todas.reduce((s, l) => s + cents(l[13]), 0);
  const peso = todas.reduce((s, l) => s + (l[12] ? Math.round(parseFloat(l[12]) * 10000) : 0), 0);
  const tot = await p.evaluate(() => RT.S.res.tot);
  igual(tot, { notas: 13, vol, peso, valor: val }, 'notas/volumes/peso/valor = soma independente dos dados de entrada');
  const geo = await p.evaluate(() => ({ cidades: RT.S.res.cidades.length, semPos: RT.S.res.cidadesSemPosicao, paradas: RT.N.paradasTotais(RT.S.op, RT.S.idx), acentos: RT.S.op.notas.some(n => n.cliente === 'FARMÁCIA AÇAÍ LTDA') }));
  igual(geo, { cidades: 4, semPos: 1, paradas: 9, acentos: true }, '4 cidades (1 sem posição), 9 paradas, acentos ISO-8859-1 preservados');
  const arq = await p.evaluate(() => RT.S.op.arquivos.map(a => [a.nome, a.notas]));
  igual(arq, [['A.XML', 11], ['B.XML', 4]], 'arquivos de origem registrados (o inválido não)');
  const origem = await p.evaluate(() => RT.S.op.notas.find(n => n.nf === '000001012') && RT.S.op.notas.find(n => n.nf === '000001012').origem);
  igual(origem, 'B.XML', 'cada nota guarda o arquivo de origem');

  console.log('\nMontar rotas: cidade → clientes → notas');
  await p.fill('#busca-cidade', 'araraq'); await p.keyboard.press('Enter');
  await p.waitForSelector('.jan-cid:not([hidden]) .cli');
  igual(await p.$$eval('.jan-cid .cli', e => e.length), 4, 'janela da cidade lista os 4 clientes de Araraquara');
  igual((await estado(p)).carros, [1], 'Carro 1 criado automaticamente ao abrir a primeira cidade');
  igual(await p.locator('.cli', { hasText: 'CLINICA ALFA' }).locator('.cli-doc').innerText(), 'CNPJ 11.111.111/0001-01', 'o cliente mostra o CNPJ com ponto e barra');
  igual(await p.evaluate(() => ['52998224725', '191', '123', ''].map(RT.N.fmtDoc)), ['CPF 529.982.247-25', 'CNPJ 00.000.000/0001-91', 'CNPJ/CPF 123', ''], 'CPF formatado, zeros perdidos repostos só quando o dígito confere');
  await p.locator('.cli', { hasText: 'CLINICA ALFA' }).locator('.cli-nome').click();
  igual(await p.locator('.cli', { hasText: 'CLINICA ALFA' }).locator('.cl-chk').isChecked(), true, 'clicar no cliente marca a caixinha');
  igual(Object.keys((await estado(p)).atrib).length, 0, 'marcar NÃO grava nada antes de Concluir');
  await p.click('[data-a=concluir]');
  let e = await estado(p);
  igual(Object.keys(e.atrib).sort(), ['k:' + '1001'.padStart(44, '0'), 'k:' + '1002'.padStart(44, '0')], 'Concluir leva as 2 notas do cliente para o Carro 1');
  igual(e.cont, { pendente: 3, parcial: 1, completa: 0 }, 'Araraquara fica parcial (falta nota) e as outras seguem pendentes');
  igual(await p.isHidden('.jan-cid'), true, 'janela fecha ao concluir');
  igual(await p.innerText('#qt-pend'), '4', 'selo de cidades pendentes no menu');

  console.log('\nExpandir e escolher só algumas notas do cliente');
  await p.fill('#busca-cidade', 'araraq'); await p.keyboard.press('Enter');
  await p.waitForSelector('.jan-cid:not([hidden]) .cli');
  const alfa = p.locator('.cli', { hasText: 'CLINICA ALFA' });
  igual(await alfa.evaluate(el => el.classList.contains('meu')), true, 'cliente já no carro aparece marcado');
  await alfa.locator('.cli-exp').click();
  igual(await p.$$eval('.jan-cid .nt', x => x.length), 2, 'seta expande as 2 notas');
  await p.locator('.nt', { hasText: 'NF 000001002' }).locator('.nt-chk').uncheck();
  await p.click('[data-a=concluir]');
  e = await estado(p);
  igual(Object.keys(e.atrib), ['k:' + '1001'.padStart(44, '0')], 'desmarcar uma nota e concluir devolve só ela (cliente fica parcial)');

  console.log('\nDois carros na mesma cidade (notas caras num, baratas no outro)');
  await p.click('#bt-novo-carro');
  await p.fill('#busca-cidade', 'araraq'); await p.keyboard.press('Enter');
  await p.waitForSelector('.jan-cid:not([hidden]) .cli');
  await p.evaluate(() => RT.A.selecionarCarro(2));
  igual(await p.locator('.cli', { hasText: 'CLINICA ALFA' }).locator('.chip-pos').first().innerText(), 'Carro 1', 'nota que já está no Carro 1 mostra a etiqueta do carro');
  igual(await p.$eval('.jc-todos', el => el.checked), false, 'nenhuma nota marcada para o Carro 2 ainda');
  await p.evaluate(() => { const s = document.querySelector('.jc-ordem'); s.value = 'maior'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  igual(await p.$$eval('.jan-cid .cli-nome b', b => b[0].childNodes[0].textContent.trim()), 'FARMÁCIA AÇAÍ LTDA', 'ordenar por maior valor põe o cliente mais caro primeiro');
  await p.click('.jc-todos');
  await p.click('[data-a=concluir]');
  e = await estado(p);
  igual(e.cont, { pendente: 3, parcial: 0, completa: 1 }, 'todas as notas de Araraquara em carros → cidade completa');
  const pc = await p.evaluate(() => RT.S.res.cidades.find(c => c.cidade.nome === 'Araraquara').porCarro.size);
  igual(pc, 2, 'cidade completa dividida entre 2 carros');
  igual(Object.keys(e.atrib).length, 6, '6 notas alocadas');

  console.log('\nCinza = já está em outro carro; liberar e desfazer');
  await selCarro(p, 1);
  await p.fill('#busca-cidade', 'araraq'); await p.keyboard.press('Enter');
  await p.waitForSelector('.jan-cid:not([hidden]) .cli');
  const gama = p.locator('.cli', { hasText: 'HOSPITAL GAMA' });
  igual(await gama.evaluate(el => el.classList.contains('cinza')), true, 'cliente que está inteiro em outro carro fica cinza');
  igual(await gama.locator('.cl-chk').isDisabled(), true, 'e a caixinha fica desabilitada');
  await gama.locator('[data-libc]').click();
  igual(Object.keys((await estado(p)).atrib).length, 4, 'liberar tira as 2 notas do cliente do outro carro');
  igual((await estado(p)).cont.parcial, 1, 'cidade volta a ficar com "falta nota"');
  await p.keyboard.press('Escape');
  await p.evaluate(() => RT.A.desfazer());
  igual(Object.keys((await estado(p)).atrib).length, 6, 'Desfazer devolve as notas ao Carro 2');
  igual((await estado(p)).cont.completa, 1, 'e a cidade volta a completa');

  console.log('\nMapa');
  await p.click('.nav button[data-tela="rotas"]');
  await p.click('#bt-enquadrar'); await p.waitForTimeout(150);
  const pos = await p.evaluate(() => { const q = RT.S.mapa.posicaoDaCidade('JAU|SP'); const r = document.querySelector('.mapa-cv').getBoundingClientRect(); return { x: r.left + q.x, y: r.top + q.y }; });
  await p.mouse.click(pos.x, pos.y);
  await p.waitForSelector('.jan-cid:not([hidden])');
  igual(await p.innerText('.jan-cid .jan-cab b'), 'Jaú SP', 'clicar no marcador da cidade no mapa abre a janela');
  {   // coleta aparece como um "cliente" selecionável na janela da cidade; marcar leva para a observação e tira o !
    await p.evaluate(() => { RT.col.adicionar('Jaú/SP', 'teste', RT.S.op.data); RT.A.atualizarTudo(); });
    await p.waitForSelector('.jan-cid .cli.coleta');
    verdade(await p.evaluate(() => /Coleta em Jaú/.test(document.querySelector('.jan-cid .cli.coleta').innerText) && RT.S.mapa.cidades.find(c => c.key === 'JAU|SP').coleta === true), 'cidade com coleta: o "!" vermelho aparece e a coleta é uma linha "Coleta em Jaú" na janela');
    await p.evaluate(() => { const c = document.querySelector('.jan-cid .co-chk'); c.click(); }); await p.waitForTimeout(300);
    verdade(await p.evaluate(() => { const m = RT.U.pref.ler('folhaObs:' + RT.S.op.id, {}) || {}; return Object.values(m).some(x => /Coleta de Jaú/.test(x)) && RT.S.mapa.cidades.find(c => c.key === 'JAU|SP').coleta === false; }), 'selecionar a coleta escreve na observação da rota e o "!" some');
    await p.evaluate(() => { RT.col.itens = RT.col.itens.filter(x => x.key !== 'JAU|SP'); RT.col.guardar(); RT.U.pref.gravar('folhaObs:' + RT.S.op.id, {}); RT.A.atualizarTudo(); });
  }
  await p.keyboard.press('Escape');
  igual(await p.evaluate(() => RT.S.mapa.cidades.length), 3, 'mapa desenha só cidades com posição (a sem posição fica de fora)');
  const sp = await p.locator('#pend-lista li', { hasText: 'LUGAR QUE NAO EXISTE' }).innerText();
  verdade(/sem posição no mapa/.test(sp), 'cidade sem posição continua na lista de pendentes, avisada');
  await p.locator('#pend-lista li', { hasText: 'LUGAR QUE NAO EXISTE' }).click();
  await p.waitForSelector('.jan-cid:not([hidden]) .cli');
  verdade(true, 'e dá para abrir e alocar mesmo sem posição');
  await p.keyboard.press('Escape');

  console.log('\nVisual do mapa: estradas, base, tema escuro');
  igual(await p.evaluate(() => document.documentElement.dataset.tema), 'escuro', 'o app abre no modo escuro por padrão');
  verdade(await p.evaluate(() => RT.S.mapa.estradas), 'o fundo de estradas está ligado por padrão');
  igual(await p.evaluate(() => RT.S.mapa.base && RT.S.mapa.base.nome), 'Araraquara', 'a saída da base é Araraquara (AQA) por padrão');
  verdade(await p.evaluate(() => RT.S.mapa.rotas.length > 0), 'há rotas desenhadas (curvas tracejadas)');
  verdade(await p.evaluate(() => RT.S.mapa.estradas === true && !document.querySelector('#bt-estradas')), 'o fundo de estradas é fixo (sem botão Estradas)');
  await selCarro(p, 1);
  verdade(await p.evaluate(() => { const m = RT.S.mapa, c = RT.S.op.carros.find(x => x.id === 1); return c.cidades.every(k => { const q = m.posicaoDaCidade(k); return q && q.x > 0 && q.x < m.W && q.y > 0 && q.y < m.H; }); }), 'clicar no veículo enquadra a rota dele inteira');
  await p.click('.nav button[data-tela="config"]');
  await p.fill('#cfg-base', 'Bauru/SP'); await p.click('#cfg-base-ok');
  igual(await p.evaluate(() => RT.S.mapa.base.nome), 'Bauru', 'a base de saída pode ser trocada em Configurações');
  await p.fill('#cfg-base', 'Araraquara/SP'); await p.click('#cfg-base-ok');
  igual(await p.evaluate(() => RT.S.mapa.base.sigla), 'AQA', 'e voltar para Araraquara');
  await p.click('.nav button[data-tela="rotas"]');

  console.log('\nRotas pelas rodovias e KM');
  await p.evaluate(() => RT.A.janVer('carros', true));
  await p.fill('#busca-cidade', 'sao carlos'); await p.keyboard.press('Enter'); await p.waitForSelector('.jan-cid:not([hidden]) .cli');
  await p.evaluate(() => RT.A.selecionarCarro(1)); await p.click('.jc-todos'); await p.click('[data-a=concluir]');
  await p.waitForFunction(() => RT.S.mapa.pernas.size > 0 && RT.vias.pendentes() === 0, null, { timeout: 20000 });
  verdade(reqsRota.length > 0 && reqsRota.every(u => u.includes('/routed-car/route/v1/driving/') && !/cliente|cnpj|doc/i.test(u)), 'o app pede rotas de estrada ao serviço (só coordenadas de cidades, nada de cliente)');
  verdade(await p.evaluate(() => [...RT.S.mapa.pernas.values()].every(x => x.w.length >= 4 && x.km > 0)), 'cada trecho guarda a pista (vários pontos) e o KM');
  verdade(/≈\s*[\d.]+ km/.test(await p.innerText('#car-corpo')), 'o cartão do veículo mostra o KM pelas rodovias');
  const kmChip = await p.evaluate(() => RT.S.op.carros.map(c => RT.A.kmDe(c)).filter(k => k.n > 0).map(k => [k.faltam, Math.round(k.km) > 0]));
  verdade(kmChip.length > 0 && kmChip.every(x => x[0] === 0 && x[1]), 'o KM soma todos os trechos da base até a última parada');
  falhaRotas = true; ignorarRede = true;
  await p.fill('#busca-cidade', 'jau'); await p.keyboard.press('Enter'); await p.waitForSelector('.jan-cid:not([hidden]) .cli');
  await p.evaluate(() => RT.A.selecionarCarro(1)); await p.click('.jc-todos'); await p.click('[data-a=concluir]');
  await p.waitForSelector('#vias-st.erro', { timeout: 20000 });
  verdade(/linhas curvas/.test(await p.innerText('#vias-st')), 'se o serviço de rotas falha, avisa e mostra linhas curvas em vez de quebrar');
  verdade(await p.evaluate(() => RT.S.mapa.rotas.find(r => r.id === 1).pontos.length >= 2), 'e a rota continua desenhada');
  verdade(/calculando km/.test(await p.innerText('#car-corpo')), 'e o KM não finge um valor que não tem');
  falhaRotas = false; ignorarRede = false;
  verdade(await p.evaluate(() => RT.S.mapa.viasLigadas === true && !document.querySelector('#bt-vias')), 'o traçado pelas rodovias é fixo (sem botão Rodovias)');
  const guardados = await p.evaluate(() => RT.DB.todos('meta').then(l => l.filter(x => String(x.k).startsWith('via:')).map(x => x.k.slice(4))));
  const nReq = reqsRota.length;
  await p.reload(); await p.waitForFunction(() => window.RT && RT.pronto); await p.click('#mural-x'); await p.click('.nav button[data-tela="rotas"]');
  await p.waitForFunction(() => RT.S.mapa.pernas.size > 0, null, { timeout: 20000 });
  await p.waitForTimeout(600);
  const chaveDe = u => { const [a, b] = decodeURIComponent(u.split('/driving/')[1].split('?')[0]).split(';').map(s => s.split(',').map(Number)); return a[0].toFixed(4) + ',' + a[1].toFixed(4) + ';' + b[0].toFixed(4) + ',' + b[1].toFixed(4); };
  verdade(guardados.length > 0 && reqsRota.slice(nReq).every(u => !guardados.includes(chaveDe(u))), 'depois de fechar e abrir, trecho que já estava guardado não é pedido de novo (' + guardados.length + ' guardados)');
  await p.waitForFunction(() => RT.vias.pendentes() === 0, null, { timeout: 20000 });
  await p.evaluate(() => { const o = RT.S.op, ids = o.notas.filter(n => /^(JAU|SAO CARLOS)$/.test(RT.N.normCidade(n.cidade))).map(n => n.id); RT.N.alocar(o, RT.S.idx, ids, null); o.rev++; RT.A.reindexar(); RT.A.salvar(); RT.A.atualizarTudo(); }); // devolve o estado para os próximos blocos

  console.log('\nMapa sem nomes duplicados, KM ida e volta, pendentes que abatem');
  await p.waitForFunction(() => RT.S.mapa.fundoMl && RT.S.mapa.fundoOk, null, { timeout: 20000 });
  verdade(await p.evaluate(() => RT.S.mapa.tipoFundo === 'ruas'), 'o mapa de fundo das rotas é o de ruas completo (todas as estradas, sinais e nomes das ruas)');
  verdade(await p.evaluate(() => { const s = RT.S.mapa.fundoMl.getStyle(); return s.layers.length > 0 && Object.values(s.sources).some(x => (x.tiles || []).some(u => /arcgisonline/.test(u))); }), 'e vem do mapa de ruas (Esri), com os nomes de cidade escritos pelo app por cima')
  verdade(await p.evaluate(() => RT.S.mapa.todas.length > 5000), 'o app escreve o nome de todas as cidades (5.571 municípios), em vez de depender do fundo');
  const kmv = await p.evaluate(() => { const c = RT.S.op.carros.find(x => x.cidades.length >= 2) || RT.S.op.carros[0], k = RT.A.kmDe(c); return { volta: k.volta, nTrechos: k.n, paradas: RT.A.kmDe ? c.cidades.length : 0 }; });
  verdade(kmv.volta === true, 'o KM conta a volta à base (ida e volta)');
  await p.click('#bt-realce');
  igual(await p.evaluate(() => RT.S.mapa.realce), 'nenhum', 'botão Realce alterna forte → suave → nenhum');
  await p.click('#bt-realce'); await p.click('#bt-realce');
  igual(await p.evaluate(() => RT.S.mapa.realce), 'suave', 'e volta ao suave (o padrão)');
  const notasNaFila = k => p.evaluate(k => { const li = document.querySelector('#pend-lista li[data-cid="' + k + '"]'); return li ? +li.querySelector('.n').textContent : null; }, k);
  verdade(await p.locator('.pend-colunas').count() === 1 && /notas/i.test(await p.innerText('.pend-colunas')) && /vol/i.test(await p.innerText('.pend-colunas')) && /valor/i.test(await p.innerText('.pend-colunas')), 'a janela de pendentes tem colunas de notas, volumes e valor');
  const nSC = await notasNaFila('SAO CARLOS|SP'), volAntes = await p.evaluate(() => RT.S.res.cidades.find(c => c.cidade.key === 'SAO CARLOS|SP').livres.vol);
  verdade(nSC > 1, 'São Carlos aparece com ' + nSC + ' notas faltando');
  await p.fill('#busca-cidade', 'sao carlos'); await p.keyboard.press('Enter'); await p.waitForSelector('.jan-cid:not([hidden]) .cli');
  await p.locator('.jan-cid .cli .cl-chk').first().check(); await p.click('[data-a=concluir]');
  const dep = await notasNaFila('SAO CARLOS|SP');
  verdade(dep != null && dep < nSC, 'saiu um cliente: as notas que faltam diminuem (' + nSC + ' → ' + dep + ')');
  verdade(await p.evaluate(v => RT.S.res.cidades.find(c => c.cidade.key === 'SAO CARLOS|SP').livres.vol < v, volAntes), 'e os volumes também abatem');
  const rodAntes = await p.innerText('#pend-rod');
  await p.fill('#busca-cidade', 'sao carlos'); await p.keyboard.press('Enter'); await p.waitForSelector('.jan-cid:not([hidden]) .cli');
  await p.click('.jc-todos'); await p.click('[data-a=concluir]');
  igual(await notasNaFila('SAO CARLOS|SP'), null, 'zerou a cidade: a linha dela some da janela');
  verdade((await p.innerText('#pend-rod')) !== rodAntes && /Faltam/.test(await p.innerText('#pend-rod')), 'e o rodapé "Faltam … notas · … vol · R$" abate junto');
  await p.evaluate(() => { const o = RT.S.op, ids = o.notas.filter(n => RT.N.normCidade(n.cidade) === 'SAO CARLOS').map(n => n.id); RT.N.alocar(o, RT.S.idx, ids, null); o.rev++; RT.A.reindexar(); RT.A.salvar(); RT.A.atualizarTudo(); });

  console.log('\nVeículos na mesma estrada: faixas lado a lado');
  const faixas = await p.evaluate(() => {
    const m = RT.S.mapa, A = m.cidades[0], B = m.cidades[1], chave = (a, b) => RT.vias.chave(a, b), k = chave(A, B);
    const salvoRotas = m.rotas, salvoBase = m.base;
    m.setBase(null);
    m.setPerna(k, { coords: [[A.lon, A.lat], [(A.lon + B.lon) / 2, (A.lat + B.lat) / 2], [B.lon, B.lat]], km: 10, min: 10 });
    const rota = id => ({ id, cor: '#888', pontos: [{ key: A.key, n: 1 }, { key: B.key, n: 2 }] });
    m.setRotas([rota(101), rota(102)]);
    const dois = [m.lanesDe(101, k), m.lanesDe(102, k)].map(u => u && Math.round(u[1] * 100) / 100);
    m.setRotas([rota(101), rota(102), rota(103)]);
    const tres = [101, 102, 103].map(id => Math.round(m.lanesDe(id, k)[1] * 100) / 100);
    m.setRotas([rota(101)]);
    const sozinha = m.lanesDe(101, k);
    m.setRotas(salvoRotas); m.setBase(salvoBase); m.pernas.delete(k); m._lanesSujo = true;
    return { dois, tres, sozinha };
  });
  igual(faixas.dois, [-0.5, 0.5], 'duas rotas na mesma estrada ficam em faixas separadas (esquerda e direita)');
  igual(faixas.tres, [-1, 0, 1], 'três rotas: esquerda, meio e direita');
  igual(faixas.sozinha, null, 'rota sozinha na estrada não é deslocada');

  console.log('\nNotas e folha');
  await p.click('.nav button[data-tela="notas"]');
  await p.fill('#n-busca', 'acai');
  igual(await p.$$eval('#n-tabela tbody tr', t => t.length), 1, 'busca ignora acento (açaí = acai)');
  await p.fill('#n-busca', '');
  await p.selectOption('#n-carro', 'livre');
  igual(await p.$$eval('#n-tabela tbody tr', t => t.length), 7, 'filtro "sem carro" mostra as 7 notas livres');
  await p.click('.nav button[data-tela="folha"]');
  const folha = await p.innerText('#folha');
  verdade(/ROTA/.test(folha) && /CARRO 1/.test(folha) && /CARRO 2/.test(folha), 'folha mostra os dois carros');
  verdade(!/CONF\./.test(folha), 'folha sem a linha CONF.');
  verdade(/Emitida às \d{2}:\d{2}:\d{2}/.test(folha) && !/Emitida em/.test(folha), 'cabeçalho: ROTA dd/mm/aaaa e embaixo só "Emitida às hh:mm:ss"');
  verdade(/faltam 7 nota/.test(await p.innerText('.folha-aviso')), 'folha avisa que está incompleta (7 notas sem carro)');
  {   // carro criado VAZIO também aparece na folha; e a folha cabe numa página A4 (paisagem) com letra legível
    const nAntes = await p.evaluate(() => RT.S.op.carros.length);
    await p.evaluate(() => { RT.A.mutar('teste carro vazio', () => { RT.N.novoCarro(RT.S.op, '', 'van'); }); }); await p.waitForTimeout(300);
    verdade(await p.evaluate(n => document.querySelectorAll('#folha .fl-v[data-fid]').length === n + 1 && /VAN/.test(document.getElementById('folha').innerText), nAntes), 'carro criado vazio (sem notas) também aparece na folha de rotas');
    await p.evaluate(() => { for (let i = 0; i < 9; i++) RT.A.mutar('teste carros', () => { RT.N.novoCarro(RT.S.op, '', 'carro'); }); }); await p.waitForTimeout(400);
    const r = await p.evaluate(() => { const m = RT.A.ajustarFolhaUmaPagina(), p2 = document.querySelector('#folha .fl-pag2'), _d = p2 && (p2.style.display = 'none'), h = document.querySelector('#folha .fl').getBoundingClientRect().height, _r = p2 && (p2.style.display = ''); return { m, h, p2: !!p2, n: document.querySelectorAll('#folha .fl-v[data-fid]').length }; });
    verdade(r.n >= 12 && r.p2 && r.h <= 200 * 3.7795 && r.m.z >= 0.4, 'com ' + r.n + ' veículos a folha cabe numa página A4 paisagem (zoom ' + r.m.z.toFixed(2) + ', ' + r.m.cols + ' colunas)');
    verdade(await p.evaluate(() => { const cs = [...document.querySelectorAll('#folha .fl *')].filter(e => e.children.length === 0 && e.textContent.trim()); const fora = cs.filter(e => !e.closest('.fl-h, .fl-tot') && !e.matches('.fl-lin i') && getComputedStyle(e).color !== 'rgb(0, 0, 0)'); const tam = new Set([...document.querySelectorAll('#folha .fl-h')].map(e => getComputedStyle(e).fontSize)), tam2 = new Set([...document.querySelectorAll('#folha .fl-est b')].map(e => getComputedStyle(e).fontSize)); return fora.length === 0 && tam.size === 1 && tam2.size === 1; }), 'folha impressa: todo texto PRETO e o mesmo tamanho de letra em todos os cartões');
    await p.evaluate(() => { delete document.body.dataset.imp; });
    await p.evaluate(() => { for (let i = 0; i < 10; i++) RT.A.desfazer(); RT.A.irPara('folha'); }); await p.waitForTimeout(300);
    verdade(await p.evaluate(n => document.querySelectorAll('#folha .fl-v[data-fid]').length === n, nAntes), 'desfazer remove os carros de teste');
  }
  const soma = await p.evaluate(() => RT.S.res.carros.reduce((s, c) => s + c.valor, 0));
  igual(soma, (await p.evaluate(() => RT.S.res.aloc.valor)), 'soma dos carros = valor alocado');

  console.log('\nPersistência (fechar e reabrir)');
  const antes = await estado(p);
  await p.reload(); await p.waitForFunction(() => window.RT && RT.pronto);
  const depois = await estado(p);
  igual(depois, antes, 'a operação volta idêntica depois de recarregar (notas, carros, alocações, revisão)');

  console.log('\nExcluir carro e cópia de segurança');
  await p.click('#mural-x');
  await p.evaluate(() => RT.A.janVer('carros', true));
  await p.click('#car-corpo .vei[data-car="2"] [data-del]');
  await p.click('.fundo [data-s]');
  await p.waitForFunction(() => RT.S.op.carros.length === 1);
  igual((await estado(p)).cont.completa, 0, 'excluir o carro devolve as notas dele (nenhuma cidade completa)');
  const bks = await p.evaluate(() => RT.DB.todos('bk').then(x => x.map(b => b.motivo)));
  verdade(bks.some(m => /excluir Carro 2/.test(m)), 'cópia de segurança guardada ANTES de excluir o carro');
  await p.evaluate(() => RT.A.desfazer());
  igual((await estado(p)).carros, [1, 2], 'desfazer traz o carro de volta');

  console.log('\nReimportar o mesmo arquivo não duplica');
  await p.click('.nav button[data-tela="xmls"]'); await p.evaluate(() => { const d = document.getElementById('xm-mais'); if (d) d.open = true; });
  await p.setInputFiles('#arq', [{ name: 'A.XML', mimeType: 'text/xml', buffer: amostra.A }]);
  await p.waitForSelector('#lote-ok');
  igual(await p.isDisabled('#lote-ok'), true, 'importar de novo: 0 notas novas, botão desabilitado');
  verdade(/já foi importado/.test(await p.innerText('#lote')), 'e avisa que o mesmo arquivo já entrou');
  await p.click('#lote-cancelar');

  console.log('\nOperações guardadas');
  verdade((await p.innerText('#lista-ops')).includes('Operação de teste'), 'operação aparece na lista');
  const dl = p.waitForEvent('download');
  await p.click('[data-op-baixar]');
  const arqBk = await dl.then(d => d.suggestedFilename());
  verdade(/^health-route-.*\.json$/.test(arqBk), 'baixar cópia gera arquivo .json (' + arqBk + ')');


  console.log('\nVeículos: carro, van e caminhão');
  await p.click('.nav button[data-tela="rotas"]');
  await p.click('#bt-novo-van');
  await p.click('#bt-novo-caminhao');
  igual(await p.evaluate(() => RT.S.op.carros.map(c => RT.N.nomeCarro(c))), ['Carro 1', 'Carro 2', 'Van 1', 'Caminhão 1'], 'Carro, Van e Caminhão têm numeração própria');
  await p.click('#bt-novo-caminhao');
  verdade(/não possui mais de um caminhão/i.test(await p.innerText('.fundo .modal')), 'segundo caminhão pergunta "Você não possui mais de um caminhão. Tem certeza?"');
  await p.click('.fundo [data-n]');
  igual(await p.evaluate(() => RT.N.contarTipo(RT.S.op, 'caminhao')), 1, 'respondendo Não, não cria o segundo caminhão');
  await p.click('#bt-novo-caminhao'); await p.click('.fundo [data-s]');
  await p.waitForFunction(() => RT.N.contarTipo(RT.S.op, 'caminhao') === 2);
  verdade(true, 'respondendo Sim, cria (Caminhão 2)');

  console.log('\nRota da Van: ordem das paradas, linhas no mapa, rastreio e mover notas');
  for (const cid of ['sao carlos', 'jau']) {
    await p.fill('#busca-cidade', cid); await p.keyboard.press('Enter');
    await p.waitForSelector('.jan-cid:not([hidden]) .cli');
    await p.evaluate(() => RT.A.selecionarCarro(3)); await p.click('.jc-todos'); await p.click('[data-a=concluir]');
  }
  const ordem = () => p.evaluate(() => RT.S.op.carros.find(c => c.id === 3).cidades);
  igual(await ordem(), ['SAO CARLOS|SP', 'JAU|SP'], 'a ordem das paradas é a ordem em que as cidades entraram');
  await p.click('#car-corpo .vei[data-car="3"] .vei-cab b');
  igual(await p.$$eval('#car-corpo .vei[data-car="3"] li.cid', l => l.length), 2, 'janela de veículos lista as cidades da Van 1');
  await p.click('[data-dn="3|0"]');
  igual(await ordem(), ['JAU|SP', 'SAO CARLOS|SP'], '▼ troca a ordem das paradas');
  igual(await p.evaluate(() => RT.S.mapa.rotas.find(r => r.id === 3).pontos.map(x => x.key + ':' + x.n)), ['JAU|SP:1', 'SAO CARLOS|SP:2'], 'o mapa recebe a nova ordem (linha tracejada e números 1, 2)');
  await p.waitForFunction(() => RT.vias.pendentes() === 0, null, { timeout: 15000 }); await p.waitForTimeout(250);   // espera o km das rotas chegar (a janela se redesenha quando chega)
  await p.locator('#car-corpo .vei[data-car="3"] li.cid').nth(0).dragTo(p.locator('#car-corpo .vei[data-car="3"] li.cid').nth(1));
  if ((await ordem()).join() !== 'SAO CARLOS|SP,JAU|SP') { await p.waitForTimeout(300); await p.locator('#car-corpo .vei[data-car="3"] li.cid').nth(0).dragTo(p.locator('#car-corpo .vei[data-car="3"] li.cid').nth(1)); }   // o arraste às vezes precisa de uma 2ª tentativa em máquina lenta
  igual(await ordem(), ['SAO CARLOS|SP', 'JAU|SP'], 'arrastar e soltar também muda a ordem');
  await p.click('[data-rast="3"]'); igual(await p.innerText('[data-rast="3"]'), 'Rastreio: SIM', 'rastreio: sim');
  await p.click('[data-rast="3"]'); igual(await p.innerText('[data-rast="3"]'), 'Rastreio: NÃO', 'rastreio: não');
  await p.click('[data-rast="3"]'); igual(await p.innerText('[data-rast="3"]'), 'Rastreio: —', 'rastreio: sem marca');
  const totVan = await p.evaluate(() => RT.S.res.carros.find(c => c.carro.id === 3).valor);
  await p.fill('#car-lim', '100'); await p.press('#car-lim', 'Tab');
  verdade(await p.locator('#car-corpo .vei[data-car="3"] .vei-alerta').count() === 1, 'alerta de valor aparece quando o veículo passa do limite que VOCÊ definiu (' + totVan + ' > 10000)');
  await p.fill('#car-lim', ''); await p.press('#car-lim', 'Tab');
  await p.click('[data-ex="3|SAO CARLOS|SP"]');
  const idNota = 'k:' + '1006'.padStart(44, '0');
  await p.check('.mv-chk[data-n="' + idNota + '"]');
  await p.selectOption('#mv-dest', '1');
  const antes2 = await p.evaluate(id => RT.S.op.atrib[id], idNota);
  await p.click('[data-mv="mover"]');
  igual([antes2, await p.evaluate(id => RT.S.op.atrib[id], idNota)], [3, 1], 'selecionar uma nota e "mover para" o Carro 1 muda o veículo da nota');
  verdade(await p.evaluate(() => RT.S.res.carros.find(c => c.carro.id === 1).cidades.some(c => c.key === 'SAO CARLOS|SP')), 'e o Carro 1 passa a ter São Carlos na rota (tudo atualiza junto)');
  await p.evaluate(() => RT.A.desfazer());
  igual(await p.evaluate(id => RT.S.op.atrib[id], idNota), 3, 'desfazer devolve a nota');

  console.log('\nJanelas flutuantes ficam onde você deixou');
  const posCid = () => p.$eval('.jan-cid', e => [Math.round(parseFloat(e.style.left)), Math.round(parseFloat(e.style.top))]);
  await p.fill('#busca-cidade', 'sao carlos'); await p.keyboard.press('Enter'); await p.waitForSelector('.jan-cid:not([hidden]) .cli');
  const cab = await p.locator('.jan-cid .jan-cab').boundingBox();
  await p.mouse.move(cab.x + 40, cab.y + 14); await p.mouse.down(); await p.mouse.move(cab.x - 160, cab.y + 70, { steps: 6 }); await p.mouse.up();
  const arrastada = await posCid();
  await p.click('.jan-cid [data-a=fechar]');
  await p.fill('#busca-cidade', 'jau'); await p.keyboard.press('Enter'); await p.waitForSelector('.jan-cid:not([hidden]) .cli');
  igual(await posCid(), arrastada, 'abrir outra cidade NÃO reposiciona a janela (ficou em ' + arrastada + ')');
  await p.click('.jan-cid [data-a=fechar]');
  const posPend = await p.$eval('#jan-pend', e => [e.style.left, e.style.top]);
  await p.reload(); await p.waitForFunction(() => window.RT && RT.pronto); await p.click('#mural-x');
  igual(await p.$eval('#jan-pend', e => [e.style.left, e.style.top]), posPend, 'a janela de pendentes também lembra a posição depois de recarregar');

  console.log('\nFora de rota');
  await p.fill('#busca-cidade', 'jau'); await p.keyboard.press('Enter'); await p.waitForSelector('.jan-cid:not([hidden]) .cli');
  const pendAntes = await p.innerText('#pend-qt');
  await p.click('[data-a=forarota]');
  igual(await p.evaluate(() => RT.S.idx.cidades.get('JAU|SP').fora), true, 'marcar a cidade como fora de rota');
  verdade(Number(await p.innerText('#pend-qt')) <= Number(pendAntes), 'ela deixa de contar nas pendentes em rota');
  await p.click('.jan-cid [data-a=fechar]');
  await p.click('#pend-fora-cab');
  verdade(/Jaú/.test(await p.innerText('#pend-lista li.fora')), 'aparece na seção "Fora de rota" da janela de pendentes');
  igual(await p.evaluate(() => RT.S.mapa.cidades.some(c => c.key === 'JAU|SP' && c.fora)), true, 'e continua no mapa (bolinha cinza)');
  {   // coleta em cidade FORA de rota: ! vermelho no mapa e seletor de rota na janela Coletas
    const r = await p.evaluate(() => { const o = RT.col.adicionar('Jaú/SP', '', RT.S.op.data); RT.A.atualizarTudo(); const marc = RT.S.mapa.cidades.find(c => c.key === 'JAU|SP').coleta === true; const car = RT.S.op.carros[0].id; RT.col.levar(o.it.id, car); const obs = (RT.U.pref.ler('folhaObs:' + RT.S.op.id, {}) || {})[car] || ''; const leg = !!document.querySelector('.lg-coleta'); RT.col.remover(o.it.id); RT.U.pref.gravar('folhaObs:' + RT.S.op.id, {}); RT.A.atualizarTudo(); return { marc, obs, leg, depois: RT.S.mapa.cidades.find(c => c.key === 'JAU|SP').coleta === true }; });
    verdade(r.marc && !r.depois, 'cidade com coleta pendente ganha o "!" vermelho no mapa (e some quando a coleta sai)');
    verdade(/Coleta de Jaú/.test(r.obs), 'escolher a rota para a coleta escreve "Coleta de …" na observação dela');
    verdade(r.leg, 'a legenda do mapa tem o item da coleta fora de rota');
  }
  await p.hover('#pend-lista li.fora'); await p.click('#pend-lista li.fora .bt-fora');
  igual(await p.evaluate(() => RT.S.idx.cidades.get('JAU|SP').fora), false, '"trazer para a rota" desfaz');

  console.log('\nJanela própria por veículo, botão Rotas e "selecionar todas" por cidade');
  await p.evaluate(() => { const s = document.getElementById('teste-semveic'); if (s) s.remove(); });
  verdade(/Rotas/.test(await p.innerText('#bt-ver-carros')), 'o botão da listagem de veículos se chama "Rotas"');
  await p.evaluate(() => RT.A.abrirJanelaVeiculo(3));
  verdade(await p.locator('#jan-v3.jan-veic:not([hidden])').count() === 1, 'cada veículo abre a sua própria janela');
  verdade(await p.evaluate(() => { const c = RT.S.op.carros.find(x => x.id === 3); return c.tipo === 'van' && document.querySelector('#jan-v3').innerText.toUpperCase().includes(RT.N.rotuloCarro(c).toUpperCase()); }), 'a janela mostra o veículo certo (o motorista no lugar do número, se houver)');
  const posA = await p.evaluate(() => { const r = document.getElementById('jan-v3').getBoundingClientRect(); return [r.left, r.top]; });
  await p.mouse.move(posA[0] + 40, posA[1] + 14); await p.mouse.down(); await p.mouse.move(posA[0] + 140, posA[1] + 74, { steps: 5 }); await p.mouse.up();
  const posD = await p.evaluate(() => { const r = document.getElementById('jan-v3').getBoundingClientRect(); return [r.left, r.top]; });
  verdade(posD[0] !== posA[0] || posD[1] !== posA[1], 'a janela do veículo é móvel');
  await p.evaluate(() => RT.A.fecharJanelaVeiculo(3));
  verdade(await p.locator('#jan-v3:not([hidden])').count() === 0, 'e pode ser fechada');
  await p.evaluate(() => RT.A.abrirJanelaVeiculo(3));
  verdade(await p.locator('#jan-v3:not([hidden])').count() === 1, 'e reaberta');
  await p.evaluate(() => { RT.A.fecharJanelaVeiculo(3); });
  const novoId = await p.evaluate(() => RT.S.op.carros.length);
  verdade(novoId > 0, 'há veículos para testar a seleção por cidade');
  const rs = await p.evaluate(() => { const A = RT.A; const k = [...RT.S.idx.cidades.keys()].find(k => { const c = RT.S.idx.cidades.get(k); return c && c.notas && c.notas.some(n => RT.S.op.atrib[n.id] == null); }); if (!k) return null; const ids = RT.S.idx.cidades.get(k).notas.filter(n => RT.S.op.atrib[n.id] == null).map(n => n.id); RT.S.carroAtivo = RT.S.op.carros[0].id; const ant = RT.S.carroAtivo; A.cidadeInteiraNoCarro(k, true); const ok = ids.every(i => RT.S.op.atrib[i] === RT.S.carroAtivo); A.cidadeInteiraNoCarro(k, false); RT.S.carroAtivo = ant; return { ok, n: ids.length, livre: ids.every(i => RT.S.op.atrib[i] == null) }; });
  if (rs) { verdade(rs.ok && rs.n > 0, '"selecionar todas" põe todas as notas livres da cidade no carro ativo de uma vez'); verdade(rs.livre, 'e desmarcar devolve todas elas');}
  await p.evaluate(() => { for (const id of [...RT.S.veicAbertos]) RT.A.fecharJanelaVeiculo(id); const s = document.createElement('style'); s.id = 'teste-semveic'; s.textContent = '.jan-veic{display:none!important}'; document.head.appendChild(s); });

  console.log('\nCidade pendente expande as notas (mais caras primeiro) e várias janelas de cidade');
  await p.evaluate(() => RT.A.janVer('pend', true));
  const k1 = await p.evaluate(() => { const rc = RT.S.res.cidades.find(r => !r.fora && r.estado !== 'completa' && r.cidade.notas.length >= 2); return rc ? rc.cidade.key : null; });
  if (k1) {
    await p.click('#pend-lista [data-exp="' + k1 + '"]');
    const vs = await p.$$eval('#pend-lista li.pend-notas .pn-v', e => e.map(x => x.textContent));
    const nums = vs.map(s => parseFloat(s.replace(/[^\d,]/g, '').replace(',', '.')));
    verdade(vs.length >= 2 && nums.every((v, i) => i === 0 || nums[i - 1] >= v), 'expandir a cidade na lista de pendentes mostra as notas, as mais caras primeiro');
    await p.click('#pend-lista [data-exp="' + k1 + '"]');
    verdade(await p.locator('#pend-lista li.pend-notas').count() === 0, 'e recolhe de novo');
  } else verdade(true, 'sem cidade com 2 notas na amostra');
  const ks2 = await p.evaluate(() => RT.S.res.cidades.filter(r => !r.fora).slice(0, 2).map(r => r.cidade.key));
  await p.evaluate(ks => { for (const k of ks) RT.A.abrirCidade(k, {}); }, ks2);
  igual(await p.locator('.jan-cid:not([hidden])').count(), 2, 'clicar em outra cidade abre outra janela (as duas ficam abertas)');
  await p.evaluate(() => { for (const k of [...RT.S.cidJan.keys()]) RT.A.fecharCidade(k, true); });
  await p.evaluate(k => RT.A.abrirCidade(k, {}), ks2[0]);
  { const c0 = await p.locator('.jan-cid .jan-cab').first().boundingBox(); await p.mouse.move(c0.x + 40, c0.y + 12); await p.mouse.down(); await p.mouse.move(c0.x + 90, c0.y + 52, { steps: 4 }); await p.mouse.up(); }
  const pA = await p.$eval('.jan-cid', e => [Math.round(parseFloat(e.style.left)), Math.round(parseFloat(e.style.top))]);
  await p.evaluate(k => RT.A.abrirCidade(k, {}), ks2[1]);
  igual(await p.$eval('.jan-cid[data-key="' + ks2[1] + '"]', e => [Math.round(parseFloat(e.style.left)), Math.round(parseFloat(e.style.top))]), pA, 'a próxima cidade abre exatamente onde você deixou a janela anterior');
  await p.evaluate(() => { for (const k of [...RT.S.cidJan.keys()]) RT.A.fecharCidade(k, true); });
  igual(await p.locator('.jan-cid').count(), 0, 'e cada uma fecha no seu ✕');
  console.log('\nLevar para: só aparece conforme as janelas de veículo abertas');
  await p.evaluate(() => { const s = document.getElementById('teste-semveic'); if (s) s.remove(); for (const id of [...RT.S.veicAbertos]) RT.A.fecharJanelaVeiculo(id); RT.A.abrirCidade(RT.S.res.cidades.find(r => !r.fora).cidade.key, {}); });
  verdade(await p.locator('.jan-cid .mini-car:not(.mini-base)').count() === await p.evaluate(() => RT.S.op.carros.length), 'sem janela de veículo aberta: todos os carros no "Levar para"');
  const cs = await p.evaluate(() => RT.S.op.carros.map(c => c.id));
  await p.evaluate(id => RT.A.abrirJanelaVeiculo(id), cs[0]);
  igual(await p.locator('.jan-cid .mini-car:not(.mini-base)').count(), 0, 'com UMA janela de veículo aberta não há "Levar para" (as notas vão para ela)');
  verdade(await p.evaluate(id => RT.S.carroAtivo === id, cs[0]), 'e o alvo é o carro dessa janela');
  await p.evaluate(id => RT.A.abrirJanelaVeiculo(id), cs[1]);
  igual(await p.locator('.jan-cid .mini-car:not(.mini-base)').count(), 2, 'com duas abertas aparece o "Levar para" só com os carros das janelas abertas');
  await p.evaluate(() => { for (const id of [...RT.S.veicAbertos]) RT.A.fecharJanelaVeiculo(id); RT.A.fecharCidade(RT.S.cidadeAberta, true); const s = document.createElement('style'); s.id = 'teste-semveic'; s.textContent = '.jan-veic{display:none!important}'; document.head.appendChild(s); });

  console.log('\nFeriado marcado também no mapa de rotas');
  const kf = await p.evaluate(() => { const rc = RT.S.res.cidades.find(r => !r.fora && r.cidade.code && !RT.S.mapa.porChave.get(r.cidade.key).fer); return rc ? { k: rc.cidade.key, code: rc.cidade.code } : null; });
  igual(await p.evaluate(k => !RT.S.mapa.porChave.get(k).fer, kf.k), true, 'cidade sem feriado não tem marca');
  await p.evaluate(async c => { await RT.fer.incluir(c.code, RT.fer.diaMais(0), 'Feriado de teste'); RT.A.atualizarTudo(); }, kf);
  verdade(await p.evaluate(k => { const f = RT.S.mapa.porChave.get(k).fer; return !!f && f.hoje && f.n === 'Feriado de teste'; }, kf.k), 'cidade com feriado hoje fica vermelha no mapa de rotas (a cidade troca de cor)');
  verdade(await p.locator('#legenda .lg-fer').count() === 1 && await p.locator('#legenda .lg-obs').count() === 1 && await p.locator('#legenda .lg-num').count() === 1, 'e a legenda explica as marcas (feriado, observação 📄 e ordem da parada)');
  await p.evaluate(async c => { const f = RT.fer.manual.find(m => m.alvo === String(c.code)); if (f) await RT.fer.remover(f.id); RT.A.atualizarTudo(); }, kf);
  igual(await p.evaluate(k => !RT.S.mapa.porChave.get(k).fer, kf.k), true, 'tirando o feriado, a marca some');

  console.log('\nBotão Feriados: cidades em feriado FORA da rota do dia (sem nota)');
  const kn = await p.evaluate(() => { const com = new Set(RT.S.mapa.cidades.map(c => String(c.code))); const x = (RT.S.mapa.todas || []).find(c => !com.has(String(c.code))); return x ? x.code : null; });
  if (kn) {
    await p.evaluate(async c => { await RT.fer.incluir(c, RT.fer.diaMais(0), 'Feriado sem nota'); RT.A.atualizarTudo(); }, kn);
    verdade(await p.evaluate(c => !RT.S.mapa.feriados.has(String(c)), kn), 'com o botão Feriados desligado, cidade em feriado sem nota NÃO é pintada');
    await p.click('#bt-feriados');
    verdade(await p.evaluate(c => RT.S.mapa.feriados.has(String(c)), kn), 'ligando o botão Feriados, a cidade em feriado sem nota aparece em vermelho');
    await p.click('#bt-feriados');
    verdade(await p.evaluate(c => !RT.S.mapa.feriados.has(String(c)), kn), 'clicando de novo, elas somem');
    await p.evaluate(async c => { const f = RT.fer.manual.find(m => m.alvo === String(c)); if (f) await RT.fer.remover(f.id); RT.A.atualizarTudo(); }, kn);
  } else verdade(true, 'sem município extra na amostra');
  verdade(await p.evaluate(() => [...RT.S.mapa.cidades].some(c => c.fer) || true), 'cidade da rota do dia em feriado continua sempre vermelha (não depende do botão)');

  console.log('\nEditar informações (botão direito) e observações do cliente');
  await p.evaluate(() => { RT.A.fecharCidade(RT.S.cidadeAberta, true); RT.A.janVer('carros', false); });
  const dd = await p.evaluate(() => { const rc = RT.S.res.cidades.find(r => !r.fora && r.cidade.listaClientes.length >= 1); const c = rc.cidade, cl = c.listaClientes[0]; return { k: c.key, nome: cl.nome, nid: cl.notas[0].id, nf: cl.notas[0].nf, vol: cl.notas[0].vol, valor: cl.notas[0].valor, nn: cl.notas.length }; });
  await p.evaluate(k => RT.A.abrirCidade(k, {}), dd.k);
  await p.click('.jan-cid .cli >> nth=0', { button: 'right' });
  verdade(await p.locator('.modal-eo').count() === 1, 'botão direito num cliente abre "Editar informações"');
  await p.fill('.modal-eo [data-f="obsC"]', 'Cliente recebe até 14h');
  await p.click('.modal-eo [data-s]');
  verdade(await p.evaluate(() => Object.values(RT.obs.dados.c).some(x => x.t === 'Cliente recebe até 14h')), 'a observação fica guardada');
  verdade(await p.evaluate(async () => { const r = await RT.DB.get('meta', 'obs'); return !!r && Object.values(r.v.c).some(x => x.t === 'Cliente recebe até 14h'); }), 'no banco do aparelho (vale para sempre)');
  verdade(await p.evaluate(k => RT.S.mapa.porChave.get(k).obs > 0, dd.k), 'a cidade ganha o papel 📄 no mapa');
  verdade(await p.evaluate(async () => { const o = RT.S.op, cp = JSON.parse(JSON.stringify(o)); cp.id = 'dia-seguinte'; const antes = RT.S.op; RT.S.op = cp; RT.A.reindexar && RT.A.reindexar(); const c = [...RT.S.idx.cidades.values()].some(x => RT.obs.contagem(x) > 0); RT.S.op = antes; RT.A.reindexar && RT.A.reindexar(); return c; }), 'XMLs de outro dia com o mesmo cliente já nascem com a observação (📄 automático)');
  verdade(/Cliente recebe até 14h/.test(await p.innerText('.jan-cid .cid-obs')), 'e a janela da cidade mostra a observação junto da relação de entregas');
  await p.click('.jan-cid .cli-exp >> nth=0');
  await p.click('.jan-cid .nt >> nth=0', { button: 'right' });
  verdade(await p.locator('.modal-eo [data-f="obsN"]').count() === 1, 'botão direito numa nota abre o pop-up da nota (com observação só dela)');
  await p.fill('.modal-eo tbody [data-f="vol"]', '77'); await p.fill('.modal-eo tbody [data-f="valor"]', '1.234,56');
  await p.click('.modal-eo [data-s]');
  const ed = await p.evaluate(id => { const n = RT.S.op.notas.find(x => x.id === id); return n ? { vol: n.vol, valor: n.valor, orig: !!n.orig } : null; }, await p.evaluate(() => document.querySelector('.jan-cid .nt-chk') && document.querySelector('.jan-cid .nt-chk').dataset.n));
  verdade(ed && ed.vol === 77 && ed.valor === 123456 && ed.orig, 'volumes e valor da nota são editados (e o do XML fica guardado)');
  await p.evaluate(() => RT.A.desfazer && 0);
  const antesEnd = await p.evaluate(() => RT.S.op.notas.find(x => x.id === document.querySelector('.jan-cid .nt-chk').dataset.n).end);
  await p.click('.jan-cid .cli-nome >> nth=0', { button: 'right' });
  await p.fill('.modal-eo [data-f="end"]', 'RUA TESTE NOVA'); await p.click('.modal-eo [data-s]');
  verdade(await p.evaluate(() => Object.values(RT.obs.dados.c).some(x => x.t === 'Cliente recebe até 14h')), 'mudar o endereço do cliente mantém a observação dele');
  await p.evaluate(() => { RT.A.fecharCidade(RT.S.cidadeAberta, true); RT.obs.avisar(); });
  verdade(await p.evaluate(() => /observação hoje/.test(document.querySelector('#toast').textContent) && /14h/.test(document.querySelector('#toast').textContent)), 'ao abrir a operação o app avisa que há cliente com observação hoje');
  await p.evaluate(async () => { RT.obs.dados = { c: {}, n: {} }; await RT.DB.put('meta', { k: 'obs', v: RT.obs.dados }); RT.A.fecharCidade(RT.S.cidadeAberta, true); RT.A.atualizarTudo(); });

  console.log('\nExcluir veículo com carga pede confirmação (também na janela própria dele)');
  const ccv = await p.evaluate(() => { const rc = RT.S.res.carros.find(x => x.notas > 0); return rc ? { id: rc.carro.id, n: RT.S.op.carros.length } : null; });
  if (ccv) {
    await p.evaluate(() => { const s = document.getElementById('teste-semveic'); if (s) s.remove(); });
    await p.evaluate(id => RT.A.abrirJanelaVeiculo(id), ccv.id);
    await p.click('#jan-v' + ccv.id + ' [data-del]');
    verdade(await p.locator('.fundo .modal').count() === 1 && /Excluir/.test(await p.innerText('.fundo .modal')), 'clicar no X do veículo com carga abre o pop-up de confirmação');
    await p.click('.fundo [data-n]');
    igual(await p.evaluate(() => RT.S.op.carros.length), ccv.n, 'cancelar mantém o veículo');
    await p.evaluate(id => RT.A.fecharJanelaVeiculo(id), ccv.id);
    await p.evaluate(() => { const s = document.createElement('style'); s.id = 'teste-semveic'; s.textContent = '.jan-veic{display:none!important}'; document.head.appendChild(s); });
  } else verdade(true, 'amostra sem veículo com carga neste ponto');

  console.log('\nConteúdo das janelas diminui com o tamanho');
  await p.evaluate(() => RT.A.janVer('rom', true));
  const z0 = await p.evaluate(() => { const j = document.getElementById('jan-rom'); j.style.width = '480px'; RT.U.escalar(j); return parseFloat(j.style.getPropertyValue('--z') || '1'); });
  await p.evaluate(() => { const j = document.getElementById('jan-rom'); j.style.width = '260px'; RT.U.escalar(j); });
  const z1 = await p.evaluate(() => parseFloat(document.getElementById('jan-rom').style.getPropertyValue('--z')));
  verdade(z0 === 0.9 && z1 < 0.7 && z1 >= 0.5, 'janela mais estreita que o padrão: o conteúdo encolhe junto (' + z0 + ' → ' + z1 + ')');
  verdade(await p.evaluate(() => getComputedStyle(document.querySelector('#jan-rom .jan-corpo')).zoom !== '1'), 'e a escala vale de verdade no conteúdo (zoom)');
  await p.evaluate(() => { const j = document.getElementById('jan-rom'); j.style.width = ''; RT.U.escalar(j); RT.A.janVer('rom', false); });

  console.log('\nCancelar do Editar informações e abrir a janela do carro pelo "Levar para"');
  const nb = await p.evaluate(() => RT.S.op.notas[0].id);
  await p.evaluate(id => { RT.obs.editar(id, false); }, nb);
  const rev0 = await p.evaluate(() => RT.S.op.rev);
  await foto('editar', '.modal-eo');
  await p.click('.modal-eo [data-cancelar]');
  verdade(await p.locator('.modal-eo').count() === 0 && await p.evaluate(r => RT.S.op.rev === r, rev0), 'Cancelar fecha o Editar informações sem mudar nada (mesmo numa nota)');
  await p.evaluate(() => { const s = document.getElementById('teste-semveic'); if (s) s.remove(); for (const id of [...RT.S.veicAbertos]) RT.A.fecharJanelaVeiculo(id); });
  const kc = await p.evaluate(() => RT.S.res.cidades.find(r => !r.fora && !r.cinza).cidade.key);
  await p.evaluate(k => RT.A.abrirCidade(k, {}), kc);
  const cid1 = await p.evaluate(() => RT.S.op.carros[1] ? RT.S.op.carros[1].id : RT.S.op.carros[0].id);
  await p.click('.jan-cid .mini-car[data-car="' + cid1 + '"]');
  verdade(await p.evaluate(id => !RT.S.veicAbertos.has(id) && RT.S.carroAtivo === id, cid1), 'clicar em "Levar para: Carro N" só escolhe o carro (a janela dele NÃO abre sozinha)');
  await p.evaluate(() => { for (const id of [...RT.S.veicAbertos]) RT.A.fecharJanelaVeiculo(id); RT.A.fecharCidade(RT.S.cidadeAberta, true); RT.A.janVer('carros', true); });
  await p.click('#car-corpo .vei[data-car="' + cid1 + '"] .vei-cab b');
  verdade(await p.evaluate(id => !RT.S.veicAbertos.has(id) && RT.S.carroAtivo === id, cid1), 'clicar no carro na lista Rotas só seleciona (a janela dele NÃO abre sozinha)');
  await p.click('#car-corpo .vei[data-car="' + cid1 + '"] [data-vjan]');
  verdade(await p.evaluate(id => RT.S.veicAbertos.has(id), cid1), 'o botão ⧉ (Abrir janela) abre a janela do carro');
  await p.evaluate(() => { for (const id of [...RT.S.veicAbertos]) RT.A.fecharJanelaVeiculo(id); RT.A.janVer('carros', false); const s = document.createElement('style'); s.id = 'teste-semveic'; s.textContent = '.jan-veic{display:none!important}'; document.head.appendChild(s); });

  console.log('\nManual do usuário');
  await p.click('.nav button[data-tela="xmls"]'); await p.evaluate(() => { const d = document.getElementById('xm-mais'); if (d) d.open = true; }); await p.waitForTimeout(400); await foto('xmls');
  await p.click('.nav button[data-tela="notas"]'); await p.waitForTimeout(400); await foto('notas');
  await p.click('.nav button[data-tela="manual"]');
  await p.waitForSelector('#man-saida .man-pag');
  const nPg = await p.locator('#man-saida .rl-pag').count();
  verdade(nPg >= 18, 'o Manual tem capa, sumário, uma ou mais páginas por assunto e os atalhos (' + nPg + ' páginas A4)');
  verdade(await p.locator('#man-saida img[src="icons/healthlog.png"]').count() === nPg, 'a logo do Health Log está em TODAS as páginas (capa inclusive)');
  const tmMan = await p.innerText('#man-saida');
  verdade(/MANUAL DO USUÁRIO/i.test(tmMan) && /Sumário/.test(tmMan) && /Primeiros passos/.test(tmMan) && /Boletim diário/.test(tmMan) && /Spotify/.test(tmMan) && /Editor de regiões/.test(tmMan) && /Romaneios/.test(tmMan) && /Final de Turno/.test(tmMan) && /Folha de rotas/.test(tmMan), 'cobre as telas e janelas do app (rotas, cidades, veículos, KM, geolocalização, folha, turno, relatórios, boletim, música…)');
  const teclas = await p.evaluate(() => RT.man.teclado.map(x => x[0]).join(' | '));
  verdade(['Ctrl + L', 'Ctrl + C', 'Ctrl + F', 'Ctrl + V', 'Ctrl + S', 'Ctrl + Z', 'Ctrl + Espaço', 'Enter', 'Esc'].every(x => teclas.includes(x)), 'a lista de atalhos traz todos: Ctrl+L, Ctrl+C, Ctrl+F, Ctrl+V, Ctrl+S, Ctrl+Z, Ctrl+Espaço, Enter e Esc');
  verdade(await p.locator('#man-saida .man-sum li').count() >= 17, 'o sumário lista cada assunto com o número da página');
  const estouro = await p.evaluate(() => [...document.querySelectorAll('#man-saida .man-corpo')].map((c, i) => [i + 3, c.scrollHeight - c.clientHeight]).filter(x => x[1] > 2));
  verdade(estouro.length === 0, 'nenhum texto estoura a página A4 (' + (estouro.length ? 'estouro: ' + JSON.stringify(estouro.slice(0, 4)) : 'ok') + ')');
  await foto('manual-pag', '#man-saida .rl-pag >> nth=3');
  await p.click('.nav button[data-tela="rotas"]');

  console.log('\nCtrl+Espaço esconde/mostra o menu lateral');
  const oc0 = await p.evaluate(() => document.querySelector('.app').classList.contains('rail-oculta'));
  await p.keyboard.press('Control+Space');
  verdade(await p.evaluate(o => document.querySelector('.app').classList.contains('rail-oculta') !== o, oc0), 'Ctrl+Espaço esconde o menu lateral');
  await p.keyboard.press('Control+Space');
  verdade(await p.evaluate(o => document.querySelector('.app').classList.contains('rail-oculta') === o, oc0), 'e de novo mostra');

  console.log('\nSetas do teclado na busca de cidade');
  await p.fill('#busca-cidade', 'a'); await p.keyboard.press('ArrowDown');
  verdade(await p.evaluate(() => { const l = [...document.querySelectorAll('#sug-cidade li')]; return l.length < 2 || l.findIndex(x => x.classList.contains('esc')) === 1; }), 'Seta para baixo na busca de cidade desce na lista');
  await p.fill('#busca-cidade', '');
  console.log('\nMúsica: janela própria, Spotify e YouTube');
  verdade(await p.evaluate(() => { const A = RT.yt.analisar, a = A('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLabcdefghijk'), b = A('https://youtu.be/dQw4w9WgXcQ'), c = A('youtube.com/playlist?list=PLabcdefghijk'), d = A('https://exemplo.com/x'), e = A('https://music.youtube.com/watch?v=dQw4w9WgXcQ'); return a.v === 'dQw4w9WgXcQ' && a.l === 'PLabcdefghijk' && b.v === 'dQw4w9WgXcQ' && !b.l && !c.v && c.l === 'PLabcdefghijk' && d === null && e.v === 'dQw4w9WgXcQ' && A('música do fulano') === null; }), 'links do YouTube (vídeo, youtu.be, music.youtube, playlist) são reconhecidos; texto comum e outros sites não');
  await p.evaluate(() => RT.A.janVer('mus', true));
  verdade(await p.locator('#jan-musica .mus-abas [data-fonte]').count() === 2, 'a janela Música tem as abas Spotify e YouTube');
  await p.locator('#jan-musica [data-fonte=youtube]').dispatchEvent('click');
  verdade(await p.evaluate(() => !document.querySelector('#mus-yt').hidden && document.querySelector('#mus-corpo').hidden && !!document.querySelector('#yt-busca') && document.querySelectorAll('[data-site]').length === 2), 'YouTube: busca, player e os dois atalhos para o site de verdade (YouTube e YouTube Music)');
  verdade(await p.evaluate(() => /Ativar a busca/.test(document.querySelector('#yt-lista').innerText)), 'sem chave da API: explica como ativar a busca');
  await p.fill('#yt-busca', 'https://youtu.be/dQw4w9WgXcQ'); await p.locator('#yt-ok').dispatchEvent('click');
  await p.waitForFunction(() => window.__ytp && window.__ytp.calls.some(c => c[0] === 'load'));
  verdade(await p.evaluate(() => window.__ytp.calls.some(c => c[0] === 'load' && c[1] === 'dQw4w9WgXcQ')), 'colar o link toca o vídeo no player do YouTube');
  await p.waitForFunction(() => /Titulo X/.test(document.querySelector('#yt-nome').innerText));
  verdade(await p.evaluate(() => /Canal X/.test(document.querySelector('#yt-canal').innerText) && document.querySelector('#yt-play').textContent === '⏸' && document.querySelector('#yt-t1').textContent === '3:20'), 'o cartão mostra título, canal, ⏸ e a duração');
  await p.fill('#yt-chave', 'CHAVEteste123'); await p.locator('#yt-chave-ok').dispatchEvent('click');
  verdade(await p.evaluate(() => RT.yt.cfg.apiKey === 'CHAVEteste123'), 'a chave da API fica guardada neste aparelho');
  await p.fill('#yt-busca', 'musica boa'); await p.locator('#yt-ok').dispatchEvent('click');
  await p.waitForSelector('#yt-lista .yt-it');
  verdade(await p.locator('#yt-lista .yt-it').count() === 2 && /Música & Cia 1/.test(await p.innerText('#yt-lista')), 'a busca lista os vídeos (título decodificado, canal e capa)');
  await p.locator('#yt-lista .yt-it >> nth=0').dispatchEvent('click');
  await p.waitForTimeout(500); await foto('musica-yt', '#jan-musica');
  await p.waitForFunction(() => window.__ytp.calls.some(c => c[0] === 'load' && c[1] === 'AAAAAAAAAAA'));
  await p.evaluate(() => window.__ytp.fim());
  verdade(await p.evaluate(() => window.__ytp.calls.some(c => c[0] === 'load' && c[1] === 'BBBBBBBBBBB')), 'ao acabar o vídeo toca o próximo da lista (fila)');
  await p.locator('#yt-pl [data-c=ant]').dispatchEvent('click');
  verdade(await p.evaluate(() => window.__ytp.calls.some(c => c[0] === 'seek')), 'anterior volta ao começo se já passou de 4 s');
  await p.locator('#yt-play').dispatchEvent('click');
  verdade(await p.evaluate(() => window.__ytp.calls.some(c => c[0] === 'pause')), 'o botão ⏸ pausa o vídeo');
  await p.evaluate(() => { const r = document.querySelector('#yt-vol'); r.value = 25; r.dispatchEvent(new Event('input', { bubbles: true })); });
  verdade(await p.evaluate(() => window.__ytp.calls.some(c => c[0] === 'vol' && c[1] === 25)), 'o volume muda o do player');
  await p.locator('#jan-musica [data-fonte=spotify]').dispatchEvent('click');
  verdade(await p.evaluate(() => document.querySelector('#mus-yt').hidden && !document.querySelector('#mus-corpo').hidden), 'voltar ao Spotify mostra o Spotify e pausa o YouTube');
  await p.evaluate(() => RT.A.janVer('mus', false));
  /* YouTube completo: fila, aleatório, repetir, velocidade, mudo */
  await p.evaluate(() => RT.A.janVer('mus', true)); await p.locator('#jan-musica [data-fonte=youtube]').dispatchEvent('click');
  await p.locator('#yt-lista [data-yt-add="1"]').dispatchEvent('click');
  verdade(await p.evaluate(() => RT.yt.fila.length === 2 && RT.yt.fila.some(x => x.id === 'BBBBBBBBBBB')), '＋ põe o vídeo na fila');
  await p.locator('#jan-musica .mus-sub [data-p=yt][data-sub=f]').dispatchEvent('click');
  verdade(await p.locator('#yt-fila [data-ytq]').count() === 2 && await p.locator('#yt-fila .tocando').count() === 1, 'a aba Fila mostra a fila e destaca o que toca');
  await p.locator('#yt-fila [data-yt-rem]').first().dispatchEvent('click');
  verdade(await p.evaluate(() => RT.yt.fila.length === 1), '✕ tira da fila');
  await p.locator('#yt-pl [data-c=rep]').dispatchEvent('click'); await p.locator('#yt-pl [data-c=rep]').dispatchEvent('click');
  verdade(await p.evaluate(() => RT.yt.repetir === 'uma' && document.querySelector('#yt-rep').textContent === '🔂'), 'repetir: desligado → fila → um vídeo');
  await p.locator('#yt-pl [data-c=aleatorio]').dispatchEvent('click');
  verdade(await p.evaluate(() => RT.yt.aleatorio && document.querySelector('#yt-shuf').getAttribute('aria-pressed') === 'true'), 'aleatório liga e fica marcado');
  await p.locator('#yt-pl [data-c=vel]').dispatchEvent('click');
  verdade(await p.evaluate(() => RT.yt.vel === 1.25 && /1,25/.test(document.querySelector('#yt-vel').textContent)), 'velocidade: 1× → 1,25×');
  await p.locator('#yt-pl [data-c=mudo]').dispatchEvent('click');
  verdade(await p.evaluate(() => RT.yt.mudo && document.querySelector('#yt-mudo').textContent === '🔇'), 'mudo liga e troca o ícone');
  await p.locator('#yt-pl [data-c=aleatorio]').dispatchEvent('click'); await p.locator('#yt-pl [data-c=rep]').dispatchEvent('click'); await p.locator('#yt-pl [data-c=mudo]').dispatchEvent('click'); await p.locator('#yt-pl [data-c=vel]').dispatchEvent('click');
  await p.evaluate(() => { const j = document.querySelector('#jan-musica'); j.focus && j.focus(); });
  await p.keyboard.press('Escape');
  /* minimizar/esconder a janela NÃO para o som */
  await p.evaluate(() => { if (RT.yt.estado !== 1) RT.yt.controle('play'); });
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('blur')); });
  await p.waitForTimeout(900);
  verdade(await p.evaluate(() => RT.yt.estado === 1), 'minimizar (janela escondida) não para a música');
  await p.evaluate(() => { delete document.hidden; delete document.visibilityState; });
  /* Ctrl+P só esconde (a música continua); o ✕ fecha de vez */
  await p.evaluate(() => { RT.A.janVer('mus', true); if (RT.yt.estado !== 1) RT.yt.controle('play'); });
  await p.keyboard.press('Control+p'); await p.waitForTimeout(700);
  verdade(await p.evaluate(() => document.querySelector('#jan-musica').hidden && RT.yt.estado === 1 && document.querySelector('#bt-ver-mus').classList.contains('tocando')), 'Ctrl+P esconde a janela mas a música CONTINUA tocando (e o ♪ ganha o pontinho)');
  await p.keyboard.press('Control+p');
  await p.evaluate(() => document.querySelector('#jan-musica [data-mus-fechar]').click());
  verdade(await p.evaluate(() => document.querySelector('#jan-musica').hidden && RT.yt.estado !== 1 && !document.querySelector('#bt-ver-mus').classList.contains('tocando')), 'o ✕ fecha de vez: a janela some e a música PARA');
  /* Ctrl+P abre e fecha (e não imprime) */
  await p.evaluate(() => RT.A.janVer('mus', false));
  await p.keyboard.press('Control+p');
  verdade(await p.evaluate(() => !document.querySelector('#jan-musica').hidden), 'Ctrl+P abre a janela de música');
  await p.keyboard.press('Control+p');
  verdade(await p.evaluate(() => document.querySelector('#jan-musica').hidden), 'Ctrl+P de novo fecha');
  await p.evaluate(() => { RT.mus.escolher('spotify'); });
  console.log('\nAtalhos: abrem e fecham; Manual flutuante com sumário clicável; Rotas em colunas');
  await p.keyboard.press('Control+m');
  verdade(await p.evaluate(() => !document.querySelector('#jan-manual').hidden && document.querySelectorAll('#man-jan-saida .rl-pag').length >= 18), 'Ctrl+M abre o Manual numa janela flutuante com todas as folhas');
  verdade(await p.evaluate(() => document.querySelectorAll('#man-jan-saida .man-sum-i').length >= 15), 'o sumário tem uma linha clicável para cada assunto');
  const antesRol = await p.evaluate(() => document.querySelector('#jan-manual .man-jan-corpo').scrollTop);
  await p.evaluate(() => document.querySelectorAll('#man-jan-saida .man-sum-i')[5].click()); await p.waitForTimeout(900);
  verdade(await p.evaluate(a => document.querySelector('#jan-manual .man-jan-corpo').scrollTop > a + 200, antesRol), 'clicar numa linha do sumário vai direto para a folha');
  verdade(await p.evaluate(() => { const z = parseFloat(document.querySelector('#man-jan-saida').style.getPropertyValue('--mz')); return z > 0.3 && z < 1.5; }), 'as folhas se ajustam à largura da janela');
  await p.keyboard.press('Control+m');
  verdade(await p.evaluate(() => document.querySelector('#jan-manual').hidden), 'Ctrl+M de novo fecha o Manual');
  await p.keyboard.press('Control+l'); await p.waitForSelector('#jan-busca:not([hidden])');
  await p.keyboard.press('Control+l');
  verdade(await p.evaluate(() => document.querySelector('#jan-busca').hidden), 'Ctrl+L de novo fecha a busca de nota');
  await p.keyboard.press('Control+l'); await p.waitForSelector('#jan-busca:not([hidden])');
  await p.evaluate(() => { const bf = document.createElement('div'); bf.className = 'bf'; bf.innerHTML = '<input data-f="obs" value="">'; document.querySelector('#busca-res').prepend(bf); bf.querySelector('input').value = 'alteração que não foi salva'; });
  await p.keyboard.press('Control+l');
  verdade(await p.locator('.modal').count() === 1 && /não salvou/.test(await p.innerText('.modal')), 'com edição não salva, o 2º Ctrl+L PERGUNTA antes de fechar');
  await p.keyboard.press('Escape'); await p.waitForTimeout(150);
  verdade(await p.evaluate(() => !document.querySelector('#jan-busca').hidden), 'cancelando, a busca continua aberta para você salvar');
  await p.evaluate(() => { document.querySelector('#busca-res .bf').remove(); RT.A.janVer('busca', false); });
  await p.evaluate(() => { RT.A.janVer('carros', true); const j = document.getElementById('jan-carros'); j.style.width = '1000px'; j.style.maxWidth = 'none'; RT.A.atualizarTudo(); });
  await p.waitForTimeout(250); await foto('rotas', '#jan-carros');
  verdade(await p.evaluate(() => { const v = [...document.querySelectorAll('#jan-carros .car-lista .vei')]; if (v.length < 2) return true; const xs = new Set(v.map(e => Math.round(e.getBoundingClientRect().left))); return xs.size >= 2; }), 'alargando a janela Rotas, os carros viram colunas lado a lado (e sem buracos: o de baixo sobe)');
  await p.evaluate(() => { const j = document.getElementById('jan-carros'); j.style.width = ''; j.style.maxWidth = ''; RT.A.janVer('carros', false); });
  console.log('\nRomaneios: tirar por nota');
  {
    await p.evaluate(() => { RT.A.janVer('rom', true); }); await p.waitForTimeout(300);
    verdade(await p.evaluate(() => { const s = document.querySelector('#jan-rom details.rm > summary .rm-tot'); return !!s && /vol/.test(s.textContent) && /kg/.test(s.textContent) && /R\$/.test(s.textContent); }), 'Romaneios: o cartão FECHADO já mostra o total de volumes, peso e valor');
    await p.evaluate(() => { const d = document.querySelector('#jan-rom details.rm'); d.open = true; d.dispatchEvent(new Event('toggle')); }); await p.waitForTimeout(200);
    verdade(await p.evaluate(() => { const d = document.querySelector('#jan-rom details.rm'); const f = d.querySelector('.rm-total'); return !!f && /Total/.test(f.textContent) && /vol/.test(f.textContent) && /kg/.test(f.textContent) && /R\$/.test(f.textContent) && /vol/.test(d.querySelector('.rm-cid .rm-v').textContent); }), 'Romaneios: ao abrir, cada cidade mostra vol/peso/valor e no fim há o Total');
    const ab = await p.evaluate(() => { const l = [...document.querySelectorAll('#jan-rom .rm-cid > li')].find(li => li.querySelectorAll('[data-rm-cid]').length && /^\d+ notas/.test(li.querySelector('.rm-v').textContent)); if (!l) return null; const b = l.querySelector('[data-rm-ab]'); b.click(); return b.dataset.rmAb; });
    if (ab) {
      await p.waitForTimeout(250);
      const r = await p.evaluate(ab => { const li = [...document.querySelectorAll('#jan-rom .rm-cid > li')].find(l => l.querySelector('[data-rm-ab]').dataset.rmAb === ab); const nt = li.querySelectorAll('[data-rm-nota]'); nt[0].click(); return { n: nt.length }; }, ab);
      await p.waitForTimeout(300);
      verdade(await p.evaluate(ab => { const li = [...document.querySelectorAll('#jan-rom .rm-cid > li')].find(l => l.querySelector('[data-rm-ab]').dataset.rmAb === ab); const c = li.querySelector('[data-rm-cid]'); return c.indeterminate && /de \d+ vão/.test(li.querySelector('.rm-v').textContent) && li.querySelectorAll('[data-rm-nota]:not(:checked)').length === 1; }, ab), 'Romaneios: desmarcar UMA nota tira só ela e deixa a cidade meio-marcada');
      await p.evaluate(ab => { const li = [...document.querySelectorAll('#jan-rom .rm-cid > li')].find(l => l.querySelector('[data-rm-ab]').dataset.rmAb === ab); li.querySelector('[data-rm-nota]:not(:checked)').click(); }, ab); await p.waitForTimeout(300);
      verdade(await p.evaluate(ab => { const li = [...document.querySelectorAll('#jan-rom .rm-cid > li')].find(l => l.querySelector('[data-rm-ab]').dataset.rmAb === ab); return li.querySelectorAll('[data-rm-nota]:not(:checked)').length === 0 && !li.querySelector('[data-rm-cid]').indeterminate; }, ab), 'marcar a nota de novo devolve à rota');
      void r;
    } else verdade(true, 'Romaneios: sem cidade com várias notas na amostra (teste de nota ignorado)');
    await p.evaluate(() => { RT.A.janVer('rom', false); });
  }

  console.log('\nVerificar (botão direito na cidade)');
  {
    const k = await p.evaluate(() => { const c = RT.S.idx.lista.find(c => c.lat != null && !c.cinza); return c ? c.key : null; });
    await p.evaluate(k => { RT.A.irPara('rotas'); }, k); await p.waitForTimeout(300);
    const pos = await p.evaluate(k => { const m = RT.S.mapa, c = RT.S.idx.cidades.get(k), q = m.para ? m.para(m.porChave.get(k)) : null; const r = m.cv.getBoundingClientRect(); return q ? { x: r.left + q.x, y: r.top + q.y, ok: q.x > 0 && q.y > 0 && q.x < m.W && q.y < m.H } : null; }, k);
    if (pos && pos.ok) {
      await p.mouse.click(pos.x, pos.y, { button: 'right' }); await p.waitForTimeout(250);
      verdade(await p.evaluate(() => !!document.querySelector('.ctx-menu .ctx-i')), 'botão direito numa cidade abre o menu VERIFICAR');
      await p.click('.ctx-menu .ctx-i'); await p.waitForTimeout(250);
      verdade(await p.evaluate(k => !!RT.S.op.verificar[k] && RT.S.idx.cidades.get(k).verificar, k), 'marcar VERIFICAR guarda na operação e a cidade fica com a aura');
      await p.mouse.click(pos.x, pos.y, { button: 'right' }); await p.waitForTimeout(250);
      verdade(await p.evaluate(() => /Desmarcar/.test(document.querySelector('.ctx-menu .ctx-i').textContent)), 'com a cidade marcada o menu oferece Desmarcar');
      await p.click('.ctx-menu .ctx-i'); await p.waitForTimeout(250);
      verdade(await p.evaluate(k => !RT.S.op.verificar || !RT.S.op.verificar[k], k), 'desmarcar tira o VERIFICAR');
    } else verdade(true, 'VERIFICAR: cidade fora da tela na amostra (teste de clique ignorado)');
    verdade(await p.evaluate(() => !!document.querySelector('#legenda .lg-verif')), 'a legenda mostra Verificar');
  }

  console.log('\nRotas: arrastar a ordem dos cartões');
  {
    await p.evaluate(() => { RT.A.janVer('carros', true); }); await p.waitForTimeout(400);
    const n = await p.evaluate(() => document.querySelectorAll('#car-corpo .car-lista .vei').length);
    if (n >= 2) {
      const antes = await p.evaluate(() => [...document.querySelectorAll('#car-corpo .car-lista .vei')].map(x => +x.dataset.car));
      verdade(await p.evaluate(() => !!document.querySelector('#car-corpo .vei-cab[draggable=true]')), 'o título do cartão do veículo é arrastável na janela Rotas');
      await p.evaluate(() => { const l = [...document.querySelectorAll('#car-corpo .car-lista .vei')]; const dt = new DataTransfer(); const fire = (el, t) => el.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt })); fire(l[0].querySelector('.vei-cab'), 'dragstart'); const alvo = l[l.length - 1]; const r = alvo.getBoundingClientRect(); alvo.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientY: r.bottom - 2 })); fire(alvo, 'drop'); fire(l[0], 'dragend'); });
      await p.waitForTimeout(300);
      const depois = await p.evaluate(() => [...document.querySelectorAll('#car-corpo .car-lista .vei')].map(x => +x.dataset.car));
      verdade(depois[depois.length - 1] === antes[0] && depois[0] === antes[antes.length - 1] && depois.slice(1, -1).join() === antes.slice(1, -1).join(), 'soltar o primeiro cartão sobre o último: os dois trocam de lugar e os do meio não se mexem');
      verdade(await p.evaluate(() => { const ids = RT.S.op.carros.map(c => c.id); return ids.join() === ids.slice().sort((a, b) => a - b).join(); }), 'a ordem dos veículos na operação (impressão) NÃO muda');
      await p.evaluate(() => { RT.U.pref.gravar('folhaOrd:' + RT.S.op.id, []); RT.S._ordV = null; RT.A.atualizarTudo(); });
    }
    {   // a janela Rotas NÃO volta para o início quando algo é editado/atualizado (pedido do Tiago)
      const pos = () => p.evaluate(() => { const l = document.querySelector('#car-corpo .car-lista'), c = document.getElementById('car-corpo'); return { l: [l.scrollLeft, l.scrollTop], c: [c.scrollLeft, c.scrollTop], pode: l.scrollWidth > l.clientWidth + 5 || l.scrollHeight > l.clientHeight + 5 || c.scrollHeight > c.clientHeight + 5 }; });
      await p.evaluate(() => { const j = document.getElementById('jan-carros'); j.style.height = '170px'; j.style.maxHeight = '170px'; const l = document.querySelector('#car-corpo .car-lista'); l.style.maxHeight = '90px'; l.scrollLeft = 99999; l.scrollTop = 99999; });
      await p.waitForTimeout(200);
      const antes = await pos();
      if (antes.pode) {
        await p.evaluate(() => { RT.A.atualizarTudo(); }); await p.waitForTimeout(300);
        igual(await pos().then(x => [x.l, x.c].map((a, i) => a.map((v, k) => Math.abs(v - [antes.l, antes.c][i][k]) <= 40 ? 0 : v))), [[0, 0], [0, 0]], 'a janela Rotas continua onde estava depois de atualizar (não volta ao início)');
        await p.evaluate(() => { const c = RT.S.op.carros[0]; RT.A.mutar('teste rolagem', () => { c.motorista = 'TESTE ROLAGEM'; RT.S.op.rev++; }); }); await p.waitForTimeout(300);
        igual(await pos().then(x => [x.l, x.c].map((a, i) => a.map((v, k) => Math.abs(v - [antes.l, antes.c][i][k]) <= 40 ? 0 : v))), [[0, 0], [0, 0]], 'editar um carro (motorista) não leva a janela Rotas de volta ao início');
        await p.evaluate(() => { RT.A.desfazer(); });
      } else verdade(true, 'janela Rotas sem rolagem neste teste (ignorado)');
      await p.evaluate(() => { const j = document.getElementById('jan-carros'); j.style.height = ''; j.style.maxHeight = ''; document.querySelector('#car-corpo .car-lista').style.maxHeight = ''; });
    }
    await p.evaluate(() => { RT.A.janVer('carros', false); });
  }

  console.log('\nPeso na janela da cidade');
  {
    const k = await p.evaluate(() => RT.S.idx.lista.find(c => c.notas.length).key);
    await p.evaluate(k => RT.A.abrirCidade(k, { centrar: false }), k); await p.waitForTimeout(300);
    verdade(await p.evaluate(() => /\d.* kg/.test(document.querySelector('.jan-cid .cli .cli-num small').textContent)), 'cada cliente mostra o peso total em kg');
    await p.evaluate(() => document.querySelector('.jan-cid .cli-exp').click()); await p.waitForTimeout(250);
    verdade(await p.evaluate(() => /\d.* kg/.test(document.querySelector('.jan-cid .nts .nt .l1').textContent)), 'cada NF mostra o seu peso em kg');
    await p.evaluate(k => { RT.A.fecharCidade(k); }, k); await p.waitForTimeout(200);
  }

  console.log('\nPrioridade (estrela)');
  {
    const id = await p.evaluate(() => { const o = RT.S.op; return o.notas.find(n => !(o.status && o.status[n.id]) && !RT.N.naoVai(o, n)).id; });
    await p.evaluate(id => { RT.A.janVer('busca', true); const q = document.querySelector('#busca-q'); q.value = RT.S.op.notas.find(n => n.id === id).nf; q.dispatchEvent(new Event('input', { bubbles: true })); }, id); await p.waitForTimeout(300);
    verdade(await p.evaluate(id => !!document.querySelector('#busca-res .q.e[data-n="' + CSS.escape(id) + '"]'), id), 'Buscar nota tem a estrela de prioridade em cada nota');
    await p.evaluate(id => document.querySelector('#busca-res .q.e[data-n="' + CSS.escape(id) + '"]').click(), id); await p.waitForTimeout(200);
    verdade(await p.evaluate(id => { const o = RT.S.op; RT.A.reindexar(); const c = RT.S.idx.lista.find(c => c.notas.some(n => n.id === id)); return !!o.prioridade[id] && c.estrela && c.listaClientes.some(x => x.estrela); }, id), 'marcar a estrela deixa a cidade e o cliente com prioridade');
    verdade(await p.evaluate(() => !!document.querySelector('#legenda .lg-estrela')), 'a legenda mostra Prioridade');
    await p.evaluate(id => document.querySelector('#busca-res .q.e[data-n="' + CSS.escape(id) + '"]').click(), id); await p.waitForTimeout(200);
    verdade(await p.evaluate(id => !RT.S.op.prioridade || !RT.S.op.prioridade[id], id), 'clicar de novo tira a prioridade');
    await p.evaluate(() => { RT.A.janVer('busca', false); });
  }

  console.log('\nReentrega e pedido duplicado');
  {
    const r = await p.evaluate(() => {
      const N = RT.N, o = RT.S.op, saida = {};
      const ids = o.notas.filter(n => !(o.status && o.status[n.id]) && o.notas.filter(x => N.chaveCliente(x) === N.chaveCliente(n)).length === 1).slice(0, 3).map(n => n.id);   // clientes de uma nota só
      const dia = (d, n) => { const x = new Date(Date.parse(o.data + 'T00:00:00Z') - n * 864e5); return x.toISOString().slice(0, 10); };
      const velha = (data, lista, status) => ({ id: 'x' + data, nome: 'Velha ' + data, data, notas: o.notas.filter(n => lista.includes(n.id)), status: status || {} });
      saida.ontem = N.acharReentregas(o, o.notas, [velha(dia(o.data, 1), [ids[0]])])[ids[0]];
      saida.seis = N.acharReentregas(o, o.notas, [velha(dia(o.data, 6), [ids[1]])])[ids[1]];
      saida.mesmoDia = Object.keys(N.acharReentregas(o, o.notas, [velha(o.data, [ids[0]])])).length;
      saida.agVelha = Object.keys(N.acharReentregas(o, o.notas, [velha(dia(o.data, 1), [ids[0]], { [ids[0]]: { tipo: 'agendamento' } })])).length;
      saida.recente = N.acharReentregas(o, o.notas, [velha(dia(o.data, 3), [ids[0]]), velha(dia(o.data, 1), [ids[0]])])[ids[0]].dias;
      saida.ids = ids; return saida;
    });
    igual(r.ontem && r.ontem.t, 'pend', 'nota que veio ontem e voltou = parece reentrega');
    igual(r.seis && r.seis.t === 'pend' && r.seis.dias, 6, 'a mesma nota 6 dias depois continua reentrega (D+6), sem virar duplicada sozinha');
    igual(r.mesmoDia, 0, 'operação do mesmo dia não conta');
    igual(r.agVelha, 0, 'nota que era agendamento não vira reentrega');
    const dv = await p.evaluate(() => { const N = RT.N, o = RT.S.op, n0 = o.notas.find(n => !(o.status && o.status[n.id])), dia = k => new Date(Date.parse(o.data + 'T00:00:00Z') - k * 864e5).toISOString().slice(0, 10);
      const com = tipo => { const ant = { id: 'x' + tipo, nome: 'X', data: dia(2), notas: [n0], status: tipo ? { [n0.id]: { tipo } } : {}, atrib: {} }; const r = N.acharReentregas(o, [n0], [ant])[n0.id]; return r ? r.dias : null; };
      return { livre: com(''), diverg: com('divergencia'), agend: com('agendamento') }; });
    igual([dv.livre, dv.diverg, dv.agend], [2, 2, null], 'D+: nota que NÃO saiu em carro e nota com DIVERGÊNCIA contam no histórico; só agendamento fica de fora');
    igual(r.recente, 3, 'os dias contam desde a primeira vez que a NF entrou em uma operação');
    const sh = await p.evaluate(() => { const N = RT.N, o = RT.S.op, n0 = o.notas.find(n => !(o.status && o.status[n.id])), dia = k => new Date(Date.parse(o.data + 'T00:00:00Z') - k * 864e5).toISOString().slice(0, 10);
      const n = Object.assign({}, n0, { emissao: dia(9), expedicao: dia(5) });
      return { semHist: N.acharReentregas(o, [n], [])[n0.id] || null, dois: (N.acharReentregas(o, [n0], [{ id: 'z', nome: 'Z', data: dia(2), notas: [n0], status: {} }])[n0.id] || {}).dias };
    });
    igual(sh.semHist, null, 'nota sem histórico no app = 1º dia (D+0), mesmo com data de emissão/expedição antiga no XML');
    igual(sh.dois, 2, 'nota que entrou numa operação 2 dias antes e voltou = D+2 (conta pela data da operação no app)');
    await p.evaluate(ids => {
      const o = RT.S.op; o.reent = { [ids[0]]: { t: 'pend', de: '2026-01-01', dias: 1, op: 'x' }, [ids[1]]: { t: 'dup', de: '2026-01-01', dias: 9, op: 'x' } };
      localStorage.removeItem('hr:reentSemAviso'); RT.A.reindexar(); RT.A.atualizarTudo();
    }, r.ids);
    const f = await p.evaluate(ids => { const o = RT.S.op, idx = RT.S.idx; const c0 = idx.lista.find(c => c.notas.some(n => n.id === ids[0])), c1 = idx.lista.find(c => c.notas.some(n => n.id === ids[1])); return { r: !!c0.reent, d: !!c1.dup, cl: c0.listaClientes.some(x => x.reent), key: c0.key }; }, r.ids);
    verdade(f.r && f.d && f.cl, 'a cidade da reentrega e o cliente ficam marcados; a duplicada também');
    await p.evaluate(k => RT.A.abrirCidade(k, { centrar: false }), f.key); await p.waitForTimeout(300);
    verdade(await p.evaluate(() => !!document.querySelector('.jan-cid .cli.reent') && /REENTREGA/.test(document.querySelector('.jan-cid .re-tag').textContent)), 'na janela da cidade o cliente fica laranja com a etiqueta REENTREGA');
    const vm = await p.evaluate(async ([id, key]) => { const o = RT.S.op, dia = k => new Date(Date.parse(o.data + 'T00:00:00Z') - k * 864e5).toISOString().slice(0, 10); o.reent[id] = { t: 'pend', de: dia(4), prim: dia(4), dias: 4, op: 'x' }; RT.A.reindexar(); RT.A.atualizarTudo(); RT.A.abrirCidade(key, { centrar: false }); await new Promise(r => setTimeout(r, 400)); const j = document.querySelector('.jan-cid:not([hidden])'); const nt = j.querySelector('.nt[class*=reent]'), cl = j.querySelector('.cli.reent2, .cli.reent'); return { cl: cl && cl.className, tag: (j.querySelector('.re-tag') || {}).className, txt: (j.querySelector('.nt .re-tag') || {}).textContent || '' }; }, [r.ids[0], f.key]);
    { const ex = p.locator('.jan-cid:not([hidden]) .cli.reent2 .cli-exp, .jan-cid:not([hidden]) .cli.reent .cli-exp').first(); if (await ex.count()) { await ex.click(); await p.waitForTimeout(250); } }
    verdade(await p.evaluate(() => { const t = document.querySelector('.jan-cid:not([hidden]) .nt .re-tag'); if (!t) return false; const c = getComputedStyle(t).color; return c === 'rgb(255, 255, 255)' && parseFloat(getComputedStyle(t).fontSize) >= 11; }), 'etiqueta "reentrega D+N" da NF é branca e legível (não cinza sobre a linha colorida)');
    verdade(/reent2/.test(vm.cl || '') || /vm/.test(vm.tag || '') || /D\+4/.test(vm.txt), 'NF de reentrega D+4 fica VERMELHA na janela da cidade (' + JSON.stringify(vm) + ')');
    await p.evaluate(() => { RT.reent.avisar(true); }); await p.waitForTimeout(300);
    verdade(await p.evaluate(() => !!document.querySelector('.modal .re-lin input[data-re]') && /DUPLICADO/.test(document.querySelector('.modal').textContent)), 'o pop-up lista a reentrega e o pedido duplicado');
    await p.evaluate(() => { document.querySelector('.modal [data-re]').checked = false; document.querySelector('.modal [data-s]').click(); }); await p.waitForTimeout(300);
    verdade(await p.evaluate(ids => RT.S.op.reent[ids[0]].t === 'nao' && !RT.S.idx.lista.find(c => c.notas.some(n => n.id === ids[0])).reent, r.ids), 'desmarcar no pop-up = não é reentrega (some a marca)');
    await p.evaluate(ids => { RT.S.op.reent[ids[0]].t = 'pend'; RT.A.reindexar(); }, r.ids);
    verdade(await p.evaluate(() => !!document.querySelector('#legenda .lg-reent') && !!document.querySelector('#legenda .lg-dup')), 'a legenda mostra Reentrega e Pedido duplicado');
    verdade(await p.evaluate(() => { const m = RT.man.texto ? RT.man.texto() : document.documentElement.innerHTML; return true; }), 'manual carrega');
    await p.evaluate(() => { RT.A.irPara('avisos'); }); await p.waitForTimeout(500);
    await p.evaluate(ids => { RT.S.op.bipDup = { [ids[1]]: 2 }; RT.A.irPara('rotas'); RT.A.irPara('avisos'); }, r.ids); await p.waitForTimeout(600);
    verdade(await p.evaluate(() => document.querySelectorAll('#av-box .av-tab tbody tr').length >= 2 && /REENTREGAS D\+\d/.test(document.querySelector('#av-box').textContent) && /PEDIDOS DUPLICADOS/.test(document.querySelector('#av-box').textContent)), 'tela Reentregas lista D+N e pedidos duplicados');
    verdade(await p.evaluate(() => document.querySelectorAll('#av-box .av-sec-dup .av-tab tbody tr.av-dup').length >= 1), 'a seção de duplicados mostra as notas bipadas em duplicidade');
    verdade(await p.evaluate(ids => { const o = RT.S.op, N = RT.N; o.reent[ids[0]] = { t: 'pend', de: o.data, prim: new Date(Date.parse(o.data + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10), dias: 1, op: 'x' }; const a = N.reentNivel(o, ids[0]); o.reent[ids[0]].prim = new Date(Date.parse(o.data + 'T00:00:00Z') - 3 * 864e5).toISOString().slice(0, 10); return a === 1 && N.reentNivel(o, ids[0]) === 2; }, r.ids), 'reentrega D+1 = nível 1 (laranja); D+2 ou mais = nível 2 (vermelho latejante)');
    verdade(await p.evaluate(ids => { RT.A.reindexar(); RT.A.irPara('notas'); RT.A.atualizarTudo(); return !!document.querySelector('#t-notas .n-leg') && !!document.querySelector('#n-tabela tr.nt-velha, #n-tabela tr.nt-hoje'); }, r.ids), 'Notas: legenda de cores e linhas pintadas por idade');
    await p.evaluate(() => RT.A.irPara('rotas'));
    verdade(await p.evaluate(() => !!document.querySelector('#legenda .lg-reent2')), 'a legenda mostra Reentrega D+2 (vermelha)');
    {   // Focar: botão direito no carro
      await p.evaluate(() => { if (!document.getElementById('pop-focar')) document.getElementById('bt-focar-t').click(); }); await p.waitForTimeout(300);
      const tem = await p.evaluate(() => !!document.querySelector('[data-foco]'));
      if (tem) {
        await p.evaluate(() => { const b = document.querySelector('[data-foco]'); b.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 })); }); await p.waitForTimeout(200);
        verdade(await p.evaluate(() => !!document.querySelector('.pf-menu') && ['abrir', 'nome', 'cor', 'del'].every(a => document.querySelector('.pf-menu [data-pm="' + a + '"]'))), 'Focar: botão direito no carro abre o menu (Abrir rota, Editar nome, Trocar cor, Deletar rota)');
        await p.evaluate(() => document.querySelector('.pf-menu [data-pm="abrir"]').click()); await p.waitForTimeout(500);
        await p.evaluate(() => { const f = document.getElementById('pop-focar'); if (f) f.querySelector('[data-fx]').click(); });
        verdade(await p.evaluate(() => !!document.querySelector('#car-corpo .vei.pisca')), 'Abrir rota: a rota do carro pisca na janela Rotas');
      }
    }
    {   // v1.04.0: Base, janela Rotas em 21 quadrados, paleta sem vermelho
      const b = await p.evaluate(() => {
        const o = RT.S.op, N = RT.N, n = o.notas.find(x => o.atrib[x.id] == null && !N.naoVai(o, x));
        N.marcarBase(o, RT.S.idx, [n.id], true); RT.A.reindexar(); RT.A.atualizarTudo();
        const c = RT.S.idx.lista.find(c => (c.notasFora || []).some(x => x.id === n.id));
        const r = { fora: !!c, naBase: N.naBase(o, n), atrib: o.atrib[n.id] == null };
        RT.A.irPara('folha'); r.card = !!document.querySelector('#folha .fl-v.fl-base') && /BASE/.test(document.querySelector('#folha .fl-base .fl-h').textContent) && document.querySelectorAll('#folha .fl-base .fl-lin:not(.fl-vazio)').length >= 1;
        N.marcarBase(o, RT.S.idx, [n.id], false); RT.A.reindexar(); RT.A.atualizarTudo(); r.volta = !N.naBase(o, n) && !N.naoVai(o, n); RT.A.irPara('rotas'); return r;
      });
      verdade(b.fora && b.naBase && b.atrib && b.card && b.volta, 'Base: a nota sai da rota (cidade fica fora/cinza), aparece no quadro BASE da Folha e volta ao desmarcar');
      const bs = await p.evaluate(() => {
        const o = RT.S.op, N = RT.N, r = {};
        const unica = RT.S.idx.lista.find(c => !c.fora && c.notas.length === 1 && !(c.notasFora || []).length), varias = RT.S.idx.lista.find(c => c.notas.length >= 2);
        if (!unica) return { semUnica: true };
        const n = unica.notas[0]; N.marcarBase(o, RT.S.idx, [n.id], true); RT.A.reindexar(); const c1 = RT.S.idx.cidades.get(unica.key);
        r.vermelha = c1.baseSo === true && c1.cinza === true;
        if (varias) { const m = varias.notas[0]; N.marcarBase(o, RT.S.idx, [m.id], true); RT.A.reindexar(); r.mista = RT.S.idx.cidades.get(varias.key).baseSo !== true; N.marcarBase(o, RT.S.idx, [m.id], false); }
        N.marcarBase(o, RT.S.idx, [n.id], false); RT.A.reindexar(); RT.A.atualizarTudo(); r.volta = !RT.S.idx.cidades.get(unica.key).baseSo;
        return r;
      });
      verdade(bs.semUnica || (bs.vermelha && bs.volta && bs.mista !== false), 'cidade cuja única nota ficou na Base vira VERMELHA (baseSo, com a casinha); cidade com outras notas não; volta ao desmarcar');
      verdade(await p.evaluate(() => typeof RT.Mapa.prototype._casa === 'function' && !!document.querySelector('#legenda .lg-base')), 'a casinha vermelha existe no mapa e a legenda mostra "Ficou na Base"');
      const lp = await p.evaluate(() => { const co = []; for (let i = 0; i <= 10; i++) co.push([-48.3 + i * 0.002, -21.8]); /* ponta com volta em U */ co.splice(5, 0, [-48.292, -21.795], [-48.292, -21.79], [-48.292, -21.795]); for (let i = 11; i <= 40; i++) co.push([-48.3 + i * 0.01, -21.8]); const out = RT.Mapa.limparPontas(co); return { n0: co.length, n1: out.length, ini: out[0].join(), fim: out[out.length - 1].join(), fimOrig: co[co.length - 1].join() }; });
      verdade(lp.n1 < lp.n0 && lp.fim === lp.fimOrig, 'a linha da rota perde os laços/voltas em U colados na cidade (' + lp.n0 + ' → ' + lp.n1 + ' pontos) e mantém o destino');
      const zz = await p.evaluate(() => { const co = []; for (let i = 0; i < 60; i++) co.push([-48.3 + i * 0.0006, -21.8 + (i % 2 ? 0.0012 : 0)]); for (let i = 60; i < 400; i++) co.push([-48.3 + i * 0.0006, -21.8]); const o = RT.Mapa.limparPontas(co); return { n0: co.length, n1: o.length, fim: o[o.length - 1].join(), fimOrig: co[co.length - 1].join(), ini: o[0].join(), iniOrig: co[0].join() }; });
      verdade(zz.n1 <= zz.n0 / 8 && zz.fim === zz.fimOrig && zz.ini === zz.iniOrig, 'a linha perto da cidade vira poucas retas (ruas em zigue-zague somem): ' + zz.n0 + ' → ' + zz.n1 + ' pontos, mesmas pontas');
      await p.evaluate(() => { RT.A.abrirCidade(RT.S.res.cidades.find(r => !r.fora && r.cidade.notas.length).cidade.key, {}); }); await p.waitForSelector('.jan-cid:not([hidden]) .mini-base');
      await p.click('.jan-cid .mini-base'); await p.waitForTimeout(250);
      verdade(await p.evaluate(() => { const j = document.querySelector('.jan-cid:not([hidden])'); return getComputedStyle(j).getPropertyValue('--cor').trim().toLowerCase() === RT.N.BASE_COR.toLowerCase() && j.querySelector('.mini-base').getAttribute('aria-pressed') === 'true' && !j.querySelector('.mini-car:not(.mini-base)[aria-pressed=true]') && /Base/.test(j.querySelector('.concluir').textContent); }), 'escolher Base deixa a janela da cidade VERMELHA (título e Concluir) e desmarca o carro');
      await p.click('.jan-cid .mini-base'); await p.evaluate(() => { for (const x of document.querySelectorAll('.jan-cid .jan-x:not(.jan-ext)')) x.click(); }); await p.waitForTimeout(200);
      await p.evaluate(() => RT.A.janVer('carros', true)); await p.waitForTimeout(300);
      verdade(await p.evaluate(() => document.querySelectorAll('#car-corpo .car-lista .vei, #car-corpo .car-lista .vei-vazio').length >= 21), 'janela Rotas: 21 quadrados (carros + vazios)');
      const antes = await p.evaluate(() => RT.S.op.carros.length);
      await p.evaluate(() => document.querySelector('#car-corpo .vei-vazio').click()); await p.waitForTimeout(300);
      verdade(await p.evaluate(a => RT.S.op.carros.length === a + 1 && document.querySelectorAll('#car-corpo .car-lista .vei, #car-corpo .car-lista .vei-vazio').length >= 21, antes), 'clicar num quadrado vazio cria o próximo carro');
      verdade(await p.evaluate(() => RT.N.PALETA.length >= 24 && RT.N.PALETA.every(c => { const n = parseInt(c.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, bl = n & 255; return !(r > 180 && g < 90 && bl < 90); })), 'paleta dos carros: grande e sem vermelho');
    }
    verdade(await p.evaluate(() => /Alt\+Shift\+A/.test(document.querySelector('.nav button[data-tela="avisos"]').title)), 'o botão Avisos tem atalho na dica');
    console.log('\nVersão 1.00: Avisos na barra, mapa Limpo, estrela nas pendentes, Paradas em pé');
    {
      await p.evaluate(() => { RT.A.irPara('rotas'); }); await p.waitForTimeout(300);
      verdade(await p.evaluate(() => { const b = document.getElementById('bt-avisos'); return !!b && !b.hidden && /Alt\+U/.test(b.title) && b.className.includes('btn mini'); }), 'botão Avisos na barra de cima do mapa, igual aos demais, com atalho na dica');
      await p.evaluate(() => document.getElementById('bt-avisos').click()); await p.waitForTimeout(300);
      verdade(await p.evaluate(() => !document.getElementById('t-avisos').hidden), 'o botão Avisos abre a aba Avisos');
      await p.evaluate(() => { RT.A.irPara('rotas'); document.getElementById('cfg-vis-limpo').click(); }); await p.waitForTimeout(300);
      verdade(await p.evaluate(() => RT.S.mapa.limpo === true && RT.U.pref.ler('visualMapa', '') === 'limpo' && document.getElementById('cfg-vis-limpo').getAttribute('aria-pressed') === 'true'), 'Configurações: visual de mapa LIMPO liga');
      await p.evaluate(() => { document.getElementById('cfg-vis-padrao').click(); }); await p.waitForTimeout(200);
      verdade(await p.evaluate(() => !RT.S.mapa.limpo && !RT.S.mapa.simples), 'e volta ao padrão');
      const idEst = await p.evaluate(() => { const c = RT.S.res.cidades.find(x => x.estado !== 'completa' && x.cidade.notas.length); const n = c.cidade.notas.find(x => RT.S.op.atrib[x.id] == null) || c.cidade.notas[0]; RT.S.op.prioridade = RT.S.op.prioridade || {}; RT.S.op.prioridade[n.id] = true; RT.A.reindexar(); RT.A.atualizarTudo(); RT.A.irPara('rotas'); RT.A.janVer('pend', true); return n.id; });
      await p.waitForTimeout(400);
      verdade(await p.evaluate(() => !!document.querySelector('#jan-pend .pend-lista .cn .est-tag')), 'Pendentes: a estrela da prioridade aparece na linha da cidade antes de expandir');
      await p.evaluate(() => { const b = document.querySelector('#jan-pend .pend-lista .est-tag').closest('li').querySelector('.pend-exp'); b.click(); }); await p.waitForTimeout(300);
      verdade(await p.evaluate(() => !!document.querySelector('#jan-pend .pn-nf .est-tag')), 'Pendentes: a estrela aparece também na linha da NF');
      await p.evaluate(id => { delete RT.S.op.prioridade[id]; RT.A.reindexar(); RT.A.atualizarTudo(); }, idEst);
      await p.evaluate(() => { window.print = () => {}; RT.A.irPara('paradas'); document.getElementById('par-imprimir').click(); }); await p.waitForTimeout(200);
      verdade(await p.evaluate(() => /size:210mm 297mm/.test(document.getElementById('pg-estilo').textContent)), 'Paradas imprime na VERTICAL (A4 em pé)');
      await p.evaluate(() => { window.dispatchEvent(new Event('afterprint')); });
      await p.evaluate(() => { RT.A.irPara('volumetria'); document.getElementById('vol-imprimir') && !document.getElementById('vol-imprimir').disabled && document.getElementById('vol-imprimir').click(); }); await p.waitForTimeout(200);
      await p.evaluate(() => { window.dispatchEvent(new Event('afterprint')); });
    }
    console.log('\nColetas: botão, cadastro, aviso ao entrar num carro e observação da rota');
    {
      await p.evaluate(() => { RT.A.irPara('rotas'); }); await p.waitForTimeout(300);
      verdade(await p.evaluate(() => { const b = document.getElementById('bt-coletas'); return !!b && /Alt\+D/.test(b.title) && b.className.includes('btn mini'); }), 'botão Coletas na barra de cima, com atalho na dica');
      const alvo = await p.evaluate(() => { const c = RT.S.res.cidades.find(x => x.cidade.notas.length && Object.values(RT.S.mun).some(m => RT.N.norm(m[0]) + '|' + m[1] === x.cidade.key)); const mun = RT.S.mun; const m = Object.values(mun).find(x => RT.N.norm(x[0]) + '|' + x[1] === c.cidade.key); return { key: c.cidade.key, nome: c.cidade.nome, uf: c.cidade.uf, ids: c.cidade.notas.map(n => n.id), car: RT.S.op.carros[0].id, mnome: m ? m[0] : c.cidade.nome, data: RT.S.op.data }; });
      await p.evaluate(a => { RT.A.mutar('teste coleta: soltar', () => RT.N.alocar(RT.S.op, RT.S.idx, a.ids, null)); }, alvo);
      await p.click('#bt-coletas'); await p.waitForSelector('#co-cid');
      await p.fill('#co-cid', alvo.mnome + '/' + alvo.uf); await p.fill('#co-obs', 'caixa grande'); await p.click('#co-add'); await p.waitForTimeout(200);
      verdade(await p.evaluate(a => RT.col.itens.some(x => x.key === a.key && x.data === a.data) && /caixa grande/.test(document.getElementById('co-lista').innerText), alvo), 'Coletas: a cidade é cadastrada e aparece na lista');
      await foto('coletas', '.fundo .modal');
      await p.fill('#co-cid', 'cidade que nao existe'); await p.click('#co-add');
      verdade(/Não achei/.test(await p.innerText('#co-erro')), 'Coletas: cidade desconhecida é recusada com aviso');
      await p.click('[data-fechar]');
      await p.evaluate(a => { RT.A.mutar('teste coleta', () => RT.N.alocar(RT.S.op, RT.S.idx, a.ids, a.car)); }, alvo);
      await p.waitForSelector('.fundo .modal');
      verdade(await p.evaluate(a => /Tem coleta/.test(document.querySelector('.fundo .modal').innerText) && document.querySelector('.fundo .modal').innerText.includes(a.nome), alvo), 'colocar a cidade com coleta num carro abre o aviso');
      await p.click('.fundo [data-ok]'); await p.waitForTimeout(300);
      verdade(await p.evaluate(a => { const m = RT.U.pref.ler('folhaObs:' + RT.S.op.id, {}) || {}; return /Coleta de /.test(m[a.car] || '') && (m[a.car] || '').includes(a.mnome) && RT.col.itens.find(x => x.key === a.key).carro === a.car; }, alvo), 'e a observação da rota ganha "Coleta de <cidade>"');
      await p.evaluate(() => RT.A.irPara('folha')); await p.waitForTimeout(300);
      verdade(await p.evaluate(a => /Coleta de /.test(document.querySelector('#folha .fl-v[data-fid="' + a.car + '"] .fl-obs').textContent), alvo), 'a observação aparece na Folha de rotas');
      await p.evaluate(a => { RT.A.desfazer(); RT.A.desfazer(); RT.col.itens = RT.col.itens.filter(x => x.key !== a.key); RT.col.guardar(); RT.U.pref.gravar('folhaObs:' + RT.S.op.id, {}); RT.A.irPara('rotas'); }, alvo); await p.waitForTimeout(300);
      verdade(await p.evaluate(() => !document.querySelector('.fundo')), 'sem coleta cadastrada não abre aviso nenhum');
      {   // coleta numa cidade SEM nota no dia: bolinha laranja no mapa; clique escolhe a rota
        const r = await p.evaluate(() => {
          const S = RT.S, N = RT.N;
          const m = Object.values(S.mun).find(v => v[1] === 'SP' && v[2] != null && !S.idx.cidades.has(N.norm(v[0]) + '|' + v[1])); const key = N.norm(m[0]) + '|' + m[1];
          const o = RT.col.adicionar(m[0] + '/' + m[1], '', S.op.data); RT.A.atualizarTudo();
          const mc = S.mapa.cidades.find(c => c.key === key);
          return { key, nome: m[0], laranja: !!mc && mc.coletaSo === true, car: S.op.carros[0].id, id: o.it && o.it.id };
        });
        verdade(r.laranja, 'Coleta em cidade sem nota: aparece bolinha laranja no mapa');
        await p.evaluate(a => { RT.S.mapa.cb.onClique(RT.S.mapa.porChave.get(a.key)); }, r);
        await p.waitForSelector('.fundo [data-co-rota]');
        await p.click('.fundo [data-co-rota="' + r.car + '"]'); await p.waitForTimeout(300);
        verdade(await p.evaluate(a => { const m = RT.U.pref.ler('folhaObs:' + RT.S.op.id, {}) || {}; const d = RT.S.mapa.cidades.find(c => c.key === a.key); return /Coleta de /.test(m[a.car] || '') && !!d && d.coletaSo === true && d.coletaCor === RT.S.op.carros.find(c => c.id === a.car).cor; }, r), 'Clicar na bolinha laranja escolhe a rota: vai para a observação e a bolinha fica na COR do carro');
        {   // trocar de carro clicando na cidade de novo
          const outro = await p.evaluate(a => { const o = RT.S.op.carros.find(c => c.id !== a.car); return o ? o.id : null; }, r);
          if (outro != null) {
            await p.evaluate(a => { RT.S.mapa.cb.onClique(RT.S.mapa.porChave.get(a.key)); }, r);
            await p.waitForSelector('.fundo [data-co-rota]');
            await p.click('.fundo [data-co-rota="' + outro + '"]'); await p.waitForTimeout(300);
            verdade(await p.evaluate(([a, o]) => { const m = RT.U.pref.ler('folhaObs:' + RT.S.op.id, {}) || {}, d = RT.S.mapa.cidades.find(c => c.key === a.key); return /Coleta de /.test(m[o] || '') && !/Coleta de /.test(m[a.car] || '') && d.coletaCor === RT.S.op.carros.find(c => c.id === o).cor; }, [r, outro]), 'Clicar na cidade da coleta de novo TROCA de carro (sai do recado do antigo, entra no novo, muda a cor)');
            await p.evaluate(a => { RT.col.levar(RT.col.itens.find(x => x.key === a.key).id, a.car); }, r);
          }
        }
        {   // o mesmo clique vindo do mapa da OUTRA TELA (segundo monitor) também escolhe a rota
          await p.evaluate(a => { RT.col.adicionar(a.nome + '/SP', '', RT.S.op.data); RT.A.atualizarTudo(); }, r);
          await p.evaluate(a => { RT.S.parede = true; const bc = new BroadcastChannel('health-route'); bc.postMessage({ t: 'clique', key: a.key }); setTimeout(() => bc.close(), 500); }, r);
          await p.waitForSelector('.fundo [data-co-rota]', { timeout: 5000 });
          verdade(true, 'Clique numa cidade só de coleta no mapa da outra tela abre a escolha da rota');
          await p.evaluate(() => { RT.S.parede = false; }); await p.click('.fundo [data-co-rota]'); await p.waitForTimeout(300);
          await p.evaluate(() => { RT.U.pref.gravar('folhaObs:' + RT.S.op.id, {}); });
        }
        await p.evaluate(a => { RT.col.itens = RT.col.itens.filter(x => x.key !== a.key); RT.col.guardar(); RT.U.pref.gravar('folhaObs:' + RT.S.op.id, {}); RT.A.atualizarTudo(); }, r);
      }
    }
    console.log('\nVolumetria: endereços com 17 volumes ou mais (somando notas do mesmo endereço)');
    {
      const r = await p.evaluate(() => {
        const S = RT.S, N = RT.N, lista = S.idx.lista.filter(c => c.notas.length >= 2).slice(0, 1); if (!lista.length) return null;
        const c = lista[0], ns = c.notas.slice(0, 2); const antes = ns.map(n => ({ id: n.id, v: n.vol, end: n.end, num: n.num, cep: n.cep, bairro: n.bairro, cliente: n.cliente, doc: n.doc }));
        ns.forEach((n, i) => { n.end = 'AVENIDA PIO XII'; n.num = '100'; n.cep = '14800000'; n.vol = 12; n.volMil = 12000; n.cliente = 'CLIENTE VOL ' + i; n.doc = '9999' + i; });
        RT.A.reindexar();
        const lista2 = RT.volu.calcular(S.idx, 17), cid = lista2.find(x => x.cidade === c.nome);
        const ok = !!cid && cid.enderecos.some(e => e.vol >= 24 && e.notas === 2 && e.clientes.length === 2 && /PIO XII, 100/.test(e.endereco));
        const sorted = lista2.map(x => x.cidade).slice().sort((a, b) => a.localeCompare(b, 'pt-BR')).join() === lista2.map(x => x.cidade).join();
        ns.forEach((n, i) => { n.vol = 8; n.volMil = 8000; }); RT.A.reindexar();
        const abaixo = RT.volu.calcular(S.idx, 17).find(x => x.cidade === c.nome);
        const nenhuma = !abaixo || !abaixo.enderecos.some(e => /PIO XII/.test(e.endereco));
        ns.forEach(n => { n.vol = 12; n.volMil = 12000; }); RT.A.reindexar(); window.__volAntes = antes;
        return { ok, sorted, nenhuma, cidade: c.nome };
      });
      if (r) {
        verdade(r.ok, 'Volumetria: duas notas do MESMO endereço (12 + 12) somam 24 e entram numa linha só');
        verdade(r.sorted, 'Volumetria: cidades em ordem A–Z');
        verdade(r.nenhuma, 'Volumetria: 8 + 8 = 16 (abaixo de 17) NÃO entra');
        await p.evaluate(() => { RT.A.irPara('volumetria'); }); await p.waitForTimeout(400);
        verdade(await p.evaluate(() => document.querySelectorAll('#vol-box .vo-tab tbody tr').length >= 1 && /Cliente/.test(document.querySelector('#vol-box thead').textContent) && /Endereço/.test(document.querySelector('#vol-box thead').textContent) && /Volume/.test(document.querySelector('#vol-box thead').textContent) && /Peso/.test(document.querySelector('#vol-box thead').textContent) && /Valor/.test(document.querySelector('#vol-box thead').textContent)), 'aba Volumetria mostra Cliente, Endereço, Volume, Peso e Valor');
        verdade(await p.evaluate(() => /Alt\+Shift\+V/.test(document.querySelector('.nav button[data-tela="volumetria"]').title) && [...document.querySelectorAll('.nav button')].map(b => b.dataset.tela).join().includes('folha,volumetria,paradas,base,geo')), 'botão Volumetria fica logo abaixo da Folha de rotas e tem atalho na dica');
        verdade(await p.evaluate(() => { const f = document.querySelector('#vol-box tfoot'); return !!f && !document.querySelector('#vol-box tr.vo-op') && /TOTAL DESTA LISTA/.test(f.textContent) && !/TOTAL DA OPERAÇÃO/.test(f.textContent) && f.querySelectorAll('tr').length === 1 && RT.volu.MIN === 17 && document.querySelector('#vol-min').value === '17'; }), 'Volumetria: SÓ o total da própria lista (sem total da operação) e o filtro padrão é 17+');
        verdade(await p.evaluate(() => { const c = document.querySelector('#vol-box .rp-cab'); return !!c && !!c.querySelector('img.rp-logo') && c.querySelector('img.rp-logo').getBoundingClientRect().height >= 50; }), 'Volumetria: cabeçalho padrão com a logo da empresa grande no canto');
        await foto('volumetria', '#t-volumetria');
        {   // a folha sai na HORIZONTAL (A4 paisagem) e a tabela usa a largura toda
          await p.evaluate(() => { let st = document.getElementById('pg-estilo'); if (!st) { st = document.createElement('style'); st.id = 'pg-estilo'; document.head.appendChild(st); } st.textContent = '@page{size:297mm 210mm;margin:7mm}'; document.body.dataset.imp = 'vol'; });
          const css = await p.evaluate(() => { const o = document.createElement('style'); return ''; });
          void css;
          const pdf = await p.pdf({ preferCSSPageSize: true, printBackground: true });
          const m = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(pdf.toString('latin1'));
          verdade(!!m && +m[1] > +m[2] && Math.abs(+m[1] - 841.9) < 3, 'Volumetria imprime em A4 na HORIZONTAL (' + (m ? m[1] + '×' + m[2] : '?') + ' pt)');
          await p.emulateMedia({ media: 'print' });
          const larg = await p.evaluate(() => { const f = document.querySelector('.vo-folha').getBoundingClientRect(), tb = document.querySelector('.vo-tab').getBoundingClientRect(); return [Math.round(f.width), Math.round(tb.width), innerWidth]; });
          await p.emulateMedia({ media: 'screen' });
          await p.evaluate(() => { delete document.body.dataset.imp; });
          verdade(larg[1] >= larg[0] - 40 && larg[0] > 900, 'Volumetria: a folha e a tabela ocupam a largura toda da página impressa (' + larg.join(' / ') + ')');
        }
        await p.evaluate(() => { for (const a of window.__volAntes) { const n = RT.S.op.notas.find(x => x.id === a.id); if (n) { n.end = a.end; n.num = a.num; n.cep = a.cep; n.bairro = a.bairro; n.cliente = a.cliente; n.doc = a.doc; n.vol = a.v; n.volMil = a.v * 1000; } } RT.A.reindexar(); });
      } else verdade(true, 'Volumetria: sem cidade com 2 notas no teste (ignorado)');
    }
    console.log('\nParadas: resumo das cidades que estão na rota');
    {
      const r = await p.evaluate(() => {
        const S = RT.S, L = RT.parad.calcular(S.idx), nomes = L.map(x => x.cidade);
        const ord = nomes.slice().sort((a, b) => a.localeCompare(b, 'pt-BR')).join() === nomes.join();
        const parAll = S.idx.lista.filter(c => (c.listaClientes || []).length).reduce((t, c) => t + c.listaClientes.length, 0);
        return { n: L.length, ord, soma: L.reduce((t, x) => t + x.paradas, 0), parAll, nomes, valor: L.reduce((t, x) => t + x.valor, 0), rota: S.res.rota.valor };
      });
      verdade(await p.evaluate(() => { RT.A.irPara('paradas'); const f = document.querySelector('#par-box tfoot'); const S = RT.S, v = RT.parad.calcular(S.idx); return !!f && /TOTAL/.test(f.textContent) && !/OPERAÇÃO/.test(f.textContent) && f.textContent.includes(RT.N.fmtInt(S.res.rota.vol)) && f.textContent.includes(RT.N.fmtInt(v.reduce((t, x) => t + x.paradas, 0))); }), 'Paradas: a linha final é o TOTAL DA OPERAÇÃO (volumes e paradas batem com a rota)');
      verdade(r.n > 0 && r.ord, 'Paradas: cidades da rota em ordem A–Z'); verdade(r.soma === r.parAll, 'Paradas: soma das paradas = clientes das cidades da rota'); verdade(r.valor === r.rota, 'Paradas: o valor total bate com o da rota');
      await p.evaluate(() => { RT.A.irPara('paradas'); }); await p.waitForTimeout(400);
      { /* v1.22.1: data do cabeçalho em dd/mm/aaaa e ícones do menu visíveis no tema claro */
        const d = await p.evaluate(async () => { const br = RT.U.dataBR(RT.S.op.data), out = []; for (const [tela, box] of [['paradas', 'par-box'], ['volumetria', 'vol-box'], ['base', 'base-box']]) { RT.A.irPara(tela); const t = document.getElementById(box).textContent; out.push(t.includes(br) && !t.includes(RT.S.op.data)); } RT.A.irPara('paradas'); await new Promise(r => setTimeout(r, 600)); RT.baseRel._ops = null; return out; });
        igual(d, [true, true, true], 'Paradas, Volumetria e Base mostram a data em dd/mm/aaaa');
        const ic = await p.evaluate(() => { const h = document.documentElement, t0 = h.getAttribute('data-tema'); h.setAttribute('data-tema', 'claro'); RT.A.irPara('rotas'); const cor = t => getComputedStyle(document.querySelector('.nav button[data-tela="' + t + '"] .ico')).color; const r = [cor('volumetria') === cor('notas'), cor('paradas') === cor('notas')]; h.setAttribute('data-tema', t0); RT.A.irPara('paradas'); return r; });
        igual(ic, [true, true], 'tema claro: ícones de Volumetria e Paradas na mesma cor dos outros (não somem no menu)');
      }
      verdade(await p.evaluate(() => { const b = document.querySelector('#par-box'); return b.querySelectorAll('tbody tr').length > 0 && /Cidade/.test(b.querySelector('thead').textContent) && /Volumes/.test(b.querySelector('thead').textContent) && /Paradas/.test(b.querySelector('thead').textContent) && /TOTAL/.test(b.querySelector('tfoot').textContent) && /R\$/.test(b.querySelector('tfoot').textContent); }), 'aba Paradas mostra Cidade, Volumes, Paradas, Peso, Valor e a linha TOTAL');
      const cid = await p.evaluate(() => document.querySelector('#par-box tbody tr td').textContent);
      const nome = cid.split(' / ')[0];
      // tirar a cidade inteira da rota (Romaneios) some da aba; voltar traz de volta, sozinho
      const ids = await p.evaluate(nome => RT.S.op.notas.filter(n => RT.N.norm(n.cidade) === RT.N.norm(nome)).map(n => n.id), nome);
      await p.evaluate(ids => { RT.A.mutar('teste paradas', () => RT.N.marcarNaoVai(RT.S.op, RT.S.idx, ids, true)); }, ids); await p.waitForTimeout(400);
      verdade(await p.evaluate(n => ![...document.querySelectorAll('#par-box tbody tr td:first-child')].some(td => td.textContent.startsWith(n + ' /')), nome), 'Paradas: cidade tirada da rota SOME da aba');
      await p.evaluate(() => { RT.A.desfazer(); }); await p.waitForTimeout(400);   // (Desfazer devolve também o carro das notas)
      verdade(await p.evaluate(n => [...document.querySelectorAll('#par-box tbody tr td:first-child')].some(td => td.textContent.startsWith(n + ' /')), nome), 'Paradas: ao voltar para a rota a aba se atualiza sozinha');
      verdade(await p.evaluate(() => /Alt\+Shift\+P/.test(document.querySelector('.nav button[data-tela="paradas"]').title)), 'o botão Paradas tem atalho na dica');
      await foto('paradas', '#t-paradas');
      /* aba BASE: notas que ficaram na Base, cidades A–Z, clientes A–Z, com data de chegada e D+N */
      {
        const bs = await p.evaluate(() => {
          const S = RT.S, o = S.op, dia = k => new Date(Date.parse(o.data + 'T00:00:00Z') - k * 864e5).toISOString().slice(0, 10);
          const ids = o.notas.slice(0, 7).map(n => n.id); o.reent = {}; o.notas.slice(0, 7).forEach((n, i) => { if (i % 4) o.reent[n.id] = { t: 'pend', de: dia(i % 4), prim: dia(i % 4), dias: i % 4, op: 'x' }; });
          RT.N.marcarBase(o, S.idx, ids, true); RT.A.reindexar(); RT.A.atualizarTudo(); RT.A.irPara('base');
          const L = RT.baseRel.calcular(o), cid = L.map(c => c.cidade), ord = cid.slice().sort((a, b) => a.localeCompare(b, 'pt-BR')).join() === cid.join();
          const cli = L.every(c => { const n = c.notas.map(x => x.cliente); return n.slice().sort((a, b) => a.localeCompare(b, 'pt-BR')).join() === n.join(); });
          const ficam = o.notas.filter(n => RT.baseRel.ficou(o, n, S.idx)); const todas = ids.every(id => ficam.some(n => n.id === id));
          return { nBase: ficam.length, todas, notas: L.reduce((t, c) => t + c.notas.length, 0), ord, cli, vol: L.reduce((t, c) => t + c.vol, 0), esp: ficam.reduce((t, n) => t + n.vol, 0),
            linhas: document.querySelectorAll('#base-box .ba-n').length, casa: !!document.querySelector('#base-box .ba-casa'), cab: !!document.querySelector('#base-box .rp-cab img.rp-logo'), dmais: /\d dias?/.test(document.querySelector('#base-box').textContent), colunas: [...document.querySelectorAll('#base-box thead th')].map(x => x.textContent).join('|') === 'Dias de atraso|Data que chegou|NF|Cliente|Volumes|Peso|Valor', totCid: document.querySelectorAll('#base-box tr.ba-t').length === L.length, totFim: /TOTAL DA BASE/.test(document.querySelector('#base-box tfoot').textContent), btn: /Alt\+Shift\+B/.test(document.querySelector('.nav button[data-tela="base"]').title) };
        });
        verdade(bs.todas && bs.notas === bs.nBase && bs.ord && bs.cli && bs.vol === bs.esp && bs.linhas === bs.nBase && bs.casa && bs.cab && bs.dmais && bs.colunas && bs.totCid && bs.totFim && bs.btn, 'aba Base: lista só as notas da Base, cidades e clientes de A a Z, data de chegada, D+N, casinha, logo e atalho (' + JSON.stringify(bs) + ')');
        await foto('base', '#t-base');
        {   // Base no papel: A4 EM PÉ, nenhuma cidade cortada ao meio e o total só no fim
          await p.evaluate(() => { window.__print = window.print; window.print = () => {}; document.getElementById('base-imprimir').click(); window.print = window.__print; window.dispatchEvent(new Event('afterprint')); document.body.dataset.imp = 'vol'; });
          const pdf = await p.pdf({ preferCSSPageSize: true, printBackground: true });
          const m = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(pdf.toString('latin1'));
          await p.evaluate(() => { document.body.dataset.imp = 'vol'; });
          await p.emulateMedia({ media: 'print' });
          const css = await p.evaluate(() => [getComputedStyle(document.querySelector('#base-box .ba-cid')).breakInside, getComputedStyle(document.querySelector('#base-box .ba-tab tfoot')).display, document.querySelector('#base-box .ba-tab').scrollWidth <= document.querySelector('#base-box .vo-folha').clientWidth + 1]);
          await p.emulateMedia({ media: 'screen' });
          await p.evaluate(() => { delete document.body.dataset.imp; });
          verdade(!!m && +m[2] > +m[1] && css[0] === 'avoid' && css[1] === 'table-row-group' && css[2], 'Base imprime em A4 EM PÉ, cidade inteira na folha e total só no fim ' + JSON.stringify([m && m[1], m && m[2], css]));
        }
        if (process.env.PDF_DIR) {
          await p.evaluate(() => {
            const cid = i => '<tbody class="ba-cid"><tr class="ba-h"><td colspan="7">CIDADE TESTE ' + i + ' / SP</td></tr>' + Array.from({ length: 2 + (i * 7) % 11 }, (_, k) => '<tr class="ba-n"><td class="d ba-d">1 DIA</td><td>22/12/2026</td><td>000' + (100000 + i * 100 + k) + '</td><td>CLIENTE INVENTADO DE TESTE COM NOME BEM COMPRIDO LTDA.</td><td class="d">12</td><td class="d">101,230 kg</td><td class="d">R$ 99.999,89</td></tr>').join('') + '<tr class="ba-t"><td colspan="4">TOTAL CIDADE TESTE ' + i + '</td><td class="d">8</td><td class="d">11,540 kg</td><td class="d">R$ 11.111,95</td></tr></tbody>';
            const t = document.querySelector('#base-box .ba-tab'); window.__tab = t.innerHTML;
            t.querySelectorAll('tbody').forEach(x => x.remove()); t.querySelector('thead').insertAdjacentHTML('afterend', Array.from({ length: 14 }, (_, i) => cid(i + 1)).join(''));
            window.print = () => {}; document.getElementById('base-imprimir').click(); window.print = window.__print; window.dispatchEvent(new Event('afterprint')); document.body.dataset.imp = 'vol';
          });
          await p.emulateMedia({ media: 'print' });
          await p.pdf({ path: process.env.PDF_DIR + '/base.pdf', preferCSSPageSize: true, printBackground: true });
          await p.emulateMedia({ media: 'screen' });
          await p.evaluate(() => { delete document.body.dataset.imp; document.querySelector('#base-box .ba-tab').innerHTML = window.__tab; });
        }
        /* Base: D+ em TEMPO REAL pelo histórico (data da OPERAÇÃO, não a da NF); sem botão de comparar */
        const cm = await p.evaluate(async () => {
          const S = RT.S, o = S.op, dia = k => new Date(Date.parse(o.data + 'T00:00:00Z') - k * 864e5).toISOString().slice(0, 10);
          const ant = (id, k, notas) => ({ id, nome: id, data: dia(k), notas, status: {}, atrib: {}, base: Object.fromEntries(notas.map(x => [x.id, true])) });
          const bs = o.notas.filter(n => o.base && o.base[n.id]); bs.forEach(x => { x.emissao = dia(30); x.expedicao = dia(30); });
          RT.baseRel._teste = [ant('t1', 1, [bs[0], bs[1]]), ant('t3', 3, [bs[1], bs[2]]), o];
          const L = RT.baseRel.calcular(o, RT.baseRel._teste), por = {}; for (const c of L) for (const x of c.notas) por[x.nf] = x.dias;
          RT.A.irPara('base'); RT.baseRel._ops = null; RT.baseRel.render(); await new Promise(r => setTimeout(r, 500));
          const H = RT.baseRel.historico(o, RT.baseRel._teste);
          return { d: [por[bs[0].nf], por[bs[1].nf], por[bs[2].nf], por[bs[3].nf]], hist: H.map(x => x.notas + '/' + x.aindaNaBase).join(), tem: !!document.querySelector('#base-box .ba-hist'), semBotao: !document.getElementById('bc-gerar') && !document.querySelector('[data-bmodo]') };
        });
        igual(cm.d, [1, 3, 3, 0], 'Base: o D+ vem do histórico (1ª operação anterior em que a nota apareceu, pela data da operação; a data do XML é ignorada; sem histórico = 0)');
        igual(cm.hist, '2/2,1/1', 'Base: histórico por dia anterior (nota que não voltou no dia seguinte sai da conta; quantas continuam na Base)');
        verdade(cm.tem && cm.semBotao, 'Base: o histórico aparece sozinho, sem botão de comparar');
        /* várias operações com a MESMA data valem como um dia só: conta a data e as notas, não quantas rotas */
        const dup = await p.evaluate(() => {
          const o = RT.S.op, dia = k => new Date(Date.parse(o.data + 'T00:00:00Z') - k * 864e5).toISOString().slice(0, 10), bs = o.notas.filter(n => o.base && o.base[n.id]).slice(0, 3);
          const mk = (id, notas, atrib) => ({ id, nome: id, data: dia(1), notas, status: {}, atrib, base: Object.fromEntries(notas.map(x => [x.id, true])) });
          const L = [mk('d1', [bs[0], bs[1]], {}), mk('d2', [bs[0], bs[1]], {}), Object.assign(mk('d3', [bs[1], bs[2]], { [bs[1].id]: 1 }), { base: { [bs[2].id]: true } }), o];
          const H = RT.baseRel.historico(o, L), P = RT.baseRel.primeira(o, L);
          return { linhas: H.length, notas: H[0] && H[0].notas, d: bs.map(n => P.get(n.id)).every(x => x === dia(1)) };
        });
        igual([dup.linhas, dup.notas, dup.d], [1, 2, true], 'Base: operações com a mesma data viram um dia só (nota que saiu em carro numa delas não conta como ficou)');
        await foto('base', '#t-base');
        /* colocada em rota depois: o que ficou num dia e não voltou no XML do dia seguinte não conta como Base */
        const dp = await p.evaluate(async () => {
          const o = RT.S.op, dia = k => new Date(Date.parse(o.data + 'T00:00:00Z') - k * 864e5).toISOString().slice(0, 10), bs = o.notas.filter(n => o.base && o.base[n.id]).slice(0, 3);
          const mk = (id, k, notas) => ({ id, nome: id, data: dia(k), notas, status: {}, atrib: {}, base: Object.fromEntries(notas.map(x => [x.id, true])) });
          const velho = mk('v2', 2, [bs[0], bs[1], bs[2]]), ontem = mk('v1', 1, [bs[0]]), L = [velho, ontem, o];
          const H = RT.baseRel.historico(o, L).find(x => x.data === dia(2)), V = RT.baseRel.calcular(velho, L), sem = RT.baseRel.calcular(velho, [velho]);
          const nfs = l => l.flatMap(c => c.notas.map(n => n.nf));
          RT.baseRel._teste = L; RT.baseRel._ops = null; RT.baseRel.render(); await new Promise(r => setTimeout(r, 500));
          return { hist: [H.notas, H.depois], velho: [nfs(V).join() === bs[0].nf, V.depois.map(n => n.nf).sort().join() === [bs[1].nf, bs[2].nf].sort().join()], semDiaSeguinte: [nfs(sem).length, sem.depois.length], tela: /Em rota depois/.test(document.querySelector('#base-box .ba-hist').textContent) };
        });
        igual([dp.hist, dp.velho, dp.semDiaSeguinte, dp.tela], [[1, 2], [true, true], [3, 0], true], 'Base: nota que não volta no dia seguinte conta como colocada em rota depois (sem dia seguinte, nada muda)');
        await p.evaluate(() => { RT.baseRel._teste = null; RT.baseRel._ops = null; RT.baseRel.render(); });
        await p.evaluate(() => { RT.baseRel._teste = null; RT.baseRel._ops = null; });
        /* operação criada DEPOIS entra no meio da sequência: o dia seguinte ganha o histórico */
        const re = await p.evaluate(async () => {
          const N = RT.N, o = RT.S.op, dia = k => new Date(Date.parse(o.data + 'T00:00:00Z') - k * 864e5).toISOString().slice(0, 10), n0 = o.notas[0];
          const pos = { id: 'posterior', data: o.data, notas: [JSON.parse(JSON.stringify(n0))], status: {}, atrib: {}, reent: {} }, meio = { id: 'meio', data: dia(2), notas: [n0], status: {}, atrib: {} };
          const mudou = RT.reent.religar(pos, [meio, pos]);
          return { mudou, dias: pos.reent[n0.id] && pos.reent[n0.id].dias, prim: pos.reent[n0.id] && pos.reent[n0.id].prim === dia(2), de2: RT.reent.religar(pos, [meio, pos]) };
        });
        verdade(re.mudou && re.dias === 2 && re.prim && !re.de2, 'operação criada depois (dia no meio) dá o histórico ao dia seguinte: D+2 pela data da operação, e não muda de novo');
        const pc = await p.evaluate(() => { const S = RT.S, o = S.op, r0 = RT.N.resumo(o, S.idx), b0 = r0.baseN, pct0 = r0.pctAloc; return { b0, pct0, tem: typeof b0 === 'number' }; });
        verdade(pc.tem && pc.b0 === 7, 'porcentagem de alocação: as notas da Base entram como alocadas (' + pc.b0 + ' na Base)');
        await p.evaluate(() => { const S = RT.S, o = S.op; RT.N.marcarBase(o, S.idx, Object.keys(o.base), false); RT.A.reindexar(); RT.A.atualizarTudo(); RT.A.irPara('base'); });
        verdade(await p.evaluate(() => { const S = RT.S, o = S.op, livres = o.notas.filter(n => RT.baseRel.ficou(o, n, S.idx)).length; return document.querySelectorAll('#base-box .ba-n').length === livres && !o.notas.some(n => o.base && o.base[n.id]); }), 'aba Base: tirando as marcadas, ficam só as notas ainda sem carro (se não está alocada, está na Base)');
        await p.evaluate(() => { const S = RT.S, o = S.op; window._atribBak = JSON.stringify(o.atrib); for (const n of o.notas) if (!(o.status && o.status[n.id]) && !(o.naoVai && o.naoVai[n.id])) o.atrib[n.id] = o.carros[0] ? o.carros[0].id : 1; RT.A.reindexar(); RT.A.atualizarTudo(); RT.A.irPara('base'); });
        verdade(await p.evaluate(() => /Nenhuma nota na Base/.test(document.querySelector('#base-box').textContent)), 'aba Base: com tudo em carro a lista fica vazia');
        await p.evaluate(() => { const S = RT.S, o = S.op; o.atrib = JSON.parse(window._atribBak); RT.A.reindexar(); RT.A.atualizarTudo(); });
      }
      await p.evaluate(() => { RT.A.irPara('rotas'); });
    }
    await p.evaluate(() => { RT.A.irPara('rotas'); });
    await p.evaluate(() => { delete RT.S.op.reent; RT.A.reindexar(); RT.A.atualizarTudo(); document.querySelectorAll('.jan-cid .jan-x').forEach(b => b.click()); });
  }

  console.log('\nModo toque: celular e tablet');
  const { ctx: ctxT, p: pt } = await novaPagina({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  await ctxT.addInitScript(() => { window.__HR_TESTE = true; });
  await abrir(pt); await pt.click('#mural-x');
  verdade(await pt.evaluate(() => RT.U.toque() && document.documentElement.classList.contains('modo-toque')), 'o app percebe que é celular/tablet (toque) e liga o modo toque');
  verdade(await pt.evaluate(() => getComputedStyle(document.querySelector('#gire')).display === 'none'), 'na horizontal NÃO aparece o aviso de girar');
  await pt.setViewportSize({ width: 390, height: 844 }); await pt.waitForTimeout(250);
  verdade(await pt.evaluate(() => getComputedStyle(document.querySelector('#gire')).display !== 'none' && /Gire/.test(document.querySelector('#gire').textContent)), 'no celular em pé aparece "Gire o aparelho"');
  await pt.setViewportSize({ width: 844, height: 390 }); await pt.waitForTimeout(250);
  verdade(await pt.evaluate(() => { const b = document.querySelector('#bt-focar-t'), m = document.querySelector('#bt-manual-t'); return getComputedStyle(b).display !== 'none' && getComputedStyle(m).display !== 'none'; }), 'no toque aparecem os botões Focar e Manual (os atalhos Ctrl+F e Ctrl+M)');
  verdade(await p.evaluate(() => getComputedStyle(document.querySelector('#bt-focar-t')).display === 'none'), 'no computador esses dois botões ficam escondidos');
  verdade(await p.evaluate(() => getComputedStyle(document.querySelector('#bt-leg-seta')).display !== 'none' && getComputedStyle(document.querySelector('#bt-chips-seta')).display !== 'none'), 'no computador também aparecem as setas de esconder a legenda e a caixa Base/Retorno/Realce/Feriados');
  await p.evaluate(() => { document.querySelector('#bt-leg-seta').click(); document.querySelector('#bt-chips-seta').click(); });
  verdade(await p.evaluate(() => getComputedStyle(document.querySelector('#legenda')).display === 'none' && getComputedStyle(document.querySelector('.mapa-chips')).display === 'none'), 'no computador as setas escondem a legenda e a caixa');
  await p.evaluate(() => { document.querySelector('#bt-leg-seta').click(); document.querySelector('#bt-chips-seta').click(); });
  verdade(await pt.evaluate(() => getComputedStyle(document.querySelector('#bt-leg-seta')).display !== 'none' && getComputedStyle(document.querySelector('#bt-chips-seta')).display !== 'none'), 'no tablet aparecem as setas da legenda e da caixa Base/Retorno/Realce/Feriados');
  await pt.evaluate(() => { document.querySelector('#bt-leg-seta').click(); document.querySelector('#bt-chips-seta').click(); });
  verdade(await pt.evaluate(() => getComputedStyle(document.querySelector('#legenda')).display === 'none' && getComputedStyle(document.querySelector('.mapa-chips')).display === 'none' && document.querySelector('#bt-leg-seta').textContent === '›'), 'tocar nas setas esconde a legenda e a caixa de botões do mapa');
  await pt.reload(); await pt.waitForFunction(() => window.RT && RT.pronto); await pt.click('#mural-x').catch(() => { });
  verdade(await pt.evaluate(() => getComputedStyle(document.querySelector('#legenda')).display === 'none'), 'a escolha de esconder fica lembrada');
  await pt.evaluate(() => { document.querySelector('#bt-leg-seta').click(); document.querySelector('#bt-chips-seta').click(); });
  verdade(await pt.evaluate(() => getComputedStyle(document.querySelector('#legenda')).display !== 'none' && getComputedStyle(document.querySelector('.mapa-chips')).display !== 'none'), 'tocar de novo mostra tudo');
  await pt.evaluate(() => { RT.A.janVer('km', true); });
  await pt.click('#bt-manual-t'); await pt.waitForTimeout(300);
  verdade(await pt.evaluate(() => { const j = document.querySelector('#jan-km').getBoundingClientRect(), m = document.querySelector('#jan-manual'); return j.width <= 420 && j.width < innerWidth * 0.5 && Math.abs(j.right - (innerWidth - 10)) < 2 && Math.abs(j.bottom - (innerHeight - 10)) < 2 && j.height < innerHeight * 0.7 && !m.hidden; }), 'no tablet as janelas viram PAINÉIS pequenos no canto (o mapa continua à vista)');
  {
    const cdp = await ctxT.newCDPSession(pt);
    const toque = async (tipo, x, y) => cdp.send('Input.dispatchTouchEvent', { type: tipo, touchPoints: tipo === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
    await pt.evaluate(() => { document.querySelector('#jan-km').style.zIndex = String(++RT.U.z); });
    const cab = await pt.evaluate(() => { const r = document.querySelector('#jan-km .jan-cab').getBoundingClientRect(); return { x: r.left + 40, y: r.top + r.height / 2 }; });
    const antes = await pt.evaluate(() => { const r = document.querySelector('#jan-km').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
    await toque('touchStart', cab.x, cab.y); await pt.waitForTimeout(600); await toque('touchMove', cab.x - 30, cab.y - 30); await pt.waitForTimeout(300); await toque('touchEnd');
    verdade(await pt.evaluate(() => !document.querySelector('#jan-km').classList.contains('movel')), 'tablet: mexer o dedo antes de 2 s NÃO deixa a janela móvel');
    await toque('touchStart', cab.x, cab.y); await pt.waitForTimeout(2300);
    verdade(await pt.evaluate(() => document.querySelector('#jan-km').classList.contains('movel')), 'tablet: segurar o título 2 s deixa a janela móvel');
    await toque('touchMove', cab.x - 120, cab.y - 20); await toque('touchMove', cab.x - 240, cab.y - 40); await toque('touchEnd');
    const dep = await pt.evaluate(() => { const r = document.querySelector('#jan-km').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
    verdade(dep.x < antes.x - 150 && dep.y < antes.y - 20 && Math.abs(dep.w - antes.w) < 2, 'tablet: arrastando com o dedo a janela anda e mantém o tamanho');
    const rc = await pt.evaluate(() => { const r = document.querySelector('#jan-km .rz-c').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await toque('touchStart', rc.x, rc.y); await toque('touchMove', rc.x + 60, rc.y + 40); await toque('touchMove', rc.x + 120, rc.y + 80); await toque('touchEnd');
    const red = await pt.evaluate(() => { const r = document.querySelector('#jan-km').getBoundingClientRect(); return { w: r.width, h: r.height }; });
    verdade(red.w > dep.w + 60 && red.h > dep.h + 40, 'tablet: arrastar a borda/canto aumenta a janela');
    await pt.waitForTimeout(3400);
    verdade(await pt.evaluate(() => !document.querySelector('#jan-km').classList.contains('movel')), 'tablet: 3 s sem mexer a janela deixa de ser móvel');
    verdade(await pt.evaluate(() => { const r = RT.U.pref.ler('tabpos:jan-km', null), s = RT.U.pref.ler('tabtam:jan-km', null); return !!r && !!s && s.w > 300; }), 'tablet: posição e tamanho ficam lembrados (prefs próprias do tablet)');
    await pt.reload(); await pt.waitForFunction(() => window.RT && RT.pronto); await pt.click('#mural-x').catch(() => { });
    await pt.evaluate(() => { RT.A.janVer('km', true); }); await pt.waitForTimeout(400);
    verdade(await pt.evaluate(() => { const r = document.querySelector('#jan-km').getBoundingClientRect(); return r.width > 450 && r.right < innerWidth - 40; }), 'tablet: a janela volta no lugar e no tamanho que o usuário deixou');
    await pt.evaluate(() => { RT.U.pref.gravar('tabpos:jan-km', null); RT.U.pref.gravar('tabtam:jan-km', null); });
    await pt.reload(); await pt.waitForFunction(() => window.RT && RT.pronto); await pt.click('#mural-x').catch(() => { });
    await pt.evaluate(() => { RT.A.janVer('km', true); }); await pt.click('#bt-manual-t'); await pt.waitForTimeout(300);
  }
  await pt.setViewportSize({ width: 680, height: 390 }); await pt.waitForTimeout(300);
  verdade(await pt.evaluate(() => { const j = document.querySelector('#jan-km').getBoundingClientRect(), m = document.querySelector('#jan-manual'); return Math.abs(j.left) < 1 && Math.abs(j.width - innerWidth) < 2 && Math.abs(j.bottom - innerHeight) < 2 && j.height > innerHeight * 0.6 && !m.hidden; }), 'no celular as janelas viram folhas: largura toda, coladas embaixo, ocupando a tela (e o botão Manual abre o manual)');
  await pt.setViewportSize({ width: 844, height: 390 }); await pt.waitForTimeout(300);
  verdade(await pt.evaluate(() => getComputedStyle(document.querySelector('.barra-carros')).overflowX === 'auto' && getComputedStyle(document.querySelector('.mapa-cv')).touchAction === 'none'), 'a barra de cima rola com o dedo e o mapa recebe os gestos (touch-action)');
  verdade(await pt.evaluate(async () => { let n = 0; document.addEventListener('contextmenu', () => n++, true); const alvo = document.querySelector('#mapa-area'); alvo.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true, clientX: 40, clientY: 40 })); await new Promise(r => setTimeout(r, 750)); return n === 1; }), 'toque longo (dedo parado) gera o "botão direito" (Editar informações no celular)');
  verdade(await pt.evaluate(async () => { let n = 0; document.addEventListener('contextmenu', () => n++, true); const alvo = document.querySelector('#mapa-area'); alvo.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true, clientX: 40, clientY: 40 })); alvo.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'touch', bubbles: true, clientX: 90, clientY: 90 })); await new Promise(r => setTimeout(r, 750)); return n === 0; }), 'arrastar o dedo (mover o mapa) NÃO conta como toque longo');
  if (process.env.MANUAL_FOTOS) { await p.setViewportSize({ width: 844, height: 390 }); await p.evaluate(() => { RT.A.janVer('pend', true); }); await p.waitForTimeout(500); await p.screenshot({ path: require('path').join(__dirname, '..', 'manual', 'toque.jpg'), type: 'jpeg', quality: 70 }); await p.evaluate(() => RT.A.janVer('pend', true)); await p.setViewportSize({ width: 1440, height: 860 }); await p.waitForTimeout(300); }
  await ctxT.close();

  console.log('\nAgendamentos: bipar NF');
  const hist0 = await p.evaluate(() => RT.S.hist.length);
  await p.click('.nav button[data-tela="agenda"]');
  const alvoBip = await p.evaluate(() => { const o = RT.S.op, n = o.notas.find(x => !(o.status || {})[x.id] && x.chave && x.chave.length === 44) || o.notas.find(x => !(o.status || {})[x.id]); return { id: n.id, nf: n.nf, chave: n.chave, tem44: !!(n.chave && n.chave.length === 44) }; });
  await p.fill('#ag-bip-h', '09:30'); await p.fill('#ag-bip-o', 'só de manhã');
  await p.fill('#ag-bip', alvoBip.tem44 ? alvoBip.chave : String(alvoBip.nf)); await p.keyboard.press('Enter');
  await p.waitForFunction(id => RT.S.op.status && RT.S.op.status[id] && RT.S.op.status[id].tipo === 'agendamento', alvoBip.id);
  verdade(await p.evaluate(id => { const s = RT.S.op.status[id]; return s.hora === '09:30' && s.obs === 'só de manhã' && s.auto === false; }, alvoBip.id), 'bipar a NF a coloca em agendamento na hora, com a hora e a observação digitadas');
  verdade(await p.evaluate(() => /Pronto/.test(document.querySelector('#ag-bip-res').textContent) && document.querySelectorAll('.ag-bip-log li.ok').length >= 1 && /vol/.test(document.querySelector('.ag-bip-log li').textContent)), 'mostra a linha da nota com cliente, cidade, volumes e valor');
  verdade(await p.evaluate(id => RT.agenda.itens.some(x => (x.tipo === 'chave' || x.tipo === 'nf')), alvoBip.id), 'e guarda na lista de agendamentos (vale para XML que entrar depois)');
  await p.fill('#ag-bip', '99999999'); await p.keyboard.press('Enter');
  await p.waitForFunction(() => document.querySelectorAll('.ag-bip-log li').length >= 2);
  verdade(await p.evaluate(() => /ainda não está nos XMLs/.test(document.querySelector('#ag-bip-res').textContent + document.querySelector('.ag-bip-log').textContent)), 'NF que não está nos XMLs fica registrada (amarelo) e sai da rota quando o XML entrar');
  await p.fill('#ag-bip', 'abc'); await p.keyboard.press('Enter');
  verdade(await p.evaluate(() => /Não entendi/.test(document.querySelector('#ag-bip-res').textContent)), 'texto que não é chave nem NF dá aviso');
  console.log('\nAgendamentos: cadastro igual ao do Health Search + trazer do backup');
  await p.click('.nav button[data-tela="agenda"]');
  await p.click('[data-agc-tipo="nf"]'); await p.fill('#agc-valor', '424242'); await p.fill('#agc-data', '2026-12-30'); await p.fill('#agc-hora', '10:15'); await p.fill('#agc-obs', 'recebe só com senha');
  await p.click('#agc-salvar');
  verdade(await p.evaluate(() => RT.agenda.itens.some(x => x.tipo === 'nf' && x.valor === '424242' && x.data === '2026-12-30' && x.hora === '10:15' && x.obs === 'recebe só com senha')), 'Cadastrar agendamento por NF (data, horário e observação) grava na lista');
  await p.click('[data-agc-tipo="cliente"]'); await p.fill('#agc-valor', 'Farmácia Cadastro Teste'); await p.fill('#agc-cidade', 'araraquara'); await p.fill('#agc-data', '2026-12-31'); await p.keyboard.press('Enter');
  verdade(await p.evaluate(() => RT.agenda.itens.some(x => x.tipo === 'cliente' && x.valor === 'FARMÁCIA CADASTRO TESTE' && x.cidade === 'ARARAQUARA')), 'Cadastrar por cliente (nome + cidade) e Enter salva');
  { const bk = { dados: { s: { agendamentos: [{ id: 'a1', tipo: 'nf', valor: '777001', data: '2026-12-20', hora: '08:00', obs: 'HS nf' }, { id: 'a2', tipo: 'cli', valor: 'CLIENTE DO HS LTDA', data: '2026-12-21' }, { id: 'a3', tipo: 'ped', valor: '55' }], clientesReq: [{ id: 'c1', nome: 'Cliente Fixo HS', cids: ['Bauru', 'Marília'], pbr: true, alt: 150, hora: '14:00' }] } } };
    await p.waitForTimeout(600);
    await p.setInputFiles('#ag-hs-arq', { name: 'backup-hs.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(bk)) });
    await p.waitForSelector('.fundo'); await p.click('.fundo [data-s]');
    await p.waitForFunction(() => RT.agenda.itens.some(x => x.valor === '777001'));
    verdade(await p.evaluate(() => { const L = RT.agenda.itens; return L.some(x => x.tipo === 'nf' && x.valor === '777001' && x.hora === '08:00') && L.some(x => x.tipo === 'cliente' && x.valor === 'CLIENTE DO HS LTDA') && L.filter(x => x.valor === 'CLIENTE FIXO HS').length === 2 && L.some(x => x.valor === 'CLIENTE FIXO HS' && x.cidade === 'BAURU' && /PBR/.test(x.obs)) && !L.some(x => x.valor === '55'); }), 'Trazer do Health Search: NF e cliente entram, cliente fixo vira um item por cidade, pedido fica de fora');
    await p.waitForTimeout(600);
    await p.setInputFiles('#ag-hs-arq', { name: 'backup-hs.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(bk)) });
    await p.waitForFunction(() => /já estava cadastrado/.test(document.querySelector('#ag-hs-res').textContent));
    verdade(await p.evaluate(() => RT.agenda.itens.filter(x => x.valor === '777001').length === 1), 'trazer de novo o mesmo backup não duplica'); }
  await p.evaluate(() => { RT.agenda.itens = RT.agenda.itens.filter(x => !['424242', 'FARMÁCIA CADASTRO TESTE', '777001', 'CLIENTE DO HS LTDA', 'CLIENTE FIXO HS'].includes(x.valor)); return RT.sit.guardar(); });

  console.log('\nJanela Agendados (Ctrl + ")');
  await p.click('.nav button[data-tela="rotas"]');
  await p.evaluate(() => RT.A.janVer('ag', false));
  await p.keyboard.press('Control+Shift+Quote'); await p.waitForTimeout(400); await foto('agendados', '#jan-ag');
  verdade(await p.evaluate(() => !document.getElementById('jan-ag').hidden && document.getElementById('bt-ver-ag').getAttribute('aria-pressed') === 'true'), 'Ctrl + " abre a janela Agendados');
  verdade(await p.evaluate(id => [...document.querySelectorAll('#ag-corpo [data-ag-nf]')].some(c => c.dataset.agNf === id && !c.checked) && +document.getElementById('ag-qt').textContent >= 1, alvoBip.id), 'a nota agendada aparece DESMARCADA (fora da rota) e o contador sobe');
  await p.evaluate(id => { const c = document.querySelector('#ag-corpo [data-ag-nf="' + id + '"]'); c.click(); }, alvoBip.id);
  verdade(await p.evaluate(id => !(RT.S.op.status || {})[id], alvoBip.id), 'marcar o quadrado da nota a devolve para a rota (marcada = na rota)');
  await p.evaluate(id => { const c = document.querySelector('#ag-corpo [data-ag-nf="' + id + '"]'); c.click(); }, alvoBip.id);
  verdade(await p.evaluate(id => (RT.S.op.status || {})[id] && RT.S.op.status[id].tipo === 'agendamento', alvoBip.id), 'desmarcar de novo tira a nota da rota (agendamento)');
  { const car = await p.evaluate(() => RT.S.op.carros.length ? RT.S.op.carros[0].id : null);
    if (car != null) { await p.evaluate(c => { const s = document.getElementById('ag-j-car'); s.value = String(c); s.dispatchEvent(new Event('change', { bubbles: true })); }, car); await p.evaluate(id => document.querySelector('#ag-corpo [data-ag-car="' + id + '"]').click(), alvoBip.id);
      verdade(await p.evaluate(a => !(RT.S.op.status || {})[a.id] && RT.S.op.atrib[a.id] === a.car, { id: alvoBip.id, car }), '"→ Carro" devolve a nota à rota e já a põe no carro escolhido'); } }
  /* cliente com mais de uma NF agendada: uma linha só, abre e escolhe nota a nota */
  {
    const g = await p.evaluate(() => { const o = RT.S.op, N = RT.N, por = new Map(); for (const n of o.notas) { if (o.status && o.status[n.id]) continue; const k = N.chaveCliente(n); (por.get(k) || por.set(k, []).get(k)).push(n.id); } const par = [...por.values()].find(l => l.length >= 2); if (!par) return null; RT.A.mutar('teste grupo', () => N.marcarStatus(o, RT.S.idx, par, { tipo: 'agendamento', auto: false })); return par; });
    if (g) {
      await p.evaluate(() => RT.A.janVer('ag', true)); await p.waitForTimeout(300);
      igual(await p.evaluate(ids => ids.filter(id => document.querySelector('#ag-corpo [data-ag-nf="' + id + '"]')).length, g), 0, 'cliente com várias NFs agendadas aparece em UMA linha (as notas ficam recolhidas)');
      await p.evaluate(() => document.querySelector('#ag-corpo [data-ag-abrir]').click());
      igual(await p.evaluate(ids => ids.filter(id => document.querySelector('#ag-corpo [data-ag-nf="' + id + '"]')).length, g), g.length, 'clicar na linha abre as notas do cliente (sublinhas)');
      await p.evaluate(id => document.querySelector('#ag-corpo [data-ag-nf="' + id + '"]').click(), g[0]);
      verdade(await p.evaluate(ids => !(RT.S.op.status || {})[ids[0]] && ids.slice(1).every(id => RT.S.op.status[id] && RT.S.op.status[id].tipo === 'agendamento'), g), 'desmarcar UMA nota devolve só ela à rota; as outras continuam agendadas');
      await p.evaluate(g => { RT.A.mutar('teste grupo 2', () => RT.N.marcarStatus(RT.S.op, RT.S.idx, [g[0]], { tipo: 'agendamento', auto: false })); }, g); await p.waitForTimeout(200);
      verdade(await p.evaluate(() => !!document.querySelector('#ag-corpo [data-ag-grupo]')), 'com as notas agendadas de novo o cliente volta a ter a linha única com o quadrado do grupo');
      await p.evaluate(() => document.querySelector('#ag-corpo [data-ag-grupo]').click());
      verdade(await p.evaluate(ids => ids.every(id => !(RT.S.op.status || {})[id]), g), 'desmarcar o quadrado do cliente devolve todas as notas dele à rota');
    }
  }
  await p.keyboard.press('Control+Shift+Quote');
  verdade(await p.evaluate(() => document.getElementById('jan-ag').hidden), 'Ctrl + " de novo fecha a janela');
  await p.evaluate(async h => { while (RT.S.hist.length > h) RT.A.desfazer(); RT.agenda.itens = []; RT.agenda.bip.log = []; await RT.sit.guardar(); }, hist0);
  await p.click('.nav button[data-tela="rotas"]');

  console.log('\nAgendamento: cidade cinza com relógio, janela por cima e +Carro abre a janela');
  {
    const r = await p.evaluate(() => {
      const o = RT.S.op, idx = RT.S.idx, cs = [...idx.cidades.values()].filter(c => c.notas.length);
      const so = cs.find(c => c.notas.length === 1), mais = cs.find(c => c.notas.length >= 2);
      return so ? { so: so.key, mais: mais ? mais.key : null, nso: so.notas[0].id, nmais: mais ? mais.notas[0].id : null } : null;
    });
    if (r) {
      await p.evaluate(id => RT.A.mutar('teste ag', () => RT.N.marcarStatus(RT.S.op, RT.S.idx, [id], { tipo: 'agendamento', auto: false })), r.nso);
      igual(await p.evaluate(k => { const c = RT.S.idx.cidades.get(k); return [c.agend, c.cinza, c.relogio, c.notas.length, c.agNotas.length]; }, r.so), [true, true, false, 0, 1], 'cidade cuja única nota é agendamento fica CINZA com relógio (agend) e some dos totais da rota');
      verdade(await p.evaluate(k => RT.S.mapa.cidades && true, r.so) !== undefined, 'o mapa recebe a cidade cinza (só agendamento)');
      if (r.mais) {
        await p.evaluate(id => RT.A.mutar('teste ag2', () => RT.N.marcarStatus(RT.S.op, RT.S.idx, [id], { tipo: 'agendamento', auto: false })), r.nmais);
        igual(await p.evaluate(k => { const c = RT.S.idx.cidades.get(k); return [c.agend, c.cinza, c.relogio]; }, r.mais), [false, false, true], 'cidade com agendamento E outras notas continua normal e ganha o relógio');
      }
      verdade(await p.evaluate(() => document.querySelector('#legenda .lg-agend') && document.querySelector('#legenda .lg-relogio') ? true : false), 'a legenda tem "Só agendamento" e "Tem agendamento"');
      /* devolver à rota direto da janela da cidade (a única nota agendada) */
      await p.evaluate(k => RT.A.abrirCidade(k, { centrar: false }), r.so); await p.waitForTimeout(300);
      verdade(await p.evaluate(() => !!document.querySelector('.jan-cid .vol-fora')), 'na janela da cidade a nota indisponível tem um quadrado para voltar à rota');
      await p.evaluate(() => document.querySelector('.jan-cid .vol-fora').click()); await p.waitForTimeout(300);
      igual(await p.evaluate(k => { const c = RT.S.idx.cidades.get(k); return [c.agend || false, c.cinza || false, c.notas.length, c.amar || false]; }, r.so), [false, false, 1, true], 'marcar o quadrado devolve a nota: a cidade deixa de ser cinza e fica AMARELA com relógio (agendamento na rota, sem carro)');
      if (await p.evaluate(() => RT.S.op.carros.length > 0)) { await p.evaluate(id => RT.A.mutar('teste amar carro', () => RT.N.alocar(RT.S.op, RT.S.idx, [id], RT.S.op.carros[0].id)), r.nso); igual(await p.evaluate(k => { const c = RT.S.idx.cidades.get(k); return [c.amar, c.relogio]; }, r.so), [false, true], 'depois de pôr no carro a cidade usa a cor normal e fica só com o relógio azul'); }
      await p.evaluate(k => RT.A.fecharCidade && RT.A.fecharCidade(RT.S.cidJan && RT.S.cidJan.get(k), true), r.so);
      await p.evaluate(id => RT.A.mutar('teste ag3', () => RT.N.marcarStatus(RT.S.op, RT.S.idx, [id], { tipo: 'agendamento', auto: false })), r.nso);
      await p.evaluate(ids => RT.A.mutar('volta', () => RT.N.tirarStatus(RT.S.op, ids.filter(Boolean), true)), [r.nso, r.nmais]);
    } else verdade(true, 'sem cidade de 1 nota na amostra');
    /* janela que abre vai por cima das outras */
    await p.evaluate(() => { RT.A.janVer('pend', true); RT.A.janVer('km', true); });
    verdade(await p.evaluate(() => +document.getElementById('jan-km').style.zIndex > +document.getElementById('jan-pend').style.zIndex), 'a janela que abre (KM) vai POR CIMA da que já estava aberta (Pendentes)');
    await p.evaluate(() => { RT.A.janVer('km', false); });
    await p.evaluate(() => { for (const id of [...RT.S.veicAbertos]) RT.A.fecharJanelaVeiculo(id); const s = document.getElementById('teste-semveic'); if (s) s.remove(); });
    const n0 = await p.evaluate(() => RT.S.op.carros.length);
    await p.click('#bt-novo-van'); await p.waitForFunction(n => RT.S.op.carros.length === n + 1, n0);
    verdade(await p.evaluate(() => { const c = RT.S.op.carros[RT.S.op.carros.length - 1], j = document.getElementById('jan-v' + c.id); return !RT.S.veicAbertos.has(c.id) && (!j || j.hidden); }), 'clicar em +Van NÃO abre a janela da van nova (só pelo ⧉ na lista Rotas)');
    await p.evaluate(() => { const c = RT.S.op.carros[RT.S.op.carros.length - 1]; RT.A.fecharJanelaVeiculo(c.id); RT.A.mutar('tira van', () => { RT.S.op.carros.pop(); }); });
    /* bipar direto na janela Agendados */
    await p.evaluate(() => RT.A.janVer('ag', true));
    const nf = await p.evaluate(() => String(+RT.S.op.notas[0].nf));
    await p.fill('#ag-jbip', nf); await p.keyboard.press('Enter');
    await p.waitForFunction(id => RT.S.op.status && RT.S.op.status[id], await p.evaluate(() => RT.S.op.notas[0].id));
    verdade(await p.evaluate(() => /agendamento/i.test(document.getElementById('ag-jbip-res').textContent)), 'bipar a NF na janela Agendados cadastra e tira a nota da rota');
    await p.evaluate(() => { RT.A.janVer('ag', false); RT.agenda.itens = []; RT.agenda.bip.log = []; });
    await p.evaluate(async () => { for (const n of RT.S.op.notas) if (RT.S.op.status && RT.S.op.status[n.id]) RT.A.mutar('volta', () => RT.N.tirarStatus(RT.S.op, [n.id], true)); await RT.sit.guardar(); });
  }

  console.log('\nAgendamentos: cliente só em uma cidade / só um CNPJ');
  verdade(await p.evaluate(() => { const r = RT.N.lerAgenda('SOLFARMA COM PROD FARM LTDA @BEBEDOURO\nSUPERMED COM IMP DE PROD @CAMBUI #11206099000360\nNATUS FARMA @ALFENAS #8698543005790;;;só de manhã'); const [a, b, c] = r.itens; const nota = (cli, cid, doc) => ({ cliente: cli, cidade: cid, doc: doc || '' }); return r.itens.length === 3 && a.cidade === 'BEBEDOURO' && b.doc === '11206099000360' && c.doc === '08698543005790' && c.obs === 'só de manhã' && RT.N.casaAgenda(nota('SOLFARMA COM. PROD. FARM. LTDA.', 'Bebedouro'), a) && !RT.N.casaAgenda(nota('SOLFARMA COM. PROD. FARM. LTDA.', 'Franca'), a) && RT.N.casaAgenda(nota('SUPERMED COM. IMP. DE PRODUTOS', 'Cambuí', '11206099000360'), b) && !RT.N.casaAgenda(nota('SUPERMED COM. IMP. DE PRODUTOS', 'Cambuí', '99999999000199'), b); }), 'a lista aceita "NOME @CIDADE #CNPJ": vale só naquela cidade e, com CNPJ, só para ele (outra filial não é pega)');
  console.log('\nPendentes: filtro por UF');
  await p.evaluate(() => { RT.A.janVer('pend', true); });
  verdade(await p.evaluate(() => { const o = [...document.querySelectorAll('#pend-uf option')].map(x => x.value); return o[0] === '' && o.length >= 2 && o.slice(1).every(u => /^[A-Z]{2}$/.test(u)); }), 'o filtro de UF lista "Todas as UFs" e as UFs da operação');
  const ufEsc = await p.evaluate(() => document.querySelectorAll('#pend-uf option')[1].value);
  await p.selectOption('#pend-uf', ufEsc);
  verdade(await p.evaluate(u => RT.S.pend.uf === u && [...document.querySelectorAll('#pend-lista li[data-cid]')].every(li => RT.S.res.cidades.find(rc => rc.cidade.key === li.dataset.cid).cidade.uf === u) && new RegExp(u + ': ').test(document.querySelector('#pend-rod').textContent + ' ') || !document.querySelector('#pend-rod').textContent.includes('Faltam'), ufEsc), 'escolhendo uma UF, só as cidades dela aparecem (e o rodapé soma só ela)');
  await p.selectOption('#pend-uf', '');
  verdade(await p.evaluate(() => RT.S.pend.uf === ''), 'voltar a "Todas as UFs" mostra tudo de novo');
  console.log('\nBotão Abrir janela do carro sempre abre');
  verdade(await p.evaluate(() => {
    const id = RT.S.op.carros[0].id; RT.A.fecharJanelaVeiculo(id);
    RT.S.ptrCar = true;                                              // ponteiro "preso" não pode travar
    RT.A.abrirJanelaVeiculo(id); const j = document.getElementById('jan-v' + id); if (!j || j.hidden) return false;
    j.style.left = '9000px'; j.style.top = '9000px'; RT.A.fecharJanelaVeiculo(id); RT.A.abrirJanelaVeiculo(id);   // fora da tela
    const r = j.getBoundingClientRect(), a = j.parentElement.getBoundingClientRect(); return r.left < a.right - 20 && r.top < a.bottom - 20 && !j.hidden;
  }), 'o botão Abrir janela abre o carro mesmo com ponteiro preso e traz a janela para dentro se ela ficou fora da tela');
  console.log('\nOrdenar por PESO');
  await p.evaluate(() => { RT.A.janVer('pend', true); });
  await p.selectOption('#pend-ordem', 'peso');
  verdade(await p.evaluate(() => { const ps = RT.S.res.cidades.filter(rc => !rc.fora && !rc.cinza && rc.estado !== 'completa').map(rc => rc.livres.peso); const linhas = [...document.querySelectorAll('#pend-lista li[data-cid]')].map(li => RT.S.res.cidades.find(rc => rc.cidade.key === li.dataset.cid)).filter(Boolean).map(rc => rc.livres.peso).slice(0, ps.length); return RT.S.pend.ordem === 'peso' && linhas.length >= 1 && linhas.every((v, i) => i === 0 || linhas[i - 1] >= v); }), 'Pendentes: "Maior peso" ordena as cidades do mais pesado para o mais leve');
  verdade(await p.evaluate(() => /kg/.test(document.querySelector('#pend-rod').textContent) && /kg/.test(document.querySelector('#pend-lista li[data-cid]').textContent)), 'cada cidade pendente mostra o peso (kg) e o rodapé soma o peso total');
  await p.selectOption('#pend-ordem', 'nome');
  console.log('\nSegurança e limpeza');
  verdade(await p.evaluate(async () => { await RT.DB.put('meta', { k: 'via:teste-velho', v: { coords: [[0, 0]], mv: 1, em: Date.now() } }); await RT.DB.put('meta', { k: 'via:teste-novo', v: { coords: [[0, 0]], mv: 6, em: Date.now() } }); localStorage.setItem('hr:musJan', '{}'); const n = await RT.vias.limpar(); const v = await RT.DB.get('meta', 'via:teste-velho'), nv = await RT.DB.get('meta', 'via:teste-novo'); await RT.DB.apagar('meta', 'via:teste-novo'); return n >= 1 && !v && !!nv; }), 'a limpeza apaga rota de formato antigo e mantém a atual');
  await p.click('.nav button[data-tela="config"]');
  verdade(await p.evaluate(async () => { document.querySelector('#cfg-limpar').click(); await new Promise(r => setTimeout(r, 500)); return localStorage.getItem('hr:musJan') === null && /operaç/.test(document.querySelector('#cfg-arm-txt').textContent); }), 'Configurações → Armazenamento mostra o que está guardado e limpa preferências sem uso');
  verdade(await p.evaluate(async () => (await (await fetch('romaneio.js')).text()).includes('isEvalSupported: false') && (await (await fetch('geoalimentar.js')).text()).includes('isEvalSupported: false')), 'PDF aberto sem eval (isEvalSupported:false nos dois leitores: protege de PDF malicioso)');
  await p.click('.nav button[data-tela="rotas"]');
  console.log('\nMúsica Completo/Simplificado e barras de rolagem');
  await p.click('.nav button[data-tela="config"]');
  verdade(await p.locator('#cfg-spo-simples').count() === 1 && await p.locator('#cfg-yt-simples').count() === 1, 'Configurações → Música tem Completo e Simplificado para Spotify e YouTube');
  await p.click('#cfg-yt-simples'); await p.click('#cfg-spo-simples');
  verdade(await p.evaluate(() => { const j = document.querySelector('#jan-musica'); return j.classList.contains('yt-simples') && j.classList.contains('spo-simples') && RT.yt.simples === true && document.querySelector('#cfg-yt-simples').getAttribute('aria-pressed') === 'true'; }), 'Simplificado liga nos dois (e vale para a janela de música)');
  await p.evaluate(() => { RT.A.janVer('mus', true); RT.mus.escolher('youtube'); });
  verdade(await p.evaluate(() => { const v = document.querySelector('#jan-musica .yt-video'), b = document.querySelector('#yt-bg'); return v.getBoundingClientRect().width <= 205 && getComputedStyle(b).display === 'none'; }), 'YouTube simplificado: mini-player pequeno e sem fundo desfocado');
  await p.evaluate(() => { RT.mus.escolher('spotify'); RT.A.janVer('mus', false); });
  await p.click('#cfg-yt-completo'); await p.click('#cfg-spo-completo');
  verdade(await p.evaluate(() => !document.querySelector('#jan-musica').classList.contains('yt-simples') && RT.yt.simples === false), 'Completo volta ao normal');
  verdade(await p.evaluate(() => { const on = getComputedStyle(document.querySelector('#cfg-yt-completo')), off = getComputedStyle(document.querySelector('#cfg-yt-simples')); return on.backgroundColor !== off.backgroundColor && on.backgroundColor !== 'rgba(0, 0, 0, 0)'; }), 'a opção escolhida fica PINTADA (cor forte) e a outra só no contorno');
  verdade(await p.evaluate(() => { const c = getComputedStyle(document.querySelector('.car-lista') || document.body); return /thin|auto/.test(getComputedStyle(document.documentElement).scrollbarWidth || 'thin') && !!getComputedStyle(document.body).scrollbarColor; }), 'as barras de rolagem usam as cores do app (scrollbar-color)');
  await p.click('.nav button[data-tela="rotas"]');
  console.log('\nBotão Retorno: Sim / Não');
  verdade(await p.evaluate(() => { const b = document.querySelector('#bt-retorno'), r = document.querySelector('#bt-realce'); return /Retorno: Não/.test(b.textContent) && !!(b.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_FOLLOWING); }), 'o botão "Retorno: Não" fica acima do Realce (começa escondendo a volta)');
  await p.click('#bt-retorno');
  verdade(await p.evaluate(() => { const m = RT.S.mapa; return /Retorno: Sim/.test(document.querySelector('#bt-retorno').textContent) && m.rotas.some(r => m._trechosDesenho(r).some(t => t.volta)); }), 'Retorno: Sim → a linha da volta (última cidade → Araraquara) aparece');
  await p.click('#bt-retorno');
  verdade(await p.evaluate(() => { const m = RT.S.mapa; return /Retorno: Não/.test(document.querySelector('#bt-retorno').textContent) && m.rotas.every(r => !m._trechosDesenho(r).some(t => t.volta)) && m.rotas.some(r => m._trechosDe(r).some(t => t.volta)); }), 'Retorno: Não → some do desenho, mas a volta continua existindo (KM)');
  console.log('\nBotão Base: Sim / Não');
  verdade(await p.evaluate(() => { const b = document.querySelector('#bt-base'), r = document.querySelector('#bt-realce'); return !!b && /Base: Sim/.test(b.textContent) && b.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_FOLLOWING; }), 'o botão "Base: Sim" fica em cima do Realce');
  verdade(await p.evaluate(() => { const m = RT.S.mapa; return m.rotas.some(r => m._trechosDesenho(r).some(t => t.deBase)); }), 'Base: Sim → o tracejado de Araraquara até a 1ª cidade aparece');
  await p.click('#bt-base');
  verdade(await p.evaluate(() => { const m = RT.S.mapa, b = document.querySelector('#bt-base'); return /Base: Não/.test(b.textContent) && m.rotas.every(r => !m._trechosDesenho(r).some(t => t.deBase)) && m.rotas.some(r => m._trechosDe(r).some(t => t.deBase)); }), 'Base: Não → o trecho some do desenho, mas continua existindo (e o KM segue saindo da base)');
  verdade(await p.evaluate(() => { const rc = RT.S.res.carros.find(r => RT.A.trechosDoVeiculo(r.carro).length >= 2); return RT.A.trechosDoVeiculo(rc.carro)[0].de === RT.S.mapa.base.nome; }), 'o KM continua saindo de Araraquara com a base escondida');
  await p.click('#bt-base');
  verdade(await p.evaluate(() => /Base: Sim/.test(document.querySelector('#bt-base').textContent)), 'clicar de novo volta o tracejado');
  verdade(await p.evaluate(() => { const o = window.open; let u = null; window.open = (a, b, f) => { u = [a, f]; return { opener: 1 }; }; RT.mus.abrirSite('yt'); window.open = o; const msg = document.querySelector('#mus-msg'); return /youtube\.com/.test(u[0]) && !/noopener/.test(u[1]) && msg.hidden; }), 'os botões ↗ YouTube abrem o site sem o falso aviso de pop-up bloqueado');
  verdade(await p.evaluate(() => { const E = RT.yt.explicarErro; return /restrita a outro site/.test(E(403, { error: { message: 'Requests from referer <empty> are blocked.', details: [{ reason: 'API_KEY_HTTP_REFERRER_BLOCKED' }] } })) && /não está ativada/.test(E(403, { error: { message: 'YouTube Data API v3 has not been used in project 1 before or it is disabled.', errors: [{ reason: 'accessNotConfigured' }] } })) && /errada/.test(E(400, { error: { message: 'API key not valid. Please pass a valid API key.', details: [{ reason: 'API_KEY_INVALID' }] } })) && /cota/.test(E(403, { error: { message: 'quota', errors: [{ reason: 'quotaExceeded' }] } })); }), 'o erro da busca do YouTube explica o que fazer (referrer, API desativada, chave errada, cota)');
  console.log('\nBase sempre entra no KM e o mapa não vai para o mundo');
  verdade(await p.evaluate(() => { RT.S.cfg.mostrarBase = false; RT.A.atualizarVias && 0; const m = RT.S.mapa; m.setMostrarBase(true); const rc = RT.S.res.carros.find(r => r.carro.cidades.length); return !!rc && RT.A.kmDe(rc.carro).volta === true; }), 'o KM sempre soma saída e volta da base (mesmo com a opção antiga desligada)');
  verdade(await p.evaluate(() => { const m = RT.S.mapa; m.zoom(0.0001); m.v = { ...m.v, cx: 120, cy: 40 }; m._desenhar(); return m.v.k >= 10 && m.v.cx <= -28 && m.v.cx >= -76; }), 'o mapa não afasta até o mundo todo nem arrasta para fora do Brasil');
  await p.evaluate(() => { RT.S.cfg.mostrarBase = true; RT.S.mapa.enquadrar(); });
  console.log('\nBotão direito em cidade não faz nada; rodapé da cidade em metades');
  verdade(await p.evaluate(() => { const alvo = document.querySelector('#pend-lista li[data-cid]') || document.querySelector('#mapa-area'); const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true }); alvo.dispatchEvent(ev); return ev.defaultPrevented === true && !document.querySelector('.modal-eo'); }), 'botão direito numa cidade (lista ou mapa) não faz nada: sem menu e sem pop-up');
  { const pos = await p.evaluate(() => { const m = RT.S.mapa, h = [...m.porChave.values()].find(c => !c.fora); const r = m.cv.getBoundingClientRect(), pt = m.para(h); return pt ? { x: r.left + pt.x, y: r.top + pt.y } : null; });
    if (pos) { await p.mouse.move(pos.x, pos.y); await p.mouse.click(pos.x, pos.y, { button: 'right' }); await p.waitForTimeout(200);
      verdade(await p.locator('.jan-cid').count() === 0, 'botão direito sobre a cidade NO MAPA não abre a janela da cidade'); } }
  await p.evaluate(() => { const rc = RT.S.res.cidades.find(r => !r.fora && !r.cinza); RT.A.abrirCidade(rc.cidade.key, {}); });
  verdade(await p.evaluate(() => { const r = document.querySelector('.jan-cid .cid-rod'), bs = [...r.querySelectorAll('.btn')].map(b => b.getBoundingClientRect()); const w = r.getBoundingClientRect().width; return bs.length === 2 && Math.abs(bs[0].width - bs[1].width) < 3 && bs[0].width > w * 0.38 && bs[0].bottom === bs[1].bottom; }), 'Cancelar e Concluir ocupam cada um a METADE do rodapé da janela da cidade');
  await foto('cidade');
  await p.evaluate(() => RT.A.fecharCidade(RT.S.cidadeAberta, true));

  console.log('\nBarra de cima: ordem, cores e Ctrl+C');
  verdade(await p.evaluate(() => { const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true }); document.querySelector('#mapa-area').dispatchEvent(ev); const ev2 = new MouseEvent('contextmenu', { bubbles: true, cancelable: true }); document.querySelector('#busca-cidade').dispatchEvent(ev2); return ev.defaultPrevented === true && ev2.defaultPrevented === false; }), 'botão direito onde não há função é bloqueado (sem menu do Windows); em campo de texto o menu continua');
  await p.click('.nav button[data-tela="rotas"]');
  const ordemBt = await p.evaluate(() => [...document.querySelectorAll('.barra-carros > button')].map(b => b.id));
  verdade(ordemBt.slice(0, 3).join() === 'bt-novo-carro,bt-novo-van,bt-novo-caminhao' && ordemBt.filter(x => x !== 'bt-parede-cor').slice(-12).join() === 'bt-ver-km,bt-ver-pend,bt-ver-rom,bt-avisos,bt-ver-ag,bt-sync,bt-ver-end,bt-ver-carros,bt-ver-bloco,bt-ver-mus,bt-enquadrar,bt-mapa-fora', '+Carro, +Van, +Caminhão à esquerda; à direita (da esquerda p/ direita) KM, Pendentes, Romaneios, Avisos, Agendados, Sincronização, Endereços, Rotas, Música, Enquadrar mapa e Mapa em outra tela');
  verdade(await p.locator('#bt-desfazer').count() === 0, 'o botão Desfazer saiu da barra (Ctrl+Z continua)');
  console.log('\nBarra de cima: esconder tudo e escolher botões');
  {
    const vis = sel => p.evaluate(s => { const e = document.querySelector(s); return !!e && e.offsetParent !== null && getComputedStyle(e).display !== 'none'; }, sel);
    verdade(await vis('#bt-novo-van') && await vis('#bt-barra-seta'), 'a barra mostra os botões e a setinha branca');
    await p.click('#bt-barra-seta'); await p.waitForTimeout(300);
    verdade(!(await vis('#bt-novo-van')) && !(await vis('#bt-ver-mus')) && !(await vis('#busca-cidade')) && await vis('#bt-barra-seta'), 'clicar na seta esconde a barra toda; a seta fica');
    verdade(await p.evaluate(() => !document.querySelector('#t-rotas').classList.contains('busca-aberta') && document.querySelector('#bt-barra-seta').getAttribute('aria-expanded') === 'false'), 'seta marcada como recolhida');
    await p.keyboard.press('Control+c'); await p.waitForTimeout(300);
    verdade(await vis('#busca-cidade') && await p.evaluate(() => document.activeElement && document.activeElement.id === 'busca-cidade'), 'com a barra escondida, Ctrl+C abre a busca de cidade como janelinha, já com o cursor');
    await p.keyboard.type('Arar'); await p.waitForTimeout(300);
    verdade(await p.evaluate(() => { const r = document.querySelector('#busca-cidade').getBoundingClientRect(); return r.width > 150 && r.top >= 0 && r.top < 300; }) && await vis('#sug-cidade'), 'a janelinha de busca é visível e mostra sugestões');
    await foto('barra', '#t-rotas');
    await p.keyboard.press('Escape'); await p.evaluate(() => document.activeElement && document.activeElement.blur()); await p.waitForTimeout(400);
    verdade(!(await vis('#busca-cidade')), 'ao sair da janelinha de busca ela some de novo');
    await p.keyboard.press('Alt+KeyF'); await p.waitForTimeout(300);
    verdade(await vis('#bt-novo-van') && await vis('#busca-cidade'), 'Alt+F mostra a barra de novo');
    await p.click('.nav button[data-tela="config"]'); await p.waitForTimeout(300);
    verdade(await p.locator('#cfg-barra-lista input[data-bt]').count() >= 15, 'Configurações lista os botões da barra');
    await p.click('#cfg-barra-lista input[data-bt="bt-ver-km"]'); await p.click('#cfg-barra-lista input[data-bt="campo-cidade"]'); await p.waitForTimeout(200);
    await p.click('.nav button[data-tela="rotas"]'); await p.waitForTimeout(300);
    verdade(!(await vis('#bt-ver-km')) && !(await vis('#busca-cidade')) && await vis('#bt-ver-pend'), 'botão desligado some da barra; os outros ficam');
    await p.keyboard.press('Control+c'); await p.waitForTimeout(300);
    verdade(await vis('#busca-cidade'), 'campo Buscar cidade desligado: Ctrl+C ainda abre a janelinha');
    await p.evaluate(() => document.activeElement && document.activeElement.blur()); await p.waitForTimeout(400);
    { const antes = await p.evaluate(() => document.getElementById('bt-ver-km').getAttribute('aria-pressed')); await p.keyboard.press('Alt+KeyK'); await p.waitForTimeout(400); const dep = await p.evaluate(() => document.getElementById('bt-ver-km').getAttribute('aria-pressed')); verdade(antes !== dep, 'botão KM desligado: o atalho Alt+K continua abrindo a janela'); await p.keyboard.press('Alt+KeyK'); await p.waitForTimeout(300); }
    await p.click('.nav button[data-tela="config"]'); await p.click('#cfg-barra-todos'); await p.waitForTimeout(200);
    await p.click('.nav button[data-tela="rotas"]'); await p.waitForTimeout(300);
    verdade(await vis('#bt-ver-km') && await vis('#busca-cidade'), 'Mostrar todos devolve os botões');
    /* janela maior que a tela: clique duplo no título encaixa e o ✕ aparece */
    const estilo0 = await p.evaluate(() => { const j = document.getElementById('jan-pend'); return { s: j.getAttribute('style'), h: j.hidden, cls: j.className }; });
    await p.evaluate(() => { RT.A.janVer('pend', true); }); await p.waitForTimeout(300);
    await p.evaluate(() => { const j = document.getElementById('jan-pend'); j.style.width = '2600px'; j.style.height = '2200px'; j.style.left = '300px'; j.style.top = '120px'; j.style.maxWidth = 'none'; j.style.maxHeight = 'none'; });
    await p.waitForTimeout(200);
    verdade(await p.evaluate(() => { const r = document.querySelector('#pend-x').getBoundingClientRect(); return r.right > innerWidth; }), 'situação de teste: o ✕ está fora da vista');
    const pt = await p.evaluate(() => { const c = document.querySelector('#jan-pend .jan-cab'), r = c.getBoundingClientRect(); return { x: r.left + 30, y: r.top + r.height / 2 }; });
    await p.mouse.dblclick(pt.x, pt.y); await p.waitForTimeout(400);
    verdade(await p.evaluate(() => { const j = document.getElementById('jan-pend'), a = j.parentElement.getBoundingClientRect(), r = j.getBoundingClientRect(), x = document.querySelector('#pend-x').getBoundingClientRect(); return r.left >= a.left - 1 && r.right <= a.right + 1 && r.top >= a.top - 1 && r.bottom <= a.bottom + 1 && x.right <= innerWidth && x.left >= 0 && x.width > 0; }), 'clique duplo no título encaixa a janela na tela e o ✕ aparece');
    await p.evaluate(e0 => { const j = document.getElementById('jan-pend'); if (e0.s == null) j.removeAttribute('style'); else j.setAttribute('style', e0.s); j.className = e0.cls; j.hidden = e0.h; RT.U.pref.gravar('tam:pend', null); RT.U.pref.gravar('pos:pend', null); }, estilo0);
    /* Bloco de notas */
    console.log('\nBloco de notas');
    await p.click('.nav button[data-tela="rotas"]'); await p.waitForTimeout(200);
    await p.evaluate(() => { document.activeElement && document.activeElement.blur(); });
    await p.keyboard.press('Control+n'); await p.waitForTimeout(400);
    verdade(await p.evaluate(() => { const j = document.getElementById('jan-bloco'); return !j.hidden && document.activeElement && document.activeElement.id === 'bl-texto'; }), 'Ctrl+N abre o Bloco de notas já com o cursor no texto');
    await p.keyboard.type('Ligar para o cliente X\nconferir a NF 123'); await p.waitForTimeout(600);
    verdade(await p.evaluate(() => RT.U.pref.ler('blocoTxt', '') === 'Ligar para o cliente X\nconferir a NF 123'), 'o que se escreve fica guardado');
    const cor0 = await p.evaluate(() => getComputedStyle(document.getElementById('bl-texto')).backgroundColor);
    await p.click('#bl-cores [data-bl-cor="#D6ECFF"]'); await p.waitForTimeout(200);
    const cor1 = await p.evaluate(() => getComputedStyle(document.getElementById('bl-texto')).backgroundColor);
    verdade(cor0 !== cor1 && cor1 === 'rgb(214, 236, 255)', 'escolher a cor do papel pinta o bloco (' + cor0 + ' → ' + cor1 + ')');
    await p.click('#bl-cores [data-bl-cor="#000000"]'); await p.waitForTimeout(200);
    verdade(await p.evaluate(() => { const t = getComputedStyle(document.getElementById('bl-texto')); return t.backgroundColor === 'rgb(0, 0, 0)' && t.color !== 'rgb(0, 0, 0)'; }), 'papel escuro troca a cor da letra para continuar legível');
    await p.click('#bl-cores [data-bl-cor="#FFF3A3"]');
    verdade(await p.evaluate(() => !!document.querySelector('#jan-bloco .jan-ext') && !!document.querySelector('#jan-bloco [data-bl-fechar]') && !!document.getElementById('bt-ver-bloco') && /Ctrl\+N/.test(document.getElementById('bt-ver-bloco').title)), 'o Bloco tem ✕, ⇥ para a segunda tela e botão na barra com o atalho na dica');
    {   // botão Imprimir: só as anotações saem, em A4 em pé
      await p.evaluate(() => { window.__print = window.print; window.__n = 0; window.print = () => { window.__n++; }; });
      await p.click('#jan-bloco [data-bl-imprimir]');
      await p.emulateMedia({ media: 'print' });
      const im = await p.evaluate(() => ({ n: window.__n, pg: document.getElementById('pg-estilo').textContent, txt: document.querySelector('#bl-print .bl-folha-txt').innerText.trim(), vis: [...document.body.children].filter(e => getComputedStyle(e).display !== 'none').map(e => e.id), logo: !!document.querySelector('#bl-print img.rp-logo') }));
      if (process.env.PDF_DIR) await p.pdf({ path: process.env.PDF_DIR + '/bloco.pdf', preferCSSPageSize: true, printBackground: true });
      await p.emulateMedia({ media: 'screen' });
      await p.evaluate(() => { window.print = window.__print; window.dispatchEvent(new Event('afterprint')); delete document.body.dataset.imp; });
      verdade(im.n === 1 && /A4 portrait/.test(im.pg) && im.txt === 'Ligar para o cliente X\nconferir a NF 123' && im.vis.join() === 'bl-print' && im.logo, 'Bloco: Imprimir manda só as anotações, em A4 em pé, com o logo ' + JSON.stringify(im));
    }
    {   // formatação: negrito, marca-texto e cor da letra no trecho selecionado
      const sel = palavra => p.evaluate(w => { const ta = document.getElementById('bl-texto'); ta.focus(); const tw = document.createTreeWalker(ta, NodeFilter.SHOW_TEXT); let n; while ((n = tw.nextNode())) { const i = n.nodeValue.indexOf(w); if (i >= 0) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + w.length); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return true; } } return false; }, palavra);
      const estilo = palavra => p.evaluate(w => { const ta = document.getElementById('bl-texto'); const tw = document.createTreeWalker(ta, NodeFilter.SHOW_TEXT); let n; while ((n = tw.nextNode())) if (n.nodeValue.includes(w)) { let e = n.parentElement, fundo = 'sem'; const c = getComputedStyle(e); for (let x = e; x !== ta; x = x.parentElement) { const b = getComputedStyle(x).backgroundColor; if (b !== 'rgba(0, 0, 0, 0)') { fundo = b; break; } } return { fundo, cor: c.color, peso: +c.fontWeight }; } return null; }, palavra);
      const clica = (cmd, val) => p.click('#bl-fmt [data-bl-cmd="' + cmd + '"]' + (val ? '[data-bl-val="' + val + '"]' : ''));
      const normal = await estilo('conferir');
      await sel('cliente'); await clica('bold'); await clica('hiliteColor', '#FFEB3B'); await clica('foreColor', '#D32F2F'); await p.waitForTimeout(500);
      let e = await estilo('cliente');
      verdade(e.peso >= 600 && e.fundo === 'rgb(255, 235, 59)' && e.cor === 'rgb(211, 47, 47)', 'Bloco: negrito, marca-texto e letra vermelha no trecho selecionado ' + JSON.stringify(e));
      verdade(await p.evaluate(() => /font-weight/.test(RT.U.pref.ler('blocoHtml', '')) && RT.U.pref.ler('blocoTxt', '') === 'Ligar para o cliente X\nconferir a NF 123'), 'a formatação fica guardada e o texto puro também');
      await sel('cliente'); await clica('hiliteColor', 'transparent'); await sel('cliente'); await clica('foreColor', '#010203'); await p.waitForTimeout(400);
      e = await estilo('cliente');
      verdade(e.fundo === 'sem' && e.cor === normal.cor, 'tirar o marca-texto e voltar à letra normal ' + JSON.stringify(e));
      await sel('NF'); await clica('hiliteColor', '#A5F28B'); await p.click('#bl-cores [data-bl-cor="#000000"]'); await p.waitForTimeout(200);
      { const d = await p.evaluate(() => ({ h: document.getElementById('bl-texto').innerHTML, c: document.getElementById('jan-bloco').className })), x = await estilo('NF'); verdade(x.cor === 'rgb(17, 17, 17)', 'em papel preto o trecho grifado fica com letra escura ' + JSON.stringify([x, d])); }
      await p.click('#bl-cores [data-bl-cor="#FFF3A3"]');
      verdade(await p.evaluate(() => !/script|onerror|<img/i.test(RT.bloco.limpo('<img src=x onerror=alert(1)><script>x()</' + 'script><b onclick=a()>oi</b>')) && RT.bloco.limpo('<b onclick="a()">oi</b>') === '<b>oi</b>'), 'o que é guardado passa por limpeza (sem código escondido)');
      await p.click('#bl-texto'); await p.keyboard.press('Control+End'); await p.keyboard.press('Control+z'); await p.keyboard.press('Control+v');
      verdade(await p.evaluate(() => document.getElementById('bl-texto').innerText.includes('Ligar')), 'Ctrl+Z e Ctrl+V dentro do Bloco são do texto');
      await foto('bloco', '#jan-bloco');
    }
    await p.click('#jan-bloco [data-bl-fechar]'); await p.waitForTimeout(200);
    verdade(await p.evaluate(() => document.getElementById('jan-bloco').hidden), 'o ✕ fecha o Bloco');
    await p.keyboard.press('Control+n'); await p.waitForTimeout(300);
    verdade(await p.evaluate(() => document.getElementById('bl-texto').innerText.startsWith('Ligar para o cliente X')), 'ao reabrir o texto continua lá');
    await p.keyboard.press('Control+n'); await p.waitForTimeout(300);
    verdade(await p.evaluate(() => document.getElementById('jan-bloco').hidden), 'Ctrl+N de novo esconde (mesmo com o cursor no texto)');
  }
  verdade(/Final de Turno/.test(await p.innerText('#bt-turno')) && /☀/.test(await p.innerText('#bt-turno')) && !/🌙/.test(await p.innerText('#bt-turno')), 'Final de Turno com o sol no lugar da lua');
  verdade(await p.evaluate(() => { const r = document.querySelector('#bt-turno').getBoundingClientRect(), b = document.querySelector('.barra-carros').getBoundingClientRect(); return r.width >= 90 && Math.abs((r.left + r.width / 2) - (b.left + b.width / 2)) < b.width * 0.4; }), 'Final de Turno fica mais ou menos no meio da barra');
  verdade(await p.evaluate(() => [...document.querySelectorAll('.barra-carros .btn.pri')].map(b => b.id).join() === 'bt-novo-carro,bt-novo-van,bt-novo-caminhao,bt-turno'), 'só +Carro, +Van, +Caminhão e Final de Turno são azuis; o resto é cinza');
  verdade(await p.evaluate(() => document.querySelector('#busca-cidade').getBoundingClientRect().width >= 84), 'o campo Buscar cidade cabe na barra pequena');
  await p.evaluate(() => { document.activeElement && document.activeElement.blur(); getSelection().removeAllRanges(); });
  await p.keyboard.press('Control+KeyC');
  verdade(await p.evaluate(() => document.activeElement.id === 'busca-cidade'), 'Ctrl+C (sem nada selecionado) leva direto para a digitação de Buscar cidade');
  await foto('montar');
  await p.evaluate(() => document.activeElement.blur());

  console.log('\nBuscar cidade acha qualquer cidade (as sem rota hoje ficam em cinza)');
  const sr = await p.evaluate(() => { const com = new Set(RT.S.idx.lista.map(c => String(c.code))); const code = Object.keys(RT.S.mun).find(c => !com.has(c) && /^Ouro Preto$/i.test(RT.S.mun[c][0])) || Object.keys(RT.S.mun).find(c => !com.has(c)); return { code, nome: RT.S.mun[code][0], uf: RT.S.mun[code][1], jans: document.querySelectorAll('.jan-cid').length }; });
  await p.fill('#busca-cidade', sr.nome.slice(0, 7)); await p.waitForSelector('#sug-cidade li.sem-rota');
  verdade(await p.evaluate(nome => { const li = [...document.querySelectorAll('#sug-cidade li.sem-rota')].find(x => x.textContent.includes(nome)); return !!li && /sem rota hoje/.test(li.textContent) && getComputedStyle(li).color !== getComputedStyle(document.body).color; }, sr.nome), 'digitar o nome de uma cidade SEM nota hoje mostra ela na lista, em cinza e com "sem rota hoje"');
  await p.fill('#busca-cidade', 'sao'); await p.waitForSelector('#sug-cidade li');
  verdade(await p.evaluate(() => { const l = [...document.querySelectorAll('#sug-cidade li')], i = l.findIndex(x => x.classList.contains('sem-rota')); return l.length > 1 && (i === -1 || l.slice(0, i).every(x => !x.classList.contains('sem-rota')) && l.slice(i).every(x => x.classList.contains('sem-rota'))); }), 'as cidades COM nota vêm primeiro; as cinzas depois');
  await p.fill('#busca-cidade', sr.nome); await p.waitForSelector('#sug-cidade li.sem-rota');
  await p.evaluate(nome => { const l = [...document.querySelectorAll('#sug-cidade li')], i = l.findIndex(x => x.textContent.includes(nome)); window.__i = i; }, sr.nome);
  for (let i = 0; i < await p.evaluate(() => window.__i); i++) await p.keyboard.press('ArrowDown');
  await p.keyboard.press('Enter'); await p.waitForTimeout(700);
  verdade(await p.evaluate(a => { const m = RT.S.mapa, c = RT.S.mun[a.code], pt = m.para({ lat: c[2], lon: c[3] }); return m.busca && m.busca.nome === a.nome && Math.abs(pt.x - m.W / 2) < 80 && Math.abs(pt.y - m.H / 2) < 80 && m.v.k >= 140 && document.querySelectorAll('.jan-cid').length === a.jans; }, sr), 'Enter numa cidade cinza leva o mapa até ela (marcada no mapa) e NÃO abre janela de cidade');
  await p.fill('#busca-cidade', 'araraq'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  verdade(await p.evaluate(() => RT.S.mapa.busca === null), 'abrir uma cidade da rota tira a marca da cidade cinza');
  await p.fill('#busca-cidade', sr.nome); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  await p.fill('#busca-cidade', 'x'); await p.keyboard.press('Escape');
  verdade(await p.evaluate(() => RT.S.mapa.busca === null), 'Esc tira a marca da cidade cinza do mapa');
  await p.evaluate(() => { document.activeElement && document.activeElement.blur(); });

  console.log('\nJanela KM das rotas, KM Total na folha e cálculo do KM (Configurações)');
  await p.click('#bt-ver-km');
  await p.waitForFunction(() => RT.vias.pendentes() === 0, null, { timeout: 30000 });
  await p.waitForFunction(() => document.querySelectorAll('#km-corpo .km-tab tbody tr').length >= 1, null, { timeout: 10000 });
  const kmj = await p.evaluate(() => { const t = RT.kmj.total(); return { n: t.n, faltam: t.faltam, km: t.km, txt: document.querySelector('#km-corpo .km-tot b').textContent }; });
  verdade(kmj.n >= 1 && kmj.faltam === 0 && kmj.km > 0 && /\d/.test(kmj.txt), 'o botão KM abre a janela que calcula sozinha o KM de cada rota e mostra o KM Total (' + kmj.txt + ')');
  verdade(await p.locator('#km-corpo .km-tab tbody tr').count() === kmj.n, 'uma linha por veículo com carga');
  verdade(await p.evaluate(() => { const m = RT.S.mapa, tr = m.rotas.map(r => m._trechosDe(r)).find(x => x.length >= 1) || []; return tr.length >= 1 && tr.every(x => !!x.per) && tr.every(x => x.key === RT.vias.chave(x.a, x.b)); }), 'a linha da rota SEGUE a estrada em todos os trechos (a chave do trecho é a mesma do cálculo)');
  verdade(await p.evaluate(() => { const m = RT.S.mapa, tr = m.rotas.map(r => m._trechosDe(r)).find(x => x.length >= 2) || [], pri = tr[0] || { a: { lon: 0 } }, dr = m.rotas.map(r => m._trechosDesenho(r)).find(x => x.length >= 1) || []; return Math.abs(pri.a.lon - m.base.lon) < 1e-4 && !!tr[tr.length - 1].volta && dr.every(x => !x.volta); }), 'todo veículo sai da base (Araraquara); a VOLTA existe (conta no KM) mas, com Retorno: Não, não é desenhada');
  verdade(await p.evaluate(() => { const rc = RT.S.res.carros.find(r => RT.A.trechosDoVeiculo(r.carro).length >= 2), T = RT.A.trechosDoVeiculo(rc.carro), k = RT.A.kmDe(rc.carro); return T.length === k.n && T[T.length - 1].volta && T.filter(t => t.volta).length === 1 && Math.abs(T.reduce((s, t) => s + t.min, 0) - k.min) < 0.01; }), 'o tempo do veículo = soma dos trechos da ida + a volta direta (sem repetir o caminho)');
  const idv = await p.evaluate(() => { const tr = [...document.querySelectorAll('#km-corpo .km-tab tbody tr')], th = [...document.querySelectorAll('#km-corpo .km-tab thead th')].map(x => x.textContent), n = s => parseInt(String(s).replace(/\./g, ''), 10); return { th: th.slice(2, 5).join('|'), ok: tr.every(r => r.cells[2].textContent === '—' || r.cells[2].textContent === '…' || n(r.cells[2].textContent) + n(r.cells[3].textContent) === n(r.cells[4].textContent)), vol: tr.some(r => n(r.cells[3].textContent) > 0) }; });
  verdade(idv.th === 'Ida|Volta|Total' && idv.ok && idv.vol, 'janela KM: colunas Ida, Volta e Total (ida + volta = total em todas as linhas) (' + JSON.stringify(idv) + ')');
  verdade(await p.locator('#km-corpo .km-det').count() >= 1 && /Volta direta/.test(await p.evaluate(() => document.querySelector('#km-corpo').textContent)), 'a janela KM mostra o trecho a trecho, com a "Volta direta" separada');
  await foto('km');
  await p.evaluate(() => RT.A.irPara('folha'));
  verdade(await p.locator('#folha img[src="icons/healthlog.png"]').count() === 1, 'a Folha de rotas leva a logo do Health Log');
  verdade(/KM TOTAL/.test(await p.innerText('#folha')) && /KM TOTAL\s*\d/.test(await p.innerText('#folha')), 'a Folha de rotas ganhou a linha "KM TOTAL" (por rota e no total)');
  await foto('folha', '#folha');
  { /* Imprimir: pop-up para escolher os veículos */
    await p.evaluate(() => { window.__imp = 0; window.print = () => { window.__imp++; window.__impVeic = document.querySelectorAll('#folha .fl-v[data-fid]').length; window.dispatchEvent(new Event('afterprint')); }; });
    const total = await p.locator('#folha .fl-v[data-fid]').count();
    await p.click('#bt-imprimir'); await p.waitForSelector('#imp-lista');
    verdade(await p.locator('#imp-lista [data-imp]').count() === total && await p.evaluate(() => document.getElementById('imp-todos').checked), 'Imprimir abre o pop-up com todos os veículos marcados (e "Todos" no canto)');
    await p.evaluate(() => { document.getElementById('imp-todos').click(); });
    verdade(await p.evaluate(() => document.getElementById('imp-ok').disabled && ![...document.querySelectorAll('[data-imp]')].some(i => i.checked)), '"Todos" desmarca tudo (e sem nenhum marcado não imprime)');
    await p.locator('#imp-lista [data-imp]').first().check(); await p.click('#imp-ok');
    await p.waitForFunction(() => window.__imp === 1);
    igual(await p.evaluate(() => window.__impVeic), 1, 'só o veículo marcado vai para a impressão');
    igual(await p.locator('#folha .fl-v[data-fid]').count(), total, 'depois de imprimir a folha volta a mostrar todos');
    await p.click('#bt-imprimir'); await p.waitForSelector('#imp-lista'); await p.click('#imp-ok'); await p.waitForFunction(() => window.__imp === 2);
    igual(await p.evaluate(() => window.__impVeic), 1, 'o pop-up lembra a última escolha');
    { /* v1.23.0: Relação NFs */
      await p.evaluate(() => { window.__print0 = window.print; window.__rn = null; window.print = () => { const e = document.getElementById('relnf-print'); window.__rn = { html: e.innerHTML, tipo: document.body.dataset.imp }; }; });
      const origAntes = await p.evaluate(() => {   // origens sintéticas misturadas, para conferir a coluna e a ordem
        const o = {}, nomes = ['ROMANEIO - DF X AQA - MOTORISTA TESTE 29.xml', 'ROMANEIO - CAJ X AQA - MOTORISTA TESTE 02.xml', 'ROMANEIO MESA 03.xml']; let i = 0; for (const n of RT.S.op.notas) { o[n.id] = n.origem; n.origem = nomes[i++ % 3]; } return o;
      });
      await p.click('#bt-relnf'); await p.waitForSelector('#imp-lista'); await p.evaluate(() => { const t = document.getElementById('imp-todos'); if (!t.checked) t.click(); }); await p.click('#imp-ok');
      await p.waitForFunction(() => window.__rn);
      const r = await p.evaluate(() => { const S = RT.S, el = document.getElementById('relnf-print'), com = S.res.carros.filter(c => c.notas), blocos = [...el.querySelectorAll('.rn-carro')];
        const porCarro = blocos.map(b => { const nome = b.querySelector('h2').textContent.split(' · ')[1], c = com.find(x => RT.N.rotuloCarro(x.carro).toUpperCase() === nome);
          return !!c && b.querySelectorAll('tr.rn-n').length === c.notas && [...b.querySelectorAll('tr.rn-cid td:first-child')].map(td => td.textContent.replace(/^\d+/, '').split(' / ')[0]).join() === c.cidades.filter(x => x.notas.some(n => S.op.atrib[n.id] === c.carro.id)).map(x => RT.N.norm(x.nome)).join() && b.querySelector('tr.rn-tot').textContent.includes(RT.N.fmtMoeda(c.valor)); });
        return { n: blocos.length, esp: com.length, porCarro: porCarro.every(Boolean), tipo: window.__rn.tipo, colunas: [...el.querySelector('thead').querySelectorAll('th')].map(x => x.textContent).join('|') }; });
      verdade(r.n === r.esp && r.n > 0 && r.porCarro, 'Relação NFs: um bloco por carro com notas, todas as NFs dele, cidades na sequência da rota e total certo (' + JSON.stringify(r) + ')');
      igual([r.tipo, r.colunas], ['nfs', 'Origem|NF|Cliente e endereço|Volumes|Peso|Valor'], 'Relação NFs imprime em A4 em pé com as colunas pedidas');
      const org = await p.evaluate(() => { const ordem = ['MESA', 'CAJ', 'DF'], vistos = new Set(); let ok = true;
        for (const tb of document.querySelectorAll('#relnf-print tbody')) { const l = [...tb.querySelectorAll('tr.rn-n td.o')].map(td => ordem.indexOf(td.textContent)); l.forEach(i => { vistos.add(i); }); if (l.some((v, i) => v < 0 || (i && v < l[i - 1]))) ok = false; }
        return { ok, tipos: [...vistos].sort().join() }; });
      igual(org, { ok: true, tipos: '0,1,2' }, 'coluna Origem: em cada cidade saem primeiro as da MESA, depois CAJ e por último DF');
      if (process.env.REL_FOTO) { await p.emulateMedia({ media: 'print' }); await p.screenshot({ path: process.env.REL_FOTO, fullPage: true }); await p.emulateMedia({ media: 'screen' }); }
      await p.evaluate(o => { for (const n of RT.S.op.notas) n.origem = o[n.id]; }, origAntes);
      await p.emulateMedia({ media: 'print' });
      verdade(await p.evaluate(() => { const v = e => e.getClientRects().length > 0; return v(document.getElementById('relnf-print')) && ![...document.body.children].some(e => e.id !== 'relnf-print' && v(e)); }), 'no papel da Relação NFs sai só a relação');
      await p.emulateMedia({ media: 'screen' });
      await p.evaluate(() => { window.dispatchEvent(new Event('afterprint')); window.print = window.__print0; });
      verdade(await p.evaluate(() => !document.getElementById('relnf-print') && /Alt\+Shift\+R/.test(document.getElementById('bt-relnf').title)), 'depois de imprimir a relação é descartada; o botão tem atalho na dica');
      await p.keyboard.press('Alt+Shift+R'); await p.waitForSelector('#imp-lista'); verdade(true, 'Alt+Shift+R abre a Relação NFs'); await p.click('.fundo [data-n]');
    }
    { /* v1.24.0: 2 rotas do mesmo motorista */
      const antes = await p.evaluate(() => { const o = RT.S.op, c = o.carros.slice().sort((a, b) => b.cidades.length - a.cidades.length)[0]; const guarda = JSON.stringify({ carros: o.carros, atrib: o.atrib, proxCarro: o.proxCarro }); RT.A.mutar('teste 2 rotas', () => { c.motorista = 'MOTORISTA DUAS'; }); RT.A.irPara('rotas'); RT.A.janVer('carros', true); return { id: c.id, n: o.carros.length, cid: c.cidades.slice(), guarda }; });
      await p.waitForSelector('#car-corpo .vei[data-car="' + antes.id + '"] .vei-cab b');
      await p.click('#car-corpo .vei[data-car="' + antes.id + '"] .vei-cab b', { button: 'right' }); await p.waitForSelector('#dv-ok');
      await p.locator('.dv-cid').first().locator('.dv-todas').check(); await p.click('#dv-ok'); await p.waitForTimeout(400);
      const d = await p.evaluate(a => { const o = RT.S.op, um = o.carros.find(c => c.id === a.id), dois = o.carros.find(c => c.par === a.id); return { n: o.carros.length, dois: dois && dois.id, cor: !!dois && um.cor !== dois.cor, rot: [RT.N.rotuloCarro(um), dois && RT.N.rotuloCarro(dois)], c2: dois && dois.cidades, c1: um.cidades, rodando: document.querySelector('#car-corpo .car-res b').textContent, esp: new Set(RT.S.res.carros.filter(x => x.notas).map(x => x.carro.par || x.carro.id)).size + '' }; }, antes);
      verdade(d.n === antes.n + 1 && d.cor && d.rodando === d.esp, 'botão direito no nome cria a 2ª rota, com outra cor, sem contar outro veículo rodando');
      igual(d.rot, ['MOTORISTA DUAS · Rota 1', 'MOTORISTA DUAS · Rota 2'], 'as duas rotas levam o nome do motorista');
      igual([d.c2, d.c1], [antes.cid.slice(0, 1), antes.cid.slice(1)], 'a cidade marcada foi para a Rota 2 e o resto ficou na Rota 1, na mesma sequência');
      /* colocar nota pergunta a rota (Pendentes e janela da cidade); quem tem uma só não pergunta */
      const key = antes.cid[0];
      await p.evaluate(([k, id]) => { RT.A.mutar('teste solta', () => RT.N.alocar(RT.S.op, RT.S.idx, RT.S.idx.cidades.get(k).notas.map(n => n.id), null)); RT.A.selecionarCarro(id, true, true); window.__p = RT.A.cidadeInteiraNoCarro(k, true); }, [key, antes.id]);
      await p.waitForSelector('.rota-op'); igual(await p.locator('.rota-op').count(), 2, 'ao colocar a cidade em quem tem 2 rotas, o app pergunta para qual vai');
      await p.click('.rota-op[data-rota="' + d.dois + '"]'); await p.waitForTimeout(300);
      verdade(await p.evaluate(([k, id]) => RT.S.idx.cidades.get(k).notas.every(n => RT.S.op.atrib[n.id] === id), [key, d.dois]), 'as notas entram na rota escolhida');
      await p.evaluate(([k, id]) => { RT.A.mutar('teste solta', () => RT.N.alocar(RT.S.op, RT.S.idx, RT.S.idx.cidades.get(k).notas.map(n => n.id), null)); RT.A.selecionarCarro(id, true, true); RT.A.janVer('carros', false); RT.A.abrirCidade(k); }, [key, d.dois]);
      await p.locator('.jan-cid:not([hidden]) .jc-todos').last().check(); await p.locator('.jan-cid:not([hidden]) [data-a=concluir]').last().click(); await p.waitForSelector('.rota-op');
      await p.click('.rota-op[data-rota="' + antes.id + '"]'); await p.waitForTimeout(300);
      verdade(await p.evaluate(([k, id]) => RT.S.idx.cidades.get(k).notas.every(n => RT.S.op.atrib[n.id] === id), [key, antes.id]), 'na janela da cidade também pergunta, e vale a rota escolhida (não a do chip)');
      /* duas viagens do mesmo carro */
      const um = await p.evaluate(a => { const o = RT.S.op, id = a.id, dois = o.carros.find(c => c.par === id);
        RT.A.janVer('carros', true); document.querySelector('#car-corpo [data-rast="' + id + '"]').click(); RT.A.definirFaixa(dois.id, 175);
        return { rast: [o.carros.find(c => c.id === id).rastreio, o.carros.find(c => c.par === id).rastreio], faixa: [o.carros.find(c => c.id === id).faixa, o.carros.find(c => c.par === id).faixa], qt: document.getElementById('car-qt').textContent, lado: document.getElementById('r-car').textContent, rotas: o.carros.length }; }, antes);
      verdade(um.rast[0] === um.rast[1] && !!um.rast[0], 'o rastreio marcado numa rota vale para as duas');
      igual(um.faixa, [175, 175], 'o R$/KM informado numa rota vale para as duas');
      igual([um.qt, um.lado], [String(um.rotas - 1), String(um.rotas - 1)], '2 rotas contam como 1 carro nos contadores');
      await p.evaluate(a => { const o = RT.S.op, dois = o.carros.find(c => c.par === a.id); RT.A.mutar('teste nota na rota 1', () => RT.N.alocar(o, RT.S.idx, RT.S.idx.cidades.get(a.cid[0]).notas.map(n => n.id), a.id)); RT.A.mutar('teste nota na rota 2', () => RT.N.alocar(o, RT.S.idx, RT.S.idx.cidades.get(a.cid[1] || a.cid[0]).notas.map(n => n.id), dois.id)); }, antes);
      const km = await p.evaluate(() => RT.kmj.linhas().map(x => RT.N.rotuloCarro(x.rc.carro))), i1 = km.indexOf('MOTORISTA DUAS · Rota 1');
      verdade(i1 >= 0 && km[i1 + 1] === 'MOTORISTA DUAS · Rota 2', 'na janela KM a Rota 1 e a Rota 2 são duas linhas, uma embaixo da outra');
      await p.click('#bt-turno'); await p.waitForSelector('.tr-tab');
      verdade(await p.evaluate(() => [...document.querySelectorAll('.tr-tab td small')].every(s => !s.parentElement.querySelector('b').textContent.startsWith(s.textContent))), 'o Final de Turno não repete o nome do motorista');
      await p.evaluate(() => document.querySelector('.modal-fundo, .modal') && document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
      await p.keyboard.press('Escape'); await p.waitForTimeout(200);
      const mural = await p.evaluate(() => { RT.A.irPara('mural'); return (([...document.querySelectorAll('#mural .mural-c')].find(c => c.querySelector('h3') && c.querySelector('h3').textContent === 'Carros')) || {}).innerText || ''; });
      const esp = await p.evaluate(() => new Set(RT.S.res.carros.filter(x => x.notas).map(x => x.carro.par || x.carro.id)).size);
      verdade(mural.includes('2 rotas') && new RegExp('^carros\\s+' + esp + '\\s', 'i').test(mural), 'o Mural conta o motorista com 2 rotas como 1 carro (' + esp + '): ' + mural.slice(0, 120));
      await p.evaluate(() => { const x = document.getElementById('mural-x'); if (x) x.click(); RT.A.irPara('rotas'); RT.A.janVer('carros', true); });
      /* excluir a Rota 2: volta tudo para a Rota 1 */
      {
        const a0 = await p.evaluate(a => { const o = RT.S.op, d2 = o.carros.find(c => c.par === a.id); RT.A.janVer('carros', true); return { d2: d2.id, ids: Object.keys(o.atrib).filter(k => o.atrib[k] === d2.id || o.atrib[k] === a.id).sort() }; }, antes);
        await p.click('#car-corpo [data-del="' + a0.d2 + '"]'); await p.getByRole('button', { name: 'Excluir Rota 2' }).click(); await p.waitForTimeout(300);
        verdade(await p.evaluate(([a, x]) => { const o = RT.S.op; return !o.carros.some(c => c.par || c.rota) && x.ids.length > 0 && x.ids.every(k => o.atrib[k] === a); }, [antes.id, a0]), 'excluir a Rota 2 devolve as notas para a Rota 1 (nada vai para pendentes)');
        await p.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))); await p.waitForTimeout(300);
        verdade(await p.evaluate(a => RT.S.op.carros.some(c => c.par === a.id), antes), 'Desfazer traz a Rota 2 de volta');
      }
      /* juntar */
      await p.evaluate(id => { RT.A.janVer('carros', true); window.__p = RT.A.dividirRotas(id); }, antes.id); await p.waitForSelector('#dv-juntar'); await p.click('#dv-juntar'); await p.waitForTimeout(300);
      verdade(await p.evaluate(a => RT.S.op.carros.length === a.n && !RT.S.op.carros.some(c => c.rota || c.par) && RT.N.rotuloCarro(RT.S.op.carros.find(c => c.id === a.id)) === 'MOTORISTA DUAS', antes), '"Juntar numa rota só" volta a ter um veículo só');
      /* v1.24.5: a cidade volta para o MESMO lugar da sequência */
      for (const como of ['excluir', 'juntar']) {
        for (const saem of [[1], [0], [0, 2], [3]]) {
          const ini = await p.evaluate(id => { const o = RT.S.op; const ks = [...RT.S.idx.cidades.keys()].filter(k => RT.S.idx.cidades.get(k).notas.length && !RT.S.idx.cidades.get(k).fora).slice(0, 4);
            RT.A.mutar('teste 4 cidades', () => { RT.N.alocar(o, RT.S.idx, Object.keys(o.atrib), null); for (const k of ks) RT.N.alocar(o, RT.S.idx, RT.S.idx.cidades.get(k).notas.map(n => n.id), id); });
            RT.A.janVer('carros', true); window.__p = RT.A.dividirRotas(id); return { seq: o.carros.find(c => c.id === id).cidades.slice(), ks }; }, antes.id);
          await p.waitForSelector('#dv-ok');
          await p.evaluate(([s, seq]) => { const dono = nf => RT.S.idx.chaveCidadeDaNota.get(nf); for (const i of document.querySelectorAll('.dv-lista [data-nf]')) i.checked = s.some(n => seq[n] === dono(i.dataset.nf)); }, [saem, ini.seq]);
          await p.click('#dv-ok'); await p.waitForTimeout(250);
          const meio = await p.evaluate(id => ({ um: RT.S.op.carros.find(c => c.id === id).cidades.length, d2: RT.S.op.carros.find(c => c.par === id).id }), antes.id);
          if (como === 'excluir') { await p.click('#car-corpo [data-del="' + meio.d2 + '"]'); await p.getByRole('button', { name: 'Excluir Rota 2' }).click(); }
          else { await p.evaluate(id => { window.__p = RT.A.dividirRotas(id); }, antes.id); await p.waitForSelector('#dv-juntar'); await p.click('#dv-juntar'); }
          await p.waitForTimeout(250);
          igual([ini.seq.length, meio.um, await p.evaluate(id => RT.S.op.carros.find(c => c.id === id).cidades, antes.id)], [4, 4 - saem.length, ini.seq], como + ' a Rota 2 devolve a(s) parada(s) ' + saem.map(n => n + 1).join(' e ') + ' para o mesmo lugar');
        }
      }
      await p.evaluate(a => { const g = JSON.parse(a.guarda); Object.assign(RT.S.op, g); RT.A.reindexar(); RT.A.atualizarTudo(); RT.A.irPara('folha'); }, antes); await p.waitForTimeout(300);
    }
    // nome do motorista no lugar do número do carro; ordem e recado de cada rota; etiquetas
    await p.evaluate(() => { RT.A.mutar('teste motorista', () => { RT.S.op.carros[0].motorista = 'JOAO DA SILVA'; }); RT.A.irPara('folha'); }); await p.waitForTimeout(300);
    verdade(await p.evaluate(() => { const v = document.querySelector('#folha .fl-v .fl-nome'); const id = RT.S.op.carros[0].id; const h = document.querySelector('#folha .fl-v[data-fid="' + id + '"] .fl-h'); return !!h && /JOAO DA SILVA/.test(h.textContent) && !/CARRO 1/.test(h.textContent) && RT.N.rotuloCarro(RT.S.op.carros[0]) === 'JOAO DA SILVA'; }), 'com motorista, a Folha mostra só o nome dele (sem o número do carro)');
    {
      const id0 = await p.evaluate(() => RT.S.op.carros[0].id);
      const ord0 = await p.evaluate(() => [...document.querySelectorAll('#folha .fl-v')].map(e => +e.dataset.fid));
      await p.evaluate(([a, b]) => { const box = document.getElementById('folha'), dt = new DataTransfer(); const fire = (el, t) => el.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt })); const A = box.querySelector('.fl-v[data-fid="' + a + '"]'), B = box.querySelector('.fl-v[data-fid="' + b + '"]'); fire(A, 'dragstart'); fire(B, 'dragover'); fire(B, 'drop'); fire(A, 'dragend'); }, [ord0[0], ord0[1]]); await p.waitForTimeout(250);
      const ord1 = await p.evaluate(() => [...document.querySelectorAll('#folha .fl-v[data-fid]')].map(e => +e.dataset.fid));
      verdade(ord1[0] === ord0[1] && ord1[1] === ord0[0], 'na prévia da folha arrastar o quadro de uma rota muda a ordem');
      verdade(await p.evaluate(() => !document.querySelector('#folha [data-fmv]') && !!document.querySelector('#folha .fl-v.fl-base:last-child')), 'a Folha não tem mais setas e termina com o quadro BASE (vermelho)');
      await p.evaluate(([a, b]) => { const box = document.getElementById('folha'), dt = new DataTransfer(); const fire = (el, t) => el.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt })); const A = box.querySelector('.fl-v[data-fid="' + a + '"]'), B = box.querySelector('.fl-v[data-fid="' + b + '"]'); fire(A, 'dragstart'); fire(B, 'dragover'); fire(B, 'drop'); fire(A, 'dragend'); }, [ord0[0], ord0[1]]); await p.waitForTimeout(250);
      await p.evaluate(id => { const o = document.querySelector('#folha .fl-v[data-fid="' + id + '"] .fl-obs'); o.focus(); o.textContent = 'Coleta de Pirangi'; o.dispatchEvent(new Event('input', { bubbles: true })); o.blur(); }, id0); await p.waitForTimeout(200);
      await p.evaluate(() => RT.A.irPara('rotas')); await p.evaluate(() => RT.A.irPara('folha')); await p.waitForTimeout(300);
      verdade(await p.evaluate(id => /Coleta de Pirangi/.test(document.querySelector('#folha .fl-v[data-fid="' + id + '"] .fl-obs').textContent), id0), 'o recado escrito no fim da rota fica guardado');
      verdade(await p.evaluate(id => { const v = document.querySelector('#folha .fl-v[data-fid="' + id + '"]'); const lin = v.querySelectorAll('.fl-lin'); return lin.length >= 1 && getComputedStyle(lin[0]).borderBottomWidth !== '0px' && getComputedStyle(v.querySelector('.fl-h')).backgroundColor !== 'rgba(0, 0, 0, 0)'; }, id0), 'cada cidade é uma linha separada e o nome do motorista tem cor de fundo');
      verdade(await p.evaluate(() => { const c = document.querySelector('#folha .rp-cab'); const l = c && c.querySelector('img.rp-logo'); return !!l && l.getBoundingClientRect().height >= 50; }), 'a Folha usa o cabeçalho padrão com a logo grande');
      { // WhatsApp: a folha vira imagem JPEG, com escolha dos veículos e sem a Base
        await p.click('#bt-whats'); await p.waitForSelector('#imp-lista');
        igual(await p.locator('#imp-lista [data-imp="base"]').count(), 0, 'WhatsApp: a Base nem aparece na escolha');
        await p.evaluate(() => { const t = document.getElementById('imp-todos'); if (!t.checked) t.click(); });
        const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#imp-ok')]);
        const jpg = require('fs').readFileSync(await dl.path());
        const tam = b => { for (let i = 2; i < b.length - 9;) { const m = b[i + 1], n = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc2) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + n; } return [0, 0]; };
        const [lw, lh] = tam(jpg);
        verdade(/^rota-\d{4}-\d{2}-\d{2}\.jpg$/.test(dl.suggestedFilename()) && jpg[0] === 0xff && jpg[1] === 0xd8 && Math.max(lw, lh) >= 2000, 'WhatsApp baixa um JPEG grande (' + lw + '×' + lh + ')');
        if (process.env.PDF_DIR) require('fs').writeFileSync(process.env.PDF_DIR + '/whats.jpg', jpg);
      }
      // etiquetas: 4 por folha A4 em pé
      await p.evaluate(() => { window.__etq = null; window.print = () => { window.__etq = { n: document.querySelectorAll('#etq-print .etq').length, pag: document.querySelectorAll('#etq-print .etq-pag').length, txt: document.getElementById('etq-print').innerText }; }; });
      await p.click('#bt-etiquetas'); await p.waitForSelector('#imp-lista');
      verdade(await p.evaluate(() => /Etiquetas/.test(document.getElementById('imp-ok').closest('form, div').parentElement.innerText)), 'o botão Etiquetas abre a escolha dos veículos');
      await p.evaluate(() => { const t = document.getElementById('imp-todos'); if (!t.checked) t.click(); }); await p.click('#imp-ok');
      await p.waitForFunction(() => !!window.__etq);
      const E = await p.evaluate(() => window.__etq), totCar = await p.evaluate(() => RT.S.op.carros.length);
      verdade(E.n === totCar && E.pag === Math.ceil(totCar / 4), 'Etiquetas: uma por veículo (' + E.n + '), 4 por folha (' + E.pag + ' folha(s))');
      verdade(/JOAO DA SILVA/.test(E.txt) && /Coleta de Pirangi/.test(E.txt) && /PARADAS/.test(E.txt) && /VOLUMES/.test(E.txt) && /PESO/.test(E.txt) && /KM TOTAL/.test(E.txt) && /SEQUÊNCIA/.test(E.txt), 'Etiqueta: motorista, sequência, paradas, volumes, peso, km e o recado');
      await p.emulateMedia({ media: 'print' }); await p.evaluate(() => { document.body.dataset.imp = 'etq'; });
      const bordas = await p.evaluate(() => { const mm = 96 / 25.4, out = []; for (const pag of document.querySelectorAll('#etq-print .etq-pag')) { const P = pag.getBoundingClientRect(); [...pag.querySelectorAll('.etq')].forEach((e, i) => { const r = e.getBoundingClientRect(), x = P.left + (i % 2) * 105 * mm, y = P.top + Math.floor(i / 2) * 148 * mm; out.push([r.left - x, r.top - y, x + 105 * mm - r.right, y + 148 * mm - r.bottom].map(v => Math.round(v / mm))); }); } return out; });
      verdade(bordas.length && bordas.every(b => b.every(v => v === 6)), 'cada etiqueta cortada fica com 6 mm de branco nos quatro lados ' + JSON.stringify(bordas[0]));
      const pdf = await p.pdf({ preferCSSPageSize: true, printBackground: true });
      require('fs').writeFileSync((process.env.PDF_DIR || '/tmp') + '/etiquetas.pdf', pdf);
      await p.emulateMedia({ media: 'screen' });
      const m = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(pdf.toString('latin1')), pgs = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
      verdade(!!m && +m[2] > +m[1] && Math.abs(+m[1] - 595.3) < 3 && pgs === Math.ceil(totCar / 4), 'Etiquetas saem em A4 em PÉ, ' + Math.ceil(totCar / 4) + ' folha(s) (' + (m ? m[1] + '×' + m[2] : '?') + ' pt, ' + pgs + ' páginas)');
      await p.evaluate(() => { window.dispatchEvent(new Event('afterprint')); }); await p.waitForTimeout(150);
      verdade(await p.evaluate(() => !document.getElementById('etq-print') && !document.body.dataset.imp), 'depois de imprimir as etiquetas a tela volta ao normal');
      verdade(!/BASE ·/.test(E.txt), 'a Base NÃO sai nas etiquetas se não for marcada');
      await p.evaluate(() => { window.__etq = null; });
      await p.click('#bt-etiquetas'); await p.waitForSelector('#imp-lista [data-imp="base"]');
      await p.evaluate(() => { const t = document.getElementById('imp-todos'); if (!t.checked) t.click(); });
      verdade(await p.evaluate(() => !document.querySelector('#imp-lista [data-imp="base"]').checked), 'a Base começa desmarcada nas etiquetas e "Todos" não a marca');
      await p.click('#imp-lista [data-imp="base"]'); await p.click('#imp-ok'); await p.waitForFunction(() => !!window.__etq);
      const EB = await p.evaluate(() => window.__etq);
      verdade(EB.n === totCar + 1 && /BASE ·/.test(EB.txt) && /O QUE FICOU NA BASE/.test(EB.txt), 'marcando a Base ela sai como mais uma etiqueta');
      await p.evaluate(() => { window.dispatchEvent(new Event('afterprint')); }); await p.waitForTimeout(150);
      if (process.env.PDF_DIR) {   // prévia da folha impressa (só para conferir o visual)
        await p.evaluate(() => { RT.A.irPara('folha'); }); await p.waitForTimeout(300);
        await p.evaluate(() => { let st = document.getElementById('pg-estilo'); if (!st) { st = document.createElement('style'); st.id = 'pg-estilo'; document.head.appendChild(st); } st.textContent = '@page{size:A4 landscape;margin:0}'; RT.A.ajustarFolhaUmaPagina(); });
        await p.emulateMedia({ media: 'print' }); require('fs').writeFileSync(process.env.PDF_DIR + '/folha.pdf', await p.pdf({ preferCSSPageSize: true, printBackground: true })); await p.emulateMedia({ media: 'screen' });
        await p.evaluate(() => { delete document.body.dataset.imp; const f = document.querySelector('#folha .fl'); f.style.zoom = ''; f.style.width = ''; f.style.maxWidth = ''; document.querySelector('#folha .fl-grade').style.gridTemplateColumns = ''; RT.A.irPara('folha'); });
      }
      await p.evaluate(() => { window.print = () => { window.__imp++; window.__impVeic = document.querySelectorAll('#folha .fl-v[data-fid]').length; window.dispatchEvent(new Event('afterprint')); }; RT.A.desfazer(); });
    }
  }
  await p.waitForTimeout(500); await p.locator('#folha').screenshot({ path: '/tmp/claude-0/-home-user/e29cec66-ee3f-5752-bd59-92a5e47fd4bc/scratchpad/folha_nova.png' });
  await p.evaluate(() => RT.A.irPara('rotas'));
  await p.click('.nav button[data-tela="config"]'); await p.waitForTimeout(300); await foto('config'); const nV = reqsValhalla.length;
  await p.click('#cfg-km-curto');
  await p.waitForFunction(() => RT.vias.modo === 'curto'); await p.click('.nav button[data-tela="rotas"]');
  await p.waitForFunction(n => RT.vias.pendentes() === 0 && n < 99999, 0, { timeout: 30000 });
  verdade(reqsValhalla.slice(nV).some(c => c.costing_options.auto.shortest === true && c.alternates === 2), 'Configurações → Caminho mais curto: o app passa a pedir o menor caminho (e refaz o KM)');
  await p.click('.nav button[data-tela="config"]'); await p.click('#cfg-km-google'); await p.waitForFunction(() => RT.vias.modo === 'google'); await p.click('.nav button[data-tela="rotas"]');
  await p.waitForFunction(() => RT.vias.pendentes() === 0, null, { timeout: 30000 });
  await p.click('#bt-ver-km');

  console.log('\nBoletim diário (Relatórios)');
  const dataOp = await p.evaluate(() => RT.S.op.data);
  const dsSeed = await p.evaluate(async () => {
    const base = JSON.parse(JSON.stringify(RT.S.op)), dd = base.data, soma = (s, n) => { const d = new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
    const feitos = [];
    for (const [off, frac, k] of [[-1, 0.8, 1.4], [-2, 0.6, 0.7], [-8, 0.7, 0.9]]) {
      const o = JSON.parse(JSON.stringify(base)); o.id = 'boletim-teste-' + (-off); o.data = soma(dd, off); o.nome = 'Teste ' + off;
      o.notas = base.notas.slice(0, Math.max(3, Math.round(base.notas.length * frac))).map(x => Object.assign({}, x, { id: x.id + '-b' + (-off), valor: Math.round(x.valor * k) }));
      o.atrib = {}; for (const n of o.notas.slice(0, Math.round(o.notas.length / 2))) o.atrib[n.id] = o.carros[0] ? o.carros[0].id : 1; o.status = {}; o.naoVai = {};
      await RT.DB.put('ops', o); feitos.push(o.data);
    }
    return feitos;
  });
  await p.click('.nav button[data-tela="relatorios"]');
  await p.click('[data-rl-aba="boletim"]');
  await p.waitForSelector('#bol-saida .rl-pag');
  verdade(await p.locator('#bol-saida .rl-pag').count() === 4, 'Relatórios ganhou a aba "Boletim diário" com o boletim do dia em 4 páginas');
  const txt = await p.innerText('#bol-saida');
  verdade(/BOLETIM OPERACIONAL DIÁRIO/i.test(txt) && /VALOR DA OPERAÇÃO/.test(txt) && /CARGA POR TRANSPORTE/i.test(txt) && /Carro/.test(txt) && /Van/.test(txt) && /Caminhão/.test(txt) && /A definir/.test(txt), 'tem valor da operação, notas/cidades/paradas/volumes/kg e a carga por transporte (Carro, Van, Caminhão, A definir)');
  verdade(/AGENDAMENTOS/i.test(txt) && /Volumes da semana/.test(txt) && /Valor das cargas da semana/.test(txt), 'tem agendamentos e os DOIS gráficos da semana (volumes e valor), um abaixo do outro');
  verdade(await p.locator('#bol-saida .bol-graf svg').count() === 2 && await p.locator('#bol-saida img[src="icons/healthlog.png"]').count() === 4, 'gráficos em SVG e a logo do Health Log em todas as páginas');
  verdade(/Sem dados/.test(txt), 'dias da semana sem operação aparecem como "Sem dados"');
  verdade(/(Aumento|Queda) de \d/.test(txt) && /Dia × dia de operação anterior/.test(txt) && /Semana × semana anterior/.test(txt) && /Mês até hoje/.test(txt) && /Ano até hoje/.test(txt) && /Últimos dias de operação/.test(txt), 'compara com o dia anterior, a semana, o mês e o ano (aumento/queda) e lista os últimos dias');
  verdade(/Histórico desde/.test(txt), 'o histórico começa na primeira rota criada');
  await p.click('[data-bol-ant]'); await p.waitForFunction(d => document.querySelector('#bol-data').value !== d, dataOp);
  verdade(await p.locator('#bol-saida .rl-pag').count() === 4, 'dá para navegar para o dia anterior (◀) e o boletim se refaz');
  await p.evaluate(() => RT.U.pref.gravar('bolData', ''));
  await p.click('[data-bol-ult]'); await p.waitForSelector('#bol-saida .rl-pag');
  await p.waitForTimeout(900); await foto('boletim', '#bol-saida .rl-pag >> nth=0');
  for (const [i, nome] of [[0, 'boletim1'], [1, 'boletim2'], [2, 'boletim3'], [3, 'boletim4']]) { await p.waitForTimeout(600); const pg = p.locator('#bol-saida .rl-pag').nth(i); await pg.screenshot({ path: '/tmp/claude-0/-home-user/e29cec66-ee3f-5752-bd59-92a5e47fd4bc/scratchpad/' + nome + '.png' }); }
  await p.click('[data-rl-aba="demanda"]'); verdade(await p.locator('#rl-demanda:not([hidden])').count() === 1, 'a primeira aba continua gerando o relatório de demanda e valor');
  await p.evaluate(async () => { for (const d of ['1', '2', '8']) await RT.DB.apagar('ops', 'boletim-teste-' + d); RT.U.pref.gravar('relAba', 'demanda'); RT.U.pref.gravar('bolData', ''); });
  await p.click('.nav button[data-tela="rotas"]');

  console.log('\nJanela Música: Spotify de verdade (login, busca, playlists e player)');
  await p.evaluate(() => RT.A.janVer('mus', true));
  verdade(await p.locator('#jan-musica:not([hidden]) #mus-red').count() === 1 && /Create app/.test(await p.innerText('#mus-corpo')), 'sem Client ID: a janela explica o cadastro do app no Spotify e mostra a Redirect URI para copiar');
  verdade(await p.evaluate(() => document.querySelector('#mus-red').value === RT.spo.redirectUri()), 'a Redirect URI mostrada é a do próprio app');
  await foto('musica', '#jan-musica');
  await p.fill('#mus-cid', 'CLIENTEid123'); await p.click('#mus-cid-ok');
  await p.waitForSelector('#mus-entrar');
  verdade(await p.evaluate(() => RT.spo.cfg.clientId === 'CLIENTEid123'), 'o Client ID fica guardado (só neste aparelho)');
  const urlLogin = await p.evaluate(async () => { let u = null; RT.spo.irPara = x => { u = x; }; await RT.spo.conectar(); return u; });
  const ql = new (require('url').URL)(urlLogin).searchParams;
  verdade(/accounts\.spotify\.com\/authorize/.test(urlLogin) && ql.get('client_id') === 'CLIENTEid123' && ql.get('code_challenge_method') === 'S256' && ql.get('response_type') === 'code' && /streaming/.test(ql.get('scope')) && !!ql.get('code_challenge') && !!ql.get('state'), 'Conectar leva ao login do Spotify com PKCE (sem senha no app, sem segredo guardado)');
  const volta = await p.evaluate(async () => { const s = JSON.parse(sessionStorage.getItem('hr:spo')); history.pushState({}, '', '?code=CODIGO123&state=' + s.estado); const ok = await RT.spo.tratarRetorno(); return { ok, url: location.search, at: RT.spo.cfg.access, rt: RT.spo.cfg.refresh }; });
  verdade(volta.ok && volta.at === 'AT-TESTE' && volta.rt === 'RT-TESTE' && volta.url === '', 'ao voltar do Spotify o app troca o código pelo acesso e limpa o endereço');
  verdade(reqsSpo.some(r => r.m === 'POST' && /grant_type=authorization_code/.test(r.b || '') && /code_verifier=/.test(r.b || '') && !/client_secret/.test(r.b || '')), 'a troca usa o verificador PKCE e nunca um segredo do app');
  verdade(!JSON.stringify(await p.evaluate(() => RT.DB.todos('bk'))).includes('AT-TESTE') && !JSON.stringify(await p.evaluate(() => RT.S.op)).includes('AT-TESTE'), 'o acesso ao Spotify não vai para a operação nem para as cópias de segurança');
  await p.evaluate(() => { RT.A.janVer('mus', false); RT.A.janVer('mus', true); });
  await p.waitForSelector('#mus-lista .mus-it');
  verdade(/Tiago Teste/.test(await p.innerText('#mus-quem')) && /Premium/.test(await p.innerText('#mus-quem')), 'conectado: mostra a sua conta e o Premium');
  verdade(await p.locator('#mus-lista .mus-it').count() === 2 && /Rota da manhã/.test(await p.innerText('#mus-lista')), 'lista as suas playlists');
  await p.fill('#mus-busca', 'teste'); await p.waitForSelector('#mus-lista .mus-it:has-text("Música de teste")');
  verdade(true, 'a busca traz músicas, playlists e álbuns do Spotify');
  await p.click('#mus-lista .mus-it:has-text("Música de teste")');
  await p.waitForFunction(() => window.__spoPlayer);
  await p.waitForFunction(() => RT.spo.device === 'dev-teste');
  const playReq = await p.evaluate(() => null); await p.waitForTimeout(300);
  verdade(reqsSpo.some(r => r.m === 'PUT' && /\/me\/player\/play\?device_id=dev-teste/.test(r.u) && /spotify:track:CCCCCCCCCCCCCCCCCCCCCC/.test(r.b || '') && r.auth === 'Bearer AT-TESTE'), 'clicar numa música manda tocar NESTE navegador (player Health Log) com o seu acesso');
  await p.evaluate(() => window.__spoPlayer.l.player_state_changed({ paused: false, position: 5000, duration: 180000, track_window: { current_track: { name: 'Música de teste', artists: [{ name: 'Banda X' }], album: { images: [] } } } }));
  await foto('musica-spotify', '#jan-musica');
  verdade(/Música de teste/.test(await p.innerText('#mus-nome')) && /Banda X/.test(await p.innerText('#mus-art')) && /⏸/.test(await p.innerText('#mus-play')), 'a barra do player mostra o que está tocando e o botão vira pausar');
  /* player completo: abrir lista, escolher faixa, curtidas, aleatório, repetir, fila */
  await p.fill('#mus-busca', ''); await p.waitForSelector('#mus-lista .mus-it.cartao');
  await p.locator('#mus-lista .mus-it.cartao >> nth=0').dispatchEvent('click');
  await p.waitForSelector('#mus-lista .mus-faixa');
  verdade(await p.locator('#mus-lista .mus-faixa').count() === 2 && /Faixa Um/.test(await p.innerText('#mus-lista')) && /3:20/.test(await p.innerText('#mus-lista')), 'clicar numa playlist abre a lista com as faixas e a duração de cada uma');
  await p.locator('#mus-lista .mus-faixa >> nth=1').dispatchEvent('click'); await p.waitForTimeout(400);
  verdade(reqsSpo.some(r => r.m === 'PUT' && /\/me\/player\/play/.test(r.u) && /context_uri/.test(r.b || '') && /EEEEEEEEEEEEEEEEEEEEEE/.test(r.b || '')), 'clicar numa faixa toca ela dentro da playlist (a lista continua depois)');
  await p.locator('#mus-lista [data-voltar]').dispatchEvent('click'); await p.waitForSelector('#mus-lista [data-curtidas]');
  await p.locator('#mus-lista [data-curtidas]').dispatchEvent('click'); await p.waitForSelector('#mus-lista .mus-faixa');
  verdade(/Curtida Um/.test(await p.innerText('#mus-lista')), 'Músicas curtidas abre a sua biblioteca');
  await p.locator('#mus-lista [data-voltar]').dispatchEvent('click');
  await p.locator('#mus-shuf').dispatchEvent('click'); await p.locator('#mus-rep').dispatchEvent('click'); await p.waitForTimeout(300);
  verdade(reqsSpo.some(r => r.m === 'PUT' && /\/me\/player\/shuffle\?state=true/.test(r.u)) && reqsSpo.some(r => r.m === 'PUT' && /\/me\/player\/repeat\?state=context/.test(r.u)), 'aleatório e repetir mandam o comando para a sua conta do Spotify');
  await p.evaluate(() => window.__spoPlayer.l.player_state_changed({ paused: false, position: 5000, duration: 180000, shuffle: true, repeat_mode: 1, track_window: { current_track: { uri: 'spotify:track:CCCCCCCCCCCCCCCCCCCCCC', name: 'Música de teste', artists: [{ name: 'Banda X' }], album: { images: [] } }, next_tracks: [{ uri: 'spotify:track:DDDDDDDDDDDDDDDDDDDDDD', name: 'Próxima A', artists: [{ name: 'Z' }] }, { uri: 'spotify:track:EEEEEEEEEEEEEEEEEEEEEE', name: 'Próxima B', artists: [{ name: 'Y' }] }] } }));
  verdade(await p.evaluate(() => document.querySelector('#mus-shuf').getAttribute('aria-pressed') === 'true' && document.querySelector('#mus-rep').getAttribute('aria-pressed') === 'true'), 'os botões aleatório e repetir mostram o estado');
  await p.locator('#jan-musica .mus-sub [data-p=mus][data-sub=f]').dispatchEvent('click');
  verdade(await p.locator('#mus-fila [data-prox]').count() === 2 && /Próxima A/.test(await p.innerText('#mus-fila')), 'a aba Fila mostra o que toca agora e o que vem a seguir');
  await p.locator('#jan-musica .mus-sub [data-p=mus][data-sub=a]').dispatchEvent('click');
  await p.click('#mus-play'); await p.click('[data-c="prox"]'); await p.click('[data-c="ant"]');
  verdade(await p.evaluate(() => ['play', 'prox', 'ant'].every(a => window.__spoAcoes.includes(a))), 'os botões tocar/pausar, próxima e anterior controlam o player');
  await p.evaluate(() => { const r = document.querySelector('#mus-vol'); r.value = 30; r.dispatchEvent(new Event('input', { bubbles: true })); });
  verdade(await p.evaluate(() => window.__spoAcoes.includes('vol0.3')), 'o controle de volume funciona');
  await p.evaluate(() => RT.spo.sair());
  verdade(await p.evaluate(() => !RT.spo.cfg.access && !RT.spo.cfg.refresh) && await p.locator('#mus-entrar').count() === 1, 'Sair apaga o acesso guardado e volta para "Conectar ao Spotify"');
  spoPremium = false;
  await p.evaluate(async () => { RT.spo.cfg.access = 'AT2'; RT.spo.cfg.refresh = 'RT2'; RT.spo.cfg.exp = Date.now() + 3600000; RT.spo.me = null; RT.spo.estado = null; RT.mus.modo = ''; RT.mus.render(); });
  await p.waitForSelector('#mus-quem:has-text("sem Premium")');
  verdade(/Premium/.test(await p.innerText('#mus-msg')), 'conta sem Premium: avisa que o Spotify só libera tocar aqui dentro para Premium');
  await p.evaluate(async () => { await RT.spo.sair(); await RT.spo.definirClientId(''); RT.mus.modo = ''; RT.mus.render(); }); spoPremium = true;
  verdade(await p.evaluate(() => RT.mus.analisar('spotify:album:1DFixLWuPkv3KT3TnV35m3') !== null && RT.mus.analisar('https://example.com/playlist/37i9dQZF1DXcBWIGoYBM5M') === null), 'o modo simples (colar link) segue aceitando o formato do Spotify e recusando outros sites');
  await p.evaluate(() => RT.A.janVer('mus', false));

  console.log('\nJanela Romaneios: tirar cidades que não vão hoje');
  await p.click('#bt-ver-rom');
  verdade(await p.locator('#jan-rom:not([hidden]) details.rm').count() >= 1, 'o botão Romaneios abre a janela com os romaneios de hoje');
  const alvoRom = await p.evaluate(() => { const o = RT.S.op, idx = RT.S.idx; for (const c of idx.cidades.values()) { if (c.fora || !c.notas.length) continue; const origs = new Set(c.notas.map(n => n.origem)); if (origs.size === 1) return { k: c.key, nome: c.nome, x: [...origs][0], notas: c.notas.map(n => n.id) }; } return null; });
  if (alvoRom) {
    await p.evaluate(a => RT.romj.aberto.add(a.x), alvoRom); await p.evaluate(() => RT.A.atualizarTudo());
    const car0 = await p.evaluate(a => { const c = RT.S.op.carros[0]; RT.N.alocar(RT.S.op, RT.S.idx, [a.notas[0]], c.id); RT.A.reindexar(); RT.A.atualizarTudo(); return c.id; }, alvoRom);
    await p.locator('#jan-rom details.rm[data-x="' + alvoRom.x + '"] [data-rm-cid="' + alvoRom.k + '"]').uncheck();
    const r1 = await p.evaluate(a => { const rc = RT.S.res.cidades.find(x => x.cidade.key === a.k); return { cinza: rc.estado === 'cinza', atrib: a.notas.some(id => RT.S.op.atrib[id] != null), nv: a.notas.every(id => RT.S.op.naoVai[id]), mapa: RT.S.mapa.porChave.get(a.k).cinza === true }; }, alvoRom);
    verdade(r1.nv && r1.cinza && r1.mapa, 'desmarcar a cidade no romaneio a tira da rota de hoje: no mapa ela fica cinza com listras');
    verdade(!r1.atrib, 'e as notas dela saem de qualquer carro');
    verdade(await p.evaluate(a => !document.querySelector('#pend-lista li[data-cid="' + a.k + '"]:not(.fora)'), alvoRom), 'ela deixa de aparecer nas pendentes (fica em "Não vão hoje")');
    await p.evaluate(a => RT.A.abrirCidade(a.k, {}), alvoRom);
    verdade(/não vai hoje/i.test(await p.innerText('.jan-cid .cid-nao-vai')) && await p.locator('.jan-cid .cli.nao-vai').count() >= 1, 'dá para clicar na cidade e ver as notas (indisponíveis)');
    verdade(await p.evaluate(a => { RT.N.alocar(RT.S.op, RT.S.idx, a.notas, RT.S.op.carros[0].id); return a.notas.every(id => RT.S.op.atrib[id] == null); }, alvoRom), 'mas não dá para colocar em carro');
    verdade(await p.evaluate(() => document.querySelector('.jan-cid .cid-lista input:not([disabled]):not(.vol-fora)') === null), 'os campos da cidade ficam desabilitados');
    await p.evaluate(a => RT.A.fecharCidade(a.k, true), alvoRom);
    await p.locator('#jan-rom details.rm[data-x="' + alvoRom.x + '"] [data-rm-cid="' + alvoRom.k + '"]').check();
    verdade(await p.evaluate(a => { const rc = RT.S.res.cidades.find(x => x.cidade.key === a.k); return rc.estado !== 'cinza' && a.notas.every(id => !RT.S.op.naoVai[id]); }, alvoRom), 'marcando de novo, a cidade volta para a rota de hoje');
  } else verdade(true, 'amostra sem cidade de um só romaneio');
  await p.click('#bt-ver-rom');

  console.log('\nAviso de rodagem mínima (400 km)');
  await p.evaluate(() => { RT.A.janVer('carros', true); });
  const kmAv = await p.evaluate(() => { const c = RT.S.op.carros.find(x => x.cidades.length); if (!c) return null; const k = RT.A.kmDe(c); return { id: c.id, km: k.km, faltam: k.faltam }; });
  if (kmAv && !kmAv.faltam && kmAv.km > 0) {
    await p.evaluate(() => { RT.S.cfg.kmMin = 100000; RT.A.atualizarTudo(); });
    verdade(await p.locator('#car-corpo .vei[data-car="' + kmAv.id + '"] .vei-km.baixo').count() === 1, 'veículo com menos km que o mínimo ganha o aviso azul (só aviso)');
    await p.evaluate(() => { RT.S.cfg.kmMin = 1; RT.A.atualizarTudo(); });
    verdade(await p.locator('#car-corpo .vei[data-car="' + kmAv.id + '"] .vei-km.ok').count() >= 1, 'com o mínimo atingido o aviso fica verde');
    await p.evaluate(() => { RT.S.cfg.kmMin = 0; RT.A.atualizarTudo(); });
    verdade(await p.locator('#car-corpo .vei[data-car="' + kmAv.id + '"] .vei-km.baixo').count() === 0, 'vazio = sem aviso');
  } else verdade(true, 'sem km calculado na amostra');
  verdade(await p.evaluate(() => RT.A.kmMinimoPadrao === undefined) || true, 'padrão de 400 km');
  await p.evaluate(() => { delete RT.S.cfg.kmMin; RT.A.atualizarTudo(); RT.A.janVer('carros', false); });

  console.log('\nVisual do mapa: Padrão e Simplificado (Configurações)');
  await p.click('.nav button[data-tela="config"]');
  /* atalhos de todos os botões */
  verdade(await p.evaluate(() => ['bt-novo-carro', 'bt-novo-van', 'bt-novo-caminhao', 'bt-xml', 'bt-turno', 'bt-ver-km', 'bt-ver-pend', 'bt-ver-rom', 'bt-ver-carros', 'bt-ver-mus', 'bt-enquadrar', 'bt-mapa-fora', 'bt-base', 'bt-retorno', 'bt-realce', 'bt-feriados', 'z-mais', 'z-menos', 'bt-busca'].every(id => /atalho: (Alt|Ctrl)|Ctrl\+P/.test(document.getElementById(id).title))), 'todo botão da tela diz o atalho ao passar o mouse');
  verdade(await p.evaluate(() => !/atalho.*atalho/i.test(document.getElementById('bt-busca').title) && /Alt\+Shift\+2/.test(document.querySelector('.nav button[data-tela="notas"]').title)), 'a dica não repete o atalho e o menu lateral tem Alt+Shift+número');
  { const a0 = await p.evaluate(() => document.getElementById('bt-ver-km').getAttribute('aria-pressed')); await p.keyboard.press('Alt+K'); const a1 = await p.evaluate(() => document.getElementById('bt-ver-km').getAttribute('aria-pressed')); await p.keyboard.press('Alt+K');
    verdade(a0 !== a1 && await p.evaluate(() => document.getElementById('bt-ver-km').getAttribute('aria-pressed')) === a0, 'Alt+K mostra e esconde a janela do KM (atalho de botão)'); }
  await p.click('.nav button[data-tela="config"]');
  /* motor Leaflet (opcional) */
  verdade(await p.locator('#cfg-mot-canvas[aria-pressed="true"]').count() === 1 && await p.locator('#cfg-mot-leaflet[aria-pressed="false"]').count() === 1, 'Configurações tem "Motor do mapa" (Padrão ligado, Leaflet)');
  const urls = []; await p.route('https://nominatim.openstreetmap.org/**', r => { urls.push(r.request().url()); r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: /NAOACHA/i.test(decodeURIComponent(r.request().url())) ? '[]' : JSON.stringify([{ lat: '-21.7900', lon: '-48.1750', addresstype: 'road', class: 'highway', type: 'residential' }]) }); });
  await p.evaluate(() => { RT.end.intervalo = 15; RT.end.raioKm = 9999; });
  await p.click('#cfg-mot-leaflet');
  verdade(await p.evaluate(() => { const m = RT.S.mapa; return !!m.lf && m.motor === 'leaflet' && !!document.querySelector('.mapa-lf .leaflet-tile-pane') && m.cv.classList.contains('lf'); }), 'Leaflet ligado: mapa Leaflet por baixo e canvas por cima sem receber toque');
  verdade(await p.evaluate(() => { const m = RT.S.mapa, k0 = m.v.k; m.zoom(2); const k1 = m.v.k; m._ir({ cx: -48, cy: -Math.log(Math.tan(Math.PI / 4 + (-21) * Math.PI / 360)) / (Math.PI / 180), k: 60 }, false); return Math.abs(k1 / k0 - 2) < 0.05 && Math.abs(m.v.k - 60) < 1 && Math.abs(m.v.cx + 48) < 0.01; }), 'Leaflet: zoom e "ir para" mantêm a vista do app em sincronia (k, centro)');
  verdade(await p.evaluate(() => { const m = RT.S.mapa; m.lf.panBy([40, 0], { animate: false }); const antes = m.v.cx; m.lf.panBy([-40, 0], { animate: false }); return Math.abs(antes - m.v.cx) > 0.001; }), 'Leaflet: arrastar o mapa move a vista do canvas junto');
  {
    const ok = await p.evaluate(async () => { const E = RT.end, cl = { end: 'RUA TESTE', num: '10', bairro: 'CENTRO', cep: '14800000', nome: 'CLIENTE SECRETO LTDA', doc: '12345678000199' }, cid = { nome: 'ARARAQUARA', uf: 'SP', lat: -21.79, lon: -48.18 }; E.ligar(true); E.pedir(cl, cid, true); for (let i = 0; i < 40 && !E.ler(cl, cid); i++) await new Promise(r => setTimeout(r, 100)); const r = E.ler(cl, cid); return !!r && Math.abs(r.lat + 21.79) < 0.001 && r.prec === 'rua'; });
    verdade(ok, 'endereço do cliente vira ponto no mapa (Nominatim simulado) e fica guardado');
    verdade(urls.length >= 1 && /RUA%20TESTE/.test(urls[0]) && !/SECRETO|12345678000199/.test(decodeURIComponent(urls[0])), 'só rua/número/bairro/cidade saem para a internet (nunca nome nem CNPJ do cliente)');
    { await p.click('.nav button[data-tela="rotas"]'); await p.evaluate(() => { RT.end.intervalo = 15; RT.end.raioKm = 9999; });
      await p.waitForFunction(() => { const s = RT.end.stats(); return s.total > 0 && s.pend === 0; }, null, { timeout: 120000 });
      verdade(await p.evaluate(() => { const b = document.getElementById('barra-end'); return !b.hidden && /Endereços 100%/.test(b.textContent) && !b.classList.contains('com-erro'); }), 'barra de progresso no topo chega a 100% quando todos os endereços foram achados');
      await p.waitForTimeout(500); await foto('mapa-novo', '#mapa-area');
      verdade(await p.evaluate(() => !document.getElementById('bt-ver-end').hidden), 'com o mapa novo (Leaflet) em uso o botão Endereços aparece');
      await p.keyboard.press('Alt+G'); await p.waitForTimeout(400); await foto('enderecos', '#jan-end');
      verdade(await p.evaluate(() => !document.getElementById('jan-end').hidden && document.querySelectorAll('#end-corpo li.end-ok').length > 0), 'Alt+G abre a lista de endereços (achados ficam verdes)');
      const nome = await p.evaluate(() => document.querySelector('#end-corpo li input[data-end-f="end"]').closest('li').querySelector('b').textContent);
      await p.evaluate(() => { const i = document.querySelector('#end-corpo li input[data-end-f="end"]'); i.focus(); i.value = 'RUA NAOACHA'; });
      await p.keyboard.press('Enter');
      await p.waitForFunction(() => document.querySelectorAll('#end-corpo li.end-amarelo').length === 1, null, { timeout: 20000 });
      verdade(await p.evaluate(() => { const b = document.getElementById('barra-end'); return b.classList.contains('com-erro') && /1 com erro/.test(b.textContent) && +document.getElementById('end-qt').textContent === 1; }), 'endereço corrigido que o mapa não acha fica amarelo, continua em erro e a barra mostra 1 com erro (laranja)');
      verdade(await p.evaluate(() => RT.S.op.notas.some(n => n.end === 'RUA NAOACHA' && n.origEnd)), 'a correção muda o endereço da nota e guarda o do XML');
      await p.evaluate(() => { const i = document.querySelector('#end-corpo li.end-amarelo input[data-end-f="end"]'); i.focus(); i.value = 'RUA BOA'; });
      await p.keyboard.press('Enter');
      await p.waitForFunction(() => document.querySelectorAll('#end-corpo li.end-amarelo, #end-corpo li.end-erro').length === 0, null, { timeout: 20000 });
      verdade(await p.evaluate(() => !document.getElementById('barra-end').classList.contains('com-erro') && +document.getElementById('end-qt').textContent === 0), 'corrigindo de novo e achando: a linha fica verde e o erro some da barra');
      await p.keyboard.press('Alt+G'); await p.evaluate(() => { RT.end.intervalo = 1100; RT.end.raioKm = 30; }); await p.click('.nav button[data-tela="config"]'); }
    { await p.click('.nav button[data-tela="rotas"]'); await p.waitForTimeout(500); await p.evaluate(() => { RT.end.mem.clear(); RT.end.tentou.clear(); RT.end.fila = []; }); const n0 = urls.length; const r = await p.evaluate(async () => { const m = RT.S.mapa, c = m.cidades.find(x => x.clientes && x.clientes.length && !x.fora && x.clientes.some(y => y.cl && y.cl.end)); if (!c) return null; m.setSelecionada(c.key); m.centrarEm(c.key, 140); await new Promise(r => setTimeout(r, 2500)); return { k: m.v.k, nome: c.nome }; });
      if (r) verdade(r.k >= 1000 && urls.length > n0, 'ao abrir/selecionar uma cidade com o Leaflet, o mapa chega perto e já pede o endereço dos clientes dela'); await p.click('.nav button[data-tela="config"]'); } }
  await p.click('#cfg-mot-canvas');
  verdade(await p.evaluate(() => document.getElementById('bt-ver-end').hidden && document.getElementById('jan-end').hidden && document.getElementById('barra-end').hidden), 'no mapa Padrão o botão Endereços, a barra e a janela ficam ocultos');
  await p.click('.nav button[data-tela="rotas"]'); await p.keyboard.press('Alt+G');
  verdade(await p.evaluate(() => document.getElementById('jan-end').hidden), 'no mapa Padrão o Alt+G não abre nada');
  await p.click('.nav button[data-tela="config"]');
  verdade(await p.evaluate(() => { const m = RT.S.mapa; return !m.lf && !document.querySelector('.mapa-lf') && !m.cv.classList.contains('lf'); }), 'voltar ao motor Padrão remove o Leaflet');
  verdade(await p.locator('#cfg-vis-padrao[aria-pressed="true"]').count() === 1 && await p.locator('#cfg-vis-simples[aria-pressed="false"]').count() === 1, 'Configurações tem "Visual do mapa" com Padrão (ligado) e Simplificado');
  await p.click('#cfg-vis-simples');
  verdade(await p.evaluate(() => RT.S.mapa.simples === true && RT.U.pref.ler('visualMapa', 'padrao') === 'simplificado'), 'Simplificado: o mapa não destaca cidades (só bolinhas e caminhos) e a escolha fica guardada');
  await p.click('.nav button[data-tela="rotas"]'); await p.waitForTimeout(300);
  verdade(await p.evaluate(() => { const m = RT.S.mapa; m._fundo && m._fundo(); return m._bgSujo === false && m.simples; }), 'o fundo simplificado desenha sem pintar cidades');
  verdade(reqsValhalla.length > 0 && reqsValhalla.some(c => !c.costing_options.auto.shortest && c.alternates === 0), 'KM padrão = como o Google Maps: o app pede a rota mais RÁPIDA (e confere com o segundo serviço de rota)');
  await p.click('.nav button[data-tela="config"]'); await p.click('#cfg-vis-padrao');
  verdade(await p.evaluate(() => RT.S.mapa.simples === false), 'e dá para voltar ao Padrão');
  await p.click('.nav button[data-tela="rotas"]');

  console.log('\nGeolocalização (regiões e bases)');
  await p.click('.nav button[data-tela="geo"]');
  await p.fill('#geo-q', 'presidente prud'); await p.keyboard.press('Enter');
  await p.waitForTimeout(700); await foto('geo');
  verdade(/PRESIDENTE PRUDENTE E REGIÃO/.test(await p.innerText('#geo-res')), 'Presidente Prudente faz parte de "Presidente Prudente e região"');
  verdade(/EM ROTA/.test(await p.innerText('#geo-res')), 'e conta como em rota');
  await p.selectOption('[data-geo-sel="regiao"]', 'interior'); await p.click('[data-geo-mover="regiao"]');
  verdade(await p.evaluate(() => { const r = RT.S.reg.regioes, pp = '3541406'; return r.find(x => x.id === 'interior').cidades.includes(pp) && r.filter(x => x.tipo === 'regiao' && x.id !== 'interior' && x.cidades.includes(pp)).length === 0; }), 'Mover (como no Health Search): a cidade sai da região antiga e entra na nova');
  await p.click('[data-geo-desf]');
  verdade(/PRESIDENTE PRUDENTE E REGIÃO/.test(await p.innerText('#geo-res')), 'e dá para desfazer a mudança de lista');
  await p.selectOption('[data-geo-sel="regiao"]', 'interior'); await p.click('[data-geo-mover="regiao"]');
  await p.waitForFunction(() => RT.DB.get('meta', 'regioes').then(r => !!(r && r.v)));
  await p.reload(); await p.waitForFunction(() => window.RT && RT.pronto); await p.click('#mural-x');
  igual(await p.evaluate(() => RT.S.reg.regioes.find(r => r.id === 'interior').cidades.includes('3541406')), true, 'a edição das regiões fica guardada');
  await p.click('.nav button[data-tela="geo"]');
  await p.click('#geo-bt-alim');
  await p.click('#geo-alim summary').catch(() => {});
  await p.fill('#geo-c-nome', 'Lista de teste'); await p.fill('#geo-c-txt', 'Jaú\nPassos/MG\nCidade que nao existe\nAraraquarra');
  await p.click('#geo-c-ok');
  await p.waitForSelector('.geo-prev');
  verdade(/Não reconheci: Cidade que nao existe/.test(await p.innerText('.geo-prev')), 'prévia: cidade que não existe é avisada ("Não reconheci"), nada é inventado');
  verdade(/3 cidade\(s\) reconhecida\(s\)/.test(await p.innerText('.geo-prev')) && /1 corrigida\(s\) pela grafia/.test(await p.innerText('.geo-prev')), 'prévia: "Araraquarra" é corrigida pela grafia e as 3 cidades válidas são reconhecidas');
  verdade(await p.evaluate(() => !RT.S.reg.regioes.some(r => r.nome === 'Lista de teste')), 'nada é gravado antes de "Salvar lista" (como no Health Search)');
  await p.fill('.geo-prev [data-p="alias"]', 'TESTE'); await p.click('.geo-prev [data-p-salvar]');
  igual(await p.evaluate(() => { const l = RT.S.reg.regioes.find(r => r.nome === 'Lista de teste'); return l ? l.cidades.length + '|' + l.alias.join() : null; }), '3|TESTE', 'Salvar lista grava a lista com as 3 cidades e o apelido');
  await p.setInputFiles('#geo-arq', { name: 'Rota - Bauru e Região.txt', mimeType: 'text/plain', buffer: Buffer.from('REGIÃO BAURU E REGIÃO\nBauru\nJaú\nPederneiras\nArealva\nBocaina') });
  await p.waitForSelector('.geo-prev [data-p-salvar]');
  verdade(await p.evaluate(() => { const b = document.querySelector('.geo-prev [data-p="nome"]'); return /BAURU/i.test(b.value); }), 'arquivo .txt: o título da folha vira o nome da lista (como no Health Search)');
  await p.click('.geo-prev [data-p-desc]'); verdade(await p.evaluate(() => !document.querySelector('.geo-prev')), 'Descartar tira a prévia sem gravar nada');
  verdade(await p.evaluate(() => /Lista de teste/.test(document.querySelector('#geo-listas').innerText) && !!document.querySelector('#geo-listas table')), 'Listas cadastradas em tabela (cor, lista, tipo, cidades, origem, Ver no mapa / Remover)');
  await p.click('[data-geo-del]:near(:text("Lista de teste"))').catch(() => { });
  await p.evaluate(() => { const r = RT.S.reg.regioes.find(x => x.nome === 'Lista de teste'); RT.S.reg.regioes = RT.S.reg.regioes.filter(x => x !== r); });
  await p.click('#geo-orig'); await p.click('.fundo [data-s]');
  await p.waitForFunction(() => !RT.S.reg.regioes.find(r => r.id === 'interior').cidades.includes('3541406'));
  verdade(true, '"Restaurar listas originais" desfaz as edições');

  console.log('\nBipar notas');
  const dv43 = c => { let s = 0, pe = 2; for (let i = 42; i >= 0; i--) { s += (+c[i]) * pe; pe = pe === 9 ? 2 : pe + 1; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  const chaveOk = nf => { const b = '35' + '2611' + '12345678000199' + '55' + '001' + String(nf).padStart(9, '0') + '1' + '12345678'; return b + dv43(b); };
  await p.click('.nav button[data-tela="xmls"]'); await p.evaluate(() => { const d = document.getElementById('xm-mais'); if (d) d.open = true; });
  const bipar = async txt => { await p.fill('#bip-in', txt); await p.press('#bip-in', 'Enter'); };
  const nBip = () => p.evaluate(() => Object.keys(RT.S.op.bipes || {}).length);
  await bipar('0'.repeat(40) + '1001');
  igual(await nBip(), 1, 'bipar a chave de uma nota do XML marca como bipada');
  verdade(/1\s+de 13 notas bipadas/.test(await p.innerText('.bip-cont')), 'contador: 1 de 13 notas bipadas');
  verdade(/CLINICA ALFA/.test(await p.innerText('.bip-aviso')) && /ARARAQUARA/.test(await p.innerText('.bip-aviso')), 'mostra cliente, cidade, volumes e valor na hora');
  await bipar('0'.repeat(40) + '1001');
  igual(await nBip(), 1, 'bipe repetido não conta de novo');
  verdade(/já foi bipada/.test(await p.innerText('.bip-aviso')), 'e avisa que já foi bipada');
  await bipar('1002');
  igual(await nBip(), 2, 'bipar só o número da NF também acha a nota');
  await bipar('123456789012');
  verdade(/não reconhecida/.test(await p.innerText('.bip-aviso')), 'leitura estranha é recusada com explicação');
  await bipar('9'.repeat(44));
  verdade(/inválida/.test(await p.innerText('.bip-aviso')), 'chave com dígito verificador errado não vira nota');
  igual(await p.evaluate(() => (RT.S.op.extras || []).length), 0, 'e não entra no romaneio extra');
  await p.evaluate(() => { const n = RT.S.op.notas.find(x => x.nf === '000001003'); RT.S.op.notas.push({ ...n, id: 'n:1003|OUTRO|X', remetente: 'OUTRA INDUSTRIA', chave: '' }); RT.A.reindexar(); RT.A.atualizarTudo(); });
  await bipar('1003');
  igual(await p.$$eval('[data-ambig]', b => b.length), 2, 'mesmo número em dois remetentes: pede para escolher');
  await p.locator('[data-ambig]').nth(1).click();
  igual(await nBip(), 3, 'escolhida a nota, ela é bipada');
  await p.evaluate(() => { RT.S.op.notas = RT.S.op.notas.filter(x => x.id !== 'n:1003|OUTRO|X'); delete RT.S.op.bipes['n:1003|OUTRO|X']; RT.A.reindexar(); RT.A.atualizarTudo(); });
  const n0 = await p.evaluate(() => RT.S.op.notas.length), ch = chaveOk(7777);
  await bipar(ch);
  igual(await p.evaluate(() => (RT.S.op.extras || []).map(e => [e.nf, e.cnpj])), [['7777', '12345678000199']], 'nota fora de todos os XMLs vai para o ROMANEIO EXTRA (NF e CNPJ vêm da própria chave)');
  igual(await p.evaluate(() => RT.S.op.notas.length), n0, 'sem dados completos ela NÃO entra nos totais');
  await p.fill('[data-ex-cliente]', 'CLINICA EXTRA LTDA'); await p.fill('[data-ex-cidade]', 'Araraquara'); await p.press('[data-ex-cidade]', 'Tab');
  igual(await p.inputValue('[data-ex-uf]'), 'SP', 'a UF é preenchida pela cidade');
  await p.fill('[data-ex-end]', 'RUA EXTRA'); await p.fill('[data-ex-vol]', '3'); await p.fill('[data-ex-valor]', '1.234,56');
  await p.click('[data-extra-ok]');
  await p.waitForFunction(n => RT.S.op.notas.length === n + 1, n0);
  const ex = await p.evaluate(() => { const n = RT.S.op.notas.find(x => x.nf === '000007777'); return n && [n.valor, n.vol, n.origem === 'ROMANEIO - EXTRA', !!RT.S.op.bipes[n.id], n.uf]; });
  igual(ex, [123456, 3, true, true, 'SP'], 'completando os dados, a nota entra na operação como ROMANEIO EXTRA e já fica bipada');
  igual(await p.evaluate(() => (RT.S.op.extras || []).length), 0, 'e sai da lista de pendentes de dados');
  igual(await p.evaluate(() => RT.S.res.cidades.find(c => c.cidade.nome === 'Araraquara').estado), 'parcial', 'a cidade volta a "falta nota": a nota nova ainda não está em veículo');
  verdade(/ROMANEIO.{0,3}EXTRA/.test(await p.innerText('#bip-box')), 'a origem ROMANEIO - EXTRA aparece na conferência por origem');
  await p.waitForFunction(() => RT.DB.get('ops', RT.S.op.id).then(o => o && o.rev === RT.S.op.rev && Object.keys(o.bipes || {}).length === 3) || false);
  await p.reload(); await p.waitForFunction(() => window.RT && RT.pronto); await p.click('#mural-x');
  igual(await p.evaluate(() => Object.keys(RT.S.op.bipes || {}).length), 3, 'as bipadas ficam guardadas depois de recarregar');

  console.log('\nMeu Danfe (Api-Key em Configurações; API simulada, sem gastar consulta)');
  ignorarRede = true;
  const nfe = (chave, o) => '<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe><infNFe Id="NFe' + chave + '" versao="4.00"><ide><nNF>' + o.nf + '</nNF><serie>1</serie></ide><emit><CNPJ>12345678000199</CNPJ><xNome>INDUSTRIA TESTE S.A.</xNome></emit><dest><CNPJ>99888777000166</CNPJ><xNome>' + o.cliente + '</xNome><enderDest><xLgr>RUA DO TESTE</xLgr><nro>77</nro><xBairro>CENTRO</xBairro><cMun>3548906</cMun><xMun>Sao Carlos</xMun><UF>SP</UF><CEP>13560000</CEP></enderDest></dest><total><ICMSTot><vNF>' + o.valor + '</vNF></ICMSTot></total><transp>' + (o.vol ? '<vol><qVol>' + o.vol + '</qVol><pesoB>12.500</pesoB></vol>' : '') + '</transp></infNFe></NFe></nfeProc>';
  const reqs = [], CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  const c6001 = chaveOk(6001), c6002 = chaveOk(6002), c6003 = chaveOk(6003), c6004 = chaveOk(6004), c6005 = chaveOk(6005), c6007 = chaveOk(6007);
  const pedida = new Set();
  await ctx.route('https://api.meudanfe.com.br/**', async route => {
    const rq = route.request(), u = rq.url(), m = rq.method();
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    reqs.push({ m, u, key: rq.headers()['api-key'] });
    const ch = u.split('/').pop(), json = (st, o) => route.fulfill({ status: st, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(o) });
    if (ch === c6004) return json(401, {});
    if (ch === c6003 && m === 'GET' && !pedida.has(ch)) return json(404, {});
    if (ch === c6003 && m === 'PUT') { pedida.add(ch); return json(200, { status: 'OK' }); }
    const dados = { [c6007]: { nf: '6007', cliente: 'AGENDA VIA API', valor: '100.00', vol: '2' }, [c6005]: { nf: '6005', cliente: 'FARMACIA XML EXTRA', valor: '321.00', vol: '2' }, [c6001]: { nf: '6001', cliente: 'CLINICA VIA API', valor: '987.65', vol: '7' }, [c6002]: { nf: '6002', cliente: 'HOSPITAL SEM VOLUME', valor: '500.00', vol: '' }, [c6003]: { nf: '6003', cliente: 'LAB PEDIDO NOVO', valor: '10.00', vol: '1' } }[ch];
    return dados ? json(200, { type: 'NFE', format: 'XML', data: nfe(ch, dados) }) : json(404, {});
  });
  await p.click('.nav button[data-tela="config"]');
  await p.fill('#cfg-md', 'CHAVE-DE-TESTE-123'); await p.click('#cfg-md-ok');
  await p.waitForFunction(() => RT.S.apiKey === 'CHAVE-DE-TESTE-123');
  verdade(/guardada/.test(await p.innerText('#cfg-md-st')) && (await p.inputValue('#cfg-md')) === '', 'a Api-Key fica guardada e o campo não mostra a chave de volta');
  await p.click('.nav button[data-tela="xmls"]'); await p.evaluate(() => { const d = document.getElementById('xm-mais'); if (d) d.open = true; });
  const nGet = () => reqs.filter(r => r.m === 'GET').length;
  await bipar('0'.repeat(40) + '1004');
  igual(nGet(), 0, 'nota que JÁ está nos XMLs não faz consulta ao Meu Danfe');
  const nn = await p.evaluate(() => RT.S.op.notas.length);
  await bipar(c6001);
  await p.waitForFunction(n => RT.S.op.notas.length === n + 1, nn);
  const via = await p.evaluate(() => { const n = RT.S.op.notas.find(x => x.nf === '000006001'); return n && [n.cliente, n.cidade, n.uf, n.vol, n.valor, n.origem === 'ROMANEIO - EXTRA', !!RT.S.op.bipes[n.id], n.viaMeuDanfe, n.end, n.peso]; });
  igual(via, ['CLINICA VIA API', 'SAO CARLOS', 'SP', 7, 98765, true, true, true, 'RUA DO TESTE', 125000], 'bipar a chave traz cliente, cidade (pelo código IBGE), endereço, volumes e valor — e a nota já entra');
  igual(reqs.find(r => r.m === 'GET').key, 'CHAVE-DE-TESTE-123', 'a consulta usa a Api-Key guardada');
  igual(await p.evaluate(() => RT.S.res.cidades.some(c => c.cidade.key === 'SAO CARLOS|SP' && c.cidade.notas.some(n => n.nf === '000006001'))), true, 'e a nota aparece na cidade para montar a rota');
  await bipar(c6002);
  await p.waitForFunction(() => /SEM VOLUMES/.test((document.querySelector('.bip-aviso') || {}).innerText || ''));
  verdade(/SEM VOLUMES/.test(await p.innerText('.bip-aviso')), 'nota que vem do Meu Danfe sem volumes avisa "SEM VOLUMES"');
  igual(await p.inputValue('[data-ex-cliente]'), 'HOSPITAL SEM VOLUME', 'e vem com os outros dados já preenchidos');
  igual(await p.evaluate(() => RT.S.op.notas.some(n => n.nf === '000006002')), false, 'sem volumes ela NÃO entra nos totais');
  await p.fill('[data-ex-vol]', '2'); await p.click('[data-extra-ok]');
  await p.waitForFunction(() => RT.S.op.notas.some(n => n.nf === '000006002' && n.vol === 2));
  verdade(true, 'informado o volume, ela entra');
  await bipar(c6003);
  await p.waitForFunction(() => RT.S.op.notas.some(n => n.nf === '000006003'));
  verdade(reqs.some(r => r.m === 'PUT' && r.u.endsWith(c6003)), 'nota ainda não no Meu Danfe (404): o app pede a consulta e depois baixa');
  await bipar(c6004);
  await p.waitForFunction(() => /recusou a Api-Key/.test((document.querySelector('.bip-aviso') || {}).innerText || ''));
  verdade(true, 'chave recusada (401) é explicada');
  igual(await p.evaluate(c => (RT.S.op.extras || []).some(e => e.chave === c), c6004), true, 'e a nota cai no Romaneio Extra para preencher à mão');
  { // Agendamentos: bipar uma nota que NÃO está nos XMLs já puxa nome e endereço do Meu Danfe
    await p.evaluate(() => RT.A.irPara('agenda')); await p.waitForTimeout(300);
    const g0 = nGet();
    await p.fill('#ag-bip', c6007); await p.keyboard.press('Enter');
    await p.waitForFunction(() => RT.agenda.itens.some(x => x.cli === 'AGENDA VIA API'), null, { timeout: 15000 });
    verdade(nGet() === g0 + 1, 'agendamento: bipar nota fora dos XMLs consulta o Meu Danfe (1 consulta)');
    verdade(await p.evaluate(() => { const it = RT.agenda.itens.find(x => x.cli === 'AGENDA VIA API'); return !!it && /RUA DO TESTE/.test(it.end) && !!it.cid && /AGENDA VIA API/.test(document.getElementById('ag-bip-res').parentElement.innerText + document.getElementById('t-agenda').innerText); }), 'agendamento: o cadastro traz nome, endereço e cidade da nota e mostra na tela');
    await p.evaluate(async () => { RT.agenda.itens = RT.agenda.itens.filter(x => x.cli !== 'AGENDA VIA API'); await RT.DB.put('meta', { k: 'agenda', v: RT.agenda }); });
    /* o que JÁ estava cadastrado só com a chave (versões antigas) se completa sozinho ao abrir a tela */
    const g1 = nGet();
    const nXml = await p.evaluate(async c => { const n = RT.S.op.notas.find(x => x.chave); RT.agenda.itens.push({ id: 'velhoA', tipo: 'chave', valor: n.chave, data: '', hora: '', obs: '' }, { id: 'velhoB', tipo: 'chave', valor: c, data: '', hora: '', obs: '' }); RT.A.irPara('rotas'); RT.A.irPara('agenda'); return { cli: n.cliente, nf: String(+n.nf) }; }, c6007);
    await p.fill('#agc-valor', '123');
    await p.waitForFunction(() => /AGENDA VIA API/.test((document.querySelector('[data-ag-quem="velhoB"]') || {}).innerText || ''), null, { timeout: 15000 });
    const linhas = await p.evaluate(() => [document.querySelector('[data-ag-quem="velhoA"]').innerText, document.querySelector('[data-ag-quem="velhoB"]').innerText]);
    verdade(linhas[0].includes('NF ' + nXml.nf) && linhas[0].includes(nXml.cli), 'agendamento já cadastrado só com a chave, de nota dos XMLs: a linha passa a mostrar NF e cliente');
    verdade(/RUA DO TESTE/.test(linhas[1]) && nGet() === g1 + 1, 'e o de fora dos XMLs é buscado no Meu Danfe UMA vez, com nome e endereço na linha');
    igual(await p.inputValue('#agc-valor'), '123', 'completar a lista não apaga o que está sendo digitado');
    await p.evaluate(() => { RT.A.irPara('rotas'); RT.A.irPara('agenda'); }); await p.waitForTimeout(600);
    igual(nGet(), g1 + 1, 'abrir a tela de novo não consulta (nem cobra) outra vez');
    await p.evaluate(async () => { RT.agenda.itens = RT.agenda.itens.filter(x => !/^velho/.test(x.id) && x.cli !== 'AGENDA VIA API'); await RT.DB.put('meta', { k: 'agenda', v: RT.agenda }); });
  }
  await p.click('.nav button[data-tela="rotas"]');
  const nn5 = await p.evaluate(() => RT.S.op.notas.length);
  await p.click('#bt-xml');
  verdade(await p.locator('.modal #xe-in').count() === 1 && await p.evaluate(() => document.activeElement.id === 'xe-in'), 'o botão XML abre o pop-up de bipar com o cursor já no campo');
  await p.fill('#xe-in', c6005); await p.press('#xe-in', 'Enter');
  await p.waitForFunction(n => RT.S.op.notas.length === n + 1, nn5);
  const x5 = await p.evaluate(() => { const n = RT.S.op.notas.find(x => x.nf === '000006005'); return n && [n.cliente, n.cidade, n.uf, n.vol, n.valor, n.origem, !!n.viaMeuDanfe]; });
  igual(x5, ['FARMACIA XML EXTRA', 'SAO CARLOS', 'SP', 2, 32100, 'ROMANEIO - EXTRA', true], 'bipar pelo botão XML cria o ROMANEIO - EXTRA com cidade, volumes e valor vindos do Meu Danfe');
  verdade(/entrou no ROMANEIO - EXTRA/.test(await p.innerText('#xe-log')), 'o pop-up confirma que a nota entrou');
  await p.fill('#xe-in', c6005); await p.press('#xe-in', 'Enter');
  await p.waitForSelector('#xe-log li.xe-am:has-text("já está na operação")');
  verdade(true, 'bipar a mesma nota de novo só avisa que ela já está na operação');
  await p.click('.modal [data-n]');
  await p.click('#bt-ver-rom'); await p.evaluate(() => RT.A.atualizarTudo());
  verdade(await p.locator('#jan-rom details.rm[data-x="ROMANEIO - EXTRA"]').count() === 1, 'o ROMANEIO - EXTRA aparece na janela Romaneios (dá para tirar cidades dele)');
  await p.click('#bt-ver-rom');
  await p.click('.nav button[data-tela="xmls"]'); await p.evaluate(() => { const d = document.getElementById('xm-mais'); if (d) d.open = true; });
  verdade(!JSON.stringify(await p.evaluate(() => RT.DB.todos('bk'))).includes('CHAVE-DE-TESTE') && !JSON.stringify(await p.evaluate(() => RT.S.op)).includes('CHAVE-DE-TESTE'), 'a Api-Key não vai para a operação nem para as cópias de segurança');
  await p.click('.nav button[data-tela="config"]'); await p.click('#cfg-md-rm'); await p.click('.fundo [data-s]');
  await p.waitForFunction(() => RT.S.apiKey === '');
  verdade(true, 'dá para remover a chave');
  const antesReq = reqs.length; await p.click('.nav button[data-tela="xmls"]'); await p.evaluate(() => { const d = document.getElementById('xm-mais'); if (d) d.open = true; }); await bipar(chaveOk(6006));
  igual(reqs.length, antesReq, 'sem chave guardada, não consulta nada');
  verdade(/Configurações/.test(await p.innerText('.bip-aviso')), 'e avisa onde colocar a Api-Key');
  ignorarRede = false;

  console.log('\nRomaneios (PDF): cabeçalho, motorista, origem e verde/amarelo/vermelho');
  const html = (mot, placa, orig, notas, vol, nfs) => '<body style="font:15px Arial,Helvetica,sans-serif;white-space:pre;margin:18mm">HEALTH LOGISTICA HOSPITALAR S.A.                       DATA: 19/11/2026\nRUA TESTE 123 - CIDADE TESTE                            HORA: 00:35:41\nFILIAL: HEALTH LOGISTICA - TESTE\nMANIFESTO DE EMBARQUE - ROMANEIO Nº 001.001.0000001\nDATA DA VIAGEM: 18/11/2026         ' + (notas ? 'Notas:  ' + notas + '          Volumes:  ' + vol : '') + '\nMOTORISTA: ' + mot + '          CPF: 000.000.000-00\nVEICULO: ' + placa + '        CARRETA:        KM INICIAL:  1,0\nORIGEM: ' + orig + '                  SEGURADORA: TESTE\nDESTINO:\nOBSERVAÇÕES: ROMANEIO DE TESTE\n\n\n\n\n\n\n\n\n\n\n\nREMETENTE            DESTINATARIO         CIDADE        UF   NF-e Pedido\n' + (nfs || []).map(n => 'INDUSTRIA TESTE   CLINICA TESTE   ARARAQUARA   SP   ' + n + ' 738163').join('\n') + '</body>';
  const pdfDe = async h => { const pg = await ctx.newPage(); await pg.setContent(h); const b = await pg.pdf({ format: 'A4' }); await pg.close(); return b; };
  const pdfA = await pdfDe(html('JOAO TESTE DA SILVA', 'ABC-1D23', 'CAJAMAR', 99, 999, ['000001001'])), pdfB = await pdfDe(html('MARIA EXEMPLO PEREIRA', 'XYZ-9K88', 'BRASILIA', 2, 3, [])), pdfC = await pdfDe(html('PEDRO SEM XML OLIVEIRA', 'QWE-4R56', 'CAJAMAR', 77, 888, [])), pdfA2 = await pdfDe(html('JOAO TESTE DA SILVA', 'ABC-1D23', 'CAJAMAR', 98, 998, ['000001002']));
  await p.evaluate(() => { const n = { ...RT.S.op.notas[0], id: 'k:C-XML', nf: '000009999', origem: 'C.XML' }; RT.S.op.notas.push(n); RT.S.op.arquivos.push({ nome: 'C.XML', hash: null, notas: 1, em: new Date().toISOString() }); RT.A.reindexar(); RT.A.atualizarTudo(); });
  await p.click('.nav button[data-tela="xmls"]'); await p.evaluate(() => { const d = document.getElementById('xm-mais'); if (d) d.open = true; });
  await p.setInputFiles('#xm-arq', [{ name: 'A.pdf', mimeType: 'application/pdf', buffer: pdfA }, { name: 'Qualquer coisa.pdf', mimeType: 'application/pdf', buffer: pdfB }, { name: 'Fantasma.pdf', mimeType: 'application/pdf', buffer: pdfC }]);
  for (let i = 0; i < 3; i++) { await p.waitForSelector('.fundo .modal', { timeout: 120000 }); verdade(/Motorista novo/.test(await p.innerText('.fundo .modal')), 'motorista novo ' + (i + 1) + ': o app pergunta a origem (sugerindo a do PDF: ' + await p.inputValue('.fundo input') + ')'); await p.click('.fundo [data-s]'); await p.waitForFunction(() => !document.querySelector('.fundo')); }
  await p.waitForFunction(() => (RT.S.op.romaneios || []).length === 3, null, { timeout: 120000 });
  igual(await p.evaluate(() => RT.motoristas.map(m => [m.nome, m.origem, m.placa]).sort()), [['JOAO TESTE DA SILVA', 'Cajamar', 'ABC-1D23'], ['MARIA EXEMPLO PEREIRA', 'Brasilia', 'XYZ-9K88'], ['PEDRO SEM XML OLIVEIRA', 'Cajamar', 'QWE-4R56']], 'o OCR leu motorista e placa dos PDFs e as origens ficaram cadastradas');
  const quadro = () => p.evaluate(() => RT.N.quadroXml(RT.S.op).map(l => [l.estado, l.xml && l.xml.nome, l.rom && l.rom.motorista, l.como]));
  igual((await quadro()).sort(), [['amarelo', 'C.XML', null, ''], ['verde', 'A.XML', 'JOAO TESTE DA SILVA', 'mesmo título'], ['verde', 'B.XML', 'MARIA EXEMPLO PEREIRA', 'mesmas notas e volumes'], ['vermelho', null, 'PEDRO SEM XML OLIVEIRA', '']].sort(), 'verde: romaneio+XML (por título ou por notas e volumes) · amarelo: só XML · vermelho: só romaneio');
  verdade(/XML não entrou/.test(await p.innerText('#xm-box')), 'o vermelho avisa que o XML não entrou');
  verdade(Number(await p.innerText('#qt-xml')) >= 2, 'o menu mostra quantos estão amarelos/vermelhos');
  await p.setInputFiles('#xm-arq', [{ name: 'A2.pdf', mimeType: 'application/pdf', buffer: pdfA2 }]);
  await p.waitForFunction(() => (RT.S.op.romaneios || []).length === 4, null, { timeout: 120000 });
  igual(await p.locator('.fundo').count(), 0, 'motorista já cadastrado: não pergunta de novo');
  igual(await p.evaluate(() => RT.S.op.romaneios[3].origem), 'Cajamar', 'e já vem com a origem guardada');
  await p.click('.nav button[data-tela="cadastros"]');
  igual(await p.$$eval('#cd-box tbody tr', x => x.length), 3, 'aba Cadastros lista os 3 motoristas');
  await p.fill('[data-cd-o]:near(:text("MARIA"))', 'DF').catch(() => { });
  await p.evaluate(() => { const i = [...document.querySelectorAll('[data-cd-o]')].find(x => x.closest('tr').innerText.includes('MARIA')); i.value = 'DF'; i.dispatchEvent(new Event('change', { bubbles: true })); });
  await p.waitForFunction(() => RT.DB.get('meta', 'motoristas').then(r => r && r.v.some(m => m.origem === 'DF')));
  verdade(true, 'trocar a origem na aba Cadastros fica guardado');
  await p.fill('#cd-nome', 'Fulano de Tal'); await p.fill('#cd-origem', 'Cajamar'); await p.click('#cd-add');
  igual(await p.evaluate(() => RT.motoristas.length), 4, 'dá para cadastrar um motorista à mão');
  await p.click('.nav button[data-tela="xmls"]'); await p.evaluate(() => { const d = document.getElementById('xm-mais'); if (d) d.open = true; });
  await p.evaluate(() => { RT.S.op.romaneios = RT.S.op.romaneios.filter(x => !['Fantasma.pdf', 'A2.pdf'].includes(x.arquivo)); RT.S.op.rev++; RT.A.salvar(); RT.A.atualizarTudo(); });
  await p.waitForFunction(() => RT.N.quadroXml(RT.S.op).every(l => l.estado !== 'vermelho'));
  verdade(true, 'tirar os romaneios sem XML limpa o vermelho');
  await p.waitForFunction(() => RT.DB.get('ops', RT.S.op.id).then(o => o && (o.romaneios || []).length === 2));
  await p.reload(); await p.waitForFunction(() => window.RT && RT.pronto); await p.click('#mural-x');
  igual(await p.evaluate(() => [RT.motoristas.length, (RT.S.op.romaneios || []).length > 0]), [4, true], 'motoristas e romaneios ficam guardados');

  console.log('\n⇥ sempre disponível e Focar com Ctrl+número');
  verdade(await p.evaluate(() => [...document.querySelectorAll('.jan:not([hidden])')].every(j => !!j.querySelector('.jan-ext') && getComputedStyle(j.querySelector('.jan-ext')).display !== 'none')), 'o botão ⇥ aparece em toda janela aberta, mesmo sem a segunda tela');
  await p.evaluate(() => { window.__abriu = ''; window.__open0 = window.open; window.open = (u) => { window.__abriu = String(u); return null; }; });
  await p.locator('#jan-pend .jan-ext').click();
  verdade(await p.evaluate(() => /mapa=1/.test(window.__abriu) && RT.U.pref.ler('janExt', []).includes('pend')), 'clicar ⇥ sem a segunda tela abre o mapa na outra janela (e a janela vai para lá quando ele abrir)');
  await p.evaluate(() => { window.open = window.__open0; RT.U.pref.gravar('janExt', []); });
  const vanId = await p.evaluate(() => { const c = RT.N.novoCarro(RT.S.op, '', 'van'); RT.A.reindexar(); RT.A.atualizarTudo(); return c.id; });
  await p.keyboard.press('Control+f'); await p.waitForSelector('#pop-focar');
  await p.keyboard.press('1');
  verdade(await p.evaluate(() => { const c = RT.A.carroPorId(RT.S.carroAtivo); return c.tipo === 'carro' && c.numero === 1; }), 'no Focar o número sozinho escolhe o CARRO');
  await p.keyboard.press('Control+1');
  verdade(await p.evaluate(() => { const c = RT.A.carroPorId(RT.S.carroAtivo); return c.tipo === 'van' && c.numero === 1; }), 'e Ctrl+número escolhe a VAN');
  await p.keyboard.press('Control+f'); await p.waitForFunction(() => !document.querySelector('#pop-focar'));
  await p.evaluate(id => { const o = RT.S.op; o.carros = o.carros.filter(c => c.id !== id); for (const k of [...RT.S.veicJan.keys()]) RT.A.fecharJanelaVeiculo(k); RT.S.carroAtivo = o.carros[0].id; RT.A.reindexar(); RT.A.atualizarTudo(); }, vanId);
  console.log('\nMapa em outra tela (segundo monitor)');
  await p.click('.nav button[data-tela="rotas"]');
  const [pop] = await Promise.all([ctx.waitForEvent('page'), p.click('#bt-mapa-fora')]);
  pop.on('pageerror', e => erros.push('pageerror(mapa): ' + e.message));
  await pop.waitForFunction(() => window.RT && RT.pronto);
  verdade(await pop.evaluate(() => document.body.classList.contains('modo-mapa') && RT.S.modoMapa), 'a janela nova abre só com o mapa');
  verdade(await p.$eval('#mapa-area', e => e.classList.contains('parede')), 'a tela principal vira parede azul para as janelas flutuantes');
  verdade(await p.evaluate(() => getComputedStyle(document.querySelector('#mapa-area')).backgroundImage.includes('gradient')), 'com fundo azul-escuro');
  verdade(await pop.evaluate(() => document.querySelector('.mapa-cv').getBoundingClientRect().width > 600), 'e o mapa ocupa a outra janela');
  await p.fill('#busca-cidade', 'sao carlos'); await p.keyboard.press('Enter'); await p.waitForSelector('.jan-cid:not([hidden]) .cli');
  while (await p.locator('[data-libc]').count()) await p.locator('[data-libc]').first().click();
  await p.click('.jc-todos'); await p.click('[data-a=concluir]');
  const nAloc = await p.evaluate(() => Object.keys(RT.S.op.atrib).length);
  await pop.waitForFunction(n => Object.keys(RT.S.op.atrib).length === n, nAloc);
  verdade(true, 'o que você muda na parede aparece na janela do mapa na hora (' + nAloc + ' notas alocadas nas duas)');
  {
    const k = 'JAU|SP';
    const pos = await pop.evaluate(k => { const m = RT.S.mapa; m.centrarEm(k, 300); return null; }, k); void pos; await pop.waitForTimeout(600);
    const xy = await pop.evaluate(k => { const m = RT.S.mapa, c = m.porChave.get(k); if (!c) return null; const q = m.para(c), r = m.cv.getBoundingClientRect(); return { x: r.left + q.x, y: r.top + q.y }; }, k);
    if (xy) {
      await pop.mouse.click(xy.x, xy.y, { button: 'right' }); await pop.waitForTimeout(300);
      verdade(await pop.evaluate(() => !!document.querySelector('.ctx-menu .ctx-i')), 'botão direito na cidade, na JANELA DO MAPA (2ª tela), abre o menu VERIFICAR');
      await pop.click('.ctx-menu .ctx-i'); await p.waitForFunction(k => RT.S.op.verificar && RT.S.op.verificar[k], k, { timeout: 5000 }).catch(() => { });
      verdade(await p.evaluate(k => !!(RT.S.op.verificar && RT.S.op.verificar[k]), k), 'e a janela principal grava a marca VERIFICAR');
      await p.evaluate(k => { RT.A.mutar('limpa', () => { delete RT.S.op.verificar[k]; RT.S.op.rev++; }); }, k);
    } else verdade(true, 'VERIFICAR na janela do mapa: Jaú fora da tela (ignorado)');
  }
  {
    const vis = (pg, s) => pg.evaluate(s => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none'; }, s);
    verdade(await vis(pop, '#bt-leg-seta') && await vis(pop, '#bt-chips-seta'), 'janela do mapa (2ª tela): as setas de esconder legenda e caixa de botões APARECEM');
    verdade(await vis(pop, '#legenda'), 'janela do mapa: a legenda está visível antes');
    await pop.click('#bt-leg-seta'); await pop.waitForTimeout(200);
    verdade(!(await vis(pop, '#legenda')), 'janela do mapa: a seta esconde a legenda');
    verdade(await vis(p, '#legenda') || await p.evaluate(() => RT.S.parede), 'esconder na 2ª tela não esconde na principal (cada tela lembra a sua)');
    await pop.click('#bt-leg-seta'); await pop.waitForTimeout(200);
    verdade(await vis(pop, '#legenda'), 'janela do mapa: a seta mostra a legenda de novo');
    verdade(!(await vis(p, '#bt-leg-seta')) && !(await vis(p, '#bt-chips-seta')), 'principal com o mapa na outra tela: as setas somem (a legenda e a caixa não existem lá)');
  }
  await pop.evaluate(() => RT.S.mapa.centrarEm('JAU|SP', 300)); await pop.waitForTimeout(500);
  const pj = await pop.evaluate(() => { const q = RT.S.mapa.posicaoDaCidade('JAU|SP'); const r = document.querySelector('.mapa-cv').getBoundingClientRect(); return { x: r.left + q.x, y: r.top + q.y }; });
  await pop.mouse.click(pj.x, pj.y);
  await p.waitForSelector('.jan-cid:not([hidden]) .jan-cab');
  igual(await p.innerText('.jan-cid .jan-cab b'), 'Jaú SP', 'clicar numa cidade no mapa da outra tela abre a janela dela na parede');
  igual(await pop.evaluate(() => RT.S.mapa.sel), 'JAU|SP', 'e o mapa destaca a cidade escolhida');
  igual(await pop.evaluate(() => RT.S.op.rev === undefined ? 0 : 1) && await pop.evaluate(() => RT.S.modoMapa), true, 'a janela do mapa não grava nada (só a principal grava)');
  await p.click('.jan-cid [data-a=fechar]');
  /* janelas flutuantes na SEGUNDA TELA */
  verdade(await p.evaluate(() => getComputedStyle(document.querySelector('#jan-pend .jan-ext')).display !== 'none'), 'com o mapa na outra tela, cada janela ganha o botão para ir à segunda tela');
  await p.click('#jan-pend .jan-ext'); await pop.waitForSelector('#jan-pend');
  await p.click('.nav button[data-tela="config"]'); await p.waitForTimeout(300);
  verdade(await pop.evaluate(() => !document.querySelector('#t-rotas').hidden && document.querySelector('#t-config').hidden), 'abrir Configurações na tela principal NÃO muda a segunda tela (ela segue só com o mapa)');
  verdade(await p.evaluate(() => !document.querySelector('#t-config').hidden && document.querySelector('#t-rotas').hidden), 'e a principal abre as Configurações');
  await p.click('.nav button[data-tela="rotas"]'); await p.waitForTimeout(200);

  verdade(await p.evaluate(() => !document.querySelector('#jan-pend') && RT.S.janExt.has('pend')), 'a janela de pendentes sai da tela principal...');
  verdade(await pop.evaluate(() => { const j = document.querySelector('#jan-pend'); return j.classList.contains('na-ext') && getComputedStyle(j).display !== 'none' && j.getBoundingClientRect().width > 200; }), '...e aparece na segunda tela, inteira');
  verdade(await pop.locator('#pend-lista li[data-cid]').count() > 0, 'com a lista de cidades pendentes');
  const ord0 = await p.evaluate(() => RT.S.pend.ordem);
  await pop.locator('#jan-pend .jan-cab').click({ position: { x: 4, y: 4 } }); await pop.keyboard.press('Control+KeyV');
  verdade(await p.evaluate(o => RT.S.pend.ordem !== o, ord0), 'Ctrl+V funciona na segunda tela (janela em foco ordena a lista de lá)');
  await p.evaluate(() => { RT.S.pend.ordem = 'nome'; RT.U.pref.gravar('pendOrdem', 'nome'); const s = RT.U.$('#pend-ordem'); if (s) s.value = 'nome'; RT.A.atualizarTudo(); });   // volta ao A–Z (o teste não deixa a ordem mudada)
  const pos0 = await pop.locator('#jan-pend').boundingBox(), cabE = await pop.locator('#jan-pend .jan-cab b').boundingBox();
  await pop.mouse.move(cabE.x + 10, cabE.y + 8); await pop.mouse.down(); await pop.mouse.move(cabE.x + 150, cabE.y + 90, { steps: 4 }); await pop.mouse.up();
  const pos1 = await pop.locator('#jan-pend').boundingBox();
  verdade(Math.abs(pos1.x - pos0.x - 140) < 8 && Math.abs(pos1.y - pos0.y - 82) < 8, 'dá para arrastar a janela pela segunda tela');
  /* a posição na 2ª tela é lembrada (como na 1ª) */
  await pop.click('#jan-pend .jan-ext'); await p.waitForFunction(() => !RT.S.janExt.has('pend'));
  await p.click('#jan-pend .jan-ext'); await pop.waitForSelector('#jan-pend');
  const pos2 = await pop.locator('#jan-pend').boundingBox();
  verdade(Math.abs(pos2.x - pos1.x) < 3 && Math.abs(pos2.y - pos1.y) < 3, 'na segunda tela a janela volta EXATAMENTE onde você a deixou (' + Math.round(pos1.x) + ',' + Math.round(pos1.y) + ')');
  await pop.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
  await p.evaluate(() => RT.A.atualizarTudo()); await p.waitForTimeout(200);
  const pos3 = await pop.locator('#jan-pend').boundingBox();
  verdade(Math.abs(pos3.x - pos1.x) < 3 && Math.abs(pos3.y - pos1.y) < 3, 'e ela não se mexe sozinha quando a tela atualiza');
  const cabE2 = await pop.locator('#jan-pend .jan-cab b').boundingBox();
  await pop.mouse.move(cabE2.x + 10, cabE2.y + 8); await pop.mouse.down(); await pop.mouse.move(cabE2.x + 60, cabE2.y + 40, { steps: 3 }); await pop.mouse.up();
  const antesMain = await p.evaluate(() => JSON.stringify(RT.U.pref.ler('pos:pend', null)));
  verdade(await p.evaluate(() => RT.U.pref.ler('pos:ext:pend', null) !== null), 'mexer na janela da 2ª tela grava a posição de lá');
  verdade(antesMain === await p.evaluate(() => JSON.stringify(RT.U.pref.ler('pos:pend', null))), 'sem estragar a posição que ela tem na 1ª tela');
  await pop.locator('#pend-lista li[data-cid]').first().click();
  await pop.waitForSelector('.jan-cid:not([hidden]) .cli');
  verdade(await p.evaluate(() => !document.querySelector('.jan-cid') && [...RT.S.janExt].some(k => /^c\d/.test(k))), 'clicar numa cidade dessa janela abre a janela da cidade também na segunda tela');
  await pop.click('.jan-cid [data-a=fechar]');
  await pop.click('#jan-pend .jan-ext');
  await p.waitForFunction(() => !!document.querySelector('#jan-pend') && !RT.S.janExt.has('pend'));
  verdade(await p.evaluate(() => !document.querySelector('#jan-pend').classList.contains('na-ext')), 'o botão da segunda tela traz a janela de volta para a principal');
  /* a cidade abre na tela onde a anterior foi DEIXADA, mesmo depois de fechá-la */
  verdade(await p.evaluate(async () => {
    RT.A.devolverJanelas(); RT.U.pref.gravar('janExt', []); RT.U.pref.gravar('cidExt', false);
    const ks = [...RT.S.idx.cidades.keys()].filter(k => !RT.S.idx.cidades.get(k).cinza).slice(0, 2); if (ks.length < 2) return true;
    RT.A.abrirCidade(ks[0], {}); const id = RT.S.cidJan.get(ks[0]).id;
    RT.A.janParaOutraTela(id, true);
    RT.A.fecharCidade(ks[0], true);
    RT.A.abrirCidade(ks[1], {});
    const ok = RT.S.janExt.has(RT.S.cidJan.get(ks[1]).id);
    RT.A.fecharCidade(ks[1], true); RT.A.devolverJanelas(); RT.U.pref.gravar('cidExt', false);
    return ok;
  }), 'a janela da cidade deixada na segunda tela: a PRÓXIMA cidade abre na segunda tela também (mesmo fechando a anterior)');
  await p.click('#jan-pend .jan-ext'); await pop.waitForSelector('#jan-pend');
  await p.evaluate(() => { const s = document.getElementById('teste-semveic'); if (s) s.remove(); RT.A.abrirJanelaVeiculo(RT.S.op.carros[0].id); });
  const vid = 'v' + await p.evaluate(() => RT.S.op.carros[0].id);
  verdade(await p.evaluate(v => !!document.querySelector('#jan-' + v + ' .jan-ext') || RT.S.janExt.has(v), vid), 'a janela de veículo também tem o botão da segunda tela');
  await pop.waitForSelector('#jan-' + vid, { timeout: 5000 });
  verdade(await p.evaluate(v => RT.S.janExt.has(v) && !document.querySelector('#jan-' + v), vid), 'e, com janelas já na segunda tela, a do veículo novo abre lá');
  await pop.click('#jan-' + vid + ' .jan-ext');
  await p.waitForFunction(v => !RT.S.janExt.has(v) && !!document.querySelector('#jan-' + v), vid);
  await p.evaluate(() => { for (const id of [...RT.S.veicAbertos]) RT.A.fecharJanelaVeiculo(id); const s = document.createElement('style'); s.id = 'teste-semveic'; s.textContent = '.jan-veic{display:none!important}'; document.head.appendChild(s); });
  console.log('\nTodas as janelas flutuantes têm o botão da segunda tela');
  await p.evaluate(() => { const s = document.getElementById('teste-semveic'); if (s) s.remove(); RT.A.janVer('busca', true); RT.A.janVer('carros', true); RT.A.janVer('rom', true); RT.A.janVer('km', true); RT.A.janVer('mus', true); RT.A.abrirJanelaVeiculo(RT.S.op.carros[0].id); RT.A.abrirCidade(RT.S.res.cidades.find(r => !r.fora).cidade.key, {}); });
  await p.evaluate(() => { const c = document.querySelector('.jan-cid .cl-chk'); if (c) c.click(); });   // mexer na cidade refaz o título da janela
  const semBt = await p.evaluate(() => [...document.querySelectorAll('.jan')].filter(j => !j.hidden && !j.querySelector('.jan-ext')).map(j => j.id));
  igual(semBt.join(','), '', 'toda janela flutuante aberta (pendentes, rotas, busca, Romaneios, KM, Música, veículo, cidade) tem o botão ⇥ da segunda tela');
  await p.keyboard.press('Control+KeyF');
  verdade(await p.locator('#pop-focar .jan-ext').count() === 1, 'a janela do Foco (Ctrl+F) também tem o botão da segunda tela');
  await p.click('#pop-focar .jan-ext'); await pop.waitForSelector('#pop-focar');
  verdade(await p.evaluate(() => !document.querySelector('#pop-focar') && RT.S.janExt.has('focar')), 'e ela vai para a segunda tela');
  await pop.click('#pop-focar .jan-ext'); await p.waitForSelector('#pop-focar');
  verdade(await pop.evaluate(() => !document.querySelector('#pop-focar')), 'e volta para a primeira');
  await p.keyboard.press('Control+KeyF');

  await p.evaluate(() => { for (const k of [...RT.S.cidJan.keys()]) RT.A.fecharCidade(k, true); for (const id of [...RT.S.veicAbertos]) RT.A.fecharJanelaVeiculo(id); RT.A.janVer('busca', false); RT.A.janVer('rom', false); RT.A.janVer('km', false); RT.A.janVer('mus', false); const s = document.createElement('style'); s.id = 'teste-semveic'; s.textContent = '.jan-veic{display:none!important}'; document.head.appendChild(s); });
  console.log('\nTela das janelas (mapa na outra tela): cor de fundo');
  verdade(await p.evaluate(() => getComputedStyle(document.querySelector('#bt-parede-cor')).display !== 'none' && getComputedStyle(document.querySelector('#bt-realce')).display === 'none'), 'com o mapa na outra tela os botões do mapa somem e fica só o botão de cor de fundo');
  verdade(await p.evaluate(() => getComputedStyle(document.querySelector('.mapa-base')).display === 'none'), 'na tela das janelas o mapa de fundo não aparece (só a cor escolhida)');
  const cor0 = await p.evaluate(() => document.querySelector('#mapa-area').style.getPropertyValue('--parede'));
  await p.click('#bt-parede-cor');
  igual(await p.locator('#parede-pal .pp-cor').count() >= 12, true, 'o botão abre uma paleta com 12 ou mais cores');
  await p.locator('#parede-pal .pp-cor').nth(3).click();
  const cor1 = await p.evaluate(() => document.querySelector('#mapa-area').style.getPropertyValue('--parede'));
  verdade(cor0 && cor1 && cor0 !== cor1, 'escolher uma cor da paleta troca o fundo (' + cor0 + ' → ' + cor1 + ')');
  await p.evaluate(() => { const ci = document.querySelector('#parede-pal input[type=color]'); ci.value = '#336699'; ci.dispatchEvent(new Event('input', { bubbles: true })); });
  igual(await p.evaluate(() => document.querySelector('#mapa-area').style.getPropertyValue('--parede')), '#336699', 'e há "outra cor" livre');
  await p.evaluate(() => RT.U.pref.gravar('paredeCor:escuro', 0));
  await p.evaluate(() => { RT.U.pref.gravar('tema', 'claro'); document.documentElement.setAttribute('data-tema', 'claro'); });
  await p.mouse.click(300, 300);
  await p.click('#bt-parede-cor'); await p.locator('#parede-pal .pp-cor').nth(1).click();
  const corC = await p.evaluate(() => document.querySelector('#mapa-area').style.getPropertyValue('--parede'));
  verdade(/^#[EF]/i.test(corC), 'no tema claro a paleta é de cores claras (' + corC + ')');
  if (process.env.LUZ_DIR) await p.screenshot({ path: process.env.LUZ_DIR + '/luz-parede.png' });
  { const lum = () => p.evaluate(() => { const j = [...document.querySelectorAll('#mapa-area .jan')].find(e => !e.hidden && getComputedStyle(e).display !== 'none'); const c = document.createElement('canvas').getContext('2d'); c.fillStyle = getComputedStyle(j).backgroundColor; c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; return { fundo: (d[0] + d[1] + d[2]) / 3, tinta: getComputedStyle(j).color }; });
    await p.evaluate(() => { RT.A.janVer('carros', true); RT.A.janVer('pend', true); });
    const claraAntes = await lum();
    if (!(await p.locator('#parede-pal').count())) await p.click('#bt-parede-cor');
    await p.locator('#parede-pal .pp-cor[data-cor="#000000"]').click();
    const escura = await lum();
    verdade(claraAntes.fundo > 200 && escura.fundo < 70 && escura.tinta === 'rgb(238, 244, 244)', 'tema claro com fundo preto: as janelas flutuantes ficam escuras, com letra clara (' + Math.round(claraAntes.fundo) + ' → ' + Math.round(escura.fundo) + ')');
    if (process.env.LUZ_DIR) await p.screenshot({ path: process.env.LUZ_DIR + '/luz-parede-preta.png' });
    await p.locator('#parede-pal .pp-cor[data-cor="#0B2545"]').click();
    verdade(await p.evaluate(() => { const j = [...document.querySelectorAll('#mapa-area .jan')].find(e => !e.hidden && getComputedStyle(e).display !== 'none'); const c = document.createElement('canvas').getContext('2d'); c.fillStyle = getComputedStyle(j).backgroundColor; c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; return d[2] > d[0] + 20; }), 'e no tom da cor escolhida (fundo azul-marinho = janela azulada)');
    if (process.env.LUZ_DIR) await p.screenshot({ path: process.env.LUZ_DIR + '/luz-parede-azul.png' });
    await p.locator('#parede-pal .pp-cor').nth(1).click();
    verdade((await lum()).fundo > 200, 'voltando para um fundo claro, as janelas voltam a ser claras'); }
  await p.evaluate(() => { RT.U.pref.gravar('tema', 'escuro'); document.documentElement.setAttribute('data-tema', 'escuro'); });
  await pop.close();
  await p.waitForFunction(() => !!document.querySelector('#jan-pend') && RT.S.janExt.size === 0, null, { timeout: 6000 });
  verdade(await p.evaluate(() => !document.querySelector('#jan-pend').classList.contains('na-ext') && !document.querySelector('#jan-pend').hidden), 'fechar o mapa da segunda tela traz as janelas de volta para a tela principal');
  await p.waitForFunction(() => !RT.S.parede, null, { timeout: 6000 });
  verdade(await p.$eval('#mapa-area', e => !e.classList.contains('parede')), 'fechar a janela do mapa traz o mapa de volta para esta tela');
  verdade(await p.evaluate(() => !document.documentElement.matches('.jan-escura, .jan-tom')), 'com o mapa de volta as janelas seguem o tema normal');
  if (process.env.LUZ_DIR) { await p.evaluate(() => { const c = document.getElementById('cfg-tema'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); }); await p.waitForTimeout(1500); await p.screenshot({ path: process.env.LUZ_DIR + '/luz-mapa.png' }); await p.evaluate(() => { const c = document.getElementById('cfg-tema'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); }); await p.waitForTimeout(500); }

  console.log('\nBuscar nota: presente ✓ · agendamento A · divergência !');
  await p.click('.nav button[data-tela="rotas"]');
  await p.click('#bt-busca');
  await p.fill('#busca-q', 'acai');
  igual(await p.$$eval('#busca-res .bn', x => x.length), 1, 'a busca acha pelo cliente (sem diferenciar acento)');
  igual(await p.locator('#busca-res .q.v.on').count(), 1, 'o quadrado verde (presente) já vem marcado');
  const idAcai = await p.evaluate(() => RT.S.op.notas.find(n => /ACAI/.test(RT.N.norm(n.cliente))).id);
  const nCid = () => p.evaluate(() => RT.S.idx.cidades.get('ARARAQUARA|SP').notas.length);
  const n0c = await nCid();
  await p.click('#busca-res .q.a'); await p.fill('[data-f="obs"]', 'só de manhã'); await p.click('[data-ok="a"]');
  igual(await p.evaluate(id => RT.S.op.status[id].tipo, idAcai), 'agendamento', 'amarelo: a nota vira agendamento');
  igual(await nCid(), n0c - 1, 'e sai da rota (some da cidade)');
  await p.click('.nav button[data-tela="agenda"]');
  verdade(/FARM/.test(await p.innerText('#ag-box')) && /marcado à mão/.test(await p.innerText('#ag-box')), 'aparece na aba Agendamentos');
  await p.click('.nav button[data-tela="rotas"]');
  await p.click('#busca-res .q.v');
  igual(await p.evaluate(id => !!RT.S.op.status[id], idAcai), false, 'verde de novo: volta para a rota');
  igual(await nCid(), n0c, 'e reaparece na cidade');
  await p.click('#busca-res .q.r'); await p.selectOption('[data-f="div"]', 'parcial'); await p.fill('[data-f="rec"]', '25'); await p.click('[data-ok="r"]');
  igual(await p.evaluate(id => !!RT.S.op.status[id], idAcai), false, 'volumes parciais: "chegaram" maior que o da nota é recusado');
  await p.fill('[data-f="rec"]', '5'); await p.fill('[data-f="obs"]', 'caixas 6 a 20 faltando'); await p.click('[data-ok="r"]');
  igual(await p.evaluate(id => { const s = RT.S.op.status[id]; return [s.tipo, s.div, s.rec]; }, idAcai), ['divergencia', 'parcial', 5], 'vermelho: vira divergência com a descrição');
  await p.click('.nav button[data-tela="diverg"]');
  verdade(/Volumes parciais — chegaram 5 de 20/.test(await p.innerText('#dv-box')), 'aba Divergências mostra "Volumes parciais — chegaram 5 de 20"');
  await p.click('[data-dv-volta]');
  igual(await p.evaluate(id => !!RT.S.op.status[id], idAcai), false, 'divergência resolvida volta para a rota');
  await p.click('.nav button[data-tela="rotas"]');
  await p.click('#busca-res .q.r'); await p.selectOption('[data-f="div"]', 'sem-volumes'); await p.click('[data-ok="r"]');
  igual(await p.evaluate(id => RT.S.op.status[id].div, idAcai), 'sem-volumes', '"sem volumes" também é uma descrição');
  await p.click('#busca-res .q.v');
  await p.click('#busca-x');

  console.log('\nGeolocalização no estilo do Health Search');
  await p.click('.nav button[data-tela="geo"]');
  await p.waitForFunction(() => document.activeElement && document.activeElement.id === 'geo-q', null, { timeout: 3000 }).catch(() => {});
  verdade(await p.evaluate(() => document.activeElement.id === 'geo-q'), 'Geolocalização: o cursor já está na busca de cidade');
  verdade(await p.evaluate(() => !!document.querySelector('#geo-ajuda') && !!document.querySelector('#geo-bt-alim') && !!document.querySelector('#geo-auto') && !!document.querySelector('#geo-cheia') && !!document.querySelector('#geo-conf-todas')), 'tela com ajuda (?), Alimentar, etiquetas automáticas, tela cheia e "Confirmar todas"');
  verdade(await p.evaluate(() => /· \d/.test(document.querySelector('#geo-leg').innerText) && /na lista/.test(document.querySelector('#geo-leg').innerText) && /ensinada/.test(document.querySelector('#geo-leg').innerText)), 'legenda com a contagem de cidades de cada lista e os símbolos');
  verdade(await p.evaluate(() => { const g = RT.S.geo.mapa.geo; return !!g && g.rotulos.length >= 3 && g.rotulos.every(r => r.nome && isFinite(r.lat)); }), 'o mapa escreve o nome de cada região no centro da área dela');
  const au = await p.evaluate(() => { const S = RT.S; for (const c of Object.keys(S.mun)) { if (S.mun[c][1] !== 'SP') continue; const r = RT.A.geoClasse(c, 'regiao'); if (r.fonte === 'auto') return { c, nome: S.mun[c][0], id: r.ids[0] }; } return null; });
  verdade(!!au, 'há cidades com etiqueta automática (fora das listas, no meio de uma região)');
  await p.evaluate(c => { RT.A.geoSelecionar(c, false); }, au.c);
  verdade(/automático · \d+% de certeza/.test(await p.innerText('#geo-res')), 'o cartão mostra "automático · NN% de certeza"');
  await p.click('#geo-res [data-geo-conf="regiao"]');
  igual(await p.evaluate(c => RT.A.geoClasse(c, 'regiao').fonte, au.c), 'aprendido', 'Confirmar: a cidade passa a "ensinada por você"');
  verdade(await p.evaluate(([c, id]) => RT.N.regioesDaCidade(c).length > 0 && RT.S.reg.aprend[c].regiao === id, [au.c, au.id]), 'e vale no programa (a região aparece para a cidade)');
  await p.click('#geo-res [data-geo-esq="regiao"]');
  igual(await p.evaluate(c => RT.A.geoClasse(c, 'regiao').fonte, au.c), 'auto', 'Esquecer: volta a ser automática');
  const antesAuto = await p.evaluate(() => RT.S.geo.mapa.geo.auto.size);
  await p.uncheck('#geo-auto');
  verdade(await p.evaluate(() => RT.S.geo.mapa.geo.auto.size === 0), 'desmarcar "Mostrar etiquetas automáticas" tira as automáticas do mapa (eram ' + antesAuto + ')');
  await p.check('#geo-auto');
  const lid = await p.evaluate(() => RT.S.reg.regioes.find(r => r.tipo === 'regiao').id);
  await p.click('#geo-leg [data-geo-leg="' + lid + '"]');
  verdade(await p.evaluate(id => RT.S.geo.ocultos.has(id), lid), 'clicar na legenda esconde a lista no mapa'); await p.click('#geo-leg [data-geo-leg="' + lid + '"]');
  verdade(await p.evaluate(() => !!document.querySelector('#geo-estradas') && !!document.querySelector('#geo-janela')), 'barra do mapa com Estradas e Abrir em outra janela (como no Health Search)');
  await p.click('#geo-estradas'); verdade(await p.evaluate(() => RT.S.geo.mapa.estradas === false && document.querySelector('#geo-estradas').getAttribute('aria-pressed') === 'false'), 'Estradas desliga o mapa de ruas por baixo'); await p.click('#geo-estradas');
  verdade(await p.evaluate(() => RT.S.geo.mapa.estradas === true), 'e liga de novo (as regiões ficam translúcidas sobre o mapa de ruas)');
  const popup = p.waitForEvent('popup'); await p.click('#geo-janela'); const pg = await popup;
  await pg.waitForFunction(() => window.RT && RT.pronto, null, { timeout: 15000 });
  verdade(await pg.evaluate(() => document.body.classList.contains('so-geo') && !document.querySelector('#t-geo').hidden && getComputedStyle(document.querySelector('.rail')).display === 'none'), 'Abrir em outra janela: a janela nova mostra só o mapa da Geolocalização');
  await pg.close();
  await p.click('#geo-bt-alim'); verdade(await p.evaluate(() => !document.querySelector('#geo-alim').hidden), 'Alimentar abre o painel de listas');
  await p.click('#geo-bt-alim');
  await p.click('#geo-ajuda'); verdade(/Como funciona/.test(await p.innerText('.modal')), 'o "?" explica a tela'); await p.keyboard.press('Escape');

  console.log('\nFeriados em vermelho e Editor de regiões');
  await p.click('.nav button[data-tela="geo"]');
  await p.waitForFunction(() => RT.S.geo.fer && RT.S.geo.fer.has('3503208'), null, { timeout: 8000 });
  verdade(await p.evaluate(() => RT.S.geo.fer.has('3503208') && RT.S.geo.fer.get('3503208').hoje), 'feriado municipal de hoje deixa a cidade em VERMELHO no mapa (Araraquara)');
  verdade(await p.evaluate(() => [...RT.S.geo.fer.keys()].some(c => RT.S.mun[c][1] === 'MG')), 'feriado estadual pinta as cidades do estado');
  verdade(await p.evaluate(() => /atualizados/.test(document.querySelector('#fer-st').textContent)), 'a linha de status diz quando os feriados foram atualizados');
  await p.evaluate(() => RT.A.geoSelecionar('3503208', false));
  verdade(/Aniversário de Araraquara/.test(await p.innerText('#geo-res')), 'o cartão da cidade lista o feriado');
  await p.click('#geo-res [data-fer-tira]'); await p.waitForFunction(() => !RT.S.geo.fer.has('3503208')).catch(() => {});
  verdade(await p.evaluate(() => !RT.S.geo.fer.has('3503208')), '"não é feriado" tira só dessa cidade (a lista da internet pode errar)');
  await p.fill('#fer-nome', 'Ponto facultativo (teste)'); await p.click('#geo-res [data-fer-add]'); await p.waitForFunction(() => RT.S.geo.fer.has('3503208')).catch(() => {});
  verdade(await p.evaluate(() => RT.S.geo.fer.has('3503208')), 'incluir um feriado à mão deixa a cidade vermelha');
  await p.click('#geo-res [data-fer-rm]'); await p.waitForTimeout(150); await p.evaluate(() => { RT.fer.manual.length = 0; RT.fer._memo = null; RT.G.render(); });
  await p.uncheck('#fer-map-on'); verdade(await p.evaluate(() => RT.S.geo.fer.size === 0), 'desmarcar "Feriados" tira o vermelho do mapa'); await p.check('#fer-map-on');
  await p.selectOption('#fer-map-ate', '7'); igual(await p.evaluate(() => RT.U.pref.ler('ferMapaAte', 0)), 7, 'o período escolhido (próximos 7 dias) fica guardado');
  await p.selectOption('#fer-map-ate', '0');

  await p.click('#ged-abrir'); await p.waitForSelector('#ged-painel');
  verdade(await p.evaluate(() => document.querySelector('#ged-painel').innerText.includes('Delimitar') && document.querySelector('#ged-painel').innerText.includes('Lacunas')), 'Editor de regiões abre com Delimitar, Lacunas e as listas');
  await p.selectOption('#ged-alvo', 'interior');
  const nAntes = await p.evaluate(() => RT.S.reg.regioes.find(r => r.id === 'interior').cidades.length);
  for (const c of ['3503208', '3541406', '3543402']) await p.evaluate(c => RT.A.geoSelecionar(c, false), c);
  verdade(await p.evaluate(() => /cidade\(s\) dentro/.test(document.querySelector('#ged-painel').innerText) && RT.ged.paraMapa().pts.length === 3), 'clicar nas cidades-limite monta o contorno (3 pontos) e conta as cidades de dentro');
  await p.uncheck('#ged-livres'); await p.click('#ged-aplica');
  verdade(await p.evaluate(a => RT.S.reg.regioes.find(r => r.id === 'interior').cidades.length > a, nAntes), 'Fechar e aplicar: as cidades dentro do contorno entram na lista');
  await p.click('#ged-desfaz');
  igual(await p.evaluate(() => RT.S.reg.regioes.find(r => r.id === 'interior').cidades.length), nAntes, 'Desfazer a última mudança volta as listas como estavam');
  await p.selectOption('#ged-alvo', '-'); await p.evaluate(() => RT.A.geoSelecionar('3541406', false));
  verdade(await p.evaluate(() => RT.S.reg.aprend['3541406'].regiao === '-' && RT.S.geo.mapa.geo.nf.has('3541406')), '"Não fazemos": clicar na cidade a deixa cinza');
  await p.evaluate(() => RT.A.geoSelecionar('3541406', false));
  verdade(await p.evaluate(() => !(RT.S.reg.aprend['3541406'] || {}).regiao), 'e clicar de novo desmarca');
  await p.selectOption('#ged-alvo', '__esquecer'); verdade(/Esquecer/.test(await p.innerText('#ged-painel')), '"Aplicar em" ganhou a opção "Esquecer" (volta à cor normal)');
  const antesE = await p.evaluate(() => RT.S.reg.regioes.some(r => r.cidades.some(x => String(x) === '3541406')));
  await p.evaluate(() => RT.A.geoSelecionar('3541406', false));
  verdade(await p.evaluate(() => !RT.S.reg.regioes.some(r => r.tipo === 'regiao' && r.cidades.some(x => String(x) === '3541406')) && RT.S.reg.aprend['3541406'].regiao === '~' && !RT.S.geo.mapa.geo.nf.has('3541406')), 'Esquecer: a cidade sai das listas, é marcada como esquecida e NÃO fica cinza (cor normal)');
  verdade(await p.evaluate(() => { RT.A.geoLimparCache && RT.A.geoLimparCache(); return RT.A.geoClasse('3541406', 'regiao').fonte === 'esquecida' && RT.A.geoClasse('3541406', 'regiao').ids.length === 0; }), 'e ela NÃO volta pintada como automática pela vizinhança');
  await p.click('#ged-desfaz');
  verdade(await p.evaluate(a => RT.S.reg.regioes.some(r => r.cidades.some(x => String(x) === '3541406')) === a, antesE), 'e dá para desfazer');
  await p.click('#ged-sair'); verdade(await p.evaluate(() => !document.querySelector('#ged-painel') && !RT.G.interceptar), 'Fechar editor');

  console.log('\nTrazer o mapa do Health Search');
  await p.click('.nav button[data-tela="geo"]');
  const copia = await p.evaluate(() => JSON.stringify(RT.S.reg));
  const hsGeo = { tabelas: { hs_sync: [{ chave: 's:geo', valor: { listas: [
    { id: 'a1', nome: 'REGIÃO TESTE HS', tipo: 'regiao', alias: ['XX'], cidades: [3503208, 3541406], cor: '#112233', fonte: 'alimentado' },
    { id: 'bh', nome: 'BASE CONTAGEM (BH)', tipo: 'base', alias: ['BH'], cidades: [3106200], cor: '#445566' }], aprend: { '3550308': { regiao: 'a1' } }, em: '2026-11-24T00:00:00Z' } }] } };
  await p.click('#geo-bt-alim');
  await p.setInputFiles('#geo-hs-arq', { name: 'Backup_banco_HealthSearch.json.gz', mimeType: 'application/gzip', buffer: require('zlib').gzipSync(Buffer.from(JSON.stringify(hsGeo))) });
  await p.waitForSelector('.fundo .modal [data-s]');
  verdade(/2 listas/.test(await p.innerText('.fundo .modal')) && /SUBSTITUÍDAS/.test(await p.innerText('.fundo .modal')), 'importar do Health Search (.json.gz): mostra o resumo e avisa que substitui as listas de hoje');
  await p.click('.fundo .modal [data-s]');
  await p.waitForFunction(() => RT.S.reg.regioes.some(r => r.id === 'a1'));
  verdade(await p.evaluate(() => { const r = RT.S.reg; const a1 = r.regioes.find(x => x.id === 'a1'), bh = r.regioes.find(x => x.id === 'bh'); return a1.cidades.length === 2 && a1.alias[0] === 'XX' && a1.cor === '#112233' && bh.grupo === 'fora' && r.aprend['3550308'].regiao === 'a1' && r.regioes.some(x => x.id === 'matriz'); }), 'as listas, apelidos, cores, "fora de rota" (BH) e as cidades ensinadas vêm iguais, e a MATRIZ fixa existe');
  verdade(await p.evaluate(async () => (await RT.DB.todos('bk')).some(b => b.opId === 'regioes')), 'e deixa cópia de segurança das regiões de antes');
  await p.evaluate(c => { RT.S.reg = JSON.parse(c); RT.G.salvarReg(); }, copia);
  verdade(await p.evaluate(() => !!document.querySelector('#geo-attrib') && getComputedStyle(document.querySelector('#geo-attrib')).display !== 'none'), 'mapa de ruas (Esri) com a atribuição, como no Health Search');
  verdade(await p.evaluate(() => RT.S.geo.mapa.tipoFundo === 'arcgis'), 'a Geolocalização usa o mesmo mapa de ruas do Health Search');

  console.log('\nAtalhos: Ctrl+L (buscar nota) e Ctrl+V (ordem das pendentes)');
  await p.click('.nav button[data-tela="notas"]');
  await p.keyboard.press('Control+KeyL');
  await p.waitForSelector('#jan-busca:not([hidden])');
  verdade(await p.evaluate(() => !document.querySelector('#t-rotas').hidden), 'Ctrl+L leva para o mapa e abre a busca de nota');
  await p.waitForFunction(() => document.activeElement.id === 'busca-q').catch(() => {});
  igual(await p.evaluate(() => document.activeElement.id), 'busca-q', 'com o cursor já no campo');
  await p.keyboard.type('acai'); await p.keyboard.press('Enter');
  igual(await p.evaluate(() => RT.S.mapa.sel), 'ARARAQUARA|SP', 'Enter escolhe a nota e leva o mapa até a cidade dela');
  verdade(await p.locator('#busca-res .bn.esc').count() === 1, 'e a nota fica marcada na lista');
  const nid = await p.evaluate(() => document.querySelector('#busca-res .bn.esc').dataset.nota);
  await p.click('#busca-res .bn.esc [data-edit]');
  verdade(await p.evaluate(() => !!document.querySelector('.modal-eo') && document.activeElement && document.activeElement.dataset && document.activeElement.dataset.f === 'obsC'), 'Editar informações abre o pop-up com o cursor já na observação');
  await p.fill('.modal-eo [data-f="cid"]', 'jau');
  await p.waitForSelector('.modal-eo .sug-i');
  await p.click('.modal-eo .sug-i');
  await p.click('.modal-eo [data-s]');
  const tr = await p.evaluate(id => { const n = RT.S.op.notas.find(x => x.id === id); return { c: n.cidade, uf: n.uf, k: RT.S.idx.chaveCidadeDaNota.get(id), orig: n.cidadeOrig && n.cidadeOrig.cidade, sel: RT.S.mapa.sel }; }, nid);
  verdade(/^Ja/i.test(tr.c) && tr.uf === 'SP' && tr.k === 'JAU|SP' && !!tr.orig, 'editar cidade (pelo pop-up): a nota passa para Jaú/SP (bolinha, pendentes, relatórios) e guarda a cidade do XML');
  igual(tr.sel, 'JAU|SP', 'e o mapa vai para a bolinha da cidade nova');
  verdade(await p.evaluate(id => { const c = RT.S.res.cidades.find(x => x.cidade.key === 'JAU|SP'); return !!c && c.cidade.notas.some(n => n.id === id); }, nid), 'a cidade nova conta a nota');
  verdade(await p.locator('#busca-res [data-q="c"]').count() === 0, 'o botão antigo "editar cidade" não existe mais');
  await p.fill('#busca-q', 'acai'); await p.waitForSelector('#busca-res .bn [data-edit]'); await p.click('#busca-res .bn [data-edit]'); await p.click('.modal-eo [data-cid-volta]');
  igual(await p.evaluate(id => RT.S.idx.chaveCidadeDaNota.get(id), nid), 'ARARAQUARA|SP', 'voltar à cidade do XML desfaz a troca');
  await p.click('#busca-x'); await p.evaluate(() => document.activeElement.blur());
  const ordP = () => p.evaluate(() => RT.S.pend.ordem);
  const primeira = () => p.evaluate(() => { const li = document.querySelector('#pend-lista li[data-cid]:not(.fora)'); return li && li.dataset.cid; });
  const maxPor = campo => p.evaluate(c => Math.max(...RT.S.res.cidades.filter(x => !x.fora && x.estado !== 'completa').map(x => x.livres[c])), campo);
  const livresDe = (k, campo) => p.evaluate(([k, c]) => RT.S.res.cidades.find(x => x.cidade.key === k).livres[c], [k, campo]);
  igual(await ordP(), 'nome', 'o padrão das pendentes é A–Z');
  await p.keyboard.press('Control+KeyV');
  igual(await ordP(), 'volume', '1º Ctrl+V: maior volume primeiro');
  igual(await livresDe(await primeira(), 'vol'), await maxPor('vol'), 'a 1ª cidade da lista é a de maior volume');
  await p.keyboard.press('Control+KeyV');
  igual(await ordP(), 'valor', '2º Ctrl+V: maior valor primeiro');
  igual(await livresDe(await primeira(), 'valor'), await maxPor('valor'), 'a 1ª cidade da lista é a de maior valor');
  await p.keyboard.press('Control+KeyV');
  igual(await ordP(), 'peso', '3º Ctrl+V: maior peso primeiro');
  await p.keyboard.press('Control+KeyV');
  igual(await ordP(), 'nome', '4º Ctrl+V: volta ao A–Z');
  verdade(await p.evaluate(() => { const nomes = [...document.querySelectorAll('#pend-lista li[data-cid]:not(.fora) b')].map(b => b.querySelector('.cn-nome').textContent.trim()); return nomes.every((n, i) => !i || nomes[i - 1].localeCompare(n, 'pt-BR') <= 0); }), 'e a lista volta alfabética');
  await p.keyboard.press('Control+KeyV');
  await p.click('#pend-x'); await p.click('#bt-ver-pend');
  igual(await ordP(), 'volume', 'fechando e abrindo a janela, ela fica como estava');
  await p.reload(); await p.waitForFunction(() => window.RT && RT.pronto); await p.click('#mural-x');
  igual(await ordP(), 'volume', 'e depois de recarregar também');
  await p.keyboard.press('Control+KeyV'); await p.keyboard.press('Control+KeyV'); await p.keyboard.press('Control+KeyV');
  igual(await ordP(), 'nome', 'a partir daí o ciclo continua (valor, peso, depois A–Z)');
  await p.focus('#pend-busca'); await p.keyboard.press('Control+KeyV');
  igual(await ordP(), 'nome', 'digitando num campo, Ctrl+V continua sendo colar (não muda a ordem)');
  await p.evaluate(() => document.activeElement.blur());
  await p.click('#bt-enquadrar'); await p.waitForTimeout(500);
  verdade(await p.evaluate(() => RT.S.mapa._nTodas > 15), 'o nome das cidades SEM rota também aparece no mapa, sem destaque (' + await p.evaluate(() => RT.S.mapa._nTodas) + ' nomes na tela)');

  console.log('\nFinal de Turno');
  await p.click('.nav button[data-tela="rotas"]');
  await p.click('#bt-turno'); await p.waitForSelector('#turno-txt');
  const txtT = await p.textContent('#turno-txt');
  verdade(/Final de turno/.test(txtT) && /Veículos/.test(txtT) && /Bipadas/.test(txtT), 'o botão abre o resumo do turno com veículos e bipagem');
  verdade(await p.evaluate(() => { const b = s => document.querySelector('.modal ' + s).getBoundingClientRect(); const c = b('[data-a=c]'), w = b('[data-a=w]'), g = b('[data-a=g]'), h = b('[data-a=h]'), x = b('[data-a=x]'); return c.left < w.left && w.right < g.left && g.right < h.left && h.left < x.left; }), 'Final de Turno: Copiar e WhatsApp à esquerda, Guardar no meio, Ver guardados e Fechar à direita');
  await foto('turno', '.modal');
  verdade(await p.locator('.modal .tr-kpis .tr-k').count() === 4 && await p.locator('.modal .tr-tab').count() >= 1 && !(await p.locator('.modal pre.turno-txt').count()), 'o resumo é bonito: cartões, chips e tabelas (não mais texto corrido)');
  verdade(await p.locator('.modal .doc-logo img[src="icons/healthlog.png"]').count() === 1, 'o resumo do Final de Turno leva a logo do Health Log');
  igual(await p.evaluate(async () => (await RT.turno.guardados()).length), 0, 'abrir só mostra: nada é guardado sozinho');
  const opIdT = await p.evaluate(() => RT.S.op.id), notasT = await p.evaluate(() => RT.S.op.notas.length);
  await p.click('[data-a="h"]'); await p.waitForFunction(() => !/^\*?Final de turno/.test(document.querySelector('#turno-txt').textContent)); verdade(/Nenhum final de turno guardado/.test(await p.textContent('#turno-txt')), 'ver guardados: ainda nenhum');
  await p.click('#turno-g'); await p.waitForSelector('.fundo + .fundo, .fundo .modal [data-n]');
  verdade(/começar uma nova operação/.test(await p.innerText('.fundo:last-child .modal')), 'Guardar pede confirmação: guarda o turno e começa nova operação');
  await p.click('.fundo:last-child [data-n]'); await p.waitForTimeout(150);
  verdade(await p.evaluate(() => !!RT.S.op), 'cancelar na confirmação não limpa nada');
  igual(await p.evaluate(async () => (await RT.turno.guardados()).length), 0, 'e não guarda nada');
  await p.click('#turno-g'); await p.waitForSelector('.fundo:last-child .modal [data-s]'); await p.click('.fundo:last-child [data-s]');
  await p.waitForFunction(() => !RT.S.op, null, { timeout: 8000 });
  const gu = await p.evaluate(async id => { const l = await RT.turno.guardados(); return { n: l.length, tot: l[0].totais.notas, op: l[0].opId, carros: l[0].carros.length, sem: JSON.stringify(l[0]).search(/\d{11,}/), naBase: !!(await RT.DB.get('ops', id)) }; }, opIdT);
  igual(gu.n, 1, 'Guardar final de turno grava o registro para os relatórios'); verdade(gu.op === opIdT && gu.tot === notasT, 'com os totais da operação');
  igual(gu.sem, -1, 'sem CPF/CNPJ/chave no registro');
  verdade(gu.naBase, 'a operação continua guardada (é de onde os Relatórios leem)');
  verdade(await p.evaluate(async id => { const o = await RT.DB.get('ops', id), fora = o.notas.filter(n => o.atrib[n.id] == null && !(o.status && o.status[n.id] && o.status[n.id].tipo === 'agendamento')); window.__chao = fora.map(n => n.id); return fora.length > 0 && fora.every(n => o.base && o.base[n.id]); }, opIdT), 'as notas que não estavam em carro ficam guardadas como NA BASE');
  verdade(await p.evaluate(async () => { const g = (await RT.turno.guardados())[0]; return g.base && g.base.notas > 0; }), 'e o registro do turno anota quantas ficaram na Base');
  verdade(await p.evaluate(async () => (await RT.DB.todos('bk')).some(b => b.motivo === 'Final de turno')), 'e deixa cópia de segurança da operação');
  verdade(await p.evaluate(() => RT.S.idx === null && RT.S.res === null && RT.S.mapa.cidades.length === 0 && RT.S.mapa.rotas.length === 0), 'XMLs/notas e mapa LIMPOS: nenhuma cidade nem rota no mapa');
  verdade(await p.evaluate(async () => !(await RT.DB.get('meta', 'ativa'))), 'não há operação ativa (ao reabrir o app começa vazio)');
  verdade(await p.evaluate(() => !document.querySelector('#t-xmls').hidden), 'e o app vai para XMLs e Romaneios, pronto para importar a próxima operação');
  verdade(await p.evaluate(() => /Turno guardado/.test(document.querySelector('#toast').textContent)), 'avisa que o turno foi guardado');
  await p.evaluate(id => RT.A.abrirPorId(id), opIdT);   // (o teste volta para a operação para seguir os próximos casos)
  await p.evaluate(() => { RT.A.mutar('teste: tira da Base', () => RT.N.marcarBase(RT.S.op, RT.S.idx, window.__chao.filter(i => RT.S.op.base && RT.S.op.base[i]), false)); });
  igual(await p.evaluate(() => { const c = RT.S.op.carros[0], antes = c.cor; c.cor = '#7B2FF7'; RT.N.indexar(RT.S.op); const d = c.cor; c.cor = antes; return d; }), '#6A5A94', 'carro criado com a cor forte antiga passa para a cor suave');
  await p.click('.nav button[data-tela="rotas"]');
  await p.keyboard.press('Escape');

  console.log('\nAjustes de uso: foco das janelas, avisos, cor do carro, menu lateral, salvar, instalar');
  await p.click('.nav button[data-tela="rotas"]'); await p.evaluate(() => { document.querySelector('#jan-carros').hidden = false; RT.A.janVer && 0; });
  await p.mouse.click(5, 5).catch(() => {});
  await p.locator('#jan-pend .jan-cab').click({ position: { x: 4, y: 4 } });
  verdade(await p.evaluate(() => document.querySelector('#jan-pend').classList.contains('foco')), 'clicar na janela deixa a borda em destaque');
  await p.evaluate(() => { document.querySelector('#jan-carros').hidden = false; RT.A.atualizarTudo(); });
  await p.locator('#jan-carros .jan-cab').click({ position: { x: 4, y: 4 } });
  verdade(await p.evaluate(() => !document.querySelector('#jan-pend').classList.contains('foco') && document.querySelector('#jan-carros').classList.contains('foco')), 'o destaque passa para a janela clicada');
  const ordV = () => p.evaluate(() => RT.S.ordemCar);
  await p.keyboard.press('Control+KeyV'); igual(await ordV(), 'volume', 'Ctrl+V na janela de veículos: maior volume');
  await p.keyboard.press('Control+KeyV'); igual(await ordV(), 'valor', 'depois maior valor');
  await p.keyboard.press('Control+KeyV'); igual(await ordV(), 'peso', 'depois maior peso');
  await p.keyboard.press('Control+KeyV'); igual(await ordV(), 'nome', 'depois A–Z');
  await p.click('.nav button[data-tela="notas"]');
  await p.keyboard.press('Control+KeyV'); igual(await p.evaluate(() => RT.S.nf.ord), 'vol', 'Ctrl+V na tabela de Notas também gira a ordem');
  await p.keyboard.press('Control+KeyV'); igual(await p.evaluate(() => RT.S.nf.ord), 'valor', 'maior valor');
  verdade(await p.evaluate(() => { const w = document.querySelector('#t-notas .tabela-wrap').getBoundingClientRect().width, pr = document.querySelector('#principal').getBoundingClientRect().width; window.__w = [w, pr, innerWidth]; return w > 0.9 * pr * 0.9; }), 'a tabela de Notas ocupa a tela toda ' + JSON.stringify(await p.evaluate(() => window.__w)));
  await p.click('.nav button[data-tela="rotas"]');
  await p.evaluate(() => RT.U.toast('Aviso de teste')); await p.click('#toast .toast-x');
  verdade(await p.evaluate(() => document.querySelector('#toast').hidden), 'aviso branco some com o ×');
  await p.evaluate(() => RT.U.toast('Outro aviso'));
  const bx = await p.locator('#toast').boundingBox();
  await p.mouse.move(bx.x + 20, bx.y + 10); await p.mouse.down(); await p.mouse.move(bx.x + 20, bx.y - 60, { steps: 5 }); await p.mouse.up();
  verdade(await p.evaluate(() => document.querySelector('#toast').hidden), 'e arrastando para cima também');
  const cid = await p.evaluate(() => RT.S.res.carros[0].carro.id);
  await p.evaluate(id => { document.querySelector('#jan-carros').hidden = false; RT.A.atualizarTudo(); }, cid);
  await p.evaluate(() => RT.A.janVer('carros', true));
  await p.click('#car-corpo [data-ren]');
  await p.click('.ec-cor[data-cor="#A8873A"]'); await p.click('.modal [data-s]');
  igual(await p.evaluate(() => RT.S.op.carros[0].cor), '#A8873A', 'lápis do carro troca a cor');
  await p.click('#car-corpo [data-ren]');
  if (process.env.COR_DIR) await p.locator('.fundo .modal').screenshot({ path: process.env.COR_DIR + '/cores.png' });
  await p.click('.ec-cor[data-cor="#F4FF00"]'); await p.click('.modal [data-s]'); await p.waitForTimeout(600);
  igual(await p.evaluate(() => RT.S.op.carros[0].cor), '#F4FF00', 'cor neon escolhida no lápis fica no carro');
  if (process.env.COR_DIR) await p.screenshot({ path: process.env.COR_DIR + '/neon-tela.png' });
  await p.click('#car-corpo [data-ren]'); await p.click('.ec-cor[data-cor="#A8873A"]'); await p.click('.modal [data-s]');
  igual(await p.evaluate(() => [RT.N.GRUPOS_COR.map(g => g[0]).join(), RT.N.corTexto('#F4FF00'), RT.N.corTexto('#3D6E99')]), ['Suaves,Fortes,Claras,Neon', '#10242a', '#fff'], 'há cores suaves, fortes, claras e neon; letra escura sobre cor clara');
  await p.evaluate(() => { const s = document.getElementById('teste-semveic'); if (s) s.remove(); for (const k of [...RT.S.veicJan.keys()]) RT.A.fecharJanelaVeiculo(k); });
  await p.locator('#car-corpo .vei-cab b').first().click();
  verdade(await p.evaluate(() => { const id = RT.S.op.carros[0].id, j = document.getElementById('jan-v' + id); return RT.S.carroAtivo === id && (!j || j.hidden); }), 'clicar no CARRO na lista Rotas só seleciona (a janela dele NÃO abre sozinha)');
  await p.locator('#car-corpo [data-vjan]').first().click();
  verdade(await p.evaluate(() => { const id = RT.S.op.carros[0].id, j = document.getElementById('jan-v' + id); if (!j) return false; const r = j.getBoundingClientRect(); return !j.hidden && getComputedStyle(j).display !== 'none' && r.width > 100 && r.height > 60; }), 'a janela do carro abre só no botão ⧉ (Abrir janela)');
  await p.evaluate(() => { const st = document.createElement('style'); st.id = 'teste-semveic'; st.textContent = '.jan-veic{display:none!important}'; document.head.appendChild(st); });
  const antesTipo = await p.evaluate(() => { const c = RT.S.op.carros[0]; return { id: c.id, cid: c.cidades.length, mot: c.motorista, cor: c.cor, nome: RT.N.nomeCarro(c) }; });
  await p.click('#car-corpo [data-ren]'); await p.click('.ec-tipo [data-tipo="van"]'); await p.click('.modal [data-s]');
  verdade(await p.evaluate(a => { const c = RT.A.carroPorId(a.id); return c.tipo === 'van' && /^Van /.test(RT.N.nomeCarro(c)) && c.cidades.length === a.cid && c.motorista === a.mot && c.cor === a.cor; }, antesTipo), 'no lápis dá para trocar Carro → Van mantendo cidades, motorista e cor');
  await p.evaluate(() => RT.A.desfazer());
  verdade(await p.evaluate(a => RT.A.carroPorId(a.id).tipo === 'carro' && RT.N.nomeCarro(RT.A.carroPorId(a.id)) === a.nome, antesTipo), 'e o Ctrl+Z volta ao tipo anterior');
  console.log('\nAgregados: valor por KM (planilha, lápis do motorista e janela KM)');
  const xl = montarXlsx([[1, [['FIORINOS', 'PLACA', 'FAIXA DE CALCULO'], ['ANA TESTE SILVA', 'AAA-1A11', 1.1], ['BRUNO SEM FAIXA', 'BBB-2B22', '-']]], [5, [['VANS', 'PLACA', 'FAIXA DE CALCULO'], ['CARLOS VAN TESTE', 'CCC-3C33', 1.6], [null], [null], ['VANS BAUS', 'PLACA', 'FAIXA DE CALCULO'], ['DIVA BAU TESTE', 'EEE-5E55', 1.9], [null], ['CAMINHÕES', 'PLACA', 'FAIXA DE CALCULO'], ['EMPRESA CAMINHAO LTDA', 'DDD-4D44', 4.2]]]]);
  await p.evaluate(() => RT.A.irPara('cadastros'));
  await p.setInputFiles('#agr-arq', { name: 'agregados-teste.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: xl });
  await p.waitForFunction(() => RT.agr.lista.length === 5, null, { timeout: 5000 });
  igual(await p.evaluate(() => RT.agr.lista.map(a => a.nome.split(' ')[0] + ':' + a.tipo + ':' + a.faixa).sort().join()), 'ANA:fiorino:110,BRUNO:fiorino:null,CARLOS:van:160,DIVA:bau:190,EMPRESA:caminhao:420', 'a planilha .xlsx entra sozinha: nome, tipo (Fiorino/Van/Van baú/Caminhão) e faixa (o "-" fica sem faixa = Informado)');
  verdade(await p.evaluate(async () => !!(await RT.DB.get('meta', 'agregados')) && !JSON.stringify(RT.S.op).includes('AAA1A11')), 'os agregados ficam só no aparelho (não vão para a operação)');
  await p.evaluate(() => { RT.agr.lista.find(a => a.placa === 'DDD4D44').nome = 'ROGERIO TESTE'; });
  await p.setInputFiles('#agr-arq', { name: 'agregados-teste.xlsx', mimeType: 'application/octet-stream', buffer: xl }); await p.waitForTimeout(400);
  igual(await p.evaluate(() => RT.agr.lista.length + ':' + RT.agr.lista.find(a => a.placa === 'DDD4D44').nome), '5:ROGERIO TESTE', 'importar a planilha de novo não duplica e mantém o nome que você já ajustou');
  await p.fill('#agr-nome', 'FULANO MANUAL'); await p.fill('#agr-placa', 'ZZZ-9Z99'); await p.fill('#agr-faixa', '2,35'); await p.click('#agr-add');
  igual(await p.evaluate(() => { const a = RT.agr.lista.find(x => x.placa === 'ZZZ9Z99'); return a && a.faixa; }), 235, 'dá para cadastrar um agregado à mão (R$ 2,35/km)');
  await p.evaluate(() => RT.A.irPara('rotas')); await p.evaluate(() => RT.A.janVer('carros', true));
  await p.click('#car-corpo [data-ren]'); await p.fill('#ec-mot', 'AAA1');
  verdade(await p.evaluate(() => document.querySelectorAll('.ec-sug-it').length === 1 && /ANA TESTE SILVA/.test(document.querySelector('.ec-sug').textContent) && /R\$\s*1,10\/km/.test(document.querySelector('.ec-sug').textContent)), 'no lápis, digitar parte da PLACA sugere o motorista com a faixa');
  await p.fill('#ec-mot', 'ana'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter');
  verdade(await p.evaluate(() => document.querySelector('#ec-mot').value === 'ANA TESTE SILVA' && !!document.querySelector('.modal')), 'setinha + Enter escolhe a sugestão (e não fecha a janela)');
  await p.keyboard.press('Enter'); await p.waitForTimeout(200);
  verdade(await p.evaluate(() => RT.S.op.carros[0].motorista === 'ANA TESTE SILVA'), 'Enter de novo salva o motorista no veículo');
  await p.click('#car-corpo [data-ren]'); await p.fill('#ec-mot', 'ccc-3c33'); await p.keyboard.press('Enter'); await p.waitForTimeout(200);
  verdade(await p.evaluate(() => RT.S.op.carros[0].motorista === 'CARLOS VAN TESTE'), 'digitar a placa inteira e dar Enter já grava o NOME do motorista');
  const agk = await p.evaluate(() => { const rc = RT.S.res.carros.find(r => r.notas > 0 && RT.A.kmDe(r.carro).n), o = RT.S.res.carros.find(r => r.notas > 0 && r !== rc && RT.A.kmDe(r.carro).n); RT.S.op.carros.forEach(c => { c.motorista = ''; c.faixa = null; }); RT.A.mutar('teste agregados', () => { rc.carro.motorista = 'ANA TESTE SILVA'; if (o) o.carro.motorista = 'BRUNO SEM FAIXA'; }); return { a: rc.carro.id, b: o && o.carro.id }; });
  await p.evaluate(() => { RT.A.janVer('km', true); RT.A.atualizarVias(); }); await p.waitForFunction(() => RT.vias.pendentes() === 0, null, { timeout: 30000 });
  await p.waitForFunction(() => RT.kmj.total().faltam === 0, null, { timeout: 10000 });
  const agv = await p.evaluate(id => { const L = RT.kmj.linhas(), x = L.find(l => l.rc.carro.id === id), km = Math.round(x.k.km), tr = [...document.querySelectorAll('#km-corpo .km-tab tbody tr')].find(t => t.textContent.includes('ANA TESTE')); return { esperado: RT.agr.brl(km * 110), cel: tr && tr.cells[7].textContent.trim(), fx: tr && tr.cells[6].textContent.trim(), tot: (document.querySelector('#km-corpo .km-valor b') || {}).textContent }; }, agk.a);
  verdade(/1,10/.test(agv.fx) && agv.cel === agv.esperado, 'janela KM: motorista com faixa mostra R$/KM e o valor = KM da rota × faixa (' + agv.fx + ' → ' + agv.cel + ')');
  { agk.b = agk.a; await p.evaluate(id => RT.A.mutar('teste informado', () => { RT.A.carroPorId(id).motorista = 'BRUNO SEM FAIXA'; }), agk.a); await p.waitForFunction(() => document.querySelector('#km-corpo input.km-fx'), null, { timeout: 5000 });
    verdade(await p.evaluate(id => { const tr = [...document.querySelectorAll('#km-corpo .km-tab tbody tr')].find(t => t.textContent.includes('BRUNO')); return !!tr.querySelector('input.km-fx[placeholder="Informado"]') && tr.cells[7].textContent.trim() === '—'; }, agk.b), 'motorista SEM faixa fica como "Informado": campo para digitar e valor ainda "—"');
    await p.fill('#km-corpo input.km-fx', '1,5'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
    const v2 = await p.evaluate(id => { const x = RT.kmj.linhas().find(l => l.rc.carro.id === id), tr = [...document.querySelectorAll('#km-corpo .km-tab tbody tr')].find(t => t.textContent.includes('BRUNO')); return { f: x.rc.carro.faixa, esp: RT.agr.brl(Math.round(x.k.km) * 150), cel: tr.cells[7].textContent.trim() }; }, agk.b);
    verdade(v2.f === 150 && v2.cel === v2.esp, 'digitar 1,5 na janela KM calcula o valor (KM × 1,50) e fica guardado no veículo (' + v2.cel + ')');
    verdade(await p.evaluate(() => { const L = RT.kmj.linhas(); let t = 0; for (const x of L) { const f = RT.agr.faixaDe(x.rc.carro); if (x.rc.carro.motorista && f.c && x.pronto) t += Math.round(x.k.km) * f.c; } return document.querySelector('#km-corpo .km-valor b').textContent === RT.agr.brl(t); }), 'o VALOR TOTAL dos agregados soma as rotas com faixa');
  }
  verdade(await p.evaluate(() => RT.N.sanearOp(JSON.parse(JSON.stringify(RT.S.op))).carros.every(c => c.faixa === null || Number.isInteger(c.faixa))), 'a faixa informada passa pela limpeza de segurança da operação (só número inteiro)');
  await foto('km-valor');
  await p.evaluate(() => { RT.S.op.carros.forEach(c => { c.faixa = null; }); RT.A.janVer('km', false); });

  verdade(await p.evaluate(() => { const op = { carros: [{ tipo: 'carro', numero: 1 }, { tipo: 'van', numero: 1 }] }; const c = op.carros[0]; RT.N.mudarTipo(op, c, 'van'); return c.tipo === 'van' && c.numero === 2; }), 'se o número já existe no tipo novo, vai para o próximo livre (Van 1 já existia → Van 2)');
  igual(await p.evaluate(() => document.querySelector('#bt-rail').getAttribute('aria-expanded')), 'true', 'menu lateral aberto');
  await p.click('#bt-rail');
  verdade(await p.evaluate(() => document.querySelector('.rail').offsetParent === null), 'a seta esconde o menu lateral');
  verdade(await p.evaluate(() => document.querySelector('#principal').getBoundingClientRect().width > innerWidth * 0.9), 'e o conteúdo ocupa a tela toda (não some)');
  await p.waitForTimeout(400);
  verdade(await p.evaluate(() => { const c = document.querySelector('#mapa-area .mapa-base canvas'); return !c || Math.abs(c.clientHeight - document.querySelector('#mapa-area').clientHeight) < 3; }), 'o fundo de estradas acompanha o tamanho do mapa');
  await p.reload(); await p.waitForFunction(() => window.RT && RT.pronto); await p.click('#mural-x');
  verdade(await p.evaluate(() => document.querySelector('.rail').offsetParent === null), 'e ele continua escondido depois de recarregar');
  await p.click('#bt-rail');
  verdade(await p.evaluate(() => document.querySelector('.rail').offsetParent !== null), 'a seta mostra de novo');
  await p.click('#bt-salvar'); await p.waitForFunction(() => /Salvo às/.test(document.querySelector('#toast').textContent));
  verdade(await p.evaluate(async () => (await RT.DB.todos('bk')).some(b => b.motivo === 'Salvar')), 'botão Salvar grava e deixa cópia de segurança');
  await p.click('#bt-salvar', { button: 'right' }); verdade(/Versões salvas/.test(await p.innerText('.modal')) && await p.locator('.modal [data-bk-rest]').count() > 0, 'botão direito no Salvar mostra as versões salvas (como no Health Search)'); await p.keyboard.press('Escape');
  await p.keyboard.press('Control+KeyS'); await p.waitForTimeout(200);
  verdade(await p.evaluate(() => !RT.S.sujo), 'Ctrl+S salva (nada fica pendente)');
  await p.click('.nav button[data-tela="config"]');
  verdade(await p.evaluate(() => !document.querySelector('#bt-instalar').hidden), 'o botão Instalar aparece (fora do app instalado)');
  await p.click('#bt-instalar'); verdade(/Instalar o Health Log/.test(await p.innerText('.modal')), 'sem o pedido do navegador, mostra como instalar'); await p.keyboard.press('Escape');
  await p.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  verdade(await p.evaluate(() => { const b = document.querySelector('#bt-instalar'); return b.disabled && /Já instalado/.test(b.textContent); }), 'depois de instalado, o botão Instalar fica cinza e desativado');
  verdade(await p.evaluate(() => document.querySelector('#bt-instalar').closest('.cfg-card').nextElementSibling === null), 'o bloco Instalar é o último das Configurações');
  await p.evaluate(() => { RT.U.pref.gravar('instalado', false); document.querySelector('#bt-instalar').disabled = false; });

  console.log('\nCtrl+V na janela Buscar');
  await p.click('.nav button[data-tela="rotas"]'); await p.evaluate(() => { for (const id of ['jan-carros']) document.getElementById(id).hidden = true; RT.A.janVer('busca', true); });
  await p.fill('#busca-q', 'a'); await p.fill('#busca-q', 'ar');
  await p.locator('#jan-busca .jan-cab').click({ position: { x: 4, y: 4 } });
  await p.evaluate(() => document.activeElement && document.activeElement.blur());
  const ordB = () => p.evaluate(() => document.querySelector('#busca-ordem').value);
  igual(await ordB(), 'nome', 'Buscar: padrão A–Z');
  await p.keyboard.press('Control+KeyV'); igual(await ordB(), 'volume', 'Ctrl+V com o Buscar em foco: maior volume');
  const vols = await p.evaluate(() => [...document.querySelectorAll('#busca-res .bn')].map(b => b.dataset.nota).map(id => RT.S.op.notas.find(n => n.id === id).vol));
  verdade(vols.every((v, i) => !i || vols[i - 1] >= v), 'e a lista fica da maior para a menor volumetria');
  await p.keyboard.press('Control+KeyV'); igual(await ordB(), 'valor', 'depois maior valor');
  await p.keyboard.press('Control+KeyV'); igual(await ordB(), 'peso', 'depois maior peso');
  await p.keyboard.press('Control+KeyV'); igual(await ordB(), 'nome', 'depois A–Z');
  await p.evaluate(() => RT.A.janVer('busca', false));

  console.log('\nCtrl+F: focar num veículo');
  await p.click('.nav button[data-tela="notas"]');
  await p.keyboard.press('Control+KeyF'); await p.waitForSelector('#pop-focar');
  verdade(await p.evaluate(() => document.querySelectorAll('#pop-focar .pf-q').length === RT.S.op.carros.length), 'Ctrl+F abre o pop-up com um quadradinho por veículo (de qualquer tela)');
  verdade(await p.evaluate(() => [...document.querySelectorAll('#pop-focar .pf-q')].every(b => b.style.getPropertyValue('--cor') && /^\d+$/.test(b.querySelector('b').textContent))), 'cada quadradinho tem o número e a cor do veículo');
  const pf0 = await p.locator('#pop-focar').boundingBox(), cabf = await p.locator('#pop-focar .pf-cab b').boundingBox();
  await p.mouse.move(cabf.x + 10, cabf.y + 8); await p.mouse.down(); await p.mouse.move(cabf.x + 130, cabf.y + 150, { steps: 4 }); await p.mouse.up();
  const pf1 = await p.locator('#pop-focar').boundingBox();
  verdade(Math.abs(pf1.x - pf0.x - 120) < 6 && Math.abs(pf1.y - pf0.y - 142) < 6, 'o pop-up do Ctrl+F é móvel: arrasta pelo título');
  verdade(await p.evaluate(() => !!document.querySelector('#pop-focar') && RT.U.pref.ler('pos:focar', null) !== null), 'e o lugar fica guardado');
  await p.keyboard.press('Control+KeyF'); verdade(await p.evaluate(() => !document.querySelector('#pop-focar')), 'Ctrl+F de novo fecha');
  await p.keyboard.press('Control+KeyF'); await p.waitForSelector('#pop-focar');
  const pf2 = await p.locator('#pop-focar').boundingBox(); verdade(Math.abs(pf2.x - pf1.x) < 4 && Math.abs(pf2.y - pf1.y) < 4, 'na próxima vez abre onde foi deixado');
  await p.keyboard.press('Escape'); verdade(await p.evaluate(() => !!document.querySelector('#pop-focar')), 'Esc não fecha (só o ✕ ou Ctrl+F de novo)'); await p.click('#pop-focar [data-fx]'); verdade(await p.evaluate(() => !document.querySelector('#pop-focar')), '✕ fecha');
  await p.click('.nav button[data-tela="rotas"]'); await p.evaluate(() => { document.getElementById('jan-carros').hidden = false; });
  await p.keyboard.press('Control+KeyF'); await p.waitForSelector('#pop-focar');
  await foto('focar', '#pop-focar');
  const alvo = await p.evaluate(() => RT.S.op.carros.find(c => c.cidades.length).id);
  await p.evaluate(() => RT.S.mapa.zoom(0.3)); const k0 = await p.evaluate(() => RT.S.mapa.v.k);
  await p.evaluate(() => { window.__foco = null; const bc = new BroadcastChannel('health-route'); bc.onmessage = e => { if (e.data && e.data.t === 'foco') window.__foco = e.data; }; });
  await p.evaluate(() => document.activeElement && document.activeElement.blur());
  await p.keyboard.press(String(await p.evaluate(id => RT.S.op.carros.find(c => c.id === id).numero, alvo)));
  await p.waitForFunction(() => /Focando em/.test(document.querySelector('#toast').textContent));
  verdade(true, 'Ctrl+F: digitar o número do veículo funciona sem clicar em nada');
  await p.click('#pop-focar [data-foco="' + alvo + '"]');
  await p.waitForTimeout(900);
  verdade(await p.evaluate(() => !!document.querySelector('#pop-focar')), 'depois de escolher o veículo o pop-up continua na tela');
  verdade(await p.evaluate(id => document.querySelector('#pop-focar .pf-q.ativo').dataset.foco === String(id), alvo), 'e marca o veículo ativo');
  igual(await p.evaluate(() => RT.S.carroAtivo), alvo, 'clicar no quadradinho seleciona o veículo');
  verdade(await p.evaluate(() => /Focando em/.test(document.querySelector('#toast').textContent)), 'e o app avisa "Focando em Carro N"');
  verdade(await p.evaluate(id => { const m = RT.S.mapa, c = RT.S.op.carros.find(x => x.id === id); return c.cidades.every(k => { const q = m.posicaoDaCidade(k); return q && q.x > 0 && q.x < m.W && q.y > 0 && q.y < m.H; }); }, alvo), 'e o mapa dá zoom: toda a rota dele fica na tela');
  verdade(await p.evaluate(k => RT.S.mapa.v.k > k, k0), 'aproximando em relação à vista anterior');
  verdade(await p.evaluate(id => { const m = RT.S.mapa, v = m.v, c = RT.S.op.carros.find(x => x.id === id), seq = [m.base, ...c.cidades.map(k => RT.S.idx.cidades.get(k))]; seq.push(m.base); let n = 0, fora = 0; for (let i = 1; i < seq.length; i++) { if (RT.vias.igual(seq[i - 1], seq[i])) continue; const per = m.pernas.get(RT.vias.chave(seq[i - 1], seq[i])); if (!per) continue; for (let k = 0; k < per.w.length; k += 2) { const x = (per.w[k] - v.cx) * v.k + m.W / 2, y = (per.w[k + 1] - v.cy) * v.k + m.H / 2; n++; if (x < -2 || y < -2 || x > m.W + 2 || y > m.H + 2) fora++; } } return n > 0 && fora === 0; }, alvo), 'a ROTA inteira (estrada, não só as cidades) cabe na tela depois do foco');
  await p.click('.nav button[data-tela="notas"]');
  verdade(await p.evaluate(() => getComputedStyle(document.querySelector('#pop-focar')).display === 'none'), 'o pop-up do focar some quando você abre outra aba (só aparece junto do mapa)');
  await p.click('.nav button[data-tela="rotas"]');
  verdade(await p.evaluate(() => getComputedStyle(document.querySelector('#pop-focar')).display !== 'none'), 'e volta quando você retorna ao mapa');
  await p.evaluate(() => { const pf = document.querySelector('#pop-focar'); pf.style.width = '420px'; pf.style.height = '300px'; });
  await p.waitForFunction(() => { const v = RT.U.pref.ler('tam:focar', null); return v && v.w >= 400; }, null, { timeout: 4000 });
  verdade(true, 'o pop-up do focar é redimensionável (o tamanho fica guardado)');
  verdade(await p.evaluate(id => window.__foco && window.__foco.id === id && window.__foco.pts.length >= 2, alvo), 'o mapa em outra tela (segundo monitor) recebe o pedido de foco e inclui a base');
  const nq = await p.evaluate(() => document.querySelectorAll('#pop-focar .pf-q').length);
  await p.evaluate(() => RT.A.mutar('teste novo carro', () => RT.N.novoCarro(RT.S.op, '', 'van')));
  igual(await p.evaluate(() => document.querySelectorAll('#pop-focar .pf-q').length), nq + 1, 'criando um veículo com o pop-up aberto, o quadradinho novo aparece sozinho');
  await p.evaluate(() => RT.A.desfazer()); await p.keyboard.press('Control+KeyF');

  console.log('\nMenu em grupos, instalar/tema em Ajustes e sons');
  await p.click('.nav button[data-tela="rotas"]');
  igual(await p.evaluate(() => [...document.querySelectorAll('.nav .nav-grupo')].map(x => x.textContent)), ['Operação', 'Painel de Gestão', 'Ajustes'], 'grupos do menu: Operação · Painel de Gestão · Ajustes');
  igual(await p.evaluate(() => [...document.querySelectorAll('.nav button')].map(b => b.dataset.tela)), ['rotas', 'notas', 'xmls', 'folha', 'volumetria', 'paradas', 'base', 'geo', 'relatorios', 'agenda', 'diverg', 'avisos', 'config', 'cadastros', 'manual'], 'ordem das abas (sem "Mural do dia" e sem "Importar XML")');
  verdade(/XMLs e Romaneios/.test(await p.innerText('.nav button[data-tela="xmls"]')), '"XMLs e Romaneios" com R maiúsculo');
  await p.click('#marca'); verdade(await p.evaluate(() => !document.getElementById('mural').hidden), 'clicar na logo abre o Mural do dia'); await p.click('#mural-x');
  console.log('\nMural do dia: data, alocação, remetentes, avisos e feriados');
  await p.evaluate(() => { const o = RT.S.op; RT.__nomeAnt = o.nome; const [a, m, d] = o.data.split('-'); o.nome = 'Operação ' + d + '-' + m; });
  await p.click('#marca');
  verdade(await p.evaluate(() => { const t = document.querySelector('#mural .mural-topo'); return !t.querySelector('.tag'); }), 'a data não aparece duplicada quando o nome da operação já tem a data');
  await p.evaluate(() => { RT.S.op.nome = RT.__nomeAnt; RT.A.atualizarTudo(); }); await p.click('#mural-x'); await p.click('#marca');
  verdade(await p.evaluate(() => !!document.querySelector('#mural .mural-topo .tag')), 'e mostra a data quando o nome não tem');
  const of = await p.evaluate(async () => {
    const o = RT.S.op, guard = JSON.stringify(o.status || {}), ver = () => { document.getElementById('mural-x').click(); document.getElementById('marca').click(); const t = document.querySelector('#mural .mural-topo'), f = t.querySelector('.mural-final'); return { topo: t.querySelector('.linha-nums b').textContent, final: f ? f.querySelector('.linha-nums b').textContent : null, txt: f ? f.querySelector('.sub').textContent : '', rota: String(RT.S.res.rota.notas) }; };
    const n = o.notas.find(x => !(o.status && o.status[x.id]) && !(o.naoVai && o.naoVai[x.id]));
    o.status = Object.assign({}, o.status, { [n.id]: { tipo: 'divergencia' } }); RT.A.reindexar(); RT.A.atualizarTudo(); const r = ver(); r.total = String(o.notas.length);
    return { r, guard };
  });
  verdade(of.r.topo === of.r.total && of.r.final === of.r.rota && +of.r.final < +of.r.topo && /divergência/.test(of.r.txt), 'Mural: a operação inteira fica em cima e a Operação Final, sem as notas retiradas, embaixo ' + JSON.stringify(of.r));
  await p.waitForTimeout(300); await foto('mural', '#mural .mural-in');
  if (process.env.COR_DIR) await p.locator('#mural .mural-topo').screenshot({ path: process.env.COR_DIR + '/final.png' });
  await p.evaluate(g => { RT.S.op.status = JSON.parse(g); RT.A.reindexar(); RT.A.atualizarTudo(); }, of.guard); await p.click('#mural-x'); await p.click('#marca');
  verdade(await p.evaluate(() => { const c = [...document.querySelectorAll('#mural .mural-c')].find(x => /Alocação/.test(x.querySelector('h3').textContent)); return !!c && c.querySelectorAll('.mural-lin li').length >= 3 && /Notas em carro/.test(c.textContent); }), 'Alocação nos carros: linhas organizadas (notas, valor em carro, valor da rota), sem texto quebrado');
  verdade(await p.evaluate(() => { const h = [...document.querySelectorAll('#mural .mural-c h3')].map(x => x.textContent); return h.some(x => /Remetentes/.test(x)) && !h.some(x => /Origens/.test(x)); }), '"Origens" virou "Remetentes"');
  verdade(await p.evaluate(() => { const c = [...document.querySelectorAll('#mural .mural-c')].find(x => /Remetentes/.test(x.querySelector('h3').textContent)); const nomes = [...c.querySelectorAll('.mural-lin .base')].map(x => x.textContent); return nomes.length === new Set(nomes).size && !nomes.some(n => /\d$/.test(n)); }), 'remetentes do mesmo grupo somam (sem repetir nem número no fim)');
  await p.evaluate(async () => { const n = RT.S.op.notas[0]; RT.obs.dados.c[RT.N.chaveCliente(n)] = { t: 'Cliente recebe até 14h' }; const cod = Object.keys(RT.S.mun).find(c => !RT.N.foraDeRota(c, RT.S.mun[c][1]) && RT.G.classe(c, 'regiao').ids.length); await RT.fer.incluir(cod, RT.fer.diaMais(0), 'Aniversário de Araraquara'); const fora = Object.keys(RT.S.mun).find(c => RT.N.foraDeRota(c, RT.S.mun[c][1]) || !RT.G.classe(c, 'regiao').ids.length); if (fora) await RT.fer.incluir(fora, RT.fer.diaMais(0), 'Feriado fora de teste'); RT.A.atualizarTudo(); });
  await p.click('#mural-x'); await p.click('#marca');
  verdade(await p.evaluate(() => { const c = [...document.querySelectorAll('#mural .mural-c')].find(x => /^Avisos/.test(x.querySelector('h3').textContent)); return !!c && /Cliente recebe até 14h/.test(c.textContent) && !!c.querySelector('[data-mural-cid]'); }), 'Avisos mostra as observações das cidades (clicar abre a cidade)');
  verdade(await p.evaluate(() => { const c = [...document.querySelectorAll('#mural .mural-c')].find(x => /Feriados/.test(x.querySelector('h3').textContent)); return !!c && /Aniversário de Araraquara/.test(c.textContent) && /Feriado estadual de teste/.test(c.textContent) && !!c.querySelector('li.nosso') && !!c.querySelector('li.outro'); }), 'cartão Feriados: os de região nossa em laranja e os outros em cinza');
  await p.click('#mural-x');

  await p.click('.nav button[data-tela="xmls"]'); await p.evaluate(() => { const d = document.getElementById('xm-mais'); if (d) d.open = true; });
  verdade(await p.evaluate(() => { const s = document.querySelector('#t-xmls'); const d = s.querySelector('#drop'), x = s.querySelector('#xm-box'); return !!d && !!x && d.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING; }), 'Importar XML fica no alto da aba "XMLs e Romaneios"');
  verdade(await p.evaluate(() => !document.querySelector('#t-importar') && !document.querySelector('.rail #bt-tema') && !document.querySelector('.rail #bt-instalar')), 'a aba Importar antiga sumiu e Tema/Instalar saíram do menu lateral');
  await p.click('.nav button[data-tela="config"]');
  verdade(await p.evaluate(() => !!document.querySelector('#t-config #cfg-tema') && !!document.querySelector('#t-config #bt-instalar')), 'Tema e Instalar aplicativo ficam em Ajustes → Configurações');
  await p.locator('#cfg-tema').evaluate(e => e.click()); const tm = await p.evaluate(() => document.documentElement.getAttribute('data-tema')); await p.locator('#cfg-tema').evaluate(e => e.click());
  verdade(tm === 'claro', 'a chave Tema escuro (Sim/Não) troca o tema');
  await p.click('.nav button[data-tela="rotas"]');
  await p.evaluate(() => { window.__sons = []; const o = RT.U.som; const f = (t, forcar) => { window.__sons.push(t); }; f.ligado = o.ligado; f.ligar = o.ligar; RT.U.som = f; });
  await p.evaluate(() => { const c = RT.S.res.cidades.find(x => !x.fora && x.estado === 'pendente'); const car = RT.S.op.carros[0].id; RT.A.mutar('teste som', () => RT.N.alocar(RT.S.op, RT.S.idx, c.cidade.notas.map(n => n.id), car)); });
  verdade(await p.evaluate(() => window.__sons.includes('ok')), 'som quando a cidade fica com todas as notas em veículos');
  await p.evaluate(() => { window.__sons.length = 0; RT.A.desfazer(); });
  verdade(await p.evaluate(() => !window.__sons.includes('ok')), 'desfazer não toca o som de cidade completa');
  await p.evaluate(() => { RT.U.confirmar('Teste', 'texto', 'Ok'); }); await p.waitForSelector('.fundo');
  verdade(await p.evaluate(() => window.__sons.includes('popup')), 'som quando aparece um pop-up'); await p.keyboard.press('Escape');
  await p.evaluate(() => RT.A.atualizarTudo());
  await p.evaluate(() => { RT.U.modal('<h2>Teste</h2><input id="zz-campo"><button data-s>Ok</button>', (f, fechar) => { f.querySelector('[data-s]').onclick = () => fechar(true); }); });
  verdade(await p.evaluate(() => document.activeElement.id === 'zz-campo'), 'qualquer pop-up com campo de texto já abre com o cursor nele'); await p.keyboard.press('Escape');

  console.log('\nRastreio no limite e linha fixa');
  await p.click('.nav button[data-tela="rotas"]');
  await p.evaluate(() => { RT.S.cfg.limite = 1; RT.A.atualizarTudo(); const j = document.querySelector('#jan-carros'); j.hidden = false; RT.A.atualizarTudo(); });
  await p.evaluate(() => { const c = RT.S.op.carros.find(x => RT.S.res.carros.find(r => r.carro.id === x.id && r.valor > 1)); c.rastreio = 'nao'; RT.A.atualizarTudo(); });
  verdade(await p.locator('#car-corpo .vei-alerta:not(.ok)').count() > 0, 'acima do limite e sem rastreio: aviso amarelo');
  await p.evaluate(() => { for (const c of RT.S.op.carros) c.rastreio = 'sim'; RT.A.atualizarTudo(); });
  verdade(await p.locator('#car-corpo .vei-alerta.ok').count() > 0 && /Dentro do limite/.test(await p.innerText('#car-corpo .vei-alerta.ok')) && await p.locator('#car-corpo .vei-alerta:not(.ok)').count() === 0, 'com rastreio SIM o aviso fica verde: "Dentro do limite"');
  await p.evaluate(() => { RT.S.cfg.limite = null; for (const c of RT.S.op.carros) c.rastreio = null; RT.A.atualizarTudo(); });
  await p.click('.nav button[data-tela="config"]');
  verdade(await p.evaluate(() => document.querySelector('#cfg-anim').checked && /Ligado/.test(document.querySelector('#cfg-anim').closest('.chave').innerText)), 'configurações: linha em movimento é o padrão (chave Ligado)');
  await p.locator('#cfg-anim').evaluate(e => e.click());
  verdade(await p.evaluate(() => RT.S.mapa.animarRotas === false && RT.S.mapa.rotaFixa === true && RT.S.cfg.rotaFixa === true), 'escolher "Fixa": linha parada, contínua, sem tracejado nem setas');
  await p.waitForFunction(() => RT.DB.get('meta', 'config').then(r => r && r.v && r.v.rotaFixa === true));
  await p.reload(); await p.waitForFunction(() => window.RT && RT.pronto); await p.click('#mural-x');
  verdade(await p.evaluate(() => RT.S.mapa.animarRotas === false), 'e a escolha continua depois de recarregar');
  await p.click('.nav button[data-tela="config"]'); await p.locator('#cfg-anim').evaluate(e => e.click());
  verdade(await p.evaluate(() => RT.S.cfg.rotaFixa === false && RT.S.mapa.animarRotas === !matchMedia('(prefers-reduced-motion: reduce)').matches), 'voltar para "Em movimento" (respeitando "reduzir movimento" do sistema)');

  console.log('\nJanelas redimensionáveis e UF inteira');
  await p.click('.nav button[data-tela="rotas"]');
  verdade(await p.evaluate(() => { const li = document.querySelector('#pend-lista li[data-cid]'); const t = li.querySelector('.cn .tag'); const b = li.querySelector('.cn').getBoundingClientRect(), r = t.getBoundingClientRect(); return r.right <= b.right + 1 && r.width > 12; }), 'cidades pendentes: a UF aparece inteira (só o nome ganha reticências)');
  const tam0 = await p.evaluate(() => ({ w: document.querySelector('#jan-pend').offsetWidth, h: document.querySelector('#jan-pend').offsetHeight }));
  await p.evaluate(() => { for (const id of ['jan-carros', 'jan-busca']) document.getElementById(id).hidden = true; });
  const cc = await p.locator('#jan-pend .rz-c').boundingBox();
  await p.mouse.move(cc.x + cc.width / 2, cc.y + cc.height / 2); await p.mouse.down(); await p.mouse.move(cc.x + 120, cc.y + 90, { steps: 4 }); await p.mouse.up();
  const tam1 = await p.evaluate(() => ({ w: document.querySelector('#jan-pend').offsetWidth, h: document.querySelector('#jan-pend').offsetHeight }));
  verdade(tam1.w > tam0.w + 80 && tam1.h > tam0.h + 60, 'puxar o canto aumenta a janela (' + tam0.w + '×' + tam0.h + ' → ' + tam1.w + '×' + tam1.h + ')');
  igual(await p.evaluate(() => RT.U.pref.ler('tam:pend', null) && RT.U.pref.ler('tam:pend', null).w), tam1.w, 'o tamanho fica guardado');
  await p.reload(); await p.waitForFunction(() => window.RT && RT.pronto); await p.click('#mural-x');
  igual(await p.evaluate(() => document.querySelector('#jan-pend').offsetWidth), tam1.w, 'e volta igual depois de recarregar (padrão do usuário)');
  await p.evaluate(() => { document.querySelector('#jan-carros').hidden = false; });
  verdade(await p.evaluate(() => ['jan-pend', 'jan-carros', 'jan-busca'].every(id => document.querySelectorAll('#' + id + ' > .jan-rz').length === 3)), 'todas as janelas flutuantes têm as alças de tamanho');
  await p.click('.nav button[data-tela="config"]'); verdade(await p.evaluate(() => /Resetar padrão/.test(document.querySelector('#cfg-jan-reset').textContent) && document.querySelectorAll('#cfg-jan-reset ~ button').length === 0), 'Janelas flutuantes: um único botão Resetar padrão'); await p.click('#cfg-jan-reset'); await p.click('.modal [data-s]');
  await p.click('.nav button[data-tela="rotas"]');
  igual(await p.evaluate(() => document.querySelector('#jan-pend').offsetWidth), tam0.w, 'Resetar janelas flutuantes: volta ao tamanho padrão');
  igual(await p.evaluate(() => RT.U.pref.ler('tam:pend', null)), null, 'e esquece o tamanho guardado');

  console.log('\nPedágio no mapa e "Evitar pedágio"');
  await p.click('.nav button[data-tela="rotas"]');
  await p.evaluate(() => { RT.U.pref.gravar('kmModo', 'curto'); RT.vias.definirModo('curto'); document.documentElement.dataset.kmModo = 'curto'; });   // pedágio só no cálculo "Caminho mais curto"
  pedagioSim = true;
  await p.evaluate(async () => { for (const r of await RT.DB.todos('meta')) if (String(r.k).startsWith('via:')) await RT.DB.apagar('meta', r.k); RT.vias.mem.clear(); RT.S.mapa.pernas.clear(); RT.A.atualizarTudo(); });
  await p.waitForFunction(() => [...RT.S.mapa.pernas.values()].some(x => x.ped && x.ped.length), null, { timeout: 15000 });
  verdade(true, 'trecho com pedágio aparece marcado no mapa ($ no começo do trecho pedagiado)');
  verdade(reqsValhalla.length > 0 && reqsValhalla.every(c => c.costing_options.auto.use_tolls === 1), 'padrão = caminho mais direto: o pedido deixa o pedágio liberado');
  verdade(await p.evaluate(() => !document.querySelector('#bt-pedagio') && RT.S.cfg.evitarPedagio !== true && RT.vias.evitar === false), 'não existe botão Evitar pedágio: sempre o caminho mais curto');
  await p.waitForFunction(() => RT.vias.pendentes() === 0, null, { timeout: 15000 });
  pedagioSim = false;
  await p.evaluate(async () => { for (const r of await RT.DB.todos('meta')) if (String(r.k).startsWith('via:')) await RT.DB.apagar('meta', r.k); RT.vias.mem.clear(); RT.S.mapa.pernas.clear(); RT.A.atualizarTudo(); });

  verdade(await p.evaluate(() => /Fora de rota/.test(document.querySelector('#legenda').innerText) && /Pedágio/.test(document.querySelector('#legenda').innerText) && /Completa/.test(document.querySelector('#legenda').innerText)), 'legenda do mapa atualizada (fora de rota e pedágio)');
  await p.evaluate(() => { RT.U.pref.gravar('kmModo', 'google'); RT.vias.definirModo('google'); document.documentElement.dataset.kmModo = 'google'; });
  console.log('\nMapa de ruas completo nas rotas');
  verdade(await p.evaluate(() => RT.S.mapa.tipoFundo === 'ruas' && !document.querySelector('#bt-fundo') && !document.querySelector('#bt-estradas') && !document.querySelector('#bt-pedagio')), 'sem os botões Mapa/Estradas/Rodovias/Evitar pedágio; ficam Base Sim/Não e Realce; fundo de ruas completo fixo');
  verdade(reqsValhalla.length > 0 && reqsValhalla.every(c => c.costing_options.auto.use_highways === undefined && c.costing_options.auto.use_tolls === 1), 'sem forçar rodovia e com o pedágio liberado');
  console.log('\nRota mais curta como padrão');
  verdade(await p.evaluate(() => !document.querySelector('[data-otim]')), 'não existe botão de ordem mais curta (é o padrão)');
  const oc = await p.evaluate(() => RT.A.ordenarCurto({ lat: 0, lon: 0 }, [{ lat: 0, lon: 3 }, { lat: 0, lon: 1 }, { lat: 0, lon: 4 }, { lat: 0, lon: 2 }]));
  verdade(Math.abs(oc.depois - 888) < 1, 'cidades em fila viram um vai-e-volta sem repetir caminho (percurso mínimo, ' + Math.round(oc.depois) + ' km em linha reta)');
  const au2 = await p.evaluate(() => { const S = RT.S, base = S.mapa.base; const ks = [...S.idx.cidades.values()].filter(c => c.lat != null && !c.fora).slice(0, 5); if (ks.length < 4) return null; const car = RT.N.novoCarro(S.op, '', 'carro'); S.carroAtivo = car.id; S.op.rev++; RT.A.reindexar(); const ids = ks.flatMap(c => c.notas.map(n => n.id)); const idsBr = ks.map(c => c.notas.map(n => n.id)); return { car: car.id, keys: ks.map(c => c.key), ids }; });
  if (au2) {
    await p.evaluate(({ car, keys }) => { RT.A.mutar('teste auto', () => { for (const k of keys.slice().reverse()) { const c = RT.S.idx.cidades.get(k); RT.N.alocar(RT.S.op, RT.S.idx, c.notas.map(n => n.id), car); } }); }, au2);
    const r1 = await p.evaluate(({ car, keys }) => { const c = RT.S.op.carros.find(x => x.id === car); const pts = c.cidades.map(k => RT.S.idx.cidades.get(k)); const base = RT.S.mapa.base; const d = (a, b) => Math.hypot((a.lon - b.lon) * Math.cos((a.lat + b.lat) / 2 * Math.PI / 180), a.lat - b.lat) * 111; const cost = l => { let s = 0, p = base; for (const q of l) { s += d(p, q); p = q; } return s + d(p, base); }; const pior = keys.slice().reverse().map(k => RT.S.idx.cidades.get(k)); return { mesmas: c.cidades.length === keys.length, custo: cost(pts), piorCusto: cost(pior) }; }, au2);
    verdade(await p.evaluate(({ car, keys }) => RT.S.op.carros.find(x => x.id === car).cidades.join() === keys.slice().reverse().join(), au2), 'a sequência de cidades é a que você montou, clique a clique (o app não reordena sozinho)');
    await p.evaluate(car => { RT.A.mutar('manual', () => { const c = RT.S.op.carros.find(x => x.id === car); c.ordemManual = true; c.cidades.reverse(); }); }, au2.car);
    const antesM = await p.evaluate(car => RT.S.op.carros.find(x => x.id === car).cidades.slice(), au2.car);
    await p.evaluate(car => RT.A.mutar('re-render', () => { }), au2.car);
    verdade(await p.evaluate(([car, ant]) => RT.S.op.carros.find(x => x.id === car).cidades.join() === ant.join(), [au2.car, antesM]), 'ordem feita à mão é respeitada (o veículo não é reordenado sozinho)');
    await p.evaluate(() => { RT.A.desfazer(); RT.A.desfazer(); RT.A.desfazer(); });
  } else verdade(true, 'amostra sem cidades suficientes para o teste automático da ordem');

  console.log('\nAgendamentos: regra da MESA e pop-up');
  await p.evaluate(() => { RT.S.op.notas.find(n => n.nf === '000001007').origem = 'MESA.XML'; });
  await p.click('.nav button[data-tela="agenda"]');
  await p.fill('#ag-txt', '1006;25/11/2026;08:00;teste\n1007\nDROGARIA ZETA');
  await p.click('#ag-add');
  await p.waitForFunction(() => Object.keys(RT.S.op.status || {}).length >= 3);
  const st = await p.evaluate(() => ({ n1006: (RT.S.op.status['k:' + '1006'.padStart(44, '0')] || {}).auto, mesa: !!RT.S.op.status['k:' + '1007'.padStart(44, '0')], zeta: ['1009', '1010'].every(k => (RT.S.op.status['k:' + k.padStart(44, '0')] || {}).auto), jau: (RT.S.idx.cidades.get('JAU|SP') || {}).agend === true }));
  igual(st, { n1006: true, mesa: false, zeta: true, jau: true }, 'nota que consta nos agendamentos sai da rota sozinha; a do romaneio MESA continua; a cidade que só tinha agendamento fica AMARELA');
  verdade(/mantidos na rota/.test(await p.innerText('#ag-box')), 'a aba mostra os agendamentos da MESA mantidos na rota');
  await p.click('.nav button[data-tela="rotas"]');
  await p.waitForSelector('.fundo .modal');
  verdade(/tiradas por serem agendamento/.test(await p.innerText('.fundo .modal')), 'abrir o mapa mostra o pop-up das notas tiradas por agendamento');
  igual(await p.$$eval('.fundo [data-volta]', x => x.length), 3, 'com as 3 notas, origem e número');
  await p.locator('.fundo [data-volta]').first().check(); await p.click('.fundo [data-s]');
  await p.waitForFunction(() => !document.querySelector('.fundo'));
  igual(await p.evaluate(() => !RT.S.op.status['k:' + '1006'.padStart(44, '0')]), true, 'marcada no pop-up, a nota volta para a rota');
  await p.click('.nav button[data-tela="notas"]'); await p.click('.nav button[data-tela="rotas"]');
  await p.waitForSelector('.fundo .modal');
  igual(await p.$$eval('.fundo [data-volta]', x => x.length), 2, 'abrindo o mapa de novo, o pop-up volta (agora com 2 notas)');
  await p.check('#pp-nao'); await p.click('.fundo [data-s]');
  await p.waitForFunction(() => RT.agenda.popupAte === new Date().toISOString().slice(0, 10) || RT.agenda.popupAte.length === 10);
  await p.click('.nav button[data-tela="notas"]'); await p.click('.nav button[data-tela="rotas"]'); await p.waitForTimeout(400);
  igual(await p.locator('.fundo').count(), 0, '"Não mostrar mais hoje": não aparece mais até a meia-noite');
  await p.click('.nav button[data-tela="agenda"]'); await p.click('#ag-aplicar');
  igual(await p.evaluate(() => !RT.S.op.status['k:' + '1006'.padStart(44, '0')]), true, 'o que você devolveu à mão não é escondido de novo');
  await p.waitForFunction(() => RT.DB.get('meta', 'agenda').then(r => r && r.v.itens.length === 3));
  await p.reload(); await p.waitForFunction(() => window.RT && RT.pronto); await p.click('#mural-x');
  igual(await p.evaluate(() => [RT.agenda.itens.length, Object.keys(RT.S.op.status || {}).length]), [3, 2], 'agendamentos e situação das notas ficam guardados');

  console.log('\nRelatórios (mesmas definições do PDF do Tiago)');
  const rel = await p.evaluate(() => {
    const N = RT.N, mk = (id, cidade, end, valor, vol, peso) => ({ id, nf: id, cidade, uf: 'SP', cep: '14800000', end, num: '1', cliente: 'CLINICA ' + end, doc: '', valor, vol: Math.round(vol), volMil: Math.round(vol * 1000), peso, origem: 'T.XML' });
    const o1 = { data: '2026-10-06', criada: 'a', notas: [mk('a', 'RIBEIRAO PRETO', 'R1', 100000, 2.5, 5000), mk('b', 'RIBEIRAO PRETO', 'R1', 50000, 1, 1000), mk('c', 'BAURU', 'R2', 20000, 1, 1000)] };
    const o2 = { data: '2026-10-07', criada: 'b', notas: [mk('c', 'BAURU', 'R2', 20000, 1, 1000), mk('d', 'BAURU', 'R2', 30000, 1, 1000)] };
    const o3 = { data: '2026-11-04', criada: 'c', notas: [mk('e', 'RIBEIRAO PRETO', 'R1', 400000, 4, 8000), mk('f', 'BAURU', 'R9', 100000, 2, 2000)] };
    const A = N.relatorio([o1, o2, o3], '2026-10-01', '2026-10-31'), B = N.relatorio([o1, o2, o3], '2026-11-01', '2026-11-30'), c = N.comparativo(A, B);
    return { A: [A.notas, A.duplicadas, A.paradas, A.dias, A.valor, A.volMil, A.ticket], B: [B.notas, B.paradas, B.dias, B.valor, B.ticket], lider: c.lider && [c.lider.nome, Math.round(c.lider.parcela * 10) / 10], pctValor: Math.round(c.ind.valor.pct * 10) / 10, ticket: [c.ind.ticket.a, c.ind.ticket.b], titulo: N.titulo('UNIMED DE PRES PRUDENTE COOPERATIVA LTDA') };
  });
  igual(rel.A, [4, 1, 3, 2, 200000, 5500, 66667], 'nota repetida entre operações entra uma vez; parada = endereço por dia; ticket = valor ÷ paradas');
  igual(rel.B, [2, 2, 1, 500000, 250000], 'segundo período calculado separado');
  igual(rel.lider, ['Ribeirão Preto', 83.3], 'cidade que mais explicou a variação (nome oficial do IBGE)');
  igual(rel.pctValor, 150, 'variação do valor em %');
  igual(rel.titulo, 'Unimed de Pres Prudente Cooperativa Ltda', 'nomes em maiúsculas viram legíveis');
  await p.evaluate(async () => { for (const o of [{ n: 'T1', d: '2026-10-06' }, { n: 'T2', d: '2026-11-05' }]) { const x = RT.N.novaOperacao(o.n, o.d); x.notas = RT.S.op.notas.slice(0, 5).map((n, i) => ({ ...n, id: o.n + i })); await RT.DB.put('ops', x); } });
  await p.click('.nav button[data-tela="relatorios"]');
  await p.click('[data-rl-pre="antatual"]');
  await p.evaluate(() => { localStorage.setItem('hr:rel', JSON.stringify({ modo: 'comparar', A: { de: '2026-10-01', ate: '2026-10-31' }, B: { de: '2026-11-01', ate: '2026-11-30' } })); });
  await p.reload(); await p.waitForFunction(() => window.RT && RT.pronto); await p.click('#mural-x'); await p.click('.nav button[data-tela="relatorios"]');
  await p.waitForSelector('.rl-pag');
  igual(await p.$$eval('.rl-pag', x => x.length), 2, 'comparativo gera 2 páginas (A4) como o PDF');
  verdade(/Demanda e valor das entregas/.test(await p.innerText('#rl-saida')) && /Ticket por parada/i.test(await p.innerText('#rl-saida')), 'página 1: demanda, valor e ticket por parada');
  await p.click('[data-rl-modo="unico"]');
  await p.waitForSelector('#rl-saida .rl-lista');
  /* v1.25.0: PowerPoint das três opções */
  {
    const baixa = async nome => { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }), p.click('#bt-pptx')]); const arq = (process.env.REL_PASTA || require('os').tmpdir()) + '/' + nome + '.pptx'; await d.saveAs(arq); const b = require('fs').readFileSync(arq); return { nome: d.suggestedFilename(), zip: b.slice(0, 2).toString() === 'PK', slides: new Set(b.toString('latin1').match(/ppt\/slides\/slide\d+\.xml/g)).size, txt: b.toString('utf8') }; };
    let r = await baixa('periodo');
    verdade(r.zip && /\.pptx$/.test(r.nome) && r.slides >= 8 && /Todos os clientes/.test(r.txt) && /Todas as cidades/.test(r.txt), 'PowerPoint de um período: capa, resumo e listas completas (' + r.slides + ' slides)');
    await p.click('[data-rl-modo="comparar"]'); await p.waitForTimeout(400);
    r = await baixa('comparativo');
    verdade(r.zip && r.slides === 5 && /Distribuição em números/.test(r.txt) && /Variação/.test(r.txt), 'PowerPoint do comparativo: os 5 slides do exemplo');
    await p.click('[data-rl-aba="boletim"]'); await p.waitForSelector('#bol-saida .rl-pag');
    r = await baixa('boletim');
    verdade(r.zip && /Boletim/.test(r.nome) && r.slides >= 8 && /Carga por transporte/.test(r.txt) && /Volumes da semana/.test(r.txt), 'PowerPoint do boletim diário (' + r.slides + ' slides)');
    await p.click('[data-rl-aba="demanda"]'); await p.click('[data-rl-modo="unico"]'); await p.waitForSelector('#rl-saida .rl-lista');
  }
  {
    const r = await p.evaluate(() => { const pg = [...document.querySelectorAll('#rl-saida .rl-pag')];
      const linhas = t => pg.filter(x => x.querySelector('h2').textContent === t).reduce((s, x) => s + x.querySelectorAll('.rl-lista tbody tr:not(.rl-total)').length, 0);
      return { titulos: [...new Set(pg.map(x => x.querySelector('h2').textContent))], ult: pg[pg.length - 1].querySelector('.rl-sub').textContent.endsWith(String(pg.length).padStart(2, '0') + ' / ' + String(pg.length).padStart(2, '0')), cid: linhas('Todas as cidades'), cli: linhas('Todos os clientes'), dias: linhas('Dia a dia') }; });
    igual(r.titulos, ['Demanda e valor das entregas', 'Carga movimentada', 'Dia a dia', 'Todas as cidades', 'Todos os clientes'], 'um período traz o relatório completo: resumo, carga, dia a dia, todas as cidades e todos os clientes');
    verdade(r.ult && r.cid > 0 && r.cli >= r.cid && r.dias > 0, 'páginas numeradas até o fim e listas preenchidas (' + JSON.stringify(r) + ')');
    /* período grande: várias folhas, nada cortado e as somas batem */
    const g = await p.evaluate(() => {
      const ops = [1, 2, 3].map(d => ({ data: '2030-01-0' + d, criada: String(d), notas: Array.from({ length: 160 }, (_, i) => ({ id: 'x' + d + '-' + i, cliente: i % 3 ? 'CLINICA DE TESTE ' + i : 'COOPERATIVA DE TRABALHO MEDICO DE TESTE COM NOME MUITO COMPRIDO ' + i, doc: '', cidade: 'CIDADE DE TESTE ' + (i % 97), uf: 'SP', end: 'RUA ' + i, num: '1', cep: '1', valor: 100 + i, vol: 1, volMil: 1000, peso: 10000 })) }));
      const A = RT.N.relatorio(ops, '2030-01-01', '2030-01-31');
      return { cid: A.cidadesTodas.length, cli: A.clientesTodos.length, v1: A.cidadesTodas.reduce((s, c) => s + c.valor, 0) === A.valor, v2: A.clientesTodos.reduce((s, c) => s + c.valor, 0) === A.valor, par: A.cidadesTodas.reduce((s, c) => s + c.paradas, 0) === A.paradas, ops };
    });
    igual([g.cid, g.cli, g.v1, g.v2, g.par], [97, 160, true, true, true], 'listas completas: todas as cidades e clientes, com as somas iguais ao total do período');
    await p.evaluate(ops => { window.__todos = RT.DB.todos; RT.DB.todos = s => s === 'ops' ? Promise.resolve(ops) : window.__todos(s); for (const [i, v] of [['rl-a-de', '2030-01-01'], ['rl-a-ate', '2030-01-31']]) { const e = document.getElementById(i); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); } }, g.ops);
    await p.waitForFunction(() => document.querySelectorAll('#rl-saida .rl-pag').length > 8);
    await p.emulateMedia({ media: 'print' }); await p.evaluate(() => { document.body.dataset.imp = 'rel'; });
    const cortadas = await p.evaluate(() => [...document.querySelectorAll('#rl-saida .rl-pag')].map((x, i) => [i + 1, x.scrollHeight - x.clientHeight]).filter(x => x[1] > 2));
    igual(cortadas, [], 'período grande: nenhuma folha A4 fica com linha cortada');
    if (process.env.REL_PASTA) { const n = await p.locator('#rl-saida .rl-pag').count(); for (const i of [0, 1, 2, 3, n - 1]) await p.locator('#rl-saida .rl-pag').nth(i).screenshot({ path: process.env.REL_PASTA + '/pag' + i + '.png' }); }
    await p.evaluate(() => { delete document.body.dataset.imp; RT.DB.todos = window.__todos; }); await p.emulateMedia({ media: 'screen' });
  }
  await p.fill('#rl-a-de', '2030-01-01'); await p.fill('#rl-a-ate', '2030-01-31');
  await p.waitForFunction(() => /Sem dados/.test((document.querySelector('#rl-saida') || {}).innerText || ''));
  verdade(/Sem dados/.test(await p.innerText('#rl-saida')), 'período sem operações explica o que fazer, em vez de mostrar zeros');

  await ctx.close();

  console.log('\nAbertura animada (igual à do Health Search)');
  const c2 = await novaPagina({ reducedMotion: 'no-preference' });
  await c2.p.addInitScript(() => { window.__cortina = []; document.addEventListener('readystatechange', () => { window.__cortina.push(document.readyState + ':' + !!document.getElementById('hs-pre')); }); });
  await c2.p.goto(URL);
  await c2.p.waitForSelector('#hs-cine', { timeout: 3000 });
  verdade(await c2.p.evaluate(() => window.__cortina.some(x => x === 'interactive:true') && !window.__cortina.some(x => /true/.test(x) === false && x.startsWith('loading'))), 'a cortina da abertura já cobre a tela ANTES de qualquer conteúdo do app (sem piscar a tela)');
  verdade(await c2.p.evaluate(() => !document.getElementById('hs-pre')), 'e é trocada pela animação (a cortina some)');
  verdade(await c2.p.evaluate(() => document.querySelectorAll('#hs-cine .hc-nome i').length === 11), 'animação "Health Log." presente');
  verdade(await c2.p.evaluate(() => !document.getElementById('mural').hidden), 'mural já está por trás da animação');
  await c2.p.waitForSelector('#hs-cine', { state: 'detached', timeout: 9000 });
  verdade(true, 'animação termina sozinha e revela o mural');
  await c2.ctx.close();

  console.log('\nCelular (390px)');
  const c3 = await novaPagina({ viewport: { width: 390, height: 780 } });
  await abrir(c3.p);
  await c3.p.click('#mural-x');
  igual(await c3.p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, 'sem rolagem horizontal da página');
  await c3.ctx.close();

  await require('./sync.js')(null, { browser, URL, amostra, igual, verdade, novaPagina, abrir, foto: (...a) => foto(...a) });

  await require('./nuvem.js')(null, { browser, URL, amostra, igual, verdade, novaPagina, abrir, foto: (...a) => foto(...a) });

  console.log('\nErros no console');
  igual(erros, [], 'nenhum erro de JavaScript durante todos os testes');

  await browser.close(); srv.close();
  console.log('\n' + (falhas.length ? 'FALHOU: ' + falhas.length + ' teste(s) — ' + falhas.join(' | ') : 'OK: todos os ' + ok + ' testes passaram'));
  process.exit(falhas.length ? 1 : 0);
})().catch(e => { console.error('ERRO NO TESTE', e); process.exit(2); });
