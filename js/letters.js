'use strict';
// 현재 범위의 학교별 문안만 만든다. 전송 기능은 없다.
function createLetters({ el, reports, docs, desk, school, opinionText, schoolText, current, labels, diffLine, keyOf }) {
  const $ = s => document.querySelector(s);
  const button = (text,click,className='')=>el('button',{type:'button',className,on:{click}},text);
  const name = d => [d.res.info.district,d.res.info.school].join(' ');
  const title = d => {
    const x=d.res.info;
    return `${x.grade || '?'}학년 ${x.sem || '?'}학기 · ${x.name || '이름 미확인'}`;
  };
  const kinds = { opinion:'검토 의견서', request:'보완 요청서', compare:'수정 전후표' };
  function requestText(d) {
    const issues = d.items.filter(i=>['fix','hold','check','unread'].includes(i.level) && !Sheets.resolved(d,i) && !i.advisory);
    const lines = issues.map((i,j)=>{
      const mark=d.marks[keyOf(i)];
      return [`${j+1}. [${labels[i.level]}] ${i.title}`,i.how,[i.where,i.basis].filter(Boolean).join(' · '),
        !Sheets.joint(d,i) && mark?.request && mark.message?.trim()].filter(Boolean).join('\n   ');
    });
    lines.push(...Inspection.publicLines(d,'request'));
    const missing = Sheets.readiness(d).why;
    if (missing.length) lines.push('취합 전 확인 · '+missing.join(' / '));
    if (!lines.length) return '';
    return ['■ '+title(d),...lines].join('\n\n');
  }
  function compareText(d) {
    const props = {school:'학교명',district:'관할',name:'이름',year:'학년도',grade:'학년',sem:'학기',hours:'운영 시수',subjects:'편성 교과',establishment:'설립 구분'};
    const changes=Object.entries(props).flatMap(([k,v])=>{
      const before=String(d.prev.info[k]??''),after=String(d.res.info[k]??'');
      return before===after?[]:[v+'　'+(before||'미확인')+' → '+(after||'미확인')];
    });
    const sections = Object.entries({left:'남은 항목',added:'새 지적',fixed:'해소',unknown:'재확인 필요'}).flatMap(([k,label])=>
      d.diff[k].map(i=>'['+label+'] '+i.title));
    return ['■ '+title(d),diffLine(d),...changes,...sections].join('\n');
  }
  function textFor(group,kind) {
    const complete=Flow.full(docs,group).length===group.length;
    const note=complete?'':'일부 신청서만 선택했습니다. 학교 전체 초안은 사용하지 않았습니다.';
    const heading=[name(group[0])+' · '+Rules.STD.year+'학년도 학교자율시간 '+kinds[kind],note];
    let stale=false;
    if (kind==='opinion') {
      const entry=group.length>1 && complete && school.get(Flow.key(group[0]));
      const base=group.length>1 ? schoolText(group) : opinionText(group[0]);
      stale=!!entry && entry.base!==base || group.some(d=>d.draft!==undefined && d.base!==opinionText(d));
      heading.push(...group.map(title),'',entry ? entry.text : group.length>1 ? base : group[0].draft ?? base);
    } else {
      if (kind==='request') heading.push('아래 내용을 원본과 대조하고 해당 사항을 보완해 주시기 바랍니다. 확인이 필요한 항목은 근거 자료를 함께 알려 주세요.');
      heading.push(group.map(kind==='request'?requestText:compareText).join('\n\n'));
    }
    return {text:heading.filter(Boolean).join('\n\n'),stale};
  }
  function preview() {
    const {shown,selected,direct,office}=desk.range();
    const active=current();
    const scopes = {filtered:shown,all:docs};
    if (office) scopes.selected=Flow.scope(docs,shown,selected,'selected',null);
    if (active && Flow.key(active)) scopes.school=Flow.full(docs,[active]);
    const rangeNames={filtered:'현재 필터',all:'전체 신청서',selected:'직접 선택',school:'현재 학교'};
    const select=(label,options)=>el('label',{},label,el('select',{'aria-label':label,on:{change:display}},
      Object.entries(options).map(([value,title])=>el('option',{value},title))));
    const type=select('문서 종류',kinds);
    const range=select('출력 범위',Object.fromEntries(Object.entries(scopes).map(([k,list])=>[k,rangeNames[k]+' '+list.length+'건'])));
    range.lastChild.value=office && direct?'selected':office?'filtered':scopes.school?'school':'filtered';
    const body=el('div',{className:'previewBody'}), actions=el('div',{className:'modalActions'});
    function display() {
      const kind=type.lastChild.value, list=scopes[range.lastChild.value];
      const known=list.filter(d=>!Flow.needsSchool(d));
      const target=known.filter(d=>kind==='compare'?d.diff:kind==='request'?requestText(d):true);
      const groups=Flow.groups(target);
      const warning=reports.outsideSelection(target,shown,range.lastChild.value);
      const letters=groups.map(g=>({...textFor(g,kind),label:name(g[0]),count:g.length}));
      const stale=letters.filter(l=>l.stale);
      const summary=el('div',{className:'letterSummary',role:'status'},
        el('h3',{},kinds[kind]+' · '+letters.length+'개 학교 · 신청서 '+target.length+'건'),
        el('p',{className:'hint'},`학교·관할·학년도 미확인 ${list.length-known.length}건 제외 · 해당 문서 없음 ${known.length-target.length}건 제외`),
        groups.length>0 && el('p',{className:'recipient'},groups.map(g=>name(g[0])).join(' · ')));
      body.replaceChildren(summary,
        el('p',{className:'hint'},'학교별로 내용을 펼쳐 배부 대상을 확인하세요. PDF 저장은 인쇄 창에서 선택합니다. 인쇄물은 학교마다 새 쪽으로 시작합니다.'));
      if (warning) body.append(el('p',{className:'multi'},warning));
      if (!list.length) body.append(el('p',{className:'bad'},'출력할 신청서가 없습니다. 출력 범위를 다시 선택하세요.'));
      if (kind==='request') body.append(el('p',{className:'hint'},'미해결 자동 지적과 요청서용으로 선택한 학교 전달 문구를 담습니다. 내부 메모는 제외합니다.'));
      else body.append(el('p',{className:'hint'},'내부 메모는 자동으로 포함되지 않습니다. 직접 작성한 내용은 출력 전에 확인하세요.'));
      if (stale.length) body.append(el('p',{className:'bad'},'작성 후 판정이 바뀐 초안이 있습니다. 해당 신청서의 문안을 확인하고 인쇄하세요.'));
      for (const letter of letters) body.append(el('details',{className:'letter',open:letters.length===1},
        el('summary',{},letter.label+' · '+letter.count+'건'+(letter.stale?' · 초안 재확인':'')),
        el('pre',{},letter.text)));
      const print=button('학교별 인쇄 / PDF 저장',()=>{
        if (warning && !confirm(warning + '\n이 범위로 인쇄할까요?')) return;
        if (stale.length && !confirm('판정 변경이 반영되지 않은 의견서가 있습니다. 문안을 확인했습니까?')) return;
        reports.close();
        const out=$('#printReport');
        out.replaceChildren(...letters.map(l=>el('article',{className:'letter'},el('pre',{},l.text))));
        document.body.classList.add('meeting-print');
        try { window.print(); } finally { document.body.classList.remove('meeting-print'); out.replaceChildren(); }
      },'main');
      print.disabled=!letters.length;
      actions.replaceChildren(button('돌아가기',reports.close),print);
    }
    display();
    reports.show('학교별 문서 출력',el('div',{className:'row'},type,range),body,actions);
  }
  $('#letters').onclick=preview;

  // 자주 쓰는 문구는 이 탭에서만 쓰고 의견서에 삽입한 본문만 기록에 남긴다.
  const phrases=['학기별 운영 시수와 교과별 확보 시수를 대조해 주세요.','세부 지도계획과 평가계획의 성취기준을 확인해 주세요.','수정한 신청서와 관련 자료를 함께 제출해 주세요.'];
  $('#phrases').onclick=()=>{
    const box=$('#opinion'), start=box.selectionStart,end=box.selectionEnd;
    const input=el('textarea',{'aria-label':'추가할 문구',placeholder:'자주 쓰는 문구를 입력하세요.',maxLength:1200,rows:3,value:box.value.slice(start,end).slice(0,1200)});
    const list=el('div',{className:'phrases'});
    function draw() {
      list.replaceChildren(...phrases.map((text,index)=>el('div',{className:'row'},el('p',{},text),button('삽입',()=>{
        reports.close();
        box.setRangeText(text,start,end,'end');
        box.dispatchEvent(new Event('input')); box.focus();
      }),button('삭제',()=>{phrases.splice(index,1);draw();},'link'))));
    }
    draw();
    reports.show('자주 쓰는 문구',el('p',{className:'hint'},'이 창을 닫으면 문구 목록은 초기화됩니다. 선택한 부분 또는 커서 위치에 넣습니다.'),
      list,input,button('목록에 추가',()=>{const value=input.value.trim(); if(value && !phrases.includes(value)) phrases.push(value); input.value='';draw();}));
  };
}
