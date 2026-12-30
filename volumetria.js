/* Health Log. · tela VOLUMETRIA (menu lateral, logo abaixo de "Folha de rotas"): lista, por cidade (A–Z), os ENDEREÇOS que recebem
   muito volume. Regra (Tiago): só entra o endereço cuja soma de volumes é 20 ou mais — seja uma nota avulsa de 20+ volumes, seja
   várias notas do MESMO endereço que somadas chegam a 20 (ex.: vários pedidos para a mesma rua e número). Só notas que VÃO na rota
   (agendadas e as tiradas no Romaneios ficam de fora). Prévia na tela e folha para imprimir. */
(function (g) {
  'use strict';
  const RT = (g.RT = g.RT || {}), N = RT.N, U = RT.U, esc = U.esc;
  const V = RT.volu = { MIN: 17 };
  const minimo = () => { const v = parseInt(U.pref.ler('voluMin', 17), 10); return v >= 1 ? v : 17; };
  const endTxt = c => [[c.end, c.num].filter(Boolean).join(', '), c.bairro, c.cep ? 'CEP ' + c.cep : ''].filter(Boolean).join(' · ');

  /* regra pura: [{cidade, uf, enderecos:[{clientes, endereco, vol, peso, valor, notas}], vol, peso, valor}], cidades de A a Z */
  V.calcular = function (idx, min) {
    min = min || V.MIN; const saida = [];
    if (!idx) return saida;
    const cidades = [...idx.cidades.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR') || a.uf.localeCompare(b.uf));
    for (const c of cidades) {
      const grupos = new Map();
      for (const cl of c.listaClientes || []) for (const n of cl.notas) {
        const k = N.norm(cl.end) + '|' + N.norm(cl.num) + '|' + (cl.cep || '');
        let gp = grupos.get(k); if (!gp) grupos.set(k, gp = { cl, nomes: new Map(), vol: 0, peso: 0, valor: 0, notas: 0 });
        gp.nomes.set(cl.nome, (gp.nomes.get(cl.nome) || 0) + n.vol); gp.vol += n.vol; gp.peso += n.peso; gp.valor += n.valor; gp.notas++;
      }
      const lista = [...grupos.values()].filter(gp => gp.vol >= min)
        .map(gp => ({ clientes: [...gp.nomes.keys()], endereco: endTxt(gp.cl), vol: gp.vol, peso: gp.peso, valor: gp.valor, notas: gp.notas }))
        .sort((a, b) => b.vol - a.vol || a.clientes[0].localeCompare(b.clientes[0], 'pt-BR'));
      if (lista.length) saida.push({ cidade: c.nome, uf: c.uf, enderecos: lista, vol: lista.reduce((t, x) => t + x.vol, 0), peso: lista.reduce((t, x) => t + x.peso, 0), valor: lista.reduce((t, x) => t + x.valor, 0) });
    }
    return saida;
  };
  V.render = function () {
    const box = document.getElementById('vol-box'); if (!box) return;
    const S = RT.S, min = minimo();
    if (!S || !S.op || !S.idx) { box.innerHTML = '<p class="sub">Nenhuma operação aberta.</p>'; return; }
    const lista = V.calcular(S.idx, min), nEnd = lista.reduce((t, c) => t + c.enderecos.length, 0);
    const tot = lista.reduce((t, c) => ({ vol: t.vol + c.vol, peso: t.peso + c.peso, valor: t.valor + c.valor }), { vol: 0, peso: 0, valor: 0 });
    const dias = ['DOMINGO', 'SEGUNDA', 'TERÇA', 'QUARTA', 'QUINTA', 'SEXTA', 'SÁBADO'], dt = new Date(S.op.data + 'T12:00:00');
    const linhas = lista.flatMap(c => c.enderecos.map(x => ({ c, x })));
    let h = '<div class="vo-ctl"><label>Mostrar endereços com pelo menos <input type="number" id="vol-min" min="1" step="1" value="' + min + '"> volumes</label>' +
      '<button type="button" class="btn pri" id="vol-imprimir"' + (lista.length ? '' : ' disabled') + '>Imprimir / salvar PDF</button></div>';
    /* folha no estilo da folha impressa do Tiago: título, "OPERAÇÃO DIA data", tabela cinza e branca, uma linha por endereço, cidades de A a Z */
    h += '<div class="vo-folha">' + U.cabRel('FOLHA DE VOLUMETRIA', 'OPERAÇÃO ' + (isNaN(dt) ? '' : dias[dt.getDay()] + ' ') + esc(U.dataBR(S.op.data)) + ' · endereços com ' + min + ' volumes ou mais (notas do mesmo endereço somam)');
    if (!lista.length) h += '<p class="vazio-lista">Nenhum endereço chega a ' + min + ' volumes nesta operação.</p>';
    else {
      h += '<table class="vo-tab"><thead><tr><th>Cliente</th><th>Endereço</th><th class="d">Peso</th><th>Cidade</th><th class="d">Volumes</th><th class="d">Valor NF</th></tr></thead><tbody>' +
        linhas.map(({ c, x }) => '<tr><td>' + x.clientes.map(esc).join('<br>') + (x.notas > 1 ? '<small class="vo-nf">' + x.notas + ' notas somadas</small>' : '') + '</td><td>' + esc(x.endereco) + '</td><td class="d">' + N.fmtPeso(x.peso) + ' kg</td><td>' + esc(c.cidade) + ' / ' + esc(c.uf) + '</td><td class="d"><b>' + N.fmtInt(x.vol) + '</b></td><td class="d">' + N.fmtMoeda(x.valor) + '</td></tr>').join('') +
        '</tbody><tfoot><tr><td colspan="2">TOTAL DESTA LISTA · ' + nEnd + ' endereço(s) em ' + lista.length + ' cidade(s)</td><td class="d">' + N.fmtPeso(tot.peso) + ' kg</td><td></td><td class="d">' + N.fmtInt(tot.vol) + '</td><td class="d">' + N.fmtMoeda(tot.valor) + '</td></tr></tfoot></table>';
    }
    h += '<div class="vo-rod">Health Log. · emitida em ' + new Date().toLocaleString('pt-BR') + '</div>';
    box.innerHTML = h + '</div>'; V._lista = lista;
  };
  V.ligar = function () {
    if (V._ligado) return; V._ligado = true;
    const box = document.getElementById('vol-box');
    box.addEventListener('change', e => { if (e.target.id !== 'vol-min') return; const v = parseInt(e.target.value, 10); U.pref.gravar('voluMin', v >= 1 ? v : 17); V.render(); });
    box.addEventListener('click', e => { if (e.target.closest('#vol-imprimir')) U.imprimir('vol'); });
  };
  /* ===== PARADAS (aba abaixo de Volumetria): resumo de cada cidade que está na rota, de A a Z =====
     Cidade · Volumes · Paradas (= clientes) · Peso · Valor. Só entra o que VAI na rota: cidade tirada no Romaneios, agendamento, divergência
     ou fora de rota não aparece; ao voltar para a rota a aba se atualiza sozinha (é redesenhada a cada mudança). */
  const P = RT.parad = {};
  P.calcular = function (idx) {
    if (!idx) return [];
    return [...idx.cidades.values()].filter(c => (c.listaClientes || []).length)
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR') || a.uf.localeCompare(b.uf))
      .map(c => { const t = N.somar(c.listaClientes.flatMap(cl => cl.notas)); return { cidade: c.nome, uf: c.uf, paradas: c.listaClientes.length, vol: t.vol, peso: t.peso, valor: t.valor, notas: t.notas }; });
  };
  P.render = function () {
    const box = document.getElementById('par-box'); if (!box) return;
    const S = RT.S; if (!S || !S.op || !S.idx) { box.innerHTML = '<p class="sub">Nenhuma operação aberta.</p>'; return; }
    const L = P.calcular(S.idx), tot = L.reduce((t, x) => ({ p: t.p + x.paradas, v: t.v + x.vol, k: t.k + x.peso, m: t.m + x.valor }), { p: 0, v: 0, k: 0, m: 0 });
    const dias = ['DOMINGO', 'SEGUNDA', 'TERÇA', 'QUARTA', 'QUINTA', 'SEXTA', 'SÁBADO'], dt = new Date(S.op.data + 'T12:00:00');
    let h = '<div class="vo-ctl"><button type="button" class="btn pri" id="par-imprimir"' + (L.length ? '' : ' disabled') + '>Imprimir / salvar PDF</button></div>';
    h += '<div class="vo-folha">' + U.cabRel('FOLHA DE PARADAS', 'OPERAÇÃO ' + (isNaN(dt) ? '' : dias[dt.getDay()] + ' ') + esc(U.dataBR(S.op.data)) + ' · resumo das cidades que estão na rota');
    if (!L.length) h += '<p class="vazio-lista">Nenhuma cidade na rota.</p>';
    else h += '<table class="vo-tab"><thead><tr><th>Cidade</th><th class="d">Volumes</th><th class="d">Paradas</th><th class="d">Peso</th><th class="d">Valor</th></tr></thead><tbody>' +
      L.map(x => '<tr><td>' + esc(x.cidade) + ' / ' + esc(x.uf) + '</td><td class="d"><b>' + N.fmtInt(x.vol) + '</b></td><td class="d">' + N.fmtInt(x.paradas) + '</td><td class="d">' + N.fmtPeso(x.peso) + ' kg</td><td class="d">' + N.fmtMoeda(x.valor) + '</td></tr>').join('') +
      '</tbody><tfoot><tr><td>TOTAL · ' + L.length + ' cidade(s)</td><td class="d">' + N.fmtInt(tot.v) + '</td><td class="d">' + N.fmtInt(tot.p) + '</td><td class="d">' + N.fmtPeso(tot.k) + ' kg</td><td class="d">' + N.fmtMoeda(tot.m) + '</td></tr></tfoot></table>';
    box.innerHTML = h + '<div class="vo-rod">Health Log. · emitida em ' + new Date().toLocaleString('pt-BR') + '</div></div>'; P._lista = L;
  };
  P.ligar = function () {
    if (P._ligado) return; P._ligado = true;
    document.getElementById('par-box').addEventListener('click', e => { if (e.target.closest('#par-imprimir')) U.imprimir('vol', true); });
  };
  /* ===== BASE (aba abaixo de Paradas): tudo que FICOU NA BASE hoje, detalhado =====
     Cidades de A a Z; dentro de cada cidade os clientes de A a Z e, em cada cliente, as notas. Colunas: NF · Chegou em (data de expedição
     da SoftLog; sem ela a da emissão) · Dias (D+N desde essa data) · Volumes · Peso · Valor. Só notas marcadas como Base (`N.naBase`). */
  const B = RT.baseRel = {};
  const dmy = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : '—';
  /* [{cidade, uf, notas:[{nf, cliente, chegou, dias, vol, peso, valor}] (clientes de A a Z, depois NF), vol, peso, valor}], cidades de A a Z */
  /* "Está na Base" = marcada como Base OU ainda sem carro (Tiago: se não está alocada em carro, teoricamente está na Base).
     Ficam de fora o que já saiu da rota de hoje (agendamento/divergência, romaneio tirado, cidade fora de rota). */
  B.ficou = function (op, n, idx) {
    if (N.naBase(op, n)) return !(op.status && op.status[n.id] && op.status[n.id].tipo === 'agendamento');
    if ((op.atrib && op.atrib[n.id] != null) || (op.status && op.status[n.id]) || (op.naoVai && op.naoVai[n.id])) return false;
    if (idx && idx.chaveCidadeDaNota && idx.cidades) { const c = idx.cidades.get(idx.chaveCidadeDaNota.get(n.id)); if (c && c.fora) return false; }
    return true;
  };
  /* COLOCADA EM ROTA DEPOIS (Tiago): nota que ficou na Base num dia e NÃO voltou no XML do dia de operação seguinte saiu para a rua
     (esqueceram de pôr no carro ou marcaram Base errado): não conta como Base. Sem dia seguinte importado, nada muda. */
  B.seguinte = function (data, ops) {   // ids de todas as notas do 1º dia de operação depois de `data`; null se ainda não há
    let prox = null;
    for (const o of ops || []) if (o && /^\d{4}-\d{2}-\d{2}$/.test(o.data || '') && o.data > data && o.notas && o.notas.length && (!prox || o.data < prox)) prox = o.data;
    if (!prox) return null;
    const ids = new Set(); for (const o of ops) if (o && o.data === prox) for (const n of o.notas || []) ids.add(n.id);
    return ids;
  };
  B.calcular = function (op, ops, idx) {
    if (!op) return [];
    const cid = new Map(), prim = ops ? B.primeira(op, ops) : null, seg = ops ? B.seguinte(op.data, ops) : null, depois = [];
    for (const n of op.notas) {
      if (!B.ficou(op, n, idx)) continue;
      if (seg && !seg.has(n.id)) { depois.push(n); continue; }
      const k = N.normCidade(n.cidade) + '|' + n.uf; let c = cid.get(k); if (!c) cid.set(k, c = { cidade: n.cidade, uf: n.uf, notas: [], vol: 0, peso: 0, valor: 0 });
      const r = op.reent && op.reent[n.id], chegou = (prim ? prim.get(n.id) : (r && r.prim)) || op.data || '', dias = chegou && chegou < op.data ? N.diasEntre(chegou, op.data) : 0;
      c.notas.push({ nf: n.nf, cliente: n.cliente, chegou, dias, vol: n.vol, peso: n.peso, valor: n.valor }); c.vol += n.vol; c.peso += n.peso; c.valor += n.valor;
    }
    const cmp = (a, b) => a.localeCompare(b, 'pt-BR');
    const L = [...cid.values()].sort((a, b) => cmp(a.cidade, b.cidade) || cmp(a.uf, b.uf)).map(c => { c.notas.sort((a, b) => cmp(a.cliente, b.cliente) || cmp(String(a.nf), String(b.nf))); return c; });
    L.depois = depois.sort((a, b) => cmp(a.cidade, b.cidade) || cmp(a.cliente, b.cliente) || cmp(String(a.nf), String(b.nf)));
    return L;
  };
  /* HISTÓRICO EM TEMPO REAL (Tiago): sem botão de comparar. O D+ de cada nota da Base sai SEMPRE do histórico das operações
     (data da OPERAÇÃO, nunca a data da NF): o que ficou do dia 21/12 aparece no dia 22/12 como D+1; o que ficou em 21 e 22 aparece
     no 23 como D+2 e D+1, e assim por diante. Operação criada depois (ex.: 19/12 entre 18 e 20) entra na sequência pela DATA dela. */
  B.ops = async () => { if (B._teste) return B._teste; let l = []; try { l = await RT.DB.todos('ops'); } catch (e) { /* sem guardadas */ } const S = RT.S; if (S && S.op) l = l.filter(o => o.id !== S.op.id).concat([S.op]); return l; };
  B.primeira = function (op, ops) {   // id -> data da 1ª operação ANTERIOR em que a nota apareceu
    const m = new Map();
    for (const o of ops || []) {
      if (!o || o.id === op.id || !/^\d{4}-\d{2}-\d{2}$/.test(o.data || '') || o.data >= op.data || !Array.isArray(o.notas)) continue;
      for (const n of o.notas) { if (N.foraDoHistorico(o, n.id)) continue; const p = m.get(n.id); if (!p || o.data < p) m.set(n.id, o.data); }
    }
    return m;
  };
  /* uma linha por dia de operação (até 10 anteriores): o que ficou na Base e quantas dessas notas continuam na Base de hoje */
  B.historico = function (op, ops) {
    const hoje = new Set(op.notas.filter(n => B.ficou(op, n, RT.S && RT.S.op === op ? RT.S.idx : null)).map(n => n.id)), L = [];
    /* vale a DATA e as notas daquele dia, não quantas operações existem nela: operações de mesma data viram um dia só (nota que saiu em carro em qualquer uma não ficou na Base) */
    const dias = new Map();
    for (const o of ops || []) {
      if (!o || o.id === op.id || !/^\d{4}-\d{2}-\d{2}$/.test(o.data || '') || o.data >= op.data || !Array.isArray(o.notas)) continue;
      const d = dias.get(o.data) || { ficou: new Map(), saiu: new Set() }; dias.set(o.data, d);
      for (const n of o.notas) { if (N.foraDoHistorico(o, n.id)) continue; if (B.ficou(o, n, null)) d.ficou.set(n.id, n); else d.saiu.add(n.id); }
    }
    const todas = (ops || []).filter(o => o && o.id !== op.id).concat([op]);
    for (const [data, d] of dias) {
      const sem = [...d.ficou.values()].filter(n => !d.saiu.has(n.id)); if (!sem.length) continue;
      const seg = B.seguinte(data, todas), ns = seg ? sem.filter(n => seg.has(n.id)) : sem;
      const t = N.somar(ns); L.push({ data, notas: ns.length, vol: t.vol, valor: t.valor, depois: sem.length - ns.length, aindaNaBase: ns.filter(n => hoje.has(n.id)).length });
    }
    return L.sort((a, b) => b.data.localeCompare(a.data)).slice(0, 10);
  };
  B.render = function () {
    const q = B._q = (B._q || 0) + 1; B._pintar(B._ops || null);
    B.ops().then(o => { B._ops = o; if (q === B._q) B._pintar(o); }).catch(() => { });
  };
  B._pintar = function (ops) {
    const box = document.getElementById('base-box'); if (!box) return;
    const S = RT.S; if (!S || !S.op) { box.innerHTML = '<p class="sub">Nenhuma operação aberta.</p>'; return; }
    const L = B.calcular(S.op, ops, S.idx), tot = L.reduce((t, c) => ({ n: t.n + c.notas.length, v: t.v + c.vol, k: t.k + c.peso, m: t.m + c.valor }), { n: 0, v: 0, k: 0, m: 0 });
    const dias = ['DOMINGO', 'SEGUNDA', 'TERÇA', 'QUARTA', 'QUINTA', 'SEXTA', 'SÁBADO'], dt = new Date(S.op.data + 'T12:00:00');
    let h = '<div class="vo-ctl"><button type="button" class="btn pri" id="base-imprimir"' + (L.length ? '' : ' disabled') + '>Imprimir / salvar PDF</button></div>';
    h += '<div class="vo-folha">' + U.cabRel('FOLHA DA BASE', 'OPERAÇÃO ' + (isNaN(dt) ? '' : dias[dt.getDay()] + ' ') + esc(U.dataBR(S.op.data)) + ' · notas na Base (marcadas ou ainda sem carro)');
    const dp = L.depois || [];
    if (!L.length) h += '<p class="vazio-lista">' + (dp.length ? 'Nenhuma nota na Base.' : 'Nenhuma nota na Base: todas já estão em carros.') + '</p>';
    else {
      h += '<table class="vo-tab ba-tab"><thead><tr><th class="d">Dias de atraso</th><th>Data que chegou</th><th>NF</th><th>Cliente</th><th class="d">Volumes</th><th class="d">Peso</th><th class="d">Valor</th></tr></thead>';
      for (const c of L) {
        h += '<tbody class="ba-cid"><tr class="ba-h"><td colspan="7"><svg class="ba-casa" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 11.5 12 4l8.5 7.5V20h-17z" fill="#E5160F"/><rect x="10" y="13.5" width="4" height="6.5" rx=".6" fill="#fff"/></svg>' + esc(c.cidade) + ' / ' + esc(c.uf) + '</td></tr>';
        for (const n of c.notas) h += '<tr class="ba-n"><td class="d">' + (n.dias ? '<span class="ba-d' + (n.dias >= 2 ? ' vm' : '') + '">' + n.dias + (n.dias === 1 ? ' dia' : ' dias') + '</span>' : '—') + '</td><td>' + dmy(n.chegou) + '</td><td>' + esc(n.nf) + '</td><td><b>' + esc(n.cliente) + '</b></td><td class="d">' + N.fmtInt(n.vol) + '</td><td class="d">' + N.fmtPeso(n.peso) + ' kg</td><td class="d">' + N.fmtMoeda(n.valor) + '</td></tr>';
        h += '<tr class="ba-t"><td colspan="4">TOTAL ' + esc(c.cidade) + ' · ' + c.notas.length + ' nota' + (c.notas.length === 1 ? '' : 's') + '</td><td class="d">' + N.fmtInt(c.vol) + '</td><td class="d">' + N.fmtPeso(c.peso) + ' kg</td><td class="d">' + N.fmtMoeda(c.valor) + '</td></tr></tbody>';
      }
      h += '<tfoot><tr><td colspan="4">TOTAL DA BASE · ' + tot.n + ' nota(s) em ' + L.length + ' cidade(s)</td><td class="d">' + N.fmtInt(tot.v) + '</td><td class="d">' + N.fmtPeso(tot.k) + ' kg</td><td class="d">' + N.fmtMoeda(tot.m) + '</td></tr></tfoot></table>';
    }
    if (dp.length) h += '<h3 class="ba-hist-t">Colocadas em rota depois (não voltaram no dia seguinte, não contam como Base)</h3><table class="vo-tab ba-dep"><thead><tr><th>Cidade</th><th>NF</th><th>Cliente</th><th class="d">Volumes</th><th class="d">Valor</th></tr></thead><tbody>' +
      dp.map(n => '<tr><td>' + esc(n.cidade) + ' / ' + esc(n.uf) + '</td><td>' + esc(n.nf) + '</td><td>' + esc(n.cliente) + '</td><td class="d">' + N.fmtInt(n.vol) + '</td><td class="d">' + N.fmtMoeda(n.valor) + '</td></tr>').join('') + '</tbody></table>';
    const H = ops ? B.historico(S.op, ops) : [];
    if (H.length) {
      h += '<h3 class="ba-hist-t">Histórico da Base (o que ficou em cada dia anterior)</h3><table class="vo-tab ba-hist"><thead><tr><th>Dia da operação</th><th class="d">Notas na Base</th><th class="d">Volumes</th><th class="d">Valor</th><th class="d">Em rota depois</th><th class="d">Ainda na Base hoje</th></tr></thead><tbody>' +
        H.map(x => '<tr><td>' + dmy(x.data) + '</td><td class="d">' + x.notas + '</td><td class="d">' + N.fmtInt(x.vol) + '</td><td class="d">' + N.fmtMoeda(x.valor) + '</td><td class="d">' + x.depois + '</td><td class="d">' + x.aindaNaBase + '</td></tr>').join('') + '</tbody></table>';
    }
    box.innerHTML = h + '<div class="vo-rod">Health Log. · emitida em ' + new Date().toLocaleString('pt-BR') + '</div></div>'; B._lista = L;
  };
  B.ligar = function () {
    if (B._ligado) return; B._ligado = true;
    document.getElementById('base-box').addEventListener('click', e => { if (e.target.closest('#base-imprimir')) U.imprimir('vol', true); });
  };
})(typeof window !== 'undefined' ? window : globalThis);
