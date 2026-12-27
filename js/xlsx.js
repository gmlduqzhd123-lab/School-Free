// XLSX에서 필요한 셀만 읽는다. 매크로, 외부 연결과 수식은 실행하지 않는다.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./reader.js'));
  else root.Xlsx = factory(root.HwpReader);
})(globalThis, function (reader) {
  'use strict';
  const tags = (n, tag) => [...n.getElementsByTagNameNS('*', tag)];
  const content = (n) => tags(n, 't').map((t) => t.textContent).join('');
  function col(i) {
    let label = '';
    for (; i; i = Math.floor((i - 1) / 26)) label = String.fromCharCode(65 + (i - 1) % 26) + label;
    return label;
  }
  async function read(buffer) {
    const zip = await reader.openZip(new Uint8Array(buffer));
    let remaining = 32 * 1024 * 1024;
    async function xml(path) {
      if (!zip.names.includes(path)) throw new reader.ReadError('엑셀 문서 구조가 다릅니다. XLSX로 다시 저장하세요.');
      const text = await zip.text(path, remaining);
      remaining -= new TextEncoder().encode(text).length;
      if (remaining < 0 || /<!DOCTYPE/i.test(text)) throw new reader.ReadError('읽을 수 없는 형식이거나 너무 큰 엑셀 문서입니다.');
      const doc = new DOMParser().parseFromString(text, 'application/xml');
      if (doc.querySelector('parsererror')) throw new reader.ReadError('엑셀 문서의 내용을 읽을 수 없습니다.');
      return doc;
    }
    const shared = zip.names.includes('xl/sharedStrings.xml') ? tags(await xml('xl/sharedStrings.xml'), 'si').map(content) : [];
    const rel = new Map(tags(await xml('xl/_rels/workbook.xml.rels'), 'Relationship')
      .filter((r) => r.getAttribute('Type')?.endsWith('/worksheet') && !r.hasAttribute('TargetMode'))
      .map((r) => [r.getAttribute('Id'), r.getAttribute('Target')]));
    const sheets = [];
    for (const sheet of tags(await xml('xl/workbook.xml'), 'sheet')) {
      if (/hidden/i.test(sheet.getAttribute('state'))) continue;
      const target = rel.get(sheet.getAttribute('r:id'));
      if (!target) continue;
      const data = await xml(target.startsWith('/') ? target.slice(1) : 'xl/' + target);
      const values = new Map(), formulas = new Set();
      let last = 0;
      for (const cell of tags(data, 'c')) {
        const addr = cell.getAttribute('r'), type = cell.getAttribute('t');
        if (!/^[A-Z]{1,3}\d+$/.test(addr)) continue;
        const raw = tags(cell, 'v')[0]?.textContent;
        if (tags(cell, 'f').length) formulas.add(addr);
        const value = type === 'inlineStr' ? content(cell) : type === 's' ? shared[+raw] : raw;
        if (value != null && value !== '' || formulas.has(addr)) {
          last = Math.max(last, Number(addr.match(/\d+/)[0]));
          values.set(addr, String(value ?? '').trim());
        }
      }
      if (last > 20000) throw new reader.ReadError('엑셀에 값이 있는 행이 너무 많습니다. 필요한 행만 남겨 주세요.');
      sheets.push({ name: sheet.getAttribute('name'), values, formulas, last });
    }
    return sheets;
  }

  // 압축하지 않은 ZIP. 내보내는 문자열은 항상 inlineStr로 기록해 수식으로 해석되지 않게 한다.
  const enc = new TextEncoder();
  function crc32(bytes) {
    let c = -1;
    for (const b of bytes) {
      c ^= b;
      for (let i = 0; i < 8; i++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    }
    return (c ^ -1) >>> 0;
  }
  function archive(files, type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') {
    const contents = [], directory = [];
    let offset = 0, length = 0;
    for (const [name, text] of Object.entries(files)) {
      const bytes = typeof text === 'string' ? enc.encode(text) : text, path = enc.encode(name);
      const hdr = new DataView(new ArrayBuffer(30));
      hdr.setUint32(0, 0x04034b50, true);
      hdr.setUint16(4, 20, true);
      hdr.setUint16(6, 0x0800, true); // UTF-8 한글 파일명
      hdr.setUint16(12, 33, true);
      hdr.setUint32(14, crc32(bytes), true);
      hdr.setUint32(18, bytes.length, true);
      hdr.setUint32(22, bytes.length, true);
      hdr.setUint16(26, path.length, true);
      const dir = new DataView(new ArrayBuffer(46));
      dir.setUint32(0, 0x02014b50, true);
      dir.setUint16(4, 20, true);
      new Uint8Array(dir.buffer).set(new Uint8Array(hdr.buffer, 4), 6);
      dir.setUint32(42, offset, true);
      contents.push(hdr, path, bytes);
      directory.push(dir, path);
      offset += 30 + path.length + bytes.length;
      length += 46 + path.length;
    }
    const tail = new DataView(new ArrayBuffer(22));
    tail.setUint32(0, 0x06054b50, true);
    tail.setUint16(8, directory.length / 2, true);
    tail.setUint16(10, directory.length / 2, true);
    tail.setUint32(12, length, true);
    tail.setUint32(16, offset, true);
    return new Blob([...contents, ...directory, tail], { type });
  }
  const esc = (v) => String(v).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  function write(sheets) {
    const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const pkg = 'http://schemas.openxmlformats.org/package/2006/relationships';
    const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
    const files = {}, join = (fn) => sheets.map((s, n) => fn(s, n + 1)).join('');
    files['[Content_Types].xml'] = `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${mime}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${mime}styles+xml"/>${join((_, i) => `<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="${mime}worksheet+xml"/>`)}</Types>`;
    files['_rels/.rels'] = `<Relationships xmlns="${pkg}"><Relationship Id="rId1" Type="${office}/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
    files['xl/workbook.xml'] = `<workbook xmlns="${main}" xmlns:r="${office}"><sheets>${join((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i}" r:id="rId${i}"/>`)}</sheets></workbook>`;
    files['xl/_rels/workbook.xml.rels'] = `<Relationships xmlns="${pkg}"><Relationship Id="styles" Type="${office}/styles" Target="styles.xml"/>${join((_, i) => `<Relationship Id="rId${i}" Type="${office}/worksheet" Target="worksheets/sheet${i}.xml"/>`)}</Relationships>`;
    files['xl/styles.xml'] = `<styleSheet xmlns="${main}"><fonts count="2"><font><sz val="11"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F4F8F"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
    sheets.forEach(({ rows, widths, header }, n) => {
      const cols = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
      const body = rows.map((row, r) => {
        const cells = row.map((v, k) => {
          if (v == null || v === '') return '';
          const attr = `r="${col(k + 1)}${r + 1}" s="${r + 1 === header ? 1 : 0}"`;
          return typeof v === 'number' ? `<c ${attr}><v>${v}</v></c>` : `<c ${attr} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
        });
        return `<row r="${r + 1}">${cells.join('')}</row>`;
      }).join('');
      files[`xl/worksheets/sheet${n + 1}.xml`] = `<worksheet xmlns="${main}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="${header}" topLeftCell="A${header + 1}" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${body}</sheetData><autoFilter ref="A${header}:${col(widths.length)}${rows.length}"/></worksheet>`;
    });
    return archive(files);
  }
  return { read, write, col, archive };
});
