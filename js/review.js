// 학교별 현황과 파일 대조 화면. 문서, 의견, 확인 기록은 이 탭의 메모리에서만 다룬다.
function createReview({ el, docs, sheets, recheck, removeSheet }) {
  const $ = (s) => document.querySelector(s);
  const button = (name, click, props = {}) => el('button', { type: 'button', ...props, on: { click } }, name);
  const hint = (s) => el('p', { className: 'hint' }, s);
  const panel = (title, ...kids) => el('details', { className: 'panel' }, el('summary', {}, title), ...kids);
  function table(heads, rows) {
    return el('div', { className: 'scroll', tabIndex: 0 }, el('table', {},
      el('thead', {}, el('tr', {}, heads.map((h) => el('th', { scope: 'col' }, h)))),
      el('tbody', {}, rows.map((row) => el('tr', {}, row.map((cell) => el('td', {}, cell ?? '—')))))));
  }
  function choice(title, value, options, change, disabled = false) {
    const select = el('select', { 'aria-label': title, disabled, on: { change: (e) => change(e.target.value) } },
      options.map(([k, text]) => el('option', { value: k, selected: String(k) === String(value ?? '') }, text)));
    return el('label', {}, title, select);
  }
  const opts = (list) => list.map((name) => [name, name]);
  const offices = opts(Object.keys(Schools));
  $('#schoolNames').replaceChildren(...[...new Set(Object.values(Schools).flat())].sort().map((value) => el('option', { value })));
  function evidence() {
    const area = $('#evidence'), open = area.querySelector('details')?.open ?? !docs.length;
    area.replaceChildren();
    if (!sheets.length) return;
    const nodes = sheets.map((s) => {
      const label = s.file + ' · ' + s.name;
      const p = panel(label, button('자료 빼기', () => removeSheet(s), { className: 'remove' }));
      if (s.type === 'hwp') p.append(hint('별도 한글 편성표입니다. 해당 학교의 신청서에서 직접 연결하세요.'));
      if (s.type === 'plan') {
        p.append(table(['학년도', '학년·학기', '편성 시수', '자율시간', '편성 위치'], s.terms.map((t) => [
          t.year || '미확인', t.grade + '학년 ' + t.sem + '학기', t.total, t.hours, t.activities.map((a) => a.addr + ' ' + a.host + ' ' + a.hours).join(' · ')])),
        table(['교과군', '기준', '허용 범위', '편성 합계', '기준 대비'], s.ranges.map((r) =>
          [r.name, r.base, r.low + '~' + r.high, r.total, r.total == null ? '—' : r.total - r.base])),
        table(['원 교과', '기준 시수(D열)', '원 교과 시수', '감축 시수'], s.rows.filter((r) => r.subject).map((r) =>
          [r.host + ' (' + r.row + '행)', r.base, r.sum, r.base == null || s.incomplete ? '확인 필요' : Math.max(0, r.base - r.sum)])),
        hint('빈칸이 있으면 합계는 확인된 입력값의 소계입니다. 편성 교과별 기준 대비 증감은 활동을 포함합니다.'));
      }
      if (s.type === 'summary') p.append(hint(`${s.course ? '붙임3 과목' : '붙임4 활동'} · ${s.rows.length}행. 예시 행이 포함될 수 있어 신청서 수에 더하지 않습니다.`),
        table(['행', '교육지원청', '학교', '이름', '학년·학기', '확보 시수'], s.rows.slice(0, 30).map((r) => [r.row, r.district, r.school, r.name, r.grade + '-' + r.sem, r.hours])),
        s.rows.length > 30 ? hint('미리보기는 30행까지 표시합니다. 대조에는 모든 행을 씁니다.') : '');
      if (s.problems?.length) p.append(el('ul', {}, s.problems.slice(0, 40).map((t) => el('li', {}, t))), s.problems.length > 40 ? hint('전체 ' + s.problems.length + '건 중 40건 표시') : '');
      return p;
    });
    const box = panel('편성표·취합표 ' + sheets.length + '개 시트', hint('신청서의 ‘자료 대조 및 취합 정보’에서 해당 자료를 연결하세요. 엑셀 수식은 실행하지 않습니다.'), ...nodes);
    box.open = open;
    area.append(box);
  }

  const source = (d, key) => sheets.find((s) => s.id === d.over[key]);
  const schoolKey = (d) => Policy.schoolKey(d.res.info);
  function linked(d, key) {
    return schoolKey(d) && d.over[key + 'School'] === schoolKey(d) ? source(d, key) : null;
  }
  function change(d, key, value) {
    const o = d.over;
    if (key !== 'review' && o.review === '검토 완료') o.review = '재검토';
    if (key === 'school') delete o.district;
    // 연결한 행에서 복사한 값은 다른 학교·신청서에 그대로 쓰지 않는다.
    if (o.imported && ['school', 'district', 'year', 'grades', 'semesters', 'kind', 'name', 'summary'].includes(key)) {
      for (const [field, old] of Object.entries(o.imported)) if (o[field] === old) delete o[field];
      delete o.imported;
    }
    o[key] = value;
    recheck(d);
  }
  function check(d, family) {
    const extra = [];
    for (const key of ['plan', 'summary']) {
      const s = linked(d, key);
      if (!s && d.over[key]) extra.push({ level: 'hold', area: '자료 대조', id: key + 'Changed', title: '학교 정보 또는 연결한 원본을 확인하고 대조 자료를 다시 선택하세요.' });
      if (s?.type === 'hwp') {
        if (s.conflict || s.school && s.school !== d.res.info.school || s.district && s.district !== d.res.info.district) {
          extra.push({ level: 'hold', area: '자료 대조', id: 'otherSchool', title: '별도 편성표의 학교명이나 관할이 일치하지 않습니다.' });
          continue;
        }
        const result = Rules.check({ ...d.doc, schedule: s.schedule }, d.over);
        for (const item of result.items.filter((i) => i.area === '교육과정 편성표')) extra.push({ ...item, where: s.file + ' ' + (item.where || '') });
      } else if (s) extra.push(...Sheets.compare(s, d.res.info, family.map((x) => x.res.info)));
    }
    if (d.over.parts) {
      const parts = Sheets.parseParts(d.over.parts);
      const total = parts?.reduce((a, p) => a + p[1], 0);
      if (!parts || total !== d.res.info.hours) extra.push({ level: 'hold', area: '취합', id: 'parts', title: parts ? `확보 시수 합계 ${total}시간이 운영 시수와 다릅니다` : '확보 시수 형식을 확인하세요', how: '국어 10, 사회 10, 창체 9 형식으로 최대 10쌍을 입력하세요.' });
    }
    if (d.res.info.kind === 'new' && d.over.materialUse && d.over.book &&
        d.over.materialUse.startsWith('(2안)') !== ['develop', 'market'].includes(d.over.book)) {
      extra.push({ level: 'check', area: '취합', id: 'bookUse', title: '교과용도서 활용 방안과 인정도서 신청 구분을 함께 확인하세요.' });
    }
    return extra;
  }
  function fields(d) {
    const x = d.res.info, o = d.over, activity = x.kind === 'activity';
    const set = (k, v) => change(d, k, v);
    const basic = [
      choice('교육지원청', x.district, [['', '관할 선택'], ...offices], (v) => set('district', v || null)),
      choice('신청 구분', x.kind, Object.entries(Policy.kinds), (v) => {
        delete o.materialUse; delete o.book; delete o.confirmed; delete o.summary; set('kind', v);
      }),
      choice('검토 상태', o.review, [['', '검토 중'], ...opts(['자료 보완 요청', '재검토', '검토 완료'])], (v) => set('review', v))];
    const complete = basic[2].querySelector('option[value="검토 완료"]');
    complete.disabled = Flow.blocked(d);
    if (complete.disabled) complete.title = '기본 정보와 판정 보류 사유를 먼저 확인하세요.';
    const link = (key, title, choices) => {
      const current = linked(d, key), stale = !current && o[key];
      const options = [['', '연결 안 함'], ...choices.map((s) => [s.id, s.file + ' · ' + s.name])];
      if (stale) options.unshift(['stale', '다시 선택하세요']);
      return choice(title, stale ? 'stale' : current?.id, options, (v) => {
        if (v === 'stale') return;
        o[key + 'School'] = schoolKey(d);
        set(key, +v || null);
      }, !schoolKey(d));
    };
    const usage = activity ? ['교과서 없이 교수.학습 자료 활용'] : ['(1안) 기존 개발 도서', '(2안) 고시 외 교과목 인정도서', '(3안) 교과서 없이 교수.학습 자료 활용'];
    const sources = panel('자료 대조 및 취합 정보',
      hint('학교와 관할, 운영 학년도를 확인한 뒤 이 신청서에 해당하는 자료만 고르세요. 학교명이 없는 편성표는 직접 대조해야 합니다.'),
      el('div', { className: 'fields extra' },
        link('plan', '별도 편성표', sheets.filter((s) => s.type !== 'summary')),
        link('summary', '대조할 취합표', sheets.filter((s) => s.type === 'summary' && s.course !== activity)),
        choice('설립 구분', x.establishment, [['', '구분 선택'], ...opts(['공립', '사립', '국립', '기관'])], (v) => set('establishment', v)),
        choice('교과용도서 활용 방안', o.materialUse, [['', '방안 선택'], ...opts(usage)], (v) => set('materialUse', v)),
        el('label', { className: 'widefield' }, '확보 시수 (교과·창체별 최대 10쌍)', el('input', { type: 'text', value: o.parts || '', placeholder: '국어 10, 사회 10, 창체 9', on: { change: (e) => set('parts', e.target.value.trim()) } }))),
      hint('기본 정보, 설립 구분, 활용 방안, 확보 시수가 없거나 합계가 다르면 검토 내역에만 남습니다.'));
    const partInput = sources.querySelector('input');
    const total = el('div', { className: 'partTotal', role: 'status' });
    function sumParts() {
      const parts = Sheets.parseParts(partInput.value);
      const value = parts?.reduce((a, p) => a + p[1], 0);
      const diff = x.hours - value;
      total.textContent = !parts ? '교과와 숫자를 쉼표로 구분해 주세요.' :
        '확보 ' + value + '시간' + (!x.hours ? ' · 운영 시수 미확인' : ' / 운영 ' + x.hours + '시간 · ' + (diff ? Math.abs(diff) + (diff > 0 ? '시간 부족' : '시간 초과') : '일치'));
      total.classList.toggle('matched', !!x.hours && diff === 0);
    }
    partInput.addEventListener('input', sumParts);
    sumParts();
    sources.querySelector('.fields').after(total);
    const suggestion = Sheets.suggestedParts(d.doc.form1, x.hours);
    if (suggestion && !o.parts) sources.append(button('기타 특이사항에서 가져오기 · ' + suggestion, () => set('parts', suggestion)));
    const s = linked(d, 'summary'), rows = s && Sheets.counterpart(s, x);
    if (rows?.length === 1 && !rows[0].issues.length) {
      const r = rows[0];
      sources.append(button(r.row + '행의 취합 정보 가져오기', () => {
        if ((o.parts || x.establishment || o.materialUse) && !confirm('현재 설립 구분과 확보 시수, 교재 활용 방안을 선택한 행의 값으로 바꾸시겠습니까?')) return;
        o.parts = r.parts.map((p) => p.join(' ')).join(', ');
        o.establishment = r.establishment;
        const materialUse = usage.find((v) => Extract.nos(v) === Extract.nos(r.material)) || '';
        o.imported = { parts: o.parts, establishment: o.establishment, materialUse };
        set('materialUse', materialUse);
      }));
    }
    const steps = Policy.requirements(x.kind, o.book), done = o.confirmed || [];
    const manual = panel(`승인 절차·제출 서류 (${steps.filter((t) => done.includes(t)).length}/${steps.length})`,
      hint('담당자가 직접 확인하는 항목입니다. 창을 닫기 전에 필요한 검토 기록을 저장하세요.'));
    if (x.kind === 'new') {
      manual.append(choice('인정도서 신청', o.book, [['', '선택하세요'], ['none', '미개발·신청 없음'], ['develop', '신규 개발'], ['market', '시중 유통 도서 인정 신청']], (v) => set('book', v)),
        hint('과목 신설은 학교에서 2026년 9월 11일까지, 교육지원청에서 9월 30일까지 신청합니다. 전국 과목명 중복은 에듀넷에서 직접 확인하세요.'));
      if (['develop', 'market'].includes(o.book)) manual.append(hint('과목 신설 승인 후 인정도서 심의를 신청합니다. 붙임2의 유의 사항은 2026년 11월 30일을 안내합니다. 신청 기간 표와 차이가 있어 실제 기한은 담당 부서에 확인하세요.'));
    } else {
      if (activity) manual.append(hint('활동 체크리스트는 도교육청 지침의 서식6, 여수교육지원청 안내의 서식3입니다.'));
      manual.append(hint('2026년 10~12월 필수 컨설팅을 거쳐 개설 결과를 학교에서 2027년 2월 12일까지, 교육지원청에서 2월 19일까지 제출합니다.'));
    }
    manual.append(hint('지침 본문과 체크리스트의 학기당 최대 3개를 적용합니다. NEIS 안내에는 2개로 적혀 있어 3개 편성 시 담당 부서에 확인하세요.'));
    manual.append(el('div', { className: 'checks' }, steps.map((t) => el('label', {},
      el('input', { type: 'checkbox', checked: done.includes(t), on: { change: (e) => set('confirmed', e.target.checked ? [...done, t] : done.filter((v) => v !== t)) } }), t))));
    for (const [node, key] of [[sources, 'sources'], [manual, 'manual']]) {
      // toggle 이벤트가 오기 전에 입력으로 화면이 다시 그려질 수 있다.
      node.dataset.panel = d.id + '-' + key;
      const previous = $('#detail [data-panel="' + node.dataset.panel + '"]');
      node.open = previous ? previous.open : !!d[key];
      node.classList.add(key);
      node.ontoggle = () => { if (node.isConnected) d[key] = node.open; };
    }
    return { basic, sources, manual };
  }
  return { evidence, check, fields, linked, change };
}
