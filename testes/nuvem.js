/* Testes da Nuvem online (nuvem.js, SEM login). O Supabase é SIMULADO: as funções nv_enviar / nv_receber / nv_apagar_tudo em memória
   (mesma regra do ferramentas/supabase.sql: relógio mais novo para linhas inteiras; "live" e "cur" valem por ordem de chegada). */
module.exports = async function (ctx0, h) {
  const { amostra, igual, verdade, novaPagina, abrir } = h;
  console.log('\nNuvem online (Supabase simulado, sem login)');
  const SB = 'https://teste.supabase.co', dados = new Map(), corpos = []; let rev = 0, fora = false;
  const instalar = async ctx => ctx.route(SB + '/**', async r => {
    const rq = r.request(), cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const js = (s, o) => r.fulfill({ status: s, headers: cors, contentType: 'application/json', body: JSON.stringify(o) });
    if (rq.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    if (fora) return r.abort();
    const fn = (/\/rest\/v1\/rpc\/(\w+)/.exec(rq.url()) || [])[1], c = rq.postData() ? JSON.parse(rq.postData()) : {};
    corpos.push({ fn, sala: c.p_sala, apikey: rq.headers()['apikey'], aut: rq.headers()['authorization'] });
    if (!fn) return js(404, {});
    if (!/^[0-9a-f]{64}$/.test(c.p_sala || '')) return js(400, { message: 'codigo invalido' });
    if (fn === 'nv_enviar') {
      for (const x of c.p_linhas) {
        const k = c.p_sala + '|' + x.t + '|' + x.c, ant = dados.get(k), d = !!x.d, a = +x.a || 0;
        if (ant && !(x.t === 'live' || x.t === 'cur' || a >= ant.atualizado)) continue;
        dados.set(k, { sala: c.p_sala, tabela: x.t, chave: x.c, valor: d ? null : x.v, apagado: d, atualizado: a, rev: ++rev });
      }
      return js(200, rev);
    }
    if (fn === 'nv_receber') {
      let l = [...dados.values()].filter(x => x.sala === c.p_sala && x.rev > c.p_desde && (!c.p_tabela || x.tabela === c.p_tabela) && (!c.p_prefixo || x.chave.startsWith(c.p_prefixo))).sort((a, b) => a.rev - b.rev).slice(0, c.p_limite || 60);
      return js(200, l.map(({ sala, ...x }) => x));
    }
    if (fn === 'nv_apagar_tudo') { for (const k of [...dados.keys()]) if (k.startsWith(c.p_sala + '|')) dados.delete(k); return js(204, null); }
    return js(404, {});
  });
  const sinc = async (p, n = 3) => { for (let i = 0; i < n; i++) { await p.evaluate(async () => { while (RT.nuv.ocupado) await new Promise(r => setTimeout(r, 40)); await RT.nuv.ciclo(); }); } };
  const alocar = (pg, k, fim) => pg.evaluate(([k, fim]) => { const o = RT.S.op, id = o.carros[0].id, l = o.notas.filter(n => o.atrib[n.id] == null), notas = (fim ? l.slice(-k) : l.slice(0, k)).map(n => n.id); RT.A.mutar('teste', () => RT.N.alocar(o, RT.N.indexar(o), notas, id)); return notas; }, [k, fim]);
  const quantas = pg => pg.evaluate(() => Object.keys(RT.S.op.atrib).filter(k => RT.S.op.atrib[k] != null).length);
  const conectar = async (p, url, anon, cod) => {
    await p.evaluate(() => { RT.nuv.abrir(); }); await p.waitForSelector('#nv-url');
    await p.fill('#nv-url', url); await p.fill('#nv-anon', anon); await p.fill('#nv-cod', cod || ''); await p.click('#nv-go');
    await p.waitForFunction(() => !document.querySelector('#nv-go'), null, { timeout: 8000 });
  };

  /* PC 1: importa e conecta (código novo, gerado pelo app) */
  const a = await novaPagina(); await instalar(a.ctx); await abrir(a.p);
  await a.p.click('#mural-x'); await a.p.click('.nav button[data-tela="xmls"]');
  await a.p.setInputFiles('#arq', [{ name: 'A.XML', mimeType: 'text/xml', buffer: amostra.A }, { name: 'B.XML', mimeType: 'text/xml', buffer: amostra.B }]);
  await a.p.waitForSelector('#lote-ok'); await a.p.click('#lote-ok'); await a.p.waitForFunction(() => RT.S.op && RT.S.op.notas.length === 13);
  await a.p.waitForTimeout(500);
  verdade(await a.p.evaluate(() => document.getElementById('bt-nuvem').hidden === true && !document.getElementById('nuv-pill')), 'sem configurar, a Nuvem não aparece nem pede login');
  await a.p.keyboard.press('Alt+w'); await a.p.waitForTimeout(300);
  verdade(await a.p.evaluate(() => !!document.querySelector('#nv-url') && !document.getElementById('parede-pal')), 'Alt+W (tecla de verdade) abre a Nuvem, e não as cores de fundo');
  await a.p.click('.fundo [data-fechar]'); await a.p.click('.nav button[data-tela="config"]'); await a.p.click('#cfg-nuvem');
  verdade(await a.p.evaluate(() => !!document.querySelector('#nv-url')), 'Configurações tem o botão que abre a Nuvem');
  await a.p.click('.fundo [data-fechar]');
  const cods = [...require('fs').readFileSync(require('path').join(__dirname, '..', 'app.js'), 'utf8').split('const ATALHOS = [')[1].split('const NAVTELAS')[0].matchAll(/\['(\w+)', '[\w-]+', 'Alt/g)].map(m => m[1]);
  igual(cods.filter((c, i) => cods.indexOf(c) !== i), [], 'nenhum atalho Alt está repetido');
  await a.p.evaluate(() => { RT.A.mutar('novo carro', () => { const k = RT.N.novoCarro(RT.S.op); RT.S.carroAtivo = k.id; }); });
  /* histórico: dois dias guardados ANTES de conectar (o que já existe no PC) */
  await a.p.evaluate(async () => { for (const [id, dias] of [['hist-1', 2], ['hist-2', 1]]) { const o = structuredClone(RT.S.op), d = new Date(o.data + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - dias); o.id = id; o.nome = id; o.data = d.toISOString().slice(0, 10); o.atrib = {}; await RT.DB.put('ops', o); } });
  await conectar(a.p, SB, 'chave-publicavel-teste');
  await sinc(a.p);
  const opId = await a.p.evaluate(() => RT.S.op.id), cfgA = await a.p.evaluate(() => ({ url: RT.nuv.cfg.url, anon: RT.nuv.cfg.anon, codigo: RT.nuv.cfg.codigo }));
  verdade(cfgA.codigo.length >= 30, 'o app gerou um código de acesso longo e aleatório');
  const live = [...dados.values()].filter(x => x.tabela === 'live' && x.chave.startsWith(opId + '~')), cur = [...dados.values()].find(x => x.tabela === 'cur');
  verdade(live.length > 20 && cur && cur.valor.op === opId && [...dados.values()].some(x => x.tabela === 'ops' && x.chave === opId), 'a operação aberta sobe item a item (' + live.length + ' itens), com o ponteiro "operação aberta" e a linha inteira');
  verdade(!JSON.stringify([...dados.values()]).includes(cfgA.codigo) && !JSON.stringify([...dados.values()]).includes('chave-publicavel') && corpos.every(x => /^[0-9a-f]{64}$/.test(x.sala)) && corpos.every(x => !x.aut), 'o servidor só recebe o carimbo (SHA-256) do código; nem o código nem a chave vão para dentro dos dados');
  verdade(![...dados.keys()].some(k => /spotify|youtube|meudanfe|nuvem|geoend|syncice/.test(k)), 'chaves de API e caches nunca sobem');
  verdade(await a.p.evaluate(() => { const p = document.getElementById('nuv-pill'); return p && !p.hidden && /ao vivo/.test(p.textContent) && /Alt\+W/.test(p.title); }), 'indicador ☁ ao vivo, com o atalho Alt+W');

  const pos = await a.p.evaluate(async () => { document.querySelector('.nav button[data-tela="rotas"]').click(); await new Promise(r => setTimeout(r, 500)); const r = e => document.querySelector(e).getBoundingClientRect(), s = r('#nuv-pill'), l = r('#legenda'); return { meio: Math.abs((s.left + s.right) / 2 - innerWidth / 2), baixo: innerHeight - s.bottom, sobre: l.width > 0 && l.bottom > s.top && l.right > s.left && l.left < s.right }; });
  verdade(pos.meio < 2 && pos.baixo < 8 && !pos.sobre, 'selo ☁ no meio da tela, embaixo, sem cobrir a legenda ' + JSON.stringify(pos));
  if (process.env.FOTO) await a.p.screenshot({ path: process.env.FOTO });

  /* PC 2: entra com o mesmo código e abre a operação no ponto em que está */
  await alocar(a.p, 3); await sinc(a.p);
  const b = await novaPagina(); await instalar(b.ctx); await abrir(b.p);
  await conectar(b.p, cfgA.url, cfgA.anon, cfgA.codigo); await sinc(b.p);
  igual(await b.p.evaluate(() => RT.S.op ? RT.S.op.id : null), opId, 'outro aparelho abre a MESMA operação que está aberta no primeiro');
  igual(await b.p.evaluate(() => RT.S.op.notas.length), 13, 'com todas as notas');
  await sinc(b.p);
  const hb = await b.p.evaluate(async () => { const ops = await RT.DB.todos('ops'), L = RT.baseRel.calcular(RT.S.op, ops, RT.S.idx), ns = L.flatMap(c => c.notas); return { ids: ops.map(o => o.id).filter(i => i.startsWith('hist-')).sort(), d: [...new Set(ns.map(n => n.dias))], dias: RT.baseRel.historico(RT.S.op, ops).length }; });
  igual(hb, { ids: ['hist-1', 'hist-2'], d: [2], dias: 2 }, 'o outro aparelho recebe o histórico antigo e a Base calcula o D+ com ele (D+2, 2 dias no histórico)');
  igual(await quantas(b.p), 3, 'e com as 3 notas já alocadas do jeito que o primeiro deixou');
  igual(await b.p.evaluate(() => RT.S.op.carros.length), 1, 'e com o mesmo carro');

  /* trabalho ao mesmo tempo: cada um aloca notas diferentes e os dois veem tudo */
  const nb = await alocar(b.p, 2, true); await sinc(b.p); await sinc(a.p);
  igual(await quantas(a.p), 5, 'o que o 2º aparelho alocou aparece no 1º sem recarregar (5 notas)');
  await alocar(a.p, 1); await sinc(a.p); await sinc(b.p);
  igual(await quantas(b.p), 6, 'e o contrário também (6 notas)');
  verdade(await a.p.evaluate(ids => ids.every(id => RT.S.op.atrib[id] != null), nb), 'nenhuma alocação se perde quando os dois mexem');

  /* coleta cadastrada num PC: quem monta rota no outro vê na hora e põe no carro (sem recarregar a página) */
  const col = await a.p.evaluate(() => { const c = [...RT.S.idx.cidades.values()].find(x => x.nome === 'Araraquara'), r = RT.col.adicionar('Araraquara/SP', 'teste', RT.S.op.data); return { key: c.key, id: r.it && r.it.id }; });
  await sinc(a.p); await sinc(b.p);
  await b.p.evaluate(k => { const m = document.getElementById('mural'); if (m) m.hidden = true; document.querySelector('.nav button[data-tela="rotas"]').click(); RT.A.abrirCidade(k, {}); }, col.key); await b.p.waitForTimeout(300);
  verdade(await b.p.locator('.jan-cid:not([hidden]) .co-chk').count() === 1, 'a coleta cadastrada no 1º PC aparece na cidade do 2º, sem recarregar');
  await b.p.locator('.jan-cid:not([hidden]) .co-chk').check(); await sinc(b.p); await sinc(a.p);
  verdade(await a.p.evaluate(id => (RT.col.itens.find(x => x.id === id) || {}).carro != null, col.id), 'e o carro escolhido no 2º PC aparece no 1º');
  await b.p.evaluate(() => RT.A.fecharCidade(RT.S.cidadeAberta, true));
  await a.p.evaluate(id => { RT.col.remover(id); }, col.id); await sinc(a.p); await sinc(b.p);
  igual(await b.p.evaluate(() => RT.col.itens.length), 0, 'coleta apagada num PC some do outro');

  /* sem internet: o aparelho guarda e, na volta, sobe */
  await b.ctx.setOffline(true); await alocar(b.p, 2); await sinc(b.p, 1);
  verdade(await b.p.evaluate(() => RT.nuv.st === 'rede' && /sem internet/.test(document.getElementById('nuv-pill').textContent)), 'sem internet o indicador avisa e nada se perde');
  igual(await quantas(b.p), 8, 'o que foi feito offline fica no aparelho');
  await b.ctx.setOffline(false); await sinc(b.p); await sinc(a.p);
  igual(await quantas(a.p), 8, 'quando a internet volta, o que foi feito offline chega ao outro aparelho');

  /* sem mexer em nada, os dois ficam quietos (nada de um "ping-pong" de gravações entre os aparelhos) */
  await sinc(a.p); await sinc(b.p); const r0 = rev; await sinc(a.p, 2); await sinc(b.p, 2); await sinc(a.p, 2);
  igual(rev, r0, 'parados, os aparelhos não ficam mandando gravações um para o outro');

  /* aparelho novo, depois: monta a operação só pelos itens da nuvem */
  const c = await novaPagina(); await instalar(c.ctx); await abrir(c.p);
  await conectar(c.p, cfgA.url, cfgA.anon, cfgA.codigo); await sinc(c.p);
  igual(await c.p.evaluate(() => [RT.S.op && RT.S.op.id, RT.S.op && RT.S.op.notas.length, RT.S.op && Object.keys(RT.S.op.atrib).filter(k => RT.S.op.atrib[k] != null).length].join()), [opId, 13, 8].join(), 'um 3º aparelho que entra agora vê a operação inteira, já com as 8 notas nos carros');
  await c.ctx.close();

  /* código errado não entra */
  const d = await novaPagina(); await instalar(d.ctx); await abrir(d.p);
  await conectar(d.p, cfgA.url, cfgA.anon, 'outro-codigo-qualquer-bem-grande-1234'); await sinc(d.p);
  verdade(await d.p.evaluate(() => !RT.S.op), 'com outro código não aparece nada da operação dos outros');
  await d.ctx.close();

  /* encerrar o turno em um e reabrir: todos acompanham */
  await a.p.evaluate(async () => { await RT.A.encerrarOperacao(); }); await sinc(a.p); await sinc(b.p);
  verdade(await b.p.evaluate(async id => !RT.S.op && !!(await RT.DB.get('ops', id)) && (await RT.DB.get('ops', id)).notas.length === 13, opId), 'Final de Turno num aparelho encerra no outro e a operação fica guardada nos dois');
  igual(await b.p.evaluate(async id => Object.values((await RT.DB.get('ops', id)).atrib).filter(v => v != null).length, opId), 8, 'a operação guardada tem as 8 alocações');
  verdade([...dados.values()].find(x => x.tabela === 'cur').valor.op === null, 'o ponteiro "operação aberta" volta a ficar vazio');
  await b.p.evaluate(async id => { await RT.A.abrirPorId(id); }, opId); await sinc(b.p); await sinc(a.p);
  igual(await a.p.evaluate(() => RT.S.op ? RT.S.op.id : null), opId, 'abrir outra operação (guardada) num aparelho abre a mesma no outro');
  igual(await quantas(a.p), 8, 'com as alocações intactas');

  /* v1.24.2: os dois mexendo ao mesmo tempo */
  {
    const est = pg => pg.evaluate(() => JSON.stringify({ c: RT.S.op.carros.map(c => [c.id, c.tipo, c.numero]).sort(), a: Object.entries(RT.S.op.atrib).filter(x => x[1] != null).sort() }));
    const zera = pg => pg.evaluate(() => RT.A.mutar('teste libera', () => RT.N.alocar(RT.S.op, RT.S.idx, Object.keys(RT.S.op.atrib), null)));
    await zera(a.p); await sinc(a.p); await sinc(b.p);
    await alocar(a.p, 2); await sinc(a.p); await sinc(b.p);
    const doB = await alocar(b.p, 2, true); await sinc(b.p); await sinc(a.p);
    await a.p.evaluate(() => { RT.A.irPara('rotas'); }); await a.p.keyboard.press('Control+z'); await a.p.waitForTimeout(300); await sinc(a.p); await sinc(b.p);
    igual(await b.p.evaluate(ids => [ids.filter(i => RT.S.op.atrib[i] != null).length, Object.values(RT.S.op.atrib).filter(v => v != null).length], doB), [2, 2], 'Ctrl+Z num aparelho desfaz só o que ele fez: as notas do outro continuam');
    const cria = (pg, nome, fim) => pg.evaluate(([n, fim]) => RT.A.mutar('novo carro', () => { const k = RT.N.novoCarro(RT.S.op, n); const l = RT.S.op.notas.filter(x => RT.S.op.atrib[x.id] == null); RT.N.alocar(RT.S.op, RT.S.idx, [l[fim ? l.length - 1 : 0].id], k.id); }), [nome, fim]);
    const antes = await a.p.evaluate(() => RT.S.op.carros.length);
    await cria(a.p, 'DE A', false); await cria(b.p, 'DE B', true); for (let i = 0; i < 2; i++) { await sinc(a.p); await sinc(b.p); }
    const fim = await a.p.evaluate(() => ({ n: RT.S.op.carros.length, mot: RT.S.op.carros.map(c => c.motorista).filter(Boolean).sort(), num: new Set(RT.S.op.carros.map(c => c.tipo + c.numero)).size, notas: RT.S.op.carros.filter(c => c.motorista).map(c => Object.values(RT.S.op.atrib).filter(v => v === c.id).length) }));
    igual([fim.n, fim.mot, fim.num, fim.notas], [antes + 2, ['DE A', 'DE B'], antes + 2, [1, 1]], 'carros criados ao mesmo tempo nos dois aparelhos: os dois ficam, cada um com a sua nota e número próprio');
    igual(await est(b.p), await est(a.p), 'e os dois aparelhos ficam iguais');
    const r1 = rev; await sinc(a.p, 2); await sinc(b.p, 2); await sinc(a.p, 2); igual(rev, r1, 'sem ficar mandando gravações um para o outro depois disso');
    verdade(await a.p.evaluate(() => { const id = RT.S.op.notas[0].id; RT.A.mutar('estrela', () => { RT.S.op.prioridade = Object.assign({}, RT.S.op.prioridade, { [id]: true }); }); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })); return !(RT.S.op.prioridade || {})[id]; }), 'Desfazer também tira a estrela de prioridade');
    /* volta ao que os testes seguintes esperam: 8 notas no primeiro carro */
    await a.p.evaluate(() => RT.A.mutar('teste volta', () => { for (const c of RT.S.op.carros.filter(c => c.motorista)) RT.N.removerCarro(RT.S.op, RT.S.idx, c.id); RT.N.alocar(RT.S.op, RT.S.idx, Object.keys(RT.S.op.atrib), null); RT.N.alocar(RT.S.op, RT.S.idx, RT.S.op.notas.slice(0, 8).map(n => n.id), RT.S.op.carros[0].id); }));
    await sinc(a.p); await sinc(b.p);
  }

  /* v1.24.3: cada um cadastra na mesma hora (sem sincronizar no meio): nada se perde */
  {
    const poe = (pg, q) => pg.evaluate(async q => {
      RT.col.adicionar(q === 'A' ? 'Araraquara/SP' : 'Matão/SP', q, RT.S.op.data);
      RT.agenda.itens.push({ id: 'agT' + q, tipo: 'nf', valor: q === 'A' ? '111' : '222', data: RT.S.op.data }); await RT.sit.guardar();
      RT.obs.dados.c['CLIENTE ' + q] = { t: 'obs ' + q, em: 1 }; await RT.DB.put('meta', { k: 'obs', v: RT.obs.dados });
    }, q);
    const tudo = pg => pg.evaluate(() => JSON.stringify([RT.col.itens.map(x => x.obs).sort(), RT.agenda.itens.map(x => x.id).filter(i => /^agT/.test(i)).sort(), Object.keys(RT.obs.dados.c).filter(k => /^CLIENTE /.test(k)).sort()]));
    const esp = JSON.stringify([['A', 'B'], ['agTA', 'agTB'], ['CLIENTE A', 'CLIENTE B']]);
    await poe(a.p, 'A'); await poe(b.p, 'B'); for (let i = 0; i < 2; i++) { await sinc(a.p); await sinc(b.p); }
    igual([await tudo(a.p), await tudo(b.p)], [esp, esp], 'coletas, agendamentos e observações cadastrados ao mesmo tempo: os dois aparelhos ficam com tudo');
    await a.p.evaluate(async () => { RT.col.remover(RT.col.itens.find(x => x.obs === 'A').id); RT.agenda.itens = RT.agenda.itens.filter(x => x.id !== 'agTA'); await RT.sit.guardar(); });
    await b.p.evaluate(() => RT.col.adicionar('Matão/SP', 'C', '2030-01-01'));
    for (let i = 0; i < 2; i++) { await sinc(a.p); await sinc(b.p); }
    const e2 = JSON.stringify([['B', 'C'], ['agTB'], ['CLIENTE A', 'CLIENTE B']]);
    igual([await tudo(a.p), await tudo(b.p)], [e2, e2], 'apagar num e cadastrar no outro ao mesmo tempo: o apagado não volta e o novo não se perde');
    const r2 = rev; await sinc(a.p, 2); await sinc(b.p, 2); await sinc(a.p, 2); igual(rev, r2, 'listas paradas não ficam indo e voltando');
    await a.p.evaluate(async () => { RT.col.itens = []; RT.col.guardar(); RT.agenda.itens = []; await RT.sit.guardar(); RT.obs.dados = { c: {}, n: {} }; await RT.DB.put('meta', { k: 'obs', v: RT.obs.dados }); });
    await sinc(a.p); await sinc(b.p);
  }

  /* painel */
  await a.p.evaluate(() => { RT.nuv.abrir(); }); await a.p.waitForSelector('#nv-copia');
  verdade(await a.p.evaluate(() => !!document.querySelector('.nuv-qr svg') && /sincronizado/.test(document.getElementById('nv-st').textContent)), 'painel mostra o estado e o QR do link de acesso');
  if (process.env.MANUAL_FOTOS) await a.p.locator('.fundo .modal').first().screenshot({ path: require('path').join(__dirname, '..', 'manual', 'nuvem.jpg'), type: 'jpeg', quality: 70 });
  const link = await a.p.evaluate(() => RT.nuv.linkDe(RT.nuv.cfg));
  verdade(/#nuvem=[A-Za-z0-9_-]+$/.test(link) && !/supabase/.test(link.split('#')[0]), 'o link de acesso leva a configuração só depois do # (não vai para nenhum servidor)');
  await a.p.click('.fundo [data-fechar]');
  a.p.once('dialog', dd => dd.accept());
  await a.p.evaluate(() => { RT.nuv.abrir(); }); await a.p.waitForSelector('#nv-zero'); await a.p.click('#nv-zero'); await a.p.waitForTimeout(400);
  igual([[...dados.values()].length, await a.p.evaluate(() => !RT.nuv.cfg && document.getElementById('nuv-pill').hidden)], [0, true], 'botão de pânico apaga tudo da nuvem e o aparelho sai dela (nada sobe de novo sozinho)');
  await a.ctx.close(); await b.ctx.close();
};
