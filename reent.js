/* Health Log. · REENTREGA e PEDIDO DUPLICADO.
   O app guarda as operações de todos os dias. Quando uma nota que JÁ veio num dia anterior aparece de novo numa operação mais nova
   (mesma identidade fiscal: chave de 44 dígitos, ou NF + remetente + destinatário), ela é marcada:
     · volta em até N.REENT_DIAS dias  → REENTREGA (laranja): a entrega não saiu antes, priorize. Pop-up pergunta "é reentrega?" (pode desligar o aviso).
     · volta depois disso              → PEDIDO DUPLICADO (vermelho): provavelmente pedido repetido.
   Agendamento NÃO conta (nota agendada, hoje ou antes, nunca vira reentrega/duplicado). Cliente repetido não conta: só a NOTA.
   Guardado em op.reent[idNota] = { t: 'pend'|'sim'|'nao'|'dup', de: 'aaaa-mm-dd', dias, op: nome }. 'pend' e 'sim' aparecem como reentrega. */
(function (g) {
  'use strict';
  const RT = (g.RT = g.RT || {}), N = RT.N, U = RT.U, esc = U.esc;
  const R = RT.reent = {};
  const S = () => RT.S, A = () => RT.A;

  /* verifica as notas NOVAS de `op` contra as outras operações guardadas; devolve quantas ficaram marcadas */
  R.verificar = async function (op, novas) {
    let outras = []; try { outras = await RT.DB.todos('ops'); } catch (e) { return { re: 0, dup: 0 }; }
    const r = N.acharReentregas(op, novas, outras);
    op.reent = op.reent || {}; let re = 0, dup = 0;
    for (const id in r) { if (op.reent[id]) continue; op.reent[id] = r[id]; if (r[id].t === 'dup') dup++; else { re++; if (U.pref.ler('reentSemAviso', true) !== false) op.reent[id].t = 'sim'; } }   // reentrega = prioridade operacional: marca sozinho (sem perguntar)
    return { re, dup };
  };

  /* Operação criada DEPOIS (de um dia anterior) entra "no meio" da sequência: as operações guardadas com data POSTERIOR passam a
     ter esse histórico (D+N conta pela data da operação). Recalcula só o que mudou e grava essas operações. */
  R.religar = function (o, ops) {
    const r = N.acharReentregas(o, o.notas, ops); o.reent = o.reent || {}; let mudou = false;
    for (const id in r) {
      const ex = o.reent[id];
      if (!ex) { o.reent[id] = r[id]; o.reent[id].t = U.pref.ler('reentSemAviso', true) !== false ? 'sim' : 'pend'; mudou = true; }
      else if (ex.t !== 'dup' && ex.prim !== r[id].prim) { ex.prim = r[id].prim; ex.dias = r[id].dias; ex.de = r[id].de; mudou = true; }
    }
    return mudou;
  };
  R.atualizarPosteriores = async function (op) {
    let todas = []; try { todas = await RT.DB.todos('ops'); } catch (e) { return 0; }
    const lista = todas.filter(o => o.id !== op.id).concat([op]); let n = 0;
    for (const o of todas) {
      if (o.id === op.id || !o.data || o.data <= op.data || !Array.isArray(o.notas)) continue;
      if (R.religar(o, lista)) { o.rev = (o.rev || 0) + 1; try { await RT.DB.put('ops', o); n++; } catch (e) { /* tenta na próxima */ } }
    }
    return n;
  };

  const dataBr = iso => iso.slice(8, 10) + '/' + iso.slice(5, 7);
  /* pop-up: lista as notas que parecem reentrega (marcadas = é reentrega) e as duplicadas (só aviso) */
  R.avisar = async function (forcar) {
    const s = S(), op = s.op; if (!op || !op.reent || !s.idx) return;
    const pend = op.notas.filter(n => op.reent[n.id] && op.reent[n.id].t === 'pend');
    const dups = op.notas.filter(n => op.reent[n.id] && op.reent[n.id].t === 'dup');
    if (!pend.length && !dups.length) return;
    if (!forcar && U.pref.ler('reentSemAviso', true) !== false) {   // aviso desligado: o que parece reentrega fica como reentrega, sem perguntar
      for (const n of pend) op.reent[n.id].t = 'sim'; if (pend.length) { op.rev++; A().reindexar(); A().atualizarTudo(); A().salvar(); } return; }
    if (!pend.length && U.pref.ler('reentDupVisto:' + op.id, false)) return;
    const porCli = new Map();
    for (const n of pend) { const k = N.chaveCliente(n); (porCli.get(k) || porCli.set(k, []).get(k)).push(n); }
    const linha = n => { const x = op.reent[n.id]; return '<label class="re-lin"><input type="checkbox" data-re="' + esc(n.id) + '" checked> <span><b>NF ' + esc(n.nf) + '</b> · ' + esc(n.cidade) + '/' + esc(n.uf) + ' · ' + N.fmtMoeda(n.valor) + '<small>' + (x.emi ? 'nota emitida em ' : 'veio na operação de ') + dataBr(x.prim || x.de) + ' (' + x.dias + ' dia' + (x.dias > 1 ? 's' : '') + ' atrás)</small></span></label>'; };
    const blocoP = pend.length ? '<h3 class="re-t re-lj">🚚 Parecem REENTREGA (' + pend.length + ')</h3><p class="dica">Estas notas já vieram em um dia anterior e voltaram agora. Deixe marcado o que É reentrega (fica em laranja, para priorizar); desmarque o que não é.</p>' +
      [...porCli.values()].map(l => '<div class="re-cli"><b>' + esc(l[0].cliente) + '</b>' + l.map(linha).join('') + '</div>').join('') : '';
    const blocoD = dups.length ? '<h3 class="re-t re-vm">⛔ Pedido DUPLICADO (' + dups.length + ')</h3><p class="dica">Estas notas voltaram depois de mais de ' + N.REENT_DIAS + ' dias: não é reentrega, é pedido repetido. Ficam em vermelho na cidade.</p>' +
      dups.map(n => { const x = op.reent[n.id]; return '<div class="re-lin re-dup"><span><b>NF ' + esc(n.nf) + '</b> · ' + esc(n.cliente) + ' · ' + esc(n.cidade) + '/' + esc(n.uf) + ' · ' + N.fmtMoeda(n.valor) + '<small>veio na operação de ' + dataBr(x.de) + ' (' + x.dias + ' dias atrás)</small></span></div>'; }).join('') : '';
    const html = '<h2>Reentrega</h2><div class="re-corpo">' + blocoP + blocoD + '</div><label class="re-nao"><input type="checkbox" id="re-nao"> Não mostrar mais este aviso <small>(o que parecer reentrega já entra como reentrega)</small></label>' +
      '<div class="botoes"><button class="btn" data-n>Decidir depois</button><button class="btn pri" data-s>' + (pend.length ? 'Confirmar' : 'Ok') + '</button></div>';
    const v = await U.modal(html, (f, fechar) => {
      f.querySelector('[data-n]').onclick = () => fechar(null);
      f.querySelector('[data-s]').onclick = () => fechar({ sim: [...f.querySelectorAll('[data-re]')].filter(x => x.checked).map(x => x.dataset.re), nao: [...f.querySelectorAll('[data-re]')].filter(x => !x.checked).map(x => x.dataset.re), semAviso: !!f.querySelector('#re-nao').checked });
      f.querySelector('[data-s]').focus();
    });
    if (!v) return;
    for (const id of v.sim) if (op.reent[id]) op.reent[id].t = 'sim';
    for (const id of v.nao) if (op.reent[id]) op.reent[id].t = 'nao';
    if (v.semAviso) U.pref.gravar('reentSemAviso', true);
    if (!pend.length) U.pref.gravar('reentDupVisto:' + op.id, true);
    op.rev++; A().reindexar(); A().atualizarTudo(); A().salvar();
    U.toast('🚚 ' + v.sim.length + ' reentrega(s) marcada(s)' + (v.nao.length ? ' · ' + v.nao.length + ' não é reentrega' : '') + '.');
  };
  R.ehReentrega = (op, id) => !!(op && op.reent && op.reent[id] && (op.reent[id].t === 'pend' || op.reent[id].t === 'sim'));
  R.ehDuplicada = (op, id) => !!(op && op.reent && op.reent[id] && op.reent[id].t === 'dup');
})(typeof window !== 'undefined' ? window : globalThis);
