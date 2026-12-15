/* Health Log · endereço do cliente no mapa (motor Leaflet).
   Transforma o endereço do cliente (rua, número, bairro, cidade) em ponto no mapa pelo serviço aberto Nominatim
   (OpenStreetMap), UM pedido por vez, no máximo 1 por segundo (regra do serviço). Pedido só para cliente de cidade que
   está na tela, bem de perto. O resultado fica SÓ neste aparelho (IndexedDB meta `geoend`), nunca na operação, nas
   cópias nem no Git. Sai para a internet: rua, número, bairro, cidade e UF — nunca nome do cliente, CNPJ ou valor. */
(function (g) {
  'use strict';
  const RT = (g.RT = g.RT || {});
  const E = RT.end = { mem: new Map(), fila: [], ativo: false, ligado: false, ouvintes: new Set(), tentou: new Set(), carregado: false, lista: [], intervalo: 1100, raioKm: 30 };
  const avisar = () => { for (const f of E.ouvintes) { try { f(); } catch (x) { /* ok */ } } };
  const URL = 'https://nominatim.openstreetmap.org/search';
  const VALIDADE = 30 * 864e5;
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  const chave = (c, cid) => [norm(cid.nome), cid.uf, String(c.cep || '').replace(/\D/g, ''), norm(c.end), norm(c.num), norm(c.bairro)].join('|');
  const km = (a, b, c, d) => { const R = Math.PI / 180, x = (c - a) * R * Math.cos((b + d) * R / 2), y = (d - b) * R; return Math.hypot(x, y) * 6371; };
  let salvarT = 0;
  const guardar = () => { clearTimeout(salvarT); salvarT = setTimeout(() => { try { RT.DB.put('meta', { k: 'geoend', v: [...E.mem.entries()] }).catch(() => { /* sem banco */ }); } catch (e) { /* ok */ } }, 1500); };
  E.carregar = async () => {
    try { const x = await RT.DB.get('meta', 'geoend'); if (x && Array.isArray(x.v)) { const agora = Date.now(); for (const [k, v] of x.v) if (v && agora - v.t < VALIDADE) E.mem.set(k, v); } } catch (e) { /* começa vazio */ }
    E.carregado = true;
  };
  E.limpar = async () => { E.mem.clear(); E.tentou.clear(); try { await RT.DB.put('meta', { k: 'geoend', v: [] }); } catch (e) { /* ok */ } };
  E.ligar = v => { E.ligado = !!v; if (E.ligado) { for (const x of E.lista) if (!E.mem.has(x.k) && !E.tentou.has(x.k)) { E.tentou.add(x.k); E.fila.push({ k: x.k, c: x.cl, cid: x.cid }); } E.andar(); } avisar(); };
  /* ponto do cliente já descoberto: {lat, lon, prec} ou null */
  E.ler = (c, cid) => { if (!c || !c.end) return null; const r = E.mem.get(c._gk || (c._gk = chave(c, cid))); return r && r.lat != null ? r : null; };
  E.pedir = (c, cid, prio) => {
    if (!E.ligado || !c || !c.end || !cid) return;
    const k = c._gk || (c._gk = chave(c, cid)); if (E.mem.has(k)) return;
    if (E.tentou.has(k)) { if (prio) { const i = E.fila.findIndex(x => x.k === k); if (i > 0) E.fila.unshift(E.fila.splice(i, 1)[0]); } return; }
    E.tentou.add(k); if (prio) E.fila.unshift({ k, c, cid }); else E.fila.push({ k, c, cid }); E.andar();
  };
  const buscar = async (q, cid) => {
    const u = URL + '?format=jsonv2&limit=1&countrycodes=br&addressdetails=0&q=' + encodeURIComponent(q);
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), 12000);
    try {
      const r = await fetch(u, { signal: ac.signal, headers: { 'Accept-Language': 'pt-BR' }, referrerPolicy: 'strict-origin-when-cross-origin' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json(); const h = j && j[0]; if (!h) return null;
      const lat = +h.lat, lon = +h.lon; if (!isFinite(lat) || !isFinite(lon)) return null;
      if (cid.lat != null && km(cid.lat, cid.lon, lat, lon) > E.raioKm) return null;   // longe demais da cidade: provavelmente outra cidade de mesmo nome da rua
      const tipo = String(h.addresstype || h.type || '');
      const prec = /^(house|building|apartments|residential|commercial|retail|industrial|shop|office|amenity|hospital|clinic|pharmacy)/.test(tipo) || h.class === 'building' ? 'casa' : /^(road|street|highway|pedestrian|path|residential)/.test(tipo) || h.class === 'highway' ? 'rua' : 'bairro';
      if (/^(city|town|village|municipality|county|state|administrative)$/.test(tipo)) return null;   // só achou a cidade inteira: não serve
      return { lat, lon, prec };
    } finally { clearTimeout(t); }
  };
  /* TODOS os endereços da operação (lista de {cl, cid}): entram na fila em segundo plano, sem passar na frente da cidade aberta */
  E.registrar = lista => {
    E.lista = lista.filter(x => x.cl && x.cl.end);
    for (const x of E.lista) { const k = x.cl._gk || (x.cl._gk = chave(x.cl, x.cid)); x.k = k; if (E.ligado && !E.mem.has(k) && !E.tentou.has(k)) { E.tentou.add(k); E.fila.push({ k, c: x.cl, cid: x.cid }); } }
    if (E.ligado) E.andar();
  };
  /* estado de um endereço: ok (achou) · erro (não achou) · amarelo (corrigido à mão e continua sem achar) · pend (ainda não consultou) */
  E.estado = k => { const v = E.mem.get(k); return !v ? 'pend' : v.lat != null ? 'ok' : v.man ? 'amarelo' : 'erro'; };
  E.stats = () => { const s = { total: E.lista.length, ok: 0, erro: 0, amarelo: 0, pend: 0 }; for (const x of E.lista) s[E.estado(x.k)]++; return s; };
  /* corrigido à mão: consulta de novo na frente da fila e devolve 'ok' | 'erro' | 'falha' (internet) */
  E.refazer = (desc, cid) => new Promise(ok => {
    const k = chave(desc, cid); desc._gk = k; E.mem.delete(k); E.tentou.add(k); E.fila = E.fila.filter(x => x.k !== k);
    E.fila.unshift({ k, c: desc, cid, man: true, resolve: ok }); E.andar();
  });
  E.refazerErros = () => { let n = 0; for (const x of E.lista) if (E.estado(x.k) === 'erro') { E.mem.delete(x.k); E.tentou.add(x.k); E.fila.push({ k: x.k, c: x.cl, cid: x.cid }); n++; } if (n) E.andar(); avisar(); return n; };
  E.andar = async () => {
    if (E.ativo || !E.ligado) return; E.ativo = true;
    try {
      while (E.fila.length && E.ligado) {
        const it = E.fila.shift(), { c, cid, k } = it; let res = null, falha = false;
        const rua = [c.end, c.num].filter(Boolean).join(', ');
        try {
          res = await buscar([rua, c.bairro, cid.nome, cid.uf, 'Brasil'].filter(Boolean).join(', '), cid);
          if (!res) { await new Promise(r => setTimeout(r, E.intervalo)); res = await buscar([rua, cid.nome, cid.uf, 'Brasil'].filter(Boolean).join(', '), cid); }
        } catch (e) { falha = true; E.erros = (E.erros || 0) + 1; if (E.erros === 3 && RT.U && RT.U.toast) RT.U.toast('Não consegui consultar os endereços (Nominatim). Confira a internet; tento de novo sozinho.'); }
        if (!falha) { E.erros = 0; E.mem.set(k, { lat: res ? res.lat : null, lon: res ? res.lon : null, prec: res ? res.prec : null, t: Date.now(), man: !!(it.man && !res) }); guardar(); } else E.tentou.delete(k);
        if (it.resolve) it.resolve(falha ? 'falha' : res ? 'ok' : 'erro');
        avisar();
        await new Promise(r => setTimeout(r, falha ? 4000 : E.intervalo));   // no máximo 1 pedido por segundo
      }
    } finally { E.ativo = false; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
