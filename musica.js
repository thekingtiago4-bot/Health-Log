/* Health Log. · ♪ MÚSICA: Spotify (de verdade, na sua conta) e YouTube, numa janela que pode ser FLUTUANTE (dentro do app) ou uma JANELA PRÓPRIA
   do navegador (musica.html), independente da aba do app e da segunda tela. É o mesmo código nos dois lugares: ele só procura o #jan-musica da página.
   Spotify: tela de preparo (Client ID + Redirect URI), login PKCE, busca, playlists e player (Web Playback SDK, exige Premium) — motor em spotify.js (RT.spo).
   YouTube: player do YouTube com botões do Health Log, fila e busca (chave grátis da API) — motor em youtube.js (RT.yt) — e atalhos para o YouTube/YouTube Music
   de verdade numa janelinha (sua conta, Premium, anúncios do jeito que o YouTube decide). */
(function (g) {
  'use strict';
  const RT = (g.RT = g.RT || {}), U = RT.U, esc = U.esc;
  const M = RT.mus = { modo: '', timer: null, ytRes: [], ytMontado: false };
  const SP = () => RT.spo, YT = () => RT.yt;
  const $j = () => M.janEl || U.$('#jan-musica');   // (janEl: a janela foi levada para a janela flutuante "sempre na frente")
  const fmt = ms => { const s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const msg = (t, tipo) => { const e = $j() && $j().querySelector('#mus-msg'); if (e) { e.textContent = t || ''; e.hidden = !t; e.className = 'mus-msg ' + (tipo || ''); } };
  const emJanelaPropria = () => !RT.A;   // musica.html (não existe o app por trás)

  /* ---------- link do Spotify → player incorporado (modo simples, sem login) ---------- */
  M.analisar = function (txt) {
    const t = String(txt || '').trim();
    const m = /open\.spotify\.com\/(?:intl-[a-z]{2}(?:-[A-Za-z]{2})?\/)?(?:embed\/)?(playlist|album|track|artist|show|episode)\/([A-Za-z0-9]{22})/.exec(t) || /^spotify:(playlist|album|track|artist|show|episode):([A-Za-z0-9]{22})$/.exec(t);
    return m ? { tipo: m[1], id: m[2] } : null;
  };
  M.url = x => 'https://open.spotify.com/embed/' + x.tipo + '/' + x.id + '?theme=0';
  const embedHtml = () => '<details class="mus-simples"><summary>Ouvir sem login (colar o link de uma lista)</summary><div class="mus-barra"><input id="mus-link" class="filtro" placeholder="Cole o link do Spotify (playlist, álbum, música…)" autocomplete="off" aria-label="Link do Spotify"><button type="button" class="btn mini pri" id="mus-tocar">Tocar</button></div><div id="mus-embed" class="mus-embed"></div></details>';
  function ligarEmbed(raiz) {
    const inp = raiz.querySelector('#mus-link'), box = raiz.querySelector('#mus-embed'); if (!inp) return;
    const tocar = x => { box.innerHTML = '<iframe title="Spotify" src="' + esc(M.url(x)) + '" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>'; U.pref.gravar('spotify', M.url(x)); };
    const ir = () => { const x = M.analisar(inp.value); if (!x) { msg('Não reconheci esse link. No Spotify: ••• → Compartilhar → Copiar link.', 'er'); return; } msg(''); tocar(x); inp.value = ''; };
    raiz.querySelector('#mus-tocar').onclick = ir; inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ir(); } });
    const x = M.analisar(U.pref.ler('spotify', '')); if (x) { tocar(x); raiz.querySelector('details').open = true; }
  }

  /* ---------- SPOTIFY: telas ---------- */
  function telaPreparo(corpo) {
    const sp = SP();
    corpo.innerHTML = '<div class="mus-prep"><div class="mus-logo" aria-hidden="true">♪</div><h3>Spotify dentro do Health Log</h3><p class="dica">Para entrar na <b>sua conta</b> e tocar aqui dentro, o Spotify pede um cadastro gratuito do app (uma vez só):</p>' +
      '<ol class="mus-passos"><li>Abra <b>developer.spotify.com/dashboard</b>, entre com a sua conta e clique em <b>Create app</b>.</li><li>Em <b>Redirect URI</b> coloque exatamente: <div class="mus-red"><input id="mus-red" readonly value="' + esc(sp.redirectUri()) + '" aria-label="Redirect URI"><button type="button" class="btn mini" id="mus-copia">Copiar</button></div></li><li>Marque <b>Web Playback SDK</b> e <b>Web API</b> e salve.</li><li>Copie o <b>Client ID</b> e cole aqui:<div class="mus-red"><input id="mus-cid" class="filtro" placeholder="Client ID" autocomplete="off" aria-label="Client ID do Spotify" value="' + esc(sp.cfg.clientId) + '"><button type="button" class="btn mini pri" id="mus-cid-ok">Salvar</button></div></li></ol>' +
      '<p class="dica">Passo a passo completo, com os problemas comuns: <b>Ajustes → Manual → Tutorial: colocar a API do Spotify</b>.</p>' +
      '<p class="dica">Tocar dentro do app exige conta <b>Premium</b> (regra do Spotify). Em app novo do Spotify, adicione o e-mail da sua conta em <i>User Management</i>.</p></div>' + embedHtml();
    corpo.querySelector('#mus-copia').onclick = async () => { try { await navigator.clipboard.writeText(sp.redirectUri()); msg('Redirect URI copiada.', 'ok'); } catch (e) { corpo.querySelector('#mus-red').select(); msg('Selecionei para você copiar (Ctrl+C).', 'ok'); } };
    corpo.querySelector('#mus-cid-ok').onclick = async () => { await sp.definirClientId(corpo.querySelector('#mus-cid').value); msg(sp.cfg.clientId ? '' : 'Cole o Client ID.', 'er'); };
    ligarEmbed(corpo);
  }
  function telaConectar(corpo) {
    const sp = SP();
    corpo.innerHTML = '<div class="mus-prep mus-centro"><div class="mus-logo" aria-hidden="true">♪</div><h3>Entrar no Spotify</h3><p class="dica">Você vai para o site do Spotify, entra na sua conta e volta para cá. O Health Log não vê nem guarda a sua senha.</p><button type="button" class="btn pri grande" id="mus-entrar">Conectar ao Spotify</button><p class="dica"><button type="button" class="lib" id="mus-trocar">trocar o Client ID</button></p></div>' + embedHtml();
    corpo.querySelector('#mus-entrar').onclick = () => sp.conectar(emJanelaPropria() ? 'musica' : 'app');
    corpo.querySelector('#mus-trocar').onclick = async () => { sp.cfg.clientId = ''; await sp.definirClientId(''); };
    ligarEmbed(corpo);
  }
  /* cartão do player (o mesmo desenho para Spotify e YouTube): fundo desfocado da capa, título, barra de posição, botões grandes e volume */
  const ctl = (p, midia) => '<div class="mus-prog"><span id="' + p + '-t0">0:00</span><input type="range" id="' + p + '-pos" min="0" max="1000" value="0" aria-label="Posição"><span id="' + p + '-t1">0:00</span></div>' +
    '<div class="mus-ctl"><button type="button" data-c="ant" aria-label="Anterior">⏮</button><button type="button" data-c="play" id="' + p + '-play" class="grande" aria-label="Tocar ou pausar">▶</button><button type="button" data-c="prox" aria-label="Próxima">⏭</button>' +
    '<label class="mus-vol" title="Volume"><span aria-hidden="true">🔉</span><input type="range" id="' + p + '-vol" min="0" max="100" aria-label="Volume"></label></div>';
  function telaApp(corpo) {
    const sp = SP();
    corpo.innerHTML = '<div class="mus-app"><div class="mus-topo"><span id="mus-quem">…</span><button type="button" class="lib" id="mus-sair">sair</button></div>' +
      '<div class="mus-hero" id="mus-pl"><div class="mus-bg" id="mus-bg"></div><div class="mus-capa" id="mus-capa"><span aria-hidden="true">♪</span></div>' +
      '<div class="mus-info"><b id="mus-nome">Nada tocando</b><small id="mus-art">Escolha uma lista ou música abaixo</small></div>' + ctl('mus') + '</div>' +
      '<div class="mus-busca"><input id="mus-busca" class="filtro" placeholder="Buscar música, artista, playlist ou álbum" autocomplete="off" aria-label="Buscar no Spotify"></div>' +
      '<div class="mus-lista" id="mus-lista"><p class="dica" style="padding:10px">Carregando suas playlists…</p></div></div>';
    corpo.querySelector('#mus-sair').onclick = () => sp.sair();
    corpo.querySelector('#mus-vol').value = Math.round(+(localStorage.getItem('hr:spoVol') || 0.6) * 100);
    corpo.querySelector('#mus-vol').oninput = e => sp.controle('vol', e.target.value / 100);
    corpo.querySelector('#mus-pos').onchange = e => { const s = sp.estado; if (s) sp.controle('pos', (e.target.value / 1000) * s.duration); };
    corpo.querySelector('#mus-pl .mus-ctl').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (b) sp.controle(b.dataset.c); });
    let deb = null;
    corpo.querySelector('#mus-busca').addEventListener('input', e => { clearTimeout(deb); deb = setTimeout(() => buscar(e.target.value.trim()), 350); });
    corpo.querySelector('#mus-lista').addEventListener('click', async e => {
      const it = e.target.closest('[data-uri]'); if (!it) return;
      try { msg(''); await sp.tocar(it.dataset.uri); } catch (er) { msg(er.status === 403 ? 'Tocar aqui dentro exige conta Premium.' : 'Não consegui tocar: ' + (er.message || er), 'er'); }
    });
    ligarEmbed(corpo);
    iniciarApp();
  }
  const imgDe = o => (o && o.images && o.images[0] && o.images[o.images.length > 1 ? 1 : 0].url) || (o && o.album && o.album.images && o.album.images.length ? o.album.images[o.album.images.length > 1 ? 1 : 0].url : '');
  /* playlist/álbum = cartão com capa; música = linha */
  const item = (uri, img, nome, sub, cartao) => '<button type="button" class="mus-it' + (cartao ? ' cartao' : '') + '" data-uri="' + esc(uri) + '"><span class="mus-img">' + (img ? '<img src="' + esc(img) + '" alt="" loading="lazy">' : '<i aria-hidden="true">♪</i>') + '<span class="mus-eq" aria-hidden="true"><u></u><u></u><u></u></span></span><span class="mus-tx"><b>' + esc(nome) + '</b><small>' + esc(sub || '') + '</small></span></button>';
  async function iniciarApp() {
    const sp = SP(); const j = $j(); if (!j) return;
    try {
      if (!sp.me) await sp.carregarConta();
      const q = j.querySelector('#mus-quem'); if (q) q.innerHTML = '<span class="mus-av" aria-hidden="true">' + esc(String(sp.me.display_name || sp.me.id || '?').trim().charAt(0).toUpperCase()) + '</span><span class="mus-nm">' + esc(sp.me.display_name || sp.me.id) + '</span>' + (sp.premium ? ' <span class="mus-badge">Premium</span>' : ' <span class="mus-badge fr">sem Premium</span>');
      if (!sp.premium) msg('Sua conta não é Premium: o Spotify só libera tocar dentro de aplicativos para Premium. Você pode buscar aqui, mas para ouvir use "Ouvir sem login" abaixo (prévias) ou a aba YouTube.', 'er');
      const ls = await sp.minhasListas(), lista = j.querySelector('#mus-lista');
      if (lista && !j.querySelector('#mus-busca').value.trim()) lista.innerHTML = '<div class="mus-sec">Suas playlists</div>' + (ls.length ? '<div class="mus-grade">' + ls.map(p => item(p.uri, imgDe(p), p.name, (p.tracks && p.tracks.total != null ? p.tracks.total + ' músicas' : 'playlist'), true)).join('') + '</div>' : '<p class="dica" style="padding:10px">Você ainda não tem playlists. Use a busca acima.</p>');
      M.marcarTocando();
    } catch (e) { msg('Spotify: ' + (e.message || e), 'er'); }
  }
  async function buscar(q) {
    const sp = SP(), lista = $j() && $j().querySelector('#mus-lista'); if (!lista) return;
    if (!q) return iniciarApp();
    try {
      const r = await sp.buscar(q);
      lista.innerHTML = (r.musicas.length ? '<div class="mus-sec">Músicas</div><div class="mus-linhas">' + r.musicas.map(t => item(t.uri, imgDe(t), t.name, (t.artists || []).map(a => a.name).join(', '))).join('') + '</div>' : '') +
        (r.listas.length ? '<div class="mus-sec">Playlists</div><div class="mus-grade">' + r.listas.map(p => item(p.uri, imgDe(p), p.name, 'playlist', true)).join('') + '</div>' : '') +
        (r.albuns.length ? '<div class="mus-sec">Álbuns</div><div class="mus-grade">' + r.albuns.map(a => item(a.uri, imgDe(a), a.name, (a.artists || []).map(x => x.name).join(', '), true)).join('') + '</div>' : '') || '<p class="dica" style="padding:10px">Nada encontrado.</p>';
      M.marcarTocando();
    } catch (e) { msg('Busca: ' + (e.message || e), 'er'); }
  }
  /* destaca (com o equalizador) o que está tocando agora */
  M.marcarTocando = function () {
    const j = $j(); if (!j) return; const s = SP().estado, t = s && s.track_window && s.track_window.current_track, ctx = s && s.context && s.context.uri;
    j.querySelectorAll('#mus-lista .mus-it').forEach(b => { const on = !!t && (b.dataset.uri === t.uri || (!!ctx && b.dataset.uri === ctx)); b.classList.toggle('tocando', on); b.classList.toggle('pausado', on && !!s.paused); });
  };
  /* barra do player: título, capa, tocar/pausar e a posição andando */
  M.atualizarPlayer = function () {
    const j = $j(); if (!j) return; const s = SP().estado, nome = j.querySelector('#mus-nome'); if (!nome) return;
    const t = s && s.track_window && s.track_window.current_track;
    nome.textContent = t ? t.name : 'Nada tocando'; j.querySelector('#mus-art').textContent = t ? (t.artists || []).map(a => a.name).join(', ') : 'Escolha uma lista ou música abaixo';
    const im = t && t.album && t.album.images && t.album.images[0];
    j.querySelector('#mus-capa').innerHTML = im ? '<img src="' + esc(im.url) + '" alt="">' : '<span aria-hidden="true">♪</span>';
    j.querySelector('#mus-bg').style.backgroundImage = im ? 'url("' + im.url.replace(/["\\()]/g, '') + '")' : '';
    j.querySelector('#mus-pl').classList.toggle('tocando', !!(s && !s.paused));
    j.querySelector('#mus-play').textContent = s && !s.paused ? '⏸' : '▶';
    const dur = s ? s.duration : 0, pos = s ? s.position : 0; M._base = { pos, em: Date.now(), tocando: !!(s && !s.paused), dur };
    j.querySelector('#mus-t1').textContent = fmt(dur); desenharPos(); M.marcarTocando();
  };
  function desenharPos() {
    const j = $j(); if (!j || !M._base) return; const b = M._base, p = Math.min(b.dur, b.pos + (b.tocando ? Date.now() - b.em : 0));
    const r = j.querySelector('#mus-pos'), t0 = j.querySelector('#mus-t0'); if (r && r.ownerDocument.activeElement !== r) r.value = b.dur ? Math.round((p / b.dur) * 1000) : 0; if (t0) t0.textContent = fmt(p);
  }

  /* ---------- YOUTUBE ---------- */
  const SITES = { yt: 'https://www.youtube.com/', ytm: 'https://music.youtube.com/' };
  M.abrirSite = function (qual) {
    const w = g.open(SITES[qual] || SITES.yt, '_blank', 'popup=yes,width=520,height=780,noopener,noreferrer');
    if (!w) msg('O navegador bloqueou a janela. Libere pop-ups para este endereço.', 'er');   // (com noopener o navegador devolve null mesmo quando abre: só avisamos se NADA abriu)
  };
  const ytItem = (r, i) => '<button type="button" class="mus-it yt-it" data-yt="' + i + '" data-id="' + esc(r.id) + '"><span class="mus-img yt-img">' + (r.img ? '<img src="' + esc(r.img) + '" alt="" loading="lazy">' : '<i aria-hidden="true">▶</i>') + '<span class="mus-eq" aria-hidden="true"><u></u><u></u><u></u></span></span><span class="mus-tx"><b>' + esc(r.titulo) + '</b><small>' + esc(r.canal) + '</small></span></button>';
  function ytPainelChave() {
    const yt = YT();
    return '<div class="yt-chave"><h4>Ativar a busca no YouTube</h4><p class="dica">A busca usa uma chave <b>grátis</b> do Google (uma vez só). Sem ela você ainda pode colar o link de qualquer vídeo ou playlist.</p>' +
      '<ol class="mus-passos"><li>Abra <b>console.cloud.google.com</b>, crie um projeto e ative a <b>YouTube Data API v3</b>.</li><li>Em <b>Credenciais → Criar credenciais → Chave de API</b>, copie a chave.</li><li>Cole aqui:<div class="mus-red"><input id="yt-chave" class="filtro" placeholder="Chave de API" autocomplete="off" aria-label="Chave da API do YouTube" value="' + esc(yt.cfg.apiKey) + '"><button type="button" class="btn mini pri" id="yt-chave-ok">Salvar</button></div></li></ol>' +
      '<p class="dica">Passo a passo completo: <b>Ajustes → Manual → Tutorial: chave do YouTube</b>. A chave fica só neste aparelho.</p></div>';
  }
  function ytLista() {
    const j = $j(); const box = j && j.querySelector('#yt-lista'); if (!box) return;
    const yt = YT();
    if (M.ytRes.length) { box.innerHTML = '<div class="mus-sec">Resultados</div><div class="mus-linhas">' + M.ytRes.map(ytItem).join('') + '</div>'; M.ytMarcar(); return; }
    box.innerHTML = yt.cfg.apiKey ? '<p class="dica" style="padding:10px 12px">Busque uma música ou artista acima, ou cole o link de um vídeo ou playlist do YouTube.</p>' : ytPainelChave();
  }
  M.ytMarcar = function () {
    const j = $j(); if (!j) return; const info = YT().info(), id = info && info.id;
    j.querySelectorAll('#yt-lista .yt-it').forEach(b => { const on = !!id && b.dataset.id === id; b.classList.toggle('tocando', on); b.classList.toggle('pausado', on && !info.tocando); });
  };
  function telaYT() {
    const j = $j(); const box = j && j.querySelector('#mus-yt'); if (!box || M.ytMontado) return; M.ytMontado = true;
    box.innerHTML = '<div class="mus-app"><div class="mus-hero yt-hero" id="yt-pl"><div class="mus-bg" id="yt-bg"></div><div class="yt-video"><div id="yt-player"></div><div class="yt-vazio" id="yt-vazio"><span aria-hidden="true">▶</span><small>Escolha um vídeo abaixo</small></div></div>' +
      '<div class="mus-info"><b id="yt-nome">Nada tocando</b><small id="yt-canal">Busque uma música ou cole um link</small></div>' + ctl('yt') + '</div>' +
      '<div class="mus-busca"><input id="yt-busca" class="filtro" placeholder="Buscar no YouTube ou colar um link" autocomplete="off" aria-label="Buscar no YouTube"><button type="button" class="btn mini pri" id="yt-ok">Buscar</button></div>' +
      '<div class="mus-reais"><button type="button" class="btn mini" data-site="yt" title="Abre o YouTube de verdade numa janelinha (sua conta, Premium, pular anúncio)">↗ YouTube</button><button type="button" class="btn mini" data-site="ytm" title="Abre o YouTube Music de verdade numa janelinha">↗ YouTube Music</button></div>' +
      '<div class="mus-lista" id="yt-lista"></div><p class="dica yt-nota">Anúncios: no player daqui o YouTube decide quando mostrar e ninguém consegue pulá-los. Para pular, use os botões “↗ YouTube” (o site de verdade, na sua conta).</p></div>';
    const yt = YT(), alvo = () => box.querySelector('#yt-player');
    box.querySelector('#yt-vol').value = Math.round(+(localStorage.getItem('hr:ytVol') || 0.7) * 100);
    box.querySelector('#yt-vol').oninput = e => yt.controle('vol', e.target.value / 100);
    box.querySelector('#yt-pos').onchange = e => { const i = yt.info(); if (i && i.dur) yt.controle('pos', (e.target.value / 1000) * i.dur); };
    box.querySelector('#yt-pl .mus-ctl').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (b) { if (!yt.player) { msg('Escolha um vídeo primeiro.', 'er'); return; } yt.controle(b.dataset.c); } });
    box.querySelectorAll('[data-site]').forEach(b => { b.onclick = () => M.abrirSite(b.dataset.site); });
    const falha = er => msg('YouTube: ' + (er.message || er), 'er');
    const ir = async () => {
      const inp = box.querySelector('#yt-busca'), v = inp.value.trim(); if (!v) return;
      const x = yt.analisar(v);
      if (x) { msg(''); inp.value = ''; try { await yt.tocarLink(alvo(), x); } catch (er) { falha(er); } return; }
      if (!yt.cfg.apiKey) { msg('Para buscar por nome ative a busca (chave grátis abaixo) ou cole o link do vídeo.', 'er'); ytLista(); return; }
      msg(''); box.querySelector('#yt-lista').innerHTML = '<p class="dica" style="padding:10px 12px">Buscando…</p>';
      try { M.ytRes = await yt.buscar(v); if (!M.ytRes.length) { box.querySelector('#yt-lista').innerHTML = '<p class="dica" style="padding:10px 12px">Nada encontrado.</p>'; return; } ytLista(); } catch (er) { falha(er); M.ytRes = []; ytLista(); }
    };
    box.querySelector('#yt-ok').onclick = ir; box.querySelector('#yt-busca').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ir(); } });
    box.addEventListener('click', async e => {
      const it = e.target.closest('[data-yt]');
      if (it) { try { msg(''); await yt.tocarFila(alvo(), M.ytRes, +it.dataset.yt); } catch (er) { falha(er); } return; }
      if (e.target.closest('#yt-chave-ok')) { await yt.definirChave(box.querySelector('#yt-chave').value); msg(yt.cfg.apiKey ? 'Chave guardada. Agora é só buscar.' : 'Cole a chave.', yt.cfg.apiKey ? 'ok' : 'er'); ytLista(); }
    });
    ytLista();
  }
  /* atualiza o cartão do YouTube (título, canal, capa, botões e a posição) */
  M.ytAtualizar = function () {
    const j = $j(); if (!j || !M.ytMontado) return; const yt = YT(), info = yt.info(), nome = j.querySelector('#yt-nome'); if (!nome) return;
    const pl = j.querySelector('#yt-pl'), vazio = j.querySelector('#yt-vazio');
    if (info && (info.id || info.titulo)) {
      nome.textContent = info.titulo || 'Carregando…'; j.querySelector('#yt-canal').textContent = yt.erro ? '⚠ ' + yt.erro : info.canal;
      if (vazio) vazio.hidden = true;
      j.querySelector('#yt-bg').style.backgroundImage = info.id ? 'url("https://i.ytimg.com/vi/' + info.id.replace(/[^\w-]/g, '') + '/mqdefault.jpg")' : '';
      j.querySelector('#yt-t1').textContent = fmt(info.dur * 1000);
      const r = j.querySelector('#yt-pos'), t0 = j.querySelector('#yt-t0'); if (r && r.ownerDocument.activeElement !== r) r.value = info.dur ? Math.round((info.pos / info.dur) * 1000) : 0; if (t0) t0.textContent = fmt(info.pos * 1000);
      pl.classList.toggle('tocando', info.tocando);
    }
    j.querySelector('#yt-play').textContent = info && info.tocando ? '⏸' : '▶'; M.ytMarcar();
  };
  /* a janela mudou de documento (foi para a janela "sempre na frente" ou voltou): o player do YouTube recarrega ao trocar de documento, então é recriado do mesmo ponto */
  M.ytRecriar = async function () {
    const j = $j(), yt = YT(); if (!j || !yt || !yt.player) return;
    const v = j.querySelector('.yt-video'); if (!v) return;
    const info = yt.info(); try { yt.player.destroy(); } catch (e) { /* ok */ }
    yt.player = null; yt.pronto = false; v.querySelectorAll('iframe,#yt-player').forEach(x => x.remove());
    const d = v.ownerDocument.createElement('div'); d.id = 'yt-player'; v.insertBefore(d, v.firstChild);
    if (info && info.id) { try { await yt.recriar(d, info); } catch (e) { msg('YouTube: ' + (e.message || e), 'er'); } }
  };
  M.fonte = () => (U.pref.ler('musFonte', 'spotify') === 'youtube' ? 'youtube' : 'spotify');
  M.escolher = function (f) {
    f = f === 'youtube' ? 'youtube' : 'spotify'; const ant = M.fonte(); U.pref.gravar('musFonte', f);
    if (f !== ant) {   // uma música de cada vez: trocar de aba pausa a outra
      if (f === 'youtube') { const sp = SP(); try { if (sp.estado && !sp.estado.paused) sp.controle('play'); } catch (e) { /* ok */ } }
      else { try { YT().controle('pausar'); } catch (e) { /* ok */ } }
    }
    msg(''); M.render();
  };

  /* ---------- controle da janela ---------- */
  M.render = function () {
    const j = $j(); if (!j) return; const corpo = j.querySelector('#mus-corpo'), sp = SP(); if (!corpo) return;
    { const f = M.fonte(), yt = j.querySelector('#mus-yt'); j.querySelectorAll('.mus-abas [data-fonte]').forEach(b => { const on = b.dataset.fonte === f; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
      corpo.hidden = f === 'youtube'; if (yt) yt.hidden = f !== 'youtube'; if (f === 'youtube') { telaYT(); M.ytAtualizar(); return; } }
    const modo = !sp.cfg.clientId ? 'preparo' : !sp.conectado() ? 'conectar' : 'app';
    if (modo !== M.modo || !corpo.firstChild) { M.modo = modo; (modo === 'preparo' ? telaPreparo : modo === 'conectar' ? telaConectar : telaApp)(corpo); if (sp.erro) msg(sp.erro, 'er'); }
    else if (modo === 'app') M.atualizarPlayer();
    if (sp.erro && modo !== 'app') msg(sp.erro, 'er');
  };
  M.tick = function () { desenharPos(); if (M.ytMontado && M.fonte() === 'youtube') M.ytAtualizar(); };
  M.ligar = function () {
    const jan = document.getElementById('jan-musica'); if (!jan) return;
    jan.addEventListener('click', e => {
      if (e.target.closest('[data-mus-fechar]')) { if (RT.A) RT.A.janVer('mus', false); else g.close(); return; }
      if (e.target.closest('[data-mus-fora]')) { if (RT.A && RT.A.abrirMusica) RT.A.abrirMusica(); return; }
      const b = e.target.closest('.mus-abas [data-fonte]'); if (b) M.escolher(b.dataset.fonte);
    });
    /* barra de espaço = tocar/pausar (fora de campos de texto) */
    jan.addEventListener('keydown', e => {
      if (e.code !== 'Space' || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(e.target.tagName)) return;
      e.preventDefault(); if (M.fonte() === 'youtube') { if (YT().player) YT().controle('play'); } else SP().controle('play');
    });
    RT.spo.aoMudar = () => { const j = $j(); if (j && !j.hidden) { M.render(); if (SP().erro && M.modo === 'app') msg(SP().erro, 'er'); } };
    if (RT.yt) RT.yt.aoMudar = () => { const j = $j(); if (j && !j.hidden) M.ytAtualizar(); };
    if (!M.timer) M.timer = setInterval(M.tick, 500);
  };
})(typeof window !== 'undefined' ? window : globalThis);
