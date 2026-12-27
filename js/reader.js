/* 한글 파일(.hwp / .hwpx)을 외부 라이브러리 없이 읽어 공통 구조로 바꾼다.
 * 결과: { blocks:[ {type:'p',text} | {type:'table',rows,cols,cells:[{row,col,rs,cs,blocks}]} ] }  */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HwpReader = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  class ReadError extends Error {}

  async function inflateRaw(bytes, limit = 64 * 1024 * 1024) {
    let size = 0;
    const ds = new DecompressionStream('deflate-raw');
    const out = [];
    const reader = ds.readable.getReader();
    const w = ds.writable.getWriter();
    // 한글 파일은 압축 끝에 여분 바이트가 붙는 일이 있어, 이미 푼 내용은 살린다.
    w.write(bytes).catch(() => {});
    w.close().catch(() => {});
    try {
      for (;;) { const { done, value } = await reader.read(); if (done) break;
        size += value.length;
        if (size > limit) { await reader.cancel(); throw new ReadError('압축을 푼 파일이 너무 큽니다.'); }
        out.push(value); }
    } catch (e) { if (e instanceof ReadError) throw e; if (!out.length) throw new ReadError('압축을 풀지 못했습니다. 파일이 손상되었을 수 있습니다.'); }
    return concat(out);
  }
  function concat(list) {
    const r = new Uint8Array(list.reduce((n, a) => n + a.length, 0));
    let o = 0; for (const a of list) { r.set(a, o); o += a.length; }
    return r;
  }
  const view = (u8) => new DataView(u8.buffer, u8.byteOffset, u8.byteLength);

  /* ---------- .hwp (OLE 복합 문서) ---------- */
  function openCfb(b) {
    const v = view(b), END = 0xfffffffa;
    const ss = 1 << v.getUint16(30, true), ms = 1 << v.getUint16(32, true);
    const cutoff = v.getUint32(56, true), limit = Math.ceil(b.length / ss) + 1;
    const sec = (i) => b.subarray((i + 1) * ss, (i + 2) * ss);
    const difat = [];
    for (let i = 0; i < 109; i++) difat.push(v.getUint32(76 + 4 * i, true));
    for (let d = v.getUint32(68, true), n = 0; d < END && n++ < limit;) {
      const s = view(sec(d));
      for (let i = 0; i < ss / 4 - 1; i++) difat.push(s.getUint32(4 * i, true));
      d = s.getUint32(ss - 4, true);
    }
    const fat = [];
    for (const f of difat) if (f < END) {
      const s = view(sec(f));
      for (let i = 0; i < s.byteLength / 4; i++) fat.push(s.getUint32(4 * i, true));
    }
    const chain = (i) => {
      const o = []; let n = 0;
      while (i < END) { if (n++ > limit) throw new ReadError('파일 구조가 손상되었습니다.'); o.push(sec(i)); i = fat[i]; }
      return concat(o);
    };
    const dir = chain(v.getUint32(48, true)), dv = view(dir), dec = new TextDecoder('utf-16le');
    const entries = [];
    for (let o = 0; o + 128 <= dir.length; o += 128) {
      const n = dv.getUint16(o + 64, true);
      entries.push({ name: n > 2 ? dec.decode(dir.subarray(o, o + n - 2)) : '', start: dv.getUint32(o + 116, true), size: dv.getUint32(o + 120, true) });
    }
    const mini = chain(entries[0].start);
    const mfStart = v.getUint32(60, true), mfat = mfStart < END ? view(chain(mfStart)) : null;
    return (name) => {
      const e = entries.find((x) => x.name === name);
      if (!e) return null;
      if (e.size >= cutoff) return chain(e.start).subarray(0, e.size);
      const o = []; let i = e.start, n = 0;
      while (i < END && mfat && n++ < 1e5) { o.push(mini.subarray(i * ms, (i + 1) * ms)); i = mfat.getUint32(4 * i, true); }
      return concat(o).subarray(0, e.size);
    };
  }

  // 1글자짜리 제어문자가 아닌 것은 8글자(16바이트)를 차지한다.
  const WIDE = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23]);
  function paraText(r) {
    const v = view(r); let s = '';
    for (let i = 0; i + 1 < r.length;) {
      const c = v.getUint16(i, true);
      if (WIDE.has(c)) { if (c === 9) s += ' '; i += 16; continue; }
      if (c >= 32) s += String.fromCharCode(c);
      else if (c === 10) s += '\n';
      else if (c === 24) s += '-';
      else if (c === 30 || c === 31) s += ' ';
      i += 2;
    }
    return s;
  }

  function parseSection(b, rootBlocks) {
    const v = view(b);
    let stack = [{ lv: -1, blocks: rootBlocks }];
    const top = () => stack[stack.length - 1];
    const ctrlAt = {}, tableAt = {};
    let para = null;
    for (let o = 0; o + 4 <= b.length;) {
      const w = v.getUint32(o, true); o += 4;
      const tag = w & 1023, lv = (w >>> 10) & 1023; let size = w >>> 20;
      if (size === 4095) { size = v.getUint32(o, true); o += 4; }
      const r = b.subarray(o, o + size); o += size;
      if (tag === 66) {                       // 문단 시작
        while (stack.length > 1 && top().lv > lv) stack.pop();
        para = { type: 'p', text: '' }; top().blocks.push(para);
      } else if (tag === 67) {                // 문단 글자
        if (para) para.text = paraText(r);
      } else if (tag === 71) {                // 개체(표, 그림, 머리말 …)
        while (stack.length > 1 && top().lv > lv) stack.pop();
        ctrlAt[lv] = r.length >= 4 ? String.fromCharCode(r[3], r[2], r[1], r[0]) : '';
        tableAt[lv + 1] = null;
      } else if (tag === 77) {                // 표
        const rv = view(r);
        const t = { type: 'table', rows: rv.getUint16(4, true), cols: rv.getUint16(6, true), cells: [] };
        while (stack.length > 1 && top().lv >= lv) stack.pop();
        tableAt[lv] = t; top().blocks.push(t);
      } else if (tag === 72) {                // 칸 또는 글상자
        while (stack.length > 1 && top().lv >= lv) stack.pop();
        const id = ctrlAt[lv - 1], t = tableAt[lv];
        if (id === 'tbl ' && t && r.length >= 16) {
          const rv = view(r);
          const c = { col: rv.getUint16(8, true), row: rv.getUint16(10, true), cs: rv.getUint16(12, true) || 1, rs: rv.getUint16(14, true) || 1, blocks: [] };
          t.cells.push(c); stack.push({ lv, blocks: c.blocks });
        } else {
          const skip = ['head', 'foot', 'fn  ', 'en  '].includes(id);
          stack.push({ lv, blocks: skip ? [] : top().blocks });
        }
      }
    }
  }

  async function readHwp(b) {
    const get = openCfb(b), h = get('FileHeader');
    if (!h) throw new ReadError('한글 문서가 아닙니다.');
    const flags = view(h).getUint32(36, true);
    if (flags & 2) throw new ReadError('암호가 걸린 문서입니다. 암호를 풀어 다시 저장한 뒤 넣어 주세요.');
    if (flags & 4) throw new ReadError('배포용 문서입니다. 일반 문서로 저장한 파일을 받아 주세요.');
    const blocks = [];
    for (let k = 0; ; k++) {
      let s = get('Section' + k);
      if (!s) { if (!k) throw new ReadError('본문을 찾지 못했습니다.'); break; }
      if (flags & 1) s = await inflateRaw(s);
      parseSection(s, blocks);
    }
    return { format: 'hwp', blocks };
  }

  /* ---------- .hwpx (zip + xml) ---------- */
  async function openZip(b) {
    const v = view(b); let e = b.length - 22;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new ReadError('압축 문서를 열지 못했습니다. 원본을 확인하세요.');
    const files = Object.create(null); let o = v.getUint32(e + 16, true);
    for (let i = v.getUint16(e + 10, true); i > 0; i--) {
      const nl = v.getUint16(o + 28, true), xl = v.getUint16(o + 30, true), cl = v.getUint16(o + 32, true);
      const name = new TextDecoder().decode(b.subarray(o + 46, o + 46 + nl));
      files[name] = { length: v.getUint32(o + 24, true), method: v.getUint16(o + 10, true), size: v.getUint32(o + 20, true), at: v.getUint32(o + 42, true) };
      o += 46 + nl + xl + cl;
    }
    return {
      names: Object.keys(files),
      async text(name, limit) { return new TextDecoder().decode(await this.bytes(name, limit)); },
      async bytes(name, limit) {
        const f = files[name], s = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true);
        if (limit && f.length > limit) throw new ReadError('문서의 크기가 너무 큽니다.');
        const raw = b.subarray(s, s + f.size);
        const data = f.method === 8 ? await inflateRaw(raw, limit) : raw;
        if (limit && (data.length !== f.length || ![0, 8].includes(f.method))) throw new ReadError('압축 문서가 손상되었습니다.');
        return data;
      },
    };
  }
  const ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
  const unesc = (s) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, k) =>
    k[0] === '#' ? String.fromCodePoint(k[1] === 'x' || k[1] === 'X' ? parseInt(k.slice(2), 16) : +k.slice(1)) : (ENT[k] ?? m));
  const attr = (s, k) => { const m = new RegExp('\\b' + k + '="([^"]*)"').exec(s); return m ? m[1] : null; };

  function parseHwpxSection(xml, rootBlocks) {
    const re = /<(\/?)(?:\w+:)?(\w+)([^>]*?)(\/?)>|([^<]+)/g;
    const cont = [{ blocks: rootBlocks }], paras = [], tables = [], cells = [];
    let inT = 0, skip = 0, m;
    while ((m = re.exec(xml))) {
      if (m[5] !== undefined) { if (inT && !skip && paras.length) paras[paras.length - 1].text += unesc(m[5]); continue; }
      const close = m[1] === '/', name = m[2], a = m[3], self = m[4] === '/';
      const cur = paras[paras.length - 1];
      switch (name) {
        case 'header': case 'footer': case 'footNote': case 'endNote': if (!self) skip += close ? -1 : 1; break;
        case 'p':
          if (skip) break;
          if (close) paras.pop();
          else { const p = { type: 'p', text: '' }; cont[cont.length - 1].blocks.push(p); if (!self) paras.push(p); }
          break;
        case 't': if (!self) inT += close ? -1 : 1; break;
        case 'tab': case 'nbSpace': case 'fwSpace': if (inT && cur && !close) cur.text += ' '; break;
        case 'lineBreak': if (inT && cur && !close) cur.text += '\n'; break;
        case 'hyphen': if (inT && cur && !close) cur.text += '-'; break;
        case 'tbl':
          if (skip) break;
          if (close) tables.pop();
          else { const t = { type: 'table', rows: +attr(a, 'rowCnt'), cols: +attr(a, 'colCnt'), cells: [] }; cont[cont.length - 1].blocks.push(t); tables.push(t); }
          break;
        case 'tc':
          if (skip) break;
          if (close) { cells.pop(); cont.pop(); }
          else { const c = { row: 0, col: 0, rs: 1, cs: 1, blocks: [] }; tables[tables.length - 1].cells.push(c); cells.push(c); cont.push(c); }
          break;
        case 'cellAddr': if (cells.length && !close) { const c = cells[cells.length - 1]; c.col = +attr(a, 'colAddr'); c.row = +attr(a, 'rowAddr'); } break;
        case 'cellSpan': if (cells.length && !close) { const c = cells[cells.length - 1]; c.cs = +attr(a, 'colSpan') || 1; c.rs = +attr(a, 'rowSpan') || 1; } break;
      }
    }
  }
  async function readHwpx(b) {
    const z = await openZip(b), blocks = [];
    const secs = z.names.filter((n) => /section\d+\.xml$/i.test(n)).sort((x, y) => parseInt(x.match(/(\d+)\.xml/)[1]) - parseInt(y.match(/(\d+)\.xml/)[1]));
    if (!secs.length) throw new ReadError('hwpx 본문을 찾지 못했습니다. 암호가 걸려 있거나 다른 형식일 수 있습니다.');
    for (const n of secs) parseHwpxSection(await z.text(n), blocks);
    if (!blocks.length) throw new ReadError('hwpx 본문을 읽지 못했습니다. 암호가 걸려 있을 수 있습니다.');
    return { format: 'hwpx', blocks };
  }

  async function read(buffer) {
    const b = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    if (b.length > 8 && b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) return readHwp(b);
    if (b.length > 4 && b[0] === 0x50 && b[1] === 0x4b) return readHwpx(b);
    if (new TextDecoder('latin1').decode(b.subarray(0, 17)) === 'HWP Document File') throw new ReadError('아주 오래된 한글 형식(3.0)입니다. 새 형식으로 저장한 뒤 넣어 주세요.');
    throw new ReadError('한글 파일(.hwp, .hwpx)이 아닙니다.');
  }
  return { read, ReadError, openZip };
});
