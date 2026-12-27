(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const LV = { fix: '수정 필요', check: '확인 필요', unread: '읽지 못함', hold: '판정 보류', human: '직접 확인', pass: '통과' };
  const docs = [], sheets = []; let cur = null, tab = 'todo', order = 'level', view = 'one', seq = 0, undo = null;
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
  // 지우거나 바꾸기 전 상태를 하나 남겨 두고 되돌린다
  function snap() {
    const savedSheets = sheets.slice();
    const savedIssues = new Map(docs.map((d) => [d, Records.issues(d.items)]));
    const list = docs.map((d) => ({ d, marks: structuredClone(d.marks), over: { ...d.over }, draft: d.draft, base: d.base })), was = cur, sch = new Map(school);
    return () => {
      docs.splice(0, docs.length, ...list.map(({ d, marks, over, draft, base }) => { d.marks = marks; d.over = over; if (draft === undefined) { delete d.draft; delete d.base; } else Object.assign(d, { draft, base }); return d; }));
      sheets.splice(0, sheets.length, ...savedSheets);
      school.clear(); sch.forEach((v, k) => school.set(k, v));
      cur = was || desk.shown()[0] || null; undo = null; recheck(savedIssues); say('되돌렸습니다.');
    };
  }
  const undoRow = (text) => ({ text, act: ['되돌리기', () => undo && undo()] });
  const keyOf = (i) => i.id + '|' + i.title;
  const st = (d, i) => (d.marks[keyOf(i)] ||= { use: i.level === 'fix', memo: '' });
  const groupKey = (d) => Policy.schoolKey(d.res.info);
  const label = (d) => {
    const x = d.res.info;
    return [x.district, x.school || '학교 미확인', x.year && x.year + '학년도', x.grade && x.grade + '학년', x.sem && x.sem + '학기'].filter(Boolean).join(' ');
  };
  const reports = createReports({ el, docs, say });
  const desk = createDesk({ el, docs, reports, notify, current: () => cur,
    choose(d) {
      if (cur !== d) { tab = d?.diff ? 'diff' : 'todo'; view = 'one'; }
      cur = d; render();
    },
  });
  const review = createReview({ el, docs, sheets, recheck: (changed) => recheck(undefined, changed),
    removeSheet(s) {
      undo = snap();
      sheets.splice(sheets.indexOf(s), 1);
      for (const d of docs) for (const key of ['plan', 'summary']) if (d.over[key] === s.id) {
        delete d.over[key];
        if (d.over.review === '검토 완료') d.over.review = '재검토';
      }
      recheck(); say(undoRow('대조 자료를 뺐습니다.'));
    },
  });
  let busy = false, paused = false;
  async function addFiles(list) {
    const files = [...list]; if (!files.length) return;
    if ($('#modal').open) return;
    if (busy) return say('먼저 넣은 파일을 다 읽은 뒤 다시 선택하세요.');
    notify('');
    busy = true;
    try {
      say(`${files.length}개 파일을 읽는 중입니다…`);
      const bad = [], added = [], swapped = [], before = snap(), sheetCount = sheets.length; let first = null;
      for (const f of files) {
        try {
          const bytes = await f.arrayBuffer(), hash = await Records.fingerprint(bytes);
          if (/\.xlsx$/i.test(f.name)) {
            const data = await Sheets.load(bytes);
            for (const s of data) sheets.push({ ...s, id: ++seq, hash, file: f.name });
            continue;
          }
          const doc = Extract.extract(await HwpReader.read(bytes));
          if (doc.isGuide) throw new HwpReader.ReadError('안내 문서입니다. 학교에서 작성한 신청서를 넣으세요.');
          if (!doc.form1 && !doc.unit?.rows.length && !doc.eval?.length && !doc.isSubjectForm) {
            if (!doc.schedule) throw new HwpReader.ReadError('신청서나 편성표의 항목을 찾지 못했습니다. 파일을 확인하세요.');
            sheets.push({ id: ++seq, hash, type: 'hwp', name: '한글 편성표', file: f.name, schedule: doc.schedule,
              school: doc.school, district: doc.district, conflict: doc.schoolConflict });
            continue;
          }
          const d = { id: ++seq, hash, file: f.name, doc, over: {}, marks: {} };
          d.res = Rules.check(doc, {});
          // 파일 이름, 학교, 학년이 모두 같으면 수정본으로 보고 바꾼다. 이름만 같은 다른 학교 파일은 따로 둔다.
          const old = docs.find((x) => !added.includes(x) && x.file === f.name && sameApp(x, d));
          if (old) { replace(old, d); swapped.push(d); } else docs.push(d);
          added.push(d);
          first ||= d;
        } catch (e) {
          bad.push(`${f.name}: ${e instanceof HwpReader.ReadError || /\.xlsx$/i.test(f.name) && e.message.startsWith('참고1') ? e.message : '읽는 중 문제가 생겼습니다. 원본 프로그램에서 다시 저장한 뒤 넣어 주세요.'}`);
          if (!(e instanceof HwpReader.ReadError)) console.error(e);
        }
      }
      if (first || sheets.length > sheetCount) paused = false;
      if (first) { view = 'one'; cur = first; tab = first.prev ? 'diff' : 'todo'; }
      recheck(undefined, null, !!first);
      const n = added.length;
      undo = swapped.length ? before : null;
      const twins = added.filter((d) => !swapped.includes(d)).map((d) => [d, docs.find((x) => !added.includes(x) && sameApp(x, d))]).filter((t) => t[1]);
      if (first && !desk.shown().includes(first)) notify('현재 필터로 가려진 파일이 있습니다. ‘필터 초기화’를 누르면 전체를 볼 수 있습니다.');
      say(n ? `${n}개 신청서를 점검했습니다.` : '', sheets.length > sheetCount && `대조 자료 ${sheets.length - sheetCount}개 시트를 읽었습니다.`, ...bad.map((b) => ({ bad: b })),
        swapped.length && undoRow(`${swapped.length}개는 같은 신청서의 새 파일로 바꾸고 의견을 이어받았습니다.${lost(swapped)}`),
        ...twins.map(([d, x]) => ({ text: `‘${d.file}’ 파일은 이미 넣은 ‘${x.file}’ 파일과 학교, 학년도, 학년, 학기와 이름이 같습니다.`, act: ['수정본으로 바꾸기', () => {
          if (!docs.includes(d) || !docs.includes(x) || !sameApp(x, d)) return say('학교, 학년도, 학년, 학기와 이름이 같은 신청서만 수정본으로 바꿀 수 있습니다.');
          undo = snap(); docs.splice(docs.indexOf(d), 1); replace(x, d); cur = d; tab = 'diff'; recheck(); say(undoRow(`수정본으로 바꾸고 의견을 이어받았습니다.${lost([d])}`));
        }] })));
    } finally { busy = false; }
  }
  // 수정본의 의견은 학교·학년도·학년·학기·구분·이름이 모두 같을 때만 이어받는다.
  function sameApp(a, b) {
    const x = a.res.info, y = b.res.info, name = (i) => (i.name || '').replace(/\s/g, '');
    return !!groupKey(a) && groupKey(a) === groupKey(b) && x.kind === y.kind && !!x.grade && x.grade === y.grade &&
      !!x.sem && x.sem === y.sem && Policy.hasName(x.name) && name(x) === name(y);
  }
  function replace(old, d) {
    d.marks = structuredClone(old.marks); if (old.draft !== undefined) Object.assign(d, { draft: old.draft, base: old.base });
    d.prev = { file: old.file, info: old.res.info, items: old.items, marks: old.marks, typed: Object.keys(old.over).length > 0 };   // 지난 결과와 비교하려고 남겨 둔다
    docs.splice(docs.indexOf(old), 1, d);
  }
  const lost = (list) => (list.some((d) => d.prev.typed) ? ' 지난번에 직접 고친 값은 새 파일에서 읽은 값으로 돌아갔습니다.' : '');

  function recheck(restored, changed, respectFilters = false) {
    // 하나의 입력을 변경한 경우 그 원본만 다시 분석하고 학교별 비교는 전체에 반영한다.
    for (const d of changed ? [changed] : docs) d.res = Rules.check(d.doc, d.over);
    const x = Rules.cross(docs.map((d) => ({ ...d.res.info, file: d.file })));
    docs.forEach((d, i) => {
      const drop = new Set(x[i].map((a) => a.clears).filter(Boolean));
      if (x[i].some((a) => a.id === 'xsum' && a.level !== 'pass')) drop.add('ok3');
      const extra = review.check(d, d.over.plan ? family(d) : [d]);
      if (!d.doc.schedule && review.linked(d, 'plan')) drop.add('sch');
      const human = d.res.info.kind === 'activity' ? Rules.HUMAN : Rules.HUMAN.map((a) => ({
        ...a, basis: '지침 11~14쪽 및 서식4·7', detail: a.detail.replace('이 활동', '이 과목'),
      }));
      const previous = d.items;
      d.items = [...d.res.items.filter((a) => !drop.has(a.id)), ...x[i], ...extra, ...human];
      if (d.over.review === '검토 완료') {
        const before = restored?.get(d) ?? (previous && Records.issues(previous));
        if (Flow.blocked(d) || before !== undefined && before !== Records.issues(d.items)) d.over.review = '재검토';
      }
      if (d.prev) { d.diff = Rules.compare(d.prev.items, d.items); }
    });
    if (respectFilters && !desk.shown().includes(cur)) {
      cur = desk.shown()[0] || null;
      tab = 'todo';
    }
    render();
  }
  const count = (d, l) => d.items.filter((i) => i.level === l).length;
  const button = (name, click, className = '') => el('button', { type: 'button', className, on: { click } }, name);
  const badge = (name, level) => el('span', { className: 'tag t-' + level }, name);

  // 입력 종료와 다음 버튼 클릭 사이에 대상 요소가 바뀌지 않도록 한다.
  let pointer = false, pending = false;
  document.addEventListener('pointerdown', () => { pointer = document.activeElement?.matches('#detail input[type=text]'); }, true);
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
  // 첫 화면으로 오갈 때는 검토 중인 입력칸과 목록을 다시 만들지 않는다.
  function syncScreen() {
    const loaded = docs.length > 0 || sheets.length > 0;
    if (!loaded) paused = false;
    const started = loaded && !paused;
    $('#intro').hidden = $('#welcome').hidden = started;
    $('#status').hidden = paused && !$('#status .bad');
    $('#resumeBar').hidden = !paused;
    $('.resume').hidden = paused;
    if (paused) $('#reviewCount').textContent = `검토 중인 신청서 ${docs.length}건 · 대조 자료 ${sheets.length}개`;
    $('#drop b').textContent = paused ? '파일 추가' : '파일 선택';
    document.body.classList.toggle('has', started);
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
    for (const n of ['#save', '#restore', '.exports']) $(n).hidden = !on;
    $('#side').hidden = $('#openop').hidden = !cur;
    if (!on || !cur) {
      drawer(false);
      $('#paper').textContent = $('#opinion').value = '';
      if (!on) $('#files').replaceChildren();
      $('#detail').replaceChildren(el('div', { className: 'none' }, '표시할 신청서가 없습니다. ',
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
        const list = Extract.SUBJECTS.filter((sub) => s.includes(sub));
        return !s || list.length ? list : undefined;
      }),
      kind: controls.basic[1],
    };
    const [state, level] = Flow.state(d);
    const hold = d.items.find((i) => i.level === 'hold');
    const head = el('div', { className: 'head' },
      el('div', {}, el('div', { className: 'row' }, el('h2', {}, x.name || '이름 미확인'), badge(state, level)),
        el('p', { className: 'hint' }, label(d) + ' · ' + Policy.kinds[x.kind]),
        el('p', { className: 'docName' }, d.file)),
      el('div', { className: 'reviewState' }, controls.basic[2],
        Flow.blocked(d) && el('small', {}, '보류 해소 후 완료 가능')));
    const blocked = Flow.blocked(d);
    const priorityText = hold?.title || '이름과 운영 시수를 확인하세요.';
    const target = { noSchool: 'school', noDistrict: 'district', districtConflict: 'district',
      noYear: 'year', yearScope: 'year', noTerm: !x.grade ? 'grades' : 'semesters' }[hold?.id] ||
      (!x.hours ? 'hours' : !Policy.hasName(x.name) ? 'name' : '');
    const priority = blocked && el('div', { className: 'priority' },
      target ? button(priorityText + ' →', () => focusOn(target)?.scrollIntoView({ block: 'nearest' }), 'link locate') :
        el('strong', {}, priorityText),
      hold?.how && el('p', {}, hold.how));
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
    const edit = button(d.edit ? '기본 정보 접기' : '기본 정보 수정', () => {
      d.edit = !d.edit;
      if (!d.edit && !blocked) d.quick = [];
      renderDetail();
      if (d.edit) focusOn('school'); else $('#editBase').focus({ preventScroll: true });
    }, 'link');
    edit.id = 'editBase';
    edit.setAttribute('aria-expanded', String(!!d.edit));
    edit.setAttribute('aria-controls', 'basicFields');
    const remove = button('목록에서 빼기', () => {
      undo = snap(); docs.splice(docs.indexOf(d), 1);
      cur = desk.shown()[0] || null; tab = 'todo'; recheck();
      say(undoRow('‘' + d.file + '’ 파일을 목록에서 뺐습니다.'));
    }, 'link subtle');
    const links = el('div', { className: 'links basicLinks' }, edit, button('원문 보기', () => reports.original(d), 'link'), remove);
    const status = Sheets.readiness(d);
    const prep = el('div', { className: 'prep' }, controls.sources, controls.manual);
    controls.sources.querySelector('summary').append(' ', badge(status.ready ? '취합 가능' : '취합 제외', status.ready ? 'pass' : 'check'));
    controls.sources.querySelector('summary').after(el('p', { className: 'hint readiness' },
      status.why.length ? status.why.join(' · ') : '검토용 취합에 포함됩니다. 자동 점검과 담당자 확인 항목도 확인하세요.'));
    if (hold && ['자료 대조', '엑셀 대조', '취합'].includes(hold.area)) priority.append(button('연결 자료와 취합 정보 확인', () => {
      controls.sources.open = true; controls.sources.scrollIntoView({ block: 'center' });
    }, 'link'));

    if (tab === 'diff' && !d.diff) tab = 'todo';
    const tabs = [...(d.diff ? [['diff', '지난번과 비교', []]] : []), ['todo', '고칠 곳', ['fix', 'check', 'unread', 'hold']], ['fix', LV.fix, ['fix']], ['check', LV.check, ['check']], ['hold', LV.hold, ['hold']], ['unread', LV.unread, ['unread']], ['human', LV.human, ['human']], ['pass', LV.pass, ['pass']]];
    const now = tabs.find((t) => t[0] === tab), items = d.items.filter((i) => now[2].includes(i.level));
    const bar = el('div', { className: 'tabs' }, tabs.map(([k, t, ls]) => el('button', { type: 'button', 'aria-pressed': String(k === tab), on: { click: () => { tab = k; renderDetail(); } } }, k === 'diff' ? t : `${t} ${d.items.filter((i) => ls.includes(i.level)).length}`)));
    const rank = { fix: 1, hold: 0, unread: 1, check: 2, human: 3, pass: 4 };
    const by = tab === 'todo' && order === 'level' ? 'level' : 'area';   // 급한 순은 단계별, 문서 순은 신청서 차례
    const heads = [...new Set((by === 'level' ? items.slice().sort((x, y) => rank[x.level] - rank[y.level]) : items).map((i) => i[by]))];
    const sorter = el('div', { className: 'order' }, '보는 순서', [['level', '급한 순'], ['area', '문서 순']].map(([k, t]) => el('button', { type: 'button', 'aria-pressed': String(order === k), on: { click: () => { order = k; renderDetail(); } } }, t)));
    $('#detail').replaceChildren(desk.navigation(), head, ...(priority ? [priority] : []), fields, links, desk.gauge(d, family(d)),
      prep, bar, ...(tab === 'todo' && items.length ? [sorter] : []),
      ...(tab === 'diff' ? compared(d) : items.length ? heads.map((a) => el('div', { className: 'area' }, el('h3', {}, by === 'level' ? LV[a] : a), items.filter((i) => i[by] === a).sort((x, y) => rank[x.level] - rank[y.level]).map((i) => card(d, i)))) : [el('p', { className: 'none' }, tab === 'todo' ? '자동 점검에서 고칠 곳을 찾지 못했습니다. ‘직접 확인’ 항목을 살펴봐 주세요.' : '해당하는 항목이 없습니다.')]));
    for (const [index, control] of [...$('#detail').querySelectorAll('select,input,summary,button')].entries()) {
      if (!control.dataset.focus) control.dataset.focus = control.getAttribute('aria-label') || 'detail-' + index;
    }
  }
  // 지난 파일과 비교한 결과
  function compared(d) {
    const c = d.diff, memo = (i) => ((d.prev.marks[keyOf(i)] || {}).memo || '').trim();
    const old = (i) => el('div', { className: 'item' }, el('div', { className: 't' }, el('strong', {}, i.title)), i.detail && el('p', { className: 'd' }, i.detail), memo(i) && el('p', { className: 'm' }, `지난 의견: ${memo(i)}`));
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
  function card(d, i) {
    const s = st(d, i), box = el('input', { type: 'checkbox', checked: s.use });
    const memo = el('input', { type: 'text', value: s.memo, placeholder: i.level === 'human' ? '의견을 적으면 의견서에 들어갑니다' : '덧붙일 말', 'aria-label': i.title + ' 의견' });
    box.addEventListener('change', () => { s.use = box.checked; s.set = true; renderOpinion(); });
    memo.addEventListener('input', () => { s.memo = memo.value; if (i.level === 'human') { s.use = !!memo.value.trim(); } renderOpinion(); });
    return el('div', { className: 'item' },
      el('div', { className: 't' }, el('span', { className: 'tag t-' + i.level }, LV[i.level]), el('strong', {}, i.title), tab !== 'diff' && d.diff && d.diff.added.includes(i) && el('span', { className: 'tag t-human' }, '새로 생김'), tab !== 'diff' && d.diff && d.diff.left.includes(i) && el('span', { className: 'tag t-human' }, '지난번에 이어 남음')),
      i.detail && el('p', { className: 'd' }, i.detail),
      i.how && el('p', { className: 'how' }, '→ ' + i.how),
      i.kids && el('details', {}, el('summary', {}, `함께 어긋난 곳 ${i.kids.length}`), el('ul', {}, i.kids.map((k) => el('li', {}, k.title + (k.detail ? ` (${k.detail})` : ''))))),
      (i.where || i.basis) && el('p', { className: 'm' }, [i.where && '위치: ' + i.where, i.basis && '근거: ' + i.basis].filter(Boolean).join('  /  ')),
      el('div', { className: 'refButton' }, button('원문과 근거 보기', () => {
        const sheet = i.area === '엑셀 대조' ? review.linked(d, i.id.startsWith('summary') ? 'summary' : 'plan') :
          i.area === '교육과정 편성표' && i.where?.startsWith(review.linked(d, 'plan')?.file + ' ') ? review.linked(d, 'plan') : null;
        reports.original(d, i, sheet);
      }, 'link')),
      i.level !== 'pass' && el('div', { className: 'act' }, i.level !== 'human' && el('label', {}, box, '의견서에 넣기'), memo));
  }

  const picked = (d, ls) => d.items.filter((i) => ls.includes(i.level) && st(d, i).use);
  const mark = (d, i) => (!d.diff ? '' : d.diff.left.includes(i) ? ' (지난번에 이어 남음)' : d.diff.added.includes(i) ? ' (새로 생김)' : '');
  // 의견서의 지적 하나
  function entry(n, i, memos, tail) {
    if (i.level === 'human') return [`${n}. ${i.title}${tail}`, ...memos.map((m) => `   - 의견: ${m}`)];
    return [`${n}. ${i.title}${tail}`,
      // 숫자 칸 지적은 어긋난 계산식이 곧 내용이다
      i.id === 'cell' ? `   - 내용: ${i.kids.map((k) => k.detail).join(' / ')}` : i.detail && `   - 내용: ${i.detail}`,
      i.where && `   - 위치: ${i.where}`, i.how && `   - 고칠 방향: ${i.how}`, i.basis && `   - 근거: ${i.basis}`, ...memos.map((m) => `   - 의견: ${m}`)].filter(Boolean);
  }
  const PART = [['수정이 필요한 곳', ['fix']], ['확인이 필요한 곳', ['check', 'unread', 'hold']], ['검토자 의견', ['human']]];
  // 신청서 하나의 본문. skip: 공통으로 따로 적은 지적
  function bodyOf(d, skip) {
    const L = [];
    if (d.diff) { const c = told(d); L.push('[지난 검토와 비교]', c.line, ...c.fixed.map((i) => `   - 고쳐짐: ${i.title}`), ...c.unknown.map((i) => `   - 확인하지 못함: ${i.title}`), ''); }
    for (const [t, ls] of PART) {
      const its = picked(d, ls).filter((i) => !skip || !skip.has(i)); if (!its.length) continue;
      L.push(`[${t}]`); its.forEach((i, n) => { const m = st(d, i).memo.trim(); L.push(...entry(n + 1, i, m ? [m] : [], mark(d, i))); }); L.push('');
    }
    if (!picked(d, ['fix', 'check', 'unread', 'hold', 'human']).length) L.push(any(d) ? '의견서에 넣은 항목이 없습니다.' : '자동 점검에서 찾은 수정 사항이 없습니다.');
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
      common.forEach((v, n) => { v.forEach(([, i]) => skip.add(i)); L.push(...entry(n + 1, v[0][1], [...new Set(v.map(([d, i]) => st(d, i).memo.trim()).filter(Boolean))], ` (${v.map(([d]) => (d.res.info.grade ? d.res.info.grade + '학년' : d.res.info.name)).join(', ')})`)); });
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
  function renderOpinion() {
    const fam = family(cur), dr = draftOf(), base = auto();
    $('#opState').replaceChildren(badge(Flow.blocked(cur) ? '판정 보류 · 초안' : Flow.progress(cur), Flow.blocked(cur) ? 'hold' : 'human'));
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
    if (allOn()) school.set(groupKey(cur), { text, base }); else { cur.draft = text; cur.base = base; }
    $('#edited').hidden = false; hint(base !== auto()); $('#paper').textContent = text;
  });
  $('#regen').addEventListener('click', () => { if (allOn()) school.delete(groupKey(cur)); else { delete cur.draft; delete cur.base; } renderOpinion(); });
  $('#copy').addEventListener('click', async () => {
    const t = $('#opinion');
    try { await navigator.clipboard.writeText(t.value); } catch (e) { t.focus(); t.select(); document.execCommand('copy'); }
    say(allOn() ? '학교 전체 의견서를 복사했습니다.' : '검토 의견서를 복사했습니다.');
    const b = $('#copy'); b.textContent = '복사했습니다'; clearTimeout(b.wait); b.wait = setTimeout(() => { b.textContent = '복사'; }, 1800);
  });
  $('#moreTools').onclick = (e) => {
    const b = e.currentTarget;
    b.setAttribute('aria-expanded', String(b.getAttribute('aria-expanded') !== 'true'));
  };
  $('#save').onclick = () => {
    const tip = el('p', {}, '이 창의 신청서 ' + docs.length + '건 전체에 대한 파일명, 보정값, 메모, 검토 상태, 의견서와 확인 기록을 JSON 파일에 저장합니다. 필터와 관계없이 전부 저장됩니다.');
    const caution = el('p', { className: 'hint' }, '원본 문서는 별도로 보관하세요. 파일에는 학교명과 의견 등 민감한 내용이 포함될 수 있으며 암호화되지 않습니다. 다음에는 같은 원본을 먼저 연 뒤 기록을 불러오세요.');
    reports.show('이 기기에 검토 기록 저장', tip, caution, el('div', { className: 'modalActions' },
      button('취소', reports.close), button('전체 기록 저장', () => {
        try {
          const json = Records.snapshot(docs, sheets, school);
          reports.download(new Blob([json], { type: 'application/json' }), '학교자율시간_검토기록_' + new Date().toISOString().slice(0, 10) + '.json');
          reports.close(); say('검토 기록을 내려받았습니다. 원본과 함께 안전하게 보관하세요.');
        } catch (e) { caution.textContent = e.message; }
      }, 'main')));
  };
  $('#restore').onclick = () => $('#recordFile').click();
  $('#recordFile').onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file || busy) return;
    try {
      if (file.size > 32 * 1024 * 1024) throw Error('검토 기록의 크기가 32MB를 넘습니다. 작은 기록 파일을 선택하세요.');
      const plan = Records.plan(await file.text(), docs, sheets);
      const pending = plan.accepted.filter((a) => a.missing).length;
      const act = button('일치하는 기록 적용', () => {
        undo = snap();
        for (const a of plan.accepted) {
          Object.assign(a.d, a.values);
          delete a.d.quick; delete a.d.edit;
        }
        for (const [k, v] of plan.drafts) school.set(k, v);
        desk.clear();
        cur = plan.accepted[0].d;
        tab = 'todo'; view = 'one';
        reports.close();
        recheck(new Map(plan.accepted.map((a) => [a.d, a.issues])));
        say(undoRow('검토 기록 ' + plan.accepted.length + '건을 적용했습니다. 제외 ' + plan.skipped.length + '건 · 대조 자료 재연결 ' + pending + '건'));
      }, 'main');
      act.disabled = !plan.accepted.length;
      reports.show('검토 기록 불러오기',
        el('h3', {}, '원본 일치 ' + plan.accepted.length + '건 · 제외 ' + plan.skipped.length + '건'),
        el('p', { className: 'hint' }, '원본 내용과 신청서 식별 정보를 대조했습니다. 적용하면 일치한 건의 현재 보정값·의견·확인 기록을 저장한 기록으로 바꿉니다.'),
        plan.skipped.length > 0 && el('p', { className: 'bad' }, '원본이 다르거나 없거나 중복된 파일　' + plan.skipped.join(', ')),
        pending > 0 && el('p', {}, pending + '건은 연결 원본을 다시 선택해야 합니다.'),
        plan.draftsSkipped > 0 && el('p', {}, '구성 파일이 다른 학교 전체 의견서 ' + plan.draftsSkipped + '개는 적용하지 않습니다.'),
        el('ul', { className: 'scroll' }, plan.accepted.map((a) => el('li', {}, a.d.file + ' · ' + (a.info.school || '학교 미확인') + ' · ' + (a.info.name || '이름 미확인')))),
        el('div', { className: 'modalActions' }, button('돌아가기', reports.close), act));
    } catch (error) { say({ bad: error.message || '검토 기록을 읽지 못했습니다. 원본 파일을 확인하세요.' }); }
  };
  $('#print').addEventListener('click', () => window.print());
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
    paused = false;
    syncScreen();
    notify('');
    window.scrollTo(0, 0);
    $(docs.length ? '#detail' : '#file').focus({ preventScroll: true });
  });
  function resetAll() {
    if (busy) return notify('파일을 다 읽은 뒤에 목록을 비울 수 있습니다.');
    const n = docs.length;
    undo = snap();
    docs.length = 0; sheets.length = 0; cur = null; school.clear();
    render();
    notify('');
    say(undoRow(`신청서 ${n}개와 대조 자료를 비웠습니다.`));
  }
  $('#reset').addEventListener('click', resetAll);
  $('#clearReview').addEventListener('click', resetAll);
  $('#file').addEventListener('change', (e) => { addFiles(e.target.files); e.target.value = ''; });
  // 좁은 화면에서는 의견서를 옆에서 여닫는다
  function drawer(on, focus) { document.body.classList.toggle('op-open', on); if (focus) (on ? $('#opinion') : $('#openop')).focus(); }
  $('#openop').addEventListener('click', () => { desk.listOpen(false); drawer(true, true); });
  $('#closeop').addEventListener('click', () => drawer(false, true));
  window.addEventListener('keydown', (e) => { if (e.key !== 'Escape' || $('#modal').open) return; if (document.body.classList.contains('op-open')) drawer(false, true); else if (document.body.classList.contains('list-open')) { desk.listOpen(false); $('#toggleList').focus(); } });
  const drop = $('#drop'); let depth = 0;
  window.addEventListener('dragenter', (e) => { e.preventDefault(); depth++; drop.classList.add('over'); });
  window.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; drop.classList.remove('over'); } });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => { e.preventDefault(); depth = 0; drop.classList.remove('over'); addFiles(e.dataTransfer.files); });
  window.addEventListener('beforeunload', (e) => { if (school.size || docs.some((d) => Object.keys(d.over).length || d.draft !== undefined || Object.values(d.marks).some((m) => m.memo || m.set))) e.preventDefault(); });
})();
