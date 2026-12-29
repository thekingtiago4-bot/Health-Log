/* Health Route · busca de nota, situação (presente / agendamento / divergência), abas e pop-up do dia. */
(function (g) {
  'use strict';
  const RT = (g.RT = g.RT || {});
  const { N, U } = RT; const { $, $$, esc, toast } = U;
  const S = () => RT.S, A = () => RT.A, m$ = N.fmtMoeda, i$ = N.fmtInt;
  let consulta = '', aberta = null, pronto = false, ordemBusca = U.pref.ler('buscaOrdem', 'nome');
  if (!['nome', 'volume', 'valor', 'peso'].includes(ordemBusca)) ordemBusca = 'nome';
  const hoje = () => U.hoje();
  const dataBR = d => (d ? U.dataBR(d) : '');

  /* ---------- agenda guardada neste aparelho ---------- */
  RT.agenda = { itens: [], popupAte: '' };
  async function carregar() { try { const r = await RT.DB.get('meta', 'agenda'); if (r && r.v) RT.agenda = Object.assign({ itens: [], popupAte: '' }, r.v); } catch (e) { /* começa vazia */ } }
  function guardar() { return RT.DB.put('meta', { k: 'agenda', v: RT.agenda }).then(() => { if (RT.sync) RT.sync.mudou(); }).catch(e => toast('⚠ Não consegui guardar os agendamentos: ' + ((e && e.message) || e))); }

  /* ---------- busca (janela flutuante) ---------- */
  /* A–Z (cliente) · maior volume · maior valor — o mesmo ciclo do Ctrl+V das outras janelas */
  const porOrdem = (a, b) => ordemBusca === 'peso' ? (b.peso - a.peso || N.norm(a.cliente).localeCompare(N.norm(b.cliente))) : ordemBusca === 'volume' ? (b.vol - a.vol || N.norm(a.cliente).localeCompare(N.norm(b.cliente))) : ordemBusca === 'valor' ? (b.valor - a.valor || N.norm(a.cliente).localeCompare(N.norm(b.cliente))) : (N.norm(a.cliente).localeCompare(N.norm(b.cliente)) || String(a.nf).localeCompare(String(b.nf)));
  function ciclarOrdem() {
    ordemBusca = ({ nome: 'volume', volume: 'valor', valor: 'peso', peso: 'nome' })[ordemBusca]; U.pref.gravar('buscaOrdem', ordemBusca);
    const sel = $('#busca-ordem'); if (sel) sel.value = ordemBusca; renderBusca(); const l = $('#busca-res'); if (l) l.scrollTop = 0;
    toast('Notas da busca: ' + ({ nome: 'cliente A–Z', volume: 'maior volume', valor: 'maior valor' })[ordemBusca]);
  }
  function achar(q) {
    const o = S().op; if (!o) return [];
    const t = N.norm(q), d = N.soDigitos(q); if (t.length < 2 && d.length < 2) return [];
    return o.notas.filter(n => (d.length >= 2 && (String(+n.nf).includes(String(+d)) && d.length <= 9 || n.chave.includes(d) || n.doc.includes(d))) || N.norm(n.cliente + ' ' + n.cidade + ' ' + n.end + ' ' + n.origem + ' ' + n.nf).includes(t)).sort(porOrdem).slice(0, 40);
  }
  /* outras notas do mesmo cliente (mesmo documento/endereço) que estão na mesma cidade */
  function mesmoCliente(n) {
    const o = S().op, ck = N.chaveCliente(n), kc = S().idx.chaveCidadeDaNota.get(n.id);
    return o.notas.filter(x => x.id !== n.id && S().idx.chaveCidadeDaNota.get(x.id) === kc && N.chaveCliente(x) === ck);
  }
  function sugerirCidades(q) {
    const t = N.norm(q), mun = S().mun || {}; if (t.length < 2) return [];
    const r = []; for (const code in mun) { const m = mun[code], nm = N.norm(m[0]); if (nm.startsWith(t)) r.push([0, code, m]); else if (t.length >= 3 && nm.includes(t)) r.push([1, code, m]); }
    return r.sort((a, b) => a[0] - b[0] || a[2][0].length - b[2][0].length || a[2][0].localeCompare(b[2][0], 'pt-BR')).slice(0, 8);
  }
  /* troca a cidade da nota (e, se pedido, das outras do mesmo cliente): vale em mapa, pendentes, veículos, relatórios, tudo */
  function trocarCidade(id, code, junto) {
    const o = S().op, n = o.notas.find(x => x.id === id), m = n && (code === 'orig' ? null : N.municipioPorCodigo(code)); if (!n || (code !== 'orig' && !m)) return;
    const alvo = [n].concat(junto ? mesmoCliente(n) : []);
    A().mutar(code === 'orig' ? 'voltar à cidade do XML' : 'trocar a cidade para ' + m.nome, () => {
      for (const x of alvo) {
        if (code === 'orig') { if (x.cidadeOrig) { x.cidade = x.cidadeOrig.cidade; x.uf = x.cidadeOrig.uf; x.cMun = x.cidadeOrig.cMun; delete x.cidadeOrig; } continue; }
        if (!x.cidadeOrig) x.cidadeOrig = { cidade: x.cidade, uf: x.uf, cMun: x.cMun };
        x.cidade = m.nome; x.uf = m.uf; x.cMun = String(code);
      }
    });
    N.reorganizarCidades(o, S().idx); A().reindexar(); A().salvar(); A().atualizarTudo();
    aberta = null; renderBusca();
    const k = S().idx.chaveCidadeDaNota.get(id), c = k && S().idx.cidades.get(k);
    if (c && S().mapa && c.lat != null) { S().mapa.setSelecionada && S().mapa.setSelecionada(k); S().mapa.centrarEm && S().mapa.centrarEm(k, 110); }
    toast(code === 'orig' ? 'Cidade voltou ao que veio no XML.' : (alvo.length > 1 ? alvo.length + ' notas' : 'NF ' + n.nf) + ' agora em ' + m.nome + '/' + m.uf + '. Já vale em todo o programa.');
  }
  function linhaNota(n) {
    const o = S().op, st = (o.status || {})[n.id], tipo = st ? st.tipo : 'presente', car = o.atrib[n.id] != null ? A().carroPorId(o.atrib[n.id]) : null;
    const sq = (k, cls, txt, tit, on) => '<button type="button" class="q ' + cls + (on ? ' on' : '') + '" data-q="' + k + '" data-n="' + esc(n.id) + '" title="' + tit + '" aria-pressed="' + on + '">' + txt + '</button>';
    let h = '<div class="bn" data-nota="' + esc(n.id) + '"><div class="bq">' + sq('v', 'v', '✓', 'Presente: a nota está certa e vai na rota', tipo === 'presente') + sq('a', 'a', 'A', 'Agendamento: sai da rota e vai para a aba Agendamentos', tipo === 'agendamento') + sq('r', 'r', '!', 'Divergência (sem volumes ou volumes parciais): sai da rota e vai para a aba Divergências', tipo === 'divergencia') + sq('e', 'e', '★', 'Prioridade: põe uma estrela grande em cima da cidade e destaca a nota', !!(o.prioridade && o.prioridade[n.id])) + '</div>' +
      '<div class="bi"><b>NF ' + esc(n.nf) + '</b> · ' + esc(n.cliente) + '<small>' + esc(n.cidade) + '/' + esc(n.uf) + (n.cidadeOrig ? ' <i title="Cidade corrigida por você (no XML: ' + esc(n.cidadeOrig.cidade) + '/' + esc(n.cidadeOrig.uf) + ')" style="color:var(--amarTxt)">✎ corrigida</i>' : '') + ' <button type="button" class="lib" data-edit="' + esc(n.id) + '" title="Editar informações: volumes, valor, endereço, cidade e observação (também com o botão direito)">editar informações</button> · ' + esc(n.origem.replace(/\.xml$/i, '')) + ' · ' + i$(n.vol) + ' vol · ' + m$(n.valor) + (car ? ' · <span class="carro-tag" style="--cor:' + car.cor + '">' + esc(N.rotuloCarro(car)) + '</span>' : '') +
      (st ? ' · <b style="color:' + (tipo === 'agendamento' ? 'var(--amarTxt)' : 'var(--no)') + '">' + (tipo === 'agendamento' ? 'AGENDAMENTO' + (st.auto ? ' (automático)' : '') : 'DIVERGÊNCIA: ' + descDiv(n, st)) + '</b>' : '') + '</small></div>';
    if (aberta && aberta.id === n.id) {
      h += '<div class="bf">' + (aberta.f === 'a' ?
        '<label>Data<input type="date" data-f="data" value="' + esc((st && st.data) || '') + '"></label><label>Hora<input type="time" data-f="hora" value="' + esc((st && st.hora) || '') + '"></label><label class="grande">Observação<input data-f="obs" value="' + esc((st && st.obs) || '') + '" placeholder="Ex.: cliente só recebe de manhã"></label><button type="button" class="btn mini pri" data-ok="a">Marcar como agendamento</button>' :
        '<label>O que houve<select data-f="div"><option value="sem-volumes">Sem volumes (não veio nada)</option><option value="parcial">Volumes parciais (veio só uma parte)</option></select></label><label>Chegaram quantos?<input data-f="rec" inputmode="numeric" style="width:70px" placeholder="0"></label><label class="grande">Observação<input data-f="obs" placeholder="Ex.: caixas 3 e 4 faltando"></label><button type="button" class="btn mini pri" data-ok="r">Marcar divergência</button>') +
        '<button type="button" class="btn mini" data-ok="x">Cancelar</button></div>';
    }
    return h + '</div>';
  }
  const descDiv = (n, st) => st.div === 'parcial' ? 'volumes parciais (chegaram ' + (st.rec || 0) + ' de ' + i$(n.vol) + ')' : 'sem volumes';
  let escolha = 0;
  function marcarEscolha(irAoMapa) {
    const linhas = $$('#busca-res .bn'); linhas.forEach((l, i) => l.classList.toggle('esc', i === escolha));
    const l = linhas[escolha]; if (!l) return; l.scrollIntoView({ block: 'nearest' });
    if (irAoMapa && S().idx) { const k = S().idx.chaveCidadeDaNota.get(l.dataset.nota); if (k) { S().mapa.setSelecionada(k); S().mapa.centrarEm(k, 110); } }
  }
  /* Ctrl+L: abre a busca como se tivesse clicado em "Buscar nota" e já deixa o cursor pronto para digitar */
  function abrirBusca() {
    if (!document.querySelector('#t-rotas') || document.querySelector('#t-rotas').hidden) A().irPara('rotas');
    const j = $('#jan-busca'); if (j.hidden) A().janVer('busca', true);
    j.style.zIndex = String(++U.z);
    setTimeout(() => { const i = $('#busca-q'); i.focus(); i.select(); }, 20);
  }
  /* Ctrl+L: abre; de novo, fecha — mas se você está editando uma nota (agendamento, divergência, cidade) e não salvou, pergunta antes */
  async function alternarBusca() {
    const j = $('#jan-busca'), tr = $('#t-rotas');
    if (j.hidden || !tr || tr.hidden) { abrirBusca(); return; }
    const f = $('#busca-res .bf'), sujo = !!f && [...f.querySelectorAll('input,select,textarea')].some(c => (c.type === 'checkbox' || c.type === 'radio') ? c.checked !== c.defaultChecked : c.value !== c.defaultValue);
    if (sujo && !(await U.confirmar('Fechar a busca?', 'Você começou a editar uma nota e ainda não salvou. Se fechar agora, o que você digitou se perde.', 'Fechar sem salvar', true, 'Voltar e salvar'))) { focarForm(); return; }
    A().janVer('busca', false);
  }
  function renderBusca() {
    if (S().modoMapa) return;
    const box = $('#busca-res'); if (!box) return;
    if (!S().op) { box.innerHTML = '<p class="dica" style="padding:12px">Abra uma operação.</p>'; return; }
    const r = achar(consulta);
    escolha = 0;
    box.innerHTML = consulta.trim().length < 2 ? '<p class="dica" style="padding:12px 14px;margin:0">Digite o número da NF, o cliente, a cidade, o endereço ou a origem. Nos quadrinhos: <b style="color:var(--ok)">✓</b> presente (já vem marcado), <b style="color:var(--amarTxt)">A</b> agendamento, <b style="color:var(--no)">!</b> divergência.</p>'
      : r.length ? r.map(linhaNota).join('') + (r.length === 40 ? '<p class="dica" style="padding:6px 14px">Mostrando as 40 primeiras. Afunile a busca.</p>' : '') : '<p class="dica" style="padding:12px 14px;margin:0">Nenhuma nota encontrada.</p>';
    if (aberta) focarForm();
  }
  /* formulário aberto dentro da nota (editar cidade, agendamento, divergência): o cursor já cai no primeiro campo */
  function focarForm() { const f = $('#busca-res .bf'); if (f && !f.contains(document.activeElement) && !f.contains(f.ownerDocument.activeElement)) { const c = f.querySelector('input,select,textarea'); if (c) c.focus(); } }
  function marcar(tipo, id, f) {
    const o = S().op, n = o.notas.find(x => x.id === id); if (!n) return;
    const v = k => ((f.querySelector('[data-f="' + k + '"]') || {}).value || '').trim();
    if (tipo === 'a') A().mutar('agendamento da NF ' + n.nf, () => N.marcarStatus(o, S().idx, [id], { tipo: 'agendamento', auto: false, data: v('data'), hora: v('hora'), obs: v('obs') }));
    else {
      const div = v('div'), rec = N.dec(v('rec') || '0', 0);
      if (div === 'parcial' && (!rec.ok || rec.v >= n.vol || rec.v < 0)) { toast('Volumes parciais: diga quantos chegaram (menos que os ' + n.vol + ' da nota).'); return; }
      A().mutar('divergência da NF ' + n.nf, () => N.marcarStatus(o, S().idx, [id], { tipo: 'divergencia', div, rec: div === 'parcial' ? rec.v : 0, obs: v('obs') }));
    }
    aberta = null; renderBusca(); toast('NF ' + n.nf + ' saiu da rota → aba ' + (tipo === 'a' ? 'Agendamentos' : 'Divergências') + '.', { rotulo: 'Desfazer', fn: () => A().desfazer() });
  }
  function ligarBusca() {
    $('#busca-q').addEventListener('input', e => { consulta = e.target.value; aberta = null; escolha = 0; renderBusca(); marcarEscolha(false); });
    $('#busca-res').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const o = S().op;
      if (b.dataset.edit) return RT.obs.editar(b.dataset.edit, false);
      if (b.dataset.q) {
        const id = b.dataset.n, st = (o.status || {})[id];
        if (b.dataset.q === 'e') { const liga = !(o.prioridade && o.prioridade[id]); A().mutar(liga ? 'marcar prioridade' : 'tirar prioridade', () => { o.prioridade = o.prioridade || {}; if (liga) o.prioridade[id] = true; else delete o.prioridade[id]; o.rev++; }); toast(liga ? '★ NF marcada como prioridade: a cidade ganhou uma estrela.' : 'Prioridade removida.'); renderBusca(); return; }
        if (b.dataset.q === 'v') { if (st) { A().mutar('voltar para a rota', () => N.tirarStatus(o, [id], true)); toast('A nota voltou para a rota.'); } return; }
        aberta = { id, f: b.dataset.q }; return renderBusca();
      }
      if (b.dataset.ok === 'x') { aberta = null; return renderBusca(); }
      if (b.dataset.ok) return marcar(b.dataset.ok, aberta.id, b.closest('.bf'));
    });
    const so = $('#busca-ordem'); so.value = ordemBusca; so.addEventListener('change', () => { ordemBusca = so.value; U.pref.gravar('buscaOrdem', ordemBusca); renderBusca(); });
    $('#busca-x').onclick = () => A().janVer('busca', false);
    /* Enter (ou ↓/↑) escolhe a nota na lista; a cidade dela é destacada e o mapa vai até lá */
    $('#busca-q').addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); A().janVer('busca', false); return; }
      if (!['Enter', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
      const linhas = $$('#busca-res .bn'); if (!linhas.length) return;
      e.preventDefault();
      if (e.key === 'ArrowDown') escolha = Math.min(linhas.length - 1, escolha + 1); else if (e.key === 'ArrowUp') escolha = Math.max(0, escolha - 1); else escolha = Math.max(0, escolha);
      marcarEscolha(e.key === 'Enter');
    });
    $('#bt-busca').onclick = () => { const j = $('#jan-busca'); A().janVer('busca', j.hidden); if (!j.hidden) setTimeout(() => $('#busca-q').focus(), 30); };
    U.arrastavel($('#jan-busca'), '.jan-cab', $('#mapa-area'), (p, ext) => U.pref.gravar('pos:' + (ext ? 'ext:' : '') + 'busca', p));
  }

  /* ---------- aba Agendamentos ---------- */
  /* o item do agendamento guarda nome e endereço, para a lista não sair só com o número da chave */
  const dadosDaNota = n => ({ cli: String(n.cliente || '').slice(0, 80), end: [n.end, n.num].filter(Boolean).join(', ').slice(0, 100), bairro: String(n.bairro || '').slice(0, 60), cid: N.norm(n.cidade || ''), uf: N.norm(n.uf || ''), nfn: String(n.nf || '') });
  function completar(itens, notas) {
    let mudou = false;
    for (const it of itens) {
      if (it.cli || it.tipo === 'cliente') continue;
      const achadas = notas.filter(n => N.casaAgenda(n, it));
      if (!achadas.length || new Set(achadas.map(n => n.cliente)).size !== 1) continue;   // número de NF repetido em clientes diferentes: não escolhe
      Object.assign(it, dadosDaNota(achadas[0])); mudou = true;
    }
    return mudou;
  }
  const doMeuDanfe = dm => ({ cli: String(dm.cliente || '').slice(0, 80), end: [dm.end, dm.num].filter(Boolean).join(', ').slice(0, 100), bairro: String(dm.bairro || '').slice(0, 60), cid: N.norm(dm.cidade || ''), uf: N.norm(dm.uf || ''), nfn: String(dm.nf || '') });
  /* primeiro nas operações guardadas (de graça); o que sobrar, se for chave, vai UMA vez ao Meu Danfe (cada consulta é cobrada) */
  let completando = false;
  async function completarPendentes(pedido) {
    if (completando) return; completando = true;
    try {
      const sem = () => RT.agenda.itens.filter(it => !it.cli && it.tipo !== 'cliente');
      if (!sem().length) return;
      let mudou = false;
      const ops = await RT.DB.todos('ops').catch(() => []);
      for (const op of ops.sort((a, b) => String(b.data || '').localeCompare(String(a.data || '')))) if (completar(sem(), op.notas || [])) mudou = true;
      for (const it of sem()) {
        if (it.tipo !== 'chave' || !N.chaveValida(it.valor) || (pedido ? pedido !== it.id : it.buscou) || !S().apiKey || !RT.bip) continue;
        const r = await RT.bip.consultarMeuDanfe(it.valor).catch(() => ({ erro: 'Não consegui consultar o Meu Danfe agora.' }));
        it.buscou = r.erro || 'ok'; if (r.dados) Object.assign(it, doMeuDanfe(r.dados)); mudou = true;
      }
      if (mudou) { await guardar(); for (const td of document.querySelectorAll('#ag-box [data-ag-quem]')) { const it = RT.agenda.itens.find(x => x.id === td.dataset.agQuem); if (it) td.innerHTML = quem(it); } }   // só as células: não apaga o que está sendo digitado
    } finally { completando = false; }
  }
  /* como o item aparece na tabela: NF e cliente; embaixo endereço, cidade e a chave */
  function quem(it) {
    if (it.tipo === 'cliente') return esc(it.valor) + ((it.cidade || it.doc) ? '<br><small class="mudo">' + (it.cidade ? 'só em ' + esc(it.cidade) : '') + (it.cidade && it.doc ? ' · ' : '') + (it.doc ? 'CNPJ/CPF ' + esc(it.doc) : '') + '</small>' : '');
    const chave = it.tipo === 'chave', nf = String(+(it.nfn || (chave ? N.lerChave(it.valor).nf : it.valor)));
    const onde = [it.end, it.bairro, it.cid ? it.cid + (it.uf ? '/' + it.uf : '') : ''].filter(Boolean).join(' · ');
    const falta = it.cli ? '' : !chave ? 'o nome aparece quando o XML desta NF entrar' : !S().apiKey ? 'sem nome: coloque a Api-Key do Meu Danfe em Configurações ou importe o XML' : it.buscou && it.buscou !== 'ok' ? it.buscou : 'nome ainda não buscado';
    return '<b>NF ' + esc(nf) + '</b>' + (it.cli ? ' · ' + esc(it.cli) : '') + (onde ? '<br><small class="mudo">' + esc(onde) + '</small>' : '') + (chave ? '<br><small class="mudo">chave ' + esc(it.valor.slice(0, 6) + '…' + it.valor.slice(-8)) + '</small>' : '') +
      (falta ? '<br><small class="mudo">' + esc(falta) + '</small>' + (chave && S().apiKey ? ' <button class="btn mini" data-ag-buscar="' + esc(it.id) + '" type="button">buscar dados</button>' : '') : '');
  }
  function renderAgenda() {
    const box = $('#ag-box'), o = S().op; if (!box) return;
    const ag = RT.agenda;
    const bip = RT.agenda.bip || (RT.agenda.bip = { data: '', hora: '', obs: '', log: [] });
    const fm = RT.agenda.form || (RT.agenda.form = { tipo: 'nf' }), hj = hoje();
    if (o && completar(ag.itens, o.notas)) guardar();
    if (ag.itens.some(it => !it.cli && it.tipo !== 'cliente')) setTimeout(completarPendentes, 0);
    let h = '<div class="cfg-card ag-cad" style="max-width:none"><h2>Cadastrar agendamento</h2><p class="sub" style="margin-bottom:8px">Cadastre aqui as notas ou os clientes agendados. Nota que consta aqui sai da rota (as do romaneio MESA continuam).</p>' +
      '<div class="ag-cad-l"><div class="ag-cad-t"><span>Agendar por</span><span class="seg" role="group" aria-label="Agendar por"><button type="button" class="btn mini" data-agc-tipo="nf" aria-pressed="' + (fm.tipo === 'nf') + '">NF</button><button type="button" class="btn mini" data-agc-tipo="cliente" aria-pressed="' + (fm.tipo === 'cliente') + '">Cliente</button></span></div>' +
      '<label class="agc-v"><span>' + (fm.tipo === 'nf' ? 'Número da NF' : 'Nome do cliente (ou parte dele)') + '</span><input id="agc-valor" class="filtro" autocomplete="off" spellcheck="false"' + (fm.tipo === 'nf' ? ' inputmode="numeric"' : '') + '></label>' +
      (fm.tipo === 'cliente' ? '<label><span>Só na cidade (opcional)</span><input id="agc-cidade" class="filtro" autocomplete="off"></label>' : '') +
      '<label><span>Data</span><input type="date" id="agc-data" class="filtro"></label><label><span>Horário</span><input type="time" id="agc-hora" class="filtro"></label>' +
      '<label class="agc-o"><span>Observação</span><input id="agc-obs" class="filtro" placeholder="Ex.: recebe só com senha, falar com Márcia" autocomplete="off"></label>' +
      '<div class="agc-fim"><button class="btn pri" id="agc-salvar" type="button">Salvar agendamento</button></div></div></div>' +
      '<div class="cfg-card" style="max-width:none"><h2>Trazer do Health Search</h2><p class="sub" style="margin-bottom:8px">No Health Search, baixe o <b>Backup do banco</b> e escolha o arquivo aqui (.json ou .json.gz): entram os <b>agendamentos por NF e por cliente</b> e os <b>clientes fixos</b> da aba Agendamentos de lá. Repetidos não duplicam. (O arquivo é lido só neste aparelho.)</p>' +
      '<div class="botoes-linha"><button class="btn" id="ag-hs-bt" type="button">Escolher o backup do Health Search…</button><input type="file" id="ag-hs-arq" accept=".json,.gz,.json.gz,application/json,application/gzip" hidden></div><p class="dica" id="ag-hs-res"></p></div>' +
      '<div class="cfg-card ag-bip" style="max-width:none"><h2>Bipar NF para agendamento</h2><p class="sub" style="margin-bottom:8px">Bipe a <b>chave de 44 dígitos</b> (ou digite o número da NF) e aperte Enter: a nota <b>entra em agendamento na hora, com todos os dados</b> (cliente, cidade, volumes e valor) e sai da rota. Data, hora e observação abaixo valem para as próximas bipadas.</p>' +
      '<div class="ag-bip-l"><input id="ag-bip" class="filtro" inputmode="numeric" autocomplete="off" placeholder="Bipe a chave ou digite a NF e aperte Enter" aria-label="Chave ou número da NF"><label>Data<input type="date" id="ag-bip-d" class="filtro" value="' + esc(bip.data) + '"></label><label>Hora<input type="time" id="ag-bip-h" class="filtro" value="' + esc(bip.hora) + '"></label><label class="ag-bip-o">Observação<input id="ag-bip-o" class="filtro" maxlength="120" placeholder="ex.: só de manhã" value="' + esc(bip.obs) + '"></label></div>' +
      '<p class="dica" id="ag-bip-res" role="status"></p>' +
      (bip.log.length ? '<ul class="ag-bip-log">' + bip.log.map(x => '<li class="' + x.cl + '">' + x.html + '</li>').join('') + '</ul>' : '') + '</div>' +
      '<div class="cfg-card" style="max-width:none"><h2>Agendamentos cadastrados (' + ag.itens.length + ')</h2><p class="sub" style="margin-bottom:8px">Notas que constam aqui são <b>ocultadas da rota automaticamente</b> quando você joga o XML — <b>exceto as do romaneio MESA</b>, que continuam na rota. Cole a lista do Health Search (uma por linha: <code>NF;data;hora;observação</code> ou <code>cliente;data;hora;observação</code>).</p>' +
      '<textarea id="ag-txt" class="filtro" style="width:100%;min-height:90px" placeholder="Ex.:&#10;746003;25/11/2026;08:00;só de manhã&#10;UNIMED RIBEIRAO PRETO;26/11/2026"></textarea>' +
      '<div class="botoes-linha"><button class="btn pri" id="ag-add" type="button">Importar lista</button><button class="btn" id="ag-aplicar" type="button"' + (o ? '' : ' disabled') + '>Aplicar na operação aberta</button></div><p class="dica" id="ag-res"></p>' +
      (ag.itens.length ? '<div class="botoes-linha" style="margin-bottom:6px"><button class="btn mini" id="ag-passados" type="button">Excluir os que já passaram</button></div><div style="overflow:auto"><table class="tabela"><thead><tr><th>Tipo</th><th>NF / cliente</th><th>Data</th><th>Hora</th><th>Observação</th><th></th></tr></thead><tbody>' + ag.itens.slice().sort((a, b) => ((a.data || '9999') + (a.hora || '99')).localeCompare((b.data || '9999') + (b.hora || '99'))).map(it => '<tr><td>' + (it.tipo === 'cliente' ? 'Cliente' : 'NF') + '</td><td data-ag-quem="' + esc(it.id) + '">' + quem(it) + '</td><td>' + dataBR(it.data) + '</td><td>' + esc(it.hora) + '</td><td>' + esc(it.obs) + '</td><td><button class="btn mini perigo" data-ag-rm="' + esc(it.id) + '" type="button">remover</button></td></tr>').join('') + '</tbody></table></div>' : '') + '</div>';
    if (o) {
      const lista = o.notas.filter(n => (o.status || {})[n.id] && o.status[n.id].tipo === 'agendamento');
      h += '<h2 style="margin-top:22px">Notas em agendamento nesta operação (' + lista.length + ')</h2>' + (lista.length ? '<div class="tabela-wrap" style="max-height:none"><table class="tabela"><thead><tr><th>Origem</th><th>NF</th><th>Cliente</th><th>Cidade</th><th class="dir">Valor</th><th>Como entrou</th><th>Data</th><th>Obs.</th><th></th></tr></thead><tbody>' +
        lista.map(n => { const s = o.status[n.id]; return '<tr><td>' + esc(n.origem) + '</td><td>' + esc(n.nf) + '</td><td>' + esc(n.cliente) + '</td><td>' + esc(n.cidade) + '/' + esc(n.uf) + '</td><td class="dir">' + m$(n.valor) + '</td><td>' + (s.auto ? 'automático (consta na lista)' : 'marcado à mão') + '</td><td>' + dataBR(s.data) + ' ' + esc(s.hora || '') + '</td><td>' + esc(s.obs || '') + '</td><td><button class="btn mini" data-ag-volta="' + esc(n.id) + '" type="button">voltar para a rota</button></td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="dica">Nenhuma nota em agendamento.</p>');
      const mesa = o.notas.filter(n => !(o.status || {})[n.id] && N.ehMesa(n) && ag.itens.some(it => N.casaAgenda(n, it)));
      if (mesa.length) h += '<h2 style="margin-top:22px">Agendamentos da MESA mantidos na rota (' + mesa.length + ')</h2><p class="dica">Regra: nota de agendamento do romaneio MESA continua na rota.</p><div class="tabela-wrap" style="max-height:none"><table class="tabela"><tbody>' + mesa.map(n => '<tr><td>' + esc(n.origem) + '</td><td>' + esc(n.nf) + '</td><td>' + esc(n.cliente) + '</td><td>' + esc(n.cidade) + '/' + esc(n.uf) + '</td><td class="dir">' + m$(n.valor) + '</td></tr>').join('') + '</tbody></table></div>';
    }
    box.innerHTML = h;
    if (!bip.focado) { bip.focado = true; setTimeout(() => { const c = $('#ag-bip'); if (c && document.activeElement === document.body) c.focus(); }, 60); }
  }
  function renderDiverg() {
    const box = $('#dv-box'), o = S().op; if (!box) return;
    if (!o) { box.innerHTML = '<p class="sub">Abra uma operação.</p>'; return; }
    const lista = o.notas.filter(n => (o.status || {})[n.id] && o.status[n.id].tipo === 'divergencia');
    box.innerHTML = lista.length ? '<div class="tabela-wrap" style="max-height:none"><table class="tabela"><thead><tr><th>Origem</th><th>NF</th><th>Cliente</th><th>Cidade</th><th class="dir">Vol. da NF</th><th>O que houve</th><th class="dir">Valor</th><th>Obs.</th><th></th></tr></thead><tbody>' +
      lista.map(n => { const s = o.status[n.id]; return '<tr><td>' + esc(n.origem) + '</td><td>' + esc(n.nf) + '</td><td>' + esc(n.cliente) + '</td><td>' + esc(n.cidade) + '/' + esc(n.uf) + '</td><td class="dir">' + i$(n.vol) + '</td><td><b style="color:var(--no)">' + esc(s.div === 'parcial' ? 'Volumes parciais — chegaram ' + (s.rec || 0) + ' de ' + n.vol : 'Sem volumes') + '</b></td><td class="dir">' + m$(n.valor) + '</td><td>' + esc(s.obs || '') + '</td><td><button class="btn mini" data-dv-volta="' + esc(n.id) + '" type="button">resolvida: voltar para a rota</button></td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="dica">Nenhuma divergência nesta operação.</p>';
  }
  /* BIPAR NF NO AGENDAMENTO: acha a nota (chave de 44 dígitos ou número da NF), marca como agendamento com data/hora/obs e guarda na lista (vale também para XML que entrar depois) */
  async function bipar(valor) {
    const o = S().op, bip = RT.agenda.bip, v = N.soDigitos(valor), res = $('#ag-bip-res');
    const aviso = (t, cl) => { if (res) { res.textContent = t; res.className = 'dica ' + (cl || ''); } };
    const fd = $('#ag-bip-d'), data = fd ? fd.value || '' : bip.data || '', hora = $('#ag-bip-h') ? $('#ag-bip-h').value || '' : bip.hora || '', obs = $('#ag-bip-o') ? ($('#ag-bip-o').value || '').trim() : (bip.obs || '');
    Object.assign(bip, { data, hora, obs });
    if (!(v.length === 44 || (v.length >= 1 && v.length <= 9))) { aviso('Não entendi: bipe a chave de 44 dígitos ou digite o número da NF (até 9 dígitos).', 'erro'); return; }
    const tipo = v.length === 44 ? 'chave' : 'nf', valorNorm = tipo === 'nf' ? String(+v) : v;
    const ja = RT.agenda.itens.find(x => x.tipo === tipo && x.valor === valorNorm);
    const achadas = o ? o.notas.filter(n => tipo === 'chave' ? n.chave === v : String(+n.nf) === String(+v)) : [];
    const ids = achadas.filter(n => !(o.status || {})[n.id] || o.status[n.id].tipo !== 'agendamento' || o.status[n.id].auto).map(n => n.id);
    /* nota que NÃO está nos XMLs: puxa nome, endereço etc. do Meu Danfe (como o Health Search faz ao bipar) */
    let dm = null, erroDm = '';
    if (!achadas.length && tipo === 'chave' && RT.bip && RT.bip.consultarMeuDanfe && N.chaveValida(v)) {
      aviso('🔎 Nota fora dos XMLs: buscando nome e endereço no Meu Danfe…', 'am');
      try { const r = await RT.bip.consultarMeuDanfe(v); if (r.dados) dm = r.dados; else erroDm = r.semChave ? 'Para o nome e o endereço virem sozinhos, coloque a Api-Key do Meu Danfe em Configurações.' : (r.erro || ''); } catch (e) { erroDm = 'Não consegui consultar o Meu Danfe agora.'; }
    }
    const dadosDm = dm ? doMeuDanfe(dm) : achadas.length && new Set(achadas.map(n => n.cliente)).size === 1 ? dadosDaNota(achadas[0]) : null;
    const falhou = erroDm ? { buscou: erroDm } : null;
    if (!ja) { RT.agenda.itens.push(Object.assign({ id: 'ag' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), tipo, valor: valorNorm, data, hora, obs }, dadosDm || {}, falhou || {})); await guardar(); }
    else { Object.assign(ja, { data: data || ja.data, hora: hora || ja.hora, obs: obs || ja.obs }, dadosDm || {}, falhou || {}); await guardar(); }
    let linha;
    if (achadas.length) {
      if (ids.length) A().mutar('agendamento da NF ' + achadas[0].nf, () => N.marcarStatus(o, S().idx, ids, { tipo: 'agendamento', auto: false, data, hora, obs }));
      linha = achadas.map(n => '<b>NF ' + esc(n.nf) + '</b> · ' + esc(n.cliente) + ' · ' + esc(n.cidade) + '/' + esc(n.uf) + ' · ' + i$(n.vol) + ' vol · ' + m$(n.valor) + ' · ' + esc(n.origem) + (data || hora ? ' · 📅 ' + dataBR(data) + ' ' + esc(hora) : '') + (obs ? ' · ' + esc(obs) : '') + ' → <b>agendamento</b>').join('<br>');
      bip.log.unshift({ cl: 'ok', html: '✓ ' + linha }); bip.cl = 'ok'; bip.msg = achadas.length > 1 ? 'A NF ' + String(+achadas[0].nf) + ' existe em ' + achadas.length + ' notas (remetentes diferentes): todas entraram em agendamento.' : 'Pronto: a NF entrou em agendamento e saiu da rota. Pode bipar a próxima.';
    } else {
      if (dadosDm) {
        bip.log.unshift({ cl: 'ok', html: '＋ <b>NF ' + esc(String(+dadosDm.nfn || valorNorm)) + '</b> · ' + esc(dadosDm.cli || '(sem nome)') + ' · ' + esc(dadosDm.end) + (dadosDm.bairro ? ' · ' + esc(dadosDm.bairro) : '') + ' · ' + esc(dadosDm.cid) + '/' + esc(dadosDm.uf) + (data || hora ? ' · 📅 ' + dataBR(data) + ' ' + esc(hora) : '') + (obs ? ' · ' + esc(obs) : '') + ' → <b>agendamento cadastrado</b> (dados do Meu Danfe; sai da rota quando o XML entrar)' });
        bip.cl = 'ok'; bip.msg = 'Pronto: ' + (dadosDm.cli || 'NF') + ' (' + dadosDm.cid + '/' + dadosDm.uf + ') cadastrado em agendamento. Pode bipar a próxima.';
      } else {
      bip.log.unshift({ cl: 'am', html: '＋ <b>' + (tipo === 'chave' ? 'Chave ' + esc(v.slice(0, 6) + '…' + v.slice(-8)) : 'NF ' + esc(valorNorm)) + '</b> ainda não está nos XMLs carregados' + (o ? '' : ' (nenhuma operação aberta)') + ': ficou registrada e sai da rota assim que o XML dela entrar.' });
      bip.cl = 'am'; bip.msg = 'Registrada. Essa nota ainda não está nos XMLs: quando você importar o XML dela, ela já entra em agendamento.' + (erroDm ? ' ' + erroDm : '');
      }
    }
    bip.log = bip.log.slice(0, 8);
    renderAgenda(); const campo = $('#ag-bip'); if (campo) campo.focus();
    const novo = $('#ag-bip-res'); if (novo) { novo.textContent = bip.msg; novo.className = 'dica ' + bip.cl; }
  }
  /* cadastro de agendamento (igual ao do Health Search: por NF ou por cliente, com data, horário e observação) */
  async function cadastrarAg() {
    const f = RT.agenda.form || { tipo: 'nf' }, v = ($('#agc-valor') || {}).value.trim(), data = ($('#agc-data') || {}).value || '', hora = ($('#agc-hora') || {}).value || '', obs = (($('#agc-obs') || {}).value || '').trim(), cidade = (($('#agc-cidade') || {}).value || '').trim();
    if (!v) { U.toast('Preencha o ' + (f.tipo === 'cliente' ? 'nome do cliente' : 'número da NF') + '.'); $('#agc-valor').focus(); return; }
    if (f.tipo === 'nf' && !/^\d{1,9}$/.test(v.replace(/\D/g, ''))) { U.toast('Esse campo aceita só números (até 9 dígitos).'); return; }
    if (!data) { U.toast('Escolha a data do agendamento.'); $('#agc-data').focus(); return; }
    const it = { id: 'ag' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), tipo: f.tipo, valor: f.tipo === 'cliente' ? v.toUpperCase() : String(+v.replace(/\D/g, '')), data, hora, obs };
    if (f.tipo === 'cliente' && cidade) it.cidade = cidade.toUpperCase();
    RT.agenda.itens.push(it); await guardar(); aplicar(true); renderAgenda(); U.toast('Agendamento salvo.'); const c = $('#agc-valor'); if (c) c.focus();
  }
  /* trazer do Health Search: agendamentos (NF/cliente) e clientes fixos do "Backup do banco" */
  function acharListas(o, saida, prof) {
    if (!o || typeof o !== 'object' || (prof || 0) > 8) return saida;
    if (Array.isArray(o)) { for (const x of o) acharListas(x, saida, (prof || 0) + 1); return saida; }
    for (const k of Object.keys(o)) {
      let v = o[k];
      if (typeof v === 'string' && v.length > 40 && /^\s*[{[]/.test(v) && /agendamentos|clientesReq/.test(v.slice(0, 200000))) { try { v = JSON.parse(v); } catch (e) { continue; } }
      if ((k === 'agendamentos' || k === 'clientesReq') && Array.isArray(v)) { if (v.length > (saida[k] || []).length) saida[k] = v; } else if (v && typeof v === 'object') acharListas(v, saida, (prof || 0) + 1);
    }
    return saida;
  }
  async function trazerDoHS(f) {
    const res = $('#ag-hs-res'); res.textContent = 'Lendo ' + f.name + '…';
    try {
      const L = acharListas(await RT.gal.lerJsonOuGz(f), {});
      const ags = L.agendamentos || [], cli = L.clientesReq || [];
      if (!ags.length && !cli.length) { res.textContent = 'Não achei agendamentos neste arquivo. Use o “Backup do banco” do Health Search.'; return; }
      const novos = []; let ped = 0;
      for (const a of ags) {
        if (!a || !a.valor) continue;
        if (a.tipo === 'ped') { ped++; continue; }
        const tipo = a.tipo === 'cli' ? 'cliente' : 'nf';
        novos.push({ tipo, valor: tipo === 'nf' ? String(+String(a.valor).replace(/\D/g, '')) : String(a.valor).toUpperCase(), data: /^\d{4}-\d{2}-\d{2}$/.test(a.data || '') ? a.data : '', hora: /^\d{1,2}:\d{2}$/.test(a.hora || '') ? a.hora : '', obs: String(a.obs || '').slice(0, 300) });
      }
      const CAMPOS = { pbr: 'Palete PBR', sku: 'Paletização por SKU', film: 'Filmar', etq: 'Etiqueta em todas as caixas', nmisto: 'Não aceita palete misto', agend: 'Só com agendamento' };
      for (const c of cli) {
        if (!c || !c.nome) continue;
        const t = Object.keys(CAMPOS).filter(k => c[k]).map(k => CAMPOS[k]); if (c.alt) t.push('altura máx. ' + c.alt + ' cm'); if (c.peso) t.push('peso máx. ' + c.peso + ' kg/palete'); if (c.obs) t.push(c.obs);
        const obs = ('Cliente fixo (Health Search)' + (t.length ? ': ' + t.join(' · ') : '')).slice(0, 300), cids = (c.cids || []).filter(Boolean);
        for (const cid of (cids.length ? cids : [''])) novos.push({ tipo: 'cliente', valor: String(c.nome).toUpperCase(), cidade: cid ? String(cid).toUpperCase() : undefined, data: '', hora: /^\d{1,2}:\d{2}$/.test(c.hora || '') ? c.hora : '', obs });
      }
      const ch = x => [x.tipo, x.valor, x.cidade || '', x.data || ''].join('|'), tem = new Set(RT.agenda.itens.map(ch));
      const entrar = novos.filter(x => { const k = ch(x); if (tem.has(k)) return false; tem.add(k); return true; });
      if (!entrar.length) { res.textContent = 'Tudo o que está nesse arquivo já estava cadastrado' + (ped ? ' (' + ped + ' por pedido não entram: o Health Log não tem número de pedido).' : '.'); return; }
      if (!(await U.confirmar('Trazer do Health Search?', entrar.length + ' item(ns) entram na lista (' + ags.length + ' agendamento(s) e ' + cli.length + ' cliente(s) fixo(s) no arquivo; os repetidos ficam de fora)' + (ped ? '. ' + ped + ' agendamento(s) por pedido não entram.' : '.'), 'Trazer'))) { res.textContent = ''; return; }
      for (const x of entrar) { x.id = 'ag' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); if (x.cidade === undefined) delete x.cidade; RT.agenda.itens.push(x); }
      await guardar(); aplicar(true); renderAgenda(); U.toast(entrar.length + ' item(ns) trazidos do Health Search.');
    } catch (e) { res.textContent = '⚠ ' + ((e && e.message) || e); }
  }
  function ligarAbas() {
    $('#t-agenda').addEventListener('change', e => { if (e.target.id === 'ag-hs-arq' && e.target.files[0]) { const f = e.target.files[0]; e.target.value = ''; trazerDoHS(f); } });
    $('#t-agenda').addEventListener('keydown', e => { if (e.key === 'Enter' && /^agc-/.test(e.target.id)) { e.preventDefault(); cadastrarAg(); return; } if (e.key === 'Enter' && e.target.id === 'ag-bip') { e.preventDefault(); const v = e.target.value.trim(); if (v) bipar(v); } });
    $('#t-agenda').addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return; const o = S().op;
      if (b.id === 'ag-add') { const r = N.lerAgenda($('#ag-txt').value); if (!r.itens.length) { $('#ag-res').textContent = 'Não achei nenhuma linha válida.'; return; } RT.agenda.itens.push(...r.itens); await guardar(); $('#ag-txt').value = ''; aplicar(true); renderAgenda(); $('#ag-res').textContent = r.itens.length + ' agendamento(s) importado(s).'; }
      else if (b.id === 'agc-salvar') await cadastrarAg();
      else if (b.dataset.agcTipo) { RT.agenda.form.tipo = b.dataset.agcTipo; renderAgenda(); const c = $('#agc-valor'); if (c) c.focus(); }
      else if (b.dataset.agBuscar) { b.disabled = true; b.textContent = 'buscando…'; await completarPendentes(b.dataset.agBuscar); }
      else if (b.id === 'ag-passados') { const hj = hoje(), n = RT.agenda.itens.filter(x => x.data && x.data < hj).length; if (!n) { U.toast('Nenhum agendamento passou.'); return; } if (!(await U.confirmar('Excluir os que já passaram?', n + ' agendamento(s) com data anterior a hoje saem da lista.', 'Excluir'))) return; RT.agenda.itens = RT.agenda.itens.filter(x => !(x.data && x.data < hj)); await guardar(); renderAgenda(); U.toast(n + ' agendamento(s) excluído(s).'); }
      else if (b.id === 'ag-hs-bt') $('#ag-hs-arq').click();
      else if (b.id === 'ag-aplicar') aplicar(false);
      else if (b.dataset.agRm) { RT.agenda.itens = RT.agenda.itens.filter(x => x.id !== b.dataset.agRm); await guardar(); renderAgenda(); }
      else if (b.dataset.agVolta) A().mutar('voltar para a rota', () => N.tirarStatus(o, [b.dataset.agVolta], true));
    });
    $('#t-diverg').addEventListener('click', e => { const b = e.target.closest('[data-dv-volta]'); if (b) A().mutar('divergência resolvida', () => N.tirarStatus(S().op, [b.dataset.dvVolta], true)); });
  }
  /* aplica a lista na operação aberta (guardando o que fez para poder desfazer) */
  function aplicar(silencioso) {
    const o = S().op; if (!o) return;
    A().mutar('aplicar agendamentos', () => { RT.ultimoAplicar = N.aplicarAgenda(o, RT.agenda.itens); });
    const r = RT.ultimoAplicar; if (!silencioso || r.auto.length) toast(r.auto.length ? r.auto.length + ' nota(s) saíram da rota por serem agendamento' + (r.mesa.length ? ' (' + r.mesa.length + ' da MESA continuam na rota)' : '') + '.' : 'Nenhuma nota nova bate com os agendamentos.');
  }

  /* ---------- pop-up ao abrir o mapa: "essas notas foram tiradas por ser agendamento" ---------- */
  async function popup() {
    const o = S().op; if (!o || RT.agenda.popupAte === hoje()) return;
    const lista = o.notas.filter(n => o.status && o.status[n.id] && o.status[n.id].tipo === 'agendamento' && o.status[n.id].auto);
    if (!lista.length) return;
    const html = '<h2>Notas tiradas por serem agendamento</h2><p>Estas notas constam nos agendamentos e saíram da rota. <b>Marque as que devem VOLTAR para a rota.</b> Deixe em branco e clique OK para continuarem fora.</p>' +
      '<div style="max-height:46vh;overflow:auto;border:1px solid var(--linha);border-radius:8px"><table class="tabela"><thead><tr><th></th><th>Romaneio de origem</th><th>NF</th><th>Cliente</th><th>Cidade</th></tr></thead><tbody>' +
      lista.map((n, i) => '<tr><td><input type="checkbox" data-volta="' + i + '" aria-label="Voltar NF ' + esc(n.nf) + ' para a rota"></td><td>' + esc(n.origem) + '</td><td>' + esc(n.nf) + '</td><td>' + esc(n.cliente) + '</td><td>' + esc(n.cidade) + '/' + esc(n.uf) + '</td></tr>').join('') + '</tbody></table></div>' +
      '<div class="botoes" style="align-items:center;justify-content:space-between"><label style="display:flex;gap:6px;align-items:center;font-size:.85rem"><input type="checkbox" id="pp-nao"> Não mostrar mais hoje</label><button class="btn pri" data-s>OK</button></div>';
    const r = await U.modal(html, (f, fechar) => { f.querySelector('.modal').style.maxWidth = '860px'; f.querySelector('[data-s]').onclick = () => fechar({ voltar: $$('[data-volta]:checked', f).map(c => lista[+c.dataset.volta].id), nao: f.querySelector('#pp-nao').checked }); });
    if (!r) return;
    if (r.nao) { RT.agenda.popupAte = hoje(); await guardar(); }
    if (r.voltar.length) { A().mutar('notas de agendamento voltaram', () => N.tirarStatus(o, r.voltar, true)); toast(r.voltar.length + ' nota(s) voltaram para a rota.'); }
  }
  function contadores() {
    const o = S().op, c = { a: 0, d: 0 };
    if (o && o.status) for (const id in o.status) { if (o.status[id].tipo === 'agendamento') c.a++; else c.d++; }
    for (const [id, k] of [['#qt-ag', c.a], ['#qt-dv', c.d]]) { const e = $(id); if (e) { e.textContent = String(k); e.hidden = !k; } }
  }
  RT.sit = { bipar, sugerirCidades, trocarCidade, abrirBusca, alternarBusca, ciclarOrdem, carregar, guardar, popup, contadores, aplicar, ligar() { ligarBusca(); ligarAbas(); }, render(t) { if (t === 'agenda') renderAgenda(); else if (t === 'diverg') renderDiverg(); }, renderBusca };
})(typeof window !== 'undefined' ? window : globalThis);
