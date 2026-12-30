/* Health Log. · janela flutuante "KM das rotas": calcula sozinha o KM (ida e volta) de cada veículo, em tempo real, e soma o KM Total.
   KM/tempo seguem o cálculo escolhido em Configurações (padrão: como o Google Maps — rota mais rápida, média de dois serviços de rota). */
(function (g) {
  'use strict';
  const RT = (g.RT = g.RT || {}), N = RT.N, U = RT.U, esc = U.esc;
  const K = RT.kmj = {};
  const tempo = min => { const m = Math.round(min), h = Math.floor(m / 60); return h ? h + ' h ' + String(m % 60).padStart(2, '0') + ' min' : m + ' min'; };
  const km1 = v => Math.round(v).toLocaleString('pt-BR');
  K.linhas = function () {
    const s = RT.S; if (!s.op || !s.res) return [];
    const l = s.res.carros.filter(rc => rc.notas > 0), dono = rc => rc.carro.par || rc.carro.id, pos = new Map();
    l.forEach((rc, i) => { if (!pos.has(dono(rc))) pos.set(dono(rc), i); });
    l.sort((a, b) => pos.get(dono(a)) - pos.get(dono(b)) || (a.carro.rota || 0) - (b.carro.rota || 0));
    return l.map(rc => { const k = RT.A.kmDe(rc.carro); return { rc, k, pronto: !!k.n && !k.faltam }; });
  };
  K.total = function () { const L = K.linhas(); return { km: L.reduce((t, x) => t + (x.pronto ? x.k.km : 0), 0), min: L.reduce((t, x) => t + (x.pronto ? x.k.min : 0), 0), faltam: L.filter(x => x.k.n && !x.pronto).length, n: L.length }; };
  K.render = function () {
    const jan = U.$('#jan-km'); if (!jan || RT.S.modoMapa) return;
    const corpo = jan.querySelector('#km-corpo'), qt = jan.querySelector('#km-qt'); if (!corpo) return;
    const L = K.linhas(), t = K.total(), pend = RT.vias.pendentes();
    qt.textContent = String(L.length);
    if (!RT.S.op) { corpo.innerHTML = '<div class="vazio-lista">Sem operação aberta.</div>'; return; }
    if (!L.length) { corpo.innerHTML = '<div class="vazio-lista">Nenhum veículo com notas ainda.</div>'; return; }
    /* AGREGADOS: valor = KM da rota (inteiro, como aparece) × faixa em centavos por KM (cadastro ou o que foi informado aqui) */
    const AG = RT.agr; let vTot = 0, nVal = 0, nInf = 0;
    for (const x of L) { const c = x.rc.carro; x.fx = AG.faixaDe(c); x.val = null; if (!c.motorista) continue; if (!x.fx.c) { nInf++; continue; } if (x.pronto) { x.val = AG.valor(x.k.km, x.fx.c); vTot += x.val; nVal++; } }
    const foco = document.activeElement && document.activeElement.matches && document.activeElement.matches('input[data-km-fx]') && jan.contains(document.activeElement) ? { id: document.activeElement.dataset.kmFx, v: document.activeElement.value, p: document.activeElement.selectionStart } : null;
    /* ida / volta / total por veículo (KM inteiro: a volta = total − ida, para as três colunas fecharem) */
    let sIda = 0, sVol = 0;
    for (const x of L) { x.ida = x.vol = null; if (!x.pronto) continue; const T = RT.A.trechosDoVeiculo(x.rc.carro), tot = Math.round(x.k.km); x.ida = Math.min(tot, Math.round(T.filter(q => !q.volta).reduce((s, q) => s + (q.km || 0), 0))); x.vol = tot - x.ida; sIda += x.ida; sVol += x.vol; }
    const modo = RT.vias.modo === 'google' ? 'como o Google Maps (rota mais rápida)' : 'caminho mais curto';
    const det = L.filter(x => x.pronto).map(x => { const T = RT.A.trechosDoVeiculo(x.rc.carro), ida = T.filter(t => !t.volta), vol = T.filter(t => t.volta), soma = (l, f) => l.reduce((s, t) => s + (t[f] || 0), 0); return '<details class="km-det"><summary>' + esc(N.rotuloCarro(x.rc.carro)) + ' · trecho a trecho <small>(ida ' + km1(soma(ida, 'km')) + ' km · ' + tempo(soma(ida, 'min')) + ' / volta ' + km1(soma(vol, 'km')) + ' km · ' + tempo(soma(vol, 'min')) + ')</small></summary><ol>' + T.map(t => '<li' + (t.volta ? ' class="vta"' : '') + '>' + (t.volta ? '↩ <b>Volta direta</b>: ' : '') + esc(t.de) + ' → ' + esc(t.para) + ' <span>' + (t.km != null ? km1(t.km) + ' km · ' + tempo(t.min) : '…') + '</span></li>').join('') + '</ol></details>'; }).join('');
    corpo.innerHTML = '<div class="km-tot"><small>KM TOTAL</small><b>' + (t.faltam ? '…' : km1(t.km)) + '<span> km</span></b><small>' + (t.faltam ? 'calculando… ' + (L.length - t.faltam) + ' de ' + L.length + ' rotas' : 'ida e volta, ' + new Set(L.map(x => x.rc.carro.par || x.rc.carro.id)).size + ' veículo(s) · ' + tempo(t.min) + ' de carro') + '</small></div>' +
      (nVal || nInf ? '<div class="km-tot km-valor"><small>VALOR TOTAL DOS AGREGADOS</small><b>' + (t.faltam ? '…' : AG.brl(vTot)) + '</b><small>' + nVal + ' rota(s) com valor' + (nInf ? ' · ' + nInf + ' <b>informado</b> (digite a faixa abaixo)' : '') + ' · KM × faixa</small></div>' : '') +
      (pend ? '<div class="km-prog"><i></i><span>Calculando ' + pend + ' trecho(s)…</span></div>' : '') +
      '<table class="km-tab"><thead><tr><th>Veículo</th><th>Cidades</th><th class="d">Ida</th><th class="d">Volta</th><th class="d">Total</th><th class="d">Tempo</th><th class="d">R$/KM</th><th class="d">Valor</th></tr></thead><tbody>' +
      L.map(x => '<tr><td><span class="km-pt" style="--cor:' + x.rc.carro.cor + '"></span>' + esc(N.rotuloCarro(x.rc.carro)) + '</td><td>' + x.rc.cidades.length + '</td><td class="d">' + (x.pronto ? km1(x.ida) : (x.k.n ? '…' : '—')) + '</td><td class="d">' + (x.pronto ? km1(x.vol) : (x.k.n ? '…' : '—')) + '</td><td class="d"><b>' + (x.pronto ? km1(x.k.km) : (x.k.n ? '…' : '—')) + '</b></td><td class="d">' + (x.pronto ? tempo(x.k.min) : '') + '</td><td class="d">' + fxHtml(x) + '</td><td class="d km-val"><b>' + (x.val != null ? AG.brl(x.val) : '—') + '</b></td></tr>').join('') + '</tbody>' + (L.length > 1 && !t.faltam ? '<tfoot><tr><td>Total</td><td></td><td class="d">' + km1(sIda) + '</td><td class="d">' + km1(sVol) + '</td><td class="d"><b>' + km1(t.km) + '</b></td><td class="d">' + tempo(t.min) + '</td><td></td><td></td></tr></tfoot>' : '') + '</table>' +
      '<p class="dica" style="margin:8px 10px">Cálculo: ' + modo + ', sem trânsito, da base até a última parada e a volta à base. Muda em Configurações → Cálculo do KM.</p>' +
      (det ? '<div class="km-dets">' + det + '</div>' : '') +
      '<div style="padding:0 10px 10px"><button type="button" class="btn mini" data-km-refazer>Recalcular tudo</button></div>';
    if (foco) { const i = [...corpo.querySelectorAll('input[data-km-fx]')].find(z => z.dataset.kmFx === foco.id); if (i) { i.value = foco.v; i.focus(); try { i.setSelectionRange(foco.p, foco.p); } catch (e) { /* sem seleção */ } } }
  };
  /* célula R$/KM: sem motorista = —; com faixa = valor (✎ troca); motorista sem faixa = "Informado": campo para digitar */
  const fxHtml = x => {
    const c = x.rc.carro; if (!c.motorista) return '<span class="km-mudo">—</span>';
    if (x.fx.c && x.fx.de === 'cadastro') return RT.agr.brl(x.fx.c);
    return '<input class="km-fx" data-km-fx="' + c.id + '" inputmode="decimal" size="5" placeholder="Informado" aria-label="Faixa em reais por KM de ' + esc(c.motorista) + '" value="' + (x.fx.c ? (x.fx.c / 100).toFixed(2).replace('.', ',') : '') + '">' + (x.fx.c ? '' : '');
  };
  K.ligar = function () {
    const jan = document.getElementById('jan-km'); if (!jan) return;
    jan.addEventListener('change', e => { const i = e.target.closest && e.target.closest('input[data-km-fx]'); if (i) RT.A.definirFaixa(+i.dataset.kmFx, RT.agr.lerFaixa(i.value)); });
    jan.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches && e.target.matches('input[data-km-fx]')) { e.preventDefault(); e.target.blur(); } });
    jan.addEventListener('click', e => {
      if (e.target.closest('[data-km-fechar]')) return RT.A.janVer('km', false);
      if (e.target.closest('[data-km-refazer]')) { RT.S.mapa.pernas.clear(); RT.vias.mem.clear(); RT.A.atualizarVias(); K.render(); }
    });
  };
})(typeof window !== 'undefined' ? window : globalThis);
