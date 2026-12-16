/* Testes da Sincronização com o tablet (sync.js). Dois contextos do navegador = PC e tablet; o ntfy.sh é SIMULADO (caixa de correio em memória). */
module.exports = async function (ctx0, h) {
  const { browser, URL, amostra, igual, verdade, novaPagina, abrir } = h;
  console.log('\nSincronização com o tablet');
  const caixa = new Map(); let nid = 1; const bloqueado = new Set();
  const instalar = async (ctx, nome) => {
    await ctx.route('https://ntfy.sh/**', async r => {
      const rq = r.request(), cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
      if (bloqueado.has(nome)) return r.fulfill({ status: 503, headers: cors, body: 'sem rede' });
      const u = new (require('url').URL)(rq.url()), topico = u.pathname.split('/')[1];
      if (rq.method() === 'POST') { const l = caixa.get(topico) || []; l.push({ id: 'm' + nid++, time: Math.floor(Date.now() / 1000), event: 'message', topic: topico, message: rq.postData() || '' }); caixa.set(topico, l); return r.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: '{}' }); }
      const desde = +u.searchParams.get('since') || 0; await new Promise(f => setTimeout(f, 350));
      const l = (caixa.get(topico) || []).filter(m => m.time >= desde);
      return r.fulfill({ status: 200, headers: cors, contentType: 'application/x-ndjson', body: l.map(m => JSON.stringify(m)).join('\n') + (l.length ? '\n' : '') });
    });
  };
  const pc = await novaPagina(); await instalar(pc.ctx, 'pc');
  const P = pc.p; await abrir(P);
  await P.click('#mural-x'); await P.click('.nav button[data-tela="xmls"]');
  await P.setInputFiles('#arq', [{ name: 'A.XML', mimeType: 'text/xml', buffer: amostra.A }, { name: 'B.XML', mimeType: 'text/xml', buffer: amostra.B }]);
  await P.waitForSelector('#lote-ok'); await P.click('#lote-ok'); await P.waitForFunction(() => RT.S.op && RT.S.op.notas.length === 13);
  await P.click('.nav button[data-tela="rotas"]');
  await P.click('#bt-novo-carro'); await P.waitForFunction(() => RT.S.op.carros.length >= 1);

  /* operação grande (força o envio em pedaços) */
  await P.evaluate(() => { const o = RT.S.op, base = o.notas.slice(); for (let i = 0; i < 400; i++) { const n = Object.assign({}, base[i % base.length]); n.id = 'g' + i; n.nf = String(900000 + i); n.chave = ''; n.cliente = 'CLIENTE GRANDE ' + i + ' LTDA'; o.notas.push(n); } RT.A.mutar('grande', () => {}); });
  await P.click('#bt-sync'); await P.waitForSelector('.sync-qr svg');
  verdade(await P.locator('.sync-qr svg').count() === 1, 'Sincronização: o botão mostra o QR Code');
  const segredo = await P.inputValue('#sync-cod'); verdade(/^[A-Za-z0-9_-]{16,}$/.test(segredo), 'o código para digitar existe');
  await P.waitForTimeout(300); { const fs = require('fs'), dir = require('path').join(__dirname, '..', 'manual'); if (process.env.MANUAL_FOTOS) { try { await P.locator('.modal').first().screenshot({ path: dir + '/sincronizacao.jpg', type: 'jpeg', quality: 70 }); } catch (e) { /* ok */ } } void fs; }
  await P.keyboard.press('Escape');

  const tb = await novaPagina({ hasTouch: true, isMobile: true, viewport: { width: 1024, height: 700 } }); await instalar(tb.ctx, 'tablet');
  await tb.ctx.addInitScript(() => { window.__HR_TABLET = true; delete window.DecompressionStream; delete window.CompressionStream;   /* tablet antigo: sem compressão */ try { localStorage.removeItem('hr:syncSemTablet'); } catch (e) { /* ok */ } });
  const T = tb.p;
  igual(await T.evaluate(() => matchMedia('(hover:none) and (pointer:coarse)').matches), true, 'o tablet de teste é detectado como toque');
  const turnB64 = Buffer.from(JSON.stringify([{ urls: 'turn:turn.exemplo.test:443', username: 'u', credential: 'c' }])).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  await T.goto(URL + '#sync=' + segredo + '&t=' + turnB64); await T.waitForFunction(() => window.RT && RT.pronto, null, { timeout: 20000 });
  await T.waitForFunction(() => RT.sync.estado === 'ok' && RT.S.op, null, { timeout: 40000 });
  await P.waitForFunction(() => RT.sync.estado === 'ok', null, { timeout: 20000 });
  verdade(true, 'tablet pareado pelo QR/endereço e conectado');
  igual(await T.evaluate(() => (RT.sync.iceDoPar || []).map(x => x.urls)), ['turn:turn.exemplo.test:443'], 'o servidor TURN do QR Code (redes diferentes) é guardado no tablet');
  igual(await T.evaluate(() => [RT.S.op.notas.length, RT.S.remoto]), [413, true], 'o tablet abriu a operação do PC (413 notas, mesmo sem compressão no tablet) em modo remoto');
  igual(await T.evaluate(() => RT.S.op.id), await P.evaluate(() => RT.S.op.id), 'mesma operação nos dois');
  verdade(await T.locator('#sync-pill.ok').count() === 1, 'o tablet mostra "Sincronizado"');
  verdade(await P.locator('#sync-pill.ok').count() === 1, 'o PC mostra "Tablet conectado"');

  const alocar = (pg, k, fim) => pg.evaluate(([k, fim]) => { const o = RT.S.op, id = o.carros[0].id, l = o.notas.filter(n => o.atrib[n.id] == null), notas = (fim ? l.slice(-k) : l.slice(0, k)).map(n => n.id); RT.A.mutar('teste', () => RT.N.alocar(o, RT.N.indexar(o), notas, id)); return notas; }, [k, fim]);
  const nAtrib = pg => pg.evaluate(() => Object.keys(RT.S.op.atrib).length);
  await alocar(T, 3);
  await P.waitForFunction(() => Object.keys(RT.S.op.atrib).length === 3, null, { timeout: 15000 });
  verdade(true, 'o que o tablet faz (alocar 3 notas) chega ao PC');
  await alocar(P, 2);
  await T.waitForFunction(() => Object.keys(RT.S.op.atrib).length === 5, null, { timeout: 15000 });
  verdade(true, 'o que o PC faz chega ao tablet');
  /* observação do tablet vai para o PC */
  await T.evaluate(() => { const n = RT.S.op.notas[0]; RT.obs.dados.n['TESTE-OBS'] = { t: 'obs do tablet', em: 1 }; RT.sync.mudou(); });
  await P.waitForFunction(() => RT.obs.dados.n['TESTE-OBS'], null, { timeout: 15000 });
  verdade(true, 'observação feita no tablet aparece no PC');

  /* Final de Turno e XML são bloqueados no tablet */
  await T.click('#mural-x');
  await T.click('#bt-turno'); verdade(await T.locator('.fundo').count() === 0, 'no tablet o Final de Turno não abre (é feito no PC)');
  igual(await T.evaluate(() => RT.A.encerrarOperacao().then(() => 'passou', () => 'bloqueou')), 'bloqueou', 'no tablet encerrar a operação é bloqueado');

  /* sem conexão: guarda e manda sozinho depois */
  bloqueado.add('tablet'); await T.evaluate(() => RT.sync.cortar());
  await T.waitForFunction(() => RT.sync.estado !== 'ok', null, { timeout: 10000 });
  await alocar(T, 2);
  await T.waitForFunction(() => RT.sync.pend > 0, null, { timeout: 5000 });
  verdade(await T.locator('#sync-pill.off').count() === 1, 'sem conexão o tablet mostra as mudanças pendentes');
  igual(await nAtrib(P), 5, 'o PC ainda não recebeu o que foi feito sem conexão');
  await alocar(P, 1, true);
  bloqueado.delete('tablet');
  await P.waitForFunction(() => Object.keys(RT.S.op.atrib).length === 8, null, { timeout: 60000 });
  await T.waitForFunction(() => RT.sync.estado === 'ok' && RT.sync.pend === 0 && Object.keys(RT.S.op.atrib).length === 8, null, { timeout: 30000 });
  verdade(true, 'ao voltar a conexão o tablet manda sozinho o que fez e recebe o do PC (os dois ficam iguais)');

  /* tablet recarregado continua pareado */
  await T.reload(); await T.waitForFunction(() => window.RT && RT.pronto && RT.sync.estado === 'ok', null, { timeout: 40000 });
  igual(await T.evaluate(() => [RT.sync.papel, Object.keys(RT.S.op.atrib).length]), ['remoto', 8], 'o pareamento sobrevive ao recarregar o tablet');

  /* PC encerra: o tablet desconecta */
  /* o tablet está SEM sinal quando o PC encerra: é avisado quando voltar */
  bloqueado.add('tablet'); await T.evaluate(() => RT.sync.cortar()); await T.waitForFunction(() => RT.sync.estado !== 'ok', null, { timeout: 10000 });
  await P.evaluate(() => RT.A.encerrarOperacao());
  verdade(await T.evaluate(() => !!RT.S.op), 'sem sinal o tablet ainda mostra a operação');
  bloqueado.delete('tablet');
  await T.waitForFunction(() => RT.sync.papel === null && !RT.S.op, null, { timeout: 30000 });
  igual(await T.evaluate(() => [RT.S.remoto, RT.sync.papel]), [false, null], 'o Final de Turno do PC desconecta o tablet');
  verdade(await T.locator('#sync-gate:not([hidden])').count() === 1, 'e o tablet volta para a tela "Ler QR Code"');
  await tb.ctx.close(); await pc.ctx.close();
};
