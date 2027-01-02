// 실제 신청서 없이 실행: node tests/cross.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { cross } = require('../js/rules.js');
const { extract } = require('../js/extract.js');

function readFields(target, hours) {
  const cells = [['활동명', '숲길'], ['지도 대상/학기', target], ['운영 시수', hours]].flatMap((fields, row) =>
    fields.map((text, col) => ({ row, col, rs: 1, cs: 1, blocks: [{ type: 'p', text }] })));
  return extract({ blocks: [{ type: 'table', rows: 3, cols: 2, cells }] }).form1;
}

test('복수 학년과 괄호로 구분된 시수를 하나의 값으로 잘못 읽지 않는다', () => {
  const f = readFields('3학년·4학년 1학기', '2(9)시간');
  assert.deepEqual(f.grades, [3, 4]);
  assert.equal(f.hours, null);
  assert.equal(readFields('4학년 1학기', '총 (29)시간').hours, 29);
  assert.deepEqual(readFields('3~6학년 1학기', '15시간').grades, [3, 4, 5, 6]);
});

const form = (school, hours) => ({ district: '여수', year: 2027, school, grade: 4, sem: 1, name: '마을 탐구', hours });

test('학교 미확인 14시간과 15시간은 합산하거나 활동명 중복으로 처리하지 않는다', () => {
  for (const school of [null, undefined, '', '  ', '○○초등학교', 'OO초등학교', 'ㅇㅇ초', '학교 미확인', '미상']) {
    assert.deepEqual(cross([form(school, 14), form(school, 15)]), [[], []]);
  }
});

test('활동명에 서식 기호만 남은 신청서는 시수 통과와 중복 판정을 보류한다', () => {
  const list = [14, 15].map((h) => ({ ...form('여수서초등학교', h), name: '○○' }));
  for (const items of cross(list)) assert.deepEqual(items.map((i) => [i.id, i.level]), [['xsum', 'hold']]);
});

test('학교 미확인 신청서 네 개를 한 학교의 활동 수로 세지 않는다', () => {
  const list = Array.from({ length: 4 }, (_, i) => ({ ...form(null, 10), name: '활동' + i }));
  assert.deepEqual(cross(list), [[], [], [], []]);
});

test('학교명을 입력하거나 지우면 같은 학교끼리만 다시 비교한다', () => {
  const a = form('여수서초등학교', 14), b = form('여수동초등학교', 15);
  const list = [a, form(null, 15), b];
  assert.deepEqual(cross(list), [[], [], []]);
  b.school = a.school;
  const results = cross(list);
  assert.deepEqual(results[1], []);
  for (const i of [0, 2]) {
    assert.ok(results[i].some((x) => x.id === 'xname' && x.level === 'fix'));
    assert.ok(results[i].some((x) => x.id === 'xsum' && x.level === 'hold' && !x.clears));
  }
  b.school = null;
  assert.deepEqual(cross(list), [[], [], []]);
});

test('시수 미인식 시 합계를 보류하고 개별 확인을 지우지 않는다', () => {
  const result = cross([form('여수서초등학교', 29), form('여수서초등학교', null)]);
  for (const items of result) {
    const i = items.find((x) => x.id === 'xsum');
    assert.equal(i.level, 'hold');
    assert.ok(!i.clears && !i.detail.includes('null'));
  }
});

test('교육지원청과 연도가 일치해야 학교별로 합산한다', () => {
  const a = { ...form('동강초등학교', 14), district: '고흥' };
  for (const data of [{ district: '나주' }, { district: null }, { year: 2026 }, { year: null }]) {
    assert.deepEqual(cross([a, { ...a, hours: 15, ...data }]), [[], []]);
  }
  const otherSem = cross([a, { ...a, sem: 2, hours: 15 }]);
  assert.deepEqual(otherSem[0].map((i) => i.id), ['xname']);
});

test('학기당 3개와 최소 10시간 기준 및 과목명 중복 범위', () => {
  const run = (...hs) => cross(hs.map((h,i) => ({ ...form('여수서초등학교', h), grade: 5, kind: 'new', name:'과목'+(i+1) })))[0];
  assert.deepEqual(run(10, 10, 12).map((i) => i.id + i.level), ['xsumpass','neischeck']);
  assert.deepEqual(run(9, 23).map((i) => i.id + i.level), ['xsumpass']);
  assert.deepEqual(run(8, 8, 8, 8).map((i) => i.id + i.level), ['xsumpass', 'xmaxfix']);
});
