const test = require('node:test');
const assert = require('node:assert/strict');
const Flow = require('../js/flow');
const Sheets = require('../js/sheets');
const Records = require('../js/records');
const Rules = require('../js/rules');
const Extract = require('../js/extract');

function example(id, district, changes = {}) {
  const info = { school: '동강초등학교', district, year: 2027, grade: 4, sem: 1, hours: 29,
    name: '마을 탐구 ' + id, kind: 'activity', establishment: '공립', ...changes };
  return { id, file: '파일' + id + '.hwpx', res: { info }, over: { parts: '국어 29', materialUse: '교과서 없이 교수.학습 자료 활용' }, items: [], marks: {} };
}

test('학교 미확인 두 건은 별도 학교로 표시하고 개별 시수만 유지한다', () => {
  const docs = [example(1, '여수', { school: null, hours: 14 }), example(2, '여수', { school: null, hours: 15 })];
  assert.equal(Flow.groups(docs).length, 2);
  assert.equal(Flow.term(docs, 4, 1).total, null);
  assert.equal(Flow.visible(docs, { status: '학교 확인 필요' }).length, 2);
  assert.equal(Flow.visible(docs, { status: '취합 가능' }).length, 0);
});

test('학기 그래프는 같은 관할에서만 합산하고 기준 초과와 부족을 구분한다', () => {
  const a = example(1, '나주', { hours: 14 }), b = example(2, '고흥', { hours: 15 });
  assert.equal(Flow.term([a, b], 4, 1).total, null);
  b.res.info.district = '나주';
  assert.equal(Flow.term([a, b], 4, 1).text, '시수 충족');
  assert.equal(Flow.term([a], 4, 1).text, '15시간 부족');
  b.res.info.hours = 18;
  assert.equal(Flow.term([a, b], 4, 1).text, '3시간 초과');
  b.res.info.hours = null;
  assert.equal(Flow.term([a, b], 4, 1).level, 'hold');
  assert.equal(Flow.term([a, b], 4, 2).level, 'empty');
});

test('판정 보류 및 보완 요청은 취합 제외하고 다른 지적은 검토용에만 표시한다', () => {
  const d = example(1, '나주');
  d.over.review = '자료 보완 요청';
  assert.equal(Sheets.report([d], false).count, 0);
  d.over.review = '검토 완료';
  d.items.push({ level: 'hold', title: '편성표 확인' });
  assert.ok(Flow.blocked(d));
  assert.equal(Sheets.report([d], false).count, 0);
  d.items[0].level = 'fix';
  const report = Sheets.report([d], false);
  assert.equal(report.count, 1);
  assert.equal(report.sheets[2].rows[1][8], '검토 필요');
});

for (const course of [false, true]) test((course ? '과목' : '활동') + ' 취합 세 시트가 같은 필터와 선택을 사용한다', () => {
  const kind = course ? 'existing' : 'activity';
  const all = [example(1, '나주', { kind }), example(2, '고흥', { kind }), example(3, '나주', { kind })];
  const shown = Flow.visible(all, { district: '나주', grade: '4', query: '마을탐구' });
  assert.equal(shown.length, 2);
  const selected = new Set([2, 3]);
  for (const [range, count] of [['filtered', 2], ['selected', 2], ['all', 3]]) {
    const list = Flow.scope(all, shown, selected, range, course);
    const book = Sheets.report(list, course);
    for (const sheet of book.sheets) {
      assert.equal(sheet.rows.length - sheet.header, count);
      assert.equal(JSON.stringify(sheet.rows).includes('고흥'), range !== 'filtered');
      if (range === 'selected') assert.ok(JSON.stringify(sheet.rows).includes('마을 탐구 3'));
    }
    assert.equal(Flow.scope(all, shown, selected, range, !course).length, 0);
  }
});

function original() {
  const pairs = [['활동명', '마을탐구'], ['지도 대상/학기', '4학년 1학기'], ['운영 시수', '29시간'], ['적용 기간', '2027학년도부터']];
  const cells = pairs.flatMap((fields, row) => fields.map((text, col) =>
    ({ row, col, rs: 1, cs: 1, blocks: [{ type: 'p', text }] })));
  const doc = Extract.extract({ blocks: [{ type: 'table', rows: 4, cols: 2, cells }, { type: 'p', text: '여수서초등학교장' }] });
  return { hash: '1'.repeat(64), file: '자료.hwpx', doc, res: Rules.check(doc, {}), over: {}, marks: {}, items: [] };
}

