'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const I=require('../js/inspection'), Print=require('../js/checkprint'), Form=require('../js/checkform');
const X=require('../js/extract'), Reader=require('../js/reader'), Q=require('../js/rules');
const F=require('../js/flow'),Records=require('../js/records');
const p=text=>({type:'p',text});
function table(rows){
  const cells=rows.flatMap((r,row)=>r.map((text,col)=>({row,col,rs:1,cs:1,blocks:[p(text)]})));
  return {type:'table',rows:rows.length,cols:Math.max(...rows.map(r=>r.length)),cells};
}
const form=name=>table([['활동명',name],['편성 교과','■ 과학'],['지도 대상/학기','4학년 1학기'],
  ['운영 시수','29시간'],['적용 기간','2027학년도'],['개설 필요성','생태계 탐구'],['목표','바닷가 생물을 조사한다.']]);
const code='[4과갯벌01-01]', text='동물 두 종류의 서식지를 지도에 나타낸다.';
function activity(info={},unit=code+' '+text,assessment=code+' '+text+' (29차시)'){
  const doc=X.extract({blocks:[form('갯벌 탐구'),p('여수서초등학교장'),
    table([['3. 성취기준'],[code,text]]),
    table([['차시','학습 주제','학습 내용','성취기준'],['1~29/29','생물','서식지를 나타내기',unit]]),
    table([['시기','성취기준','수업·평가 방법','성취수준','방법'],
      ['5월',assessment,'통합 탐구','A: 서식지 두 곳을 지도에 표시한다.\nB: 한 곳을 나타낸다.\nC: 생물을 고른다.','발표']]) ]});
  const res=Q.check(doc,{});
  Object.assign(res.info,info);
  return {doc,res,items:res.items,over:{},marks:{},file:'예시.hwpx',hash:'a'.repeat(64),similarity:[],peers:0};
}
const review={assembled:d=>d.doc,linked:()=>null};
const refresh=(...ds)=>I.refresh(ds,review);
const row=(d,id)=>d.inspection.rows.find(r=>r.id===id);
const save=(d,id,mark,fields={})=>I.store(d,row(d,id),{mark,...fields});

