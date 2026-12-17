/* Health Log. · tela AVISOS (⚠ no menu lateral, em Painel de Gestão): histórico de TODAS as notas que o app avisou nas operações guardadas
   (reentrega e pedido duplicado — ver reent.js). Filtra por período (a data é a da OPERAÇÃO), tipo e texto; agrupa por dia.
   Lê as operações guardadas (IndexedDB `ops`) mais a operação aberta; apagar uma operação guardada apaga também os avisos dela. */
(function (g) {
  'use strict';
  const RT = (g.RT = g.RT || {}), N = RT.N, U = RT.U, esc = U.esc;
  const V = RT.avisos = { f: { de: '', ate: '', tipo: 'todos', q: '' } };
  const TIPOS = { reent: 'Reentrega', dup: 'Pedido duplicado', nao: 'Não era reentrega' };
  const br = iso => iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '';
  const tipoDe = x => x.t === 'dup' ? 'dup' : x.t === 'nao' ? 'nao' : 'reent';

  V.coletar = async function () {
    let ops = []; try { ops = await RT.DB.todos('ops'); } catch (e) { /* sem operações */ }
    const atual = RT.S && RT.S.op; if (atual) ops = ops.filter(o => o.id !== atual.id).concat([atual]);
    const itens = [];
    for (const o of ops) {
      if (!o || !o.reent) continue;
      const porId = new Map((o.notas || []).map(n => [n.id, n]));
      for (const id in o.reent) { const n = porId.get(id), x = o.reent[id]; if (!n) continue; itens.push({ op: o.nome, data: o.data || '', tipo: tipoDe(x), de: x.de, dias: x.dias, nf: n.nf, cliente: n.cliente, cidade: n.cidade, uf: n.uf, valor: n.valor, vol: n.vol }); }
    }
    return itens.sort((a, b) => b.data.localeCompare(a.data) || a.cidade.localeCompare(b.cidade, 'pt-BR') || a.cliente.localeCompare(b.cliente, 'pt-BR'));
  };
  V.filtrar = itens => {
    const f = V.f, q = N.norm(f.q || '');
    return itens.filter(x => (!f.de || x.data >= f.de) && (!f.ate || x.data <= f.ate) && (f.tipo === 'todos' ? x.tipo !== 'nao' : x.tipo === f.tipo) && (!q || N.norm([x.nf, x.cliente, x.cidade, x.uf, x.op].join(' ')).includes(q)));
  };
  V.texto = lista => lista.map(x => br(x.data) + ' · ' + TIPOS[x.tipo] + ' · NF ' + x.nf + ' · ' + x.cliente + ' · ' + x.cidade + '/' + x.uf + ' · ' + N.fmtMoeda(x.valor) + ' · veio em ' + br(x.de)).join('\n');
  V.render = async function () {
    const box = document.getElementById('av-box'); if (!box) return;
    const todos = await V.coletar(), lista = V.filtrar(todos), f = V.f;
    const conta = t => lista.filter(x => x.tipo === t).length;
    let h = '<div class="av-ctl"><label>De<input type="date" id="av-de" value="' + esc(f.de) + '"></label><label>Até<input type="date" id="av-ate" value="' + esc(f.ate) + '"></label>' +
      '<label>Tipo<select id="av-tipo">' + [['todos', 'Reentrega e duplicado'], ['reent', 'Só reentrega'], ['dup', 'Só pedido duplicado'], ['nao', 'Marcadas “não era reentrega”']].map(([v, t]) => '<option value="' + v + '"' + (f.tipo === v ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
      '<label class="av-q">Procurar<input id="av-q" type="search" placeholder="NF, cliente, cidade…" value="' + esc(f.q) + '"></label>' +
      '<button type="button" class="btn" id="av-hoje">Últimos 30 dias</button><button type="button" class="btn" id="av-tudo">Tudo</button><button type="button" class="btn" id="av-copiar"' + (lista.length ? '' : ' disabled') + '>Copiar lista</button></div>';
    h += '<div class="av-res"><span class="av-n lj">🚚 <b>' + conta('reent') + '</b> reentrega(s)</span><span class="av-n vm">⛔ <b>' + conta('dup') + '</b> pedido(s) duplicado(s)</span>' + (conta('nao') ? '<span class="av-n">' + conta('nao') + ' “não era reentrega”</span>' : '') + '</div>';
    if (!lista.length) h += '<p class="vazio-lista">' + (todos.length ? 'Nada nesse filtro. Mude o período ou o tipo.' : 'Ainda não há avisos guardados. Quando uma nota voltar em outro dia, ela aparece aqui e o histórico vai se montando.') + '</p>';
    else {
      const dias = new Map(); for (const x of lista) (dias.get(x.data) || dias.set(x.data, []).get(x.data)).push(x);
      for (const [d, l] of dias) h += '<section class="av-dia"><h3>' + (d ? br(d) : 'Sem data') + ' <small>' + esc(l[0].op) + ' · ' + l.length + ' nota(s)</small></h3><table class="av-tab"><thead><tr><th>Tipo</th><th>NF</th><th>Cliente</th><th>Cidade</th><th class="dir">Valor</th><th>Veio antes em</th></tr></thead><tbody>' +
        l.map(x => '<tr class="av-' + x.tipo + '"><td><span class="re-tag' + (x.tipo === 'dup' ? ' vm' : '') + (x.tipo === 'nao' ? ' ne' : '') + '">' + (x.tipo === 'dup' ? '⛔ Duplicado' : x.tipo === 'nao' ? 'Não era reentrega' : '🚚 Reentrega') + '</span></td><td>' + esc(x.nf) + '</td><td>' + esc(x.cliente) + '</td><td>' + esc(x.cidade) + '/' + esc(x.uf) + '</td><td class="dir">' + N.fmtMoeda(x.valor) + '</td><td>' + br(x.de) + ' <small>(' + x.dias + ' dia' + (x.dias === 1 ? '' : 's') + ')</small></td></tr>').join('') + '</tbody></table></section>';
    }
    box.innerHTML = h; V._lista = lista;
  };
  V.ligar = function () {
    if (V._ligado) return; V._ligado = true;
    const box = document.getElementById('av-box');
    box.addEventListener('change', e => { const i = e.target.id; if (i === 'av-de') V.f.de = e.target.value; else if (i === 'av-ate') V.f.ate = e.target.value; else if (i === 'av-tipo') V.f.tipo = e.target.value; else return; V.render(); });
    box.addEventListener('input', e => { if (e.target.id === 'av-q') { V.f.q = e.target.value; clearTimeout(V._t); V._t = setTimeout(async () => { const p = e.target.selectionStart; await V.render(); const q = document.getElementById('av-q'); if (q) { q.focus(); try { q.setSelectionRange(p, p); } catch (er) { } } }, 250); } });
    box.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.id === 'av-hoje') { const d = new Date(); V.f.ate = d.toISOString().slice(0, 10); d.setDate(d.getDate() - 30); V.f.de = d.toISOString().slice(0, 10); V.render(); }
      else if (b.id === 'av-tudo') { V.f.de = V.f.ate = ''; V.render(); }
      else if (b.id === 'av-copiar') { const t = V.texto(V._lista || []); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => U.toast('Lista copiada.'), () => U.toast('Não consegui copiar.')); }
    });
  };
})(typeof window !== 'undefined' ? window : globalThis);
