/* Health Log. · Relatórios em PowerPoint (.pptx) montado no próprio aparelho, sem biblioteca: textos, barras e tabelas EDITÁVEIS,
   no desenho do "Comparativo de Entregas" (capa Health Log, 16:9). Serve para o comparativo, o período (mensal) e o boletim diário. */
(function (g) {
  'use strict';
  const RT = (g.RT = g.RT || {});
  const { N, U } = RT;
  const P = RT.pptx = {};
  const AZ = '003B5B', MT = '33F6C2', LM = 'DAFAF1', LN = 'D9E6E8', BR = 'FFFFFF', CZ = '5B7B84';
  const E = 9525;   // o desenho é em pontos de 1280×720; cada um vale 9525 EMU
  const nf = (n, d) => Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const i0 = n => Math.round(n).toLocaleString('pt-BR'), f1 = n => nf(n, 1), f2 = n => nf(n, 2), f3 = n => nf(n, 3);
  const brl = c => 'R$ ' + f2(c / 100);
  const sinal = n => (n > 0 ? '+' : n < 0 ? '−' : '');
  const pct = p => (p == null ? '—' : sinal(p) + f1(Math.abs(p)) + '%');
  const dm = s => s.slice(8, 10) + '/' + s.slice(5, 7);
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const xml = s => String(s == null ? '' : s).replace(/[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ---------- peças de um slide ---------- */
  const xfrm = (x, y, w, h) => '<a:off x="' + Math.round(x * E) + '" y="' + Math.round(y * E) + '"/><a:ext cx="' + Math.round(Math.max(0, w) * E) + '" cy="' + Math.round(Math.max(0, h) * E) + '"/>';
  const cor = c => '<a:solidFill><a:srgbClr val="' + c + '"/></a:solidFill>';
  const run = (t, o) => '<a:r><a:rPr lang="pt-BR" sz="' + Math.round((o.s || 16) * 75) + '" b="' + (o.b ? 1 : 0) + '" dirty="0">' + cor(o.c || AZ) + '<a:latin typeface="Arial"/><a:cs typeface="Arial"/></a:rPr><a:t>' + xml(t) + '</a:t></a:r>';
  const par = (t, o) => '<a:p><a:pPr algn="' + (o.a || 'l') + '"/>' + run(t, o) + '</a:p>';
  function Slide() {
    let id = 1; const partes = [];
    const forma = (nome, x, y, w, h, preench, corpo) => partes.push('<p:sp><p:nvSpPr><p:cNvPr id="' + (++id) + '" name="' + nome + ' ' + id + '"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm>' + xfrm(x, y, w, h) + '</a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>' + preench + '</p:spPr>' + corpo + '</p:sp>');
    const s = {
      imagem: false,
      ret: (x, y, w, h, c) => forma('Forma', x, y, w, h, cor(c), ''),
      txt: (x, y, w, h, t, o) => { o = o || {}; forma('Texto', x, y, w, h, o.fundo ? cor(o.fundo) : '<a:noFill/>', '<p:txBody><a:bodyPr wrap="square" lIns="' + (o.fundo ? 12 * E : 0) + '" tIns="0" rIns="0" bIns="0" anchor="' + (o.meio ? 'ctr' : 't') + '"><a:normAutofit/></a:bodyPr><a:lstStyle/>' + [].concat(t).map(l => par(l, o)).join('') + '</p:txBody>'); },
      capa: () => { s.imagem = true; partes.push('<p:pic><p:nvPicPr><p:cNvPr id="' + (++id) + '" name="Capa Health Log"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm>' + xfrm(0, 0, 1280, 720) + '</a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>'); },
      /* cols: [{n, w, a}] · linhas: [{l:[...], total}] */
      tabela: (x, y, cols, linhas, o) => {
        o = o || {}; const h = o.h || 30, tam = o.s || 14;
        const cel = (t, c, est) => '<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>' + par(t, { s: est.s, b: est.b, a: c.a }) + '</a:txBody><a:tcPr marL="' + 8 * E + '" marR="' + 8 * E + '" marT="' + 2 * E + '" marB="' + 2 * E + '" anchor="ctr">' +
          '<a:lnL w="0"><a:noFill/></a:lnL><a:lnR w="0"><a:noFill/></a:lnR><a:lnT w="0"><a:noFill/></a:lnT><a:lnB w="9525">' + cor(LN) + '</a:lnB>' + (est.f ? cor(est.f) : '<a:noFill/>') + '</a:tcPr></a:tc>';
        const tr = (vals, est, alt) => '<a:tr h="' + Math.round(alt * E) + '">' + cols.map((c, i) => cel(vals[i], c, Object.assign({ b: est.b || (i === 0 && o.negrito1) }, { s: est.s, f: est.f }))).join('') + '</a:tr>';
        const larg = cols.reduce((t, c) => t + c.w, 0);
        partes.push('<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="' + (++id) + '" name="Tabela ' + id + '"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm>' + xfrm(x, y, larg, h * (linhas.length + 1)) + '</p:xfrm>' +
          '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1"/><a:tblGrid>' + cols.map(c => '<a:gridCol w="' + Math.round(c.w * E) + '"/>').join('') + '</a:tblGrid>' +
          tr(cols.map(c => c.n), { s: tam - 2, b: true, f: LM }, h) + linhas.map(l => tr(l.l, { s: tam, b: l.total, f: l.total ? LM : '' }, l.alta ? h * 1.6 : h)).join('') + '</a:tbl></a:graphicData></a:graphic></p:graphicFrame>');
      },
      xml: () => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sld ' + NS + '><p:cSld><p:spTree>' + ARVORE + partes.join('') + '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>'
    };
    return s;
  }

  /* ---------- moldes que se repetem ---------- */
  function Deck(chapeu, rodE, rodD) {
    const slides = [];
    const D = {
      slides,
      capa(titulo, sub, periodo) { const s = Slide(); s.capa(); s.txt(96, 188, 1100, 70, titulo, { s: 58, b: true, c: BR }); s.txt(98, 282, 1000, 34, sub, { s: 28, c: BR }); s.txt(98, 330, 1000, 30, periodo, { s: 21, c: MT }); slides.push(s); },
      novo(titulo) {
        const s = Slide(); s.ret(0, 0, 1280, 9, MT); s.txt(62, 40, 900, 18, 'HEALTHLOG     /     ' + chapeu, { s: 14, b: true }); s.txt(62, 92, 1160, 50, titulo, { s: 36, b: true });
        s.ret(62, 662, 1156, 1.5, LN); s.txt(62, 676, 560, 18, rodE, { s: 13 }); if (rodD) s.txt(390, 676, 560, 18, rodD, { s: 13 });
        slides.push(s); s.txt(1140, 676, 78, 18, String(slides.length).padStart(2, '0'), { s: 13, b: true, a: 'r' }); return s;
      },
      destaque(s, texto) { s.txt(62, 564, 1156, 64, texto, { s: 19, b: true, fundo: LM, meio: true }); },
      /* lista grande em quantos slides forem precisos */
      lista(titulo, cols, itens, total) {
        const CABE = 15.5, pags = []; let atual = [], usado = 0;
        for (const it of itens) { const h = it.alta ? 1.6 : 1; if (usado + h > CABE) { pags.push(atual); atual = []; usado = 0; } atual.push(it); usado += h; }
        pags.push(atual);
        pags.forEach((p, i) => { const s = D.novo(titulo + (pags.length > 1 ? ' (' + (i + 1) + ' de ' + pags.length + ')' : '')); s.tabela(62, 154, cols, i === pags.length - 1 ? p.concat([{ l: total, total: true }]) : p, { s: 13, h: 29 }); });
      },
      /* barras verticais: [{rot, v, txt}] */
      barras(s, dados, o) {
        o = o || {}; const x0 = 62, w = 1156, base = o.base || 560, alt = o.alt || 340, max = Math.max(...dados.map(d => d.v || 0), 1), passo = w / Math.max(1, dados.length), lb = Math.min(110, passo * 0.7);
        dados.forEach((d, i) => {
          const h = d.v == null ? 0 : Math.max(3, (d.v / max) * alt), x = x0 + i * passo + (passo - lb) / 2;
          if (d.v != null) s.ret(x, base - h, lb, h, o.cor || AZ);
          if (dados.length <= 16) s.txt(x - 30, base - h - 26, lb + 60, 20, d.v == null ? 'Sem dados' : d.txt, { s: d.v == null ? 12 : 14, b: d.v != null, a: 'ctr', c: d.v == null ? CZ : AZ });
          s.txt(x - 8, base + 8, lb + 16, 18, d.rot, { s: dados.length > 22 ? 10 : 13, a: 'ctr' });
        });
        s.ret(x0, base, w, 1.5, LN);
      }
    };
    return D;
  }
  const quatro = (primeira, a, b, c) => [{ n: primeira, w: 396 }, { n: a, w: 270 }, { n: b, w: 270 }, { n: c, w: 220 }];
  function tituloMeses(de, ate) {
    const a = +de.slice(5, 7) - 1, b = +ate.slice(5, 7) - 1, ya = de.slice(0, 4), yb = ate.slice(0, 4), c = m => MESES[m].slice(0, 3).toUpperCase();
    return a === b && ya === yb ? MESES[a].toUpperCase() + ' ' + ya : c(a) + (ya !== yb ? ' ' + ya : '') + '–' + c(b) + ' ' + yb;
  }
  function porExtenso(de, ate) {
    const d = s => +s.slice(8, 10), m = s => MESES[+s.slice(5, 7) - 1];
    return de.slice(0, 7) === ate.slice(0, 7) ? d(de) + ' a ' + d(ate) + ' de ' + m(ate) : d(de) + ' de ' + m(de) + ' a ' + d(ate) + ' de ' + m(ate);
  }
  const rodPer = (rot, R) => rot + '   •   ' + R.dias + ' dia(s) de operação';

  /* ---------- comparativo (o exemplo do Tiago) ---------- */
  P.comparativo = function (A, B) {
    const c = N.comparativo(A, B), I = c.ind, a = dm(A.de) + ' a ' + dm(A.ate), b = dm(B.de) + ' a ' + dm(B.ate), ak = a.replace(' a ', '–'), bk = b.replace(' a ', '–');
    const D = Deck('DISTRIBUIÇÃO     /     ' + tituloMeses(A.de, B.ate), rodPer(a, A), rodPer(b, B));
    D.capa('Distribuição em números', 'Entregas previstas, carga e valor das notas fiscais', porExtenso(A.de, A.ate) + '  ×  ' + porExtenso(B.de, B.ate) + ' de ' + B.ate.slice(0, 4));
    const dp = I.paradas.dif, mi = v => 'R$ ' + f2(v / 1e8) + ' mi';
    let s = D.novo(dp > 0 ? 'O segundo período teve ' + i0(dp) + ' paradas a mais' : dp < 0 ? 'O segundo período teve ' + i0(-dp) + ' paradas a menos' : 'Os dois períodos tiveram o mesmo número de paradas');
    s.tabela(62, 160, quatro('Indicador', a, b, 'Variação'), [
      ['Paradas previstas', i0(A.paradas), i0(B.paradas), pct(I.paradas.pct)], ['Notas fiscais únicas', i0(A.notas), i0(B.notas), pct(I.notas.pct)],
      ['Valor das notas', mi(A.valor), mi(B.valor), pct(I.valor.pct)], ['Ticket por parada', brl(A.ticket), brl(B.ticket), pct(I.ticket.pct)]].map(l => ({ l })), { s: 18, h: 66, negrito1: true });
    D.destaque(s, 'O valor das mercadorias nas notas ' + (I.valor.dif > 0 ? 'aumentou ' + brl(I.valor.dif) : I.valor.dif < 0 ? 'diminuiu ' + brl(-I.valor.dif) : 'ficou igual') + '.');
    const vv = I.vol.dif, pp = I.peso.dif;
    s = D.novo(!vv && !pp ? 'A carga ficou igual em volumes e peso' : vv >= 0 && pp >= 0 ? 'A carga cresceu em volumes e peso' : vv < 0 && pp < 0 ? 'A carga caiu em volumes e peso' : 'Volumes ' + (vv >= 0 ? 'subiram' : 'caíram') + ' e peso ' + (pp >= 0 ? 'subiu' : 'caiu'));
    const lado = (x, titulo, va, vb, un, p) => {
      const max = Math.max(va, vb, 1);
      s.txt(x, 190, 520, 30, titulo, { s: 24, b: true });
      [[ak, va, AZ, 250], [bk, vb, MT, 328]].forEach(([r, v, k, y]) => { s.txt(x, y, 520, 22, r + '     ' + f1(v) + un, { s: 17, b: true }); s.ret(x, y + 30, Math.max(3, (v / max) * 490), 20, k); });
      s.txt(x, 430, 300, 32, pct(p), { s: 28, b: true });
    };
    lado(62, 'Volumes informados', A.volMil / 1000, B.volMil / 1000, '', I.vol.pct);
    lado(678, 'Peso informado', A.peso / 10000, B.peso / 10000, ' kg', I.peso.pct);
    D.destaque(s, !vv && !pp ? 'Os XMLs registraram a mesma quantidade de volumes e de peso nos dois períodos.' : (vv >= 0 ? 'Foram ' + f1(vv) + ' volumes a mais' : 'Foram ' + f1(-vv) + ' volumes a menos') + ' e ' + f1(Math.abs(pp) / 1000) + ' toneladas ' + (pp >= 0 ? 'a mais' : 'a menos') + ' registrados nos XMLs.');
    const vd = I.volDia.dif, todos = [I.volDia, I.pesoDia, I.notasDia, I.paradasDia];
    s = D.novo(todos.every(x => !x.dif) ? 'A média diária ficou igual' : todos.every(x => x.dif >= 0) ? 'A média diária subiu em todos os indicadores' : todos.every(x => x.dif < 0) ? 'A média diária caiu em todos os indicadores' : 'Como ficou a média por dia de operação');
    s.tabela(62, 160, quatro('Indicador', a, b, 'Variação'), [
      ['Volumes por dia', f1(A.media.vol), f1(B.media.vol), pct(I.volDia.pct)], ['Peso por dia', f1(A.media.peso) + ' kg', f1(B.media.peso) + ' kg', pct(I.pesoDia.pct)],
      ['Notas fiscais por dia', f1(A.media.notas), f1(B.media.notas), pct(I.notasDia.pct)], ['Paradas por dia', f1(A.media.paradas), f1(B.media.paradas), pct(I.paradasDia.pct)]].map(l => ({ l })), { s: 18, h: 66, negrito1: true });
    D.destaque(s, vd ? 'A média ' + (vd > 0 ? 'cresceu em ' : 'caiu em ') + i0(Math.abs(vd)) + ' volumes por dia de operação.' : 'A média de volumes por dia de operação ficou igual.');
    s = D.novo(c.lider ? c.lider.nome + (I.valor.dif >= 0 ? ' puxou o aumento no valor' : ' puxou a queda no valor') : 'Principais cidades e clientes por valor');
    [[62, a, A], [678, b, B]].forEach(([x, r, R]) => { s.txt(x, 154, 520, 26, r, { s: 21, b: true }); tops(s, x, 192, R, 3); });
    if (c.lider) s.txt(62, 628, 1156, 22, c.lider.nome + ' respondeu por ' + f1(c.lider.parcela) + '% ' + (I.valor.dif >= 0 ? 'do aumento' : 'da queda') + ' no valor das notas.', { s: 17, b: true });
    return D.slides;
  };
  function tops(s, x, y, R, n) {
    const col = titulo => [{ n: titulo, w: 420 }, { n: 'R$ milhões', w: 120, a: 'r' }], lin = l => l.slice(0, n).map(i => ({ l: [i.nome, f3(i.valor / 1e8)] }));
    s.tabela(x, y, col('Cidades'), lin(R.topCidades), { s: 14, h: 30 });
    s.tabela(x, y + 30 * (n + 1) + 24, col('Clientes'), lin(R.topClientes), { s: 14, h: 30 });
  }

  /* ---------- um período (mensal): resumo e as listas completas ---------- */
  P.periodo = function (A) {
    const pr = dm(A.de) + ' a ' + dm(A.ate), D = Deck('DISTRIBUIÇÃO     /     ' + tituloMeses(A.de, A.ate), rodPer(pr, A), '');
    D.capa('Distribuição em números', 'Entregas previstas, carga e valor das notas fiscais', porExtenso(A.de, A.ate) + ' de ' + A.ate.slice(0, 4));
    let s = D.novo(i0(A.paradas) + ' paradas previstas no período');
    s.tabela(62, 154, [{ n: 'Indicador', w: 700 }, { n: 'Período', w: 456, a: 'r' }], [['Paradas previstas', i0(A.paradas)], ['Valor das notas', brl(A.valor)], ['Notas fiscais únicas', i0(A.notas)], ['Ticket por parada', brl(A.ticket)], ['Dias de operação', i0(A.dias)], ['Paradas por dia', f1(A.media.paradas)], ['Valor por dia', brl(Math.round(A.media.valor))]].map(l => ({ l })), { s: 18, h: 48, negrito1: true });
    s = D.novo('Valor das notas por dia');
    s.txt(62, 150, 600, 22, 'R$ mil · cada barra é um dia de operação', { s: 15, c: CZ });
    D.barras(s, A.porDia.map(d => ({ rot: A.porDia.length > 16 ? d.data.slice(8, 10) : dm(d.data), v: d.valor, txt: i0(d.valor / 100000) })), { alt: 370, base: 610 });
    s = D.novo('Carga movimentada');
    s.txt(62, 160, 520, 28, 'Volumes informados', { s: 22, b: true }); s.txt(62, 200, 520, 56, f1(A.volMil / 1000) + ' vol.', { s: 46, b: true });
    s.txt(678, 160, 520, 28, 'Peso informado', { s: 22, b: true }); s.txt(678, 200, 520, 56, f1(A.peso / 10000) + ' kg', { s: 46, b: true });
    s.tabela(62, 310, [{ n: 'Carga média por dia de operação', w: 700 }, { n: 'Período', w: 456, a: 'r' }], [['Volumes por dia', f1(A.media.vol)], ['Peso por dia', f1(A.media.peso) + ' kg'], ['Notas fiscais por dia', f1(A.media.notas)]].map(l => ({ l })), { s: 18, h: 52, negrito1: true });
    s = D.novo('Principais cidades e clientes por valor'); tops(s, 62, 154, A, 5); if (A.topCidades[0]) s.txt(678, 154, 520, 120, A.topCidades[0].nome + ' foi a cidade de maior valor no período: ' + brl(A.topCidades[0].valor) + '.', { s: 19, b: true, fundo: LM, meio: true });
    const num = [{ n: 'Paradas', w: 80, a: 'r' }, { n: 'Notas', w: 80, a: 'r' }, { n: 'Volumes', w: 96, a: 'r' }, { n: 'Peso (kg)', w: 110, a: 'r' }, { n: 'Valor (R$)', w: 150, a: 'r' }];
    const vals = x => [i0(x.paradas), i0(x.notas), f1(x.volMil / 1000), f1(x.peso / 10000), f2(x.valor / 100)], soma = [i0(A.notas), f1(A.volMil / 1000), f1(A.peso / 10000), f2(A.valor / 100)];
    D.lista('Dia a dia', [{ n: 'Data', w: 640 }].concat(num), A.porDia.map(d => ({ l: [U.dataBR(d.data)].concat(vals(d)) })), ['TOTAL', i0(A.paradas)].concat(soma));
    D.lista('Todas as cidades (' + i0(A.cidadesTodas.length) + ')', [{ n: 'Cidade / UF', w: 640 }].concat(num), A.cidadesTodas.map(c => ({ l: [c.nome + ' / ' + c.uf].concat(vals(c)) })), ['TOTAL', i0(A.paradas)].concat(soma));
    D.lista('Todos os clientes (' + i0(A.clientesTodos.length) + ')', [{ n: 'Cliente', w: 440 }, { n: 'Cidade', w: 200 }].concat(num), A.clientesTodos.map(c => ({ alta: c.nome.length > 52 || c.cidade.length > 20, l: [c.nome, c.cidade + ' / ' + c.uf].concat(vals(c)) })), ['TOTAL', '', ''].concat(soma));
    return D.slides;
  };

  /* ---------- boletim diário: os mesmos números da tela, lidos dela ---------- */
  P.boletim = function (r, data) {
    const doc = new DOMParser().parseFromString('<body>' + r.html + '</body>', 'text/html'), t = e => (e ? e.textContent.replace(/\s+/g, ' ').trim() : '');
    const D = Deck('OPERAÇÃO     /     BOLETIM DIÁRIO', U.dataBR(data), '');
    D.capa('Boletim operacional diário', 'Valor, carga e comparativos do dia', U.dataBR(data));
    const card = doc.querySelector('.bol-card');
    let s = D.novo('Valor da operação');
    s.txt(62, 165, 900, 70, t(card.querySelector('b')), { s: 58, b: true }); s.txt(62, 245, 900, 26, t(card.querySelector('em')), { s: 18, c: CZ });
    [...card.querySelectorAll('.bol-kpis > div')].slice(0, 5).forEach((k, i) => { const x = 62 + i * 234; s.ret(x, 310, 220, 150, LM); s.txt(x + 14, 328, 196, 40, t(k.querySelector('b')), { s: 34, b: true }); s.txt(x + 14, 378, 196, 20, t(k.querySelector('small')), { s: 14, b: true }); s.txt(x + 14, 410, 196, 40, t(k.querySelector('em')), { s: 13, c: CZ }); });
    const dest = doc.querySelector('.rl-dest'); if (dest) D.destaque(s, t(dest.querySelector('h3')) + '. ' + t(dest.querySelector('p')));
    const linhas = tb => [...tb.querySelectorAll('tbody tr')].map(tr => ({ l: [...tr.children].map(t) }));
    const cab = tb => [...tb.querySelectorAll('thead th')].map(t);
    const tr = doc.querySelector('.bol-tr'); s = D.novo('Carga por transporte');
    s.tabela(62, 160, cab(tr).map((n, i) => ({ n, w: i ? 171 : 301, a: i ? 'r' : 'l' })), linhas(tr), { s: 17, h: 50, negrito1: true });
    const duas = [...doc.querySelectorAll('.rl-pag')[0].querySelectorAll('.rl-duas > div')];
    if (duas.length) { s = D.novo('Agendamentos e divergências'); duas.forEach((d, i) => { const x = 62 + i * 586; s.ret(x, 170, 560, 250, LM); s.txt(x + 24, 196, 520, 40, t(d.querySelector('h3')), { s: 30, b: true }); [...d.querySelectorAll('p')].forEach((p, j) => s.txt(x + 24, 262 + j * 46, 520, 30, t(p), { s: 20 })); }); }
    for (const [titulo, campo, fmt] of [['Volumes da semana', 'vol', v => i0(v)], ['Valor das cargas da semana (R$ mil)', 'valor', v => i0(v / 100000)]]) {
      s = D.novo(titulo);
      D.barras(s, r.sem.map((d, i) => ({ rot: ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB', 'DOM'][i] + (d ? ' ' + dm(d.data) : ''), v: d ? d[campo] : null, txt: d ? fmt(d[campo]) : '' })), { alt: 390, base: 610 });
    }
    const comps = [...doc.querySelectorAll('table.bol-comp')].map(tb => ({ tb, titulo: t(tb.previousElementSibling) }));
    const ult = comps.filter(c => c.titulo === 'Últimos dias de operação'), outros = comps.filter(c => c.titulo !== 'Últimos dias de operação');
    for (let i = 0; i < outros.length; i += 2) {
      s = D.novo(i < 2 ? 'Comparativos' : i < 4 ? 'Semana e mês' : 'Ano');
      outros.slice(i, i + 2).forEach((c, j) => { const y = 154 + j * 250; s.txt(62, y, 1156, 24, c.titulo, { s: 18, b: true }); s.tabela(62, y + 32, cab(c.tb).map((n, k) => ({ n, w: k ? 214 : 300, a: k ? 'r' : 'l' })), linhas(c.tb), { s: 14, h: 37, negrito1: true }); });
    }
    for (const c of ult) { s = D.novo(c.titulo); s.tabela(62, 154, cab(c.tb).map((n, k) => ({ n, w: k ? 196 : 176, a: k ? 'r' : 'l' })), linhas(c.tb), { s: 15, h: 42, negrito1: true }); }
    return D.slides;
  };

  /* ---------- o arquivo .pptx (um .zip de XMLs, sem compressão) ---------- */
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function zip(arquivos) {
    const enc = new TextEncoder(), partes = [], indice = []; let pos = 0;
    const num = (v, n) => { const a = []; for (let i = 0; i < n; i++) a.push((v >>> (8 * i)) & 255); return a; };
    for (const [nome, conteudo] of arquivos) {
      const d = typeof conteudo === 'string' ? enc.encode(conteudo) : conteudo, n = enc.encode(nome), comum = [].concat(num(20, 2), num(0x0800, 2), num(0, 2), num(0, 2), num(0x21, 2), num(crc32(d), 4), num(d.length, 4), num(d.length, 4), num(n.length, 2), num(0, 2));
      partes.push(new Uint8Array(num(0x04034b50, 4).concat(comum)), n, d);
      indice.push(new Uint8Array(num(0x02014b50, 4).concat(num(20, 2), comum, num(0, 2), num(0, 2), num(0, 2), num(0, 4), num(pos, 4))), n);
      pos += 30 + n.length + d.length;
    }
    const tam = indice.reduce((t, x) => t + x.length, 0);
    return new Blob(partes.concat(indice, [new Uint8Array(num(0x06054b50, 4).concat(num(0, 2), num(0, 2), num(arquivos.length, 2), num(arquivos.length, 2), num(tam, 4), num(pos, 4), num(0, 2)))]), { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' });
  }
  const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
  const ARVORE = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>';
  const DOC = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  const rels = l => DOC + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + l.map(([id, tipo, alvo]) => '<Relationship Id="' + id + '" Type="' + REL + tipo + '" Target="' + alvo + '"/>').join('') + '</Relationships>';
  function tema() {
    const c = (n, v) => '<a:' + n + '><a:srgbClr val="' + v + '"/></a:' + n + '>', f = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>', ln = '<a:ln w="9525">' + f + '</a:ln>', ef = '<a:effectStyle><a:effectLst/></a:effectStyle>', fonte = '<a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/>';
    return DOC + '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Health Log"><a:themeElements><a:clrScheme name="Health Log">' + c('dk1', '000000') + c('lt1', 'FFFFFF') + c('dk2', AZ) + c('lt2', LM) + c('accent1', AZ) + c('accent2', MT) + c('accent3', 'B9D7DA') + c('accent4', LN) + c('accent5', '17896B') + c('accent6', '4C78A8') + c('hlink', '0563C1') + c('folHlink', '954F72') +
      '</a:clrScheme><a:fontScheme name="Health Log"><a:majorFont>' + fonte + '</a:majorFont><a:minorFont>' + fonte + '</a:minorFont></a:fontScheme><a:fmtScheme name="Health Log"><a:fillStyleLst>' + f + f + f + '</a:fillStyleLst><a:lnStyleLst>' + ln + ln + ln + '</a:lnStyleLst><a:effectStyleLst>' + ef + ef + ef + '</a:effectStyleLst><a:bgFillStyleLst>' + f + f + f + '</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>';
  }
  P.arquivo = function (slides, capa) {
    const n = slides.length, ct = (p, t) => '<Override PartName="/' + p + '" ContentType="application/vnd.openxmlformats-officedocument.' + t + '+xml"/>';
    const arq = [
      ['[Content_Types].xml', DOC + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>' +
        ct('ppt/presentation.xml', 'presentationml.presentation.main') + ct('ppt/slideMasters/slideMaster1.xml', 'presentationml.slideMaster') + ct('ppt/slideLayouts/slideLayout1.xml', 'presentationml.slideLayout') + ct('ppt/theme/theme1.xml', 'theme') +
        slides.map((s, i) => ct('ppt/slides/slide' + (i + 1) + '.xml', 'presentationml.slide')).join('') + '</Types>'],
      ['_rels/.rels', rels([['rId1', 'officeDocument', 'ppt/presentation.xml']])],
      ['ppt/presentation.xml', DOC + '<p:presentation ' + NS + '><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>' + slides.map((s, i) => '<p:sldId id="' + (256 + i) + '" r:id="rId' + (i + 3) + '"/>').join('') + '</p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>'],
      ['ppt/_rels/presentation.xml.rels', rels([['rId1', 'slideMaster', 'slideMasters/slideMaster1.xml'], ['rId2', 'theme', 'theme/theme1.xml']].concat(slides.map((s, i) => ['rId' + (i + 3), 'slide', 'slides/slide' + (i + 1) + '.xml'])))],
      ['ppt/slideMasters/slideMaster1.xml', DOC + '<p:sldMaster ' + NS + '><p:cSld><p:spTree>' + ARVORE + '</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>'],
      ['ppt/slideMasters/_rels/slideMaster1.xml.rels', rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId2', 'theme', '../theme/theme1.xml']])],
      ['ppt/slideLayouts/slideLayout1.xml', DOC + '<p:sldLayout ' + NS + ' type="blank"><p:cSld name="Em branco"><p:spTree>' + ARVORE + '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>'],
      ['ppt/slideLayouts/_rels/slideLayout1.xml.rels', rels([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']])],
      ['ppt/theme/theme1.xml', tema()]];
    if (capa) arq.push(['ppt/media/capa.png', capa]);
    slides.forEach((s, i) => {
      arq.push(['ppt/slides/slide' + (i + 1) + '.xml', s.xml()]);
      arq.push(['ppt/slides/_rels/slide' + (i + 1) + '.xml.rels', rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml']].concat(s.imagem ? [['rId2', 'image', '../media/capa.png']] : []))]);
    });
    return zip(arq);
  };
  P.baixar = async function (nome, slides) {
    const r = await fetch('icons/capa-pptx.png'); if (!r.ok) throw new Error('não consegui ler a capa');
    const blob = P.arquivo(slides, new Uint8Array(await r.arrayBuffer()));
    U.baixar(nome, blob, blob.type);
  };
})(typeof window !== 'undefined' ? window : globalThis);
