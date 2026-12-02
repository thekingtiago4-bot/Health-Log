/* Monta, na hora do teste, uma planilha .xlsx FICTÍCIA no mesmo formato da planilha de agregados (nada de dado real no repositório).
   Colunas: NOME | PLACA | FAIXA DE CALCULO, em blocos (FIORINOS, VANS, VANS BAUS, CAMINHÕES). Usa deflate como o Excel. */
const zlib = require('zlib');
function crc32(b) { let c, t = crc32.t || (crc32.t = Array.from({ length: 256 }, (_, n) => { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; })); let x = 0xFFFFFFFF; for (const v of b) x = t[(x ^ v) & 255] ^ (x >>> 8); return (x ^ 0xFFFFFFFF) >>> 0; }
function zip(arqs) {
  const partes = [], centrais = []; let off = 0;
  for (const [nome, txt] of arqs) {
    const dado = Buffer.from(txt, 'utf8'), comp = zlib.deflateRawSync(dado), n = Buffer.from(nome), crc = crc32(dado);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt16LE(8, 8); l.writeUInt32LE(crc, 14); l.writeUInt32LE(comp.length, 18); l.writeUInt32LE(dado.length, 22); l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(dado.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
    partes.push(l, n, comp); centrais.push(c, n); off += 30 + n.length + comp.length;
  }
  const cd = Buffer.concat(centrais), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(arqs.length, 8); e.writeUInt16LE(arqs.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...partes, cd, e]);
}
function planilha(blocos) {
  const ss = [], idx = s => { let i = ss.indexOf(s); if (i < 0) { i = ss.length; ss.push(s); } return i; }, linhas = {};
  const por = (l, col, v) => { (linhas[l] = linhas[l] || []).push([col, v]); };
  for (const b of blocos) {
    por(b.lin, b.col, b.titulo); por(b.lin, b.col + 1, 'PLACA'); por(b.lin, b.col + 2, 'FAIXA DE CALCULO');
    b.itens.forEach(([n, p, f], i) => { por(b.lin + 1 + i, b.col, n); por(b.lin + 1 + i, b.col + 1, p); por(b.lin + 1 + i, b.col + 2, f); });
  }
  const L = c => String.fromCharCode(64 + c);
  const xmlEsc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const rows = Object.keys(linhas).map(Number).sort((a, b) => a - b).map(l => '<row r="' + l + '">' + linhas[l].sort((a, b) => a[0] - b[0]).map(([c, v]) =>
    typeof v === 'number' ? '<c r="' + L(c) + l + '" s="1"><v>' + v + '</v></c>' : '<c r="' + L(c) + l + '" t="s"><v>' + idx(v) + '</v></c>').join('') + '</row>').join('');
  const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  return zip([
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'],
    ['xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8"?><workbook ' + NS + '><sheets><sheet name="Planilha1" sheetId="1"/></sheets></workbook>'],
    ['xl/worksheets/sheet1.xml', '<?xml version="1.0" encoding="UTF-8"?><worksheet ' + NS + '><sheetData>' + rows + '</sheetData></worksheet>'],
    ['xl/sharedStrings.xml', '<?xml version="1.0" encoding="UTF-8"?><sst ' + NS + '>' + ss.map(s => '<si><t>' + xmlEsc(s) + '</t></si>').join('') + '</sst>']
  ]);
}
const FICTICIA = [
  { col: 2, lin: 3, titulo: 'FIORINOS', itens: [['TESTE CARLOS PRIMEIRO DA SILVA', 'FGX-1A11', 1.37], ['TESTE CARLOS SEGUNDO', 'FGA-2B22', 1.37], ['TESTE SEM FAIXA', 'QQQ-3C33', '-'], ['TESTE <b>ANA</b> FICTICIA', 'ABC-4D44', 1.37]] },
  { col: 6, lin: 3, titulo: 'VANS', itens: [['TESTE VAN UM', 'VAN-5E55', 2.53]] },
  { col: 6, lin: 8, titulo: 'VANS BAUS', itens: [['TESTE BAU UM', 'BAU-6F66', 3.19]] },
  { col: 6, lin: 12, titulo: 'CAMINHÕES', itens: [['TESTE CAMINHAO UM', 'CAM-7G77', 4.83]] }
];
module.exports = { planilha, FICTICIA };
