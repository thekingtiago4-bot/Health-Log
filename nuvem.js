/* Health Log · Nuvem ONLINE (Supabase), SEM login: o mesmo trabalho em qualquer aparelho, ao vivo.
   • Quem tem o CÓDIGO DE ACESSO (longo, aleatório, gerado aqui) entra; sem o código ninguém lê nem grava. O servidor só recebe o carimbo (SHA-256)
     do código; as tabelas ficam fechadas e o acesso é só por funções (ferramentas/supabase.sql). URL, chave publicável e código ficam só no IndexedDB
     do aparelho (nada no repositório) e viajam apenas no "link de acesso" que você copia para o outro aparelho.
   • Operação ABERTA: sincronizada item a item (o mesmo "plano" de chaves pequenas da sincronização com o tablet), a cada ~4 s e logo depois de cada
     clique. Duas pessoas em notas diferentes não se atrapalham; no MESMO item vale o último clique. O ponteiro "operação aberta" também é da nuvem:
     quem abrir o app vê a operação no ponto exato em que a outra pessoa parou; abrir outra operação ou encerrar o turno vale para todos.
   • Operações guardadas, cadastros, observações, coletas, agenda, motoristas, agregados, configurações, regiões e ordem/recado da Folha: linha inteira,
     vale o relógio mais novo. Nunca sobe: chaves de API (Meu Danfe, Spotify, YouTube), TURN e caches.
   • Sem internet o app continua e guarda tudo neste aparelho; quando voltar, envia. Antes de a nuvem trocar uma operação deste aparelho por outra
     diferente, ele guarda uma cópia (Cópias de segurança), e o servidor guarda por 30 dias o que foi sobrescrito (nv_hist). */
