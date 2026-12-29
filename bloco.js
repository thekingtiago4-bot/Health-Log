/* Health Log. · BLOCO DE NOTAS: janela flutuante (botão "Bloco", Ctrl+N) que é um bloco de notas de verdade.
   Dá para formatar como no Word (negrito, itálico, sublinhado, riscado, marca-texto e cor da letra).
   O conteúdo fica guardado neste aparelho (pref `blocoHtml`; `blocoTxt` = o mesmo texto sem formatação) e a cor do papel é escolhida à parte (pref `blocoCor`), só da janela. */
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
  /* formatação: marca-texto, cores da letra e a limpeza do que entra (só passam as marcas e os estilos daqui) */
  const MARCAS = [['#FFEB3B', 'Amarelo'], ['#A5F28B', 'Verde'], ['#FFB3D1', 'Rosa'], ['#9FE3FF', 'Azul'], ['#FFC27A', 'Laranja']];
  const LETRAS = [['#D32F2F', 'Vermelha'], ['#1565C0', 'Azul'], ['#2E7D32', 'Verde'], ['#E65100', 'Laranja'], ['#7B1FA2', 'Roxa']];
  const PADRAO = '#010203';   // cor de passagem: "letra normal" = tira a cor (assim ela acompanha a cor do papel)
  const TAGS = /^(B|STRONG|I|EM|U|S|STRIKE|DIV|P|BR|SPAN|FONT)$/;
  const ESTILOS = ['background-color', 'color', 'font-weight', 'font-style', 'text-decoration-line', 'text-decoration'];
  B.limpo = function (html) {
    const doc = new DOMParser().parseFromString('<body>' + String(html || '') + '</body>', 'text/html');
    const copiar = (de, para) => {
      for (const n of de.childNodes) {
        if (n.nodeType === 3) { para.appendChild(document.createTextNode(n.nodeValue)); continue; }
        if (n.nodeType !== 1 || /^(SCRIPT|STYLE|TEMPLATE)$/.test(n.tagName)) continue;
        if (!TAGS.test(n.tagName)) { copiar(n, para); continue; }
        const x = document.createElement(n.tagName === 'FONT' ? 'span' : n.tagName.toLowerCase());
        for (const p of ESTILOS) { const v = n.style.getPropertyValue(p); if (v && /^[a-z0-9#(), .-]+$/i.test(v) && !/url/i.test(v)) x.style.setProperty(p, v); }
        const c = n.tagName === 'FONT' && n.getAttribute('color'); if (c && /^#[0-9a-f]{6}$/i.test(c)) x.style.color = c;
        copiar(n, x); para.appendChild(x);
      }
    };
    const box = document.createElement('div'); copiar(doc.body, box); return box.innerHTML;
  };
  const textoDe = el => {   // texto puro, linha a linha (vale mesmo com a janela escondida)
    let s = '';
    const anda = no => { for (const n of no.childNodes) { if (n.nodeType === 3) s += n.nodeValue; else if (n.nodeName === 'BR') { if (n.nextSibling || !/^(DIV|P)$/.test(no.nodeName)) s += '\n'; } else { if (/^(DIV|P)$/.test(n.nodeName) && s && !s.endsWith('\n')) s += '\n'; anda(n); if (/^(DIV|P)$/.test(n.nodeName) && n.nextSibling) s += '\n'; } } };
    anda(el); return s.replace(/\u00a0/g, ' ');
  };
  /* imprime só as anotações (A4 em pé, preto no branco, com o cabeçalho padrão) */
  B.imprimir = function (texto, html) {
    if (!String(texto).trim()) { U.toast('O bloco está vazio: não há o que imprimir.'); return; }
    let f = document.body.querySelector(':scope > #bl-print');
    if (!f) { f = document.createElement('div'); f.id = 'bl-print'; document.body.appendChild(f); }
    f.innerHTML = U.cabRel('ANOTAÇÕES', 'Emitida em ' + new Date().toLocaleString('pt-BR')) + '<div class="bl-folha-txt"></div>';
    f.querySelector('.bl-folha-txt').innerHTML = B.limpo(html);
    U.imprimir('bloco', true);
  };
  B.ligar = function () {
    const j = document.getElementById('jan-bloco'); if (!j) return;
    const ta = j.querySelector('#bl-texto'), barra = j.querySelector('#bl-cores');
    barra.innerHTML = CORES.map(([c, n]) => '<button type="button" class="bl-cor" data-bl-cor="' + c + '" style="--c:' + c + '" title="' + n + '" aria-label="Papel ' + n + '" aria-pressed="false"></button>').join('') +
      '<label class="bl-livre" title="Outra cor"><input type="color" id="bl-cor-livre" aria-label="Outra cor do papel"></label>';
    const fmt = j.querySelector('#bl-fmt');
    const bt = (cmd, rot, dica, val) => '<button type="button" class="bl-f" data-bl-cmd="' + cmd + '"' + (val ? ' data-bl-val="' + val + '"' : '') + ' title="' + dica + '" aria-label="' + dica + '">' + rot + '</button>';
    const grupo = x => '<span class="bl-g">' + x + '</span>';
    fmt.innerHTML = grupo(bt('bold', '<b>N</b>', 'Negrito (Ctrl+B)') + bt('italic', '<i>I</i>', 'Itálico (Ctrl+I)') + bt('underline', '<u>S</u>', 'Sublinhado (Ctrl+U)') + bt('strikeThrough', '<s>R</s>', 'Riscado') + bt('removeFormat', 'Sem formato', 'Tirar toda a formatação do trecho selecionado')) +
      grupo('<span class="bl-rot">Marca-texto</span>' + MARCAS.map(([c, n]) => bt('hiliteColor', '<i class="bl-mk" style="--c:' + c + '"></i>', 'Marca-texto ' + n.toLowerCase(), c)).join('') + bt('hiliteColor', '<i class="bl-mk bl-sem"></i>', 'Tirar o marca-texto', 'transparent')) +
      grupo('<span class="bl-rot">Letra</span>' + bt('foreColor', '<b class="bl-a">A</b>', 'Letra na cor normal', PADRAO) + LETRAS.map(([c, n]) => bt('foreColor', '<b class="bl-a" style="color:' + c + '">A</b>', 'Letra ' + n.toLowerCase(), c)).join(''));
    const html = U.pref.ler('blocoHtml', null);
    if (typeof html === 'string') ta.innerHTML = B.limpo(html);
    else ta.textContent = String(U.pref.ler('blocoTxt', '') || '');   // o que foi escrito antes da formatação
    const marcaVazio = () => ta.classList.toggle('vazio', !textoDe(ta).trim());
    let t = null; const grava = () => { try { U.pref.gravar('blocoHtml', ta.innerHTML.slice(0, 400000)); U.pref.gravar('blocoTxt', textoDe(ta).slice(0, 200000)); } catch (e) { /* sem espaço: o texto continua na tela */ } };
    const mudou = () => { marcaVazio(); clearTimeout(t); t = setTimeout(grava, 300); };
    ta.addEventListener('input', mudou);
    fmt.addEventListener('mousedown', e => e.preventDefault());   // o botão não pode tirar a seleção do texto
    fmt.addEventListener('click', e => {
      const b = e.target.closest('[data-bl-cmd]'); if (!b) return;
      const d = ta.ownerDocument, cmd = b.dataset.blCmd, val = b.dataset.blVal || null;
      const sel = d.getSelection(); if (!sel.rangeCount || !ta.contains(sel.anchorNode)) ta.focus();
      d.execCommand('styleWithCSS', false, true);
      d.execCommand(cmd, false, val);
      if (val === PADRAO) for (const x of ta.querySelectorAll('[style]')) if (x.style.color === 'rgb(1, 2, 3)') x.style.color = '';
      mudou();
    });
    /* colar e arrastar entram como texto puro (nada de formatação de fora) */
    const entra = (e, dados) => { e.preventDefault(); const s = dados && dados.getData('text/plain'); if (s) ta.ownerDocument.execCommand('insertText', false, s); };
    ta.addEventListener('paste', e => entra(e, e.clipboardData));
    ta.addEventListener('drop', e => entra(e, e.dataTransfer));
    ta.addEventListener('blur', () => { clearTimeout(t); grava(); });
    j.addEventListener('pagehide', grava);
    barra.addEventListener('click', e => { const b = e.target.closest('[data-bl-cor]'); if (b) { U.pref.gravar('blocoCor', b.dataset.blCor); B.aplicar(); } });
    barra.addEventListener('input', e => { if (e.target.id === 'bl-cor-livre') { U.pref.gravar('blocoCor', e.target.value); B.aplicar(); } });
    j.addEventListener('click', e => {
      if (e.target.closest('[data-bl-fechar]')) return RT.A.janVer('bloco', false);
      const f = e.target.closest('[data-bl-fonte]'); if (f) { const v = Math.max(11, Math.min(34, (+U.pref.ler('blocoFonte', 15)) + (+f.dataset.blFonte))); U.pref.gravar('blocoFonte', v); ta.style.fontSize = v + 'px'; }
      if (e.target.closest('[data-bl-imprimir]')) { clearTimeout(t); grava(); B.imprimir(textoDe(ta), ta.innerHTML); }
      if (e.target.closest('[data-bl-limpar]')) { if (!textoDe(ta).trim()) return; U.confirmar('Limpar o bloco de notas?', 'Todo o texto do bloco será apagado.').then(ok => { if (ok) { ta.innerHTML = ''; marcaVazio(); grava(); ta.focus(); } }); }
    });
    ta.style.fontSize = (+U.pref.ler('blocoFonte', 15) || 15) + 'px';
    marcaVazio(); B.aplicar();
  };
  B.foco = () => { const j = document.getElementById('jan-bloco'); const ta = j && j.querySelector('#bl-texto'); if (ta && !j.hidden) ta.focus(); };
})(typeof window !== 'undefined' ? window : globalThis);
