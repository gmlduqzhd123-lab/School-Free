const test = require('node:test');
const assert = require('node:assert/strict');
const Policy = require('../js/policy');
const Flow = require('../js/flow');
const Sheets = require('../js/sheets');
const Rules = require('../js/rules');
const Extract = require('../js/extract');
const base = { school:'여수서초등학교', district:'여수', name:'독서', grade:4, sem:1, year:2027, kind:'activity', hours:14, establishment:'공립' };
const pair = (fields) => [14, 15].map((hours) => ({ ...base, hours, ...fields }));
test('임시 문구, 오타, 명단 외 미확인 학교는 합산하지 않는다', () => {
  for (const school of ['미기재','미정','해당 없음','미입력초등학교','여수서초등학고','가상초등학교']) {
    assert.deepEqual(Rules.cross(pair({school})), [[],[]]);
  }
  assert.ok(!Policy.hasName('미기재'));
});
test('같은 활동명과 중복 원본은 수치가 맞아도 통과하지 않는다', () => {
  const a = pair({});
  for (const items of Rules.cross(a)) assert.ok(items.some(i => i.id === 'xsum' && i.level === 'hold'));
  assert.equal(Flow.term(a.map(info => ({res:{info},items:[]})),4,1).level,'hold');
  const unique = [base, {...base, hours:15, name:'독서2'}];
  assert.ok(Rules.cross(unique)[0].some(i=>i.id==='xsum' && i.level==='pass'));
});
test('지침의 학기 구분 문자 및 범위 처리', () => {
  for (const sep of ['·','ㆍ','‧','∼','/',' 및 ','~','～','와']) {
    const cells=[['활동명','글쓰기'],['지도 대상/학기','4학년 1'+sep+'2학기'],['운영시수','29시간']].flatMap((xs,row)=>xs.map((text,col)=>({row,col,cs:1,rs:1,blocks:[{type:'p',text}]})));
    assert.deepEqual(Extract.extract({blocks:[{type:'table',cells,rows:3,cols:2}]}).form1.semesters,[1,2]);
  }
});
test('연결을 잃은 엑셀 지적은 고쳐진 사항이 아니다', () => {
  const diff = Rules.compare([{id:'summaryHours',area:'엑셀 대조',level:'fix',title:'시수 불일치'}],[]);
  assert.equal(diff.fixed.length,0);
  assert.equal(diff.unknown.length,1);
});
test('시수 충돌 및 3~4학년 실과는 취합 보류', () => {
  const d={res:{info:{...base,hours:29}},items:[],over:{parts:'실과 29', materialUse:'교과서 없이 교수.학습 자료 활용'}};
  assert.equal(Sheets.readiness(d).ready,false);
  d.over.parts='국어 29';
  d.items=[{id:'summaryHours',level:'fix',title:'시수 불일치'}];
  assert.equal(Sheets.report([d],false).count,0);
});

test('학교 전체 시수와 선택 범위 소계를 구분한다', () => {
  const list=[base,{...base,name:'마을',hours:15}].map((info,i)=>({res:{info},items:[],over:{
    materialUse:'교과서 없이 교수.학습 자료 활용',parts:'국어 '+info.hours, review:i?'':'자료 보완 요청'}}));
  const t=Flow.scopedTerm([list[0]],list,4,1);
  assert.equal(t.total,29);
  assert.match(t.note,/소계 14시간/);
  for (const d of list) d.termSummary={count:2,total:29,incomplete:true};
  assert.match(Sheets.scopeNote(list[1],list),/소계 15시간/);
  assert.equal(Sheets.report(list,false).count,1);
});

test('세 개 편성의 NEIS 확인과 최소 시수, 인정도서 부수를 구분한다', () => {
  const docs = [10,10,12].map((hours,j)=>({...base,name:'탐구'+j,grade:5,hours}));
  const items=Rules.cross(docs)[0];
  assert.equal(items[0].level,'pass');
  assert.ok(Sheets.pending({res:{info:docs[0]},items,over:{}}).some(t=>t.includes('NEIS')));
  const books=Policy.requirements('new','market');
  assert.ok(books.includes('인정 신청서 1부') && books.includes('심의본 6부'));
});

test('체크리스트에 활동명·운영 시수 문구가 있어도 신청서로 세지 않는다',()=>{
  const pairs=[['평가 지표','검토 결과'],['활동명','○'],['운영 시수','○']];
  const cells=pairs.flatMap((xs,row)=>xs.map((text,col)=>({row,col,rs:1,cs:1,blocks:[{type:'p',text}]})));
  const doc=Extract.split({blocks:[{type:'table',rows:3,cols:2,cells}]})[0];
  assert.deepEqual(Extract.classify(doc,'점검.hwpx').map(x=>x.type),['checklist']);
});

test('담당자 완료만으로 공식 양식 대상이 되지 않는다',()=>{
  const d={res:{info:{...base,hours:29}},items:[],over:{parts:'수학 29',materialUse:'교과서 없이 교수.학습 자료 활용',review:'검토 완료'}};
  assert.equal(Sheets.readiness(d).ready,true);
  assert.equal(Sheets.readiness(d).submit,false);
  d.over.confirmed=Policy.requirements('activity');
  assert.equal(Sheets.readiness(d).submit,true);
  d.items=[{level:'unread',title:'첨부 원본 재확인'}];
  assert.equal(Sheets.readiness(d).submit,false);
});

test('교육지원청용 학교명 접두어는 같은 학교일 때만 일치한다',()=>{
  const info={...base,hours:29}, row={...info,name:'여수서초-독서',row:7,parts:[['국어',29]],issues:[]};
  const summary={course:false,rows:[row],type:'summary'};
  assert.equal(Sheets.counterpart(summary,info).length,1);
  assert.equal(Sheets.compare(summary,info,[info],{parts:'사회 29'})[0].level,'hold');
  row.name='여수동초-독서';
  assert.equal(Sheets.counterpart(summary,info).length,0);
});

test('명단 외 학교는 직접 확인한 관할과 학년도에서만 묶는다',()=>{
  const d={...base,school:'새로운학교'};
  assert.equal(Policy.schoolKey(d),null);
  d.schoolProof=Policy.proof(d);
  assert.ok(Policy.schoolKey(d));
  assert.equal(Policy.schoolKey({...d,district:'목포'}),null);
  assert.equal(Policy.schoolKey({...d,year:2028}),null);
});
