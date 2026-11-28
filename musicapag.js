/* Health Log. · página musica.html: a janela de Música como JANELA PRÓPRIA do navegador (independente das abas e da segunda tela do app).
   Usa o mesmo banco do app (login do Spotify, Client ID e chave do YouTube já guardados) e lembra o tamanho e o lugar onde você a deixou. */
(function (g) {
  'use strict';
  const RT = g.RT, U = RT.U;
  (async function () {
    const ok = await RT.DB.abrir();
    if (ok) { await RT.spo.carregar(); await RT.yt.carregar(); }
    else { const m = document.getElementById('mus-msg'); if (m) { m.textContent = RT.DB.erro || 'Não consegui abrir o banco deste navegador.'; m.hidden = false; m.className = 'mus-msg er'; } }
    if (await RT.spo.tratarRetorno()) { /* o retorno do login troca de página; se ficou aqui, segue normal */ }
    RT.mus.ligar(); RT.mus.render();
    document.title = '♪ Música · Health Log.';
    /* ♪ no app de novo = fecha esta janela (mesmo depois de o app recarregar) */
    try { const canal = new BroadcastChannel('hr-musica'); canal.onmessage = e => { if (e.data && e.data.t === 'fechar') { try { g.__musSalvarPos && g.__musSalvarPos(); } catch (er) { /* ok */ } canal.postMessage({ t: 'fechei' }); g.close(); } }; } catch (e) { /* sem canal: o app fecha pela referência */ }
    /* 📌 sempre na frente: a janela da música vai para uma janela flutuante do navegador (Document Picture-in-Picture) que fica por cima de TUDO
       até você fechá-la; esta página continua viva por trás (o som e o login ficam aqui). Fechar a flutuante traz a música de volta para esta janela. */
    const bt = document.getElementById('mus-fixar'), jan = document.getElementById('jan-musica');
    if (bt && g.documentPictureInPicture) {
      bt.hidden = false; let pip = null;
      const voltar = async () => { if (!pip) return; pip = null; document.body.classList.remove('musica-fora'); document.body.appendChild(jan); RT.mus.janEl = null; bt.setAttribute('aria-pressed', 'false'); await RT.mus.ytRecriar(); RT.mus.render(); };
      const fixar = async () => {
        if (pip) { pip.close(); return; }
        try {
          const w = await g.documentPictureInPicture.requestWindow({ width: Math.max(360, Math.min(520, g.innerWidth || 440)), height: Math.max(520, Math.min(820, g.innerHeight || 760)) });
          pip = w;
          w.document.documentElement.setAttribute('data-tema', document.documentElement.getAttribute('data-tema') || 'escuro'); w.document.documentElement.lang = 'pt-BR';
          for (const ss of document.styleSheets) if (ss.href) { const l = w.document.createElement('link'); l.rel = 'stylesheet'; l.href = ss.href; w.document.head.appendChild(l); }
          w.document.title = '♪ Música · Health Log.'; w.document.body.className = 'pagina-musica na-frente';
          w.document.body.appendChild(jan); RT.mus.janEl = jan; document.body.classList.add('musica-fora'); bt.setAttribute('aria-pressed', 'true');
          w.addEventListener('pagehide', voltar); w.document.addEventListener('keydown', g.__musAtalho, true);
          await RT.mus.ytRecriar(); RT.mus.render();
        } catch (e) { pip = null; const m = document.getElementById('mus-msg'); if (m) { m.textContent = 'Não consegui abrir a janela sempre na frente (' + ((e && e.message) || e) + '). Este navegador precisa ser o Chrome ou o Edge atualizado.'; m.hidden = false; m.className = 'mus-msg er'; } }
      };
      bt.addEventListener('click', () => { U.pref.gravar('musFrente', !pip); fixar(); });
      document.getElementById('mus-volta') && document.getElementById('mus-volta').addEventListener('click', () => { if (pip) pip.close(); });
      if (U.pref.ler('musFrente', false)) document.addEventListener('pointerdown', () => { if (!pip) fixar(); }, { once: true, capture: true });   // o navegador só deixa abrir com um clique seu
    }
    /* lembra tamanho e lugar da janela (o app lê isto ao abrir): grava ao mexer, ao fechar e quando o app manda fechar */
    let ult = '';
    const salvarPos = () => {
      try {
        const v = { x: g.screenX, y: g.screenY, w: g.outerWidth, h: g.outerHeight }, k = JSON.stringify(v);
        if (k !== ult && v.w > 250 && v.h > 300 && v.x > -5000 && v.y > -5000) { ult = k; U.pref.gravar('musJan', v); }   // (minimizada no Windows = -32000: não grava)
      } catch (e) { /* ok */ }
    };
    setInterval(salvarPos, 1000); g.addEventListener('pagehide', salvarPos); g.addEventListener('beforeunload', salvarPos); g.addEventListener('resize', salvarPos);
    g.__musSalvarPos = salvarPos;
    /* Ctrl+M fecha (o mesmo atalho do app, que abre e fecha) */
    const atalho = e => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && String(e.key).toLowerCase() === 'm') { e.preventDefault(); salvarPos(); g.close(); } };
    document.addEventListener('keydown', atalho, true); g.__musAtalho = atalho;
  })();
})(window);
