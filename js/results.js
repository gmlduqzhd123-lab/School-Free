'use strict';
// 화면 전용 아이콘. 신청서 본문은 SVG나 HTML 문자열에 삽입하지 않는다.
function resultIcon(name, size = 19) {
  const paths = {
    arrow: 'M4 12h16m-6-6 6 6-6 6',
    file: 'M14 2H6q-2 0-2 2v16q0 2 2 2h12q2 0 2-2V8zm0 0v6h6M8 12h8m-8 4h5',
    checkfile: 'M14 2H6q-2 0-2 2v16q0 2 2 2h12q2 0 2-2V8zm0 0v6h6M8 14l3 3 5-6',
    chart: 'M3 3v18h18M8 16v-5m5 5V5m5 11V8',
    school: 'M2 21h20M4 21V11l8-5 8 5v10M12 6V2h5v2h-5m-2 17v-6h4v6M2 12l10-6 10 6m-10-1v.6',
    book: 'M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2Zm0 0v15',
    alert: 'M22 12a10 10 0 1 0-20 0 10 10 0 0 0 20 0M12 7v6m0 4v-.1',
    warn: 'M10.3 4.2a2 2 0 0 1 3.4 0l8.1 13.9a2 2 0 0 1-1.7 3H3.9a2 2 0 0 1-1.7-3ZM12 9v4m0 4h.01',
    pass: 'M22 12a10 10 0 1 0-20 0 10 10 0 0 0 20 0M7.5 12l3.1 3.1 6-6',
    pencil: 'M4 16 17 3q1-1 2 0l2 2q1 1 0 2L8 20l-5 1ZM15 5l4 4',
    right: 'M9 5l7 7-7 7',
    left: 'M15 5l-7 7 7 7',
    down: 'M5 9l7 7 7-7',
    up: 'M5 15l7-7 7 7',
    dots: 'M4 12h.03M12 12h.03M20 12h.03',
    sort: 'M8 4v16l-4-4m12 4V4l4 4',
    lock: 'M7 10V7a5 5 0 1 1 10 0v3M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2m6 5v2',
    clipboard: 'M9 5H6q-2 0-2 2v13q0 2 2 2h12q2 0 2-2V7q0-2-2-2h-3M9 3h6v4H9zM8 14l3 3 5-6',
    fold: 'M2 7V5q0-1 2-1h5l3 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2ZM2 10h20',
    time: 'M22 12a10 10 0 1 0-20 0 10 10 0 0 0 20 0M12 6v6l4 2',
    swap: 'M3 8h17l-4-4m5 12H4l4 4',
    save: 'M5 3h11l5 5v11q0 2-2 2H5q-2 0-2-2V5q0-2 2-2Zm2 0v6h9V3m0 18v-8H8v8',
    help: 'M22 12a10 10 0 1 0-20 0 10 10 0 0 0 20 0M9 9a3 3 0 1 1 5 2l-2 1.5V14m0 3v.15',
    plus: 'M12 4v16m-8-8h16',
    list: 'M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1',
  };
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const path = document.createElementNS(ns, 'path');
  svg.setAttribute('class','resultIcon');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('width',size);
  svg.setAttribute('height',size);
  svg.setAttribute('aria-hidden','true');
  path.setAttribute('d', paths[name]);
  svg.append(path);
  return svg;
}

