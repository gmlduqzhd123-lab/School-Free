/* 읽은 문서에서 신청서 항목을 이름으로 찾아 뽑는다. 칸 위치가 달라도 되도록 항목 이름을 기준으로 삼는다. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Extract = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SUBJECTS = ['국어', '사회', '도덕', '수학', '과학', '실과', '체육', '음악', '미술', '영어'];
  const ON = '■☑▣☒✔✓√●◉⊙▪◼🗹', OFF = '□☐○◯◻▢';
  const nos = (s) => (s || '').replace(/[\s\u00a0\u3000]+/g, '');
  const dots = (s) => nos(s).replace(/[ㆍ‧․･・•∙⋅]/g, '·');
  const flat = (s) => (s || '').replace(/[\s\u00a0\u3000]+/g, ' ').trim();
  const num = (s) => { const m = /^[^\d+\-−△▲]*([+\-−△▲]?)\s*([\d,]+)/.exec(nos(s)); return m ? (/[-−△▲]/.test(m[1]) ? -1 : 1) * +m[2].replace(/,/g, '') : null; };

  function cellText(c, deep) {
    const out = [];
    (function go(bs) { for (const b of bs) { if (b.type === 'p') out.push(b.text); else if (deep) for (const x of b.cells) go(x.blocks); } })(c.blocks);
    return out.join('\n');
  }
  function grid(t) {
    const g = Array.from({ length: t.rows }, () => new Array(t.cols).fill(null));
    for (const c of t.cells) for (let r = c.row; r < Math.min(t.rows, c.row + c.rs); r++) for (let k = c.col; k < Math.min(t.cols, c.col + c.cs); k++) g[r][k] = c;
    return g;
  }

  /* 문서를 순서대로 훑어 표와 문단을 한 줄로 편다 */
  function linearize(doc, excluded) {
    const tables = [], paras = [];
    let order = 0;
    (function go(bs, table) {
      for (const b of bs) {
        if (excluded?.has(b.cells)) continue;
        order++;
        if (b.type === 'p') { if (b.text.trim()) paras.push({ text: b.text, order, table }); }
        else {
          const t = Object.assign({}, b, { order, parent: table });
          for (const c of t.cells) { c.text = cellText(c, false); c.location = '표 '+(tables.length+1)+' · '+(c.row+1)+'행 '+(c.col+1)+'열'; c.key = dots(c.text); }
          t.g = grid(t); t.key = t.cells.map((c) => c.key).join('|');
          tables.push(t);
          for (const c of t.cells) go(c.blocks, t);
        }
      }
    })(doc.blocks, null);
    return { tables, paras, text: paras.map((p) => p.text).join('\n') };
  }

  /* 이름표 칸의 오른쪽 칸들 */
  function rightOf(t, label, isLabel) {
    const c = t.cells.find((x) => (typeof label === 'function' ? label(x.key) : x.key === label));
    if (!c) return null;
    const out = [], seen = new Set([c]);
    for (let r = c.row; r < Math.min(t.rows, c.row + c.rs); r++) for (let k = c.col + c.cs; k < t.cols; k++) {
      const x = t.g[r][k];
      if (!x || seen.has(x)) continue;
      if (isLabel && isLabel(x.key)) break;
      seen.add(x); out.push(x);
    }
    return out;
  }
  const joined = (cells) => (cells ? cells.map((c) => c.text).join('\n').trim() : null);

  function boxes(text) {
    const out = [], re = new RegExp('([' + ON + OFF + '])\\s*([^' + ON + OFF + '\\n]+)', 'gu');
    let m; while ((m = re.exec(text))) out.push({ on: ON.includes(m[1]), name: nos(m[2]) });
    return out;
  }

  /* ---------- 서식1 ---------- */
  const LABELS = [/^과목명$/, /^학교명(\(기관명\))?$/, /^설립구분$/, /^활동명$/, /^편성교과(\(군\))?$/, /^지도대상(\/학기)?$/, /^운영시수$/, /^활동$/, /^(개설)?필요성$/, /^목표$/, /^내용$/, /^교재활용계획$/, /^구분$/, /^교재\/?자료명$/, /^관련교육과정$/, /^적용기간$/, /^지도교사확보방안$/, /^기타특이사항$/];
  const isLabel = (k) => LABELS.some((r) => r.test(k));
  const checklistTable = x => /평가지표/.test(x.key) && /검토결과/.test(x.key);
  // 검토위원이 채우는 결과표를 학교 제출용 서식3·6·7이나 지도계획으로 연결하지 않는다.
  const officeTable = t => t.cols===4 && /^구분\|영역\|평가지표\|검토결과\|/.test(t.key) &&
    t.key.includes('학년별학교자율시간활동명') && t.key.includes('성취기준의코드및진술내용일치');
  const officeHeading = t => t.cols===2 && t.key.includes('학교자율시간활동개설점검표');
  const formTable = x => !checklistTable(x) && x.cells.some(c => /^(활동|과목)명$/.test(c.key)) &&
    x.cells.some(c => /^운영시수$/.test(c.key));
  function form1(L) {
    const t = L.tables.find(formTable);
    if (!t) return null;
    const get = (re) => joined(rightOf(t, (k) => re.test(k), isLabel));
    const f = { table: t };
    const title = get(/^과목명$/);
    f.kind = title === null ? 'activity' : /과목신설승인/.test(nos(L.text)) ? 'new' : 'existing';
    f.name = title === null ? get(/^활동명$/) : flat(title.split(/영\s*문\s*명/)[0].replace(/한\s*글\s*명\s*[:：]?/, ''));
    if (title !== null) {
      f.english = flat(title.split(/영\s*문\s*명\s*[:：]?/)[1] || '');
      f.establishment = boxes(get(/^설립구분$/) || '').find((b) => b.on)?.name.match(/국립|공립|사립|기관/)?.[0];
    }
    f.schoolText = get(/^학교명/);
    const subj = get(/^편성교과/);
    if (subj !== null) {
      const b = boxes(subj);
      f.subjectBoxes = b.length;
      f.subjects = b.length ? b.filter((x) => x.on).map((x) => SUBJECTS.find((s) => x.name.startsWith(s)) || x.name)
        : SUBJECTS.filter((s) => nos(subj).includes(s));
    }
    const tgt = nos(get(/^지도대상/) || '');
    f.target = tgt;
    const grades = new Set();
    for (const m of dots(tgt).matchAll(/([3-6](?:(?:[~∼～\-,·/&]|및|와|과)?[3-6])*)\)?학년(?!도)/g)) {
      const values = m[1].match(/[3-6]/g).map(Number);
      for (const n of values) grades.add(n);
      if (/[~∼～\-]/.test(m[1]) && values.length === 2) {
        for (let n = values[0] + 1; n < values[1]; n++) grades.add(n);
      }
    }
    const short = /^\(?([3-6])\)?\//.exec(tgt);
    if (!grades.size && short) grades.add(+short[1]);
    f.grades = [...grades].sort();
    f.semesters = [...new Set((tgt.match(/[12](?=[^\d학년]*학기)/g) || []).map(Number))];
    if (/[12]\)?(?:학기)?(?:[,·~∼～\-–/&]|및|와|과|부터)\(?[12]\)?학기|연중|1년|전학기|두학기/.test(dots(tgt))) f.semesters = [1, 2];
    const hr = get(/^운영시수$/); f.hoursText = hr;
    const hours = nos(hr).replace(/^총/, '').replace(/^\((.+)\)$/, '$1').replace(/(?:시간|차시)$/, '').replace(/^\((\d+)\)$/, '$1');
    f.hours = /^\d{1,4}$/.test(hours) ? +hours : null;
    f.need = get(/^(개설)?필요성$/); f.goal = get(/^목표$/); f.content = get(/^내용$/);
    const mt = joined(rightOf(t, (k) => /^구분$/.test(k), (k) => /^교재\/?자료명$/.test(k)));
    f.materialBoxes = mt === null ? null : boxes(mt);
    f.year = Number(/(20\d{2})학년도/.exec(nos(get(/^적용기간$/)))?.[1]) || null;
    f.material = get(/^교재\/?자료명$/);
    f.curriculum = get(/^관련교육과정$/); f.period = get(/^적용기간$/); f.teacher = get(/^지도교사/); f.etc = get(/^기타/);
    return f;
  }

  /* ---------- 성취기준 코드 ---------- */
  const CODE = /\[?\s*(\d)\s*([가-힣](?:\s*[가-힣]){0,5})\s*(\d{1,2})\s*[-‐‑–—−]\s*(\d{1,2})\s*\]?/g;
  function codes(text) {
    const out = []; let m; CODE.lastIndex = 0;
    while ((m = CODE.exec(text))) {
      m[2]=nos(m[2]).normalize('NFC');
      if (/^(학년|월|차시|시간|단원|학기|명|개)/.test(m[2])) continue;
      out.push({ raw: m[0].trim(), code: `[${m[1]}${m[2]}${m[3].padStart(2, '0')}-${m[4].padStart(2, '0')}]`, grade: +m[1], letters: m[2], area: +m[3], no: +m[4],
        at: m.index, end: m.index + m[0].length, bracket: /^\[.*\]$/.test(m[0].trim()), tidy: /^\[\d[가-힣]+\d\d-\d\d\]$/.test(m[0].trim()) });
    }
    return out;
  }
  const statement = (s) => flat(s.replace(/\(\s*\d+\s*(?:[~\-,]\s*\d+\s*)?차시\s*\)/g, ' ')).replace(/^[:：.\s]+/, '');

  /* ---------- 지도계획·평가계획 ---------- */
  const isUnitHead = (k) => /^(차시|시수|차시\/시수|시간)$/.test(k);
  function colsOf(t, r) {
    const o = {};
    t.g[r].forEach((c, i) => {
      if (!c || c.row !== r && c.row + c.rs - 1 !== r) return;
      const k = c.key;
      if (/^(단원|단원명|영역|주제)$/.test(k)) o.unit ??= i;
      else if (/^(관련)?성취기준$/.test(k)) o.std ??= i;
      else if (isUnitHead(k)) o.lesson ??= i;
      else if (/^(학습|활동)?주제(명)?$|^제재$/.test(k)) o.topic ??= i;
      else if (/^(주요)?(학습|활동|교육)?(내용|활동)(및활동)?$|학습내용/.test(k)) o.content ??= i;
      else if (/^비고$|^자료/.test(k)) o.note ??= i;
      else if (/^(평가과제|과제명|평가내용|평가요소)$/.test(k)) o.task ??= i;
      else if (/^(지도|수업|운영|평가)?시기$/.test(k)) o.when ??= i;
      else if (/수업·?평가방법|수업방법|주안점/.test(k)) o.how ??= i;
      else if (/^(성취수준|평가기준|수준)$/.test(k)) { o.level ??= i; o.levelSpan ??= c.cs; }
      else if (/^(평가)?방법$/.test(k)) o.method ??= i;
    });
    return o;
  }
  function parseLesson(s) {
    const x = nos(s).replace(/차시|시간|\(|\)/g, '');
    const m=/^([\d~\-–∼～〜,·]+)(?:[\/／](\d+))?$/.exec(x);
    if (!m || x.length>2000) return null;
    const ranges=[];
    for (const part of m[1].split(/[,·]/)) {
      const pair=/^(\d+)(?:[~\-–∼～〜](\d+))?$/.exec(part);
      if (!pair) return null;
      ranges.push([+pair[1],+(pair[2]||pair[1])]);
    }
    const total=m[2]===undefined?null:+m[2];
    return {from:ranges[0][0],to:ranges.at(-1)[1],ranges,total};
  }
  function unitPlan(L) {
    const rows = []; let prev = null, found = false; const odd = [];
    for (const t of L.tables) {
      let hr = -1, cols = null;
      for (let r = 0; r < Math.min(3, t.rows); r++) { const c = colsOf(t, r); if (c.lesson !== undefined && (c.topic !== undefined || c.content !== undefined)) { hr = r; cols = c; break; } }
      if (!cols && prev && t.cols === prev.cols && t.g.some((r) => r[prev.map.lesson] && /\//.test(r[prev.map.lesson].key) && parseLesson(r[prev.map.lesson].text))) cols = prev.map;
      if (!cols) continue;
      found = true; prev = { cols: t.cols, map: cols };
      const seen = new Set();
      for (let r = hr + 1; r < t.rows; r++) {
        const lc = t.g[r][cols.lesson]; if (!lc || isUnitHead(lc.key) || seen.has(lc)) continue; seen.add(lc);
        const at = (k) => (cols[k] === undefined || !t.g[r][cols[k]] ? '' : t.g[r][cols[k]].text);
        const span = (k) => { if (cols[k] === undefined) return ''; const s = new Set(); for (let q = r; q < Math.min(t.rows, lc.row + lc.rs); q++) if (t.g[q][cols[k]]) s.add(t.g[q][cols[k]]); return [...s].map((c) => c.text).join('\n'); };
        const row = { location:lc.location, timing:at('when'), lesson: parseLesson(lc.text), lessonText: flat(lc.text), unit: flat(at('unit')), std: at('std'), stdCell: cols.std === undefined ? null : t.g[r][cols.std], topic: flat(at('topic')), content: span('content'), note: flat(span('note')) };
        if (!row.lesson && !row.lessonText && !row.topic && !row.content.trim()) continue;
        row.codes = codes(row.std).filter((c) => c.letters.length > 1);
        if (!row.lesson) odd.push(row);
        rows.push(row);
      }
    }
    if (!found) return null;
    // 차시 칸에 순번 대신 시수(2, 2, 3 …)를 적은 경우를 가린다
    const ok = rows.filter((r) => r.lesson);
    const single = ok.length > 2 && ok.every((r) => r.lesson.ranges.length===1 && r.lesson.from === r.lesson.to && r.lesson.total==null);
    const seq = ok.every((r, i) => !i || r.lesson.from === ok[i - 1].lesson.from + 1);
    let mode = 'order';
    if (single && !seq && ok.every(r=>r.lesson.from>0 && r.lesson.from<=10) && new Set(ok.map(r=>r.lesson.from)).size<=Math.ceil(ok.length/2) && ok.length>3) {
      mode = 'count'; let n = 0;
      for (const r of ok) { const k = r.lesson.from; r.lesson = { from: n + 1, to: n + k, ranges:[[n+1,n+k]], total: null }; n += k; }
    }
    return { rows, odd, mode };
  }

  const LV = /^(A|B|C|D|E|상|중|하|잘함|보통|노력요함|매우잘함|도달|부분도달|미도달)$/;
  function evalPlan(L) {
    const items = []; let prev = null, found = false;
    for (const t of L.tables) {
      let hr = -1, cols = null;
      for (let r = 0; r < Math.min(3, t.rows); r++) { const c = colsOf(t, r); if (c.level !== undefined && c.std !== undefined) { hr = r; cols = c; break; } }
      if (!cols && prev && t.cols === prev.cols && t.cells.some((c) => LV.test(c.key)) && t.cells.some((c) => c.col === prev.map.std && codes(c.text).length)) cols = prev.map;
      if (!cols) continue;
      found = true; prev = { cols: t.cols, map: cols };
      const seen = new Map();
      for (let r = hr + 1; r < t.rows; r++) {
        const sc = t.g[r][cols.std]; if (!sc || sc.key==='성취기준') continue;
        let it = seen.get(sc);
        const at = (k) => (cols[k] === undefined || !t.g[r][cols[k]] ? '' : t.g[r][cols[k]].text);
        if (!it) {
          if (!t.g[r].some((c) => c && c.key)) continue;
          const cs = codes(sc.text), lm = /(\d+)\s*(?:[~\-–∼～]\s*(\d+)\s*)?차시/.exec(sc.text);
          it = { task:flat(at('task')), rowCount:0, location:sc.location, codes: cs, std: sc.text, when: flat(at('when')), how: at('how'), method: flat(at('method')), levels: [], lesson: lm ? { from: +lm[1], to: +(lm[2] || lm[1]) } : null };
          it.statement = cs.length ? statement(sc.text.slice(cs[cs.length - 1].end)) : statement(sc.text);
          const w = nos(it.when), wm = /(\d{1,2})월(?:(\d)주)?/.exec(w); it.month = wm ? +wm[1] : null; it.week = wm && wm[2] ? +wm[2] : null;
          seen.set(sc, it); items.push(it);
        }
        it.rowCount++;
        const levelCell=t.g[r][cols.level];
        const ref=levelCell?.location;
        if (levelCell && levelCell.row!==r) continue;
        // 통합 과제의 수준 묶음은 코드가 실제로 적힌 경우에만 분리한다.
        const add=(lv,text,code,location=ref)=>it.levels.push({lv,text:flat(text),code,location});
        if (levelCell && LV.test(levelCell.key)) {
          const n=t.g[r][levelCell.col+levelCell.cs];
          const value=n && n.col!==cols.method ? n.text : '';
          const marked=codes(value);
          if (marked.length) marked.forEach((c,j)=>add(levelCell.key,value.slice(c.end,marked[j+1]?.at),c.code,n.location));
          else add(levelCell.key,value,undefined,n?.location);
        } else if (levelCell?.text) {
          const raw=levelCell.text;
          const inline=(s,code)=>{
            const labels=[...s.matchAll(/(?:^|[\n;\/|]|\s+(?=[ABC상중하][:：]))\s*[\[(]?(A|B|C|상|중|하)[\])]?(?:\s*[:：.)]|[ \t]+|(?=\n|$))/gm)];
            labels.forEach((m,j)=>add(m[1],s.slice(m.index+m[0].length,labels[j+1]?.index),code));
          };
          const parts=codes(raw);
          if (!parts.length) inline(raw);
          else parts.forEach((c,j)=>inline(raw.slice(c.end,parts[j+1]?.at),c.code));
        }
      }
    }
    return found ? items : null;
  }

  /* ---------- 서식2의 내용 체계와 성취기준 ---------- */
  function standards(L, skip) {
    const out = [];
    for (const t of L.tables) {
      if (skip.has(t)) continue;
      for (const c of t.cells) {
        if (/성취기준\(예\)|성취기준설계→/.test(c.key)) continue;
        const cs = codes(c.text); if (!cs.length) continue;
        cs.forEach((k, i) => {
          let s = statement(c.text.slice(k.end, i + 1 < cs.length ? cs[i + 1].at : undefined));
          if (s.length < 5) { const n = t.g[c.row][c.col + c.cs]; if (n) s = statement(n.text); }
          if (/다\.?$|다\.\s*\S{0,12}$/.test(s) && s.length > 8) out.push(Object.assign(k, { text: s, order: t.order, location:c.location }));
        });
      }
    }
    for (const p of L.paras) if (!p.table) {
      if (/성취기준\(예\)/.test(nos(p.text))) continue;
      const cs = codes(p.text); if (cs.length !== 1) continue;
      const s = statement(p.text.slice(cs[0].end)); if (/다\.?$/.test(s) && s.length > 8) out.push(Object.assign(cs[0], { text: s, order: p.order, location:'문단 '+(L.paras.indexOf(p)+1) }));
    }
    return out.sort((a, b) => a.order - b.order);
  }
  function system(L) {
    const categories=['지식·이해','과정·기능','가치·태도'];
    const category=c=>categories.find(k=>c?.key.replaceAll('·','').includes(k.replaceAll('·','')) && c.key.length<35);
    const isHeader=c=>/^(내용요소|범주|영역|내용영역|영역범주|범주영역|핵심아이디어)$/.test(c?.key);
    const start=L.tables.findIndex(t=>t.cells.some(c=>/^(핵심아이디어|내용요소|영역범주|범주영역)$/.test(c.key)) ||
      t.cells.some(c=>/^(내용)?영역$/.test(c.key)) && t.cells.some(category));
    if(start<0) return null;
    const o={ideas:[],cats:Object.fromEntries(categories.map(k=>[k,null])),domains:[],aliases:[],locations:{},domainState:'미표기'};
    const addDomain=c=>{
      if (!c || isHeader(c) || category(c)) return;
      const name=flat(c.text);
      if (!name || o.domains.some(v=>v.name===name)) return;
      const id=/^(?:제|\()?(\d{1,2})(?:[.영역)]|\s)/.exec(name);
      o.domains.push({name,no:id?+id[1]:o.domains.length+1,location:c.location});
    };
    for(let i=start;i<L.tables.length;i++){
      const t=L.tables[i], labels=t.cells.filter(category);
      if(i>start && (!labels.length && !t.cells.some(c=>c.key==='내용요소') ||
        t.cells.some(c=>/성취기준|시수|평가지표/.test(c.key)))) break;
      const cells=(row)=>[...new Set((t.g[row]||[]).filter(Boolean))];
      const idea=t.cells.find(c=>c.key==='핵심아이디어');
      if(idea){
        const right=cells(idea.row).filter(c=>c.col>=idea.col+idea.cs && !isHeader(c));
        const list=right.length?right:cells(idea.row+idea.rs).filter(c=>!isHeader(c));
        o.ideas.push(...list.flatMap(c=>c.text.split('\n').map(flat).filter(Boolean)));
        o.locations.ideas=idea.location;
      }
      const head=t.cells.find(c=>/^(내용영역|영역|영역범주|범주영역)$/.test(c.key));
      const horizontal=labels.length>1 && labels.every(c=>c.row===labels[0].row);
      if(head){
        o.domainState='미인식';
        if(horizontal) {
          for(let r=labels[0].row+1;r<t.rows;r++) addDomain(t.g[r][head.col]);
        } else {
          const boundary=Math.min(...labels.map(c=>c.row),t.rows);
          for(let r=head.row;r<Math.min(boundary,head.row+3);r++)
            for(const c of cells(r)) if(c.col>=head.col+head.cs) addDomain(c);
          if(!o.domains.length && labels.some(c=>c.col>head.col))
            for(const c of labels) addDomain(t.g[c.row][head.col]);
        }
      }
      for(const c of labels){
        const key=category(c), data=new Set();
        if(horizontal){
          for(let r=c.row+c.rs;r<t.rows;r++) data.add(t.g[r][c.col]);
        } else for(let r=c.row;r<c.row+c.rs;r++){
          for(const a of cells(r))if(a.col>=c.col+c.cs)data.add(a);
        }
        const value=[...data].filter(v=>v && !isHeader(v) && !labels.includes(v)).map(a=>a.text.trim()).filter(Boolean).join('\n');
        o.cats[key]=[o.cats[key],value].filter(Boolean).join('\n');
        o.locations[key]=c.location;
      }
      const h=t.cells.find(c=>c.key==='범주'||c.key==='영역범주');
      if(h && !horizontal)for(let r=h.row+h.rs;r<t.rows;r++){
        const c=t.g[r][h.col];
        if(c?.key && c.row===r && !isHeader(c) && !category(c) && !o.domains.some(v=>v.name===flat(c.text)))
          o.aliases.push(flat(c.text));
      }
    }
    if(o.domains.length)o.domainState='확인';
    return o;
  }

  /* ---------- 편성표 ---------- */
  const GROUPS = { 국어: '국어', 사회: '사회/도덕', 도덕: '사회/도덕', 수학: '수학', 과학: '과학/실과', 실과: '과학/실과', 체육: '체육', 음악: '예술', 미술: '예술', 영어: '영어' };
  function schedule(L) {
    let best = null;
    for (const t of L.tables) {
      if (!(/국어/.test(t.key) && /체육/.test(t.key) && /영어/.test(t.key)) || /활동명/.test(t.key) || t.rows < 10 || t.cols < 7) continue;
      const s = parseSchedule(t); if (s && (!best || s.rows.length > best.rows.length)) best = s;
      if (!best) best = { failed: true, table: t, rows: [], blocks: [] };
    }
    return best;
  }
  function parseSchedule(t) {
    const heads = t.cells.filter((c) => c.row <= 1 && c.cs >= 3 && /^[3-6]학년/.test(c.key)).sort((a, b) => a.col - b.col);
    if (!heads.length) return null;
    let first = t.rows;
    for (const c of t.cells) if (c.key === '국어' && c.row < first) first = c.row;
    if (first >= t.rows) return null;
    const blocks = heads.map((h) => {
      const y = /(20\d\d)/.exec(h.key), b = { grade: +h.key[0], year: y ? +y[1] : null, sem: { 1: {}, 2: {} } };
      for (let k = h.col; k < h.col + h.cs; k++) {
        const col = []; for (let r = 0; r < first; r++) { const c = t.g[r][k]; if (c && c !== h) col.push(c.key); }
        const s = col.join('|'), sem = /1학기/.test(s) ? 1 : /2학기/.test(s) ? 2 : 0;
        if (sem) { if (/증감/.test(s)) b.sem[sem].diff = k; else b.sem[sem].hours = k; }
        else if (/배당|기준/.test(s)) b.base = k; else if (/계/.test(s)) b.total = k;
      }
      return b;
    }).filter((b) => b.sem[1].hours !== undefined && b.sem[2].hours !== undefined);
    if (!blocks.length) return null;
    const left = heads[0].col, last = heads[heads.length - 1].col + heads[heads.length - 1].cs;
    const val = (r, k) => { if (k === undefined) return null; const c = t.g[r][k]; if (!c) return null; const s = c.key; if (!s) return null; if (/^[-·–]$/.test(s)) return null; return /^[+−△▲-]?[\d,]+(?:시간)?$/.test(s)? num(s):null; };
    const rows = []; let group = null, subject=null;
    for (let r = first; r < t.rows; r++) {
      const labels = []; for (let k = 0; k < left; k++) { const c = t.g[r][k]; if (c && c.key && !labels.includes(c) && !/^[\d,(±+~∼～\-·–]/.test(c.key)) labels.push(c); }
      if (!labels.length) continue;
      const name = labels[labels.length - 1].key, all = labels.map((c) => c.key).join('|');
      const row = { r, name: flat(labels[labels.length - 1].text), key: name, vals: {} };
      if (/소계|합계|^계$/.test(name)) row.kind = /창/.test(all) ? 'cSum' : 'sum';
      else if (/(연간|총).*수업/.test(name) || /(연간|총).*시간/.test(name)) row.kind = 'grand';
      else if (/자율|동아리|진로|봉사/.test(name) && /창/.test(all)) row.kind = 'creative';
      else if (GROUPS[name]) { row.kind = 'subject'; row.subject = name; subject=name; group = GROUPS[name]; row.group = group; }
      else if (/창/.test(all)) row.kind = 'creative';
      else {
        row.kind = 'activity';
        const lab = labels.slice(0, -1).map((c) => c.key).join('|');
        const g = SUBJECTS.find((s) => lab.includes(s)); row.group = g ? GROUPS[g] : /예술/.test(lab) ? '예술' : group;
        row.host = labels.length>1 ? (GROUPS[labels.at(-2).key] ? labels.at(-2).key : null) : subject;
        row.location=labels.at(-1).location;
      }
      for (const b of blocks) row.vals[b.grade] = { base: val(r, b.base), d1: val(r, b.sem[1].diff), h1: val(r, b.sem[1].hours), d2: val(r, b.sem[2].diff), h2: val(r, b.sem[2].hours), total: val(r, b.total) };
      row.unread=[];
      for(const b of blocks)for(const s of [1,2]){
        const cell=t.g[r][b.sem[s].hours];
        if(cell?.key && !/^[-·–]$/.test(cell.key) && row.vals[b.grade]['h'+s]==null)row.unread.push(b.grade+'-'+s);
      }
      row.groupTotal = t.cols > last ? val(r, t.cols - 1) : null;
      row.groupCell = t.cols > last ? t.g[r][t.cols - 1] : null;
      rows.push(row);
    }
    // 창체의 병합 칸은 한 번만 센다
    return { table: t, blocks, rows };
  }

  /* ---------- 체크리스트 ---------- */
  function checklist(L) {
    const t = L.tables.find(checklistTable); if (!t) return null;
    const h = t.cells.find((c) => /검토결과/.test(c.key)), out = [];
    for (const c of t.cells) if (c.col === h.col && c.row > h.row) out.push({ mark: c.key, span: c.rs, item: t.g[c.row][h.col - 1] ? flat(t.g[c.row][h.col - 1].text.split('\n')[0]).replace(/^[∘◦○·\s]+/, '') : '' });
    return out;
  }

  function extract(doc) {
    let L = linearize(doc);
    const office=L.tables.some(officeTable);
    if(office){
      const excluded=new Set(L.tables.filter(t=>officeHeading(t)||officeTable(t)).map(t=>t.cells));
      L=linearize(doc,excluded);
    }
    const f1 = form1(L), unit = unitPlan(L), ev = evalPlan(L);
    const skip = new Set(L.tables.filter((t) => { for (let r = 0; r < Math.min(3, t.rows); r++) { const c = colsOf(t, r); if (c.lesson !== undefined || c.level !== undefined) return true; } return t.cells.some((c) => LV.test(c.key)) || t.cells.some((c) => c.col > 0 && /^\d+(~\d+)?\/\d+$/.test(c.key)); }));
    const body = L.text;
    const o = { L, office, form1: f1, unit, eval: ev, standards: standards(L, skip), system: system(L), schedule: schedule(L), checklist: checklist(L) };
    const candidate=(text,location)=>{
      if(!text || /성취기준\s*\(예\)|예시/.test(text))return [];
      return [...text.matchAll(/[［\[]\s*\d[^\]］\[]{1,38}[\]］]/g)]
        .filter(m=>!codes(m[0]).length && /[가-힣]/.test(m[0]) && /[-–~]|\d{2}/.test(m[0]))
        .map(m=>({location,text:flat(m[0])}));
    };
    o.codeCandidates=[...L.tables.flatMap(t=>t.cells.flatMap(c=>candidate(c.text,c.location))),
      ...L.paras.flatMap((p,i)=>p.table?[]:candidate(p.text,'문단 '+(i+1)))];
    let m = L.paras.map((p) => /^([가-힣○]+(?:초등학교|분교|학교))장(?!의)/.exec(nos(p.text))).find(Boolean); o.school = m && !/○/.test(m[1]) ? m[1] : null;
    o.schoolBlank = !!(m && /○/.test(m[1]));
    const written = nos(f1?.schoolText || L.paras.map((p) => /^학교명[:：]([가-힣]+(?:초등학교|분교))$/.exec(nos(p.text))).find(Boolean)?.[1]);
    if (written && !/[○◯□△]/.test(written)) {
      o.schoolConflict = !!o.school && o.school !== written;
      o.school = o.schoolConflict ? null : written;
    }
    o.district = /(?:^|\n)(?:관할)?교육지원청(?:명)?\s*[:：]\s*([가-힣]+?)(?:교육지원청)?(?:\s|$)/.exec(body)?.[1];
    o.isGuide = /2027학년도초등학교자율시간설계.운영지침/.test(nos(body)) && /과목신설승인신청서/.test(nos(body)) && /CONTENTS/.test(body)
      || /고시외신설교과\(목\)인정도서승인신청안내/.test(nos(body));
    m = /^[ \t]*(20\d\d)?\s*[○]*\s*년\s*(\d{1,2})?\s*월\s*(\d{1,2})?\s*일\s*$/m.exec(body); o.date = m ? { y: m[1], m: m[2], d: m[3], text: flat(m[0]) } : null;
    const rec = L.paras.find((p) => /위원장.*귀하|귀하$/.test(nos(p.text))); o.receiver = rec ? flat(rec.text) : null;
    const recipient = /^([가-힣]+초등학교)운영위원장귀하$/.exec(nos(o.receiver))?.[1];
    if (recipient && !o.schoolConflict) {
      o.schoolConflict = !!o.school && o.school !== recipient;
      o.school = o.schoolConflict ? null : recipient;
    }
    o.attach = []; const ai = L.paras.findIndex((p) => /^붙임/.test(nos(p.text)));
    if (ai >= 0) for (let i = ai; i < Math.min(ai + 4, L.paras.length); i++) { const s = nos(L.paras[i].text); if (/^\d{4}년|^년월일/.test(s)) break; if (/1부|편성표|지도계획/.test(s)) o.attach.push(flat(L.paras[i].text)); }
    const tt = [...L.tables.flatMap((t) => t.cells.map((c) => c.text)), ...L.paras.map((p) => p.text)].map((s) => /^학교자율시간(?:활동|과목)\((.+)\)$/.exec(nos(s))).find(Boolean);
    o.title2 = tt ? tt[1] : null;
    const nc = L.tables.flatMap((t) => t.cells).find((c) => /^(1\.)?필요성및목표/.test(c.key));
    if (nc) o.needText = nc.text.replace(/^\s*(1\.)?\s*필요성\s*및\s*목표\s*/, '').trim();
    else { const i = L.paras.findIndex((p) => /^(1\.)?필요성및목표$/.test(nos(p.text))); if (i >= 0) { const a = []; for (let j = i + 1; j < L.paras.length && !/^(2\.)?내용체계/.test(nos(L.paras[j].text)); j++) a.push(L.paras[j].text); o.needText = a.join('\n').trim(); } else o.needText = null; }
    o.isSubjectForm = f1 ? f1.kind !== 'activity' : /고시외과목|과목신설|과목개설승인/.test(nos(body));
    if (o.isSubjectForm) {
      const content = dots(body).replace(/ㆍ|․|‧/g, '·');
      o.courseSections = ['성격', '목표', '교수·학습', '평가방향', '평가방법'].filter((s) => dots(content).includes(s));
      o.needText = null;
    }
    return o;
  }
  // 신청서 표를 경계로만 나눈다. 같은 중첩 표 안에서 경계를 정할 수 없으면 묵시적으로 버리지 않는다.
  function split(raw) {
    const whole = extract(raw);
    if (whole.isGuide) throw Error('안내 문서입니다. 작성한 신청서를 선택하세요.');
    const forms = whole.L.tables.filter(formTable);
    if (forms.length <= 1) return [whole];
    const starts = forms.map(t => {
      while (t.parent) t=t.parent;
      return raw.blocks.findIndex(b=>b.cells===t.cells);
    });
    if (starts.includes(-1) || new Set(starts).size!==starts.length) throw Error('한 파일에 신청서 ' + forms.length + '건이 겹쳐 있습니다. 신청서별로 나누어 등록하세요.');
    for (let i = 1; i < starts.length; i++) {
      const prev = raw.blocks[starts[i]-1];
      if (prev?.type === 'p' && /활동계획서|과목(?:신설|개설)승인/.test(nos(prev.text))) starts[i]--;
    }
    starts[0] = 0;
    return starts.map((at, i) => extract({blocks:raw.blocks.slice(at, starts[i+1])}));
  }
  function classify(doc, file) {
    const f = doc.form1;
    if (f) {
      if (!f.hours && !f.grades.length && !doc.school && !f.subjects?.length &&
          (!f.name || /학교내활동명|한글|○○/.test(nos(f.name)))) throw Error('미작성 서식입니다. 작성된 신청서만 등록하세요.');
      return [];
    }
    const parts = [];
    const add = (type,name) => parts.push({type,name,doc,school:doc.school,district:doc.district,conflict:doc.schoolConflict,schedule:doc.schedule});
    if (doc.schedule) add('hwp','한글 편성표');
    if (doc.checklist) add('checklist','개설 체크리스트');
    if (doc.unit?.rows.length || doc.eval?.length || doc.system || doc.standards?.length || doc.title2)
      add('lesson','세부 지도계획·교육과정');
    if (!parts.length && doc.office) return [{type:'reviewOutput',name:'활동 개설 점검표'}];
    if (/교수.?학습자료|수업자료|학습지|교재/.test(nos(file))) add('material','교수·학습자료');
    if (!parts.length) throw Error('신청서나 첨부 서류를 찾지 못했습니다. 활동명·과목명과 운영 시수 표를 확인하세요.');
    return parts;
  }
  return { split, classify, extract, SUBJECTS, GROUPS, nos, dots, flat, codes, num, parseLesson };
});
