'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const X=require('../js/extract'), Q=require('../js/rules'), P=require('../js/policy'), S=require('../js/sheets'), F=require('../js/flow');
const form=(hours,i=0,extras={})=>({district:'여수',school:'여수서초등학교',year:2027,grade:5,sem:1,kind:'activity',name:'자연 탐구'+i,hours,subjects:['과학'],...extras});
const series=(hs,grade=5)=>hs.map((h,i)=>form(h,i,{grade}));
const docs=l=>l.map((x,i)=>({res:{info:x},items:Q.cross(l)[i],over:{}}));
const term=l=>F.term(docs(l),l[0].grade,1);
test('T01 학기 합계·차이와 순증',()=>{
 for(const g of [3,4,5,6]) for(const n of [-1,0,1]){
  const h=(g<5?29:32)+n;
  assert.equal(term(series([h],g)).delta,n);
 }
 for(const [hs,g] of [[[14,15],4],[[10,22],5]]) assert.equal(term(series(hs,g)).delta,0);
 const t=term([form(33,0,{annual:1096})]);
 assert.equal(t.delta,1);assert.equal(t.level,'check'); assert.match(t.reason,/1096/);
});
test('T02 총량, 최소, 개설 수, NEIS 독립',()=>{
 for(const [grade,hs,delta,short] of [[5,[10,10,12],0,0],[5,[9,11,12],0,1],[4,[9,10,10],0,1],[4,[10,10,10],1,0],[5,[9,23],0,1],[6,[8,8,8,8],0,4]]){
  const l=series(hs,grade), data=docs(l);
  assert.equal(term(l).below.length,short);
  for(const d of data){
   const item=d.items.find(x=>x.id==='xsum');
   assert.equal(item.level,delta?'check':'pass');
   assert.equal(item.clears,delta?null:'week');
   assert.equal(S.tasks(d).some(s=>s.includes('NEIS')),hs.length>=3);
   assert.equal(d.items.some(i=>i.id==='xmax'),hs.length===4);
  }
 }
 const l=series([10,10,12]);
 assert.equal(P.semester(l,Q.STD,{open:2,neis:2}).opening,'fix');
 assert.equal(P.semester(l,Q.STD,{open:3,neis:2}).opening,'pass');
 assert.equal(P.semester(l,Q.STD,{open:3,neis:2}).registration,'fix');
});
test('T03 선택 이수와 불명확한 학교·시수',()=>{
 const [common,a,b]=series([10,22,22]);a.path='가'; b.path='나'; b.kind='existing';
 const t=term([common,a,b]); assert.equal(t.total,32); assert.equal(t.paths.length,2);
 assert.deepEqual(t.paths.map(x=>x.count),[2,2]); assert.equal(t.count,3);
 for(const x of [{path:'?'},{hours:null},{sem:2},{year:2026},{school:'여수동초등학교'},{grade:4}]){
  const l=[common,{...a,...x}];assert.notEqual(term(l).total,32);
 }
 assert.equal(term([common,{...a,path:'?'}]).total,null);
 assert.equal(term([a,{...a}]).total,null);
});
function table(rows) {
 return {type:'table',rows:rows.length,cols:Math.max(...rows.map(r=>r.length)),cells:rows.flatMap((r,row)=>r.flatMap((v,col)=>{
  if(v==null)return [];
  const [text,rs=1,cs=1]=Array.isArray(v)?v:[v];
  return [{row,col,rs,cs,blocks:String(text).split('\n').map(text=>({type:'p',text}))}];
 }))};
}
const p=text=>({type:'p',text});
const code=(a,n=1)=>'[5과자연'+String(a).padStart(2,'0')+'-'+String(n).padStart(2,'0')+']';
const text=i=>'서식지 '+i+'곳을 조사하여 지도로 나타낼 수 있다.';
const topics=[1,2,3];
const levels='A: 생물의 특성을 설명한다.\nB: 생물을 조사한다.\nC: 생물을 찾는다.';
function sample({areas=topics,ids=topics,steps=['1~10/29','11~20/29','21~29/29'],evals=ids.map(i=>[i,levels]),kind='activity',hours=29,cats,layout,subjects='■ 과학'}={}){
 const rows=[['활동명','자연 탐구'],['편성 교과',subjects],['지도 대상/학기','5학년 1학기'],['운영 시수',hours+'시간'],['적용 기간','2027학년도'],['목표','생태계는 서로 연결되어 있다.']];
 if(kind!=='activity')rows.splice(0,1,['학교명(기관명)','여수서초등학교'],['설립 구분','■ 공립'],['과목명','한글명: 자연 탐구 영문명: Nature']);
 const body=[p(kind==='new'?'과목 신설 승인 신청서':kind==='existing'?'과목 개설 승인 신청서':'활동 계획서'),table(rows),p('여수서초등학교장'),table(layout || [[['핵심 아이디어',1,4]],[['생태계는 서로 연결되어 있다.',1,4]],['영역',...areas.map(i=>i+'영역')],['범주',['내용 요소',1,3]],...(cats || [['지식·이해','생물','식물','토양'],['과정·기능','조사','기록','분석'],['가치·태도','생명 존중','배려','관심']])]),
 table([['3. 성취기준'],...ids.map(i=>[code(i),text(i)])]),table([['차시','학습 주제','학습 내용','성취기준'],...steps.map((v,i)=>[v,'과제'+i,'다양한 서식지 조사하기 '+i,code(ids[i%ids.length])+' '+text(ids[i%ids.length])])]),
 table([['시기','성취기준','수업·평가 방법','성취수준','방법'],...evals.map(([i,l,s,w])=>[w||'5월',s??(code(i)+' '+text(i)),'통합 탐구',l,'발표'])])];
 const d=X.extract({blocks:body});
 assert.equal(d.form1.kind,kind);
 return {...Q.check(d,{}),doc:d};
}
const has=(d,id)=>d.items.some(i=>i.id===id);
test('T05 교과군 일괄 표시와 최소 10시간, 미인식',()=>{
 for(const kind of ['new','existing','activity']){
  assert.ok(has(sample({kind,hours:9}),'min'));assert.ok(!has(sample({kind,hours:10}),'min'));
 }
 assert.ok(has(sample({subjects:'■ 사회 ■ 도덕'}),'subjectGroup'));
 assert.ok(!has(sample({subjects:'■ 과학 ■ 체육'}),'subjectGroup'));
 for(const h of ['',-1,9.5,'알수없음'])assert.equal(sample({hours:h}).info.hours,null);
 assert.equal(sample({hours:0}).info.hours,0);
});
test('T06 영역·범주 구분, 병기와 문맥',()=>{
 const a=sample({cats:[['생태 이해 (지식ㆍ이해)','생명'],['탐구(과정·기능)','존중'],['실천(가치․태도)','조사']]});
 assert.equal(a.doc.system.domains.length,3); assert.ok(!has(a,'cats'));assert.ok(a.support.context.length);
 assert.ok(a.support.ideaMatch);assert.ok(a.support.ideas.length);
 const b=sample({cats:[['생태 이해','숲'],['탐구','꽃'],['실천','물']]});
 assert.ok(has(b,'categoryAlias'));assert.ok(!has(b,'cats'));
 const c=sample({layout:[['영역','지식·이해','과정·기능','가치·태도'],['바다','어류','관찰','보호'],['산','수목','조사','실천']]});
 assert.equal(c.doc.system.domains.length,2);assert.equal(c.doc.system.cats['과정·기능'],'관찰\n조사');
});
test('T07 첫·중간·끝 영역과 번호',()=>{
 assert.ok(has(sample(),'domainOK'));
 for(const i of topics)assert.match(sample({ids:topics.filter(a=>i!==a)}).items.find(x=>x.id==='domainMissing').title,new RegExp('제'+i+'영역'));
 assert.ok(has(sample({ids:[0,1,2,4]}),'domainUnknown'));
 assert.ok(has(sample({ids:[1,1,2]}),'dupcode'));
 assert.equal(X.codes('[ 5 과 자\n연 01 - 01 ]')[0].code,code(1));
});
test('T08 실제 고유 차시와 범위',()=>{
 for(const [steps,id,n] of [[['1~15/29','17~29/29'],'miss',28],[['1~15','17','17~29'],'dup',28],[['1~16','16~29'],'dup',29],[['1,3,5','6~29'],'miss',27],[['1,3','4~29'],'miss',28],[['12~10'],'rev',0],[['1~30'],'total',30],[['1~28'],'total',28],[['1~2/31','3~29/29'],'den',29],[['1~999999999'],'oddmax',0]]){
  const t=sample({steps});assert.ok(has(t,id),steps);assert.equal(t.lesson.unique,n,steps);
 }
});
test('T09 단계 집합과 기준별 대응, 과제 수 분리',()=>{
 for(const kind of ['activity','new','existing'])for(const n of [4,6]){
  const ids=Array.from({length:n},(_,i)=>i+1);
  const r=sample({ids,kind}).coverage;
  assert.equal(r.matched,n);assert.equal(r.statements,3*n);assert.equal(r.tasks,1);
  const es=ids.slice(0,-1).map(i=>[i,levels]);
  assert.equal(sample({ids,kind,evals:es}).coverage.matched,n-1);
  assert.ok(has(sample({ids,kind,evals:[...es,[1,levels]]}),'elost'));
 }
 for(const s of [levels.split('\nC')[0],levels.replace('B:', 'A:'),levels.split('생물을 찾는다')[0]]){
  const d=sample({evals:[[1,s],[2,levels],[3,levels]]});
  assert.equal(d.coverage.matched,2);assert.ok(has(d,'elevel'));assert.ok(!has(d,'ok7'));
 }
 for(const change of ['2곳','않는 곳']) assert.ok(has(sample({evals:[[1,levels,code(1)+text(1).replace('1곳',change)]]}),'stdtext'));
 assert.ok(!has(sample({evals:[[1,levels,code(1)+text(1).replace('조사','조\n사')]]}),'stdtext'));
 const joined=code(1)+text(1)+'\n'+code(2)+text(2);
 assert.equal(sample({evals:[[1,levels,joined]]}).coverage.matched,0);
 assert.equal(sample({evals:[[1,code(1)+'\n'+levels+'\n'+code(2)+'\n'+levels,joined]]}).coverage.matched,2);
});

