/* Health Route · Sincronização com o tablet.
   O PC é o MESTRE (dono da operação). O tablet é o REMOTO: abre no estado em que o PC parou, mexe fora (alocar, marcar, observação…) e o PC se atualiza.
   Sem internet no meio do caminho o tablet guarda as mudanças e fica tentando mandar sozinho, para sempre, até o Wi-Fi voltar.
   Quando o PC guarda o Final de Turno, o tablet é desconectado e volta para a tela "Ler QR Code".
   Como funciona por baixo (e o que sai do aparelho):
   • o QR Code carrega um segredo curto; dele saem a chave de criptografia (AES-GCM) e o nome de uma "caixa de correio" no serviço público ntfy.sh;
   • os dois aparelhos só trocam por ali o "aperto de mão" do WebRTC (cifrado: o ntfy.sh nunca vê notas, clientes nem valores);
   • depois disso os dados vão DIRETO entre o PC e o tablet (canal WebRTC); se o canal direto não abre (redes diferentes), passam cifrados pela retransmissão MQTT pública (relay.js). Nada é guardado em nuvem. */
(function (g) {
  'use strict';
  const RT = (g.RT = g.RT || {});
  const { U } = RT; const { esc, toast } = U;
  const S = () => RT.S, A = () => RT.A, DB = () => RT.DB;
  const $ = s => document.querySelector(s);
  const Y = RT.sync = { papel: null, pares: [], fins: [], estado: 'sem', pend: 0, intervalo: 400, ntfy: 'https://ntfy.sh/', stun: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }],
    /* servidor de retransmissão público de demonstração (OpenRelay): só carrega dados JÁ cifrados pelo WebRTC; ajuda quando os aparelhos estão em redes diferentes. Para uso firme, cadastre o seu em Sincronização → Redes diferentes. */
    turnPadrao: [{ urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turns:openrelay.metered.ca:443?transport=tcp'], username: 'openrelayproject', credential: 'openrelayproject' }], turnUsuario: null, iceDoPar: null };
  const SEP = '\u0001';
  const enc = new TextEncoder(), dec = new TextDecoder();
  const dormir = ms => new Promise(r => setTimeout(r, ms));
  const rnd = () => Math.random().toString(36).slice(2, 10);
  let base = { op: null, h: {} }, elo = null, parar = new Map(), tRodar = null, tBase = null, acordar = null;

  /* ---------- utilidades ---------- */
  function b64e(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
  function b64d(s) { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  async function sha(txt) { return new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(txt))); }
  const hex = u => [...u].map(b => b.toString(16).padStart(2, '0')).join('');
  async function preparar(par) {
    if (par.chave) return par;
    const t = await sha(par.secret + '|t'), k = await sha(par.secret + '|k');
    par.topico = 'hl' + hex(t).slice(0, 32); par.id = par.topico;
    par.chave = await crypto.subtle.importKey('raw', k, 'AES-GCM', false, ['encrypt', 'decrypt']);
    return par;
  }
  async function cifrar(chave, obj) {
    const iv = crypto.getRandomValues(new Uint8Array(12)), ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, chave, enc.encode(JSON.stringify(obj))));
    const tudo = new Uint8Array(12 + ct.length); tudo.set(iv); tudo.set(ct, 12); return b64e(tudo);
  }
  async function decifrar(chave, s) { const t = b64d(s); return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: t.slice(0, 12) }, chave, t.slice(12)))); }
  async function gz(txt) { return new Uint8Array(await new Response(new Blob([txt]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()); }
  async function gunz(u8) { return await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).text(); }
  const hs = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + '.' + s.length; };
  const novoSegredo = () => b64e(crypto.getRandomValues(new Uint8Array(18))).replace(/\+/g, '-').replace(/\//g, '_');

  /* ---------- guardar no navegador ---------- */
  async function salvarCfg() {
    const pares = Y.pares.map(p => ({ secret: p.secret, estado: p.estado, ate: p.ate || 0, ice: p.ice || null }));
    try { await DB().put('meta', { k: 'sync', v: { papel: Y.papel, pares, fins: Y.fins.slice(-50) } }); } catch (e) { /* sem banco */ }
  }
  function salvarBase() { clearTimeout(tBase); tBase = setTimeout(() => { DB().put('meta', { k: 'syncbase', v: base }).catch(() => { }); }, 300); }
  Y.carregar = async function () {
    try {
      const r = await DB().get('meta', 'sync');
      if (r && r.v) { Y.papel = r.v.papel || null; Y.fins = r.v.fins || []; Y.pares = (r.v.pares || []).map(p => ({ secret: p.secret, estado: p.estado || 'ativo', ate: p.ate || 0, ice: p.ice || null })); }
      const ic = await DB().get('meta', 'syncice'); if (ic && ic.v && ic.v.urls) Y.turnUsuario = ic.v;
      const b = await DB().get('meta', 'syncbase'); if (b && b.v && b.v.h) base = b.v;
    } catch (e) { /* começa vazio */ }
    const agora = Date.now(); Y.pares = Y.pares.filter(p => p.estado !== 'encerrado' || p.ate > agora);
    S().remoto = Y.papel === 'remoto'; Y.iceDoPar = Y.papel === 'remoto' && Y.pares[0] && Y.pares[0].ice ? Y.pares[0].ice : null;
  };

  /* ---------- "plano" do estado: tudo que é sincronizado, em chaves pequenas (para mandar só o que mudou) ---------- */
  function planoOp(op, m) {
    for (const k in op) {
      const v = op[k];
      if (Array.isArray(v) && v.length && v.every(x => x && typeof x === 'object' && !Array.isArray(x) && x.id != null)) {
        for (const x of v) m.set('oa' + SEP + k + SEP + x.id, JSON.stringify(x));
        m.set('oo' + SEP + k, JSON.stringify(v.map(x => x.id)));
      } else if (v && typeof v === 'object' && !Array.isArray(v)) {
        m.set('oc' + SEP + k, '1');
        for (const s in v) m.set('ob' + SEP + k + SEP + s, JSON.stringify(v[s]));
      } else if (v !== undefined) m.set('os' + SEP + k, JSON.stringify(v));
    }
  }
  function plano() {
    const m = new Map(), s = S();
    if (s.op) planoOp(s.op, m);
    if (RT.agenda) m.set('ag', JSON.stringify(RT.agenda.itens || []));
    const od = RT.obs && RT.obs.dados;
    if (od) { for (const k in od.c) m.set('ec' + SEP + k, JSON.stringify(od.c[k])); for (const k in od.n) m.set('en' + SEP + k, JSON.stringify(od.n[k])); }
    return m;
  }
  function diff(m) {
    const set = {}, del = []; let n = 0;
    for (const [k, v] of m) if (base.h[k] !== hs(v)) { set[k] = v; n++; }
    for (const k in base.h) if (!m.has(k)) { del.push(k); n++; }
    return { set, del, n };
  }
  function baseDe(m) { const h = {}; for (const [k, v] of m) h[k] = hs(v); return h; }
  /* aplica um conjunto de mudanças em `op` (objeto) — usado tanto para o instantâneo (op vazio) quanto para as mudanças ao vivo */
  function aplicarNoOp(op, set, del) {
    const ordens = [], ach = (arr, id) => arr.findIndex(x => String(x.id) === String(id));
    for (const k of del) {
      const [t, a, b] = k.split(SEP);
      if (t === 'os') delete op[a]; else if (t === 'ob') { if (op[a] && typeof op[a] === 'object') delete op[a][b]; } else if (t === 'oa') { if (Array.isArray(op[a])) { const i = ach(op[a], b); if (i >= 0) op[a].splice(i, 1); } }
    }
    for (const k in set) {
      const [t, a, b] = k.split(SEP); let v; try { v = JSON.parse(set[k]); } catch (e) { continue; }
      if (t === 'os') op[a] = v;
      else if (t === 'oc') { if (!op[a] || typeof op[a] !== 'object' || Array.isArray(op[a])) op[a] = {}; }
      else if (t === 'ob') { if (!op[a] || typeof op[a] !== 'object' || Array.isArray(op[a])) op[a] = {}; op[a][b] = v; }
      else if (t === 'oa') { if (!Array.isArray(op[a])) op[a] = []; const i = ach(op[a], b); if (i >= 0) op[a][i] = v; else op[a].push(v); }
      else if (t === 'oo') ordens.push([a, v]);
    }
    for (const [a, ids] of ordens) {
      if (!Array.isArray(op[a])) continue; const pos = new Map(ids.map((id, i) => [String(id), i]));
      /* quem não está na lista (criado aqui ao mesmo tempo) NÃO some: vai para o fim; exclusão vem sempre pelo item (del) */
      const p = x => pos.has(String(x.id)) ? pos.get(String(x.id)) : ids.length;
      op[a] = op[a].slice().sort((x, y) => p(x) - p(y));
    }
  }
  /* aplica as partes de fora da operação (agenda, observações) */
  function aplicarExtras(set, del) {
    let obs = false, ag = false;
    const od = RT.obs.dados;
    for (const k of del) { const [t, a] = k.split(SEP); if (t === 'ec') { delete od.c[a]; obs = true; } else if (t === 'en') { delete od.n[a]; obs = true; } }
    for (const k in set) {
      const [t, a] = k.split(SEP); let v; try { v = JSON.parse(set[k]); } catch (e) { continue; }
      if (t === 'ec') { od.c[a] = v; obs = true; } else if (t === 'en') { od.n[a] = v; obs = true; } else if (k === 'ag') { RT.agenda.itens = Array.isArray(v) ? v : []; ag = true; }
    }
    if (obs) DB().put('meta', { k: 'obs', v: od }).catch(() => { });
    if (ag) DB().put('meta', { k: 'agenda', v: RT.agenda }).catch(() => { });
  }

  /* ---------- caixa de correio (ntfy.sh): escuta e publica ---------- */
  function ouvir(par, aoMsg) {
    let fim = false, ctl = null, desde = Math.floor(Date.now() / 1000) - 150; const vistos = new Set();
    (async function laco() {
      let espera = 500;
      while (!fim) {
        try {
          ctl = new AbortController();
          const r = await fetch(Y.ntfy + par.topico + '/json?since=' + desde, { signal: ctl.signal });
          if (!r.ok) throw new Error('ntfy ' + r.status);
          const rd = r.body.getReader(), td = new TextDecoder(); let buf = ''; espera = 300;
          for (;;) {
            const { done, value } = await rd.read(); if (done) break;
            buf += td.decode(value, { stream: true }); let i;
            while ((i = buf.indexOf('\n')) >= 0) {
              const ln = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!ln) continue;
              let o; try { o = JSON.parse(ln); } catch (e) { continue; }
              if (o.event !== 'message' || vistos.has(o.id)) continue; vistos.add(o.id); if (o.time) desde = Math.max(desde, o.time - 2);
              try { aoMsg(o.message); } catch (e) { /* mensagem ruim */ }
            }
          }
        } catch (e) { if (fim) return; espera = Math.min(Math.max(espera * 2, 1000), 20000); }
        if (fim) return; await dormir(espera);
      }
    })();
    return () => { fim = true; try { ctl && ctl.abort(); } catch (e) { /* ok */ } };
  }
  async function publicar(par, txt) {
    for (let t = 0; t < 4; t++) {
      try { const r = await fetch(Y.ntfy + par.topico, { method: 'POST', body: txt }); Y.httpNtfy = r.status; if (r.ok) return true; } catch (e) { Y.httpNtfy = 'sem resposta'; }
      await dormir(600 * (t + 1));
    }
    return false;
  }
  async function enviarSinal(par, obj) {
    const s = await cifrar(par.chave, obj), id = rnd(), TAM = 2800, n = Math.max(1, Math.ceil(s.length / TAM));
    for (let i = 0; i < n; i++) if (!(await publicar(par, id + '|' + i + '|' + n + '|' + s.slice(i * TAM, (i + 1) * TAM)))) return false;
    return true;
  }
  function receptor(par, aoSinal) {
    const parc = new Map();
    return async txt => {
      const p = String(txt).split('|'); if (p.length !== 4) return;
      const [id, i, n, d] = p; let o = parc.get(id); if (!o) { o = { n: +n, d: {} }; parc.set(id, o); if (parc.size > 40) parc.delete(parc.keys().next().value); }
      o.d[+i] = d; if (Object.keys(o.d).length < o.n) return;
      parc.delete(id); let txtc = ''; for (let k = 0; k < o.n; k++) txtc += o.d[k];
      let obj; try { obj = await decifrar(par.chave, txtc); } catch (e) { return; }
      aoSinal(obj);
    };
  }

  /* ---------- retransmissão pela internet (reserva quando o canal direto não abre) ---------- */
  const topicoRelay = par => 'healthlog/' + par.topico;
  function canalRelay(par, H, de, sid) {
    const ch = { readyState: 'open', bufferedAmount: 0, onmessage: null, onclose: null, onerror: null, onopen: null }; let fila = Promise.resolve();
    ch.send = f => {
      ch.bufferedAmount += f.length;
      fila = fila.then(async () => { try { if (ch.readyState === 'open') { const s = await cifrar(par.chave, { i: rnd() + rnd(), de, s: sid, f }); H.pub(s); } } finally { ch.bufferedAmount -= f.length; } }).catch(() => { });
    };
    ch.close = () => { if (ch.readyState === 'closed') return; ch.readyState = 'closed'; if (ch.onclose) ch.onclose(); };
    return ch;
  }
  /* recebe, decifra EM ORDEM, descarta repetidas (vêm por mais de um corretor) e entrega {de,s,f} */
  function entradaRelay(par, aoQuadro) {
    const vistos = new Set(); let cadeia = Promise.resolve();
    return txt => { cadeia = cadeia.then(async () => {
      let o; try { o = await decifrar(par.chave, txt); } catch (e) { return; }
      if (!o || !o.i || vistos.has(o.i)) return; vistos.add(o.i); if (vistos.size > 3000) vistos.delete(vistos.values().next().value);
      await aoQuadro(o);
    }).catch(() => { }); };
  }
  function relayMestre(par) {
    const canais = new Map(); let H = null;
    H = RT.relay.abrir(topicoRelay(par), entradaRelay(par, o => {
      if (o.de !== 'r' || Y.papel !== 'mestre') return;
      let ch = canais.get(o.s);
      if (!ch) {
        let m; try { m = JSON.parse(o.f); } catch (e) { return; }
        if (m.t !== 'oi') return;
        Y.pedidos = (Y.pedidos || 0) + 1; Y.pedidoEm = Date.now();
        ch = canalRelay(par, H, 'm', o.s); canais.set(o.s, ch);
        const e = ligar(par, null, ch, 'mestre'); e.modo = 'internet'; e.aoFechar = () => canais.delete(o.s);
      }
      if (ch.onmessage) ch.onmessage({ data: o.f });
    }));
    return H;
  }

  /* ---------- WebRTC ---------- */
  function servidoresIce() {
    const l = [...Y.stun]; const extra = Y.iceDoPar || (Y.turnUsuario ? [Y.turnUsuario] : null);
    if (extra) for (const x of extra) l.push(x);
    for (const x of Y.turnPadrao) l.push(x);
    return l;
  }
  function novoPc() { return new RTCPeerConnection({ iceServers: servidoresIce() }); }
  function esperarIce(pc) {
    return new Promise(res => {
      if (pc.iceGatheringState === 'complete') return res();
      const f = () => { if (pc.iceGatheringState === 'complete') { pc.removeEventListener('icegatheringstatechange', f); res(); } };
      pc.addEventListener('icegatheringstatechange', f); setTimeout(res, 6000);
    });
  }
  /* manda um quadro JSON; quadros grandes vão comprimidos e em pedaços */
  async function mandar(e, obj) {
    const ch = e.ch; if (!ch || ch.readyState !== 'open') return false;
    const livre = async () => { while (ch.readyState === 'open' && ch.bufferedAmount > (1 << 20)) await dormir(40); };
    let s = JSON.stringify(obj);
    try {
      if (s.length <= 12000) { await livre(); ch.send(s); return true; }
      let gzp = 0, dados = s;
      if (typeof CompressionStream !== 'undefined' && e.pgz) { dados = b64e(await gz(s)); gzp = 1; } else dados = btoa(unescape(encodeURIComponent(s)));
      const id = rnd(), TAM = 12000, n = Math.ceil(dados.length / TAM);
      for (let i = 0; i < n; i++) { await livre(); if (ch.readyState !== 'open') return false; ch.send(JSON.stringify({ t: 'p', id, i, n, z: gzp, d: dados.slice(i * TAM, (i + 1) * TAM) })); }
      return true;
    } catch (er) { return false; }
  }
  async function receber(e, txt) {
    let m; try { m = JSON.parse(txt); } catch (er) { return; }
    if (m.t === 'p') {
      e.parc = e.parc || new Map(); let o = e.parc.get(m.id); if (!o) { o = { n: m.n, z: m.z, d: [], c: 0 }; e.parc.set(m.id, o); }
      if (o.d[m.i] == null) { o.d[m.i] = m.d; o.c++; } if (o.c < o.n) return;
      e.parc.delete(m.id); const tudo = o.d.join('');
      try { m = JSON.parse(o.z ? await gunz(b64d(tudo)) : decodeURIComponent(escape(atob(tudo)))); } catch (er) { Y.motivo = 'não consegui abrir os dados vindos do outro aparelho (' + ((er && er.message) || er) + ')'; toast('⚠ Sincronização: ' + Y.motivo); return; }
    }
    e.ult = Date.now();
    await tratar(e, m);
  }

  /* ---------- ligação aberta: o protocolo ---------- */
  function passo(t) { Y.passo = t; atualizarPilula(); }
  function mudarEstado(est) { Y.estado = est; atualizarPilula(); }
  function fecharElo(e) { if (!e || e.fechado) return; e.fechado = true; clearInterval(e.ping); try { e.ch && e.ch.close(); } catch (er) { /* ok */ } try { e.pc && e.pc.close(); } catch (er) { /* ok */ } if (elo === e) { elo = null; if (Y.papel === 'mestre') mudarEstado(Y.pares.some(p => p.estado === 'ativo') ? 'aguardando' : 'sem'); else mudarEstado('offline'); } if (e.aoFechar) e.aoFechar(); }
  function ligar(par, pc, ch, papel) {
    if (elo && papel === 'mestre') fecharElo(elo);   // um tablet por vez: o mais novo assume
    const e = { par, pc, ch, papel, pronto: false, ult: Date.now(), inflight: null, sujo: false, fechado: false };
    elo = e;
    ch.onclose = () => fecharElo(e); ch.onerror = () => { };
    if (pc) pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') fecharElo(e); };
    ch.onmessage = ev => { receber(e, ev.data); };
    e.ping = setInterval(() => {
      if (e.fechado) return;
      if (Date.now() - e.ult > 25000) return fecharElo(e);
      if (papel === 'remoto') mandar(e, { t: 'ping' });
      if (e.inflight && Date.now() - e.inflight.em > 10000) { e.inflight.em = Date.now(); mandar(e, { t: 'd', id: e.inflight.id, set: e.inflight.set, del: e.inflight.del }); }   // sem ack: manda de novo (idempotente)
    }, 8000);
    const abrir = () => { e.ult = Date.now(); if (papel === 'remoto') oi(e); };
    if (ch.readyState === 'open') abrir(); else ch.onopen = abrir;
    return e;
  }
  function vista() {
    const s = S(); let v = null; try { v = s.mapa && s.mapa.v ? { cx: s.mapa.v.cx, cy: s.mapa.v.cy, k: s.mapa.v.k } : null; } catch (er) { /* ok */ }
    return { carro: s.carroAtivo, v, tela: null };
  }
  function oi(e) {
    const s = S(), m = plano();
    const msg = { t: 'oi', op: s.op ? s.op.id : null, gz: typeof DecompressionStream !== 'undefined' };
    if (s.op && base.op === s.op.id) { const d = diff(m); msg.set = d.set; msg.del = d.del; }
    mandar(e, msg);
  }
  async function enviarSnap(e) {
    const s = S(), m = plano(), set = {}; for (const [k, v] of m) set[k] = v;
    base = { op: s.op ? s.op.id : null, h: baseDe(m) }; salvarBase();
    await mandar(e, { t: 'snap', op: base.op, set, vista: vista(), gz: typeof DecompressionStream !== 'undefined' });
    e.pronto = true; mudarEstado('ok'); atualizarPilula();
  }
  async function tratar(e, m) {
    const mestre = e.papel === 'mestre';
    if (m.t === 'ping') return mandar(e, { t: 'pong' });
    if (m.t === 'pong') return;
    if (m.t === 'fim') { if (!mestre) await fimRemoto(); return; }
    if (mestre) {
      if (m.t === 'oi') {
        e.pgz = !!m.gz;
        if (e.par.estado === 'encerrado' || (m.op && Y.fins.includes(m.op))) { await mandar(e, { t: 'fim' }); setTimeout(() => fecharElo(e), 500); return; }
        const s = S();
        if (s.op && m.op === s.op.id && m.set && (Object.keys(m.set).length || (m.del || []).length)) await aplicarRecebido(m.set, m.del || [], true);   // o que o tablet fez fora vale
        await enviarSnap(e); return;
      }
    } else if (m.t === 'snap') { e.pgz = !!m.gz; try { return await aplicarSnap(e, m); } catch (er) { Y.motivo = 'não consegui abrir a operação vinda do PC (' + ((er && er.message) || er) + ')'; toast('⚠ Sincronização: ' + Y.motivo); console.error(er); return; } }
    if (m.t === 'd' && e.pronto) {
      const set = m.set || {}, del = m.del || [];
      await aplicarRecebido(set, del, mestre);
      mandar(e, { t: 'ack', id: m.id });
      return;
    }
    if (m.t === 'ack' && e.inflight && e.inflight.id === m.id) {
      const f = e.inflight; e.inflight = null;
      for (const k in f.set) base.h[k] = hs(f.set[k]); for (const k of f.del) delete base.h[k];
      salvarBase(); agendar(true); return;
    }
  }
  /* aplica o que chegou do outro lado. No tablet, o que ele mesmo mudou e ainda não mandou vale mais (tablet ganha). */
  async function aplicarRecebido(set, del, mestre) {
    const s = S(); if (!s.op) return false;
    const m = plano(), set2 = {}, del2 = [];
    for (const k in set) { if (!mestre && base.h[k] !== (m.has(k) ? hs(m.get(k)) : undefined)) continue; set2[k] = set[k]; }
    for (const k of del) { if (!mestre && base.h[k] !== (m.has(k) ? hs(m.get(k)) : undefined)) continue; del2.push(k); }
    aplicarNoOp(s.op, set2, del2); aplicarExtras(set2, del2);
    for (const k in set2) base.h[k] = hs(set2[k]); for (const k of del2) delete base.h[k];
    salvarBase(); await A().depoisDeSync(); return true;
  }
  async function aplicarSnap(e, m) {
    if (m.op == null) { e.pronto = true; base = { op: null, h: {} }; salvarBase(); mudarEstado('ok'); toast('O PC ainda não tem operação aberta.'); return; }
    const op = {}; aplicarNoOp(op, m.set, []);
    const ex = {}; for (const k in m.set) if (!/^o[abcso]/.test(k) || k.startsWith('ec') || k.startsWith('en')) ex[k] = m.set[k];
    // observações e agenda: o espelho substitui o que o tablet tinha
    const od = RT.obs.dados; od.c = {}; od.n = {}; RT.agenda.itens = [];
    aplicarExtras(ex, []);
    base = { op: op.id, h: baseDe(new Map(Object.entries(m.set))) }; salvarBase();
    await A().adotarOp(op, m.vista);
    e.pronto = true; mudarEstado('ok'); agendar(true);
  }
  async function fimRemoto() {
    pararOuvir();
    if (elo) fecharElo(elo);
    const id = S().op && S().op.id;
    Y.papel = null; Y.pares = []; S().remoto = false; base = { op: null, h: {} }; Y.estado = 'sem'; Y.pend = 0;
    await salvarCfg(); try { await DB().apagar('meta', 'syncbase'); } catch (e) { /* ok */ }
    try { if (S().op) await A().encerrarOperacao({ sync: true }); if (id) await DB().apagar('ops', id); } catch (e) { /* ok */ }
    atualizarPilula(); portao(); toast('O PC encerrou a operação. Leia o QR Code de novo para sincronizar o próximo turno.');
  }

  /* ---------- enviar mudanças ao vivo ---------- */
  function agendar(imediato) { clearTimeout(tRodar); tRodar = setTimeout(rodar, imediato ? 30 : Y.intervalo); }
  Y.mudou = function () {
    if (S().modoMapa) return;
    if (Y.papel === 'remoto') { agendar(); return; }
    if (elo && elo.pronto) agendar();
  };
  function rodar() {
    const s = S(), e = elo;
    if (Y.papel === 'remoto' && !e) { const d = diff(plano()); Y.pend = d.n; atualizarPilula(); return; }
    if (!e || !e.pronto || e.inflight) { if (e && e.inflight) e.sujo = true; return; }
    if (Y.papel === 'mestre' && (s.op ? s.op.id : null) !== base.op) { enviarSnap(e); return; }
    const d = diff(plano()); Y.pend = Y.papel === 'remoto' ? d.n : 0;
    if (!d.n) { atualizarPilula(); return; }
    const id = rnd(); e.inflight = { id, set: d.set, del: d.del, em: Date.now() };
    mandar(e, { t: 'd', id, set: d.set, del: d.del }).then(ok => { if (!ok) e.inflight = null; });
    atualizarPilula();
  }

  /* ---------- lado MESTRE (PC) ---------- */
  function ouvirPar(par) {
    if (parar.has(par.secret)) return;
    const rec = receptor(par, async o => {
      if (Y.papel !== 'mestre' || o.t !== 'oferta' || o.de !== 'r') return;
      Y.pedidos = (Y.pedidos || 0) + 1; Y.pedidoEm = Date.now();
      try {
        const pc = novoPc(); let ligou = false;
        pc.ondatachannel = ev => { ligou = true; ligar(par, pc, ev.channel, 'mestre'); };
        await pc.setRemoteDescription({ type: 'offer', sdp: o.sdp });
        const r = await pc.createAnswer(); await pc.setLocalDescription(r); await esperarIce(pc);
        await enviarSinal(par, { t: 'resposta', de: 'm', sid: o.sid, sdp: pc.localDescription.sdp });
        setTimeout(() => { if (!ligou) { try { pc.close(); } catch (er) { /* ok */ } } }, 40000);
      } catch (er) { /* oferta ruim */ }
    });
    const pn = ouvir(par, rec), pr = RT.relay ? relayMestre(par) : null; Y.relayPc = pr;
    parar.set(par.secret, () => { pn(); if (pr) pr.fechar(); });
  }
  function pararOuvir(secret) { for (const [k, f] of [...parar]) if (!secret || k === secret) { f(); parar.delete(k); } }
  async function iniciarMestre() {
    for (const p of Y.pares) { await preparar(p); ouvirPar(p); }
    mudarEstado(Y.pares.some(p => p.estado === 'ativo') ? 'aguardando' : 'sem');
  }
  /* Final de Turno no PC: desconecta o tablet (e quem estiver sem sinal é avisado quando voltar) */
  Y.fimDeOperacao = async function (opId) {
    if (Y.papel !== 'mestre') return;
    if (opId && !Y.fins.includes(opId)) Y.fins.push(opId);
    const ate = Date.now() + 24 * 3600 * 1000;
    for (const p of Y.pares) { if (p.estado === 'ativo') { p.estado = 'encerrado'; p.ate = ate; } }
    if (elo) { await mandar(elo, { t: 'fim' }); const e = elo; setTimeout(() => fecharElo(e), 600); }
    base = { op: null, h: {} }; salvarBase(); await salvarCfg(); atualizarPilula();
  };
  async function parar_() {
    if (elo) { await mandar(elo, { t: 'fim' }); const e = elo; setTimeout(() => fecharElo(e), 600); }
    pararOuvir(); Y.pares = []; Y.papel = null; await salvarCfg(); mudarEstado('sem'); atualizarPilula();
  }
  async function criarPar() {
    const par = await preparar({ secret: novoSegredo(), estado: 'ativo', ate: 0 });
    Y.pares = Y.pares.filter(p => p.estado === 'encerrado'); Y.pares.push(par); Y.papel = 'mestre';
    await salvarCfg(); ouvirPar(par); mudarEstado('aguardando'); return par;
  }
  const urlDe = par => location.origin + location.pathname + '#sync=' + par.secret + (Y.turnUsuario ? '&t=' + b64e(enc.encode(JSON.stringify([Y.turnUsuario]))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : '');

  /* ---------- lado REMOTO (tablet) ---------- */
  async function conectarUmaVez(par) {
    const pc = novoPc(), ch = pc.createDataChannel('hl', { ordered: true }); const sid = rnd();
    let resolver; const resposta = new Promise(r => { resolver = r; });
    const parSinal = ouvir(par, receptor(par, o => { if (o.t === 'resposta' && o.de === 'm' && o.sid === sid) resolver(o); }));
    try {
      passo('preparando a conexão'); pc.oniceconnectionstatechange = () => passo('canal: ' + pc.iceConnectionState);
      await pc.setLocalDescription(await pc.createOffer()); await esperarIce(pc);
      { const sd = pc.localDescription.sdp, c = t => (sd.match(new RegExp(' typ ' + t + ' ', 'g')) || []).length; Y.cand = 'candidatos: ' + c('host') + ' locais, ' + c('srflx') + ' públicos, ' + c('relay') + ' retransmissão'; }
      passo('enviando o pedido ao PC (' + Y.cand + ')');
      if (!(await enviarSinal(par, { t: 'oferta', de: 'r', sid, sdp: pc.localDescription.sdp }))) throw new Error((Y.httpNtfy === 429 ? 'o ntfy.sh recusou: limite diário de mensagens gasto (erro 429; volta no outro dia ou use outra internet, como o 4G do celular) (' : 'não consegui falar com o serviço ntfy.sh (erro ' + Y.httpNtfy + ') (')+'internet do tablet? o ntfy.sh está bloqueado nessa rede?)');
      passo('esperando o PC responder');
      const o = await Promise.race([resposta, dormir(15000).then(() => null)]);
      if (!o) throw Object.assign(new Error('o PC não respondeu (o Health Log está aberto no PC? o PC está com internet?)'), { p2p: true });
      passo('o PC respondeu; abrindo o canal'); await pc.setRemoteDescription({ type: 'answer', sdp: o.sdp });
      await new Promise((res, rej) => { if (ch.readyState === 'open') return res(); ch.onopen = res; setTimeout(() => rej(Object.assign(new Error('os dois aparelhos não conseguiram abrir o canal direto (' + Y.cand + ')'), { p2p: true })), 12000); });
    } catch (er) { try { pc.close(); } catch (e2) { /* ok */ } parSinal(); throw er; }
    parSinal();
    return new Promise(fim => { const e = ligar(par, pc, ch, 'remoto'); e.aoFechar = fim; });
  }
  async function conectarRelay(par) {
    const sid = rnd(); let ch = null;
    passo('abrindo a retransmissão pela internet');
    const H = RT.relay.abrir(topicoRelay(par), entradaRelay(par, o => { if (o.de === 'm' && o.s === sid && ch && ch.onmessage) ch.onmessage({ data: o.f }); }));
    if (!(await H.esperar(15000))) { const rs = H.resumo(); H.fechar(); throw new Error('não consegui falar com os servidores de retransmissão (' + rs + ')'); }
    ch = canalRelay(par, H, 'r', sid); passo('pedindo a operação ao PC (pela internet)');
    return new Promise(fim => {
      Y.relayInfo = H.resumo(); const e = ligar(par, null, ch, 'remoto'); e.modo = 'internet'; e.aoFechar = () => { H.fechar(); fim(); };
      setTimeout(() => { if (!e.pronto && !e.fechado) { Y.motivo = 'o PC não respondeu pela internet (' + H.resumo() + ')' + (RT.relay.httpNtfy && RT.relay.httpNtfy !== 200 ? ' [envio ao ntfy.sh: erro ' + RT.relay.httpNtfy + (RT.relay.httpNtfy === 429 ? ' = limite diário gasto' : '') + ']' : '') + '. O PC precisa estar com o Health Log aberto, atualizado (versão 0.71.0 ou mais nova) e com este QR Code ativo.'; fecharElo(e); } }, 25000);
    });
  }
  async function laçoRemoto() {
    if (Y.laco) return; Y.laco = true; let espera = 4000;
    while (Y.papel === 'remoto' && Y.pares[0]) {
      const par = await preparar(Y.pares[0]);
      if (navigator.onLine === false) { mudarEstado('offline'); await Promise.race([dormir(30000), new Promise(r => { acordar = r; })]); continue; }
      mudarEstado('conectando');
      let ok = false;
      let viaNet = !!RT.relay && (Y.soRelay || (Y.semP2P && Date.now() - Y.semP2P < 600000));
      if (!viaNet) { try { await conectarUmaVez(par); ok = true; Y.semP2P = 0; } catch (er) { Y.motivo = (er && er.message) || 'falha ao conectar'; atualizarPilula(); if (RT.relay && Y.papel === 'remoto') { if (er && er.p2p) Y.semP2P = Date.now(); viaNet = true; } } }
      if (viaNet && !ok && Y.papel === 'remoto') { try { await conectarRelay(par); ok = true; Y.motivo = ''; } catch (er) { Y.motivo = (er && er.message) || 'falha ao conectar pela internet'; atualizarPilula(); } }
      if (Y.papel !== 'remoto') break;
      mudarEstado('offline'); espera = ok ? 2000 : Math.min(espera * 1.5, 60000);
      await Promise.race([dormir(espera), new Promise(r => { acordar = r; })]);
    }
    Y.laco = false;
  }
  const acordarLaco = () => { if (acordar) { const f = acordar; acordar = null; f(); } };
  async function parear(segredo) {
    segredo = String(segredo || '').trim(); const m = segredo.match(/sync=([A-Za-z0-9_-]{16,})/); let ice = null;
    { const mt = segredo.match(/[&#?]t=([A-Za-z0-9_-]+)/); if (mt) { try { const b = mt[1].replace(/-/g, '+').replace(/_/g, '/'); const j = JSON.parse(dec.decode(b64d(b + '='.repeat((4 - b.length % 4) % 4)))); if (Array.isArray(j)) ice = j.filter(x => x && x.urls).slice(0, 3); } catch (e) { /* sem TURN */ } } }
    if (m) segredo = m[1];
    if (!/^[A-Za-z0-9_-]{16,}$/.test(segredo)) { toast('Esse código não parece ser do Health Log.'); return false; }
    if (Y.papel === 'mestre' && S().op) { toast('Este aparelho já é o PC (mestre). Para usar como tablet, faça Final de Turno antes.'); return false; }
    pararOuvir(); if (elo) fecharElo(elo);
    Y.papel = 'remoto'; Y.pares = [{ secret: segredo, estado: 'ativo', ate: 0, ice }]; Y.iceDoPar = ice; S().remoto = true; base = { op: null, h: {} };
    await salvarCfg(); salvarBase(); portao(); atualizarPilula(); laçoRemoto(); toast('Pareado. Conectando ao PC…'); return true;
  }

  /* ---------- telas ---------- */
  const ehTablet = () => { try { return matchMedia('(hover:none) and (pointer:coarse)').matches; } catch (e) { return false; } };
  function atualizarPilula() {
    let p = $('#sync-pill'); if (!p) return;
    const rem = Y.papel === 'remoto', mes = Y.papel === 'mestre';
    p.hidden = !(rem || (mes && Y.pares.some(x => x.estado === 'ativo')));
    if (p.hidden) { document.body.classList.remove('sync-remoto'); return; }
    document.body.classList.toggle('sync-remoto', rem);
    let t, c;
    if (rem) {
      if (Y.estado === 'ok') { t = (Y.pend ? '● Enviando ' + Y.pend + ' mudança' + (Y.pend > 1 ? 's' : '') + '…' : '● Sincronizado') + (elo && elo.modo ? ' · pela internet' : ''); c = 'ok'; }
      else { t = '○ Sem conexão' + (Y.pend ? ' · ' + Y.pend + ' mudança' + (Y.pend > 1 ? 's' : '') + ' pendente' + (Y.pend > 1 ? 's' : '') : '') + (Y.estado === 'conectando' ? ' · tentando… ' + (Y.passo ? '(' + Y.passo + ')' : '') : (Y.motivo ? ' · ' + Y.motivo.slice(0, 90) : '')); c = 'off'; }
    } else if (Y.estado === 'ok') { t = '● Tablet conectado' + (elo && elo.modo ? ' · pela internet' : ''); c = 'ok'; } else { t = '○ Aguardando o tablet'; c = 'off'; }
    p.className = 'sync-pill ' + c; p.textContent = t; p.title = 'Sincronização com o tablet (Alt+S)' + (rem && Y.estado !== 'ok' && Y.motivo ? ' — último problema: ' + Y.motivo : '');
    const b = $('#bt-sync'); if (b) b.setAttribute('aria-pressed', String(!p.hidden));
  }
  function qrSvg(url) { if (typeof qrcode === 'undefined') return ''; const q = qrcode(0, 'M'); q.addData(url); q.make(); return q.createSvgTag({ cellSize: 5, margin: 3, scalable: true }); }
  Y.abrir = async function () {
    if (Y.papel === 'remoto') return infoRemoto();
    let par = Y.pares.find(p => p.estado === 'ativo');
    if (!par) { if (!S().op) { toast('Abra uma operação (importe os XMLs) antes de sincronizar com o tablet.'); return; } par = await criarPar(); }
    await preparar(par);
    const url = urlDe(par);
    const html = '<h2>Sincronização com o tablet</h2><p class="sub" style="margin:0 0 8px">No tablet, abra o Health Log e toque em <b>Ler QR Code</b> (ou aponte a câmera do tablet para o código). O tablet abre do jeito que o PC está e atualiza o PC quando você mexer nele.</p>' +
      '<div class="sync-qr" id="sync-qr">' + qrSvg(url) + '</div><div class="sync-st" id="sync-st"></div>' +
      '<details class="sync-det"><summary>Código para digitar</summary><input id="sync-cod" class="filtro" readonly value="' + esc(par.secret) + '" style="width:100%"></details>' +
      '<details class="sync-det"><summary>Redes diferentes (opcional: servidor TURN)</summary><p class="dica" style="margin:4px 0">Não precisa fazer nada: em redes diferentes (até 4G) o app passa sozinho para a retransmissão pela internet, cifrada. Só se quiser a ligação direta mesmo entre redes, cadastre um servidor TURN (opcional) e leia o QR Code de novo.</p><div class="sync-turn"><input id="sync-turn-u" class="filtro" placeholder="Endereço(s) turn: (separe por espaço)" value="' + esc(Y.turnUsuario ? [].concat(Y.turnUsuario.urls).join(' ') : '') + '"><input id="sync-turn-n" class="filtro" placeholder="Usuário" value="' + esc(Y.turnUsuario ? Y.turnUsuario.username || '' : '') + '"><input id="sync-turn-c" class="filtro" type="password" placeholder="Senha" value="' + esc(Y.turnUsuario ? Y.turnUsuario.credential || '' : '') + '"><button class="btn mini" data-turn type="button">Salvar</button></div></details>' +
      '<p class="dica" style="margin:8px 0 0">Funciona em Wi-Fi diferente. Os dados vão direto ou, se não der, pela internet, sempre cifrados; nada fica guardado em nuvem. A sincronização só acaba quando você guarda o <b>Final de Turno</b> (ou toca em Parar). Se o tablet ficar sem sinal, ele guarda o que você fez e manda sozinho quando voltar.</p>' +
      htmlTeste + '<div class="botoes"><button class="btn" data-parar type="button">Parar sincronização</button>' + (ehTablet() ? '<button class="btn" data-eu type="button">Este aparelho é o tablet…</button>' : '') + '<button class="btn pri" data-s type="button">Fechar</button></div>';
    U.modal(html, (f, fechar) => {
      const st = f.querySelector('#sync-st'), pinta = () => { st.className = 'sync-st ' + (Y.estado === 'ok' ? 'ok' : ''); st.textContent = Y.estado === 'ok' ? '● Tablet conectado e sincronizado' : '○ Aguardando o tablet ler o código…' + (Y.relayPc ? ' [retransmissão no PC: ' + Y.relayPc.resumo() + ']' : '') + (Y.pedidos ? ' (o tablet já chamou ' + Y.pedidos + 'x, última há ' + Math.round((Date.now() - Y.pedidoEm) / 1000) + ' s — se não conecta, confira se o PC e o tablet têm internet)' : ''); };
      pinta(); const iv = setInterval(() => { if (!f.isConnected) return clearInterval(iv); pinta(); }, 700);
      f.querySelector('[data-s]').onclick = () => fechar(true); ligarTeste(f);
      f.querySelector('[data-turn]').onclick = async () => {
        const u = f.querySelector('#sync-turn-u').value.trim(), n = f.querySelector('#sync-turn-n').value.trim(), c = f.querySelector('#sync-turn-c').value;
        const us = u.split(/[\s,;]+/).filter(Boolean);
        if (us.some(x => !/^turns?:[\w.\-:?=]+$/i.test(x))) { toast('Cada endereço precisa começar com turn: ou turns:'); return; }
        Y.turnUsuario = us.length ? { urls: us.slice(0, 6), username: n, credential: c } : null;
        try { if (us.length) await DB().put('meta', { k: 'syncice', v: Y.turnUsuario }); else await DB().apagar('meta', 'syncice'); } catch (e) { /* ok */ }
        fechar(true); toast(us.length ? 'Servidor TURN guardado neste aparelho. Leia o QR Code de novo no tablet.' : 'Servidor TURN removido.'); Y.abrir();
      };
      f.querySelector('[data-parar]').onclick = async () => { if (await U.confirmar('Parar a sincronização?', 'O tablet é desconectado e volta para a tela de Ler QR Code. Os dados do PC não mudam.', 'Parar', true)) { await parar_(); fechar(true); toast('Sincronização parada.'); } };
      const eu = f.querySelector('[data-eu]'); if (eu) eu.onclick = () => { fechar(true); lerQr(true); };
    });
  };
  /* teste de rede: diz quais serviços este aparelho alcança (sem enviar dado nenhum de operação) */
  Y.testarRede = async function (aoLinha) {
    const lim = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]);
    aoLinha((navigator.onLine === false ? '✘' : '✔') + ' Este aparelho ' + (navigator.onLine === false ? 'está SEM internet' : 'tem internet'));
    const n = await lim(fetch('https://ntfy.sh/v1/health', { cache: 'no-store' }).then(r => r.ok).catch(() => false), 8000);
    aoLinha((n ? '✔' : '✘') + ' ntfy.sh (aperto de mão da ligação direta): ' + (n ? 'alcançável' : 'NÃO alcançável (bloqueado ou sem internet)') + (n ? ' — também serve de retransmissão se os corretores estiverem bloqueados' : ''));
    if (n) {
      const st = await lim(fetch('https://ntfy.sh/hl-teste-' + Math.random().toString(36).slice(2, 10), { method: 'POST', body: 'teste' }).then(r => r.status).catch(() => 'sem resposta'), 10000);
      aoLinha((st === 200 ? '✔' : '✘') + ' ntfy.sh (ENVIAR mensagem): ' + (st === 200 ? 'funciona' : st === 429 ? 'RECUSADO (erro 429): o limite diário de mensagens do ntfy.sh foi gasto nesta internet — só volta amanhã; teste com outra internet (4G do celular)' : 'FALHOU (' + st + ')'));
    }
    for (const u of (RT.relay ? RT.relay.corretores : [])) {
      const nome = u.split('//')[1].split(':')[0];
      const ok = await lim(new Promise(res => { let w; try { w = new WebSocket(u, 'mqtt'); } catch (e) { return res(false); } w.onopen = () => { res(true); try { w.close(); } catch (e) { /* ok */ } }; w.onerror = () => res(false); w.onclose = () => res(false); }), 8000);
      aoLinha((ok ? '✔' : '✘') + ' ' + nome + ' (retransmissão pela internet): ' + (ok ? 'alcançável' : 'NÃO alcançável'));
    }
    aoLinha('Pelo menos o ntfy.sh OU um dos corretores precisa estar ✔ nos DOIS aparelhos (PC e tablet).');
  };
  const htmlTeste = '<div class="botoes" style="justify-content:flex-start"><button class="btn" data-teste type="button">Testar a conexão</button></div><pre class="dica" id="sync-teste" style="white-space:pre-wrap;margin:6px 0 0"></pre>';
  function ligarTeste(f) { const b = f.querySelector('[data-teste]'), o = f.querySelector('#sync-teste'); if (!b) return; b.onclick = async () => { b.disabled = true; o.textContent = 'Testando… (até 25 s)\n'; await Y.testarRede(l => { o.textContent += l + '\n'; }); b.disabled = false; }; }
  function infoRemoto() {
    U.modal('<h2>Sincronização</h2><p class="sub">Este aparelho é o <b>tablet</b>: espelha o PC. ' + esc(Y.estado === 'ok' ? 'Está sincronizado.' : 'Sem conexão no momento — o que você fizer fica guardado e é enviado sozinho.') + '</p>' + (Y.pend ? '<p>' + Y.pend + ' mudança(s) esperando para ir ao PC.</p>' : '') + (Y.estado !== 'ok' && Y.motivo ? '<p class="dica">Último problema: ' + esc(Y.motivo) + '</p>' : '') + (Y.estado !== 'ok' && Y.passo ? '<p class="dica">Parou em: ' + esc(Y.passo) + (Y.relayInfo ? ' · ' + esc(Y.relayInfo) : '') + '</p>' : '') + htmlTeste +
      '<p class="dica">Para trocar de PC, o PC mestre precisa guardar o Final de Turno, ou toque em Desligar abaixo.</p><div class="botoes"><button class="btn" data-d type="button">Desligar deste PC</button><button class="btn pri" data-s type="button">Fechar</button></div>', (f, fechar) => {
      f.querySelector('[data-s]').onclick = () => fechar(true); ligarTeste(f);
      f.querySelector('[data-d]').onclick = async () => { if (Y.pend && !(await U.confirmar('Tem mudanças que não chegaram ao PC', 'Se desligar agora, ' + Y.pend + ' mudança(s) feitas aqui serão perdidas. Desligar mesmo?', 'Desligar', true))) return; fechar(true); await fimRemoto(); };
    });
  }
  /* tela cheia do tablet sem pareamento */
  function portao() {
    let el = $('#sync-gate');
    const precisa = !S().modoMapa && !S().soGeo && Y.papel !== 'remoto' && ehTablet() && !U.pref.ler('syncSemTablet', false) && !/sync=/.test(location.hash);
    if (!precisa) { if (el) el.hidden = true; pararCamera(); return; }
    if (!el) {
      el = document.createElement('div'); el.id = 'sync-gate'; el.className = 'sync-gate';
      el.innerHTML = '<div class="sg-c"><img src="icons/healthlog.png" alt="" class="sg-logo"><h1>Health Log</h1><p>Este aparelho é o <b>tablet</b>. Para começar, leia o QR Code que aparece no PC, no botão <b>Sincronização</b>.</p>' +
        '<video id="sg-video" playsinline muted hidden></video><div class="sg-btns"><button class="btn pri" id="sg-ler" type="button">📷 Ler QR Code</button></div><div class="sg-msg" id="sg-msg"></div>' +
        '<details class="sync-det"><summary>Digitar o código</summary><div class="sg-cod"><input id="sg-cod" class="filtro" placeholder="Cole aqui o código ou o endereço" autocomplete="off"><button class="btn" id="sg-ok" type="button">Conectar</button></div></details>' +
        '<button class="btn mini" id="sg-pc" type="button">Este aparelho não é o tablet (usar como PC)</button></div>';
      document.body.appendChild(el);
      el.querySelector('#sg-ler').onclick = () => lerQr(false);
      el.querySelector('#sg-ok').onclick = async () => { if (await parear(el.querySelector('#sg-cod').value)) el.hidden = true; };
      el.querySelector('#sg-pc').onclick = () => { U.pref.gravar('syncSemTablet', true); portao(); };
    }
    el.hidden = false;
  }
  let camera = null;
  function pararCamera() { if (camera) { camera.parar = true; try { camera.stream.getTracks().forEach(t => t.stop()); } catch (e) { /* ok */ } camera = null; } const v = $('#sg-video'); if (v) { v.hidden = true; v.srcObject = null; } }
  async function lerQr(deModal) {
    if (deModal) { U.pref.gravar('syncSemTablet', false); portao(); const el = $('#sync-gate'); if (el) el.hidden = false; else return; }
    const msg = $('#sg-msg'), say = t => { if (msg) msg.textContent = t; };
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { say('Esta tela não deixa abrir a câmera. Use a câmera do tablet para ler o QR Code e toque no link, ou digite o código.'); return; }
    if (typeof BarcodeDetector === 'undefined') { say('Este navegador não lê QR Code dentro do app. Abra a câmera do tablet, aponte para o QR Code e toque no link que aparece — ou digite o código.'); return; }
    try {
      pararCamera(); const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      const v = $('#sg-video'); v.srcObject = stream; v.hidden = false; await v.play(); camera = { stream, parar: false }; say('Aponte a câmera para o QR Code do PC…');
      const det = new BarcodeDetector({ formats: ['qr_code'] }); const c = camera;
      while (!c.parar) { try { const r = await det.detect(v); if (r.length && /sync=/.test(r[0].rawValue)) { pararCamera(); await parear(r[0].rawValue); return; } } catch (e) { /* quadro ruim */ } await dormir(250); }
    } catch (e) { say('Não consegui abrir a câmera (' + ((e && e.name) || 'erro') + '). Permita a câmera para este site ou digite o código.'); }
  }

  /* ---------- partida ---------- */
  Y.iniciar = async function () {
    if (S().modoMapa || S().soGeo) return;
    await Y.carregar();
    const m = location.hash.match(/sync=([A-Za-z0-9_-]{16,})/), hashTodo = location.hash;
    if (m) { history.replaceState(null, '', location.pathname + location.search); if (!(Y.papel === 'remoto' && Y.pares[0] && Y.pares[0].secret === m[1])) await parear(hashTodo); }
    if (Y.papel === 'mestre') await iniciarMestre(); else if (Y.papel === 'remoto') laçoRemoto();
    portao(); atualizarPilula();
    const bt = $('#bt-sync'); if (bt) bt.onclick = () => Y.abrir();
    const pl = $('#sync-pill'); if (pl) pl.onclick = () => Y.abrir();
    window.addEventListener('online', acordarLaco); document.addEventListener('visibilitychange', () => { if (!document.hidden) acordarLaco(); });
    if (Y.papel === 'remoto') agendar();
  };
  Y.ehTablet = ehTablet; Y.parear = parear; Y.ligacao = () => elo; Y.base = () => base; Y.plano = plano; Y.parar = parar_;
  Y.i = { plano, planoOp, hs, aplicarNoOp, aplicarExtras, SEP };   // usado pela Nuvem online (nuvem.js)
  Y.cortar = () => { if (elo) fecharElo(elo); };   // (para teste: simula queda do Wi-Fi)
})(window);
