/* Health Log. · tela REENTREGAS (antes "Avisos"; menu lateral, Painel de Gestão).
   Mostra, por DIA de operação, o que o histórico apontou:
     · PEDIDOS DUPLICADOS — notas que foram bipadas duplicadas (bipe repetido);
     · REENTREGAS D+1, D+2 … D+999 — notas que já tinham entrado em operações anteriores. D+N = dias desde a PRIMEIRA vez que a NF entrou numa operação.
       Dentro de cada D+N: cidade → notas (NF, cliente, cidade, peso, valor, volumes, data em que a NF chegou).
   Lê as operações guardadas (IndexedDB `ops`) mais a operação aberta. Padrão: o dia da operação aberta; "Tudo" mostra todos os dias. */
(function (g) {
  'use strict';
  const RT = (g.RT = g.RT || {}), N = RT.N, U = RT.U, esc = U.esc;
  const V = RT.avisos = { f: { de: '', ate: '', q: '', ini: false } };
  const br = iso => iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '';
  const cmp = (a, b) => String(a).localeCompare(String(b), 'pt-BR');

  V.coletar = async function () {
    let ops = []; try { ops = await RT.DB.todos('ops'); } catch (e) { /* sem operações */ }
    const atual = RT.S && RT.S.op; if (atual) ops = ops.filter(o => o.id !== atual.id).concat([atual]);
    const itens = [];
    for (const o of ops) {
      if (!o) continue;
      const porId = new Map((o.notas || []).map(n => [n.id, n]));
      for (const id in (o.reent || {})) {
        const n = porId.get(id), x = o.reent[id]; if (!n || x.t === 'nao') continue;
        if (x.t === 'dup') { itens.push({ tipo: 'dup', op: o.nome, data: o.data || '', n, vezes: 0, de: x.de }); continue; }
        const prim = x.prim || x.de, d = prim && o.data ? N.diasEntre(prim, o.data) : Math.max(1, x.dias || 1);
        itens.push({ tipo: 'reent', op: o.nome, data: o.data || '', n, d: Math.max(1, d), prim, saiu: !!x.saiu });
      }
      for (const id in (o.bipDup || {})) { const n = porId.get(id); if (n) itens.push({ tipo: 'dup', op: o.nome, data: o.data || '', n, vezes: o.bipDup[id] }); }
    }
    return itens;
  };
  V.filtrar = itens => {
    const f = V.f, q = N.norm(f.q || '');
    return itens.filter(x => (!f.de || x.data >= f.de) && (!f.ate || x.data <= f.ate) && (!q || N.norm([x.n.nf, x.n.cliente, x.n.cidade, x.n.uf, x.op].join(' ')).includes(q)));
  };
  const linhaTxt = x => br(x.data) + ' · ' + (x.tipo === 'dup' ? 'Pedido duplicado' : 'Reentrega D+' + x.d) + ' · NF ' + x.n.nf + ' · ' + x.n.cliente + ' · ' + x.n.cidade + '/' + x.n.uf + ' · ' + (x.n.peso ? N.fmtPeso(x.n.peso) + ' kg · ' : '') + x.n.vol + ' vol · ' + N.fmtMoeda(x.n.valor) + (x.prim ? ' · chegou em ' + br(x.prim) : '');
  V.texto = lista => lista.slice().sort((a, b) => b.data.localeCompare(a.data) || (a.d || 0) - (b.d || 0)).map(linhaTxt).join('\n');
  const tabela = l => '<table class="av-tab"><thead><tr><th>NF</th><th>Cliente</th><th class="dir">Peso kg</th><th class="dir">Valor</th><th class="dir">Vol</th><th>Chegou em</th></tr></thead><tbody>' +
    l.sort((a, b) => cmp(a.n.cliente, b.n.cliente)).map(x => '<tr class="av-' + x.tipo + '"><td>' + esc(x.n.nf) + '</td><td>' + esc(x.n.cliente) + (x.saiu ? ' <span class="re-tag ne" title="Já tinha saído em rota e voltou">voltou de rota</span>' : '') + '</td><td class="dir">' + N.fmtPeso(x.n.peso || 0) + '</td><td class="dir">' + N.fmtMoeda(x.n.valor) + '</td><td class="dir">' + (x.n.vol || 0) + '</td><td>' + (x.prim ? br(x.prim) : '') + '</td></tr>').join('') + '</tbody></table>';
  const porCidade = l => { const m = new Map(); for (const x of l) { const k = x.n.cidade + '/' + x.n.uf; (m.get(k) || m.set(k, []).get(k)).push(x); } return [...m.entries()].sort((a, b) => cmp(a[0], b[0])); };
  V.render = async function () {
    const box = document.getElementById('av-box'); if (!box) return;
    const f = V.f, atual = RT.S && RT.S.op;
    if (!f.ini) { f.ini = true; if (atual && atual.data) f.de = f.ate = atual.data; }
    const todos = await V.coletar(), lista = V.filtrar(todos);
    const nRe = lista.filter(x => x.tipo === 'reent').length, nDup = lista.filter(x => x.tipo === 'dup').length;
    let h = '<div class="av-ctl"><label>De<input type="date" id="av-de" value="' + esc(f.de) + '"></label><label>Até<input type="date" id="av-ate" value="' + esc(f.ate) + '"></label>' +
      '<label class="av-q">Procurar<input id="av-q" type="search" placeholder="NF, cliente, cidade…" value="' + esc(f.q) + '"></label>' +
      '<button type="button" class="btn" id="av-hoje">Dia da operação</button><button type="button" class="btn" id="av-30">Últimos 30 dias</button><button type="button" class="btn" id="av-tudo">Tudo</button><button type="button" class="btn" id="av-copiar"' + (lista.length ? '' : ' disabled') + '>Copiar lista</button></div>';
    h += '<div class="av-res"><span class="av-n lj">🚚 <b>' + nRe + '</b> reentrega(s)</span><span class="av-n vm">⛔ <b>' + nDup + '</b> pedido(s) duplicado(s)</span></div>';
    if (!lista.length) h += '<p class="vazio-lista">' + (todos.length ? 'Nada nesse período. Mude as datas ou toque em “Tudo”.' : 'Ainda não há reentregas. Quando uma NF voltar em outro dia, ela aparece aqui e o histórico vai se montando.') + '</p>';
    const dias = new Map(); for (const x of lista) (dias.get(x.data) || dias.set(x.data, []).get(x.data)).push(x);
    for (const d of [...dias.keys()].sort().reverse()) {
      const l = dias.get(d); h += '<section class="av-dia"><h2 class="av-dh">' + (d ? br(d) : 'Sem data') + ' <small>' + esc(l[0].op) + '</small></h2>';
      const dup = l.filter(x => x.tipo === 'dup');
      h += '<div class="av-sec av-sec-dup"><h3>PEDIDOS DUPLICADOS <small>Notas que foram bipadas duplicadas</small></h3>' + (dup.length ? tabela(dup.map(x => Object.assign({}, x))).replace('<th>Chegou em</th>', '<th>Chegou em</th>') : '<p class="av-vazio">Nenhum.</p>') + '</div>';
      const re = l.filter(x => x.tipo === 'reent'), niveis = [...new Set(re.map(x => x.d))].sort((a, b) => a - b);
      if (!niveis.length) h += '<div class="av-sec"><h3>REENTREGAS <small>Nenhuma nesta operação.</small></h3></div>';
      for (const dn of niveis) {
        const gr = re.filter(x => x.d === dn);
        h += '<div class="av-sec av-sec-re' + (dn >= 2 ? ' forte' : '') + '"><h3>REENTREGAS D+' + dn + ' <small>' + (dn === 1 ? 'de ontem' : 'de ' + dn + ' dias atrás') + ' · ' + gr.length + ' nota(s)</small></h3>' +
          porCidade(gr).map(([cid, ls]) => '<div class="av-cid"><h4>' + esc(cid) + ' <small>' + ls.length + ' nota(s)</small></h4>' + tabela(ls) + '</div>').join('') + '</div>';
      }
      h += '</section>';
    }
    box.innerHTML = h; V._lista = lista;
  };
  V.ligar = function () {
    if (V._ligado) return; V._ligado = true;
    const box = document.getElementById('av-box');
    box.addEventListener('change', e => { const i = e.target.id; if (i === 'av-de') V.f.de = e.target.value; else if (i === 'av-ate') V.f.ate = e.target.value; else return; V.render(); });
    box.addEventListener('input', e => { if (e.target.id === 'av-q') { V.f.q = e.target.value; clearTimeout(V._t); V._t = setTimeout(async () => { const p = e.target.selectionStart; await V.render(); const q = document.getElementById('av-q'); if (q) { q.focus(); try { q.setSelectionRange(p, p); } catch (er) { /* ok */ } } }, 250); } });
    box.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const op = RT.S && RT.S.op;
      if (b.id === 'av-hoje') { V.f.de = V.f.ate = op && op.data ? op.data : ''; V.render(); }
      else if (b.id === 'av-30') { const d = new Date(); V.f.ate = d.toISOString().slice(0, 10); d.setDate(d.getDate() - 30); V.f.de = d.toISOString().slice(0, 10); V.render(); }
      else if (b.id === 'av-tudo') { V.f.de = V.f.ate = ''; V.render(); }
      else if (b.id === 'av-copiar') { const t = V.texto(V._lista || []); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => U.toast('Lista copiada.'), () => U.toast('Não consegui copiar.')); }
    });
  };
})(typeof window !== 'undefined' ? window : globalThis);
