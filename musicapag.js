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
    /* lembra tamanho e lugar da janela (o app lê isto ao abrir) */
    let ult = '';
    setInterval(() => {
      try {
        const v = { x: g.screenX, y: g.screenY, w: g.outerWidth, h: g.outerHeight }, k = JSON.stringify(v);
        if (k !== ult && v.w > 200 && v.h > 200) { ult = k; U.pref.gravar('musJan', v); }
      } catch (e) { /* ok */ }
    }, 1200);
  })();
})(window);
