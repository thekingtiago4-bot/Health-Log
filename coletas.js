/* Health Log. · COLETAS (botão "Coletas" na barra de cima): cadastra as cidades onde há coleta no dia. Quando uma cidade com coleta
   entra em algum carro, abre um aviso e o recado "Coleta de <cidade>" é escrito na observação da rota (Folha de rotas e etiquetas).
   Guardado só no aparelho (meta 'coletas'). Cada coleta vale para UM dia (a data da operação). */
(function (g) {
  'use strict';
  const RT = (g.RT = g.RT || {}), N = RT.N, U = RT.U, esc = U.esc;
  const C = RT.col = { itens: [], _snap: null, _snapOp: null, _fila: [], _aberto: false };
  const dia = () => (RT.S && RT.S.op && RT.S.op.data) || U.hoje();
  C.carregar = async function () {
    try { const r = await RT.DB.get('meta', 'coletas'); if (r && r.v && Array.isArray(r.v.itens)) C.itens = r.v.itens.filter(x => x && x.key && x.nome); } catch (e) { /* começa vazia */ }
  };
  C.guardar = () => RT.DB.put('meta', { k: 'coletas', v: { itens: C.itens } }).catch(e => U.toast('⚠ Não consegui guardar as coletas: ' + ((e && e.message) || e)));
  const bonito = s => String(s || '').toLowerCase().replace(/(^|\s)([a-zà-ú])/g, (m, a, b) => a + b.toUpperCase()).replace(/\s(Da|De|Do|Das|Dos|E)\s/g, x => x.toLowerCase());
  const txtColeta = it => 'Coleta de ' + it.nome + (it.obs ? ' (' + it.obs + ')' : '');
  /* acha o município pelo que foi digitado: "Nome", "Nome/UF" */
  C.achar = function (texto) {
    const mun = (RT.S && RT.S.mun) || {}, t = String(texto || '').trim(); if (!t) return null;
    const [n, u] = t.split('/').map(x => x.trim()), nn = N.norm(n), uf = (u || '').toUpperCase();
    const ach = Object.values(mun).filter(m => N.norm(m[0]) === nn && (!uf || m[1] === uf));
    if (!ach.length) return null;
    const idx = RT.S && RT.S.idx, naOp = idx ? ach.find(m => idx.cidades.has(N.norm(m[0]) + '|' + m[1])) : null;
    const m = naOp || ach.find(x => x[1] === 'SP') || ach[0];
    return { key: N.norm(m[0]) + '|' + m[1], nome: m[0], uf: m[1] };
  };
  C.adicionar = function (texto, obs, data) {
    const c = C.achar(texto);
    if (!c) return { erro: 'Não achei essa cidade. Escolha uma da lista (ex.: Espírito Santo do Pinhal/SP).' };
    if (C.itens.some(x => x.key === c.key && x.data === data && !x.feita)) return { erro: c.nome + ' já tem coleta cadastrada nesse dia.' };
    const it = { id: 'co' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), key: c.key, nome: c.nome, uf: c.uf, obs: String(obs || '').trim().slice(0, 60), data: data || dia(), carro: null };
    C.itens.push(it); C.guardar(); return { it };
  };
  C.remover = function (id) { C.itens = C.itens.filter(x => x.id !== id); C.guardar(); };
  C.itemEm = key => (RT.S && RT.S.op && C.itens.find(x => x.key === key && x.data === RT.S.op.data)) || null;
  C.pendenteEm = key => { const it = C.itemEm(key); return it && it.carro == null ? it : null; };
  C.ativaEm = key => !!(RT.S && RT.S.op && C.itens.some(x => x.key === key && x.data === RT.S.op.data));
  const mexerObs = (carroId, texto, pôr) => {
    const op = RT.S.op, m = U.pref.ler('folhaObs:' + op.id, null) || {}, cur = m[carroId] || '';
    if (pôr) { if (!cur.includes(texto)) m[carroId] = (cur ? cur + ' · ' : '') + texto; }
    else m[carroId] = cur.split(' · ').filter(x => x !== texto).join(' · ');
    if (!m[carroId]) delete m[carroId]; U.pref.gravar('folhaObs:' + op.id, m);
  };
  /* escolher a coleta para uma rota (vale também para cidade fora de rota, que não vai para o carro com notas) */
  C.levar = function (id, carroId) {
    const it = C.itens.find(x => x.id === id), op = RT.S.op; if (!it || !op) return false;
    if (it.carro != null) mexerObs(it.carro, txtColeta(it), false);
    it.carro = carroId == null || carroId === '' ? null : +carroId;
    if (it.carro != null) mexerObs(it.carro, txtColeta(it), true);
    C.guardar(); return true;
  };

  /* ---- a cidade entrou num carro? ---- */
  const atuais = () => { const s = new Set(); const op = RT.S && RT.S.op; if (op) for (const c of op.carros) for (const k of c.cidades || []) s.add(c.id + '|' + k); return s; };
  C.snapshot = function () { const op = RT.S && RT.S.op; C._snapOp = op ? op.id : null; C._snap = atuais(); };
  C.verificar = function () {
    const S = RT.S; if (!S || !S.op || S.remoto || S.modoMapa) return;
    if (C._snapOp !== S.op.id || !C._snap) { C.snapshot(); return; }   // abrir operação não avisa
    const agora = atuais(), novos = [];
    for (const s of agora) if (!C._snap.has(s)) novos.push(s);
    C._snap = agora;
    for (const s of novos) {
      const i = s.indexOf('|'), carroId = +s.slice(0, i), key = s.slice(i + 1);
      const car = S.op.carros.find(c => c.id === carroId); if (!car) continue;
      const it = C.itens.find(x => x.key === key && x.data === S.op.data && x.carro !== carroId);
      if (!it) continue;
      it.carro = carroId; C.guardar();
      const m = U.pref.ler('folhaObs:' + S.op.id, null) || {}, t = txtColeta(it);
      if (!(m[carroId] || '').includes(t)) m[carroId] = ((m[carroId] ? m[carroId] + ' · ' : '') + t).slice(0, 120);
      U.pref.gravar('folhaObs:' + S.op.id, m);
      C._fila.push({ it, car });
    }
    if (C._fila.length) C._avisar();
  };
  C._avisar = async function () {
    if (C._aberto) return; C._aberto = true;
    while (C._fila.length) {
      const { it, car } = C._fila.shift(), nome = N.rotuloCarro(car);
      await U.modal('<h2>📦 Tem coleta nesta cidade</h2><p style="margin:6px 0"><b>' + esc(it.nome) + '/' + esc(it.uf) + '</b> está nas coletas de hoje' + (it.obs ? ' (' + esc(it.obs) + ')' : '') + '.</p><p class="sub" style="margin:0 0 10px">Entrou em <b>' + esc(nome) + '</b>. Já escrevi <b>“' + esc(txtColeta(it)) + '”</b> na observação da rota dele (aparece na Folha de rotas e nas etiquetas).</p><div class="botoes"><button class="btn pri" data-ok type="button">Entendi</button></div>',
        (f, fechar) => { f.querySelector('[data-ok]').onclick = () => fechar(true); });
    }
    C._aberto = false;
    if (RT.A && RT.A.atualizarTudo) RT.A.atualizarTudo();
  };

  /* coletas sem nota no dia: bolinha laranja no mapa (coordenadas do município) */
  C.paraMapa = function (temKey) {
    const S = RT.S; if (!S || !S.op) return [];
    const mun = S.mun || {}, out = [];
    for (const it of C.itens) {
      if (it.data !== S.op.data || temKey(it.key)) continue;
      const car = it.carro != null ? S.op.carros.find(c => c.id === it.carro) : null;   // já escolhida: a bolinha fica na COR do carro (clicar troca)
      const m = Object.entries(mun).find(([, v]) => N.norm(v[0]) + '|' + v[1] === it.key); if (!m || m[1][2] == null) continue;
      out.push({ coleta: false, coletaSo: true, coletaCor: car ? car.cor : null, coletaCar: car ? N.rotuloCarro(car) : null, key: it.key, nome: it.nome, uf: it.uf, lat: m[1][2], lon: m[1][3], code: m[0], obs: 0, fer: null, fora: false, estado: 'pendente', alocadas: 0, total: 0, notas: 0, cores: [], clientes: [] });
    }
    return out;
  };
  const nomeCarro = id => { const c = RT.S.op.carros.find(x => x.id === id); return c ? N.rotuloCarro(c) : 'um veículo'; };
  C.escolherRota = async function (key) {
    const S = RT.S, it = C.itemEm(key); if (!it || !S.op) return;
    const bot = S.op.carros.slice().sort((a, b) => (b.id === S.carroAtivo) - (a.id === S.carroAtivo)).map(c => '<button class="btn co-rota" type="button" data-co-rota="' + c.id + '" style="--cor:' + esc(c.cor) + '"' + (c.id === S.carroAtivo ? ' autofocus' : '') + '>' + esc(N.rotuloCarro(c)) + '</button>').join(' ');
    await U.modal('<h2>📦 Coleta em ' + esc(it.nome) + '/' + esc(it.uf) + '</h2><p class="sub" style="margin:4px 0 10px">Não tem nota nesta cidade hoje' + (it.obs ? ' (' + esc(it.obs) + ')' : '') + '. ' + (it.carro != null ? 'Está em <b>' + esc(nomeCarro(it.carro)) + '</b>: toque noutro veículo para TROCAR. ' : '') + 'Toque no veículo que vai fazer a coleta (o selecionado vem primeiro): ela entra na observação dele, sem entrar na sequência de paradas.</p><div class="botoes" style="flex-wrap:wrap">' + (bot || '<em>Sem carros.</em>') + '</div>' + (it.carro != null ? '<div class="botoes"><button class="btn" type="button" data-co-rota="">Tirar de qualquer rota</button></div>' : '') + '<div class="botoes"><button class="btn" data-fechar type="button">Cancelar</button></div>', (f, fechar) => {
      f.querySelector('[data-fechar]').onclick = () => fechar(null);
      f.addEventListener('click', e => { const b = e.target.closest('[data-co-rota]'); if (!b) return; C.levar(it.id, b.dataset.coRota); U.toast(b.dataset.coRota === '' ? 'Coleta sem rota de novo.' : '“' + txtColeta(it) + '” entrou na observação da rota.'); fechar(null); if (RT.A) RT.A.atualizarTudo(); });
    });
  };

  /* ---- janela de cadastro ---- */
  C.abrir = async function () {
    const lista = () => { const hoje = dia(); return C.itens.slice().sort((a, b) => (a.data === hoje ? -1 : 0) - (b.data === hoje ? -1 : 0) || a.data.localeCompare(b.data) || a.nome.localeCompare(b.nome, 'pt-BR')); };
    const linhas = () => lista().map(it => '<li class="co-it"><span><b>' + esc(it.nome) + '/' + esc(it.uf) + '</b> · ' + U.dataBR(it.data) + (it.data === dia() ? ' <em>(hoje)</em>' : '') + (it.obs ? ' · ' + esc(it.obs) : '') + '</span>' + (it.data === dia() && RT.S.op ? '<select class="filtro co-car" data-co-car="' + it.id + '" aria-label="Levar a coleta de ' + esc(it.nome) + ' para uma rota"><option value="">Sem rota</option>' + RT.S.op.carros.map(c => '<option value="' + c.id + '"' + (c.id === it.carro ? ' selected' : '') + '>' + esc(N.rotuloCarro(c)) + '</option>').join('') + '</select>' : '') + '<button type="button" class="btn mini" data-co-rm="' + it.id + '" aria-label="Tirar a coleta de ' + esc(it.nome) + '">✕</button></li>').join('') || '<li class="co-vazio">Nenhuma coleta cadastrada.</li>';
    const html = '<h2>📦 Coletas</h2><p class="sub" style="margin:0 0 8px">Cadastre as cidades onde há coleta. Quando a cidade entrar em um carro, o app avisa e escreve “Coleta de …” na observação da rota.</p>' +
      '<div class="co-form"><input id="co-cid" class="filtro" list="co-dl" placeholder="Cidade (ex.: Espírito Santo do Pinhal)" autocomplete="off" aria-label="Cidade da coleta"><datalist id="co-dl"></datalist>' +
      '<input id="co-obs" class="filtro" placeholder="Observação (opcional)" maxlength="60" aria-label="Observação da coleta"><input id="co-data" type="date" class="filtro" value="' + esc(dia()) + '" aria-label="Dia da coleta"><button class="btn pri" id="co-add" type="button">Adicionar</button></div>' +
      '<div id="co-erro" class="dica erro" role="alert"></div><ul class="co-lista" id="co-lista">' + linhas() + '</ul><div class="botoes"><button class="btn" data-fechar type="button">Fechar</button></div>';
    await U.modal(html, (f, fechar) => {
      const dl = f.querySelector('#co-dl'), cid = f.querySelector('#co-cid'), ul = f.querySelector('#co-lista'), er = f.querySelector('#co-erro');
      const mun = (RT.S && RT.S.mun) || {};
      dl.innerHTML = Object.values(mun).filter(m => m[1] === 'SP' || (RT.S.idx && RT.S.idx.cidades.has(N.norm(m[0]) + '|' + m[1]))).map(m => '<option value="' + esc(m[0] + '/' + m[1]) + '"></option>').join('');
      const add = () => {
        const r = C.adicionar(cid.value, f.querySelector('#co-obs').value, f.querySelector('#co-data').value);
        if (r.erro) { er.textContent = r.erro; return; }
        er.textContent = ''; cid.value = ''; f.querySelector('#co-obs').value = ''; ul.innerHTML = linhas(); cid.focus();
        if (RT.S.op) C.snapshot();   // coleta nova para cidade que JÁ está num carro: avisa só quando entrar de novo
        U.toast('Coleta de ' + r.it.nome + ' cadastrada.'); if (RT.A) RT.A.atualizarTudo();
      };
      f.querySelector('#co-add').onclick = add;
      cid.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
      ul.addEventListener('click', e => { const b = e.target.closest('[data-co-rm]'); if (b) { C.remover(b.dataset.coRm); ul.innerHTML = linhas(); if (RT.A) RT.A.atualizarTudo(); } });
      ul.addEventListener('change', e => { const s = e.target.closest('[data-co-car]'); if (!s) return; C.levar(s.dataset.coCar, s.value); const it = C.itens.find(x => x.id === s.dataset.coCar); U.toast(s.value ? '“' + txtColeta(it) + '” entrou na observação da rota.' : 'Coleta tirada da rota.'); if (RT.A) RT.A.atualizarTudo(); });
      f.querySelector('[data-fechar]').onclick = () => fechar(null);
    });
  };
})(typeof window !== 'undefined' ? window : globalThis);
