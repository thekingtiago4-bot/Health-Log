/* Health Log · endereço do cliente no mapa (motor Leaflet).
   Transforma o endereço do cliente (rua, número, bairro, cidade) em ponto no mapa pelo serviço aberto Nominatim
   (OpenStreetMap), UM pedido por vez, no máximo 1 por segundo (regra do serviço). Pedido só para cliente de cidade que
   está na tela, bem de perto. O resultado fica SÓ neste aparelho (IndexedDB meta `geoend`), nunca na operação, nas
   cópias nem no Git. Sai para a internet: rua, número, bairro, cidade e UF — nunca nome do cliente, CNPJ ou valor. */
(function (g) {
  'use strict';
  const RT = (g.RT = g.RT || {});
  const E = RT.end = { mem: new Map(), fila: [], ativo: false, ligado: false, aoChegar: null, tentou: new Set(), carregado: false };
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
  E.ligar = v => { E.ligado = !!v; if (E.ligado) E.andar(); };
  /* ponto do cliente já descoberto: {lat, lon, prec} ou null */
  E.ler = (c, cid) => { if (!c || !c.end) return null; const r = E.mem.get(c._gk || (c._gk = chave(c, cid))); return r && r.lat != null ? r : null; };
  E.pedir = (c, cid, prio) => {
    if (!E.ligado || !c || !c.end || !cid) return;
    const k = c._gk || (c._gk = chave(c, cid)); if (E.mem.has(k) || E.tentou.has(k)) return;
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
      if (cid.lat != null && km(cid.lat, cid.lon, lat, lon) > 30) return null;   // longe demais da cidade: provavelmente outra cidade de mesmo nome da rua
      const tipo = String(h.addresstype || h.type || '');
      const prec = /^(house|building|apartments|residential|commercial|retail|industrial|shop|office|amenity|hospital|clinic|pharmacy)/.test(tipo) || h.class === 'building' ? 'casa' : /^(road|street|highway|pedestrian|path|residential)/.test(tipo) || h.class === 'highway' ? 'rua' : 'bairro';
      if (/^(city|town|village|municipality|county|state|administrative)$/.test(tipo)) return null;   // só achou a cidade inteira: não serve
      return { lat, lon, prec };
    } finally { clearTimeout(t); }
  };
  E.andar = async () => {
    if (E.ativo || !E.ligado) return; E.ativo = true;
    try {
      while (E.fila.length && E.ligado) {
        const it = E.fila.shift(), { c, cid, k } = it; let res = null, falha = false;
        const rua = [c.end, c.num].filter(Boolean).join(', ');
        try {
          res = await buscar([rua, c.bairro, cid.nome, cid.uf, 'Brasil'].filter(Boolean).join(', '), cid);
          if (!res) { await new Promise(r => setTimeout(r, 1100)); res = await buscar([rua, cid.nome, cid.uf, 'Brasil'].filter(Boolean).join(', '), cid); }
        } catch (e) { falha = true; E.erros = (E.erros || 0) + 1; if (E.erros === 3 && RT.U && RT.U.toast) RT.U.toast('Não consegui consultar os endereços (Nominatim). Confira a internet; tento de novo sozinho.'); }
        if (!falha) { E.erros = 0; E.mem.set(k, { lat: res ? res.lat : null, lon: res ? res.lon : null, prec: res ? res.prec : null, t: Date.now() }); guardar(); } else E.tentou.delete(k);
        if (E.aoChegar) E.aoChegar();
        await new Promise(r => setTimeout(r, falha ? 4000 : 1100));   // no máximo 1 pedido por segundo
      }
    } finally { E.ativo = false; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
