/* Health Log. · janela flutuante "Agendados": SÓ as notas de agendamento do dia (as que a lista de Agendamentos tirou da rota, mais as
   do romaneio MESA que casam com a lista e ficam na rota). Marcar = fica agendada (sai da rota); desmarcar = volta para a rota;
   "→ Carro" devolve a nota para a rota E já põe no carro escolhido. Atalho: Ctrl + " (aspas) ou Alt+A. */
(function (g) {
  'use strict';
  const RT = (g.RT = g.RT || {}), N = RT.N, U = RT.U, esc = U.esc;
  const J = RT.agj = { carro: null, aberto: new Set(), grupos: [], tocadas: new Set() };
  const A = () => RT.A, S = () => RT.S;
  const dataBR = d => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d.slice(8) + '/' + d.slice(5, 7) : '');
  /* notas do dia ligadas a agendamento: {n, ag: está agendada (fora da rota), mesa: casou com a lista mas é MESA / foi devolvida} */
  J.lista = function () {
    const s = S(), o = s.op; if (!o) return [];
    const itens = (RT.agenda && RT.agenda.itens) || [], st = o.status || {}, r = [];
    for (const n of o.notas) {
      const t = st[n.id] && st[n.id].tipo;
      if (t === 'agendamento') r.push({ n, ag: true, s: st[n.id] });
      else if (!t && (itens.length || J.tocadas.has(n.id))) { const it = itens.find(x => N.casaAgenda(n, x)); if (it) r.push({ n, ag: false, it }); else if (J.tocadas.has(n.id)) r.push({ n, ag: false, it: {} }); }   // devolvida agora há pouco: fica na lista (marcada) para dar para tirar de novo
    }
    return r.sort((a, b) => N.norm(a.n.cliente).localeCompare(N.norm(b.n.cliente)) || String(a.n.nf).localeCompare(String(b.n.nf), 'pt-BR', { numeric: true }));
  };
  J.render = function () {
    const jan = document.getElementById('jan-ag'); if (!jan || S().modoMapa) return;
    const corpo = jan.querySelector('#ag-corpo'), qt = jan.querySelector('#ag-qt'); if (!corpo) return;
    const o = S().op, L = J.lista(), qtd = L.filter(x => x.ag).length; qt.textContent = String(qtd);
    const bt = document.getElementById('bt-ver-ag'); if (bt) bt.classList.toggle('tem-itens', qtd > 0);
    if (!o) { corpo.innerHTML = '<div class="vazio-lista">Sem operação aberta.</div>'; return; }
    if (!L.length) { corpo.innerHTML = '<div class="vazio-lista">Nenhuma nota de agendamento hoje.</div>'; return; }
    const m$ = N.fmtMoeda, carros = o.carros;
    if (J.carro == null || !carros.some(c => c.id === J.carro)) J.carro = S().carroAtivo != null && carros.some(c => c.id === S().carroAtivo) ? S().carroAtivo : (carros[0] ? carros[0].id : null);
    const rol = corpo.scrollTop, mp = new Map();
    for (const x of L) { const k = N.chaveCliente(x.n); let G = mp.get(k); if (!G) { G = { chave: k, cliente: x.n.cliente, cidade: x.n.cidade, uf: x.n.uf, itens: [] }; mp.set(k, G); } G.itens.push(x); }
    const grupos = J.grupos = [...mp.values()];
    corpo.innerHTML = '<div class="ag-j-topo"><label>Levar para <select id="ag-j-car" aria-label="Carro de destino">' + (carros.length ? carros.map(c => '<option value="' + c.id + '"' + (c.id === J.carro ? ' selected' : '') + '>' + esc(N.rotuloCarro(c)) + '</option>').join('') : '<option value="">(crie um carro)</option>') + '</select></label>' +
      '<button type="button" class="lib" data-ag-todas="0">todas na rota</button><button type="button" class="lib" data-ag-todas="1">tirar todas da rota</button></div>' +
      '<ul class="ag-j-lista">' + grupos.map((G, gi) => {
        const nota = ({ n, ag, s, it }, sub) => {
          const d = ag ? s : it, q = [dataBR(d.data), d.hora].filter(Boolean).join(' ');
          return '<li class="' + (ag ? '' : 'na-rota') + (sub ? ' ag-sub' : '') + '"><label class="ag-j-ck"><input type="checkbox" data-ag-nf="' + esc(n.id) + '"' + (ag ? '' : ' checked') + ' title="Marcada = fica na rota · desmarcada = tirada da rota (agendada)" aria-label="Na rota: NF ' + esc(n.nf) + '"></label>' +
            '<div class="ag-j-t">' + (sub ? '<b>NF ' + esc(n.nf) + '</b><small>' : '<b>' + esc(n.cliente) + '</b><small>NF ' + esc(n.nf) + ' · ' + esc(n.cidade) + '/' + esc(n.uf) + ' · ') + m$(n.valor) + (q ? ' · 📅 ' + esc(q) : '') + (ag ? '' : ' · <i>' + (N.ehMesa(n) ? 'MESA: fica na rota' : 'está na rota') + '</i>') + (d.obs ? '<br>' + esc(d.obs) : '') + '</small></div>' +
            '<button type="button" class="btn mini" data-ag-car="' + esc(n.id) + '"' + (carros.length ? '' : ' disabled') + ' title="Volta para a rota e vai para o carro escolhido">→ Carro</button></li>';
        };
        if (G.itens.length === 1) return nota(G.itens[0], false);
        const nAg = G.itens.filter(x => x.ag).length, aberto = J.aberto.has(G.chave), tot = G.itens.reduce((a, x) => a + x.n.valor, 0);
        return '<li class="ag-grupo' + (nAg ? '' : ' na-rota') + '"><label class="ag-j-ck"><input type="checkbox" data-ag-grupo="' + gi + '"' + (nAg === 0 ? ' checked' : '') + (nAg && nAg < G.itens.length ? ' data-ind="1"' : '') + ' aria-label="Todas as notas de ' + esc(G.cliente) + '"></label>' +
          '<button type="button" class="ag-abrir" data-ag-abrir="' + gi + '" aria-expanded="' + aberto + '" title="Mostrar as notas deste cliente e escolher uma a uma"><span class="ag-seta">' + (aberto ? '▾' : '▸') + '</span><span class="ag-j-t"><b>' + esc(G.cliente) + '</b><small>' + G.itens.length + ' notas (' + nAg + ' agendada' + (nAg === 1 ? '' : 's') + ') · ' + esc(G.cidade) + '/' + esc(G.uf) + ' · ' + m$(tot) + '</small></span></button>' +
          '<button type="button" class="btn mini" data-ag-carg="' + gi + '"' + (carros.length ? '' : ' disabled') + ' title="Volta TODAS as notas deste cliente para a rota e põe no carro escolhido">→ Carro</button></li>' +
          (aberto ? '<li class="ag-subs"><ul>' + G.itens.map(x => nota(x, true)).join('') + '</ul></li>' : '');
      }).join('') + '</ul>';
    jan.querySelectorAll('[data-ind]').forEach(c => { c.indeterminate = true; });
    corpo.scrollTop = rol;
  };
  function marcar(ids, sim) {
    const o = S().op; ids = ids.filter(id => { const t = o.status && o.status[id] && o.status[id].tipo === 'agendamento'; return sim ? !t : t; }); if (!ids.length) return;
    if (!sim) for (const id of ids) J.tocadas.add(id);   // devolvida: continua na lista (marcada) para dar para tirar de novo
    if (sim) A().mutar('marcar como agendamento', () => { N.marcarStatus(o, S().idx, ids, { tipo: 'agendamento', auto: false }); });
    else A().mutar('voltar para a rota', () => N.tirarStatus(o, ids, true));
  }
  async function levar(ids) {
    const o = S().op; let car = J.carro; if (car == null) { U.toast('Crie um carro para levar a nota.'); return; }
    ids = [].concat(ids).filter(id => o.notas.some(x => x.id === id)); if (!ids.length) return;
    if (o.carros.some(c => c.id === car && c.rota)) { car = await A().perguntarRota(car); if (car == null) return; }
    const nome = N.rotuloCarro(o.carros.find(c => c.id === car));
    A().mutar('agendamento → ' + nome, () => { const tira = ids.filter(id => o.status && o.status[id]); if (tira.length) N.tirarStatus(o, tira, true); N.alocar(o, N.indexar(o), ids, car); });
    U.toast((ids.length === 1 ? 'NF ' + o.notas.find(x => x.id === ids[0]).nf + ' voltou' : ids.length + ' notas voltaram') + ' para a rota e foi para ' + nome + '.', { rotulo: 'Desfazer', fn: () => A().desfazer() });
  }
  J.ligar = function () {
    const jan = document.getElementById('jan-ag'); if (!jan) return;
    jan.addEventListener('keydown', async e => {   // bipar a nota de agendamento direto aqui (como no Health Search)
      if (e.key !== 'Enter' || e.target.id !== 'ag-jbip') return; e.preventDefault();
      const campo = e.target, v = campo.value.trim(); if (!v) return; campo.value = '';
      await RT.sit.bipar(v); const r = jan.querySelector('#ag-jbip-res'); if (r) r.textContent = RT.agenda.bip.msg || ''; campo.focus(); J.render();
    });
    jan.addEventListener('change', e => {
      if (e.target.id === 'ag-j-car') { J.carro = +e.target.value; return; }
      const g = e.target.closest && e.target.closest('[data-ag-grupo]'); if (g) { const G = J.grupos[+g.dataset.agGrupo]; if (G) marcar(G.itens.map(x => x.n.id), !g.checked); return; }
      const c = e.target.closest && e.target.closest('[data-ag-nf]'); if (c) marcar([c.dataset.agNf], !c.checked);
    });
    jan.addEventListener('click', e => {
      const t = e.target.closest && e.target.closest('[data-ag-todas]'); if (t) { const sim = t.dataset.agTodas === '1'; marcar(J.lista().map(x => x.n.id), sim); return; }
      const ab = e.target.closest && e.target.closest('[data-ag-abrir]'); if (ab) { const G = J.grupos[+ab.dataset.agAbrir]; if (G) { J.aberto.has(G.chave) ? J.aberto.delete(G.chave) : J.aberto.add(G.chave); J.render(); } return; }
      const bg = e.target.closest && e.target.closest('[data-ag-carg]'); if (bg) { const G = J.grupos[+bg.dataset.agCarg]; if (G) levar(G.itens.map(x => x.n.id)); return; }
      const b = e.target.closest && e.target.closest('[data-ag-car]'); if (b) { levar(b.dataset.agCar); return; }
      if (e.target.closest('[data-ag-fechar]')) A().janVer('ag', false);
    });
  };
})(typeof window !== 'undefined' ? window : globalThis);
