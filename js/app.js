(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const LV = { fix: '수정 필요', check: '확인 필요', unread: '읽지 못함', human: '직접 확인', pass: '통과' };
  const docs = []; let cur = null, tab = 'todo', order = 'level', view = 'one', seq = 0, undo = null;
  const school = new Map();   // 학교 전체 의견서를 직접 고친 글

  function el(tag, props, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) { if (k === 'on') for (const [n, f] of Object.entries(v)) e.addEventListener(n, f); else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v); }
    for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) e.append(c);
    return e;
  }
  // 안내 줄. 줄마다 글, {bad: 글}, {text, act: [단추 이름, 할 일]} 중 하나
  const say = (...rows) => $('#status').replaceChildren(...rows.filter(Boolean).map((r) => el('p', { className: r.bad ? 'bad' : '' }, r.bad || r.text || r, r.act && el('button', { type: 'button', on: { click: r.act[1] } }, r.act[0]))));
  // 지우거나 바꾸기 전 상태를 하나 남겨 두고 되돌린다
  function snap() {
    const list = docs.map((d) => ({ d, marks: structuredClone(d.marks), over: { ...d.over }, draft: d.draft, base: d.base })), was = cur, sch = new Map(school);
    return () => {
      docs.splice(0, docs.length, ...list.map(({ d, marks, over, draft, base }) => { d.marks = marks; d.over = over; if (draft === undefined) { delete d.draft; delete d.base; } else Object.assign(d, { draft, base }); return d; }));
      school.clear(); sch.forEach((v, k) => school.set(k, v));
      cur = was; undo = null; recheck(); say('되돌렸습니다.');
    };
  }
  const undoRow = (text) => ({ text, act: ['되돌리기', () => undo && undo()] });
  const keyOf = (i) => i.id + '|' + i.title;
  const st = (d, i) => (d.marks[keyOf(i)] ||= { use: i.level === 'fix', memo: '' });
  const label = (d) => `${d.res.info.school || '학교 미확인'} ${d.res.info.grade ? d.res.info.grade + '학년 ' : ''}`.trim();

  async function addFiles(list) {
    const files = [...list]; if (!files.length) return;
    say(`${files.length}개 파일을 읽는 중입니다…`);
    const bad = [], added = [], swapped = [], before = snap(); let first = null;
    for (const f of files) {
      try {
        const doc = Extract.extract(await HwpReader.read(await f.arrayBuffer()));
        const d = { id: ++seq, file: f.name, doc, over: {}, marks: {} };
        d.res = Rules.check(doc, {});
        // 파일 이름, 학교, 학년이 모두 같으면 수정본으로 보고 바꾼다. 이름만 같은 다른 학교 파일은 따로 둔다.
        const old = docs.find((x) => !added.includes(x) && x.file === f.name && sameApp(x, d, false));
        if (old) { replace(old, d); swapped.push(d); } else docs.push(d);
        added.push(d);
        first ||= d;
      } catch (e) {
        bad.push(`${f.name}: ${e instanceof HwpReader.ReadError ? e.message : '읽는 중 문제가 생겼습니다. 한글에서 다시 저장한 뒤 넣어 주세요.'}`);
        if (!(e instanceof HwpReader.ReadError)) console.error(e);
      }
    }
    if (first) { cur = first; tab = first.prev ? 'diff' : 'todo'; }
    recheck();
    const n = files.length - bad.length;
    undo = swapped.length ? before : null;
    const twins = added.filter((d) => !swapped.includes(d)).map((d) => [d, docs.find((x) => !added.includes(x) && sameApp(x, d, true))]).filter((t) => t[1]);
    say(n ? `${n}개 신청서를 점검했습니다.` : '', ...bad.map((b) => ({ bad: b })),
      swapped.length && undoRow(`${swapped.length}개는 같은 신청서의 새 파일로 바꾸고 의견을 이어받았습니다.${lost(swapped)}`),
      ...twins.map(([d, x]) => ({ text: `‘${d.file}’ 파일은 이미 넣은 ‘${x.file}’ 파일과 학교, 학년, 활동명이 같습니다.`, act: ['수정본으로 바꾸기', () => {
        if (!docs.includes(d) || !docs.includes(x)) return;
        undo = snap(); docs.splice(docs.indexOf(d), 1); replace(x, d); cur = d; tab = 'diff'; recheck(); say(undoRow(`수정본으로 바꾸고 의견을 이어받았습니다.${lost([d])}`));
      }] })));
  }
  // 같은 신청서인지. named: 활동명까지 같아야 하는지
  function sameApp(a, b, named) {
    const x = a.res.info, y = b.res.info, name = (i) => (i.name || '').replace(/\s/g, '');
    return x.school === y.school && x.grade === y.grade && (named || !x.school ? !!name(x) && name(x) === name(y) : true);
  }
  function replace(old, d) {
    d.marks = structuredClone(old.marks); if (old.draft !== undefined) Object.assign(d, { draft: old.draft, base: old.base });
    d.prev = { file: old.file, items: old.items, marks: old.marks, typed: Object.keys(old.over).length > 0 };   // 지난 결과와 비교하려고 남겨 둔다
    docs.splice(docs.indexOf(old), 1, d);
  }
  const lost = (list) => (list.some((d) => d.prev.typed) ? ' 지난번에 직접 고친 값은 새 파일에서 읽은 값으로 돌아갔습니다.' : '');

  function recheck() {
    for (const d of docs) d.res = Rules.check(d.doc, d.over);
    const x = Rules.cross(docs.map((d) => ({ ...d.res.info, file: d.file })));
    docs.forEach((d, i) => {
      const drop = new Set(x[i].map((a) => a.clears).filter(Boolean));
      d.items = [...d.res.items.filter((a) => !drop.has(a.id)), ...x[i], ...Rules.HUMAN];
      if (d.prev) { d.diff = Rules.compare(d.prev.items, d.items); }
    });
    render();
  }
  const count = (d, l) => d.items.filter((i) => i.level === l).length;

  function render() {
    const on = docs.length > 0;
    document.body.classList.toggle('has', on); $('#openop').hidden = !on; if (!on) drawer(false); $('#work').hidden = !on; $('#reset').hidden = !on;
    if (!on) { $('#paper').textContent = ''; return; }
    if (!docs.includes(cur)) cur = docs[0];
    renderFiles(); renderDetail(); renderOpinion();
  }
  function renderFiles() {
    $('#files').replaceChildren(...docs.map((d) => el('button', { type: 'button', className: 'file', title: d.file, 'aria-current': String(d === cur), on: { click: () => { cur = d; render(); } } },
      el('b', {}, d.res.info.name || '활동명 없음'), el('small', {}, label(d)), d.diff && el('small', {}, `지난번 지적 중 고쳐짐 ${d.diff.fixed.length}, 남음 ${d.diff.was}`),
      el('span', { className: 'counts' }, ['fix', 'check', 'unread'].filter((l) => count(d, l)).map((l) => el('span', { className: 'tag t-' + l }, `${LV[l]} ${count(d, l)}`)),
        !['fix', 'check', 'unread'].some((l) => count(d, l)) && el('span', { className: 'tag t-pass' }, '지적 없음')))));
  }

  function field(name, text, value, parse) {
    const inp = el('input', { type: 'text', value: value ?? '', className: name in cur.over ? 'changed' : '' });
    inp.addEventListener('change', () => { const v = parse(inp.value.trim()); if (v === undefined) { inp.value = value ?? ''; return; } cur.over[name] = v; recheck(); });
    return el('label', {}, text, inp);
  }
  function renderDetail() {
    const d = cur, f = Object.assign({}, d.doc.form1 || {}, d.over);
    const nums = (s) => (s.match(/\d/g) || []).map(Number);
    const head = el('div', { className: 'head' },
      el('div', {}, el('h2', {}, `${label(d)} 「${d.res.info.name || '활동명 없음'}」`), el('p', { className: 'hint' }, d.file)),
      el('button', { type: 'button', on: { click: () => { undo = snap(); docs.splice(docs.indexOf(d), 1); recheck(); say(undoRow(`‘${d.file}’ 파일을 목록에서 뺐습니다.`)); } } }, '목록에서 빼기'));
    const fields = el('div', { className: 'fields' },
      field('school', '학교', d.res.info.school, (s) => s || null),
      field('name', '활동명', d.res.info.name, (s) => s),
      field('grades', '학년', (f.grades || []).join(', '), (s) => nums(s).filter((n) => n >= 3 && n <= 6)),
      field('semesters', '학기', (f.semesters || []).join(', '), (s) => nums(s).filter((n) => n === 1 || n === 2)),
      field('hours', '운영 시수', f.hours, (s) => (s === '' ? null : /^\d+$/.test(s) ? +s : undefined)),
      field('subjects', '편성 교과', (f.subjects || []).join(', '), (s) => Extract.SUBJECTS.filter((x) => s.includes(x))));
    if (tab === 'diff' && !d.diff) tab = 'todo';
    const tabs = [...(d.diff ? [['diff', '지난번과 비교', []]] : []), ['todo', '고칠 곳', ['fix', 'check', 'unread']], ['fix', LV.fix, ['fix']], ['check', LV.check, ['check']], ['unread', LV.unread, ['unread']], ['human', LV.human, ['human']], ['pass', LV.pass, ['pass']]];
    const now = tabs.find((t) => t[0] === tab), items = d.items.filter((i) => now[2].includes(i.level));
    const bar = el('div', { className: 'tabs' }, tabs.map(([k, t, ls]) => el('button', { type: 'button', 'aria-pressed': String(k === tab), on: { click: () => { tab = k; renderDetail(); } } }, k === 'diff' ? t : `${t} ${d.items.filter((i) => ls.includes(i.level)).length}`)));
    const rank = { fix: 0, unread: 1, check: 2, human: 3, pass: 4 };
    const by = tab === 'todo' && order === 'level' ? 'level' : 'area';   // 급한 순은 단계별, 문서 순은 신청서 차례
    const heads = [...new Set((by === 'level' ? items.slice().sort((x, y) => rank[x.level] - rank[y.level]) : items).map((i) => i[by]))];
    const sorter = el('div', { className: 'order' }, '보는 순서', [['level', '급한 순'], ['area', '문서 순']].map(([k, t]) => el('button', { type: 'button', 'aria-pressed': String(order === k), on: { click: () => { order = k; renderDetail(); } } }, t)));
    $('#detail').replaceChildren(head,
      el('p', { className: 'hint', style: 'margin-top:12px' }, '아래는 파일에서 읽은 값입니다. 잘못 읽은 값은 고치면 다시 점검합니다.'), fields, bar, ...(tab === 'todo' && items.length ? [sorter] : []),
      ...(tab === 'diff' ? compared(d) : items.length ? heads.map((a) => el('div', { className: 'area' }, el('h3', {}, by === 'level' ? LV[a] : a), items.filter((i) => i[by] === a).sort((x, y) => rank[x.level] - rank[y.level]).map((i) => card(d, i)))) : [el('p', { className: 'none' }, tab === 'todo' ? '자동 점검에서 고칠 곳을 찾지 못했습니다. ‘직접 확인’ 항목을 살펴봐 주세요.' : '해당하는 항목이 없습니다.')]));
  }
  // 지난 파일과 비교한 결과
  function compared(d) {
    const c = d.diff, memo = (i) => ((d.prev.marks[keyOf(i)] || {}).memo || '').trim();
    const old = (i) => el('div', { className: 'item' }, el('div', { className: 't' }, el('strong', {}, i.title)), i.detail && el('p', { className: 'd' }, i.detail), memo(i) && el('p', { className: 'm' }, `지난 의견: ${memo(i)}`));
    const sec = (cls, t, note, list, draw) => list.length > 0 && el('div', { className: 'area' }, el('h3', {}, el('span', { className: 'tag t-' + cls }, `${t} ${list.length}`)), note && el('p', { className: 'hint' }, note), list.map(draw));
    const none = !c.fixed.length && !c.left.length && !c.added.length && !c.unknown.length;
    return [el('p', { className: 'sum' }, diffLine(d)), el('p', { className: 'hint' }, `지난 파일: ${d.prev.file}`),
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
  const PART = [['수정이 필요한 곳', ['fix']], ['확인이 필요한 곳', ['check', 'unread']], ['검토자 의견', ['human']]];
  // 신청서 하나의 본문. skip: 공통으로 따로 적은 지적
  function bodyOf(d, skip) {
    const L = [];
    if (d.diff) { const c = told(d); L.push('[지난 검토와 비교]', c.line, ...c.fixed.map((i) => `   - 고쳐짐: ${i.title}`), ...c.unknown.map((i) => `   - 확인하지 못함: ${i.title}`), ''); }
    for (const [t, ls] of PART) {
      const its = picked(d, ls).filter((i) => !skip || !skip.has(i)); if (!its.length) continue;
      L.push(`[${t}]`); its.forEach((i, n) => { const m = st(d, i).memo.trim(); L.push(...entry(n + 1, i, m ? [m] : [], mark(d, i))); }); L.push('');
    }
    if (!picked(d, ['fix', 'check', 'unread', 'human']).length) L.push(any(d) ? '의견서에 넣은 항목이 없습니다.' : '자동 점검에서 찾은 수정 사항이 없습니다.');
    else if (skip && skip.size && !L.length) L.push('위의 공통 사항 말고는 없습니다.');
    return L.join('\n').trim();
  }
  const any = (d) => count(d, 'fix') + count(d, 'check') + count(d, 'unread') > 0;
  // 의견서에는 지난 의견서에 넣었던 지적과 이번에 넣은 지적만 센다
  function told(d) {
    const sent = (i) => { const m = d.prev.marks[keyOf(i)]; return m ? m.use : i.level === 'fix'; }, use = (i) => st(d, i).use, c = d.diff;
    const r = { fixed: c.fixed.filter(sent), unknown: c.unknown.filter(sent) };
    r.line = `고쳐진 곳 ${r.fixed.length}건, 남은 곳 ${c.left.filter(use).length}건, 새로 생긴 곳 ${c.added.filter(use).length}건${r.unknown.length ? `, 확인하지 못한 곳 ${r.unknown.length}건` : ''}`; return r;
  }
  const titleOf = (d) => `${label(d)} 「${d.res.info.name || '활동명 없음'}」 활동 신청서 검토 의견`;
  const opinionText = (d) => `${titleOf(d)}\n\n${bodyOf(d)}\n`;
  // 같은 학교 신청서를 학년 순으로. 학교를 모르면 묶지 않는다.
  const family = (d) => (d.res.info.school ? docs.filter((x) => x.res.info.school === d.res.info.school).sort((a, b) => (a.res.info.grade || 9) - (b.res.info.grade || 9)) : [d]);
  function schoolText(list) {
    const nm = (d) => `${d.res.info.grade ? d.res.info.grade + '학년 ' : ''}「${d.res.info.name || '활동명 없음'}」`;
    const L = [`${list[0].res.info.school} 학교자율시간 활동 신청서 검토 의견`, '', '[한눈에 보기]'];
    for (const d of list) L.push(` - ${nm(d)}: ` + ([['수정 필요', ['fix']], ['확인 필요', ['check', 'unread']]].map(([t, ls]) => [t, picked(d, ls).length]).filter((x) => x[1]).map(([t, n]) => `${t} ${n}건`).join(', ') || (any(d) ? '의견서에 넣은 항목 없음' : '지적 없음')) + (d.diff ? ` (지난 검토와 비교: ${told(d).line})` : ''));
    L.push('');
    // 여러 학년에서 내용까지 똑같은 지적은 한 번만 적는다. 직접 고쳐 쓴 의견서는 그대로 싣는다.
    const free = list.filter((d) => d.draft === undefined), seen = new Map(), skip = new Set();
    for (const d of free) for (const i of picked(d, ['fix', 'check', 'unread'])) { const k = [i.id, i.title, i.detail, i.how, (i.kids || []).map((x) => x.detail).join()].join('|'); seen.set(k, (seen.get(k) || []).concat([[d, i]])); }
    const common = [...seen.values()].filter((v) => new Set(v.map(([d]) => d)).size > 1);
    if (common.length) {
      L.push('■ 여러 신청서에 똑같이 있는 곳');
      common.forEach((v, n) => { v.forEach(([, i]) => skip.add(i)); L.push(...entry(n + 1, v[0][1], [...new Set(v.map(([d, i]) => st(d, i).memo.trim()).filter(Boolean))], ` (${v.map(([d]) => (d.res.info.grade ? d.res.info.grade + '학년' : d.res.info.name)).join(', ')})`)); });
      L.push('');
    }
    for (const d of list) L.push(`■ ${nm(d)}`, d.draft === undefined ? bodyOf(d, new Set(picked(d, ['fix', 'check', 'unread']).filter((i) => skip.has(i)))) : d.draft.replace(titleOf(d), '').trim(), '');
    return L.join('\n').trim() + '\n';
  }
  function diffLine(d) {
    const c = d.diff; return `지난번 ${c.fixed.length + c.unknown.length + c.was}건 중 고쳐짐 ${c.fixed.length}건, 남음 ${c.was}건${c.unknown.length ? `, 확인하지 못함 ${c.unknown.length}건` : ''} / 새로 생김 ${c.added.length}건`;
  }

  // 의견서 칸: 신청서 하나(one) 또는 학교 전체(all). 직접 고친 글은 그때의 자동 글(base)과 함께 보관해 뒤에 결과가 바뀌면 알린다.
  const allOn = () => view === 'all' && family(cur).length > 1;
  const auto = () => (allOn() ? schoolText(family(cur)) : opinionText(cur));
  const draftOf = () => (allOn() ? school.get(cur.res.info.school) : cur.draft === undefined ? undefined : { text: cur.draft, base: cur.base });
  function renderOpinion() {
    const fam = family(cur), dr = draftOf(), base = auto();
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
    if (allOn()) school.set(cur.res.info.school, { text, base }); else { cur.draft = text; cur.base = base; }
    $('#edited').hidden = false; hint(base !== auto()); $('#paper').textContent = text;
  });
  $('#regen').addEventListener('click', () => { if (allOn()) school.delete(cur.res.info.school); else { delete cur.draft; delete cur.base; } renderOpinion(); });
  $('#copy').addEventListener('click', async () => {
    const t = $('#opinion');
    try { await navigator.clipboard.writeText(t.value); } catch (e) { t.focus(); t.select(); document.execCommand('copy'); }
    say(allOn() ? '학교 전체 의견서를 복사했습니다.' : '검토 의견서를 복사했습니다.');
    const b = $('#copy'); b.textContent = '복사했습니다'; clearTimeout(b.wait); b.wait = setTimeout(() => { b.textContent = '복사'; }, 1800);
  });
  $('#print').addEventListener('click', () => window.print());
  $('#reset').addEventListener('click', () => { const n = docs.length; undo = snap(); docs.length = 0; cur = null; school.clear(); render(); say(undoRow(`신청서 ${n}개를 비웠습니다.`)); });
  $('#file').addEventListener('change', (e) => { addFiles(e.target.files); e.target.value = ''; });
  // 좁은 화면에서는 의견서를 옆에서 여닫는다
  function drawer(on, focus) { document.body.classList.toggle('op-open', on); if (focus) (on ? $('#opinion') : $('#openop')).focus(); }
  $('#openop').addEventListener('click', () => drawer(true, true));
  $('#closeop').addEventListener('click', () => drawer(false, true));
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('op-open')) drawer(false, true); });
  const drop = $('#drop'); let depth = 0;
  window.addEventListener('dragenter', (e) => { e.preventDefault(); depth++; drop.classList.add('over'); });
  window.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; drop.classList.remove('over'); } });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => { e.preventDefault(); depth = 0; drop.classList.remove('over'); addFiles(e.dataTransfer.files); });
  window.addEventListener('beforeunload', (e) => { if (school.size || docs.some((d) => d.draft !== undefined || Object.values(d.marks).some((m) => m.memo || m.set))) e.preventDefault(); });
})();
