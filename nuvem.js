/* Health Log · Nuvem (Supabase): o MESMO trabalho em qualquer PC, com login e chave geral para desligar o acesso.
   • Cada pessoa entra com e-mail e senha criados por você no Supabase. A tabela `dados` só responde para quem está ATIVO (regra RLS no servidor):
     desligou o perfil → o servidor para de entregar qualquer coisa, mesmo que copiem o app. O app confere a cada ~30 s; ao ser desligado ele sai e APAGA os dados deste PC.
   • Sincroniza: operações, observações, coletas, agenda, motoristas, agregados, configurações, regiões, feriados manuais, final de turno e a ordem/recado da Folha de rotas.
     Nunca sobe: chaves de API (Meu Danfe, Spotify, YouTube), TURN, caches e senhas. A senha NÃO fica guardada (só o token da sessão, neste aparelho).
   • Vale a última alteração de cada item (relógio do PC). Dois PCs na MESMA operação ao mesmo tempo: o que salvou por último ganha — use um de cada vez.
   • URL e chave anon do projeto são digitadas no app e ficam só no IndexedDB do aparelho (nada no repositório). */
(function (g) {
  'use strict';
  const RT = (g.RT = g.RT || {}), U = RT.U, esc = U.esc, DB = RT.DB;
  const NV = (RT.nuv = { cfg: null, ts: {}, ativo: false, perfil: null, st: 'off', ult: null, rodando: false, semReload: false });
  const META_OK = k => ['ativa', 'agenda', 'agregados', 'coletas', 'motoristas', 'obs', 'config', 'regioes', 'feriadosManual'].includes(k) || String(k).startsWith('turno:');
  const PREF_OK = k => /^(folhaObs|folhaOrd):/.test(k);
  const kk = (t, c) => t + '|' + c, desk = k => { const i = k.indexOf('|'); return [k.slice(0, i), k.slice(i + 1)]; };
  const put0 = DB.put.bind(DB), ap0 = DB.apagar.bind(DB);
  let tmAg = null, tmTs = null, timer = null;

  /* ---------- marcar o que mudou (ganchos no banco local) ---------- */
  const marcar = (tab, ch, del) => {
    if (!NV.ativo || NV.aplicando) return;
    const k = kk(tab, ch), e = NV.ts[k]; NV.ts[k] = { t: Date.now(), p: e ? e.p : 0, d: !!del };
    clearTimeout(tmTs); tmTs = setTimeout(guardarTs, 1000);
    clearTimeout(tmAg); tmAg = setTimeout(() => NV.ciclo().catch(() => { /* tenta no próximo */ }), 4000);
    estado();
  };
  DB.put = (s, o) => put0(s, o).then(r => { if (s === 'ops' && o) marcar('ops', o.id); else if (s === 'meta' && o && META_OK(o.k)) marcar('meta', o.k); return r; });
  DB.apagar = (s, k) => ap0(s, k).then(r => { if (s === 'ops') marcar('ops', k, true); else if (s === 'meta' && META_OK(k)) marcar('meta', k, true); return r; });
  { const g0 = U.pref.gravar.bind(U.pref), a0 = U.pref.apagar.bind(U.pref);
    U.pref.gravar = (k, v) => { g0(k, v); if (PREF_OK(k)) marcar('pref', k); };
    U.pref.apagar = k => { a0(k); if (PREF_OK(k)) marcar('pref', k, true); }; }
  const guardarTs = () => put0('meta', { k: 'nuvts', v: NV.ts }).catch(() => { /* só refaz depois */ });

  /* ---------- configuração e sessão ---------- */
  const carregarCfg = async () => {
    try { const r = await DB.get('meta', 'nuvem'); NV.cfg = r && r.v && r.v.url ? r.v : null; } catch (e) { NV.cfg = null; }
    try { const r = await DB.get('meta', 'nuvts'); NV.ts = (r && r.v) || {}; } catch (e) { NV.ts = {}; }
  };
  const guardarCfg = () => put0('meta', { k: 'nuvem', v: NV.cfg }).catch(() => { /* ok */ });
  const urlOk = u => /^https:\/\/[a-z0-9-]+\.supabase\.(co|in)\/?$/i.test(String(u || '').trim()) || (NV.semReload && /^https:\/\//.test(u));

  const rede = e => Object.assign(new Error('Sem internet ou servidor fora do ar.'), { rede: true, causa: e });
  async function bruto(path, o, comToken) {
    const c = NV.cfg, hd = Object.assign({ apikey: c.anon, 'Content-Type': 'application/json' }, (o && o.headers) || {});
    if (comToken) hd.Authorization = 'Bearer ' + c.access;
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 20000);
    try {
      const r = await fetch(c.url.replace(/\/$/, '') + path, { method: (o && o.method) || 'GET', headers: hd, body: o && o.body !== undefined ? JSON.stringify(o.body) : undefined, signal: ctl.signal });
      let j = null; try { j = await r.json(); } catch (e) { /* sem corpo */ }
      return { ok: r.ok, status: r.status, json: j };
    } catch (e) { throw rede(e); } finally { clearTimeout(t); }
  }
  function sessao(j) { Object.assign(NV.cfg, { access: j.access_token, refresh: j.refresh_token, exp: Date.now() + (j.expires_in || 3600) * 1000, uid: j.user && j.user.id || NV.cfg.uid, email: (j.user && j.user.email) || NV.cfg.email }); return guardarCfg(); }
  async function renovar(forcar) {
    const c = NV.cfg; if (!forcar && c.access && c.exp - Date.now() > 60000) return;
    if (!c.refresh) throw Object.assign(new Error('Sessão encerrada.'), { negado: true });
    const r = await bruto('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: c.refresh } }, false);
    if (r.status >= 400 && r.status < 500) throw Object.assign(new Error('Sessão encerrada.'), { negado: true });
    if (!r.ok) throw rede(null);
    await sessao(r.json);
  }
  async function chamar(path, o) {
    await renovar(false);
    let r = await bruto(path, o, true);
    if (r.status === 401) { await renovar(true); r = await bruto(path, o, true); }
    return r;
  }
  async function entrar(email, senha) {
    const r = await bruto('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: String(email).trim(), password: senha } }, false);
    if (r.status === 400 || r.status === 401 || r.status === 422) throw new Error('E-mail ou senha incorretos.');
    if (!r.ok) throw new Error('O servidor respondeu com erro ' + r.status + '. Confira a URL e a chave.');
    NV.cfg.bloqueado = ''; await sessao(r.json);
  }
  /* 'ok' | 'negado' (perfil desligado/sem perfil) | 'rede' */
  async function verificar() {
    try {
      const r = await chamar('/rest/v1/perfis?id=eq.' + encodeURIComponent(NV.cfg.uid || '') + '&select=ativo,admin,nome,email', {});
      if (r.status >= 500 || (!r.ok && r.status !== 401 && r.status !== 403)) return 'rede';
      const p = r.ok && Array.isArray(r.json) ? r.json[0] : null;
      if (!p || !p.ativo) return 'negado';
      NV.perfil = p; NV.cfg.verif = Date.now(); guardarCfg(); return 'ok';
    } catch (e) { return e && e.negado ? 'negado' : 'rede'; }
  }

  /* ---------- apagar tudo deste PC (acesso desligado) ---------- */
  async function limparLocal() {
    NV.ativo = false; clearInterval(timer);
    try { await DB._tx('ops', 'readwrite', s => s.clear()); } catch (e) { /* ok */ }
    try { await DB._tx('bk', 'readwrite', s => s.clear()); } catch (e) { /* ok */ }
    try { for (const m of await DB.todos('meta')) if (m.k !== 'nuvem') await ap0('meta', m.k); } catch (e) { /* ok */ }
    try { for (const k of Object.keys(localStorage)) if (k.startsWith('hr:')) localStorage.removeItem(k); } catch (e) { /* ok */ }
    NV.ts = {};
  }
  async function bloquear(msg, recarregar) {
    const fim = { access: null, refresh: null, exp: 0, bloqueado: msg || 'Acesso desligado.' };
    try { if (NV.cfg && NV.cfg.access) bruto('/auth/v1/logout', { method: 'POST' }, true).catch(() => { /* ok */ }); } catch (e) { /* ok */ }
    await limparLocal(); Object.assign(NV.cfg, fim); await guardarCfg(); NV.st = 'bloq'; estado();
    if (recarregar && !NV.semReload) location.reload();
  }

  /* ---------- sincronizar ---------- */
  async function listarLocais() {
    const m = new Map();
    for (const o of await DB.todos('ops')) m.set(kk('ops', o.id), { tab: 'ops', ch: o.id, valor: o });
    for (const r of await DB.todos('meta')) if (META_OK(r.k)) m.set(kk('meta', r.k), { tab: 'meta', ch: r.k, valor: r });
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith('hr:') && PREF_OK(k.slice(3))) m.set(kk('pref', k.slice(3)), { tab: 'pref', ch: k.slice(3), valor: JSON.parse(localStorage.getItem(k)) }); } } catch (e) { /* ok */ }
    return m;
  }
  async function aplicar(row) {
    const k = kk(row.tabela, row.chave); NV.aplicando = true;
    try {
      if (row.valor == null) {
        if (row.tabela === 'ops') await ap0('ops', row.chave); else if (row.tabela === 'meta') await ap0('meta', row.chave); else try { localStorage.removeItem('hr:' + row.chave); } catch (e) { /* ok */ }
      } else if (row.tabela === 'ops') await put0('ops', row.valor);
      else if (row.tabela === 'meta') await put0('meta', row.valor);
      else try { localStorage.setItem('hr:' + row.chave, JSON.stringify(row.valor)); } catch (e) { /* ok */ }
    } finally { NV.aplicando = false; }
    NV.ts[k] = { t: row.atualizado, p: row.atualizado, d: false };
  }
  NV.ciclo = async function () {
    if (!NV.cfg || !NV.cfg.refresh || NV.ocupado) return { env: 0, bx: 0 };
    NV.ocupado = true; let env = 0, bx = 0;
    try {
      const ri = await chamar('/rest/v1/dados?select=tabela,chave,atualizado&limit=20000', {});
      if (!ri.ok) { if (ri.status === 401 || ri.status === 403) throw Object.assign(new Error('negado'), { negado: true }); throw rede(null); }
      const rem = new Map(ri.json.map(x => [kk(x.tabela, x.chave), +x.atualizado]));
      const loc = await listarLocais();
      for (const k of loc.keys()) if (!NV.ts[k] && !rem.has(k)) NV.ts[k] = { t: Date.now(), p: 0, d: false };   // PC novo com dado que a nuvem não tem: sobe
      const subir = [], descer = [];
      for (const k of new Set([...rem.keys(), ...Object.keys(NV.ts)])) {
        const e = NV.ts[k], r = rem.get(k), sujo = e && e.t > e.p;
        if (sujo && (r == null || e.t >= r)) subir.push(k);
        else if (r != null && (!e || r > e.p)) descer.push(k);
      }
      for (let i = 0; i < subir.length; i += 8) {
        const lote = subir.slice(i, i + 8), linhas = [];
        for (const k of lote) { const [tab, ch] = desk(k), l = loc.get(k), e = NV.ts[k]; linhas.push({ tabela: tab, chave: ch, valor: l ? l.valor : null, atualizado: e.t }); }
        const r = await chamar('/rest/v1/dados?on_conflict=tabela,chave', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: linhas });
        if (!r.ok) { if (r.status === 401 || r.status === 403) throw Object.assign(new Error('negado'), { negado: true }); throw rede(null); }
        for (const k of lote) { NV.ts[k].p = NV.ts[k].t; env++; }
      }
      const porTab = {}; for (const k of descer) { const [tab, ch] = desk(k); (porTab[tab] = porTab[tab] || []).push(ch); }
      let mexeuAtiva = false;
      for (const tab of Object.keys(porTab)) for (let i = 0; i < porTab[tab].length; i += 6) {
        const lote = porTab[tab].slice(i, i + 6);
        const r = await chamar('/rest/v1/dados?select=tabela,chave,valor,atualizado&tabela=eq.' + encodeURIComponent(tab) + '&chave=in.(' + lote.map(c => '"' + String(c).replace(/"/g, '\\"') + '"').map(encodeURIComponent).join(',') + ')', {});
        if (!r.ok) throw rede(null);
        for (const row of r.json) { await aplicar(row); bx++; if (row.tabela === 'ops' && RT.S && RT.S.op && RT.S.op.id === row.chave) mexeuAtiva = true; }
      }
      NV.st = 'ok'; NV.ult = new Date(); guardarTs();
      if (bx && NV.rodando && NV.aoBaixar) NV.aoBaixar(bx, mexeuAtiva);
    } catch (e) {
      if (e && e.negado) { NV.ocupado = false; await bloquear('Acesso desligado pelo administrador.', true); return { env, bx }; }
      NV.st = e && e.rede ? 'rede' : 'erro'; NV.erro = (e && e.message) || String(e);
    } finally { NV.ocupado = false; estado(); }
    return { env, bx };
  };
  async function tick() {
    if (!NV.cfg || !NV.cfg.refresh) return;
    const v = await verificar();
    if (v === 'negado') return bloquear('Seu acesso foi desligado. Os dados deste PC foram apagados.', true);
    if (v === 'rede' && Date.now() - (NV.cfg.verif || 0) > 24 * 3600 * 1000) return bloquear('Sem conexão há mais de 24 h: entre de novo com internet.', true);
    await NV.ciclo();
  }
  NV.tick = tick;
  const ligarTimer = () => { NV.ativo = true; clearInterval(timer); timer = setInterval(() => { tick().catch(() => { /* ok */ }); }, 30000); };

  /* ---------- estado no botão ---------- */
  function estado() {
    const b = document.getElementById('bt-nuvem'); if (!b) return;
    const pend = Object.values(NV.ts).filter(e => e.t > e.p).length;
    const txt = !NV.cfg ? 'desligada (só neste PC)' : NV.st === 'ok' ? 'sincronizada' + (NV.ult ? ' às ' + NV.ult.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '') : NV.st === 'rede' ? 'sem internet — guardando para enviar' : NV.st === 'bloq' ? 'bloqueada' : NV.st === 'erro' ? 'erro: ' + NV.erro : 'conectando…';
    b.title = 'Nuvem: ' + txt + (pend ? ' · ' + pend + ' item(ns) para enviar' : '') + ' (Alt+W)';
    b.dataset.st = !NV.cfg ? 'off' : NV.st;
    b.hidden = !NV.cfg || !U.pref.ler('nuvemOn', true);   // a barra é apertada: o botão só aparece depois de conectar (antes: Configurações → Nuvem, ou Alt+W)
  }

  /* ---------- tela de login (bloqueia o app) ---------- */
  function gate(aviso) {
    return new Promise(res => {
      const d = document.createElement('div'); d.className = 'nuv-gate'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Entrar no Health Log');
      const c = NV.cfg || {};
      d.innerHTML = '<form class="nuv-box"><h2>Health Log.</h2><p class="sub">Entre com o seu usuário.</p><div class="nuv-aviso" role="alert"' + (aviso ? '' : ' hidden') + '>' + esc(aviso || '') + '</div>' +
        '<label>E-mail<input class="filtro" id="nv-em" type="email" autocomplete="username" required value="' + esc(c.email || '') + '"></label>' +
        '<label>Senha<input class="filtro" id="nv-pw" type="password" autocomplete="current-password" required></label>' +
        '<details' + (c.url ? '' : ' open') + '><summary>Servidor</summary><label>URL do projeto<input class="filtro" id="nv-url" placeholder="https://xxxx.supabase.co" value="' + esc(c.url || '') + '"></label><label>Chave anon<input class="filtro" id="nv-anon" value="' + esc(c.anon || '') + '"></label></details>' +
        '<button class="btn pri" type="submit" id="nv-ok">Entrar</button></form>';
      document.body.appendChild(d);
      const f = d.querySelector('form'), av = d.querySelector('.nuv-aviso'), msg = t => { av.hidden = !t; av.textContent = t || ''; };
      d.querySelector(c.email ? '#nv-pw' : '#nv-em').focus();
      f.onsubmit = async ev => {
        ev.preventDefault(); const ok = d.querySelector('#nv-ok'); ok.disabled = true; msg('');
        try {
          const url = d.querySelector('#nv-url').value.trim(), anon = d.querySelector('#nv-anon').value.trim();
          if (!urlOk(url) || !anon) throw new Error('Preencha a URL (https://…supabase.co) e a chave anon em “Servidor”.');
          NV.cfg = Object.assign(NV.cfg || {}, { url, anon });
          await entrar(d.querySelector('#nv-em').value, d.querySelector('#nv-pw').value);
          const v = await verificar();
          if (v === 'negado') { await limparLocal(); NV.cfg.access = NV.cfg.refresh = null; await guardarCfg(); throw new Error('Este usuário está desligado ou sem permissão. Fale com o administrador.'); }
          if (v === 'rede') throw new Error('Sem internet para confirmar o acesso.');
          await NV.ciclo(); d.remove(); res();
        } catch (e) { msg(e.message || String(e)); ok.disabled = false; }
      };
    });
  }

  /* ---------- início do app ---------- */
  NV.iniciar = async function () {
    await carregarCfg(); if (!NV.cfg) { estado(); return; }
    if (!NV.cfg.refresh) await gate(NV.cfg.bloqueado);
    else {
      let v = await verificar();
      while (v === 'rede' && Date.now() - (NV.cfg.verif || 0) > 24 * 3600 * 1000) { await gate('Sem internet há mais de 24 h. Conecte-se para continuar.'); v = 'ok'; }
      if (v === 'negado') { await limparLocal(); Object.assign(NV.cfg, { access: null, refresh: null, bloqueado: 'Seu acesso foi desligado. Os dados deste PC foram apagados.' }); await guardarCfg(); await gate(NV.cfg.bloqueado); }
      else if (v === 'ok') await Promise.race([NV.ciclo(), new Promise(r => setTimeout(r, 12000))]);
    }
    ligarTimer(); estado();
  };
  NV.pronto = () => { NV.rodando = true; NV.aoBaixar = (n, ativa) => U.toast('☁ Chegaram dados novos da nuvem (' + n + ').' + (ativa ? ' A operação aberta mudou.' : ''), { rotulo: 'Recarregar', fn: () => location.reload() }); };

  /* ---------- botão Nuvem: conectar / status / sair ---------- */
  NV.conectar = async function (url, anon, email, senha) {
    if (!urlOk(url) || !anon) throw new Error('Preencha a URL (https://…supabase.co) e a chave anon.');
    NV.cfg = { url: url.trim(), anon: anon.trim() }; try { await entrar(email, senha); const v = await verificar(); if (v === 'negado') throw new Error('Este usuário não tem acesso (perfil desligado). Rode o SQL e confira o usuário.'); if (v === 'rede') throw new Error('Não consegui falar com o servidor.'); } catch (e) { NV.cfg = null; throw e; }
    ligarTimer(); const r = await NV.ciclo(); estado(); return r;
  };
  NV.abrir = async function () {
    if (!NV.cfg || !NV.cfg.refresh) {
      await U.modal('<h2>☁ Nuvem</h2><p class="sub" style="margin:4px 0 10px">Guarde seus dados no seu Supabase e abra em qualquer PC. Rode antes o arquivo <b>ferramentas/supabase.sql</b> no SQL Editor e crie o usuário (veja o Manual).</p>' +
        '<div class="co-form" style="flex-direction:column;align-items:stretch"><input id="nv-url" class="filtro" placeholder="URL do projeto (https://xxxx.supabase.co)" autocomplete="off"><input id="nv-anon" class="filtro" placeholder="Chave anon (public)" autocomplete="off"><input id="nv-em" class="filtro" type="email" placeholder="E-mail do usuário" autocomplete="username"><input id="nv-pw" class="filtro" type="password" placeholder="Senha" autocomplete="current-password"></div>' +
        '<div id="nv-erro" class="dica erro" role="alert"></div><div class="botoes"><button class="btn pri" id="nv-go" type="button">Conectar e enviar meus dados</button><button class="btn" data-fechar type="button">Cancelar</button></div>', (f, fechar) => {
          f.querySelector('[data-fechar]').onclick = () => fechar(null);
          f.querySelector('#nv-go').onclick = async () => {
            const b = f.querySelector('#nv-go'), er = f.querySelector('#nv-erro'); b.disabled = true; er.textContent = '';
            try { const r = await NV.conectar(f.querySelector('#nv-url').value, f.querySelector('#nv-anon').value, f.querySelector('#nv-em').value, f.querySelector('#nv-pw').value); fechar(null); U.toast('☁ Conectado. Enviei ' + r.env + ' item(ns)' + (r.bx ? ' e baixei ' + r.bx : '') + '.', r.bx ? { rotulo: 'Recarregar', fn: () => location.reload() } : null); }
            catch (e) { er.textContent = e.message || String(e); b.disabled = false; }
          };
        });
      return;
    }
    const pend = Object.values(NV.ts).filter(e => e.t > e.p).length, adm = NV.perfil && NV.perfil.admin;
    await U.modal('<h2>☁ Nuvem</h2><p class="sub" style="margin:4px 0 8px">Conectado como <b>' + esc(NV.cfg.email || '') + '</b>' + (adm ? ' · administrador' : '') + '.<br>Estado: <b id="nv-st"></b></p>' +
      '<div class="botoes" style="flex-wrap:wrap"><button class="btn pri" id="nv-sinc" type="button">Sincronizar agora</button>' + (adm ? '<button class="btn" id="nv-adm" type="button">Acessos (ligar / desligar)</button>' : '') + '<button class="btn" id="nv-sai" type="button">Sair deste PC</button><button class="btn" data-fechar type="button">Fechar</button></div>', (f, fechar) => {
        const st = () => { const p = Object.values(NV.ts).filter(e => e.t > e.p).length; f.querySelector('#nv-st').textContent = (NV.st === 'ok' ? 'sincronizado' + (NV.ult ? ' às ' + NV.ult.toLocaleTimeString('pt-BR') : '') : NV.st === 'rede' ? 'sem internet' : NV.st === 'erro' ? 'erro: ' + NV.erro : NV.st) + (p ? ' · ' + p + ' item(ns) para enviar' : ''); }; st();
        f.querySelector('[data-fechar]').onclick = () => fechar(null);
        f.querySelector('#nv-sinc').onclick = async () => { const r = await NV.ciclo(); st(); U.toast('☁ Enviei ' + r.env + ' e baixei ' + r.bx + '.', r.bx ? { rotulo: 'Recarregar', fn: () => location.reload() } : null); };
        if (adm) f.querySelector('#nv-adm').onclick = () => { fechar(null); NV.admin(); };
        f.querySelector('#nv-sai').onclick = async () => {
          fechar(null);
          const apagar = await U.modal('<h2>Sair da nuvem</h2><p class="sub" style="margin:6px 0 10px">Primeiro mando o que falta. “Sair e apagar” remove os dados DESTE PC (continuam na nuvem para quem tem acesso).</p><div class="botoes"><button class="btn" data-m type="button">Sair e manter os dados</button><button class="btn pri" data-a type="button">Sair e apagar deste PC</button><button class="btn" data-c type="button">Cancelar</button></div>', (f2, fe) => { f2.querySelector('[data-m]').onclick = () => fe('m'); f2.querySelector('[data-a]').onclick = () => fe('a'); f2.querySelector('[data-c]').onclick = () => fe(null); });
          if (!apagar) return;
          await NV.ciclo(); if (apagar === 'a') await bloquear('Você saiu. Entre de novo para continuar.', true);
          else { try { bruto('/auth/v1/logout', { method: 'POST' }, true).catch(() => { /* ok */ }); } catch (e) { /* ok */ } clearInterval(timer); NV.ativo = false; NV.cfg = null; try { await ap0('meta', 'nuvem'); await ap0('meta', 'nuvts'); } catch (e) { /* ok */ } estado(); U.toast('Saiu da nuvem. Os dados ficaram neste PC.'); }
        };
      });
  };

  /* ---------- administrador: ligar / desligar acessos ---------- */
  NV.admin = async function () {
    const r = await chamar('/rest/v1/perfis?select=id,email,nome,ativo,admin&order=email', {});
    if (!r.ok) { U.toast('Não consegui listar os acessos.'); return; }
    const lin = l => l.map(p => '<li class="co-it"><span><b>' + esc(p.email || p.id) + '</b>' + (p.admin ? ' · administrador' : '') + ' · <em>' + (p.ativo ? 'ligado' : 'DESLIGADO') + '</em></span>' + (p.admin || p.id === NV.cfg.uid ? '' : '<button class="btn mini" data-nv-t="' + p.id + '" data-v="' + (p.ativo ? 0 : 1) + '" type="button">' + (p.ativo ? 'Desligar' : 'Ligar') + '</button>') + '</li>').join('');
    await U.modal('<h2>☁ Acessos</h2><p class="sub" style="margin:4px 0 8px">Desligado = sai em até 30 s, perde os dados do PC e não entra mais. Usuários novos: crie no Supabase (Authentication → Users → Add user).</p><ul class="co-lista" id="nv-lista">' + lin(r.json) + '</ul>' +
      '<div class="botoes" style="flex-wrap:wrap"><button class="btn pri" id="nv-off" type="button">DESLIGAR TODOS (menos administradores)</button><button class="btn" id="nv-on" type="button">Ligar todos</button><button class="btn" data-fechar type="button">Fechar</button></div>', (f, fechar) => {
        const ul = f.querySelector('#nv-lista'), rec = async () => { const x = await chamar('/rest/v1/perfis?select=id,email,nome,ativo,admin&order=email', {}); if (x.ok) ul.innerHTML = lin(x.json); };
        f.querySelector('[data-fechar]').onclick = () => fechar(null);
        ul.onclick = async e => { const b = e.target.closest('[data-nv-t]'); if (!b) return; const x = await chamar('/rest/v1/perfis?id=eq.' + encodeURIComponent(b.dataset.nvT), { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: { ativo: b.dataset.v === '1' } }); if (!x.ok) U.toast('Não consegui mudar.'); await rec(); };
        const geral = ligar => async () => { if (!ligar && !g.confirm('Desligar TODOS os usuários (menos administradores)? Eles perdem o acesso e os dados dos PCs deles.')) return; const x = await chamar('/rest/v1/rpc/' + (ligar ? 'ligar_todos' : 'desligar_todos'), { method: 'POST', body: {} }); U.toast(x.ok ? (ligar ? 'Todos ligados.' : 'Todos desligados.') : 'Não consegui (rode o SQL de novo?).'); await rec(); };
        f.querySelector('#nv-off').onclick = geral(false); f.querySelector('#nv-on').onclick = geral(true);
      });
  };
})(typeof window !== 'undefined' ? window : globalThis);