(function (g) {
  'use strict';
  const RT = (g.RT = g.RT || {}), U = RT.U, esc = U.esc, DB = RT.DB;
  const NV = (RT.nuv = { chegou: new Set(), cfg: null, ts: {}, lst: {}, ativo: false, st: 'off', ult: null, rev: 0, cur: { op: null, t: 0, sujo: false }, nb: { op: null, h: {} }, ocupado: false, semReload: false, rodando: false, erro: '' });
  const META_OK = k => ['agregados', 'motoristas', 'config', 'regioes', 'feriadosManual'].includes(k) || String(k).startsWith('turno:');
  const PREF_OK = k => /^(folhaObs|folhaOrd):/.test(k);
  const kk = (t, c) => t + '|' + c, desk = k => { const i = k.indexOf('|'); return [k.slice(0, i), k.slice(i + 1)]; };
  const put0 = DB.put.bind(DB), ap0 = DB.apagar.bind(DB);
  const Yi = () => RT.sync && RT.sync.i, A = () => RT.A, S = () => RT.S;
  let tmCiclo = null, tmTs = null, tmLive = null, laco = null, ultOpPush = 0;

  /* ---------- guardar o estado local ---------- */
  const guardarTs = () => { clearTimeout(tmTs); tmTs = setTimeout(() => { put0('meta', { k: 'nuvts', v: NV.ts }).catch(() => { }); }, 800); };
  const guardarLst = () => put0('meta', { k: 'nuvlst', v: NV.lst }).catch(() => { });
  const guardarLive = () => put0('meta', { k: 'nuvlive', v: { rev: NV.rev, cur: { op: NV.cur.op, t: NV.cur.t, sujo: !!NV.cur.sujo }, nb: NV.nb } }).catch(() => { });
  const guardarCfg = () => put0('meta', { k: 'nuvem', v: NV.cfg }).catch(() => { });
  const urlOk = u => /^https:\/\/[a-z0-9-]+\.supabase\.(co|in)\/?$/i.test(String(u || '').trim()) || (NV.semReload && /^https:\/\//.test(String(u || '')));
  const b64u = s => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const ub64 = s => decodeURIComponent(escape(atob(String(s).replace(/-/g, '+').replace(/_/g, '/'))));
  const novoCodigo = () => { const u = crypto.getRandomValues(new Uint8Array(24)); let s = ''; for (const b of u) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  async function carimbo(codigo) { const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('healthlog|' + codigo)); return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join(''); }

  /* ---------- servidor (só funções RPC) ---------- */
  const rede = e => Object.assign(new Error('Sem internet ou servidor fora do ar.'), { rede: true, causa: e });
  async function rpc(fn, corpo) {
    const c = NV.cfg, ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 25000);
    let r;
    try { r = await fetch(c.url.replace(/\/$/, '') + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { apikey: c.anon, 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ p_sala: c.sala }, corpo)), signal: ctl.signal }); }
    catch (e) { throw rede(e); } finally { clearTimeout(t); }
    let j = null; try { j = await r.json(); } catch (e) { /* sem corpo */ }
    if (r.ok) return j;
    if (r.status >= 500 || r.status === 429) throw rede(null);
    const m = (j && (j.message || j.hint)) || '';
    if (r.status === 404 || /could not find the function|schema cache/i.test(m)) throw Object.assign(new Error('As funções da nuvem não existem: rode o arquivo ferramentas/supabase.sql no SQL Editor do Supabase.'), { fatal: true });
    if (r.status === 401 || r.status === 403 || /api key|jwt/i.test(m)) throw Object.assign(new Error('A chave do projeto foi recusada. Confira a chave publicável (Project Settings → API Keys).'), { fatal: true });
    throw Object.assign(new Error('O servidor recusou (' + r.status + ')' + (m ? ': ' + m : '') + '.'), { fatal: true });
  }

  /* ---------- ganchos no banco local: marca o que mudou ---------- */
  const marcar = (tab, ch, del) => {
    if (!NV.ativo || NV.aplicando) return;
    const k = kk(tab, ch), e = NV.ts[k]; NV.ts[k] = { t: Date.now(), p: e ? e.p : 0, d: !!del };
    guardarTs(); agendar(tab === 'ops' ? 1200 : 3000); estado();
  };
  const setCur = id => { if (!NV.ativo || NV.aplicando) return; NV.cur = { op: id || null, t: Date.now(), sujo: true }; guardarLive(); agendar(300); };
  DB.put = (s, o) => put0(s, o).then(r => {
    if (s === 'ops' && o) { NV.ultOp = o; marcar('ops', o.id); }
    else if (s === 'meta' && o) { if (o.k === 'ativa') setCur(o.id); else if (META_OK(o.k)) marcar('meta', o.k); }
    return r;
  });
  DB.apagar = (s, k) => ap0(s, k).then(r => {
    if (s === 'ops') marcar('ops', k, true);
    else if (s === 'meta') { if (k === 'ativa') { fechouAtiva(); setCur(null); } else if (META_OK(k)) marcar('meta', k, true); }
    return r;
  });
  { const g0 = U.pref.gravar.bind(U.pref), a0 = U.pref.apagar.bind(U.pref);
    U.pref.gravar = (k, v) => { g0(k, v); if (PREF_OK(k)) marcar('pref', k); };
    U.pref.apagar = k => { a0(k); if (PREF_OK(k)) marcar('pref', k, true); }; }
  /* ao encerrar o turno a operação já saiu da tela: manda o último estado dela (itens "live") e a linha inteira, sem esperar o próximo ciclo */
  function fechouAtiva() {
    const o = NV.ultOp, Y = Yi(); if (!NV.ativo || NV.aplicando || !o || !Y || NV.nb.op !== o.id) return;
    const id = o.id, m = new Map(); Y.planoOp(o, m); const nb = NV.nb; NV.nb = { op: null, h: {} }; NV.fechada = { id, m, nb };
    marcar('ops', id); NV.ts[kk('ops', id)].forcar = true;
  }

  /* ---------- listas que os dois alimentam (coletas, agendamentos, observações): sobem ITEM A ITEM, senão um apaga o do outro ---------- */
  const LISTAS = {
    coletas: { itens: v => (v.itens || []).map(x => [x.id, x]), por: (v, id, x) => { v.itens = porId(v.itens, id, x); }, vazio: () => ({ itens: [] }) },
    agenda: { itens: v => (v.itens || []).map(x => [x.id, x]), por: (v, id, x) => { v.itens = porId(v.itens, id, x); }, vazio: () => ({ itens: [], popupAte: '' }) },
    obs: {
      itens: v => ['c', 'n'].flatMap(t => Object.keys(v[t] || {}).map(k => [t + ':' + k, v[t][k]])),
      por: (v, id, x) => { const t = id.slice(0, 1), k = id.slice(2); v[t] = v[t] || {}; if (x == null) delete v[t][k]; else v[t][k] = x; }, vazio: () => ({ c: {}, n: {} })
    }
  };
  function porId(l, id, x) {
    const r = (l || []).slice(), i = r.findIndex(y => y.id === id);
    if (x == null) { if (i >= 0) r.splice(i, 1); } else if (i >= 0) r[i] = x; else r.push(x);
    return r;
  }
  const lerLista = async nome => { const r = await DB.get('meta', nome); return (r && r.v) || LISTAS[nome].vazio(); };
  const desItem = ch => { const i = ch.indexOf('~'); return [ch.slice(0, i), ch.slice(i + 1)]; };
  /* compara o que está guardado aqui com o que já foi visto e marca item novo, mudado ou apagado. Na 1ª vez (sem base) o item sobe
     como o mais ANTIGO: se a nuvem já tiver (ou já tiver apagado), vale a nuvem. */
  async function varrerListas() {
    let mudou = false;
    for (const nome in LISTAS) {
      const base = NV.lst[nome], tem = new Map();
      for (const [id, x] of LISTAS[nome].itens(await lerLista(nome))) tem.set(String(id), Yi().hs(JSON.stringify(x)));
      const marca = (id, del) => { const k = kk('item', nome + '~' + id), e = NV.ts[k]; NV.ts[k] = { t: base ? Date.now() : 1, p: e ? e.p : 0, d: del }; mudou = true; };
      for (const [id, h] of tem) if (!base || base[id] !== h) marca(id, false);
      for (const id in base || {}) if (!tem.has(id)) marca(id, true);
      NV.lst[nome] = Object.fromEntries(tem);
    }
    if (mudou) { guardarTs(); guardarLst(); }
  }
  async function aplicarItem(row) {
    const [nome, id] = desItem(row.chave), L = LISTAS[nome]; if (!L) return false;
    const v = await lerLista(nome), x = row.apagado ? null : row.valor;
    L.por(v, id, x);
    await put0('meta', { k: nome, v });
    NV.lst[nome] = NV.lst[nome] || {};
    if (x == null) delete NV.lst[nome][id]; else NV.lst[nome][id] = Yi().hs(JSON.stringify(x));
    guardarLst();
    /* relê já: se a memória ficasse velha, a próxima gravação da tela apagaria o item que acabou de chegar */
    const mod = nome === 'coletas' ? RT.col && RT.col.carregar : nome === 'agenda' ? RT.sit && RT.sit.carregar : RT.obs && RT.obs.carregar;
    if (mod) await mod();
    NV.chegou.add(nome);
    return true;
  }

  /* ---------- aplicar uma linha inteira vinda da nuvem ---------- */
  async function copiaAntes(op) { try { await put0('bk', { opId: op.id, nome: op.nome, quando: new Date().toISOString(), motivo: 'Antes de entrar na nuvem', rev: op.rev, op: structuredClone(op) }); } catch (e) { /* ok */ } }
  async function aplicarLinha(row) {
    const k = kk(row.tabela, row.chave), e = NV.ts[k];
    if (e && e.t >= row.atualizado) { if (e.t === row.atualizado) NV.ts[k] = { t: e.t, p: e.t, d: !!row.apagado }; return false; }   // o daqui é mais novo (ou igual): fica
    if (row.tabela === 'ops' && S().op && S().op.id === row.chave) return false;   // a operação ABERTA é controlada pelos itens "live"
    if (row.tabela === 'meta' && LISTAS[row.chave]) return false;   // formato antigo (lista inteira): não vale mais
    if (row.tabela === 'item') {
      if (!(await aplicarItem(row))) return false;
      NV.ts[k] = { t: row.atualizado, p: row.atualizado, d: !!row.apagado }; return true;
    }
    NV.aplicando = true;
    try {
      if (row.apagado || row.valor == null) {
        if (row.tabela === 'ops') await ap0('ops', row.chave); else if (row.tabela === 'meta') await ap0('meta', row.chave); else try { localStorage.removeItem('hr:' + row.chave); } catch (x) { /* ok */ }
      } else if (row.tabela === 'ops') {
        if (!e) { const l = await DB.get('ops', row.chave); if (l && JSON.stringify(l) !== JSON.stringify(row.valor)) await copiaAntes(l); }
        await put0('ops', row.valor);
      } else if (row.tabela === 'meta') await put0('meta', row.valor);
      else try { localStorage.setItem('hr:' + row.chave, JSON.stringify(row.valor)); } catch (x) { /* ok */ }
    } finally { NV.aplicando = false; }
    NV.ts[k] = { t: row.atualizado, p: row.atualizado, d: !!row.apagado };
    if (row.tabela !== 'ops') NV.chegou.add(row.tabela === 'meta' ? row.chave : 'pref');
    return true;
  }

  /* ---------- subir linhas inteiras (operações guardadas, cadastros…) ---------- */
  async function valorLocal(tab, ch) {
    if (tab === 'item') { const [nome, id] = desItem(ch), x = LISTAS[nome] && LISTAS[nome].itens(await lerLista(nome)).find(i => String(i[0]) === id); return x ? x[1] : null; }
    if (tab === 'ops') return await DB.get('ops', ch);
    if (tab === 'meta') return await DB.get('meta', ch);
    try { const v = localStorage.getItem('hr:' + ch); return v == null ? null : JSON.parse(v); } catch (e) { return null; }
  }
  async function subirInteiros() {
    const sujos = Object.keys(NV.ts).filter(k => NV.ts[k].t > NV.ts[k].p), ativa = S().op && S().op.id;
    const lote = []; let bytes = 0; const marcados = [];
    for (const k of sujos) {
      const [tab, ch] = desk(k), e = NV.ts[k];
      if (tab === 'ops' && ch === ativa && !e.forcar && Date.now() - ultOpPush < 30000) continue;   // a aberta sobe por inteiro só de 30 em 30 s (o "live" já a mantém em dia)
      let v = null; if (!e.d) { v = await valorLocal(tab, ch); if (v == null) continue; }
      const linha = { t: tab, c: ch, v: e.d ? null : v, d: !!e.d, a: e.t }, n = e.d ? 100 : JSON.stringify(v).length;
      if (lote.length && bytes + n > 600000) { await enviarLote(lote, marcados); lote.length = 0; marcados.length = 0; bytes = 0; }
      lote.push(linha); marcados.push([k, e.t]); bytes += n; if (tab === 'ops' && ch === ativa) ultOpPush = Date.now();
    }
    if (lote.length) await enviarLote(lote, marcados);
    return sujos.length;
  }
  async function enviarLote(lote, marcados) {
    await rpc('nv_enviar', { p_linhas: lote });
    for (const [k, t] of marcados) { const e = NV.ts[k]; if (e) { e.p = Math.max(e.p, t); if (e.t === t) delete e.forcar; } }
    guardarTs();
  }

  /* ---------- operação aberta: item a item ---------- */
  const liveCh = (id, k) => id + '~' + k;
  async function lerLiveTodo(id) {
    const set = {}, del = []; let desde = 0, n = 0;
    for (;;) {
      const r = await rpc('nv_receber', { p_desde: desde, p_limite: 400, p_tabela: 'live', p_prefixo: id + '~' });
      for (const x of r) { const k = x.chave.slice(id.length + 1); if (x.apagado || x.valor == null) { delete set[k]; del.push(k); } else { set[k] = x.valor; } n++; }
      if (r.length < 400) break; desde = r[r.length - 1].rev;
    }
    return { set, del, n };
  }
  const planoN = () => { const m = Yi().plano(); m.delete('ag'); return m; };   // a agenda vai item a item
  const baseDe = m => { const h = {}, Y = Yi(); for (const [k, v] of m) h[k] = Y.hs(v); return h; };
  async function construirDaNuvem(id) {
    const Y = Yi(), L = await lerLiveTodo(id); if (!L.n || !Object.keys(L.set).length) return null;
    const op = {}; Y.aplicarNoOp(op, L.set, []); if (!op.id || !Array.isArray(op.notas)) return null;
    return { op, set: L.set };
  }
  async function adotar(id, motivo) {
    const c = await construirDaNuvem(id), Y = Yi(); if (!c) return false;
    const s = S(); if (s.op && s.op.id === id) await copiaAntes(s.op);
    NV.aplicando = true;
    try { await A().adotarOp(structuredClone(c.op), null); } finally { NV.aplicando = false; }
    const m = new Map(Object.entries(c.set)); NV.nb = { op: id, h: baseDe(m) }; guardarLive();
    if (motivo) U.toast('☁ ' + motivo);
    return true;
  }
  function difLocal(m) {
    const Y = Yi(), set = {}, del = []; let n = 0;
    for (const [k, v] of m) if (NV.nb.h[k] !== Y.hs(v)) { set[k] = v; n++; }
    for (const k in NV.nb.h) if (!m.has(k)) { del.push(k); n++; }
    return { set, del, n };
  }
  async function enviarLive(id, set, del, nb) {
    const Y = Yi(), linhas = [], agora = Date.now();
    for (const k in set) linhas.push({ t: 'live', c: liveCh(id, k), v: set[k], a: agora });
    for (const k of del) linhas.push({ t: 'live', c: liveCh(id, k), d: true, a: agora });
    for (let i = 0; i < linhas.length; i += 300) {
      const parte = linhas.slice(i, i + 300); await rpc('nv_enviar', { p_linhas: parte });
      for (const l of parte) { const k = l.c.slice(id.length + 1); if (l.d) delete nb.h[k]; else nb.h[k] = Y.hs(l.v); }
    }
    guardarLive();
  }
  async function enviarPonteiro() {
    if (!NV.cur.sujo) return;
    const t = NV.cur.t; await rpc('nv_enviar', { p_linhas: [{ t: 'cur', c: 'ativa', v: { op: NV.cur.op }, a: t }] });
    if (NV.cur.t === t) NV.cur.sujo = false; guardarLive();
  }
  /* aplica itens "live" vindos da nuvem na operação aberta (o que o outro mexeu); o que ESTE aparelho mexeu e ainda não subiu fica (vale o último clique) */
  async function aplicarLive(set, del) {
    const Y = Yi(), s = S(); if (!s.op) return false;
    const m = planoN(), set2 = {}, del2 = []; let n = 0;
    delete set.ag; del = del.filter(k => k !== 'ag'); delete NV.nb.h.ag;
    const sujo = k => NV.nb.h[k] !== (m.has(k) ? Y.hs(m.get(k)) : undefined);
    for (const k in set) { if (sujo(k)) continue; if (m.has(k) && Y.hs(m.get(k)) === Y.hs(set[k])) { NV.nb.h[k] = Y.hs(set[k]); continue; } set2[k] = set[k]; n++; }
    for (const k of del) { if (sujo(k) || !m.has(k)) { if (!m.has(k)) delete NV.nb.h[k]; continue; } del2.push(k); n++; }
    if (!n) return false;
    NV.aplicando = true;
    try { Y.aplicarNoOp(s.op, set2, del2); Y.aplicarExtras(set2, del2); for (const k in set2) NV.nb.h[k] = Y.hs(set2[k]); for (const k of del2) delete NV.nb.h[k]; await A().depoisDeSync(); }
    finally { NV.aplicando = false; }
    guardarLive(); return true;
  }

  /* ---------- um ciclo: puxar → conciliar → subir ---------- */
  function agendar(ms) { clearTimeout(tmCiclo); tmCiclo = setTimeout(() => NV.ciclo().catch(() => { }), ms == null ? 4000 : ms); }
  NV.ciclo = async function () {
    if (!NV.cfg || NV.ocupado || !NV.cfg.sala) return { env: 0, bx: 0 };
    if (!navigator.onLine && !NV.semReload) { NV.st = 'rede'; estado(); return { env: 0, bx: 0 }; }
    NV.ocupado = true; let bx = 0, env = 0;
    try {
      await varrerListas();
      const rem = { cur: null, live: new Map() }; let desde = NV.rev, tocou = false;
      for (;;) {
        const r = await rpc('nv_receber', { p_desde: desde, p_limite: 40 });
        for (const x of r) {
          if (x.tabela === 'cur') { if (!rem.cur || x.atualizado >= rem.cur.atualizado) rem.cur = x; }
          else if (x.tabela === 'live') { const i = x.chave.indexOf('~'); if (i > 0) { const id = x.chave.slice(0, i); if (!rem.live.has(id)) rem.live.set(id, { set: {}, del: [] }); const L = rem.live.get(id), k = x.chave.slice(i + 1); if (x.apagado || x.valor == null) { delete L.set[k]; L.del.push(k); } else { L.set[k] = x.valor; L.del = L.del.filter(d => d !== k); } } }
          else if (await aplicarLinha(x)) { bx++; tocou = true; }
        }
        if (r.length) desde = r[r.length - 1].rev;
        if (r.length < 40) break;
      }
      NV.rev = Math.max(NV.rev, desde);
      // o que chegou foi para o banco: a tela aberta precisa RELER, senão continua com a lista antiga (e ainda podia gravar por cima)
      if (NV.chegou.size && A().recarregarCadastros) { const ch = [...NV.chegou]; NV.chegou.clear(); await A().recarregarCadastros(ch); }
      // ponteiro "operação aberta": a nuvem manda se for mais nova que a escolha deste aparelho
      let seguir = false;
      if (rem.cur && rem.cur.atualizado > NV.cur.t && !NV.cur.sujo) { NV.cur = { op: (rem.cur.valor && rem.cur.valor.op) || null, t: rem.cur.atualizado, sujo: false }; seguir = true; }
      else if (rem.cur && rem.cur.atualizado > NV.cur.t && NV.cur.sujo) { NV.cur.sujo = false; NV.cur = { op: (rem.cur.valor && rem.cur.valor.op) || null, t: rem.cur.atualizado, sujo: false }; seguir = true; }
      const s = S(), aberta = s.op ? s.op.id : null;
      if (seguir || (!rem.cur && !NV.cur.op && aberta)) {
        if (seguir && NV.cur.op !== aberta) {
          if (NV.cur.op) { if (await adotar(NV.cur.op, 'A operação aberta mudou: agora você está na que o outro aparelho abriu.')) bx++; }
          else if (aberta) { const L = rem.live.get(aberta); if (L) await aplicarLive(L.set, L.del); rem.live.delete(aberta); NV.aplicando = true; try { await A().encerrarOperacao({ sync: true }); } catch (e) { /* ok */ } finally { NV.aplicando = false; } U.toast('☁ O outro aparelho encerrou o turno.'); bx++; NV.nb = { op: null, h: {} }; guardarLive(); }
        } else if (!NV.cur.op && aberta) { setCur(aberta); }
      }
      const agora = S().op ? S().op.id : null;
      if (agora) {
        if (NV.nb.op !== agora) {
          // primeiro contato desta operação com a nuvem: se a nuvem já tem os itens dela, vale a nuvem (com cópia aqui); senão sobe tudo
          const tem = await rpc('nv_receber', { p_desde: 0, p_limite: 1, p_tabela: 'live', p_prefixo: agora + '~' });
          if (tem.length && !(NV.fechada && NV.fechada.id === agora)) { if (await adotar(agora, 'Esta operação já estava na nuvem: abri a versão da nuvem (a sua ficou nas Cópias de segurança).')) bx++; else NV.nb = { op: agora, h: {} }; }
          else NV.nb = { op: agora, h: {} };
          if (!NV.cur.op || NV.cur.op !== agora) { if (!rem.cur || !seguir) setCur(agora); }
        } else { const L = rem.live.get(agora); if (L && (Object.keys(L.set).length || L.del.length)) { if (await aplicarLive(L.set, L.del)) bx++; } }
        const d = difLocal(planoN());
        if (d.n) { await enviarLive(agora, d.set, d.del, NV.nb); env += d.n; }
      }
      if (NV.fechada) { const f = NV.fechada, d = (() => { const Y = Yi(), set = {}, del = []; for (const [k, v] of f.m) if (f.nb.h[k] !== Y.hs(v)) set[k] = v; for (const k in f.nb.h) if (!f.m.has(k)) del.push(k); return { set, del }; })(); await enviarLive(f.id, d.set, d.del, f.nb); NV.fechada = null; }
      await enviarPonteiro();
      if (!NV.primeiraOk) {
        NV.primeiraOk = true;   // 1ª conversa: o que existe aqui e a nuvem não tem sobe (o que a nuvem já tinha, ela mandou acima)
        for (const o of await DB.todos('ops')) { const k = kk('ops', o.id); if (!NV.ts[k]) NV.ts[k] = { t: Date.now(), p: 0, d: false }; }
        for (const r of await DB.todos('meta')) if (META_OK(r.k)) { const k = kk('meta', r.k); if (!NV.ts[k]) NV.ts[k] = { t: Date.now(), p: 0, d: false }; }
        guardarTs();
      }
      env += await subirInteiros();
      NV.st = 'ok'; NV.ult = new Date(); NV.erro = ''; guardarLive(); guardarTs();
      if (tocou && NV.aoBaixar) NV.aoBaixar(bx);
    } catch (e) {
      NV.st = e && e.rede ? 'rede' : 'erro'; NV.erro = (e && e.message) || String(e);
    } finally { NV.ocupado = false; estado(); }
    return { env, bx };
  };
  const ritmo = () => (document.hidden ? 20000 : 4000);
  const ligarLaco = () => {
    NV.ativo = true; clearTimeout(laco);
    const passo = () => { NV.ciclo().catch(() => { }).then(() => { laco = setTimeout(passo, ritmo()); }); };
    laco = setTimeout(passo, 300);
  };
  const desligarLaco = () => { NV.ativo = false; clearTimeout(laco); clearTimeout(tmCiclo); };

  /* ---------- indicador ---------- */
  function pilula() {
    let p = document.getElementById('nuv-pill');
    if (!p) { p = document.createElement('div'); p.id = 'nuv-pill'; p.className = 'nuv-pill'; p.setAttribute('role', 'status'); p.tabIndex = 0; p.onclick = () => NV.abrir(); p.onkeydown = e => { if (e.key === 'Enter') NV.abrir(); }; document.body.appendChild(p); }
    return p;
  }
  function estado() {
    const b = document.getElementById('bt-nuvem'), pend = Object.values(NV.ts).filter(e => e.t > e.p).length + (NV.cur.sujo ? 1 : 0);
    const p = NV.cfg && !(RT.S && RT.S.modoMapa) ? pilula() : document.getElementById('nuv-pill');
    if (!p) return;
    if (document.body.classList.contains('com-nuvem') !== !!NV.cfg) { document.body.classList.toggle('com-nuvem', !!NV.cfg); window.dispatchEvent(new Event('resize')); }
    if (!NV.cfg) { p.hidden = true; return; }
    p.hidden = false;
    const c = NV.st === 'ok' ? (pend ? 'env' : 'ok') : NV.st === 'rede' ? 'rede' : 'erro';
    p.className = 'nuv-pill ' + c;
    p.textContent = c === 'ok' ? '☁ ao vivo' : c === 'env' ? '☁ enviando…' : c === 'rede' ? '☁ sem internet — guardado aqui' : '☁ problema na nuvem';
    p.title = 'Nuvem online (Alt+W): ' + (NV.st === 'ok' ? 'sincronizada' + (NV.ult ? ' às ' + NV.ult.toLocaleTimeString('pt-BR') : '') : NV.st === 'rede' ? 'sem internet; as mudanças ficam neste aparelho e sobem quando voltar' : NV.erro || 'aguardando') + (pend ? ' · ' + pend + ' item(ns) para enviar' : '');
    if (b) b.dataset.st = NV.st;
  }

  /* ---------- conectar ---------- */
  async function configurar(url, anon, codigo, novo) {
    if (!urlOk(url) || !String(anon || '').trim()) throw new Error('Preencha a URL do projeto (https://…supabase.co) e a chave publicável.');
    codigo = String(codigo || '').trim() || novoCodigo(); if (codigo.length < 20) throw new Error('O código de acesso é o texto longo gerado pelo app (ou deixe em branco para criar um novo).');
    const cfg = { url: url.trim(), anon: String(anon).trim(), codigo, sala: await carimbo(codigo) };
    const antes = NV.cfg; NV.cfg = cfg;
    try { await rpc('nv_receber', { p_desde: 0, p_limite: 1 }); }
    catch (e) { NV.cfg = antes; throw e; }
    const mudouSala = !antes || antes.sala !== cfg.sala;
    desligarLaco(); NV.cfg = cfg; await guardarCfg();
    if (mudouSala) { NV.lst = {}; guardarLst(); NV.ts = {}; NV.rev = 0; NV.cur = { op: null, t: 0, sujo: false }; NV.nb = { op: null, h: {} }; NV.primeiraOk = false; guardarTs(); guardarLive(); }
    NV.st = 'ok'; ligarLaco(); estado();
    return cfg;
  }
  NV.linkDe = c => location.origin + location.pathname + '#nuvem=' + b64u(JSON.stringify({ u: c.url, a: c.anon, c: c.codigo }));
  async function aceitarLink(h) {
    let j; try { j = JSON.parse(ub64(h)); } catch (e) { return; }
    if (!j || !j.u || !j.a || !j.c) return;
    const igual = NV.cfg && NV.cfg.codigo === j.c;
    if (igual) return;
    const ok = await U.modal('<h2>☁ Conectar este aparelho à nuvem?</h2><p class="sub" style="margin:6px 0 10px">' + (NV.cfg ? 'Este aparelho já está ligado a OUTRA nuvem. ' : '') + 'Ao conectar, a operação aberta e os dados do Health Log passam a ser os mesmos em todos os aparelhos que usam este link. O que existe aqui e a nuvem não tem sobe para lá.</p><div class="botoes"><button class="btn pri" data-r="s" type="button">Conectar</button><button class="btn" data-r="n" type="button">Cancelar</button></div>', (f, fechar) => { f.querySelectorAll('[data-r]').forEach(b => { b.onclick = () => fechar(b.dataset.r); }); });
    if (ok === 's') { try { await configurar(j.u, j.a, j.c); U.toast('☁ Conectado à nuvem.'); } catch (e) { U.toast('☁ ' + (e.message || e)); } }
  }

  /* ---------- início do app ---------- */
  NV.iniciar = async function () {
    try { const r = await DB.get('meta', 'nuvem'); NV.cfg = r && r.v && r.v.url && r.v.sala ? r.v : null; } catch (e) { NV.cfg = null; }
    try { const r = await DB.get('meta', 'nuvts'); NV.ts = (r && r.v) || {}; } catch (e) { NV.ts = {}; }
    try { const r = await DB.get('meta', 'nuvlst'); NV.lst = (r && r.v) || {}; } catch (e) { NV.lst = {}; }
    try { const r = await DB.get('meta', 'nuvlive'); if (r && r.v) { NV.rev = r.v.rev || 0; NV.cur = Object.assign({ op: null, t: 0, sujo: false }, r.v.cur || {}); NV.nb = r.v.nb && r.v.nb.h ? r.v.nb : { op: null, h: {} }; } } catch (e) { /* começa do zero */ }
    estado();
  };
  NV.pronto = () => {
    NV.rodando = true;
    NV.aoBaixar = () => { /* o conteúdo novo já aparece sozinho; só os cadastros pedem atenção */ };
    const m = location.hash.match(/nuvem=([A-Za-z0-9_-]+)/);
    if (m) { history.replaceState(null, '', location.pathname + location.search); aceitarLink(m[1]); }
    if (NV.cfg && !S().modoMapa && !(S().soGeo)) { ligarLaco(); }
    document.addEventListener('visibilitychange', () => { if (!document.hidden && NV.ativo) agendar(200); });
    g.addEventListener('online', () => { if (NV.ativo) agendar(500); });
    estado();
  };

  /* ---------- painel (botão do indicador, Alt+W) ---------- */
  NV.abrir = async function () {
    if (!NV.cfg) {
      await U.modal('<h2>☁ Nuvem online</h2><p class="sub" style="margin:4px 0 10px">Sem login e sem senha: todos os aparelhos com o mesmo <b>código de acesso</b> veem e mexem na mesma operação, ao vivo. Rode antes o arquivo <b>ferramentas/supabase.sql</b> no seu Supabase (veja o Manual → Nuvem online).</p>' +
        '<div class="co-form" style="flex-direction:column;align-items:stretch"><input id="nv-url" class="filtro" placeholder="URL do projeto (https://xxxx.supabase.co)" autocomplete="off"><input id="nv-anon" class="filtro" placeholder="Chave publicável (publishable / anon)" autocomplete="off">' +
        '<input id="nv-cod" class="filtro" placeholder="Código de acesso (deixe em branco para criar um novo)" autocomplete="off"></div>' +
        '<div id="nv-erro" class="dica erro" role="alert"></div><div class="botoes"><button class="btn pri" id="nv-go" type="button">Conectar</button><button class="btn" data-fechar type="button">Cancelar</button></div>', (f, fechar) => {
          f.querySelector('[data-fechar]').onclick = () => fechar(null);
          f.querySelector('#nv-go').onclick = async () => {
            const b = f.querySelector('#nv-go'), er = f.querySelector('#nv-erro'); b.disabled = true; er.textContent = '';
            try { const c = await configurar(f.querySelector('#nv-url').value, f.querySelector('#nv-anon').value, f.querySelector('#nv-cod').value); fechar(null); U.toast('☁ Conectado. Abra o painel de novo (Alt+W) para copiar o link de acesso dos outros aparelhos.'); void c; }
            catch (e) { er.textContent = e.message || String(e); b.disabled = false; }
          };
        });
      return;
    }
    const link = NV.linkDe(NV.cfg);
    let qr = ''; try { if (typeof qrcode !== 'undefined') { const q = qrcode(0, 'M'); q.addData(link); q.make(); qr = q.createSvgTag({ cellSize: 3, margin: 2, scalable: true }); } } catch (e) { qr = ''; }
    await U.modal('<h2>☁ Nuvem online</h2><p class="sub" style="margin:4px 0 8px">Estado: <b id="nv-st"></b></p>' +
      '<p class="sub" style="margin:0 0 6px"><b>Outro aparelho</b>: abra o app e use este link (ou leia o QR). Quem tiver o link entra; guarde como senha.</p>' +
      '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><div class="nuv-qr" style="width:132px;height:132px">' + qr + '</div><div class="botoes" style="flex-direction:column;align-items:stretch"><button class="btn pri" id="nv-copia" type="button">Copiar link de acesso</button><button class="btn" id="nv-sinc" type="button">Sincronizar agora</button></div></div>' +
      '<div class="botoes" style="flex-wrap:wrap;margin-top:10px"><button class="btn" id="nv-sai" type="button">Desconectar este aparelho</button><button class="btn" id="nv-zero" type="button">Apagar tudo da nuvem…</button><button class="btn" data-fechar type="button">Fechar</button></div>', (f, fechar) => {
        const st = () => { const p = Object.values(NV.ts).filter(e => e.t > e.p).length; f.querySelector('#nv-st').textContent = (NV.st === 'ok' ? 'sincronizado' + (NV.ult ? ' às ' + NV.ult.toLocaleTimeString('pt-BR') : '') : NV.st === 'rede' ? 'sem internet (guardando aqui)' : 'problema: ' + (NV.erro || '')) + (p ? ' · ' + p + ' item(ns) esperando' : ''); }; st();
        f.querySelector('[data-fechar]').onclick = () => fechar(null);
        f.querySelector('#nv-copia').onclick = async () => { try { await navigator.clipboard.writeText(link); U.toast('Link copiado. Mande só para quem pode mexer na operação.'); } catch (e) { U.toast('Não consegui copiar: ' + link); } };
        f.querySelector('#nv-sinc').onclick = async () => { const r = await NV.ciclo(); st(); U.toast('☁ Enviei ' + r.env + ' e recebi ' + r.bx + '.'); };
        f.querySelector('#nv-sai').onclick = async () => { await NV.ciclo(); desligarLaco(); NV.cfg = null; try { await ap0('meta', 'nuvem'); await ap0('meta', 'nuvts'); await ap0('meta', 'nuvlst'); NV.lst = {}; await ap0('meta', 'nuvlive'); } catch (e) { /* ok */ } NV.ts = {}; NV.rev = 0; NV.nb = { op: null, h: {} }; NV.cur = { op: null, t: 0, sujo: false }; fechar(null); estado(); U.toast('Este aparelho saiu da nuvem. Os dados daqui continuam aqui.'); };
        f.querySelector('#nv-zero').onclick = async () => {
          if (!g.confirm('Apagar TUDO que está na nuvem deste código? Os dados deste aparelho continuam aqui; ele sai da nuvem e você pode conectar de novo (com um código novo, se o antigo vazou).')) return;
          try { await rpc('nv_apagar_tudo', {}); desligarLaco(); NV.cfg = null; try { await ap0('meta', 'nuvem'); await ap0('meta', 'nuvts'); await ap0('meta', 'nuvlst'); NV.lst = {}; await ap0('meta', 'nuvlive'); } catch (e) { /* ok */ } NV.ts = {}; NV.rev = 0; NV.nb = { op: null, h: {} }; NV.cur = { op: null, t: 0, sujo: false }; NV.primeiraOk = false; fechar(null); estado(); U.toast('Nuvem apagada. Este aparelho saiu dela; para voltar, conecte de novo (com um código novo se o antigo vazou).'); } catch (e) { U.toast('Não consegui apagar: ' + (e.message || e)); }
        };
      });
  };
})(typeof window !== 'undefined' ? window : globalThis);