test('기록 복원은 동일 원본과 보정한 식별 정보를 확인하며 중복 원본에는 적용하지 않는다', () => {
  const d = original(), fresh = original();
  d.over.hours = 28;
  d.draft = '초안'; d.base = '본문';
  const json = Records.snapshot([d], [], new Map());
  const plan = (...list) => Records.plan(json, list, []);
  assert.equal(plan(fresh).accepted[0].values.over.hours, 28);
  assert.equal(plan(fresh, original()).accepted.length, 0);
  fresh.over.year = 2026;
  fresh.res = Rules.check(fresh.doc, fresh.over);
  assert.equal(plan(fresh).accepted.length, 0);
  const bad = JSON.parse(json);
  bad.files[0].over.hours = '수정';
  assert.throws(() => Records.plan(JSON.stringify(bad), [d], []));
});

test('학교 전체 초안은 학교 구성원이 바뀌면 복원하지 않는다', () => {
  const a = original(), b = original();
  b.hash = '2'.repeat(64);
  const key = Flow.key(a);
  const drafts = new Map([[key, { text: '학교 전체 의견', base: '전' }]]);
  const json = Records.snapshot([a, b], [], drafts);
  assert.equal(Records.plan(json, [a, b], []).drafts.get(key).text, '학교 전체 의견');
  assert.equal(Records.plan(json, [a], []).drafts.size, 0);
});

test('새 기록은 메모 공개 설정을 구분하며 구버전의 메모는 내부용으로만 복원한다',()=>{
  const d=original(), key='matname|교재 미확인';
  d.marks[key]={memo:'내부',use:true,message:'학교용',request:true};
  d.over.checked=['h1','h2'];
  const s=Records.snapshot([d],[],new Map());
  const plan=Records.plan(s,[original()],[]);
  const restored=plan.accepted[0].values;
  assert.equal(restored.marks[key].request,true);
  assert.equal(restored.marks[key].message,'학교용');
  assert.deepEqual(restored.over.checked,['h1','h2']);
  const legacy=JSON.parse(s);
  legacy.format='School-Free/2027/review-1';
  legacy.files[0].marks[key]={memo:'이전 메모',use:true};
  legacy.files[0].over.confirmed=['서식3·4·7 및 붙임3 준비'];
  const migrated=Records.plan(JSON.stringify(legacy),[original()],[]);
  assert.equal(migrated.legacy,true);
  const old=migrated.accepted[0].values;
  assert.equal(old.marks[key].memo,'이전 메모');
  assert.equal(old.marks[key].request,false);
  assert.equal(old.marks[key].message,'');
  assert.deepEqual(old.over.confirmed,['서식3·4·7 준비']);
});

test('직전 비교 요약에서는 원본 본문을 빼고 다른 학교의 비교 정보는 거부한다',()=>{
  const d=original();
  d.prev={file:'이전.hwpx',info:{...d.res.info,hours:14},marks:{},items:[
    {level:'fix',area:'시수',id:'x',title:'시수 확인',detail:'이전 원문 발췌',kids:[{id:'cell',title:'시수'}]}
  ]};
  const s=Records.snapshot([d],[],new Map());
  assert.ok(!s.includes('이전 원문 발췌'));
  const restored=Records.plan(s,[original()],[]).accepted[0].values;
  assert.equal(restored.prev.info.hours,14);
  assert.equal(restored.prev.items[0].kids[0].id,'cell');
  const changed=JSON.parse(s);
  changed.files[0].prev.info.school='여수동초등학교';
  assert.throws(()=>Records.plan(JSON.stringify(changed),[original()],[]));
  changed.files[0].prev.info.school=d.res.info.school;
  changed.files[0].prev.items[0].kids='잘못된 값';
  assert.throws(()=>Records.plan(JSON.stringify(changed),[original()],[]));
});
