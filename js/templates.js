'use strict';
// 양식 자체는 배포하지 않는다. 사용자가 고른 두 최종본에서만 입력 영역을 교체한다.
const Templates = (() => {
  const hashes = {
    activity: 'f00c059f67e39924a5abd99bc943c3b3f94bae119119b010a02b880259bd455d',
    course: '116face6d6865191c5cdb8338edb912ba1d149fdc5edbc7f6ec04292db72cc32'
  };
  const tags = (node, name) => [...node.getElementsByTagNameNS('*',name)];
  const xml = bytes => new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'application/xml');
  const serialize = node => new XMLSerializer().serializeToString(node);
  function fill(bytes, rows, office, course, active) {
    const doc = xml(bytes), ns = doc.documentElement.namespaceURI;
    const element = (name, value) => {
      const node = doc.createElementNS(ns, name);
      if (value != null) node.textContent = String(value);
      return node;
    };
    const special = office && !course, start = special ? 7 : 4;
    const view = tags(doc,'sheetView')[0];
    view.setAttribute('tabSelected',active ? '1' : '0');
    function set(cell, val, formula) {
      cell.removeAttribute('t');
      cell.replaceChildren();
      if (formula) cell.append(element('f',formula));
      if (val == null || val === '') return;
      if (typeof val === 'number') cell.append(element('v',val));
      else if (formula) {
        cell.setAttribute('t','str');
        cell.append(element('v',val));
      } else {
        cell.setAttribute('t','inlineStr');
        const inline = element('is');
        inline.append(element('t',String(val).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'')));
        cell.append(inline);
      }
    }
    for (const row of tags(doc,'row')) {
      const n = Number(row.getAttribute('r'));
      const cells = new Map(tags(row,'c').map(c=>[c.getAttribute('r').replace(/\d+$/,''),c]));
      if (n < start) {
        if (special && n === 1) set(cells.get('A'), null); // A4의 2027학년도 공식 표제는 유지
        const count = special && n === 5 ? cells.get('D') : !office && !course && n === 2 ? cells.get('E') : null;
        if (count) set(count,rows.length,tags(count,'f')[0].textContent);
        continue;
      }
      const values = rows[n-start] || [];
      for (let i=29; i>0; i--) {
        const col = Xlsx.col(i);
        let cell = cells.get(col);
        if (!cell) {
          cell = element('c');
          cell.setAttribute('r',col+n);
          row.insertBefore(cell,cells.get(Xlsx.col(i+1)) || cells.get('AD') || null);
          cells.set(col,cell);
        }
        if (col === 'A') set(cell,values[0],`IF($B${n}="","",COUNTA(B$${start}:$B${n}))`);
        else if (col === 'AA') {
          // 붙임4 교육지원청용의 개별 행 점검식을 유지하고 빈 행에는 경고를 표시하지 않는다.
          const sum = 'SUM(' + Array.from({length:10},(_,j)=>Xlsx.col(8+2*j)+n).join(',') + ')';
          const formula = special ? `IF(B${n}="","",IF(${sum}>=29,${sum},"점검필요"))` : `IF(${sum}=0,"",${sum})`;
          set(cell,special && values[26] < 29 ? '점검필요' : values[26],formula);
        } else set(cell,values[i-1]);
      }
      // 중복 확인용 배열 수식은 보존하고 예시의 계산 결과는 비운다.
      for (const col of ['AD','AE','AF']) if (cells.has(col)) {
        const cell = cells.get(col);
        cell.removeAttribute('t');
        for (const item of tags(cell,'v')) item.remove();
      }
    }
    return serialize(doc);
  }
  function groups(docs,office) {
    const by = new Map();
    for (const d of docs) {
      const x=d.res.info, k=office ? x.district : Flow.key(d);
      if (!by.has(k)) by.set(k,[]);
      by.get(k).push(d);
    }
    return [...by.values()];
  }
  async function generate(file, docs, course, onProgress = () => true, draft = false) {
    if (!docs.length || !docs.every(d => (draft ? Sheets.readiness(d).ready : Sheets.readiness(d).submit) && (d.res.info.kind !== 'activity') === course))
      throw Error(draft ? '취합 가능한 신청서를 선택하세요.' : '제출 준비가 끝난 신청서만 선택하세요.');
    if (!file || file.size > 5000000) throw Error('교육청에서 배부한 최종 양식 원본을 선택하세요.');
    const buffer = await file.arrayBuffer();
    if (await Records.fingerprint(buffer) !== hashes[course ? 'course' : 'activity'])
      throw Error((course ? '붙임3' : '붙임4') + ' 최종 원본과 일치하지 않습니다. 수정하거나 다시 저장하지 않은 2027학년도 배부 파일을 선택하세요.');
    const zip = await HwpReader.openZip(new Uint8Array(buffer)), base = {}, result = {};
    for (const name of zip.names) base[name] = await zip.bytes(name, 8388608);
    const name = course ? '붙임3' : '붙임4';
    let serial = 0, size = 0;
    for (const office of [false,true]) {
      const cap = office ? (course ? 48 : 132) : 8;
      const wb = xml(base['xl/workbook.xml']);
      tags(wb,'workbookView')[0].setAttribute('activeTab',office ? '1' : '0');
      tags(wb,'calcPr')[0]?.setAttribute('fullCalcOnLoad','1');
      const files = {...base,'xl/workbook.xml':serialize(wb)};
      const render = (secondary, rows) => {
        const path = 'xl/worksheets/sheet' + (secondary ? 2 : 1) + '.xml';
        files[path] = fill(base[path],rows,secondary,course,secondary===office);
      };
      render(!office,[]);
      for (const group of groups(docs,office)) {
        const x = group[0].res.info;
        const label = (office ? x.district : x.district+'_'+x.school).replace(/[^\p{L}\p{N}_-]/gu,'_').slice(0,70);
        const folder = office ? '교육지원청용' : '학교용';
        for (let i=0; i<group.length; i+=cap) {
          if (!onProgress(++serial)) return null;
          const rows = Sheets.report(group.slice(i,i+cap),course).sheets[0].rows.slice(3);
          render(office,rows);
          const data = await Xlsx.archive(files).arrayBuffer();
          size += data.byteLength;
          if (size > 128*1024*1024) throw Error('파일이 너무 큽니다. 관할이나 학교를 나누어 선택하세요.');
          result[`${folder}/${draft ? '검토초안_' : ''}${serial}_${label}_${name}.xlsx`] = new Uint8Array(data);
          if (serial%4===0) await new Promise(r=>setTimeout(r,0));
        }
      }
    }
    return Xlsx.archive(result,'application/zip');
  }
  return { generate };
})();
