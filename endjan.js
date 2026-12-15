/* Health Log. · Endereços dos clientes: barra de progresso no topo (0–100%; laranja = endereço que o mapa não achou) e janela com a lista de
   todos os endereços. Linha laranja = erro: dá para editar rua, número e bairro e apertar Enter; o mapa procura de novo — achou: fica verde;
   não achou: fica amarela, avisa, e o endereço continua em erro. Só funciona com o mapa Leaflet ligado (é ele que busca os endereços).
   Atalho: Alt+G. A correção muda o endereço na operação (como "Editar informações"); "voltar ao XML" continua guardado em `origEnd`. */
(function (g) {
  'use strict';
  const RT = (g.RT = g.RT || {}), N = RT.N, U = RT.U, esc = U.esc;
  const J = RT.endj = { filtro: 'todos', sig: '' };
  const A = () => RT.A, S = () => RT.S, E = () => RT.end;
  const doc = () => document;
  const ROT = { ok: 'achado', erro: 'não achou', amarelo: 'continua sem achar', pend: 'na fila' };
  function lista() {
    const s = S(); if (!s.idx || !E()) return [];
    const r = [];
    for (const c of s.idx.cidades.values()) for (const cl of (c.listaClientes || [])) if (cl.end) r.push({ cl, cid: c });
    return r;
  }
  J.atualizar = function () {      // a cada mudança da operação: registra todos os endereços e redesenha
    /* sem o mapa novo (Leaflet) em uso o botão, a barra e a janela de endereços ficam ocultos (e o Alt+G não faz nada) */
    { const usa = !!(E() && E().ligado), bt = doc().getElementById('bt-ver-end'), jn = doc().getElementById('jan-end');
      if (bt) bt.hidden = !usa;
      if (jn && !S().modoMapa) { if (!usa) jn.hidden = true; else if (jn.hidden && U.pref.ler('ver:end', false) && !jn.dataset.fechou) jn.hidden = false; }
      if (!usa) { const bb = doc().getElementById('barra-end'); if (bb) bb.hidden = true; } }
    const e = E(), b = doc().getElementById('barra-end'); if (!e || !b || S().modoMapa) return;
    if (e.ligado) e.registrar(lista());
    J.barra(); J.render();
  };
  J.barra = function () {
    const e = E(), b = doc().getElementById('barra-end'); if (!e || !b) return;
    const st = e.stats(), ver = e.ligado && st.total > 0 && !S().modoMapa; b.hidden = !ver; if (!ver) return;
    const feitos = st.ok + st.erro + st.amarelo, pct = Math.floor(feitos * 100 / st.total), erros = st.erro + st.amarelo;
    b.querySelector('.be-ok').style.width = (st.ok * 100 / st.total) + '%'; b.querySelector('.be-er').style.width = (erros * 100 / st.total) + '%';
    b.classList.toggle('com-erro', erros > 0); b.classList.toggle('pronto', feitos === st.total);
    b.querySelector('.be-t').innerHTML = '<b>Endereços ' + pct + '%</b>' + (erros ? ' · <span class="be-n">' + erros + ' com erro</span>' : '') + (feitos < st.total ? ' · buscando…' : erros ? '' : ' ✓');
    b.title = 'Endereços dos clientes: ' + st.ok + ' achados' + (erros ? ', ' + erros + ' com erro (clique para corrigir)' : '') + (st.pend ? ', ' + st.pend + ' na fila' : '') + ' — atalho: Alt+G';
    const bt = doc().getElementById('bt-ver-end'); if (bt) bt.classList.toggle('tem-erro', erros > 0);
  };
  const ordem = { erro: 0, amarelo: 1, pend: 2, ok: 3 };
  J.render = function () {
    const jan = doc().getElementById('jan-end'); if (!jan || S().modoMapa) return;
    const corpo = jan.querySelector('#end-corpo'), qt = jan.querySelector('#end-qt'), e = E(); if (!corpo || !e) return;
    const L = e.lista.slice(), st = e.stats(); qt.textContent = String(st.erro + st.amarelo);
    if (jan.hidden) return;
    const sig = L.map(x => x.k + e.estado(x.k)).join('|') + '#' + J.filtro;
    if (sig === J.sig) return;
    if (corpo.contains(doc().activeElement) && doc().activeElement.tagName === 'INPUT' && J.sig.split('#')[1] === J.filtro) { J.cores(); return; }   // não derruba o que você está digitando
    J.sig = sig;
    if (!e.ligado) { corpo.innerHTML = '<div class="vazio-lista">Os endereços são buscados pelo mapa Leaflet. Ligue em Configurações → Motor do mapa → Leaflet.</div>'; return; }
    if (!L.length) { corpo.innerHTML = '<div class="vazio-lista">Sem endereços na operação.</div>'; return; }
    const rows = L.filter(x => J.filtro === 'todos' || ['erro', 'amarelo'].includes(e.estado(x.k))).sort((a, b) => ordem[e.estado(a.k)] - ordem[e.estado(b.k)] || a.cl.nome.localeCompare(b.cl.nome, 'pt-BR'));
    corpo.innerHTML = '<div class="end-topo"><label>Mostrar <select id="end-filtro"><option value="todos"' + (J.filtro === 'todos' ? ' selected' : '') + '>todos (' + L.length + ')</option><option value="erro"' + (J.filtro === 'erro' ? ' selected' : '') + '>só com erro (' + (st.erro + st.amarelo) + ')</option></select></label>' +
      '<button type="button" class="lib" data-end-de-novo>tentar de novo os com erro</button></div>' +
      (rows.length ? '<ul class="end-lista">' + rows.slice(0, 500).map(x => {
        const c = x.cl, est = e.estado(x.k);
        return '<li class="end-' + est + '" data-k="' + esc(x.k) + '" data-ck="' + esc(c.key) + '"><div class="end-t"><i class="end-dot" aria-hidden="true"></i><b>' + esc(c.nome) + '</b><small>' + esc(x.cid.nome) + '/' + esc(x.cid.uf) + (c.cep ? ' · CEP ' + esc(c.cep) : '') + '</small><span class="end-st">' + ROT[est] + '</span></div>' +
          '<div class="end-f"><label>Endereço<input data-end-f="end" value="' + esc(c.end) + '" autocomplete="off"></label><label class="end-n">Nº<input data-end-f="num" value="' + esc(c.num || '') + '" autocomplete="off"></label><label>Bairro<input data-end-f="bairro" value="' + esc(c.bairro || '') + '" autocomplete="off"></label></div></li>';
      }).join('') + '</ul>' + (rows.length > 500 ? '<p class="dica" style="margin:6px 12px">Mostrando 500 de ' + rows.length + ': use “só com erro”.</p>' : '') : '<div class="vazio-lista">Nenhum endereço com erro.</div>');
  };
  J.cores = function () {         // só troca as cores/rótulos das linhas (sem refazer os campos)
    const e = E(), jan = doc().getElementById('jan-end'); if (!jan) return;
    for (const li of jan.querySelectorAll('li[data-k]')) { const est = e.estado(li.dataset.k); li.className = 'end-' + est; const s = li.querySelector('.end-st'); if (s) s.textContent = ROT[est]; }
  };
  async function salvarLinha(li) {
    const e = E(), item = e.lista.find(x => x.cl.key === li.dataset.ck); if (!item) return;
    const q = f => li.querySelector('[data-end-f="' + f + '"]').value.trim(), end = q('end'), num = q('num'), bairro = q('bairro'), cl = item.cl;
    if (!end) { U.toast('Digite o endereço (rua).'); return; }
    const mudou = end !== cl.end || num !== (cl.num || '') || bairro !== (cl.bairro || '');
    if (mudou) A().mutar('corrigir endereço de ' + cl.nome, () => { for (const n of cl.notas) { n.origEnd = n.origEnd || { end: n.end, num: n.num, bairro: n.bairro }; n.end = end; n.num = num; n.bairro = bairro; if (n.origEnd.end === n.end && n.origEnd.num === n.num && (n.origEnd.bairro || '') === (n.bairro || '')) delete n.origEnd; } });
    li.classList.add('buscando'); U.toast('Procurando o endereço no mapa…');
    const r = await e.refazer({ end, num, bairro, cep: cl.cep }, item.cid);
    if (r === 'ok') U.toast('✓ Endereço encontrado no mapa: ' + end + (num ? ', ' + num : '') + ' — ' + item.cid.nome + '.');
    else if (r === 'erro') U.toast('⚠ Não achei esse endereço no mapa. Ele continua com erro: confira a rua, o número e o bairro.');
    else U.toast('⚠ Não consegui consultar o mapa agora (internet). Tente de novo.');
    if (doc().activeElement && doc().activeElement.blur) doc().activeElement.blur();
    J.sig = ''; J.atualizar();
  }
  J.ligar = function () {
    const jan = doc().getElementById('jan-end'), b = doc().getElementById('barra-end'); if (!jan) return;
    if (b) b.addEventListener('click', () => A().janVer('end', jan.hidden));
    if (E()) E().ouvintes.add(() => { J.barra(); if (!jan.hidden) J.render(); });
    jan.addEventListener('change', ev => { if (ev.target.id === 'end-filtro') { J.filtro = ev.target.value; J.sig = ''; J.render(); } });
    jan.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.dataset && ev.target.dataset.endF) { ev.preventDefault(); const li = ev.target.closest('li[data-k]'); if (li) salvarLinha(li); } });
    jan.addEventListener('click', ev => {
      if (ev.target.closest('[data-end-fechar]')) { A().janVer('end', false); return; }
      if (ev.target.closest('[data-end-de-novo]')) { const n = E().refazerErros(); U.toast(n ? n + ' endereço(s) voltaram para a fila.' : 'Nenhum endereço com erro.'); J.sig = ''; }
    });
  };
})(typeof window !== 'undefined' ? window : globalThis);
