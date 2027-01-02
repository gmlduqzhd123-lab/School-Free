'use strict';
// 같은 신청서의 대조 결과와 검토 기록을 연결한다. 원본이 아닌 사용자의 기록만 저장한다.
function createCommittee({el,button,docs,sheets,review,reports,st,notify,refresh}) {
  const hint=text=>el('p',{className:'hint'},text);
  const table=(title,heads,rows)=>el('div',{className:'evidenceTable',tabIndex:0,role:'region','aria-label':title},
    el('table',{},el('thead',{},el('tr',{},heads.map(s=>el('th',{scope:'col'},s)))),
      el('tbody',{},rows.map(row=>el('tr',{},row.map((v,j)=>el(j?'td':'th',j?{}:{scope:'row'},v??'미상')))))));
  const note=(area,id,title,detail,level='check',basis=Rules.BASIS.range)=>({
    area,id,title,detail,level,basis,where:area,how:'근거·연계표에서 원본을 대조하고 검토 근거를 기록하세요.'
  });
  function prepare(){
    const groups=new Map();
    for(const d of docs){
      const x=d.res.info, key=Flow.key(d), main=review.linked(d,'plan'), companion=review.linked(d,'companion');
      const embedded=d.doc.schedule && {schedule:d.doc.schedule,file:d.file};
      const plans=[embedded,main,companion].filter(Boolean);
      d.cohort=Cohort.compare(x,plans);
      const annual=d.doc.schedule?.blocks.some(b=>b.year===x.year && b.grade===x.grade) &&
        d.doc.schedule.rows.find(r=>r.kind==='grand')?.vals[x.grade]?.total;
      x.annual=d.cohort?.annual??(annual||null);
      const references=sheets.filter(s=>s.type==='plan'||s.schedule);
      d.planLabel=plans.length ? plans.map(s=>s.file+' · '+(s.schedule?.failed?'형식 미인식':
        s.example?'예시 제외':s===embedded?'본문 편성표':s===main?'연결 편성표':'학년군 대조표')).join(' / '):
        d.over.planState || (references.length?'미연결 편성표 '+references.length+'건':'본문에 없음 · 별도 제출 여부 미확인');
      d.similarity=[];d.peers=0;
      if(!key || !Policy.hasName(x.name))continue;
      if(!groups.has(key))groups.set(key,[]);
      const group=groups.get(key), data=Cohort.content(review.assembled(d));
      for(const other of group){
        const a=other.d.res.info;
        if(d.hash===other.d.hash || (x.grade===a.grade && Policy.nameKey(x.name)===Policy.nameKey(a.name)))continue;
        if(!data.rows.length || !other.data.rows.length)continue;
        d.peers++; other.d.peers++;
        const match=Cohort.compareContent(data,other.data);
        if(!match)continue;
        d.similarity.push({...match,other:other.d});
        other.d.similarity.push({...match,other:d,examples:match.examples.map(([l,r])=>[r,l])});
      }
      group.push({d,data});
    }
  }
  function extend(d){
    const x=d.res.info, c=d.cohort;
    const main=review.linked(d,'plan');
    const area='교육과정 편성표';
    const side=review.linked(d,'companion');
    if(side && c && !Cohort.compare(x,[side]).terms.some(t=>t.grade!==x.grade && t.files.length))
      d.items.push(note(area,'companionYear','대조표에 연속된 학년도가 없습니다',side.file+' · 전년 또는 후속 계획의 학년·연도를 확인하세요.','hold'));
    if(c && !c.gaps.length && !c.conflicts.length) d.items=d.items.filter(i=>i.id!=='band');
    if(!d.doc.schedule && !main){
      d.items=d.items.map(i=>i.id!=='sch'?i:{...i,detail:d.planLabel,
        ...d.over.planState==='미제출'?{level:'fix',title:'편성표 미제출 확인'}:
          d.over.planState==='형식 미인식'?{title:'첨부한 편성표의 형식을 읽지 못했습니다'}:{}});
    }
    if(x.establishment==='사립'){
      for(const i of d.items)if(['range','art음악','art미술'].includes(i.id) || i.id==='planRange' && !main?.incomplete)i.level='check';
    }
    if(c && c.terms.some(t=>t.files.length)){
      if(c.conflicts.length)d.items.push(note(area,'planConflict','연결한 편성표의 값이 다릅니다',c.conflicts.join(' / '),'hold'));
      if(c.gaps.length && !d.items.some(i=>i.id==='cohort'))d.items.push(note(area,'cohort','학년군 시수를 확인하지 못한 학기',c.gaps.join(' · ')));
      for(const r of c.outside){
        if(d.items.some(i=>i.id==='planRange' && i.area==='엑셀 대조' && i.detail?.includes(r.name+' ') || i.id==='art'+r.name || i.id==='range' && i.title.includes(r.name)))continue;
        d.items.push(note(area,'planRange',x.grade+'학년 '+r.name+' 학년군 합계 재확인',
          r.total+'시간 · '+bounds(r)+' · 특례는 적용 근거를 확인하세요.'));
      }
      if(x.establishment==='사립')d.items.push(note(area,'exception','사립학교 적용 기준 확인','특례 적용 여부와 근거를 기록하세요.'));
    }
    for(const m of d.similarity){
      const a=m.other.res.info, vertical=x.grade!==a.grade;
      d.items.push({...note('내용 비교',vertical?'hierarchy':'similar',
        a.grade+'학년 「'+a.name+'」와 수업 내용 비교',m.count+'개 수업 내용 일치 · 대표 차시를 대조하세요.',
        'check','협의 기준 · 수업의 위계와 심화는 직접 확인'),advisory:true});
    }
  }
  function decorate(d){
    const x=d.res.info, seen=new Map();
    const addresses=new Map();
    for(const row of review.assembled(d).standards||[])addresses.set(row.code,row.location);
    for(const i of d.items){
      const k=i.id+'|'+i.title;
      seen.set(k,(seen.get(k)||0)+1);
    }
    // 동명 지적은 원문 위치와 내용으로 구분한다. 배열 순서가 바뀌어도 메모는 따라간다.
    for(const i of d.items){
      const ref=Criteria.reference(i,x);
      if(seen.get(i.id+'|'+i.title)>1)i.instance=[i.area,i.where,i.code,i.detail].join('·');
      const hours=/편성표|시수|취합|대조/.test(i.area)||/^(h4|week|neis|xmax|xsum)$/.test(i.id);
      const lesson=/성취|계획|내용/.test(i.area)||/^h[0-3]$/.test(i.id);
      const keys=hours?['plan','companion','summary']:lesson?['lesson']:i.id==='h6'?['material']:[];
      i.rule=ref?.id;
      if(i.area==='내용 체계와 성취기준' && !i.where?.includes('행')){
        const places=Extract.codes([i.title,i.detail].join(' ')).map(k=>addresses.get(k.code)).filter(Boolean);
        if(places.length)i.where=[i.where,...new Set(places)].filter(Boolean).join(' · ');
      }
      i.stamp=JSON.stringify([Criteria.revision,d.hash,Flow.key(d),x.grade,x.sem,x.kind,x.name,
        i.level,i.basis,i.id==='planRange' && i.detail,x.subjects,
        i.scope && docs.filter(a=>Flow.key(a)===Flow.key(d) && a.res.info.grade===x.grade && a.res.info.sem===x.sem)
          .map(a=>[a.hash,a.res.info.hours,a.res.info.name,a.res.info.path]).sort(),keys.map(k=>{const s=review.linked(d,k);return s && [s.hash,s.name];}),
        hours && [x.hours,x.annual,x.path,d.over.parts,d.over.pathBasis],lesson && d.over.scale]);
    }
  }
  function bounds(r){
    return r.bounds ? r.bounds[1]+(isFinite(r.bounds[2])?'~'+r.bounds[2]:' 이상'):'직접 확인';
  }
  const status={pass:'범위 안',hold:'보류',fix:'상한 초과',check:'담당자 확인'};
  const value=v=>v??'미상';
  const panels=new WeakMap();
  function panel(d,t){
    const x=d.res.info, {coverage:c,lesson:l,support:s}=d.res, doc=review.assembled(d);
    const source=(text,query,linked=true)=>button(text,()=>reports.original(d,{query},linked?review.linked(d,'lesson'):null),'link');
    const box=el('details',{id:'evidencePanel',className:'evidencePanel'},el('summary',{},'점검 근거와 연계표',
      el('small',{},c?.total?'성취수준 대응 '+c.matched+'/'+c.total:'성취수준 미확인')));
    const section=(name,...body)=>box.append(el('section',{},el('h3',{},name),...body));
    section('학기별 시수와 개설 수',hint([value(x.year)+'학년도',value(x.grade)+'학년 '+value(x.sem)+'학기',t.text,t.reason].filter(Boolean).join(' · ')),
      table('학기별 개설과 최소 시수',['활동·과목','이수 경로','시간','최소 '+Rules.STD.minHours+'시간과 비교'],t.docs.map(a=>{
        const y=a.res.info;
        return [y.name,y.path||'공통',y.hours,y.hours==null?'미확인':y.hours<Rules.STD.minHours?(Rules.STD.minHours-y.hours)+'시간 부족':'충족'];
      })),
      t.paths?.map(p=>el('p',{},(p.path||'공통')+' · 학생별 '+p.count+'건 · '+(p.count>1?p.members.map(a=>a.hours).join(' + ')+' = ':'')+p.total+'시간 / 표준 '+t.target+'시간 · '+(p.delta?(p.delta>0?'+':'')+p.delta+'시간':'일치'))),
      hint((t.opening==='hold'?'개설 수 확인 보류':'학교 개설 '+t.count+'건')+' · 교육과정 '+status[t.opening]+' / NEIS '+status[t.registration]+' · '+Rules.BASIS.max),
      hint('공통분은 모든 경로에 한 번씩 반영합니다. 아래 자료 연결 설정에서 이수 경로를 지정하세요. 붙임4의 행별 29시간 미만 표시는 분할 편성의 학기 합계와 다를 수 있습니다.'));
    if(s){
      section('관련 교과와 교육 내용',table('교육 내용 대조',['검토 위치','원문 또는 확인할 점'],[
        [source('편성 교과','편성 교과',false),'원본 '+(d.doc.form1?.subjects?.join('·')||'미확인')+' / 검토값 '+(x.subjects.join('·')||'미확인')+' / 코드 표지 '+(s.codes.join('·')||'미확인')+' / 수업 '+value(s.topic)],
        [source('필요성','필요성',false),s.need||'학교·지역 여건을 확인하세요.'],
        [source('교재·교사','지도교사',false),'교재·자료 '+(doc.form1?.material || '자료명 미확인')+' / 지도교사 '+(doc.form1?.teacher || '확보 방안 미확인')+' · 자료 활용과 지도 방안의 적합성은 직접 확인'],
        [source('목표','목표',false),s.goal||'미확인'],
        [source('핵심 아이디어','핵심 아이디어'),s.ideas.join(' / ')||'미확인'],
        ...Object.entries(doc.system?.cats||{}).map(([k,v])=>[source(k,k),v||'미확인']),
        ...s.context.map(v=>['범주 적합성 확인',v]),
        ...s.typos.map(v=>[source('오탈자·용어 후보',v.split(' · ')[1]),v]),
        ...(doc.codeCandidates||[]).map(v=>['번호 해석 확인',v.text+' · '+v.location])
      ]),hint(s.ideaMatch?'목표와 유사하여 일반화된 진술인지 검토 필요':'다른 상황에도 적용할 수 있는 진술인지, 범위가 지나치게 넓거나 좁지 않은지 확인하세요.'),
      hint('국가 교육과정 대조 자료의 버전 미확인 · 직접 확인에서 학년 수준과 범주 통합, 기존 교과와의 차이, 중립성·헌법 가치·권리, 용어를 검토하세요.'));
    }
    if(c && l){
      const rows=[];
      for(const std of doc.standards||[]){
        const a=s.domains.find(v=>v.no===std.area);
        const teachings=doc.unit?.rows.filter(r=>r.codes.some(k=>k.code===std.code))||[];
        const levels=c.groups.filter(g=>g.code===std.code);
        const name=levels.map(g=>[g.rows.map(r=>r.lv).join('·'),...g.issues,g.same.length?'동일 진술':'',g.ambiguous?'통합 대응 확인':'',!g.required?'양식 확인':''].filter(Boolean).join(' / ')).join(', ');
        rows.push([a?.name||'번호 '+std.area,source(std.code,std.code),
          source(teachings.map(v=>v.lessonText).join(', ')||'지도 확인',std.code),
          source(levels.map(g=>[g.when,g.location].join(' ')).join(' / ')||'평가 확인',std.code),
          source(name||'진술 확인',std.code)]);
      }
      for(const a of s.domains)if(!doc.standards?.some(k=>k.area===a.no))
        rows.push([a.name,source('기준 확인',a.name),'—','—','—']);
      section('영역부터 성취수준까지',
        hint((x.kind==='activity'?'서식2 17쪽 [5과생태01-01]':'서식4 21쪽 [4과디탐02-02]')+
          ' · 학년, 편성 교과 첫 글자, 명칭 2~3자, 영역 번호, 일련번호 순서 · '+(x.kind==='existing'?'기승인 원안과 올해 예시를 함께 확인하세요.':'지침의 앞 글자 표기와 예시의 약칭을 대조하세요.')),
        hint('내용 영역 '+(s.domains.length || s.state || '미확인')+' · 운영 '+value(l.expected)+'시간 / 마지막 '+l.last+' · 고유 '+l.unique+'개 · 분모 '+(l.den.join(', ')||'미표기')),
        hint('대응 '+c.matched+'/'+c.total+' · '+c.bundles+'묶음 · 유효 진술 '+c.statements+'개 · 평가 '+c.rows+'행 / '+c.entries+'항목 · 과제 문구 '+c.tasks+'종 · '+(c.required?.join('·')||'단계 미확인')),
        table('성취기준 연계표',['영역','성취기준','지도 차시','평가 시기·위치','수준'],rows),
        hint((x.kind==='activity'?'활동 서식2의 기준별 대응 확인':'과목 서식4의 통합 평가와 기승인 원안의 적용 범위 확인')+(c.explicitTasks?' · 평가 과제 원문을 대조했습니다.':' · 별도 과제가 불분명한 경우 수업·평가 방법 조합을 셉니다.')+' 평가 횟수를 정하지 않습니다.'));
    }
    const b=d.cohort;
    section('같은 학생의 4개 학기',hint(d.planLabel),
      ...['plan','companion'].map(k=>review.linked(d,k)).filter(Boolean).map(v=>button(v.file+' 원문',()=>reports.original(d,null,v),'link')),
      b && hint(b.terms.map(t=>t.name+' · '+value(t.total)+' ('+(t.files.join(' / ')||'미연결')+')').join('　')),
      b && b.terms.some(t=>t.files.length) && el('details',{},el('summary',{},'학년군 교과별 시수와 계산 위치'),
        hint('각 칸은 증감 전 원시수 → 조정 교과 시수 + 자율시간 반영분 = 조정 후 시수입니다. 표에 없는 값은 미상으로 두고 확인된 학기만 더합니다.'),
        table('학년군 시수',['교과·교과군',...b.terms.map(v=>v.name),'합계','허용 범위'],b.rows.map(r=>[r.name,
          ...r.values.map(v=>el('span',{},value(v.before)+' → '+value(v.base)+' + '+value(v.flex)+' = '+value(v.after),el('small',{},v.at))),
          r.total??(r.values.some(v=>v.after!=null)?'부분합 '+r.partial:'미확인'),bounds(r)+(r.outside?' · 범위 이탈':'')]))),
      b?.conflicts.map(hint),hint('사립 등 특례와 순증·끝수 처리는 담당자 근거를 확인하세요.'));
    section('같은 학교의 수업 비교',hint(d.peers?'비교 자료 '+d.peers+'건 · 일치 후보 '+d.similarity.length+'건':'비교 자료 없음'),
      ...d.similarity.map(m=>{
        const a=m.other.res.info;
        return el('div',{},hint('일치 '+m.count+'개 · '+m.signals.map(k=>({goal:'목표',ideas:'핵심 아이디어',std:'성취기준'})[k]).join('·')+' · 위계와 심화는 직접 확인'),
          table('대표 차시',[x.grade+'학년 '+x.name,a.grade+'학년 '+a.name],m.examples.map(pair=>pair.map(v=>[v.lessonText,v.topic,v.content].join(' ')))));
      }));
    box.append(el('details',{},el('summary',{},'적용 기준 · '+Criteria.revision),
      hint('2027 전남·여수 · 전남 붙임1(2026.6.) 및 여수 활동 서식3 대조 · 시행일·정정본과 실제 NEIS는 미확인'),
      table('규칙별 근거',['번호','범위','기준','근거','쪽','확인 상태'],Criteria.refs.map(r=>[r.id,r.types,r.unit+' · '+r.value,r.kind,r.pages,r.status]))));
    const previous=panels.get(d);
    for(const [n,item] of [box,...box.querySelectorAll('details')].entries()){
      if(previous?.[n])item.open=previous[n].open;
    }
    panels.set(d,[box,...box.querySelectorAll('details')]);
    return box;
  }
  const states=['미확인','직접 확인','보완','해당 없음','공동 협의','팀 검토','담당자 질의','회신 완료'];
  const field=(label,node)=>el('label',{},label,node);
  function decision(d,i){
    const s=st(d,i), a=s.decision||{};
    const choose=el('select',{'aria-label':'검토 처리 상태'},states.map(k=>new Option(k,k)));
    choose.value=Sheets.disposition(d,i)==='재확인'?'미확인':a.state||Sheets.disposition(d,i);
    const controls={};
    const input=(key,name,date=false)=>{
      const node=controls[key]=el(date?'input':'textarea',{'aria-label':name,maxLength:3000,value:key==='memo'?s.memo:a[key]||''});
      if(date)node.type='date'; else node.rows=2;
      return field(name,node);
    };
    const error=el('p',{className:'bad',role:'alert'});
    const save=()=>{
      const state=choose.value, values=Object.fromEntries(Object.entries(controls).map(([k,n])=>[k,n.value.trim()]));
      const {memo,...resolution}=values;
      if(state!=='미확인' && !values.basis)return error.textContent='확인한 근거나 사유를 기록하세요.';
      if(state==='회신 완료' && !(values.reply && values.result && values.date))return error.textContent='회신 근거와 결론, 처리일이 필요합니다.';
      if(state==='담당자 질의' && !values.query)return error.textContent='질의할 내용을 입력하세요.';
      s.memo=memo;s.decision={state,...resolution,stamp:i.stamp};
      if(i.scope)for(const peer of docs){
        if(peer===d)continue;
        const same=peer.items.find(v=>v.id===i.id && v.scope===i.scope);
        if(!same)continue;
        st(peer,same).decision={state,...resolution,stamp:same.stamp};
        if(peer.over.review==='검토 완료')peer.over.review='재검토';
        Records.log(peer,i.title+' · '+state+' (학기 공통)');
      }
      if(i.level==='human'){
        const checked=new Set(d.over.checked||[]);
        if(['직접 확인','해당 없음','회신 완료'].includes(state))checked.add(i.id);else checked.delete(i.id);
        d.over.checked=[...checked];
      }
      if(d.over.review==='검토 완료')d.over.review='재검토';
      Records.log(d,i.title+' · '+state+(values.date?' · '+values.date:''));
      reports.close(); refresh();
      document.querySelector('.spotlight .caseReview')?.focus();
    };
    reports.show('항목별 검토와 공동 협의',el('h3',{},i.title),
      i.scope && hint('같은 학기의 신청서에 처리 상태와 근거가 함께 반영됩니다. 내부 메모는 이 신청서에만 남습니다.'),
      hint('검토 기록에만 남습니다. 회신을 기록해도 원본의 수치 오류와 필수 절차는 그대로 남습니다.'),
      el('div',{className:'committeeFields'},field('검토 처리 상태',choose),input('date','처리일',true),
        input('basis','확인 근거·사유'),input('memo','내부 메모'),input('query','질의 내용'),input('reply','회신 근거'),input('result','처리 결론')),
      error,el('div',{className:'modalActions'},button('취소',reports.close),button('기록하고 다시 점검',save,'main')));
  }
  function action(d,i,message){
    const state=Sheets.disposition(d,i), ref=Criteria.reference(i,d.res.info);
    const recommendation=i.id==='h0' && d.res.support?.ideaMatch?'목표와 유사하여 일반화된 진술인지 검토해 주세요.':
      i.id==='miss' && d.res.lesson?.missing.length?d.res.lesson.missing.join(', ')+'차시 누락 여부를 확인해 주세요.':
      i.title.replace(/입니다[.]?$/,'')+' · '+(i.how||'원본을 확인해 주세요.');
    return el('div',{className:'caseActions'},
      button(state+' · 검토 기록',()=>decision(d,i),'caseReview '+(Sheets.joint(d,i)?'joint':'')),
      button('전달 문구 추천',()=>{
        if(!message.value.trim()){message.value=recommendation;message.dispatchEvent(new Event('input'));}
        else notify('직접 작성한 문구를 유지했습니다.');
        message.closest('details').open=true;message.focus();
      },'link'),ref && el('small',{},ref.id+' · '+ref.kind));
  }

  function coordination(){
    const roster=el('textarea',{rows:6,maxLength:50000,value:docs.agenda?.roster||'','aria-label':'대상 명단'});
    const date=el('input',{type:'datetime-local',value:docs.agenda?.meeting||'','aria-label':'최종 협의 일정'});
    const summary=el('p',{role:'status',className:'hint'});
    let assignments;
    function check(){
      const map=new Map(), numbers=new Map();assignments=[];
      let invalid=0,matched=0;
      for(const line of roster.value.split(/\r?\n/).filter(k=>k.trim())){
        const parts=line.split(/[,\t]/).map(v=>v.trim()), [district,school,team,reviewer,deadline,serial]=parts;
        const key=JSON.stringify([district,school]);
        if(parts.length<2 || parts.length>6 || (serial && (!Inspection.validNumber(serial) || numbers.has(+serial))) || !district || !school || team?.length>200 || reviewer?.length>60 || map.has(key) ||
          (deadline && (!/^\d{4}-\d{2}-\d{2}$/.test(deadline) || !Number.isFinite(Date.parse(deadline)) || new Date(deadline).toISOString().slice(0,10)!==deadline))){
          invalid++;continue;
        }
        const group=docs.filter(d=>!Flow.needsSchool(d) && d.res.info.district===district && d.res.info.school===school);
        if(serial)numbers.set(+serial,key);
        map.set(key,group);
        if(group.length) matched++;
        for(const d of group) assignments.push({d,fields:Object.fromEntries(Object.entries({team,reviewer,deadline,serial,serialSchool:serial===undefined?undefined:Flow.key(d)}).filter(([,v])=>v!==undefined))});
      }
      const pending=new Map(assignments.map(a=>[a.d,a.fields.serial]));
      for(const d of docs){
        const n=pending.get(d)??Inspection.serial(d), x=d.res.info;
        if(n && numbers.has(+n) && numbers.get(+n)!==JSON.stringify([x.district,x.school]))invalid++;
      }
      summary.textContent='대상 '+map.size+'교 · 일치 '+matched+'교 / 신청서 '+assignments.length+'건 · 미연결 '+(map.size-matched)+'교 · 교번·중복·형식 오류 '+invalid+'행';
      return !invalid;
    }
    roster.oninput=check;check();
    reports.show('대상 명단과 협의 일정',hint('한 줄에 관할,학교명,담당 팀,담당자,기한(YYYY-MM-DD),교번 순으로 입력하세요. 교번은 선택 사항이며 예시는 여수,가상초등학교,A,담당,2027-01-20,07 입니다. 탭도 사용할 수 있습니다. 학교와 관할이 일치해야 적용됩니다.'),
      hint('입력한 열은 기존 배정을 바꿉니다. 빈 열은 배정을 지우고 생략한 열은 유지합니다. 신청서별 변경은 담당 정보에서 하세요.'),
      el('div',{className:'committeeFields'},field('대상 명단',roster),field('최종 협의 일정',date)),summary,
      el('div',{className:'modalActions'},button('취소',reports.close),button('명단 적용',()=>{
        if(!check())return;
        docs.agenda={roster:roster.value,meeting:date.value};
        for(const {d,fields} of assignments){
          Object.assign(d.over,fields);
          Records.log(d,'명단에서 담당·기한 및 교번 적용');
        }
        reports.close();refresh();
      },'main')));
  }
  const coord=button('팀·일정',coordination,'link');
  coord.id='coord';
  document.querySelector('#filters').append(coord);
  return {prepare,extend,decorate,panel,action,decision};
}
