'use strict';
// 목록을 거르는 조건은 화면 표시와 내보내기에만 적용한다. 원래 시수 판정은 전체 신청서를 사용한다.
function createDesk({ el, docs, reports, notify, current, choose }) {
  const $ = (s) => document.querySelector(s);
  const button = (name, click, props = {}) => el('button', { type: 'button', ...props, on: { click } }, name);
  const badge = (s, level) => el('span', { className: 'tag t-' + level }, s);
  const selected = new Set();
  let office = false, direct = false;
  const team=el('select',{id:'teamFilter','aria-label':'담당 팀 필터'});
  $('#filters').append(team);
  const controls = { team, district: $('#district'), status: $('#progress'), grade: $('#grade'), query: $('#search') };
  const filters = () => Object.fromEntries(Object.entries(controls).map(([k, c]) => [k, c.value]));
  const shown = () => {
    const list=Flow.visible(docs, filters()), by=$('#sort').value;
    const rank=['hold','fix','unread','check','human'];
    if (by==='serial') list.sort(Inspection.sorted);
    if (by==='state') list.sort((a,b)=>rank.indexOf(Flow.state(a)[1])-rank.indexOf(Flow.state(b)[1]));
    if (by==='school') list.sort((a,b)=>(Flow.key(a)||'힣').localeCompare(Flow.key(b)||'힣','ko') ||
      (a.res.info.grade||9)-(b.res.info.grade||9) || (a.res.info.sem||9)-(b.res.info.sem||9));
    return list;
  };
  // 휴대폰의 첫 화면은 현재 신청서에 집중하고 전체 집계는 목록에서 본다.
  const mobile = matchMedia('(max-width:760px)');
  function placeStats() {
    const metrics = $('#metrics');
    if (mobile.matches) $('#files').after($('#board'));
    else $('.panels').prepend($('#board'));
    if (mobile.matches) $('.listTools').before(metrics);
    else $('#mobileSelection').before(metrics);
    const next=$('#skipToNext');
    if (next) (mobile.matches ? $('.basicLinks') : $('.navigate')).append(next);
  }
  mobile.addEventListener('change', placeStats);
  placeStats();
  $('#rail .railhead h2').prepend(resultIcon('fold',20));
  $('#clearFilters').after(button(resultIcon('plus',18),()=>$('#file').click(),
    {id:'addApplication','aria-label':'신청서 또는 대조 자료 추가',title:'파일 추가'}));
  const listButton = $('#toggleList');
  function listOpen(open) {
    document.body.classList.toggle('list-open', open);
    listButton.setAttribute('aria-expanded', String(open));
    listButton.textContent = open ? '닫기' : '신청서 목록';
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
  function compare(open) {
    const toggle=$('#returnToTable');
    document.body.classList.toggle('comparing',open);
    toggle.setAttribute('aria-expanded',String(open));
    toggle.textContent=open?'점검 결과로':'신청서 비교표';
    $('#railTitle').textContent=open?'신청서 비교표':'신청서 목록';
  }
  function select(d) {
    compare(false);
    listOpen(false);
    choose(d);
    $('#detail').focus({ preventScroll: true });
    if (office || $('#detail').getBoundingClientRect().top < 0 || mobile.matches) {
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
  function navigation(links) {
    const list = shown(), cur = current(), other = (test) => list.some((d) => d !== cur && test(d));
    const buttons = [button('‹ 이전 신청서', () => jump(-1), { id:'prevMobile', disabled: !other(Boolean) }),
      button('다음 신청서 ›', () => jump(1), { id:'nextMobile', disabled: !other(Boolean) })];
    const trouble = (d) => Flow.has(d, 'fix', 'unread', 'check');
    const next = other(Flow.blocked) ? button('다음 보류 건 →', () => jump(1, Flow.blocked), { className: 'link' }) :
      other(trouble) ? button('지적 있는 다음 신청서 →', () => jump(1, trouble), { className: 'link' }) : null;
    const position = list.includes(cur) ? (list.indexOf(cur) + 1) + ' / ' + list.length : '필터 범위 밖';
    const nav=el('div', { className: 'navigate' }, el('b', {}, '신청서 '+position), buttons);
    if (next) {
      next.id='skipToNext';
      (mobile.matches ? links : nav).append(next);
    }
    return nav;
  }
  function mode(value) {
    office = value === 'office';
    showCheckFilters();
    compare(false);
    document.body.classList.toggle('office', office);
    placeStats();
    for (const b of document.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === value));
    clear();
    choose(current() || docs[0] || null,true);
  }
  for (const b of document.querySelectorAll('[data-mode]')) b.addEventListener('click', () => {
    if (b.getAttribute('aria-pressed') !== 'true') mode(b.dataset.mode);
  });
  for (const name of Object.keys(Schools)) $('#district').append(new Option(name, name));
  for (const grade of [3, 4, 5, 6]) $('#grade').append(new Option(grade + '학년', grade));
  for (const name of Object.keys(Flow.tests)) $('#progress').append(new Option(name, name));
  function showCheckFilters(){
    for(const o of $('#progress').options)if(o.value.startsWith('점검표'))o.hidden=!office;
    $('#sort option[value=serial]').hidden=!office;
    $('#search').placeholder=office?'교번·학교·활동·파일·담당자 검색':'학교·활동·파일·담당자 검색';
  }
  showCheckFilters();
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
  function displayScope(list) {
    const included=new Set(list);
    const range=direct ? Flow.scope(docs,list,selected,'selected',null) : list;
    const known=range.filter(d=>!Flow.needsSchool(d));
    const schools=new Set(known.map(Flow.key)).size;
    const excluded=range.length-known.length;
    const outside=range.filter(d=>!included.has(d));
    const name=direct?'직접 선택':'현재 필터';
    const summary=name+' '+range.length+'건'+(outside.length?' · 필터 밖 '+outside.length+'건':'');
    $('#scopeName').textContent=summary;
    $('#rangePreview').textContent=summary+' · 대상 확인 ›';
    $('#mobileSelection').textContent=summary+' · 대상 확인 ›';
    $('#scopeCount').replaceChildren(el('b',{},'학교 '+schools+'곳 · 신청서 '+known.length+'건'));
    if (excluded) $('#scopeCount').append(el('span',{className:'bad'},'학교 정보 미확인 '+excluded+'건 제외'));
    const label=d=>{
      const x=d.res.info;
      return el('div',{className:'scopeItem'},
        !included.has(d) && badge('필터 밖','check'),
        Flow.needsSchool(d) && badge('출력 제외','hold'),
        el('b',{},[x.district,x.school || d.file].filter(Boolean).join(' ')),
        el('small',{},(x.grade||'?')+'학년 '+(x.sem||'?')+'학기 · '+(x.name||'이름 미확인')));
    };
    const box=$('#scopeList');
    // 범위를 바꾼 뒤에도 필터 밖에 남은 학교를 먼저 확인할 수 있게 한다.
    box.replaceChildren(...outside.map(label),...range.filter(d=>included.has(d)).map(label));
    if (!range.length) box.append(el('p',{className:'hint'},direct?
      '선택한 신청서가 없습니다. 출력할 신청서를 체크하거나 필터 범위를 사용하세요.':'해당하는 신청서가 없습니다. 필터를 확인하세요.'));
    box.scrollTop=0;
    const d=current();
    $('#reading').textContent=d?'열람 중　'+[d.res.info.school||d.file,d.res.info.name].filter(Boolean).join(' · '):'열람 중인 신청서 없음';
  }
  function countSelected(list) {
    const n = list.filter((d) => selected.has(d.id)).length;
    $('#selectAll').checked = !!n && n === list.length;
    $('#selectAll').indeterminate = !!n && n !== list.length;
    const outside = selected.size - n;
    $('#selectedCount').textContent = selected.size + '건 선택' + (outside ? ' · 필터 밖 ' + outside + '건' : '');
    $('#clearSelection').hidden = !direct;
    $('#selectionBar').hidden = $('#returnBar').hidden = !office;
    $('#mobileSelection').hidden = !office || !direct;
    if (office) displayScope(list);
  }
  function chooseBox(d,list,name) {
    return el('label',{className:'chooseBox'},el('input',{
      type:'checkbox',checked:selected.has(d.id),'aria-label':name+' '+d.file+' 취합 선택',
      on:{change:e=>{
        direct=true;
        if (e.target.checked) selected.add(d.id); else selected.delete(d.id);
        countSelected(list);
      }}
    }));
  }
  function fileNode(d,list,table) {
    const x=d.res.info, [state,level]=Flow.state(d), active=current()===d;
    const name=Flow.key(d) ? x.school : [x.school,d.file].filter(Boolean).join(' · ');
    const b=button('',()=>select(d),{className:'file',title:d.file,'aria-current':String(active)});
    const row={className:'fileRow'+(active?' selected':'')};
    const p=Flow.progress(d), waiting=office && p==='자료 보완 요청';
    const progress=badge(waiting?'회신 대기':p,waiting?'check':p==='검토 완료'?'pass':'human');
    const extra=d.diff && el('small',{},'수정본 · 고쳐짐 '+d.diff.fixed.length+'건');
    const term=[x.grade && x.grade+'학년',x.sem && x.sem+'학기'].filter(Boolean).join(' ');
    const hours=x.hours ? x.hours+'시간' : '시수 미확인';
    const school=el('b',{},name);
    const activity=el('span',{className:'fn'},x.name || '이름 미확인');
    if (table) {
      if (x.district && !name.startsWith(x.district)) school.prepend(el('span',{className:'compactDistrict'},x.district+' · '));
      if(Inspection.serial(d))school.prepend(el('span',{className:'serialBadge'},Inspection.serial(d)+' '));
      b.replaceChildren(school,activity,extra || '');
      const read=el('td',{},b);
      if (active) b.prepend(el('span',{className:'readingBadge'},'열람 중'));
      const td=(...nodes)=>el('td',{},...nodes);
      return el('tr',{...row,on:{click:e=>{
        if (!e.target.closest('button,label,input') && !window.getSelection()?.toString()) select(d);
      }}},td(chooseBox(d,list,name)),read,td(x.district || '미확인'),td(term || '미확인'),td(hours),
        td(badge(state,level)),td(progress,d.inspection?el('small',{},'점검표 '+d.inspection.stats.done+'/16'):''),td(Flow.assignee(d)));
    }
    b.replaceChildren(school,
      el('small',{},[x.district,term,hours].filter(Boolean).join(' · ')),activity,
      office ? el('small',{className:'owner'},(Inspection.serial(d)?'교번 '+Inspection.serial(d)+' · ':'')+'담당 · '+Flow.assignee(d),
        d.inspection?' · 점검표 '+d.inspection.stats.done+'/16':'') : '',
      el('span',{className:'counts'},active && office && badge('열람 중','pass'),badge(state,level),progress),extra || '');
    return el('div',row,office && chooseBox(d,list,name),b);
  }
  function files(list) {
    const filter=team.value;
    const teams=[...new Set(docs.map(d=>d.over.team).filter(Boolean))].sort();
    team.hidden=!office || !teams.length;
    team.replaceChildren(new Option('전체 팀',''),...teams.map(k=>new Option(k,k)));
    if(teams.includes(filter))team.value=filter;
    const box = $('#files'), scroll = box.scrollTop;
    const ids = new Set(docs.map((d) => d.id));
    selected.forEach((id) => { if (!ids.has(id)) selected.delete(id); });
    $('#num').textContent = list.length + '건';
    $('#railTitle').textContent=document.body.classList.contains('comparing')?'신청서 비교표':'신청서 목록';
    countSelected(list);
    const table=office && !mobile.matches;
    const names=list.map(d=>fileNode(d,list,table));
    if (table && names.length) {
      const headers=['선택','학교 · 활동/과목','관할','학년·학기','시수','자동 판정','검토 상태','담당자'];
      box.replaceChildren(el('table',{className:'compareTable','aria-label':'학교별 신청서 비교표'},
        el('thead',{},el('tr',{},headers.map(title=>el('th',{scope:'col'},title)))),
        el('tbody',{},names)));
    } else if ($('#sort').value==='school') {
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
  }
  mobile.addEventListener('change',()=>{ compare(false); if (docs.length) files(shown()); });
  $('#returnToTable').onclick=()=>{
    const open=!document.body.classList.contains('comparing');
    compare(open);
    if (!open) {
      $('#detail').focus();
      $('#detail').scrollIntoView({block:'start'});
      return;
    }
    const row=$('#files [aria-current="true"]');
    (row || $('#clearFilters')).focus({preventScroll:true});
    if (row) row.scrollIntoView({block:'nearest'});
    $('#rail').scrollIntoView({block:'start'});
  };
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
    if(office && list.some(d=>d.inspection))info.append(CheckView.board(el,list,select));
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
          const h = term.docs.map((a) => a.res.info.hours ?? '?').join(' + ');
          const hours = term.paths?.some(p=>p.path) ? term.paths.map(p=>p.path+' '+p.total+'시간').join(' / ') : term.total == null ? term.text : h + (term.docs.length > 1 ? ' = ' + term.total : '') + ' / ' + term.target + '시간';
          return el('div', { className: 'term' }, el('span', {}, sem + '학기　' + hours),
            term.total != null && bar(term.total, term.target, term.level), term.total != null && badge(term.text, term.level),
            term.note && el('small',{},term.note));
        })));
      const article=el('article',{className:'group',tabIndex:-1},el('h3',{},label),
        el('p',{className:'hint'},'현재 범위 · '+Flow.summary(group)),
        el('p',{className:'hint'},'검토 완료 '+group.filter(d=>Flow.progress(d)==='검토 완료').length+'/'+group.length+' · 공동 협의 '+group.filter(Flow.tests['공동 협의']).length+' · 미확인 '+group.filter(Flow.tests['미확인 항목 있음']).length+
          ' · 회신 대기 '+group.filter(d=>Flow.progress(d)==='자료 보완 요청'||d.items.some(i=>Sheets.disposition(d,i)==='담당자 질의')).length+
          ' · 재검토 '+group.filter(Flow.tests['재검토']).length),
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
    const section=el('section',{className:'gauge'},el('h3',{},resultIcon('chart',22),'학기 시수',
      button('학교별 현황',()=>{
        if (mobile.matches) listOpen(true);
        const panel=$('#board details');
        panel.open=true;
        panel.scrollIntoView({block:'center'});
      },{className:'link'})));
    if (!t.target || !x.sem) {
      section.append(el('p',{className:'hint'},'학년과 학기를 확인하면 기준 시수가 표시됩니다.'));
      return section;
    }
    const total = t.total ?? x.hours;
    const docsHere = t.paths?.length ? t.docs : [d];
    const title = t.total==null ? '개별 시수' : t.docs.length>1 ? '학기 합계' : '운영 시수';
    const currentList=shown();
    const colors=['#2656eb','#64a9fb','#33bcb1','#806be4'];
    const bars=el('div',{className:'termMeter','aria-hidden':'true'});
    const parts=el('div',{className:'termParts'});
    docsHere.forEach((a,j)=>{
      const info=a.res.info;
      const color=colors[j%colors.length];
      if (info.hours) bars.append(el('span',{style:'background:'+color+';width:'+100*info.hours/Math.max(t.target,total)+'%'}));
      const content=[el('i',{style:'background:'+color}),el('span',{},info.name || a.file,
        !currentList.includes(a) && el('small',{},' · 필터 밖')),el('b',{},info.hours!=null?info.hours+'시간':'미확인')];
      parts.append(a!==d && currentList.includes(a) ?
        button(content,()=>select(a),{className:'termPart',title:a.file+' 열기'}) :
        el('div',{className:'termPart'},content));
    });
    section.append(el('div',{className:'meterValue'},el('strong',{},total ?? '미확인'),
      el('span',{},'/ '+t.target+'시간'),badge(t.text,t.level)),bars,parts);
    if (t.paths?.some(p=>p.path)){
      bars.replaceChildren();
      bars.hidden=true;
      section.append(el('p',{className:'termFormula'},'학교 개설 '+t.count+'건 · 학생별 이수'),
        ...t.paths.map(p=>el('p',{className:'hint'},p.path+' · '+p.count+'개 · '+p.members.map(v=>v.hours).join(' + ')+' = '+p.total+' / '+t.target+'시간')));
    }
    if(t.reason)section.append(el('p',{className:'hint'},t.reason));
    if(t.below?.length)section.append(el('p',{className:'hint'},'10시간 미만 '+t.below.length+'개 · '+t.below.map(a=>a.name+' '+a.hours+'시간').join(', ')));
    const sum=t.total!=null && t.docs.length>1 ? t.docs.map(a=>a.res.info.hours).join(' + ')+' = ' : '';
    if(!t.paths?.some(p=>p.path))section.append(el('p',{className:'termFormula'},title+'　'+sum+(total??'미확인')+' / '+t.target+'시간'));
    if (d.termSummary && d.termSummary.ready<d.termSummary.count) section.append(el('p',{className:'hint'},
      '검토용 취합 가능 '+d.termSummary.ready+'/'+d.termSummary.count+'건 · 소계 '+d.termSummary.subtotal+'시간입니다. 제외 사유를 확인하세요.'));
    if (t.total==null) section.append(el('p',{className:'hint'},'이 신청서의 개별 시수입니다. 학교와 같은 학기 신청서의 이름·시수를 확인하세요.'));
    return section;
  }
  function refresh() {
    if (!docs.length) {
      clear(); listOpen(false); compare(false); selected.clear(); direct=false;
      $('#selectionBar').hidden = $('#mobileSelection').hidden = $('#returnBar').hidden = true;
      $('#scopeList').replaceChildren();
      $('#reading').textContent='';
      $('#metrics').replaceChildren(); $('#board').replaceChildren();
      return;
    }
    if(team.value && !docs.some(d=>d.over.team===team.value))team.value='';
    const list = shown();
    stats(); files(list); board(list);
    $('#exportActivity').disabled = !docs.some((d) => d.res.info.kind === 'activity');
    $('#exportCourse').disabled = !docs.some((d) => d.res.info.kind !== 'activity');
  }
  $('#rangePreview').onclick = $('#mobileSelection').onclick = $('#inspectSelection').onclick = () => $('#letters').click();
  return { range:()=>({shown:shown(), selected, direct, office}), refresh, clear, navigation, gauge, listOpen, shown, select };
}