const C=require('../js/cohort');
function rawPlan(lower,year){
 const values=new Map(Object.entries({F3:year+'학년도('+lower+'학년)',H3:(year+1)+'학년도('+(lower+1)+'학년)',
   F4:'1학기',G4:'2학기',H4:'1학기',I4:'2학기'}));
 const rows=[['국어',102],['사회',51],['도덕',17],['수학',68],['과학',51],['체육',51],
   ['음악',34],['미술',34],['영어',lower===3?34:51],['창의적 체험활동',51]];
 if(lower===5) rows.push(['실과',34]);
 rows.forEach(([key,h],n)=>{
   values.set('C'+(n*2+5),key);
   for(const a of 'FGHI')values.set(a+(n*2+5),String(h));
 });
 return {name:'가상 학년군',values,formulas:new Set(),last:rows.length*2+4};
}
test('T04 전년도·후속 연도와 자료 결손·명시한 0, 교과와 교과군',()=>{
 for(const lower of [3,5]){
  const grade=lower+1, x=form(32,0,{grade});
  const compare=raw=>C.compare(x,[S.plan(raw)]);
  const raw=rawPlan(lower,2026), goal=lower===3?1972:2176;
  const good=compare(raw);
  assert.equal(good.rows.at(-1).total,goal); assert.deepEqual(good.outside,[]);
  assert.equal(good.annual,goal/2);
  const next=C.compare({...x,grade:lower},[S.plan(rawPlan(lower,2027))]);
  assert.match(next.terms[3].name,/2028.*계획/);assert.equal(next.rows.at(-1).total,goal);
  const back=rawPlan(lower,2028);back.values.set('H3','2027학년도('+grade+'학년)');
  const prev=compare(back);assert.equal(prev.gaps.length,2);
  assert.equal(prev.rows.at(-1).total,null);assert.equal(prev.rows.at(-1).partial,goal/2);
  raw.values.set('F17','33');raw.values.set('F19','35');
  assert.deepEqual(compare(raw).outside.map(v=>v.name),['음악']);
  raw.values.set('G15','50');
  assert.ok(compare(raw).outside.some(r=>r.name==='체육'));
  raw.values.set('F5','0');assert.equal(compare(raw).rows[0].values[0].after,0);
  raw.values.set('F5','');assert.equal(compare(raw).rows[0].values[0].after,null);
  raw.values.set('F5','99');raw.formulas.add('F5');
  assert.equal(compare(raw).rows[0].values[0].after,null);
  const hwp={file:'가상.hwp',schedule:{blocks:[{grade,year:2027,sem:{1:{hours:1},2:{hours:2}}}],
    rows:[{r:0,kind:'subject',subject:'국어',vals:{[grade]:{h1:101,d1:-1,h2:102}}}]}};
  const conflict=C.compare(x,[{...S.plan(raw),file:'가상.xlsx'},hwp]);
  assert.match(conflict.conflicts[0],/국어.*H5.*가상.hwp/);assert.equal(conflict.rows[0].total,null);
  const v=C.compare(x,[hwp]).rows[0].values[2];
  assert.equal(v.before,102);assert.equal(v.after,101);
 }
});
test('T05 위 교과와 감축 교과, 연결 연도·선택 모호성',()=>{
 const raw=rawPlan(3,2027),info=form(29,0,{grade:3,subjects:['사회']});
 raw.values.set('C10',info.name);raw.values.set('F10','29');raw.values.set('F5','73');
 const compare=()=>S.compare(S.plan(raw),info,[info]);
 assert.match(compare().find(i=>i.id==='planHost').title,/F10.*도덕/);
 raw.values.delete('C10');raw.values.delete('F10');
 raw.values.set('C8',info.name);raw.values.set('F8','29');
 assert.equal(compare()[0].id,'planMatch');
 raw.values.set('G8','10');assert.ok(compare().some(v=>v.id==='actsplit'));
 assert.equal(S.compare(S.plan(rawPlan(3,2026)),info,[info])[0].id,'planYear');
 const d=sample().doc;
 assert.ok(Q.check(d,{}).items.filter(i=>['teacher','matname'].includes(i.id)).every(i=>i.level==='unread'));
 Object.assign(d.form1,{teacher:'',material:''});
 assert.equal(Q.check(d,{}).items.filter(i=>['teacher','matname'].includes(i.id)&&i.level==='fix').length,2);
});
test('T06·07 영역 미표기와 미인식, 6개 중 마지막 영역 누락, 형식 오류',()=>{
 const empty=sample({layout:[['핵심 아이디어','일반화된 진술'],['범주','내용 요소'],['지식·이해',''],['과정·기능','조사'],['가치·태도','존중']]});
 assert.equal(empty.doc.system.domainState,'미표기');assert.ok(!has(empty,'domainUnknown'));
 assert.equal(empty.doc.system.cats['지식·이해'],'');
 assert.ok(has(sample({areas:[]}), 'domainUnknown'));
 const d=sample().doc;
 d.standards=[1,2].flatMap(a=>[1,2,3].map(n=>({...X.codes(code(a,n))[0],text:text(n)})));
 assert.ok(has(Q.check(d,{}),'domainMissing'));
 for(const [bad,id] of [['[4국이름01-01]','code'],['[5과이름01-01]','codename'],[code(1,3),'codeseq'],[code(1,0),'codeseq']]){
   d.standards=[{...X.codes(bad)[0],text:text(1)}];
   assert.ok(has(Q.check(d,{}),id),bad);
 }
 assert.equal(Q.HUMAN[2].id,'h2');
});
test('T08·09 잘못된 시기, 미등록 번호, 동일 진술과 단계 적용',()=>{
 const d=sample().doc;
 d.unit.rows[0].timing='7월';
 assert.ok(has(Q.check(d,{}),'early'));
 assert.ok(sample({evals:[[4,levels]]}).items.some(i=>i.id==='eghost'||i.kids?.some(k=>k.id==='eghost')));
 assert.ok(has(sample({evals:[[1,levels.replace('생물을 찾는다','생물을 조사한다')]]}),'esame'));
 const pair=sample({evals:[[1,levels.split('\nC')[0]]]});
 assert.equal(pair.coverage.matched,0);
 assert.match(Q.check(pair.doc,{scale:'ABC'}).coverage.groups[0].issues.join(''),/누락 C/);
 const upper=levels.replace('A:','상:').replace('B:','중:').replace('C:','하:');
 assert.equal(sample({evals:[[1,upper]]}).coverage.matched,1);
});
test('T10 학교 내 수업 내용과 위계 후보, 주제·서식만 같은 경우, 수동 검토',()=>{
 const a=sample().doc,b=sample().doc;
 b.form1.name='생태5';b.form1.grades=[5];a.form1.name='생태4';a.form1.grades=[4];
 const pairs=C.compareContent(C.content(a),C.content(b));
 assert.equal(pairs.count,3);assert.equal(pairs.examples[0].length,2);
 b.unit.rows.forEach(r=>r.content='심화 프로젝트로 습지의 생태 복원 전후를 비교한다.');
 assert.equal(C.compareContent(C.content(a),C.content(b)),null);
 for(const d of [a,b])d.unit.rows.forEach(r=>r.content='학습 주제 작성요령 및 예시');
 assert.equal(C.compareContent(C.content(a),C.content(b)),null);
 a.L.paras.push({text:'학교자율시긴 자료 조사'});
 assert.match(Q.check(a,{}).support.typos.at(-1),/문단.*학교자율시긴/);
 assert.deepEqual(Q.HUMAN.slice(-3).map(k=>k.id),['h5','h6','h7']);
});

