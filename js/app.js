(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const LV = { fix: '수정 필요', check: '확인 필요', unread: '읽지 못함', human: '직접 확인', pass: '통과' };
  const docs = []; let cur = null, tab = 'todo', order = 'level', seq = 0, undo = null;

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
    const list = docs.map((d) => ({ d, marks: structuredClone(d.marks), over: { ...d.over }, draft: d.draft })), was = cur;
    return () => {
      docs.splice(0, docs.length, ...list.map(({ d, marks, over, draft }) => { d.marks = marks; d.over = over; if (draft === undefined) delete d.draft; else d.draft = draft; return d; }));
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
    if (first) { cur = first; tab = 'todo'; }
    recheck();
    const n = files.length - bad.length;
    undo = swapped.length ? before : null;
    const twins = added.filter((d) => !swapped.includes(d)).map((d) => [d, docs.find((x) => !added.includes(x) && sameApp(x, d, true))]).filter((t) => t[1]);
    say(n ? `${n}개 신청서를 점검했습니다.` : '', ...bad.map((b) => ({ bad: b })),
      swapped.length && undoRow(`${swapped.length}개는 같은 신청서의 새 파일로 바꾸고 의견을 이어받았습니다.${lost(swapped)}`),
      ...twins.map(([d, x]) => ({ text: `‘${d.file}’ 파일은 이미 넣은 ‘${x.file}’ 파일과 학교, 학년, 활동명이 같습니다.`, act: ['수정본으로 바꾸기', () => {
        if (!docs.includes(d) || !docs.includes(x)) return;
        undo = snap(); docs.splice(docs.indexOf(d), 1); replace(x, d); cur = d; recheck(); say(undoRow(`수정본으로 바꾸고 의견을 이어받았습니다.${lost([d])}`));
      }] })));
  }
  // 같은 신청서인지. named: 활동명까지 같아야 하는지
  function sameApp(a, b, named) {
    const x = a.res.info, y = b.res.info, name = (i) => (i.name || '').replace(/\s/g, '');
    return x.school === y.school && x.grade === y.grade && (named || !x.school ? !!name(x) && name(x) === name(y) : true);
  }
  function replace(old, d) {
    d.marks = structuredClone(old.marks); if (old.draft !== undefined) d.draft = old.draft;
    docs.splice(docs.indexOf(old), 1, d);
  }
  // 지적이 사라져 의견서에서 빠진 의견 수
  function lost(list) {
    const n = list.reduce((a, d) => { const now = new Set(d.items.map(keyOf)); return a + Object.entries(d.marks).filter(([k, m]) => m.memo.trim() && !now.has(k)).length; }, 0);
    return n ? ` 지적이 없어진 의견 ${n}개는 의견서에서 빠졌습니다.` : '';
  }

  function recheck() {
    for (const d of docs) d.res = Rules.check(d.doc, d.over);
    const x = Rules.cross(docs.map((d) => ({ ...d.res.info, file: d.file })));
    docs.forEach((d, i) => {
      const drop = new Set(x[i].map((a) => a.clears).filter(Boolean));
      d.items = [...d.res.items.filter((a) => !drop.has(a.id)), ...x[i], ...Rules.HUMAN];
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
      el('b', {}, d.res.info.name || '활동명 없음'), el('small', {}, label(d)),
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
      field('name', '활동명', d.res.info.name, (s) => s),
      field('grades', '학년', (f.grades || []).join(', '), (s) => nums(s).filter((n) => n >= 3 && n <= 6)),
      field('semesters', '학기', (f.semesters || []).join(', '), (s) => nums(s).filter((n) => n === 1 || n === 2)),
      field('hours', '운영 시수', f.hours, (s) => (s === '' ? null : /^\d+$/.test(s) ? +s : undefined)),
      field('subjects', '편성 교과', (f.subjects || []).join(', '), (s) => Extract.SUBJECTS.filter((x) => s.includes(x))));
    const tabs = [['todo', '고칠 곳', ['fix', 'check', 'unread']], ['fix', LV.fix, ['fix']], ['check', LV.check, ['check']], ['unread', LV.unread, ['unread']], ['human', LV.human, ['human']], ['pass', LV.pass, ['pass']]];
    const now = tabs.find((t) => t[0] === tab), items = d.items.filter((i) => now[2].includes(i.level));
    const bar = el('div', { className: 'tabs' }, tabs.map(([k, t, ls]) => el('button', { type: 'button', 'aria-pressed': String(k === tab), on: { click: () => { tab = k; renderDetail(); } } }, `${t} ${d.items.filter((i) => ls.includes(i.level)).length}`)));
    const rank = { fix: 0, unread: 1, check: 2, human: 3, pass: 4 };
    const by = tab === 'todo' && order === 'level' ? 'level' : 'area';   // 급한 순은 단계별, 문서 순은 신청서 차례
    const heads = [...new Set((by === 'level' ? items.slice().sort((x, y) => rank[x.level] - rank[y.level]) : items).map((i) => i[by]))];
    const sorter = el('div', { className: 'order' }, '보는 순서', [['level', '급한 순'], ['area', '문서 순']].map(([k, t]) => el('button', { type: 'button', 'aria-pressed': String(order === k), on: { click: () => { order = k; renderDetail(); } } }, t)));
    $('#detail').replaceChildren(head,
      el('p', { className: 'hint', style: 'margin-top:12px' }, '아래는 파일에서 읽은 값입니다. 잘못 읽은 값은 고치면 다시 점검합니다.'), fields, bar, ...(tab === 'todo' && items.length ? [sorter] : []),
      ...(items.length ? heads.map((a) => el('div', { className: 'area' }, el('h3', {}, by === 'level' ? LV[a] : a), items.filter((i) => i[by] === a).sort((x, y) => rank[x.level] - rank[y.level]).map((i) => card(d, i)))) : [el('p', { className: 'none' }, tab === 'todo' ? '자동 점검에서 고칠 곳을 찾지 못했습니다. ‘직접 확인’ 항목을 살펴봐 주세요.' : '해당하는 항목이 없습니다.')]));
  }
  function card(d, i) {
    const s = st(d, i), box = el('input', { type: 'checkbox', checked: s.use });
    const memo = el('input', { type: 'text', value: s.memo, placeholder: i.level === 'human' ? '의견을 적으면 의견서에 들어갑니다' : '덧붙일 말', 'aria-label': i.title + ' 의견' });
    box.addEventListener('change', () => { s.use = box.checked; s.set = true; renderOpinion(); });
    memo.addEventListener('input', () => { s.memo = memo.value; if (i.level === 'human') { s.use = !!memo.value.trim(); } renderOpinion(); });
    return el('div', { className: 'item' },
      el('div', { className: 't' }, el('span', { className: 'tag t-' + i.level }, LV[i.level]), el('strong', {}, i.title)),
      i.detail && el('p', { className: 'd' }, i.detail),
      i.how && el('p', { className: 'how' }, '→ ' + i.how),
      i.kids && el('details', {}, el('summary', {}, `함께 어긋난 곳 ${i.kids.length}`), el('ul', {}, i.kids.map((k) => el('li', {}, k.title + (k.detail ? ` (${k.detail})` : ''))))),
      (i.where || i.basis) && el('p', { className: 'm' }, [i.where && '위치: ' + i.where, i.basis && '근거: ' + i.basis].filter(Boolean).join('  /  ')),
      i.level !== 'pass' && el('div', { className: 'act' }, i.level !== 'human' && el('label', {}, box, '의견서에 넣기'), memo));
  }

  function opinionText(d) {
    const L = [`${label(d)} 「${d.res.info.name || '활동명 없음'}」 활동 신청서 검토 의견`, ''];
    const pick = (ls) => d.items.filter((i) => ls.includes(i.level) && st(d, i).use);
    const part = (title, items) => {
      if (!items.length) return;
      L.push(`[${title}]`);
      items.forEach((i, n) => {
        const s = st(d, i);
        L.push(`${n + 1}. ${i.title}`);
        if (i.level === 'human') { L.push(`   - 의견: ${s.memo.trim()}`); return; }
        // 숫자 칸 지적은 어긋난 계산식이 곧 내용이다
        if (i.id === 'cell') L.push(`   - 내용: ${i.kids.map((k) => k.detail).join(' / ')}`);
        else if (i.detail) L.push(`   - 내용: ${i.detail}`);
        if (i.where) L.push(`   - 위치: ${i.where}`);
        if (i.how) L.push(`   - 고칠 방향: ${i.how}`);
        if (i.basis) L.push(`   - 근거: ${i.basis}`);
        if (s.memo.trim()) L.push(`   - 의견: ${s.memo.trim()}`);
      });
      L.push('');
    };
    part('수정이 필요한 곳', pick(['fix'])); part('확인이 필요한 곳', pick(['check', 'unread'])); part('검토자 의견', pick(['human']));
    if (L.length === 2) L.push('의견서에 넣은 항목이 없습니다.');
    return L.join('\n').trim() + '\n';
  }
  function renderOpinion() {
    $('#opinion').value = cur.draft ?? opinionText(cur);
    $('#edited').hidden = cur.draft === undefined; $('#paper').textContent = $('#opinion').value;
  }

  $('#opinion').addEventListener('input', () => { cur.draft = $('#opinion').value; $('#edited').hidden = false; $('#paper').textContent = cur.draft; });
  $('#regen').addEventListener('click', () => { delete cur.draft; renderOpinion(); });
  $('#copy').addEventListener('click', async () => {
    const t = $('#opinion');
    try { await navigator.clipboard.writeText(t.value); } catch (e) { t.focus(); t.select(); document.execCommand('copy'); }
    say('검토 의견서를 복사했습니다.');
    const b = $('#copy'); b.textContent = '복사했습니다'; clearTimeout(b.wait); b.wait = setTimeout(() => { b.textContent = '복사'; }, 1800);
  });
  $('#print').addEventListener('click', () => window.print());
  $('#reset').addEventListener('click', () => { const n = docs.length; undo = snap(); docs.length = 0; cur = null; render(); say(undoRow(`신청서 ${n}개를 비웠습니다.`)); });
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
  window.addEventListener('beforeunload', (e) => { if (docs.some((d) => d.draft !== undefined || Object.values(d.marks).some((m) => m.memo || m.set))) e.preventDefault(); });
})();
