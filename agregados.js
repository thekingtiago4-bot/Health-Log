/* Health Log. · AGREGADOS: motorista → placa, tipo e FAIXA (R$ por KM). Serve para a janela KM mostrar quanto cada rota vale.
   Os dados ficam SÓ no aparelho (IndexedDB, meta "agregados"); nunca vão para o Git, para a operação nem para as cópias.
   Entram pela planilha (.xlsx, lida aqui mesmo, sem biblioteca) ou pelo .json de cópia, ou à mão em Cadastros. */
(function (g) {
  'use strict';
  const RT = (g.RT = g.RT || {}), N = RT.N, U = RT.U, esc = U.esc, toast = U.toast;
  const A = RT.agr = { lista: [] };
  A.TIPOS = { fiorino: 'Fiorino', van: 'Van', bau: 'Van baú', caminhao: 'Caminhão' };
  const placaN = p => String(p || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  const placaTxt = p => { const x = placaN(p); return x.length === 7 ? x.slice(0, 3) + '-' + x.slice(3) : x; };
  const brl = c => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  A.brl = brl;
  /* "1,10" / "1.1" / 1.1 → 110 (centavos por km); vazio, "-" ou texto → null (= "Informado") */
  A.lerFaixa = v => {
    if (v == null) return null; const t = String(v).trim().replace(/R\$/i, '').replace(',', '.'); if (!/^\d+(\.\d+)?$/.test(t)) return null;
    const c = Math.round(parseFloat(t) * 100); return c > 0 && c <= 99999 ? c : null;
  };
  const limpa = x => {
    if (!x || typeof x !== 'object') return null; const nome = String(x.nome || '').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 60); if (!nome) return null;
    const f = Number.isInteger(x.faixa) && x.faixa > 0 && x.faixa <= 99999 ? x.faixa : null;
    return { id: String(x.id || 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)).slice(0, 24), nome, placa: placaN(x.placa), tipo: A.TIPOS[x.tipo] ? x.tipo : 'fiorino', faixa: f };
  };
  A.carregar = async () => { try { const x = await RT.DB.get('meta', 'agregados'); if (x && Array.isArray(x.v)) A.lista = x.v.map(limpa).filter(Boolean); } catch (e) { /* começa vazio */ } };
  A.guardar = () => RT.DB.put('meta', { k: 'agregados', v: A.lista }).catch(e => toast('⚠ Não consegui guardar os agregados: ' + ((e && e.message) || e)));

  /* ---------- busca (lápis do veículo): por nome OU por placa ---------- */
  A.achar = txt => {
    const p = placaN(txt); if (p.length >= 6) { const x = A.lista.find(a => a.placa === p); if (x) return x; }
    const n = N.norm(txt); if (!n) return null;
    return A.lista.find(a => N.norm(a.nome) === n) || A.lista.find(a => N.mesmoMotorista(a.nome, txt)) || null;
  };
  A.sugestoes = (txt, max) => {
    const q = N.norm(txt).split(' ').filter(Boolean), p = placaN(txt); if (!q.length) return [];
    const r = A.lista.filter(a => { const nn = N.norm(a.nome); return q.every(t => nn.includes(t)) || (p.length >= 2 && a.placa.includes(p)); });
    r.sort((a, b) => (N.norm(b.nome).startsWith(q[0]) - N.norm(a.nome).startsWith(q[0])) || a.nome.localeCompare(b.nome, 'pt-BR'));
    return r.slice(0, max || 8);
  };
  /* faixa do veículo: o que foi informado na janela KM (carro.faixa) vale mais que a do cadastro */
  A.faixaDe = carro => {
    if (!carro) return { c: null, de: null, ag: null };
    const ag = carro.motorista ? A.achar(carro.motorista) : null;
    if (Number.isInteger(carro.faixa) && carro.faixa > 0) return { c: carro.faixa, de: 'carro', ag };
    if (ag && ag.faixa) return { c: ag.faixa, de: 'cadastro', ag };
    return { c: null, de: null, ag };
  };
  A.valor = (km, c) => Math.round(km) * c;      // KM como aparece na tela (inteiro) × centavos por km: tudo inteiro, sem ponto flutuante

  /* ---------- planilha .xlsx (zip + xml, sem biblioteca) ---------- */
  const LIM = 6 * 1024 * 1024;
  async function inflar(u8, metodo) {
    if (metodo === 0) return u8;
    if (metodo !== 8 || typeof DecompressionStream === 'undefined') throw new Error('Este navegador não consegue abrir essa planilha.');
    const s = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw')), r = s.getReader(), partes = []; let tot = 0;
    for (;;) { const { done, value } = await r.read(); if (done) break; tot += value.length; if (tot > LIM) { try { r.cancel(); } catch (e) {} throw new Error('Planilha grande demais.'); } partes.push(value); }
    const out = new Uint8Array(tot); let o = 0; for (const p of partes) { out.set(p, o); o += p.length; } return out;
  }
  async function zipArquivos(buf) {
    const u8 = new Uint8Array(buf), dv = new DataView(buf); let e = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('Esse arquivo não é uma planilha .xlsx.');
    const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const out = new Map();
    for (let i = 0; i < n && p + 46 <= u8.length; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const metodo = dv.getUint16(p + 10, true), tam = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
      const nome = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl)); p += 46 + nl + el + cl;
      if (!/^xl\/(sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(nome)) continue;
      const dp = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true);
      out.set(nome, { metodo, dados: u8.subarray(dp, dp + tam) });
    }
    return out;
  }
  const colN = ref => { const m = /^([A-Z]+)(\d+)$/.exec(ref || ''); if (!m) return null; let c = 0; for (const ch of m[1]) c = c * 26 + ch.charCodeAt(0) - 64; return { c, r: +m[2] }; };
  A.lerXlsx = async function (buf) {
    const arq = await zipArquivos(buf), txt = async nome => { const a = arq.get(nome); return a ? new TextDecoder().decode(await inflar(a.dados, a.metodo)) : null; };
    const folha = [...arq.keys()].filter(k => k.startsWith('xl/worksheets/')).sort()[0]; if (!folha) throw new Error('A planilha está vazia.');
    const xml = s => new DOMParser().parseFromString(s, 'text/xml');
    const comp = []; const ss = await txt('xl/sharedStrings.xml');
    if (ss) for (const si of xml(ss).getElementsByTagName('si')) comp.push([...si.getElementsByTagName('t')].map(t => t.textContent).join(''));
    const grade = new Map(); let maxR = 0;
    for (const c of xml(await txt(folha)).getElementsByTagName('c')) {
      const pos = colN(c.getAttribute('r')); if (!pos) continue; const t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0];
      let val = null; if (t === 's' && v) val = comp[+v.textContent] ?? null; else if (t === 'inlineStr') val = [...c.getElementsByTagName('t')].map(x => x.textContent).join(''); else if (v) val = t === 'str' ? v.textContent : (t ? v.textContent : parseFloat(v.textContent));
      if (val == null || val === '') continue; grade.set(pos.r + ',' + pos.c, val); if (pos.r > maxR) maxR = pos.r;
    }
    const get = (r, c) => grade.get(r + ',' + c), cat = s => { const n = N.norm(s); return /^FIORINO/.test(n) ? 'fiorino' : /^VANS? BAU/.test(n) ? 'bau' : /^VANS?\b/.test(n) ? 'van' : /^CAMINH/.test(n) ? 'caminhao' : null; };
    const achados = [], cabecas = [];
    for (const k of grade.keys()) { const [r, c] = k.split(',').map(Number), t = cat(grade.get(k)); if (t && typeof grade.get(k) === 'string' && /^PLACA/.test(N.norm(get(r, c + 1)))) cabecas.push({ r, c, t }); }
    const colunas = [...new Set(cabecas.map(h => h.c))];
    for (const c of colunas) {
      const hs = cabecas.filter(h => h.c === c).sort((a, b) => a.r - b.r);
      for (let i = 0; i < hs.length; i++) for (let r = hs[i].r + 1; r <= (i + 1 < hs.length ? hs[i + 1].r - 1 : maxR); r++) {
        const nome = get(r, c); if (typeof nome !== 'string' || !nome.trim()) continue;
        achados.push({ nome, placa: get(r, c + 1) || '', tipo: hs[i].t, faixa: A.lerFaixa(get(r, c + 2)) });
      }
    }
    if (!achados.length) throw new Error('Não achei motoristas nessa planilha (esperava FIORINOS / VANS / CAMINHÕES com PLACA e FAIXA DE CALCULO).');
    return achados.map(limpa).filter(Boolean);
  };
  /* junta com o que já existe: a placa identifica o veículo. planilha=true mantém o NOME que você já ajustou; só atualiza faixa e tipo. */
  A.mesclar = function (novos, planilha) {
    let add = 0, atu = 0;
    for (const n of novos) {
      const ex = n.placa ? A.lista.find(a => a.placa === n.placa) : A.lista.find(a => N.norm(a.nome) === N.norm(n.nome));
      if (ex) { if (!planilha) ex.nome = n.nome; ex.tipo = n.tipo; ex.faixa = n.faixa; atu++; } else { A.lista.push(n); add++; }
    }
    return { add, atu };
  };

  /* ---------- tela: Cadastros → Agregados ---------- */
  A.render = function () {
    const tela = document.getElementById('t-cadastros'); if (!tela) return; let box = document.getElementById('agr-box');
    if (!box) { box = document.createElement('div'); box.id = 'agr-box'; tela.appendChild(box); }
    const ord = Object.keys(A.TIPOS), lista = A.lista.slice().sort((a, b) => ord.indexOf(a.tipo) - ord.indexOf(b.tipo) || a.nome.localeCompare(b.nome, 'pt-BR'));
    const opt = t => Object.keys(A.TIPOS).map(k => '<option value="' + k + '"' + (k === t ? ' selected' : '') + '>' + A.TIPOS[k] + '</option>').join('');
    const sem = A.lista.filter(a => !a.faixa).length;
    box.innerHTML = '<div class="cfg-card" style="max-width:none;margin-top:14px"><h2>Agregados · valor por KM (' + A.lista.length + ')</h2>' +
      '<p class="sub" style="margin-bottom:10px">É quanto cada veículo ganha por KM (a <b>faixa</b>). Quando a rota tem o nome do motorista, a janela <b>KM</b> multiplica o KM da rota pela faixa e mostra o valor. Quem não tem faixa fica como <b>Informado</b>: você digita o valor na própria janela KM. Fica só neste aparelho.</p>' +
      '<div class="cd-novo"><label class="btn mini" style="cursor:pointer">📥 Importar planilha (.xlsx) ou cópia (.json)<input type="file" id="agr-arq" accept=".xlsx,.json" hidden></label>' + (A.lista.length ? '<button type="button" class="btn mini" id="agr-baixar">⬇ Baixar cópia (.json)</button>' : '') + '</div>' +
      '<div class="cd-novo" style="margin-top:10px"><input id="agr-nome" class="filtro" placeholder="Nome do motorista" autocomplete="off"><input id="agr-placa" class="filtro" placeholder="Placa" style="width:110px" autocomplete="off"><select id="agr-tipo" class="filtro" style="width:120px">' + opt('fiorino') + '</select><input id="agr-faixa" class="filtro" placeholder="R$/KM (vazio = Informado)" style="width:170px" inputmode="decimal" autocomplete="off"><button type="button" class="btn pri" id="agr-add">Adicionar</button></div>' +
      (lista.length ? (sem ? '<p class="dica" style="margin:8px 0 0">' + sem + ' sem faixa (Informado).</p>' : '') + '<div style="overflow:auto;margin-top:12px"><table class="tabela"><thead><tr><th>Motorista</th><th>Placa</th><th>Tipo</th><th>R$/KM</th><th></th></tr></thead><tbody>' +
        lista.map(a => '<tr><td><input class="filtro" data-agr="nome" data-id="' + esc(a.id) + '" value="' + esc(a.nome) + '" maxlength="60" style="min-width:240px"></td><td><input class="filtro" data-agr="placa" data-id="' + esc(a.id) + '" value="' + esc(placaTxt(a.placa)) + '" style="width:100px"></td><td><select class="filtro" data-agr="tipo" data-id="' + esc(a.id) + '">' + opt(a.tipo) + '</select></td><td><input class="filtro" data-agr="faixa" data-id="' + esc(a.id) + '" value="' + (a.faixa ? (a.faixa / 100).toFixed(2).replace('.', ',') : '') + '" placeholder="Informado" style="width:100px" inputmode="decimal"></td><td><button type="button" class="btn mini" data-agr-rm="' + esc(a.id) + '" aria-label="Remover ' + esc(a.nome) + '">✕</button></td></tr>').join('') +
        '</tbody></table></div>' : '<div class="vazio-lista">Nenhum agregado ainda. Importe a planilha ou adicione acima.</div>') + '</div>';
  };
  let ligado = false;
  A.ligar = function () {
    if (ligado) return; ligado = true; const tela = document.getElementById('t-cadastros'); if (!tela) return;
    tela.addEventListener('change', async e => {
      const t = e.target;
      if (t.id === 'agr-arq') { const f = t.files[0]; t.value = ''; if (f) await importar(f); return; }
      const a = t.dataset.agr && A.lista.find(x => x.id === t.dataset.id); if (!a) return;
      if (t.dataset.agr === 'nome') { const v = t.value.replace(/\s+/g, ' ').trim().toUpperCase(); if (!v) { t.value = a.nome; return; } a.nome = v.slice(0, 60); }
      else if (t.dataset.agr === 'placa') a.placa = placaN(t.value);
      else if (t.dataset.agr === 'tipo') a.tipo = A.TIPOS[t.value] ? t.value : a.tipo;
      else if (t.dataset.agr === 'faixa') a.faixa = A.lerFaixa(t.value);
      await A.guardar(); A.render(); aviso(); toast('Salvo.');
    });
    tela.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.id === 'agr-add') {
        const nome = document.getElementById('agr-nome').value, v = limpa({ nome, placa: document.getElementById('agr-placa').value, tipo: document.getElementById('agr-tipo').value, faixa: A.lerFaixa(document.getElementById('agr-faixa').value) });
        if (!v) { toast('Preencha o nome do motorista.'); return; }
        if (A.lista.some(a => (v.placa && a.placa === v.placa) || N.norm(a.nome) === N.norm(v.nome))) { toast('Esse motorista (ou placa) já está na lista.'); return; }
        A.lista.push(v); await A.guardar(); A.render(); aviso(); toast('Agregado adicionado.');
      } else if (b.dataset.agrRm) {
        const a = A.lista.find(x => x.id === b.dataset.agrRm);
        if (a && await U.confirmar('Remover ' + a.nome + '?', 'Ele sai da lista de agregados. As rotas que já têm o nome dele continuam, só ficam sem o valor automático.', 'Remover', true)) { A.lista = A.lista.filter(x => x !== a); await A.guardar(); A.render(); aviso(); }
      } else if (b.id === 'agr-baixar') {
        const blob = new Blob([JSON.stringify({ agregados: A.lista }, null, 1)], { type: 'application/json' }), u = URL.createObjectURL(blob), l = document.createElement('a');
        l.href = u; l.download = 'agregados.json'; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
      }
    });
  };
  const aviso = () => { try { RT.kmj.render(); } catch (e) { /* janela KM ainda não existe */ } };
  async function importar(f) {
    try {
      if (f.size > LIM) throw new Error('Arquivo grande demais.');
      let novos, planilha = true;
      if (/\.json$/i.test(f.name)) { const j = JSON.parse(await f.text()); novos = (Array.isArray(j) ? j : j.agregados || []).map(limpa).filter(Boolean); planilha = false; if (!novos.length) throw new Error('Não achei agregados nesse arquivo.'); }
      else novos = await A.lerXlsx(await f.arrayBuffer());
      const r = A.mesclar(novos, planilha); await A.guardar(); A.render(); aviso();
      toast('✔ ' + r.add + ' novo(s), ' + r.atu + ' atualizado(s). ' + A.lista.filter(a => !a.faixa).length + ' sem faixa (Informado).');
    } catch (e) { toast('⚠ ' + ((e && e.message) || e)); }
  }
  A.importar = importar;
})(typeof window !== 'undefined' ? window : globalThis);