test('T02·T11 회신과 변경 후 제어, 경로별 소계',()=>{
 const d=docs(series([10,10,12]))[0],n=d.items.find(i=>i.id==='neis');
 n.stamp='a';d.marks={[S.markKey(n)]:{decision:{stamp:'a',state:'직접 확인',basis:'가상'}}};
 assert.equal(S.resolved(d,n),false);
 const decision=S.mark(d,n).decision;
 Object.assign(decision,{state:'회신 완료',date:'2026-12-29',reply:'가상 회신',result:'확인'});
 assert.ok(S.resolved(d,n));n.stamp='b';assert.equal(S.disposition(d,n),'재확인');assert.ok(!S.resolved(d,n));
 const [a,b,c]=series([10,22,22]);b.path='가';c.path='나';
 const l=docs([a,b,c]),g=F.scopedTerm([l[0],l[1]],l,5,1);
 assert.equal(g.total,32);assert.match(g.note,/가 32시간 \/ 나 10시간/);
 assert.equal(S.subtotal(l,g.paths),'가 32시간 / 나 32');
});
test('T04 입력 수식은 타학기 활동 배정과 무관하게 미상',()=>{
 const raw=rawPlan(3,2026);
 raw.values.set('C6','생태 탐구');raw.values.set('G6','29');
 raw.values.set('F6','17');raw.formulas.add('F6');
 const plan=S.plan(raw);
 assert.ok(plan.incomplete);assert.equal(C.compare(form(29,0,{grade:4}),[plan]).rows[0].values[0].after,null);
});
test('T06~09 연속 표, 병합 차시, 별도 과제·수준 행, 해석 실패 후보',()=>{
 const blocks=[
   table([['핵심 아이디어','생물은 환경과 서로 영향을 주고받는다.'],['범주','내용 요소'],['지식·이해','서식지']]),
   table([['범주','내용 요소'],['과정·기능','조사하기'],['가치·태도','환경 보호']]),
   table([['차시','학습 주제','학습 내용','성취기준'],[['1,3/3',2],'마을','탐구',code(1)],[null,'마을','조사',code(1)],
   ['차시','학습 주제','학습 내용','성취기준'],['2/3','생활','분석',code(1)]]),
   p('[5과자연01-xx] 형식을 확인한다.'),
   ...[1,2].map(i=>table([['시기','성취기준','평가 과제','성취수준','진술','방법'],
     ['5월',[code(i),3],'공통 과제','상','비교한다.','발표'],['',null,'','중','관찰한다.',''],['',null,'','하','찾는다.','']]))
 ];
 const d=X.extract({blocks});
 assert.equal(d.system.cats['가치·태도'],'환경 보호');
 assert.equal(d.unit.rows.length,2);assert.equal(Q.Criteria.lessons(d.unit,3).unique,3);
 assert.ok(d.codeCandidates.some(v=>v.text.includes('xx')&&v.location.startsWith('문단')));
 const ev=Q.Criteria.evaluate(d.eval,[1,2].map(i=>({code:code(i)})));
 assert.deepEqual([ev.matched,ev.bundles,ev.statements,ev.rows,ev.tasks],[2,2,6,6,1]);
 assert.ok(ev.explicitTasks);
 assert.ok(Q.Criteria.match('생물은 환경과 서로 영향을 주고받는다.','생물은 환경과 서로 영향을 함께 주고받는다.')>=0.7);
});
