/* Health Log. · YOUTUBE dentro da janela ♪ Música: player do YouTube (IFrame Player API, com os botões do Health Log), fila e busca.
   A busca usa a SUA chave grátis da API do YouTube (Google Cloud → YouTube Data API v3): sem chave dá para colar o link de um vídeo/playlist.
   A chave fica só neste aparelho (banco local, meta `youtube`): nunca em operação, cópia de segurança, arquivo baixado ou Git.
   Anúncios: o player incorporado mostra os anúncios do YouTube e nenhum aplicativo pode pulá-los (para isso use o botão "YouTube" da janela,
   que abre o site de verdade numa janelinha, já na sua conta). */
(function (g) {
  'use strict';
  const RT = (g.RT = g.RT || {});
  const YT = RT.yt = { cfg: { apiKey: '' }, player: null, pronto: false, fila: [], i: -1, modoLista: false, aleatorio: false, repetir: 'off', vel: 1, mudo: false, estado: -1, erro: '', aoMudar: null, apiP: null };
  const avisar = () => { try { YT.aoMudar && YT.aoMudar(); } catch (e) { console.error(e); } };
  const guardar = () => RT.DB.put('meta', { k: 'youtube', v: YT.cfg }).catch(() => { /* só perde a chave */ });
  YT.carregar = async function () { try { const r = await RT.DB.get('meta', 'youtube'); if (r && r.v) YT.cfg = Object.assign(YT.cfg, r.v); } catch (e) { /* sem chave guardada */ } };
  YT.definirChave = async function (k) { YT.cfg.apiKey = String(k || '').trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80); await guardar(); avisar(); };

  /* link do YouTube -> { v: id do vídeo, l: id da playlist } */
  YT.analisar = function (txt) {
    const t = String(txt || '').trim(); if (!t || /\s/.test(t)) return null;
    let u, v = null, l = null;
    try { u = new URL(/^https?:\/\//i.test(t) ? t : 'https://' + t); } catch (e) { return null; }
    const h = u.hostname.replace(/^(www|m|music)\./, '');
    if (h === 'youtu.be') v = u.pathname.slice(1).split('/')[0];
    else if (h === 'youtube.com' || h === 'youtube-nocookie.com') {
      v = u.searchParams.get('v'); const mm = /^\/(?:embed|shorts|live|v)\/([\w-]{11})/.exec(u.pathname); if (!v && mm) v = mm[1];
      l = u.searchParams.get('list');
    } else return null;
    if (v && !/^[\w-]{11}$/.test(v)) v = null;
    if (l && !/^[\w-]{10,60}$/.test(l)) l = null;
    return v || l ? { v, l } : null;
  };
  const dec = s => { const d = document.createElement('textarea'); d.innerHTML = String(s || ''); return d.value; };
  /* traduz o erro da API do Google para o que fazer (a causa mais comum é a chave restrita ao site errado ou a API não ativada) */
  YT.explicarErro = function (status, j) {
    const e = (j && j.error) || {}, msg = String(e.message || '').replace(/<[^>]+>/g, '').slice(0, 200), det = (e.details || []).map(d => d && d.reason).filter(Boolean), err = (e.errors || []).map(d => d && d.reason).filter(Boolean), cod = [...det, ...err].join(' ');
    const fim = msg ? ' [Google: ' + msg + ']' : ' [erro ' + status + ']';
    if (/REFERRER_BLOCKED|ipRefererBlocked/i.test(cod) || /referer/i.test(msg)) return 'a chave está restrita a outro site. No Google Cloud (Credenciais → sua chave → Restrições de aplicativo) adicione https://thekingtiago4-bot.github.io/* ou escolha "Nenhuma" para testar.' + fim;
    if (/SERVICE_DISABLED|accessNotConfigured/i.test(cod) || /has not been used|is disabled/i.test(msg)) return 'a YouTube Data API v3 não está ativada no projeto dessa chave. Em APIs e serviços → Biblioteca, procure por YouTube Data API v3 e clique em Ativar.' + fim;
    if (/API_KEY_SERVICE_BLOCKED/i.test(cod) || /are blocked/i.test(msg)) return 'a chave não tem permissão para a YouTube Data API v3. Em Restrições de API, marque YouTube Data API v3 (ou deixe sem restrição).' + fim;
    if (/API_KEY_INVALID|keyInvalid/i.test(cod) || /API key not valid/i.test(msg)) return 'a chave está errada ou foi apagada. Copie de novo no Google Cloud e cole em Salvar.' + fim;
    if (/quotaExceeded|rateLimitExceeded|dailyLimitExceeded/i.test(cod)) return 'a cota grátis de hoje acabou (cerca de 100 buscas por dia). Volte amanhã; colar link continua funcionando.' + fim;
    if (status === 400) return 'o Google recusou o pedido.' + fim;
    return (status === 403 ? 'o Google recusou a chave.' : 'erro ao buscar no YouTube.') + fim;
  };
  YT.buscar = async function (q) {
    if (!YT.cfg.apiKey) throw new Error('sem chave');
    let r;
    const ac = new AbortController(), to = setTimeout(() => ac.abort(), 15000);   // não fica "Buscando…" para sempre
    try { r = await fetch('https://www.googleapis.com/youtube/v3/search?' + new URLSearchParams({ part: 'snippet', type: 'video', maxResults: '15', videoEmbeddable: 'true', q, key: YT.cfg.apiKey }), { redirect: 'error', signal: ac.signal }); clearTimeout(to); }
    catch (e) { clearTimeout(to); throw new Error(ac.signal.aborted ? 'a busca demorou demais (mais de 15 s): confira a internet e tente de novo' : 'o navegador não conseguiu falar com googleapis.com (rede, antivírus, VPN ou bloqueador de anúncios barrando esse endereço)'); }
    let j = null; try { j = await r.json(); } catch (e) { /* sem corpo */ }
    if (!r.ok) throw new Error(YT.explicarErro(r.status, j));
    return (j.items || []).filter(it => it && it.id && it.id.videoId).map(it => ({ id: it.id.videoId, titulo: dec(it.snippet.title), canal: dec(it.snippet.channelTitle), img: (it.snippet.thumbnails && ((it.snippet.thumbnails.medium || it.snippet.thumbnails.default) || {}).url) || '' }));
  };

  /* ---------- player ---------- */
  YT.carregarApi = () => YT.apiP || (YT.apiP = new Promise((ok, er) => {
    if (g.YT && g.YT.Player) return ok();
    const ant = g.onYouTubeIframeAPIReady; g.onYouTubeIframeAPIReady = () => { try { ant && ant(); } catch (e) { /* ok */ } ok(); };
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.async = true;
    s.onerror = () => { YT.apiP = null; er(new Error('não consegui carregar o player do YouTube (internet ou bloqueio)')); };
    document.head.appendChild(s);
  }));
  /* cria o player dentro de `el` (só uma vez) e devolve quando estiver pronto */
  YT.garantir = async function (el) {
    if (YT.player) return YT.player;
    await YT.carregarApi();
    return new Promise((ok, er) => {
      try {
        YT.player = new g.YT.Player(el, {
          host: 'https://www.youtube-nocookie.com', width: '100%', height: '100%',
          playerVars: { playsinline: 1, rel: 0, modestbranding: 1, enablejsapi: 1, origin: g.location.origin },
          events: {
            onReady: () => { YT.pronto = true; try { YT.player.setVolume(Math.round(+(localStorage.getItem('hr:ytVol') || 0.7) * 100)); } catch (e) { /* ok */ } ok(YT.player); },
            onStateChange: e => { YT.estado = e.data; if (e.data === 1 && YT.simples) { try { YT.player.setPlaybackQuality('small'); } catch (er) { /* ok */ } } if (e.data === 0) YT.terminou(); avisar(); },
            onError: e => { YT.erro = ({ 2: 'link inválido', 5: 'este vídeo não toca no player incorporado', 100: 'vídeo removido ou privado', 101: 'o dono do vídeo não deixa tocar fora do YouTube', 150: 'o dono do vídeo não deixa tocar fora do YouTube' })[e.data] || ('erro ' + e.data); avisar(); if (YT.fila.length > 1 && YT.i < YT.fila.length - 1) setTimeout(() => YT.proximo(true), 1200); }
          }
        });
      } catch (e) { er(e); }
    });
  };
  YT.tocarFila = async function (el, fila, i) {
    const p = await YT.garantir(el); YT.fila = fila; YT.i = i; YT.modoLista = false; YT.erro = '';
    p.loadVideoById(fila[i].id); avisar();
  };
  YT.tocarLink = async function (el, x) {
    const p = await YT.garantir(el); YT.erro = '';
    if (x.l && !x.v) { YT.fila = []; YT.i = -1; YT.modoLista = true; p.loadPlaylist({ listType: 'playlist', list: x.l }); }
    else if (x.l) { YT.fila = [{ id: x.v, titulo: '', canal: '' }]; YT.i = 0; YT.modoLista = true; p.loadPlaylist({ listType: 'playlist', list: x.l, index: 0 }); p.loadVideoById(x.v); }
    else { YT.fila = [{ id: x.v, titulo: '', canal: '' }]; YT.i = 0; YT.modoLista = false; p.loadVideoById(x.v); }
    avisar();
  };
  /* recria o player no mesmo vídeo e ponto (depois de a janela mudar de documento) */
  YT.recriar = async function (el, info) {
    const p = await YT.garantir(el);
    p.loadVideoById({ videoId: info.id, startSeconds: Math.floor(info.pos || 0) });
    if (!info.tocando) setTimeout(() => { try { p.pauseVideo(); } catch (e) { /* ok */ } }, 700);
  };
  /* o vídeo acabou: repetir um, próximo da fila (aleatório se ligado), recomeçar a fila ou parar */
  YT.terminou = function () {
    const p = YT.player; if (!p) return;
    if (YT.modoLista) return;   // playlist do próprio YouTube: ele passa para o próximo sozinho
    if (YT.repetir === 'uma') { p.seekTo(0, true); p.playVideo(); return; }
    YT.proximo(true);
  };
  YT.proximo = function (auto) {
    const p = YT.player; if (!p) return;
    if (YT.modoLista) { p.nextVideo(); return; }
    if (!YT.fila.length) return;
    let n;
    if (YT.aleatorio && YT.fila.length > 1) { do { n = Math.floor(Math.random() * YT.fila.length); } while (n === YT.i); }
    else if (YT.i < YT.fila.length - 1) n = YT.i + 1;
    else if (YT.repetir === 'todas') n = 0;
    else { if (!auto) p.seekTo(0, true); return; }
    YT.i = n; p.loadVideoById(YT.fila[n].id); YT.erro = ''; avisar();
  };
  YT.anterior = function () {
    const p = YT.player; if (!p) return;
    if (YT.modoLista) { p.previousVideo(); return; }
    if ((p.getCurrentTime && p.getCurrentTime() > 4) || YT.i <= 0) { p.seekTo(0, true); return; }
    YT.i--; p.loadVideoById(YT.fila[YT.i].id); YT.erro = ''; avisar();
  };
  /* fila: ＋ coloca no fim (e começa a tocar se não havia nada), ✕ tira, limpar esvazia (menos o que toca) */
  YT.enfileirar = async function (el, item) {
    if (!YT.fila.length || !YT.player) { await YT.tocarFila(el, [item], 0); return; }
    if (!YT.fila.some(x => x.id === item.id)) YT.fila.push(item); avisar();
  };
  YT.remover = function (k) {
    if (k < 0 || k >= YT.fila.length || k === YT.i) return;
    YT.fila.splice(k, 1); if (k < YT.i) YT.i--; avisar();
  };
  YT.limpar = function () { if (YT.i >= 0 && YT.fila[YT.i]) { YT.fila = [YT.fila[YT.i]]; YT.i = 0; } else { YT.fila = []; YT.i = -1; } avisar(); };
  YT.irPara = function (k) { const p = YT.player; if (!p || !YT.fila[k]) return; YT.modoLista = false; YT.i = k; YT.erro = ''; p.loadVideoById(YT.fila[k].id); avisar(); };
  YT.controle = function (acao, v) {
    const p = YT.player; if (!p) return;
    if (acao === 'play') return YT.estado === 1 || YT.estado === 3 ? p.pauseVideo() : p.playVideo();
    if (acao === 'pausar') return p.pauseVideo();
    if (acao === 'prox') return YT.proximo(false);
    if (acao === 'ant') return YT.anterior();
    if (acao === 'vol') { try { localStorage.setItem('hr:ytVol', String(v)); } catch (e) { /* ok */ } return p.setVolume(Math.round(v * 100)); }
    if (acao === 'pos') return p.seekTo(v, true);
    if (acao === 'aleatorio') { YT.aleatorio = !YT.aleatorio; avisar(); return; }
    if (acao === 'rep') { YT.repetir = YT.repetir === 'off' ? 'todas' : YT.repetir === 'todas' ? 'uma' : 'off'; avisar(); return; }
    if (acao === 'vel') { const L = [0.75, 1, 1.25, 1.5, 2], k = L.indexOf(YT.vel); YT.vel = L[(k + 1) % L.length]; try { p.setPlaybackRate(YT.vel); } catch (e) { /* ok */ } avisar(); return; }
    if (acao === 'mudo') { YT.mudo = !YT.mudo; try { if (YT.mudo) p.mute(); else p.unMute(); } catch (e) { /* ok */ } avisar(); return; }
    if (acao === 'rel') { const i = YT.info(); if (i) p.seekTo(Math.max(0, Math.min(i.dur || 1e9, i.pos + v)), true); return; }
  };
  /* o que está tocando agora (título/canal vêm da busca ou do próprio player) */
  YT.info = function () {
    const p = YT.player; if (!p || !YT.pronto) return null;
    let d = {}; try { d = p.getVideoData() || {}; } catch (e) { /* ok */ }
    const f = YT.fila[YT.i] || {};
    let pos = 0, dur = 0; try { pos = p.getCurrentTime() || 0; dur = p.getDuration() || 0; } catch (e) { /* ok */ }
    return { titulo: f.titulo || d.title || '', canal: f.canal || d.author || '', id: f.id || d.video_id || '', pos, dur, tocando: YT.estado === 1 || YT.estado === 3 };
  };
})(typeof window !== 'undefined' ? window : globalThis);
