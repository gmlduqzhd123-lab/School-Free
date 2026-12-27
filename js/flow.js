// 모든 화면에서 같은 신청서 식별 조건, 진행 상태, 학기별 집계 기준을 사용한다.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./policy'), require('./rules'), require('./sheets'), require('./extract'));
  else root.Flow = factory(root.Policy, root.Rules, root.Sheets, root.Extract);
})(globalThis, function (Policy, Rules, Sheets, Extract) {
  'use strict';
  const year = Rules.STD.year;
  const key = (d) => Policy.schoolKey(d.res.info);
  const has = (d, ...levels) => d.items.some((i) => levels.includes(i.level));
  const progress = (d) => d.over.review || '검토 중';
  const needsSchool = (d) => !key(d) || d.res.info.year !== year;
  function blocked(d) {
    const x = d.res.info;
    return needsSchool(d) || !x.grade || !x.sem || !x.hours || !Policy.hasName(x.name) || has(d, 'hold');
  }
  function state(d) {
    if (blocked(d)) return ['판정 보류', 'hold'];
    if (has(d, 'fix')) return ['수정 필요', 'fix'];
    if (has(d, 'unread')) return ['읽지 못함', 'unread'];
    if (has(d, 'check')) return ['확인 필요', 'check'];
    return ['직접 확인', 'human'];
  }
  const tests = {
    '학교 확인 필요': needsSchool, '판정 보류': blocked, '수정 필요': (d) => has(d, 'fix'),
    '확인 필요': (d) => has(d, 'check'), '읽지 못함': (d) => has(d, 'unread'),
    '직접 확인': (d) => state(d)[1] === 'human',
    '취합 가능': (d) => Sheets.readiness(d).ready, '취합 제외': (d) => !Sheets.readiness(d).ready,
    ...Object.fromEntries(['검토 중', '자료 보완 요청', '재검토', '검토 완료'].map((s) => [s, (d) => progress(d) === s])),
  };
  function visible(docs, filters) {
    const query = Extract.nos(filters.query).toLowerCase();
    return docs.filter((d) => {
      const x = d.res.info;
      return (!filters.district || x.district === filters.district) &&
        (!filters.grade || x.grade === Number(filters.grade)) &&
        (!query || Extract.nos([x.school, d.file, x.name, x.district].join(' ')).toLowerCase().includes(query)) &&
        (!filters.status || tests[filters.status](d));
    });
  }
  function scope(all, shown, selected, range, course) {
    const source = range === 'all' ? all : range === 'selected' ? shown.filter((d) => selected.has(d.id)) : shown;
    return source.filter((d) => course == null || (d.res.info.kind !== 'activity') === course);
  }
  function groups(list) {
    const buckets = new Map();
    for (const d of list) {
      const k = key(d) || d;
      if (!buckets.has(k)) buckets.set(k, []);
      buckets.get(k).push(d);
    }
    return [...buckets.values()].map((items) => items.sort((a, b) =>
      (a.res.info.grade || 9) - (b.res.info.grade || 9) || (a.res.info.sem || 9) - (b.res.info.sem || 9)));
  }
  function term(list, grade, sem) {
    const target = Rules.STD.weekHours[grade];
    const docs = list.filter((d) => d.res.info.grade === grade && d.res.info.sem === sem);
    if (!docs.length) return { target, total: null, text: '자료 없음', level: 'empty', docs };
    const first = docs[0];
    const valid = !!target && sem && !needsSchool(first) && docs.every((d) =>
      key(d) === key(first) && Policy.hasName(d.res.info.name) && d.res.info.hours > 0);
    if (!valid) return { target, total: null, text: '합계 보류', level: 'hold', docs };
    const total = docs.reduce((a, d) => a + d.res.info.hours, 0), delta = total - target;
    const limits = docs.length > Rules.STD.maxPerSemester || docs.some((d) => d.res.info.hours < Rules.STD.minHours);
    const text = delta ? Math.abs(delta) + '시간 ' + (delta > 0 ? '초과' : '부족') : limits ? '개설 조건 확인' : '시수 충족';
    return { target, total, text, level: delta || limits ? 'check' : 'pass', docs };
  }
  return { key, has, progress, needsSchool, blocked, state, tests, visible, scope, groups, term };
});
