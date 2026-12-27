'use strict';
// 목록을 거르는 조건은 화면 표시와 내보내기에만 적용한다. 원래 시수 판정은 전체 신청서를 사용한다.
function createDesk({ el, docs, reports, notify, current, choose }) {
  const $ = (s) => document.querySelector(s);
  const button = (name, click, props = {}) => el('button', { type: 'button', ...props, on: { click } }, name);
  const badge = (s, level) => el('span', { className: 'tag t-' + level }, s);
  const selected = new Set();
  let office = false, direct = false;
  const controls = { district: $('#district'), status: $('#progress'), grade: $('#grade'), query: $('#search') };
  const filters = () => Object.fromEntries(Object.entries(controls).map(([k, c]) => [k, c.value]));
  const shown = () => {
    const list=Flow.visible(docs, filters()), by=$('#sort').value;
    const rank=['hold','fix','unread','check','human'];
    if (by==='state') list.sort((a,b)=>rank.indexOf(Flow.state(a)[1])-rank.indexOf(Flow.state(b)[1]));
    if (by==='school') list.sort((a,b)=>(Flow.key(a)||'힣').localeCompare(Flow.key(b)||'힣','ko') ||
      (a.res.info.grade||9)-(b.res.info.grade||9) || (a.res.info.sem||9)-(b.res.info.sem||9));
    return list;
  };
  // 학교용 휴대폰에서는 전체 통계와 필터를 목록에서 함께 본다.
  const mobile = matchMedia('(max-width:760px)');
  const short = matchMedia('(max-width:760px) and (max-height:650px)');
  function placeStats() {
    const metrics = $('#metrics');
    if (short.matches) $('#files').after($('#board'));
    else $('.panels').prepend($('#board'));
    if (mobile.matches && !office) $('.listTools').before(metrics);
    else $('#selectionBar').before(metrics);
  }
  mobile.addEventListener('change', placeStats);
  short.addEventListener('change', placeStats);
  placeStats();
  const listButton = $('#toggleList');
  function listOpen(open) {
    document.body.classList.toggle('list-open', open);
    listButton.setAttribute('aria-expanded', String(open));
    listButton.textContent = open ? '닫기' : '목록';
    if (open) {
      if (matchMedia('(max-height:490px)').matches && !$('#filters').hidden) $('#toggleFilters').click();
      $('#rail').setAttribute('role','dialog');
      $('#rail').setAttribute('aria-modal','true');
      $('#closeList').focus();
    } else {
      $('#rail').removeAttribute('role');
      $('#rail').removeAttribute('aria-modal');
    }
  }
  function select(d) {
    listOpen(false);
    choose(d);
    $('#detail').focus({ preventScroll: true });
    if ($('#detail').getBoundingClientRect().top < 0 || matchMedia('(max-width:760px)').matches) {
      $('#detail').scrollIntoView({ block: 'start' });
    }
    const active = $('#files [aria-current="true"]');
    if (active) {
      const box = $('#files'), rect = active.getBoundingClientRect(), bounds = box.getBoundingClientRect();
      if (rect.bottom > bounds.bottom || rect.top < bounds.top) box.scrollTop += rect.top - bounds.top;
    }
  }
  function changeFilter() {
    notify('');
    const list = shown();
    choose(list.includes(current()) ? current() : list[0] || null);
  }
  function clear() {
    Object.values(controls).forEach((c) => { c.value = ''; });
    $('#sort').value = '';
  }
  function jump(dir, test = () => true) {
    const list = shown(), i = list.indexOf(current());
    for (let n = 1; n <= list.length; n++) {
      const d = list[((i < 0 && dir < 0 ? 0 : i) + n * dir + list.length) % list.length];
      if (test(d)) return select(d);
    }
  }
  function navigation() {
    const list = shown(), cur = current(), other = (test) => list.some((d) => d !== cur && test(d));
    const buttons = [button('이전', () => jump(-1), { disabled: !other(Boolean) }),
      button('다음', () => jump(1), { disabled: !other(Boolean) })];
    const trouble = (d) => Flow.has(d, 'fix', 'unread', 'check');
    const next = other(Flow.blocked) ? button('다음 보류 건 →', () => jump(1, Flow.blocked), { className: 'link' }) :
      other(trouble) ? button('지적 있는 다음 신청서 →', () => jump(1, trouble), { className: 'link' }) : null;
    const position = list.includes(cur) ? (list.indexOf(cur) + 1) + ' / ' + list.length : '필터 범위 밖';
    return el('div', { className: 'navigate' }, el('span', {}, position), buttons, next);
  }
  function mode(value) {
    office = value === 'office';
    document.body.classList.toggle('office', office);
    placeStats();
    for (const b of document.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === value));
    $('#modeIntro').textContent = office ? '여러 학교의 신청서를 함께 점검하고 관할별로 결과를 취합하세요.' : '신청서와 시수 편성표를 대조하고, 고칠 곳과 근거를 확인하세요.';
    clear();
    choose(current() || docs[0] || null);
  }
  for (const b of document.querySelectorAll('[data-mode]')) b.addEventListener('click', () => {
    if (b.getAttribute('aria-pressed') !== 'true') mode(b.dataset.mode);
  });
  for (const name of Object.keys(Schools)) $('#district').append(new Option(name, name));
  for (const grade of [3, 4, 5, 6]) $('#grade').append(new Option(grade + '학년', grade));
  for (const name of Object.keys(Flow.tests)) $('#progress').append(new Option(name, name));
  Object.values(controls).forEach((c) => c.addEventListener(c === $('#search') ? 'input' : 'change', changeFilter));
  $('#clearFilters').onclick = () => {
    if (!$('#sort').value && !Object.values(filters()).some(Boolean)) {
      return notify(`이미 전체 ${docs.length}건을 표시하고 있습니다. 파일을 지우려면 ‘모두 비우기’를 누르세요.`);
    }
    clear();
    changeFilter();
    notify(`검색 조건을 초기화했습니다. 전체 ${docs.length}건을 표시합니다.` + (direct ? ' 직접 선택은 유지됩니다.' : ''));
  };
  $('#clearSelection').onclick = () => {
    selected.clear(); direct = false;
    files(shown());
    notify('직접 선택을 해제했습니다. 출력 기본 범위는 현재 필터입니다.');
  };
  $('#selectAll').onchange = (e) => {
    direct = true;
    for (const d of shown()) if (e.target.checked) selected.add(d.id); else selected.delete(d.id);
    files(shown());
  };
  $('#sort').onchange = changeFilter;
  $('#toggleFilters').onclick = e => {
    const hide = !$('#filters').hidden;
    $('#filters').hidden=hide;
    e.currentTarget.setAttribute('aria-expanded',String(!hide));
    e.currentTarget.textContent=hide?'필터 펼치기':'필터 접기';
  };
  $('#closeList').onclick = () => { listOpen(false); listButton.focus(); };
  listButton.onclick = () => listOpen(!document.body.classList.contains('list-open'));
  $('#prevMobile').onclick = () => jump(-1);
  $('#nextMobile').onclick = () => jump(1);
  for (const [id, course] of [['exportActivity', false], ['exportCourse', true], ['meeting', null]]) {
    $('#' + id).onclick = () => reports.preview({ course, shown: shown(), selected, direct, filters: filters(), office, current: current() });
  }
  function stats() {
    const f = filters(), pool = Flow.visible(docs, { ...f, status: '' });
    const names = office ? ['', '판정 보류', '검토 중', '자료 보완 요청', '재검토', '검토 완료'] :
      ['', '판정 보류', '수정 필요', '확인 필요', '취합 가능'];
    const colors = office ? ['', 'hold', 'human', 'fix', 'check', 'pass'] : ['', 'hold', 'fix', 'check', 'pass'];
    $('#metrics').replaceChildren(...names.map((name, i) => {
      const count = name ? pool.filter(Flow.tests[name]).length : pool.length;
      const action = button('', () => {
        $('#progress').value = f.status === name ? '' : name;
        changeFilter();
      }, { 'aria-pressed': String(f.status === name), title: '학교·학년·검색 조건 안에서 센 신청서 수입니다. 상태별로 중복될 수 있습니다.' });
      action.className = 'metric ' + colors[i];
      action.replaceChildren(el('span', {}, name==='자료 보완 요청'?'회신 대기':name || '신청서'), el('b', {}, count));
      return action;
    }));
  }
  function countSelected(list) {
    const n = list.filter((d) => selected.has(d.id)).length;
    $('#selectAll').checked = !!n && n === list.length;
    $('#selectAll').indeterminate = !!n && n !== list.length;
    const outside = selected.size - n;
    $('#selectedCount').textContent = selected.size + '건 선택' + (outside ? ' · 필터 밖 ' + outside + '건' : '');
    $('#clearSelection').hidden = !direct;
    $('#selectionBar').hidden = $('#mobileSelection').hidden = !office || !direct;
    $('#mobileSelection').textContent = $('#selectedCount').textContent+' · 대상 확인';
    $('#inspectSelection').textContent = $('#selectedCount').textContent + ' · 대상 확인';
  }
  function files(list) {
    const box = $('#files'), scroll = box.scrollTop;
    const ids = new Set(docs.map((d) => d.id));
    selected.forEach((id) => { if (!ids.has(id)) selected.delete(id); });
    $('#num').textContent = list.length + '건';
    countSelected(list);
    const names = list.map((d) => {
      const x = d.res.info, [state, level] = Flow.state(d), active = current() === d;
      const name = Flow.key(d) ? x.school : d.file;
      const b = button('', () => select(d), { className: 'file', title: d.file, 'aria-current': String(active) });
      b.replaceChildren(el('b', {}, name),
        el('small', {}, [x.district, !Flow.key(d) && x.school, x.grade && x.grade + '학년', x.sem && x.sem + '학기', x.hours != null && x.hours + '시간'].filter(Boolean).join(' · ')),
        el('span', { className: 'fn' }, x.name || '이름 미확인'),
        office ? el('small',{className:'owner'},'담당 · '+Flow.assignee(d)) : '',
        el('span', { className: 'counts' }, badge(state, level), badge(office && Flow.progress(d)==='자료 보완 요청' ? '회신 대기' : Flow.progress(d), Flow.progress(d)==='자료 보완 요청'?'check':'human')),
        d.diff ? el('small', {}, '수정본 · 고쳐짐 ' + d.diff.fixed.length + '건') : '');
      return el('div', { className: 'fileRow' + (active ? ' selected' : '') },
        office && el('input', { type: 'checkbox', checked: selected.has(d.id), 'aria-label': name + ' ' + d.file + ' 취합 선택', on: { change: (e) => {
          direct = true;
          if (e.target.checked) selected.add(d.id); else selected.delete(d.id);
          countSelected(list);
        } } }), b);
    });
    if ($('#sort').value==='school') {
      let last;
      box.replaceChildren(...names.flatMap((node,i)=>{
        const d=list[i], k=Flow.key(d) || 'unidentified';
        if (last===k) return [node];
        last=k;
        return [el('h3',{className:'schoolGroup'},k==='unidentified'?'학교 확인 필요':d.res.info.district+' · '+d.res.info.school),node];
      }));
    } else box.replaceChildren(...names);
    if (!names.length) box.append(el('p', { className: 'none' }, '검색 결과가 없습니다.'));
    box.scrollTop = scroll;
    for (const id of ['prevMobile', 'nextMobile']) $('#' + id).disabled = !list.some((d) => d !== current());
  }
  function board(list) {
    const root = $('#board'), open = !!root.querySelector('details')?.open;
    const district = $('#district').value;
    const info = el('details', { open, className: 'panel' },
      el('summary', {}, office ? '학교별 진행·시수 현황 · 확인된 학교 '+Flow.totals(list).schools+'곳 / 신청서 '+list.length+'건' :
        '학교별 시수 현황 · ' + list.length + '건'),
      el('p', { className: 'hint' }, '목록과 진행 건수는 현재 필터 기준입니다. 시수는 해당 학교 전체 신청서로 계산하며 필터 밖 자료가 있으면 소계를 함께 표시합니다. 3~6학년은 학년별 한 학기 이상 운영합니다.'));
    // 대량 검토에서 매번 전체 학교 표를 그리지 않고 펼쳤을 때만 만든다.
    if (!open) {
      info.ontoggle = () => { if (info.open && info.isConnected) board(shown()); };
      root.replaceChildren(info);
      return;
    }
    const groups = Flow.groups(list);
    info.append(el('p',{className:'boardTotals'},Flow.summary(list)));
    const matrix = el('div',{className:'matrix',role:'group','aria-label':'학교별 학년·학기 현황'});
    if (office && list.length) info.append(matrix);
    for (const group of groups) {
      const d = group[0], x = d.res.info;
      const label = [x.district, x.school || '학교 미확인', x.year && x.year + '학년도', !Flow.key(d) && d.file].filter(Boolean).join(' ');
      const full = Flow.full(docs,group);
      const grades = [3, 4, 5, 6], missing = grades.filter((grade) => !full.some((a) => a.res.info.grade === grade && a.res.info.sem));
      const rows = grades.map((grade) => el('div', { className: 'gradeRow' }, el('b', {}, grade + '학년'),
        [1, 2].map((sem) => {
          const term = Flow.scopedTerm(group, full, grade, sem);
          const h = term.docs.map((a) => a.res.info.hours || '?').join(' + ');
          const hours = term.total == null ? term.text : h + (term.docs.length > 1 ? ' = ' + term.total : '') + ' / ' + term.target + '시간';
          return el('div', { className: 'term' }, el('span', {}, sem + '학기　' + hours),
            term.total != null && bar(term.total, term.target, term.level), term.total != null && badge(term.text, term.level),
            term.note && el('small',{},term.note));
        })));
      const article=el('article',{className:'group',tabIndex:-1},el('h3',{},label),
        el('p',{className:'hint'},'현재 범위 · '+Flow.summary(group)),
        el('p',{className:'hint'},'담당 · '+[...new Set(group.map(Flow.assignee))].join(' / ')),
        !Flow.needsSchool(d) && missing.length > 0 && el('p', { className: 'hint' }, '자료 없는 학년　' + missing.join('·') + '학년'),
        rows, el('div', { className: 'links' }, group.map((a) => button((a.res.info.name || a.file) + ' · ' + Flow.progress(a), () => {
          info.open = false; select(a);
        }, { className: 'link' }))));
      info.append(article);
      if (office) {
        const openGroup=button(label,()=>{article.focus();article.scrollIntoView({block:'start'});},{className:'link'});
        const cells=grades.map(g=>el('div',{},el('b',{},g+'학년'),[1,2].map(s=>{
          const t=Flow.scopedTerm(group,full,g,s);
          return el('span',{className:'cell '+t.level,title:t.note},s+'학기 '+(t.total==null?t.text:t.total+'시간 '+t.text)+(t.note?' *':''));
        })));
        matrix.append(el('div',{className:'matrixRow'},openGroup,cells));
      }
    }
    if (office && district) {
      const found = new Set(docs.filter((d) => !Flow.needsSchool(d) && d.res.info.district === district).map((d) => d.res.info.school));
      const missing = Schools[district].filter((name) => !found.has(name));
      const registered=Schools[district].length;
      info.querySelector('summary').after(el('p',{className:'hint'},district+' 전체 명단 '+registered+'곳 · 이 창에서 확인 '+(registered-missing.length)+'곳 · 명단 외 확인 '+(found.size-registered+missing.length)+'곳 · * 표시는 현재 범위 밖 신청서 포함'));
      // 후보는 현재 필터와 무관하게 열린 원본 전부를 확인한다.
      info.querySelector('summary').after(el('details', { className: 'roster' }, el('summary', {}, district + ' 미제출 후보 ' + missing.length + '곳'),
        el('p', { className: 'hint' }, '붙임4 명단 중 이 창에 2027학년도 신청서가 없는 학교입니다. 실제 제출 여부를 따로 확인하세요.'), missing.join(', ')));
    } else if (office) info.append(el('p', { className: 'hint' }, '* 표시는 현재 범위 밖 신청서 포함 · 목록에서 관할을 선택하면 미제출 후보를 볼 수 있습니다.'));
    root.replaceChildren(info);
  }
  function bar(hours, target, level) {
    return el('span', { className: 'track ' + level, 'aria-hidden': 'true' },
      el('span', { style: 'width:' + Math.min(100, hours * 100 / target) + '%' }));
  }
  function gauge(d, t) {
    const x = d.res.info;
    if (!t.target || !x.sem) return el('div', { className: 'gauge' }, '학년과 학기를 확인하면 기준 시수가 표시됩니다.');
    const total = t.total ?? x.hours;
    const title = t.total == null ? '개별 시수' : t.docs.length > 1 ? '학기 합계' : '운영 시수';
    const parts = t.docs.map((a) => a.res.info.hours).join(' + ');
    return el('div', { className: 'gauge' },
      el('div', { className: 'line' }, el('strong', {}, title + '　' + (t.total != null && t.docs.length > 1 ? parts + ' = ' : '') +
        (total ?? '미확인') + ' / ' + t.target + '시간'), badge(t.text, t.level)),
      bar(total || 0, t.target, t.level),
      d.termSummary && d.termSummary.ready<d.termSummary.count && el('p',{className:'hint'},
        '검토용 취합 가능 '+d.termSummary.ready+'/'+d.termSummary.count+'건 · 소계 '+d.termSummary.subtotal+'시간입니다. 제외 사유를 확인하세요.'),
      t.total == null && el('p', { className: 'hint' }, '개별 시수를 표시했습니다. 학교와 같은 학기 신청서의 이름·시수를 확인하세요.'));
  }
  function refresh() {
    if (!docs.length) {
      clear(); listOpen(false); selected.clear(); direct=false;
      $('#selectionBar').hidden = $('#mobileSelection').hidden = true;
      $('#metrics').replaceChildren(); $('#board').replaceChildren();
      return;
    }
    const list = shown();
    stats(); files(list); board(list);
    $('#exportActivity').disabled = !docs.some((d) => d.res.info.kind === 'activity');
    $('#exportCourse').disabled = !docs.some((d) => d.res.info.kind !== 'activity');
  }
  $('#mobileSelection').onclick = $('#inspectSelection').onclick = () => $('#letters').click();
  return { range:()=>({shown:shown(), selected, direct, office}), refresh, clear, navigation, gauge, listOpen, shown, select };
}
