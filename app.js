/* Health Route · aplicação (telas, estado, gravação). */
(function () {
  'use strict';
  const { N, U, DB } = RT;
  const { $, $$, esc, toast } = U;
  const VERSAO = '1.25.0';
  const cmp = (a, b) => String(a).localeCompare(String(b), 'pt-BR');
  const m$ = N.fmtMoeda, i$ = N.fmtInt, kg$ = p => N.fmtPeso(p).replace(/,000$/, '').replace(/(,\d*?)0+$/, '$1');

  const S = RT.S = {
    op: null, idx: null, res: null, carroAtivo: null,
    cidadeAberta: null, ordemCar: 'nome', janFoco: null, janExt: new Set(), ordPrev: new Map(), ordOp: null, draft: new Set(), draft0: new Set(), expand: new Set(), ordemCli: 'nome',
    hist: [], mapa: null, precisaEnquadrar: true, lote: null, destino: 'atual',
    nf: { q: '', carro: '', origem: '', ord: 'nf', dir: 1 },
    canal: null, ext: null, parede: false, modoMapa: /[?&]mapa=1/.test(location.search), soGeo: /[?&]geo=1/.test(location.search),
    fila: Promise.resolve(), ultimoSalvo: null, ultimoBackup: null, pend: { q: '', uf: '', ordem: 'nome', mostrarTodas: false, expand: new Set() }
  };

  /* ================= estado, histórico e gravação ================= */
  function reindexar() {
    if (!S.op) { S.idx = null; S.res = null; return; }
    S.idx = N.indexar(S.op); S.res = N.resumo(S.op, S.idx);
    /* som: uma cidade que acabou de ficar com TODAS as notas em veículos (não toca ao abrir a operação) */
    const comp = new Set(S.res.cidades.filter(c => !c.fora && c.estado === 'completa').map(c => c.cidade.key));
    if (S.compOp === S.op.id && S.comp && !S.modoMapa) { for (const k of comp) if (!S.comp.has(k)) { U.som('ok'); break; } }
    S.comp = comp; S.compOp = S.op.id;
    if (S.ordOp !== S.op.id) { S.veicAbertos = new Set(U.pref.ler('veic:' + S.op.id, []).filter(id => S.op.carros.some(c => c.id === id))); S.ordPrev = new Map(S.op.carros.map(c => [c.id, new Set(c.cidades)])); S.ordOp = S.op.id; }   // ponto de partida da ordem automática
  }
  const carroPorId = id => (S.op ? S.op.carros.find(c => c.id === id) : null) || null;
  const nomeId = id => { const c = carroPorId(id); return c ? N.rotuloCarro(c) : 'Veículo ?'; };
  const corDe = id => { const c = carroPorId(id); return c ? c.cor : '#888'; };

  const NO_HIST = ['atrib', 'carros', 'proxCarro', 'status', 'agIgnorar', 'naoVai', 'base', 'prioridade', 'verificar', 'reent'];
  const foto = () => { const o = {}; for (const k of NO_HIST) o[k] = S.op[k] || (k === 'carros' ? [] : k === 'proxCarro' ? 1 : {}); return JSON.stringify(o); };
  function empurrarHist(rotulo) {
    const h = { rotulo, antes: foto(), depois: null }; S.hist.push(h);
    if (S.hist.length > 60) S.hist.shift();
    return h;
  }
  function mutar(rotulo, fn) {
    if (RT.col && RT.col._snapOp !== S.op.id) RT.col.snapshot();   // coletas: guarda como estava ANTES da mudança
    const h = empurrarHist(rotulo); fn(); S.op.rev++;
    reindexar(); if (otimizarOrdens()) reindexar(); h.depois = foto(); salvar(); atualizarTudo();
    if (RT.col) RT.col.verificar();
  }
  function desfazer() {
    if (!S.op) return;
    const h = S.hist.pop();
    if (!h) { toast('Não há nada para desfazer.'); return; }
    const s = N.desfazer3(JSON.parse(foto()), JSON.parse(h.antes), JSON.parse(h.depois || foto()));
    for (const k of NO_HIST) S.op[k] = s[k]; S.op.rev++;
    for (const id in S.op.atrib) if (!S.op.carros.some(c => c.id === S.op.atrib[id])) delete S.op.atrib[id];
    N.reorganizarCidades(S.op, N.indexar(S.op));
    if (!carroPorId(S.carroAtivo)) S.carroAtivo = S.op.carros.length ? S.op.carros[0].id : null;
    S.ordOp = null; reindexar(); for (const x of S.cidJan.values()) resetDraftMantendoMarcas(x); salvar(); atualizarTudo(); if (RT.col) RT.col.snapshot();
    toast('Desfeito: ' + h.rotulo);
  }

  function statusSalvo(tipo, msg) {
    const el = $('#r-salvo'), box = el.parentElement;
    box.classList.toggle('erro', tipo === 'erro');
    const fe = $('#faixa-erro');
    if (tipo === 'ok') {
      el.textContent = 'Salvo às ' + S.ultimoSalvo.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      fe.hidden = true;
    } else if (tipo === 'salvando') el.textContent = 'Salvando…';
    else if (tipo === 'sem') el.textContent = 'Sem operação aberta';
    else {
      el.textContent = 'NÃO salvou';
      fe.hidden = false;
      fe.textContent = '⚠ Não consegui salvar neste navegador: ' + msg + ' — baixe uma cópia (Importar XML → Operações guardadas) para não perder o trabalho.';
    }
  }
  function salvar() {
    if (!S.op || S.modoMapa) return Promise.resolve();
    if (!DB.db) { statusSalvo('erro', DB.erro || 'banco indisponível'); return Promise.resolve(); }
    statusSalvo('salvando'); S.sujo = true;
    const copia = structuredClone(S.op);
    S.fila = S.fila
      .then(() => DB.put('ops', copia))
      .then(() => DB.put('meta', { k: 'ativa', id: copia.id }))
      .then(() => { S.ultimoSalvo = new Date(); S.sujo = false; statusSalvo('ok'); enviar({ t: 'op', id: copia.id, rev: copia.rev }); if (RT.sync) RT.sync.mudou(); })
      .catch(e => statusSalvo('erro', (e && e.message) || String(e)));
    return S.fila;
  }
  /* botão Salvar (igual ao do Health Search): grava agora, espera terminar e deixa cópia de segurança */
  async function salvarAgora() {
    if (!S.op) { toast('Não há operação aberta para salvar.'); return; }
    const b = $('#bt-salvar'); if (b) { b.disabled = true; b.textContent = 'Salvando…'; }
    try {
      await salvar(); await S.fila;
      if (S.sujo || !(await backup(S.op, 'Salvar'))) { toast('⚠ Não consegui salvar. Baixe uma cópia em Importar XML → Operações guardadas.'); return; }
      toast('✔ Salvo às ' + new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) + ' (com cópia de segurança).');
    } finally { if (b) { b.disabled = false; b.textContent = 'Salvar'; } }
  }
  /* botão direito no Salvar: versões salvas desta operação (como no Health Search) */
  async function versoesSalvas() {
    if (!S.op) { toast('Não há operação aberta.'); return; }
    let l = []; try { l = (await DB.todos('bk')).filter(b => b.opId === S.op.id).sort((x, y) => y.quando.localeCompare(x.quando)); } catch (e) { /* ok */ }
    const html = '<h2>Versões salvas</h2><p class="sub" style="margin:0 0 10px">Cópias desta operação (as últimas 30). “Restaurar” abre a versão como uma operação nova, sem apagar a atual.</p><div style="max-height:50vh;overflow:auto">' +
      (l.length ? l.map(b => '<div class="op-card"><div class="nome"><b>' + new Date(b.quando).toLocaleString('pt-BR') + '</b><small>' + esc(b.motivo) + ' · ' + b.op.notas.length + ' notas</small></div><button class="btn mini" data-bk-rest="' + b.k + '">Restaurar</button></div>').join('') : '<p class="dica">Ainda não há versões. Clique em Salvar para criar a primeira.</p>') + '</div><div class="botoes"><button class="btn pri" data-s>Fechar</button></div>';
    U.modal(html, (f, fechar) => {
      f.querySelector('[data-s]').onclick = () => fechar(true);
      f.addEventListener('click', async e => { const r = e.target.closest('[data-bk-rest]'); if (!r) return; const x = await DB.get('bk', +r.dataset.bkRest); if (x) { try { await restaurarObjeto(x.op, ' (restaurada)'); fechar(true); } catch (er) { toast('⚠ ' + er.message); } } });
    });
  }
  window.addEventListener('beforeunload', e => { if (window.__hsRecarregando) return; if (S.sujo || (DB.erro && S.op)) { e.preventDefault(); e.returnValue = ''; } });
  /* menu lateral que esconde, e instalar o aplicativo */
  /* tablet: legenda e caixa dos botões do mapa se escondem por uma seta (prefs legOculta / chipsOculta) */
  function ligarSetasTablet() {
    const area = document.getElementById('mapa-area'), bl = document.getElementById('bt-leg-seta'), bc = document.getElementById('bt-chips-seta'); if (!area || !bl || !bc) return;
    const par = (btn, cls, pref, textoMostrar, textoEsconder, setaOculta, setaVisivel) => {
      const aplicar = (oculta, grava) => { area.classList.toggle(cls, oculta); btn.textContent = oculta ? setaOculta : setaVisivel; btn.setAttribute('aria-expanded', String(!oculta)); btn.setAttribute('aria-label', oculta ? textoMostrar : textoEsconder); if (grava) U.pref.gravar(pref, oculta); };
      pref = S.modoMapa ? pref + 'Mapa' : pref;   /* cada tela (principal e janela do mapa) lembra a sua */
      btn.onclick = () => aplicar(!area.classList.contains(cls), true); aplicar(!!U.pref.ler(pref, false), false);
    };
    par(bl, 'leg-oculta', 'legOculta', 'Mostrar a legenda do mapa', 'Esconder a legenda do mapa', '›', '‹');
    par(bc, 'chips-oculta', 'chipsOculta', 'Mostrar a caixa de botões do mapa', 'Esconder a caixa de botões do mapa', '‹', '›');
    /* setas COLADAS nas caixas: a caixa encosta no limite da tela e a seta fica na borda de dentro dela, na altura do meio; escondida, a seta fica no limite da tela */
    const leg = document.getElementById('legenda'), chips = area.querySelector('.mapa-chips');
    const pos = () => {
      const ar = area.getBoundingClientRect();
      const um = (btn, box, lado, cls) => {
        const oculta = area.classList.contains(cls) || !box || !box.offsetWidth; const r = !oculta && box.getBoundingClientRect();
        btn.style.top = btn.style.bottom = btn.style.left = btn.style.right = '';
        if (!r) { btn.style.bottom = (lado === 'e' ? 12 : 170) + 'px'; btn.style[lado === 'e' ? 'left' : 'right'] = '0px'; return; }
        btn.style.top = Math.round(r.top - ar.top + r.height / 2 - btn.offsetHeight / 2) + 'px';
        if (lado === 'e') btn.style.left = Math.round(r.right - ar.left) + 'px'; else btn.style.right = Math.round(ar.right - r.left) + 'px';
      };
      um(bl, leg, 'e', 'leg-oculta'); um(bc, chips, 'd', 'chips-oculta');
    };
    [bl, bc].forEach(b => b.addEventListener('click', () => setTimeout(pos, 0)));
    window.addEventListener('resize', () => setTimeout(pos, 50)); setInterval(pos, 1000); setTimeout(pos, 0);
    if (typeof ResizeObserver === 'function') { const ro = new ResizeObserver(pos); leg && ro.observe(leg); chips && ro.observe(chips); }
  }
  /* BARRA DE CIMA: (1) cada botão pode ser desligado em Configurações (some, o atalho continua); (2) seta branca esconde a barra toda; (3) busca de cidade vira janelinha quando o campo está escondido */
  const BARRA_BTS = [['bt-novo-carro', '+ Carro'], ['bt-novo-van', '+ Van'], ['bt-novo-caminhao', '+ Caminhão'], ['campo-cidade', 'Buscar cidade (Ctrl+C abre uma janelinha)'], ['bt-busca', 'Buscar nota (Ctrl+L abre a janela)'], ['bt-turno', 'Final de Turno'], ['bt-ver-km', 'KM'], ['bt-ver-pend', 'Pendentes'], ['bt-ver-rom', 'Romaneios'], ['bt-avisos', 'Reentregas'], ['bt-sync', 'Sincronização'], ['bt-ver-carros', 'Rotas'], ['bt-ver-bloco', 'Bloco de notas (Ctrl+N)'], ['bt-ver-mus', '♪ Música'], ['bt-enquadrar', 'Enquadrar'], ['bt-mapa-fora', 'Mapa em outra tela'], ['bt-parede-cor', 'Cor de fundo da tela das janelas']];
  const barraEl = id => id === 'campo-cidade' ? document.querySelector('.barra-carros .campo-cidade') : document.getElementById(id);
  function aplicarBarraBotoes() {
    const ocultos = U.pref.ler('barraBtOcultos', []); const lista = Array.isArray(ocultos) ? ocultos : [];
    for (const [id] of BARRA_BTS) { const e = barraEl(id); if (e) e.classList.toggle('bt-oculto', lista.includes(id)); }
  }
  function renderCfgBarra() {
    const box = document.getElementById('cfg-barra-lista'); if (!box) return;
    const ocultos = U.pref.ler('barraBtOcultos', []), lista = Array.isArray(ocultos) ? ocultos : [];
    box.innerHTML = BARRA_BTS.map(([id, nome]) => '<label><input type="checkbox" data-bt="' + id + '"' + (lista.includes(id) ? '' : ' checked') + '> <span>' + esc(nome) + '</span></label>').join('');
  }
  function ligarBarraTopo() {
    const t = document.getElementById('t-rotas'), seta = document.getElementById('bt-barra-seta'); if (!t || !seta) return;
    const aplicar = (oculta, grava) => { t.classList.toggle('barra-oculta', oculta); seta.textContent = oculta ? '▼' : '▲'; seta.setAttribute('aria-expanded', String(!oculta)); seta.setAttribute('aria-label', oculta ? 'Mostrar a barra de botões' : 'Esconder a barra de botões'); if (!oculta) t.classList.remove('busca-aberta'); if (grava) U.pref.gravar('barraOculta', oculta); };
    seta.onclick = () => aplicar(!t.classList.contains('barra-oculta'), true);
    aplicar(!!U.pref.ler('barraOculta', false), false); aplicarBarraBotoes(); renderCfgBarra();
    const box = document.getElementById('cfg-barra-lista');
    box.addEventListener('change', e => { const c = e.target.closest('[data-bt]'); if (!c) return; const set = new Set(U.pref.ler('barraBtOcultos', []) || []); c.checked ? set.delete(c.dataset.bt) : set.add(c.dataset.bt); U.pref.gravar('barraBtOcultos', [...set]); aplicarBarraBotoes(); });
    document.getElementById('cfg-barra-todos').onclick = () => { U.pref.gravar('barraBtOcultos', []); aplicarBarraBotoes(); renderCfgBarra(); toast('Todos os botões da barra voltaram.'); };
  }
  /* Ctrl+C: vai para "Buscar cidade". Se o campo está escondido (barra recolhida ou botão desligado), abre como janelinha no alto da tela */
  function abrirBuscaCidade() {
    const t = document.getElementById('t-rotas'), bc = document.getElementById('busca-cidade'), cc = document.querySelector('.barra-carros .campo-cidade'); if (!bc || !cc) return;
    t.classList.remove('busca-aberta');
    if (t.classList.contains('barra-oculta') || cc.classList.contains('bt-oculto')) t.classList.add('busca-aberta');
    bc.focus(); bc.select();
  }
  function ligarLateral() {
    const app = $('#app'), seta = $('#bt-rail');
    const aplicar = (oculta, grava) => { app.classList.toggle('rail-oculta', oculta); seta.textContent = oculta ? '›' : '‹'; seta.setAttribute('aria-expanded', String(!oculta)); seta.setAttribute('aria-label', oculta ? 'Mostrar o menu lateral' : 'Esconder o menu lateral'); if (grava) U.pref.gravar('railOculta', oculta); setTimeout(() => { window.dispatchEvent(new Event('resize')); if (S.mapa) { S.mapa.redimensionar(); S.mapa.marcar(); } }, 60); };
    seta.onclick = () => aplicar(!app.classList.contains('rail-oculta'), true);
    aplicar(!!U.pref.ler('railOculta', false), false); ligarSetasTablet(); ligarBarraTopo();
    const bs = $('#bt-salvar'); bs.onclick = salvarAgora; bs.oncontextmenu = e => { e.preventDefault(); versoesSalvas(); };
    setInterval(() => { bs.hidden = !(S.op && !S.modoMapa); }, 1000); bs.hidden = !(S.op && !S.modoMapa);
    let evt = null; const bi = $('#bt-instalar');
    const emApp = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    /* depois de instalado, o botão fica cinza (ninguém instala de novo) */
    const marcarBotao = () => { const ja = emApp() || U.pref.ler('instalado', false) === true; bi.disabled = ja; bi.textContent = ja ? '✓ Já instalado neste aparelho' : '⬇ Instalar aplicativo'; bi.classList.toggle('pri', !ja); };
    if (emApp()) U.pref.gravar('instalado', true);
    marcarBotao();
    window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); evt = e; U.pref.gravar('instalado', false); marcarBotao(); });   // o navegador voltou a oferecer: não está instalado
    window.addEventListener('appinstalled', () => { U.pref.gravar('instalado', true); marcarBotao(); toast('Health Log. instalado.'); });
    bi.onclick = async () => {
      if (bi.disabled) return;
      if (evt) { evt.prompt(); try { await evt.userChoice; } catch (er) { /* ok */ } evt = null; return; }
      U.modal('<h2>Instalar o Health Log.</h2><p><b>Computador (Chrome ou Edge):</b> clique no ícone de instalar (um monitor com seta) no fim da barra de endereço, ou no menu ⋮ → “Instalar Health Log.”. O ícone vai para a área de trabalho.</p><p><b>iPhone / iPad (Safari):</b> botão Compartilhar → “Adicionar à Tela de Início”.</p><p><b>Android (Chrome):</b> menu ⋮ → “Instalar aplicativo”.</p><div class="botoes"><button class="btn pri" data-s>Entendi</button></div>', (f, fechar) => { f.querySelector('[data-s]').onclick = () => fechar(true); });
    };
  }
  /* cópia de segurança ANTES de qualquer coisa destrutiva. Se não conseguir guardar, quem chamou aborta. */
  async function backup(op, motivo) {
    try {
      await DB.put('bk', { opId: op.id, nome: op.nome, quando: new Date().toISOString(), motivo, rev: op.rev, op: structuredClone(op) });
      S.ultimoBackup = new Date();
      const todos = (await DB.todos('bk')).filter(b => b.opId === op.id).sort((a, b) => a.k - b.k);
      for (const velho of todos.slice(0, Math.max(0, todos.length - 30))) await DB.apagar('bk', velho.k);
      return true;
    } catch (e) { toast('⚠ Não consegui guardar a cópia de segurança: ' + ((e && e.message) || e)); return false; }
  }

  /* ================= navegação ================= */
  let tela = 'rotas';
  function irPara(t) {
    { const pf = $('#pop-focar'); if (pf) pf.style.display = (t === 'rotas' || t === 'mural') ? '' : 'none'; }   // o pop-up do focar só aparece junto do mapa
    if (t === 'mural') { muralAbrir(); return; }
    if (t === 'importar') t = 'xmls'; // o Importar XML mora dentro de "XMLs e Romaneios"
    tela = t;
    for (const sec of document.querySelectorAll('.tela')) sec.hidden = sec.id !== 't-' + t;   // (so ESTA janela: o $$ tambem enxerga a segunda tela)
    for (const b of document.querySelectorAll('.nav button')) { if (b.dataset.tela === 'mural') continue; if (b.dataset.tela === t) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
    $('#principal').classList.toggle('cheio', t === 'rotas');
    if (t === 'rotas' && RT.pronto) setTimeout(() => RT.sit && RT.sit.popup(), 60);
    if (t === 'rotas') requestAnimationFrame(() => { S.mapa.redimensionar(); if (S.precisaEnquadrar && S.op) { ajustarPadMapa(); S.mapa.enquadrar(); S.precisaEnquadrar = false; } S.mapa.marcar(); });
    else fecharCidade(true);
    renderTelaAtual();
  }
  function renderTelaAtual() {
    if (tela === 'notas') renderNotas();
    else if (tela === 'folha') renderFolha();
    else if (tela === 'relatorios') RT.relatorios.render();
    else if (tela === 'config') renderConfig();
    else if (tela === 'xmls') { RT.rom.render(tela); renderLote(); renderOps(); renderBk(); RT.bip && RT.bip.render(); }
    else if (tela === 'cadastros') { RT.rom.render(tela); RT.agr.render(); }
    else if (tela === 'manual') { RT.man.ligar(); RT.man.render(); }
    else if (tela === 'agenda' || tela === 'diverg') RT.sit.render(tela);
    else if (tela === 'avisos') { RT.avisos.ligar(); RT.avisos.render(); }
    else if (tela === 'volumetria') { RT.volu.ligar(); RT.volu.render(); }
    else if (tela === 'paradas') { RT.parad.ligar(); RT.parad.render(); }
    else if (tela === 'base') { RT.baseRel.ligar(); RT.baseRel.render(); }
    else if (tela === 'geo') { renderGeo(); RT.fer.atualizar(false); if (!document.activeElement || /^(BODY|BUTTON)$/.test(document.activeElement.tagName)) setTimeout(() => { const q = $('#geo-q'); if (q && tela === 'geo' && !matchMedia('(pointer:coarse)').matches) q.focus(); }, 60); requestAnimationFrame(() => { if (S.geo.mapa) { S.geo.mapa.redimensionar(); if (!S.geo.enq) { S.geo.enq = true; geoEnquadrarTudo(); } S.geo.mapa.marcar(); } }); }
  }
  function atualizarTudo() {
    if (S.parede || document.documentElement.classList.contains('tem-ext')) atualizarBotoesExt();
    desenharFocar(); renderRail(); renderCarros(); atualizarMapa(); renderPend(); renderJanCidade(); renderJanCarros(); RT.romj && RT.romj.render(); RT.agj && RT.agj.render(); RT.endj && RT.endj.atualizar(); RT.kmj && RT.kmj.render(); RT.rom && RT.rom.badge(); RT.sit && (RT.sit.contadores(), (() => { const jb = $('#jan-busca'); return jb && !jb.hidden && RT.sit.renderBusca(); })());
    if (tela !== 'rotas') renderTelaAtual();
    if (!$('#mural').hidden) renderMural();
  }

  /* ================= trilho lateral ================= */
  function renderRail() {
    const r = S.res, op = S.op;
    $('#r-op').textContent = op ? op.nome : '—';
    $('#r-nf').textContent = r ? i$(r.tot.notas) : '0';
    $('#r-vol').textContent = r ? i$(r.tot.vol) : '0';
    $('#r-aloc').textContent = r ? r.pctAloc + '%' : '0%';
    $('#r-car').textContent = op ? String(N.contarCarros(op)) : '0';
    const pend = r ? r.cont.pendente + r.cont.parcial : 0;
    const q = $('#qt-pend'); q.textContent = String(pend); q.hidden = !pend;
    const qn = $('#qt-notas'); qn.textContent = r ? i$(r.tot.notas) : '0'; qn.hidden = !r || !r.tot.notas;
  }

  /* ================= carros ================= */
  function renderCarros() {
    if (S.modoMapa) return;
    const op = S.op;
    if (!op) { $('#faixa-carro').innerHTML = '<span>Abra uma operação para montar as rotas.</span>'; return; }
    const f = $('#faixa-carro'), rc = S.res.carros.find(x => x.carro.id === S.carroAtivo);
    if (!op.carros.length) f.innerHTML = '<span>Nenhum carro ainda. Clique em <b>+ Carro</b> (ou direto numa cidade) para começar.</span>';
    else if (rc) {
      f.style.setProperty('--cor', rc.carro.cor);
      f.innerHTML = '<span><i class="bolinha"></i><b>' + esc(N.rotuloCarro(rc.carro)) + '</b></span>' +
        '<span><b>' + rc.cidades.length + '</b> cidade(s)</span><span><b>' + rc.paradas + '</b> paradas</span><span><b>' + i$(rc.vol) + '</b> volumes</span>' +
        '<span><b>' + m$(rc.valor) + '</b></span><span>peso <b>' + N.fmtPeso(rc.peso) + '</b> kg</span>' + (kmTxt(kmDe(rc.carro)) ? '<span title="Distância pelas rodovias, de cidade em cidade, saindo da base e voltando a ela. Estimativa: sem trânsito e sem o percurso dentro das cidades.">' + kmTxt(kmDe(rc.carro), true).replace('≈ ', '≈ <b class="km">').replace(' km', ' km</b>') + '</span>' : '') +
        '<span class="rota-cad">' + (S.mapa.base && S.mapa.mostrarBase ? '<span class="no-base">' + esc((S.mapa.base.sigla || 'BASE')) + '</span>' : '') + rc.cidades.map((c, i) => (i || (S.mapa.base && S.mapa.mostrarBase) ? '<i class="seta">›</i>' : '') + '<button type="button" class="cid-chip" style="--cor:' + rc.carro.cor + '" data-cid="' + esc(c.key) + '"><b>' + (i + 1) + '</b>' + esc(c.nome) + '</button>').join('') + '</span>';
    }
  }
  /* ---------- Ctrl+F: "focar" num veículo ----------
     Pop-up com um quadradinho por veículo (número e cor). Clicar (ou digitar o número) escolhe o veículo,
     vai para o mapa e dá zoom na rota dele. Vale com qualquer janela aberta. */
  const corTexto = c => { const m = /^#([0-9a-f]{6})$/i.exec(c); if (!m) return '#fff'; const n = parseInt(m[1], 16), l = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)); return l > 165 ? '#10242a' : '#fff'; };
  function focarVeiculo(id) {
    const rc = S.res && S.res.carros.find(x => x.carro.id === id); if (!rc) return;
    if (tela !== 'rotas') irPara('rotas');
    selecionarCarro(id); S.mapa.setAtivo(id);
    const seq = seqDoVeiculo(rc.carro), pts = seq.map(c => ({ lat: c.lat, lon: c.lon }));
    if (!rc.carro.cidades.length || !pts.length) { toast(N.rotuloCarro(rc.carro) + ' ainda não tem cidades na rota.'); return; }
    for (const [a, b] of pernasDe(seq, true)) { const p = S.mapa.pernas.get(RT.vias.chave(a, b)); if (p && p.w) for (let i = 0; i < p.w.length; i += 2) pts.push(mercatorParaLatLon(p.w[i], p.w[i + 1])); }   // a estrada também entra (ela pode se afastar das cidades)
    ajustarPadMapa(); S.mapa.enquadrarPontos(pts, 70); S.mapa.marcar();
    enviar({ t: 'foco', id, pts });                                                                        // o mapa em outra tela (segundo monitor) também foca
    toast('Focando em ' + N.rotuloCarro(rc.carro) + ' · ' + rc.carro.cidades.length + ' cidade(s)' + (kmTxt(kmDe(rc.carro)) ? ' · ' + kmTxt(kmDe(rc.carro)) : ''));
  }
  const mercatorParaLatLon = (x, y) => ({ lon: x, lat: (2 * Math.atan(Math.exp(-y * Math.PI / 180)) - Math.PI / 2) * 180 / Math.PI });
  /* O pop-up fica na tela (móvel) até você fechar no ✕ ou apertar Ctrl+F de novo; acompanha os veículos que forem criados/alterados. */
  function fecharFocar() {
    const p = $('#pop-focar'); if (p) p.remove(); document.removeEventListener('keydown', teclaFocar, true);
    if (S.janExt.delete('focar')) { try { if (S.ext && !S.ext.closed) S.ext.document.removeEventListener('keydown', teclaFocar, true); } catch (e) { /* ok */ } U.pref.gravar('janExt', [...S.janExt]); }
  }
  /* o pop-up do Ctrl+F também vai para a 2ª tela (mesmo botão ⇥/⇤ das outras janelas) */
  const posFocar = (p, x, y) => { const v = p.ownerDocument.defaultView, w = p.offsetWidth, h = p.offsetHeight; p.style.transform = 'none'; p.style.left = Math.max(4, Math.min(v.innerWidth - w - 4, x)) + 'px'; p.style.top = Math.max(4, Math.min(v.innerHeight - Math.min(h, 80) - 4, y)) + 'px'; };
  /* o botão ⇥ vale SEMPRE: sem a segunda tela aberta, o clique abre o mapa na outra janela e a janela clicada vai para lá quando ele estiver pronto */
  function pedirSegundaTela(id) {
    { const l = U.pref.ler('janExt', []); if (!l.includes(id)) U.pref.gravar('janExt', [...l, id]); }
    toast('Abrindo o mapa na segunda tela… a janela vai para lá assim que ele abrir.'); abrirMapaExterno();
  }
  function focarOutraTela(paraExt) {
    const p = $('#pop-focar'); if (!p) return;
    if (paraExt) {
      if (!S.parede || !S.ext || S.ext.closed) { pedirSegundaTela('focar'); return; }
      let d; try { d = S.ext.document; } catch (e) { return; }
      ligarDocumento(d); const el = d.adoptNode(p); el.classList.add('na-ext'); d.body.appendChild(el); S.janExt.add('focar'); d.documentElement.classList.add('tem-ext');
      d.addEventListener('keydown', teclaFocar, true);
      const ts = U.pref.ler('tam:ext:focar', null), ps = U.pref.ler('pos:ext:focar', null), v = d.defaultView;
      if (ts && isFinite(ts.w) && isFinite(ts.h)) { el.style.width = Math.min(v.innerWidth - 8, Math.max(240, ts.w)) + 'px'; el.style.height = Math.min(v.innerHeight - 8, Math.max(150, ts.h)) + 'px'; }
      if (ps && isFinite(ps.x) && isFinite(ps.y)) posFocar(el, ps.x, ps.y); else { el.style.transform = ''; el.style.left = '50%'; el.style.top = '18%'; }
    } else {
      try { if (S.ext && !S.ext.closed) S.ext.document.removeEventListener('keydown', teclaFocar, true); } catch (e) { /* ok */ }
      const el = document.adoptNode(p); el.classList.remove('na-ext'); document.body.appendChild(el); S.janExt.delete('focar'); document.addEventListener('keydown', teclaFocar, true);
      const ts = U.pref.ler('tam:focar', null), ps = U.pref.ler('pos:focar', null);
      if (ts && isFinite(ts.w) && isFinite(ts.h)) { el.style.width = Math.min(innerWidth - 8, Math.max(240, ts.w)) + 'px'; el.style.height = Math.min(innerHeight - 8, Math.max(150, ts.h)) + 'px'; } else { el.style.width = ''; el.style.height = ''; }
      if (ps && isFinite(ps.x) && isFinite(ps.y)) posFocar(el, ps.x, ps.y); else { el.style.transform = ''; el.style.left = '50%'; el.style.top = '18%'; }
    }
    U.pref.gravar('janExt', [...S.janExt]); atualizarBotoesExt();
  }
  function teclaFocar(e) {   // com o pop-up aberto: número = Carro · Ctrl+número = Van · Alt+número = Caminhão (o cursor não pode estar num campo de texto)
    const p = $('#pop-focar'), ae = (e.target && e.target.ownerDocument || document).activeElement; if (!p || e.metaKey || e.shiftKey || !/^\d$/.test(e.key) && !/^Digit\d$/.test(e.code || '')) return;
    if (ae && (/^(TEXTAREA|SELECT)$/.test(ae.tagName) || (ae.tagName === 'INPUT' && !/^(checkbox|radio|button)$/.test(ae.type)) || ae.isContentEditable)) return;   // digitando num campo: o número é do campo
    if (e.ctrlKey && e.altKey) return;
    const tipo = e.ctrlKey ? 'van' : e.altKey ? 'caminhao' : 'carro', n = /^\d$/.test(e.key) ? e.key : String(e.code).slice(5);
    const b = p.querySelector('[data-foco-n="' + n + '"][data-foco-t="' + tipo + '"]'); if (b) { e.preventDefault(); e.stopPropagation(); b.click(); }
  }
  function desenharFocar() {
    const p = $('#pop-focar'); if (!p) return; const g = p.querySelector('.pf-grade'), carros = S.res ? S.res.carros : [];
    g.innerHTML = carros.length ? carros.map(rc => { const c = rc.carro; return '<button type="button" class="pf-q' + (c.id === S.carroAtivo ? ' ativo' : '') + (c.cidades.length ? '' : ' vazio') + '" data-foco="' + c.id + '" data-foco-n="' + c.numero + '"' + (c.rota ? ' data-rota="' + c.rota + '"' : '') + ' data-foco-t="' + (c.tipo || 'carro') + '" style="--cor:' + esc(c.cor) + ';--txt:' + corTexto(c.cor) + '" title="' + esc(N.rotuloCarro(c)) + (c.cidades.length ? '' : ' (sem rota ainda)') + '"><b>' + c.numero + '</b><small>' + esc(c.tipo === 'van' ? 'Van' : c.tipo === 'caminhao' ? 'Caminhão' : 'Carro') + '</small>' + (c.motorista ? '<em>' + esc(c.motorista) + '</em>' : '') + '</button>'; }).join('')
      : '<p class="pf-vazio">Ainda não há veículos. Use + Carro, + Van ou + Caminhão: eles aparecem aqui.</p>';
  }
  /* menu do botão direito na janela Focar */
  function menuFocar(p, id, x, y) {
    const c = carroPorId(id); if (!c) return;
    const d = p.ownerDocument, velho = d.getElementById('pf-menu'); if (velho) velho.remove();
    const m = d.createElement('div'); m.id = 'pf-menu'; m.className = 'pf-menu'; m.setAttribute('role', 'menu');
    m.innerHTML = '<div class="pm-t" style="--cor:' + esc(c.cor) + '">' + esc(N.rotuloCarro(c)) + '</div>' +
      '<button type="button" role="menuitem" data-pm="abrir">🔎 Abrir rota <small>(pisca em Rotas)</small></button>' +
      '<button type="button" role="menuitem" data-pm="nome">✏️ Editar nome</button><div class="pm-sub" data-pm-nome hidden><input class="filtro" maxlength="40" aria-label="Novo nome" placeholder="Nome do motorista"><button type="button" class="btn pri mini" data-pm="nome-ok">Salvar</button></div>' +
      '<button type="button" role="menuitem" data-pm="cor">🎨 Trocar cor</button><div class="pm-sub pm-cores" data-pm-cor hidden>' + gruposCor(k => '<button type="button" class="ec-cor" data-pm-k="' + k + '" style="--c:' + k + ';background:' + k + '" aria-label="Cor ' + k + '"></button>') + '</div>' +
      '<button type="button" role="menuitem" class="pm-vm" data-pm="del">🗑 Deletar rota</button>';
    p.appendChild(m);
    const r = p.getBoundingClientRect(), z = parseFloat(p.style.getPropertyValue('--z')) || 1;
    m.style.left = Math.max(4, Math.min(x - r.left, r.width - 190 * z) / z) + 'px'; m.style.top = Math.max(4, Math.min(y - r.top, r.height - 60 * z) / z) + 'px';
    const fechar = () => { m.remove(); d.removeEventListener('mousedown', fora, true); d.removeEventListener('keydown', tecla, true); };
    const fora = ev => { if (!m.contains(ev.target)) fechar(); }, tecla = ev => { if (ev.key === 'Escape') { ev.stopPropagation(); fechar(); } };
    d.addEventListener('mousedown', fora, true); d.addEventListener('keydown', tecla, true);
    const salvarNome = () => { const v = m.querySelector('input').value.trim().slice(0, 40); fechar(); mutar('nome ' + N.rotuloCarro(c), () => { c.motorista = v; N.copiarParaPar(S.op, c); }); desenharFocar(); };
    m.addEventListener('click', async ev => {
      const k = ev.target.closest('[data-pm-k]');
      if (k) { fechar(); mutar('cor ' + N.rotuloCarro(c), () => { c.cor = k.dataset.pmK; }); desenharFocar(); return; }
      const b = ev.target.closest('[data-pm]'); if (!b) return; const a = b.dataset.pm;
      if (a === 'abrir') { fechar(); abrirRotaPiscando(id); }
      else if (a === 'nome') { const s = m.querySelector('[data-pm-nome]'); s.hidden = !s.hidden; m.querySelector('[data-pm-cor]').hidden = true; const i = m.querySelector('input'); i.value = c.motorista || ''; i.focus(); i.select(); }
      else if (a === 'nome-ok') salvarNome();
      else if (a === 'cor') { const s = m.querySelector('[data-pm-cor]'); s.hidden = !s.hidden; m.querySelector('[data-pm-nome]').hidden = true; }
      else if (a === 'del') { fechar(); await excluirCarro(id); desenharFocar(); }
    });
    m.querySelector('input').addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); salvarNome(); } });
  }
  /* abre a janela Rotas, leva até o cartão do veículo e faz ele PISCAR para achar fácil */
  function abrirRotaPiscando(id) {
    S.carroAtivo = id; janVer('carros', true); renderCarros(); atualizarTudo();
    setTimeout(() => {
      const el = document.querySelector('#car-corpo .vei[data-car="' + id + '"]') || (S.ext && !S.ext.closed ? S.ext.document.querySelector('#car-corpo .vei[data-car="' + id + '"]') : null);
      if (!el) { toast('Não achei a rota na janela Rotas.'); return; }
      try { el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' }); } catch (e) { /* ok */ }
      el.classList.remove('pisca'); void el.offsetWidth; el.classList.add('pisca'); setTimeout(() => el.classList.remove('pisca'), 4200);
    }, 120);
  }
  function abrirFocar() {
    if ($('#pop-focar')) { if (tela !== 'rotas') { irPara('rotas'); return; } fecharFocar(); return; }   // Ctrl+F de novo = fecha (se estava escondido noutra aba, só volta ao mapa)
    if (tela !== 'rotas') irPara('rotas');                    // o pop-up só existe junto do mapa
    if (!S.op || !S.res) { toast('Abra uma operação primeiro.'); return; }
    const p = document.createElement('div'); p.id = 'pop-focar'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Focar num veículo');
    p.innerHTML = '<div class="pf-cab"><b>Focar na rota do veículo</b><button type="button" class="jan-x" data-fx aria-label="Fechar">✕</button></div><div class="pf-grade"></div><p class="pf-dica">Clique no quadradinho ou digite o número: <b>número</b> = Carro · <b>Ctrl + número</b> = Van · <b>Alt + número</b> = Caminhão. Fica aberto até você fechar no ✕ ou apertar Ctrl+F de novo.</p>';
    p.addEventListener('contextmenu', e => {   // botão direito num veículo: Abrir rota (pisca) · Deletar · Trocar cor · Editar nome
      const b = e.target.closest('[data-foco]'); if (!b) return; e.preventDefault(); e.stopPropagation();
      menuFocar(p, +b.dataset.foco, e.clientX, e.clientY);
    });
    p.addEventListener('click', e => {
      if (e.target.closest('[data-fx]')) return fecharFocar();
      const b = e.target.closest('[data-foco]'); if (b) focarVeiculo(+b.dataset.foco);
    });
    document.body.appendChild(p); document.addEventListener('keydown', teclaFocar, true); desenharFocar();
    /* o pop-up é móvel: arraste pelo título; o lugar fica guardado (pref pos:focar) */
    const pos = (x, y) => posFocar(p, x, y);
    const tm = U.pref.ler('tam:focar', null); if (tm && isFinite(tm.w) && isFinite(tm.h)) { p.style.width = Math.min(innerWidth - 8, Math.max(240, tm.w)) + 'px'; p.style.height = Math.min(innerHeight - 8, Math.max(150, tm.h)) + 'px'; }
    if (typeof ResizeObserver === 'function') { let ini = true; new ResizeObserver(() => { if (ini) { ini = false; return; } clearTimeout(p._rt); U.escalar(p); p._rt = setTimeout(() => { if (p.isConnected) U.pref.gravar('tam:' + (p.classList.contains('na-ext') ? 'ext:' : '') + 'focar', { w: p.offsetWidth, h: p.offsetHeight }); }, 250); }).observe(p); }
    const sv = U.pref.ler('pos:focar', null); if (sv && isFinite(sv.x) && isFinite(sv.y)) pos(sv.x, sv.y);
    let d = null; const cab = p.querySelector('.pf-cab');
    cab.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; const r = p.getBoundingClientRect(); d = { dx: e.clientX - r.left, dy: e.clientY - r.top, id: e.pointerId }; cab.setPointerCapture(e.pointerId); p.classList.add('movendo'); e.preventDefault(); });
    cab.addEventListener('pointermove', e => { if (d && e.pointerId === d.id) pos(e.clientX - d.dx, e.clientY - d.dy); });
    const fim = e => { if (!d || e.pointerId !== d.id) return; d = null; p.classList.remove('movendo'); U.pref.gravar('pos:' + (p.classList.contains('na-ext') ? 'ext:' : '') + 'focar', { x: parseFloat(p.style.left), y: parseFloat(p.style.top) }); };
    cab.addEventListener('pointerup', fim); cab.addEventListener('pointercancel', fim);
    const at = p.querySelector('.pf-q.ativo') || p.querySelector('.pf-q'); if (at) at.focus();
    atualizarBotoesExt();   // botão ⇥ (segunda tela)
    if (S.parede && S.janExt.has('focar')) focarOutraTela(true);   // se estava na 2ª tela, abre lá
  }
  async function novoVeiculo(tipo) {
    if (!S.op) { toast('Importe os XMLs primeiro.'); return; }
    if (tipo === 'caminhao' && N.contarTipo(S.op, 'caminhao') >= 1) {
      const ok = await U.confirmar('Mais de um caminhão?', 'Você não possui mais de um caminhão. Tem certeza?', 'Sim', false, 'Não');
      if (!ok) return;
    }
    let novoId = null;
    mutar('novo ' + N.TIPOS[tipo].nome.toLowerCase(), () => { const c = N.novoCarro(S.op, '', tipo); S.carroAtivo = c.id; novoId = c.id; });
    /* (pedido do Tiago, v0.83.0) criar +Carro / +Van / +Caminhão NÃO abre a janela dele: ela só abre pelo botão ⧉ do veículo na lista Rotas */
  }
  function selecionarCarro(id, semJanela, forcar) {
    if (id === S.carroAtivo && !forcar) { renderJanCidade(); return; }
    if (algumDraftSujo()) toast('Marcações não concluídas foram descartadas.');
    S.carroAtivo = id; S.mapa.setAtivo(id); for (const ctx of S.cidJan.values()) resetDraft(ctx); renderCarros(); renderJanCidade();
  }
  /* ================= 2 rotas do mesmo motorista (botão direito no nome) ================= */
  const temPar = id => !!N.parDe(S.op, carroPorId(id));
  /* quem tem 2 rotas: ao receber nota, pergunta em QUAL delas; devolve o id escolhido ou null (cancelou) */
  async function perguntarRota(id) {
    const c = carroPorId(id), p = c && N.parDe(S.op, c); if (!p) return id;
    const duas = c.par ? [p, c] : [c, p];
    const botao = x => { const rc = S.res.carros.find(r => r.carro.id === x.id), cid = rc ? rc.cidades.map(k => k.nome).join(', ') : ''; return '<button type="button" class="rota-op" data-rota="' + x.id + '" style="--cor:' + esc(x.cor) + '"><b>Rota ' + x.rota + '</b><small>' + (rc && rc.notas ? rc.notas + ' nota(s) · ' + esc(cid) : 'ainda sem notas') + '</small></button>'; };
    return U.modal('<h2>Para qual rota vai?</h2><p class="sub" style="margin:0 0 10px"><b>' + esc(c.motorista || N.nomeCarro(c)) + '</b> tem 2 rotas.</p><div class="rota-ops">' + duas.map(botao).join('') + '</div><div class="botoes"><button class="btn" data-n type="button">Cancelar</button></div>', (f, fechar) => {
      f.querySelectorAll('[data-rota]').forEach(b => { b.onclick = () => fechar(+b.dataset.rota); });
      f.querySelector('[data-n]').onclick = () => fechar(null);
      f.querySelector('[data-rota="' + id + '"]').focus();
    });
  }
  /* a Rota 2 deixa de existir: notas, cidades e coletas dela voltam para a Rota 1 */
  function juntarRotas(umId, rotulo) {
    const s = N.parDe(S.op, carroPorId(umId)); if (!s) return;
    const coletas = RT.col ? RT.col.itens.filter(x => x.carro === s.id && x.data === S.op.data).map(x => x.id) : [];
    coletas.forEach(i => RT.col.levar(i, umId));
    mutar(rotulo, () => { const u = carroPorId(umId); u.cidades = N.juntarSequencia(u.cidades, s.cidades, u.ordemInteira); delete u.ordemInteira; N.alocar(S.op, S.idx, Object.keys(S.op.atrib).filter(k => S.op.atrib[k] === s.id), u.id); N.removerCarro(S.op, S.idx, s.id); if (S.carroAtivo === s.id) S.carroAtivo = u.id; });
  }
  /* quais cidades e NFs ficam em cada rota: marcado = Rota 2 */
  async function dividirRotas(id) {
    const c = carroPorId(id); if (!c) return;
    const p = N.parDe(S.op, c), um = c.par ? p : c, dois = c.par ? c : p;
    const ids = [um.id, dois && dois.id], notas = S.op.notas.filter(n => ids.includes(S.op.atrib[n.id]));
    const chaves = [...new Set([...um.cidades, ...(dois ? dois.cidades : [])])];
    const marc = n => !!dois && S.op.atrib[n.id] === dois.id;
    const blocos = chaves.map((k, i) => { const cid = S.idx.cidades.get(k), ns = notas.filter(n => S.idx.chaveCidadeDaNota.get(n.id) === k).sort((a, b) => a.cliente.localeCompare(b.cliente, 'pt-BR')); if (!cid || !ns.length) return '';
      return '<div class="dv-cid" data-dv="' + i + '"><label class="dv-cab"><input type="checkbox" class="dv-todas"> <b>' + esc(cid.nome) + '</b><small>' + ns.length + ' nota(s)</small></label>' +
        ns.map(n => '<label class="dv-nf"><input type="checkbox" data-nf="' + esc(n.id) + '"' + (marc(n) ? ' checked' : '') + '> <span>NF ' + esc(n.nf) + ' · ' + esc(n.cliente) + '</span><small>' + i$(n.vol) + ' vol · ' + m$(n.valor) + '</small></label>').join('') + '</div>'; }).join('');
    const nome = um.motorista || N.nomeCarro(um);
    const r = await U.modal('<h2>' + esc(nome) + ' · 2 rotas</h2><p class="sub" style="margin:0 0 8px">Marque a cidade inteira ou só as notas que vão para a <b>Rota 2</b>. O que ficar desmarcado fica na Rota 1.</p><div class="dv-lista">' + (blocos || '<p class="sub">Ele ainda não tem notas. Pode criar a 2ª rota vazia: ao colocar uma nota, o app pergunta para qual vai.</p>') + '</div><p class="dv-res" id="dv-res"></p><div class="botoes">' + (dois ? '<button class="btn" id="dv-juntar" type="button">Juntar numa rota só</button>' : '') + '<button class="btn" data-n type="button">Cancelar</button><button class="btn pri" id="dv-ok" type="button">' + (dois ? 'Salvar' : 'Criar a 2ª rota') + '</button></div>', (f, fechar) => {
      const nfs = () => [...f.querySelectorAll('[data-nf]')];
      const pintar = () => { f.querySelectorAll('.dv-cid').forEach(b => { const x = [...b.querySelectorAll('[data-nf]')], n = x.filter(i => i.checked).length, t = b.querySelector('.dv-todas'); t.checked = n === x.length; t.indeterminate = n > 0 && n < x.length; });
        const n2 = nfs().filter(i => i.checked).length; f.querySelector('#dv-res').textContent = 'Rota 1: ' + (nfs().length - n2) + ' nota(s) · Rota 2: ' + n2 + ' nota(s)'; };
      f.addEventListener('change', e => { if (e.target.classList.contains('dv-todas')) e.target.closest('.dv-cid').querySelectorAll('[data-nf]').forEach(i => { i.checked = e.target.checked; }); pintar(); });
      pintar();
      f.querySelector('[data-n]').onclick = () => fechar(null);
      f.querySelector('#dv-ok').onclick = () => fechar({ dois: nfs().filter(i => i.checked).map(i => i.dataset.nf), um: nfs().filter(i => !i.checked).map(i => i.dataset.nf) });
      const j = f.querySelector('#dv-juntar'); if (j) j.onclick = () => fechar({ juntar: true });
    });
    if (!r || !carroPorId(um.id)) return;
    if (r.juntar) {
      juntarRotas(um.id, 'juntar as rotas de ' + nome);
      toast(nome + ': ficou com uma rota só.', { rotulo: 'Desfazer', fn: desfazer }); return;
    }
    mutar('2 rotas de ' + nome, () => {
      const u = carroPorId(um.id), s = N.segundaRota(S.op, u), seq = N.juntarSequencia(u.cidades, s.cidades, u.ordemInteira);   // as cidades seguem a sequência que já estava montada
      u.ordemInteira = seq.slice(); u.cidades = seq.slice(); s.cidades = seq.slice();   // guardada para a cidade voltar ao mesmo lugar ao excluir a Rota 2 ou juntar
      N.alocar(S.op, S.idx, r.dois.filter(k => S.op.atrib[k] === u.id), s.id);
      N.alocar(S.op, S.idx, r.um.filter(k => S.op.atrib[k] === s.id), u.id);
      N.reorganizarCidades(S.op, S.idx);
    });
    toast(nome + ': Rota 2 com ' + r.dois.length + ' nota(s).', { rotulo: 'Desfazer', fn: desfazer });
  }
  /* lápis do veículo: motorista + cor (algumas cores da lista inicial são fracas no mapa) */
  const gruposCor = botao => N.GRUPOS_COR.map(([nome, cores]) => '<div class="ec-grupo"><small>' + nome + '</small><div class="ec-cores">' + cores.map(botao).join('') + '</div></div>').join('');
  /* Rota mais curta = PADRÃO (sem botão): ao mudar as cidades de um veículo, a ordem é refeita saindo/voltando à base pelo menor percurso
     em linha reta (até 8 cidades testa todas as ordens; acima, vizinho mais próximo + trocas 2-opt). Se você mexer na ordem à mão
     (arrastar ou ▲▼), aquele veículo passa a respeitar a SUA ordem e as cidades novas entram no melhor lugar dela. */
  function ordenarCurto(base, pts) {
    const n = pts.length, rad = Math.PI / 180, d = (a, b) => { const x = (a.lon - b.lon) * Math.cos((a.lat + b.lat) / 2 * rad), y = a.lat - b.lat; return Math.hypot(x, y) * 111; };
    const custo = o => { let s = 0, p = base; for (const i of o) { s += d(p, pts[i]); p = pts[i]; } return s + d(p, base); };
    let melhor = [...Array(n).keys()];
    if (n <= 8) {
      let bc = Infinity; const perm = (arr, k) => { if (k === arr.length) { const c = custo(arr); if (c < bc) { bc = c; melhor = arr.slice(); } return; } for (let i = k; i < arr.length; i++) { [arr[k], arr[i]] = [arr[i], arr[k]]; perm(arr, k + 1); [arr[k], arr[i]] = [arr[i], arr[k]]; } };
      perm(melhor.slice(), 0);
    } else {
      const falta = new Set(melhor), o = []; let p = base; while (falta.size) { let bi = -1, bd = Infinity; for (const i of falta) { const x = d(p, pts[i]); if (x < bd) { bd = x; bi = i; } } o.push(bi); falta.delete(bi); p = pts[bi]; }
      melhor = o; let mudou = true; while (mudou) { mudou = false; for (let i = 0; i < n - 1; i++) for (let j = i + 1; j < n; j++) { const t = melhor.slice(0, i).concat(melhor.slice(i, j + 1).reverse(), melhor.slice(j + 1)); if (custo(t) + 1e-9 < custo(melhor)) { melhor = t; mudou = true; } } }
    }
    return { ordem: melhor, antes: custo([...Array(n).keys()]), depois: custo(melhor) };
  }
  /* coloca a cidade nova no ponto da ordem manual que menos aumenta o percurso */
  function insercaoBarata(base, lista, nova) {
    const rad = Math.PI / 180, d = (a, b) => Math.hypot((a.lon - b.lon) * Math.cos((a.lat + b.lat) / 2 * rad), a.lat - b.lat) * 111; let bi = lista.length, bc = Infinity;
    for (let i = 0; i <= lista.length; i++) { const p = i ? lista[i - 1] : base, q = i < lista.length ? lista[i] : base, c = d(p, nova) + d(nova, q) - d(p, q); if (c < bc) { bc = c; bi = i; } }
    return bi;
  }
  function otimizarOrdens() {
    return false;   // v0.31: a sequência é a que o usuário montou (clique a clique); só muda se ele mudar à mão. (a otimização automática abaixo ficou desligada)
    const base = S.mapa && S.mapa.base; if (!base || !S.op) return false; let mudou = false;
    for (const c of S.op.carros) {
      const antes = S.ordPrev.get(c.id), atual = new Set(c.cidades);
      const igual = antes && antes.size === atual.size && [...atual].every(k => antes.has(k)); S.ordPrev.set(c.id, atual);
      if (!antes || igual) continue;
      const geo = k => { const x = S.idx.cidades.get(k); return x && x.lat != null ? { key: k, lat: x.lat, lon: x.lon } : null; };
      if (c.ordemManual) {                                   // ordem do usuário: só encaixa as cidades novas no melhor lugar
        const velhas = c.cidades.filter(k => antes.has(k)), novas = c.cidades.filter(k => !antes.has(k)); let lista = velhas.slice();
        for (const k of novas) { const g = geo(k); if (!g) { lista.push(k); continue; } const pts = lista.map(geo).filter(Boolean); lista.splice(insercaoBarata(base, pts, g), 0, k); }
        if (lista.join() !== c.cidades.join()) { c.cidades = lista; mudou = true; }
      } else {
        const gs = c.cidades.map(geo); if (gs.some(x => !x) || gs.length < 3) continue;
        const r = ordenarCurto(base, gs); if (r.depois < r.antes - 0.5) { c.cidades = r.ordem.map(i => c.cidades[i]); mudou = true; }
      }
    }
    return mudou;
  }
  async function renomearCarro(id) {
    const c = carroPorId(id); if (!c) return;
    let cor = c.cor;
    let tipo = c.tipo || 'carro';
    const html = '<h2>Editar ' + esc(N.rotuloCarro(c)) + '</h2><p class="sub" style="margin:0 0 6px">Tipo <small>(criou errado? troque aqui: as cidades e as notas ficam)</small></p><div class="seg ec-tipo" role="group" aria-label="Tipo do veículo">' + Object.keys(N.TIPOS).map(k => '<button type="button" data-tipo="' + k + '" aria-pressed="' + (k === tipo) + '">' + N.TIPOS[k].nome + '</button>').join('') + '</div><label class="cfg-campo" style="margin-top:12px">Motorista<input class="filtro modal-in" id="ec-mot" style="max-width:none;width:100%" maxlength="40" placeholder="Nome ou placa (opcional)" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="ec-sug"></label><div class="ec-sug" id="ec-sug" role="listbox" hidden></div>' +
      '<p class="sub" style="margin:12px 0 6px">Cor no mapa</p>' + gruposCor(x => '<button type="button" class="ec-cor" data-cor="' + x + '" style="background:' + x + '" aria-label="Cor ' + x + '"></button>') + '<div class="ec-cores">' +
      '<label class="ec-cor ec-livre" title="Escolher outra cor"><input type="color" id="ec-livre" value="' + (/^#[0-9a-f]{6}$/i.test(c.cor) ? c.cor : '#7b3fe4') + '">+</label><small>Outra cor</small></div>' +
      '<div class="ec-previa" id="ec-previa"></div><div class="botoes"><button class="btn" data-n>Cancelar</button><button class="btn pri" data-s>Salvar</button></div>';
    const r = await U.modal(html, (f, fechar) => {
      const mot = f.querySelector('#ec-mot'); mot.value = c.motorista || ''; mot.focus();
      const marcar = () => { f.querySelectorAll('.ec-cor[data-cor]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cor.toLowerCase() === String(cor).toLowerCase()))); f.querySelector('#ec-previa').innerHTML = '<span style="display:inline-block;width:46px;border-top:5px dashed ' + cor + ';vertical-align:middle;margin-right:8px"></span><b style="color:' + cor + '">' + esc(N.rotuloCarro(c)) + '</b>'; };
      marcar();
      f.addEventListener('click', e => { const b = e.target.closest('.ec-cor[data-cor]'); if (b) { cor = b.dataset.cor; marcar(); } });
      f.querySelector('#ec-livre').addEventListener('input', e => { cor = e.target.value; marcar(); });
      f.querySelector('.ec-tipo').addEventListener('click', e => { const b = e.target.closest('[data-tipo]'); if (!b) return; tipo = b.dataset.tipo; f.querySelectorAll('.ec-tipo [data-tipo]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.tipo === tipo))); });
      const sug = f.querySelector('#ec-sug'); let lista = [], ativo = -1;
      const fecharSug = () => { lista = []; ativo = -1; sug.hidden = true; sug.innerHTML = ''; mot.setAttribute('aria-expanded', 'false'); };
      const pintar = () => { sug.innerHTML = lista.map((a, i) => '<button type="button" class="ec-sug-it' + (i === ativo ? ' ativo' : '') + '" role="option" data-i="' + i + '" aria-selected="' + (i === ativo) + '"><b>' + esc(a.nome) + '</b><small>' + esc((a.placa ? a.placa.slice(0, 3) + '-' + a.placa.slice(3) + ' · ' : '') + RT.agr.TIPOS[a.tipo] + ' · ' + (a.faixa ? RT.agr.brl(a.faixa) + '/km' : 'Informado')) + '</small></button>').join(''); sug.hidden = !lista.length; mot.setAttribute('aria-expanded', String(!!lista.length)); };
      const escolher = a => { mot.value = a.nome.slice(0, 40); fecharSug(); mot.focus(); };
      const atualizarSug = () => { lista = RT.agr.sugestoes(mot.value, 8); if (lista.length && lista[0] && RT.agr.achar(mot.value) === lista[0] && lista.length === 1 && N.norm(lista[0].nome) === N.norm(mot.value)) lista = []; ativo = -1; pintar(); };
      mot.addEventListener('input', atualizarSug);
      sug.addEventListener('mousedown', e => e.preventDefault());
      sug.addEventListener('click', e => { const b = e.target.closest('.ec-sug-it'); if (b && lista[+b.dataset.i]) escolher(lista[+b.dataset.i]); });
      const ok = () => { const ag = RT.agr.achar(mot.value); fechar({ mot: (ag && /^[A-Za-z]{3}-?\d[A-Za-z0-9]\d{2}$/.test(mot.value.trim()) ? ag.nome : mot.value).trim().slice(0, 40), cor, tipo }); };
      mot.onkeydown = e => {
        if (lista.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); ativo = (ativo + (e.key === 'ArrowDown' ? 1 : -1) + lista.length) % lista.length; pintar(); const b = sug.querySelector('.ativo'); if (b) b.scrollIntoView({ block: 'nearest' }); return; }
        if (e.key === 'Escape' && lista.length) { e.stopPropagation(); fecharSug(); return; }
        if (e.key === 'Enter') { e.preventDefault(); if (lista.length && ativo >= 0) escolher(lista[ativo]); else ok(); }
      };
      f.querySelector('[data-n]').onclick = () => fechar(null); f.querySelector('[data-s]').onclick = ok;
    });
    if (!r) return;
    if (r.tipo !== (c.tipo || 'carro') && r.tipo === 'caminhao' && N.contarTipo(S.op, 'caminhao') >= 1 && !(await U.confirmar('Mais de um caminhão?', 'Você não possui mais de um caminhão. Tem certeza?', 'Sim', false, 'Não'))) return;
    const antes = N.rotuloCarro(c);
    mutar('editar ' + antes, () => { c.motorista = r.mot; c.cor = r.cor; N.mudarTipo(S.op, c, r.tipo); N.copiarParaPar(S.op, c); });
    if (antes !== N.rotuloCarro(c)) toast(antes + ' agora é ' + N.rotuloCarro(c) + '. Cidades e notas continuam nele.');
  }
  /* faixa (centavos por KM) informada na janela KM para um veículo sem faixa no cadastro; null apaga */
  function definirFaixa(id, centavos) {
    const c = carroPorId(id); if (!c) return;
    const v = Number.isInteger(centavos) && centavos > 0 && centavos <= 99999 ? centavos : null; if ((c.faixa || null) === v) return;
    mutar('faixa ' + N.rotuloCarro(c), () => { c.faixa = v; const p = N.parDe(S.op, c); if (p) p.faixa = v; });
  }
  async function excluirCarro(id) {
    const rc = S.res.carros.find(x => x.carro.id === id); if (!rc) return;
    if (rc.carro.par) {   // excluir a Rota 2 = tudo volta para a Rota 1 (nada vai para pendentes)
      const um = rc.carro.par, nome = rc.carro.motorista || N.nomeCarro(rc.carro);
      if (rc.notas && !(await U.confirmar('Excluir a Rota 2 de ' + nome + '?', 'Ela tem ' + rc.notas + ' nota(s) (' + m$(rc.valor) + '). Elas voltam para a Rota 1.', 'Excluir Rota 2', true))) return;
      juntarRotas(um, 'excluir a Rota 2 de ' + nome);
      toast(nome + ': as notas da Rota 2 voltaram para a Rota 1.', { rotulo: 'Desfazer', fn: desfazer }); return;
    }
    if (rc.notas) {
      const ok = await U.confirmar('Excluir ' + N.rotuloCarro(rc.carro) + '?', 'Ele tem ' + rc.notas + ' nota(s) (' + m$(rc.valor) + '). Elas voltam para pendentes. Uma cópia de segurança é guardada antes.', 'Excluir carro', true);
      if (!ok) return;
      if (!(await backup(S.op, 'antes de excluir ' + N.rotuloCarro(rc.carro)))) return;
    }
    mutar('excluir ' + N.rotuloCarro(rc.carro), () => {
      N.removerCarro(S.op, S.idx, id);
      if (S.carroAtivo === id) S.carroAtivo = S.op.carros.length ? S.op.carros[0].id : null;
    });
  }

  /* ================= mapa ================= */
  const ferMapaAtual = () => (U.pref.ler('ferMapaOn', true) !== false && RT.fer ? RT.fer.mapa(U.pref.ler('ferMapaAte', 0)) : null);
  function dadosMapa() {
    if (!S.res) return [];
    const ferMap = ferMapaAtual(), hojeIso = RT.fer ? RT.fer.diaMais(0) : '';
    const lista = S.res.cidades.map(rc => {
      const c = rc.cidade;
      const cores = [...rc.porCarro.entries()].map(([id, t]) => ({ cor: corDe(id), frac: t.notas }));
      const clientes = c.listaClientes.map(cl => {
        const e = N.estadoCliente(cl, S.op.atrib); const prim = [...e.carros.keys()][0];
        return { cor: prim != null ? corDe(prim) : null, parcial: e.estado === 'parcial', cl };
      });
      const fer = ferMap && c.code != null ? ferMap.get(String(c.code)) : null;
      return { coleta: !!(RT.col && RT.col.pendenteEm(c.key)), cinza: !!rc.cinza, baseSo: !!c.baseSo, agend: !!c.agend, amar: !!c.amar, relogio: !!c.relogio, reent: c.reentN || (c.reent ? 1 : 0), estrela: !!c.estrela, verificar: !!c.verificar, key: c.key, nome: c.nome, uf: c.uf, lat: c.lat, lon: c.lon, code: c.code, obs: RT.obs ? RT.obs.contagem(c) : 0, fer: fer ? { n: fer.n, hoje: fer.iso === hojeIso, iso: fer.iso } : null, fora: rc.fora, estado: rc.estado, alocadas: rc.alocadas, total: rc.total, notas: rc.total, cores, clientes };
    });
    if (RT.col && RT.col.paraMapa) for (const x of RT.col.paraMapa(k => S.idx.cidades.has(k))) lista.push(x);
    return lista;
  }
  function ajustarPadMapa() { const j = $('#jan-pend'); S.mapa.padEsq = (j && !j.classList.contains('recolhida') && j.offsetWidth && parseFloat(j.style.left || 12) < 120) ? j.offsetWidth + 24 : 0; }
  function atualizarMapa() {
    { const fm = U.pref.ler('ferForaOn', false) ? ferMapaAtual() : null, hj = RT.fer ? RT.fer.diaMais(0) : '', o = new Map(); if (fm) for (const [c, f] of fm) o.set(String(c), { hoje: f.iso === hj }); S.mapa.setFeriados(o); }
    S.mapa.setCidades(dadosMapa()); S.mapa.setAtivo(S.carroAtivo);
    atualizarVias();
    S.mapa.setRotas(S.res ? S.res.carros.filter(rc => rc.carro.cidades.length).map(rc => ({ id: rc.carro.id, cor: rc.carro.cor, pontos: rc.carro.cidades.map((k, i) => ({ key: k, n: i + 1 })) })) : []);
    S.mapa.setSelecionada(S.cidadeAberta);
    $('#vazio-mapa').hidden = !!(S.op && S.op.notas.length);
  }
  function tip(h, e) {
    const t = $('#tip');
    if (!h || !S.res) { t.hidden = true; return; }
    const rc = S.res.cidades.find(x => x.cidade.key === h.key);
    if (!rc && h.coletaSo) { t.innerHTML = '<b>' + esc(h.nome) + '/' + esc(h.uf) + '</b> · 📦 coleta sem nota hoje<br>' + (h.coletaCar ? 'Rota: <b>' + esc(h.coletaCar) + '</b>. Clique para TROCAR de carro.' : 'Clique para escolher a rota que vai fazer a coleta.'); t.hidden = false; { const ar = $('#mapa-area').getBoundingClientRect(); t.style.left = Math.max(4, Math.min(ar.width - 290, e.clientX - ar.left + 16)) + 'px'; t.style.top = Math.max(4, e.clientY - ar.top + 16) + 'px'; } return; }
    if (!rc) { t.hidden = true; return; }
    const tot = N.somar(rc.cidade.cinza ? rc.cidade.notasFora : rc.cidade.notas);
    const est = { pendente: 'sem veículo', parcial: 'falta nota', completa: 'tudo em veículo', cinza: rc.cidade.baseSo ? 'ficou na BASE' : rc.cidade.agend ? 'só agendamento (não vai hoje)' : 'não vai hoje' }[rc.estado] + (rc.cidade.verificar ? ' · 🔍 VERIFICAR (B.O.)' : '') + (rc.cidade.amar ? ' · ⏰ agendamento deixado na rota (sem carro)' : rc.cidade.relogio ? ' · ⏰ tem agendamento' : '') + (rc.fora ? ' · FORA DE ROTA' : '');
    const carros = [...rc.porCarro.entries()].map(([id, x]) => nomeId(id) + ' (' + x.notas + ')').join(', ');
    t.innerHTML = '<b>' + esc(rc.cidade.nome) + '/' + esc(rc.cidade.uf) + '</b> · ' + est + '<br>' + (rc.cidade.cinza ? rc.cidade.listaFora : rc.cidade.listaClientes).length + ' cliente(s) · ' + tot.notas + ' nota(s) · ' + m$(tot.valor) + (carros ? '<br>' + esc(carros) : '');
    const fe = h.fer; if (fe) t.innerHTML += '<br><b style="color:#E03131">Feriado' + (fe.hoje ? ' hoje' : ' em ' + U.dataBR(fe.iso)) + ':</b> ' + esc(fe.n);
    t.hidden = false;
    const a = $('#mapa-area').getBoundingClientRect();
    let x = e.clientX - a.left + 16, y = e.clientY - a.top + 16;
    if (x + 280 > a.width) x = e.clientX - a.left - 290; if (y + 90 > a.height) y = e.clientY - a.top - 80;
    t.style.left = Math.max(4, x) + 'px'; t.style.top = Math.max(4, y) + 'px';
  }

  /* ================= cidades pendentes (janela flutuante) ================= */
  /* Ctrl+V com a janela de pendentes aberta: A–Z → maior volume → maior valor → volta ao A–Z (e fica assim até você mudar) */
  const prox3 = (seq, x) => seq[(seq.indexOf(x) + 1) % seq.length];
  /* Ctrl+V: vale na janela em foco (moldura destacada) ou na tabela de Notas; sempre A–Z → maior volume → maior valor → A–Z */
  function ciclarOrdemFoco() {
    const f = S.janFoco && $('#' + S.janFoco), vis = f && !f.hidden ? S.janFoco : null;
    const fcx = f && f.classList.contains('jan-cid') ? S.cidJan.get(f.dataset.key) : null;
    if (fcx) { fcx.ordem = prox3(['nome', 'vol', 'maior', 'peso'], fcx.ordem); S.ordemCli = fcx.ordem; renderJanCidade(fcx); toast('Clientes: ' + ({ nome: 'A–Z', vol: 'maior volume', maior: 'maior valor', peso: 'maior peso' })[fcx.ordem]); return true; }
    if (vis === 'jan-carros') { S.ordemCar = prox3(['nome', 'volume', 'valor', 'peso'], S.ordemCar); renderJanCarros(); toast('Veículos: ' + ({ nome: 'A–Z (ordem de criação)', volume: 'maior volume', valor: 'maior valor', peso: 'maior peso' })[S.ordemCar]); return true; }
    if (vis === 'jan-busca') { RT.sit.ciclarOrdem(); return true; }
    if (vis === 'jan-pend' || (!vis && tela === 'rotas' && !$('#jan-pend').hidden)) { ciclarOrdemPend(); return true; }
    return false;
  }
  function ciclarOrdemNotas() {
    const f = S.nf, ordem = f.ord === 'vol' ? 'valor' : f.ord === 'valor' ? 'cliente' : 'vol'; f.ord = ordem; f.dir = ordem === 'cliente' ? 1 : -1;
    renderNotas(); toast('Notas: ' + ({ cliente: 'cliente A–Z', vol: 'maior volume', valor: 'maior valor' })[ordem]);
  }
  function ciclarOrdemPend() {
    const seq = ['nome', 'volume', 'valor', 'peso'], prox = seq[(seq.indexOf(S.pend.ordem) + 1) % seq.length];
    S.pend.ordem = prox; U.pref.gravar('pendOrdem', prox); $('#pend-ordem').value = prox; renderPend();
    const l = $('#pend-lista'); if (l) l.scrollTop = 0;
    toast('Cidades pendentes: ' + { nome: 'ordem alfabética (A–Z)', volume: 'maior volume primeiro', valor: 'maior valor primeiro' }[prox] + '.');
  }
  /* quadrado da cidade: TODAS as notas e clientes dela vão de uma vez para o carro escolhido (ou saem dele, se já estavam) */
  async function cidadeInteiraNoCarro(key, marcar) {
    const c = S.idx && S.idx.cidades.get(key); if (!c || !S.op) return;
    if (!S.op.carros.length) { mutar('novo carro', () => { const k = N.novoCarro(S.op); S.carroAtivo = k.id; }); toast('Criei o Carro 1 para você começar.'); }
    if (S.carroAtivo == null || !carroPorId(S.carroAtivo)) S.carroAtivo = S.op.carros[0].id;
    let car = S.carroAtivo;
    if (marcar) {
      const ids = c.notas.filter(n => S.op.atrib[n.id] == null).map(n => n.id);
      if (!ids.length) { toast('Todas as notas de ' + c.nome + ' já estão em veículos.'); renderPend(); return; }
      if (temPar(car)) { car = await perguntarRota(car); if (car == null) { renderPend(); return; } }
      mutar('cidade inteira → ' + nomeId(car), () => N.alocar(S.op, S.idx, ids, car));
      toast(c.nome + ': ' + ids.length + ' nota(s) e ' + new Set(c.notas.filter(n => ids.includes(n.id)).map(n => N.chaveCliente(n))).size + ' cliente(s) → ' + nomeId(car) + '.', { rotulo: 'Desfazer', fn: desfazer });
    } else {
      const ids = c.notas.filter(n => S.op.atrib[n.id] === car).map(n => n.id); if (!ids.length) { renderPend(); return; }
      mutar('tirar cidade de ' + nomeId(car), () => N.alocar(S.op, S.idx, ids, null));
      toast(c.nome + ': ' + ids.length + ' nota(s) saíram de ' + nomeId(car) + '.', { rotulo: 'Desfazer', fn: desfazer });
    }
  }
  function renderPend() {
    if (S.modoMapa) return;
    { const sc = $('#pend-carro'); if (sc) { const op = S.op; sc.innerHTML = op && op.carros.length ? op.carros.map(c => '<option value="' + c.id + '"' + (c.id === S.carroAtivo ? ' selected' : '') + '>→ ' + esc(N.rotuloCarro(c)) + '</option>').join('') : '<option value="">→ Carro novo</option>'; } }
    const lista = $('#pend-lista');
    if (!S.res) { lista.innerHTML = '<li class="pend-vazio">Sem operação.</li>'; $('#pend-qt').textContent = '0'; return; }
    const q = N.norm(S.pend.q), ord = S.pend.ordem;
    /* filtro por UF: as UFs que existem na operação (a escolha some sozinha se a UF deixou de existir) */
    { const su = $('#pend-uf'), ufs = [...new Set(S.res.cidades.map(rc => rc.cidade.uf).filter(Boolean))].sort(); if (S.pend.uf && !ufs.includes(S.pend.uf)) S.pend.uf = '';
      if (su) { const novo = '<option value="">Todas as UFs</option>' + ufs.map(u => '<option value="' + esc(u) + '">' + esc(u) + '</option>').join(''); if (su.dataset.ufs !== ufs.join()) { su.innerHTML = novo; su.dataset.ufs = ufs.join(); } su.value = S.pend.uf; } }
    const uf = S.pend.uf, casa = rc => (!q || N.norm(rc.cidade.nome).includes(q)) && (!uf || rc.cidade.uf === uf);
    const ordenar = (a, b) => ord === 'peso' ? b.livres.peso - a.livres.peso || cmp(a.cidade.nome, b.cidade.nome) : ord === 'valor' ? b.livres.valor - a.livres.valor || cmp(a.cidade.nome, b.cidade.nome)
      : ord === 'volume' ? b.livres.vol - a.livres.vol || cmp(a.cidade.nome, b.cidade.nome) : cmp(a.cidade.nome, b.cidade.nome);
    const emRota = S.res.cidades.filter(rc => !rc.fora && !rc.cinza), fora = S.res.cidades.filter(rc => rc.fora && !rc.cinza), cinzas = S.res.cidades.filter(rc => rc.cinza);
    const total = emRota.filter(rc => rc.estado !== 'completa').length;
    $('#pend-qt').textContent = String(total);
    $('#pend-qt').style.background = total ? '' : 'var(--ok)'; $('#pend-qt').style.color = total ? '' : '#fff';
    const linha = (rc, foraRota) => {
      const c = rc.cidade, pt = rc.estado === 'completa' ? 'ok' : rc.estado === 'parcial' ? 'parc' : '';
      const l = rc.estado === 'completa' ? N.somar(c.notas) : rc.livres, tot = N.somar(c.notas); // o que AINDA falta (vai abatendo a cada nota/volume que sai)
      const sub = rc.estado === 'completa' ? 'tudo em veículo' : (rc.paradasLivres + ' parada(s) · ' + N.fmtPeso(l.peso).replace(/,000$/, '') + ' kg' + (rc.estado === 'parcial' ? ' · já saíram ' + (tot.notas - l.notas) + ' de ' + tot.notas + ' notas' : '')) + (c.semPosicao ? ' · sem posição no mapa' : '');
      const reg = foraRota ? N.regioesDaCidade(c.code).join(', ') : '';
      const noAtivo = S.carroAtivo != null && ((rc.porCarro.get(S.carroAtivo) || { notas: 0 }).notas === tot.notas) && tot.notas > 0;
      const exp = S.pend.expand.has(c.key);
      const quadrado = foraRota ? '<span></span>' : '<input type="checkbox" class="pend-sel" data-sel="' + esc(c.key) + '"' + (noAtivo ? ' checked' : '') + ' title="Selecionar TODAS as notas e clientes de ' + esc(c.nome) + ' para ' + esc(S.carroAtivo != null && carroPorId(S.carroAtivo) ? N.rotuloCarro(carroPorId(S.carroAtivo)) : 'um carro novo') + '" aria-label="Selecionar todas as notas de ' + esc(c.nome) + ' para o carro escolhido">';
      return '<li class="' + (foraRota ? 'fora' : '') + '" data-cid="' + esc(c.key) + '"' + (c.key === S.cidadeAberta ? ' aria-current="true"' : '') + '>' + quadrado + '<span class="pt ' + pt + '">' + (pt === 'parc' ? '!' : '') + '</span><b class="cn"><button type="button" class="pend-exp" data-exp="' + esc(c.key) + '" aria-expanded="' + exp + '" aria-label="Ver as notas de ' + esc(c.nome) + '" title="Ver as notas (mais caras primeiro)">' + (exp ? '▾' : '▸') + '</button><span class="cn-nome">' + esc(c.nome) + '</span>' + (c.estrela ? '<span class="est-tag" title="Tem nota de prioridade">★</span>' : '') + '<span class="tag">' + esc(c.uf) + '</span></b><span class="n" title="notas que faltam (de ' + tot.notas + ')">' + l.notas + '</span><span class="v" title="volumes que faltam (de ' + i$(tot.vol) + ')">' + i$(l.vol) + '</span><span class="vl" title="valor que falta (de ' + m$(tot.valor) + ')">' + m$(l.valor) + '</span><small>' + sub + (reg ? ' · ' + esc(reg) : '') + '</small>' +
        (c.code ? '<button type="button" class="bt-fora" data-fora="' + esc(c.key) + '">' + (foraRota ? 'trazer para a rota' : 'marcar fora de rota') + '</button>' : '') + '</li>' +
        (exp ? '<li class="pend-notas">' + c.notas.slice().sort((x, y) => y.valor - x.valor || cmp(x.nf, y.nf)).map(n => { const at = S.op.atrib[n.id], car = at != null ? carroPorId(at) : null; return '<div class="pn' + (car ? ' em' : '') + '"><span class="pn-nf">' + (S.op.prioridade && S.op.prioridade[n.id] ? '<span class="est-tag">★</span>' : '') + 'NF ' + esc(n.nf) + '</span><span class="pn-cli">' + esc(n.cliente) + '</span>' + (car ? '<span class="chip-pos" style="--cor:' + car.cor + '">' + esc(N.rotuloCarro(car)) + '</span>' : '') + '<span class="pn-vol">' + i$(n.vol) + ' vol</span><span class="pn-v">' + m$(n.valor) + '</span></div>'; }).join('') + '</li>' : '');
    };
    /* rodapé: quanto ainda falta sair, somando as cidades em rota que não zeraram */
    { const f = emRota.filter(rc => rc.estado !== 'completa' && (!uf || rc.cidade.uf === uf)).reduce((t, rc) => ({ n: t.n + rc.livres.notas, v: t.v + rc.livres.vol, $: t.$ + rc.livres.valor, p: t.p + rc.paradasLivres, kg: t.kg + rc.livres.peso }), { kg: 0, n: 0, v: 0, $: 0, p: 0 });
      const rod = $('#pend-rod'); if (rod) rod.innerHTML = total ? (uf ? '<b>' + esc(uf) + '</b>: ' : '') + 'Faltam <b>' + i$(f.n) + '</b> notas · <b>' + i$(f.v) + '</b> vol · <b>' + m$(f.$) + '</b> · ' + f.p + ' parada(s) · <b>' + N.fmtPeso(f.kg).replace(/,000$/, '') + '</b> kg' : '<b style="color:var(--ok)">✓ Nada pendente</b>'; }
    const itens = emRota.filter(rc => (S.pend.mostrarTodas || rc.estado !== 'completa') && casa(rc)).sort(ordenar);
    let h = itens.length ? itens.map(rc => linha(rc, false)).join('') :
      '<li class="pend-vazio">' + (total ? 'Nenhuma cidade com esse nome.' : '✓ Todas as cidades em rota têm todas as notas em algum veículo.') + '</li>';
    if (fora.length) {
      const fv = fora.reduce((t, rc) => t + N.somar(rc.cidade.notas).valor, 0);
      h += '<li class="fora-sep" style="display:block;padding:0"><button type="button" class="fora-cab" id="pend-fora-cab" aria-expanded="' + !!S.pend.foraAberto + '"><span>Fora de rota (' + fora.length + ')</span><span>' + m$(fv) + ' ' + (S.pend.foraAberto ? '▾' : '▸') + '</span></button></li>';
      if (S.pend.foraAberto) h += fora.filter(casa).sort(ordenar).map(rc => linha(rc, true)).join('');
    }
    if (cinzas.length) {   // cidades cujas notas todas saíram da rota de hoje (pelo Romaneio): continuam no mapa, em cinza, e dá para abrir
      h += '<li class="fora-sep" style="display:block;padding:0"><button type="button" class="fora-cab" id="pend-nv-cab" aria-expanded="' + !!S.pend.nvAberto + '"><span>Não vão hoje (' + cinzas.length + ')</span><span>' + (S.pend.nvAberto ? '▾' : '▸') + '</span></button></li>';
      if (S.pend.nvAberto) h += cinzas.filter(casa).map(rc => '<li class="fora" data-cid="' + esc(rc.cidade.key) + '"><span></span><span class="pt"></span><b class="cn"><span class="cn-nome">' + esc(rc.cidade.nome) + '</span><span class="tag">' + esc(rc.cidade.uf) + '</span></b><span class="n">' + rc.cidade.notasFora.length + '</span><span class="v"></span><span class="vl">' + m$(N.somar(rc.cidade.notasFora).valor) + '</span></li>').join('');
    }
    lista.innerHTML = h;
  }

  /* ================= janela da cidade: clientes → notas ================= */
  /* Cada cidade tem a SUA janela (várias abertas ao mesmo tempo). Estado por janela: marcações, clientes abertos, ordem. */
  S.cidJan = new Map(); let cidSeq = 0;
  const vAbertos = () => [...S.veicAbertos].filter(id => carroPorId(id));
  /* "Levar para": sem janela de veículo aberta, todos os carros; com UMA, nenhum (as notas vão para ela); com duas ou mais, só os carros das janelas abertas */
  function chipsAlvo() {
    const ab = vAbertos(); if (ab.length === 1) return '';
    const lista = ab.length ? S.op.carros.filter(x => ab.includes(x.id)) : S.op.carros;
    return '<span>Levar para:</span><div class="carros-mini"><button type="button" class="mini-car mini-base" data-base="1" aria-pressed="' + !!S.alvoBase + '" title="Base: notas que ficaram no galpão e não vão para rota hoje (amanhã entram como reentrega)" style="--cor:' + N.BASE_COR + '">Base</button>' + lista.map(x => '<button type="button" class="mini-car" data-car="' + x.id + '" aria-pressed="' + (x.id === S.carroAtivo && !S.alvoBase) + '" style="--cor:' + x.cor + '">' + N.rotuloCarro(x) + '</button>').join('') + '</div>';
  }
  const notasDaCidade = key => { const c = S.idx && S.idx.cidades.get(key); return c ? c.notas : []; };
  /* COLETA como um "cliente" selecionável da cidade: marcar = vai para a observação da rota do carro escolhido (e o ! vermelho some do mapa) */
  function coletaLinha(c) {
    const it = RT.col && RT.col.itemEm(c.key); if (!it) return '';
    const car = it.carro != null ? carroPorId(it.carro) : null;
    return '<div class="cli coleta' + (car ? ' meu' : '') + '"><div class="cli-lin"><input type="checkbox" class="co-chk"' + (car && car.id === S.carroAtivo ? ' checked' : car ? ' checked' : '') + ' aria-label="Levar a coleta de ' + esc(c.nome) + ' neste carro"><span></span><div class="co-nome"><b>📦 Coleta em ' + esc(c.nome) + '</b><small>' + (it.obs ? esc(it.obs) + ' · ' : '') + (car ? 'na rota de ' + esc(N.rotuloCarro(car)) : 'marque para levar no carro escolhido') + '</small></div><div class="cli-num"></div></div></div>';
  }
  function resetDraft(ctx) {
    const car = S.carroAtivo;
    ctx.draft = new Set(notasDaCidade(ctx.key).filter(n => car != null && S.op.atrib[n.id] === car).map(n => n.id));
    ctx.draft0 = new Set(ctx.draft);
  }
  function draftSujo(ctx) {
    if (!ctx) return false;
    if (ctx.draft.size !== ctx.draft0.size) return true;
    for (const x of ctx.draft) if (!ctx.draft0.has(x)) return true;
    return false;
  }
  const algumDraftSujo = () => [...S.cidJan.values()].some(draftSujo);
  function disponivel(n) { const a = S.op.atrib[n.id]; return a == null || a === S.carroAtivo; }

  function criarJanelaCidade(ctx) {
    const area = document.getElementById('mapa-area'), jan = document.createElement('div');
    jan.className = 'jan jan-cid'; jan.id = 'jan-' + ctx.id; jan.dataset.key = ctx.key; jan.setAttribute('role', 'dialog'); jan.setAttribute('aria-label', 'Clientes da cidade');
    area.appendChild(jan);
    U.arrastavel(jan, '.jan-cab', area, (pp, ext) => U.pref.gravar('pos:' + (ext ? 'ext:' : '') + 'cid', pp));
    U.redimensionavel(jan, 'cid', area, () => { ajustarPadMapa(); S.mapa.redimensionar(); });
    jan.addEventListener('click', e => {
      const t = e.target, a = t.closest('[data-a]');
      if (a && (a.dataset.a === 'fechar' || a.dataset.a === 'cancelar')) return fecharCidade(ctx);
      if (a && a.dataset.a === 'concluir') return concluirCidade(ctx);
      if (a && a.dataset.a === 'abrirrom') return janVer('rom', true);
      if (a && a.dataset.a === 'abriragend') return janVer('ag', true);
      if (a && a.dataset.a === 'forarota') return alternarFora(ctx.key);
      const oe = t.closest('[data-obs-ed]'); if (oe) { const cl = S.idx.cidades.get(ctx.key).listaClientes[+oe.dataset.obsEd]; if (cl && cl.notas.length) RT.obs.editar(cl.notas[0].id, true); return; }
      const car = t.closest('.mini-car'); if (car && car.dataset.base) { S.alvoBase = !S.alvoBase; for (const x of S.cidJan.values()) resetDraftMantendoMarcas(x); return renderJanCidade(); } if (car) { S.alvoBase = false; return selecionarCarro(+car.dataset.car, false, true); }   // "Levar para: Carro N" escolhe o carro (a janela dele só abre no botão ⧉)
      const vf = t.closest('[data-volta]'); if (vf) { const ids = vf.dataset.volta.split(','), o = S.op, ag = ids.filter(id => o.status && o.status[id] && o.status[id].tipo === 'agendamento'), nv = ids.filter(id => o.naoVai && o.naoVai[id]);
        mutar('voltar para a rota', () => { if (ag.length) N.tirarStatus(o, ag, true); if (nv.length) N.marcarNaoVai(o, S.idx, nv, false); }); toast(ids.length === 1 ? 'A nota voltou para a rota.' : ids.length + ' notas voltaram para a rota.', { rotulo: 'Desfazer', fn: () => desfazer() }); return; }
      const lc = t.closest('[data-libc]'); if (lc) { const cl = S.idx.cidades.get(ctx.key).listaClientes[+lc.dataset.libc]; return liberar(cl.notas.filter(n => S.op.atrib[n.id] != null && S.op.atrib[n.id] !== S.carroAtivo).map(n => n.id), 'liberar notas de ' + cl.nome); }
      const ln = t.closest('[data-libn]'); if (ln) return liberar([ln.dataset.libn], 'liberar nota');
      const ex = t.closest('.cli-exp'); if (ex) { const cl = S.idx.cidades.get(ctx.key).listaClientes[+ex.dataset.i]; ctx.expand.has(cl.key) ? ctx.expand.delete(cl.key) : ctx.expand.add(cl.key); return renderJanCidade(ctx); }
      const nm = t.closest('.cli-nome'); if (nm && !t.closest('.lib')) { const i = +nm.dataset.i, cl = S.idx.cidades.get(ctx.key).listaClientes[i], dsp = cl.notas.filter(disponivel); if (dsp.length) marcarCliente(ctx, i, !dsp.every(n => ctx.draft.has(n.id))); }
    });
    jan.addEventListener('change', e => {
      const t = e.target;
      if (t.classList.contains('cl-chk')) marcarCliente(ctx, +t.dataset.i, t.checked);
      else if (t.classList.contains('nt-chk')) { t.checked ? ctx.draft.add(t.dataset.n) : ctx.draft.delete(t.dataset.n); renderJanCidade(ctx); }
      else if (t.classList.contains('co-chk')) { const it = RT.col.itemEm(ctx.key); if (it) { if (t.checked && S.carroAtivo == null) { t.checked = false; toast('Escolha um carro para levar a coleta.'); return; } RT.col.levar(it.id, t.checked ? S.carroAtivo : null); toast(t.checked ? '“Coleta de ' + it.nome + '” entrou na observação de ' + N.rotuloCarro(carroPorId(S.carroAtivo)) + '.' : 'Coleta tirada da rota.'); atualizarTudo(); } }
      else if (t.classList.contains('jc-ordem')) { ctx.ordem = t.value; renderJanCidade(ctx); }
      else if (t.classList.contains('jc-todos')) { for (const n of notasDaCidade(ctx.key).filter(disponivel)) { t.checked ? ctx.draft.add(n.id) : ctx.draft.delete(n.id); } renderJanCidade(ctx); }
    });
    jan.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.target.closest('select') && draftSujo(ctx) && !e.target.closest('button')) { e.preventDefault(); concluirCidade(ctx); } });
    jan.addEventListener('pointerdown', () => { if (S.cidadeAberta !== ctx.key) { S.cidadeAberta = ctx.key; S.mapa.setSelecionada(ctx.key); enviar({ t: 'sel', key: ctx.key }); renderPend(); } });
    return jan;
  }
  function posicionarCidade(ctx, o) {
    const jan = ctx.el, area = jan.parentElement; if (!area) return;
    const W = area.clientWidth, H = area.clientHeight;
    const salvo = (() => { const p = U.pref.ler('pos:' + (jan.classList.contains('na-ext') ? 'ext:' : '') + 'cid', null); return p && isFinite(p.x) && isFinite(p.y) ? p : null; })();   // onde você deixou a última janela de cidade, as novas abrem (uma não cobre exatamente a outra)
    const anchor = (o.centrar || S.parede) ? { x: W / 2, y: H / 2 } : (S.mapa.posicaoDaCidade(ctx.key) || { x: W * 0.55, y: H * 0.3 });
    const w = jan.offsetWidth; let x = anchor.x + 28; if (x + w > W - 8) x = anchor.x - w - 28; let y = anchor.y - 70;
    if (salvo) { x = salvo.x; y = salvo.y; }
    const outros = salvo ? [] : [...S.cidJan.values()].filter(c => c !== ctx && c.el.parentElement === area && !c.el.hidden).map(c => c.el);   // com posição que você deixou, abre EXATAMENTE nela
    for (let t = 0; t < 12 && outros.some(e => Math.abs((parseFloat(e.style.left) || 0) - x) < 20 && Math.abs((parseFloat(e.style.top) || 0) - y) < 20); t++) { x += 30; y += 30; }   // uma janela não cobre exatamente a outra
    U.posicionar(jan, area, x, y);
  }
  function abrirCidade(key, o) {
    o = o || {};
    if (!S.op || !S.idx || !S.idx.cidades.has(key)) return;
    if (!S.op.carros.length) { mutar('novo carro', () => { const c = N.novoCarro(S.op); S.carroAtivo = c.id; }); toast('Criei o Carro 1 para você começar.'); }
    if (S.carroAtivo == null || !carroPorId(S.carroAtivo)) S.carroAtivo = S.op.carros[0].id;
    let ctx = S.cidJan.get(key); const novo = !ctx;
    if (novo) { ctx = { key, id: 'c' + (++cidSeq), ordem: S.ordemCli, expand: new Set(), draft: new Set(), draft0: new Set(), el: null }; ctx.el = criarJanelaCidade(ctx); S.cidJan.set(key, ctx); resetDraft(ctx); }
    S.cidadeAberta = key;
    S.mapa.setBusca(null); enviar({ t: 'busca', b: null }); S.mapa.setSelecionada(key); enviar({ t: 'sel', key, centrar: !!o.centrar });
    ctx.el.hidden = false; ctx.el.style.zIndex = String(++U.z);
    if (novo) { atualizarBotoesExt(); if (S.parede && (S.janExt.size || U.pref.ler('cidExt', false))) janParaOutraTela(ctx.id, true, true); }   // quem trabalha com janelas na 2ª tela quer a da cidade lá também
    renderJanCidade(ctx); renderCarros(); renderPend();
    if (o.centrar) S.mapa.centrarEm(key, 140);
    if (novo) posicionarCidade(ctx, o);
    const l = $('.cid-lista', ctx.el); if (l && novo) l.scrollTop = 0;
  }
  function fecharCidade(ctx, silencioso) {
    if (ctx == null || typeof ctx === 'boolean') { silencioso = !!ctx; ctx = S.cidJan.get(S.cidadeAberta); }
    else if (typeof ctx === 'string') ctx = S.cidJan.get(ctx);
    if (!ctx) return;
    if (!silencioso && draftSujo(ctx)) toast('Marcações não concluídas foram descartadas.');
    S.cidJan.delete(ctx.key); ctx.el.remove();
    if (S.janExt.delete(ctx.id)) { U.pref.gravar('janExt', [...S.janExt]); ajustarPadMapa(); }
    if (S.cidadeAberta === ctx.key) { S.cidadeAberta = [...S.cidJan.keys()].pop() || null; S.mapa && S.mapa.setSelecionada(S.cidadeAberta); enviar({ t: 'sel', key: S.cidadeAberta }); }
    renderPend();
  }
  function fecharTodasCidades(silencioso) { for (const ctx of [...S.cidJan.values()]) fecharCidade(ctx, silencioso); }

  function chipPos(carros) {
    return [...carros.entries()].map(([id, q]) => { const c = carroPorId(id); return c ? '<span class="chip-pos" style="--cor:' + c.cor + '">' + N.rotuloCarro(c) + (q > 1 ? ' · ' + q : '') + '</span>' : ''; }).join('');
  }
  const docHtml = cl => cl.doc ? '<small class="cli-doc">' + esc(N.fmtDoc(cl.doc)) + '</small>' : '';
  function renderJanCidade(ctx) {
    if (S.modoMapa) return;
    if (!ctx) { for (const x of [...S.cidJan.values()]) renderJanCidade(x); return; }
    const jan = ctx.el;
    if (!S.idx || !S.op) return;
    const c = S.idx.cidades.get(ctx.key);
    if (!c) { fecharCidade(ctx, true); return; }
    const rc = S.res.cidades.find(x => x.cidade === c), car = carroPorId(S.carroAtivo);
    const foco = document.activeElement && jan.contains(document.activeElement) ? { cls: document.activeElement.className, i: document.activeElement.dataset.i, n: document.activeElement.dataset.n } : null;
    const rolagem = $('.cid-lista', jan) ? $('.cid-lista', jan).scrollTop : 0;
    const tot = N.somar(c.notas);
    const disp = c.notas.filter(disponivel);
    const selDisp = disp.filter(n => ctx.draft.has(n.id)).length;
    let clientes = c.listaClientes.slice();
    const vcli = cl => N.somar(cl.notas).valor;
    const vvol = cl => N.somar(cl.notas).vol;
    if (ctx.ordem === 'vol') clientes.sort((a, b) => vvol(b) - vvol(a) || cmp(a.nome, b.nome));
    else if (ctx.ordem === 'peso') clientes.sort((x, y) => N.somar(y.notas).peso - N.somar(x.notas).peso || cmp(x.nome, y.nome));
    else if (ctx.ordem === 'maior') clientes.sort((a, b) => vcli(b) - vcli(a) || cmp(a.nome, b.nome));
    else if (ctx.ordem === 'menor') clientes.sort((a, b) => vcli(a) - vcli(b) || cmp(a.nome, b.nome));
    jan.style.setProperty('--cor', S.alvoBase ? N.BASE_COR : car ? car.cor : 'var(--teal)');   // com 'Base' escolhida a janela inteira (título, Concluir) fica VERMELHA
    const est = { pendente: 'Sem carro', parcial: 'Falta nota', completa: 'Completa', cinza: 'Não vai hoje' }[rc.estado];
    const sel = c.notas.filter(n => ctx.draft.has(n.id)), st = N.somar(sel), par = new Set(sel.map(N.chaveCliente)).size;
    const linhas = clientes.map(cl => {
      const e = N.estadoCliente(cl, S.op.atrib), dsp = cl.notas.filter(disponivel), nsel = dsp.filter(n => ctx.draft.has(n.id)).length;
      const cinza = dsp.length === 0, meu = cl.notas.some(n => S.op.atrib[n.id] === S.carroAtivo);
      const t = N.somar(cl.notas), exp = ctx.expand.has(cl.key);
      /* cor da reentrega no cliente: 1 NF = a cor dela (D+1 laranja, D+2+ vermelha); mais de uma NF = laranja (o vermelho aparece em cada NF) */
      const nvs = cl.notas.map(n => N.reentNivel(S.op, n.id)).filter(x => x > 0), clNv = !nvs.length ? 0 : cl.notas.length > 1 ? 1 : Math.max(...nvs);
      const idx = c.listaClientes.indexOf(cl);
      const outros = new Map([...e.carros].filter(([id]) => id !== S.carroAtivo));
      let h = '<div class="cli' + (cinza ? ' cinza' : '') + (meu ? ' meu' : '') + (cl.dup ? ' dup' : cl.reent ? (clNv === 2 ? ' reent2' : ' reent') : '') + '"><div class="cli-lin">' +
        '<input type="checkbox" class="cl-chk" data-i="' + idx + '"' + (nsel && nsel === dsp.length ? ' checked' : '') + (cinza ? ' disabled' : '') + ' aria-label="Levar ' + esc(cl.nome) + ' neste carro">' +
        '<button type="button" class="cli-exp" data-i="' + idx + '" aria-expanded="' + exp + '" aria-label="Ver notas">▸</button>' +
        '<div class="cli-nome" data-i="' + idx + '" title="Botão direito: editar informações e observação"><b>' + esc(cl.nome) + chipPos(outros) + (cl.estrela ? '<span class="est-tag" title="Prioridade">★</span>' : '') + (cl.dup ? '<span class="re-tag vm">⛔ DUPLICADO</span>' : cl.reent ? '<span class="re-tag' + (clNv === 2 ? ' vm' : '') + '">🚚 REENTREGA</span>' : '') + (cinza && outros.size ? '<button type="button" class="lib" data-libc="' + idx + '">liberar</button>' : '') + '</b>' +
        '<small>' + esc(cl.end) + (cl.num && cl.num !== '0' ? ', ' + esc(cl.num) : '') + (cl.bairro ? ' · ' + esc(cl.bairro) : '') + '</small>' + docHtml(cl) + '</div>' +
        '<div class="cli-num">' + m$(t.valor) + '<small>' + t.notas + ' nota' + (t.notas > 1 ? 's' : '') + ' · ' + i$(t.vol) + ' vol · <b title="Peso total do cliente">' + kg$(t.peso) + ' kg</b></small></div></div>';
      if (exp) {
        h += '<div class="nts">' + cl.notas.slice().sort((a, b) => b.valor - a.valor).map(n => {
          const a = S.op.atrib[n.id], outro = a != null && a !== S.carroAtivo;
          const rd = N.reentDe(S.op, n.id), rx = S.op.reent && S.op.reent[n.id];
          const est = S.op.prioridade && S.op.prioridade[n.id];
          return '<div class="nt' + (est ? ' prio' : '') + (outro ? ' cinza' : '') + (rd === 'dup' ? ' dup' : rd ? (N.reentNivel(S.op, n.id) === 2 ? ' reent2' : ' reent') : '') + '"><input type="checkbox" class="nt-chk" data-n="' + esc(n.id) + '"' + (ctx.draft.has(n.id) ? ' checked' : '') + (outro ? ' disabled' : '') + ' aria-label="NF ' + esc(n.nf) + '">' +
            '<div class="l1">' + (est ? '<span class="est-tag">★</span> ' : '') + 'NF ' + esc(n.nf) + ' <span>· ' + esc(n.origem.replace(/\.xml$/i, '')) + ' · ' + i$(n.vol) + ' vol · ' + kg$(n.peso) + ' kg</span>' + (rd ? '<span class="re-tag' + (rd === 'dup' || N.reentNivel(S.op, n.id) === 2 ? ' vm' : '') + '">' + (rd === 'dup' ? '⛔ pedido duplicado' : '🚚 reentrega D+' + Math.max(1, N.reentNivel(S.op, n.id) === 2 ? N.diasEntre(rx.prim || rx.de, S.op.data) : 1)) + ' · veio dia ' + esc(rx.de.slice(8, 10) + '/' + rx.de.slice(5, 7)) + '</span>' : '') + (outro ? chipPos(new Map([[a, 1]])) + '<button type="button" class="lib" data-libn="' + esc(n.id) + '">liberar</button>' : '') + '</div>' +
            '<div class="v">' + m$(n.valor) + '</div></div>';
        }).join('') + '</div>';
      }
      return h + '</div>';
    }).join('');
    const foraHtml = (c.listaFora || []).map(cl => {
      const t = N.somar(cl.notas), ids = cl.notas.map(n => n.id), mais = cl.notas.length > 1;
      const motivo = n => (S.op.status && S.op.status[n.id] && S.op.status[n.id].tipo === 'agendamento') ? 'agendada' : 'tirada pelo Romaneio';
      return '<div class="cli nao-vai"><div class="cli-lin"><input type="checkbox" class="vol-fora" data-volta="' + esc(ids.join(',')) + '" aria-label="Voltar para a rota: ' + esc(cl.nome) + '" title="Marque para devolver ' + (mais ? 'todas as notas deste cliente' : 'esta nota') + ' à rota"><span></span><div class="cli-nome nv"><b>' + esc(cl.nome) + '</b><small>' + esc(cl.end) + (cl.num && cl.num !== '0' ? ', ' + esc(cl.num) : '') + (cl.bairro ? ' · ' + esc(cl.bairro) : '') + (mais ? '' : ' · NF ' + esc(cl.notas[0].nf) + ' (' + motivo(cl.notas[0]) + ')') + '</small>' + docHtml(cl) + '</div><div class="cli-num">' + m$(t.valor) + '<small>' + t.notas + ' nota' + (t.notas > 1 ? 's' : '') + ' · ' + i$(t.vol) + ' vol</small></div></div>' +
        (mais ? '<div class="nts">' + cl.notas.map(n => '<div class="nt"><input type="checkbox" class="vol-fora" data-volta="' + esc(n.id) + '" aria-label="Voltar a NF ' + esc(n.nf) + ' para a rota"><div class="l1">NF ' + esc(n.nf) + ' <span>· ' + motivo(n) + '</span></div><div class="v">' + m$(n.valor) + '</div></div>').join('') + '</div>' : '') + '</div>';
    }).join('');
    const nAg = (c.agNotas || []).length, nRom = (c.notasFora || []).length - nAg;
    const avisoNv = (c.notasFora && c.notasFora.length) ? '<div class="cid-nao-vai"><b>' + (c.agend ? 'Esta cidade só tem agendamento: não vai hoje.' : c.cinza ? 'Esta cidade não vai hoje.' : (c.notasFora.length + ' nota(s) não vão hoje.')) + '</b> ' + (nAg ? '⏰ ' + nAg + ' nota(s) de agendamento (veja a janela Agendados). ' : '') + (nRom > 0 ? 'Tiradas pelo Romaneio. ' : '') + 'Dá para ver, mas <b>não dá para pôr em carro</b>. ' + (nRom > 0 ? '<button type="button" class="lib" data-a="abrirrom">abrir Romaneios</button>' : '<button type="button" class="lib" data-a="abriragend">abrir Agendados</button>') + '</div>' : '';
    jan.innerHTML =
      '<div class="jan-cab"><b>' + esc(c.nome) + ' <small class="tag">' + esc(c.uf) + '</small></b><span class="estado ' + rc.estado + '">' + est + '</span><button type="button" class="jan-x" data-a="fechar" aria-label="Fechar">✕</button></div>' +
      '<div class="cid-info"><span><b>' + c.listaClientes.length + '</b> clientes</span><span><b>' + tot.notas + '</b> notas</span><span><b>' + i$(tot.vol) + '</b> vol</span><span><b>' + m$(tot.valor) + '</b></span>' +
      (rc.estado === 'parcial' ? '<span style="color:var(--amarTxt)">faltam <b>' + rc.livres.notas + '</b> nota(s) · ' + m$(rc.livres.valor) + '</span>' : '') + (c.semPosicao ? '<span style="color:var(--no)">cidade sem posição no mapa</span>' : '') + (c.fora ? '<span style="color:var(--mudo)">FORA DE ROTA</span>' : '') + (c.code ? '<button type="button" class="lib" data-a="forarota">' + (c.fora ? 'trazer para a rota' : 'marcar como fora de rota') + '</button>' : '') + '</div>' +
      (RT.obs ? RT.obs.faixa(c) : '') +
      '<div class="cid-ctrl">' + chipsAlvo() +
      '<select class="filtro jc-ordem" hidden style="min-height:28px;padding:1px 6px;font-size:.78rem" aria-label="Ordenar clientes"><option value="nome"' + (ctx.ordem === 'nome' ? ' selected' : '') + '>A–Z</option><option value="vol"' + (ctx.ordem === 'vol' ? ' selected' : '') + '>Maior volume</option><option value="maior"' + (ctx.ordem === 'maior' ? ' selected' : '') + '>Maior valor</option><option value="peso"' + (ctx.ordem === 'peso' ? ' selected' : '') + '>Maior peso</option><option value="menor"' + (ctx.ordem === 'menor' ? ' selected' : '') + '>Menor valor</option></select>' +
      '<label style="display:flex;gap:5px;align-items:center;cursor:pointer"><input type="checkbox" class="jc-todos" data-a="todos"' + (disp.length && selDisp === disp.length ? ' checked' : '') + (disp.length ? '' : ' disabled') + '> todos</label></div>' +
      avisoNv +
      '<div class="cid-lista">' + coletaLinha(c) + (linhas || (foraHtml ? '' : '<div class="vazio-lista">Sem clientes.</div>')) + (foraHtml ? '<div class="cid-nv-tit" style="padding:6px 10px;font-size:.72rem;font-weight:700;color:var(--mudo)">NÃO VÃO HOJE (indisponíveis)</div>' + foraHtml : '') + '</div>' +
      '<div class="cid-rod"><div class="sel">' + (sel.length ? '<b>' + sel.length + '</b> nota(s) · <b>' + par + '</b> parada(s)<br><b>' + i$(st.vol) + '</b> vol · <b>' + m$(st.valor) + '</b>' : 'Marque os clientes (ou abra ▸ para escolher notas) e clique em Concluir.') + '</div>' +
      '<button type="button" class="btn" data-a="cancelar">Cancelar</button><button type="button" class="btn concluir" data-a="concluir"' + (draftSujo(ctx) && (car || S.alvoBase) ? '' : ' disabled') + '>Concluir' + (S.alvoBase ? ' → Base' : car ? ' → ' + N.rotuloCarro(car) : '') + '</button></div>';
    atualizarBotoesExt();   // o título foi refeito: devolve o botão da segunda tela
    const l = $('.cid-lista', jan); if (l) l.scrollTop = rolagem;
    const areaH = (jan.parentElement || $('#mapa-area')).clientHeight, topo = parseFloat(jan.style.top) || 0;
    if (topo + jan.offsetHeight > areaH - 6) jan.style.top = Math.max(6, areaH - jan.offsetHeight - 6) + 'px';
    if (foco) {
      const seletor = foco.n != null ? '.nt-chk[data-n="' + CSS.escape(foco.n) + '"]' : foco.i != null ? '.' + String(foco.cls).split(' ')[0] + '[data-i="' + foco.i + '"]' : null;
      const el = seletor && jan.querySelector(seletor); if (el) el.focus();
    }
  }
  function marcarCliente(ctx, i, marcar) {
    const c = S.idx.cidades.get(ctx.key), cl = c.listaClientes[i]; if (!cl) return;
    for (const n of cl.notas.filter(disponivel)) { if (marcar) ctx.draft.add(n.id); else ctx.draft.delete(n.id); }
    renderJanCidade(ctx);
  }
  async function concluirCidade(ctx) {
    const c = S.idx.cidades.get(ctx.key), car = carroPorId(S.carroAtivo); if (!c || (!car && !S.alvoBase)) return;
    if (S.alvoBase) {   // Levar para: Base
      const ids = c.notas.filter(n => ctx.draft.has(n.id) && S.op.atrib[n.id] == null).map(n => n.id), nome = c.nome; fecharCidade(ctx, true);
      if (!ids.length) return;
      mutar('Base ← ' + nome, () => N.marcarBase(S.op, S.idx, ids, true));
      toast(nome + ' → Base: ' + ids.length + ' nota(s) ficaram no galpão. Amanhã entram como reentrega.', { rotulo: 'Desfazer', fn: desfazer }); return;
    }
    const add = c.notas.filter(n => ctx.draft.has(n.id) && S.op.atrib[n.id] !== car.id).map(n => n.id);
    const rem = c.notas.filter(n => !ctx.draft.has(n.id) && S.op.atrib[n.id] === car.id).map(n => n.id);
    if (!add.length && !rem.length) { fecharCidade(ctx, true); return; }
    let dest = car;
    if (add.length && temPar(car.id)) { const id = await perguntarRota(car.id); if (id == null) return; dest = carroPorId(id); }
    const nome = c.nome, vAdd = N.somar(c.notas.filter(n => add.includes(n.id)));
    fecharCidade(ctx, true);
    mutar('' + N.rotuloCarro(dest) + ' ↔ ' + nome, () => {
      if (add.length) N.alocar(S.op, S.idx, add, dest.id);
      if (rem.length) N.alocar(S.op, S.idx, rem, null);
    });
    toast(nome + ' → ' + N.rotuloCarro(dest) + ': ' + (add.length ? '+' + add.length + ' nota(s) (' + m$(vAdd.valor) + ')' : '') + (rem.length ? (add.length ? ', ' : '') + rem.length + ' devolvida(s)' : ''), { rotulo: 'Desfazer', fn: desfazer });
  }
  function liberar(ids, rotulo) {
    mutar(rotulo, () => N.alocar(S.op, S.idx, ids, null));
    for (const ctx of S.cidJan.values()) resetDraftMantendoMarcas(ctx);
    renderJanCidade();
  }
  function resetDraftMantendoMarcas(ctx) { // depois de liberar, mantém o que o usuário já tinha marcado
    const ant = new Set(ctx.draft); resetDraft(ctx); for (const id of ant) ctx.draft.add(id);
    ctx.draft0 = new Set(notasDaCidade(ctx.key).filter(n => S.op.atrib[n.id] === S.carroAtivo).map(n => n.id));
  }

  /* ================= notas ================= */
  function renderNotas() {
    const op = S.op, f = S.nf;
    $('#notas-sub').textContent = op ? op.nome + ' · ' + U.dataBR(op.data) + ' · ' + i$(op.notas.length) + ' nota(s) · ' + S.res.cont.completa + ' cidade(s) completa(s).' : 'Nenhuma operação aberta.';
    const sc = $('#n-carro'), so = $('#n-origem');
    if (!op) { $('#n-tabela').innerHTML = ''; $('#n-rodape').textContent = ''; return; }
    const vc = sc.value, vo = so.value;
    sc.innerHTML = '<option value="">Todos os carros</option><option value="livre">Sem carro (livres)</option>' + op.carros.map(c => '<option value="' + c.id + '">' + N.rotuloCarro(c) + (c.motorista ? ' · ' + esc(c.motorista) : '') + '</option>').join('');
    so.innerHTML = '<option value="">Todas as origens</option>' + [...S.res.origens.keys()].sort(cmp).map(o => '<option value="' + esc(o) + '">' + esc(o) + '</option>').join('');
    sc.value = vc; so.value = vo; f.carro = sc.value; f.origem = so.value;
    const q = N.norm(f.q);
    let lista = op.notas.filter(n => {
      const a = op.atrib[n.id];
      if (f.carro === 'livre' && a != null) return false;
      if (f.carro && f.carro !== 'livre' && String(a) !== f.carro) return false;
      if (f.origem && n.origem !== f.origem) return false;
      if (q && !(N.norm(n.nf + ' ' + n.cliente + ' ' + n.cidade + ' ' + n.chave + ' ' + n.end).includes(q))) return false;
      return true;
    });
    const chave = { nf: n => n.nf, origem: n => n.origem, cliente: n => N.norm(n.cliente), cidade: n => N.norm(n.cidade), vol: n => n.vol, peso: n => n.peso, valor: n => n.valor, carro: n => op.atrib[n.id] == null ? 0 : op.atrib[n.id] };
    const kf = chave[f.ord] || chave.nf;
    lista.sort((a, b) => { const x = kf(a), y = kf(b); return (typeof x === 'number' ? x - y : cmp(x, y)) * f.dir; });
    const t = N.somar(lista), MAX = 1500, ver = lista.slice(0, MAX);
    const th = (k, rot, dir) => '<th data-ord="' + k + '" class="' + (dir ? 'dir' : '') + '">' + rot + (f.ord === k ? (f.dir > 0 ? ' ▲' : ' ▼') : '') + '</th>';
    $('#n-tabela').innerHTML = '<thead><tr>' + th('nf', 'NF') + th('origem', 'Origem') + th('cliente', 'Cliente') + th('cidade', 'Cidade') + th('vol', 'Vol', 1) + th('peso', 'Peso kg', 1) + th('valor', 'Valor', 1) + th('carro', 'Carro') + '<th>Situação</th><th>Bipada</th></tr></thead><tbody>' +
      ver.map(n => {
        const a = op.atrib[n.id], c = a != null ? carroPorId(a) : null;
        const nv = N.reentNivel(op, n.id);
        return '<tr class="nt-' + (nv >= 2 ? 'velha' : nv === 1 ? 'ontem' : 'hoje') + '" data-nid="' + esc(n.id) + '" title="Botão direito: editar informações"><td>' + esc(n.nf) + '</td><td>' + esc(n.origem.replace(/\.xml$/i, '')) + '</td><td title="' + esc(n.cliente) + '">' + esc(n.cliente) + '</td><td>' + esc(n.cidade) + '/' + esc(n.uf) + '</td><td class="dir">' + n.vol + '</td><td class="dir">' + N.fmtPeso(n.peso) + '</td><td class="dir">' + m$(n.valor) + '</td><td>' +
          (c ? '<span class="carro-tag" style="--cor:' + c.cor + '">' + N.rotuloCarro(c) + '</span>' : '<span class="livre-tag">livre</span>') + '</td><td>' + ({ presente: 'Presente', agendamento: '<b style="color:var(--amarTxt)">Agendamento</b>', divergencia: '<b style="color:var(--no)">Divergência</b>' }[N.estadoNota(op, n)]) + '</td><td>' + ((op.bipes || {})[n.id] ? '<span style="color:var(--ok);font-weight:700" title="Bipada às ' + new Date(op.bipes[n.id].em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) + '">✓</span>' : '') + '</td></tr>';
      }).join('') + '</tbody><tfoot><tr><td colspan="4">' + i$(t.notas) + ' nota(s)</td><td class="dir">' + i$(t.vol) + '</td><td class="dir">' + N.fmtPeso(t.peso) + '</td><td class="dir">' + m$(t.valor) + '</td><td></td><td></td><td></td></tr></tfoot>';
    $('#n-rodape').textContent = lista.length > MAX ? 'Mostrando as primeiras ' + MAX + ' de ' + lista.length + '. Use a busca para afunilar. Os totais acima valem para todas as ' + lista.length + '.' : 'Peso ausente no XML conta como zero.';
  }

  /* ================= folha de rotas ================= */
  function renderFolha() {
    const box = $('#folha');
    if (!S.op) { box.innerHTML = '<p class="sub">Nenhuma operação aberta.</p>'; return; }
    if (document.activeElement && document.activeElement.closest && document.activeElement.closest('#folha .fl-obs')) return;   // não atrapalha quem está escrevendo a observação
    const todos = folhaOrdenados(), cars = S.folhaSel ? todos.filter(c => S.folhaSel.has(c.carro.id)) : todos;
    if (!cars.length) { box.innerHTML = '<p class="sub">Nenhum veículo ainda. Crie um carro e monte as rotas.</p>'; return; }
    const agora = new Date(), obs = folhaObsMap();
    const tot = cars.reduce((t, c) => ({ vol: t.vol + c.vol, par: t.par + c.paradas, val: t.val + c.valor, kg: t.kg + c.peso }), { vol: 0, par: 0, val: 0, kg: 0 });
    const faltam = S.res.rota.notas - S.res.alocRota.notas;
    const kmTxt2 = c => { const k = kmDe(c.carro); return k.n ? (k.faltam ? '…' : Math.round(k.km).toLocaleString('pt-BR') + ' km') : '—'; };
    const kt = RT.kmj.total();
    const h = (faltam ? '<div class="folha-aviso">⚠ Esta folha ainda não está completa: faltam ' + faltam + ' nota(s) (' + m$(S.res.rota.valor - S.res.alocRota.valor) + ') sem carro.</div>' : '') +
      '<div class="fl">' + U.cabRel('ROTA ' + U.dataBR(S.op.data), 'Emitida às ' + agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) + ' · ' + cars.length + ' rota(s)') + '<div class="fl-grade">' +
      cars.map((c, i) => '<div class="fl-v" draggable="true" data-fid="' + c.carro.id + '" style="--c:' + esc(c.carro.cor) + '"><div class="fl-h"><span class="fl-nome">' + esc(N.rotuloCarro(c.carro).toUpperCase()) + '</span>' +
        '<span class="fl-grip" title="Arraste para mudar a ordem desta rota na folha" aria-hidden="true">⠿</span></div>' +
        '<div class="fl-cid">' + (c.cidades.length ? c.cidades.map((x, k) => '<div class="fl-lin"><i>' + (k + 1) + '</i><span>' + esc(N.norm(x.nome)) + '</span></div>').join('') : '<div class="fl-lin fl-vazio"><span>sem cidades</span></div>') + '</div>' +
        '<div class="fl-obs" contenteditable="true" spellcheck="false" data-fobs="' + c.carro.id + '" data-ph="Escreva aqui: Coleta de…, Agendamento…">' + esc(obs[c.carro.id] || '') + '</div>' +
        '<div class="fl-est"><div><small>VOLUMES</small><b>' + i$(c.vol) + '</b></div><div><small>PARADAS</small><b>' + c.paradas + '</b></div><div class="vl"><small>VALOR</small><b>' + m$(c.valor) + '</b></div><div><small>KM TOTAL</small><b>' + kmTxt2(c) + '</b></div></div></div>').join('') +
      '</div><div class="fl-tot"><div><small>ROTAS</small><b>' + cars.length + '</b></div><div><small>VOLUMES</small><b>' + i$(tot.vol) + '</b></div><div><small>PARADAS</small><b>' + i$(tot.par) + '</b></div><div><small>VALOR</small><b>' + m$(tot.val) + '</b></div><div><small>KM TOTAL</small><b>' + (kt.faltam ? '…' : Math.round(kt.km).toLocaleString('pt-BR') + ' km') + '</b></div></div><div class="fl-pag2">' + folhaBase() + '</div></div>';
    box.innerHTML = h;
  }
  /* ordem das rotas na folha e observação de cada uma ficam só no aparelho (pref por operação); não mexem na operação */
  /* BASE: último quadro da folha (fixo, vermelho, não arrasta e não entra nos totais): o que ficou no galpão */
  function folhaBase() {
    const o = S.op, ns = o.notas.filter(n => N.naBase(o, n)), por = new Map();
    for (const n of ns) { const k = N.norm(n.cidade); por.set(k, (por.get(k) || 0) + 1); }
    const t = N.somar(ns);
    return '<div class="fl-v fl-base" data-base="1" style="--c:' + N.BASE_COR + '"><div class="fl-h"><span class="fl-nome">BASE</span></div>' +
      '<div class="fl-cid">' + (por.size ? [...por.entries()].map(([k, q], i) => '<div class="fl-lin"><i>' + (i + 1) + '</i><span>' + esc(k) + ' <small>(' + q + ' nota' + (q > 1 ? 's' : '') + ')</small></span></div>').join('') : '<div class="fl-lin fl-vazio"><span>nada ficou na Base</span></div>') + '</div>' +
      '<div class="fl-est"><div><small>NOTAS</small><b>' + ns.length + '</b></div><div><small>VOLUMES</small><b>' + i$(t.vol) + '</b></div><div class="vl"><small>VALOR</small><b>' + m$(t.valor) + '</b></div></div></div>';
  }
  const folhaObsMap = () => (S.op && U.pref.ler('folhaObs:' + S.op.id, null)) || {};
  function folhaOrdenados() {
    const ord = (S.op && U.pref.ler('folhaOrd:' + S.op.id, null)) || [], pos = id => { const i = ord.indexOf(id); return i < 0 ? 1e6 : i; };
    return S.res.carros.map((c, i) => ({ c, i })).sort((a, b) => pos(a.c.carro.id) - pos(b.c.carro.id) || a.i - b.i).map(x => x.c);
  }
  /* a ordem é UMA só: vale na Folha de rotas e na janela Rotas (pref folhaOrd:<operação>) */
  function moverParaAntes(de, alvo) {   // soltar um quadro sobre outro: os DOIS apenas trocam de lugar; os demais não se mexem
    const ids = folhaOrdenados().map(c => c.carro.id), i = ids.indexOf(de), k = ids.indexOf(alvo); if (i < 0 || k < 0 || i === k) return;
    [ids[i], ids[k]] = [ids[k], ids[i]];
    U.pref.gravar('folhaOrd:' + S.op.id, ids); S._ordV = null; S.ordemCar = 'nome'; renderFolha(); renderJanCarros();
  }
  function moverNaFolha(id, d) {
    const ids = folhaOrdenados().map(c => c.carro.id), i = ids.indexOf(id), j = i + d;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]]; U.pref.gravar('folhaOrd:' + S.op.id, ids); renderFolha();
  }
  function ligarFolha() {
    const box = $('#folha');
    let arrF = null;   // arrastar o quadro da rota muda a ordem (a mesma da janela Rotas)
    box.addEventListener('dragstart', e => { const v = e.target.closest && e.target.closest('.fl-v[data-fid]'); if (!v || e.target.closest('.fl-obs')) { e.preventDefault(); return; } arrF = +v.dataset.fid; v.classList.add('arrastando-v'); try { e.dataTransfer.setData('text/plain', 'rota'); e.dataTransfer.effectAllowed = 'move'; } catch (x) { /* ok */ } });
    box.addEventListener('dragover', e => { const v = e.target.closest && e.target.closest('.fl-v[data-fid]'); if (arrF == null || !v || +v.dataset.fid === arrF) return; e.preventDefault(); box.querySelectorAll('.fl-v.alvo-v').forEach(x => x.classList.remove('alvo-v')); v.classList.add('alvo-v'); });
    box.addEventListener('drop', e => { const v = e.target.closest && e.target.closest('.fl-v[data-fid]'); if (arrF == null || !v) return; e.preventDefault(); const de = arrF, alvo = +v.dataset.fid; arrF = null; if (de !== alvo) moverParaAntes(de, alvo); else renderFolha(); });
    box.addEventListener('dragend', () => { arrF = null; box.querySelectorAll('.arrastando-v,.alvo-v').forEach(x => x.classList.remove('arrastando-v', 'alvo-v')); });
    box.addEventListener('input', e => { const o = e.target.closest('[data-fobs]'); if (!o || !S.op) return; const m = folhaObsMap(), t = o.textContent.replace(/\s+/g, ' ').trim(); if (t) m[o.dataset.fobs] = t.slice(0, 120); else delete m[o.dataset.fobs]; U.pref.gravar('folhaObs:' + S.op.id, m); });
    box.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.closest('[data-fobs]')) { e.preventDefault(); e.target.blur(); } });
  }

  /* pop-up "quais veículos?" (folha e etiquetas): devolve o conjunto de ids marcados, ou null */
  async function escolherVeiculos(titulo, aviso, botao, comBase) {
    const cars = folhaOrdenados();
    const marcado = c => !S.folhaUlt || S.folhaUlt.has(c.carro.id);
    const html = '<h2>' + titulo + '</h2><p class="sub" style="margin:0 0 8px">' + aviso + '</p>' +
      '<label class="imp-todos"><input type="checkbox" id="imp-todos"> <b>Todos</b></label><div class="imp-lista" id="imp-lista">' +
      cars.map(c => '<label class="imp-it" style="--c:' + esc(c.carro.cor) + '"><input type="checkbox" data-imp="' + c.carro.id + '"' + (marcado(c) ? ' checked' : '') + '> <i></i><span>' + esc(N.rotuloCarro(c.carro)) + '</span></label>').join('') +
      (comBase ? '<label class="imp-it" style="--c:' + N.BASE_COR + '"><input type="checkbox" data-imp="base"' + (U.pref.ler('etqBase', false) ? ' checked' : '') + '> <i></i><span>BASE (o que ficou)</span></label>' : '') + '</div>' +
      '<div class="botoes"><button class="btn" data-n type="button">Cancelar</button><button class="btn pri" id="imp-ok" type="button">' + botao + '</button></div>';
    return U.modal(html, (f, fechar) => {
      const its = () => [...f.querySelectorAll('[data-imp]:not([data-imp="base"])')], baseCx = () => f.querySelector('[data-imp="base"]'), todos = f.querySelector('#imp-todos'), ok = f.querySelector('#imp-ok');
      const sinc = () => { const nb = baseCx() && baseCx().checked ? 1 : 0, n = its().filter(i => i.checked).length; todos.checked = n === its().length; todos.indeterminate = n > 0 && n < its().length; ok.disabled = n + nb === 0; ok.textContent = n ? botao + ' ' + n + ' veículo' + (n > 1 ? 's' : '') + (nb ? ' + Base' : '') : (nb ? botao + ' a Base' : botao); };
      todos.onchange = () => { its().forEach(i => { i.checked = todos.checked; }); sinc(); };
      f.querySelector('#imp-lista').addEventListener('change', sinc); sinc();
      f.querySelector('[data-n]').onclick = () => fechar(null);
      ok.onclick = () => fechar(new Set([...its().filter(i => i.checked).map(i => +i.dataset.imp), ...(baseCx() && baseCx().checked ? ['base'] : [])]));
    });
  }
  /* Imprimir a folha: antes pergunta QUAIS veículos sairão (para recortar os quadrinhos e entregar a cada motorista) */
  async function imprimirFolha() {
    if (!S.op || !S.res) { toast('Nenhuma operação aberta.'); return; }
    if (!S.res.carros.length) { toast('Nenhum veículo ainda. Crie um carro primeiro.'); return; }
    const sel = await escolherVeiculos('Imprimir a folha de rotas', 'Marque os veículos que você quer imprimir. Só os marcados saem na folha. DICA para sair maior e sem data, título e link: na janela de impressão do navegador abra “Mais definições”, desmarque “Cabeçalhos e rodapés” e deixe “Margens” em “Nenhuma”. O navegador lembra dessa escolha.', 'Imprimir');
    if (!sel || !sel.size) return;
    S.folhaUlt = sel; S.folhaSel = sel.size === S.res.carros.length ? null : sel; renderFolha();
    const fim = () => { window.removeEventListener('afterprint', fim); S.folhaSel = null; renderFolha(); };
    window.addEventListener('afterprint', fim);
    setTimeout(() => { ajustarFolhaUmaPagina(); U.imprimir('folha'); }, 60);
  }
  /* WHATSAPP: a folha de rotas (sem a Base) vira UMA imagem JPEG grande, desenhada no canvas com o mesmo visual do papel (como o checklist do Health Search) */
  const escurecer = (cor, parte) => { const m = /^#([0-9a-f]{6})$/i.exec(String(cor || '')); const n = m ? parseInt(m[1], 16) : 0x333333; return 'rgb(' + [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.round(v * parte)).join(',') + ')'; };
  async function imagemFolha(ids) {
    const cars = folhaOrdenados().filter(c => ids.has(c.carro.id)), obs = folhaObsMap();
    const F1 = '"Barlow Semi Condensed", Arial, sans-serif', fonte = (p, peso) => (peso || 700) + ' ' + p + 'px ' + F1;
    try { await Promise.all([600, 700, 800].map(p => document.fonts.load(fonte(16, p)))); } catch (e) { /* sai com a fonte do aparelho */ }
    const logo = await new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = 'icons/healthlog.png'; });
    const c = document.createElement('canvas'), g = c.getContext('2d');
    const CW = cars.length === 1 ? 460 : cars.length === 2 ? 340 : 300, GAP = 12, PAD = 24, TOPO = 82, CAB = 36, LIN = 27, EST = 24, TOT = 62, RODAPE = 14;
    const quebrar = (texto, larg) => {   // quebra em linhas que cabem na largura (palavra enorme é cortada)
      const out = [];
      for (const par of String(texto).split(/\n+/)) {
        let l = '';
        for (const p of par.split(/\s+/).filter(Boolean)) {
          const t = l ? l + ' ' + p : p;
          if (g.measureText(t).width <= larg) { l = t; continue; }
          if (l) out.push(l); l = p;
          while (g.measureText(l).width > larg && l.length > 1) { let k = l.length - 1; while (k > 1 && g.measureText(l.slice(0, k)).width > larg) k--; out.push(l.slice(0, k)); l = l.slice(k); }
        }
        if (l) out.push(l);
      }
      return out;
    };
    const cartoes = cars.map(x => {
      g.font = fonte(17);
      const cid = x.cidades.length ? x.cidades.map(v => quebrar(N.norm(v.nome), CW - 48)) : [['sem cidades']];
      g.font = fonte(15, 800);
      const rec = obs[x.carro.id] ? quebrar(obs[x.carro.id], CW - 18) : [];
      const corpo = cid.reduce((s, l) => s + LIN + (l.length - 1) * 19, 0), alt = CAB + corpo + (rec.length ? rec.length * 19 + 10 : 0) + EST * 4 + 8;
      return { x, cid, rec, alt };
    });
    /* quantas colunas: a imagem que chega mais perto de uma folha deitada */
    let melhor = null;
    for (let cols = 1; cols <= Math.min(8, cartoes.length); cols++) {
      const linhas = []; for (let i = 0; i < cartoes.length; i += cols) linhas.push(Math.max(...cartoes.slice(i, i + cols).map(k => k.alt)));
      const W = PAD * 2 + cols * CW + (cols - 1) * GAP, H = PAD + TOPO + linhas.reduce((s, h) => s + h + GAP, 0) + TOT + RODAPE;
      const erro = Math.abs(Math.log((W / H) / 1.3)) + (cols < 3 && cartoes.length >= 3 ? 1 : 0);
      if (!melhor || erro < melhor.erro) melhor = { cols, linhas, W, H, erro };
    }
    const { cols, linhas, W, H } = melhor, esc2 = Math.min(3.5, 4096 / Math.max(W, H));
    c.width = Math.round(W * esc2); c.height = Math.round(H * esc2); g.scale(esc2, esc2); g.textBaseline = 'alphabetic';
    const caixa = (x, y, w, h, cor) => { g.fillStyle = cor; g.fillRect(x, y, w, h); };
    const txt = (t, x, y, f, cor, alinha) => { g.font = f; g.fillStyle = cor || '#000'; g.textAlign = alinha || 'left'; g.fillText(t, x, y); g.textAlign = 'left'; };
    caixa(0, 0, W, H, '#fff');
    txt('ROTA ' + U.dataBR(S.op.data), PAD, PAD + 28, fonte(32, 800));
    txt('EMITIDA ÀS ' + new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) + ' · ' + cars.length + ' ROTA(S)', PAD, PAD + 50, fonte(14), '#444');
    if (logo) { const lh = 40, lw = lh * logo.width / logo.height, lx = W - PAD - lw - 20; caixa(lx, PAD, lw + 20, lh + 12, '#003B5B'); g.drawImage(logo, lx + 10, PAD + 6, lw, lh); }
    caixa(PAD, PAD + 62, W - PAD * 2, 3, '#000');
    let y = PAD + TOPO;
    for (let l = 0; l < linhas.length; l++) {
      for (let col = 0; col < cols; col++) {
        const k = cartoes[l * cols + col]; if (!k) break;
        const x = PAD + col * (CW + GAP), h = linhas[l], v = k.x;
        caixa(x, y, CW, CAB, escurecer(v.carro.cor, 0.52));
        g.font = fonte(19, 800); txt(quebrar(N.rotuloCarro(v.carro).toUpperCase(), CW - 18)[0] || '', x + 9, y + 24, fonte(19, 800), '#fff');
        let cy = y + CAB;
        k.cid.forEach((ls, i) => {
          const alt = LIN + (ls.length - 1) * 19;
          if (i % 2) caixa(x, cy, CW, alt, '#ececec');
          if (v.cidades.length) { caixa(x + 7, cy + 5, 20, 18, '#000'); txt(String(i + 1), x + 17, cy + 19, fonte(13, 800), '#fff', 'center'); }
          ls.forEach((t, n) => txt(t, x + 36, cy + 20 + n * 19, fonte(17)));
          caixa(x, cy + alt - 1, CW, 1, '#999'); cy += alt;
        });
        if (k.rec.length) { k.rec.forEach((t, n) => txt(t, x + 9, cy + 19 + n * 19, fonte(15, 800))); cy += k.rec.length * 19 + 10; }
        const km = kmDe(v.carro), base = y + h - EST * 4 - 6;
        caixa(x, base, CW, 2, '#000');
        [['VOLUMES', i$(v.vol)], ['PARADAS', String(v.paradas)], ['VALOR', m$(v.valor)], ['KM TOTAL', km.n ? (km.faltam ? '…' : Math.round(km.km).toLocaleString('pt-BR') + ' km') : '—']].forEach(([r, val], n) => {
          const ly = base + 20 + n * EST; txt(r + ':', x + 9, ly, fonte(13, 800)); txt(val, x + CW - 9, ly, fonte(18, 800), '#000', 'right');
        });
        g.strokeStyle = '#000'; g.lineWidth = 1.8; g.strokeRect(x, y, CW, h);
      }
      y += linhas[l] + GAP;
    }
    const tot = cars.reduce((t, v) => ({ vol: t.vol + v.vol, par: t.par + v.paradas, val: t.val + v.valor, km: t.km + (kmDe(v.carro).km || 0), falta: t.falta || !!kmDe(v.carro).faltam }), { vol: 0, par: 0, val: 0, km: 0, falta: false });
    caixa(PAD, y, W - PAD * 2, TOT - 8, '#000');
    const partes = [['ROTAS', String(cars.length)], ['VOLUMES', i$(tot.vol)], ['PARADAS', i$(tot.par)], ['VALOR', m$(tot.val)], ['KM TOTAL', tot.falta ? '…' : Math.round(tot.km).toLocaleString('pt-BR') + ' km']], passo = (W - PAD * 2) / partes.length;
    partes.forEach(([r, val], n) => { const mx = PAD + passo * n + passo / 2; txt(r, mx, y + 19, fonte(12), '#bbb', 'center'); let p = 22; g.font = fonte(p, 800); while (p > 9 && g.measureText(val).width > passo - 8) g.font = fonte(--p, 800); txt(val, mx, y + 43, fonte(p, 800), '#fff', 'center'); });
    const blob = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.95));
    return { blob, largura: c.width, altura: c.height };
  }
  async function baixarWhats() {
    if (!S.op || !S.res) { toast('Nenhuma operação aberta.'); return; }
    if (!S.res.carros.length) { toast('Nenhum veículo ainda. Crie um carro primeiro.'); return; }
    const sel = await escolherVeiculos('Imagem da folha para o WhatsApp', 'Marque os veículos que vão aparecer na imagem. A Base não entra. A imagem é baixada em JPEG: é só anexar no WhatsApp (marque “HD” para não perder qualidade).', 'Baixar imagem de');
    if (!sel || !sel.size) return;
    S.folhaUlt = sel;
    try {
      const img = await imagemFolha(sel);
      if (!img.blob) throw new Error('o navegador não gerou a imagem');
      U.baixar('rota-' + S.op.data + '.jpg', img.blob, 'image/jpeg');
      const faltam = S.res.rota.notas - S.res.alocRota.notas, semKm = folhaOrdenados().some(c => sel.has(c.carro.id) && kmDe(c.carro).faltam);
      toast(faltam ? '⚠ Imagem baixada, mas ainda há ' + faltam + ' nota(s) sem carro.' : semKm ? '⚠ Imagem baixada, mas algum KM ainda estava sendo calculado (…).' : 'Imagem baixada. Agora é só anexar no WhatsApp.');
    } catch (e) { toast('⚠ Não consegui gerar a imagem: ' + ((e && e.message) || e)); }
  }
  /* ETIQUETAS: 4 por folha A4 em pé, uma por veículo (para destacar e grampear nas notas do motorista) */
  function htmlEtiquetas(ids) {
    const cars = folhaOrdenados().filter(c => ids.has(c.carro.id)), obs = folhaObsMap();
    const kmT = c => { const k = kmDe(c.carro); return k.n ? (k.faltam ? '…' : Math.round(k.km).toLocaleString('pt-BR') + ' km') : '—'; };
    const et = c => {
      const n = c.cidades.length, tam = n <= 9 ? 'g' : n <= 15 ? 'm' : 'p';
      return '<div class="etq" style="--c:' + esc(c.carro.cor) + '"><div class="etq-h"><b>' + esc(N.rotuloCarro(c.carro).toUpperCase()) + '</b><span>' + esc(N.rotuloCarro(c.carro).toUpperCase()) + ' · ' + U.dataBR(S.op.data) + '</span></div>' +
        '<div class="etq-seq etq-' + tam + '"><small>SEQUÊNCIA DA ROTA</small>' + (n ? c.cidades.map((x, k) => '<div><i>' + (k + 1) + '</i><span>' + esc(N.norm(x.nome)) + '</span></div>').join('') : '<div><span>sem cidades</span></div>') + '</div>' +
        (obs[c.carro.id] ? '<div class="etq-obs">' + esc(obs[c.carro.id]) + '</div>' : '') +
        '<div class="etq-est"><div><small>PARADAS</small><b>' + c.paradas + '</b></div><div><small>VOLUMES</small><b>' + i$(c.vol) + '</b></div><div><small>PESO</small><b>' + N.fmtPeso(c.peso).replace(/,000$/, '') + ' kg</b></div><div><small>KM TOTAL</small><b>' + kmT(c) + '</b></div></div></div>';
    };
    const etBase = () => {
      const o = S.op, ns = o.notas.filter(n => N.naBase(o, n)), por = new Map(); for (const n of ns) { const k = N.norm(n.cidade); por.set(k, (por.get(k) || 0) + 1); }
      const t = N.somar(ns), l = [...por.entries()], tam = l.length <= 9 ? 'g' : l.length <= 15 ? 'm' : 'p';
      return '<div class="etq" style="--c:' + N.BASE_COR + '"><div class="etq-h"><b>BASE</b><span>BASE · ' + U.dataBR(o.data) + '</span></div>' +
        '<div class="etq-seq etq-' + tam + '"><small>O QUE FICOU NA BASE</small>' + (l.length ? l.map(([k, q], i) => '<div><i>' + (i + 1) + '</i><span>' + esc(k) + ' (' + q + ')</span></div>').join('') : '<div><span>nada ficou na Base</span></div>') + '</div>' +
        '<div class="etq-est"><div><small>NOTAS</small><b>' + ns.length + '</b></div><div><small>VOLUMES</small><b>' + i$(t.vol) + '</b></div><div><small>PESO</small><b>' + N.fmtPeso(t.peso).replace(/,000$/, '') + ' kg</b></div><div><small>VALOR</small><b>' + m$(t.valor) + '</b></div></div></div>';
    };
    const itens = cars.map(et); if (ids.has('base')) itens.push(etBase());
    let h = ''; for (let i = 0; i < itens.length; i += 4) h += '<div class="etq-pag">' + itens.slice(i, i + 4).join('') + '</div>';
    return h;
  }
  async function imprimirEtiquetas() {
    if (!S.op || !S.res) { toast('Nenhuma operação aberta.'); return; }
    if (!S.res.carros.length) { toast('Nenhum veículo ainda. Crie um carro primeiro.'); return; }
    const sel = await escolherVeiculos('Etiquetas dos motoristas', 'Marque os veículos. Saem 4 etiquetas por folha A4 em pé, uma por veículo: é só recortar e grampear nas notas.', 'Etiquetas de', true);
    if (!sel || !sel.size) return;
    U.pref.gravar('etqBase', sel.has('base'));
    S.folhaUlt = new Set([...sel].filter(x => x !== 'base'));
    let el = document.getElementById('etq-print'); if (el) el.remove();
    el = document.createElement('div'); el.id = 'etq-print'; el.innerHTML = htmlEtiquetas(sel); document.body.appendChild(el);
    const fim = () => { window.removeEventListener('afterprint', fim); const x = document.getElementById('etq-print'); if (x) x.remove(); };
    window.addEventListener('afterprint', fim);
    setTimeout(() => U.imprimir('etq'), 60);
  }
  /* RELAÇÃO DE NFs: o "explodido" de cada carro — cidades NA SEQUÊNCIA montada e, em cada uma, as notas (clientes A–Z). Uma folha (ou mais) por carro. */
  /* origem da nota na Relação NFs, pelo nome do romaneio/XML, na ordem em que saem: MESA, Cajamar, DF e o resto */
  function origemRel(n) {
    const s = String(n.origem || '').replace(/\.xml$/i, '').trim(), u = N.norm(s);
    if (u.includes('MESA')) return { ord: 0, rot: 'MESA' };
    if (u.includes('CAJ')) return { ord: 1, rot: 'CAJ' };
    if (/(^|[^A-Z])DF($|[^A-Z])/.test(u) || u.includes('BRASILIA')) return { ord: 2, rot: 'DF' };
    return { ord: 3, rot: u.includes('EXTRA') ? 'EXTRA' : u.replace(/[\s_-]*\d+$/, '') || '—' };
  }
  function htmlRelNfs(ids) {
    const cars = folhaOrdenados().filter(c => ids.has(c.carro.id)), obs = folhaObsMap();
    const pl = (q, s) => i$(q) + ' ' + s + (q === 1 ? '' : 's'), kg = p => N.fmtPeso(p) + ' kg';
    const kmT = c => { const k = kmDe(c.carro); return k.n ? (k.faltam ? '' : ' · ' + Math.round(k.km).toLocaleString('pt-BR') + ' km') : ''; };
    return cars.filter(c => c.notas).map(c => {
      let h = '<div class="rn-carro">' + U.cabRel('RELAÇÃO DE NFs · ' + N.rotuloCarro(c.carro).toUpperCase(), 'OPERAÇÃO ' + U.dataBR(S.op.data) + ' · ' + pl(c.cidades.length, 'cidade') + ' · ' + pl(c.paradas, 'parada') + kmT(c)) +
        (obs[c.carro.id] ? '<div class="rn-obs">' + esc(obs[c.carro.id]) + '</div>' : '') +
        '<table class="rn-tab"><thead><tr><th>Origem</th><th>NF</th><th>Cliente e endereço</th><th class="d">Volumes</th><th class="d">Peso</th><th class="d">Valor</th></tr></thead>';
      c.cidades.forEach((cid, i) => {
        const ns = cid.notas.filter(n => S.op.atrib[n.id] === c.carro.id).sort((a, b) => origemRel(a).ord - origemRel(b).ord || a.cliente.localeCompare(b.cliente, 'pt-BR') || N.chaveCliente(a).localeCompare(N.chaveCliente(b)) || String(a.nf).localeCompare(String(b.nf), 'pt-BR', { numeric: true }));
        if (!ns.length) return;
        const t = N.somar(ns);
        h += '<tbody><tr class="rn-cid"><td colspan="3"><i>' + (i + 1) + '</i>' + esc(N.norm(cid.nome)) + ' / ' + esc(cid.uf) + ' · ' + pl(t.notas, 'nota') + '</td><td class="d">' + i$(t.vol) + '</td><td class="d">' + kg(t.peso) + '</td><td class="d">' + m$(t.valor) + '</td></tr>' +
          ns.map(n => '<tr class="rn-n"><td class="o">' + esc(origemRel(n).rot) + '</td><td>' + esc(n.nf) + '</td><td><b>' + esc(n.cliente) + '</b><small>' + esc([[n.end, n.num].filter(Boolean).join(', '), n.bairro].filter(Boolean).join(' · ')) + '</small></td><td class="d">' + i$(n.vol) + '</td><td class="d">' + kg(n.peso) + '</td><td class="d">' + m$(n.valor) + '</td></tr>').join('') + '</tbody>';
      });
      return h + '<tbody><tr class="rn-tot"><td colspan="3">TOTAL ' + esc(N.rotuloCarro(c.carro).toUpperCase()) + ' · ' + pl(c.notas, 'nota') + '</td><td class="d">' + i$(c.vol) + '</td><td class="d">' + kg(c.peso) + '</td><td class="d">' + m$(c.valor) + '</td></tr></tbody></table></div>';
    }).join('');
  }
  async function imprimirRelNfs() {
    if (!S.op || !S.res) { toast('Nenhuma operação aberta.'); return; }
    if (!S.res.carros.some(c => c.notas)) { toast('Nenhum veículo com notas ainda. Monte as rotas primeiro.'); return; }
    const sel = await escolherVeiculos('Relação de NFs', 'Marque os veículos. Cada um sai em folha própria (A4 em pé), com as cidades na ordem da rota e as notas de cada cidade. Veículo sem notas não sai.', 'Imprimir');
    if (!sel || !sel.size) return;
    S.folhaUlt = sel;
    const h = htmlRelNfs(sel);
    if (!h) { toast('Os veículos marcados ainda não têm notas.'); return; }
    let el = document.getElementById('relnf-print'); if (el) el.remove();
    el = document.createElement('div'); el.id = 'relnf-print'; el.innerHTML = h; document.body.appendChild(el);
    const fim = () => { window.removeEventListener('afterprint', fim); const x = document.getElementById('relnf-print'); if (x) x.remove(); };
    window.addEventListener('afterprint', fim);
    setTimeout(() => U.imprimir('nfs'), 60);
  }
  /* a folha de rotas SEMPRE cabe numa única página A4 (paisagem) e fica legível: escolhe o nº de colunas e a escala (zoom) que dão a MAIOR letra possível */
  function ajustarFolhaUmaPagina() {
    const fl = document.querySelector('#folha .fl'), grade = fl && fl.querySelector('.fl-grade'); if (!fl || !grade) return null;
    const mm = 3.7795, W = 289 * mm * 0.995, H = 202 * mm * 0.985;   // A4 paisagem menos 4 mm de respiro em cada borda (a margem do @page é 0 para o navegador não imprimir data, título e endereço)
    document.body.dataset.imp = 'folha';   // mede já com o visual de impressão (preto e enxuto)
    const p2 = fl.querySelector('.fl-pag2'); if (p2) p2.style.display = 'none';   // a Base sai sozinha na 2ª folha: a 1ª é medida sem ela
    let melhor = null;
    for (const cols of [2, 3, 4, 5, 6, 7, 8, 9, 10]) {
      grade.style.setProperty('grid-template-columns', 'repeat(' + cols + ',1fr)', 'important');
      for (let z = 2.4; z >= 0.4; z -= 0.025) {
        fl.style.zoom = String(z); fl.style.width = (W / z) + 'px'; fl.style.maxWidth = 'none';
        if (fl.getBoundingClientRect().height <= H + 0.5) {
          if ([...fl.querySelectorAll('.fl-v, .fl-est > div')].some(e => e.scrollWidth > e.clientWidth + 1)) break;   // valor cortado: esta quantidade de colunas não serve
          if (!melhor || z > melhor.z + 0.001) melhor = { cols, z }; break;
        }
      }
    }
    if (!melhor) melhor = { cols: 10, z: 0.4 };
    grade.style.setProperty('grid-template-columns', 'repeat(' + melhor.cols + ',1fr)', 'important');
    fl.style.zoom = String(melhor.z); fl.style.width = (W / melhor.z) + 'px'; fl.style.maxWidth = 'none';
    if (p2) p2.style.display = '';
    return melhor;
  }

  /* ================= importar ================= */
  async function lerArquivos(files) {
    if (S.remoto) { toast('Este é o tablet: importe os XMLs no PC.'); return; }
    const lidos = [], hashes = new Map();
    for (const f of files) {
      let buf; try { buf = await f.arrayBuffer(); } catch (e) { lidos.push({ arquivo: f.name, notas: [], ignoradas: [], avisos: [], erro: 'Não consegui abrir o arquivo.' }); continue; }
      const h = await U.sha256(buf);
      const r = N.lerXml(buf, f.name); r.hash = h;
      if (h && [...hashes.values()].includes(h)) { r.duplicadoNoLote = true; r.notas = []; }
      if (h) hashes.set(f.name, h);
      lidos.push(r);
    }
    S.lote = { lidos };
    S.destino = S.op ? 'atual' : 'nova';
    renderLote();
  }
  function relLote() {
    const L = S.lote; if (!L) return null;
    return N.prepararLote(S.destino === 'atual' && S.op ? S.op : null, L.lidos);
  }
  function renderLote() {
    const box = $('#lote');
    if (!S.lote) { box.innerHTML = ''; return; }
    const rel = relLote(), t = N.somar(rel.novas);
    const jaTem = f => S.op && S.destino === 'atual' && f.hash && S.op.arquivos.some(a => a.hash === f.hash);
    const linhas = rel.arquivos.map((f, i) => {
      const r = S.lote.lidos[i];
      return '<tr><td>' + esc(f.arquivo) + '</td><td class="dir">' + (f.erro ? '<span class="erro">erro</span>' : f.lidas) + '</td><td class="dir"><b>' + f.novas + '</b></td><td class="dir">' + f.repetidas + '</td><td class="dir">' + (f.conflitos ? '<span class="erro">' + f.conflitos + '</span>' : 0) + '</td><td class="dir">' + (f.ignoradas.length ? '<span class="am">' + f.ignoradas.length + '</span>' : 0) + '</td><td>' +
        (f.erro ? '<span class="erro">' + esc(f.erro) + '</span>' : r.duplicadoNoLote ? '<span class="am">arquivo idêntico a outro do lote</span>' : jaTem(r) ? '<span class="am">este mesmo arquivo já foi importado nesta operação</span>' : '') + '</td></tr>';
    }).join('');
    const det = rel.arquivos.map((f, i) => (f.ignoradas.length || f.avisos.length) ?
      '<details><summary>' + esc(f.arquivo) + ': ' + f.ignoradas.length + ' linha(s) ignorada(s), ' + f.avisos.length + ' aviso(s)</summary>' + f.ignoradas.slice(0, 40).map(x => '<div>linha ' + x.linha + ': ' + esc(x.motivo) + '</div>').join('') + f.avisos.slice(0, 40).map(x => '<div>' + esc(x) + '</div>').join('') + '</details>' : '').join('');
    const conf = rel.conflitos.length ? '<details open><summary class="erro">' + rel.conflitos.length + ' nota(s) com a mesma identidade mas dados diferentes (mantive a primeira)</summary>' + rel.conflitos.slice(0, 40).map(x => '<div>NF ' + esc(x.nf) + ': ' + esc(x.arquivo) + ' × ' + esc(x.outro) + '</div>').join('') + '</details>' : '';
    const hoje = U.hoje(), d = hoje.split('-');
    box.innerHTML = '<div class="rel"><h3>Resumo da leitura</h3><table><thead><tr><th>Arquivo</th><th class="dir">Linhas</th><th class="dir">Novas</th><th class="dir">Repetidas</th><th class="dir">Conflitos</th><th class="dir">Ignoradas</th><th>Situação</th></tr></thead><tbody>' + linhas + '</tbody></table>' + det + conf +
      '<div class="acao"><div style="flex:1;min-width:240px"><b>' + i$(rel.novas.length) + '</b> nota(s) novas · <b>' + i$(t.vol) + '</b> volumes · <b>' + m$(t.valor) + '</b>' + (rel.repetidas ? ' · ' + rel.repetidas + ' repetida(s) não entram' : '') + '</div>' +
      (S.op ? '<label><input type="radio" name="dest" value="atual"' + (S.destino === 'atual' ? ' checked' : '') + '> Adicionar à operação <b>' + esc(S.op.nome) + '</b></label><label><input type="radio" name="dest" value="nova"' + (S.destino === 'nova' ? ' checked' : '') + '> Nova operação</label>' : '<span>Vai criar uma nova operação.</span>') +
      (S.destino === 'nova' || !S.op ? '<input id="op-nome" class="filtro" value="' + esc('Operação ' + d[2] + '-' + d[1]) + '" aria-label="Nome da operação"><input id="op-data" type="date" class="filtro" value="' + hoje + '" aria-label="Data da operação">' : '') +
      '<button class="btn" id="lote-cancelar" type="button">Descartar</button><button class="btn pri" id="lote-ok" type="button"' + (rel.novas.length ? '' : ' disabled') + '>Importar ' + i$(rel.novas.length) + ' nota(s)</button></div></div>';
  }
  async function confirmarImportacao() {
    const L = S.lote; if (!L) return;
    const rel = relLote(); if (!rel.novas.length) return;
    let op, hImp = null;
    if (S.destino === 'atual' && S.op) {
      if (!(await backup(S.op, 'antes de importar ' + rel.novas.length + ' nota(s)'))) return;
      op = S.op; hImp = empurrarHist('importação');
    } else {
      const nome = ($('#op-nome') && $('#op-nome').value.trim()) || 'Operação';
      const data = ($('#op-data') && $('#op-data').value) || U.hoje();
      op = N.novaOperacao(nome, data); S.hist = [];
    }
    for (const n of rel.novas) op.notas.push(n);
    const ap = N.aplicarAgenda(op, RT.agenda.itens);
    const rr = await RT.reent.verificar(op, rel.novas).catch(() => ({ re: 0, dup: 0 }));
    for (const r of L.lidos) if (!r.erro && !r.duplicadoNoLote) op.arquivos.push({ nome: r.arquivo, hash: r.hash || null, notas: r.notas.length, em: new Date().toISOString() });
    op.rev++;
    S.op = op; S.lote = null; S.precisaEnquadrar = true;
    if (!op.carros.some(c => c.id === S.carroAtivo)) S.carroAtivo = op.carros.length ? op.carros[0].id : null;
    reindexar(); if (hImp) hImp.depois = foto(); await salvar();
    RT.reent.atualizarPosteriores(op).catch(() => 0);   // o dia que entrou no meio da sequência dá histórico aos dias seguintes
    toast('Importei ' + rel.novas.length + ' nota(s) em ' + op.nome + '.' + (ap.auto.length ? ' ' + ap.auto.length + ' saíram da rota por serem agendamento' + (ap.mesa.length ? ' (' + ap.mesa.length + ' da MESA ficaram na rota)' : '') + '.' : ''), { rotulo: 'Ir ao mapa', fn: () => irPara('rotas') });
    atualizarTudo(); irPara('xmls');   // fica nesta tela: pode faltar algum XML/romaneio
    setTimeout(() => { if (S.op === op && !S.modoMapa) RT.obs.avisar(); }, 2600);
    if (rr.re || rr.dup) setTimeout(() => { if (S.op === op && !S.modoMapa) RT.reent.avisar(); }, 900);   // observações já guardadas valem para as notas recém-importadas
    if (S.pdfsPend) { const p = S.pdfsPend; S.pdfsPend = null; RT.rom.adicionarPdfs(p); }
  }
  async function renderOps() {
    const box = $('#lista-ops'); let ops = [];
    try { ops = await DB.todos('ops'); } catch (e) { box.innerHTML = '<p class="erro">Não consegui ler as operações: ' + esc(e.message) + '</p>'; return; }
    ops.sort((a, b) => String(b.criada).localeCompare(String(a.criada)));
    if (!ops.length) { box.innerHTML = '<p class="sub">Nenhuma operação guardada ainda.</p>'; return; }
    box.innerHTML = ops.map(o => {
      const aloc = Object.keys(o.atrib || {}).length;
      return '<div class="op-card' + (S.op && S.op.id === o.id ? ' ativa' : '') + '"><div class="nome"><b>' + esc(o.nome) + '</b><small>' + U.dataBR(o.data) + ' · ' + i$(o.notas.length) + ' notas · ' + aloc + ' alocadas · ' + (o.carros || []).length + ' carros · revisão ' + o.rev + '</small></div>' +
        (S.op && S.op.id === o.id ? '<span class="base">aberta</span>' : '<button class="btn mini" data-op-abrir="' + esc(o.id) + '">Abrir</button>') +
        '<button class="btn mini" data-op-ren="' + esc(o.id) + '">Renomear</button><button class="btn mini" data-op-baixar="' + esc(o.id) + '">Baixar cópia</button><button class="btn mini perigo" data-op-del="' + esc(o.id) + '">Excluir</button></div>';
    }).join('');
  }
  async function renderBk() {
    const box = $('#lista-bk'); let bk = [];
    try { bk = (await DB.todos('bk')).sort((a, b) => b.k - a.k).slice(0, 12); } catch (e) { box.innerHTML = ''; return; }
    if (!bk.length) { box.innerHTML = '<p class="dica">Nenhuma cópia ainda.</p>'; return; }
    box.innerHTML = bk.map(b => '<div class="op-card"><div class="nome"><b>' + esc(b.nome) + '</b><small>' + new Date(b.quando).toLocaleString('pt-BR') + ' · ' + esc(b.motivo) + ' · ' + b.op.notas.length + ' notas</small></div><button class="btn mini" data-bk-rest="' + b.k + '">Restaurar como nova operação</button></div>').join('');
  }
  async function abrirOperacao(op) {
    fecharTodasCidades(true);
    S.op = op; S.hist = []; S.carroAtivo = op.carros.length ? op.carros[0].id : null; S.precisaEnquadrar = true;
    reindexar(); S.ultimoSalvo = new Date();
    try { await DB.put('meta', { k: 'ativa', id: op.id }); } catch (e) { /* aviso aparece no próximo salvar */ }
    statusSalvo('ok'); atualizarTudo();
    if (tela === 'rotas') { ajustarPadMapa(); S.mapa.enquadrar(); S.precisaEnquadrar = false; }
    if (!S.modoMapa) RT.obs.avisar();
  }
  /* Final de turno confirmado: a operação fica guardada (os Relatórios leem as operações guardadas) e a tela é LIMPA — sem XMLs, notas,
     veículos nem rotas no mapa — para começar a próxima operação. Devolve o id da operação encerrada. */
  async function encerrarOperacao(opc) {
    if (!S.op) return null;
    if (S.remoto && !(opc && opc.sync)) { toast('Este é o tablet: o Final de Turno é feito no PC.'); throw new Error('tablet'); }
    await salvar(); await S.fila;
    if (S.sujo) throw new Error('não consegui gravar a operação antes de limpar');
    const id = S.op.id;
    if (RT.sync && !(opc && opc.sync)) await RT.sync.fimDeOperacao(id);
    fecharTodasCidades(true);
    S.op = null; S.idx = null; S.res = null; S.carroAtivo = null; S.hist = []; S.ordOp = null; S.comp = null; S.compOp = null; S.sujo = false;
    S.draft.clear(); S.expand.clear(); S.carAberto.clear(); S.carExp.clear(); S.selMov.clear(); S.mapa.pernas.clear();
    try { await DB.apagar('meta', 'ativa'); } catch (e) { /* ok */ }
    statusSalvo('sem'); enviar({ t: 'fim' }); atualizarTudo(); irPara('xmls');
    return id;
  }
  async function abrirPorId(id) { if (S.remoto) { toast('Este é o tablet: abrir outra operação é no PC.'); return; }
    const op = await DB.get('ops', id); if (!op) throw new Error('operação não encontrada'); await abrirOperacao(op); renderOps(); }
  async function restaurarObjeto(op, sufixo) {
    if (S.remoto) throw new Error('este é o tablet: faça isso no PC');
    if (!op || !Array.isArray(op.notas) || !Array.isArray(op.carros) || typeof op.atrib !== 'object' || !op.atrib) throw new Error('arquivo não parece uma operação do Health Route');
    const novo = N.sanearOp(structuredClone(op)); novo.id = 'op' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    novo.nome = (novo.nome || 'Operação') + sufixo; novo.rev = (novo.rev || 0) + 1;
    await DB.put('ops', novo); await abrirOperacao(novo); renderOps(); toast('Restaurei como "' + novo.nome + '". A original continua guardada.');
  }

  /* ================= mural do dia ================= */
  function muralAbrir() { $('#mural').hidden = false; renderMural(); $('#mural').focus(); }
  function muralFechar() { $('#mural').hidden = true; if (tela === 'rotas' && RT.pronto) setTimeout(() => RT.sit && RT.sit.popup(), 60); }
  /* o nome da operação já traz a data (ex.: "Operação 22-11")? então não repete a data ao lado */
  function nomeTemData(op) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(op.data || '')); if (!m) return false; return new RegExp('(^|\\D)' + m[3] + '[-/. ]' + m[2] + '(\\D|$)').test(String(op.nome || '')); }
  /* remetentes: os arquivos do mesmo remetente somam (CAJ 1/2/3 = Cajamar, VIA MINAS 1/2 = Via Minas, MESA, DF) */
  function remetentes(origens) {
    const grupo = o => { const s = String(o || '').replace(/\.xml$/i, '').trim(), u = N.norm(s); if (/(^|[^A-Z])CAJ/.test(u)) return 'Cajamar'; if (/VIA MINAS/.test(u)) return 'Via Minas'; if (/(^|[^A-Z])MESA/.test(u)) return 'Mesa'; if (/(^|[^A-Z])DF($|[^A-Z])/.test(u) || /BRASILIA/.test(u)) return 'DF'; if (/EXTRA/.test(u)) return 'Romaneio extra'; return s.replace(/\s*\d+$/, '') || s || 'Sem origem'; };
    const m = new Map(); for (const [o, x] of origens) { const g = grupo(o), r = m.get(g) || { nome: g, notas: 0, valor: 0 }; r.notas += x.notas || 0; r.valor += x.valor || 0; m.set(g, r); }
    return [...m.values()].sort((x, y) => y.notas - x.notas);
  }
  /* observações das cidades da operação (o 📄 do mapa): uma linha por cliente/nota */
  function avisosObs() {
    const out = []; if (!S.idx || !RT.obs) return out;
    for (const c of S.idx.cidades.values()) for (const x of RT.obs.deCidade(c)) out.push({ key: c.key, cidade: c.nome, cliente: x.cl.nome, texto: x.c || (x.notas[0] && x.notas[0].t) || '' });
    return out.sort((p, q) => p.cidade.localeCompare(q.cidade, 'pt-BR'));
  }
  /* feriados de hoje: o que é NOSSO (região atendida na Geolocalização) em laranja, o resto em cinza */
  function feriadosHoje() {
    if (!RT.fer || !S.mun) return [];
    const hoje = RT.fer.diaMais(0), est = new Map(), cid = [], nossa = (code, uf) => !N.foraDeRota(code, uf) && geoClasse(code, 'regiao').ids.length > 0;
    for (const code in S.mun) {
      const uf = S.mun[code][1];
      for (const x of RT.fer.noDia(hoje, code, uf)) {
        const nosso = nossa(code, uf);
        if (x.tipo === 'Estadual') { const k = uf + '|' + x.n, e = est.get(k) || { rotulo: uf + ' · estadual', n: x.n, nosso: false }; e.nosso = e.nosso || nosso; est.set(k, e); }
        else cid.push({ rotulo: S.mun[code][0] + '/' + uf + ' · ' + x.tipo.toLowerCase(), n: x.n, nosso });
      }
    }
    return [...est.values(), ...cid].sort((p, q) => (q.nosso - p.nosso) || p.rotulo.localeCompare(q.rotulo, 'pt-BR'));
  }
  /* Operação = tudo que entrou; Operação Final (só quando algo saiu) = o que ficou na rota depois de agendamento, divergência, "não vai" e fora de rota */
  function operacaoNums() {
    const op = S.op, r = S.res, idx = S.idx;
    const paradas = notas => new Set(notas.map(n => (idx.chaveCidadeDaNota.get(n.id) || N.normCidade(n.cidade) + '|' + n.uf) + '#' + N.chaveCliente(n))).size;
    const linha = (t, par) => '<div class="linha-nums"><div><b class="big num">' + i$(t.notas) + '</b><small>notas</small></div><div><b class="big num">' + i$(t.vol) + '</b><small>volumes</small></div><div><b class="big num">' + m$(t.valor) + '</b><small>valor das notas</small></div><div><b class="big num">' + N.fmtPeso(t.peso) + '</b><small>kg (peso informado)</small></div><div><b class="big num">' + i$(par) + '</b><small>paradas (clientes por cidade)</small></div></div>';
    const vao = idx.lista.filter(c => !c.cinza && !c.fora).flatMap(c => c.notas), saiu = op.notas.length - vao.length;
    let h = linha(N.somar(op.notas), paradas(op.notas));
    if (saiu > 0) {
      const q = [[r.ret.agendamento, 'agendamento'], [r.ret.divergencia, 'divergência'], [op.notas.filter(n => N.naoVai(op, n) && !(op.status && op.status[n.id])).length, 'não vai hoje / Base'], [r.fora.notas, 'fora de rota']].filter(x => x[0] > 0);
      h += '<div class="mural-final"><h3>Operação Final</h3><span class="sub">' + (saiu === 1 ? 'saiu 1 nota' : 'saíram ' + i$(saiu) + ' notas') + ': ' + q.map(x => x[0] + ' ' + x[1]).join(' · ') + '</span>' + linha(r.rota, paradas(vao)) + '</div>';
    }
    return h;
  }
  function renderMural() {
    const m = $('#mural'), r = S.res, op = S.op;
    const dt = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });
    const car = [], porCarro = new Map();   // 2 rotas do mesmo motorista = 1 carro
    for (const c of r ? r.carros.filter(c => c.notas > 0) : []) {
      const k = c.carro.par || c.carro.id, x = porCarro.get(k);
      if (x) { x.vol += c.vol; x.valor += c.valor; x.rotas++; } else { const n = { carro: c.carro, vol: c.vol, valor: c.valor, rotas: 1 }; porCarro.set(k, n); car.push(n); }
    }
    const pend = r ? r.cont.pendente + r.cont.parcial : 0;
    const bk = S.ultimoBackup;
    m.innerHTML = '<div class="mural-in"><header><div><span class="mural-k">Mural do dia</span><h1>' + esc(dt[0].toUpperCase() + dt.slice(1)) + '</h1><span class="sub">Bom trabalho, Tiago.</span></div><button class="btn pri" id="mural-x" type="button">Entrar no programa</button></header><div class="mural-g">' +
      '<div class="mural-c mural-topo"><h3>Operação</h3>' + (op ? '<div><b class="num" style="font-size:1.25rem">' + esc(op.nome) + '</b>' + (nomeTemData(op) ? '' : ' <span class="tag">' + U.dataBR(op.data) + '</span>') + '</div>' + operacaoNums() + '' : '<p class="sub" style="margin:6px 0 0">Nenhuma operação aberta. Importe os XMLs do dia.</p><button class="btn pri mini" data-ir="importar" type="button">Importar XMLs</button>') + '</div>' +
      (op ? '<div class="mural-c"><h3>Cidades</h3><b class="big">' + i$(r.cidades.length) + '</b> na operação<ul><li><span class="ok">✓ completas (tudo em carro)</span><b>' + r.cont.completa + '</b></li><li><span class="aten">! faltam notas</span><b>' + r.cont.parcial + '</b></li><li><span>sem carro ainda</span><b>' + r.cont.pendente + '</b></li></ul><button class="btn mini" data-ir="rotas" type="button">Montar rotas</button></div>' +
        '<div class="mural-c"><h3>Alocação nos carros</h3><b class="big ' + (r.pctAloc === 100 ? 'ok' : '') + '">' + r.pctAloc + '%</b> das notas<div class="barra"><i style="width:' + r.pctAloc + '%"></i></div>' +
          '<ul class="mural-lin"><li><span>Notas em carro</span><b>' + i$(r.alocRota.notas) + ' de ' + i$(r.rota.notas) + '</b></li><li><span>Valor em carro</span><b>' + m$(r.alocRota.valor) + '</b></li><li><span>Valor da rota</span><b>' + m$(r.rota.valor) + '</b></li>' +
          (r.fora.notas ? '<li><span>Fora de rota (' + r.fora.cidades + ' cidade' + (r.fora.cidades === 1 ? '' : 's') + ')</span><b>' + i$(r.fora.notas) + ' notas · ' + m$(r.fora.valor) + '</b></li>' : '') + '</ul>' +
          '<p class="sub mural-nota">“Alocada” = está num veículo; não é entregue nem conferida. Fora de rota não entra nesta conta.</p></div>' +
        '<div class="mural-c"><h3>Carros</h3><b class="big">' + car.length + '</b> com rota' + (car.length ? '<ul>' + car.slice(0, 6).map(c => '<li><span><i class="chip-pos" style="--cor:' + c.carro.cor + '">' + c.carro.numero + '</i> ' + esc(c.carro.motorista || '') + (c.rotas > 1 ? ' <span class="tag">2 rotas</span>' : '') + '</span><b>' + i$(c.vol) + ' vol · ' + m$(c.valor) + '</b></li>').join('') + (car.length > 6 ? '<li><span>+ ' + (car.length - 6) + ' carro(s)</span></li>' : '') + '</ul>' : '<p class="sub" style="margin:4px 0 0">Nenhum carro com notas.</p>') + '</div>' +
        ((r.ret.agendamento || r.ret.divergencia) ? '<div class="mural-c"><h3>Fora da rota</h3><ul><li><span>agendamentos</span><b>' + r.ret.agendamento + '</b></li><li><span>divergências</span><b>' + r.ret.divergencia + '</b></li></ul><button class="btn mini" data-ir="agenda" type="button">Ver agendamentos</button></div>' : '') +
        (Object.keys(op.bipes || {}).length || (op.extras || []).length ? '<div class="mural-c"><h3>Bipagem</h3><b class="big">' + Object.keys(op.bipes || {}).length + '</b> de ' + i$(r.tot.notas) + ' notas bipadas<ul><li><span>fora do romaneio</span><b>' + (op.extras || []).length + '</b></li></ul><button class="btn mini" data-ir="importar" type="button">Bipar notas</button></div>' : '') +
        '<div class="mural-c"><h3>Remetentes</h3>' + (() => { const rs = remetentes(r.origens); return '<b class="big">' + rs.length + '</b> remetente(s)<ul class="mural-lin">' + rs.slice(0, 8).map(x => '<li><span class="base">' + esc(x.nome) + '</span><b>' + i$(x.notas) + ' notas · ' + m$(x.valor) + '</b></li>').join('') + '</ul>'; })() + '</div>' : '') +
      (() => { const obs = op ? avisosObs() : [], sp = op && r.cidadesSemPosicao;
        return '<div class="mural-c' + (obs.length || sp ? ' aviso' : '') + '"><h3>Avisos' + (obs.length ? ' <span class="tag">' + obs.length + '</span>' : '') + '</h3>' +
          (sp ? '<p class="aten" style="margin:0 0 6px"><b>' + r.cidadesSemPosicao + '</b> cidade(s) sem posição no mapa (nome não achado no IBGE). Elas continuam na lista de pendentes.</p>' : '') +
          (obs.length ? '<ul class="mural-av">' + obs.slice(0, 12).map(x => '<li><button type="button" data-mural-cid="' + esc(x.key) + '"><b>📄 ' + esc(x.cidade) + '</b> · ' + esc(x.cliente) + '<span>' + esc(x.texto) + '</span></button></li>').join('') + (obs.length > 12 ? '<li class="sub">+ ' + (obs.length - 12) + ' aviso(s)</li>' : '') + '</ul>' : (sp ? '' : '<p class="sub" style="margin:0">' + (op ? 'Nenhuma cidade da operação tem observação.' : 'Sem avisos.') + '</p>')) + '</div>'; })() +
      (() => { const f = feriadosHoje(); return '<div class="mural-c"><h3>Feriados de hoje</h3>' + (f.length ? '<ul class="mural-fer">' + f.slice(0, 10).map(x => '<li class="' + (x.nosso ? 'nosso' : 'outro') + '"><span>' + esc(x.rotulo) + '</span><b>' + esc(x.n) + '</b></li>').join('') + (f.length > 10 ? '<li class="sub">+ ' + (f.length - 10) + ' feriado(s)</li>' : '') + '</ul><p class="sub mural-nota"><i class="mural-bola nosso"></i> região que atendemos <i class="mural-bola outro"></i> fora das nossas listas (Geolocalização)</p>' : '<p class="sub" style="margin:0">Nenhum feriado hoje.</p>') + '</div>'; })() +
      '<div class="mural-c"><h3>Cópia de segurança</h3>' + (bk && bk.toDateString() === new Date().toDateString() ? '<b class="ok">Feita hoje às ' + bk.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) + '</b>' : '<b class="aten">Nenhuma cópia nesta sessão</b>') + '<p class="sub" style="margin:6px 0 0;font-size:var(--fs-sm)">O app guarda uma cópia sozinho antes de ações destrutivas. Você também pode baixar o arquivo.</p>' + (op ? '<button class="btn mini" data-mural-bk type="button">Baixar cópia da operação</button>' : '') + '</div>' +
      '</div><p class="mural-dica">Esc volta para a tela anterior. Clique no logo para ver este mural de novo.</p></div>';
  }
  function baixarCopia(op) {
    U.baixar('health-route-' + N.norm(op.nome).replace(/[^A-Z0-9]+/g, '-').toLowerCase() + '-' + op.data + '.json', JSON.stringify({ formato: 'health-route-operacao', v: 1, versao_app: VERSAO, op }));
  }

  /* ================= configuração: fora de rota e alerta de valor ================= */
  S.cfg = { fora: {}, limite: null };
  /* rota tracejada: em movimento (padrão) ou fixa; respeita também "reduzir movimento" do sistema */
  function aplicarRotaAnim() {
    if (!S.mapa) return;
    const reduz = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    S.mapa.animarRotas = !S.cfg.rotaFixa && !reduz; S.mapa.rotaFixa = !!S.cfg.rotaFixa; S.mapa.sujo = true; S.mapa._bgSujo = true;
  }
  async function carregarCfg() {
    try { const r = await DB.get('meta', 'config'); if (r && r.v) S.cfg = Object.assign({ fora: {}, limite: null }, r.v); } catch (e) { /* segue com o padrão */ }
    N.setAjustesRota(S.cfg.fora); RT.vias.definirEvitar(false);   // pedágio não entra na regra: sempre o caminho mais curto
  }
  function salvarCfg() {
    N.setAjustesRota(S.cfg.fora); aplicarRotaAnim(); reindexar(); atualizarTudo();
    enviar({ t: 'cfg' });
    DB.put('meta', { k: 'config', v: S.cfg }).then(() => enviar({ t: 'cfg' })).catch(e => statusSalvo('erro', 'não consegui salvar as configurações: ' + ((e && e.message) || e)));
  }
  function alternarFora(key) {
    const c = S.idx && S.idx.cidades.get(key); if (!c) return;
    if (!c.code) { toast('Essa cidade não foi achada no IBGE; não dá para mudar a classificação dela.'); return; }
    const vaiFora = !c.fora; S.cfg.fora[c.code] = vaiFora ? 'fora' : 'rota';
    salvarCfg(); toast(c.nome + (vaiFora ? ' agora está FORA DE ROTA (continua no mapa e na lista de baixo).' : ' voltou para a rota.'));
  }

  /* ================= janelas flutuantes: a posição fica onde você deixou ================= */
  const JANS = { pend: '#jan-pend', carros: '#jan-carros', busca: '#jan-busca', rom: '#jan-rom', ag: '#jan-ag', end: '#jan-end', km: '#jan-km', bloco: '#jan-bloco', mus: '#jan-musica', man: '#jan-manual' };
  const posJan = id => { const p = U.pref.ler('pos:' + id, null); return p && isFinite(p.x) && isFinite(p.y) ? p : null; };
  function restaurarPos(id) { const j = $(JANS[id]); if (!j) return; const p = U.pref.ler('pos:' + (j.classList.contains('na-ext') ? 'ext:' : '') + id, null); if (p && isFinite(p.x) && isFinite(p.y)) U.posicionar(j, j.parentElement || $('#mapa-area'), p.x, p.y); }
  function janVer(id, vis) {
    const j = $(JANS[id]); j.hidden = !vis; U.pref.gravar('ver:' + id, vis);
    if (vis) j.style.zIndex = String(++U.z);   // janela que abre vai POR CIMA das que já estão na tela
    const b = $('#bt-ver-' + id); if (b) b.setAttribute('aria-pressed', String(vis));
    if (vis) { if (id === 'carros') renderJanCarros(); if (id === 'rom') RT.romj.render(); if (id === 'ag') RT.agj.render(); if (id === 'end') { RT.endj.sig = ''; RT.endj.atualizar(); } if (id === 'km') { atualizarVias(); RT.kmj.render(); } if (id === 'mus') RT.mus.render(); if (id === 'man') RT.man.renderJanela(); if (id === 'bloco') setTimeout(() => RT.bloco.foco(), 60); restaurarPos(id); atualizarBotoesExt(); }   // (o ⇥ da segunda tela existe em TODA janela, sempre)
  }

  /* ================= janela de veículos e rotas ================= */
  S.carAberto = new Set(); S.carExp = new Set(); S.selMov = new Set();
  const fmtLimite = c => (c == null ? '' : (c / 100).toFixed(2).replace('.', ','));
  function notasDoVeiculoNaCidade(carId, key) { const c = S.idx.cidades.get(key); return c ? c.notas.filter(n => S.op.atrib[n.id] === carId) : []; }
  function veiculoHtml(rc, abertoForcado) {
    const c = rc.carro, aberto = true, acima = S.cfg.limite != null && rc.valor > S.cfg.limite;
    const rastro = c.rastreio === 'sim' ? 'Rastreio: SIM' : c.rastreio === 'nao' ? 'Rastreio: NÃO' : 'Rastreio: —';
    let h = '<div class="vei' + (c.id === S.carroAtivo ? ' ativo' : '') + '" data-car="' + c.id + '" style="--cor:' + c.cor + '"><div class="vei-cab"' + (abertoForcado === true ? ' title="Botão direito: 2 rotas para este motorista"' : ' draggable="true" title="Botão direito: 2 rotas para este motorista. Arraste para mudar a ordem dos veículos (só nesta janela; não muda a impressão)"') + '><b>' + esc(N.rotuloCarro(c)) + '</b>' +
      '<span class="vei-bt"><button type="button" class="rast ' + (c.rastreio || '') + '" data-rast="' + c.id + '" title="Marque se este veículo vai com rastreio (clique para alternar: sem marca → sim → não)">' + rastro + '</button><button type="button" data-vjan="' + c.id + '" title="Abrir a janela própria deste veículo" aria-label="Janela própria">⧉</button><button type="button" data-ren="' + c.id + '" title="Motorista / nome" aria-label="Renomear">✎</button><button type="button" data-del="' + c.id + '" title="Excluir veículo" aria-label="Excluir">✕</button><button type="button" data-abrir="' + c.id + '" aria-label="' + (aberto ? 'Recolher' : 'Expandir') + '">' + (aberto ? '▾' : '▸') + '</button></span>' +
      '<span class="vei-tot">' + m$(rc.valor) + ' · ' + i$(rc.vol) + ' vol · ' + rc.paradas + ' parada' + (rc.paradas === 1 ? '' : 's') + ' · ' + N.fmtPeso(rc.peso) + ' kg · ' + rc.cidades.length + ' cidade(s)' + (kmTxt(kmDe(c)) ? ' · <span class="km">' + kmTxt(kmDe(c), true) + '</span>' : '') + '</span>' +
      (acima ? (c.rastreio === 'sim' ? '<span class="vei-alerta ok" title="Veículo com rastreio: pode passar do limite">✔ Dentro do limite de ' + m$(S.cfg.limite) + '</span>' : '<span class="vei-alerta">⚠ acima do limite de ' + m$(S.cfg.limite) + '</span>') : '') + avisoKm(c, rc) + '</div>';
    if (aberto) {
      h += '<ol class="vei-cid">' + (rc.cidades.length ? '' : '<li style="padding:4px 8px;color:var(--mudo);font-size:.8rem;list-style:none">Nenhuma cidade ainda.</li>');
      rc.cidades.forEach((cid, i) => {
        const nts = notasDoVeiculoNaCidade(c.id, cid.key), t = N.somar(nts), ex = S.carExp.has(c.id + '|' + cid.key);
        const marcadas = nts.filter(n => S.selMov.has(n.id)).length;
        h += '<li class="cid" draggable="true" data-car="' + c.id + '" data-i="' + i + '" data-k="' + esc(cid.key) + '"><span class="alca" title="Arraste para mudar a ordem">⠿</span><span class="ord">' + (i + 1) + '</span>' +
          '<span class="nm"><input type="checkbox" class="mv-cid" data-car="' + c.id + '" data-k="' + esc(cid.key) + '"' + (marcadas && marcadas === nts.length ? ' checked' : '') + ' aria-label="Selecionar as notas de ' + esc(cid.nome) + '" style="vertical-align:-2px;margin-right:6px"><span class="ir" data-go="' + esc(cid.key) + '" style="cursor:pointer">' + esc(cid.nome) + '</span>' + (nts.some(n => S.op.prioridade && S.op.prioridade[n.id]) ? '<span class="est-tag" title="Tem nota de prioridade">★</span>' : '') + '<small>' + t.notas + ' nota' + (t.notas === 1 ? '' : 's') + ' · ' + m$(t.valor) + '</small></span>' +
          '<span class="bt"><button type="button" data-up="' + c.id + '|' + i + '" title="Subir" aria-label="Subir"' + (i === 0 ? ' disabled style="opacity:.3"' : '') + '>▲</button><button type="button" data-dn="' + c.id + '|' + i + '" title="Descer" aria-label="Descer"' + (i === rc.cidades.length - 1 ? ' disabled style="opacity:.3"' : '') + '>▼</button><button type="button" data-ex="' + c.id + '|' + esc(cid.key) + '" aria-label="Ver notas">' + (ex ? '▾' : '▸') + '</button></span></li>';
        if (ex) {
          const porCli = new Map(); for (const n of nts) { const k = N.chaveCliente(n); if (!porCli.has(k)) porCli.set(k, []); porCli.get(k).push(n); }
          h += '<li style="list-style:none"><ul class="vei-nts">' + [...porCli.values()].map(l => '<li><span class="cl">' + esc(l[0].cliente) + (l.some(n => S.op.prioridade && S.op.prioridade[n.id]) ? ' <span class="est-tag" title="Prioridade">★</span>' : '') + '</span></li>' + l.sort((a, b) => b.valor - a.valor).map(n =>
            '<li><input type="checkbox" class="mv-chk" data-n="' + esc(n.id) + '"' + (S.selMov.has(n.id) ? ' checked' : '') + ' aria-label="NF ' + esc(n.nf) + '"><span>' + (S.op.prioridade && S.op.prioridade[n.id] ? '<span class="est-tag">★</span> ' : '') + 'NF ' + esc(n.nf) + ' · ' + i$(n.vol) + ' vol</span><span class="v">' + m$(n.valor) + '</span></li>').join('')).join('') + '</ul></li>';
        }
      });
      h += '</ol>';
    }
    return h + '</div>';
  }
  /* aviso (só aviso, não obriga) de rodagem mínima: abaixo = azul, a partir do mínimo = verde. Só quando o km já foi calculado. */
  const kmMinimo = () => (S.cfg.kmMin == null ? 400 : +S.cfg.kmMin || 0);
  function avisoKm(c, rc) {
    const min = kmMinimo(); if (!min || !rc.paradas) return '';
    const k = kmDe(c); if (!k.n || k.faltam) return '';
    const t = Math.round(k.km).toLocaleString('pt-BR');
    return k.km < min ? '<span class="vei-km baixo" title="Só um aviso: o veículo está com menos de ' + min + ' km rodados.">ⓘ Menos de ' + min + ' km rodados (≈ ' + t + ' km)</span>' : '<span class="vei-km ok" title="Rodagem de ' + min + ' km ou mais.">✔ ' + min + ' km ou mais (≈ ' + t + ' km)</span>';
  }
  /* ordem que o usuário ARRASTOU na janela Rotas: só visual (pref por operação); Folha de rotas, impressão e relatórios continuam na ordem de criação */
  const ordemManual = () => { const id = S.op && S.op.id; if (!S._ordV || S._ordV.op !== id) S._ordV = { op: id, arr: U.pref.ler('folhaOrd:' + id, []) }; return S._ordV.arr; };
  const posManual = id => { const i = ordemManual().indexOf(id); return i < 0 ? 1e6 + id : i; };
  const ordemVeiculos = (a, b) => S.ordemCar === 'peso' ? (b.peso - a.peso || a.carro.id - b.carro.id) : S.ordemCar === 'volume' ? (b.vol - a.vol || a.carro.id - b.carro.id) : S.ordemCar === 'valor' ? (b.valor - a.valor || a.carro.id - b.carro.id) : posManual(a.carro.id) - posManual(b.carro.id);
  /* a janela de veículos é redesenhada quando chega um trecho de rota (km); se o clique/arraste do usuário está no meio, espera soltar
     (senão o botão sumia debaixo do mouse e o clique se perdia) */
  const onPtrDown = e => { S.ptrCar = !!(e.target.closest && e.target.closest('#jan-carros, .jan-veic')); };
  const onPtrUp = () => { if (S.ptrCar) { S.ptrCar = false; if (S.carPend) { S.carPend = false; setTimeout(renderJanCarros, 0); } } };
  const onDragEnd = () => { S.ptrCar = false; if (S.carPend) { S.carPend = false; renderJanCarros(); } };
  const onFocoDown = e => {
    const j = e.target.closest && e.target.closest('.jan'); const id = j ? j.id : null;
    if (id === S.janFoco) return; S.janFoco = id;
    $$('.jan').forEach(x => x.classList.toggle('foco', x.id === id));
  };
  /* ouvintes que valem em QUALQUER tela onde haja janela flutuante (esta e a segunda tela) */
  const docsLigados = new WeakSet();
  function ligarDocumento(doc) {
    if (S.modoMapa || docsLigados.has(doc)) return; docsLigados.add(doc);   // (WeakSet desta janela: a janela do mapa tem a sua própria cópia do app e marca o mesmo document)
    doc.addEventListener('pointerdown', e => { U.docEvento = doc; }, true); doc.addEventListener('keydown', () => { U.docEvento = doc; }, true);   // pop-ups abrem na tela de onde veio o clique/tecla
    doc.addEventListener('pointerdown', onPtrDown, true); doc.addEventListener('pointerup', onPtrUp, true); doc.addEventListener('pointercancel', onPtrUp, true); doc.addEventListener('dragend', onDragEnd, true);
    doc.addEventListener('pointerdown', onFocoDown, true); U.ligarZ && doc !== document && U.ligarZ(doc);
    if (doc !== document) doc.addEventListener('keydown', e => { if (S.onTecla) S.onTecla(e); });   // (nesta janela o teclado já é ligado no boot)
    doc.addEventListener('contextmenu', aoBotaoDireito); doc.addEventListener('contextmenu', semMenu); ligarToqueLongo(doc);
    doc.addEventListener('click', e => { const b = e.target.closest && e.target.closest('.jan-ext'); if (b) { const j = b.closest('.jan, #pop-focar'); if (j) janParaOutraTela(j.id.replace(/^(jan|pop)-/, ''), !j.classList.contains('na-ext')); } });
  }
  /* botão direito num cliente ou numa nota (janela da cidade, tabela de Notas, Buscar nota, lista do veículo): Editar informações */
  function aoBotaoDireito(e) {
    if (!S.op) return;
    const t = e.target; if (!t.closest || t.closest('.modal, textarea, input[type=text], input:not([type]), select')) return;
    if (S.modoMapa) { cidadeDoClique(e, t, true); return; }   // janela do MAPA (2ª tela): só o menu VERIFICAR
    const vc = t.closest('.vei-cab'), vv = vc && vc.closest('.vei[data-car]');
    if (vv) { e.preventDefault(); const agora = Date.now(); if (agora - (S.ultCtx2 || 0) < 900) return; if (!e.isTrusted || (S.toqueAt && agora - S.toqueAt < 1500)) S.ultCtx2 = agora; dividirRotas(+vv.dataset.car); return; }   // botão direito no nome do motorista: 2 rotas
    let nid = null, cliente = false;
    const nt = t.closest('.jan-cid .nt'), cli = t.closest('.jan-cid .cli'), tr = t.closest('#n-tabela tbody tr[data-nid]'), bn = t.closest('#busca-res .bn[data-nota]'), vl = t.closest('.vei-nts li');
    if (nt) { const c = nt.querySelector('.nt-chk'); nid = c && c.dataset.n; }
    else if (cli) { const ctx = S.cidJan.get(cli.closest('.jan-cid').dataset.key), nm = cli.querySelector('.cli-nome'), cc = ctx && S.idx.cidades.get(ctx.key), cl = cc && nm && cc.listaClientes[+nm.dataset.i]; if (cl && cl.notas.length) { nid = cl.notas[0].id; cliente = true; } }
    else if (tr) nid = tr.dataset.nid;
    else if (bn) nid = bn.dataset.nota;
    else if (vl) { const c = vl.querySelector('.mv-chk'); nid = c && c.dataset.n; }
    if (!nid && cidadeDoClique(e, t, false)) return;
    if (!nid) return;
    e.preventDefault(); const agora = Date.now(), porToque = !e.isTrusted || (S.toqueAt && agora - S.toqueAt < 1500);
    if (porToque && agora - (S.ultCtx || 0) < 900) return; S.ultCtx = agora;   // (o toque longo gera dois eventos no Android: vale um só; com mouse não há trava)
    RT.obs.editar(nid, cliente);
  }
  /* botão direito numa CIDADE do mapa → menu VERIFICAR (também na janela do mapa em outra tela). Devolve true se o clique foi no mapa. */
  function cidadeDoClique(e, t, soMapa) {
    try {
      if (S.parede && !S.modoMapa) return false;   // tela sem mapa (mapa na outra tela): botão direito não mostra o menu de cidade
      if (!S.mapa || !t.closest('#mapa-area') || t.closest('.jan, .legenda, .mapa-chips, button, .so-tablet, .ctx-menu')) return false;
      e.preventDefault();
      const r = S.mapa.cv.getBoundingClientRect(), h = S.mapa.acharEm(e.clientX - r.left, e.clientY - r.top);
      let c = h && S.idx && S.idx.cidades.get(h.key);
      if (!c && S.idx && !S.mapa.geo) { let dm = 26; const px = e.clientX - r.left, py = e.clientY - r.top; for (const k of S.mapa.cidades) { const q = S.mapa.para(k), d = Math.hypot(q.x - px, q.y - py); if (d < dm) { dm = d; c = S.idx.cidades.get(k.key) || null; } } }   // folga maior: vale o ponto mais perto
      if (c) menuVerificar(c, e.clientX, e.clientY, t.ownerDocument); else toast('Clique com o botão direito em cima da BOLINHA de uma cidade.');
      return true;
    } catch (er) { console.warn('verificar', er); return false; }
  }
  /* VERIFICAR: marca a cidade para lembrar de ver um B.O. (aura vermelha pulsando no mapa). Guardado na operação (op.verificar[chaveDaCidade]) e entra no Desfazer. */
  function alternarVerificar(c) {
    const liga = !(S.op.verificar && S.op.verificar[c.key]);
    if (S.modoMapa) { enviar({ t: 'verificar', key: c.key, liga }); toast(liga ? '🔍 ' + c.nome + ': VERIFICAR.' : c.nome + ': VERIFICAR desmarcado.'); return; }   // a janela do mapa só pede: quem grava é a principal
    mutar(liga ? 'marcar VERIFICAR' : 'desmarcar VERIFICAR', () => { S.op.verificar = S.op.verificar || {}; if (liga) S.op.verificar[c.key] = true; else delete S.op.verificar[c.key]; S.op.rev++; });
    toast(liga ? '🔍 ' + c.nome + ': VERIFICAR (aura pulsando no mapa).' : c.nome + ': VERIFICAR desmarcado.', { rotulo: 'Desfazer', fn: () => desfazer() });
  }
  function menuVerificar(c, x, y, doc) {
    doc = doc || document; const velho = doc.querySelector('.ctx-menu'); if (velho) velho.remove();
    const on = !!(S.op.verificar && S.op.verificar[c.key]), m = doc.createElement('div'); m.className = 'ctx-menu'; m.setAttribute('role', 'menu');
    m.innerHTML = '<div class="ctx-t">' + esc(c.nome) + ' <small>' + esc(c.uf) + '</small></div><button type="button" role="menuitem" class="ctx-i' + (on ? ' on' : '') + '">' + (on ? '✓ Desmarcar VERIFICAR' : '🔍 Marcar VERIFICAR (ver B.O.)') + '</button>';
    doc.body.appendChild(m); const w = m.offsetWidth, h = m.offsetHeight, W = doc.defaultView.innerWidth, H = doc.defaultView.innerHeight;
    m.style.left = Math.max(4, Math.min(W - w - 4, x)) + 'px'; m.style.top = Math.max(4, Math.min(H - h - 4, y)) + 'px';
    const fecha = () => { m.remove(); doc.removeEventListener('pointerdown', fora, true); doc.removeEventListener('keydown', tecla, true); };
    const fora = ev => { if (!m.contains(ev.target)) fecha(); }, tecla = ev => { if (ev.key === 'Escape') fecha(); };
    m.querySelector('button').onclick = () => { fecha(); alternarVerificar(c); };
    setTimeout(() => { doc.addEventListener('pointerdown', fora, true); doc.addEventListener('keydown', tecla, true); }, 0); m.querySelector('button').focus();
  }
  /* TOQUE LONGO (≈0,5 s sem mexer o dedo) faz o papel do botão direito: Editar informações no celular/tablet */
  const docsToque = new WeakSet();
  function ligarToqueLongo(doc) {
    if (docsToque.has(doc)) return; docsToque.add(doc);
    let lp = null; const limpa = () => { if (lp) { clearTimeout(lp.t); lp = null; } };
    doc.addEventListener('pointerdown', e => { if (e.pointerType !== 'touch') return; limpa(); S.toqueAt = Date.now(); const x = e.clientX, y = e.clientY, alvo = e.target; lp = { x, y, t: setTimeout(() => { lp = null; try { alvo.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y })); } catch (er) { /* ok */ } }, 520) }; }, true);
    doc.addEventListener('pointermove', e => { if (lp && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 10) limpa(); }, true);
    doc.addEventListener('pointerup', limpa, true); doc.addEventListener('pointercancel', limpa, true);
  }
  ligarToqueLongo(document); S.ligarToqueLongo = ligarToqueLongo;
  document.addEventListener('contextmenu', aoBotaoDireito);
  /* botão direito onde não há função: bloqueia (nem o menu do Windows/navegador aparece). Campos de texto mantêm o menu (colar/copiar). */
  const semMenu = e => { if (e.defaultPrevented) return; const t = e.target; if (t && t.closest && t.closest('input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=range]):not([type=color]):not([type=file]), textarea, [contenteditable="true"], iframe')) return; e.preventDefault(); };
  document.addEventListener('contextmenu', semMenu);
  ligarDocumento(document);
  /* ================= janela PRÓPRIA de cada veículo ================= */
  S.veicJan = new Map(); S.veicAbertos = new Set();
  const selJan = id => (id === 'focar' ? '#pop-focar' : JANS[id] || '#jan-' + id);
  const gravarVeicAbertos = () => { if (S.op) U.pref.gravar('veic:' + S.op.id, [...S.veicAbertos]); };
  function abrirJanelaVeiculo(id) {
    if (!S.op || !carroPorId(id)) return;
    S.ptrCar = false; S.carPend = false;   // o clique do usuário manda: um ponteiro "preso" não pode impedir a janela de abrir
    /* janela que ficou na 2ª tela já FECHADA (ou solta): joga fora e cria de novo aqui */
    { const velha = S.veicJan.get(id); let viva = !!velha && velha.isConnected;
      try { const w = velha && velha.ownerDocument.defaultView; if (!w || w.closed) viva = false; } catch (e) { viva = false; }
      if (velha && !viva) { try { velha.remove(); } catch (e) { /* ok */ } S.veicJan.delete(id); S.janExt.delete('v' + id); } }
    S.veicAbertos.add(id); gravarVeicAbertos(); renderJanelasVeiculos();
    const j = S.veicJan.get(id);
    if (j) {
      j.hidden = false; j.style.zIndex = String(++U.z);
      /* se ficou fora da tela (resolução/monitor mudou), traz para dentro */
      const area = j.parentElement, ar = area && area.getBoundingClientRect(), r = j.getBoundingClientRect();
      if (ar && (r.width < 40 || r.right < ar.left + 20 || r.left > ar.right - 20 || r.bottom < ar.top + 20 || r.top > ar.bottom - 20)) { U.posicionar(j, area, 40 + 30 * (S.veicJan.size % 5), 40 + 30 * (S.veicJan.size % 5)); }
      if (S.parede && S.janExt.size && !S.janExt.has('v' + id)) janParaOutraTela('v' + id, true, true);   // quem trabalha com janelas na 2ª tela quer a do veículo lá também
      toast('Janela do ' + N.rotuloCarro(carroPorId(id)) + ' aberta' + (j.classList.contains('na-ext') ? ' na segunda tela.' : '.'));
    }
    selecionarCarro(id);
  }
  function fecharJanelaVeiculo(id) {
    S.veicAbertos.delete(id); gravarVeicAbertos(); const j = S.veicJan.get(id); if (j) j.hidden = true;
    const ab = vAbertos(); if (ab.length && !ab.includes(S.carroAtivo)) selecionarCarro(ab[0]); else renderJanCidade();   // sobrou uma janela: as notas vão para ela
  }
  function criarJanelaVeiculo(id) {
    const area = document.getElementById('mapa-area'), j = document.createElement('div'), k = S.veicJan.size, key = 'v' + id;
    j.className = 'jan jan-veic'; j.id = 'jan-' + key; j.setAttribute('role', 'dialog'); j.dataset.car = String(id);
    j.innerHTML = '<div class="jan-cab"><b></b><span class="jan-qt"></span><button type="button" class="jan-x" data-vmin aria-label="Recolher" title="Recolher">–</button><button type="button" class="jan-x" data-vfechar aria-label="Fechar" title="Fechar (reabre em Rotas)">✕</button></div><div class="jan-corpo"><div class="car-lista"></div></div>';
    area.appendChild(j);
    const pos = U.pref.ler('pos:' + key, null);
    if (pos && isFinite(pos.x) && isFinite(pos.y)) U.posicionar(j, area, pos.x, pos.y);
    else { const W = area.clientWidth || 1200; j.style.left = Math.max(8, W - 400 - 38 * (k % 6)) + 'px'; j.style.top = (12 + 34 * (k % 6)) + 'px'; j.style.right = 'auto'; }
    U.arrastavel(j, '.jan-cab', area, (p, ext) => U.pref.gravar('pos:' + (ext ? 'ext:' : '') + key, p));
    U.redimensionavel(j, key, area, () => { ajustarPadMapa(); });
    ligarCorpoVeiculos(j.querySelector('.car-lista'));
    j.addEventListener('pointerdown', () => { if (S.carroAtivo !== id) selecionarCarro(id); });
    j.addEventListener('click', e => {
      if (e.target.closest('[data-vfechar]')) return fecharJanelaVeiculo(id);
      if (e.target.closest('[data-vmin]')) { const r = j.classList.toggle('recolhida'); e.target.closest('[data-vmin]').textContent = r ? '+' : '–'; }
    });
    S.veicJan.set(id, j); atualizarBotoesExt();   // botão ⇥ (segunda tela) como em todas as janelas
    if (S.parede && (S.janExt.size || U.pref.ler('janExt', []).includes(key))) setTimeout(() => { if (S.veicJan.get(id) === j && !S.janExt.has(key)) janParaOutraTela(key, true); }, 0);   // quem trabalha com janelas na 2ª tela quer a do veículo lá também
    return j;
  }
  function renderJanelasVeiculos() {
    if (S.modoMapa) return;
    if (!S.op || !S.res) { for (const j of S.veicJan.values()) j.remove(); S.veicJan.clear(); return; }
    for (const [id, j] of [...S.veicJan]) if (!carroPorId(id)) { j.remove(); S.veicJan.delete(id); S.veicAbertos.delete(id); S.janExt.delete('v' + id); }
    if (S.ptrCar) { S.carPend = true; return; }
    for (const id of S.veicAbertos) {
      const rc = S.res.carros.find(x => x.carro.id === id); if (!rc) continue;
      const j = S.veicJan.get(id) || criarJanelaVeiculo(id);
      if (j.hidden && !S.veicAbertos.has(id)) continue;
      j.style.setProperty('--cor', rc.carro.cor);
      j.querySelector('.jan-cab b').textContent = N.rotuloCarro(rc.carro); j.querySelector('.jan-qt').textContent = m$(rc.valor);
      j.classList.toggle('ativo', id === S.carroAtivo);
      const lista = j.querySelector('.car-lista'), rol = lista.scrollTop; lista.innerHTML = veiculoHtml(rc, true); lista.scrollTop = rol;
    }
  }
  /* a janela Rotas nasce com 21 quadrados do mesmo tamanho; os vazios criam o próximo carro (e passam de 21 sem limite) */
  const SLOTS_ROTAS = 21;
  function slotsVazios(usados) {
    let h = ''; for (let i = usados; i < SLOTS_ROTAS; i++) h += '<button type="button" class="vei-vazio" data-novo="carro" aria-label="Criar um carro"' + (i === usados ? '' : ' tabindex="-1"') + '><i>' + (i + 1) + '</i><span>+ Carro</span></button>';
    return h;
  }
  function renderJanCarros() {
    renderJanelasVeiculos();
    const jan = $('#jan-carros'); if (jan.hidden) return;
    if (S.ptrCar) { S.carPend = true; return; }
    const corpo = $('#car-corpo'), op = S.op;
    if (!op || !S.res) { corpo.innerHTML = '<div class="vazio-lista">Sem operação aberta.</div>'; $('#car-qt').textContent = '0'; return; }
    const r = S.res, antes = $('.car-lista', corpo), rol = antes ? antes.scrollTop : 0, rolE = antes ? antes.scrollLeft : 0, corpoT = corpo.scrollTop, corpoE = corpo.scrollLeft;
    const emFoco = document.activeElement && (document.activeElement.id === 'car-lim' || document.activeElement.id === 'car-kmin') ? document.activeElement.id : null;
    $('#car-qt').textContent = String(N.contarCarros(op));
    for (const id of [...S.selMov]) if (!S.idx.notaPorId.has(id) || op.atrib[id] == null) S.selMov.delete(id);
    let h = '<div class="car-res"><span><b>' + new Set(r.carros.filter(x => x.notas).map(x => x.carro.par || x.carro.id)).size + '</b> rodando</span><span><b>' + m$(r.aloc.valor) + '</b></span><span><b>' + i$(r.aloc.vol) + '</b> vol</span>' +
      '<label class="car-lim" title="Opcional. Regra sua: o app só avisa quando o valor de um veículo passa deste número.">alerta acima de R$ <input id="car-lim" class="filtro" inputmode="decimal" placeholder="sem limite" value="' + fmtLimite(S.cfg.limite) + '"></label>' +
      '<label class="car-lim" title="Só um aviso, não é obrigação: o veículo com menos km rodados que este número ganha um aviso azul; de lá para cima, verde. Deixe vazio para não avisar.">aviso abaixo de <input id="car-kmin" class="filtro" inputmode="numeric" placeholder="sem aviso" value="' + (kmMinimo() || '') + '"> km</label></div>' +
      '<div class="car-lista">' + (r.carros.length ? r.carros.slice().sort(ordemVeiculos).map(rc => veiculoHtml(rc)).join('') : '') + slotsVazios(r.carros.length) + '</div>';
    if (S.selMov.size) {
      const ns = [...S.selMov].map(id => S.idx.notaPorId.get(id)), t = N.somar(ns);
      h += '<div class="car-mover"><b>' + ns.length + ' nota' + (ns.length === 1 ? '' : 's') + '</b> · ' + m$(t.valor) + ' → mover para <select id="mv-dest" class="filtro">' + op.carros.map(c => '<option value="' + c.id + '">' + esc(N.rotuloCarro(c)) + '</option>').join('') + '</select>' +
        '<button type="button" class="btn mini pri" data-mv="mover">Mover</button><button type="button" class="btn mini" data-mv="tirar">Tirar do veículo</button><button type="button" class="btn mini" data-mv="limpar">Limpar</button></div>';
    }
    corpo.innerHTML = h;
    const volta = () => { const nv = $('.car-lista', corpo); if (nv) { nv.scrollTop = rol; nv.scrollLeft = rolE; } corpo.scrollTop = corpoT; corpo.scrollLeft = corpoE; };
    volta(); requestAnimationFrame(volta);   // (de novo no quadro seguinte: o navegador refaz as colunas depois de pôr o conteúdo)
    if (emFoco) { const i = $('#' + emFoco); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
  }
  function moverNotas(ids, dest, rotulo) {
    if (!ids.length) return;
    mutar(rotulo, () => N.alocar(S.op, S.idx, ids, dest));
    S.selMov.clear(); renderJanCarros();
    toast(ids.length + ' nota(s) ' + (dest == null ? 'saíram do veículo.' : '→ ' + nomeId(dest) + '.'), { rotulo: 'Desfazer', fn: desfazer });
  }
  /* os mesmos ouvintes valem para a lista "Rotas" e para a janela própria de cada veículo */
  let arr = null;
  function ligarCorpoVeiculos(corpo) {
    corpo.addEventListener('click', e => {
      const t = e.target;
      let m;
      if ((m = t.closest('[data-rast]'))) { const c = carroPorId(+m.dataset.rast); const prox = { null: 'sim', sim: 'nao', nao: null }[String(c.rastreio || null)]; return mutar('rastreio de ' + N.rotuloCarro(c), () => { c.rastreio = prox; const p = N.parDe(S.op, c); if (p) p.rastreio = prox; }); }
      if (t.closest('[data-novo]')) return novoVeiculo('carro');
      if ((m = t.closest('[data-vjan]'))) return abrirJanelaVeiculo(+m.dataset.vjan);
      if ((m = t.closest('[data-ren]'))) return renomearCarro(+m.dataset.ren);
      if ((m = t.closest('[data-del]'))) return excluirCarro(+m.dataset.del);
      if ((m = t.closest('[data-up]'))) { const [id, i] = m.dataset.up.split('|').map(Number); return mutar('ordem das paradas', () => { N.moverCidade(S.op, id, i, i - 1); carroPorId(id).ordemManual = true; }); }
      if ((m = t.closest('[data-dn]'))) { const [id, i] = m.dataset.dn.split('|').map(Number); return mutar('ordem das paradas', () => { N.moverCidade(S.op, id, i, i + 1); carroPorId(id).ordemManual = true; }); }
      if ((m = t.closest('[data-ex]'))) { const k = m.dataset.ex; S.carExp.has(k) ? S.carExp.delete(k) : S.carExp.add(k); return renderJanCarros(); }
      if ((m = t.closest('[data-go]'))) { return abrirCidade(m.dataset.go, { centrar: true }); }
      if ((m = t.closest('[data-mv]'))) {
        const ids = [...S.selMov], a = m.dataset.mv;
        if (a === 'limpar') { S.selMov.clear(); return renderJanCarros(); }
        if (a === 'tirar') return moverNotas(ids, null, 'tirar notas do veículo');
        const dest = +$('#mv-dest').value; return moverNotas(ids.filter(id => S.op.atrib[id] !== dest), dest, 'mover notas');
      }
      if (t.closest('input,select')) return;
      const cab = t.closest('.vei-cab'), vei = t.closest('.vei');
      const folga = vei && !cab && !t.closest('button,input,select,label,li,a,.alca');   // clique num espaço vazio do cartão também vale
      if ((cab || folga) && vei) { const id = +vei.dataset.car; S.carAberto.has(id) ? S.carAberto.delete(id) : S.carAberto.add(id); if (corpo.id === 'car-corpo') selecionarCarro(id, true); else selecionarCarro(id); /* na lista Rotas clicar só seleciona e mostra as cidades: a janela do carro abre SÓ no botão ⧉ (Abrir janela) */ renderJanCarros(); const rc = S.res && S.res.carros.find(x => x.carro.id === id); if (rc && rc.carro.cidades.length) { ajustarPadMapa(); S.mapa.enquadrar(rc.carro.cidades); } }
    });
    corpo.addEventListener('change', e => {
      const t = e.target;
      if (t.classList.contains('mv-chk')) { t.checked ? S.selMov.add(t.dataset.n) : S.selMov.delete(t.dataset.n); renderJanCarros(); }
      else if (t.classList.contains('mv-cid')) { for (const n of notasDoVeiculoNaCidade(+t.dataset.car, t.dataset.k)) t.checked ? S.selMov.add(n.id) : S.selMov.delete(n.id); renderJanCarros(); }
      else if (t.id === 'car-kmin') { const v = t.value.trim(); if (!v) S.cfg.kmMin = 0; else if (!/^\d{1,5}$/.test(v)) { toast('Use só números inteiros (km).'); return; } else S.cfg.kmMin = +v; salvarCfg(); }
      else if (t.id === 'car-lim') { const v = t.value.trim(); if (!v) S.cfg.limite = null; else { const d = N.dec(v, 2); if (!d.ok || d.v < 0) { toast('Valor inválido.'); return; } S.cfg.limite = d.v; } salvarCfg(); }
    });
    /* arrastar os CARTÕES dos veículos (pelo título) para mudar a ordem na janela Rotas — só visual */
    let arrV = null;
    corpo.addEventListener('dragstart', e => { const cab = e.target.closest && e.target.closest('.vei-cab'); if (!cab || e.target.closest('li.cid')) return; const v = cab.closest('.vei'); if (!v) return; arrV = +v.dataset.car; v.classList.add('arrastando-v'); try { e.dataTransfer.setData('text/plain', 'veiculo'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setDragImage(v, 20, 20); } catch (x) { /* ok */ } });
    corpo.addEventListener('dragover', e => { const v = e.target.closest && e.target.closest('.vei'); if (arrV == null || !v || +v.dataset.car === arrV) return; e.preventDefault(); $$('.vei.alvo-v', corpo).forEach(x => x.classList.remove('alvo-v', 'depois')); const r = v.getBoundingClientRect(); v.classList.add('alvo-v'); });
    corpo.addEventListener('drop', e => {
      const v = e.target.closest && e.target.closest('.vei'); if (arrV == null || !v) return; e.preventDefault();
      const de = arrV, alvo = +v.dataset.car; arrV = null; if (de === alvo) return; moverParaAntes(de, alvo);
    });
    corpo.addEventListener('dragend', () => { arrV = null; $$('.vei.arrastando-v,.vei.alvo-v', corpo).forEach(x => x.classList.remove('arrastando-v', 'alvo-v', 'depois')); });
    /* arrastar e soltar a ordem das paradas (os botões ▲▼ fazem o mesmo, para teclado e toque) */
    corpo.addEventListener('dragstart', e => { const li = e.target.closest('li.cid'); if (!li) return; arr = { car: +li.dataset.car, i: +li.dataset.i }; li.classList.add('arrastando'); try { e.dataTransfer.setData('text/plain', 'cidade'); e.dataTransfer.effectAllowed = 'move'; } catch (x) { /* ok */ } });
    corpo.addEventListener('dragover', e => { const li = e.target.closest('li.cid'); if (!arr || !li || +li.dataset.car !== arr.car) return; e.preventDefault(); $$('li.cid.alvo', corpo).forEach(x => x.classList.remove('alvo')); li.classList.add('alvo'); });
    corpo.addEventListener('drop', e => { const li = e.target.closest('li.cid'); if (!arr || !li || +li.dataset.car !== arr.car) { arr = null; return; } e.preventDefault(); const de = arr.i, para = +li.dataset.i, car = arr.car; arr = null; if (de !== para) mutar('ordem das paradas', () => { N.moverCidade(S.op, car, de, para); carroPorId(car).ordemManual = true; }); else renderJanCarros(); });
    corpo.addEventListener('dragend', () => { arr = null; $$('li.cid.arrastando,li.cid.alvo', corpo).forEach(x => x.classList.remove('arrastando', 'alvo')); });
  }
  function ligarJanCarros() {
    const jan = $('#jan-carros'), corpo = $('#car-corpo');
    U.arrastavel(jan, '.jan-cab', $('#mapa-area'), (p, ext) => U.pref.gravar('pos:' + (ext ? 'ext:' : '') + 'carros', p));
    $('#car-min').onclick = () => { const r = jan.classList.toggle('recolhida'); $('#car-min').textContent = r ? '+' : '–'; };
    $('#car-x').onclick = () => janVer('carros', false);
    ligarCorpoVeiculos(corpo);
  }

  /* ================= geolocalização (regiões e bases, como no Health Search) ================= */
  const CORES_REG = ['#2A9D8F', '#E07A1F', '#7B5CC4', '#D1495B', '#3A86C8', '#137F7A', '#3D5A80', '#B5651D', '#4C9A2A', '#C77DFF', '#E9A23B', '#6D597A', '#2B9348', '#BC4749'];
  S.geo = { mapa: null, tipo: 'regiao', sel: null, foco: null, ocultos: new Set() };
  const GEO_UFS = new Set('SP MG GO MS PR RJ ES DF'.split(' ')), GEO_RAIO = 50, GEO_K = 8, GEO_MAX = 160;
  async function carregarReg() {
    let base = null;
    try { base = await (await fetch('data/regioes.json')).json(); } catch (e) { console.warn('regiões originais não carregaram', e); }
    S.regBase = base;
    let usar = null;
    try { const r = await DB.get('meta', 'regioes'); if (r && r.v && Array.isArray(r.v.regioes)) usar = r.v; } catch (e) { /* usa as originais */ }
    S.reg = usar || (base ? JSON.parse(JSON.stringify(base)) : { regioes: [] });
    if (!S.reg.aprend) S.reg.aprend = {};
    garantirMatriz(); N.setRegioes(S.reg);
  }
  /* MATRIZ: opção fixa do Health Search (uma região e uma base), sempre disponível para classificar cidades */
  function garantirMatriz() { for (const tp of ['regiao', 'base']) { const id = tp === 'base' ? 'matriz-base' : 'matriz'; if (!S.reg.regioes.some(l => l.id === id)) S.reg.regioes.push({ id, nome: 'MATRIZ', tipo: tp, grupo: 'rota', alias: [], cidades: [], cor: '#455A64', fonte: 'opção fixa' }); } }
  function salvarReg() {
    S.geoCls = null; N.setRegioes(S.reg);
    DB.put('meta', { k: 'regioes', v: S.reg }).then(() => enviar({ t: 'cfg' })).catch(e => statusSalvo('erro', 'não consegui salvar as regiões: ' + ((e && e.message) || e)));
    reindexar(); atualizarTudo(); renderGeo();
  }
  const munInfo = code => (S.mun && S.mun[code]) ? { code, nome: S.mun[code][0], uf: S.mun[code][1], lat: S.mun[code][2], lon: S.mun[code][3] } : null;
  const kmDist = (a, b) => { const la = (a.lat + b.lat) / 2 * Math.PI / 180, dx = (a.lon - b.lon) * 111.32 * Math.cos(la), dy = (a.lat - b.lat) * 110.57; return Math.sqrt(dx * dx + dy * dy); };
  /* ---- classificação de cada cidade (igual à do Health Search) ----
     lista = está numa lista · aprendido = você ensinou · auto = fora das listas mas dentro da área de uma (vizinhas mais próximas) ·
     fora = longe demais de qualquer lista · sem = sem coordenadas */
  function geoIndice(tipo) {
    const I = (S.geoCls = S.geoCls || {})[tipo + '#i']; if (I) return I;
    const pts = [], membro = new Map();
    for (const l of S.reg.regioes) if (l.tipo === tipo) for (const c of l.cidades) { const k = String(c); if (!membro.has(k)) membro.set(k, []); if (!membro.get(k).includes(l.id)) membro.get(k).push(l.id); const p = munInfo(k); if (p) pts.push({ c: k, id: l.id, lat: p.lat, lon: p.lon }); }
    for (const k in S.reg.aprend || {}) { const id = (S.reg.aprend[k] || {})[tipo]; if (!id || id === '-' || membro.has(k) || !S.reg.regioes.some(x => x.id === id)) continue; const p = munInfo(k); if (p) pts.push({ c: k, id, lat: p.lat, lon: p.lon }); }
    return (S.geoCls[tipo + '#i'] = { pts, membro });
  }
  function geoClasse(code, tipo) {
    const k = String(code), memo = (S.geoCls = S.geoCls || {})[tipo] || (S.geoCls[tipo] = new Map()); if (memo.has(k)) return memo.get(k);
    const I = geoIndice(tipo); let r;
    if (I.membro.has(k)) r = { ids: I.membro.get(k), fonte: 'lista' };
    else {
      const ap = ((S.reg.aprend || {})[k] || {})[tipo];
      if (ap === '-') r = { ids: [], fonte: 'aprendido' };
      else if (ap === '~') r = { ids: [], fonte: 'esquecida' };   // "Esquecer": sem região/base, cor normal, e NÃO volta como automática
      else if (ap && S.reg.regioes.some(x => x.id === ap)) r = { ids: [ap], fonte: 'aprendido' };
      else {
        const p = munInfo(k);
        if (!p) r = { ids: [], fonte: 'sem' };
        else {
          const near = []; for (const q of I.pts) { if (q.c === k) continue; const d = kmDist(p, q); if (d <= GEO_MAX) near.push({ q, d }); }
          near.sort((x, y) => x.d - y.d); const vz = near.slice(0, GEO_K);
          if (!vz.length) r = { ids: [], fonte: 'fora' };
          else {
            const v = {}; for (const { q, d } of vz) v[q.id] = (v[q.id] || 0) + 1 / ((d + 6) ** 2);
            const tot = Object.values(v).reduce((s, x) => s + x, 0), [id, w] = Object.entries(v).sort((x, y) => y[1] - x[1])[0];
            const dn = vz.find(x => x.q.id === id).d, viz = vz.filter(x => x.q.id === id).slice(0, 3).map(x => ({ c: x.q.c, d: Math.round(x.d) }));
            r = dn > GEO_RAIO ? { ids: [], fonte: 'fora', sug: id, dn: Math.round(dn), viz } : { ids: [id], fonte: 'auto', conf: Math.round(100 * w / tot), dn: Math.round(dn), viz };
          }
        }
      }
    }
    memo.set(k, r); return r;
  }
  function geoGarantirMapa() {
    if (S.geo.mapa) return S.geo.mapa;
    const m = S.geo.mapa = new RT.Mapa($('#geo-box'), {
      onClique: h => { if (h) geoSelecionar(h.code, false); },
      onHover: (h, e) => { const t = $('#geo-tip'); if (!h) { t.hidden = true; return; } const c = geoClasse(h.code, S.geo.tipo), ids = c.ids.map(id => (S.reg.regioes.find(r => r.id === id) || {}).nome).filter(Boolean); t.innerHTML = '<b>' + esc(h.nome) + (h.uf ? '/' + esc(h.uf) : '') + '</b>' + (ids.length ? '<br>' + esc(ids.join(' · ')) + (c.fonte === 'auto' ? ' (automático)' : c.fonte === 'aprendido' ? ' (ensinado)' : '') : '<br>sem lista') + ((S.geo.fer && S.geo.fer.get(h.code)) ? '<br><b style="color:#ff8787">Feriado ' + dm(S.geo.fer.get(h.code).iso) + ': ' + esc(S.geo.fer.get(h.code).n) + '</b>' : ''); t.hidden = false; const a = $('#geo-box').getBoundingClientRect(); t.style.left = Math.min(a.width - 180, Math.max(4, e.clientX - a.left + 14)) + 'px'; t.style.top = Math.max(4, e.clientY - a.top + 14) + 'px'; },
      onMover: () => { $('#geo-tip').hidden = true; }
    }, { semBase: false, fundo: 'arcgis' });
    m.setEstradas(U.pref.ler('geoEstradas', true) !== false); { const be = $('#geo-estradas'); if (be) be.setAttribute('aria-pressed', String(m.estradas)); }
    m.setPoligonosDe(S.mapa);
    if (S.mun) m.setTodas(Object.entries(S.mun).filter(([c]) => S.mapa.poli.has(c)).map(([c, v]) => ({ code: c, nome: v[0], uf: v[1], lat: v[2], lon: v[3] })));
    return m;
  }
  function geoSelecionar(code, centrar) {
    if (RT.G && RT.G.interceptar && RT.G.interceptar(code)) return;   // editor de regiões aberto: o clique vira ponto do contorno
    S.geo.sel = code; renderGeo();
    const i = munInfo(code); if (i && centrar && S.geo.mapa) S.geo.mapa.enquadrarPontos([{ lat: i.lat + 0.6, lon: i.lon - 0.8 }, { lat: i.lat - 0.6, lon: i.lon + 0.8 }]);
  }
  const geoNomeLista = id => (S.reg.regioes.find(r => r.id === id) || {}).nome || id;
  const geoCorLista = id => (S.reg.regioes.find(r => r.id === id) || {}).cor || '#888';
  function geoBloco(code, tp) {
    const rot = tp === 'base' ? 'Base' : 'Região (rota)', r = geoClasse(code, tp);
    const nomeL = id => '<span class="geo-et"><i style="background:' + esc(geoCorLista(id)) + '"></i>' + esc(geoNomeLista(id)) + '</span>';
    const viz = v => (v || []).map(x => { const o = munInfo(x.c); return o ? esc(o.nome) + ' (' + x.d + ' km)' : ''; }).filter(Boolean).join(', ');
    const ops = S.reg.regioes.filter(l => l.tipo === tp).sort((x, y) => x.nome.localeCompare(y.nome, 'pt-BR'));
    let fonte = '', corpo = '', acoes = '';
    if (r.fonte === 'lista') {
      fonte = '<span class="geo-fonte lista">na lista</span>'; corpo = r.ids.map(nomeL).join('<br>') + (r.ids.length > 1 ? '<p class="geo-expl">A cidade está em ' + r.ids.length + ' listas.</p>' : '');
      const atual = r.ids.length === 1 ? r.ids[0] : '';
      acoes = '<div class="geo-ensinar geo-mover"><select data-geo-sel="' + tp + '" aria-label="Mover para outra ' + rot + '"><option value="">' + (r.ids.length > 1 ? 'Está em ' + r.ids.length + ' listas — deixar só em…' : 'Mover para…') + '</option>' + ops.map(l => '<option value="' + esc(l.id) + '"' + (l.id === atual ? ' disabled' : '') + '>' + esc(l.nome) + '</option>').join('') + '<option value="-">Nenhuma (tirar das listas)</option></select><button class="btn mini pri" type="button" data-geo-mover="' + tp + '">Mover</button></div>';
    } else {
      if (r.fonte === 'aprendido') { fonte = '<span class="geo-fonte aprendido">ensinado por você</span>'; corpo = r.ids.length ? nomeL(r.ids[0]) : '<span class="geo-et">Nenhuma</span>'; }
      else if (r.fonte === 'auto') { fonte = '<span class="geo-fonte auto">automático · ' + r.conf + '% de certeza</span>'; corpo = nomeL(r.ids[0]) + '<p class="geo-expl">Não está em nenhuma lista, mas fica dentro da área desta ' + (tp === 'base' ? 'base' : 'região') + ': perto de ' + viz(r.viz) + '.</p>'; }
      else if (r.fonte === 'esquecida') { fonte = '<span class="geo-fonte fora">esquecida por você</span>'; corpo = '<span class="geo-et">Nenhuma</span><p class="geo-expl">Você pediu para esquecer: sem região nem base, na cor normal. Para voltar a classificar, ensine uma lista abaixo.</p>'; }
      else if (r.fonte === 'fora') { fonte = '<span class="geo-fonte fora">fora das listas</span>'; corpo = '<span class="geo-et">Nenhuma</span><p class="geo-expl">' + (r.sug ? 'A mais perto é ' + esc(geoNomeLista(r.sug)) + ', a ' + r.dn + ' km (' + viz(r.viz) + '). Longe demais para etiquetar sozinho.' : 'Nenhuma lista tem cidades por perto.') + '</p>'; }
      else corpo = '<span class="geo-et">—</span><p class="geo-expl">Sem coordenadas desta cidade.</p>';
      const atual = r.fonte === 'auto' ? '' : (r.ids[0] || r.sug || '');
      acoes = '<div class="geo-ensinar">' + (r.fonte === 'auto' ? '<button class="btn mini pri" type="button" data-geo-conf="' + tp + '">Confirmar</button>' : '') +
        '<select data-geo-sel="' + tp + '" aria-label="Corrigir ' + rot + '"><option value="">Corrigir para…</option>' + ops.map(l => '<option value="' + esc(l.id) + '"' + (l.id === atual && r.fonte !== 'auto' ? ' selected' : '') + '>' + esc(l.nome) + '</option>').join('') + '<option value="-">Nenhuma</option></select>' +
        '<button class="btn mini" type="button" data-geo-ens="' + tp + '">Ensinar</button>' + (r.fonte === 'aprendido' ? ' <button class="btn mini" type="button" data-geo-esq="' + tp + '">Esquecer</button>' : '') + '</div>';
    }
    return '<div class="geo-linha"><div class="rotulo">' + rot + ' ' + fonte + '</div>' + corpo + acoes + '</div>';
  }
  function geoEnsinar(code, tp, id) {
    const k = String(code); S.geo.desfazer = JSON.stringify(S.reg);
    S.reg.aprend = S.reg.aprend || {}; S.reg.aprend[k] = S.reg.aprend[k] || {};
    if (id == null) delete S.reg.aprend[k][tp]; else S.reg.aprend[k][tp] = id;
    if (!Object.keys(S.reg.aprend[k]).length) delete S.reg.aprend[k];
    salvarReg();
  }
  const dm = iso => iso.slice(8, 10) + '/' + iso.slice(5, 7);
  function ferBloco(i) {
    const fs = RT.fer.deCidade(i.code, i.uf, 7);
    return '<div class="geo-linha"><div class="rotulo">Feriados · hoje e próximos 7 dias</div>' + (fs.length ? fs.map(x => '<div class="fer-it"><b>' + dm(x.iso) + '</b> ' + esc(x.n) + ' <small>' + esc(x.tipo) + '</small>' + (x.tipo === 'Cadastrado' ? ' <button type="button" class="lib" data-fer-rm="' + esc(x.id) + '">remover</button>' : ' <button type="button" class="lib" data-fer-tira="' + x.iso + '|' + esc(x.n) + '" title="A lista da internet errou: tira este feriado só aqui">não é feriado</button>') + '</div>').join('') : '<p class="geo-expl">Nenhum feriado estadual ou municipal neste período.</p>') +
      '<div class="geo-ensinar"><input type="date" id="fer-data" class="filtro" aria-label="Data do feriado" value="' + RT.fer.diaMais(0) + '"><input id="fer-nome" class="filtro" placeholder="Nome (ex.: Aniversário da cidade)" maxlength="80" aria-label="Nome do feriado"><button class="btn mini" type="button" data-fer-add="1">Incluir feriado</button></div></div>';
  }
  function renderGeo() {
    if (tela !== 'geo' || !S.reg || !S.mun) return;
    const m = geoGarantirMapa(), tipo = S.geo.tipo, regs = S.reg.regioes, auto = $('#geo-auto').checked;
    const cor = new Map(), autoSet = new Set(), ens = new Set(), nf = new Set(), grupos = new Map(), cont = {};
    for (const code in S.mun) {
      if (!GEO_UFS.has(S.mun[code][1])) continue;
      const r = geoClasse(code, tipo);
      if (((S.reg.aprend || {})[code] || {})[tipo] === '-') nf.add(code);
      for (const id of r.ids) { const c = (cont[id] = cont[id] || { l: 0, a: 0 }); if (r.fonte === 'auto') c.a++; else c.l++; }
      const id = r.ids.find(x => !S.geo.ocultos.has(x) && (!S.geo.foco || x === S.geo.foco)); if (!id || (r.fonte === 'auto' && !auto)) continue;
      cor.set(code, geoCorLista(id)); if (r.fonte === 'auto') autoSet.add(code); else if (r.fonte === 'aprendido') ens.add(code);
      if (!grupos.has(id)) grupos.set(id, []); grupos.get(id).push(code);
    }
    const rotulos = []; for (const [id, cods] of grupos) { if (cods.length < 3) continue; let la = 0, lo = 0; for (const c of cods) { la += S.mun[c][2]; lo += S.mun[c][3]; } rotulos.push({ nome: ((S.reg.regioes.find(x => x.id === id) || {}).alias || [])[0] || geoNomeLista(id), cor: geoCorLista(id), lat: la / cods.length, lon: lo / cods.length }); }
    const ferOn = $('#fer-map-on').checked, ferAte = +$('#fer-map-ate').value, hoje = RT.fer.diaMais(0), fer = new Map();
    if (ferOn) for (const [c, f] of RT.fer.mapa(ferAte)) fer.set(c, { iso: f.iso, n: f.n, hoje: f.iso === hoje });
    S.geo.fer = fer;
    m.setGeo({ cor, auto: autoSet, ens, nf, fer, rotulos, sel: S.geo.sel, ed: RT.ged && RT.ged.paraMapa ? RT.ged.paraMapa() : null });
    { const at = $('#geo-attrib'); if (at) at.hidden = !m.estradas; }
    $('#fer-st').textContent = ferOn ? RT.fer.status() + (fer.size ? ' · ' + fer.size.toLocaleString('pt-BR') + ' cidade(s) em vermelho.' : ' Nenhuma cidade com feriado no período.') : '';
    for (const b of $$('[data-geo-tipo]')) b.setAttribute('aria-pressed', String(b.dataset.geoTipo === tipo));
    $('#geo-leg').innerHTML = regs.filter(r => r.tipo === tipo).sort((x, y) => x.nome.localeCompare(y.nome, 'pt-BR')).map(r => { const c = cont[r.id] || { l: 0, a: 0 }; return '<button type="button" data-geo-leg="' + esc(r.id) + '" aria-pressed="' + !S.geo.ocultos.has(r.id) + '" title="Mostrar ou esconder"><i style="background:' + esc(r.cor || '#888') + '"></i>' + esc(r.nome) + ' · ' + c.l.toLocaleString('pt-BR') + (c.a ? ' + ' + c.a.toLocaleString('pt-BR') + ' auto' : '') + '</button>'; }).join('') +
      '<span class="simb"><b></b>na lista</span><span class="simb"><b class="anel"></b>automática</span><span class="simb"><b class="ens"></b>ensinada</span><span class="simb"><b class="nf"></b>não fazemos</span><span class="simb"><b class="fer"></b>feriado</span>';
    /* cartão da cidade escolhida */
    const card = $('#geo-res'), i = S.geo.sel && munInfo(S.geo.sel);
    if (!i) {
      const nl = regs.reduce((s, l) => s + l.cidades.length, 0);
      card.innerHTML = '<h2>Escolha uma cidade</h2><p class="geo-expl">Digite acima ou toque num ponto do mapa.</p><p class="geo-expl"><b>' + regs.filter(r => r.tipo === 'regiao').length + '</b> regiões e <b>' + regs.filter(r => r.tipo === 'base').length + '</b> bases cadastradas, ' + nl.toLocaleString('pt-BR') + ' cidades nas listas, ' + Object.keys(S.reg.aprend || {}).length + ' ensinadas por você.</p>';
    } else {
      const fora = N.foraDeRota(i.code, i.uf), aj = S.cfg.fora[i.code];
      const doCid = S.idx && S.idx.lista ? S.idx.lista.find(c => String(c.code) === String(i.code)) : null, tt = doCid ? N.somar(doCid.notas) : null;
      card.innerHTML = '<h2>' + esc(i.nome) + '/' + esc(i.uf) + '</h2><div class="ibge">IBGE ' + esc(i.code) + '</div>' + geoBloco(i.code, 'regiao') + geoBloco(i.code, 'base') +
        '<div class="geo-linha"><div class="rotulo">Conta como</div><span class="geo-st ' + (fora ? 'fora' : 'rota') + '">' + (fora ? 'FORA DE ROTA' : 'EM ROTA') + '</span>' + (aj ? ' <small>ajuste manual · <button type="button" class="lib" data-geo-aj="limpar">voltar ao automático</button></small>' : '') +
        '<div style="margin-top:8px"><button type="button" class="btn mini" data-geo-aj="' + (fora ? 'rota' : 'fora') + '">' + (fora ? 'Contar como em rota' : 'Contar como fora de rota') + '</button></div></div>' +
        '<div class="geo-linha"><div class="rotulo">Na operação aberta</div>' + (tt && tt.notas ? '<p class="geo-expl" style="font-size:var(--fs)">' + i$(tt.notas) + ' nota(s), ' + i$(tt.vol) + ' volume(s), ' + m$(tt.valor) + '</p>' : '<p class="geo-expl">Nenhuma nota desta cidade.</p>') + '</div>' +
        ferBloco(i) +
        (S.geo.desfazer ? '<div class="geo-linha"><button type="button" class="btn mini" data-geo-desf="1">↶ Desfazer a última mudança</button></div>' : '');
    }
    if (RT.gal) RT.gal.render();   // listas cadastradas e "Para conferir" (geoalimentar.js)
  }
  RT.G = { S, garantirMatriz, backup: () => backupReg(), ensinar: geoEnsinar, classe: geoClasse, salvarReg, info: munInfo, selecionar: geoSelecionar, render: renderGeo, ufs: GEO_UFS, interceptar: null };
  function ligarGeo() {
    const q = $('#geo-q'), sug = $('#geo-sug');
    const achar = () => {
      const t = N.norm(q.value); if (t.length < 2 || !S.mun) { sug.hidden = true; return []; }
      const r = Object.entries(S.mun).filter(([c, v]) => N.norm(v[0]).includes(t)).slice(0, 9);
      sug.innerHTML = r.map(([c, v]) => '<li data-code="' + c + '"><span>' + esc(v[0]) + '</span><span class="tag">' + esc(v[1]) + '</span></li>').join(''); sug.hidden = !r.length; return r;
    };
    q.addEventListener('input', achar);
    q.addEventListener('keydown', e => { if (e.key === 'Enter') { const r = achar(); if (r[0]) { geoSelecionar(r[0][0], true); sug.hidden = true; } } });
    sug.addEventListener('mousedown', e => { const li = e.target.closest('li'); if (li) { geoSelecionar(li.dataset.code, true); sug.hidden = true; q.value = ''; } });
    q.addEventListener('blur', () => setTimeout(() => { sug.hidden = true; }, 150));
    for (const b of $$('[data-geo-tipo]')) b.onclick = () => { S.geo.tipo = b.dataset.geoTipo; S.geo.foco = null; S.geo.ocultos.clear(); renderGeo(); };
    $('#geo-auto').onchange = () => renderGeo();
    $('#geo-estradas').onclick = () => { const v = $('#geo-estradas').getAttribute('aria-pressed') !== 'true'; $('#geo-estradas').setAttribute('aria-pressed', String(v)); U.pref.gravar('geoEstradas', v); if (S.geo.mapa) S.geo.mapa.setEstradas(v); renderGeo(); };
    $('#geo-janela').onclick = () => { const w = window.open(location.pathname + '?geo=1', 'hr-geo', 'popup=yes,width=1400,height=900'); if (!w) toast('O navegador bloqueou a nova janela. Libere pop-ups para este site.'); };
    const fon = $('#fer-map-on'), fat = $('#fer-map-ate'); fon.checked = U.pref.ler('ferMapaOn', true) !== false; fat.value = String(U.pref.ler('ferMapaAte', 0));
    if (!['0', '1', '3', '7'].includes(fat.value)) fat.value = '0';
    fon.onchange = () => { U.pref.gravar('ferMapaOn', fon.checked); renderGeo(); }; fat.onchange = () => { U.pref.gravar('ferMapaAte', +fat.value); renderGeo(); };
    $('#geo-bt-alim').onclick = () => { const p = $('#geo-alim'); p.hidden = !p.hidden; $('#geo-bt-alim').setAttribute('aria-expanded', String(!p.hidden)); if (!p.hidden) setTimeout(() => $('#geo-c-nome').focus(), 30); };
    $('#geo-cheia').onclick = () => { const el = $('#geo-mapa'); if (document.fullscreenElement) document.exitFullscreen(); else if (el.requestFullscreen) el.requestFullscreen().catch(() => toast('O navegador não deixou abrir em tela cheia.')); };
    document.addEventListener('fullscreenchange', () => { const el = $('#geo-mapa'); el.classList.toggle('cheia', document.fullscreenElement === el); $('#geo-cheia').textContent = document.fullscreenElement === el ? 'Sair da tela cheia' : 'Tela cheia'; setTimeout(() => { if (S.geo.mapa) { S.geo.mapa.redimensionar(); S.geo.mapa.marcar(); } }, 120); });
    $('#geo-ajuda').onclick = () => U.aviso('Como funciona a Geolocalização', '<p><b>Região (rota)</b> é a área de entrega que atende a cidade; <b>Base</b> é de onde o veículo sai. Cada lista tem uma cor.</p><p><b>na lista</b>: a cidade está escrita numa das listas. <b>automática</b>: não está em lista nenhuma, mas fica no meio de cidades de uma região — o app sugere (com % de certeza); clique em <b>Confirmar</b> ou corrija. <b>ensinada</b>: você confirmou/corrigiu, e isso passa a valer em todo o programa (inclusive fora de rota).</p><p>Clique num nome da legenda para esconder ou mostrar a lista no mapa. Para criar ou atualizar listas, use <b>Alimentar</b> (PDF, TXT ou texto colado) e confira a prévia antes de salvar; para desenhar a área no mapa, use o <b>Editor de regiões</b>.</p>');
    $('#geo-leg').addEventListener('click', e => { const b = e.target.closest('[data-geo-leg]'); if (!b) return; const id = b.dataset.geoLeg; if (S.geo.ocultos.has(id)) S.geo.ocultos.delete(id); else S.geo.ocultos.add(id); renderGeo(); });
    $('#geo-z-mais').onclick = () => S.geo.mapa && S.geo.mapa.zoom(1.5); $('#geo-z-menos').onclick = () => S.geo.mapa && S.geo.mapa.zoom(1 / 1.5);
    $('#geo-ver-tudo').onclick = () => { S.geo.foco = null; geoEnquadrarTudo(); renderGeo(); };
    $('#geo-res').addEventListener('click', e => {
      const i = S.geo.sel && munInfo(S.geo.sel); if (!i) return;
      const mov = e.target.closest('[data-geo-mover]'), aj = e.target.closest('[data-geo-aj]'), desf = e.target.closest('[data-geo-desf]');
      if (mov) {
        const tp = mov.dataset.geoMover, sel = mov.parentElement.querySelector('select'); if (!sel.value) { toast('Escolha a lista na caixa ao lado.'); return; }
        S.geo.desfazer = JSON.stringify(S.reg);
        const de = [];
        for (const l of S.reg.regioes) if (l.tipo === tp && l.cidades.includes(i.code) && l.id !== sel.value) { l.cidades = l.cidades.filter(c => c !== i.code); de.push(l.nome); }
        const dest = sel.value === '-' ? null : S.reg.regioes.find(x => x.id === sel.value); if (dest && !dest.cidades.includes(i.code)) dest.cidades.push(i.code);
        salvarReg(); toast(i.nome + ': ' + (dest ? 'agora em ' + dest.nome : 'tirada das listas') + (de.length ? ' (saiu de ' + de.join(', ') + ')' : '') + '. Já vale em todo o programa.');
      } else if (desf) { if (S.geo.desfazer) { S.reg = JSON.parse(S.geo.desfazer); S.geo.desfazer = null; salvarReg(); toast('Última mudança de lista desfeita.'); } }
      const fAdd = e.target.closest('[data-fer-add]'), fTira = e.target.closest('[data-fer-tira]'), fRm = e.target.closest('[data-fer-rm]');
      if (fAdd) { const d = $('#fer-data').value, nm = $('#fer-nome').value.trim(); if (!d || !nm) { toast('Escolha a data e escreva o nome do feriado.'); return; } RT.fer.incluir(i.code, d, nm).then(() => { renderGeo(); toast('Feriado incluído em ' + i.nome + '.'); }); return; }
      if (fTira) { const [d, nm] = fTira.dataset.ferTira.split('|'); RT.fer.tirar(i.code, d, nm).then(() => { renderGeo(); toast('Marcado como “não é feriado” em ' + i.nome + '.'); }); return; }
      if (fRm) { RT.fer.remover(fRm.dataset.ferRm).then(() => { renderGeo(); toast('Feriado removido.'); }); return; }
      const ens = e.target.closest('[data-geo-ens]'), esq = e.target.closest('[data-geo-esq]'), conf = e.target.closest('[data-geo-conf]');
      if (ens) { const sel = ens.parentElement.querySelector('select'); if (!sel.value) { toast('Escolha a lista na caixa ao lado.'); return; } geoEnsinar(i.code, ens.dataset.geoEns, sel.value); toast(i.nome + ': ensinado. Já vale em todo o programa.'); }
      else if (esq) { geoEnsinar(i.code, esq.dataset.geoEsq, null); toast('Esqueci o que você tinha ensinado.'); }
      else if (conf) { const r = geoClasse(i.code, conf.dataset.geoConf); if (r.ids[0]) { geoEnsinar(i.code, conf.dataset.geoConf, r.ids[0]); toast(i.nome + ': confirmado. Já vale em todo o programa.'); } }
      if (aj) { const v = aj.dataset.geoAj; if (v === 'limpar') delete S.cfg.fora[i.code]; else S.cfg.fora[i.code] = v; salvarCfg(); renderGeo(); }
    });
    $('#geo-orig').onclick = async () => {
      if (!S.regBase) { toast('As listas originais não estão disponíveis.'); return; }
      if (!(await U.confirmar('Restaurar as listas originais?', 'Suas edições nas regiões e bases são descartadas e voltam as listas que vieram do Health Search.', 'Restaurar', true))) return;
      if (!(await backupReg())) return;
      S.reg = JSON.parse(JSON.stringify(S.regBase)); S.reg.aprend = {}; S.geoCls = null; try { await DB.apagar('meta', 'regioes'); } catch (e) { /* ok */ }
      N.setRegioes(S.reg); reindexar(); atualizarTudo(); renderGeo(); toast('Listas originais restauradas.');
    };
  }
  async function backupReg() { try { await DB.put('bk', { opId: 'regioes', nome: 'Regiões e bases', quando: new Date().toISOString(), motivo: 'antes de restaurar as listas originais', rev: 0, op: { notas: [], carros: [], atrib: {}, regioes: structuredClone(S.reg) } }); return true; } catch (e) { toast('⚠ Não consegui guardar a cópia das regiões: ' + ((e && e.message) || e)); return false; } }
  function geoEnquadrarTudo() {
    const pts = []; for (const r of S.reg.regioes) if (r.tipo === 'regiao' && r.grupo !== 'fora') for (const c of r.cidades) { const i = munInfo(c); if (i) pts.push(i); }
    if (S.geo.mapa) S.geo.mapa.enquadrarPontos(pts.length ? pts : [{ lat: -15, lon: -55 }, { lat: -25, lon: -45 }]);
  }

  /* ================= mapa em outra tela (segundo monitor) ================= */
  const enviar = m => { try { if (S.canal) S.canal.postMessage(m); } catch (e) { /* sem canal: segue sozinho */ } };
  /* ---------- janelas flutuantes na SEGUNDA TELA ----------
     A janela (elemento) é "adotada" pelo document do mapa da outra tela: continua sendo a mesma, com os mesmos botões; quem a controla
     segue sendo esta janela principal (a operação e as gravações ficam num lugar só). Fechou/recarregou o mapa: elas voltam para cá. */
  const prefDeJanela = id => (/^c\d+$/.test(id) ? 'cid' : id);   // janelas de cidade dividem a mesma preferência
  function janParaOutraTela(id, paraExt, auto) {
    if (!auto && /^c\d+$/.test(id)) U.pref.gravar('cidExt', !!paraExt);   // a tela onde a cidade FICOU é onde a próxima cidade abre (mesmo fechando a anterior)
    if (id === 'focar') return focarOutraTela(paraExt);
    const j = $(selJan(id)); if (!j) return;
    if (paraExt) {
      if (!S.parede || !S.ext || S.ext.closed) { pedirSegundaTela(id); return; }
      let d; try { d = S.ext.document; } catch (e) { return; } const alvo = d.getElementById('mapa-area'); if (!alvo) { toast('A janela do mapa ainda está abrindo. Tente de novo em instantes.'); return; }
      ligarDocumento(d); const n = S.janExt.size;
      S.janProx = S.janProx || {}; S.janProx[id] = j.nextElementSibling ? j.nextElementSibling.id : '';   // lugar original na ordem das janelas (quem vem depois cobre quem vem antes)
      const el = d.adoptNode(j); el.classList.add('na-ext'); alvo.appendChild(el); S.janExt.add(id);
      el.style.left = (24 + n * 34) + 'px'; el.style.top = (56 + n * 34) + 'px'; el.style.right = 'auto'; el.style.bottom = 'auto'; el.style.zIndex = String(++U.z);
      const pk = prefDeJanela(id), ts = U.pref.ler('tam:ext:' + pk, null), ps = U.pref.ler('pos:ext:' + pk, null);   // na 2ª tela a janela volta ONDE e COM O TAMANHO que você deixou lá
      if (ts && isFinite(ts.w) && isFinite(ts.h)) { const ar = alvo.getBoundingClientRect(); el.style.width = Math.max(250, Math.min(ar.width - 8, ts.w)) + 'px'; el.style.height = Math.max(150, Math.min(ar.height - 8, ts.h)) + 'px'; el.style.maxHeight = 'none'; el.style.maxWidth = 'none'; el.classList.add('redim'); }
      if (ps && isFinite(ps.x) && isFinite(ps.y)) U.posicionar(el, alvo, ps.x, ps.y);
      U.escalar(el);
      d.documentElement.classList.add('tem-ext');
    } else {
      const el = document.adoptNode(j); el.classList.remove('na-ext'); S.janExt.delete(id);
      const alvo = document.getElementById('mapa-area'), prox = S.janProx && S.janProx[id] ? alvo.querySelector('#' + S.janProx[id]) : null; alvo.insertBefore(el, prox); el.style.left = ''; el.style.top = ''; el.style.right = ''; el.style.bottom = ''; el.style.zIndex = '';
      const pk = prefDeJanela(id), ts = U.pref.ler('tam:' + pk, null);   // de volta à 1ª tela: posição e tamanho de lá
      if (ts && isFinite(ts.w) && isFinite(ts.h)) { el.style.width = ts.w + 'px'; el.style.height = ts.h + 'px'; el.style.maxHeight = 'none'; el.style.maxWidth = 'none'; el.classList.add('redim'); }
      else { for (const q of ['width', 'height', 'maxHeight', 'maxWidth']) el.style[q] = ''; el.classList.remove('redim'); }
      const pos = posJan(pk); if (pos) U.posicionar(el, alvo, pos.x, pos.y);
      U.escalar(el);
    }
    U.pref.gravar('janExt', [...S.janExt]); ajustarPadMapa(); atualizarBotoesExt(); atualizarTudo();
    if (id === 'mus' && RT.mus) setTimeout(() => RT.mus.ytRecriar(), 80);   // o iframe do YouTube recarrega ao trocar de tela: recria o player do mesmo ponto
  }
  function devolverJanelas() { for (const id of [...S.janExt]) { try { janParaOutraTela(id, false, true); } catch (e) { S.janExt.delete(id); } } }
  function moverSalvasParaExt() { if (!S.parede) return; for (const id of U.pref.ler('janExt', [])) if ($(selJan(id)) && !S.janExt.has(id)) janParaOutraTela(id, true, true); }
  /* botão ⧉ no título de cada janela (só aparece com o mapa na segunda tela) */
  function atualizarBotoesExt() {
    document.documentElement.classList.toggle('tem-ext', !!S.parede);
    for (const id of [...Object.keys(JANS), 'focar', ...[...S.veicJan.keys()].map(k => 'v' + k), ...[...S.cidJan.values()].map(x => x.id)]) {
      const j = $(selJan(id)); if (!j) continue; const cab = j.querySelector('.jan-cab, .pf-cab'); if (!cab) continue;
      let b = cab.querySelector('.jan-ext');
      if (!b) { b = j.ownerDocument.createElement('button'); b.type = 'button'; b.className = 'jan-x jan-ext'; const x = cab.querySelector('.jan-x'); cab.insertBefore(b, x || null); }
      const fora = j.classList.contains('na-ext'); b.textContent = fora ? '⇤' : '⇥'; b.title = fora ? 'Trazer esta janela de volta para a tela principal' : 'Mandar esta janela para a segunda tela'; b.setAttribute('aria-label', b.title);
    }
  }
  /* cor da "parede" (tela das janelas quando o mapa está na outra tela): uma paleta clara no tema claro, escura no escuro */
  const PAREDES = {
    escuro: ['#0B2545', '#0D2A30', '#071E22', '#13315C', '#1B2330', '#2A1F3D', '#101820', '#0A3D3A', '#1F2A44', '#2B2118', '#3A1F2B', '#000000'],
    claro: ['#EEF3F3', '#F8FBFB', '#E9F3F2', '#DDE8F5', '#F3EEE3', '#E8E4F3', '#FFFFFF', '#E3F2E1', '#FBE9E7', '#FFF6D6', '#D9E2EC', '#CFD8DC']
  };
  const temaAtual = () => (document.documentElement.getAttribute('data-tema') === 'claro' ? 'claro' : 'escuro');
  const listaParede = tema => PAREDES[tema].concat(PAREDES[tema === 'claro' ? 'escuro' : 'claro']);   // no tema claro também dá para escolher cores ESCURAS (mapa claro + tela das janelas escura)
  const corParede = tema => { const v = U.pref.ler('paredeCor:' + tema, 0), l = listaParede(tema); return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : l[Math.max(0, Math.min(l.length - 1, +v || 0))]; };
  /* escura = o texto branco aparece melhor que o preto em cima dela (luminância) */
  const corEscura = hex => { const c = [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] < 0.18; };
  function aplicarParede() {
    const cor = corParede(temaAtual());
    const area = $('#mapa-area'); if (area) area.style.setProperty('--parede', cor);
    // tema claro: as janelas acompanham a cor do fundo (fundo escuro = janela escura no mesmo tom; fundo colorido claro = janela clarinha no tom)
    const raiz = document.documentElement, claro = S.parede && temaAtual() === 'claro', escura = claro && corEscura(cor);
    raiz.classList.toggle('jan-escura', escura); raiz.classList.toggle('jan-tom', claro && !escura);
    raiz.style.setProperty('--parede', cor);
    const b = $('#bt-parede-cor'); if (b) { b.style.setProperty('--amostra', cor); b.title = 'Escolher a cor de fundo desta tela'; }
    marcarPaleta();
  }
  function marcarPaleta() { const pal = $('#parede-pal'); if (!pal) return; const cor = corParede(temaAtual()).toLowerCase(); for (const s of pal.querySelectorAll('.pp-cor')) s.setAttribute('aria-pressed', String(s.dataset.cor.toLowerCase() === cor)); const ci = pal.querySelector('input[type=color]'); if (ci) ci.value = cor; }
  function escolherParede(cor, idx) { U.pref.gravar('paredeCor:' + temaAtual(), idx != null ? idx : cor); aplicarParede(); }
  function paletaParede() {
    let pal = $('#parede-pal');
    if (pal) { pal.remove(); return; }   // clicar de novo no botão fecha a paleta
    const area = $('#mapa-area'); pal = document.createElement('div'); pal.id = 'parede-pal'; pal.setAttribute('role', 'dialog'); pal.setAttribute('aria-label', 'Cor de fundo');
    const lista = listaParede(temaAtual());
    pal.innerHTML = '<b>Cor de fundo (' + (temaAtual() === 'claro' ? 'tema claro' : 'tema escuro') + ')</b><div class="pp-grade">' + lista.map((c, i) => '<button type="button" class="pp-cor" data-i="' + i + '" data-cor="' + c + '" style="background:' + c + '" aria-label="Cor ' + (i + 1) + '" aria-pressed="false"></button>').join('') + '</div><label class="pp-livre">Outra cor <input type="color" value="' + corParede(temaAtual()) + '"></label>';
    pal.addEventListener('click', e => { const s = e.target.closest('.pp-cor'); if (s) escolherParede(s.dataset.cor, +s.dataset.i); });
    pal.addEventListener('input', e => { if (e.target.type === 'color') escolherParede(e.target.value); });
    area.appendChild(pal); marcarPaleta();
  }
  document.addEventListener('pointerdown', e => { const pal = document.getElementById('parede-pal'); if (pal && !e.target.closest('#parede-pal, #bt-parede-cor')) pal.remove(); }, true);
  function entrarParede(sim) {
    if (!sim) devolverJanelas();
    S.parede = !!sim; atualizarBotoesExt();
    $('#mapa-area').classList.toggle('parede', S.parede); aplicarParede(); { const pp = document.getElementById('parede-pal'); if (pp) pp.remove(); }
    S.mapa.setPausado(S.parede);
    const b = $('#bt-mapa-fora'); b.textContent = S.parede ? 'Trazer o mapa de volta' : 'Outra tela'; b.setAttribute('aria-pressed', String(S.parede));
    if (!S.parede) { requestAnimationFrame(() => { S.mapa.redimensionar(); S.mapa.marcar(); }); }
  }

  /* ♪ Música: janela flutuante do app (como as outras); Ctrl+P e o botão ♪ abrem e fecham */
  function abrirMusica() { janVer('mus', $('#jan-musica').hidden); }
  function abrirMapaExterno() {
    if (S.parede && S.ext && !S.ext.closed) { devolverJanelas(); try { S.ext.close(); } catch (e) { /* ok */ } entrarParede(false); S.ext = null; return; }
    const w = window.open(location.pathname + '?mapa=1', 'hr-mapa', 'popup=yes,width=1400,height=900');
    if (!w) { toast('O navegador bloqueou a nova janela. Libere pop-ups para este endereço e tente de novo.'); return; }
    S.ext = w; entrarParede(true); toast('Mapa aberto em outra janela. Arraste-a para o outro monitor (a tela cheia é F11).');
    /* melhor esforço: se o navegador deixar, leva a janela para o outro monitor */
    (async () => { try { if (window.getScreenDetails) { const d = await window.getScreenDetails(), o = d.screens.find(s => s !== d.currentScreen); if (o) { w.moveTo(o.availLeft, o.availTop); w.resizeTo(o.availWidth, o.availHeight); } } } catch (e) { /* sem permissão: tudo bem */ } })();
    const t = setInterval(() => { if (!S.ext || S.ext.closed) { clearInterval(t); devolverJanelas(); if (S.parede) { entrarParede(false); toast('A janela do mapa foi fechada. O mapa voltou para esta tela.'); } S.ext = null; } }, 700);
  }
  /* outra janela (ex.: Geolocalização em outra janela) mudou regiões/configurações: relê SÓ isso (a operação desta janela não é trocada) */
  async function recarregarRegioes() {
    try {
      const [c, r] = [await DB.get('meta', 'config'), await DB.get('meta', 'regioes')];
      if (c && c.v) { S.cfg = Object.assign({ fora: {}, limite: null }, c.v); N.setAjustesRota(S.cfg.fora); }
      if (r && r.v && Array.isArray(r.v.regioes)) { S.reg = r.v; if (!S.reg.aprend) S.reg.aprend = {}; S.geoCls = null; N.setRegioes(S.reg); }
      reindexar(); atualizarTudo(); renderGeo();
    } catch (e) { console.warn('não consegui reler as regiões', e); }
  }
  /* a nuvem trouxe cadastros de outro aparelho: reler o que está na memória */
  async function recarregarCadastros(chaves) {
    const tem = k => chaves.includes(k);
    try {
      if (tem('coletas')) await RT.col.carregar();
      if (tem('obs')) await RT.obs.carregar();
      if (tem('agenda') && RT.sit) await RT.sit.carregar();
      if (tem('motoristas') && RT.rom) await RT.rom.carregarMot();
      if (tem('agregados') && RT.agr) await RT.agr.carregar();
      if (tem('feriadosManual')) await RT.fer.carregar();
      if (tem('config')) { await carregarCfg(); aplicarRotaAnim(); }
      if (tem('regioes')) { await carregarReg(); S.geoCls = null; renderGeo(); }
      reindexar(); atualizarTudo();
    } catch (e) { console.warn('não consegui reler o que veio da nuvem', e); }
  }
  async function recarregarDoBanco(id) {
    try {
      const [c, r] = [await DB.get('meta', 'config'), await DB.get('meta', 'regioes')];
      if (c && c.v) S.cfg = Object.assign({ fora: {}, limite: null }, c.v); N.setAjustesRota(S.cfg.fora); aplicarRotaAnim(); 
      if (r && r.v && Array.isArray(r.v.regioes)) { S.reg = r.v; N.setRegioes(S.reg); }
      const op = id ? await DB.get('ops', id) : null;
      if (op) { S.op = op; if (!carroPorId(S.carroAtivo) && op.carros.length) S.carroAtivo = op.carros[0].id; }
      reindexar(); atualizarTudo();
    } catch (e) { console.warn('não consegui atualizar a partir do banco', e); }
  }
  function ligarCanal() {
    if (typeof BroadcastChannel === 'undefined') return;
    S.canal = new BroadcastChannel('health-route');
    S.canal.onmessage = ev => {
      const m = ev.data || {};
      if (S.modoMapa) { // janela do mapa: só recebe e desenha
        if (m.t === 'op' || m.t === 'cfg') recarregarDoBanco(m.id || (S.op && S.op.id));
        else if (m.t === 'busca') { S.mapa.setBusca(m.b); if (m.b && m.centrar) S.mapa.centrarEmPonto(m.b.lat, m.b.lon, 140); }
        else if (m.t === 'sel') { S.cidadeAberta = m.key; S.mapa.setSelecionada(m.key); if (m.key && m.centrar) S.mapa.centrarEm(m.key, 140); }
        else if (m.t === 'tema') { aplicarTemaAtual(); S.mapa.setBaseLinha(U.pref.ler('baseVis', true) !== false); S.mapa.setRetornoLinha(U.pref.ler('retornoVis', false) === true); if (S.op) atualizarMapa(); }
        else if (m.t === 'fecharMapa') { try { window.close(); } catch (e) { /* ok */ } }
        else if (m.t === 'fim') { S.op = null; S.idx = null; S.res = null; S.carroAtivo = null; S.cidadeAberta = null; S.mapa.pernas.clear(); atualizarTudo(); }
        else if (m.t === 'foco') { S.mapa.setAtivo(m.id); S.mapa.padEsq = 0; S.mapa.enquadrarPontos(m.pts || []); }
      } else { // janela principal
        if (m.t === 'cfg') recarregarRegioes();
        else if (m.t === 'clique' && S.parede) { if (RT.col && RT.col.itemEm(m.key) && !(S.idx && S.idx.cidades.has(m.key))) RT.col.escolherRota(m.key); else abrirCidade(m.key, { centrar: false }); }   // (cidade só de COLETA, clicada no mapa da outra tela: escolhe a rota)
        else if (m.t === 'verificar' && S.op) { const c = S.idx && S.idx.cidades.get(m.key); if (c && !!(S.op.verificar && S.op.verificar[c.key]) !== !!m.liga) alternarVerificar(c); }
        else if (m.t === 'pronto') { if (S.op) enviar({ t: 'op', id: S.op.id, rev: S.op.rev }); enviar({ t: 'sel', key: S.cidadeAberta }); moverSalvasParaExt(); }
      }
    };
    if (S.modoMapa) { window.addEventListener('pagehide', () => enviar({ t: 'fechou' })); }
  }
  function aplicarTemaPara(t) { document.documentElement.setAttribute('data-tema', t === 'claro' ? 'claro' : 'escuro'); if (typeof aplicarParede === 'function') aplicarParede(); const c = $('#cfg-tema'); if (c) { c.checked = t !== 'claro'; rotuloChave(c); } S.mapa && S.mapa.temaMudou(); }
  /* mapa de fundo das ROTAS: "Ruas" = mapa de ruas completo, com todas as estradas, sinais e nomes (padrão) · "Rodoviário" = nosso estilo limpo só de rodovias */
  const fundoRotas = () => 'ruas';   // fundo fixo: mapa de ruas COMPLETO (Esri: todas as estradas, sinais e nomes), sem botão de escolha
  const visualMapa = () => { const v = U.pref.ler('visualMapa', 'padrao'); return v === 'simplificado' || v === 'limpo' ? v : 'padrao'; };
  const kmModo = () => (U.pref.ler('kmModo', 'google') === 'curto' ? 'curto' : 'google');
  function aplicarKmModo(refazer) {
    const m = kmModo(); RT.vias.definirModo(m); document.documentElement.dataset.kmModo = m;   // (a legenda do pedágio só aparece no modo "mais curto")
    const g = $('#cfg-km-google'), c = $('#cfg-km-curto'); if (g) g.setAttribute('aria-pressed', String(m === 'google')); if (c) c.setAttribute('aria-pressed', String(m === 'curto'));
    if (refazer && S.mapa) { S.mapa.pernas.clear(); atualizarVias(); atualizarTudo(); }
  }
  const motorMapa = () => (U.pref.ler('motorMapa', 'canvas') === 'leaflet' ? 'leaflet' : 'canvas');
  function aplicarMotor() {
    const m = motorMapa(); if (S.mapa) S.mapa.setMotor(m); if (RT.endj) RT.endj.atualizar();
    const c = $('#cfg-mot-canvas'), l = $('#cfg-mot-leaflet'); if (c) c.setAttribute('aria-pressed', String(m === 'canvas')); if (l) l.setAttribute('aria-pressed', String(m === 'leaflet'));
  }
  function aplicarVisualMapa() {
    const v = visualMapa(); if (S.mapa) { S.mapa.setSimples(v === 'simplificado'); S.mapa.setLimpo(v === 'limpo'); }
    const p = $('#cfg-vis-padrao'), s = $('#cfg-vis-simples'), l = $('#cfg-vis-limpo'); if (l) l.setAttribute('aria-pressed', String(v === 'limpo')); if (p) p.setAttribute('aria-pressed', String(v === 'padrao')); if (s) s.setAttribute('aria-pressed', String(v === 'simplificado'));
  }
  /* Música: Completo ou Simplificado, separado para Spotify e YouTube (classes na janela; vale também na 2ª tela) */
  const musModo = k => (U.pref.ler(k, 'completo') === 'simples' ? 'simples' : 'completo');
  function aplicarMusica() {
    const j = $('#jan-musica'), s = musModo('musSpo'), y = musModo('musYt');
    if (j) { j.classList.toggle('spo-simples', s === 'simples'); j.classList.toggle('yt-simples', y === 'simples'); }
    if (RT.yt) RT.yt.simples = y === 'simples';
    for (const [id, on] of [['cfg-spo-completo', s === 'completo'], ['cfg-spo-simples', s === 'simples'], ['cfg-yt-completo', y === 'completo'], ['cfg-yt-simples', y === 'simples']]) { const b = $('#' + id); if (b) b.setAttribute('aria-pressed', String(on)); }
    if (RT.yt && RT.yt.player && y === 'simples') { try { RT.yt.player.setPlaybackQuality('small'); } catch (e) { /* ok */ } }
  }
  function aplicarTemaAtual() { aplicarTemaPara(U.pref.ler('tema', 'escuro')); if (S.mapa) { S.mapa.setTipoFundo(fundoRotas()); aplicarVisualMapa(); aplicarMotor(); } }

  /* ================= base de saída e fundo de estradas ================= */
  function aplicarBase() {
    if (!S.mun) return;
    const code = S.cfg.base || '3503208', i = munInfo(code); // Araraquara (AQA) é o padrão
    S.mapa.setBase(i ? { lat: i.lat, lon: i.lon, nome: i.nome, sigla: code === '3503208' ? 'AQA' : i.nome.slice(0, 3).toUpperCase() } : null);
    S.mapa.setMostrarBase(true);   // a base SEMPRE entra: tracejado sai dela e o KM soma ida e volta
  }

  /* ================= rodovias: o traçado de cidade em cidade e o KM ================= */
  const seqDoVeiculo = car => { const cids = car.cidades.map(k => S.idx && S.idx.cidades.get(k)).filter(c => c && c.lat != null); const b = S.mapa.base && S.mapa.mostrarBase ? [S.mapa.base] : []; return [...b, ...cids]; };
  const pernasDe = (seq, comVolta) => {
    const o = []; for (let i = 1; i < seq.length; i++) if (!RT.vias.igual(seq[i - 1], seq[i])) o.push([seq[i - 1], seq[i]]);
    if (comVolta && S.mapa.base && S.mapa.mostrarBase && seq.length > 1 && !RT.vias.igual(seq[seq.length - 1], seq[0])) o.push([seq[seq.length - 1], seq[0]]); // a volta à base
    return o;
  };
  /* KM do veículo pelas rodovias (ida: da base até a última parada). Estimativa: sem trânsito, sem o percurso dentro das cidades. */
  function kmDe(car) {
    const ps = pernasDe(seqDoVeiculo(car), true), volta = !!(S.mapa.base && S.mapa.mostrarBase); let km = 0, min = 0, faltam = 0;
    for (const [a, b] of ps) { const p = S.mapa.pernas.get(RT.vias.chave(a, b)); if (p) { km += p.km; min += p.min; } else faltam++; }
    return { km, min, faltam, n: ps.length, volta };
  }
  /* cada trecho do veículo, na ordem: ida (base → cidades) e VOLTA (última cidade → base, direto), com km e tempo de cada um */
  function trechosDoVeiculo(car) {
    const seq = seqDoVeiculo(car), ps = pernasDe(seq, true), out = [];
    ps.forEach(([x, y], i) => { const p = S.mapa.pernas.get(RT.vias.chave(x, y)); out.push({ de: x.nome || 'Base', para: y.nome || 'Base', km: p ? p.km : null, min: p ? p.min : null, volta: i === ps.length - 1 && seq.length > 1 && RT.vias.igual(y, seq[0]) }); });
    return out;
  }
  const kmTxt = (k, longo) => !k.n ? '' : (k.faltam ? 'calculando km…' : '≈ ' + Math.round(k.km).toLocaleString('pt-BR') + ' km' + (longo ? (k.volta ? ' (ida e volta)' : ' (entre as paradas)') : ''));
  function atualizarVias() {
    if (!S.res || !S.mapa) return;
    for (const rc of S.res.carros) for (const [a, b] of pernasDe(seqDoVeiculo(rc.carro), true)) {
      const k = RT.vias.chave(a, b); if (S.mapa.pernas.has(k)) continue;
      RT.vias.pedir(a, b).then(p => { if (p && !S.mapa.pernas.has(k)) S.mapa.setPerna(k, p); statusVias(); });
    }
    statusVias();
  }
  function statusVias() {
    const el = $('#vias-st'); if (!el) return; const V = RT.vias, pend = V.pendentes();
    let falta = 0; if (S.res) for (const rc of S.res.carros) falta += kmDe(rc.carro).faltam;
    if (!S.mapa.viasLigadas) { el.hidden = true; return; }
    if (pend) { el.hidden = false; el.className = 'vias-st'; el.textContent = 'Traçando as rodovias… ' + pend + ' trecho(s)'; }
    else if (falta && V.ultimoErro) { el.hidden = false; el.className = 'vias-st erro'; el.textContent = 'Sem rodovias agora (' + V.ultimoErro + '). Mostrando linhas curvas.'; }
    else el.hidden = true;
  }

  /* ================= configurações (só deste aparelho) ================= */
  async function carregarApiKey() { try { const r = await DB.get('meta', 'meudanfe'); S.apiKey = (r && r.v) || ''; } catch (e) { S.apiKey = ''; } }
  /* chaves padrão das Configurações: Ligado/Desligado (ou Sim/Não) */
  function rotuloChave(el) { const e = el.closest('.chave'); if (e) e.querySelector('.chave-est').textContent = el.checked ? el.dataset.on : el.dataset.off; }
  /* limpeza de dados sem uso: rotas de formato antigo/vencidas, preferências de recursos que não existem mais e cópias de segurança MUITO antigas
     (só apaga cópia com mais de 90 dias E fora das 20 mais recentes). Roda sozinha ao abrir e no botão de Configurações → Armazenamento. */
  async function limparObsoletos() {
    const r = { vias: 0, bk: 0, prefs: 0 };
    try { r.vias = await RT.vias.limpar(); } catch (e) { /* sem banco */ }
    for (const k of ['musJan', 'musFrente', 'ytLink', 'fundoRotas']) { try { if (localStorage.getItem('hr:' + k) != null) { localStorage.removeItem('hr:' + k); r.prefs++; } } catch (e) { /* ok */ } }
    try {
      const bks = (await DB.todos('bk')).sort((x, y) => String(y.quando).localeCompare(String(x.quando))), corte = Date.now() - 90 * 864e5;
      for (const b of bks.slice(20)) if (new Date(b.quando).getTime() < corte) { await DB.apagar('bk', b.k); r.bk++; }
    } catch (e) { /* ok */ }
    return r;
  }
  async function renderArmazenamento() {
    const el = $('#cfg-arm-txt'); if (!el) return;
    let uso = '', n = { ops: 0, bk: 0, vias: 0 };
    try { n.ops = (await DB.todos('ops')).length; n.bk = (await DB.todos('bk')).length; n.vias = (await DB.todos('meta')).filter(x => typeof x.k === 'string' && x.k.startsWith('via:')).length; } catch (e) { /* ok */ }
    try { if (navigator.storage && navigator.storage.estimate) { const e = await navigator.storage.estimate(); uso = ' · ocupa ' + ((e.usage || 0) / 1048576).toFixed(1).replace('.', ',') + ' MB neste aparelho'; } } catch (e) { /* ok */ }
    el.textContent = n.ops + ' operação(ões) guardada(s), ' + n.bk + ' cópia(s) de segurança e ' + n.vias + ' trecho(s) de rota em cache' + uso + '.';
  }
  function renderConfig() {
    renderArmazenamento();
    $('#cfg-tema').checked = document.documentElement.getAttribute('data-tema') !== 'claro';
    $('#cfg-anim').checked = !S.cfg.rotaFixa; aplicarVisualMapa(); aplicarMotor(); aplicarKmModo(false); aplicarMusica();
    $('#cfg-som').checked = U.som.ligado();
    for (const c of $$('.chave input')) rotuloChave(c);
    $('#cfg-md').value = '';
    $('#cfg-md').placeholder = S.apiKey ? '••••••••••••••••  (chave guardada — cole outra para trocar)' : 'Cole a Api-Key aqui';
    const bi = munInfo(S.cfg.base || '3503208'); $('#cfg-base').value = bi ? bi.nome + '/' + bi.uf : ''; $('#cfg-base-st').textContent = bi ? 'Base atual: ' + bi.nome + '/' + bi.uf + '.' : '';
    $('#cfg-md-st').textContent = S.apiKey ? '✓ Há uma Api-Key guardada neste aparelho.' : 'Nenhuma Api-Key guardada. A bipagem funciona sem ela, mas as notas fora dos XMLs vão para o Romaneio Extra para você preencher à mão.';
  }
  /* volta TODAS as janelas flutuantes ao tamanho e à posição de fábrica */
  function resetarJanelas() {
    for (const id of Object.keys(JANS)) {
      U.pref.apagar('pos:' + id); U.pref.apagar('tam:' + id);
      const j = $(JANS[id]); if (!j) continue;
      for (const p of ['left', 'top', 'right', 'bottom', 'width', 'height', 'maxHeight', 'maxWidth']) j.style[p] = '';
      j.classList.remove('redim', 'recolhida');
    }
    for (const [id, j] of S.veicJan) { U.pref.apagar('pos:v' + id); U.pref.apagar('tam:v' + id); for (const p of ['left', 'top', 'right', 'bottom', 'width', 'height', 'maxHeight', 'maxWidth']) j.style[p] = ''; j.classList.remove('redim', 'recolhida'); const W = ($('#mapa-area').clientWidth || 1200); j.style.left = Math.max(8, W - 400) + 'px'; j.style.top = '12px'; }
    ajustarPadMapa(); S.mapa.redimensionar(); S.mapa.marcar();
    U.pref.apagar('tam:cid');
    for (const ctx of S.cidJan.values()) { for (const p of ['left', 'top', 'right', 'bottom', 'width', 'height', 'maxHeight', 'maxWidth']) ctx.el.style[p] = ''; ctx.el.classList.remove('redim', 'recolhida'); posicionarCidade(ctx, {}); }
    for (const j of $$('.jan')) U.escalar(j);
    toast('Janelas flutuantes voltaram ao tamanho e à posição padrão.');
  }
  function ligarConfig() {
    const cs = $('#cfg-som'); cs.onchange = () => { U.som.ligar(cs.checked); rotuloChave(cs); if (cs.checked) U.som('ok'); };
    $('#cfg-tema').onchange = e => { const t = e.target.checked ? 'escuro' : 'claro'; U.pref.gravar('tema', t); aplicarTemaPara(t); rotuloChave(e.target); enviar({ t: 'tema' }); };
    $('#cfg-som-ok').onclick = () => U.som('ok', true); $('#cfg-som-pop').onclick = () => U.som('popup', true);
    $('#cfg-limpar').onclick = async () => { const r = await limparObsoletos(); await renderArmazenamento(); toast(r.vias + r.bk + r.prefs ? 'Limpei ' + r.vias + ' rota(s) antiga(s), ' + r.bk + ' cópia(s) muito antiga(s) e ' + r.prefs + ' preferência(s) sem uso.' : 'Nada para limpar: tudo está em uso.'); };
    $('#cfg-jan-reset').onclick = async () => { if (await U.confirmar('Resetar janelas flutuantes?', 'Todas as janelas (cidades pendentes, veículos, busca e clientes da cidade) voltam ao tamanho e ao lugar de fábrica. Seus dados não mudam.', 'Resetar')) resetarJanelas(); };
    for (const [id, v] of [['cfg-km-google', 'google'], ['cfg-km-curto', 'curto']]) $('#' + id).onclick = () => { U.pref.gravar('kmModo', v); aplicarKmModo(true); toast(v === 'curto' ? 'KM pelo caminho mais curto.' : 'KM como o Google Maps (rota mais rápida).'); };
    for (const [id, k, v] of [['cfg-spo-completo', 'musSpo', 'completo'], ['cfg-spo-simples', 'musSpo', 'simples'], ['cfg-yt-completo', 'musYt', 'completo'], ['cfg-yt-simples', 'musYt', 'simples']]) $('#' + id).onclick = () => { U.pref.gravar(k, v); aplicarMusica(); toast((k === 'musSpo' ? 'Spotify' : 'YouTube') + (v === 'simples' ? ': simplificado (mais leve, sem fundo desfocado nem animações).' : ': completo.')); };
    for (const [id, v] of [['cfg-mot-canvas', 'canvas'], ['cfg-mot-leaflet', 'leaflet']]) $('#' + id).onclick = () => { U.pref.gravar('motorMapa', v); aplicarMotor(); enviar({ t: 'tema' }); toast(v === 'leaflet' ? 'Mapa Leaflet ligado.' : 'Mapa padrão.'); };
    for (const [id, v] of [['cfg-vis-padrao', 'padrao'], ['cfg-vis-simples', 'simplificado'], ['cfg-vis-limpo', 'limpo']]) $('#' + id).onclick = () => { U.pref.gravar('visualMapa', v); aplicarVisualMapa(); enviar({ t: 'tema' }); toast(v === 'limpo' ? 'Mapa limpo: sem cidades pintadas, só o veículo escolhido em destaque e as outras rotas bem fracas.' : v === 'simplificado' ? 'Mapa simplificado: só as bolinhas e os caminhos.' : 'Mapa padrão: cidades com destaque.'); };
    $('#cfg-anim').onchange = e => { S.cfg.rotaFixa = !e.target.checked; rotuloChave(e.target); salvarCfg(); toast(S.cfg.rotaFixa ? 'Linha da rota desligada: fica inteira e parada.' : 'Linha da rota em movimento.'); };
    $('#cfg-base-ok').onclick = () => {
      const t = $('#cfg-base').value.trim(), [nome, uf] = t.split('/').map(x => x.trim()), r = N.achaMunicipios(nome, uf || '');
      if (!r.length) { toast('Não achei essa cidade. Escreva o nome e a UF (ex.: Araraquara/SP).'); return; }
      if (r.length > 1) { toast('Há mais de uma cidade com esse nome: escreva com a UF (ex.: ' + r[0].nome + '/' + r[0].uf + ').'); return; }
      S.cfg.base = r[0].code; salvarCfg(); aplicarBase(); renderConfig(); toast('Base de saída: ' + r[0].nome + '/' + r[0].uf + '.');
    };
    $('#cfg-md-ok').onclick = async () => {
      const v = $('#cfg-md').value.trim();
      if (!v) { toast('Cole a Api-Key primeiro.'); return; }
      if (v.length > 1024 || /[\u0000-\u001f\u007f\s]/.test(v)) { toast('Essa Api-Key tem caracteres que não podem existir numa chave. Cole de novo.'); return; }
      try { await DB.put('meta', { k: 'meudanfe', v }); S.apiKey = v; renderConfig(); toast('Api-Key guardada neste aparelho.'); } catch (e) { toast('⚠ Não consegui guardar a chave: ' + ((e && e.message) || e)); }
    };
    $('#cfg-md-rm').onclick = async () => {
      if (!S.apiKey) { toast('Não há chave guardada.'); return; }
      if (!(await U.confirmar('Remover a Api-Key?', 'A bipagem deixa de buscar no Meu Danfe neste aparelho. Você pode colar a chave de novo quando quiser.', 'Remover', true))) return;
      try { await DB.apagar('meta', 'meudanfe'); S.apiKey = ''; renderConfig(); toast('Api-Key removida.'); } catch (e) { toast('⚠ ' + ((e && e.message) || e)); }
    };
  }

  /* ================= eventos ================= */
  function ligar() {
    for (const b of $$('.nav button')) b.addEventListener('click', () => irPara(b.dataset.tela));
    RT.agr.ligar();
    $('#marca').addEventListener('click', muralAbrir);
    $('#marca').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); muralAbrir(); } });
    document.addEventListener('click', e => {
      const ir = e.target.closest('[data-ir]'); if (ir) { muralFechar(); irPara(ir.dataset.ir); return; }
      const mc = e.target.closest('[data-mural-cid]'); if (mc) { muralFechar(); irPara('rotas'); setTimeout(() => abrirCidade(mc.dataset.muralCid, { centrar: true }), 120); return; }
      if (e.target.id === 'mural-x') muralFechar();
      if (e.target.closest('[data-mural-bk]') && S.op) baixarCopia(S.op);
    });
    $('#bt-mapa-fora').onclick = abrirMapaExterno;
    $('#bt-novo-carro').onclick = () => novoVeiculo('carro');
    $('#bt-novo-van').onclick = () => novoVeiculo('van');
    $('#bt-novo-caminhao').onclick = () => novoVeiculo('caminhao');
    $('#bt-enquadrar').onclick = e => (ajustarPadMapa(), S.mapa.enquadrar(null, e.shiftKey));
    $('#bt-ver-pend').onclick = () => janVer('pend', $('#jan-pend').hidden);
    $('#bt-ver-carros').onclick = () => janVer('carros', $('#jan-carros').hidden);
    $('#bt-xml').onclick = () => RT.bip.xmlExtra();
    $('#bt-ver-rom').onclick = () => janVer('rom', $('#jan-rom').hidden);
    $('#bt-ver-ag').onclick = () => janVer('ag', $('#jan-ag').hidden);
    $('#bt-ver-end').onclick = () => janVer('end', $('#jan-end').hidden);
    $('#bt-ver-km').onclick = () => janVer('km', $('#jan-km').hidden);
    $('#bt-ver-bloco').onclick = () => janVer('bloco', $('#jan-bloco').hidden);
    $('#bt-ver-mus').onclick = () => janVer('mus', $('#jan-musica').hidden);
    $('#bt-focar-t').onclick = () => abrirFocar(); $('#bt-manual-t').onclick = () => janVer('man', $('#jan-manual').hidden);
    { const marca = () => document.documentElement.classList.toggle('modo-toque', U.toque()); marca(); window.addEventListener('resize', marca); window.addEventListener('orientationchange', marca); }
    U.arrastavel($('#jan-musica'), '.jan-cab', $('#mapa-area'), (p, ext) => U.pref.gravar('pos:' + (ext ? 'ext:' : '') + 'mus', p)); RT.mus.ligar();
    $('#jan-manual').addEventListener('click', e => { if (e.target.closest('[data-man-fechar]')) janVer('man', false); });
    U.arrastavel($('#jan-manual'), '.jan-cab', $('#mapa-area'), (p, ext) => U.pref.gravar('pos:' + (ext ? 'ext:' : '') + 'man', p));
    U.arrastavel($('#jan-km'), '.jan-cab', $('#mapa-area'), (p, ext) => U.pref.gravar('pos:' + (ext ? 'ext:' : '') + 'km', p)); RT.kmj.ligar(); U.arrastavel($('#jan-bloco'), '.jan-cab', $('#mapa-area'), (p, ext) => U.pref.gravar('pos:' + (ext ? 'ext:' : '') + 'bloco', p)); RT.bloco.ligar();
    U.arrastavel($('#jan-rom'), '.jan-cab', $('#mapa-area'), (p, ext) => U.pref.gravar('pos:' + (ext ? 'ext:' : '') + 'rom', p)); RT.romj.ligar(); U.arrastavel($('#jan-ag'), '.jan-cab', $('#mapa-area'), (p, ext) => U.pref.gravar('pos:' + (ext ? 'ext:' : '') + 'ag', p)); RT.agj.ligar(); U.arrastavel($('#jan-end'), '.jan-cab', $('#mapa-area'), (p, ext) => U.pref.gravar('pos:' + (ext ? 'ext:' : '') + 'end', p)); RT.endj.ligar();
    $('#pend-x').onclick = () => janVer('pend', false);
    ligarJanCarros(); ligarGeo(); ligarConfig(); RT.sit.ligar(); RT.rom.ligar();
    window.addEventListener('resize', () => { for (const id of ['pend', 'carros', 'busca', 'rom', 'ag', 'end', 'km', 'bloco', 'mus', 'man']) { const j = $(JANS[id]); if (j && !j.hidden && j.style.left) U.posicionar(j, $('#mapa-area'), parseFloat(j.style.left), parseFloat(j.style.top)); } });
    $('#aviso-fora').onclick = () => { ajustarPadMapa(); S.mapa.enquadrar(null, true); };
    const REAL = ['forte', 'suave', 'nenhum'], rotuloReal = v => 'Realce: ' + v;
    { const b = $('#bt-base'), ver = () => U.pref.ler('baseVis', true) !== false, pinta = () => { b.textContent = ver() ? 'Base: Sim' : 'Base: Não'; b.setAttribute('aria-pressed', String(ver())); };
      pinta(); b.onclick = () => { const v = !ver(); U.pref.gravar('baseVis', v); pinta(); S.mapa.setBaseLinha(v); enviar({ t: 'tema' }); toast(v ? 'Base: Sim. O tracejado sai de Araraquara até a 1ª cidade de cada carro.' : 'Base: Não. O tracejado da base até a 1ª cidade ficou invisível (o KM continua saindo de Araraquara).'); }; }
    { const b = $('#bt-retorno'), ver = () => U.pref.ler('retornoVis', false) === true, pinta = () => { b.textContent = ver() ? 'Retorno: Sim' : 'Retorno: Não'; b.setAttribute('aria-pressed', String(ver())); };
      pinta(); b.onclick = () => { const v = !ver(); U.pref.gravar('retornoVis', v); pinta(); S.mapa.setRetornoLinha(v); enviar({ t: 'tema' }); toast(v ? 'Retorno: Sim. A linha da volta (última cidade → Araraquara) aparece no mapa.' : 'Retorno: Não. A linha da volta ficou invisível (o KM e o tempo continuam contando a volta).'); }; }
    $('#bt-realce').onclick = () => { const v = REAL[(REAL.indexOf(S.mapa.realce) + 1) % 3]; U.pref.gravar('realce', v); S.mapa.setRealce(v); $('#bt-realce').textContent = rotuloReal(v); };
    $('#bt-parede-cor').onclick = paletaParede;
    { const b = $('#bt-feriados'); b.setAttribute('aria-pressed', String(!!U.pref.ler('ferForaOn', false))); b.onclick = () => { const v = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(v)); U.pref.gravar('ferForaOn', v); atualizarMapa(); enviar({ t: 'tema' }); toast(v ? 'Feriados fora de rota: aparecem em vermelho as cidades em feriado que não têm nota no dia.' : 'Feriados fora de rota ocultos. (Cidade da rota do dia em feriado fica sempre vermelha.)'); }; }
    $('#z-mais').onclick = () => S.mapa.zoom(1.5); $('#z-menos').onclick = () => S.mapa.zoom(1 / 1.5);

    $('#faixa-carro').addEventListener('click', e => { const b = e.target.closest('[data-cid]'); if (b) abrirCidade(b.dataset.cid, { centrar: true }); });

    /* busca de cidade */
    const bi = $('#busca-cidade'), sug = $('#sug-cidade');
    /* acha qualquer cidade do Brasil: as com nota hoje primeiro; as SEM nota hoje vêm em cinza (`sem-rota`) e, ao escolher, o mapa só vai até elas */
    let munNorm = null, esc0 = 0;
    const achar = () => {
      const q = N.norm(bi.value); if (!q) { sug.hidden = true; sug.innerHTML = ''; sug._r = []; return []; }
      const com = S.idx ? S.idx.lista.filter(c => N.norm(c.nome).includes(q)) : [], codigos = new Set(com.map(c => String(c.code)));
      const r = com.slice(0, 8).map(c => ({ op: true, key: c.key, nome: c.nome, uf: c.uf }));
      if (r.length < 8 && S.mun) {
        if (!munNorm) munNorm = Object.keys(S.mun).map(code => ({ code, n: N.norm(S.mun[code][0]) }));
        const ini = [], meio = [];
        for (const m of munNorm) { if (codigos.has(m.code)) continue; const k = m.n.indexOf(q); if (k === 0) ini.push(m); else if (k > 0) meio.push(m); }
        const ord = (x, y) => S.mun[x.code][0].localeCompare(S.mun[y.code][0], 'pt-BR');
        for (const m of ini.sort(ord).concat(meio.sort(ord))) { if (r.length >= 8) break; const x = S.mun[m.code]; r.push({ op: false, code: m.code, nome: x[0], uf: x[1], lat: x[2], lon: x[3] }); }
      }
      sug.innerHTML = r.map((c, i) => c.op ? '<li data-i="' + i + '"><span>' + esc(c.nome) + '</span><span class="tag">' + esc(c.uf) + '</span></li>' : '<li class="sem-rota" data-i="' + i + '" title="Sem notas hoje"><span>' + esc(c.nome) + '</span><span class="tag">' + esc(c.uf) + ' · sem rota hoje</span></li>').join('');
      sug.hidden = !r.length; sug._r = r; return r;
    };
    const irCidade = c => {
      if (!c) return;
      if (c.op) abrirCidade(c.key, { centrar: true });
      else { S.mapa.setBusca(c); S.mapa.centrarEmPonto(c.lat, c.lon, 140); enviar({ t: 'busca', b: { nome: c.nome, lat: c.lat, lon: c.lon }, centrar: true }); toast(c.nome + '/' + c.uf + ': sem notas hoje (cidade fora da rota do dia).'); }
      bi.value = ''; sug.hidden = true; esc0 = 0; { const tr = $('#t-rotas'); if (tr) tr.classList.remove('busca-aberta'); }
    };
    bi.addEventListener('input', achar);
    const marca = () => [...sug.children].forEach((li, i) => { li.classList.toggle('esc', i === esc0); if (i === esc0) li.scrollIntoView({ block: 'nearest' }); });
    bi.addEventListener('input', () => { esc0 = 0; marca(); });
    bi.addEventListener('keydown', e => { if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !sug.hidden && sug.children.length) { e.preventDefault(); esc0 = Math.max(0, Math.min(sug.children.length - 1, esc0 + (e.key === 'ArrowDown' ? 1 : -1))); marca(); return; }
      if (e.key === 'Enter') { const r = achar(); irCidade(r[Math.min(esc0, r.length - 1)]); } if (e.key === 'Escape') { bi.value = ''; sug.hidden = true; S.mapa.setBusca(null); enviar({ t: 'busca', b: null }); } });
    sug.addEventListener('mousedown', e => { const li = e.target.closest('li'); if (li && sug._r) irCidade(sug._r[+li.dataset.i]); });
    bi.addEventListener('blur', () => setTimeout(() => { sug.hidden = true; const tr = $('#t-rotas'); if (tr) tr.classList.remove('busca-aberta'); }, 150));

    /* painel de pendentes */
    $('#pend-lista').addEventListener('click', e => {
      const bf = e.target.closest('.bt-fora'); if (bf) { alternarFora(bf.dataset.fora); return; }
      if (e.target.closest('#pend-nv-cab')) { S.pend.nvAberto = !S.pend.nvAberto; renderPend(); return; }
      if (e.target.closest('#pend-fora-cab')) { S.pend.foraAberto = !S.pend.foraAberto; U.pref.gravar('foraAberto', S.pend.foraAberto); renderPend(); return; }
      const pe = e.target.closest('.pend-exp'); if (pe) { e.stopPropagation(); const k = pe.dataset.exp; S.pend.expand.has(k) ? S.pend.expand.delete(k) : S.pend.expand.add(k); renderPend(); return; }
      if (e.target.closest('.pend-notas')) return;
      const sel = e.target.closest('.pend-sel'); if (sel) { e.stopPropagation(); cidadeInteiraNoCarro(sel.dataset.sel, sel.checked); return; }
      const li = e.target.closest('li[data-cid]'); if (li) abrirCidade(li.dataset.cid, { centrar: true });
    });
    $('#pend-carro').addEventListener('change', e => { if (e.target.value) { selecionarCarro(+e.target.value); renderPend(); } });
    $('#pend-busca').addEventListener('input', e => { S.pend.q = e.target.value; renderPend(); });
    $('#pend-uf').addEventListener('change', e => { S.pend.uf = e.target.value; renderPend(); const l = $('#pend-lista'); if (l) l.scrollTop = 0; });
    $('#pend-ordem').addEventListener('change', e => { S.pend.ordem = e.target.value; U.pref.gravar('pendOrdem', S.pend.ordem); renderPend(); });
    $('#pend-ordem').value = S.pend.ordem;
    $('#pend-min').addEventListener('click', () => { const j = $('#jan-pend'); const r = j.classList.toggle('recolhida'); $('#pend-min').textContent = r ? '+' : '–'; U.pref.gravar('pendMin', r); });
    $('#pend-qt').addEventListener('dblclick', () => { S.pend.mostrarTodas = !S.pend.mostrarTodas; renderPend(); toast(S.pend.mostrarTodas ? 'Mostrando também as cidades completas.' : 'Mostrando só as que ainda faltam.'); });
    U.arrastavel($('#jan-pend'), '.jan-cab', $('#mapa-area'), (p, ext) => U.pref.gravar('pos:' + (ext ? 'ext:' : '') + 'pend', p));
    if (U.pref.ler('pendMin', window.innerWidth < 860)) { $('#jan-pend').classList.add('recolhida'); $('#pend-min').textContent = '+'; }

    for (const id of Object.keys(JANS)) U.redimensionavel($(JANS[id]), id, $('#mapa-area'), () => { ajustarPadMapa(); S.mapa.redimensionar(); });

    /* notas */
    $('#n-busca').addEventListener('input', e => { S.nf.q = e.target.value; renderNotas(); });
    $('#n-carro').addEventListener('change', renderNotas); $('#n-origem').addEventListener('change', renderNotas);
    $('#n-tabela').addEventListener('click', e => { const th = e.target.closest('th[data-ord]'); if (!th) return; const o = th.dataset.ord; if (S.nf.ord === o) S.nf.dir *= -1; else { S.nf.ord = o; S.nf.dir = 1; } renderNotas(); });

    /* folha */
    $('#bt-imprimir').onclick = imprimirFolha; $('#bt-etiquetas').onclick = imprimirEtiquetas; $('#bt-relnf').onclick = imprimirRelNfs; $('#bt-whats').onclick = baixarWhats; $('#bt-coletas').onclick = () => RT.col.abrir(); $('#bt-nuvem').onclick = () => RT.nuv.abrir(); $('#cfg-nuvem').onclick = () => RT.nuv.abrir(); $('#bt-avisos').onclick = () => irPara('avisos'); ligarFolha();

    /* importar */
    const arq = $('#arq'), drop = $('#drop');
    const separar = files => { const todos = [...files], pdfs = todos.filter(f => /\.pdf$/i.test(f.name)), xmls = todos.filter(f => /\.xml$/i.test(f.name)); if (!pdfs.length && !xmls.length) { toast('Solte arquivos .xml (e os romaneios em .pdf).'); return; } if (xmls.length) lerArquivos(xmls); if (pdfs.length) { if (xmls.length && !S.op) { S.pdfsPend = pdfs; toast('Os romaneios serão lidos assim que você confirmar a importação dos XMLs.'); } else { RT.rom.adicionarPdfs(pdfs); irPara('xmls'); } } };
    arq.addEventListener('change', () => { if (arq.files.length) separar(arq.files); arq.value = ''; });
    ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('sobre'); }));
    ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('sobre'); }));
    drop.addEventListener('drop', e => separar(e.dataTransfer.files));
    $('#lote').addEventListener('click', e => {
      if (e.target.id === 'lote-ok') confirmarImportacao();
      if (e.target.id === 'lote-cancelar') { S.lote = null; renderLote(); }
    });
    $('#lote').addEventListener('change', e => { if (e.target.name === 'dest') { S.destino = e.target.value; renderLote(); } });
    $('#lista-ops').addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return;
      const get = async id => (await DB.todos('ops')).find(o => o.id === id);
      if (b.dataset.opAbrir) { const o = await get(b.dataset.opAbrir); if (o) { await abrirOperacao(o); renderOps(); toast('Abri ' + o.nome + '.'); } }
      else if (b.dataset.opBaixar) { const o = await get(b.dataset.opBaixar); if (o) baixarCopia(o); }
      else if (b.dataset.opRen) { const o = await get(b.dataset.opRen); const v = o && await U.perguntar('Renomear operação', '', o.nome, 'Salvar'); if (v) { o.nome = v.slice(0, 60); o.rev++; await DB.put('ops', o); if (S.op && S.op.id === o.id) { S.op.nome = o.nome; S.op.rev = o.rev; atualizarTudo(); } renderOps(); } }
      else if (b.dataset.opDel) {
        const o = await get(b.dataset.opDel); if (!o) return;
        if (!(await U.confirmar('Excluir "' + o.nome + '"?', 'A operação sai da lista. Antes disso o app guarda uma cópia de segurança, que você pode restaurar abaixo.', 'Excluir operação', true))) return;
        if (!(await backup(o, 'antes de excluir a operação'))) return;
        await DB.apagar('ops', o.id);
        if (S.op && S.op.id === o.id) { S.op = null; S.idx = null; S.res = null; S.carroAtivo = null; fecharCidade(true); statusSalvo('sem'); try { await DB.apagar('meta', 'ativa'); } catch (x) { /* ok */ } atualizarTudo(); }
        renderOps(); renderBk();
      }
    });
    $('#lista-bk').addEventListener('click', async e => {
      const b = e.target.closest('[data-bk-rest]'); if (!b) return;
      const r = await DB.get('bk', +b.dataset.bkRest); if (r) try { await restaurarObjeto(r.op, ' (restaurada)'); } catch (x) { toast('⚠ ' + x.message); }
    });
    $('#arq-bk').addEventListener('change', async e => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      try { const j = JSON.parse(await f.text()); await restaurarObjeto(j.op || j, ' (restaurada)'); } catch (x) { toast('⚠ Não consegui restaurar: ' + x.message); }
    });

    /* teclado */
    /* atalhos de TODOS os botões da tela (Alt + letra; menu lateral = Alt + Shift + 1…0) e dica ao passar o mouse */
    const ATALHOS = [['KeyC', 'bt-novo-carro', 'Alt+C', 'Criar um carro'], ['KeyV', 'bt-novo-van', 'Alt+V', 'Criar uma van'], ['KeyH', 'bt-novo-caminhao', 'Alt+H', 'Criar um caminhão'],
      ['KeyX', 'bt-xml', 'Alt+X', 'Bipar a chave de uma nota fora dos XMLs'], ['KeyT', 'bt-turno', 'Alt+T', 'Final de Turno: resume o dia e guarda os números'],
      ['KeyK', 'bt-ver-km', 'Alt+K', 'Janela do KM de cada rota'], ['KeyP', 'bt-ver-pend', 'Alt+P', 'Mostrar / esconder as cidades pendentes'], ['KeyR', 'bt-ver-rom', 'Alt+R', 'Mostrar / esconder os Romaneios de hoje'], ['KeyA', 'bt-ver-ag', 'Alt+A', 'Notas de agendamento de hoje (também Ctrl+")'], ['KeyS', 'bt-sync', 'Alt+S', 'Sincronizar com o tablet (QR Code)'], ['KeyJ', 'bt-instalar', 'Alt+J', 'Instalar o aplicativo neste aparelho'], ['KeyG', 'bt-ver-end', 'Alt+G', 'Lista de endereços dos clientes (corrigir os que o mapa não achou)'],
      ['KeyW', 'bt-nuvem', 'Alt+W', 'Nuvem online: conectar, copiar o link de acesso e ver o estado'], ['KeyD', 'bt-coletas', 'Alt+D', 'Coletas: cadastrar as cidades com coleta do dia'], ['KeyU', 'bt-avisos', 'Alt+U', 'Reentregas: pedidos duplicados e notas que voltaram (D+1, D+2…)'], ['KeyO', 'bt-ver-carros', 'Alt+O', 'Mostrar / esconder a lista de veículos e rotas'], ['KeyQ', 'bt-enquadrar', 'Alt+Q', 'Enquadrar o mapa nas cidades (Alt+Shift+Q inclui as muito isoladas)'],
      ['KeyM', 'bt-mapa-fora', 'Alt+M', 'Abrir o mapa em outra tela'], ['KeyF', 'bt-barra-seta', 'Alt+F', 'Esconder / mostrar a barra de botões de cima'], ['KeyZ', 'bt-parede-cor', 'Alt+Z', 'Cor de fundo da tela das janelas (mapa em outra tela)'], ['KeyB', 'bt-base', 'Alt+B', 'Base: Sim / Não'], ['KeyN', 'bt-retorno', 'Alt+N', 'Retorno: Sim / Não'],
      ['KeyL', 'bt-realce', 'Alt+L', 'Realce do mapa: forte / suave / nenhum'], ['KeyI', 'bt-feriados', 'Alt+I', 'Mostrar / esconder feriados sem nota'],
      ['KeyE', 'bt-leg-seta', 'Alt+E', 'Tablet: esconder / mostrar a legenda do mapa'], ['KeyY', 'bt-chips-seta', 'Alt+Y', 'Tablet: esconder / mostrar a caixa Base, Retorno, Realce e Feriados'],
      ['Equal', 'z-mais', 'Alt+=', 'Aproximar o mapa'], ['Minus', 'z-menos', 'Alt+-', 'Afastar o mapa']];
    const NAVTELAS = ['rotas', 'notas', 'xmls', 'folha', 'geo', 'relatorios', 'agenda', 'diverg', 'config', 'cadastros'];
    const dica = (el, rot, txt) => { if (!el) return; const t = (txt || el.getAttribute('title') || '').replace(/\s*[(·—-]*\s*[Aa]talho:?[^)]*\)?$/, '').replace(/\s*\((Ctrl|Alt)[^)]*\)\s*$/, ''); el.title = (t ? t + ' — ' : '') + 'atalho: ' + rot; el.setAttribute('aria-keyshortcuts', rot.replace(/\+/g, '+')); };
    for (const [, id, rot, txt] of ATALHOS) dica(document.getElementById(id), rot, txt);
    dica(document.querySelector('.nav button[data-tela="avisos"]'), 'Alt+Shift+A', 'Reentregas: pedidos duplicados e notas que voltaram (D+1, D+2…)');
    dica(document.querySelector('.nav button[data-tela="volumetria"]'), 'Alt+Shift+V', 'Volumetria: endereços com 17 volumes ou mais');
    dica(document.getElementById('bt-relnf'), 'Alt+Shift+R', 'Relação NFs: as notas de cada carro, por cidade na ordem da rota'); dica(document.getElementById('bt-whats'), 'Alt+Shift+W', 'WhatsApp: baixar a folha de rotas em imagem (JPEG)'); dica(document.getElementById('bt-etiquetas'), 'Alt+Shift+E', 'Etiquetas: 4 por folha A4 em pé, uma por veículo, para grampear nas notas'); dica(document.getElementById('bt-imprimir'), 'Alt+Shift+F', 'Imprimir / salvar PDF da folha de rotas');
    dica(document.querySelector('.nav button[data-tela="paradas"]'), 'Alt+Shift+P', 'Paradas: resumo das cidades da rota');
    dica(document.querySelector('.nav button[data-tela="base"]'), 'Alt+Shift+B', 'Base: notas que ficaram na Base, por cidade e cliente');
    NAVTELAS.forEach((t, i) => dica(document.querySelector('.nav button[data-tela="' + t + '"]'), 'Alt+Shift+' + ((i + 1) % 10), (document.querySelector('.nav button[data-tela="' + t + '"]') || {}).textContent ? document.querySelector('.nav button[data-tela="' + t + '"]').textContent.trim() : ''));
    dica(document.getElementById('aviso-fora'), 'Alt+Q', 'Enquadrar todas as cidades'); dica(document.querySelector('.nav button[data-tela="manual"]'), 'Ctrl+M', 'Abrir o Manual');
    dica(document.getElementById('bt-busca'), 'Ctrl+L'); dica(document.getElementById('bt-ver-bloco'), 'Ctrl+N', 'Bloco de notas flutuante'); dica(document.getElementById('bt-salvar'), 'Ctrl+S', 'Salvar agora e guardar uma cópia de segurança'); dica(document.getElementById('bt-rail'), 'Ctrl+Espaço', 'Esconder / mostrar o menu lateral');
    dica(document.getElementById('bt-pptx'), 'Alt+Shift+X', 'Baixar em PowerPoint o relatório que está na tela'); dica(document.getElementById('bt-focar-t'), 'Ctrl+F', 'Escolher um veículo e enquadrar a rota dele'); dica(document.getElementById('bt-manual-t'), 'Ctrl+M', 'Abrir o Manual'); dica(document.getElementById('bt-ver-mus'), 'Ctrl+P', 'Música: mostrar / esconder (✕ fecha de vez)');
    { const bc = document.getElementById('busca-cidade'); if (bc) bc.title = 'Buscar cidade — atalho: Ctrl+C'; }
    { const b = $('#bt-nuvem'); if (b) b.hidden = true; }   // o botão da barra não existe mais: a Nuvem online tem o indicador ☁ (canto da tela) e o atalho Alt+W
    const clicarAtalho = e => {
      if (!e.altKey || e.ctrlKey || e.metaKey || S.modoMapa || document.querySelector('.fundo')) return false;
      let el = null;
      if (e.shiftKey) { const i = /^Digit(\d)$/.test(e.code) ? (+e.code.slice(5) + 9) % 10 : -1; if (i >= 0 && NAVTELAS[i]) el = document.querySelector('.nav button[data-tela="' + NAVTELAS[i] + '"]'); else if (e.code === 'KeyA') el = document.querySelector('.nav button[data-tela="avisos"]'); else if (e.code === 'KeyV') el = document.querySelector('.nav button[data-tela="volumetria"]'); else if (e.code === 'KeyP') el = document.querySelector('.nav button[data-tela="paradas"]'); else if (e.code === 'KeyB') el = document.querySelector('.nav button[data-tela="base"]'); else if (e.code === 'KeyE' || e.code === 'KeyF' || e.code === 'KeyW' || e.code === 'KeyR') { if (tela !== 'folha') irPara('folha'); el = document.getElementById({ KeyE: 'bt-etiquetas', KeyF: 'bt-imprimir', KeyW: 'bt-whats', KeyR: 'bt-relnf' }[e.code]); } else if (e.code === 'KeyX') { if (tela !== 'relatorios') irPara('relatorios'); el = document.getElementById('bt-pptx'); } else if (e.code === 'KeyQ') { e.preventDefault(); document.getElementById('bt-enquadrar').dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true })); return true; } }
      else if (e.code === 'KeyW' && RT.nuv) { e.preventDefault(); RT.nuv.abrir(); return true; }   // Nuvem: abre em qualquer tela (não tem botão na barra)
      else { const x = ATALHOS.find(a => a[0] === e.code); if (x) { if (tela !== 'rotas') irPara('rotas'); el = document.getElementById(x[1]); } }
      if (!el || el.disabled || el.hidden || (el.classList.contains('so-tablet') && !el.offsetParent)) return false;
      e.preventDefault(); el.click(); return true;
    };
    S.onTecla = e => {
      if (clicarAtalho(e)) return;
      const emCampo = (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'checkbox') || e.target.isContentEditable;
      const so = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey, tecla = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === '"' || (e.code === 'Quote' && e.shiftKey)) && !S.modoMapa && !document.querySelector('.fundo')) { e.preventDefault(); if (tela !== 'rotas') irPara('rotas'); janVer('ag', $('#jan-ag').hidden); return; }   // Ctrl + " : Agendados
      if (so && e.code === 'Space') { e.preventDefault(); const br = $('#bt-rail'); if (br && !S.modoMapa) br.click(); }   // Ctrl+Espaço: esconde / mostra o menu lateral
      else if (so && tecla === 'f') { e.preventDefault(); if (!S.modoMapa && !document.querySelector('.fundo')) abrirFocar(); } // Ctrl+F: abre/fecha o pop-up de focar (vale com qualquer janela aberta)
      else if (so && tecla === 's') { e.preventDefault(); if (!S.modoMapa) salvarAgora(); }
      else if (so && tecla === 'z' && !emCampo) { e.preventDefault(); desfazer(); }
      else if (so && tecla === 'm' && !S.modoMapa && !document.querySelector('.fundo')) { e.preventDefault(); if (tela !== 'rotas') irPara('rotas'); janVer('man', $('#jan-manual').hidden); }   // Ctrl+M: abre e fecha o Manual numa janela flutuante
      else if (so && tecla === 'n' && !S.modoMapa && !document.querySelector('.fundo')) { e.preventDefault(); if (tela !== 'rotas') irPara('rotas'); janVer('bloco', $('#jan-bloco').hidden); }   // Ctrl+N: abre e fecha o Bloco de notas (já com o cursor nele)
      else if (so && tecla === 'p' && !S.modoMapa) { e.preventDefault(); abrirMusica(); }   // Ctrl+P abre e fecha a música (e não deixa o navegador imprimir)
      else if (so && tecla === 'c' && !emCampo && !S.modoMapa && !document.querySelector('.fundo') && (!window.getSelection || window.getSelection().isCollapsed)) { e.preventDefault(); if (tela !== 'rotas') irPara('rotas'); abrirBuscaCidade(); } // Ctrl+C sem nada selecionado (não atrapalha copiar): vai direto para "Buscar cidade"
      else if (so && tecla === 'l' && !S.modoMapa && !document.querySelector('.fundo')) { e.preventDefault(); RT.sit.alternarBusca(); } // Ctrl+L: abre e fecha a busca de nota (pergunta se há edição não salva)
      else if (so && tecla === 'v' && !emCampo && !S.modoMapa && !document.querySelector('.fundo')) { if (tela === 'rotas' && ciclarOrdemFoco()) e.preventDefault(); else if (tela === 'notas') { e.preventDefault(); ciclarOrdemNotas(); } } // Ctrl+V: A–Z → maior volume → maior valor → A–Z, na janela em foco
      else if (e.key === 'Escape' && !document.querySelector('.fundo')) {
        if (!$('#mural').hidden) muralFechar(); else if (S.cidadeAberta) fecharCidade(S.cidJan.get(S.cidadeAberta));
      }
    };
    document.addEventListener('keydown', S.onTecla);

    /* tema */
    aplicarTemaPara(U.pref.ler('tema', 'escuro'));
    window.addEventListener('pagehide', () => { /* gravações já são feitas a cada ação */ });
  }

  /* ================= abertura do app ================= */
  async function boot() {
    $('#versao').textContent = 'versão ' + VERSAO; ligarLateral();
    S.mapa = new RT.Mapa($('#mapa-area'), {
      onClique: h => { if (S.modoMapa) { if (h) enviar({ t: 'clique', key: h.key }); return; } if (h && h.coletaSo) { RT.col.escolherRota(h.key); return; } if (h) abrirCidade(h.key, { centrar: false }); },
      onHover: (h, e) => tip(h, e), onMover: () => { $('#tip').hidden = true; },
      onFora: nomes => { const b = $('#aviso-fora'); b.hidden = !nomes.length; b.textContent = nomes.length ? '+' + nomes.length + ' fora do quadro: ' + nomes.slice(0, 2).join(', ') + (nomes.length > 2 ? '…' : '') : ''; }
    }, { fundo: fundoRotas() });
    RT.vias.aoChegar = (k, p) => { if (k && p) S.mapa.setPerna(k, p); statusVias(); RT.kmj.render(); if (!k || (RT.vias.fila.length % 5 === 0)) { renderCarros(); renderJanCarros(); if (tela === 'folha') renderFolha(); } };
    ligar(); ligarCanal();
    if (S.modoMapa) { document.body.classList.add('modo-mapa'); document.title = 'Health Log. · Mapa'; } else if (S.soGeo) { document.body.classList.add('so-geo'); document.title = 'Health Log. · Geolocalização'; } else muralAbrir(); // o mural aparece atrás da animação de abertura, como no Health Search
    const okDb = await DB.abrir();
    if (!okDb) { statusSalvo('erro', DB.erro || 'banco indisponível'); }
    else if (RT.nuv && !S.modoMapa) await RT.nuv.iniciar();   // nuvem: login e dados do servidor ANTES de abrir a operação
    try {
      const mun = await (await fetch('data/municipios.json')).json();
      N.setMunicipios(mun); S.mun = mun;
    } catch (e) { $('#faixa-erro').hidden = false; $('#faixa-erro').textContent = '⚠ Não consegui carregar a lista de municípios (IBGE). Reabra o app com internet uma vez.'; }
    const malha = S.mapa.carregarMalha('data/malha.json');
    if (okDb) {
      try {
        const meta = await DB.get('meta', 'ativa');
        let op = meta ? await DB.get('ops', meta.id) : null;
        if (!op) { const todas = (await DB.todos('ops')).sort((a, b) => String(b.criada).localeCompare(String(a.criada))); op = todas[0] || null; }
        if (op) { S.op = op; S.carroAtivo = op.carros.length ? op.carros[0].id : null; reindexar(); S.ultimoSalvo = new Date(); statusSalvo('ok'); }
        else statusSalvo('sem');
      } catch (e) { statusSalvo('erro', (e && e.message) || String(e)); }
      try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* ok */ }
    }
    await carregarCfg(); aplicarRotaAnim(); await carregarReg(); await RT.fer.carregar(); await RT.obs.carregar(); await RT.col.carregar(); RT.end && await RT.end.carregar(); await RT.spo.carregar(); await RT.yt.carregar(); if (!S.modoMapa && !S.soGeo && await RT.spo.tratarRetorno()) U.pref.gravar('ver:mus', true); await carregarApiKey(); await RT.sit.carregar(); await RT.rom.carregarMot(); await RT.agr.carregar(); S.pend.foraAberto = U.pref.ler('foraAberto', false); { const o = U.pref.ler('pendOrdem', 'nome'); S.pend.ordem = ['nome', 'volume', 'valor', 'peso'].includes(o) ? o : 'nome'; $('#pend-ordem').value = S.pend.ordem; }
    if (!S.modoMapa) { janVer('pend', U.pref.ler('ver:pend', !U.toque())); janVer('carros', U.pref.ler('ver:carros', false)); janVer('busca', false); janVer('rom', U.pref.ler('ver:rom', false)); janVer('ag', U.pref.ler('ver:ag', false)); janVer('end', U.pref.ler('ver:end', false)); janVer('km', U.pref.ler('ver:km', false)); janVer('bloco', U.pref.ler('ver:bloco', false)); janVer('mus', U.pref.ler('ver:mus', false)); }
    if (reindexar(), S.op) atualizarTudo(); else atualizarTudo();
    if (S.op && !S.modoMapa && !S.soGeo) setTimeout(() => RT.obs.avisar(), 1500);
    if (S.op && !S.modoMapa && !S.soGeo && !S.remoto) setTimeout(() => RT.reent.avisar(), 2600);   // lembra das observações do dia
    irPara(S.soGeo ? 'geo' : 'rotas');
    if (!S.modoMapa) setTimeout(() => limparObsoletos().catch(() => { /* sem banco */ }), 6000);   // limpeza silenciosa de dados sem uso
    if (!S.modoMapa) RT.fer.atualizar(false).then(() => { if (S.mapa && S.op) atualizarTudo(); }).catch(() => { /* sem internet: fica com o que já tem guardado */ });   // o mapa de rotas também marca feriado
    await malha; S.mapa.marcar();
    aplicarBase();
    S.mapa.setBaseLinha(U.pref.ler('baseVis', true) !== false); S.mapa.setRetornoLinha(U.pref.ler('retornoVis', false) === true);
    { const re = U.pref.ler('realce', 'suave'); S.mapa.setRealce(re); $('#bt-realce').textContent = 'Realce: ' + re; }
    aplicarKmModo(false); aplicarVisualMapa(); aplicarMotor(); aplicarMusica(); S.mapa.setVias(true); atualizarVias();   // rotas sempre pelas rodovias, no caminho mais curto
    S.mapa.setEstradas(true);
    if (S.mun) { const rota = new Set(); for (const r of ((S.reg && S.reg.regioes) || [])) if (r.grupo !== 'fora') for (const c of r.cidades) rota.add(String(c)); S.mapa.setTodas(Object.entries(S.mun).map(([c, v]) => ({ code: c, nome: v[0], lat: v[2], lon: v[3], pri: rota.has(c) ? 1 : 0 })).sort((x, y) => y.pri - x.pri || x.nome.length - y.nome.length)); }
    if (S.op && tela === 'rotas') { ajustarPadMapa(); S.mapa.enquadrar(); S.precisaEnquadrar = false; }
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').then(r => { r.update().catch(() => { }); setInterval(() => r.update().catch(() => { }), 10 * 60 * 1000); }).catch(() => { });
    /* versão nova assumiu: recarrega sozinho (o trabalho já está gravado); se houver gravação pendente, avisa */
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) { let recarregou = false; navigator.serviceWorker.addEventListener('controllerchange', () => { if (recarregou) return; if (S.modoMapa) { setTimeout(() => { try { window.close(); } catch (e) { /* ok */ } setTimeout(() => { if (!window.closed) location.reload(); }, 400); }, 50); return; } enviar({ t: 'fecharMapa' }); const recarregar = () => { recarregou = true; window.__hsRecarregando = true; location.reload(); };
      /* ANTES de colocar a versão nova, SEMPRE salva (e deixa uma cópia de segurança): só recarrega depois que a gravação deu certo */
      const ir = async () => { try { if (S.op && !S.remoto && !S.modoMapa) { await salvar(); if (!S.sujo) await backup(S.op, 'antes de atualizar para a versão nova'); } } catch (e) { /* cai no aviso abaixo */ } if (!S.sujo) recarregar(); else toast('Há uma versão nova, mas não consegui salvar a operação. Salve (Ctrl+S) e atualize.', { rotulo: 'Atualizar mesmo assim', fn: recarregar }); }; ir(); }); }
    if (S.modoMapa) {
      $$('.jan').forEach(e => e.remove());   // a janela do mapa só tem o mapa; as janelas flutuantes vêm da principal quando você mandar
      window.addEventListener('pagehide', () => { try { if (window.opener && window.opener.RT && window.opener.RT.A.devolverJanelas) window.opener.RT.A.devolverJanelas(); } catch (e) { /* ok */ } });
      enviar({ t: 'pronto' });
    }
    if (RT.sync) await RT.sync.iniciar().catch(e => console.warn('sync', e));
    if (RT.nuv) RT.nuv.pronto();
    RT.pronto = true;
  }
  /* sincronização com o tablet: adota a operação vinda do PC / refaz tudo depois de mudanças vindas de lá */
  async function adotarOp(op, vista) {
    const mesma = S.op && S.op.id === op.id;
    if (!mesma) await abrirOperacao(op); else { S.op = op; reindexar(); atualizarTudo(); }
    if (vista) { if (vista.carro != null && carroPorId(vista.carro)) S.carroAtivo = vista.carro; if (vista.v && S.mapa && !mesma) { try { S.mapa._ir(vista.v, false); S.precisaEnquadrar = false; } catch (e) { /* ok */ } } atualizarTudo(); }
    S.hist = []; await salvar(); await S.fila;
  }
  /* sufixo deste aparelho (1 a 999), usado só quando há nuvem ou tablet pareado */
  N.sufixoAparelho = () => {
    if (!((RT.nuv && RT.nuv.cfg) || (RT.sync && RT.sync.pares && RT.sync.pares.length))) return 0;
    let s = U.pref.ler('aparelho', 0); if (!s) { s = 1 + Math.floor(Math.random() * 999); U.pref.gravar('aparelho', s); } return s;
  };
  async function depoisDeSync() { if (!S.op) return; N.arrumarNumeros(S.op); if (!carroPorId(S.carroAtivo) && S.op.carros.length) S.carroAtivo = S.op.carros[0].id; reindexar(); atualizarTudo(); await salvar(); if (RT.sit && RT.sit.render) { /* telas abertas se redesenham em atualizarTudo */ } }
  RT.A = { perguntarRota, dividirRotas, recarregarCadastros, ajustarFolhaUmaPagina, adotarOp, depoisDeSync, definirFaixa, versao: VERSAO, trechosDoVeiculo, abrirMusica, atualizarVias, kmDe, abrirCidade, fecharCidade, selecionarCarro, abrirJanelaVeiculo, fecharJanelaVeiculo, cidadeInteiraNoCarro, devolverJanelas, janParaOutraTela, encerrarOperacao, abrirPorId, ordenarCurto, geoClasse, geoSelecionar, backup, kmDe, salvar, reindexar, atualizarTudo, nomeId, carroPorId, abrirCidade, irPara, mutar, desfazer, janVer };
  boot().catch(e => { console.error(e); const fe = $('#faixa-erro'); fe.hidden = false; fe.textContent = '⚠ Erro ao abrir o app: ' + ((e && e.message) || e); });
})();
