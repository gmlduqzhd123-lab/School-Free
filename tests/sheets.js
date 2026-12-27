const test = require('node:test');
const assert = require('node:assert/strict');
const Sheets = require('../js/sheets');
const Policy = require('../js/policy');
const Xlsx = require('../js/xlsx');
const info = { name: '숲길', district: '여수', school: '여수서초등학교', grade: 3, sem: 1, year: 2027,
  subjects: ['체육'], kind: 'activity', hours: 29, establishment: '공립' };

function sample() {
  const values = new Map(Object.entries({ F3: '2027학년도(3학년)', H3: '2028학년도(4학년)', F4: '1학기', G4: '2학기', H4: '1학기', I4: '2학기', C16: '숲길', F16: '29', B26: '학년군별 총 수업 시간 수' }));
  for (const [index, [name, h]] of [['국어', 102], ['사회', 51], ['도덕', 17], ['수학', 68], ['과학', 51], ['체육', 51], ['음악', 34], ['미술', 34], ['영어', 34], ['창의적 체험활동', 51]].entries()) {
    const r = index === 9 ? 24 : 5 + index * 2;
    values.set('C' + r, name);
    for (const c of 'FGHI') values.set(c + r, String(h));
  }
  values.set('F15', '22');
  return { values, formulas: new Set(), name: '3~4학년', last: 26 };
}

test('체육 자체 시수 175와 관련 활동 29를 합쳐 204시간을 인정한다', () => {
  const sheet = Sheets.plan(sample());
  assert.deepEqual(sheet.problems, []);
  assert.equal(sheet.ranges.find((r) => r.name === '체육').total, 204);
  assert.equal(Sheets.compare(sheet, info, [info])[0].id, 'planMatch');
  assert.equal(Sheets.compare(sheet, { ...info, year: 2028 }, [info])[0].level, 'hold');
});

test('다른 교과의 활동으로 체육 하한을 채우지 않는다', () => {
  const raw = sample();
  raw.values.delete('F16');
  raw.values.set('F6', '29');
  assert.ok(Sheets.plan(raw).problems.some((v) => v.includes('체육 175시간')));
});

test('예술 272시간이어도 음악 135시간이면 감축을 안내한다', () => {
  const raw = sample();
  raw.values.set('F17', '33');
  raw.values.set('F19', '35');
  const sheet = Sheets.plan(raw);
  assert.equal(sheet.ranges.find((r) => r.name === '예술').total, 272);
  assert.ok(sheet.problems.some((v) => v.includes('음악 135시간')));
  assert.ok(!Sheets.compare(sheet, info, [info]).some((i) => i.level === 'pass'));
});

test('입력 칸 수식·빈칸·문자열을 0으로 간주해 통과시키지 않는다', () => {
  for (const v of ['', '오류', '=1+1']) {
    const raw = sample();
    raw.values.set('G5', v);
    const result = Sheets.compare(Sheets.plan(raw), info, [info]);
    assert.equal(result[0].level, 'hold');
    assert.ok(!result.some((i) => i.level === 'pass'));
  }
});

test('학교용 취합표 열과 합산, 미확인 제외 및 재대조', async () => {
  const doc = { res: { info }, over: { parts: '국어 10, 사회 10, 창체 9', materialUse: '교과서 없이 교수.학습 자료 활용' }, items: [] };
  const report = Sheets.report([doc, { ...doc, over: {} }], false);
  assert.equal(report.count, 1);
  assert.equal(report.skipped, 1);
  const rows = report.sheets[0].rows;
  assert.equal(rows[3][26], 29);
  assert.equal(rows[3][11], 9);
  const values = new Map();
  rows.forEach((r, i) => r.forEach((v, j) => values.set(Xlsx.col(j + 1) + (i + 1), String(v))));
  const summary = Sheets.summary({ name: '학교용', values, formulas: new Set(), last: rows.length });
  assert.equal(Sheets.compare(summary, info, [info])[0].level, 'pass');
  assert.equal(Sheets.compare(summary, { ...info, hours: 15 }, [info])[0].level, 'fix');
  assert.equal(Sheets.compare(summary, { ...info, school: '여수동초등학교' }, [info])[0].level, 'hold');
  assert.deepEqual(new Uint8Array(await Xlsx.write(report.sheets).slice(0, 2).arrayBuffer()), new Uint8Array([80, 75]));
});

test('인정도서 신규 개발 추가 서류는 대상 과목에만 표시한다', () => {
  const need = (kind, book) => Policy.requirements(kind, book).includes('출판 약정서와 저작권 준수 서약서');
  assert.equal(need('new', 'develop'), true);
  assert.equal(need('new', 'market'), false);
  assert.equal(need('activity', 'develop'), false);
});
