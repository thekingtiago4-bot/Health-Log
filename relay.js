/* Health Route · Retransmissão pela internet (reserva da Sincronização com o tablet).
   Quando o canal direto (WebRTC) não abre — Wi-Fi do PC e do tablet diferentes, 4G, firewall — as mensagens passam por
   corretores MQTT públicos (HiveMQ e EMQX) em WebSocket seguro. Tudo que passa por lá já vai CIFRADO (AES-GCM, chave vinda do QR Code):
   o corretor só enxerga texto embaralhado e um nome de tópico aleatório. Nada é guardado (QoS 0, sem retenção).
   Cliente MQTT 3.1.1 mínimo: CONNECT, SUBSCRIBE, PUBLISH (QoS 0) e PINGREQ. Vários corretores ao mesmo tempo; o receptor descarta repetidas. */
(function (g) {
  'use strict';
  const RT = (g.RT = g.RT || {});
  const R = RT.relay = { corretores: ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt'] };
  const enc = new TextEncoder(), dec = new TextDecoder();

  const tamRest = n => { const o = []; do { let b = n % 128; n = Math.floor(n / 128); if (n > 0) b |= 128; o.push(b); } while (n > 0); return o; };
  const str = s => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
  function pacote(cab, corpo) { const r = tamRest(corpo.length), u = new Uint8Array(1 + r.length + corpo.length); u[0] = cab; u.set(r, 1); u.set(corpo, 1 + r.length); return u; }

  /* um corretor */
  function Liga(url, topico, aoTexto, aoEstado) {
    const L = { url, ok: false, fim: false };
    let ws = null, buf = new Uint8Array(0), ping = null, espera = 1000, tTent = null;
    const cid = 'hl' + Math.random().toString(36).slice(2, 12);
    function tratar(b) {   // b = bytes do pacote inteiro
      const tipo = b[0] >> 4; let i = 1; while (b[i] & 128) i++; i++;
      if (tipo === 2) {   // CONNACK
        if (b[i + 1] !== 0) { L.erro = 'recusou (código ' + b[i + 1] + ')'; try { ws.close(); } catch (e) { /* ok */ } return; }
        const t = str(topico); ws.send(pacote(0x82, new Uint8Array([0, 1, ...t, 0])));
      } else if (tipo === 9) { L.ok = true; L.erro = ''; espera = 1000; aoEstado(); }   // SUBACK
      else if (tipo === 3) {   // PUBLISH
        const tl = (b[i] << 8) | b[i + 1]; let p = i + 2 + tl; if ((b[0] >> 1) & 3) p += 2;
        try { aoTexto(dec.decode(b.subarray(p))); } catch (e) { /* ignora */ }
      }
    }
    function dados(u8) {
      const n = new Uint8Array(buf.length + u8.length); n.set(buf); n.set(u8, buf.length); buf = n;
      for (;;) {
        if (buf.length < 2) return; let i = 1, mult = 1, rest = 0, b;
        do { if (i >= buf.length) return; b = buf[i++]; rest += (b & 127) * mult; mult *= 128; } while (b & 128);
        if (buf.length < i + rest) return;
        const p = buf.slice(0, i + rest); buf = buf.slice(i + rest); tratar(p);
      }
    }
    function abrir() {
      if (L.fim) return;
      try { ws = new WebSocket(url, 'mqtt'); ws.binaryType = 'arraybuffer'; } catch (e) { return religar(); }
      buf = new Uint8Array(0);
      ws.onopen = () => {
        L.erro = 'aberto, sem resposta do servidor';
        const corpo = new Uint8Array([...str('MQTT'), 4, 2, 0, 45, ...str(cid)]);
        ws.send(pacote(0x10, corpo));
        clearInterval(ping); ping = setInterval(() => { try { if (ws.readyState === 1) ws.send(new Uint8Array([0xC0, 0])); } catch (e) { /* ok */ } }, 20000);
      };
      ws.onmessage = ev => { if (ev.data instanceof ArrayBuffer) dados(new Uint8Array(ev.data)); };
      ws.onclose = () => { clearInterval(ping); const era = L.ok; L.ok = false; if (era) aoEstado(); religar(); };
      ws.onerror = () => { L.erro = 'não abriu'; };
    }
    function religar() { if (L.fim) return; clearTimeout(tTent); tTent = setTimeout(abrir, espera); espera = Math.min(espera * 2, 30000); }
    L.pub = txt => { if (!L.ok || !ws || ws.readyState !== 1) return false; try { const t = str(topico), c = enc.encode(txt); ws.send(pacote(0x30, new Uint8Array([...t, ...c]))); return true; } catch (e) { return false; } };
    L.fechar = () => { L.fim = true; clearTimeout(tTent); clearInterval(ping); try { ws && ws.close(); } catch (e) { /* ok */ } };
    abrir(); return L;
  }

  /* reserva da reserva: o próprio ntfy.sh (https, porta 443, quase nunca bloqueado) leva as mensagens quando os corretores MQTT
     (portas 8884/8084) estão bloqueados na rede. Mensagens grandes são partidas (limite do ntfy = 4 KB); só PUBLICA aqui se nenhum corretor estiver ligado (cota diária do ntfy é pequena). */
  R.ntfy = 'https://ntfy.sh/';
  function LigaNtfy(topico, aoTexto, outrosOk) {
    const nome = topico.replace(/[^A-Za-z0-9_-]/g, '-') + '-r', L = { url: 'https://ntfy.sh', nome: 'ntfy.sh', ok: false, fim: false };
    const TAM = 2800, partes = new Map(), vistos = new Set(); let ctl = null, desde = Math.floor(Date.now() / 1000) - 60, fila = Promise.resolve();
    const dorme = ms => new Promise(r => setTimeout(r, ms));
    function recebe(txt) {
      const m = /^([^|]+)\|(\d+)\|(\d+)\|([\s\S]*)$/.exec(txt); if (!m) return;
      const id = m[1], i = +m[2], n = +m[3]; let p = partes.get(id); if (!p) { p = { n, v: [] }; partes.set(id, p); }
      p.v[i] = m[4]; if (p.v.filter(x => x != null).length === p.n) { partes.delete(id); try { aoTexto(p.v.join('')); } catch (e) { /* ignora */ } }
    }
    (async function laco() {
      let espera = 500;
      while (!L.fim) {
        try {
          ctl = new AbortController();
          const r = await fetch(R.ntfy + nome + '/json?since=' + desde, { signal: ctl.signal });
          if (!r.ok) throw new Error('ntfy ' + r.status);
          L.ok = true; L.erro = ''; espera = 500;
          const rd = r.body.getReader(), td = new TextDecoder(); let buf = '';
          for (;;) {
            const { done, value } = await rd.read(); if (done) break;
            buf += td.decode(value, { stream: true }); let i;
            while ((i = buf.indexOf('\n')) >= 0) {
              const ln = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!ln) continue;
              let o; try { o = JSON.parse(ln); } catch (e) { continue; }
              if (o.event !== 'message' || vistos.has(o.id)) continue; vistos.add(o.id); if (o.time) desde = Math.max(desde, o.time - 2);
              recebe(o.message);
            }
          }
        } catch (e) { if (L.fim) return; L.erro = 'não abriu'; L.ok = false; }
        if (L.fim) return; await dorme(espera); espera = Math.min(espera * 2, 20000);
      }
    })();
    L.pub = txt => {
      if (!L.ok || outrosOk()) return false;
      const id = Math.random().toString(36).slice(2, 8), n = Math.max(1, Math.ceil(txt.length / TAM));
      fila = fila.then(async () => { for (let i = 0; i < n; i++) { let ok = false; for (let k = 0; k < 4 && !ok; k++) { try { const r = await fetch(R.ntfy + nome, { method: 'POST', body: id + '|' + i + '|' + n + '|' + txt.slice(i * TAM, (i + 1) * TAM) }); ok = r.ok; R.httpNtfy = r.status; if (r.status === 429) await dorme(5000); } catch (e) { /* de novo */ } if (!ok) await dorme(600 * (k + 1)); } if (!ok) return; } }).catch(() => { });
      return true;
    };
    L.fechar = () => { L.fim = true; try { ctl && ctl.abort(); } catch (e) { /* ok */ } };
    return L;
  }

  /* abre o tópico em todos os corretores; aoTexto recebe cada mensagem (pode vir repetida: o chamador descarta pelo id) */
  R.abrir = function (topico, aoTexto) {
    const ligas = []; let fim = false;
    const H = {
      ok: () => ligas.some(l => l.ok),
      nomes: () => ligas.filter(l => l.ok).length,
      pub: txt => { let n = 0; for (const l of ligas) if (l.pub(txt)) n++; return n > 0; },
      esperar: ms => new Promise(res => { const t0 = Date.now(); (function v() { if (H.ok()) return res(true); if (fim || Date.now() - t0 > ms) return res(false); setTimeout(v, 150); })(); }),
      resumo: () => ligas.map(l => (l.nome || l.url.split('//')[1].split(':')[0]) + ': ' + (l.ok ? 'ligado' : (l.erro || 'tentando'))).join('; '),
      fechar: () => { fim = true; for (const l of ligas) l.fechar(); }
    };
    for (const u of R.corretores) ligas.push(Liga(u, topico, aoTexto, () => { }));
    ligas.push(LigaNtfy(topico, aoTexto, () => ligas.some(l => l !== undefined && l.ok && !l.nome)));
    return H;
  };
})(window);
