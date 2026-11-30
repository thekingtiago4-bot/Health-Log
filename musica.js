/* Health Log. · ♪ MÚSICA: janela flutuante do app (igual às outras) com um player COMPLETO de Spotify e de YouTube.
   Spotify (na sua conta, Premium para tocar aqui dentro): playlists, álbuns, músicas curtidas, busca, abrir a lista e escolher a faixa, aleatório, repetir,
   fila "a seguir", barra de posição, volume e mudo. YouTube: player do YouTube com os botões do Health Log, busca (chave grátis), fila com ＋/✕,
   aleatório, repetir, velocidade e atalhos para o YouTube de verdade. Atalhos na janela: Espaço, ←/→ (±5 s), ↑/↓ (volume), N próxima, B anterior,
   S aleatório, R repetir, M mudo. Motores: spotify.js (RT.spo) e youtube.js (RT.yt). */
(function (g) {
  'use strict';
  const RT = (g.RT = g.RT || {}), U = RT.U, esc = U.esc;
  const M = RT.mus = { modo: '', timer: null, ytRes: [], ytMontado: false, det: null, sub: { spotify: 'a', youtube: 'a' } };
  const SP = () => RT.spo, YT = () => RT.yt;
  const $j = () => U.$('#jan-musica');
  const fmt = ms => { const s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const msg = (t, tipo) => { const e = $j() && $j().querySelector('#mus-msg'); if (e) { e.textContent = t || ''; e.hidden = !t; e.className = 'mus-msg ' + (tipo || ''); } };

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

  /* ---------- peças comuns ao Spotify e ao YouTube ---------- */
  /* cartão do player: fundo desfocado da capa, título, posição, botões (aleatório · anterior · tocar · próxima · repetir) e volume */
  const ctl = (p, extra) => '<div class="mus-prog"><span id="' + p + '-t0">0:00</span><input type="range" id="' + p + '-pos" min="0" max="1000" value="0" aria-label="Posição"><span id="' + p + '-t1">0:00</span></div>' +
    '<div class="mus-ctl"><button type="button" class="peq" data-c="aleatorio" id="' + p + '-shuf" aria-pressed="false" aria-label="Aleatório" title="Aleatório (S)">⤮</button><button type="button" data-c="ant" aria-label="Anterior" title="Anterior (B)">⏮</button><button type="button" data-c="play" id="' + p + '-play" class="grande" aria-label="Tocar ou pausar" title="Tocar/pausar (Espaço)">▶</button><button type="button" data-c="prox" aria-label="Próxima" title="Próxima (N)">⏭</button><button type="button" class="peq" data-c="rep" id="' + p + '-rep" aria-pressed="false" aria-label="Repetir" title="Repetir (R)">🔁</button></div>' +
    '<div class="mus-volrow"><button type="button" class="peq" data-c="mudo" id="' + p + '-mudo" aria-label="Mudo" title="Mudo (M)">🔉</button><input type="range" id="' + p + '-vol" min="0" max="100" aria-label="Volume">' + (extra || '') + '</div>';
  const subabas = (p, a, b) => '<div class="mus-sub" role="tablist"><button type="button" role="tab" data-sub="a" data-p="' + p + '">' + a + '</button><button type="button" role="tab" data-sub="f" data-p="' + p + '">' + b + '</button></div>';
  const pintarSub = (j, p) => {
    const v = M.sub[p === 'mus' ? 'spotify' : 'youtube'];
    j.querySelectorAll('.mus-sub [data-p="' + p + '"]').forEach(b => { const on = b.dataset.sub === v; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
    const a = j.querySelector('#' + p + '-biblio'), f = j.querySelector('#' + p + '-fila'); if (a) a.hidden = v !== 'a'; if (f) f.hidden = v !== 'f';
  };
  function desenharPos() {
    const j = $j(); if (!j) return;
    const um = (p, pos, dur) => { const r = j.querySelector('#' + p + '-pos'), t0 = j.querySelector('#' + p + '-t0'); if (r && r.ownerDocument.activeElement !== r) r.value = dur ? Math.round((pos / dur) * 1000) : 0; if (t0) t0.textContent = fmt(pos); };
    if (M._base) { const b = M._base; um('mus', Math.min(b.dur, b.pos + (b.tocando ? Date.now() - b.em : 0)), b.dur); }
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
    corpo.querySelector('#mus-entrar').onclick = () => sp.conectar('app');
    corpo.querySelector('#mus-trocar').onclick = async () => { sp.cfg.clientId = ''; await sp.definirClientId(''); };
    ligarEmbed(corpo);
  }
  function telaApp(corpo) {
    const sp = SP();
    corpo.innerHTML = '<div class="mus-app"><div class="mus-topo"><span id="mus-quem">…</span><button type="button" class="lib" id="mus-sair">sair</button></div>' +
      '<div class="mus-hero" id="mus-pl"><div class="mus-bg" id="mus-bg"></div><div class="mus-capa" id="mus-capa"><span aria-hidden="true">♪</span></div>' +
      '<div class="mus-info"><b id="mus-nome">Nada tocando</b><small id="mus-art">Escolha uma lista ou música abaixo</small></div>' + ctl('mus') + '</div>' +
      subabas('mus', 'Biblioteca e busca', 'Fila · a seguir') +
      '<div id="mus-biblio"><div class="mus-busca"><input id="mus-busca" class="filtro" placeholder="Buscar música, artista, playlist ou álbum" autocomplete="off" aria-label="Buscar no Spotify"></div><div class="mus-lista" id="mus-lista"><p class="dica" style="padding:10px">Carregando suas playlists…</p></div></div>' +
      '<div id="mus-fila" class="mus-lista" hidden></div></div>';
    corpo.querySelector('#mus-sair').onclick = () => sp.sair();
    const vol = corpo.querySelector('#mus-vol'); vol.value = Math.round(+(localStorage.getItem('hr:spoVol') || 0.6) * 100);
    vol.oninput = e => sp.controle('vol', e.target.value / 100);
    corpo.querySelector('#mus-pos').onchange = e => { const s = sp.estado; if (s) sp.controle('pos', (e.target.value / 1000) * s.duration); };
    corpo.querySelector('#mus-pl .mus-ctl').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (b) spoComando(b.dataset.c); });
    corpo.querySelector('#mus-pl .mus-volrow').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (b) spoComando(b.dataset.c); });
    corpo.querySelectorAll('.mus-sub [data-sub]').forEach(b => { b.onclick = () => { M.sub.spotify = b.dataset.sub; pintarSub($j(), 'mus'); if (b.dataset.sub === 'f') M.spoFila(); }; });
    let deb = null;
    corpo.querySelector('#mus-busca').addEventListener('input', e => { clearTimeout(deb); M.det = null; deb = setTimeout(() => buscar(e.target.value.trim()), 350); });
    corpo.querySelector('#mus-lista').addEventListener('click', spoCliqueLista);
    corpo.querySelector('#mus-fila').addEventListener('click', async e => {
      const it = e.target.closest('[data-prox]'); if (!it) return;
      const n = +it.dataset.prox + 1; for (let k = 0; k < n; k++) { try { await sp.controle('prox'); } catch (er) { break; } await new Promise(r => setTimeout(r, 250)); }
    });
    pintarSub(corpo.closest('#jan-musica') || $j(), 'mus');
    ligarEmbed(corpo);
    iniciarApp();
  }
  /* comando dos botões do player (Spotify) */
  async function spoComando(c) {
    const sp = SP(), s = sp.estado;
    try {
      if (c === 'aleatorio') await sp.aleatorio(!(s && s.shuffle));
      else if (c === 'rep') await sp.repetir(['off', 'context', 'track'][(((s && s.repeat_mode) || 0) + 1) % 3]);
      else await sp.controle(c);
    } catch (er) { msg(er.status === 403 ? 'Isso exige conta Premium.' : 'Spotify: ' + (er.message || er), 'er'); }
  }
  const imgDe = o => (o && o.images && o.images[0] && o.images[o.images.length > 1 ? 1 : 0].url) || (o && o.album && o.album.images && o.album.images.length ? o.album.images[o.album.images.length > 1 ? 1 : 0].url : '');
  /* playlist/álbum = cartão com capa (clicar abre a lista; o ▶ toca direto); música = linha */
  const item = (uri, img, nome, sub, cartao) => '<button type="button" class="mus-it' + (cartao ? ' cartao' : '') + '" data-uri="' + esc(uri) + '"><span class="mus-img">' + (img ? '<img src="' + esc(img) + '" alt="" loading="lazy">' : '<i aria-hidden="true">♪</i>') + '<span class="mus-eq" aria-hidden="true"><u></u><u></u><u></u></span>' + (cartao ? '<span class="mus-play" data-tocar="' + esc(uri) + '" role="button" aria-label="Tocar ' + esc(nome) + '">▶</span>' : '') + '</span><span class="mus-tx"><b>' + esc(nome) + '</b><small>' + esc(sub || '') + '</small></span></button>';
  async function iniciarApp() {
    const sp = SP(); const j = $j(); if (!j) return;
    try {
      if (!sp.me) await sp.carregarConta();
      const q = j.querySelector('#mus-quem'); if (q) q.innerHTML = '<span class="mus-av" aria-hidden="true">' + esc(String(sp.me.display_name || sp.me.id || '?').trim().charAt(0).toUpperCase()) + '</span><span class="mus-nm">' + esc(sp.me.display_name || sp.me.id) + '</span>' + (sp.premium ? ' <span class="mus-badge">Premium</span>' : ' <span class="mus-badge fr">sem Premium</span>');
      if (!sp.premium) msg('Sua conta não é Premium: o Spotify só libera tocar dentro de aplicativos para Premium. Você pode buscar aqui, mas para ouvir use "Ouvir sem login" abaixo (prévias) ou a aba YouTube.', 'er');
      const ls = await sp.minhasListas(), lista = j.querySelector('#mus-lista');
      if (lista && !j.querySelector('#mus-busca').value.trim() && !M.det) lista.innerHTML = '<div class="mus-sec">Sua biblioteca</div><div class="mus-grade"><button type="button" class="mus-esp" data-curtidas="1"><span class="mus-esp-ic" aria-hidden="true">♥</span><span class="mus-tx"><b>Músicas curtidas</b><small>suas favoritas</small></span></button></div><div class="mus-sec">Suas playlists</div>' + (ls.length ? '<div class="mus-grade">' + ls.map(p => item(p.uri, imgDe(p), p.name, (p.tracks && p.tracks.total != null ? p.tracks.total + ' músicas' : 'playlist'), true)).join('') + '</div>' : '<p class="dica" style="padding:10px">Você ainda não tem playlists. Use a busca acima.</p>');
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
  /* abrir uma playlist/álbum/curtidas: capa, ▶ Tocar, ⤮ Aleatório e as faixas (clicar numa faixa toca ela e a lista continua) */
  async function abrirDetalhe(uri) {
    const sp = SP(), lista = $j() && $j().querySelector('#mus-lista'); if (!lista) return;
    lista.innerHTML = '<p class="dica" style="padding:10px">Abrindo…</p>';
    try {
      const d = uri === 'curtidas' ? await sp.curtidas() : await sp.conteudo(uri); M.det = d;
      lista.innerHTML = '<button type="button" class="lib mus-volta" data-voltar="1">← voltar</button><div class="mus-det"><span class="mus-det-img">' + (d.img ? '<img src="' + esc(d.img) + '" alt="">' : '<i aria-hidden="true">♪</i>') + '</span><div class="mus-det-tx"><b>' + esc(d.nome) + '</b><small>' + esc(d.sub) + ' · ' + d.faixas.length + ' faixas</small><div class="mus-det-bt"><button type="button" class="btn mini pri" data-det-play="1">▶ Tocar</button><button type="button" class="btn mini" data-det-aleat="1">⤮ Aleatório</button></div></div></div>' +
        (d.faixas.length ? '<div class="mus-linhas">' + d.faixas.map((f, i) => '<button type="button" class="mus-faixa" data-faixa="' + i + '" data-uri="' + esc(f.uri) + '"><span class="mus-n">' + (i + 1) + '</span><span class="mus-eq" aria-hidden="true"><u></u><u></u><u></u></span><span class="mus-tx"><b>' + esc(f.nome) + '</b><small>' + esc(f.art) + '</small></span><span class="mus-dur">' + fmt(f.dur) + '</span></button>').join('') + '</div>' : '<p class="dica" style="padding:10px">Nenhuma faixa para mostrar.</p>');
      M.marcarTocando();
    } catch (e) { M.det = null; msg('Não consegui abrir a lista: ' + (e.message || e), 'er'); iniciarApp(); }
  }
  async function spoCliqueLista(e) {
    const sp = SP(); const falha = er => msg(er.status === 403 ? 'Tocar aqui dentro exige conta Premium.' : 'Não consegui tocar: ' + (er.message || er), 'er');
    try {
      if (e.target.closest('[data-voltar]')) { M.det = null; const b = $j().querySelector('#mus-busca'); return b && b.value.trim() ? buscar(b.value.trim()) : iniciarApp(); }
      if (e.target.closest('[data-curtidas]')) return abrirDetalhe('curtidas');
      const d = M.det;
      if (e.target.closest('[data-det-play]') && d) { msg(''); return d.uri ? await sp.tocar(d.uri) : await sp.tocarUris(d.faixas.map(f => f.uri), 0); }
      if (e.target.closest('[data-det-aleat]') && d) { msg(''); await sp.aleatorio(true); return d.uri ? await sp.tocar(d.uri) : await sp.tocarUris(d.faixas.map(f => f.uri), Math.floor(Math.random() * d.faixas.length)); }
      const fx = e.target.closest('[data-faixa]');
      if (fx && d) { msg(''); const i = +fx.dataset.faixa; return d.uri ? await sp.tocarFaixa(d.uri, d.faixas[i].uri) : await sp.tocarUris(d.faixas.map(f => f.uri), i); }
      const pl = e.target.closest('[data-tocar]'); if (pl) { e.stopPropagation(); msg(''); return await sp.tocar(pl.dataset.tocar); }
      const it = e.target.closest('[data-uri]'); if (!it) return;
      const uri = it.dataset.uri; msg('');
      if (/^spotify:(playlist|album):/.test(uri)) return abrirDetalhe(uri);
      await sp.tocar(uri);
    } catch (er) { falha(er); }
  }
  /* destaca (com o equalizador) o que está tocando agora */
  M.marcarTocando = function () {
    const j = $j(); if (!j) return; const s = SP().estado, t = s && s.track_window && s.track_window.current_track, ctx = s && s.context && s.context.uri;
    j.querySelectorAll('#mus-lista .mus-it, #mus-lista .mus-faixa').forEach(b => { const on = !!t && (b.dataset.uri === t.uri || (b.classList.contains('mus-it') && !!ctx && b.dataset.uri === ctx)); b.classList.toggle('tocando', on); b.classList.toggle('pausado', on && !!s.paused); });
  };
  /* fila "a seguir" (do próprio player do Spotify) */
  M.spoFila = function () {
    const j = $j(); const box = j && j.querySelector('#mus-fila'); if (!box) return; const s = SP().estado, tw = s && s.track_window;
    const li = (t, i) => '<button type="button" class="mus-faixa" data-prox="' + i + '"><span class="mus-n">' + (i + 1) + '</span><span class="mus-tx"><b>' + esc(t.name) + '</b><small>' + esc((t.artists || []).map(a => a.name).join(', ')) + '</small></span></button>';
    box.innerHTML = tw && tw.current_track ? '<div class="mus-sec">Tocando agora</div><div class="mus-linhas"><div class="mus-faixa agora"><span class="mus-n">♪</span><span class="mus-tx"><b>' + esc(tw.current_track.name) + '</b><small>' + esc((tw.current_track.artists || []).map(a => a.name).join(', ')) + '</small></span></div></div>' +
      '<div class="mus-sec">A seguir</div>' + ((tw.next_tracks || []).length ? '<div class="mus-linhas">' + tw.next_tracks.map(li).join('') + '</div><p class="dica" style="padding:6px 12px">Clique numa música para pular até ela.</p>' : '<p class="dica" style="padding:10px 12px">Nada na fila depois desta.</p>') : '<p class="dica" style="padding:10px 12px">Nada tocando. Escolha uma lista ou música na biblioteca.</p>';
  };
  /* player do Spotify: título, capa, botões e posição */
  M.atualizarPlayer = function () {
    const j = $j(); if (!j) return; const s = SP().estado, nome = j.querySelector('#mus-nome'); if (!nome) return;
    const t = s && s.track_window && s.track_window.current_track;
    nome.textContent = t ? t.name : 'Nada tocando'; j.querySelector('#mus-art').textContent = t ? (t.artists || []).map(a => a.name).join(', ') : 'Escolha uma lista ou música abaixo';
    const im = t && t.album && t.album.images && t.album.images[0];
    j.querySelector('#mus-capa').innerHTML = im ? '<img src="' + esc(im.url) + '" alt="">' : '<span aria-hidden="true">♪</span>';
    j.querySelector('#mus-bg').style.backgroundImage = im ? 'url("' + im.url.replace(/["\\()]/g, '') + '")' : '';
    j.querySelector('#mus-pl').classList.toggle('tocando', !!(s && !s.paused));
    j.querySelector('#mus-play').textContent = s && !s.paused ? '⏸' : '▶';
    const sh = j.querySelector('#mus-shuf'), rp = j.querySelector('#mus-rep'), md = j.querySelector('#mus-mudo'), mode = (s && s.repeat_mode) || 0;
    sh.setAttribute('aria-pressed', String(!!(s && s.shuffle))); rp.setAttribute('aria-pressed', String(mode > 0)); rp.textContent = mode === 2 ? '🔂' : '🔁';
    rp.title = mode === 0 ? 'Repetir: desligado (R)' : mode === 1 ? 'Repetir a lista (R)' : 'Repetir esta música (R)'; md.textContent = SP().mudo ? '🔇' : '🔉';
    const dur = s ? s.duration : 0, pos = s ? s.position : 0; M._base = { pos, em: Date.now(), tocando: !!(s && !s.paused), dur };
    j.querySelector('#mus-t1').textContent = fmt(dur); desenharPos(); M.marcarTocando(); if (M.sub.spotify === 'f') M.spoFila();
  };

  /* ---------- YOUTUBE ---------- */
  const SITES = { yt: 'https://www.youtube.com/', ytm: 'https://music.youtube.com/' };
  /* (com 'noopener' na lista de recursos o navegador devolve null MESMO quando abre: por isso o aviso de bloqueio errava. Abre normal e solta o vínculo na hora.) */
  M.abrirSite = function (qual) { let w = null; try { w = g.open(SITES[qual] || SITES.yt, '_blank', 'popup=yes,width=520,height=780'); } catch (e) { w = null; } if (w) { try { w.opener = null; } catch (e) { /* ok */ } msg(''); } else msg('O navegador bloqueou a janela. Libere pop-ups para este endereço.', 'er'); };
  const ytItem = (r, i) => '<div class="yt-row"><button type="button" class="mus-it yt-it" data-yt="' + i + '" data-id="' + esc(r.id) + '"><span class="mus-img yt-img">' + (r.img ? '<img src="' + esc(r.img) + '" alt="" loading="lazy">' : '<i aria-hidden="true">▶</i>') + '<span class="mus-eq" aria-hidden="true"><u></u><u></u><u></u></span></span><span class="mus-tx"><b>' + esc(r.titulo) + '</b><small>' + esc(r.canal) + '</small></span></button><button type="button" class="yt-add" data-yt-add="' + i + '" aria-label="Adicionar à fila" title="Adicionar à fila">＋</button></div>';
  function ytPainelChave() {
    const yt = YT();
    return '<div class="yt-chave"><h4>Ativar a busca no YouTube</h4><p class="dica">A busca usa uma chave <b>grátis</b> do Google (uma vez só). Sem ela você ainda pode colar o link de qualquer vídeo ou playlist.</p>' +
      '<ol class="mus-passos"><li>Abra <b>console.cloud.google.com</b>, crie um projeto e ative a <b>YouTube Data API v3</b>.</li><li>Em <b>Credenciais → Criar credenciais → Chave de API</b>, copie a chave.</li><li>Cole aqui:<div class="mus-red"><input id="yt-chave" class="filtro" placeholder="Chave de API" autocomplete="off" aria-label="Chave da API do YouTube" value="' + esc(yt.cfg.apiKey) + '"><button type="button" class="btn mini pri" id="yt-chave-ok">Salvar</button></div></li></ol>' +
      '<p class="dica">Passo a passo completo: <b>Ajustes → Manual → Tutorial: chave do YouTube</b>. A chave fica só neste aparelho.</p></div>';
  }
  const recentes = () => { const r = U.pref.ler('ytRec', []); return Array.isArray(r) ? r.filter(x => typeof x === 'string').slice(0, 6) : []; };
  function ytLista() {
    const j = $j(); const box = j && j.querySelector('#yt-lista'); if (!box) return;
    const yt = YT(), rec = recentes();
    if (M.ytRes.length) { box.innerHTML = '<div class="mus-sec">Resultados <small>(＋ põe na fila)</small></div><div class="mus-linhas">' + M.ytRes.map(ytItem).join('') + '</div>'; M.ytMarcar(); return; }
    box.innerHTML = (yt.cfg.apiKey ? '<p class="dica" style="padding:10px 12px">Busque uma música ou artista acima, ou cole o link de um vídeo ou playlist do YouTube.</p>' : ytPainelChave()) +
      (rec.length ? '<div class="mus-sec">Buscas recentes</div><div class="mus-chips">' + rec.map(r => '<button type="button" class="mus-chip" data-rec="' + esc(r) + '">' + esc(r) + '</button>').join('') + '</div>' : '');
  }
  M.ytFila = function () {
    const j = $j(); const box = j && j.querySelector('#yt-fila'); if (!box) return; const yt = YT();
    if (!yt.fila.length) { box.innerHTML = '<p class="dica" style="padding:10px 12px">' + (yt.modoLista ? 'Tocando uma playlist do próprio YouTube: use anterior/próxima.' : 'A fila está vazia. Busque e use ＋ para montar a sua lista.') + '</p>'; return; }
    box.innerHTML = '<div class="mus-sec">Fila <small>(' + yt.fila.length + ')</small><button type="button" class="lib" data-yt-limpar="1">limpar</button></div><div class="mus-linhas">' + yt.fila.map((r, i) => '<div class="yt-row"><button type="button" class="mus-it yt-it' + (i === yt.i ? ' tocando' : '') + '" data-ytq="' + i + '"><span class="mus-img yt-img">' + (r.img ? '<img src="' + esc(r.img) + '" alt="" loading="lazy">' : '<i aria-hidden="true">▶</i>') + '<span class="mus-eq" aria-hidden="true"><u></u><u></u><u></u></span></span><span class="mus-tx"><b>' + esc(r.titulo || 'Vídeo ' + (i + 1)) + '</b><small>' + esc(r.canal || '') + '</small></span></button>' + (i === yt.i ? '' : '<button type="button" class="yt-add" data-yt-rem="' + i + '" aria-label="Tirar da fila" title="Tirar da fila">✕</button>') + '</div>').join('') + '</div>';
  }
  M.ytMarcar = function () {
    const j = $j(); if (!j) return; const info = YT().info(), id = info && info.id;
    j.querySelectorAll('#yt-lista .yt-it').forEach(b => { const on = !!id && b.dataset.id === id; b.classList.toggle('tocando', on); b.classList.toggle('pausado', on && !info.tocando); });
  };
  async function ytComando(c, alvo) {
    const yt = YT(); if (!yt.player) { msg('Escolha um vídeo primeiro.', 'er'); return; }
    try { yt.controle(c); } catch (er) { msg('YouTube: ' + (er.message || er), 'er'); }
  }
  function telaYT() {
    const j = $j(); const box = j && j.querySelector('#mus-yt'); if (!box || M.ytMontado) return; M.ytMontado = true;
    box.innerHTML = '<div class="mus-app"><div class="mus-hero yt-hero" id="yt-pl"><div class="mus-bg" id="yt-bg"></div><div class="yt-video"><div id="yt-player"></div><div class="yt-vazio" id="yt-vazio"><span aria-hidden="true">▶</span><small>Escolha um vídeo abaixo</small></div></div>' +
      '<div class="mus-info"><b id="yt-nome">Nada tocando</b><small id="yt-canal">Busque uma música ou cole um link</small></div>' + ctl('yt', '<button type="button" class="peq vel" data-c="vel" id="yt-vel" aria-label="Velocidade" title="Velocidade">1×</button>') + '</div>' +
      subabas('yt', 'Buscar', 'Fila') +
      '<div id="yt-biblio"><div class="mus-busca"><input id="yt-busca" class="filtro" placeholder="Buscar no YouTube ou colar um link" autocomplete="off" aria-label="Buscar no YouTube"><button type="button" class="btn mini pri" id="yt-ok">Buscar</button></div>' +
      '<div class="mus-reais"><button type="button" class="btn mini" data-site="yt" title="Abre o YouTube de verdade numa janelinha (sua conta, Premium, pular anúncio)">↗ YouTube</button><button type="button" class="btn mini" data-site="ytm" title="Abre o YouTube Music de verdade numa janelinha">↗ YouTube Music</button></div>' +
      '<div class="mus-lista" id="yt-lista"></div><p class="dica yt-nota">Anúncios: no player daqui o YouTube decide quando mostrar e ninguém consegue pulá-los. Para pular, use os botões “↗ YouTube” (o site de verdade, na sua conta).</p></div>' +
      '<div id="yt-fila" class="mus-lista" hidden></div></div>';
    const yt = YT(), alvo = () => box.querySelector('#yt-player');
    const vol = box.querySelector('#yt-vol'); vol.value = Math.round(+(localStorage.getItem('hr:ytVol') || 0.7) * 100);
    vol.oninput = e => yt.controle('vol', e.target.value / 100);
    box.querySelector('#yt-pos').onchange = e => { const i = yt.info(); if (i && i.dur) yt.controle('pos', (e.target.value / 1000) * i.dur); };
    box.querySelector('#yt-pl .mus-ctl').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (b) ytComando(b.dataset.c); });
    box.querySelector('#yt-pl .mus-volrow').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (b) ytComando(b.dataset.c); });
    box.querySelectorAll('.mus-sub [data-sub]').forEach(b => { b.onclick = () => { M.sub.youtube = b.dataset.sub; pintarSub($j(), 'yt'); if (b.dataset.sub === 'f') M.ytFila(); }; });
    box.querySelectorAll('[data-site]').forEach(b => { b.onclick = () => M.abrirSite(b.dataset.site); });
    const falha = er => msg('YouTube: ' + (er.message || er), 'er');
    const buscarYT = async v => {
      const inp = box.querySelector('#yt-busca'); inp.value = v;
      const x = yt.analisar(v);
      if (x) { msg(''); inp.value = ''; try { await yt.tocarLink(alvo(), x); } catch (er) { falha(er); } return; }
      if (!yt.cfg.apiKey) { msg('Para buscar por nome ative a busca (chave grátis abaixo) ou cole o link do vídeo.', 'er'); ytLista(); return; }
      msg(''); box.querySelector('#yt-lista').innerHTML = '<p class="dica" style="padding:10px 12px">Buscando…</p>';
      try { M.ytRes = await yt.buscar(v); const r = [v, ...recentes().filter(z => z !== v)].slice(0, 6); U.pref.gravar('ytRec', r); if (!M.ytRes.length) { box.querySelector('#yt-lista').innerHTML = '<p class="dica" style="padding:10px 12px">Nada encontrado.</p>'; return; } ytLista(); } catch (er) { falha(er); M.ytRes = []; ytLista(); }
    };
    const ir = () => { const v = box.querySelector('#yt-busca').value.trim(); if (v) buscarYT(v); };
    box.querySelector('#yt-ok').onclick = ir; box.querySelector('#yt-busca').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ir(); } });
    box.querySelector('#yt-busca').addEventListener('input', e => { if (!e.target.value.trim() && M.ytRes.length) { M.ytRes = []; ytLista(); } });
    box.addEventListener('click', async e => {
      const rec = e.target.closest('[data-rec]'); if (rec) return buscarYT(rec.dataset.rec);
      const add = e.target.closest('[data-yt-add]'); if (add) { try { await yt.enfileirar(alvo(), M.ytRes[+add.dataset.ytAdd]); msg(''); if (M.sub.youtube === 'f') M.ytFila(); add.textContent = '✓'; setTimeout(() => { add.textContent = '＋'; }, 900); } catch (er) { falha(er); } return; }
      const it = e.target.closest('[data-yt]'); if (it) { try { msg(''); await yt.tocarFila(alvo(), M.ytRes, +it.dataset.yt); } catch (er) { falha(er); } return; }
      const q = e.target.closest('[data-ytq]'); if (q) { yt.irPara(+q.dataset.ytq); return; }
      const rm = e.target.closest('[data-yt-rem]'); if (rm) { yt.remover(+rm.dataset.ytRem); M.ytFila(); return; }
      if (e.target.closest('[data-yt-limpar]')) { yt.limpar(); M.ytFila(); return; }
      if (e.target.closest('#yt-chave-ok')) { await yt.definirChave(box.querySelector('#yt-chave').value); msg(yt.cfg.apiKey ? 'Chave guardada. Agora é só buscar.' : 'Cole a chave.', yt.cfg.apiKey ? 'ok' : 'er'); ytLista(); }
    });
    pintarSub(j, 'yt'); ytLista();
  }
  /* atualiza o cartão do YouTube (título, canal, capa, botões e a posição) */
  M.ytAtualizar = function () {
    const j = $j(); if (!j || !M.ytMontado) return; const yt = YT(), info = yt.info(), nome = j.querySelector('#yt-nome'); if (!nome) return;
    const pl = j.querySelector('#yt-pl'), vazio = j.querySelector('#yt-vazio');
    if (info && (info.id || info.titulo)) {
      nome.textContent = info.titulo || 'Carregando…'; j.querySelector('#yt-canal').textContent = yt.erro ? '⚠ ' + yt.erro : info.canal;
      if (vazio) vazio.hidden = true;
      { const u = info.id ? 'url("https://i.ytimg.com/vi/' + info.id.replace(/[^\w-]/g, '') + '/hqdefault.jpg")' : ''; j.querySelector('#yt-bg').style.backgroundImage = u; j.querySelector('.yt-video').style.backgroundImage = u; }   // (a miniatura também fica atrás do player: no modo simplificado é a thumb)
      j.querySelector('#yt-t1').textContent = fmt(info.dur * 1000);
      const r = j.querySelector('#yt-pos'), t0 = j.querySelector('#yt-t0'); if (r && r.ownerDocument.activeElement !== r) r.value = info.dur ? Math.round((info.pos / info.dur) * 1000) : 0; if (t0) t0.textContent = fmt(info.pos * 1000);
      pl.classList.toggle('tocando', info.tocando);
    }
    j.querySelector('#yt-play').textContent = info && info.tocando ? '⏸' : '▶';
    j.querySelector('#yt-shuf').setAttribute('aria-pressed', String(yt.aleatorio));
    const rp = j.querySelector('#yt-rep'); rp.setAttribute('aria-pressed', String(yt.repetir !== 'off')); rp.textContent = yt.repetir === 'uma' ? '🔂' : '🔁'; rp.title = yt.repetir === 'off' ? 'Repetir: desligado (R)' : yt.repetir === 'todas' ? 'Repetir a fila (R)' : 'Repetir este vídeo (R)';
    j.querySelector('#yt-mudo').textContent = yt.mudo ? '🔇' : '🔉'; j.querySelector('#yt-vel').textContent = (yt.vel === 1 ? '1' : String(yt.vel).replace('.', ',')) + '×';
    M.ytMarcar(); if (M.sub.youtube === 'f') M.ytFila();
  };
  /* a janela mudou de documento (foi para a 2ª tela ou voltou): o iframe do YouTube recarrega ao trocar de documento, então o player é recriado do mesmo ponto */
  M.ytRecriar = async function () {
    const j = $j(), yt = YT(); if (!j || !yt || !yt.player) return;
    const v = j.querySelector('.yt-video'); if (!v) return;
    const info = yt.info(); try { yt.player.destroy(); } catch (e) { /* ok */ }
    yt.player = null; yt.pronto = false; v.querySelectorAll('iframe,#yt-player').forEach(x => x.remove());
    const d = v.ownerDocument.createElement('div'); d.id = 'yt-player'; v.insertBefore(d, v.firstChild);
    if (info && info.id) { try { await yt.recriar(d, info); } catch (e) { msg('YouTube: ' + (e.message || e), 'er'); } }
  };
  /* ✕ = FECHAR DE VEZ: para a música (Spotify e YouTube) e esconde a janela. Ctrl+P / botão ♪ só ESCONDEM (minimizam): a música continua tocando. */
  M.encerrar = function () {
    const sp = SP(), yt = YT();
    try { const s = sp.estado; if (sp.player && s && !s.paused) { if (typeof sp.player.pause === 'function') sp.player.pause(); else sp.player.togglePlay(); } } catch (e) { /* ok */ }
    try { if (yt.player && yt.estado !== -1) { if (typeof yt.player.stopVideo === 'function') yt.player.stopVideo(); else yt.player.pauseVideo(); } } catch (e) { /* ok */ }
    RT.A.janVer('mus', false); M.marcarBotao();
  };
  /* o botão ♪ do app avisa que a música está tocando com a janela escondida (um pontinho que pulsa) */
  M.marcarBotao = function () {
    const b = U.$('#bt-ver-mus'); if (!b) return; const sp = SP(), yt = YT(), j = $j();
    const toca = !!((sp.estado && !sp.estado.paused) || (yt && yt.estado === 1)), escondida = !j || j.hidden;
    b.classList.toggle('tocando', toca && escondida); b.title = toca && escondida ? 'Tocando agora (janela escondida): clique ou Ctrl+P para mostrar. Para fechar de vez, use o ✕ da janela.' : 'Música: player completo de Spotify e YouTube (Ctrl+P mostra e esconde; a música continua tocando)';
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
    if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '') && !M._avisoCel) { M._avisoCel = true; msg('No celular ou tablet o Spotify não toca dentro do navegador (regra do Spotify): use o aplicativo do Spotify, ou a aba YouTube.', 'er'); }
    const modo = !sp.cfg.clientId ? 'preparo' : !sp.conectado() ? 'conectar' : 'app';
    if (modo !== M.modo || !corpo.firstChild) { M.modo = modo; (modo === 'preparo' ? telaPreparo : modo === 'conectar' ? telaConectar : telaApp)(corpo); if (sp.erro) msg(sp.erro, 'er'); }
    else if (modo === 'app') M.atualizarPlayer();
    if (sp.erro && modo !== 'app') msg(sp.erro, 'er');
  };
  M.tick = function () { M.marcarBotao(); desenharPos(); if (M.ytMontado && M.fonte() === 'youtube') M.ytAtualizar(); };
  /* atalhos dentro da janela (fora de campos de texto) */
  function atalhos(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT|A)$/.test(e.target.tagName) && !(e.target.type === 'range' && false)) return;
    if (e.target.tagName === 'INPUT') return;
    const yt = M.fonte() === 'youtube', k = e.key.length === 1 ? e.key.toLowerCase() : e.key, sp = SP();
    const run = c => { e.preventDefault(); if (yt) { if (YT().player) ytComando(c); } else if (sp.player) spoComando(c); };
    if (e.code === 'Space' && e.target.tagName !== 'BUTTON') return run('play');
    if (k === 'n') return run('prox'); if (k === 'b') return run('ant'); if (k === 's') return run('aleatorio'); if (k === 'r') return run('rep'); if (k === 'm') return run('mudo');
    if (k === 'ArrowRight' || k === 'ArrowLeft') {
      const d = k === 'ArrowRight' ? 5 : -5; e.preventDefault();
      if (yt) { if (YT().player) YT().controle('rel', d); } else if (sp.estado) sp.controle('pos', Math.max(0, Math.min(sp.estado.duration, sp.estado.position + d * 1000)));
    }
    if (k === 'ArrowUp' || k === 'ArrowDown') {
      const j = $j(), r = j && j.querySelector(yt ? '#yt-vol' : '#mus-vol'); if (!r) return; e.preventDefault();
      r.value = Math.max(0, Math.min(100, +r.value + (k === 'ArrowUp' ? 5 : -5))); r.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
  M.ligar = function () {
    const jan = document.getElementById('jan-musica'); if (!jan) return;
    jan.addEventListener('click', e => {
      if (e.target.closest('[data-mus-fechar]')) { M.encerrar(); return; }
      const b = e.target.closest('.mus-abas [data-fonte]'); if (b) M.escolher(b.dataset.fonte);
    });
    jan.addEventListener('keydown', atalhos);
    RT.spo.aoMudar = () => { const j = $j(); if (j && !j.hidden) { M.render(); if (SP().erro && M.modo === 'app') msg(SP().erro, 'er'); } };
    if (RT.yt) RT.yt.aoMudar = () => { const j = $j(); if (j && !j.hidden) M.ytAtualizar(); };
    if (!M.timer) M.timer = setInterval(M.tick, 500);
  };
})(typeof window !== 'undefined' ? window : globalThis);
