/* Health Log. · tela VOLUMETRIA (menu lateral, logo abaixo de "Folha de rotas"): lista, por cidade (A–Z), os ENDEREÇOS que recebem
   muito volume. Regra (Tiago): só entra o endereço cuja soma de volumes é 20 ou mais — seja uma nota avulsa de 20+ volumes, seja
   várias notas do MESMO endereço que somadas chegam a 20 (ex.: vários pedidos para a mesma rua e número). Só notas que VÃO na rota
   (agendadas e as tiradas no Romaneios ficam de fora). Prévia na tela e folha para imprimir. */
(function (g) {
  'use strict';
  const RT = (g.RT = g.RT || {}), N = RT.N, U = RT.U, esc = U.esc;
  const V = RT.volu = { MIN: 20 };
  const minimo = () => { const v = parseInt(U.pref.ler('voluMin', 20), 10); return v >= 1 ? v : 20; };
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
    const op = RT.parad.calcular(S.idx).reduce((q, x) => ({ cid: q.cid + 1, par: q.par + x.paradas, vol: q.vol + x.vol, peso: q.peso + x.peso, valor: q.valor + x.valor }), { cid: 0, par: 0, vol: 0, peso: 0, valor: 0 });   // a operação toda (o que vai na rota), não só a lista
    let h = '<div class="vo-ctl"><label>Mostrar endereços com pelo menos <input type="number" id="vol-min" min="1" step="1" value="' + min + '"> volumes</label>' +
      '<button type="button" class="btn pri" id="vol-imprimir"' + (lista.length ? '' : ' disabled') + '>Imprimir / salvar PDF</button></div>';
    /* folha no estilo da folha impressa do Tiago: título, "OPERAÇÃO DIA data", tabela cinza e branca, uma linha por endereço, cidades de A a Z */
    h += '<div class="vo-folha"><h2 class="vo-tit">FOLHA DE VOLUMETRIA</h2><div class="vo-sub">OPERAÇÃO ' + (isNaN(dt) ? '' : dias[dt.getDay()] + ' ') + esc(S.op.data) + ' · endereços com ' + min + ' volumes ou mais (notas do mesmo endereço somam)</div>';
    if (!lista.length) h += '<p class="vazio-lista">Nenhum endereço chega a ' + min + ' volumes nesta operação.</p>';
    else {
      h += '<table class="vo-tab"><thead><tr><th>Cliente</th><th>Endereço</th><th class="d">Peso</th><th>Cidade</th><th class="d">Volumes</th><th class="d">Valor NF</th></tr></thead><tbody>' +
        linhas.map(({ c, x }) => '<tr><td>' + x.clientes.map(esc).join('<br>') + (x.notas > 1 ? '<small class="vo-nf">' + x.notas + ' notas somadas</small>' : '') + '</td><td>' + esc(x.endereco) + '</td><td class="d">' + N.fmtPeso(x.peso) + ' kg</td><td>' + esc(c.cidade) + ' / ' + esc(c.uf) + '</td><td class="d"><b>' + N.fmtInt(x.vol) + '</b></td><td class="d">' + N.fmtMoeda(x.valor) + '</td></tr>').join('') +
        '</tbody><tfoot><tr><td colspan="2">TOTAL DESTA LISTA · ' + nEnd + ' endereço(s) em ' + lista.length + ' cidade(s)</td><td class="d">' + N.fmtPeso(tot.peso) + ' kg</td><td></td><td class="d">' + N.fmtInt(tot.vol) + '</td><td class="d">' + N.fmtMoeda(tot.valor) + '</td></tr>' +
        '<tr class="vo-op"><td colspan="2">TOTAL DA OPERAÇÃO · ' + op.cid + ' cidade(s) · ' + N.fmtInt(op.par) + ' parada(s) (tudo que está na rota)</td><td class="d">' + N.fmtPeso(op.peso) + ' kg</td><td></td><td class="d">' + N.fmtInt(op.vol) + '</td><td class="d">' + N.fmtMoeda(op.valor) + '</td></tr></tfoot></table>';
    }
    h += '<div class="vo-rod">Health Log. · emitida em ' + new Date().toLocaleString('pt-BR') + '</div>';
    box.innerHTML = h + '</div>'; V._lista = lista;
  };
  V.ligar = function () {
    if (V._ligado) return; V._ligado = true;
    const box = document.getElementById('vol-box');
    box.addEventListener('change', e => { if (e.target.id !== 'vol-min') return; const v = parseInt(e.target.value, 10); U.pref.gravar('voluMin', v >= 1 ? v : 20); V.render(); });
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
    h += '<div class="vo-folha"><h2 class="vo-tit">FOLHA DE PARADAS</h2><div class="vo-sub">OPERAÇÃO ' + (isNaN(dt) ? '' : dias[dt.getDay()] + ' ') + esc(S.op.data) + ' · resumo das cidades que estão na rota</div>';
    if (!L.length) h += '<p class="vazio-lista">Nenhuma cidade na rota.</p>';
    else h += '<table class="vo-tab"><thead><tr><th>Cidade</th><th class="d">Volumes</th><th class="d">Paradas</th><th class="d">Peso</th><th class="d">Valor</th></tr></thead><tbody>' +
      L.map(x => '<tr><td>' + esc(x.cidade) + ' / ' + esc(x.uf) + '</td><td class="d"><b>' + N.fmtInt(x.vol) + '</b></td><td class="d">' + N.fmtInt(x.paradas) + '</td><td class="d">' + N.fmtPeso(x.peso) + ' kg</td><td class="d">' + N.fmtMoeda(x.valor) + '</td></tr>').join('') +
      '</tbody><tfoot><tr class="vo-op"><td>TOTAL DA OPERAÇÃO · ' + L.length + ' cidade(s) (tudo que está na rota)</td><td class="d">' + N.fmtInt(tot.v) + '</td><td class="d">' + N.fmtInt(tot.p) + '</td><td class="d">' + N.fmtPeso(tot.k) + ' kg</td><td class="d">' + N.fmtMoeda(tot.m) + '</td></tr></tfoot></table>';
    box.innerHTML = h + '<div class="vo-rod">Health Log. · emitida em ' + new Date().toLocaleString('pt-BR') + '</div></div>'; P._lista = L;
  };
  P.ligar = function () {
    if (P._ligado) return; P._ligado = true;
    document.getElementById('par-box').addEventListener('click', e => { if (e.target.closest('#par-imprimir')) U.imprimir('vol'); });
  };
})(typeof window !== 'undefined' ? window : globalThis);
