/* Health Log. · BLOCO DE NOTAS: janela flutuante (botão "Bloco", Ctrl+N) que é um bloco de notas de verdade.
   O texto fica guardado neste aparelho (pref `blocoTxt`) e a cor do papel é escolhida à parte (pref `blocoCor`), só da janela. */
(function (g) {
  'use strict';
  const RT = (g.RT = g.RT || {}), U = RT.U;
  const B = RT.bloco = {};
  const CORES = [['#FFF3A3', 'Amarelo'], ['#FFFFFF', 'Branco'], ['#D6ECFF', 'Azul'], ['#D5F5D0', 'Verde'], ['#FFD9E3', 'Rosa'], ['#E6DBFF', 'Lilás'], ['#FFE1BD', 'Laranja'], ['#E4E7E8', 'Cinza'], ['#1E2A2E', 'Escuro'], ['#000000', 'Preto']];
  const lum = h => { const m = /^#?([0-9a-f]{6})$/i.exec(String(h || '')); if (!m) return 1; const n = parseInt(m[1], 16); return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; };
  B.cor = () => { const c = U.pref.ler('blocoCor', '#FFF3A3'); return /^#[0-9a-fA-F]{6}$/.test(c) ? c : '#FFF3A3'; };
  B.aplicar = function () {
    const j = document.getElementById('jan-bloco'); if (!j) return;
    const c = B.cor(), escuro = lum(c) < 0.45;
    j.style.setProperty('--papel-bloco', c); j.style.setProperty('--tinta-bloco', escuro ? '#F2F2F2' : '#1A1A1A');
    j.classList.toggle('bloco-escuro', escuro);
    for (const b of j.querySelectorAll('[data-bl-cor]')) b.setAttribute('aria-pressed', String(b.dataset.blCor.toLowerCase() === c.toLowerCase()));
    const ci = j.querySelector('#bl-cor-livre'); if (ci) ci.value = c;
  };
  /* imprime só as anotações (A4 em pé, preto no branco, com o cabeçalho padrão) */
  B.imprimir = function (texto) {
    if (!String(texto).trim()) { U.toast('O bloco está vazio: não há o que imprimir.'); return; }
    let f = document.body.querySelector(':scope > #bl-print');
    if (!f) { f = document.createElement('div'); f.id = 'bl-print'; document.body.appendChild(f); }
    f.innerHTML = U.cabRel('ANOTAÇÕES', 'Emitida em ' + new Date().toLocaleString('pt-BR')) + '<div class="bl-folha-txt"></div>';
    f.querySelector('.bl-folha-txt').textContent = texto;
    U.imprimir('bloco', true);
  };
  B.ligar = function () {
    const j = document.getElementById('jan-bloco'); if (!j) return;
    const ta = j.querySelector('#bl-texto'), barra = j.querySelector('#bl-cores');
    barra.innerHTML = CORES.map(([c, n]) => '<button type="button" class="bl-cor" data-bl-cor="' + c + '" style="--c:' + c + '" title="' + n + '" aria-label="Papel ' + n + '" aria-pressed="false"></button>').join('') +
      '<label class="bl-livre" title="Outra cor"><input type="color" id="bl-cor-livre" aria-label="Outra cor do papel"></label>';
    ta.value = String(U.pref.ler('blocoTxt', '') || '');
    let t = null; const grava = () => { try { U.pref.gravar('blocoTxt', ta.value.slice(0, 200000)); } catch (e) { /* sem espaço: o texto continua na tela */ } };
    ta.addEventListener('input', () => { clearTimeout(t); t = setTimeout(grava, 300); });
    ta.addEventListener('blur', () => { clearTimeout(t); grava(); });
    j.addEventListener('pagehide', grava);
    barra.addEventListener('click', e => { const b = e.target.closest('[data-bl-cor]'); if (b) { U.pref.gravar('blocoCor', b.dataset.blCor); B.aplicar(); } });
    barra.addEventListener('input', e => { if (e.target.id === 'bl-cor-livre') { U.pref.gravar('blocoCor', e.target.value); B.aplicar(); } });
    j.addEventListener('click', e => {
      if (e.target.closest('[data-bl-fechar]')) return RT.A.janVer('bloco', false);
      const f = e.target.closest('[data-bl-fonte]'); if (f) { const v = Math.max(11, Math.min(34, (+U.pref.ler('blocoFonte', 15)) + (+f.dataset.blFonte))); U.pref.gravar('blocoFonte', v); ta.style.fontSize = v + 'px'; }
      if (e.target.closest('[data-bl-imprimir]')) { clearTimeout(t); grava(); B.imprimir(ta.value); }
      if (e.target.closest('[data-bl-limpar]')) { if (!ta.value) return; U.confirmar('Limpar o bloco de notas?', 'Todo o texto do bloco será apagado.').then(ok => { if (ok) { ta.value = ''; grava(); ta.focus(); } }); }
    });
    ta.style.fontSize = (+U.pref.ler('blocoFonte', 15) || 15) + 'px';
    B.aplicar();
  };
  B.foco = () => { const j = document.getElementById('jan-bloco'); const ta = j && j.querySelector('#bl-texto'); if (ta && !j.hidden) ta.focus(); };
})(typeof window !== 'undefined' ? window : globalThis);
