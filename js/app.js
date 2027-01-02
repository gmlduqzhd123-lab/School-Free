(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const LV = { fix: '수정 필요', check: '확인 필요', unread: '읽지 못함', hold: '판정 보류', human: '직접 확인', pass: '통과' };
  const docs = [], sheets = []; let cur = null, tab = 'todo', view = 'one', seq = 0, dirty = false;
  const defaultTab = () => document.body.classList.contains('office') ? 'all' : 'todo';
  const school = new Map();   // 학교 전체 의견서를 직접 고친 글

  function el(tag, props, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) { if (k === 'on') for (const [n, f] of Object.entries(v)) e.addEventListener(n, f); else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v); }
    for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) e.append(c);
    return e;
  }
  // 안내 줄. 줄마다 글, {bad: 글}, {text, act: [단추 이름, 할 일]} 중 하나
  function say(...rows) {
    const status = $('#status');
    status.hidden = false;
    status.classList.remove('simpleCount');
    status.replaceChildren(...rows.filter(Boolean).map((r) => el('p', { className: r.bad ? 'bad' : '' }, r.bad || r.text || r,
      r.act && el('button', { type: 'button', on: { click: r.act[1] } }, r.act[0]))));
  }
  // 짧은 안내 때문에 파일 오류나 되돌리기 버튼이 사라지지 않도록 별도로 표시한다.
  let noticeTimer;
  function notify(message) {
    clearTimeout(noticeTimer);
    $('#notice').textContent = message;
    if (message) noticeTimer = setTimeout(() => { $('#notice').textContent = ''; }, 3500);
  }
  const history = [];
  let savedAt = '';
  function showState() {
    $('#sessionLine').hidden = !docs.length && !history.length;
    $('#history').hidden = !history.length;
    $('#history').textContent = '최근 작업 ' + history.length + '건';
    $('#saveState').textContent = !docs.length ? '' : dirty ? '기록 파일에 저장할 변경 있음' : savedAt ? '기록 파일 저장 요청 · '+savedAt : '기록 파일 미저장';
    $('#vault').hidden = !docs.length;
  }
  function touch() {
    dirty = true;
    showState();
    scheduleBackup();
  }
  // 지운 항목이나 해당 작업으로 바뀐 필드만 되돌린다. 무관한 신청서의 이후 편집은 보존한다.
  function remember(title, restore) {
    history.unshift({title, restore});
    if (history.length > 15) history.pop();
    showState();
  }
  function undo(entry) {
    if (busy || !history.includes(entry)) return;
    if (!entry.restore()) return notify('현재 자료와 겹치거나 복구할 원본이 없습니다. 최근 작업을 확인하세요.');
    history.splice(history.indexOf(entry), 1);
    paused = false;
    desk.clear();
    view = 'one'; tab = defaultTab();
    if (!cur || !docs.includes(cur)) cur = docs[0] || null;
    recheck();
    touch();
    say('되돌렸습니다. ' + entry.title);
  }
  function undoRow(text) {
    const entry = history[0];
    return { text, act: ['되돌리기', () => undo(entry)] };
  }
  $('#history').onclick = () => reports.show('최근 작업 · 이 창에서만 최대 15건',
    el('p',{ className:'hint' },'되돌릴 작업을 선택하세요. 창을 닫으면 이 목록은 사라집니다.'),
    ...history.map(h => el('div',{className:'line historyRow'},h.title, button('복구',()=>{reports.close();undo(h);}))),
    button('최근 작업 목록 지우기',()=> {
      if (!confirm('복구용 목록을 지우시겠습니까? 현재 열려 있는 자료는 유지됩니다.')) return;
      history.length = 0; reports.close(); showState(); say('최근 작업을 지웠습니다.');
    }));
  const stateOf = d => ({...structuredClone({over:d.over, marks:d.marks, draft:d.draft, base:d.base}),prev:d.prev});
  const sameState = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  function restoreChange(d, before, after) {
    for (const key of ['draft', 'base','prev']) if (d[key] === after[key]) d[key] = before[key];
    for (const kind of ['over','marks']) {
      for (const k of new Set([...Object.keys(before[kind]), ...Object.keys(after[kind])])) {
        if (!sameState(d[kind][k], after[kind][k])) continue;
        if (k in before[kind]) d[kind][k] = before[kind][k]; else delete d[kind][k];
      }
    }
  }
  const keyOf = Sheets.markKey;
  const st = (d, i) => (d.marks[keyOf(i)] ||= { use: i.level === 'fix', memo: '', message: '', request: false });
  const groupKey = (d) => Policy.schoolKey(d.res.info);
  const label = (d) => {
    const x = d.res.info;
    return [x.district, x.school || '학교 미확인', x.year && x.year + '학년도', x.grade && x.grade + '학년', x.sem && x.sem + '학기'].filter(Boolean).join(' ');
  };
  const reports = createReports({ el, docs, say });
  const desk = createDesk({ el, docs, reports, notify, current: () => cur,
    choose(d, modeChanged) {
      if (cur !== d) { tab = d?.diff ? 'diff' : defaultTab(); view = 'one'; }
      else if (modeChanged && ['todo','all'].includes(tab)) tab = defaultTab();
      cur = d; render();
    },
  });
  const review = createReview({ el, docs, sheets, reports, notify, recheck: (changed) => { touch(); recheck(undefined, changed); },
    removeSheet(s) {
      const affected = [];
      for (const d of docs) for (const key of Records.links) if (d.over[key] === s.id) {
        const before = stateOf(d);
        if (key === 'summary') review.forgetImported(d);
        d.over[key] = -1;
        if(d.over.checked){
          const affected={lesson:['h0','h1','h2','h3'],plan:['h4'],companion:['h4'],summary:['h4'],material:['h6']};
          d.over.checked=d.over.checked.filter(id=>!affected[key]?.includes(id));
        }
        if (d.over.review === '검토 완료') { d.over.review = '재검토'; Records.log(d,'연결 자료 제거로 재검토'); }
        affected.push({d, before, after:stateOf(d)});
      }
      const at = sheets.indexOf(s);
      sheets.splice(at, 1);
      remember(s.file + ' · ' + s.name + ' 제거', () => {
        if (sheets.some(t=>t.hash === s.hash && t.name === s.name)) return false;
        sheets.splice(at, 0, s);
        for (const a of affected) restoreChange(a.d, a.before, a.after);
        return true;
      });
      touch();
      recheck(); say(undoRow('대조 자료를 뺐습니다.'));
    },
  });
  let busy = false, paused = false, cancelled = false;
  $('#cancelLoad').onclick = () => { cancelled = true; };
  async function addFiles(list) {
    const files = [...list];
    if (!files.length || $('#modal').open) return;
    if (busy) return notify('먼저 넣은 파일을 다 읽은 뒤 다시 선택하세요.');
    notify(''); busy = true; cancelled = false;
    const bad = [], rejected = [], messages = [], added = [], materials = [];
    $('#loading').hidden = false;
    $('#loadProgress').max = files.length;
    const known = new Set(docs.map(d=>d.hash));
    const hasPart = (hash,s) => [...sheets,...materials].some(x=>x.hash===hash && x.type===s.type && x.name===s.name);
    try {
      say(`${files.length}개 파일을 읽는 중입니다…`);
      for (const [pos,f] of files.entries()) {
        $('#loadProgress').value = pos;
        $('#loadName').textContent = (pos + 1) + ' / ' + files.length + ' · ' + f.name;
        if (pos % 4 === 0) await new Promise(r=>setTimeout(r,0));
        if (cancelled) break;
        try {
          const bytes = await f.arrayBuffer(), hash = await Records.fingerprint(bytes);
          if (!hash) throw Error('원본 중복 확인에는 HTTPS 또는 이 기기의 개발 서버가 필요합니다.');
          let parts;
          if (/\.xlsx$/i.test(f.name)) {
            parts = await Sheets.load(bytes);
          } else {
            const documents = Extract.split(await HwpReader.read(bytes));
            if (documents.length > 1) messages.push(f.name + '에서 신청서 ' + documents.length + '건을 분리했습니다. 학교와 서류 경계를 확인하세요.');
            parts = [];
            for (const [i,doc] of documents.entries()) {
              const file = f.name + (documents.length > 1 ? ' · ' + (i+1) + '번' : '');
              let aux;
              try { aux = Extract.classify(doc,f.name); }
              catch (error) { if (documents.length === 1) throw error; bad.push(file+' · '+error.message); continue; }
              if (aux.length) { parts.push(...aux); continue; }
              const id = documents.length === 1 ? hash : await Records.fingerprint(new TextEncoder().encode(hash + '/' + i));
              if (known.has(id)) { messages.push(file+' · 동일 원본이 있어 건너뛰었습니다. 기존 기록은 유지됩니다.'); continue; }
              const d = { id:++seq, hash:id, file, doc, over:{}, marks:{} };
              d.res = Rules.check(doc,{});
              known.add(id);
              added.push(d);
            }
          }
          for (const s of parts) {
            if (s.type==='reviewOutput') {
              messages.push(f.name+' · 검토위원용 점검표입니다. 학교 제출 서류에서 제외했습니다. 활동 신청서를 연 뒤 교육지원청용에서 ‘점검표 검토’를 선택하세요.');
              continue;
            }
            if (hasPart(hash,s)) { messages.push(f.name + ' · ' + s.name + ' 동일 원본을 건너뛰었습니다.'); continue; }
            materials.push({...s,id:++seq,hash,file:f.name});
          }
        } catch (e) {
          rejected.push(f);
          bad.push(f.name + ' · ' + (e.message || '원본 프로그램에서 다시 저장한 뒤 선택하세요.'));
        }
      }
      if (cancelled) return say('읽기를 중단했습니다. 이번에 선택한 자료는 추가하지 않았습니다.');
      const first = added[0];
      if (first || materials.length) {
        docs.push(...added); sheets.push(...materials);
        paused = false;
        if (first) { view='one'; cur=first; tab=defaultTab(); }
        recheck(undefined, null, !!first);
        if (savedAt) touch(); else scheduleBackup();
      }
      if (first && !desk.shown().includes(first)) notify('현재 필터로 가려진 파일이 있습니다. ‘필터 초기화’를 누르면 전체를 볼 수 있습니다.');
      const candidates = added.map(d => [d, docs.find(x=>x.id < d.id && sameApp(x,d))]).filter(([,x])=>x);
      say(added.length && added.length + '개 신청서를 점검했습니다.', materials.length && '대조 자료 ' + materials.length + '개를 읽었습니다.',
        ...messages, ...bad.map(b=>({bad:b})), rejected.length && {text:'실패 ' + rejected.length + '건',act:['다시 읽기',()=>addFiles(rejected)]},
        !first && !materials.length && history.length && undoRow('최근 작업 복구'),
        ...candidates.map(([d,x])=>({text:'‘'+d.file+'’와 ‘'+x.file+'’은 같은 신청서 후보입니다.',act:['수정본으로 바꾸기',()=>replace(x,d)]})));
      if (added.length && $('#status').childElementCount===1) $('#status').classList.add('simpleCount');
    } finally {
      busy = false;
      $('#loading').hidden = true;
    }
  }
  // 수정본의 의견은 학교·학년도·학년·학기·구분·이름이 모두 같을 때만 이어받는다.
  function sameApp(a, b) {
    return Records.comparable(a.res.info,b.res.info);
  }
  function replace(old,d) {
    if (!docs.includes(old) || !docs.includes(d) || !sameApp(old,d)) return notify('현재 신청서의 학교와 이름을 다시 확인하세요.');
    if (!confirm(old.file + '을(를) ' + d.file + ' 수정본으로 교체할까요? 이전 의견과 자료 연결을 이어받고 보정값과 승인 확인은 다시 검토합니다.')) return;
    const original = {...d,...stateOf(d)};
    const idx = docs.indexOf(d);
    docs.splice(idx,1);
    // 화면에 보였다는 이유만으로 생긴 기본 메모가 이전 검토자의 선택을 덮지 않게 한다.
    const edits=Object.entries(d.marks).filter(([,m])=>m.set || m.memo || m.message || m.request || m.decision);
    d.marks = {...structuredClone(old.marks),...Object.fromEntries(edits)};
    if (d.draft === undefined && old.draft !== undefined) Object.assign(d, {draft:old.draft,base:old.base});
    for (const k of Records.links) if (old.over[k] && !d.over[k]) {
      d.over[k] = old.over[k]; d.over[k+'School'] = old.over[k+'School'];
    }
    for(const key of ['serial','serialSchool','sheetOwner','sheetNote','rubric']){
      if(old.over[key]!==undefined && d.over[key]===undefined)d.over[key]=structuredClone(old.over[key]);
    }
    for (const k of ['team','deadline','path','pathBasis']) if (old.over[k] && !d.over[k]) d.over[k]=old.over[k];
    d.over.review = '재검토';
    if (old.over.reviewer && !d.over.reviewer) d.over.reviewer = old.over.reviewer;
    d.over.logs = [...(old.over.logs || []),...(d.over.logs || [])];
    d.over.round ||= String(Math.min(99,Number(old.over.round || 1)+1));
    Records.log(d,'수정본 교체 · 재검토');
    d.prev = { file:old.file, info:old.res.info, items:old.items, marks:old.marks };
    docs.splice(docs.indexOf(old),1,d);
    remember('수정본 교체 · ' + d.file, () => {
      if (!docs.includes(d) || docs.some(x=>x.hash===old.hash)) return false;
      if (!confirm('교체 이전의 두 신청서를 복구합니다. 교체 뒤의 편집은 기록 저장 후 계속하세요.')) return false;
      docs.splice(docs.indexOf(d),1,old); docs.splice(idx,0,original); cur=old; return true;
    });
    cur=d; tab='diff'; view='one'; touch(); recheck(); say(undoRow('수정본을 적용했습니다. 자료 연결과 지난 의견을 다시 확인하세요.'));
  }
  function recheck(restored, changed, respectFilters = false) {
    // 하나의 입력을 변경한 경우 그 원본만 다시 분석하고 학교별 비교는 전체에 반영한다.
    const targets = changed ? [changed] : docs;
    for (const d of targets) d.res = Rules.check(d.doc, d.over);
    for (const d of docs) if (d.over.lesson || d.over.checklist) d.res = Rules.check(review.assembled(d), d.over);
    committee.prepare();
    const x = Rules.cross(docs.map((d) => ({ ...d.res.info, file: d.file })));
    docs.forEach((d, i) => {
      const drop = new Set(x[i].map((a) => a.clears).filter(Boolean));
      if (x[i].some((a) => a.level !== 'pass')) drop.add('ok3');
      const extra = review.check(d, d.over.plan ? family(d) : [d]);
      if (!d.doc.schedule && review.linked(d, 'plan')) drop.add('sch');
      const human = d.res.info.kind === 'activity' ? Rules.HUMAN : Rules.HUMAN.map((a) => ({
        ...a, basis: '지침 11~14쪽 및 서식4·7', detail: a.detail.replace('이 활동', '이 과목'),
      }));
      const previous = d.items;
      d.items = [...d.res.items.filter((a) => !drop.has(a.id)), ...x[i], ...extra, ...human.map(h=>({...h}))];
      committee.extend(d);
      committee.decorate(d);
      const critical = Sheets.critical(d);
      if (critical.length && !d.items.some(i => i.level === 'hold')) d.items.push({level:'hold',area:'취합',id:'blocking',
        title:'필수 확인 항목이 남아 있습니다',detail:critical.join(' / '),how:'해당 원본과 대조하여 불일치를 먼저 해소하세요.'});
      if (d.over.review === '검토 완료') {
        const before = restored?.get(d) ?? (previous && Records.issues(previous));
        if (Flow.blocked(d) || before !== undefined && before !== Records.issues(d.items)) {
          d.over.review = '재검토';
          Records.log(d,'판정 변경으로 재검토');
        }
      }
      if (d.prev && Records.comparable(d.prev.info,d.res.info)) d.diff=Rules.compare(d.prev.items,d.items);
      else delete d.diff;
    });
    // 필터·검토 상태에 따른 일부 제외가 학기 시수 충족으로 오인되지 않도록 따로 계산한다.
    const terms=new Map();
    for (const d of docs) {
      delete d.termSummary;
      const x=d.res.info;
      if (Flow.needsSchool(d) || !x.grade || !x.sem) continue;
      const k=[Flow.key(d),x.grade,x.sem].join('|');
      if (!terms.has(k)) terms.set(k,[]);
      terms.get(k).push(d);
    }
    for (const list of terms.values()) if (list.length>1) {
      const x=list[0].res.info, term=Flow.term(list,x.grade,x.sem);
      const ready=list.filter(d=>Sheets.readiness(d).ready);
      const summary={count:list.length,total:term.total, ready:ready.length,
        paths:term.paths,subtotal:Sheets.subtotal(ready,term.paths), incomplete:list.some(d=>!Sheets.readiness(d).submit)};
      for (const d of list) d.termSummary=summary;
    }
    Inspection.refresh(docs,review);
    if (respectFilters && !desk.shown().includes(cur)) {
      cur = desk.shown()[0] || null;
      tab = defaultTab();
    }
    render();
  }
  const count = (d, l) => d.items.filter((i) => i.level === l).length;
  const button = (name, click, className = '') => el('button', { type: 'button', className, on: { click } }, name);
  const badge = (name, level) => el('span', { className: 'tag t-' + level }, name);

  // 입력 종료와 다음 버튼 클릭 사이에 대상 요소가 바뀌지 않도록 한다.
  let pointer = false, pending = false;
  document.addEventListener('pointerdown', () => { pointer = document.activeElement?.matches('#detail input[type=text]'); }, true);
  const committee=createCommittee({el,button,docs,sheets,review,reports,st,notify,refresh:()=>{touch(); recheck();}});
  const checks=CheckView.create({el,button,docs,desk,review,committee,reports,notify,render,renderOpinion,openOpinion,touch,remember});
  function release() {
    pointer = false;
    if (pending) setTimeout(() => { if (pending) render(); }, 0);
  }
  document.addEventListener('pointerup', release, true);
  document.addEventListener('pointercancel', release, true);
  window.addEventListener('blur', release);
  function focusOn(key) {
    const target = [...$('#detail').querySelectorAll('[data-focus]')].find((a) => a.dataset.focus === key);
    if (target && target.getClientRects().length) { target.focus({ preventScroll: true }); return target; }
  }
  $('#detail').addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || !e.target.matches('input[type="text"][data-focus]')) return;
    const focusable = [...$('#detail').querySelectorAll('input,select,button,summary')].filter((n) => !n.disabled && n.getClientRects().length);
    const next = focusable[focusable.indexOf(e.target) + (e.shiftKey ? -1 : 1)];
    if (!next?.dataset.focus) return;
    const key = next.dataset.focus;
    e.preventDefault();
    e.target.blur();
    const field = focusOn(key);
    if (field) field.scrollIntoView({ block: 'nearest' });
  });
  function welcome() {
    const [lead, action, intro, detail] = paused
      ? ['진행 중인 검토를', '이어가세요.', '이 창에 자료와 의견이 남아 있습니다.', '파일을 추가하면 기존 목록에 합쳐집니다.']
      : document.body.classList.contains('office')
        ? ['여러 학교의 신청서를', '한 번에 검토하세요.', '학교별 진행 상황을 비교하고', '출력할 신청서를 고르세요.']
        : ['신청서를 선택해', '점검을 시작하세요.', '학교명과 시수를 확인하고,', '수정할 부분을 원문과 대조하세요.'];
    $('#modeTitle').replaceChildren(lead, el('br'), el('em', {}, action));
    $('#modeIntro').replaceChildren(intro + ' ', el('span', {}, detail));
    $('#resumeReview').setAttribute('aria-haspopup', paused ? 'false' : 'dialog');
    if (paused) $('#reviewCount').textContent = `검토 중인 신청서 ${docs.length}건 · 대조 자료 ${sheets.length}개`;
  }
  // 첫 화면으로 오갈 때는 검토 중인 입력칸과 목록을 다시 만들지 않는다.
  function syncScreen() {
    const loaded = docs.length > 0 || sheets.length > 0;
    if (!loaded) paused = false;
    const started = loaded && !paused;
    showState();
    $('#intro').hidden = $('#welcome').hidden = started;
    if (!started) welcome();
    $('#status').hidden = paused && !$('#status .bad');
    $('#resumeBar').hidden = !paused;
    $('#drop b').textContent = loaded ? '파일 추가' : '신청서 선택';
    document.body.classList.toggle('has', started);
    document.body.classList.toggle('results', started && !!cur);
    if (!cur) results.restoreTools();
    if (!started || !cur) document.body.classList.remove('tools-open');
    $('#actions').hidden = $('#moreTools').hidden = !started;
    $('#metrics').hidden = $('.panels').hidden = !started;
    $('#work').hidden = $('#mobilebar').hidden = !started || !docs.length;
    if (!started) $('#moreTools').setAttribute('aria-expanded', 'false');
  }
  function render() {
    if (pointer) { pending = true; return; }
    pending = false;
    const on = docs.length > 0;
    const focus = document.activeElement?.dataset.focus;
    if (cur && !docs.includes(cur)) cur = desk.shown()[0] || null;
    desk.refresh();
    review.evidence();
    syncScreen();
    for (const n of ['#save', '#restore', '#letters', '.exports']) $(n).hidden = !on;
    $('#reviewPane').hidden = $('#openop').hidden = !cur;
    if (!on || !cur) {
      if(!on)checks.reset();
      drawer(false);
      $('#reviewPane').classList.remove('showOpinion');
      $('#paper').textContent = $('#opinion').value = '';
      $('#nextIssueMobile').disabled = true;
      $('#nextIssueMobile').onclick = null;
      if (!on) $('#files').replaceChildren();
      $('#moreTools').setAttribute('aria-expanded','false');
      $('#reviewMain').replaceChildren(el('div', { className: 'none' }, '표시할 신청서가 없습니다. ',
        button('목록 전체 보기', () => $('#clearFilters').click(), 'link')));
      return;
    }
    renderDetail();
    renderOpinion();
    if (focus) focusOn(focus);
  }
  function field(name, text, value, parse) {
    const d = cur;
    const inp = el('input', { type: 'text', value: value ?? '', className: name in d.over ? 'changed' : '' });
    if (name === 'school') inp.setAttribute('list', 'schoolNames');
    if (name === 'hours' || name === 'year') inp.inputMode = 'numeric';
    inp.addEventListener('change', () => {
      const v = parse(inp.value.trim());
      if (v === undefined) {
        inp.value = value ?? '';
        say({ bad: text + ' 입력값을 확인하세요. 기존 값을 유지했습니다.' });
        return;
      }
      review.change(d, name, v);
    });
    return el('label', {}, text, inp);
  }
  function jump(node) {
    node.scrollIntoView({block:'start'});
    node.focus({preventScroll:true});
  }
  let opinionOpener;
  function openOpinion(e) {
    opinionOpener=e.currentTarget;
    if (matchMedia('(max-width:1250px)').matches) {
      desk.listOpen(false);
      return drawer(true,true);
    }
    $('#reviewPane').classList.add('showOpinion');
    $('#side').scrollIntoView({block:'center'});
    $('#opinion').focus({preventScroll:true});
  }
  function changePick(d,i,value) {
    const s=st(d,i);
    s.use=value; s.set=true;
    touch(); renderOpinion();
    document.querySelectorAll('[data-pick="'+d.items.indexOf(i)+'"]').forEach(node=>{node.checked=value;});
  }
  const results = createResults({ el, button, badge, labels:LV, desk, state:st, card, showSource, changePick,
    showOpinion:openOpinion, refresh:renderDetail,
    setTab(k) {
      tab=k;
      $('#reviewPane').classList.remove('showOpinion');
      renderDetail();
    }
  });

  function renderDetail() {
    const d = cur, x = d.res.info, f = { ...d.doc.form1, ...d.over };
    const nums = (s, allowed) => {
      if (!s) return [];
      const values = s.replace(/학년|학기|\s/g, '').split(/[,·]/).map(Number);
      return values.every((n) => allowed.includes(n)) ? [...new Set(values)] : undefined;
    };
    const controls = review.fields(d);
    const base = {
      school: field('school', '학교', x.school, (s) => s || null),
      district: controls.basic[0],
      year: field('year', '운영 학년도', x.year, (s) => !s ? null : /^20\d{2}$/.test(s) ? +s : undefined),
      grades: field('grades', '학년', (f.grades || []).join(', '), (s) => nums(s, [3, 4, 5, 6])),
      semesters: field('semesters', '학기', (f.semesters || []).join(', '), (s) => nums(s, [1, 2])),
      hours: field('hours', '운영 시수', f.hours, (s) => !s ? null : /^\d{1,4}$/.test(s) ? +s : undefined),
      name: field('name', x.kind === 'activity' ? '활동명' : '과목명', x.name, (s) => s),
      subjects: field('subjects', '편성 교과', (f.subjects || []).join(', '), (s) => {
        const list = s.split(/[\s,/·ㆍ，]+/).filter(Boolean);
        return list.every(sub => Extract.SUBJECTS.includes(sub)) ? [...new Set(list)] : undefined;
      }),
      kind: controls.basic[1],
    };
    const hold = d.items.find((i) => i.level === 'hold');
    const office = document.body.classList.contains('office');
    const reviewState = el('div',{className:'reviewState'},controls.basic[2],
      Flow.blocked(d) && el('small', {}, '보류 해소 후 완료 가능'));
    const blocked = Flow.blocked(d);
    const priorityText = hold?.title || '이름과 운영 시수를 확인하세요.';
    const target = { noSchool: 'school', noDistrict: 'district', districtConflict: 'district',
      outside: 'school', noYear: 'year', yearScope: 'year', noTerm: !x.grade ? 'grades' : 'semesters' }[hold?.id] ||
      (!x.hours ? 'hours' : !Policy.hasName(x.name) ? 'name' : '');
    const priority = blocked && el('div', { className: 'priority' + (hold?.id==='blocking'?' blocking':'') },
      target ? button(priorityText + ' →', () => focusOn(target)?.scrollIntoView({ block: 'nearest' }), 'link locate') :
        el('strong', {}, priorityText),
      hold?.how && el('p', {}, hold.how),
      Flow.needsSchool(d) && el('b',{},'이 파일은 따로 점검 중입니다. 학교·관할·학년도 확인 전에는 합산하지 않습니다.'));
    if (hold?.id === 'outside') {
      const group = Schools[x.district] || [];
      const similar = group.filter(n => n.startsWith(x.school.slice(0, 2))).slice(0, 4);
      priority.append(el('div', {className:'links'}, similar.map(n => button(n, () => review.change(d, 'school', n)))));
      if (group.length && Policy.hasSchool(x)) priority.append(button('명단 외 학교 직접 확인', () => {
        if (confirm(x.district + ' · ' + x.school + ' · ' + x.year + '학년도 원본과 일치합니까? 같은 학교명과 관할로 시수를 합산합니다.')) review.change(d, 'schoolProof', Policy.proof(x));
      }));
    }
    if (!target && hold?.id === 'xsum') {
      const peer = family(d).find(({ res: { info: a } }) => a.grade === x.grade && a.sem === x.sem && (!a.hours || !Policy.hasName(a.name)));
      if (peer && desk.shown().includes(peer)) priority.append(button(peer.file + ' 확인 →', () => desk.select(peer), 'link'));
    }
    const quick = d.quick ||= [];
    const ensure = (...keys) => keys.forEach((k) => { if (!quick.includes(k)) quick.push(k); });
    if (Flow.needsSchool(d)) ensure('school', 'district', 'year');
    if (!x.grade || !x.sem) ensure('grades', 'semesters');
    if (!x.hours || !Policy.hasName(x.name)) ensure('hours', 'name');
    const fields = el('div', { className: 'fields basic', id: 'basicFields' });
    for (const [k, node] of Object.entries(base)) {
      node.querySelector('select,input').dataset.focus = k;
      node.hidden = !d.edit && !quick.includes(k);
      fields.append(node);
    }
    fields.hidden = !quick.length && !d.edit;
    const original = d.edit && Rules.check(d.doc,{}).info;
    const revised = Object.keys(base).filter(k=>k in d.over);
    const differences = d.edit && revised.length && el('div',{className:'changes'},
      el('strong',{},'원본에서 바꾼 값'),
      revised.map(k=>{
        const read = raw => {
          if (k==='kind') return Policy.kinds[raw.kind];
          const field = k==='grades'?'grade':k==='semesters'?'sem':k;
          return String(raw[field] || '') || '미확인';
        };
        const label=base[k].firstChild.textContent;
        const originalValue = ['grades','semesters'].includes(k) ? d.doc.form1?.[k]?.join(', ') || '미확인' : read(original);
        const entered = ['grades','semesters'].includes(k) ? d.over[k]?.join(', ') || '미확인' : read(x);
        return el('div',{className:'row'},el('span',{},label+'　'+originalValue+' → '+entered),
          button(label+' 원본 복원',()=>{
            const before=stateOf(d);
            review.revert(d,k);
            const after=stateOf(d);
            remember(d.file+' · '+label+' 원본 복원',()=>{
              if (!docs.includes(d)) return false;
              restoreChange(d,before,after); cur=d; return true;
            });
          },'link'));
      }));
    const edit = button(d.edit ? '기본 정보 접기' : '기본 정보 수정', () => {
      d.edit = !d.edit;
      if (!d.edit && !blocked) d.quick = [];
      renderDetail();
      if (d.edit) focusOn('school')?.scrollIntoView({block:'nearest'}); else $('#editBase').focus({ preventScroll: true });
    }, 'link');
    edit.id = 'editBase';
    edit.setAttribute('aria-expanded', String(!!d.edit));
    edit.setAttribute('aria-controls', 'basicFields');
    const remove = button('목록에서 빼기', () => {
      const at = docs.indexOf(d);
      docs.splice(at, 1);
      remember(d.file + ' 제거', () => {
        if (docs.some(x => x.hash && x.hash === d.hash)) return false;
        docs.splice(at, 0, d); cur = d;
        return true;
      });
      touch();
      cur = desk.shown()[0] || null; tab = defaultTab(); recheck();
      say(undoRow('‘' + d.file + '’ 파일을 목록에서 뺐습니다.'));
    }, 'link subtle');
    const previous = docs.find(x=>x.id < d.id && sameApp(x,d));
    const links = el('div', { className: 'links basicLinks' },
      previous && button('이 파일을 수정본으로 적용',()=>replace(previous,d),'link'), button('원문 보기', () => reports.original(d), 'link'), remove);
    const status = Sheets.readiness(d);
    const prep = el('div', { className: 'prep' }, controls.sources, controls.manual, !office && controls.record);
    const assignment = office && el('div',{className:'assignment'},controls.record,
      Flow.progress(d)==='자료 보완 요청' && button('회신 접수 · 재검토',()=>{
        Records.log(d,'보완 회신 접수');
        review.change(d,'review','재검토');
      },'link'));
    controls.manual.append(el('p',{className:'hint'},status.submit ? '제출 준비 완료 · 최종 원본을 확인하세요. 후속 미기록 '+status.later.length+'건' :
      '제출 준비 전 확인 · ' + status.reasons.join(' / ')));
    controls.sources.querySelector('summary').append(' ', badge(status.submit ? '제출 준비 완료' : status.ready ? '검토용 취합 가능' : '취합 제외', status.ready ? 'pass' : 'check'));
    controls.sources.querySelector('summary').after(el('p', { className: 'hint readiness' },
      status.why.length ? status.why.join(' · ') : '검토용 취합에 포함됩니다. 자동 점검과 담당자 확인 항목도 확인하세요.'));
    if (hold && ['자료 대조', '엑셀 대조', '취합'].includes(hold.area)) priority.append(button('연결 자료와 취합 정보 확인', () => {
      controls.sources.open = true; controls.sources.scrollIntoView({ block: 'center' });
    }, 'link'));

    if (tab === 'diff' && !d.diff) tab = defaultTab();
    const checked = Sheets.checks(d);
    const urgent = Flow.has(d,'hold','fix','unread','check');
    const openChecks = () => $('#reviewMain [data-level=human]').click();
    const clean = tab==='todo' && !urgent && el('div',{className:'nextAction',tabIndex:-1},
      el('strong',{},'자동 점검에서 고칠 곳이 없습니다.'),
      checked.left.length ? button('직접 확인 '+checked.left.length+'건 남음 →',openChecks,'link') :
        button(status.submit?'제출 준비 완료 · 절차 보기':'제출 전 확인 →',()=>{
          const target=status.why.length?controls.sources:controls.manual;
          target.open=true; jump(target.firstChild);
        },'link'));
    const term = Flow.term(family(d),x.grade,x.sem);
    const overview = desk.gauge(d,term);
    overview.tabIndex=-1;
    const openPanel = panel => { panel.open=true; jump(panel.firstChild); };
    const flag = (text,level,action,title) => el('button',{type:'button',className:'tag t-'+level,title,on:{click:action}},text);
    const analysis=committee.panel(d,term);
    const flags = el('div',{className:'reviewFlags'},
      el('strong',{className:'ownHours'},(x.kind==='activity'?'이 활동 ':'이 과목 ')+(x.hours!=null?x.hours+'시간':'시수 미확인')),
      flag(term.total==null ? (term.paths?.length?'경로별 시수 확인':'학기 합산 보류') : '학기 '+term.total+'/'+term.target+'시간 · '+term.text,term.level==='empty'?'human':term.level,
        ()=>jump(overview),'시수 계산 보기'),
      flag(status.steps.length?'절차 '+status.steps.length+'건 남음':'절차 확인 완료',status.steps.length?'check':'pass',
        ()=>openPanel(controls.manual),'제출 전 절차와 후속 기록 보기'),
      flag('근거·연계표','human',()=>openPanel(analysis),'차시·성취수준과 학년군 표 보기'),
      flag(status.submit?'제출 준비 완료':status.ready?'제출 전 확인':'취합 제외 사유',status.submit?'pass':'human',
        ()=>openPanel(status.ready?controls.manual:controls.sources),status.reasons.join(' · ') || '제출 기록 보기'));
    const humanProgress = tab==='human' && el('div',{className:'humanProgress'},
      el('strong',{},'직접 확인 '+checked.done+'/'+checked.total+'건 · 남음 '+checked.left.length+'건'),
      el('progress',{value:checked.done,max:checked.total,'aria-label':'직접 확인 진행률'}),
      el('p',{className:'hint'},'내용을 직접 검토한 항목만 체크하세요. 자동 판정과 제출 전 필수 절차는 따로 관리합니다.'));
    const {head,stats,grid} = results.render(d,{office,tab,checked,clean,term,edit,reviewState,overview,flags,humanProgress,
      diff:tab==='diff' && el('div',{className:'revision'},compared(d))});
    const nav=desk.navigation(links);
    const extra=el('section',{className:'fileSettings','aria-label':'신청서 관리'},
      nav,links,assignment,prep);
    if (matchMedia('(max-width:760px)').matches) links.prepend(reviewState);
    const checkMenu=checks.menu(d,office);
    const showing=checkMenu && checks.isActive();
    const sheet=showing && checks.sheet(d);
    if(showing){
      grid.classList.add('sheetHidden');
      head.querySelector('.termLink')?.addEventListener('click',()=>{
        checks.reset();render();jump($('.gauge'));
      });
    }
    const nodes = [head,checkMenu,priority,fields,differences,sheet,stats,grid,analysis,extra];
    $('#reviewMain').replaceChildren(...nodes.flat().filter(Boolean));
    $('#reviewMain').tabIndex=-1;
    updateCount();
    for (const [index, control] of [...$('#reviewMain').querySelectorAll('select,input,summary,button')].entries()) {
      if (!control.dataset.focus) control.dataset.focus = control.getAttribute('aria-label') || 'detail-' + index;
    }
  }
  // 지난 파일과 비교한 결과
  function compared(d) {
    const c = d.diff, memo = (i) => (d.prev.marks[keyOf(i)]?.memo || '').trim();
    const old = (i) => el('div', { className: 'item' }, el('div', { className: 't' }, el('strong', {}, i.title)), i.detail && el('p', { className: 'd' }, i.detail), memo(i) && el('p', { className: 'm' }, `지난 내부 메모 · ${memo(i)}`));
    const sec = (cls, t, note, list, draw) => list.length > 0 && el('div', { className: 'area' }, el('h3', {}, el('span', { className: 'tag t-' + cls }, `${t} ${list.length}`)), note && el('p', { className: 'hint' }, note), list.map(draw));
    const none = !c.fixed.length && !c.left.length && !c.added.length && !c.unknown.length;
    const labels = { school: '학교', district: '관할', name: '이름', year: '학년도', grade: '학년', sem: '학기', hours: '운영 시수', subjects: '편성 교과', establishment: '설립 구분' };
    const changes = Object.entries(labels).flatMap(([k, title]) => {
      const old = String(d.prev.info[k] ?? ''), now = String(d.res.info[k] ?? '');
      return old === now ? [] : [el('li', {}, title + '　', el('del', {}, old || '미확인'), ' → ', el('b', {}, now || '미확인'))];
    });
    return [el('p', { className: 'sum' }, diffLine(d)), changes.length ? el('ul', { className: 'changedFields' }, changes) : '', el('p', { className: 'hint' }, `지난 파일: ${d.prev.file}`),
      sec('fix', '남음', '', c.left, (i) => card(d, i)), sec('check', '새로 생김', '', c.added, (i) => card(d, i)),
      sec('unread', '확인하지 못함', '새 파일에서 이 부분을 읽지 못해 고쳤는지 알 수 없습니다.', c.unknown, old), sec('pass', '고쳐짐', '새 파일에서 다시 나오지 않은 지적입니다.', c.fixed, old),
      none && el('p', { className: 'none' }, '지난번에도 이번에도 자동 점검에서 나온 지적이 없습니다.')].filter(Boolean);
  }
  // 펼침 상태는 화면에서만 사용하고 검토 기록에 저장하지 않는다.
  const openNotes = new WeakMap();
  // 원문 대조 창에서만 쓰는 위치와 메모 탭은 검토 기록과 분리한다.
  function showSource(d, items, start, select) {
    let index=start, changed=false;
    const active = document.activeElement;
    $('#modal').addEventListener('close',()=>{
      if (cur!==d || !docs.includes(d)) return;
      if (select && (changed || index!==start)) {
        select(index);
        $('.spotlight .refButton button')?.focus();
      } else if (changed) {
        const buttons=[...document.querySelectorAll('.refButton button')];
        const pos=buttons.indexOf(active);
        renderDetail();
        document.querySelectorAll('.refButton button')[pos]?.focus();
      }
    },{once:true});

    function load(n) {
      index=n;
      const i=items[index], s=st(d,i);
      const fields=i.kids || [i];
      const hours=fields.find(k=>k.id==='total') || fields.find(k=>k.alt!=null);
      const plan=review.linked(d,'plan');
      const lesson=review.linked(d,'lesson');
      const sheet = i.id==='scheduleSources' && i.where===plan?.file ? plan :
        i.area === '엑셀 대조' ? review.linked(d,i.id.startsWith('summary')?'summary':'plan') :
        i.area === '교육과정 편성표' && i.where?.startsWith(plan?.file+' ') ? plan :
        i.area === '체크리스트' ? review.linked(d,'checklist') :
        hours?.id==='total' ? (lesson?.doc.unit?.rows.length ? lesson : null) :
        /성취기준|평가계획|내용 체계|지도계획/.test(i.area) ? lesson : null;
      const move = step => load((index+step+items.length)%items.length);
      const nav=el('div',{className:'compareNav'},resultIcon('list'),el('strong',{},'점검 항목'),el('span',{},(index+1)+' / '+items.length),
        items.length>1 && ['이전 항목','다음 항목'].map((text,j)=>
          el('button',{type:'button','aria-label':text,title:text,on:{click:()=>move(j?1:-1)}},resultIcon(j?'right':'left',17))));
      const metric=(label,value,unit)=>el('div',{},el('span',{},label),el('b',{},value,el('small',{},unit)));
      const actual=d.res.info.hours;
      const pair=hours && actual!=null && el('div',{className:'pair'},
        metric('hours' in d.over?'수정한 운영 시수':'신청서 운영 시수',actual,'시간'),resultIcon('swap',23),
        metric(hours.id==='total'?'지도계획 마지막 차시':hours.src,hours.alt,hours.id==='total'?'차시':'시간'));
      const editor=el('div',{className:'compareEdit'});
      function edit(key) {
        const memo=key==='memo';
        const input=el('textarea',{rows:3,value:s[key] || '','aria-label':memo?'내부 메모':'학교 전달 문구',
          placeholder:memo?'검토자만 볼 메모를 적으세요.':'학교에 전달할 추가 의견을 적으세요.',
          on:{input:e=>{ s[key]=e.target.value; changed=true; touch(); if (!memo) renderOpinion(); }}});
        const tabs=el('div',{className:'noteTabs'},['message','memo'].map((k,j)=>el('button',{
          type:'button','aria-pressed':String(k===key),on:{click:()=>edit(k)?.focus()}},
          j===1 && resultIcon('lock',15),j===0?'학교 전달 문구':'내부 메모')));
        const request=!memo && i.level!=='human' ? el('label',{},el('input',{type:'checkbox',checked:s.request,
          on:{change:e=>{s.request=e.target.checked;s.set=true;changed=true;touch();}}}),'보완 요청서에 문구 추가') : null;
        editor.replaceChildren(tabs,input,request || el('p',{className:'hint'},memo?'내부 메모는 학교별 출력 문서에서 제외됩니다.':'선택하면 검토자 의견에 포함됩니다.'));
        return input;
      }
      const canPick=i.level!=='pass';
      if (canPick) edit('message');
      const finish = index+1<items.length ? button(['다음 항목',resultIcon('arrow')],()=>move(1),'main') :
        button('검토로 돌아가기',reports.close,'main');
      const foot=el('div',{className:'compareBottom'},canPick && el('label',{},
        el('input',{type:'checkbox',checked:s.use,on:{change:e=>changePick(d,i,e.target.checked)}}),'의견서에 넣기'),finish);
      const originals=(i.kids||[i]).filter(v=>v.originals).flatMap(v=>v.originals.map((line,j)=>{
        const other=v.originals[1-j];
        let a=0,b=0;
        while(a<line.length && line[a]===other[a])a++;
        while(b<line.length-a && b<other.length-a && line[line.length-1-b]===other[other.length-1-b])b++;
        const end=line.length-b;
        return el('p',{className:'sourceDiff'},el('b',{},j?v.sourceLabel:'성취기준 원문'),'　',line.slice(0,a),
          el('mark',{},line.slice(a,end)||'∅'),line.slice(end));
      }));
      const ref=el('section',{className:'ref'},nav,
        el('div',{className:'compareBody'},
          el('div',{className:'row'},badge(LV[i.level],i.level),el('span',{className:'hint'},i.area)),
          el('h3',{},i.title),pair,originals,i.detail && el('p',{},i.detail),i.how && el('p',{className:'how'},i.how),
          i.kids && el('details',{},el('summary',{},'함께 어긋난 곳 '+i.kids.length+'개'),el('ul',{},i.kids.map(k=>el('li',{},k.title)))),
          (i.where || i.basis) && el('p',{className:'basis'},resultIcon('book',17),[i.where,i.basis].filter(Boolean).join(' · ')),
          canPick && editor),foot);
      reports.original(d,i,sheet,ref);
    }
    load(index);
  }


  function card(d, i, source) {
    const s = st(d, i), box = el('input', { type: 'checkbox', checked: s.use });
    const memo = el(s.memo?.includes('\n')?'textarea':'input', { value:s.memo, placeholder:'덧붙일 말', 'aria-label':i.title+' 내부 메모',
      on:{input:e=>{ s.memo=e.target.value; touch(); }} });
    const message = el(s.message?.includes('\n')?'textarea':'input', { value:s.message, placeholder:'선택한 문서에만 포함', 'aria-label':i.title+' 학교 전달 문구',
      on:{input:e=>{ s.message=e.target.value; touch(); renderOpinion(); }} });
    const request = el('input', { type:'checkbox', checked:s.request,
      on:{change:e=>{ s.request=e.target.checked; s.set=true; touch(); }} });
    box.dataset.pick=d.items.indexOf(i);
    box.addEventListener('change', () => changePick(d,i,box.checked));
    const expanded=openNotes.get(s) || new Set();
    openNotes.set(s,expanded);
    function note(key,title,input,extra) {
      if (input.tagName==='INPUT') input.type='text';
      const status=el('small',{});
      const panel=el('details',{className:'noteField',open:expanded.has(key)},
        el('summary',{},title,status),input,extra);
      function refreshNote() {
        status.textContent=[key==='memo'?'비공개':s.request?'요청서 선택':'',input.value.trim() && '작성함'].filter(Boolean).join(' · ');
      }
      panel.ontoggle=()=>{ if (panel.isConnected) panel.open ? expanded.add(key) : expanded.delete(key); };
      input.addEventListener('input',()=>{
        refreshNote();
        const indicator=$('#issueIndex [aria-current=true] .noteIndicator');
        if (indicator) indicator.hidden=!(s.memo?.trim() || s.message?.trim());
      });
      if (extra) request.addEventListener('change',refreshNote);
      refreshNote();
      return panel;
    }
    return el('div', { className: 'item' },
      el('div', { className: source ? 'revisionLabel' : 't' }, !source && badge(LV[i.level],i.level), !source && el('strong', {}, i.title), tab !== 'diff' && d.diff && d.diff.added.includes(i) && el('span', { className: 'tag t-human' }, '새로 생김'), tab !== 'diff' && d.diff && d.diff.left.includes(i) && el('span', { className: 'tag t-human' }, '지난번에 이어 남음')),
      i.detail && el('p', { className: 'd' }, i.detail),
      i.how && el('p', { className: 'how' }, '→ ' + i.how),
      i.kids && el('details', {}, el('summary', {}, `함께 어긋난 곳 ${i.kids.length}`), el('ul', {}, i.kids.map((k) => el('li', {}, k.title + (k.detail ? ` (${k.detail})` : ''))))),
      !source && (i.where || i.basis) && el('p', { className: 'm' }, [i.where,i.basis].filter(Boolean).join(' · ')),
      el('div', { className: 'refButton' }, button([resultIcon('book',18),'원문과 근거 보기'],
        source || (()=>showSource(d,[i],0)), 'link')),
      i.level==='human' && el('label',{className:'humanCheck'},
        el('input',{type:'checkbox',checked:!!d.over.checked?.includes(i.id),'aria-label':i.title+' 직접 확인 완료',
          'data-focus':'human-'+i.id,on:{change:e=>{
            const ids=new Set(d.over.checked || []);
            if (e.target.checked) ids.add(i.id); else ids.delete(i.id);
            if(s.decision && !Sheets.joint(d,i)) s.decision.state=e.target.checked?'직접 확인':'미확인';
            d.over.checked=[...ids];
            Records.log(d,'직접 확인 '+(e.target.checked?'완료':'해제')+' · '+i.title);
            touch(); render(); focusOn('human-'+i.id);
          }}}),'직접 확인 완료'),
      i.level !== 'pass' && committee.action(d,i,message),
      i.level !== 'pass' && el('div', { className:'notes' },
        note('memo','내부 메모',memo),
        note('message','학교 전달 문구',message,i.level !== 'human' &&
          el('div',{className:'act'},el('label',{},request,'보완 요청서에 문구 추가'))),
        el('div',{className:'act'}, el('label',{},box,'의견서에 넣기'))));
  }

  const picked = (d, ls) => d.items.filter((i) => ls.includes(i.level) && st(d, i).use);
  const mark = (d, i) => (!d.diff ? '' : d.diff.left.includes(i) ? ' (지난번에 이어 남음)' : d.diff.added.includes(i) ? ' (새로 생김)' : '');
  // 의견서의 지적 하나
  function entry(n, i, memos, tail) {
    if (i.level === 'human') return [`${n}. ${i.title}${tail}`, ...memos.map((m) => `   - 의견: ${m}`)];
    return [`${n}. ${i.title}${tail}`,
      // 숫자 칸 지적은 어긋난 계산식이 곧 내용이다
      i.id === 'courseDup' ? '' : i.id === 'cell' ? `   - 내용: ${i.kids.map((k) => k.detail).join(' / ')}` : i.detail && `   - 내용: ${i.detail}`,
      i.where && `   - 위치: ${i.where}`, i.how && `   - 고칠 방향: ${i.how}`, i.basis && `   - 근거: ${i.basis}`, ...memos.map((m) => `   - 의견: ${m}`)].filter(Boolean);
  }
  const PART = [['수정이 필요한 곳', ['fix']], ['확인이 필요한 곳', ['check', 'unread', 'hold']], ['검토자 의견', ['human']]];
  // 신청서 하나의 본문. skip: 공통으로 따로 적은 지적
  function bodyOf(d, skip) {
    const L = [];
    if (d.diff) { const c = told(d); L.push('[지난 검토와 비교]', c.line, ...c.fixed.map((i) => `   - 고쳐짐: ${i.title}`), ...c.unknown.map((i) => `   - 확인하지 못함: ${i.title}`), ''); }
    for (const [t, ls] of PART) {
      const its = picked(d, ls).filter((i) => !skip || !skip.has(i)); if (!its.length) continue;
      L.push(`[${t}]`); its.forEach((i, n) => { const m = Sheets.joint(d,i) ? '' : st(d, i).message.trim(); L.push(...entry(n + 1, i, m ? [m] : [], mark(d, i))); }); L.push('');
    }
    const shared=Inspection.publicLines(d,'send');
    if(shared.length)L.push('[활동 개설 점검표]',...shared,'');
    if (!shared.length && !picked(d, ['fix', 'check', 'unread', 'hold', 'human']).length) L.push(any(d) ? '의견서에 넣은 항목이 없습니다.' : '자동 점검에서 찾은 수정 사항이 없습니다.');
    else if (skip && skip.size && !L.length) L.push('위의 공통 사항 말고는 없습니다.');
    return L.join('\n').trim();
  }
  const any = (d) => count(d, 'fix') + count(d, 'check') + count(d, 'unread') + count(d, 'hold') > 0;
  // 의견서에는 지난 의견서에 넣었던 지적과 이번에 넣은 지적만 센다
  function told(d) {
    const sent = (i) => { const m = d.prev.marks[keyOf(i)]; return m ? m.use : i.level === 'fix'; }, use = (i) => st(d, i).use, c = d.diff;
    const r = { fixed: c.fixed.filter(sent), unknown: c.unknown.filter(sent) };
    r.line = `고쳐진 곳 ${r.fixed.length}건, 남은 곳 ${c.left.filter(use).length}건, 새로 생긴 곳 ${c.added.filter(use).length}건${r.unknown.length ? `, 확인하지 못한 곳 ${r.unknown.length}건` : ''}`; return r;
  }
  const titleOf = (d) => `${label(d)} 「${d.res.info.name || '이름 미확인'}」 ${Policy.kinds[d.res.info.kind]} 신청서 검토 의견`;
  const opinionText = (d) => `${titleOf(d)}\n\n${bodyOf(d)}\n`;
  // 같은 학교 신청서를 학년 순으로. 학교를 모르면 묶지 않는다.
  const family = (d) => (groupKey(d) ? docs.filter((x) => groupKey(x) === groupKey(d)).sort((a, b) => (a.res.info.grade || 9) - (b.res.info.grade || 9)) : [d]);
  function schoolText(list) {
    const nm = (d) => `${[d.res.info.grade && d.res.info.grade + '학년', d.res.info.sem && d.res.info.sem + '학기', Policy.kinds[d.res.info.kind]].filter(Boolean).join(' ')} 「${d.res.info.name || '이름 미확인'}」`;
    const L = [`${list[0].res.info.district} ${list[0].res.info.school} ${list[0].res.info.year}학년도 학교자율시간 신청서 검토 의견`, '', '[한눈에 보기]'];
    for (const d of list) L.push(` - ${nm(d)}: ` + ([['수정 필요', ['fix']], ['확인 필요', ['check', 'unread', 'hold']]].map(([t, ls]) => [t, picked(d, ls).length]).filter((x) => x[1]).map(([t, n]) => `${t} ${n}건`).join(', ') || (any(d) ? '의견서에 넣은 항목 없음' : '지적 없음')) + (d.diff ? ` (지난 검토와 비교: ${told(d).line})` : ''));
    L.push('');
    // 여러 학년에서 내용까지 똑같은 지적은 한 번만 적는다. 직접 고쳐 쓴 의견서는 그대로 싣는다.
    const free = list.filter((d) => d.draft === undefined), seen = new Map(), skip = new Set();
    for (const d of free) for (const i of picked(d, ['fix', 'check', 'unread', 'hold'])) { const k = [i.id, i.title, i.detail, i.how, (i.kids || []).map((x) => x.detail).join()].join('|'); seen.set(k, (seen.get(k) || []).concat([[d, i]])); }
    const common = [...seen.values()].filter((v) => new Set(v.map(([d]) => d)).size > 1);
    if (common.length) {
      L.push('■ 여러 신청서에 똑같이 있는 곳');
      common.forEach((v, n) => { v.forEach(([, i]) => skip.add(i)); L.push(...entry(n + 1, v[0][1], [...new Set(v.map(([d, i]) => (Sheets.joint(d,i)?'':st(d, i).message.trim())).filter(Boolean))], ` (${v.map(([d]) => (d.res.info.grade ? d.res.info.grade + '학년' : d.res.info.name)).join(', ')})`)); });
      L.push('');
    }
    for (const d of list) L.push(`■ ${nm(d)}`, d.draft === undefined ? bodyOf(d, new Set(picked(d, ['fix', 'check', 'unread', 'hold']).filter((i) => skip.has(i)))) : d.draft.replace(titleOf(d), '').trim(), '');
    return L.join('\n').trim() + '\n';
  }
  function diffLine(d) {
    const c = d.diff; return `지난번 ${c.fixed.length + c.unknown.length + c.was}건 중 고쳐짐 ${c.fixed.length}건, 남음 ${c.was}건${c.unknown.length ? `, 확인하지 못함 ${c.unknown.length}건` : ''} / 새로 생김 ${c.added.length}건`;
  }

  // 의견서 칸: 신청서 하나(one) 또는 학교 전체(all). 직접 고친 글은 그때의 자동 글(base)과 함께 보관해 뒤에 결과가 바뀌면 알린다.
  const allOn = () => view === 'all' && family(cur).length > 1;
  const auto = () => (allOn() ? schoolText(family(cur)) : opinionText(cur));
  const draftOf = () => (allOn() ? school.get(groupKey(cur)) : cur.draft === undefined ? undefined : { text: cur.draft, base: cur.base });
  function updateCount() {
    const element=$('#pickedCount');
    if (element) element.textContent=cur.items.filter(i=>i.level!=='pass' && st(cur,i).use).length+'건';
  }
  function renderOpinion() {
    updateCount();
    const fam = family(cur), dr = draftOf(), base = auto();
    const scope=allOn()?fam:[cur], held=scope.filter(Flow.blocked).length, finished=scope.filter(d=>Flow.progress(d)==='검토 완료' && !Flow.blocked(d)).length;
    $('#opState').replaceChildren(badge(held ? '판정 보류 '+held+'건 · 초안' : allOn() ? '담당자 검토 완료 '+finished+'/'+scope.length : Flow.progress(cur), held?'hold':'human'),
      badge(scope.every(d=>Sheets.readiness(d).submit) ? '제출 준비 완료' : '제출 전 확인','human'));
    $('#scope').hidden = fam.length < 2;
    $('#scope').replaceChildren(...[['one', '이 신청서'], ['all', `학교 전체 ${fam.length}개`]].map(([k, t]) => el('button', { type: 'button', 'aria-pressed': String((allOn() ? 'all' : 'one') === k), on: { click: () => { view = k; renderOpinion(); } } }, t)));
    $('#opinion').value = dr ? dr.text : base;
    $('#edited').hidden = !dr; if (dr) hint(dr.base !== base);
    const old = allOn() ? fam.filter((d) => d.draft !== undefined && d.base !== opinionText(d)) : [];
    $('#oldpart').hidden = !old.length; $('#oldpart').textContent = `${old.map((d) => (d.res.info.grade ? d.res.info.grade + '학년' : d.res.info.name)).join(', ')} 의견서는 직접 고친 뒤에 점검 결과가 바뀌었습니다. ‘이 신청서’에서 확인해 주세요.`;
    $('#paper').textContent = $('#opinion').value;
  }
  function hint(stale) { $('#edited').classList.toggle('stale', stale); $('#editedText').textContent = stale ? '직접 고친 뒤에 점검 결과가 바뀌었습니다. 아래 글에는 반영되지 않았습니다. ' : '직접 고친 내용이 있어 자동으로 바뀌지 않습니다. '; }

  $('#opinion').addEventListener('input', () => {
    const text = $('#opinion').value, had = draftOf(), base = had ? had.base : auto();
    touch();
    if (allOn()) school.set(groupKey(cur), { text, base }); else { cur.draft = text; cur.base = base; }
    $('#edited').hidden = false; hint(base !== auto()); $('#paper').textContent = text;
  });
  $('#regen').addEventListener('click', () => {
    const dr = draftOf(), d = cur, key = allOn() && groupKey(d);
    if (!dr || !confirm('직접 쓴 내용을 자동 의견서로 바꾸시겠습니까? 최근 작업에서 복구할 수 있습니다.')) return;
    remember('의견서 다시 만들기 · ' + d.file, () => {
      if (!docs.includes(d) || (key && key !== groupKey(d))) return false;
      if ((key ? school.has(key) : d.draft !== undefined) && !confirm('기존 초안으로 복구하면 지금 편집한 내용이 바뀝니다. 계속할까요?')) return false;
      if (key) school.set(key,dr); else Object.assign(d,{draft:dr.text, base:dr.base});
      cur = d; return true;
    });
    if (key) school.delete(key); else { delete d.draft; delete d.base; }
    renderOpinion(); touch(); say(undoRow('자동 의견서로 바꿨습니다.'));
  });
  createLetters({ el, reports, docs, desk, school, opinionText, schoolText, current:()=>cur, labels:LV, diffLine, keyOf });
  function confirmOpinion() {
    const stale = draftOf() && draftOf().base !== auto() || !$('#oldpart').hidden;
    return !stale || confirm('판정 변경이 반영되지 않은 초안입니다. 현재 문안을 확인했습니까?');
  }
  $('#copy').addEventListener('click', async () => {
    if (!confirmOpinion()) return;
    const t = $('#opinion');
    try { await navigator.clipboard.writeText(t.value); } catch {
      t.focus(); t.select();
      try {
        if (!document.execCommand('copy')) throw Error();
      } catch { return notify('복사를 허용하지 않았습니다. 선택된 글을 직접 복사하세요.'); }
    }
    say(allOn() ? '학교 전체 의견서를 복사했습니다.' : '검토 의견서를 복사했습니다.');
    const b = $('#copy'); b.textContent = '복사했습니다'; clearTimeout(b.wait); b.wait = setTimeout(() => { b.textContent = '복사'; }, 1800);
  });
  $('#moreTools').onclick = (e) => {
    const b = e.currentTarget;
    const open = b.getAttribute('aria-expanded') !== 'true';
    b.setAttribute('aria-expanded', String(open));
    if (!document.body.classList.contains('results')) return;
    document.body.classList.toggle('tools-open',open);
    if (open) {
      $('#fileTools').scrollIntoView({block:'start'});
      $('#file').focus({preventScroll:true});
    }
  };
  const vault=createVault({el,docs,sheets,reports,notify,version:'2027학년도 v15',snapshot:()=>Records.snapshot(docs,sheets,school),restore:restoreRecord,
    onDownload(current) {
      if (current) dirty=false;
      savedAt=new Date().toLocaleTimeString('ko-KR');
      showState(); say('기록 저장을 요청했습니다. 내려받은 파일을 확인하고 원본과 함께 보관하세요.');
    }});
  $('#save').onclick = vault.save;
  $('#restore').onclick = () => $('#recordFile').click();
  $('#recordFile').onchange = async e => {
    const file=e.target.files[0];
    e.target.value='';
    if (!file || busy) return;
    try {
      if (file.size>Vault.max) throw Error('검토 기록의 크기가 32MB를 넘습니다. 작은 기록 파일을 선택하세요.');
      vault.unlock(await file.text());
    } catch (error) { say({bad:error.message || '기록을 불러오지 못했습니다.'}); }
  };
  function restoreRecord(text) {
    try {
      const plan = Records.plan(text, docs, sheets);
      const pending = plan.accepted.filter((a) => a.missing).length;
      const act = button('일치하는 기록 적용', () => {
        const previous = plan.accepted.map(({d})=>({d,before:stateOf(d)}));
        const keys = new Set(plan.accepted.flatMap(a => [groupKey(a.d), Policy.schoolKey(a.info)]).filter(Boolean));
        const oldDrafts = new Map(school), oldAgenda=docs.agenda;
        if(plan.agenda)docs.agenda=plan.agenda;
        for (const k of keys) school.delete(k);
        for (const a of plan.accepted) {
          Object.assign(a.d, a.values);
          delete a.d.quick; delete a.d.edit;
        }
        for (const [k, v] of plan.drafts) school.set(k, v);
        desk.clear();
        cur = plan.accepted[0].d;
        tab = cur.prev ? 'diff' : defaultTab(); view = 'one';
        reports.close();
        recheck(new Map(plan.accepted.map((a) => [a.d, a.issues])));
        for (const a of previous) a.after = stateOf(a.d);
        remember('검토 기록 적용', () => {
          if (previous.some(a => !docs.includes(a.d))) return false;
          if (docs.agenda===plan.agenda) docs.agenda=oldAgenda;
          for (const a of previous) restoreChange(a.d, a.before, a.after);
          for (const k of keys) if (sameState(school.get(k),plan.drafts.get(k))) {
            if (oldDrafts.has(k)) school.set(k,oldDrafts.get(k)); else school.delete(k);
          }
          return true;
        });
        touch();
        say(undoRow('검토 기록 ' + plan.accepted.length + '건을 적용했습니다. 제외 ' + plan.skipped.length + '건 · 대조 자료 재연결 ' + pending + '건'));
      }, 'main');
      act.disabled = !plan.accepted.length;
      reports.show('검토 기록 불러오기',
        el('h3', {}, '원본 일치 ' + plan.accepted.length + '건 · 제외 ' + plan.skipped.length + '건'),
        el('p', { className: 'hint' }, '원본 내용과 신청서 식별 정보를 대조했습니다. 일치한 건의 보정값·의견·확인 기록을 바꿉니다. 해당 학교의 전체 초안은 복원본에 없으면 지워지며 최근 작업에서 복구할 수 있습니다.'),
        plan.legacy && el('p',{className:'multi'},'이전 버전 메모는 내부 메모로 복원합니다. 직접 작성한 의견서는 그대로 유지하므로 배부 전 본문을 확인하세요.'),
        plan.accepted.some(a=>a.values.prev) && el('p',{className:'hint'},'직전 수정본 비교 요약 '+plan.accepted.filter(a=>a.values.prev).length+'건을 함께 복원합니다.'),
        plan.skipped.length > 0 && el('p', { className: 'bad' }, '원본이 다르거나 없거나 중복된 파일　' + plan.skipped.join(', ')),
        pending > 0 && el('p', {}, pending + '건은 연결 원본을 다시 선택해야 합니다.'),
        plan.draftsSkipped > 0 && el('p', {}, '구성 파일이 다른 학교 전체 의견서 ' + plan.draftsSkipped + '개는 적용하지 않습니다.'),
        el('ul', { className: 'scroll' }, plan.accepted.map((a) => el('li', {}, a.d.file + ' · ' + (a.info.school || '학교 미확인') + ' · ' + (a.info.name || '이름 미확인')))),
        el('div', { className: 'modalActions' }, button('돌아가기', reports.close), act));
    } catch (error) { reports.close(); say({ bad: error.message || '검토 기록을 읽지 못했습니다. 원본 파일을 확인하세요.' }); }
  }
  $('#print').addEventListener('click', () => { if (confirmOpinion()) window.print(); });
  $('#quickGuide').onclick = () => reports.show('사용 안내',
    el('ol', { className:'startGuide' },
      el('li', {}, el('strong', {}, '업무 선택'), el('p', {}, '한 학교의 신청서를 검토할 때는 학교용을, 여러 학교의 진행 상황과 출력 대상을 비교할 때는 교육지원청용을 선택하세요.')),
      el('li', {}, el('strong', {}, '신청서와 자료 선택'), el('p', {}, '한글 신청서(HWP·HWPX)를 선택하거나 화면에 끌어 놓으세요. 여러 파일을 한 번에 넣을 수 있습니다. 시수 편성표와 취합표(XLSX)는 나중에 추가해도 됩니다.')),
      el('li', {}, el('strong', {}, '원문 대조'), el('p', {}, '파일별로 학교명과 관할, 운영 학년도, 학년·학기를 확인하세요. 학교가 확인되지 않은 신청서는 따로 점검합니다. 판정별 건수를 누르고 ‘원문과 근거 보기’에서 신청서와 점검 내용을 대조하세요.')),
      el('li', {}, el('strong', {}, '의견서 작성'), el('p', {}, '전달할 지적은 ‘의견서에 넣기’를 선택하세요. 내부 메모는 학교별 출력에서 제외됩니다. 교육지원청용에서 목록의 체크 상자는 출력할 신청서를 선택합니다.')),
      el('li', {}, el('strong', {}, '검토 기록 저장'), el('p', {}, '창을 닫거나 새로고침하기 전에 ‘기록 저장’을 누르세요. 원본 파일도 함께 보관해야 다음에 검토를 이어갈 수 있습니다. 휴대폰의 교육지원청용 화면에서는 ‘…’를 눌러 저장 도구를 여세요.'))),
    el('p', { className:'hint' }, '파일은 이 기기에서만 읽습니다. 검토 결과는 참고 자료이며 최종 판단은 검토자가 합니다.'));

  // 새 창에선 원본을 먼저 읽고 기존 대조·복원 절차를 그대로 사용한다.
  function resumeFromFiles() {
    const originals = el('input', { type:'file', accept:$('#file').accept, multiple:true, hidden:true });
    originals.onchange = async () => {
      if (!originals.files.length || busy) return;
      reports.close();
      await addFiles(originals.files);
      if (!docs.length || paused || $('#modal').open || $('#status .bad')) return;
      reports.show('검토 기록 선택',
        el('p', {}, '신청서 ' + docs.length + '건을 읽었습니다. 저장한 기록을 선택하고 원본이 일치하는지 확인하세요.'),
        el('div', { className:'modalActions' },
          !$('#recovery').hidden && button('이 기기의 임시 기록', () => $('#recoveryManage').click()),
          button('기록 불러오기', () => { reports.close(); $('#restore').click(); }, 'main')));
    };
    reports.show('검토 이어가기',
      el('h3', {}, '먼저 원본 신청서를 선택하세요.'),
      el('p', {}, '지난번에 검토한 한글 신청서와 대조 자료를 함께 선택한 다음, ‘기록 불러오기’에서 저장한 JSON 파일을 여세요.'),
      el('p', { className:'hint' }, '암호화 임시 저장을 사용했다면 원본을 연 뒤 같은 기기와 브라우저에서 ‘복원·삭제’를 눌러 임시 기록을 복원할 수 있습니다.'),
      originals, el('div', { className:'modalActions' },
        history.length > 0 && button('최근 작업', () => $('#history').click()),
        button('원본 선택', () => originals.click(), 'main')));
  }
  $('#home').addEventListener('click', (e) => {
    e.preventDefault();
    if (busy) return notify('파일을 다 읽은 뒤에 첫 화면으로 이동할 수 있습니다.');
    const alreadyHome = !$('#welcome').hidden;
    desk.listOpen(false);
    drawer(false);
    paused = true;
    syncScreen();
    window.scrollTo(0, 0);
    $(paused ? '#resumeReview' : '#file').focus({ preventScroll: true });
    notify(alreadyHome ? '현재 첫 화면입니다.' : '');
  });
  $('#resumeReview').addEventListener('click', () => {
    if (busy) return notify('파일을 다 읽은 뒤에 검토를 이어갈 수 있습니다.');
    if (!paused) return resumeFromFiles();
    paused = false;
    syncScreen();
    notify('');
    window.scrollTo(0, 0);
    $(docs.length ? '#detail' : '#file').focus({ preventScroll: true });
  });
  function resetAll() {
    if (busy) return notify('파일을 다 읽은 뒤에 목록을 비울 수 있습니다.');
    const n = docs.length;
    const removed = docs.slice(), materials = sheets.slice(), drafts = new Map(school), active = cur, agenda=docs.agenda;
    remember('모두 비우기 · 신청서 ' + n + '건', () => {
      if (docs.some(d=>removed.some(r=>d.hash && d.hash===r.hash)) || sheets.some(s=>materials.some(r=>s.hash===r.hash && s.name===r.name))) return false;
      docs.agenda ||= agenda;
      docs.unshift(...removed); sheets.unshift(...materials);
      for (const [k,v] of drafts) if (!school.has(k)) school.set(k,v);
      cur = active; return true;
    });
    delete docs.agenda;
    docs.length = 0; sheets.length = 0; cur = null; school.clear();
    dirty = false; savedAt=''; showState(); scheduleBackup();
    render();
    notify('');
    say(undoRow(`신청서 ${n}개와 대조 자료를 비웠습니다.`));
  }
  $('#reset').onclick = $('#clearReview').onclick = () => vault.beforeClear(resetAll);
  $('#file').addEventListener('change', (e) => { addFiles(e.target.files); e.target.value = ''; });
  // 좁은 화면에서는 의견서를 옆에서 여닫는다
  function drawer(on, focus) {
    document.body.classList.toggle('op-open', on);
    if (on) { $('#side').setAttribute('role','dialog'); $('#side').setAttribute('aria-modal','true'); }
    else { $('#side').removeAttribute('role'); $('#side').removeAttribute('aria-modal'); }
    $('#openop').setAttribute('aria-expanded',String(on));
    if (focus) {
      const back = opinionOpener?.getClientRects().length ? opinionOpener : $('#showOpinion') || $('#openop');
      (on ? $('#opinion') : back).focus();
    }
  }
  window.addEventListener('keydown',e=>{
    if (e.key!=='Tab' || $('#modal').open) return;
    const panel=$('body.op-open #side') || $('body.list-open #rail');
    if (!panel) return;
    const items=[...panel.querySelectorAll('button,input,select,textarea,summary,[tabindex="0"]')].filter(n=>!n.disabled && n.getClientRects().length);
    const i=items.indexOf(document.activeElement);
    if (items.length && (i<0 || (e.shiftKey ? i===0 : i===items.length-1))) {
      e.preventDefault(); items[e.shiftKey?items.length-1:0].focus();
    }
  });
  matchMedia('(max-width:760px)').addEventListener('change', e=>{
    if (!e.matches) desk.listOpen(false);
    const state=$('#reviewMain .reviewState');
    if (!state) return;
    if (e.matches) $('#reviewMain .basicLinks').prepend(state);
    else $('#reviewMain .resultName').append(state);
  });
  matchMedia('(max-width:1250px)').addEventListener('change', e=>{
    if (!e.matches) drawer(false);
    $('#reviewPane').classList.remove('showOpinion');
    if (cur && docs.includes(cur)) renderDetail();
  });
  // 가상 키보드가 열렸을 때만 고정 메뉴를 접고 입력 위치를 보이게 한다.
  function keyboard() {
    const field=document.activeElement;
    const open=window.visualViewport && innerHeight-visualViewport.height>140 &&
      visualViewport.scale===1 && field?.matches('input:not([type=checkbox]),textarea');
    document.body.classList.toggle('keyboard-open',!!open);
    if (open) field.scrollIntoView({block:'nearest'});
  }
  window.visualViewport?.addEventListener('resize',keyboard);
  document.addEventListener('focusin',keyboard);
  $('#openop').addEventListener('click', openOpinion);
  $('#closeop').addEventListener('click', () => {
    $('#reviewPane').classList.remove('showOpinion');
    drawer(false,true);
  });
  window.addEventListener('keydown', (e) => { if (e.key !== 'Escape' || $('#modal').open) return; if (document.body.classList.contains('op-open')) drawer(false, true); else if (document.body.classList.contains('list-open')) { desk.listOpen(false); $('#toggleList').focus(); } });
  const drop = $('#drop'); let depth = 0;
  window.addEventListener('dragenter', (e) => { e.preventDefault(); depth++; drop.classList.add('over'); });
  window.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; drop.classList.remove('over'); } });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => { e.preventDefault(); depth = 0; drop.classList.remove('over'); addFiles(e.dataTransfer.files); });
  function scheduleBackup() { vault.schedule(); }
  window.addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = true; } });
  syncScreen();
})();
