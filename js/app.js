(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const LV = { fix: '수정 필요', check: '확인 필요', unread: '읽지 못함', human: '직접 확인', pass: '통과' };
  const docs = []; let cur = null, tab = 'todo', seq = 0;

  function el(tag, props, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) { if (k === 'on') for (const [n, f] of Object.entries(v)) e.addEventListener(n, f); else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v); }
    for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) e.append(c);
    return e;
  }
  const say = (t, bad) => { const s = $('#status'); s.textContent = t; s.classList.toggle('bad', !!bad); };
  const keyOf = (i) => i.id + '|' + i.title;
  const st = (d, i) => (d.marks[keyOf(i)] ||= { use: i.level === 'fix', memo: '' });
  const label = (d) => `${d.res.info.school || '학교 미확인'} ${d.res.info.grade ? d.res.info.grade + '학년 ' : ''}`.trim();

  async function addFiles(list) {
    const files = [...list]; if (!files.length) return;
    say(`${files.length}개 파일을 읽는 중입니다…`);
    const bad = []; let first = null;
    for (const f of files) {
      try {
        const doc = Extract.extract(await HwpReader.read(await f.arrayBuffer()));
        const d = { id: ++seq, file: f.name, doc, over: {}, marks: {} };
        const same = docs.findIndex((x) => x.file === f.name);   // 같은 이름은 새 파일로 바꾼다
        if (same >= 0) docs.splice(same, 1, d); else docs.push(d);
        first ||= d;
      } catch (e) {
        bad.push(`${f.name}: ${e instanceof HwpReader.ReadError ? e.message : '읽는 중 문제가 생겼습니다. 한글에서 다시 저장한 뒤 넣어 주세요.'}`);
        if (!(e instanceof HwpReader.ReadError)) console.error(e);
      }
    }
    if (first) { cur = first; tab = 'todo'; }
    recheck();
    const n = files.length - bad.length;
    say([n ? `${n}개 신청서를 점검했습니다.` : '', ...bad].filter(Boolean).join('\n'), bad.length > 0);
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
    document.body.classList.toggle('has', on); $('#work').hidden = !on; $('#reset').hidden = !on;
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
      el('button', { type: 'button', on: { click: () => { docs.splice(docs.indexOf(d), 1); docs.length ? recheck() : render(); say(''); } } }, '목록에서 빼기'));
    const fields = el('div', { className: 'fields' },
      field('name', '활동명', d.res.info.name, (s) => s),
      field('grades', '학년', (f.grades || []).join(', '), (s) => nums(s).filter((n) => n >= 3 && n <= 6)),
      field('semesters', '학기', (f.semesters || []).join(', '), (s) => nums(s).filter((n) => n === 1 || n === 2)),
      field('hours', '운영 시수', f.hours, (s) => (s === '' ? null : /^\d+$/.test(s) ? +s : undefined)),
      field('subjects', '편성 교과', (f.subjects || []).join(', '), (s) => Extract.SUBJECTS.filter((x) => s.includes(x))));
    const tabs = [['todo', '고칠 곳', ['fix', 'check', 'unread']], ['fix', LV.fix, ['fix']], ['check', LV.check, ['check']], ['unread', LV.unread, ['unread']], ['human', LV.human, ['human']], ['pass', LV.pass, ['pass']]];
    const now = tabs.find((t) => t[0] === tab), items = d.items.filter((i) => now[2].includes(i.level));
    const bar = el('div', { className: 'tabs' }, tabs.map(([k, t, ls]) => el('button', { type: 'button', 'aria-pressed': String(k === tab), on: { click: () => { tab = k; renderDetail(); } } }, `${t} ${d.items.filter((i) => ls.includes(i.level)).length}`)));
    const areas = [...new Set(items.map((i) => i.area))];
    const rank = { fix: 0, unread: 1, check: 2, human: 3, pass: 4 };
    $('#detail').replaceChildren(head,
      el('p', { className: 'hint', style: 'margin-top:12px' }, '아래는 파일에서 읽은 값입니다. 잘못 읽은 값은 고치면 다시 점검합니다.'), fields, bar,
      ...(items.length ? areas.map((a) => el('div', { className: 'area' }, el('h3', {}, a), items.filter((i) => i.area === a).sort((x, y) => rank[x.level] - rank[y.level]).map((i) => card(d, i)))) : [el('p', { className: 'none' }, tab === 'todo' ? '자동 점검에서 고칠 곳을 찾지 못했습니다. ‘직접 확인’ 항목을 살펴봐 주세요.' : '해당하는 항목이 없습니다.')]));
  }
  function card(d, i) {
    const s = st(d, i), box = el('input', { type: 'checkbox', checked: s.use });
    const memo = el('input', { type: 'text', value: s.memo, placeholder: i.level === 'human' ? '의견을 적으면 의견서에 들어갑니다' : '덧붙일 말', 'aria-label': i.title + ' 의견' });
    box.addEventListener('change', () => { s.use = box.checked; renderOpinion(); });
    memo.addEventListener('input', () => { s.memo = memo.value; if (i.level === 'human') { s.use = !!memo.value.trim(); } renderOpinion(); });
    return el('div', { className: 'item' },
      el('div', { className: 't' }, el('span', { className: 'tag t-' + i.level }, LV[i.level]), el('strong', {}, i.title)),
      i.detail && el('p', { className: 'd' }, i.detail),
      i.how && el('p', { className: 'how' }, '→ ' + i.how),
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
        if (i.detail) L.push(`   - 내용: ${i.detail}`);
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
  });
  $('#print').addEventListener('click', () => window.print());
  $('#reset').addEventListener('click', () => { docs.length = 0; cur = null; render(); say(''); });
  $('#file').addEventListener('change', (e) => { addFiles(e.target.files); e.target.value = ''; });
  const drop = $('#drop'); let depth = 0;
  window.addEventListener('dragenter', (e) => { e.preventDefault(); depth++; drop.classList.add('over'); });
  window.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; drop.classList.remove('over'); } });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => { e.preventDefault(); depth = 0; drop.classList.remove('over'); addFiles(e.dataTransfer.files); });
  window.addEventListener('beforeunload', (e) => { if (docs.some((d) => d.draft !== undefined || Object.values(d.marks).some((m) => m.memo))) e.preventDefault(); });
})();