// 같은 항목 순서와 선택 상태를 요약, 표, 원문 대조에 사용한다.
function createResults({ el, button, badge, labels, desk, state, card, showSource, setTab, refresh, changePick, showOpinion }) {
  const $ = s => document.querySelector(s);
  const icon = resultIcon;
  const more = $('#moreTools');
  const rank = ['hold','fix','unread','check','pass','human'];
  const glyph = { hold:'help', fix:'alert', unread:'file', check:'warn', pass:'pass', human:'clipboard' };
  const identity = i => JSON.stringify([i.id,i.title,i.where,i.area]);
  // 같은 파일이라도 학교의 지적 목록과 교육지원청의 전체 표는 읽던 위치가 다를 수 있다.
  const positions = { school:new WeakMap(), office:new WeakMap() };
  const priority = i => i.id==='blocking' ? 1.5 : rank.indexOf(i.level);
  let byArea = false;

  function sequence(d, tab) {
    const matches = i => tab === 'all' ? i.level !== 'human' : tab === 'todo' ? rank.indexOf(i.level) < 4 : i.level === tab;
    const rows = d.items.filter(matches);
    if (!byArea) return rows.sort((a,b) => priority(a) - priority(b));
    const areas = [...new Set(rows.map(i => i.area))];
    return rows.sort((a,b) => areas.indexOf(a.area) - areas.indexOf(b.area));
  }

  function jumpTerm() {
    const gauge = $('.gauge');
    gauge.focus({preventScroll:true});
    gauge.scrollIntoView({block:'center'});
  }

  function header(d, office, edit, reviewState, term) {
    const x = d.res.info;
    const meta = el('div',{className:'resultMeta'}, icon('school',18),
      el('span',{},[x.school?.startsWith(x.district) ? '' : x.district,x.school || '학교 미확인'].filter(Boolean).join(' ')),
      el('span',{},x.year ? x.year+'학년도' : '학년도 미확인'),
      el('span',{},(x.grade || '?')+'학년 '+(x.sem || '?')+'학기'));
    edit.append(icon('pencil',14));
    const name = el('div',{className:'resultName'},el('h2',{},x.name || '이름 미확인'),reviewState);
    const file = el('div',{className:'resultFile'},icon('file',16),el('span',{className:'docName',title:d.file},d.file),edit);
    const list = desk.shown();
    const openFiles = button([icon('fold'),'신청서 목록',el('b',{},list.length),icon('down',15)],()=>{
      if (matchMedia('(max-width:760px)').matches) return desk.listOpen(true);
      $('#rail').scrollIntoView({block:'start'});
      $('#search').focus({preventScroll:true});
    },'listJump');
    const save = button([icon('save',17),'기록 저장'],()=>$('#save').click(),'quickSave');
    const mobileTerm = !office && button([icon('chart',17),'학기 시수'],jumpTerm,'mobileTerm');
    const actions = el('div',{className:'resultActions'},openFiles,mobileTerm,save,more);
    more.title = '파일 추가 및 저장·취합 도구';
    more.setAttribute('aria-label',more.title);
    more.setAttribute('aria-controls','fileTools');
    more.replaceChildren(icon('dots',20));
    const art = el('img',{className:'resultArt',src:'icons/'+(office?'plane':'folder')+'.svg',alt:'',draggable:false});
    const actual = (x.kind==='activity'?'이 활동 ':'이 과목 ')+(x.hours?x.hours+'시간':'시수 미확인');
    const summary = term.total==null?'학기 합계 보류':'학기 '+term.total+' / '+term.target+'시간 · '+term.text;
    const termButton = button([icon('time',17),actual,el('span',{},summary),icon('right',16)],jumpTerm,'termLink');
    return el('header',{className:'resultHead'},art,
      el('div',{className:'resultIdentity'},meta,name,file,office && termButton),
      actions);
  }

  function render(d, {office, tab, checked, clean, diff, term, edit, reviewState, overview, flags, humanProgress}) {
    const items = sequence(d,tab);
    const mode = office ? positions.office : positions.school;
    if (!mode.has(d)) mode.set(d,{});
    const position = mode.get(d);
    const chosen = d.items.includes(position.item) ? position.item : items.find(i=>identity(i)===position.issue);
    const index = Math.max(0,items.indexOf(chosen));
    const selected = items[index];
    const active = position.collapsed ? null : selected;
    const counts = Object.fromEntries(rank.map(k=>[k,d.items.filter(i=>i.level===k).length]));
    counts.todo = d.items.length-counts.human-counts.pass;
    counts.all = d.items.length-counts.human;
    const standard = office ? 'all' : 'todo';
    const name = tab==='human'?'확인 항목':tab==='pass'?'통과 항목':tab==='all'?'점검 항목':'지적';
    function choose(k, item, focus=true) {
      if (item) {
        position.item = item;
        position.issue = identity(item);
      }
      position.collapsed = false;
      setTab(k);
      if (!focus) return;
      const target = $('.spotlight') || $('.nextAction') || $('#issueIndex');
      target.focus({preventScroll:true});
      const r = target.getBoundingClientRect();
      if (r.top < 55 || r.top+Math.min(315,r.height)>innerHeight-80) target.scrollIntoView({block:'start'});
    }
    const advance = n => {
      if (items.length) choose(tab,items[(index+n+items.length)%items.length]);
      else if (counts.todo) choose('todo');
    };
    const next = $('#nextIssueMobile');
    next.disabled = !items.length && !counts.todo;
    next.textContent = items.length>1 ? '다음 '+name : name+' 보기';
    next.onclick = ()=>advance(1);
    const makeTab = (k, text, cls='') => {
      const btn = button(text,()=>choose(tab===k ? standard : k),cls);
      btn.setAttribute('aria-pressed',String(tab===k));
      btn.setAttribute('aria-controls','issueIndex');
      btn.dataset.level = k;
      return btn;
    };
    const todo = makeTab('todo',['고칠 곳 ',el('b',{},counts.todo)]);
    const levels = rank.filter(k=>!['hold','unread'].includes(k) || counts[k] || tab===k);
    const stats = !office && el('div',{className:'tabs resultStats',role:'group','aria-label':'이 신청서 점검 요약'},
      levels.map(k=>makeTab(k,[el('span',{className:'resultSymbol t-'+k},icon(glyph[k],26)),
        el('span',{},labels[k],el('b',{},k==='human'?checked.done+'/'+checked.total:[counts[k],el('small',{},'건')]))],'resultStat')));
    const order = button([icon('sort',17),byArea?'문서 순':'우선순위순'],()=>{
      byArea=!byArea; refresh();
      $('.resultSort').focus({preventScroll:true});
    },'link resultSort');
    order.title=byArea?'우선순위순으로 정렬':'문서 순으로 정렬';
    const tabs = el('div',{className:'tabs',id:'reviewSwitch',role:'group','aria-label':'점검 결과별 보기'},
      office && makeTab('all',['전체 ',el('b',{},counts.all)]),todo,
      office && levels.filter(k=>k!=='human').map(k=>makeTab(k,[labels[k]+' ',el('b',{},counts[k])])),
      d.diff && makeTab('diff','지난번과 비교'),
      !office && tab!=='todo' && tab!=='diff' && el('span',{className:'filteredLevel'},labels[tab]+' '+items.length+'건'),
      !office && order,
      !office && button([icon('chart',16),'학기 시수'],jumpTerm,'link tabletAction'),
      !office && button([icon('file',16),'의견서 보기'],showOpinion,'link tabletAction'));
    const opinion = button(['의견서 보기', icon(office?'file':'arrow',18)],showOpinion,'main opinionBtn');
    opinion.id='showOpinion';
    opinion.setAttribute('aria-controls','side');
    const officeActions = office && el('div',{className:'tableTools'},
      el('h3',{},'점검 결과'),
      el('div',{className:'tabs'},makeTab('human',[icon('clipboard',17),'직접 확인 '+checked.done+'/'+checked.total],'link')),
      order,opinion);
    const opinionSummary = !office && el('div',{className:'draftCard'},
      el('h3',{},icon('checkfile',22),'검토 의견서'),
      el('p',{},'선택한 항목 ',el('b',{id:'pickedCount'}),'이 담겨 있습니다.'),opinion);
    const title = office && el('div',{className:'resultCols','aria-hidden':'true'},
      ['판정','점검 항목','확인 위치','의견서'].map(t=>el('span',{},t)));
    function row(i,n) {
      const open = i===active;
      const human = i.level==='human' && d.over.checked?.includes(i.id);
      const s = i.level==='pass' ? {} : state(d,i);
      const indicator = el('small',{className:'noteIndicator',hidden:!(s.memo?.trim()||s.message?.trim())},'작성함');
      const line = button([badge(human?'확인 완료':labels[i.level],human?'pass':i.level),
        el('strong',{},i.title,indicator,Sheets.joint(d,i) && el('small',{className:'tag t-check'},Sheets.disposition(d,i))),
        office && el('span',{className:'location'},i.area),icon(open?'up':'down',17)],()=>{
          if (open) {
            position.collapsed=true;
            refresh();
            $('#issueIndex .issueLine[aria-current=true]').focus({preventScroll:true});
          } else choose(tab,i);
        },'issueLine t');
      line.setAttribute('aria-current',String(i===selected));
      line.setAttribute('aria-expanded',String(open));
      const tick = office && (i.level==='pass' ? el('span',{className:'pickCell'},'—') :
        el('label',{className:'pickCell'},el('input',{type:'checkbox',checked:s.use,'data-pick':d.items.indexOf(i),
          'aria-label':i.title+' 의견서에 넣기',on:{change:e=>changePick(d,i,e.target.checked)}})));
      const heading = el('div',{className:'issueHead'},line,tick);
      if (!open) return el('div',{className:'issueRow'},heading);
      const nav = el('div',{className:'spotNav'},
        el('b',{},name+'　'+(index+1)+' / '+items.length),
        items.length>1 && button('이전 '+name,()=>advance(-1),'link'),
        button('항목 목록',()=>line.focus(),'link indexJump'),
        items.length>1 && button('다음 '+name+' →',()=>advance(1),'link nextIssue'));
      const next=[...items.slice(n+1),...items.slice(0,n)].find(v=>v.level!=='pass' && v.id!=='blocking' && ['미확인','재확인'].includes(Sheets.disposition(d,v)));
      if(next)nav.append(button('다음 미확인',()=>choose(tab,next),'link nextUnchecked'));
      const openSource = () => showSource(d,items,n,j=>choose(tab,items[j],false));
      return el('section',{className:'issueRow spotlight',tabIndex:-1,'aria-label':i.title},
        heading,card(d,i,openSource),nav);
    }
    const indexBox = el('div',{id:'issueIndex',role:'region','aria-label':'점검 항목 목록',tabIndex:-1},
      tabs,humanProgress,title,
      diff || clean || (items.length ? items.map(row) : el('div',{className:'nextAction',tabIndex:-1},
        '해당하는 항목이 없습니다.',button('전체 지적 보기',()=>choose('todo'),'link'))));
    const sidebar = el('aside',{className:'overview'},overview,opinionSummary,flags);
    const grid = el('div',{className:'resultGrid'},el('div',{className:'issueTable'},officeActions,indexBox),sidebar);
    return { head:header(d,office,edit,reviewState,term), stats, grid };
  }

  function restoreTools() {
    const actions=$('#actions');
    actions.before(more);
    more.removeAttribute('aria-label');
    more.setAttribute('aria-controls','actions');
    more.textContent='저장·취합 도구';
  }
  return {render, restoreTools};
}