test('16개 지표와 공식 표의 행, 검토 유형, R01~R30 대조',()=>{
  assert.equal(I.byId.size,16);
  assert.equal(Form.titles.length,16);
  assert.equal(Form.heights.length,18);
  assert.deepEqual(['자동','보조','직접'].map(mode=>I.spec.filter(s=>s.mode===mode).length),[7,6,3]);
  const refs=new Set(I.spec.flatMap(r=>r.refs));
  for(let n=1;n<=30;n++)assert.ok(refs.has('R'+String(n).padStart(2,'0')),n);
  for(const ref of refs)assert.ok(Q.Criteria.refs.some(r=>r.id===ref),ref);
  assert.deepEqual(I.totals(['○','△','×',''].map(mark=>({mark}))),
    {total:4,done:2,yes:1,wait:1,fix:1,blank:1,percent:50});
});
test('위원용 표는 이름을 바꿔도 단독·두 신청서·학교 체크리스트와 혼합 시 분리',async()=>{
  const d=activity();
  refresh(d);
  assert.equal(I.assign([d],d,'0012'),'');
  I.setNote(d,'활동명 & <운영 시수>');
  const file=await Print.hwpx(Print.model(d,false,1));
  const raw=await Reader.read(await file.arrayBuffer());
  assert.equal(X.classify(X.split(raw)[0],'학습지.hwpx')[0].type,'reviewOutput');
  const school=table([['평가 지표','검토 결과'],['개설 여부','○'],['운영 내용','○']]);
  const mix=X.split({blocks:[form('탐구'),school,...raw.blocks,form('과학')]});
  assert.deepEqual(mix.map(v=>v.form1.name),['탐구','과학']);
  assert.equal(mix[0].checklist.length,2);
  assert.ok(!mix[1].checklist);
  assert.ok(!mix[0].L.text.includes('운영 시수>'));
});
test('학교 미확인 두 건은 서로 합치지 않고 과목은 활동 점검표에서 제외',()=>{
  const a=activity({hours:14,school:null}),b=activity({hours:15,school:null});
  const c=activity({kind:'new'});
  refresh(a,b,c);
  for(const d of [a,b]){
    assert.ok(I.assign([a,b,c],d,'07'));
    assert.ok(!d.inspection.identity && d.inspection.rows.every(r=>!r.auto));
    assert.ok(save(d,'name','×'));
    assert.ok(I.exclusions(d,false));
    assert.ok(!F.tests['점검표 미검토 학교'](d));
  }
  assert.equal(c.inspection,null);
  assert.throws(()=>Print.model(c,false,1),/활동 신청서 아님/);
});
test('교번 전파, 중복 거부, 기록 병합 충돌, 관할과 학교 변경 시 초기화',()=>{
  const a=activity({name:'가'}),b=activity({name:'나'}),c=activity({school:'여수동초등학교'});
  const all=[a,b,c];
  refresh(...all);
  assert.ok(!I.assign(all,a,'0007'));
  assert.equal(I.serial(b),'0007');
  assert.ok(I.assign(all,c,'7'));
  for(const k of ['0','0000','-1','2.1','가','12345'])assert.ok(I.assign(all,a,k));
  assert.ok(!I.assign([c],c,'7'));
  refresh(...all);
  assert.ok(all.every(d=>I.exclusions(d,false)==='교번 중복'));
  assert.ok(!I.assign(all,c,'02'));
  refresh(...all);
  assert.deepEqual(all.slice().sort(I.sorted),[c,a,b]);
  assert.ok(!I.exclusions(c,false));
  assert.ok(I.exclusions(c,true));
  assert.equal(F.visible(all,{query:'0007'}).length,2);
  a.res.info.school=null;
  refresh(...all);
  assert.equal(I.serial(a),'');
});
test('같은 학교 이름 중복, 학기 합계, 자료가 한 개뿐일 때 제안 구분',()=>{
  const a=activity({hours:14}),b=activity({hours:15,name:'숲과 물'});
  refresh(a);
  assert.ok(!row(a,'name').auto);
  const cross=()=>{
    const items=Q.cross([a,b].map(d=>d.res.info));
    [a,b].forEach((d,i)=>{d.items=items[i];});
    refresh(a,b);
  };
  cross();
  assert.ok(row(a,'name').auto && row(a,'term').auto);
  b.res.info.name=a.res.info.name;
  cross();
  assert.ok(!row(a,'name').auto && !row(a,'term').auto);
});
test('코드만 있거나 일부 진술·숫자가 다르면 마지막 지표의 자동 일치를 금지',()=>{
  const good=activity(), missing=activity({},code), incomplete=activity({},undefined,code+' (29차시)');
  const different=activity({},code+' '+text.replace('두','세'));
  for(const d of [good,missing,incomplete,different]){
    refresh(d);
    assert.equal(row(d,'text').auto,d===good);
  }
  assert.equal(row(different,'text').conflict,true);
  assert.ok(save(different,'text','○',{memo:'확인'}));
});

