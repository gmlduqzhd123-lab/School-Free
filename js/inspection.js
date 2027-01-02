// 검토위원용 점검표. 서식의 16개 판정과 원문으로 돌아갈 수 있는 세부 지적을 구분한다.
(function(root,make){
  if(typeof module==='object' && module.exports) module.exports=make(require('./flow'),require('./sheets'),require('./policy'),require('./criteria'));
  else root.Inspection=make(root.Flow,root.Sheets,root.Policy,root.Criteria);
})(globalThis,function(Flow,Sheets,Policy,Criteria){
  'use strict';
  const groups=['활동\n계획서','활동\n세부\n계획안\n기타','기타'];
  const spec=[
    ['name','활동명','자동','01 28','name xname','활동명','학교 전체 신청서가 모였는지 확인하세요. 비교할 다른 활동이 없으면 중복 여부를 단정하지 않습니다.'],
    ['subject','관련\n교과(군)','보조','01 02 03','subject subjectGroup acthost planHost','편성 교과','사회·도덕은 실제 편성 교과를 구별합니다. 복수 선택은 융합 근거와 함께 대조하세요.'],
    ['term','해당 학년(군)\n수업 시간 확보','자동','05 06 07 08 OPEN','min hours week xsum xmax neis split actsem actsplit uterm esem grade sem','운영 시수','3·4학년 29시간, 5·6학년 32시간이 표준입니다. 한 활동은 한 학기에 편성하며 두 학기로 나누지 않습니다.'],
    ['band','','보조','04 09 10','sch schgrade schyear cohort companionYear annual band grand bandsum planYear planConflict exception','교육과정 편성표','동일한 학생의 두 학년도 네 학기를 대조합니다. 빈칸은 0으로 간주하지 않습니다.'],
    ['range','','자동','04 10','range art음악 art미술 over planRange cell rowsum diffsum colsum net nog nogroup cutmix memo note planExample planConflict exception','교육과정 편성표','교과군과 창체의 범위, 체육·예술 감축 제한과 개별 교과의 감축 정도를 살펴보세요.'],
    ['plan','','자동','03 04 11','acthours noact actname actsem acthost planName planHours planSum planYear planHost planConflict planExample summaryHours contentsum parts','운영 시수','확보 교과와 편성 교과를 구별해 활동명·학기·수업 시간을 대조합니다.'],
    ['need','필요성, 목표, 내용','직접','12 13','f_필요성 f_목표 f_내용','필요성','학교 여건과 목표, 활동 내용이 연결되는지 확인합니다. 교재와 지도교사 확보도 함께 살펴보세요.'],
    ['goal','성격 및 목표','직접','12','need title2','필요성 및 목표','활동의 성격과 목표가 학생 수준에 적합한지 판단합니다.'],
    ['idea','핵심아이디어','보조','14 15','ideas','핵심 아이디어','다른 맥락에도 적용되는 진술인지, 범위가 지나치게 넓거나 좁지 않은지 확인합니다.'],
    ['code','내용체계 및\n성취기준','보조','19 20 21 22','std dupcode code codename codemix codeseq codespace codeUnread domainUnknown domainMissing stdend','성취기준','학년·교과·약칭·영역·일련번호를 확인합니다. 기존 국가 성취기준은 별도 원문으로 대조합니다.',
      ['코드와 일련번호','기존 기준과 진술 중복 여부','명시된 영역별 기준 존재 여부']],
    ['category','','보조','16 17 18 22','system cats categoryAlias','내용 체계','기본 범주명이 있으면 인정합니다. 자체 명칭은 기본 범주 병기를 확인하세요. 지식·이해는 개념과 원리, 과정·기능은 사고와 탐구, 가치·태도는 습득과 내면화를 살펴봅니다.',
      ['범주명과 병기','범주별 내용 요소','내용 요소와 성취기준의 연결']],
    ['lessons','지도의 실제','자동','23 24','unit miss total den odd oddmax dup rev','차시','마지막 번호와 실제 고유 차시 수, 분모를 구분합니다.'],
    ['peers','','보조','28 29','similar hierarchy samecontent','학습 주제','예를 들어 3·4학년이 모두 자전거를 다루더라도 각 학년의 과제와 발달 단계에 따른 심화 정도를 비교합니다.'],
    ['coverage','평가 계획','자동','25 26','eval elost enocode levelCode ambiguousLevel elevel esame ecopy','평가 계획','모든 성취기준이 평가계획에 있는지와 수준별 진술이 완전한지를 따로 대조합니다.'],
    ['quality','','직접','25 26','ewhen emethod ehow elesson early emark eorder','평가 방법','평가 도구로 성취기준에 제시된 수행을 확인할 수 있는지 판단합니다.',
      ['평가 요소','평가 방법','평가 기준과 성취수준']],
    ['text','기타\n확인','자동','25 27 30','stdtext ustd ughost ulost eghost codeUnread','성취기준','본문·지도·평가의 숫자, 부정어와 진술 차이를 확인하세요. 중립성·저작권·용어는 상세 점검에서 별도로 검토합니다.']
  ].map(([id,area,mode,refs,ids,source,help,checks=[]],i)=>({
    id,area,mode,source,help,checks,no:i+1,group:groups[i<7?0:i<15?1:2],
    refs:refs.split(' ').map(n=>n==='OPEN'?n:'R'+n), ids:ids.split(' ')
  }));
  const byId=new Map(spec.map(r=>[r.id,r]));
  const symbols=['','○','△','×'];
  const validNumber=n=>typeof n==='string' && /^\d{1,4}$/.test(n) && +n>0;
  const serial=d=>d.over.serialSchool===Flow.key(d) && validNumber(d.over.serial)?d.over.serial:'';
  function owner(d){
    const x=d.res.info;
    return JSON.stringify([Flow.key(d),x.grade,x.sem,x.kind,x.name]);
  }
  function prepare(d){
    const key=owner(d);
    if(d.over.sheetOwner!==key){
      d.over.sheetOwner=key; d.over.rubric={}; delete d.over.sheetNote;
    }
  }
  const sorted=(a,b)=>(+serial(a)||Infinity)-(+serial(b)||Infinity) ||
    (Flow.key(a)||'').localeCompare(Flow.key(b)||'','ko') ||
    a.res.info.grade-b.res.info.grade || a.res.info.sem-b.res.info.sem ||
    (a.res.info.name||'').localeCompare(b.res.info.name||'','ko');
  function assign(docs,d,number){
    const key=Flow.key(d);
    if(!key || Flow.needsSchool(d))return '학교·관할·학년도를 먼저 확인하세요.';
    if(number && !validNumber(number))return '교번은 1~4자리 양수로 입력하세요.';
    if(number && docs.some(v=>Flow.key(v)!==key && +serial(v)===+number))return '다른 학교에서 사용 중인 교번입니다.';
    for(const v of docs)if(Flow.key(v)===key)Object.assign(v.over,{serial:number,serialSchool:key});
    return '';
  }
  // 학교를 바꾸거나 여러 기록을 합친 뒤에도 교번 충돌을 놓치지 않는다.
  function numberSchools(docs){
    const numbers=new Map();
    for(const group of Flow.groups(docs)){
      const used=new Set(group.map(serial).filter(Boolean));
      for(const d of group){
        d.serialConflict=used.size>1;
        if(used.size===1 && !serial(d))Object.assign(d.over,{serial:[...used][0],serialSchool:Flow.key(d)});
        if(!serial(d))continue;
        const other=numbers.get(+serial(d));
        if(other && Flow.key(other)!==Flow.key(d))d.serialConflict=other.serialConflict=true;
        else numbers.set(+serial(d),d);
      }
    }
    const bad=new Set(docs.filter(d=>d.serialConflict).map(d=>+serial(d)));
    for(const d of docs)if(serial(d) && bad.has(+serial(d)))d.serialConflict=true;
  }
  // 원문을 기록 파일에 복제하지 않는 변경 감지용 값. 파일 확인은 Records.fingerprint가 맡는다.
  function tag(value){
    const s=JSON.stringify(value);
    let a=5381,b=17;
    for(let j=0;j<s.length;j++){
      const c=s.charCodeAt(j);
      a=(Math.imul(a,33)^c)>>>0; b=(Math.imul(b,65599)+c)>>>0;
    }
    return s.length+'-'+a+'-'+b;
  }
  const short=s=>s==null || s===''?'미확인':String(s);
  const together=list=>list.filter(Boolean).join(' · ')||'미확인';
  const unitRows=doc=>(doc.unit?.rows||[]).map(v=>[v.lessonText,v.topic,v.content,v.std,v.timing]);
  const byCode=doc=>(doc.standards||[]).map(v=>[v.code,v.text]);
  function evidence(d,doc,group,mates,review){
    const x=d.res.info, support=d.res.support, c=d.res.coverage, l=d.res.lesson, f=doc.form1||{};
    const t=Flow.term(group,x.grade,x.sem), b=d.cohort, plan=review.linked(d,'plan');
    const all=group.filter(v=>v.res.info.kind==='activity');
    const names=all.map(v=>[v.res.info.grade,v.res.info.sem,v.res.info.name]).sort();
    const standards=byCode(doc);
    const statements=new Map(standards.map(([code,text])=>[code,Criteria.canonical(text)]));
    function matches(list){
      const seen=new Set();
      for(const row of list||[]){
        if(!row.codes.length && row.std)return false;
        for(const [index,k] of row.codes.entries()){
          const text=Criteria.canonical(Criteria.statement(row.std,row.codes,index));
          if(!text || text!==statements.get(k.code))return false;
          seen.add(k.code);
        }
      }
      return seen.size===standards.length && seen.size>0;
    }
    // 같은 코드를 여러 차시에 다시 기재해도 진술이 그대로면 대조 결과는 유지한다.
    const distinctText=list=>[...new Set((list||[]).map(v=>Criteria.canonical(v.std)).filter(Boolean))].sort();
    const evals=(doc.eval||[]).map(e=>[e.codes.map(k=>k.code),e.std,e.when,e.task,e.method,e.how,e.levels.map(l=>[l.lv,l.code,l.text])]);
    const missing=standards.map(v=>v[0]).filter(k=>!evals.some(e=>e[0].includes(k)));
    const band=b?.terms.map(v=>[v.name,v.total,v.parts]);
    const data=b && !b.gaps.length && !b.conflicts.length;
    const unit=unitRows(doc);
    const active=all.filter(v=>v!==d && Policy.hasName(v.res.info.name));
    const match=plan?.type==='plan'?Sheets.byTerm(plan,x)?.activities.filter(a=>Policy.nameKey(a.name)===Policy.nameKey(x.name)):null;
    const schedule=plan?.schedule||doc.schedule;
    const row=schedule?.rows?.filter(r=>r.kind==='activity' && Policy.nameKey(r.name)===Policy.nameKey(x.name));
    const amount=match?.length===1?match[0].hours:row?.length===1?row[0].vals[x.grade]?.['h'+x.sem]:null;
    const annual=!!t.reason;
    const value=(text,ok,input,detail='')=>({text,ok:!!ok,input,detail});
    const codes=standards.map(v=>v.join(' ')).join('\n');
    const peerLines=d.similarity.flatMap(m=>m.examples.map(pair=>pair.map((r,j)=>
      [j?m.other.res.info.grade:x.grade,'학년 ',r.lessonText,' ',r.topic,' ',r.content].join('')).join('\n'))).join('\n\n');
    const categories=Object.entries(doc.system?.cats||{}).map(([k,v])=>k+' · '+v).join('\n');
    return {
      name:value(Flow.needsSchool(d)?'학교 미확인 · 다른 파일과 비교 보류':'확인된 학교의 활동 '+names.length+'건',active.length && active.length===all.length-1,names,
        names.map(([g,s,name])=>(g||'?')+'학년 '+(s||'?')+'학기 · '+short(name)).join('\n')),
      subject:value('편성 교과 · '+(x.subjects.join(', ')||'미확인'),x.subjects.length,[x.subjects,support.codes,support.topic],
        '코드 표지 '+together(support.codes)+' / 수업 내용 '+short(support.topic)),
      term:value('개별 '+short(x.hours)+'시간 · '+t.text+' / 표준 '+short(t.target)+'시간',t.level==='pass'&&!annual && x.hours>=10,
        [x.hours,x.path,x.annual,t.docs.map(v=>[v.res.info.name,v.res.info.hours,v.res.info.path,v.res.info.annual]).sort()],
        together([...t.paths?.map(p=>(p.path||'공통')+' '+p.members.map(a=>a.hours).join(' + ')+' = '+p.total+'시간')||[],t.reason])),
      band:value(b?.gaps.length?'미확인 '+b.gaps.join(' / '):'학년군 '+short(b?.rows.at(-1)?.total)+'시간',data,band,
        b?.terms.map(t=>t.name+' · '+short(t.total)+'시간').join('\n')),
      range:value(!data?'네 학기를 모두 대조해야 합니다':b.outside.length?'범위 이탈 '+b.outside.length+'건':'학년군 기준 범위 안',
        data&&!b.outside.length,[band,x.establishment],b?.rows.filter(r=>r.bounds).map(r=>r.name+' '+short(r.total)+' / '+r.bounds[1]+'~'+(isFinite(r.bounds[2])?r.bounds[2]:'이상')).join('\n')),
      plan:value('배정표 '+short(amount)+'시간 · 운영계획 '+short(x.hours)+'시간',amount!=null && amount===x.hours,
        [amount,x.hours,x.subjects,plan?.hash,d.over.parts],d.planLabel),
      need:value(together([support.need,f.goal,f.content]),support.need && f.goal && f.content,
        [support.need,f.goal,f.content,f.teacher,f.material],together([f.teacher,f.material])),
      goal:value(short(doc.needText||support.goal),doc.needText,[doc.needText,support.goal]),
      idea:value(together(support.ideas),support.ideas.length && !support.ideaMatch,[support.ideas,support.goal],
        '목표 · '+short(support.goal)+(support.ideaMatch?'\n목표와 유사한 표현이 있습니다.':'')),
      code:value('영역 '+(support.domains.length||'미확인')+' · 성취기준 '+standards.length+'개',standards.length && support.domains.length,
        [standards,support.domains,x.subjects],codes),
      category:value(categories||'범주 미확인',!!categories && !support.context.length,[categories,standards,support.context],
        [...support.context,codes].join('\n')),
      lessons:value('운영 '+short(x.hours)+'시간 · 고유 '+l.unique+'개 · 마지막 '+l.last+'차시',
        x.hours && l.unique===x.hours && !l.missing.length && !l.duplicate.length && !l.outside.length,
        [x.hours,unit.map(v=>v[0])],together([l.missing.length?'누락 '+l.missing.join(', '):'',l.duplicate.length?'중복 '+l.duplicate.join(', '):'',unit.map(v=>v[0]).join(' / ')])),
      peers:value(d.peers?'비교 자료 '+d.peers+'건 · 일치 후보 '+d.similarity.length+'건':'비교 자료 없음',d.peers && !d.similarity.length,
        mates,peerLines||'같은 학교의 다른 학년 자료를 열고 지도 내용을 대조하세요.'),
      coverage:value('평가계획 '+(standards.length-missing.length)+'/'+standards.length+' · 수준 대응 '+c.matched+'/'+c.total,
        c.total && c.matched===c.total && !missing.length,[standards,evals,d.over.scale],
        [missing.length?'평가계획 미확인 '+missing.join(', '):'',...c.groups.map(g=>together([g.code,g.rows.map(r=>r.lv).join('·'),...g.issues,g.location]))].filter(Boolean).join('\n')),
      quality:value('평가 과제 '+c.tasks+'종 · 유효 진술 '+c.statements+'개',c.tasks && c.statements,[standards,evals],
        evals.map(e=>together([e[0].join('·'),e[3],e[4],e[5],...e[6].map(l=>l[0]+' '+l[2])])).join('\n')),
      text:value('본문 '+standards.length+'개 · 지도 '+unit.length+'행 · 평가 '+evals.length+'항목',
        matches(doc.unit?.rows) && matches(doc.eval) && !doc.codeCandidates?.length,
        [standards,distinctText(doc.unit?.rows),distinctText(doc.eval)],codes)
    };
  }
  function build(d,doc,group,mates,review){
    const x=d.res.info;
    if(x.kind!=='activity'||!d.res.support)return null;
    const key=Flow.key(d);
    const data=evidence(d,doc,group,mates,review);
    const identity=!!key && !Flow.needsSchool(d) && x.grade && x.sem && Policy.hasName(x.name);
    const rows=spec.map(r=>{
      const items=d.items.filter(i=>[i,...(i.kids||[])].some(q=>r.ids.includes(q.id)));
      const problems=items.filter(i=>i.level!=='pass' && !Sheets.resolved(d,i));
      const conflict=problems.some(i=>i.level==='fix');
      const pending=problems.some(i=>Sheets.joint(d,i) || i.id==='neis');
      const a=data[r.id];
      const stamp=tag([Criteria.revision,key,x.year,x.grade,x.sem,x.name,r.id,a.input,
        problems.map(i=>[i.id,i.level,i.title,i.detail,Sheets.disposition(d,i)])]);
      const prev=identity && d.over.sheetOwner===owner(d) && d.over.rubric?.[r.id] || {};
      const stale=!!prev.stamp && prev.stamp!==stamp;
      const saved=stale?{memo:prev.memo||'',message:prev.message||''}:prev;
      const safe=!!identity && a.ok && !problems.length;
      const auto=r.mode==='자동' && safe;
      const needsReason=!safe || r.id==='peers' && !!d.similarity.length;
      const held=problems.some(i=>i.level==='hold');
      const ready=!!identity && !conflict && !pending && !held;
      const approved=ready && (!needsReason || !!saved.memo?.trim()) && r.checks.every((_,n)=>saved.checked?.includes(n));
      const mark=stale || saved.joint || (saved.mark==='○' && !approved) || (pending && saved.mark==='×')?'△':saved.mark||'';
      const reason=conflict?'수정이 필요한 원문을 확인하세요.':pending?'상세 점검에서 협의·회신을 완료하세요.':
        held?'판정 보류 사유를 먼저 해소하세요.':!a.ok?'원문과 대조 후 판단 근거를 남기세요.':problems.length?'연결된 지적을 확인하고 판단 근거를 남기세요.':'';
      const primary=problems.find(i=>i.level==='fix')||problems[0];
      const suggestion=primary?[primary.title,primary.how].filter(Boolean).join(' · '):
        r.id==='lessons' && d.res.lesson.missing.length?d.res.lesson.missing.join(', ')+'차시를 확인해 주세요.':
        x.grade+'학년 「'+x.name+'」의 '+(r.area||spec[r.no-2].area||r.source).replace(/\n/g,' ')+' 내용을 확인해 주세요.';
      return {...r,text:a.text,detail:a.detail,items,problems,stamp,saved,stale,previous:prev.mark,reason,
        pending,auto,ready,conflict,needsReason,mark,suggestion,proposal:conflict?'×':auto?'○':reason?'△':''};
    });
    return {rows,identity:!!identity,stats:totals(rows)};
  }
  function refresh(docs,review){
    numberSchools(docs);
    for(const group of Flow.groups(docs)){
      const assembled=new Map(group.map(d=>[d,review.assembled(d)]));
      const mates=group.map(d=>{
        const doc=assembled.get(d);
        const material=[doc.form1?.goal,doc.system?.ideas,byCode(doc),unitRows(doc).map(v=>[v[1],v[2]])];
        return [d.res.info.grade,d.res.info.name,tag(material)];
      }).sort();
      for(const d of group){
        d.inspection=build(d,assembled.get(d),group,mates,review);
        if(d.inspection?.rows.some(r=>r.stale) && d.over.review==='검토 완료')d.over.review='재검토';
      }
      const school=totals(group.flatMap(d=>d.inspection?.rows||[]));
      for(const d of group)if(d.inspection && !Flow.needsSchool(d))d.inspection.school=school;
    }
  }
  function totals(rows){
    const count=s=>rows.filter(r=>r.mark===s).length;
    const yes=count('○'),fix=count('×'),wait=count('△'),done=yes+fix;
    return {total:rows.length,blank:rows.length-done-wait,yes,fix,wait,done,
      percent:rows.length?Math.round(100*done/rows.length):0};
  }
  function store(d,row,record){
    if(!d.inspection?.identity || !d.inspection.rows.includes(row))return '신청서의 학교·학년도·학년·학기·활동명을 먼저 확인하세요.';
    const mark=record.mark||'';
    if(!symbols.includes(mark))return '판정 기호를 선택하세요.';
    if(mark==='○'){
      if(!row.ready)return row.reason;
      if(row.needsReason && !record.memo?.trim())return '원문 대조 근거를 내부 메모에 적어 주세요.';
      if(!row.checks.every((_,i)=>record.checked?.includes(i)))return '세부 조건을 모두 확인해야 적정으로 확정할 수 있습니다.';
    }
    if(record.joint && mark!=='△')return '공동 협의를 마친 뒤 결과를 확정하세요.';
    if(mark==='×' && row.pending)return row.reason;
    if((record.send || record.request) && (mark!=='×'|| !record.message?.trim()))return '보완을 선택하고 학교 전달 문구를 입력하세요.';
    prepare(d);
    (d.over.rubric ||= {})[row.id]={...record,stamp:row.stamp};
    return '';
  }
  function publicLines(d,type){
    return (d.inspection?.rows||[]).filter(r=>r.mark==='×' && !r.stale && !r.pending && !r.saved.joint &&
      r.saved[type] && r.saved.message?.trim()).map(r=>'점검표 '+r.no+'번 · '+r.saved.message.trim());
  }
  function setNote(d,value){
    if(!d.inspection?.identity)return;
    prepare(d); d.over.sheetNote=value.slice(0,24);
  }
  function reportNote(d){
    return d.over.sheetOwner===owner(d)?d.over.sheetNote||'':'';
  }
  function exclusions(d,final){
    if(!d.inspection)return '활동 신청서 아님';
    if(!d.inspection.identity)return '학교 또는 활동 정보 미확인';
    if(d.serialConflict)return '교번 중복';
    if(!serial(d))return '교번 미입력';
    if(final && d.inspection.stats.done!==16)return '미검토 또는 확인 중';
    return '';
  }
  return {spec,byId,symbols,validNumber,serial,sorted,assign,refresh,totals,store,publicLines,setNote,reportNote,exclusions};
});
