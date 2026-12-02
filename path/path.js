/* Health Path · KM e valor do frete de uma rota que SEMPRE sai da base de Araraquara e volta para ela.
   - As cidades podem ser digitadas em qualquer ordem: o app arruma a sequência pelo mapa (cidades mais próximas primeiro, sem vai-e-volta).
   - Ida = base → … → última cidade; volta = última cidade → base, cada trecho pela rota mais RÁPIDA (como o Google Maps).
     KM e tempo = média de dois serviços de rota (Valhalla e OSRM, OpenStreetMap). Sem trânsito.
   - Motorista/placa: vem da planilha de agregados que o Tiago carrega NESTE aparelho (fica só no navegador, nunca no site nem no GitHub).
     A FAIXA DE CÁLCULO (R$ por km) É SEGREDO: nunca aparece na tela, no texto copiado, em dica, nem em console. Só o valor total do frete.
   - Para fora só saem as coordenadas das sedes das cidades (IBGE) e os pedaços do mapa de fundo (Esri). Nunca nome, placa ou valor.
   - PRECISA DE REDE: toda consulta é feita na hora (nada de resultado guardado). */
(function () {
  'use strict';
  const VERSAO = '2.0.0';
  const VAL = 'https://valhalla1.openstreetmap.de/route', OSRM = 'https://routing.openstreetmap.de/routed-car/';
  /* mapa de fundo SEM nomes de cidade (os nomes são do app): Esri cinza-claro / cinza-escuro, conforme o tema */
  const TILE = () => 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_' + (document.documentElement.getAttribute('data-tema') === 'claro' ? 'Light' : 'Dark') + '_Gray_Base/MapServer/tile/';
  const BASE_COD = '3503208';   // Araraquara/SP: todos os veículos saem e voltam para cá
  const MIN_LINHAS = 4, MAX_LINHAS = 11;   // linhas de cidade além da base (base + 4 = 5 linhas fixas)
  const $ = s => document.querySelector(s);
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 /]/g, ' ').replace(/\s+/g, ' ').trim();
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const ls = { ler(k, d) { try { const v = localStorage.getItem('hp:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, gravar(k, v) { try { localStorage.setItem('hp:' + k, JSON.stringify(v)); return true; } catch (e) { return false; } }, tirar(k) { try { localStorage.removeItem('hp:' + k); } catch (e) { /* ok */ } } };
  const ss = { ler(k, d) { try { const v = sessionStorage.getItem('hp:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, gravar(k, v) { try { sessionStorage.setItem('hp:' + k, JSON.stringify(v)); } catch (e) { /* ok */ } } };
  const EMBUTIDO = window.parent !== window;
  let MUN = [], BASE = null, ocupado = false, ultimo = null;

  /* ---------- cidades ---------- */
  async function carregarCidades() {
    let bruto = window.__MUN;   // versão de arquivo único: as cidades vão junto no próprio HTML
    if (!bruto) { const r = await fetch('data/municipios.json'); bruto = await r.json(); }
    MUN = Object.entries(bruto).map(([code, v]) => ({ code, nome: v[0], uf: v[1], lat: v[2], lon: v[3], n: norm(v[0]) }));
    MUN.sort((x, y) => x.nome.length - y.nome.length || x.nome.localeCompare(y.nome, 'pt-BR'));
    BASE = MUN.find(m => m.code === BASE_COD);
  }
  function acharCidade(txt) {
    const t = norm(txt); if (t.length < 2) return [];
    const [nome, uf] = t.split('/').map(s => s.trim());
    const out = [];
    for (const m of MUN) {
      if (uf && !m.uf.toLowerCase().startsWith(uf)) continue;
      if (m.n.startsWith(nome)) out.push([0, m]); else if (nome.length >= 3 && m.n.includes(nome)) out.push([1, m]);
    }
    return out.sort((x, y) => x[0] - y[0] || x[1].nome.length - y[1].nome.length).slice(0, 8).map(x => x[1]);
  }
  const rotulo = m => m.nome + '/' + m.uf;

  /* ---------- cadastro de motoristas (da planilha, só neste aparelho) ---------- */
  let CAD = [];
  const placaN = p => String(p || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  function lerCad() { const l = ls.ler('cad', []); CAD = Array.isArray(l) ? l.filter(x => x && x.n && x.p).map(x => ({ n: String(x.n), p: String(x.p), t: String(x.t || ''), f: typeof x.f === 'number' && x.f > 0 ? x.f : null, k: norm(x.n), pk: placaN(x.p) })) : []; }
  function acharMot(txt) {
    const t = norm(txt), pk = placaN(txt); if (!t) return [];
    const out = [];
    for (const m of CAD) {
      if (pk.length >= 2 && m.pk.startsWith(pk)) out.push([0, m]);
      else if (t.split(' ').every(w => m.k.split(' ').some(x => x.startsWith(w)))) out.push([1, m]);
      else if (t.length >= 3 && (m.k.includes(t) || (pk.length >= 3 && m.pk.includes(pk)))) out.push([2, m]);
    }
    return out.sort((a, b) => a[0] - b[0] || a[1].n.localeCompare(b[1].n, 'pt-BR')).slice(0, 10).map(x => x[1]);
  }
  const rotMot = m => m.n + ' · ' + m.p;
  const titulo = s => String(s).toLowerCase().replace(/(^|\s)(\S)/g, (a, b, c) => b + c.toUpperCase()).replace(/ (De|Da|Do|Dos|Das|E) /g, w => w.toLowerCase());
  function tipoDe(cab) {
    const c = norm(cab);
    if (/fiorino/.test(c)) return 'Fiorino'; if (/van/.test(c) && /bau/.test(c)) return 'Van baú'; if (/van/.test(c)) return 'Van'; if (/caminh/.test(c)) return 'Caminhão';
    return titulo(cab || 'Veículo');
  }

  /* leitor de .xlsx sem biblioteca: o .xlsx é um zip com XML dentro */
  async function lerXlsx(buf) {
    const u8 = new Uint8Array(buf), dv = new DataView(buf), td = new TextDecoder();
    let e = u8.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('não é uma planilha .xlsx');
    const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const arq = {};
    for (let i = 0; i < n && p + 46 <= u8.length; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const met = dv.getUint16(p + 10, true), tam = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
      arq[td.decode(u8.subarray(p + 46, p + 46 + nl))] = { met, tam, lo }; p += 46 + nl + xl + cl;
    }
    const abrir = async nome => {
      const f = arq[nome]; if (!f) return null;
      const ini = f.lo + 30 + dv.getUint16(f.lo + 26, true) + dv.getUint16(f.lo + 28, true), dado = u8.subarray(ini, ini + f.tam);
      if (f.met === 0) return td.decode(dado);
      if (f.met !== 8 || typeof DecompressionStream === 'undefined') throw new Error('este navegador não abre a planilha');
      return new Response(new Blob([dado]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    };
    const xml = s => new DOMParser().parseFromString(s, 'application/xml');
    const ssx = await abrir('xl/sharedStrings.xml'), compart = ssx ? [...xml(ssx).getElementsByTagName('si')].map(si => [...si.getElementsByTagName('t')].filter(t => t.parentNode.nodeName !== 'rPh').map(t => t.textContent).join('')) : [];
    const col = r => { let c = 0; for (const ch of r.replace(/\d+/g, '')) c = c * 26 + ch.charCodeAt(0) - 64; return c; };
    const abas = Object.keys(arq).filter(k => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort((a, b) => parseInt(a.match(/\d+/)) - parseInt(b.match(/\d+/)));
    const lista = [];
    for (const aba of abas) {
      const g = {};
      for (const c of xml(await abrir(aba)).getElementsByTagName('c')) {
        const r = c.getAttribute('r') || '', t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0];
        let val = t === 'inlineStr' ? c.textContent : v ? v.textContent : null;
        if (val == null) continue;
        if (t === 's') val = compart[+val] ?? ''; else if (!t || t === 'n') val = Number(val);
        g[r.replace(/[A-Z]+/, '') + ':' + col(r)] = val;
      }
      const cel = (l, c) => g[l + ':' + c];
      for (const k of Object.keys(g)) {
        if (norm(g[k]) !== 'placa') continue;
        const [l0, c] = k.split(':').map(Number), tipo = tipoDe(cel(l0, c - 1));
        for (let l = l0 + 1; l < l0 + 500; l++) {
          const nome = cel(l, c - 1), placa = cel(l, c);
          if (nome == null || String(nome).trim() === '' || norm(placa) === 'placa') break;
          if (placa == null || !placaN(placa)) continue;
          const fx = cel(l, c + 1), f = typeof fx === 'number' ? fx : Number(String(fx || '').replace(/[^\d,.-]/g, '').replace(',', '.'));
          lista.push({ n: titulo(String(nome).trim()), p: String(placa).trim().toUpperCase(), t: tipo, f: isFinite(f) && f > 0 ? Math.round(f * 10000) / 10000 : null });
        }
      }
      if (lista.length) break;
    }
    return lista;
  }
  async function importarPlanilha(arquivo) {
    if (!arquivo) return;
    if (arquivo.size > 5 * 1024 * 1024) return toast('Planilha grande demais (mais de 5 MB).');
    try {
      const l = await lerXlsx(await arquivo.arrayBuffer());
      if (!l.length) return toast('Não achei motoristas nessa planilha (precisa das colunas PLACA e FAIXA DE CALCULO).');
      if (!ls.gravar('cad', l)) return toast('Não consegui guardar o cadastro neste navegador.');
      lerCad(); pintarCad(); toast(l.length + ' motoristas carregados neste aparelho.');
    } catch (e) { toast('Não consegui ler a planilha: ' + ((e && e.message) || e) + '.'); }
  }
  function pintarCad() {
    const n = CAD.length, el = $('#cad-info');
    el.innerHTML = n ? '<b>' + n + '</b> motoristas cadastrados neste aparelho' : 'Nenhum motorista cadastrado neste aparelho. Carregue a planilha de agregados.';
    $('#bt-cad-apagar').hidden = !n; $('#bt-cad').textContent = n ? 'Trocar planilha' : 'Carregar planilha';
  }

  /* ---------- campos (motorista e cidades) ---------- */
  let campos = novasLinhas(), mot = null;
  function novasLinhas() { return Array.from({ length: MIN_LINHAS }, () => ({ m: null, txt: '' })); }
  function desenharCampos() {
    const box = $('#campos');
    box.innerHTML = '<div class="campo base"><span class="rot"><i class="pino a"></i>Saída e volta · base</span><div class="fixo" id="in-base" aria-label="Base de saída e volta: Araraquara, fixa">' + (BASE ? esc(rotulo(BASE)) : 'Araraquara/SP') + '<span>fixa</span></div></div>' +
      campos.map((c, i) => '<label class="campo" for="in-c' + i + '"><span class="rot"><i class="pino b"></i>Cidade ' + (i + 1) + '</span><input id="in-c' + i + '" data-i="' + i + '" type="text" inputmode="search" placeholder="' + ['Ex.: São Carlos', 'Ex.: Jaú', 'Ex.: Bauru', 'Ex.: Franca'][i % 4] + '" autocapitalize="words" spellcheck="false" role="combobox" aria-autocomplete="list" aria-expanded="false" value="' + esc(c.m ? rotulo(c.m) : (c.txt || '')) + '"><ul class="sug" role="listbox" hidden></ul></label>').join('');
    for (const inp of box.querySelectorAll('input')) ligarLista(inp, {
      achar: acharCidade, item: m => esc(m.nome) + '<span>' + m.uf + '</span>', texto: rotulo,
      limpar: () => { campos[+inp.dataset.i].m = null; campos[+inp.dataset.i].txt = inp.value; },
      escolher: m => { const i = +inp.dataset.i; campos[i].m = m; campos[i].txt = ''; const prox = document.querySelector('#in-c' + (i + 1)); if (prox) prox.focus(); }
    });
    $('#bt-add').disabled = campos.length >= MAX_LINHAS; $('#bt-menos').disabled = campos.length <= MIN_LINHAS;
  }
  function lerTextos() { for (const inp of document.querySelectorAll('#campos input')) { const c = campos[+inp.dataset.i]; if (c && !c.m) c.txt = inp.value; } }
  /* lista de sugestões que acompanha o que se digita (setas ↑ ↓ e Enter; Enter sem lista aberta = calcular) */
  function ligarLista(inp, o) {
    const ul = inp.parentElement.querySelector('.sug'); let itens = [], ativo = -1;
    const fechar = () => { ul.hidden = true; inp.setAttribute('aria-expanded', 'false'); ativo = -1; };
    const marcar = () => { [...ul.children].forEach((li, k) => li.setAttribute('aria-selected', String(k === ativo))); };
    const escolher = m => { inp.value = o.texto(m); fechar(); limparErro(); o.escolher(m); };
    inp.addEventListener('input', () => {
      o.limpar(); itens = o.achar(inp.value); ativo = itens.length ? 0 : -1;
      ul.innerHTML = itens.map((m, k) => '<li role="option" data-i="' + k + '">' + o.item(m) + '</li>').join('');
      ul.hidden = !itens.length; inp.setAttribute('aria-expanded', String(!!itens.length)); marcar();
    });
    inp.addEventListener('keydown', e => {
      if (ul.hidden || !itens.length) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); ativo = (ativo + 1) % itens.length; marcar(); ul.children[ativo].scrollIntoView({ block: 'nearest' }); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); ativo = (ativo - 1 + itens.length) % itens.length; marcar(); ul.children[ativo].scrollIntoView({ block: 'nearest' }); }
      else if (e.key === 'Enter' || e.key === 'Tab') { if (e.key === 'Tab' && e.shiftKey) return; e.preventDefault(); e.stopPropagation(); escolher(itens[Math.max(0, ativo)]); }
      else if (e.key === 'Escape') { e.stopPropagation(); fechar(); }
    });
    ul.addEventListener('pointerdown', e => { const li = e.target.closest('li'); if (li) { e.preventDefault(); escolher(itens[+li.dataset.i]); } });
    inp.addEventListener('blur', () => setTimeout(fechar, 120));
  }
  function ligarMotorista() {
    const inp = $('#in-mot');
    ligarLista(inp, {
      achar: acharMot, texto: rotMot,
      item: m => '<span class="s-n">' + esc(m.n) + '</span><span>' + esc(m.p) + ' · ' + esc(m.t) + '</span>',
      limpar: () => { mot = null; pintarMot(); },
      escolher: m => { mot = m; pintarMot(); const c = $('#in-c0'); if (c) c.focus(); }
    });
  }
  function pintarMot() { const el = $('#mot-sel'); el.hidden = !mot; if (mot) el.innerHTML = '<b>' + esc(mot.t) + '</b> · ' + esc(mot.p) + (mot.f ? '' : ' · <em>sem faixa de cálculo</em>'); }
  function resolverCidade(i) {
    const c = campos[i]; if (c.m) return c.m;
    const t = norm(c.txt || ''); if (!t) return null;
    const ex = acharCidade(c.txt).filter(m => m.n === t.split('/')[0].trim());
    if (ex.length === 1) { c.m = ex[0]; return ex[0]; }
    return undefined;   // digitou algo que não é cidade
  }
  function resolverMot() {
    if (mot) return mot;
    const t = $('#in-mot').value.trim(); if (!t) return null;
    const l = acharMot(t), pk = placaN(t), ex = l.filter(m => m.pk === pk || m.k === norm(t));
    if (ex.length === 1) { mot = ex[0]; return mot; }
    if (l.length === 1) { mot = l[0]; return mot; }
    return undefined;
  }

  /* ---------- arrumar a ordem das cidades ----------
     Sai da base, passa por todas as cidades e volta para a base pelo menor giro possível (sem vai-e-volta).
     Distância entre cidades: pela estrada (serviço OSRM, uma consulta só); se não responder, linha reta entre as sedes.
     O giro pode ser feito nos dois sentidos com a mesma distância: vai primeiro para a cidade MAIS PERTO da base. */
  function reta(a, b) {
    const r = Math.PI / 180, dLa = (b.lat - a.lat) * r, dLo = (b.lon - a.lon) * r;
    const h = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLo / 2) ** 2;
    return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  async function matrizDist(pts) {
    const ac = new AbortController(), to = setTimeout(() => ac.abort(), 12000);
    try {
      const r = await fetch(OSRM + 'table/v1/driving/' + pts.map(m => m.lon + ',' + m.lat).join(';') + '?annotations=distance', { signal: ac.signal, redirect: 'error' });
      clearTimeout(to); if (!r.ok) throw 0;
      const j = await r.json(), d = j && j.distances;
      if (j.code !== 'Ok' || !Array.isArray(d) || d.length !== pts.length || d.some(l => !Array.isArray(l) || l.length !== pts.length || l.some(v => v != null && !isFinite(v)))) throw 0;
      return (i, k) => d[i][k] == null ? reta(pts[i], pts[k]) * 1.3 : d[i][k] / 1000;
    } catch (e) { clearTimeout(to); return (i, k) => reta(pts[i], pts[k]); }
  }
  function melhorGiro(n, d) {   // pontos 0 (base) … n-1; devolve a ordem das cidades 1..n-1
    const k = n - 1; if (k <= 1) return k ? [1] : [];
    const T = 1 << k, dp = new Float64Array(T * k).fill(Infinity), de = new Int8Array(T * k).fill(-1);
    for (let j = 0; j < k; j++) dp[(1 << j) * k + j] = d(0, j + 1);
    for (let m = 1; m < T; m++) for (let j = 0; j < k; j++) {
      const v = dp[m * k + j]; if (!(m & (1 << j)) || v === Infinity) continue;
      for (let x = 0; x < k; x++) { if (m & (1 << x)) continue; const m2 = m | (1 << x), c = v + d(j + 1, x + 1); if (c < dp[m2 * k + x]) { dp[m2 * k + x] = c; de[m2 * k + x] = j; } }
    }
    let melhor = Infinity, j = -1; for (let x = 0; x < k; x++) { const c = dp[(T - 1) * k + x] + d(x + 1, 0); if (c < melhor - 1e-9) { melhor = c; j = x; } }
    const seq = []; for (let m = T - 1; j >= 0;) { seq.unshift(j + 1); const p = de[m * k + j]; m &= ~(1 << j); j = p; }
    const ida = d(0, seq[0]), volta = d(seq[seq.length - 1], 0);
    return volta < ida - 1e-6 ? seq.reverse() : seq;   // começa pela ponta mais perto da base
  }
  async function ordenar(cidades) {
    const pts = [BASE, ...cidades]; if (cidades.length < 2) return cidades;
    const d = await matrizDist(pts);
    return melhorGiro(pts.length, d).map(i => pts[i]);
  }

  /* ---------- rota (como o Google Maps: a mais rápida) ---------- */
  function decodificar(s) {
    const out = []; let i = 0, lat = 0, lon = 0;
    while (i < s.length) {
      let b, sh = 0, r = 0; do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32); lat += (r & 1) ? ~(r >> 1) : (r >> 1);
      sh = 0; r = 0; do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32); lon += (r & 1) ? ~(r >> 1) : (r >> 1);
      out.push([lon / 1e6, lat / 1e6]);
    }
    return out;
  }
  const simplificar = (c, max) => { if (c.length <= max) return c; const p = Math.ceil(c.length / max), o = c.filter((_, i) => i % p === 0); if (o[o.length - 1] !== c[c.length - 1]) o.push(c[c.length - 1]); return o; };
  async function viaValhalla(a, b) {
    const ac = new AbortController(), to = setTimeout(() => ac.abort(), 25000);
    try {
      const corpo = { locations: [{ lon: a.lon, lat: a.lat }, { lon: b.lon, lat: b.lat }], costing: 'auto', costing_options: { auto: { use_tolls: 1.0, use_ferry: 0.0 } }, directions_options: { units: 'kilometers', language: 'pt-BR' } };
      const r = await fetch(VAL, { method: 'POST', body: JSON.stringify(corpo), headers: { 'Content-Type': 'application/json' }, signal: ac.signal, redirect: 'error' });
      clearTimeout(to);
      const j = await r.json().catch(() => null);
      if (!r.ok) return { erro: j && j.error_code === 442 ? 'não há estrada ligando essas duas cidades' : 'o serviço de rotas respondeu ' + r.status };
      const t = j && j.trip, lg = t && t.legs && t.legs[0];
      if (!lg || typeof lg.shape !== 'string' || !t.summary || !isFinite(t.summary.length)) return { erro: 'resposta do serviço de rotas inválida' };
      const c = decodificar(lg.shape); if (c.length < 2) return { erro: 'resposta do serviço de rotas inválida' };
      return { ok: { coords: c, km: t.summary.length, min: (t.summary.time || 0) / 60, pedagio: typeof t.summary.has_toll === 'boolean' ? t.summary.has_toll : null } };
    } catch (e) { clearTimeout(to); return { erro: navigator.onLine === false ? 'sem internet' : 'não consegui falar com o serviço de rotas' }; }
  }
  async function viaOsrm(a, b) {
    const ac = new AbortController(), to = setTimeout(() => ac.abort(), 20000);
    try {
      const r = await fetch(OSRM + 'route/v1/driving/' + a.lon + ',' + a.lat + ';' + b.lon + ',' + b.lat + '?overview=full&geometries=geojson&alternatives=false', { signal: ac.signal, redirect: 'error' });
      clearTimeout(to); if (!r.ok) return null;
      const j = await r.json(), rt = j && j.routes && j.routes[0];
      if (j.code !== 'Ok' || !rt || !rt.geometry || !isFinite(rt.distance)) return null;
      return { coords: rt.geometry.coordinates, km: rt.distance / 1000, min: (rt.duration || 0) / 60 };
    } catch (e) { clearTimeout(to); return null; }
  }
  /* KM e tempo = média dos dois motores pela rota mais RÁPIDA (cada um sozinho erra para um lado; juntos chegam perto do Google). */
  async function trecho(a, b) {
    const [v, o] = await Promise.all([viaValhalla(a, b), viaOsrm(a, b)]), l = [v.ok, o].filter(Boolean);
    if (!l.length) throw new Error(v.erro || 'falha ao calcular a rota');
    const med = f => l.reduce((s, x) => s + x[f], 0) / l.length;
    return { coords: simplificar((v.ok || o).coords, 250), km: med('km'), tempo: med('min'), pedagio: v.ok ? v.ok.pedagio : null };
  }

  /* ---------- tela ---------- */
  const km1 = v => v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const reais = v => 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const tempo = min => { const m = Math.round(min), h = Math.floor(m / 60); return h ? h + ' h ' + String(m % 60).padStart(2, '0') + ' min' : m + ' min'; };
  function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 2600); }
  function erro(m) { const e = $('#erro'); e.textContent = m; e.hidden = false; }
  function limparErro() { $('#erro').hidden = true; }

  /* desenho com mapa de fundo (Esri, sem nomes). Se o mapa não carregar, o desenho aparece igual, sem o fundo. */
  function desenhar(pts, trechos) {
    const W = 640, H = 320, P = 40, todos = trechos.flatMap(t => t.coords).concat(pts.map(m => [m.lon, m.lat]));
    const mx = lon => (lon + 180) / 360, my = lat => { const s = Math.sin(lat * Math.PI / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
    const xs = todos.map(c => mx(c[0])), ys = todos.map(c => my(c[1]));
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const zf = Math.max(3, Math.min(12, Math.log2(Math.min((W - 2 * P) / Math.max(x1 - x0, 1e-9), (H - 2 * P) / Math.max(y1 - y0, 1e-9)) / 256)));
    const z = Math.floor(zf), S = 256 * 2 ** zf, lado = 256 * 2 ** (zf - z), ox = W / 2 - (x0 + x1) / 2 * S, oy = H / 2 - (y0 + y1) / 2 * S, N = 2 ** z;
    const pt = c => [mx(c[0]) * S + ox, my(c[1]) * S + oy];
    let fundo = '';
    for (let tx = Math.floor(-ox / lado); tx * lado + ox < W; tx++) for (let ty = Math.floor(-oy / lado); ty * lado + oy < H; ty++) {
      if (ty < 0 || ty >= N) continue; const tw = ((tx % N) + N) % N;
      fundo += '<image href="' + TILE() + z + '/' + ty + '/' + tw + '" x="' + (tx * lado + ox).toFixed(1) + '" y="' + (ty * lado + oy).toFixed(1) + '" width="' + (lado + 0.6).toFixed(1) + '" height="' + (lado + 0.6).toFixed(1) + '" preserveAspectRatio="none"/>';
    }
    const d = cs => cs.map((c, i) => { const p = pt(c); return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join('');
    let linhas = '';
    trechos.forEach(t => { const dd = d(t.coords); linhas += '<path class="m-sombra" d="' + dd + '"/><path class="m-linha ' + (t.volta ? 'volta' : 'ida') + '" d="' + dd + '"/>'; });
    const marc = pts.map((m, i) => {
      const p = pt([m.lon, m.lat]), base = i === 0, dir = p[0] < W * 0.62 ? 1 : -1;
      return '<g class="m-pino' + (base ? ' base' : '') + '"><circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="' + (base ? 12 : 10.5) + '"/>' +
        '<text class="m-num" x="' + p[0].toFixed(1) + '" y="' + (p[1] + 4).toFixed(1) + '" text-anchor="middle">' + (base ? 'B' : i) + '</text>' +
        '<text class="m-nome" x="' + (p[0] + dir * 16).toFixed(1) + '" y="' + (p[1] + 4.5).toFixed(1) + '" text-anchor="' + (dir > 0 ? 'start' : 'end') + '">' + esc(m.nome) + '</text></g>';
    }).join('');
    $('#res-mapa').innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="m-svg" aria-hidden="true"><g class="m-fundo">' + fundo + '</g>' + linhas + marc +
      '<text class="m-cred" x="' + (W - 6) + '" y="' + (H - 6) + '" text-anchor="end">Mapa: Esri, HERE, Garmin, © OpenStreetMap</text></svg>';
  }
  function textoPedagio(ida, volta) {
    const f = v => v === true ? 'com pedágio' : v === false ? 'sem pedágio' : 'não deu para saber';
    if (ida == null && volta == null) return '';
    return 'Pedágio: ida ' + f(ida) + ' · volta ' + f(volta) + '. O valor do pedágio não entra na conta.';
  }
  function mostrar(r) {
    $('#res-mot').innerHTML = r.mot ? '<b>' + esc(r.mot.n) + '</b><span>' + esc(r.mot.p) + ' · ' + esc(r.mot.t) + '</span>' : '<b>Sem motorista</b><span>só o KM</span>';
    $('#res-rota').innerHTML = r.pts.concat([r.pts[0]]).map((m, i, l) => '<span class="' + (i === 0 || i === l.length - 1 ? 'b' : '') + '">' + esc(m.nome) + '</span>').join('<i>→</i>');
    $('#res-total').textContent = km1(r.total);
    $('#res-valor').textContent = r.valor != null ? reais(r.valor) : '—';
    $('#res-valor-r').textContent = r.valor != null ? 'valor do frete' : r.mot ? 'sem faixa de cálculo' : 'escolha o motorista para ver o valor';
    $('#res-ida').textContent = km1(r.ida) + ' km'; $('#res-ida-t').textContent = tempo(r.mIda);
    $('#res-volta').textContent = km1(r.volta) + ' km'; $('#res-volta-t').textContent = tempo(r.mVolta);
    $('#res-tempo').textContent = tempo(r.min);
    $('#res-trechos').innerHTML = r.trechos.map((t, i) => '<li><span><i>' + (i + 1) + '</i>' + esc(t.de.nome) + ' → ' + esc(t.para.nome) + (t.volta ? ' <small>volta</small>' : '') + '</span><b>' + km1(t.km) + ' km · ' + tempo(t.tempo) + '</b></li>').join('');
    const pd = $('#res-pedagio'); pd.textContent = textoPedagio(r.pIda, r.pVolta); pd.hidden = !pd.textContent;
    const ao = $('#res-ordem'); ao.hidden = !r.arrumou; ao.textContent = r.arrumou ? 'Ordem arrumada pelo mapa: ' + r.pts.slice(1).map(m => m.nome).join(' → ') + '.' : '';
    desenhar(r.pts, r.trechos);
    const el = $('#res'); el.hidden = false; el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
  }

  /* ---------- rotas calculadas (resumo da lista; fica só enquanto a aba estiver aberta) ---------- */
  let LISTA = ss.ler('lista', []);
  function pintarLista() {
    const box = $('#lista'); box.hidden = !LISTA.length; if (!LISTA.length) return;
    const km = LISTA.reduce((s, x) => s + x.km, 0), val = LISTA.reduce((s, x) => s + (x.valor || 0), 0);
    $('#lista-itens').innerHTML = LISTA.map((x, i) => '<li><div class="l-q"><span class="l-n">' + (LISTA.length - i) + '</span><div><b>' + esc(x.mot || 'Sem motorista') + '</b><small>' + esc(x.placa ? x.placa + ' · ' + x.tipo : 'só o KM') + '</small></div><div class="l-v"><b>' + (x.valor != null ? reais(x.valor) : '—') + '</b><small>' + km1(x.km) + ' km</small></div></div><p>' + esc(x.rota) + '</p></li>').join('');
    $('#lista-soma').innerHTML = '<span>' + LISTA.length + (LISTA.length === 1 ? ' rota' : ' rotas') + ' · ' + km1(km) + ' km</span><b>' + reais(val) + '</b>';
  }
  function textoLinha(x) { return (x.mot ? x.mot + ' (' + x.placa + ')' : 'Sem motorista') + ': ' + x.rota + ' · ' + km1(x.km) + ' km ida e volta' + (x.valor != null ? ' · frete ' + reais(x.valor) : ''); }
  async function copiar(t) {
    try { await navigator.clipboard.writeText(t); toast('Copiado.'); }
    catch (e) { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); toast('Copiado.'); } catch (x) { toast('Não consegui copiar.'); } ta.remove(); }
  }

  function limparForm() {
    campos = novasLinhas(); mot = null; $('#in-mot').value = ''; pintarMot(); desenharCampos(); limparErro();
  }
  async function calcular() {
    if (ocupado) return; limparErro(); lerTextos();
    if (!BASE) return erro('A lista de cidades ainda não carregou. Recarregue a página.');
    const m = resolverMot();
    if (m === undefined) return erro('Escolha o motorista ou a placa na lista que aparece enquanto você digita.');
    const cid = [];
    for (let i = 0; i < campos.length; i++) {
      const c = resolverCidade(i);
      if (c === undefined) return erro('Escolha a cidade ' + (i + 1) + ' na lista que aparece enquanto você digita.');
      if (c && c.code !== BASE.code && !cid.some(x => x.code === c.code)) cid.push(c);
    }
    if (!cid.length) return erro('Digite pelo menos uma cidade (além da base de Araraquara).');
    if (navigator.onLine === false) return erro('Sem internet. O Health Path precisa de rede para calcular: cada consulta é feita na hora. Conecte e tente de novo.');
    ocupado = true; const bt = $('#bt-calc'); bt.disabled = true; bt.classList.add('carregando');
    try {
      $('.calc-t').textContent = 'Arrumando a ordem…';
      const seq = await ordenar(cid), arrumou = seq.some((x, i) => x !== cid[i]), pts = [BASE, ...seq];
      const pares = []; for (let i = 1; i < pts.length; i++) pares.push([pts[i - 1], pts[i], false]);
      pares.push([pts[pts.length - 1], BASE, true]);
      const trechos = [];
      for (let i = 0; i < pares.length; i++) {
        $('.calc-t').textContent = 'Calculando trecho ' + (i + 1) + ' de ' + pares.length + '…';
        const [a, b, v] = pares[i], t = await trecho(a, b);
        trechos.push({ de: a, para: b, volta: v, coords: t.coords, km: t.km, tempo: t.tempo, pedagio: t.pedagio });
      }
      const idas = trechos.filter(t => !t.volta), vt = trechos.filter(t => t.volta);
      const soma = (l, f) => l.reduce((s, t) => s + t[f], 0), ped = l => l.some(t => t.pedagio === true) ? true : l.every(t => t.pedagio === false) ? false : null;
      const total = soma(idas, 'km') + soma(vt, 'km');
      const r = { mot: m, pts, trechos, arrumou, ida: soma(idas, 'km'), volta: soma(vt, 'km'), mIda: soma(idas, 'tempo'), mVolta: soma(vt, 'tempo'), total, pIda: ped(idas), pVolta: ped(vt) };
      r.min = r.mIda + r.mVolta;
      r.valor = m && m.f ? Math.round(total * m.f * 100) / 100 : null;   // a faixa entra só aqui, na conta; nunca é mostrada
      ultimo = r; mostrar(r);
      const rota = pts.concat([BASE]).map(x => x.nome).join(' → ');
      LISTA.unshift({ mot: m ? m.n : '', placa: m ? m.p : '', tipo: m ? m.t : '', rota, km: Math.round(total * 10) / 10, valor: r.valor });
      LISTA = LISTA.slice(0, 60); ss.gravar('lista', LISTA); pintarLista();
      limparForm(); $('#in-mot').focus();
    } catch (e) { erro('Não consegui calcular agora (' + ((e && e.message) || e) + '). Confira a internet e tente de novo. As cidades continuam aí.'); }
    finally { ocupado = false; bt.disabled = false; bt.classList.remove('carregando'); $('.calc-t').textContent = 'Calcular KM ida e volta'; }
  }
  function tema(t) { document.documentElement.setAttribute('data-tema', t); if (ultimo && !$('#res').hidden) desenhar(ultimo.pts, ultimo.trechos); ls.gravar('tema', t); const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = t === 'claro' ? '#EEF3F3' : '#071E22'; }

  async function iniciar() {
    $('#versao').textContent = 'v' + VERSAO;
    if (EMBUTIDO) document.documentElement.classList.add('embutido');
    tema(ls.ler('tema', 'escuro') === 'claro' ? 'claro' : 'escuro');
    lerCad(); pintarCad(); ligarMotorista(); desenharCampos(); pintarLista();
    $('#form').addEventListener('submit', e => { e.preventDefault(); calcular(); });
    $('#bt-add').onclick = () => { lerTextos(); if (campos.length >= MAX_LINHAS) return; campos.push({ m: null, txt: '' }); desenharCampos(); $('#in-c' + (campos.length - 1)).focus(); };
    $('#bt-menos').onclick = () => { lerTextos(); if (campos.length <= MIN_LINHAS) return; campos.pop(); desenharCampos(); };
    $('#bt-limpar').onclick = () => { limparForm(); $('#in-mot').focus(); };
    $('#bt-cad').onclick = () => $('#arq-cad').click();
    $('#arq-cad').onchange = e => { importarPlanilha(e.target.files[0]); e.target.value = ''; };
    $('#bt-cad-apagar').onclick = () => { if (!confirm('Apagar o cadastro de motoristas deste aparelho? (A planilha original não é mexida.)')) return; ls.tirar('cad'); lerCad(); pintarCad(); mot = null; pintarMot(); toast('Cadastro apagado deste aparelho.'); };
    $('#bt-tema').onclick = () => tema(document.documentElement.getAttribute('data-tema') === 'claro' ? 'escuro' : 'claro');
    $('#bt-copiar').onclick = () => { if (LISTA[0]) copiar(textoLinha(LISTA[0])); };
    $('#bt-copiar-tudo').onclick = () => { if (LISTA.length) copiar(LISTA.slice().reverse().map(textoLinha).join('\n') + '\nTotal: ' + km1(LISTA.reduce((s, x) => s + x.km, 0)) + ' km · ' + reais(LISTA.reduce((s, x) => s + (x.valor || 0), 0))); };
    $('#bt-lista-limpar').onclick = () => { if (!confirm('Limpar a lista de rotas calculadas?')) return; LISTA = []; ss.gravar('lista', LISTA); pintarLista(); $('#res').hidden = true; };
    const rede = () => { $('#aviso-rede').hidden = navigator.onLine !== false; };
    window.addEventListener('online', rede); window.addEventListener('offline', rede); rede();
    /* dentro de outro app (janela flutuante): Esc ou Ctrl+D pedem para fechar a janela */
    if (EMBUTIDO) {
      document.addEventListener('keydown', e => {
        if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && !e.altKey && String(e.key).toLowerCase() === 'd')) { e.preventDefault(); try { window.parent.postMessage({ hp: 'fechar' }, location.origin); } catch (x) { /* ok */ } }
      });
      window.addEventListener('message', e => { if (e.origin === location.origin && e.source === window.parent && e.data && e.data.hp === 'foco') $('#in-mot').focus(); });
    }
    /* botão Instalar sempre visível; depois de instalado fica cinza e desativado */
    let evi = null; const bi = $('#bt-instalar'), it = $('#inst-t');
    const instalado = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true || ls.ler('instalado', false);
    const pintarInst = () => { const ja = instalado(); bi.classList.toggle('instalado', ja); bi.setAttribute('aria-disabled', String(ja)); it.textContent = ja ? 'Instalado' : 'Instalar'; bi.title = ja ? 'O Health Path já está instalado neste aparelho' : 'Instalar o Health Path neste aparelho'; };
    window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); evi = e; ls.gravar('instalado', false); pintarInst(); });
    window.addEventListener('appinstalled', () => { evi = null; ls.gravar('instalado', true); pintarInst(); toast('Health Path instalado.'); });
    bi.onclick = async () => {
      if (instalado()) return;
      if (evi) { evi.prompt(); try { const r = await evi.userChoice; if (r && r.outcome === 'accepted') { ls.gravar('instalado', true); pintarInst(); } } catch (e) { /* ok */ } evi = null; return; }
      toast(location.protocol === 'file:' ? 'Para instalar, abra o Health Path pelo endereço do site (não pelo arquivo salvo).' : /iPhone|iPad|iPod/.test(navigator.userAgent) ? 'No iPhone: toque em Compartilhar e depois em "Adicionar à Tela de Início".' : 'No menu do navegador (⋮), escolha "Instalar aplicativo" ou "Adicionar à tela inicial".');
    };
    pintarInst();
    try { await carregarCidades(); } catch (e) { erro('Não consegui carregar a lista de cidades. Recarregue a página.'); }
    desenharCampos();
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => { /* sem instalação: segue */ });
    $('#in-mot').focus();
    /* para os testes: nada aqui expõe a faixa de cálculo */
    window.HP = { calcular, achar: acharCidade, pronto: () => !!BASE, cidades: () => campos.map(c => c.m && c.m.nome), get ultimaRota() { return ultimo && ultimo.pts.map(x => x.nome); }, versao: VERSAO };
  }
  document.addEventListener('DOMContentLoaded', iniciar);
})();
