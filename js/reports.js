'use strict';
// 대조 근거, 취합 미리보기 및 인쇄. 다운로드 직전에 미리 본 신청서 목록을 그대로 사용한다.
function createReports({ el, docs, say }) {
  const dialog = document.querySelector('#modal'), printArea = document.querySelector('#printReport');
  const button = (name, click, className = '') => el('button', { type: 'button', className, on: { click } }, name);
  const hint = (text) => el('p', { className: 'hint' }, text);
  const close = () => dialog.close();
  dialog.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } });
  function show(title, ...kids) {
    dialog.replaceChildren(el('div', { className: 'dialogHead' }, el('h2', { id: 'modalTitle' }, title), button('닫기', close)), ...kids);
    dialog.showModal();
  }
  dialog.addEventListener('close', () => { if (!dialog.open) dialog.replaceChildren(); });
  function download(blob, filename) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }
  function table(heads, rows) {
    return el('table', {}, el('thead', {}, el('tr', {}, heads.map((h) => el('th', { scope: 'col' }, h)))),
      el('tbody', {}, rows.map((row) => el('tr', {}, row.map((c) => el('td', {}, c ?? '—'))))));
  }
  const schoolName = (d) => [d.res.info.district, d.res.info.school || '학교 미확인', !Flow.key(d) && d.file].filter(Boolean).join(' ');
  const termName = (x) => (x.grade || '?') + '학년 ' + (x.sem || '?') + '학기';
  function printMeeting(list, description) {
    printArea.replaceChildren(el('h1', {}, '학교자율시간 협의회 검토 종합표'),
      el('p', {}, description + ' · 총 ' + list.length + '건 · ' + new Date().toLocaleDateString('ko-KR')),
      hint('선택 범위 안에서 계산한 학기별 시수입니다. 자료 없음은 미운영을 뜻하지 않습니다.'));
    for (const group of Flow.groups(list)) {
      const x = group[0].res.info;
      const hours = [3, 4, 5, 6].map((g) => [g + '학년', Rules.STD.weekHours[g] + '시간',
        ...[1, 2].map((s) => {
          const term = Flow.term(group, g, s);
          return term.total == null ? term.text : term.total + '시간 · ' + term.text;
        })]);
      const detail = group.map((d) => {
        const i = d.res.info;
        const issues = Sheets.readiness(d);
        return [termName(i), i.name || d.file, i.hours, Flow.state(d)[0], Flow.progress(d), issues.why.join(', ') || '가능'];
      });
      const levels = { hold: '판정 보류', fix: '수정 필요', unread: '읽지 못함', check: '확인 필요' };
      const concerns = group.map((d) => d.items.filter((i) => levels[i.level]).map((i) => '[' + levels[i.level] + '] ' + i.title));
      const shared = group.length > 1 ? concerns[0].filter((t) => concerns.every((c) => c.includes(t))) : [];
      const bullets = (title, items) => el('div', {}, el('h3', {}, title), el('ul', {}, items.map((t) => el('li', {}, t))));
      const article = el('article', {}, el('h2', {}, schoolName(group[0]) + ' · ' + (x.year ? x.year + '학년도' : '연도 미확인')),
        table(['학년', '학기 기준', '1학기', '2학기'], hours),
        table(['학년·학기', '활동·과목', '시수', '자동 판정', '검토 상태', '취합 여부·제외 사유'], detail),
        shared.length > 0 && bullets('공통 확인 사항', shared));
      group.forEach((d, j) => {
        const items = concerns[j].filter((i) => !shared.includes(i));
        if (items.length) article.append(bullets(termName(d.res.info) + ' · ' + (d.res.info.name || d.file), items));
      });
      printArea.append(article);
    }
    document.body.classList.add('meeting-print');
    try { window.print(); } finally {
      document.body.classList.remove('meeting-print');
      printArea.replaceChildren();
    }
  }
  function preview({ course, shown, selected, filters, office, current }) {
    const meeting = course == null;
    const title = meeting ? '협의회 종합표' : course ? '붙임3 과목 취합' : '붙임4 활동 취합';
    const ranges = el('div', { className: 'ranges', role: 'group', 'aria-label': '내보낼 범위' });
    const body = el('div', { className: 'previewBody' }), actions = el('div', { className: 'modalActions' });
    const filter = [filters.district, filters.grade && filters.grade + '학년', filters.status, filters.query].filter(Boolean).join(' · ');
    const names = { filtered: '현재 필터', selected: '직접 선택', school: '현재 학교', all: '전체 신청서' };
    const scope = (range) => range === 'school' ?
      docs.filter((d) => Flow.key(d) && Flow.key(d) === Flow.key(current) && (meeting || (d.res.info.kind !== 'activity') === course)) :
      Flow.scope(docs, shown, selected, range, course);
    function display(range) {
      const list = scope(range), report = meeting ? null : Sheets.report(list, course);
      for (const b of ranges.children) b.setAttribute('aria-pressed', String(b.value === range));
      const districts = [...new Set(list.map((d) => d.res.info.district || '관할 미확인'))];
      const description = [names[range], ['filtered', 'selected'].includes(range) && filter,
        districts.length && districts.join('·')].filter(Boolean).join(' / ');
      const count = report ? '취합 ' + report.count + '건 · 제외 ' + report.skipped + '건' : '인쇄 대상 ' + list.length + '건';
      body.replaceChildren(el('h3', {}, count), hint(description));
      if (districts.length > 1) body.append(el('p', { className: 'multi' }, '여러 관할이 포함되어 있습니다. 배부 전에 대상 학교를 확인하세요.'));
      if (list.length) {
        const rows = list.map((d) => {
          const x = d.res.info, r = Sheets.readiness(d);
          const note = meeting ? Flow.state(d)[0] + ' · ' + Flow.progress(d) : r.ready ?
            '포함' + (r.issues.length ? ' · 검토 필요' : '') : '제외 · ' + r.why.join(', ');
          return [schoolName(d), (x.name || d.file) + ' · ' + termName(x), x.hours, note];
        });
        body.append(el('div', { className: 'scroll', tabIndex: 0 },
          table(['관할·학교', '신청서', '시수', meeting ? '상태' : '취합 결과'], rows)));
      } else body.append(hint('대상 신청서가 없습니다. 필터나 선택 범위를 확인하세요.'));
      body.append(hint(meeting ? '인쇄 창에서 PDF로 저장할 수 있습니다. 종합표에는 자동 점검 결과와 검토 상태가 표시됩니다.' :
        report.count ? '학교용·교육지원청용은 포함 건만 담습니다. 검토 내역에는 위 범위의 제외 건과 사유도 담습니다. 제출 전 공식 양식에 옮기세요.' :
          '취합 가능한 행이 없어 검토 내역만 받을 수 있습니다.'));
      const action = button(meeting ? '종합표 인쇄 / PDF 저장' : report.count ? report.count + '건 검토용 엑셀 받기' : '검토 내역만 받기', () => {
        try {
          if (meeting) {
            close();
            printMeeting(list, description);
          } else {
            const book = report.count ? report.sheets : [report.sheets[2]];
            const suffix = report.count ? '_취합검토용' : '_검토내역';
            download(Xlsx.write(book), Rules.STD.year + '_' + (course ? '붙임3_과목' : '붙임4_활동') + '_' + names[range] + suffix + '.xlsx');
            close();
            say(description + ' · ' + count + ' · 검토 내역을 확인하세요.');
          }
        } catch { body.append(el('p', { role: 'alert', className: 'bad' }, '내보내지 못했습니다. 대상과 입력값을 확인한 뒤 다시 시도하세요.')); }
      }, 'main');
      action.disabled = !list.length;
      actions.replaceChildren(button('돌아가기', close), action);
    }
    const rangesToUse = ['filtered', ...(office ? ['selected'] : []), ...(current && Flow.key(current) ? ['school'] : []), 'all'];
    for (const key of rangesToUse) {
      const btn = button(names[key] + ' ' + scope(key).length + '건', () => display(key));
      btn.value = key;
      ranges.append(btn);
    }
    display('filtered');
    show(title + ' · 대상 확인', ranges, body, actions);
  }

  // 판정에 사용한 텍스트를 원본 행 단위로 탐색한다. 읽지 못한 위치를 특정하지 않는다.
  function original(d, item, sheet) {
    const raw = [], lookup = (s) => Extract.dots(s).toLowerCase();
    const push = (where, text) => {
      const value = Extract.flat(text);
      if (value) raw.push({ where, value, normalized: lookup(value) });
    };
    if (sheet?.type === 'plan') {
      for (const t of sheet.terms) push(t.col + '열', [t.year + '학년도', termName(t), '자율시간 ' + t.hours, ...t.activities.map((a) => [a.addr, a.host, a.name, a.hours].join(' '))].join(' · '));
      for (const r of sheet.rows) push(r.row + '행', r.host + ' ' + r.name + ' 합계 ' + r.sum);
    } else if (sheet?.type === 'summary') {
      for (const r of sheet.rows) push(r.row + '행', [r.district, r.school, r.name, termName(r), ...r.parts.flat()].join(' '));
    } else {
      const tables = sheet ? [sheet.schedule.table] : d.doc.L.tables;
      for (const [j, t] of tables.entries()) {
        const rows = new Map();
        for (const c of t.cells) {
          if (!rows.has(c.row)) rows.set(c.row, []);
          if (c.text.trim()) rows.get(c.row).push(c.text);
        }
        for (const [i, cells] of rows) push('표 ' + (j + 1) + ' · ' + (i + 1) + '행', cells.join('  |  '));
      }
      if (!sheet) for (const [j, p] of d.doc.L.paras.entries()) if (!p.table) push('문단 ' + (j + 1), p.text);
    }
    const terms = { noSchool: '학교', school: '학교', noDistrict: '학교', noYear: '적용기간', yearScope: '적용기간',
      week: '운영시수', xsum: '운영시수', hours: '운영시수', min: '운영시수', split: '지도대상', noTerm: '지도대상',
      xname: '활동명', name: d.res.info.kind === 'activity' ? '활동명' : '과목명', teacher: '지도교사', matname: '교재/자료명' };
    const hintTerm = terms[item?.id] || (item?.where || '').split(' > ').pop();
    const query = el('input', { type: 'search', placeholder: '원문 전체에서 찾기', 'aria-label': '원문 검색',
      value: hintTerm && raw.some((r) => r.normalized.includes(lookup(hintTerm))) ? hintTerm : '' });
    const out = el('div', { className: 'raw', tabIndex: 0 });
    const count = hint('');
    function search() {
      const found = raw.filter((r) => r.normalized.includes(lookup(query.value)));
      count.textContent = '관련 문구 검색 결과 ' + found.length + '행 · 문서에서 추출한 순서이며 원본 쪽수와 다를 수 있습니다.';
      out.replaceChildren(...found.map((r) => el('div', {}, el('b', {}, r.where), el('p', {}, r.value))));
      if (!found.length) out.append(hint('검색 결과가 없습니다. 원본 파일에서 확인하세요.'));
      out.scrollTop = 0;
    }
    query.oninput = search;
    search();
    const ref = item ? el('div', { className: 'ref' }, el('h3', {}, item.title), item.detail && el('p', {}, item.detail),
      item.how && el('p', {}, item.how), hint([item.where, item.basis].filter(Boolean).join(' · '))) : null;
    show('원문과 근거', hint(sheet ? sheet.file + ' · ' + sheet.name : d.file),
      el('div', { className: 'sourceGrid' + (ref ? ' split' : '') }, ref,
        el('div', {}, el('div', { className: 'row' }, query, button('전체 보기', () => { query.value = ''; search(); })), count, out)));
  }
  return { preview, show, close, download, original };
}