test('보조·직접 확인은 직접 기록하고 복합 지표의 근거와 세부 확인을 요구',()=>{
  const d=activity();
  refresh(d);
  assert.ok(d.inspection.rows.filter(r=>r.mode!=='자동').every(r=>!r.auto));
  assert.match(save(d,'code','○',{memo:'대조',checked:[0,2]}),/세부 조건/);
  assert.equal(save(d,'code','○',{memo:'대조',checked:[0,1,2]}),'');
  assert.ok(save(d,'peers','○',{}));
  assert.ok(save(d,'peers','×',{joint:true}));
  assert.equal(save(d,'peers','△',{joint:true}),'');
  refresh(d);
  assert.equal(d.inspection.stats.done,1);
  assert.equal(d.inspection.stats.wait,1);
  assert.equal(d.inspection.stats.blank,14);
  assert.ok(F.tests['공동 협의'](d));
  assert.ok(!F.tests['점검표 미검토'](d));
});
test('NEIS 회신 전이나 공동 협의 중에는 확정 및 전달을 막는다',()=>{
  const d=activity();
  const item={id:'neis',title:'등록 재확인',level:'check',stamp:'대조'};
  d.items=[item];
  refresh(d);
  assert.ok(save(d,'term','○',{memo:'근거'}));
  assert.ok(save(d,'term','×'));
  assert.equal(save(d,'term','△'),'');
  d.marks['neis|등록 재확인']={decision:{state:'회신 완료',stamp:'대조',basis:'확인',date:'2027-01-05',result:'확인',reply:'회신'}};
  refresh(d);
  assert.equal(row(d,'term').mark,'△');
  assert.equal(save(d,'term','○',{memo:'회신 확인'}),'');
  refresh(d);
  assert.equal(row(d,'term').mark,'○');
  d.marks['neis|등록 재확인'].decision.state='팀 검토';
  refresh(d);
  assert.equal(row(d,'term').mark,'△');
});
test('수정한 근거와 연결된 판정만 재확인하고 전달 문구는 자동으로 제외',()=>{
  const d=activity();
  refresh(d);
  assert.equal(save(d,'text','○'),'');
  assert.equal(save(d,'lessons','×',{memo:'내부',message:'학교 안내',send:true}),'');
  refresh(d);
  assert.deepEqual(I.publicLines(d,'request'),[]);
  assert.deepEqual(I.publicLines(d,'send'),['점검표 12번 · 학교 안내']);
  d.over.review='검토 완료';
  d.doc.unit.rows[0].lessonText='2~29/29';
  refresh(d);
  assert.equal(d.over.review,'재검토');
  assert.equal(row(d,'text').mark,'○');
  assert.equal(row(d,'lessons').mark,'△');
  assert.equal(row(d,'lessons').saved.memo,'내부');
  assert.deepEqual(I.publicLines(d,'send'),[]);
});
test('학교를 바꾸거나 같은 학교의 다른 활동으로 보정해도 이전 의견을 출력하지 않는다',()=>{
  const d=activity();
  refresh(d);
  I.setNote(d,'기타 의견');
  save(d,'subject','×',{send:true,message:'확인',memo:'내부'});
  refresh(d);
  assert.equal(I.reportNote(d),'기타 의견');
  d.res.info.name='갯벌과 사람들';
  refresh(d);
  assert.equal(I.reportNote(d),'');
  assert.equal(row(d,'subject').mark,'');
  assert.deepEqual(I.publicLines(d,'send'),[]);
  I.setNote(d,'새 활동');
  d.res.info.school='여수동초등학교';
  refresh(d);
  assert.equal(I.reportNote(d),'');
});
test('확정본에는 16개 기호, 교번, 기타 의견만 적용하고 XML·경로를 안전하게 처리',async()=>{
  const d=activity({name:'이름<&>/...활동'});
  refresh(d);
  I.assign([d],d,'9999');
  I.setNote(d,'교과 & <차시>');
  assert.throws(()=>Print.model(d,true,1),/미검토/);
  for(const r of d.inspection.rows)assert.equal(save(d,r.id,'×',{memo:'내부 메모',message:'전달 문구',send:true}),'');
  refresh(d);
  const model=Print.model(d,true,1);
  assert.ok(!/[\\/:*?"<>|]/.test(model.filename));
  assert.equal(model.marks.length,16);
  const z=await Reader.openZip(new Uint8Array(await (await Print.hwpx(model)).arrayBuffer()));
  const text=await z.text('Contents/section0.xml');
  assert.match(text,/교과 &amp; &lt;차시&gt;/);
  assert.doesNotMatch(text,/내부 메모|전달 문구|fieldBegin|{{/);
  assert.equal((text.match(/>×</g)||[]).length,16);
  await assert.rejects(()=>Print.bundle([model,model]),/중복 파일명/);
});
test('기록에서 알 수 없는 기호·지표·부적절한 배부 상태를 거부하고 v14의 문구는 보존',()=>{
  const d=activity();
  refresh(d);
  assert.equal(save(d,'name','△',{memo:'직접 확인'}),'');
  d.marks['name|이름']={use:true,memo:'내부',message:'전달',request:true};
  const raw=Records.snapshot([d],[],new Map());
  const read=data=>Records.plan(JSON.stringify(data),[d],[]).accepted[0].values;
  assert.equal(read(JSON.parse(raw)).over.rubric.name.memo,'직접 확인');
  for(const patch of [{mark:'V'},{mark:'○',joint:true},{mark:'△',send:true},{memo:'길'.repeat(2001)}]){
    const copy=JSON.parse(raw);
    Object.assign(copy.files[0].over.rubric.name,patch);
    assert.throws(()=>read(copy));
  }
  const copy=JSON.parse(raw);
  copy.files[0].over.rubric.test=copy.files[0].over.rubric.name;
  assert.throws(()=>read(copy));
  const v14=JSON.parse(raw);
  v14.format='School-Free/2027/review-2';
  assert.equal(read(v14).marks['name|이름'].message,'전달');
  assert.equal(read(v14).over.rubric,undefined);
});
