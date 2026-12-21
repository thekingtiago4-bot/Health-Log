/* Testes da Nuvem (nuvem.js). O Supabase é SIMULADO: auth, perfis (ativo/admin) e dados em memória. */
module.exports = async function (ctx0, h) {
  const { URL, amostra, igual, verdade, novaPagina, abrir } = h;
  console.log('\nNuvem (Supabase simulado)');
  const SB = 'https://teste.supabase.co', dados = new Map(), perfis = new Map(); let nid = 1;
  perfis.set('u1', { id: 'u1', email: 'a@x.com', ativo: true, admin: true, senha: 'pw1' });
  perfis.set('u2', { id: 'u2', email: 'b@x.com', ativo: true, admin: false, senha: 'pw2' });
  const quem = req => { const a = req.headers()['authorization'] || ''; const m = /^Bearer tk-(u\d)-/.exec(a); return m ? perfis.get(m[1]) : null; };
  const instalar = async ctx => ctx.route(SB + '/**', async r => {
    const rq = r.request(), u = new (require('url').URL)(rq.url()), cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const js = (s, o) => r.fulfill({ status: s, headers: cors, contentType: 'application/json', body: JSON.stringify(o) });
    if (rq.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    const corpo = rq.postData() ? JSON.parse(rq.postData()) : null;
    if (u.pathname === '/auth/v1/token') {
      if (u.searchParams.get('grant_type') === 'password') { const p = [...perfis.values()].find(x => x.email === corpo.email && x.senha === corpo.password); return p ? js(200, { access_token: 'tk-' + p.id + '-' + nid++, refresh_token: 'rf-' + p.id, expires_in: 3600, user: { id: p.id, email: p.email } }) : js(400, { error: 'invalid' }); }
      const id = /^rf-(u\d)$/.exec(corpo.refresh_token || ''); const p = id && perfis.get(id[1]); return p && p.ativo ? js(200, { access_token: 'tk-' + p.id + '-' + nid++, refresh_token: 'rf-' + p.id, expires_in: 3600, user: { id: p.id, email: p.email } }) : js(400, { error: 'invalid' });
    }
    if (u.pathname === '/auth/v1/logout') return js(204, {});
    const eu = quem(rq); if (!eu) return js(401, { message: 'jwt' });
    if (u.pathname === '/rest/v1/perfis') {
      if (rq.method() === 'PATCH') { if (!eu.admin) return js(403, {}); const id = (u.searchParams.get('id') || '').replace('eq.', ''); perfis.get(id).ativo = corpo.ativo; return js(204, {}); }
      const id = (u.searchParams.get('id') || '').replace('eq.', ''); const l = [...perfis.values()].filter(p => (!id || p.id === id) && (eu.admin || p.id === eu.id)).map(({ senha, ...p }) => p); return js(200, l);
    }
    if (u.pathname === '/rest/v1/rpc/desligar_todos') { if (!eu.admin) return js(403, {}); for (const p of perfis.values()) if (!p.admin) p.ativo = false; return js(204, {}); }
    if (u.pathname === '/rest/v1/dados') {
      if (!eu.ativo) return rq.method() === 'GET' ? js(200, []) : js(403, {});
      if (rq.method() === 'POST') { for (const l of corpo) dados.set(l.tabela + '|' + l.chave, l); return js(201, {}); }
      const sel = u.searchParams.get('select'), tab = (u.searchParams.get('tabela') || '').replace('eq.', ''), ch = u.searchParams.get('chave');
      let l = [...dados.values()]; if (tab) l = l.filter(x => x.tabela === tab);
      if (ch) { const lista = [...ch.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(m => m[1]); l = l.filter(x => lista.includes(x.chave)); }
      return js(200, sel.includes('valor') ? l : l.map(x => ({ tabela: x.tabela, chave: x.chave, atualizado: x.atualizado })));
    }
    return js(404, {});
  });

  /* PC 1: conecta e sobe a operação */
  const a = await novaPagina(); await instalar(a.ctx); await abrir(a.p);
  await a.p.evaluate(() => { RT.nuv.semReload = true; });
  await a.p.click('#mural-x'); await a.p.click('.nav button[data-tela="xmls"]');
  await a.p.setInputFiles('#arq', [{ name: 'A.XML', mimeType: 'text/xml', buffer: amostra.A }, { name: 'B.XML', mimeType: 'text/xml', buffer: amostra.B }]);
  await a.p.waitForSelector('#lote-ok'); await a.p.click('#lote-ok'); await a.p.waitForFunction(() => RT.S.op && RT.S.op.notas.length === 13);
  await a.p.waitForTimeout(600);
  verdade(await a.p.evaluate(() => { const b = document.getElementById('bt-nuvem'); return !!b && /Alt\+W/.test(b.title); }), 'botão Nuvem na barra, com atalho Alt+W');
  verdade(await a.p.evaluate(() => RT.U.pref.ler('nuvemOn', true) === true && document.getElementById('bt-nuvem').hidden === true && !!document.getElementById('cfg-nuvem')), 'a Nuvem vem LIGADA por padrão (botão aparece ao conectar; antes há o cartão em Configurações)');
  await a.p.keyboard.press('Alt+Shift+KeyW'); verdade(await a.p.evaluate(() => RT.U.pref.ler('nuvemOn', true) === false), 'Alt+Shift+W desliga a Nuvem');
  await a.p.keyboard.press('Alt+Shift+KeyW'); verdade(await a.p.evaluate(() => RT.U.pref.ler('nuvemOn', true) === true), 'Alt+Shift+W liga a Nuvem de novo');
  const erroSenha = await a.p.evaluate(async u => { try { await RT.nuv.conectar(u, 'anon', 'a@x.com', 'errada'); return ''; } catch (e) { return e.message; } }, SB);
  verdade(/incorretos/.test(erroSenha), 'senha errada é recusada');
  const antes = await a.p.evaluate(() => RT.S.op ? RT.S.op.id : null);
  const r1 = await a.p.evaluate(async u => { const r = await RT.nuv.conectar(u, 'anon', 'a@x.com', 'pw1'); return r; }, SB);
  verdade(r1.env > 0 && [...dados.keys()].some(k => k.startsWith('ops|')), 'conectar sobe as operações para a nuvem (' + r1.env + ' itens)');
  verdade(!JSON.stringify([...dados.values()]).includes('anon'), 'a chave anon não vai para a nuvem');
  /* mudança depois de conectar sobe sozinha */
  await a.p.evaluate(() => RT.col.adicionar('Jaú/SP', 'teste nuvem', RT.S.op.data)); await a.p.evaluate(async () => { await RT.nuv.ciclo(); });
  verdade(dados.has('meta|coletas'), 'uma mudança nova (coleta) sobe para a nuvem');
  await a.p.evaluate(() => { RT.U.pref.gravar('folhaObs:xx', { 1: 'Coleta de teste' }); }); await a.p.evaluate(async () => { await RT.nuv.ciclo(); });
  verdade(dados.has('pref|folhaObs:xx'), 'recado da Folha de rotas sobe para a nuvem');
  verdade(![...dados.keys()].some(k => /spotify|youtube|meudanfe|nuvem|geoend/.test(k)), 'chaves de API e caches nunca sobem');
  await a.p.evaluate(() => RT.U.pref.apagar('folhaObs:xx'));

  /* PC 2: usuário novo abre e já recebe os dados */
  const b = await novaPagina(); await instalar(b.ctx); await abrir(b.p);
  await b.p.evaluate(() => { RT.nuv.semReload = true; });
  const r2 = await b.p.evaluate(async u => RT.nuv.conectar(u, 'anon', 'b@x.com', 'pw2'), SB);
  verdade(r2.bx > 0, 'outro PC, ao entrar, baixa os dados da nuvem (' + r2.bx + ')');
  verdade(await b.p.evaluate(async id => !!(await RT.DB.get('ops', id)) && RT.DB.get('meta', 'coletas').then(x => !!x && x.v.itens.some(i => i.obs === 'teste nuvem')), antes), 'a operação e as coletas existem no outro PC');

  /* administrador desliga o usuário: o PC 2 perde o acesso e os dados locais */
  await a.p.evaluate(() => { RT.nuv.admin(); });
  await a.p.waitForSelector('#nv-lista [data-nv-t="u2"]');
  if (process.env.MANUAL_FOTOS) await a.p.locator('.fundo .modal').first().screenshot({ path: require('path').join(__dirname, '..', 'manual', 'nuvem.jpg'), type: 'jpeg', quality: 70 });
  await a.p.click('#nv-lista [data-nv-t="u2"]'); await a.p.waitForTimeout(500);
  verdade(perfis.get('u2').ativo === false, 'administrador desliga o usuário pelo painel');
  await a.p.click('.fundo [data-fechar]');
  await b.p.evaluate(async () => { await RT.nuv.tick(); });
  const apos = await b.p.evaluate(async () => ({ ops: (await RT.DB.todos('ops')).length, st: RT.nuv.st, meta: (await RT.DB.todos('meta')).filter(m => m.k !== 'nuvem').length, sess: !!RT.nuv.cfg.refresh }));
  verdade(apos.ops === 0 && apos.meta === 0 && !apos.sess && apos.st === 'bloq', 'usuário desligado: sessão encerrada e dados do PC apagados');
  /* mesmo copiando o app: sem perfil ativo o servidor não entrega nada */
  const vazio = await b.p.evaluate(async (u) => { const r = await fetch(u + '/rest/v1/dados?select=tabela,chave,atualizado', { headers: { apikey: 'anon', Authorization: 'Bearer tk-u2-9' } }); return (await r.json()).length; }, SB);
  igual(vazio, 0, 'servidor não entrega nada a perfil desligado');
  await b.p.evaluate(async u => { try { await RT.nuv.conectar(u, 'anon', 'b@x.com', 'pw2'); } catch (e) { /* esperado */ } }, SB);
  verdade(await b.p.evaluate(() => !RT.nuv.cfg || !RT.nuv.cfg.refresh), 'entrar de novo com perfil desligado não funciona');
  /* chave geral */
  perfis.get('u2').ativo = true; perfis.get('u1').ativo = true;
  await a.p.evaluate(() => { RT.nuv.admin(); }); await a.p.waitForSelector('#nv-off');
  a.p.once('dialog', d => d.accept()); await a.p.click('#nv-off'); await a.p.waitForTimeout(500);
  verdade(perfis.get('u2').ativo === false && perfis.get('u1').ativo === true, 'chave geral desliga todos, menos o administrador');
  await a.ctx.close(); await b.ctx.close();
};
