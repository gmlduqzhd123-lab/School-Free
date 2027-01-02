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
    const human=Sheets.checks(d);
    return [human.total && !human.left.length ? '직접 확인 완료' : '직접 확인', 'human'];
  }
  const tests = {
    '담당자 회신 대기': d=>d.items.some(i=>Sheets.disposition(d,i)==='담당자 질의'),
    '공동 협의': d=>d.items.some(i=>Sheets.joint(d,i)) || d.inspection?.rows.some(r=>r.saved.joint),
    '점검표 미검토': d=>d.inspection?.stats.blank===16,
    '점검표 미검토 학교': d=>!!d.inspection?.school && d.inspection.school.blank===d.inspection.school.total,
    '점검표 보완 필요 학교': d=>d.inspection?.school?.fix>0,
    '점검표 확인 남음': d=>d.inspection?.stats.done<16,
    '점검표 보완 필요': d=>d.inspection?.stats.fix>0,
    '점검표 작성 완료': d=>d.inspection?.stats.done===16,
    '미확인 항목 있음': d=>d.items.some(i=>i.level!=='pass' && ['미확인','재확인'].includes(Sheets.disposition(d,i))),
    '학교 확인 필요': needsSchool, '판정 보류': blocked, '수정 필요': (d) => has(d, 'fix'),
    '확인 필요': (d) => has(d, 'check'), '읽지 못함': (d) => has(d, 'unread'),
    '직접 확인': (d) => state(d)[1] === 'human', '직접 확인 남음': d=>Sheets.checks(d).left.length>0,
    '제출 준비 완료': (d) => Sheets.readiness(d).submit, '취합 가능': (d) => Sheets.readiness(d).ready, '취합 제외': (d) => !Sheets.readiness(d).ready,
    ...Object.fromEntries(['검토 중', '자료 보완 요청', '재검토', '검토 완료'].map((s) => [s, (d) => progress(d) === s])),
  };
  function visible(docs, filters) {
    const query = Extract.nos(filters.query).toLowerCase();
    return docs.filter((d) => {
      const x = d.res.info;
      return (!filters.team || d.over.team===filters.team) && (!filters.district || x.district === filters.district) &&
        (!filters.grade || x.grade === Number(filters.grade)) &&
        (!query || Extract.nos([x.school, d.file, x.name, x.district, d.over.reviewer, d.over.serialSchool===key(d)?d.over.serial:''].join(' ')).toLowerCase().includes(query)) &&
        (!filters.status || tests[filters.status](d));
    });
  }
  function scope(all, shown, selected, range, course) {
    const source = range === 'all' ? all : range === 'selected' ? all.filter((d) => selected.has(d.id)) : shown;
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
    const data=Policy.semester(docs.map(d=>d.res.info),Rules.STD);
    if (!data.valid || docs.some(d=>d.items.some(i=>['xname','courseDup','duplicate','xsum','split'].includes(i.id) && ['hold','fix'].includes(i.level))))
      return {...data,total:null,delta:null,paths:[],text:'합계 보류',level:'hold',docs};
    const {delta}=data;
    const text=delta==null?'경로별 확인':delta ? Math.abs(delta)+'시간 '+(delta>0?'초과':'부족') :
      data.reason?'연간 기준 확인':'시수 충족';
    return {...data,text,level:delta!==0 || data.reason?'check':'pass',docs};
  }
  function totals(list) {
    const schools = new Set(), result = { forms:list.length, activities:0, courses:0, held:0, done:0, ready:0, submit:0, requested:0 };
    for (const d of list) {
      if (!needsSchool(d)) schools.add(key(d));
      result[d.res.info.kind === 'activity' ? 'activities' : 'courses']++;
      const r=Sheets.readiness(d);
      if (blocked(d)) result.held++;
      else if (progress(d)==='검토 완료') result.done++;
      if (progress(d)==='자료 보완 요청') result.requested++;
      if (r.ready) result.ready++;
      if (r.submit) result.submit++;
    }
    return {...result, schools:schools.size};
  }
  function summary(list) {
    const t = totals(list);
    return `확인된 학교 ${t.schools}곳 · 활동 ${t.activities}건 · 과목 ${t.courses}건 · 보류 ${t.held}건 · 보완 요청 ${t.requested}건 · 검토 완료 ${t.done}/${t.forms}건 · 취합 가능 ${t.ready}건 · 제출 준비 완료 ${t.submit}건`;
  }
  function full(all, group) {
    const school = key(group[0]);
    return school ? all.filter(d=>key(d)===school) : group;
  }
  function scopedTerm(group, fullGroup, grade, sem) {
    const t = term(fullGroup,grade,sem);
    const members = t.docs.filter(d=>group.includes(d));
    if (members.length === t.docs.length) return {...t, note:''};
    const subtotal = t.paths?.some(p=>p.path) ? t.paths.map(p=>p.path+' '+members.filter(d=>p.members.includes(d.res.info)).reduce((s,d)=>s+d.res.info.hours,0)+'시간').join(' / ') : t.total == null ? '보류' : members.reduce((sum,d)=>sum+d.res.info.hours,0)+'시간';
    return {...t,note:`범위 안 ${members.length}건 · 소계 ${subtotal} / 범위 밖 ${t.docs.length-members.length}건`};
  }
  function assignee(d) {
    const o=d.over;
    return [o.reviewer || '미배정',o.team,o.deadline && '기한 '+o.deadline,o.reviewDate,o.round && o.round+'차'].filter(Boolean).join(' · ');
  }
  return { totals, summary, full, scopedTerm, assignee, key, has, progress, needsSchool, blocked, state, tests, visible, scope, groups, term };
});
