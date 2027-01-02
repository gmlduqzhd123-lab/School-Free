// 기기에서 명시적으로 저장한 검토 기록만 처리한다. 원본 문서와 표의 본문은 저장하지 않는다.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rules'), require('./policy'), require('./extract'), require('./inspection'));
  else root.Records = factory(root.Rules, root.Policy, root.Extract, root.Inspection);
})(globalThis, function (Rules, Policy, Extract, Inspection) {
  'use strict';
  // 구버전이 새 내부 메모를 전달 문구로 다루지 못하도록 새 기록은 별도 형식으로 저장한다.
  const format = 'School-Free/2027/review-3';
  const messageFormat = 'School-Free/2027/review-2';
  const previousFormat = 'School-Free/2027/review-1';
  async function fingerprint(bytes) {
    if (!globalThis.crypto?.subtle) return null;
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  function identity(x) {
    return JSON.stringify([x.district, x.school, x.year, x.grade, x.sem, x.kind, x.name]);
  }
  const links = ['companion','plan','summary','lesson','checklist','material'];
  const allowed = ['serial','serialSchool','rubric','sheetOwner','sheetNote','team','deadline','path','pathBasis','scale','planState','school', 'district', 'year', 'kind', 'grades', 'semesters', 'hours', 'name', 'subjects',
    'schoolProof', 'summaryProof', 'reviewer', 'reviewDate', 'round', 'logs', 'review', 'book', 'confirmed', 'checked', 'parts', 'establishment', 'materialUse', 'imported'];
  function issues(items) {
    return JSON.stringify(items.filter((i) => ['hold', 'check', 'fix', 'unread'].includes(i.level))
      .map((i) => [i.level, i.id, i.title]).sort());
  }
  function comparable(a,b) {
    return !!Policy.schoolKey(a) && Policy.schoolKey(a)===Policy.schoolKey(b) && a.kind===b.kind &&
      !!a.grade && a.grade===b.grade && !!a.sem && a.sem===b.sem && Policy.hasName(a.name) && Extract.nos(a.name)===Extract.nos(b.name);
  }
  // 직전 판정의 비교에 쓰는 항목만 보관한다. 이전 원본과 세부 본문은 복사하지 않는다.
  function comparison(prev) {
    const keys = ['school','district','year','schoolProof','kind','grade','sem','name','hours','subjects','establishment'];
    const info = Object.fromEntries(keys.map(k=>[k,prev.info[k]]));
    const items = prev.items.filter(i=>['fix','hold','check','unread'].includes(i.level)).map(i=>({
      id:i.id, title:i.title, level:i.level, area:i.area,instance:i.instance,
      where:i.area==='엑셀 대조'?i.where:undefined,
      kids:i.kids?.map(k=>({id:k.id,title:k.title}))
    }));
    const marks = Object.create(null);
    for (const i of items) {
      const key = i.id+'|'+i.title+(i.instance?'|'+i.instance:''), m=prev.marks[key];
      if (m) marks[key]={use:m.use,memo:m.memo};
    }
    return {file:prev.file,info,items,marks};
  }
  function readComparison(prev,x) {
    check(object(prev) && string(prev.file) && object(prev.info) && object(prev.marks));
    const info=prev.info;
    check(['school','district','kind','name'].every(k=>string(info[k])) &&
      ['year','grade','sem'].every(k=>Number.isInteger(info[k])) &&
      (info.hours==null || Number.isInteger(info.hours)) &&
      (info.establishment==null || string(info.establishment)) &&
      (info.subjects==null || Array.isArray(info.subjects) && info.subjects.every(string)) && comparable(info,x));
    const valid=i=>object(i) && string(i.id) && string(i.title) && (i.instance==null || string(i.instance));
    check(Array.isArray(prev.items) && prev.items.every(i=>valid(i) && string(i.area) &&
      ['fix','hold','check','unread'].includes(i.level) && (i.where==null || string(i.where)) &&
      (i.kids==null || Array.isArray(i.kids) && i.kids.every(valid))));
    check(Object.values(prev.marks).every(m=>object(m) && typeof m.use==='boolean' && string(m.memo)));
    return comparison(prev);
  }
  function snapshot(docs, sheets, school) {
    if (!docs.length || docs.some((d) => !d.hash)) throw Error('원본을 식별하지 못했습니다. HTTPS에서 원본을 다시 여세요.');
    const files = docs.map((d) => {
      const info = d.res.info;
      const over = Object.fromEntries(allowed.filter((k) => Object.hasOwn(d.over, k)).map((k) => [k, d.over[k]]));
      const sources = {};
      for (const k of links) if (d.over[k]) {
        const s = sheets.find((a) => a.id === d.over[k]);
        sources[k] = s && s.hash ? [s.hash, s.name, d.over[k + 'School']] : [];
      }
      return { file: d.file, hash: d.hash, issues: issues(d.items), identity: identity(info), over, sources, marks: d.marks, draft: d.draft, base: d.base,
        prev: d.prev && comparable(d.prev.info,info) ? comparison(d.prev) : undefined };
    });
    const drafts = [];
    for (const [key, entry] of school) {
      const members = docs.filter((d) => Policy.schoolKey(d.res.info) === key).map((d) => d.hash).sort();
      if (members.length) drafts.push({ key, members, ...entry });
    }
    return JSON.stringify({ format, policy:Rules.Criteria.revision, agenda:docs.agenda, savedAt: new Date().toISOString(), files, drafts });
  }
  const object = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
  const string = (v) => typeof v === 'string' && v.length <= 1000000;
  const check = (cond) => { if (!cond) throw Error('점검기에서 저장한 검토 기록 파일을 선택하세요.'); };
  function readFields(raw) {
    check(object(raw));
    const fields = {};
    const lists = { grades: [3, 4, 5, 6], semesters: [1, 2], subjects: Extract.SUBJECTS };
    for (const k of allowed) if (Object.hasOwn(raw, k)) {
      const v = raw[k];
      if (k === 'hours' || k === 'year') check(v === null || Number.isInteger(v) && v >= 0 && v < 10000);
      else if (lists[k]) check(Array.isArray(v) && v.length <= lists[k].length && v.every((n) => lists[k].includes(n)));
      else if (k === 'logs') check(Array.isArray(v) && v.length<=100 && v.every(t=>string(t) && t.length<=500));
      else if (k==='scale') check(['','?','ABC','상중하'].includes(v));
      else if (k==='planState') check(['','미제출','형식 미인식'].includes(v));
      else if (['path','pathBasis','team','deadline'].includes(k)) check(string(v) && v.length<=500);
      else if(k==='serial') check(string(v) && (!v || Inspection.validNumber(v)));
      else if(k==='sheetNote')check(string(v) && v.length<=24 && !/[\x00-\x1f]/.test(v));
      else if(k==='rubric'){
        check(object(v) && Object.keys(v).length<=16);
        for(const [key,row] of Object.entries(v)){
          check(Inspection.byId.has(key) && object(row) && string(row.stamp) && row.stamp.length<100 &&
            Inspection.symbols.includes(row.mark) && Object.entries(row).every(([k,val])=>{
              if(k==='stamp'||k==='mark')return true;
              if(k==='checked')return Array.isArray(val) && val.length<=3 && val.every(i=>[0,1,2].includes(i));
              if(['memo','message'].includes(k))return string(val)&&val.length<=2000;
              return ['joint','send','request'].includes(k) && typeof val==='boolean';
            }));
          check((!row.joint || row.mark==='△') && (!(row.send||row.request) || row.mark==='×'));
        }
      }
      else if (k === 'reviewer') check(string(v) && v.length<=60);
      else if (k === 'round') check(string(v) && /^([1-9]\d?)?$/.test(v));
      else if (k === 'reviewDate') check(string(v) && /^(\d{4}-\d\d-\d\d)?$/.test(v));
      else if (k === 'checked') check(Array.isArray(v) && v.length <= Rules.HUMAN.length && v.every(id=>Rules.HUMAN.some(i=>i.id===id)));
      else if (k === 'confirmed') check(Array.isArray(v) && v.length <= 100 && v.every(string));
      else if (k === 'kind') check(Object.hasOwn(Policy.kinds, v));
      else if (k === 'review') check(['', '자료 보완 요청', '재검토', '검토 완료'].includes(v));
      else if (k === 'book') check(['', 'none', 'develop', 'market'].includes(v));
      else if (k === 'imported') check(object(v) && Object.keys(v).every((a) => ['parts', 'establishment', 'materialUse'].includes(a) && string(v[a])));
      else check(string(v) || (k === 'district' || k === 'school') && v === null);
      fields[k] = v;
    }
    if (fields.confirmed) fields.confirmed = fields.confirmed.map(t =>
      ['서식3·4·7 및 붙임3 준비','서식4·5·7 및 붙임3 준비'].includes(t) ? t.replace(' 및 붙임3','') : t);
    return fields;
  }
  function plan(text, docs, sheets) {
    let data;
    try { data = JSON.parse(text); } catch { check(false); }
    check([format,messageFormat,previousFormat].includes(data?.format) && Array.isArray(data.files) && data.files.length && Array.isArray(data.drafts));
    const accepted = [], skipped = [], drafts = new Map();
    const counts = new Map();
    for (const f of data.files) {
      check(object(f) && string(f.file) && string(f.hash) && /^[a-f0-9]{64}$/.test(f.hash));
      counts.set(f.hash, (counts.get(f.hash) || 0) + 1);
    }
    for (const f of data.files) {
      const matches = docs.filter((d) => d.hash === f.hash);
      if (matches.length !== 1 || counts.get(f.hash) !== 1) { skipped.push(f.file); continue; }
      const d = matches[0], over = readFields(f.over);
      if(data.format!==format){
        for(const key of ['rubric','sheetOwner','sheetNote','serial','serialSchool'])delete over[key];
      }
      const x = Rules.check(d.doc, over).info;
      const edited = ['school', 'district', 'year', 'grades', 'semesters', 'kind', 'name'].some((k) => k in d.over);
      if (identity(x) !== f.identity || edited && identity(d.res.info) !== f.identity) { skipped.push(f.file); continue; }
      check(object(f.sources) && object(f.marks));
      let missing = false;
      for (const k of links) if (f.sources[k]) {
        check(Array.isArray(f.sources[k]));
        const [hash, name, key] = f.sources[k];
        const candidates = sheets.filter((s) => s.hash && s.hash === hash && s.name === name && (['plan','companion'].includes(k) ? ['plan','hwp'].includes(s.type) : s.type === k));
        if (candidates.length === 1 && key && key === Policy.schoolKey(x)) {
          over[k] = candidates[0].id;
          over[k + 'School'] = key;
        } else {
          over[k] = -1;
          if (k === 'summary') delete over.summaryProof;
          if (k === 'summary' && over.imported) {
            for (const [field,value] of Object.entries(over.imported)) if (over[field] === value) delete over[field];
            delete over.imported;
          }
          missing = true;
        }
      }
      if (missing && over.checked) over.checked=over.checked.filter(id=>
        !(over.lesson===-1 && ['h0','h1','h2','h3'].includes(id) || (over.plan===-1 || over.companion===-1) && id==='h4' ||
          over.material===-1 && id==='h6'));
      if(data.policy && data.policy!==Rules.Criteria.revision) {
        for(const row of Object.values(over.rubric||{}))row.stamp='이전 기준';
        if(over.review==='검토 완료')over.review='재검토';
        if(over.confirmed)over.confirmed=over.confirmed.filter(t=>!t.includes('NEIS'));
      }
      if (missing && over.review === '검토 완료') over.review = '재검토';
      const marks = Object.create(null);
      for (const [k, m] of Object.entries(f.marks)) {
        check(k.includes('|') && object(m) && string(m.memo) && typeof m.use === 'boolean');
        // 이전 버전의 용도가 불분명한 메모는 내부 기록으로만 복원한다.
        check(m.message === undefined || string(m.message));
        if(m.decision){
          const v=m.decision;
          check(object(v) && ['미확인','직접 확인','보완','해당 없음','공동 협의','팀 검토','담당자 질의','회신 완료'].includes(v.state));
          check(Object.entries(v).every(([a,b])=>['state','basis','query','reply','result','date','stamp'].includes(a) && string(b)));
        }
        if(m.decision && data.policy!==Rules.Criteria.revision)m.decision.stamp='';
        marks[k] = { decision:m.decision, use:m.use, memo:m.memo, message:data.format!==previousFormat && m.message || '', request:data.format!==previousFormat && m.request === true, set:!!m.set };
      }
      check(f.draft === undefined || string(f.draft) && string(f.base));
      const prev = f.prev===undefined ? undefined : readComparison(f.prev,x);
      accepted.push({ d, info:x, missing, issues:f.issues || '', values:{over,marks,draft:f.draft,base:f.base,prev} });
    }
    // 학교 전체 의견은 저장 당시에 포함된 원본이 모두 일치할 때만 이어 붙인다.
    const byDoc = new Map(accepted.map((a) => [a.d, a.info]));
    for (const entry of data.drafts) {
      check(object(entry) && string(entry.key) && string(entry.text) && string(entry.base) && Array.isArray(entry.members));
      const group = docs.filter((d) => Policy.schoolKey(byDoc.get(d) || d.res.info) === entry.key);
      if (group.length && group.every((d) => byDoc.has(d)) &&
          JSON.stringify(group.map((d) => d.hash).sort()) === JSON.stringify(entry.members)) {
        drafts.set(entry.key, { text: entry.text, base: entry.base });
      }
    }
    const agenda=data.agenda;
    if(agenda)check(object(agenda) && string(agenda.roster) && agenda.roster.length<=50000 && string(agenda.meeting) && agenda.meeting.length<=40);
    return { accepted, skipped, drafts, agenda, legacy:data.format===previousFormat, draftsSkipped: data.drafts.length - drafts.size };
  }
  function log(d, note) {
    const o = d.over;
    const time = new Date().toLocaleString('ko-KR');
    const entry = [time, o.reviewer || '미배정', o.round && o.round+'차', note].filter(Boolean).join(' · ');
    o.logs = [...(o.logs || []),entry.slice(0,500)].slice(-100);
  }
  return { log, links, comparable, fingerprint, snapshot, plan, issues };
});
