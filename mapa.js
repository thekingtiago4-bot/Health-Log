/* Health Route · mapa leve em canvas.
   Fundo = contorno dos municípios (data/malha.json, o mesmo do Health Search): funciona sem internet e sem
   "tiles" carregando aos pedaços — por isso não pisca nem trava. Cada cidade é UM marcador na sede
   municipal (IBGE); os pontinhos dos clientes ficam em volta do marcador. NÃO são o endereço real do cliente
   (não temos coordenada de endereço e não inventamos). */
(function (g) {
  'use strict';
  const RT = (g.RT = g.RT || {});
  const KMIN = 10, KMAX = 9000, K_PONTOS = 240, R_MARC = 12, K_ENDER = 900, K_ROTULO_END = 16000;
  /* Mercator (a mesma das peças do OpenStreetMap): x = longitude em graus; y = -mercator(latitude) em graus.
     Assim a peça z/x/y ocupa exatamente 360/2^z em cada eixo e o fundo de estradas encaixa nos contornos. */
  const RAD = Math.PI / 180;
  const X = lon => lon, Y = lat => -(Math.log(Math.tan(Math.PI / 4 + lat * RAD / 2)) / RAD);

  class Mapa {
    constructor(el, cb, opts) {
      this.el = el; this.cb = cb || {}; this.semBase = !!(opts && opts.semBase); this.tipoFundo = (opts && opts.fundo) || null;
      this.baseEl = document.createElement('div'); this.baseEl.className = 'mapa-base'; if (this.semBase) this.baseEl.style.display = 'none'; el.insertBefore(this.baseEl, el.firstChild);
      this.cv = document.createElement('canvas');
      this.cv.className = 'mapa-cv';
      this.cv.setAttribute('role', 'img');
      this.cv.setAttribute('aria-label', 'Mapa das cidades da operação');
      el.insertBefore(this.cv, el.firstChild); /* canvas por baixo das janelas flutuantes */
      this.ctx = this.cv.getContext('2d');
      this.v = { cx: X(-47), cy: Y(-22), k: 80 };
      this.W = 0; this.H = 0; this.dpr = 1;
      this.cidades = []; this.porChave = new Map(); this.rotas = []; this.todas = []; this.pausado = false;
      this.realce = 'suave'; this.estradas = !this.semBase; this.fundoMl = null; this.fundoOk = false;
      this.pernas = new Map(); this.viasLigadas = true;
      this.ativo = null; this.base = null; this.mostrarBase = true; this.baseLinha = true; this.retornoLinha = false; this.fase = 0; this._ult = 0;
      this.animarRotas = !(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
      this.bg = document.createElement('canvas'); this.bctx = this.bg.getContext('2d'); this._bgSujo = true;
      this.sel = null; this.hover = null; this.busca = null;
      this.poli = new Map(); this.estados = []; this.malhaOk = false;
      this.sujo = true; this.anim = null;
      this.ponteiros = new Map();
      this._cores = null;
      this._ligar();
      this.ro = new ResizeObserver(() => this.redimensionar());
      this.ro.observe(el);
      this.redimensionar();
      this._loop = this._loop.bind(this);
      this._raf = requestAnimationFrame(this._loop);
      setTimeout(() => this._iniciarFundo(), 0);
    }

    /* ---------- dados ---------- */
    async carregarMalha(url) {
      try {
        const r = await fetch(url);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const j = await r.json();
        const q = j.q || 1000;
        const montar = ring => {
          const p = new Path2D(); let x = ring[0] / q, y = ring[1] / q;
          let x0 = x, x1 = x, y0 = y, y1 = y;
          p.moveTo(X(x), Y(y));
          for (let i = 2; i + 1 < ring.length; i += 2) {
            x += ring[i] / q; y += ring[i + 1] / q;
            p.lineTo(X(x), Y(y));
            if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
          }
          p.closePath();
          return { p, b: [X(x0), Y(y1), X(x1), Y(y0)] };
        };
        for (const code in j.m) {
          const partes = j.m[code].map(montar);
          const path = new Path2D(); const b = [1e9, 1e9, -1e9, -1e9];
          for (const pt of partes) {
            path.addPath(pt.p);
            b[0] = Math.min(b[0], pt.b[0]); b[1] = Math.min(b[1], pt.b[1]); b[2] = Math.max(b[2], pt.b[2]); b[3] = Math.max(b[3], pt.b[3]);
          }
          this.poli.set(code, { path, b });
        }
        for (const uf in j.e) {
          const path = new Path2D();
          for (const ring of j.e[uf]) path.addPath(montar(ring).p);
          this.estados.push(path);
        }
        this.malhaOk = true;
      } catch (e) {
        this.malhaOk = false;
        console.warn('malha não carregou — o mapa segue só com os marcadores:', e);
      }
      this.sujo = true;
    }

    /* cidades: [{key,nome,uf,lat,lon,code,estado,cores:[{cor,frac}],clientes:[{cor,parcial}],notas}] */
    setCidades(lista) {
      this._bgSujo = true;
      this.cidades = lista.filter(c => c.lat != null);
      this.porChave = new Map(this.cidades.map(c => [c.key, c]));
      this._verif = this.cidades.some(c => c.verificar || c.reent === 2);
      this.sujo = true;
    }
    setSelecionada(k) { this.sel = k; this._bgSujo = this.sujo = true; }
    /* cidade achada na busca que NÃO tem nota hoje: anel + nome em cinza no lugar dela (some ao abrir outra cidade ou com Esc) */
    setBusca(b) { this.busca = b && Number.isFinite(b.lat) && Number.isFinite(b.lon) ? { nome: String(b.nome || ''), lat: b.lat, lon: b.lon } : null; this.sujo = true; }
    centrarEmPonto(lat, lon, kMin) { this._ir({ cx: X(lon), cy: Y(lat), k: Math.max(this.v.k, kMin || 0) }, true); }
    /* rotas: [{id, cor, pontos:[{key, n}]}] — linhas tracejadas na ordem das paradas */
    setRotas(r) { this.rotas = r || []; this._lanesSujo = true; this.sujo = true; }
    /* municípios sem entrega (só para mostrar o nome): [{code, nome, lat, lon}] */
    setSimples(v) { v = !!v; if (v === this.simples) return; this.simples = v; this._bgSujo = this.sujo = true; }
    setLimpo(v) { v = !!v; if (v === this.limpo) return; this.limpo = v; this.sujo = true; }   // visual LIMPO (rota pronta): sem cidade pintada, rotas dos outros veículos bem fracas, nomes só do que importa   // visual simplificado: só as bolinhas e os caminhos (cidades sem destaque)
    setFeriados(f) { this.feriados = f || new Map(); this._bgSujo = this.sujo = true; }   // code -> {hoje}: municípios em feriado (pintados de vermelho mesmo sem nota)
    setTodas(t) { this.todas = t || []; this.todasPorCod = new Map(this.todas.map(x => [x.code, x])); this.sujo = true; }
    /* modo geolocalização: pinta os municípios por região. g = {cor: Map(código -> cor css), sel: código} */
    setGeo(g) { this.geo = g; this.sujo = true; }
    setPoligonosDe(outro) { this.poli = outro.poli; this.estados = outro.estados; this.malhaOk = outro.malhaOk; this.sujo = true; }
    /* trecho de rodovia já calculado: coords = [[lon,lat],...]; guarda também em coordenadas do mapa (para desenhar rápido) */
    setPerna(chave, p) {
      if (!p || !p.coords) { this.pernas.delete(chave); return; }
      p = { ...p, coords: Mapa.limparPontas(p.coords) };
      const n = p.coords.length, w = new Float64Array(n * 2); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (let i = 0; i < n; i++) { const x = X(p.coords[i][0]), y = Y(p.coords[i][1]); w[2 * i] = x; w[2 * i + 1] = y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      this.pernas.set(chave, { w, b: [x0, y0, x1, y1], km: p.km, min: p.min, refs: p.refs || [], ped: (p.pedagios || []).map(q => ({ x: X(q.lon), y: Y(q.lat), n: q.n, km: q.km })) }); this._lanesSujo = true; this.sujo = true;
    }
    /* tira os "laços" e as voltas em U que a estrada faz colados nas pontas do trecho (a cidade fica no meio da malha urbana e o roteador
       entra, dá a volta e sai): onde o caminho volta para perto de onde já esteve, num pedaço curto, liga direto. Só mexe nos primeiros/últimos 12 km. */
    static limparPontas(co) {
      const n = co.length; if (n < 5) return co;
      const KM = 0.0095, MAXL = 4 * KM, MINL = 0.12 * KM, PONTA = 12 * KM;
      const px = i => co[i][0], py = i => Y(co[i][1]);
      const seg = new Float64Array(n); let tot = 0; for (let i = 1; i < n; i++) { seg[i] = Math.hypot(px(i) - px(i - 1), py(i) - py(i - 1)); tot += seg[i]; }
      const cum = new Float64Array(n); for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + seg[i];
      const out = [co[0]]; let i = 0;
      while (i < n - 1) {
        let achou = -1, len = 0;
        if (cum[i] < PONTA || tot - cum[i] < PONTA) for (let j = i + 1; j < n && j <= i + 80; j++) { len += seg[j]; if (len > MAXL) break; if (j >= i + 2 && len >= MINL && Math.hypot(px(i) - px(j), py(i) - py(j)) <= 0.22 * len) achou = j; }
        i = achou > 0 ? achou : i + 1; out.push(co[i]);
      }
      return Mapa._alisar(out, KM);
    }
    /* só DESENHO (o km vem do roteador e não muda): perto das cidades o caminho vira poucas retas (as ruinhas da cidade somem),
       no resto da estrada tira só o excesso de pontinhos. Nas pontas (12 km) tolerância grande; no meio, pequena. */
    static _alisar(co, KM) {
      const n = co.length; if (n < 4) return co;
      const px = i => co[i][0], py = i => Y(co[i][1]);
      const cum = new Float64Array(n); for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(px(i) - px(i - 1), py(i) - py(i - 1));
      const tot = cum[n - 1], ZONA = 12 * KM, COLAR = 3.5 * KM;
      const eps = i => { const d = Math.min(cum[i], tot - cum[i]); return d < COLAR ? 1.1 * KM : d < ZONA ? 0.45 * KM : 0.06 * KM; };
      const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
      const pilha = [[0, n - 1]];
      while (pilha.length) {
        const [s, e] = pilha.pop(); if (e <= s + 1) continue;
        const x1 = px(s), y1 = py(s), dx = px(e) - x1, dy = py(e) - y1, L = Math.hypot(dx, dy) || 1e-12;
        let mx = -1, mi = -1;
        for (let i = s + 1; i < e; i++) { const d = Math.abs(dy * (px(i) - x1) - dx * (py(i) - y1)) / L; const lim = eps(i); const r = d / lim; if (r > mx) { mx = r; mi = i; } }
        if (mx > 1) { keep[mi] = 1; pilha.push([s, mi], [mi, e]); }
      }
      const out = []; for (let i = 0; i < n; i++) if (keep[i]) out.push(co[i]);
      return out;
    }
    setVias(v) { this.viasLigadas = !!v; this._lanesSujo = true; this.sujo = true; }
    setAtivo(id) { if (id !== this.ativo) { this.ativo = id; this.sujo = true; } }
    setBase(b) { this.base = b && b.lat != null ? b : null; this._lanesSujo = true; this.sujo = true; }
    setRetornoLinha(v) { v = !!v; if (v === this.retornoLinha) return; this.retornoLinha = v; this._lanesSujo = true; this.sujo = true; }   // true = desenha também a volta (última cidade → base)
    setBaseLinha(v) { v = v !== false; if (v === this.baseLinha) return; this.baseLinha = v; this._lanesSujo = true; this.sujo = true; }   // false = o tracejado base → 1ª cidade fica invisível (continua existindo e somando no KM)
    setMostrarBase(v) { this.mostrarBase = !!v; this._lanesSujo = true; this.sujo = true; }
    setRealce(v) { this.realce = v; this._bgSujo = this.sujo = true; }
    setEstradas(v) { this.estradas = !!v && !this.semBase; this.baseEl.style.display = (this.estradas && !this.lf) ? '' : 'none'; if (this.estradas) { this._iniciarFundo(); this._ultSync = null; } this._bgSujo = this.sujo = true; }
    /* troca o mapa de fundo: nosso estilo rodoviário (null) ou mapa de ruas completo, com nomes e sinais ("arcgis") */
    setTipoFundo(t) { t = t || null; if (t === this.tipoFundo) return; this.tipoFundo = t; if (this.fundoMl) RT.fundo.trocarTema(this.fundoMl, this._paleta().escuro, t).catch(e => console.warn(e)); this._bgSujo = this.sujo = true; }
    setPedagio(v) { this.mostrarPedagio = !!v; this.sujo = true; this._bgSujo = true; }
    setPausado(v) { this.pausado = !!v; if (!v) { this.redimensionar(); this.sujo = true; } }
    marcar() { this.sujo = true; }
    temaMudou() { this._cores = null; this._lfTema(); if (this.fundoMl) RT.fundo.trocarTema(this.fundoMl, this._paleta().escuro, this.tipoFundo).catch(e => console.warn(e)); this._bgSujo = this.sujo = true; }


    /* ---------- motor Leaflet (opcional): o Leaflet cuida dos mapas, gestos, zoom e controles; o canvas
       continua desenhando cidades, rotas, marcas e nomes POR CIMA (sem receber toque) ---------- */
    setMotor(m) {
      m = m === 'leaflet' ? 'leaflet' : 'canvas';
      if (m === this.motor || this.semBase) return;
      this.motor = m;
      if (m === 'leaflet') this._ligarLeaflet(); else this._desligarLeaflet();
    }
    _ligarLeaflet() {
      if (this.lf || !g.L) { if (!g.L) { this.motor = 'canvas'; console.warn('Leaflet não carregou'); } return; }
      const L = g.L, el = document.createElement('div'); el.className = 'mapa-lf'; this.lfEl = el;
      this.el.insertBefore(el, this.baseEl.nextSibling);
      this.baseEl.style.display = 'none'; this.cv.classList.add('lf'); this.cv.style.cursor = '';
      const { cx, cy, k } = this.v;
      const lf = this.lf = L.map(el, { zoomControl: false, attributionControl: false, zoomAnimation: false, fadeAnimation: false, markerZoomAnimation: false, zoomSnap: 0, zoomDelta: 0.5, wheelPxPerZoomLevel: 90, minZoom: 4, maxZoom: 17, worldCopyJump: false, inertia: true, keyboard: false, boxZoom: false,
        center: [this._lat(cy), cx], zoom: Math.log2(360 * k / 256) });
      const opc = { maxNativeZoom: 17, maxZoom: 17, updateWhenZooming: false, keepBuffer: 3 };   // tema escuro = World Street Map (escurecido por filtro); tema CLARO = World Topo Map (verde, relevo, estradas com número)
      this.lfRuas = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', opc);
      this.lfTopo = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', opc);
      L.control.attribution({ position: 'bottomright', prefix: false }).addAttribution('Mapa: Esri, HERE, Garmin, © OpenStreetMap').addTo(lf);
      L.control.scale({ position: 'bottomright', imperial: false, maxWidth: 110 }).addTo(lf);
      this._lfTema();
      const ler = () => { const c = lf.getCenter(), z = lf.getZoom(); this.v = { cx: c.lng, cy: Y(c.lat), k: 256 * Math.pow(2, z) / 360 }; this.sujo = true; this.cb.onMover && this.cb.onMover(); };
      lf.on('move zoom', ler);
      lf.on('click', e => { const p = e.containerPoint; this.cb.onClique && this.cb.onClique(this.acharEm(p.x, p.y), e.originalEvent); });
      lf.on('mousemove', e => { const p = e.containerPoint; this._passar(p.x, p.y, e.originalEvent); el.style.cursor = this.hover ? 'pointer' : ''; });
      lf.on('mouseout', () => { if (this.hover) { this.hover = null; this.sujo = true; this.cb.onHover && this.cb.onHover(null); } });
      lf.on('movestart', () => { this._arrasto = true; }); lf.on('moveend', () => { this._arrasto = false; this._bgSujo = this.sujo = true; });
      if (RT.end) { RT.end.ligar(true); this._fnEnd = () => { this.sujo = true; }; RT.end.ouvintes.add(this._fnEnd); }
      this.anim = null; setTimeout(() => { try { lf.invalidateSize(false); } catch (e) { /* ok */ } }, 0);
      this._bgSujo = this.sujo = true;
    }
    _desligarLeaflet() {
      if (this.lf) { try { this.lf.remove(); } catch (e) { /* ok */ } this.lf = null; }
      if (this.lfEl) { this.lfEl.remove(); this.lfEl = null; }
      if (RT.end) { RT.end.ouvintes.delete(this._fnEnd); RT.end.ligar(false); }
      this.cv.classList.remove('lf'); this.baseEl.style.display = this.estradas ? '' : 'none'; this._ultSync = null;
      if (this.estradas) this._iniciarFundo(); this._bgSujo = this.sujo = true;
    }
    _lfTema() {
      if (!this.lfEl) return; const esc = this._paleta().escuro; this.lfEl.classList.toggle('escuro', esc);
      if (this.lf && this.lfRuas) { const quer = esc ? this.lfRuas : this.lfTopo, nao = esc ? this.lfTopo : this.lfRuas; if (this.lf.hasLayer(nao)) this.lf.removeLayer(nao); if (!this.lf.hasLayer(quer)) quer.addTo(this.lf); }
    }
    _lat(cy) { return (2 * Math.atan(Math.exp(-cy * RAD)) - Math.PI / 2) / RAD; }

    /* ---------- vista ---------- */
    redimensionar() {
      const r = this.el.getBoundingClientRect();
      const W = Math.max(0, Math.round(r.width)), H = Math.max(0, Math.round(r.height));
      this.dpr = Math.min(2, g.devicePixelRatio || 1);
      if (W === this.W && H === this.H && this.cv.width === Math.round(W * this.dpr)) return;
      this.W = W; this.H = H;
      this.cv.width = Math.max(1, Math.round(W * this.dpr)); this.cv.height = Math.max(1, Math.round(H * this.dpr));
      this.cv.style.width = W + 'px'; this.cv.style.height = H + 'px';
      this.bg.width = this.cv.width; this.bg.height = this.cv.height; this._bgSujo = true;
      if (this.fundoMl) { try { this.fundoMl.resize(); this._ultSync = null; } catch (e) { /* ok */ } }
      if (this.lf) { try { this.lf.invalidateSize(false); } catch (e) { /* ok */ } }
      this.sujo = true;
    }
    /* Enquadra as cidades. Sem `tudo`, uma ou duas cidades isoladas bem longe das demais (ex.: uma nota
       para Brasília no meio de uma operação do interior de SP) ficam de fora do enquadramento para o
       resto não virar pontinhos — elas continuam na lista de pendentes e no mapa (é só afastar). */
    enquadrar(chaves, tudo) {
      let alvo = (chaves ? chaves.map(k => this.porChave.get(k)).filter(Boolean) : this.cidades), fora = [];
      if (!alvo.length || !this.W) return;
      if (!tudo && !chaves && alvo.length >= 8) {
        const xs = alvo.map(c => X(c.lon)).sort((a, b) => a - b), ys = alvo.map(c => Y(c.lat)).sort((a, b) => a - b);
        const mx = xs[xs.length >> 1], my = ys[ys.length >> 1];
        const d = alvo.map(c => Math.hypot(X(c.lon) - mx, Y(c.lat) - my));
        const ord = d.slice().sort((a, b) => a - b), ref = ord[Math.floor(ord.length * 0.9) - 1] || 0;
        const dentro = alvo.filter((c, i) => d[i] <= Math.max(ref * 1.7, 1.2));
        if (dentro.length >= alvo.length - 3 && dentro.length >= 5) { fora = alvo.filter(c => !dentro.includes(c)); alvo = dentro; }
      }
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const c of alvo) { const x = X(c.lon), y = Y(c.lat); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      this.fora = fora.map(c => c.nome); this.cb.onFora && this.cb.onFora(this.fora);
      const pad = 70, esq = this.padEsq || 0, dx = Math.max(x1 - x0, 0.25), dy = Math.max(y1 - y0, 0.25);
      const k = Math.max(KMIN, Math.min(KMAX, Math.min((this.W - esq - pad * 2) / dx, (this.H - pad * 2) / dy)));
      /* esq = faixa à esquerda ocupada pela janela de pendentes: centraliza no espaço que sobra */
      this._ir({ cx: (x0 + x1) / 2 - (esq / 2) / k, cy: (y0 + y1) / 2, k }, false);
    }
    enquadrarPontos(pts, margem) {
      if (!pts.length || !this.W) return;
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const c of pts) { const x = X(c.lon), y = Y(c.lat); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      const pad = margem || 40, esq = this.padEsq || 0, dx = Math.max(x1 - x0, 0.25), dy = Math.max(y1 - y0, 0.25);
      const k = Math.max(KMIN, Math.min(KMAX, Math.min((this.W - esq - pad * 2) / dx, (this.H - pad * 2) / dy)));
      this._ir({ cx: (x0 + x1) / 2 - (esq / 2) / k, cy: (y0 + y1) / 2, k }, false);
    }
    centrarEm(key, kMin) {
      const c = this.porChave.get(key); if (!c) return;
      this._ir({ cx: X(c.lon), cy: Y(c.lat), k: Math.max(this.v.k, this.lf ? Math.max(kMin || 0, 1800) : (kMin || 0)) }, true);
    }
    _ir(alvo, animar) {
      if (this.lf) { this.lf.setView([this._lat(alvo.cy), alvo.cx], Math.max(4, Math.min(17, Math.log2(360 * alvo.k / 256))), { animate: !!animar, duration: 0.28 }); this.sujo = true; return; }
      if (!animar) { this.v = alvo; this.anim = null; this.sujo = true; return; }
      this.anim = { de: { ...this.v }, para: alvo, t0: performance.now(), dur: 280 };
      this.sujo = true;
    }
    para(c) { // coordenada de tela (px dentro do elemento) da sede da cidade
      return { x: (X(c.lon) - this.v.cx) * this.v.k + this.W / 2, y: (Y(c.lat) - this.v.cy) * this.v.k + this.H / 2 };
    }
    posicaoDaCidade(key) { const c = this.porChave.get(key); return c ? this.para(c) : null; }
    L_pt(x, y) { return g.L.point(x, y); }
    zoom(f, px, py) {
      if (px == null) { px = this.W / 2; py = this.H / 2; }
      if (this.lf) { const z = Math.max(4, Math.min(17, this.lf.getZoom() + Math.log2(f))); this.lf.setZoomAround(this.L_pt(px, py), z, { animate: false }); return; }
      const k0 = this.v.k, k1 = Math.max(KMIN, Math.min(KMAX, k0 * f));
      const wx = (px - this.W / 2) / k0 + this.v.cx, wy = (py - this.H / 2) / k0 + this.v.cy;
      this.v = { k: k1, cx: wx - (px - this.W / 2) / k1, cy: wy - (py - this.H / 2) / k1 };
      this.anim = null; this.sujo = true;
      this.cb.onMover && this.cb.onMover();
    }

    /* ---------- entrada ---------- */
    _ligar() {
      const cv = this.cv;
      cv.style.touchAction = 'none';
      cv.addEventListener('wheel', e => {
        e.preventDefault();
        const r = cv.getBoundingClientRect();
        const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016));
        this.zoom(f, e.clientX - r.left, e.clientY - r.top);
      }, { passive: false });
      cv.addEventListener('pointerdown', e => {
        if (e.button > 0) return;   // botão direito/do meio no mapa não clica, não arrasta, não abre cidade
        cv.setPointerCapture(e.pointerId);
        this.ponteiros.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now() });
        this.anim = null;
      });
      cv.addEventListener('pointermove', e => {
        const p = this.ponteiros.get(e.pointerId);
        const r = cv.getBoundingClientRect();
        if (!p) { this._passar(e.clientX - r.left, e.clientY - r.top, e); return; }
        if (this.ponteiros.size === 2) {
          const ids = [...this.ponteiros.keys()], a = this.ponteiros.get(ids[0]), b = this.ponteiros.get(ids[1]);
          const d0 = Math.hypot(a.x - b.x, a.y - b.y);
          p.x = e.clientX; p.y = e.clientY;
          const d1 = Math.hypot(a.x - b.x, a.y - b.y);
          if (d0 > 0 && d1 > 0) this.zoom(d1 / d0, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
          return;
        }
        const dx = e.clientX - p.x, dy = e.clientY - p.y;
        p.x = e.clientX; p.y = e.clientY;
        if (Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > 4) p.moveu = true;
        if (p.moveu) {
          this.v = { ...this.v, cx: this.v.cx - dx / this.v.k, cy: this.v.cy - dy / this.v.k };
          this.sujo = true; this._arrasto = true; cv.classList.add('arrastando');
          this.cb.onMover && this.cb.onMover();
        }
      });
      const fim = e => {
        const p = this.ponteiros.get(e.pointerId);
        this.ponteiros.delete(e.pointerId);
        cv.classList.remove('arrastando');
        if (this._arrasto) { this._arrasto = false; this._bgSujo = this.sujo = true; }
        if (p && !p.moveu && this.ponteiros.size === 0 && e.type === 'pointerup') {
          const r = cv.getBoundingClientRect();
          const h = this.acharEm(e.clientX - r.left, e.clientY - r.top);
          this.cb.onClique && this.cb.onClique(h, e);
        }
      };
      cv.addEventListener('pointerup', fim);
      cv.addEventListener('pointercancel', fim);
      cv.addEventListener('pointerleave', () => { if (this.hover) { this.hover = null; this.sujo = true; this.cb.onHover && this.cb.onHover(null); } });
      cv.addEventListener('dblclick', e => {
        const r = cv.getBoundingClientRect(); this.zoom(1.7, e.clientX - r.left, e.clientY - r.top);
      });
    }
    _passar(px, py, e) {
      const h = this.acharEm(px, py);
      const k = h ? h.key : null;
      if (k !== this.hover) {
        this.hover = k; this.sujo = true;
        this.cv.style.cursor = h ? 'pointer' : 'grab';
        this.cb.onHover && this.cb.onHover(h, e);
      } else if (h && this.cb.onHover) this.cb.onHover(h, e);
    }

    /* cidade sob o ponto: primeiro o marcador (com folga), depois o contorno do município */
    _acharGeo(px, py) {
      const wx = (px - this.W / 2) / this.v.k + this.v.cx, wy = (py - this.H / 2) / this.v.k + this.v.cy;
      this.ctx.setTransform(1, 0, 0, 1, 0, 0);
      for (const [code, pl] of this.poli) {
        if (wx < pl.b[0] || wx > pl.b[2] || wy < pl.b[1] || wy > pl.b[3]) continue;
        if (this.ctx.isPointInPath(pl.path, wx, wy)) { const t = this.todasPorCod && this.todasPorCod.get(code); return { key: code, code, nome: t ? t.nome : code, uf: t ? t.uf : '' }; }
      }
      return null;
    }
    acharEm(px, py) {
      if (this.geo) return this._acharGeo(px, py);
      let melhor = null, dm = 1e9;
      for (const c of this.cidades) {
        const p = this.para(c); const d = Math.hypot(p.x - px, p.y - py);
        const folga = R_MARC + 7 + (this._mostrarPontos(c) ? 18 : 0);
        if (d <= folga && d < dm) { dm = d; melhor = c; }
      }
      if (melhor) return melhor;
      const wx = (px - this.W / 2) / this.v.k + this.v.cx, wy = (py - this.H / 2) / this.v.k + this.v.cy;
      this.ctx.setTransform(1, 0, 0, 1, 0, 0);
      for (const c of this.cidades) {
        const pl = c.code && this.poli.get(c.code); if (!pl) continue;
        if (wx < pl.b[0] || wx > pl.b[2] || wy < pl.b[1] || wy > pl.b[3]) continue;
        if (this.ctx.isPointInPath(pl.path, wx, wy)) return c;
      }
      return null;
    }
    _mostrarPontos(c) { return this.v.k >= K_PONTOS || c.key === this.sel || c.key === this.hover; }

    /* ---------- desenho ---------- */
    _loop(t) {
      this._raf = requestAnimationFrame(this._loop);
      if (this.anim) {
        const a = this.anim, f = Math.min(1, (t - a.t0) / a.dur), e = 1 - Math.pow(1 - f, 3);
        this.v = { cx: a.de.cx + (a.para.cx - a.de.cx) * e, cy: a.de.cy + (a.para.cy - a.de.cy) * e, k: a.de.k * Math.pow(a.para.k / a.de.k, e) };
        this.sujo = true; if (f >= 1) this.anim = null;
        this.cb.onMover && this.cb.onMover();
      }
      if (!this.W || !this.H || this.pausado) return;
      /* o fluxo das linhas tracejadas redesenha só a camada de cima (o fundo fica guardado) */
      let soSobre = false;
      if (!this.sujo && this.animarRotas && (this.rotas.length || this._verif) && !this.geo && !document.hidden && t - this._ult > 45) { this.sujo = true; soSobre = true; }
      if (!this.sujo) return;
      this.sujo = false;
      if (!soSobre) this._bgSujo = true;
      this._ult = t; this._t = t;
      try { this._desenhar(); } catch (e) { console.error('erro ao desenhar o mapa', e); }
    }
    _paleta() {
      if (this._cores) return this._cores;
      const s = getComputedStyle(document.documentElement), v = n => s.getPropertyValue(n).trim();
      const escuro = document.documentElement.getAttribute('data-tema') === 'escuro';
      this._cores = {
        fundo: escuro ? (v('--papel') || '#EEF3F3') : '#E4E6E9', terra: escuro ? '#0D2A30' : '#ECEEF0', temNota: escuro ? '#0F3438' : '#DCE4E6', destaque: escuro ? '#2FB5AC' : '#4FA8A2',
        linha: escuro ? '#1E4148' : '#C3C8CD', linha2: escuro ? '#24535A' : '#AAB2B8', linhaT: escuro ? 'rgba(130,200,205,.28)' : 'rgba(40,90,95,.30)', mudo: escuro ? '#8FB3B3' : '#62797C', apagado: escuro ? '#8DB2B6' : '#6F8587', estado: escuro ? 'rgba(255,255,255,.88)' : '#5F8C92', tinta: v('--tinta') || '#0F2E33',
        teal: v('--teal') || '#0F4B55', sup: v('--sup') || '#fff', livre: escuro ? '#9CC3C5' : '#5B7C80', escuro
      };
      return this._cores;
    }
    _desenharGeo() {
      const { ctx, dpr, W, H } = this, { cx, cy, k } = this.v, P = this._paleta(), G = this.geo;
      const sobreMapa = this.fundoOk && this.estradas && !!this.fundoMl;   // com "Estradas" ligado, as regiões ficam translúcidas sobre o mapa de ruas (como no Health Search)
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (sobreMapa) ctx.clearRect(0, 0, this.cv.width, this.cv.height); else { ctx.fillStyle = P.fundo; ctx.fillRect(0, 0, this.cv.width, this.cv.height); }
      const x0 = cx - W / 2 / k, x1 = cx + W / 2 / k, y0 = cy - H / 2 / k, y1 = cy + H / 2 / k;
      ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * (W / 2 - cx * k), dpr * (H / 2 - cy * k));
      ctx.lineJoin = 'round'; ctx.lineWidth = (k > 400 ? 1 : 0.7) / k; ctx.strokeStyle = sobreMapa ? P.linhaT : P.linha;
      for (const [code, pl] of this.poli) {
        if (pl.b[2] < x0 || pl.b[0] > x1 || pl.b[3] < y0 || pl.b[1] > y1) continue;
        const cor = G.cor.get(code);
        const auto = G.auto && G.auto.has(code);
        if (cor || !sobreMapa) { ctx.fillStyle = cor || P.terra; ctx.globalAlpha = cor ? (auto ? (sobreMapa ? 0.16 : 0.3) : (sobreMapa ? 0.4 : (P.escuro ? 0.7 : 0.78))) : 1; ctx.fill(pl.path); ctx.globalAlpha = 1; }
        ctx.stroke(pl.path);
        if (auto) { ctx.save(); ctx.lineWidth = 1.6 / k; ctx.strokeStyle = cor; ctx.setLineDash([4 / k, 3 / k]); ctx.stroke(pl.path); ctx.restore(); }   // automática: preenchimento claro, contorno tracejado
        else if (G.ens && G.ens.has(code)) { ctx.save(); ctx.lineWidth = 1.8 / k; ctx.strokeStyle = P.tinta; ctx.stroke(pl.path); ctx.restore(); }          // ensinada por você: contorno escuro
        if (G.nf && G.nf.has(code)) { ctx.fillStyle = P.escuro ? '#3B4A4E' : '#8A979A'; ctx.fill(pl.path); ctx.stroke(pl.path); }                         // "Não fazemos": cinza
        if (G.fer && G.fer.has(code)) {                                                                                                                  // feriado: VERMELHO (hoje mais forte)
          const f = G.fer.get(code); ctx.save(); ctx.globalAlpha = f.hoje ? 0.85 : 0.5; ctx.fillStyle = '#E03131'; ctx.fill(pl.path); ctx.globalAlpha = 1; ctx.lineWidth = 1.6 / k; ctx.strokeStyle = '#C92A2A'; ctx.stroke(pl.path); ctx.restore();
        }
      }
      for (const code of [G.sel, this.hover]) {
        const pl = code && this.poli.get(code); if (!pl) continue;
        ctx.lineWidth = (code === G.sel ? 3 : 2) / k; ctx.strokeStyle = P.tinta; ctx.stroke(pl.path);
      }
      ctx.strokeStyle = P.estado; ctx.lineWidth = 2 / k; ctx.lineJoin = 'round'; for (const p of this.estados) ctx.stroke(p);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.font = '600 11px "Barlow","Barlow Semi Condensed",system-ui,sans-serif';
      const caixas = []; let n = 0;
      const rotulos = (this.todas || []).filter(t => t.code === G.sel || t.code === this.hover || (k >= 55 && G.cor.has(t.code)));
      rotulos.sort((a, b) => (b.code === G.sel) - (a.code === G.sel) || (b.code === this.hover) - (a.code === this.hover));
      for (const t of rotulos) {
        if (n > 380) break;
        const px = (X(t.lon) - cx) * k + W / 2, py = (Y(t.lat) - cy) * k + H / 2;
        if (px < 8 || py < 8 || px > W - 8 || py > H - 8) continue;
        const forca = t.code === G.sel || t.code === this.hover, w = ctx.measureText(t.nome).width, r = [px - w / 2 - 2, py - 4, px + w / 2 + 2, py + 12];
        if (!forca && caixas.some(b => !(r[2] < b[0] || r[0] > b[2] || r[3] < b[1] || r[1] > b[3]))) continue;
        caixas.push(r); n++;
        ctx.lineWidth = 3.4; ctx.strokeStyle = P.fundo; ctx.strokeText(t.nome, px, py + 9); ctx.fillStyle = P.tinta; ctx.fillText(t.nome, px, py + 9);
      }
      /* editor de regiões: cidades dentro do contorno, linha tracejada e pontos numerados */
      if (G.ed && G.ed.pts.length) {
        const E = G.ed, xy = E.pts.map(p => [(X(p.lon) - cx) * k + W / 2, (Y(p.lat) - cy) * k + H / 2]);
        ctx.save(); ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * (W / 2 - cx * k), dpr * (H / 2 - cy * k)); ctx.strokeStyle = E.cor; ctx.lineWidth = 2.2 / k;
        for (const c of E.dentro) { const pl = this.poli.get(c); if (pl) ctx.stroke(pl.path); }
        ctx.restore();
        ctx.beginPath(); xy.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        if (xy.length >= 3) { ctx.closePath(); ctx.save(); ctx.globalAlpha = 0.16; ctx.fillStyle = E.cor; ctx.fill(); ctx.restore(); }
        ctx.setLineDash([7, 5]); ctx.strokeStyle = E.cor; ctx.lineWidth = 2.5; ctx.stroke(); ctx.setLineDash([]);
        ctx.font = '700 11px "Barlow",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        xy.forEach(([x, y], i) => { ctx.beginPath(); ctx.arc(x, y, 9, 0, 6.2832); ctx.fillStyle = E.cor; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = '#fff'; ctx.fillText(String(i + 1), x, y + 0.5); });
        ctx.textBaseline = 'alphabetic';
      }
      /* nome de cada região no centro da área dela (como no Health Search) */
      if (G.rotulos && G.rotulos.length) {
        ctx.font = '700 13px "Barlow","Barlow Semi Condensed",system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        for (const r of G.rotulos) {
          const px = (X(r.lon) - cx) * k + W / 2, py = (Y(r.lat) - cy) * k + H / 2;
          if (px < -60 || py < -20 || px > W + 60 || py > H + 20) continue;
          const w = ctx.measureText(r.nome).width + 14, h = 22;
          ctx.fillStyle = P.escuro ? 'rgba(10,26,30,.92)' : 'rgba(255,255,255,.94)'; this._pilula(ctx, px - w / 2, py - h / 2, w, h, 6); ctx.fill();
          ctx.lineWidth = 1; ctx.strokeStyle = P.escuro ? 'rgba(255,255,255,.18)' : 'rgba(0,0,0,.18)'; ctx.stroke();
          ctx.fillStyle = P.escuro ? '#fff' : '#10242a'; ctx.fillText(r.nome, px, py + 0.5);
        }
        ctx.textBaseline = 'alphabetic';
      }
      ctx.textAlign = 'start';
    }
    _fundo() {
      const ctx = this.bctx, { dpr, W, H } = this, { cx, cy, k } = this.v, P = this._paleta();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const comTiles = !!(this.estradas && this.fundoOk);
      this._comTiles = comTiles;
      if (comTiles) ctx.clearRect(0, 0, this.cv.width, this.cv.height); else { ctx.fillStyle = P.fundo; ctx.fillRect(0, 0, this.cv.width, this.cv.height); }
      const x0 = cx - W / 2 / k, x1 = cx + W / 2 / k, y0 = cy - H / 2 / k, y1 = cy + H / 2 / k;
      if (this.simples || this.limpo) { this._bgSujo = false; return; }   // simplificado: nenhuma cidade/estado pintado — só o mapa de fundo
      /* mundo (contornos) */
      ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * (W / 2 - cx * k), dpr * (H / 2 - cy * k));
      const com = new Map(this.cidades.filter(c => c.code).map(c => [c.code, c]));
      ctx.lineJoin = 'round';
      ctx.lineWidth = (k > 400 ? 1 : 0.7) / k;
      ctx.strokeStyle = comTiles ? P.linhaT : P.linha; ctx.fillStyle = P.terra;
      for (const [code, pl] of this.poli) {
        if (pl.b[2] < x0 || pl.b[0] > x1 || pl.b[3] < y0 || pl.b[1] > y1) continue;
        if (com.has(code)) continue;
        const fe = this.feriados && this.feriados.get(code);
        if (fe) {   // feriado: município vermelho (hoje mais forte; o Realce regula a intensidade), tenha nota hoje ou não
          const re0 = this.realce, a = (fe.hoje ? 0.78 : 0.55) * (re0 === 'forte' ? 1 : re0 === 'suave' ? 0.85 : 0.6);
          ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = '#E03131'; ctx.fill(pl.path); ctx.globalAlpha = 1; ctx.lineWidth = 2 / k; ctx.strokeStyle = '#FF6B6B'; ctx.stroke(pl.path); ctx.restore();
          continue;
        }
        if (comTiles && k < 170) continue; // com estradas ao fundo e zoom aberto, os contornos de todos os municípios só pesam
        if (!comTiles) ctx.fill(pl.path);
        ctx.stroke(pl.path);
      }
      /* municípios com nota: pendente = quase nada de cor; em carro = a cor do carro */
      for (const [code, c] of com) {
        const pl = this.poli.get(code); if (!pl) continue;
        if (pl.b[2] < x0 || pl.b[0] > x1 || pl.b[3] < y0 || pl.b[1] > y1) continue;
        if (c.amar) {   // só tem nota de agendamento deixada na rota e ainda sem carro: cidade inteira AMARELA (clicável, dá para pôr no carro)
          ctx.save(); ctx.globalAlpha = comTiles ? 0.8 : 0.92; ctx.fillStyle = P.escuro ? '#C9A114' : '#F4C21F'; ctx.fill(pl.path); ctx.restore();
          ctx.lineWidth = (c.key === this.sel ? 2.4 : 1.4) / k; ctx.strokeStyle = c.key === this.sel ? P.tinta : '#8A6A00'; ctx.stroke(pl.path);
          continue;
        }
        if (c.baseSo) {   // única(s) nota(s) da cidade ficaram na BASE: VERMELHO (e a casinha em cima da cidade)
          ctx.save(); ctx.globalAlpha = comTiles ? 0.8 : 0.92; ctx.fillStyle = '#E5160F'; ctx.fill(pl.path); ctx.restore();
          ctx.lineWidth = (c.key === this.sel ? 2.4 : 1.4) / k; ctx.strokeStyle = c.key === this.sel ? P.tinta : '#7A0A06'; ctx.stroke(pl.path);
          continue;
        }
        if (c.cinza) {   // todas as notas saíram da rota de hoje: cinza com listras brancas (ainda dá para clicar e ver as notas)
          ctx.save(); ctx.clip(pl.path);
          const alt = pl.b[3] - pl.b[1], step = 7 / k;
          ctx.globalAlpha = comTiles ? 0.88 : 1; ctx.fillStyle = P.escuro ? '#56666B' : '#9AA7AA'; ctx.fillRect(pl.b[0], pl.b[1], pl.b[2] - pl.b[0], alt);
          ctx.globalAlpha = 1; ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 2.4 / k;
          for (let x = pl.b[0] - alt; x < pl.b[2]; x += step) { ctx.beginPath(); ctx.moveTo(x, pl.b[3]); ctx.lineTo(x + alt, pl.b[1]); ctx.stroke(); }
          ctx.restore();
          ctx.lineWidth = (c.key === this.sel ? 2.4 : 1.2) / k; ctx.strokeStyle = c.key === this.sel ? P.tinta : '#8A979A'; ctx.stroke(pl.path);
          continue;
        }
        const emCarro = c.cores && c.cores.length;
        const re = this.realce; // forte | suave | nenhum: quanto as cidades do dia se destacam das demais
        if (!c.fora && !emCarro && re !== 'nenhum') { ctx.fillStyle = P.destaque; ctx.globalAlpha = comTiles ? (re === 'forte' ? (P.escuro ? 0.34 : 0.55) : (P.escuro ? 0.12 : 0.22)) : (re === 'forte' ? 1 : 0.45); ctx.fill(pl.path); ctx.globalAlpha = 1; }
        else if (!comTiles) { ctx.fillStyle = P.terra; ctx.fill(pl.path); }
        if (emCarro) {
          ctx.save(); ctx.clip(pl.path);
          const h = pl.b[3] - pl.b[1]; let y = pl.b[1];
          const total = c.cores.reduce((s, x) => s + x.frac, 0) || 1;
          ctx.globalAlpha = comTiles ? (P.escuro ? 0.55 : 0.42) : (P.escuro ? 0.62 : 0.5);
          for (const f of c.cores) { const hh = h * f.frac / total; ctx.fillStyle = f.cor; ctx.fillRect(pl.b[0], y, pl.b[2] - pl.b[0], hh + 1 / k); y += hh; }
          ctx.restore();
        }
        if (c.fer) {   // feriado: a cidade fica VERMELHA (hoje mais forte); o realce regula a intensidade
          const base = c.fer.hoje ? 0.78 : 0.55, f = re === 'forte' ? 1 : re === 'suave' ? 0.85 : 0.6;
          ctx.save(); ctx.globalAlpha = base * f; ctx.fillStyle = '#E03131'; ctx.fill(pl.path); ctx.restore();
        }
        ctx.lineWidth = (c.key === this.sel ? 2.4 : c.fer ? 2 : emCarro ? 1.3 : (re === 'forte' ? 1.1 : 0.7)) / k;
        ctx.strokeStyle = c.key === this.sel ? P.tinta : (c.fer ? '#FF6B6B' : emCarro ? c.cores[0].cor : (re === 'forte' ? (comTiles ? P.destaque : P.linha2) : (comTiles ? P.linhaT : P.linha)));
        ctx.stroke(pl.path);
      }
      ctx.strokeStyle = P.estado; ctx.lineWidth = 2 / k; ctx.lineJoin = 'round';
      for (const p of this.estados) ctx.stroke(p);
      this._bgSujo = false;
    }

    _desenhar() {
      { const v = this.v, cx = Math.max(-76, Math.min(-28, v.cx)), cy = Math.max(Y(8), Math.min(Y(-36), v.cy)); if (cx !== v.cx || cy !== v.cy) this.v = { ...v, cx, cy }; }   // o centro fica no Brasil: arrastar longe demais deixava o mapa em branco/travado
      if (this.geo) return this._desenharGeo();
      this._syncFundo();
      const { ctx, dpr, W, H } = this, { cx, cy, k } = this.v, P = this._paleta(), t = this._t || 0;
      /* durante o arrasto o fundo não é redesenhado: só se desloca a imagem guardada (barato). Ao soltar, redesenha. */
      let dx = 0, dy = 0;
      if (this._bgSujo && this._arrasto && this._bgV && this._bgV.k === this.v.k) { dx = (this._bgV.cx - cx) * k * dpr; dy = (this._bgV.cy - cy) * k * dpr; }
      else if (this._bgSujo) { this._fundo(); this._bgV = { cx, cy, k }; }
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, this.cv.width, this.cv.height);
      if (!this._comTiles && (dx || dy)) { ctx.fillStyle = P.fundo; ctx.fillRect(0, 0, this.cv.width, this.cv.height); }
      ctx.drawImage(this.bg, Math.round(dx), Math.round(dy));
      const com = new Map(this.cidades.filter(c => c.code).map(c => [c.code, c]));
      /* tela */
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const caixas = [], vis = [];
      for (const c of this.cidades) {
        const p = this.para(c);
        if (p.x < -60 || p.y < -60 || p.x > W + 60 || p.y > H + 60) continue;
        vis.push({ c, p });
      }
      /* rotas: seguem as RODOVIAS (trecho a trecho, de cidade em cidade); enquanto o trecho não chega, uma curva fina.
         Quando vários veículos usam a MESMA estrada, cada um vai na sua faixa (lado a lado), para uma linha não cobrir a outra. */
      if (this._lanesSujo || !this._lanes) this._calcularLanes();
      const temAtivo = this.ativo != null && this.rotas.some(r => r.id === this.ativo);
      const baseP = this.base && this.mostrarBase ? this.para(this.base) : null;
      const vx0 = cx - W / 2 / k, vx1 = cx + W / 2 / k, vy0 = cy - H / 2 / k, vy1 = cy + H / 2 / k;
      const gap = Math.max(4.5, Math.min(8, 3 + k * 0.03)); // distância entre as faixas, em pixels
      const dados = [];
      this.rotas.forEach((r, ri) => {
        const trechos = this._trechosDesenho(r); if (!trechos.length) return;
        const forte = !temAtivo || r.id === this.ativo;
        dados.push({ r, trechos, forte, fino: !!this.limpo && !(forte && temAtivo), sinal: ri % 2 ? -1 : 1, alfa: this.limpo && !(forte && temAtivo) ? (temAtivo ? 0.3 : 0.6) : 1, pista: trechos.filter(t => t.per), reta: trechos.filter(t => !t.per) });
      });
      const visivel = t => !t.per || !(t.per.b[2] < vx0 || t.per.b[0] > vx1 || t.per.b[3] < vy0 || t.per.b[1] > vy1);
      const pts = (t, rid) => {
        const w = t.per.w, n = w.length / 2, base = new Array(n); for (let j = 0; j < n; j++) base[j] = { x: (w[2 * j] - cx) * k + W / 2, y: (w[2 * j + 1] - cy) * k + H / 2 };
        const U = this._lanes.get(rid + '|' + t.key); if (!U) return base;
        const o = new Array(n);
        for (let j = 0; j < n; j++) { const u = U[j]; if (!u) { o[j] = base[j]; continue; } const a = base[Math.max(0, j - 1)], c = base[Math.min(n - 1, j + 1)], dx = c.x - a.x, dy = c.y - a.y, d = Math.hypot(dx, dy) || 1; o[j] = { x: base[j].x + dy / d * u * gap, y: base[j].y - dx / d * u * gap }; }
        return o;
      };
      const curva = (a, b, sinal) => { const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, off = Math.min(70, d * 0.17) * sinal; return { x: (a.x + b.x) / 2 - dy / d * off, y: (a.y + b.y) / 2 + dx / d * off }; };
      const claro = P.escuro ? 'rgba(4,16,20,.82)' : 'rgba(255,255,255,.92)';
      const lum = h => { const m = /^#?([0-9a-f]{6})$/i.exec(String(h || '')); if (!m) return 1; const n = parseInt(m[1], 16); return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; };
      const haloDe = cor => (P.escuro && lum(cor) < 0.2) ? 'rgba(235,245,245,.88)' : claro;   // linha preta/escura no tema escuro: contorno CLARO, senão o tracejado sumia no fundo e parecia parada
      const traco = (d, lista, halo, larg, cor, dash) => {
        ctx.beginPath();
        for (const t of lista) {
          if (!visivel(t)) continue;
          if (t.per) { const q = pts(t, d.r.id); ctx.moveTo(q[0].x, q[0].y); for (let j = 1; j < q.length; j++) ctx.lineTo(q[j].x, q[j].y); }
          else { const a = this.para(t.a), b = this.para(t.b), c1 = curva(a, b, d.sinal); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(c1.x, c1.y, b.x, b.y); }
        }
        ctx.setLineDash(dash); ctx.lineDashOffset = this.animarRotas && !halo ? -((this._t * 0.035) % 20) : 0; ctx.lineWidth = larg; ctx.strokeStyle = cor; ctx.stroke();
      };
      ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      /* 1) o contorno claro de todas as linhas; 2) as linhas tracejadas por cima — assim nenhuma faixa apaga a vizinha */
      for (const d of dados) { ctx.globalAlpha = d.alfa; if (d.pista.length) traco(d, d.pista, true, d.forte && temAtivo ? 8.4 : (d.fino ? 4.4 : 7), haloDe(d.r.cor), []); if (d.reta.length) { ctx.globalAlpha = d.alfa * 0.85; traco(d, d.reta, true, d.forte && temAtivo ? 6 : (d.fino ? 3.6 : 5), haloDe(d.r.cor), []); } }
      for (const d of dados.slice().sort((a, b) => (a.forte ? 1 : 0) - (b.forte ? 1 : 0))) { // o veículo em destaque por cima
        ctx.globalAlpha = d.alfa; if (d.pista.length) traco(d, d.pista, false, d.forte && temAtivo ? 4.8 : (d.fino ? 2.3 : 3.8), d.r.cor, this.rotaFixa ? [] : [11, 9]);
        if (d.reta.length) { ctx.globalAlpha = d.alfa * 0.9; traco(d, d.reta, false, d.forte && temAtivo ? 3.4 : (d.fino ? 1.8 : 2.8), d.r.cor, this.rotaFixa ? [] : [3, 7]); }
      }
      ctx.setLineDash([]); ctx.lineDashOffset = 0;
      for (const d of dados) for (const t of (this.rotaFixa ? [] : d.trechos)) { // seta no meio de cada trecho: mostra o sentido
        if (!visivel(t)) continue;
        let mx, my, ang;
        if (t.per) { const q = pts(t, d.r.id); let pl = 0; for (let j = 1; j < q.length; j++) pl += Math.hypot(q[j].x - q[j - 1].x, q[j].y - q[j - 1].y); if (pl < 130) continue; const i = Math.max(0, Math.floor(q.length / 2) - 1), a = q[i], b = q[Math.min(q.length - 1, i + 1)]; mx = (a.x + b.x) / 2; my = (a.y + b.y) / 2; ang = Math.atan2(b.y - a.y, b.x - a.x); }
        else { const a = this.para(t.a), b = this.para(t.b), c1 = curva(a, b, d.sinal); if (Math.hypot(b.x - a.x, b.y - a.y) < 52) continue; mx = 0.25 * a.x + 0.5 * c1.x + 0.25 * b.x; my = 0.25 * a.y + 0.5 * c1.y + 0.25 * b.y; ang = Math.atan2(b.y - a.y, b.x - a.x); }
        const sz = d.forte && temAtivo ? 9 : 8; ctx.globalAlpha = d.alfa;
        ctx.save(); ctx.translate(mx, my); ctx.rotate(ang); ctx.beginPath(); ctx.moveTo(sz, 0); ctx.lineTo(-sz * 0.75, -sz * 0.85); ctx.lineTo(-sz * 0.35, 0); ctx.lineTo(-sz * 0.75, sz * 0.85); ctx.closePath();
        ctx.fillStyle = d.r.cor; ctx.lineWidth = 2; ctx.strokeStyle = P.escuro ? '#041014' : '#fff'; ctx.stroke(); ctx.fill(); ctx.restore();
      }
      ctx.restore();
      /* pedágio: um "$" âmbar no começo de cada trecho pedagiado (dado do próprio mapa; a praça fica nesse trecho) */
      if (this.mostrarPedagio !== false && k >= 18) {
        const jaDesenhado = new Set();
        ctx.font = '800 11px "Barlow Semi Condensed",system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        for (const d of dados) for (const t of d.trechos) {
          if (!t.per || !t.per.ped || !t.per.ped.length || !visivel(t)) continue;
          for (const q of t.per.ped) {
            const px = (q.x - cx) * k + W / 2, py = (q.y - cy) * k + H / 2; if (px < 6 || py < 6 || px > W - 6 || py > H - 6) continue;
            const id = Math.round(px / 3) + ',' + Math.round(py / 3); if (jaDesenhado.has(id)) continue; jaDesenhado.add(id);
            ctx.globalAlpha = d.alfa; ctx.beginPath(); ctx.arc(px, py, 9, 0, 6.2832); ctx.fillStyle = '#F5A400'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = P.escuro ? '#041014' : '#fff'; ctx.stroke(); ctx.fillStyle = '#1b1200'; ctx.fillText('$', px, py + 0.5);
            this._pedHit = this._pedHit || [];
          }
        }
        ctx.globalAlpha = 1; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'start';
      }
      /* quilometragem (e rodovia) escrita em cada trecho do veículo escolhido */
      if (temAtivo && k >= 55) {
        const d = dados.find(x => x.r.id === this.ativo);
        if (d) {
          ctx.font = '700 11px "Barlow Semi Condensed",system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          for (const t of d.pista) {
            if (!visivel(t)) continue;
            const q = pts(t, d.r.id), i = Math.floor(q.length * 0.36), a = q[i]; if (a.x < 20 || a.y < 20 || a.x > W - 20 || a.y > H - 20) continue;
            const txt = Math.round(t.per.km) + ' km' + (t.per.refs && t.per.refs.length ? ' · ' + t.per.refs[0] : '') + (t.per.ped && t.per.ped.length ? ' · pedágio' : ''), w = ctx.measureText(txt).width + 14;
            ctx.fillStyle = d.r.cor; this._pilula(ctx, a.x - w / 2, a.y - 10, w, 20, 10); ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = P.escuro ? '#041014' : '#fff'; ctx.stroke();
            ctx.fillStyle = RT.N.corTexto(d.r.cor); ctx.fillText(txt, a.x, a.y + 0.5);
          }
          ctx.textAlign = 'start';
        }
      }
      if (this.busca) {   // cidade sem nota hoje achada na busca
        const bx = (X(this.busca.lon) - cx) * k + W / 2, by = (Y(this.busca.lat) - cy) * k + H / 2;
        ctx.beginPath(); ctx.arc(bx, by, 10, 0, 6.2832); ctx.fillStyle = P.escuro ? 'rgba(160,178,181,.35)' : 'rgba(98,121,124,.28)'; ctx.fill(); ctx.lineWidth = 2.4; ctx.strokeStyle = P.escuro ? '#A0B2B5' : '#62797C'; ctx.stroke();
        ctx.beginPath(); ctx.arc(bx, by, 3, 0, 6.2832); ctx.fillStyle = P.escuro ? '#A0B2B5' : '#62797C'; ctx.fill();
        ctx.font = '700 13px "Barlow Semi Condensed",system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.lineWidth = 4; ctx.strokeStyle = P.fundo; ctx.strokeText(this.busca.nome, bx, by + 27); ctx.fillStyle = P.escuro ? '#B9C8CA' : '#4A6064'; ctx.fillText(this.busca.nome, bx, by + 27);
      }
      if (baseP && this.rotas.some(r => r.pontos.length)) { // a base de saída
        ctx.beginPath(); ctx.arc(baseP.x, baseP.y, 13, 0, 6.2832); ctx.fillStyle = '#0B2545'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = P.escuro ? '#6EE1DC' : '#fff'; ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.font = '800 9px "Barlow Semi Condensed",system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText((this.base.sigla || 'BASE').slice(0, 4), baseP.x, baseP.y + 0.5);
      }
      for (const { c, p } of vis) if (c.clientes && !c.fora && this._mostrarPontos(c)) this._pontos(ctx, c, p, P);
      for (const { c, p } of vis) if (c.verificar) this._verificar(ctx, p);   // aura pulsante embaixo dos marcadores
      for (const { c, p } of vis) { this._marcador(ctx, c, p, P); if (this.simples && c.fer) { ctx.beginPath(); ctx.arc(p.x, p.y, R_MARC + 5, 0, 6.2832); ctx.lineWidth = 3.2; ctx.strokeStyle = '#E03131'; ctx.stroke(); } {   // símbolos: UMA fileira organizada acima da bolinha (★ prioridade · 🚚 reentrega · 📄 observação · ! coleta), cada um com seu espaço; o relógio fica no canto
          const fila = []; if (c.estrela) fila.push(['e', 38]); if (c.reent) fila.push(['r', 30]); if (c.obs) fila.push(['o', 28]); if (c.coleta) fila.push(['c', 30]); if (c.baseSo) fila.push(['b', 30]);
          const tot = fila.reduce((s, f) => s + f[1], 0); let x = p.x - tot / 2; const y = p.y - R_MARC - 22;
          for (const [tp, w] of fila) { const cx = x + w / 2; x += w; if (tp === 'e') this._estrela(ctx, cx, y); else if (tp === 'r') this._caminhao(ctx, cx, y, c.reent); else if (tp === 'o') this._papel(ctx, cx, y); else if (tp === 'b') this._casa(ctx, cx, y); else this._coletaFora(ctx, cx, y); }
          if (c.relogio) this._relogio(ctx, p.x - R_MARC - 9, p.y + R_MARC + 3, 9.5);
          caixas.push([Math.min(p.x - R_MARC - 3, p.x - tot / 2), p.y - R_MARC - (fila.length ? 38 : 3), Math.max(p.x + R_MARC + 14, p.x + tot / 2), p.y + R_MARC + 2]);
        } }
      if (this.simples && this.feriados && this.feriados.size && this.todasPorCod) {   // feriado fora da rota do dia: bolinha vermelha
        for (const [code, f] of this.feriados) { const t = this.todasPorCod.get(code); if (!t) continue; const q = this.para(t); if (q.x < -20 || q.y < -20 || q.x > W + 20 || q.y > H + 20) continue; ctx.beginPath(); ctx.arc(q.x, q.y, f.hoje ? 7 : 5.5, 0, 6.2832); ctx.fillStyle = '#E03131'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = P.escuro ? '#071E22' : '#fff'; ctx.stroke(); }
      }
      /* número da parada em cada rota (canto de cima, à esquerda) */
      const nums = new Map();
      for (const r of this.rotas) for (const q of r.pontos) { if (!nums.has(q.key)) nums.set(q.key, []); nums.get(q.key).push({ n: q.n, cor: r.cor }); }
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '700 15px "Barlow Semi Condensed",system-ui,sans-serif';
      for (const { c, p } of vis) {
        const l = nums.get(c.key); if (!l) continue;
        l.forEach((q, i) => {
          const x = p.x - R_MARC - 17 - i * 26, y = p.y;
          ctx.beginPath(); ctx.arc(x, y, 11.5, 0, 6.2832); ctx.fillStyle = q.cor; ctx.fill();
          ctx.lineWidth = 2; ctx.strokeStyle = P.escuro ? '#071E22' : '#fff'; ctx.stroke();
          ctx.fillStyle = RT.N.corTexto(q.cor); ctx.fillText(String(q.n), x, y + 0.5);
        });
      }
      /* nomes: embaixo da bolinha, sem sobreposição. Primeiro as cidades com entrega… */
      ctx.lineJoin = 'round'; ctx.textBaseline = 'alphabetic';
      const ordem = vis.slice().sort((a, b) => (b.c.key === this.sel) - (a.c.key === this.sel) || (b.c.key === this.hover) - (a.c.key === this.hover) || (a.c.fora ? 1 : 0) - (b.c.fora ? 1 : 0) || (b.c.notas || 0) - (a.c.notas || 0));
      const colide = r => caixas.some(b => !(r[2] < b[0] || r[0] > b[2] || r[3] < b[1] || r[1] > b[3]));
      const fam = '"Barlow Semi Condensed","Barlow",system-ui,sans-serif', tamBase = k < 40 ? 11.5 : k < 100 ? 13.5 : 15.5;   // o nome encolhe com o zoom em vez de sumir
      for (const { c, p } of ordem) {
        if (this.lf) break;   // motor Leaflet: os nomes são os do próprio mapa (sem nome duplicado)
        const forca = c.key === this.sel || c.key === this.hover;
        const grande = (c.notas || 0) > 15;   // cidade com mais de 15 notas: nome um pouco maior
        ctx.font = '700 ' + (tamBase + (grande ? 2.5 : 0)) + 'px ' + fam;
        if (this.limpo && !forca && c.estado === 'completa') continue;   // limpo: cidade já completa em veículo fica sem nome (só ao passar o mouse/selecionar)
        const w = ctx.measureText(c.nome).width, ty = p.y + R_MARC + (this._mostrarPontos(c) && !c.fora ? 22 : 20);
        let r = [p.x - w / 2 - 4, ty - 14, p.x + w / 2 + 4, ty + 5], ty2 = ty;
        if (!forca && colide(r)) {   // sem lugar embaixo: tenta em cima da bolinha antes de desistir
          const t2 = p.y - R_MARC - 8, r2 = [p.x - w / 2 - 4, t2 - 14, p.x + w / 2 + 4, t2 + 5];
          if (colide(r2)) continue; r = r2; ty2 = t2;
        }
        caixas.push(r);
        ctx.fillStyle = P.escuro ? 'rgba(5,22,26,.78)' : 'rgba(255,255,255,.82)'; this._pilula(ctx, r[0] + 1, r[1] + 1, r[2] - r[0] - 2, r[3] - r[1], 7); ctx.fill();
        ctx.fillStyle = c.fora ? P.mudo : P.tinta; ctx.fillText(c.nome, p.x, ty2);
      }
      /* …depois os municípios sem entrega, em cinza claro, só para você se situar */
      this._nTodas = 0;
      if (!this.lf && k >= 28 && this.todas.length) {
        ctx.font = '500 10.5px "Barlow","Barlow Semi Condensed",system-ui,sans-serif';
        let n = 0;
        for (const t of this.todas) {
          if (n > 650) break;
          if (com.has(t.code)) continue;
          const px = (X(t.lon) - cx) * k + W / 2, py = (Y(t.lat) - cy) * k + H / 2;
          if (px < 10 || py < 10 || px > W - 10 || py > H - 10) continue;
          const w = ctx.measureText(t.nome).width, r = [px - w / 2 - 2, py + 1, px + w / 2 + 2, py + 15];
          if (colide(r)) continue;
          caixas.push(r); n++;
          ctx.beginPath(); ctx.arc(px, py, 2, 0, 6.2832); ctx.fillStyle = P.apagado; ctx.fill();
          ctx.lineWidth = 3; ctx.strokeStyle = P.fundo; ctx.strokeText(t.nome, px, py + 12);
          ctx.fillStyle = P.apagado; ctx.fillText(t.nome, px, py + 12);
        }
        this._nTodas = n;
      }
      if (this._comTiles) { ctx.font = '500 10px system-ui,sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = P.escuro ? 'rgba(200,225,225,.75)' : 'rgba(40,60,60,.75)'; ctx.fillText(this.tipoFundo && !(this.tipoFundo === 'ruas' && !P.escuro) ? 'Mapa: Esri, HERE, Garmin, © OpenStreetMap' : '© OpenStreetMap · OpenFreeMap', W - 8, H - 6); }
      ctx.textAlign = 'start';
    }


    /* os trechos (de uma parada à outra) de uma rota, já com a pista quando ela chegou */
    /* o que realmente se desenha: com "Base: Não" some só o trecho base → 1ª cidade (ele continua calculado) */
    _trechosDesenho(r) { return this._trechosDe(r).filter(t => (this.baseLinha || !t.deBase) && (this.retornoLinha || !t.volta)); }
    _trechosDe(r) {
      const chave = (a, b) => RT.vias.chave(a, b);   // a MESMA chave do vias.js (com o sufixo do modo): sem isso o trecho não achava a estrada e a linha ficava em curva
      const mesmo = (a, b) => Math.abs(a.lon - b.lon) < 1e-4 && Math.abs(a.lat - b.lat) < 1e-4;
      const cids = r.pontos.map(q => this.porChave.get(q.key)).filter(Boolean);
      const seq = this.base && this.mostrarBase ? [this.base, ...cids] : cids, out = [];
      for (let i = 1; i < seq.length; i++) { if (mesmo(seq[i - 1], seq[i])) continue; const key = chave(seq[i - 1], seq[i]); out.push({ a: seq[i - 1], b: seq[i], key, deBase: i === 1 && seq[0] === this.base, per: this.viasLigadas ? this.pernas.get(key) || null : null }); }
      /* a VOLTA (última cidade → base) existe sempre (entra no KM e no tempo); só é DESENHADA com "Retorno: Sim" */
      if (this.base && this.mostrarBase && cids.length && !mesmo(cids[cids.length - 1], this.base)) { const a = cids[cids.length - 1], key = chave(a, this.base); out.push({ a, b: this.base, key, volta: true, per: this.viasLigadas ? this.pernas.get(key) || null : null }); }
      return out;
    }
    /* Faixas: onde mais de uma rota passa pelo MESMO pedaço de estrada, cada uma ganha um deslocamento lateral
       (em "unidades de faixa": -0,5 e +0,5 para duas; -1, 0 e +1 para três...). A ordem é sempre a mesma ao longo do
       trecho compartilhado e a transição é suavizada, então as linhas se afastam e voltam a se juntar sem pulo. */
    _calcularLanes() {
      this._lanesSujo = false; this._lanes = new Map();
      if (!this.viasLigadas) return;
      const Q = 0.0025, cel = (x, y) => Math.round(x / Q) + ',' + Math.round(y / Q);
      const celulas = new Map(), pernas = [];
      for (const r of this.rotas) for (const t of this._trechosDe(r)) {
        if (!t.per) continue; pernas.push({ rid: r.id, t });
        const w = t.per.w, n = w.length / 2;
        for (let j = 0; j < n; j++) {
          const reg = (x, y) => { const c = cel(x, y); let s = celulas.get(c); if (!s) { s = new Set(); celulas.set(c, s); } s.add(r.id); };
          reg(w[2 * j], w[2 * j + 1]);
          if (j + 1 < n) { const dx = w[2 * j + 2] - w[2 * j], dy = w[2 * j + 3] - w[2 * j + 1], d = Math.hypot(dx, dy), passos = Math.floor(d / (Q * 0.7)); for (let s = 1; s <= passos; s++) reg(w[2 * j] + dx * s / (passos + 1), w[2 * j + 1] + dy * s / (passos + 1)); }
        }
      }
      for (const { rid, t } of pernas) {
        const w = t.per.w, n = w.length / 2, u = new Float32Array(n); let algum = false;
        for (let j = 0; j < n; j++) { const s = celulas.get(cel(w[2 * j], w[2 * j + 1])); if (s && s.size > 1) { const ids = [...s].sort((a, b) => a - b); u[j] = ids.indexOf(rid) - (ids.length - 1) / 2; algum = true; } }
        if (!algum) continue;
        const J = Math.min(14, Math.max(2, Math.floor(n / 8))), acc = new Float32Array(n + 1); // média móvel: transição suave
        for (let j = 0; j < n; j++) acc[j + 1] = acc[j] + u[j];
        const lis = new Float32Array(n);
        for (let j = 0; j < n; j++) { const a = Math.max(0, j - J), b = Math.min(n, j + J + 1); lis[j] = (acc[b] - acc[a]) / (b - a); }
        /* perto das cidades as faixas se juntam (nada de laço em volta da bolinha): o deslocamento vai a zero nos ~3 km das pontas */
        const cumL = new Float32Array(n); for (let j = 1; j < n; j++) cumL[j] = cumL[j - 1] + Math.hypot(w[2 * j] - w[2 * j - 2], w[2 * j + 1] - w[2 * j - 1]);
        const tot = cumL[n - 1], R = 0.0095 * 3;
        for (let j = 0; j < n; j++) lis[j] *= Math.max(0, Math.min(1, cumL[j] / R, (tot - cumL[j]) / R));
        this._lanes.set(rid + '|' + t.key, lis);
      }
    }
    lanesDe(rid, key) { if (this._lanesSujo || !this._lanes) this._calcularLanes(); return this._lanes.get(rid + '|' + key) || null; }
    _pilula(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
    /* ---------- fundo de estradas: mapa NOSSO (MapLibre + dados abertos), por baixo do canvas ---------- */
    async _iniciarFundo() {
      if (this.semBase || this.lf || this.fundoMl || this._criandoFundo || !this.estradas) return;
      this._criandoFundo = true;
      try {
        const escuro = this._paleta().escuro;
        const map = await RT.fundo.criar(this.baseEl, escuro, this.tipoFundo);
        this.fundoMl = map; this.fundoOk = true; this._ultSync = null; try { map.resize(); } catch (e) { /* ok */ } this._bgSujo = this.sujo = true;
      } catch (e) { this.fundoOk = false; console.warn('o fundo de estradas não carregou; o mapa segue só com os contornos', e); }
      this._criandoFundo = false;
    }
    /* leva o mapa de fundo para a mesma vista do canvas (centro e zoom) */
    _syncFundo() {
      const mp = this.fundoMl; if (!mp || this.lf || !this.estradas || !this.W) return;
      const { cx, cy, k } = this.v, key = cx.toFixed(6) + '|' + cy.toFixed(6) + '|' + k.toFixed(4) + '|' + this.W + 'x' + this.H;
      /* o fundo pode ter nascido com o tamanho de um instante antes do layout terminar: confere e corrige */
      try { const c = mp.getCanvas(); if (c && (Math.abs(c.clientWidth - this.W) > 1 || Math.abs(c.clientHeight - this.H) > 1)) { mp.resize(); } } catch (e) { /* ok */ }
      if (key === this._ultSync) return; this._ultSync = key;
      const merc = -cy, lat = (2 * Math.atan(Math.exp(merc * RAD)) - Math.PI / 2) / RAD;
      mp.jumpTo({ center: [cx, lat], zoom: Math.log2(360 * k / 512), bearing: 0, pitch: 0 });
    }
    _pontos(ctx, c, p, P) {
      const n = c.clientes.length, max = 60, E = this.lf && RT.end && RT.end.ligado ? RT.end : null;
      let anel = 0;
      for (let i = 0; i < n; i++) {
        const cl = c.clientes[i]; let x, y, geo = null;
        if (E && cl.cl) { geo = E.ler(cl.cl, c); if (!geo && (this.v.k >= K_ENDER || c.key === this.sel)) E.pedir(cl.cl, c, c.key === this.sel); }
        if (geo) {   // endereço achado no mapa (Nominatim): o ponto vai para a rua dele
          x = (X(geo.lon) - this.v.cx) * this.v.k + this.W / 2; y = (Y(geo.lat) - this.v.cy) * this.v.k + this.H / 2;
          if (x < -20 || y < -20 || x > this.W + 20 || y > this.H + 20) continue;
          ctx.beginPath(); ctx.arc(x, y, 5.2, 0, 6.2832); ctx.fillStyle = cl.cor || P.livre; ctx.fill();
          ctx.lineWidth = 2; ctx.strokeStyle = cl.parcial ? '#F4C21F' : (P.escuro ? '#071E22' : '#fff'); if (geo.prec === 'bairro') ctx.setLineDash([2, 2]); ctx.stroke(); ctx.setLineDash([]);
          if (this.v.k >= K_ROTULO_END && cl.cl.end) {
            const t = cl.cl.end + (cl.cl.num ? ', ' + cl.cl.num : '');
            ctx.font = '600 11px "Barlow Semi Condensed",system-ui,sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineWidth = 3; ctx.strokeStyle = P.escuro ? '#071E22' : '#fff'; ctx.strokeText(t, x + 9, y); ctx.fillStyle = P.tinta; ctx.fillText(t, x + 9, y); ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
          }
          continue;
        }
        if (anel >= max) continue;
        const ang = anel * 2.399963, rad = R_MARC + 9 + 4.6 * Math.sqrt(anel); anel++;
        x = p.x + Math.cos(ang) * rad; y = p.y + Math.sin(ang) * rad;
        ctx.beginPath(); ctx.arc(x, y, 3.8, 0, 6.2832);
        ctx.fillStyle = cl.cor || P.livre; ctx.fill();
        ctx.lineWidth = 1.3; ctx.strokeStyle = cl.parcial ? '#F4C21F' : (P.escuro ? '#071E22' : '#fff'); ctx.stroke();
      }
      if (anel >= max && n > anel) {
        ctx.font = '700 10px "Barlow Semi Condensed",system-ui,sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
        ctx.fillStyle = P.tinta; ctx.fillText('+' + (n - anel), p.x + R_MARC + 8, p.y + R_MARC + 14);
        ctx.textAlign = 'center';
      }
    }
    _marcador(ctx, c, p, P) {
      const sel = c.key === this.sel, hov = c.key === this.hover;
      if (c.coletaSo) {   // coleta numa cidade sem nota hoje: bolinha laranja cheia com "!" (clique escolhe a rota)
        const r = R_MARC - 1;
        if (sel || hov) { ctx.beginPath(); ctx.arc(p.x, p.y, r + 6, 0, 6.2832); ctx.fillStyle = 'rgba(255,140,0,.45)'; ctx.fill(); }
        ctx.beginPath(); ctx.arc(p.x, p.y, r + 2, 0, 6.2832); ctx.fillStyle = P.escuro ? '#071E22' : '#fff'; ctx.fill();
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.fillStyle = c.coletaCor || '#FF8C00'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = c.coletaCor ? '#fff' : '#9A4F00'; ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.font = '900 ' + Math.round(r * 1.4) + 'px Barlow, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('!', p.x, p.y + 1);
        return;
      }
      if (c.amar) {   // bolinha amarela com relógio: agendamento deixado na rota, ainda sem carro
        const r = R_MARC - 1;
        if (sel || hov) { ctx.beginPath(); ctx.arc(p.x, p.y, r + 6, 0, 6.2832); ctx.fillStyle = 'rgba(244,194,31,.45)'; ctx.fill(); }
        ctx.beginPath(); ctx.arc(p.x, p.y, r + 2, 0, 6.2832); ctx.fillStyle = P.escuro ? '#071E22' : '#fff'; ctx.fill();
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.fillStyle = '#F4C21F'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#8A6A00'; ctx.stroke();
        this._relogio(ctx, p.x, p.y, 8, true);
        return;
      }
      if (c.baseSo) {   // ficou na Base: bolinha vermelha
        const r = R_MARC - 1;
        if (sel || hov) { ctx.beginPath(); ctx.arc(p.x, p.y, r + 6, 0, 6.2832); ctx.fillStyle = 'rgba(229,22,15,.4)'; ctx.fill(); }
        ctx.beginPath(); ctx.arc(p.x, p.y, r + 2, 0, 6.2832); ctx.fillStyle = P.escuro ? '#071E22' : '#fff'; ctx.fill();
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.fillStyle = '#E5160F'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#7A0A06'; ctx.stroke();
        return;
      }
      if (c.cinza) {   // bolinha cinza com listras brancas: a cidade não vai hoje
        const r = R_MARC - 1;
        if (sel || hov) { ctx.beginPath(); ctx.arc(p.x, p.y, r + 6, 0, 6.2832); ctx.fillStyle = 'rgba(160,170,175,.45)'; ctx.fill(); }
        ctx.beginPath(); ctx.arc(p.x, p.y, r + 2, 0, 6.2832); ctx.fillStyle = P.escuro ? '#071E22' : '#fff'; ctx.fill();
        ctx.save(); ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.clip(); ctx.fillStyle = P.escuro ? '#56666B' : '#9AA7AA'; ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
        ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2.2; for (let d = -r * 2; d < r * 2; d += 6) { ctx.beginPath(); ctx.moveTo(p.x + d - r, p.y + r); ctx.lineTo(p.x + d + r, p.y - r); ctx.stroke(); } ctx.restore();
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.lineWidth = 2; ctx.strokeStyle = '#7d8b8f'; ctx.stroke();
        if (c.agend) this._relogio(ctx, p.x, p.y, 8, true);   // só tem agendamento: cinza (fora da rota) com o relógio
        return;
      }
      if (c.fora) { // cidade fora de rota: bolinha cinza discreta (continua clicável)
        const r = 9.5, laranja = P.escuro ? '#FFB454' : '#C2410C';
        if (sel || hov) { ctx.beginPath(); ctx.arc(p.x, p.y, r + 6, 0, 6.2832); ctx.fillStyle = 'rgba(255,180,84,.45)'; ctx.fill(); }
        ctx.beginPath(); ctx.arc(p.x, p.y, r + 2.5, 0, 6.2832); ctx.fillStyle = P.escuro ? 'rgba(4,16,19,.85)' : 'rgba(255,255,255,.9)'; ctx.fill(); // contorno que separa do fundo
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.fillStyle = P.escuro ? '#4A3412' : '#FFE8D1'; ctx.fill();
        ctx.setLineDash([4, 3]); ctx.lineWidth = 2.6; ctx.strokeStyle = laranja; ctx.stroke(); ctx.setLineDash([]);
        ctx.beginPath(); ctx.arc(p.x, p.y, 2.6, 0, 6.2832); ctx.fillStyle = laranja; ctx.fill();
        if (c.estado === 'completa') this._selo(ctx, p.x + r + 3, p.y - r - 3, '#1B9A53', 'ok');
        else if (c.estado === 'parcial') this._selo(ctx, p.x + r + 3, p.y - r - 3, '#F4C21F', '!');
        return;
      }
      const r = R_MARC;
      if (sel || hov) { ctx.beginPath(); ctx.arc(p.x, p.y, r + 6, 0, 6.2832); ctx.fillStyle = sel ? 'rgba(110,225,220,.55)' : 'rgba(110,225,220,.3)'; ctx.fill(); }
      ctx.beginPath(); ctx.arc(p.x, p.y, r + 2, 0, 6.2832); ctx.fillStyle = P.escuro ? '#071E22' : '#fff'; ctx.fill();
      const cores = c.cores || [];
      const alocFrac = c.total ? c.alocadas / c.total : 0;
      if (!cores.length) {
        ctx.beginPath(); ctx.arc(p.x, p.y, r - 1, 0, 6.2832); ctx.fillStyle = P.sup; ctx.fill();
        ctx.lineWidth = 2.8; ctx.strokeStyle = P.teal; ctx.stroke();
      } else {
        const tot = cores.reduce((s, x) => s + x.frac, 0) || 1;
        let a = -Math.PI / 2;
        for (const f of cores) {
          const fim = a + (f.frac / tot) * alocFrac * 6.2832;
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.arc(p.x, p.y, r - 1, a, fim >= a + 6.28 ? a + 6.2831 : fim); ctx.closePath();
          ctx.fillStyle = f.cor; ctx.fill(); a = fim;
        }
        if (alocFrac < 0.999) {
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.arc(p.x, p.y, r - 1, a, -Math.PI / 2 + 6.2832); ctx.closePath();
          ctx.fillStyle = P.sup; ctx.fill();
        }
        ctx.beginPath(); ctx.arc(p.x, p.y, r - 1, 0, 6.2832); ctx.lineWidth = 1.8; ctx.strokeStyle = cores[0].cor; ctx.stroke();
      }
      /* selos para FORA do círculo (não cobrem a cor do carro): verde = tudo em carro · amarelo ! = falta nota */
      if (c.estado === 'completa') this._selo(ctx, p.x + r + 4, p.y - r - 4, '#1B9A53', 'ok');
      else if (c.estado === 'parcial') this._selo(ctx, p.x + r + 4, p.y - r - 4, '#F4C21F', '!');
    }
    _relogio(ctx, x, y, r, simples) {   // relógio: a cidade tem nota de agendamento (sozinha = bolinha amarela; com outras notas = selo azul no canto)
      if (!simples) { ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fillStyle = '#2F6FDE'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = this._cores && this._cores.escuro ? '#071E22' : '#fff'; ctx.stroke(); }
      ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = simples ? '#3B2C00' : '#fff'; ctx.lineWidth = simples ? 2 : 1.8;
      const a = r * 0.62; ctx.beginPath(); ctx.moveTo(x, y - a); ctx.lineTo(x, y); ctx.lineTo(x + a * 0.7, y + a * 0.35); ctx.stroke();
      if (simples) { ctx.beginPath(); ctx.arc(x, y, r - 1.5, 0, 6.2832); ctx.lineWidth = 1.6; ctx.stroke(); }
      ctx.restore();
    }
    _coletaFora(ctx, x, y) {   // "!" VERMELHO em cima da cidade: tem COLETA cadastrada num lugar fora de rota
      ctx.save(); ctx.beginPath(); ctx.arc(x, y, 12, 0, 6.2832); ctx.fillStyle = '#E03131'; ctx.fill(); ctx.lineWidth = 2.6; ctx.strokeStyle = this._cores && this._cores.escuro ? '#071E22' : '#fff'; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.fillRect(x - 1.7, y - 7, 3.4, 8); ctx.beginPath(); ctx.arc(x, y + 5.2, 2, 0, 6.2832); ctx.fill(); ctx.restore();
    }
    _estrela(ctx, x, y) {   // ESTRELA de prioridade (maior que os outros símbolos): há nota marcada como prioridade na cidade
      const R = 16, r = 7;
      ctx.save(); ctx.beginPath();
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r : R; ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
      ctx.closePath(); ctx.fillStyle = '#FFC400'; ctx.fill(); ctx.lineJoin = 'round'; ctx.lineWidth = 2.6; ctx.strokeStyle = this._cores && this._cores.escuro ? '#071E22' : '#8A5A00'; ctx.stroke();
      ctx.restore();
    }
    _verificar(ctx, p) {   // VERIFICAR: aura vermelha pulsando + anel tracejado + selo (lembrete de ver um B.O. nesta cidade)
      const t = this._t || 0, ciclo = this.animarRotas ? (t / 1100) % 1 : 0.35, R = R_MARC;
      ctx.save();
      for (const d of [0, 0.5]) { const f = (ciclo + d) % 1; ctx.beginPath(); ctx.arc(p.x, p.y, R + 4 + f * 34, 0, 6.2832); ctx.fillStyle = 'rgba(255,23,68,' + (0.34 * (1 - f)).toFixed(3) + ')'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,23,68,' + (0.85 * (1 - f)).toFixed(3) + ')'; ctx.stroke(); }
      ctx.beginPath(); ctx.arc(p.x, p.y, R + 8, 0, 6.2832); ctx.setLineDash([6, 4]); ctx.lineDashOffset = -(t / 60) % 10; ctx.lineWidth = 3.4; ctx.strokeStyle = '#FF1744'; ctx.stroke(); ctx.setLineDash([]);
      ctx.font = '800 10.5px "Barlow Semi Condensed",system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const w = ctx.measureText('VERIFICAR').width + 12, y = p.y + R + 22;
      ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(p.x - w / 2, y - 8.5, w, 17, 8.5); else ctx.rect(p.x - w / 2, y - 8.5, w, 17);
      ctx.fillStyle = '#FF1744'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = this._cores && this._cores.escuro ? '#071E22' : '#fff'; ctx.stroke(); ctx.fillStyle = '#fff'; ctx.fillText('VERIFICAR', p.x, y + 0.5);
      ctx.restore();
    }
    _caminhao(ctx, x, y, nivel) {   // caminhãozinho: LARANJA = reentrega D+1 (de ontem) · VERMELHO LATEJANDO = D+2 ou mais (ficou no chão 2 dias ou mais)
      const escuro = this._cores && this._cores.escuro, forte = nivel >= 2, cor = forte ? '#F5200F' : '#F76707';
      ctx.save();
      if (forte) { const f = (performance.now() % 900) / 900, r = 11.5 + 9 * f; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fillStyle = 'rgba(245,32,15,' + (0.55 * (1 - f)).toFixed(3) + ')'; ctx.fill(); ctx.beginPath(); ctx.arc(x, y, 14.5, 0, 6.2832); ctx.lineWidth = 2.4; ctx.strokeStyle = 'rgba(245,32,15,' + (0.35 + 0.5 * (1 - f)).toFixed(3) + ')'; ctx.stroke(); }
      ctx.beginPath(); ctx.arc(x, y, forte ? 12.5 : 11.5, 0, 6.2832); ctx.fillStyle = cor; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = escuro ? '#071E22' : '#fff'; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.fillRect(x - 7, y - 4.5, 8, 7); ctx.beginPath(); ctx.moveTo(x + 1.5, y - 2.5); ctx.lineTo(x + 4.5, y - 2.5); ctx.lineTo(x + 7, y + 0.5); ctx.lineTo(x + 7, y + 2.5); ctx.lineTo(x + 1.5, y + 2.5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = cor; for (const dx of [-3.8, 3.8]) { ctx.beginPath(); ctx.arc(x + dx, y + 3.4, 2.4, 0, 6.2832); ctx.fill(); }
      ctx.fillStyle = '#fff'; for (const dx of [-3.8, 3.8]) { ctx.beginPath(); ctx.arc(x + dx, y + 3.4, 1.3, 0, 6.2832); ctx.fill(); }
      ctx.restore();
    }
    _casa(ctx, x, y) {   // casinha VERMELHA: a nota (única) da cidade ficou na Base
      const esc = this._cores && this._cores.escuro, w = 22, h = 20, x0 = x - w / 2, y0 = y - h / 2;
      ctx.save(); ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x0 + w, y0 + 9); ctx.lineTo(x0 + w - 3, y0 + 9); ctx.lineTo(x0 + w - 3, y0 + h); ctx.lineTo(x0 + 3, y0 + h); ctx.lineTo(x0 + 3, y0 + 9); ctx.lineTo(x0, y0 + 9); ctx.closePath();
      ctx.fillStyle = '#E5160F'; ctx.fill(); ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.strokeStyle = esc ? '#fff' : '#7A0A06'; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.fillRect(x - 2.6, y0 + 12, 5.2, h - 12); ctx.restore();
    }
    _papel(ctx, x, y) {   // folha de papel: há observação para esta cidade hoje
      const w = 15, h = 19, x0 = x - w / 2, y0 = y - h / 2, d = 5;
      ctx.save(); ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + w - d, y0); ctx.lineTo(x0 + w, y0 + d); ctx.lineTo(x0 + w, y0 + h); ctx.lineTo(x0, y0 + h); ctx.closePath();
      ctx.fillStyle = '#FFF4B8'; ctx.fill(); ctx.lineWidth = 1.8; ctx.strokeStyle = this._cores && this._cores.escuro ? '#071E22' : '#7A5C00'; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x0 + w - d, y0); ctx.lineTo(x0 + w - d, y0 + d); ctx.lineTo(x0 + w, y0 + d); ctx.lineWidth = 1.2; ctx.stroke();
      ctx.lineWidth = 1.4; ctx.strokeStyle = '#7A5C00'; for (const k of [9, 12.5, 16]) { ctx.beginPath(); ctx.moveTo(x0 + 3, y0 + k); ctx.lineTo(x0 + w - 3, y0 + k); ctx.stroke(); }
      ctx.restore();
    }
    _selo(ctx, x, y, cor, t) {
      ctx.beginPath(); ctx.arc(x, y, 9.5, 0, 6.2832); ctx.fillStyle = cor; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = this._cores && this._cores.escuro ? '#071E22' : '#fff'; ctx.stroke();
      if (t === 'fer') { ctx.fillStyle = '#fff'; ctx.font = '800 12px "Barlow Semi Condensed",system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('F', x, y + 0.5); }
      else if (t === 'ok') {
        ctx.beginPath(); ctx.moveTo(x - 4.4, y + 0.3); ctx.lineTo(x - 1.2, y + 3.6); ctx.lineTo(x + 4.6, y - 3.4);
        ctx.lineWidth = 2.6; ctx.strokeStyle = '#fff'; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
      } else {
        ctx.fillStyle = '#3B2C00'; ctx.fillRect(x - 1.3, y - 5.2, 2.6, 6.4); ctx.beginPath(); ctx.arc(x, y + 4.4, 1.6, 0, 6.2832); ctx.fill();
      }
    }
    destruir() { cancelAnimationFrame(this._raf); this.ro.disconnect(); this.cv.remove(); }
  }
  RT.Mapa = Mapa;
})(typeof window !== 'undefined' ? window : globalThis);
