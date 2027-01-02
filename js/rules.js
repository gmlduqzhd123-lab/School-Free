/* 신청서 점검 기준. 여러 파일의 비교와 제출 절차는 policy.js, 엑셀은 sheets.js를 참조한다. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./extract.js'), require('./policy.js'), require('./criteria.js'));
  else root.Rules = factory(root.Extract, root.Policy, root.Criteria);
})(typeof self !== 'undefined' ? self : this, function (X, Policy, Criteria) {
  'use strict';
  const { nos, dots, flat, SUBJECTS, GROUPS } = X;

  const {STD,BASIS}=Criteria;
  /* 서식 원본의 설명·예시 문구. 신청서에 남아 있으면 지우지 않은 것이다. */
  const LEFTOVER = ['(한글)(학교내활동명이', '필요성기술방법', '목표기술방법', '핵심아이디어기술방법', '성취기준설계→', '해당활동을배워야하는이유와이활동을', '활동의학습을통해일반화할수있는', '오늘날생태계는전지구적으로긴밀히', '생태계의상호연결성과생태문제의파급효과를', '생태계는다양한생물과환경요소가서로긴밀히', '생태계보전은개인의실천뿐아니라', '생태계의구성요소와상호작용을이해하고,지역및국가생태문제의원인을', '지역과국가의생태자원의가치를비교하고', '생태시민으로서의역할을인식하고,개인및공동체'];

  const josa = (w, a, b) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return w + (c >= 0 && c < 11172 ? (c % 28 ? a : b) : a); };
  const ro = (n) => n + (/[036]$/.test(String(n)) ? '으로' : '로');
  const span = (l) => l.ranges?.length>1 ? l.ranges.map(([a,b])=>a===b?a:a+'~'+b).join(', ')+'차시' : (l.from === l.to ? `${l.from}차시` : `${l.from}~${l.to}차시`);
  const empty = (s) => !s || !nos(s) || /^[-·.○()]*$/.test(nos(s));
  const same = (a, b) => dots(a).replace(/[.,·'"‘’“”「」]/g, '') === dots(b).replace(/[.,·'"‘’“”「」]/g, '');
  const cut = (s, n = 46) => { const t = flat(s); return t.length > n ? t.slice(0, n) + '…' : t; };
  const isSub = (short, long) => { let i = 0; for (const ch of long) if (ch === short[i]) i++; return i === short.length; };
  const semOf = (m) => (m >= 3 && m <= 8 ? 1 : 2);

  function check(d, over) {
    const out = [], F = Object.assign({}, d.form1 || {}, over || {});
    const identity = Policy.identify(d, F);
    const course = identity.kind !== 'activity', term = course ? '과목' : '활동';
    const courseBasis = identity.kind === 'new' ? '지침 11~13쪽, 서식3·4·7' : '지침 14쪽, 서식4·5·7';
    const specific = new Set([BASIS.apply, BASIS.form1, BASIS.form2, BASIS.form6, BASIS.material, BASIS.code, BASIS.std, BASIS.system, BASIS.plan, BASIS.evalp, BASIS.submit, BASIS.min, BASIS.max]);
    const add = (level, area, id, title, detail, where, basis, how) => {
      if (course && basis===BASIS.code) basis=courseBasis+' · 서식4 21쪽 [4과디탐02-02]'+(identity.kind==='existing'?' · 승인 원안 대조':'');
      else if (course && basis===BASIS.min) basis=courseBasis+' · 붙임1 4·11쪽 과목당 최소 10시간';
      else if (course && specific.has(basis)) basis = courseBasis;
      const i = { level, area, id, title, detail: detail || '', where: where || '', basis: basis || '', how: how || '' }; out.push(i); return i; };
    const fix = (...a) => add('fix', ...a), chk = (...a) => add('check', ...a), ok = (...a) => add('pass', ...a), un = (...a) => add('unread', ...a);
    const name = F.name ? flat(F.name.replace(/\(한글\)|\(학교 내 활동명이.*?\)/g, '')) : '';
    const grade = (F.grades || []).length === 1 ? F.grades[0] : null, sem = (F.semesters || []).length === 1 ? F.semesters[0] : null, H = F.hours;
    const S1 = course ? (identity.kind === 'new' ? '서식3 과목 신설 승인 신청서' : '서식5 과목 개설 승인 신청서') : '서식1 활동 계획서', S2 = course ? '서식4 과목 교육과정' : '서식2 활동 교육과정', SCH = '교육과정 편성표';

    const info = { ...identity, name, grade, sem, hours: H, subjects: F.subjects || [],path:F.path || '',annual:F.annual || null };
    if (!d.form1 && !(d.unit && d.unit.rows.length) && !(d.eval && d.eval.length) && !d.isSubjectForm) {
      un('기본 정보', 'form1', '활동 신청서가 아닌 파일로 보입니다', d.schedule ? '교육과정 편성표만 있는 파일은 따로 점검하지 못합니다.' : '활동 계획서, 지도계획, 평가계획을 하나도 찾지 못했습니다.', '', BASIS.submit, '활동 계획서가 들어 있는 한글 파일을 넣어 주세요.');
      return { items: out, info };
    }
    if (!d.form1) un('기본 정보', 'form1', S1 + '를 찾지 못했습니다', '이름과 운영 시수가 있는 신청서가 필요합니다.', S1, BASIS.form1, '신청서 원본을 확인하세요.');
    out.push(...Policy.holds(info, d, STD.year));

    /* 1. 기본 정보 */
    const A1 = '기본 정보';
    if (d.form1) {
      const n0 = out.length;
      if (!Policy.hasName(name)) fix(A1, 'name', term + '명이 비어 있습니다', '', `${S1} > ${term}명`, BASIS.apply, term + '명을 적습니다.');
      if (!F.subjects || !F.subjects.length) fix(A1, 'subject', '편성 교과(군)를 고르지 않았습니다', '표시(■)된 교과가 없습니다.', `${S1} > 편성 교과(군)`, BASIS.apply, '학교자율시간을 편성할 교과에 표시합니다.');
      if (!(F.grades || []).length) fix(A1, 'grade', '지도 대상 학년이 비어 있습니다', cut(F.target || ''), `${S1} > 지도 대상/학기`, BASIS.apply, '학년을 적습니다.');
      if (!(F.semesters || []).length) fix(A1, 'sem', '운영 학기가 비어 있습니다', cut(F.target || ''), `${S1} > 지도 대상/학기`, BASIS.apply, '학기를 적습니다.');
      if (H == null) {
        const ambiguous = !Object.hasOwn(over || {}, 'hours') && !!nos(F.hoursText).replace(/^(시간|차시)$/,'');
        (ambiguous ? un : fix)(A1, 'hours', ambiguous ? '운영 시수를 하나의 정수로 확인할 수 없습니다' : '운영 시수가 비어 있습니다', ambiguous ? F.hoursText : '', `${S1} > 운영 시수`, BASIS.apply, '운영 시수를 적습니다.');
      }
      for (const [k, v] of [['필요성', F.need], ['목표', F.goal], ['내용', F.content]]) {
        if (v === null || v === undefined) un(A1, 'f_' + k, `${term} ${k} 칸을 찾지 못했습니다`, '', S1, BASIS.form1, '직접 확인해 주세요.');
        else if (empty(v)) fix(A1, 'f_' + k, `${term} ${josa(k, '이', '가')} 비어 있습니다`, '', `${S1} > ${k}`, BASIS.apply, `${josa(k, '을', '를')} 적습니다.`);
        else if (nos(v).length < 15) chk(A1, 'f_' + k, `${term} ${josa(k, '이', '가')} 매우 짧습니다`, `“${cut(v)}”`, `${S1} > ${k}`, BASIS.form6, '충실하게 적었는지 확인합니다.');
      }
      if (/○/.test(F.period || '')) fix(A1, 'period', '적용 기간에 ‘○○○○학년도’가 그대로 남아 있습니다', '', `${S1} > 적용 기간`, BASIS.form1, '시작 학년도를 적습니다(예: 2027학년도부터).');
      else if (F.period && !new RegExp(STD.year).test(F.period)) chk(A1, 'period', `적용 기간의 시작 학년도가 ${STD.year}학년도가 아닙니다`, `“${cut(F.period)}”`, `${S1} > 적용 기간`, BASIS.form1, '학년도를 확인합니다.');
      if (d.schoolBlank) fix(A1, 'school', '학교 이름이 ‘○○초등학교’로 남아 있습니다', '', S1, BASIS.form1, '학교 이름을 적습니다.');
      if (!d.date) chk(A1, 'date', '작성 날짜를 찾지 못했습니다', '', S1, BASIS.form1, '날짜가 있는지 확인합니다.');
      else if (!d.date.y || !d.date.m || !d.date.d) fix(A1, 'date', '작성 날짜가 비어 있습니다', `“${d.date.text}”`, S1, BASIS.form1, '연월일을 적습니다.');
      else {
        const { y, m, d: day } = d.date;
        const dt = new Date(+y, +m - 1, +day);
        if (dt.getFullYear() !== +y || dt.getMonth() !== +m - 1 || dt.getDate() !== +day)
          fix(A1, 'date', '실제 달력에 없는 작성 날짜입니다', d.date.text, S1, BASIS.form1, '작성 날짜를 확인하세요.');
      }
      if (course) {
        if (!F.establishment) chk(A1, 'establishment', '설립 구분을 확인해 주세요', '', S1, courseBasis, '국립·공립·사립·기관 중 해당하는 구분에 표시합니다.');
        if (!F.english) chk(A1, 'english', '영문 과목명을 확인해 주세요', '', S1, courseBasis, '신청서에 영문명을 기입했는지 확인합니다.');
        const missing = ['성격', '목표', '교수·학습', '평가방향', '평가방법'].filter((s) => !d.courseSections?.includes(s));
        if (missing.length) chk(A1, 'sections', '과목 교육과정에서 확인하지 못한 항목이 있습니다', missing.join(', '), S2, courseBasis, '서식4에 해당 내용을 작성했는지 확인하세요.');
        if (!d.attach.some((x) => nos(x).includes('교육과정')) || !d.attach.some((x) => x.includes('편성표'))) chk(A1, 'attach', '과목 교육과정과 편성표의 붙임 표시를 확인하세요', '', S1, courseBasis);
      } else {
        if (!d.receiver) chk(A1, 'recv', '수신자(학교운영위원장 귀하)를 찾지 못했습니다', '', S1, BASIS.form1, '수신자를 확인합니다.');
        else if (/○/.test(d.receiver)) fix(A1, 'recv', '수신자의 학교 이름이 비어 있습니다', `“${d.receiver}”`, S1, BASIS.form1, '학교 이름을 적습니다.');
        else if (!/운영위원/.test(d.receiver)) fix(A1, 'recv', '수신자가 학교운영위원장이 아닙니다', `“${d.receiver}”`, S1, BASIS.form1, '활동은 학교운영위원회 심의 사항이므로 학교운영위원장으로 고칩니다.');
        const at = d.attach.map(nos).join('|');
        if (!d.attach.length) chk(A1, 'attach', '붙임 표시를 찾지 못했습니다', '', S1, BASIS.submit, '붙임(세부 지도계획안, 교육과정 편성표)을 확인합니다.');
        else {
          if (/\(\)/.test(at)) fix(A1, 'attach', '붙임의 괄호가 비어 있습니다', d.attach.map((a) => `“${a}”`).join(' '), `${S1} > 붙임`, BASIS.form1, '활동명과 학년을 채웁니다.');
          if (!/지도계획/.test(at) || !/편성표/.test(at)) chk(A1, 'attach2', '붙임에 세부 지도계획안과 편성표가 모두 있지 않습니다', d.attach.map((a) => `“${a}”`).join(' '), `${S1} > 붙임`, BASIS.submit, '두 가지를 모두 적습니다.');
          const g = grade && /(\d)학년/.exec(at.replace(/\d{4}학년도/g, '')); if (g && +g[1] !== grade) fix(A1, 'attach3', `붙임의 학년(${g[1]}학년)이 지도 대상(${grade}학년)과 다릅니다`, '', `${S1} > 붙임`, BASIS.self, `${grade}학년으로 고칩니다.`);
          const a1 = d.attach.map((a) => /(?:붙임)?\s*1?\.?\s*(.+?)\s*활동\s*세부/.exec(a)).find(Boolean);
          if (a1 && name && !/^\(?\s*\)?$/.test(a1[1]) && !dots(a1[1]).includes(dots(name))) fix(A1, 'attach4', '붙임에 적힌 활동명이 다릅니다', `붙임: “${flat(a1[1])}” / 활동명: “${name}”`, `${S1} > 붙임`, BASIS.self, term + '명을 같게 고칩니다.');
        }
      }
      if (d.title2 && name && !same(d.title2, name)) fix(A1, 'title2', term + '명이 신청서와 교육과정에서 다릅니다', `신청서 “${name}” / 교육과정 “${d.title2}”`, `${S2} > 제목`, BASIS.self, term + '명을 같게 고칩니다.');
      if (out.length === n0 && !out.some((i) => i.level === 'hold')) ok(A1, 'ok1', term + '명, 교과, 학년·학기와 시수 등 기본 항목이 채워져 있습니다');

      /* 교재, 교사 */
      const A2 = '교재와 지도교사', n2 = out.length, mb = F.materialBoxes;
      if (mb === null || mb === undefined) un(A2, 'mat', '교재 활용계획의 구분 칸을 찾지 못했습니다', '', S1, BASIS.form1, '직접 확인해 주세요.');
      else if (mb.length && !mb.some((x) => x.on)) fix(A2, 'mat', '교재 구분을 고르지 않았습니다', '기존 개발 도서와 자체 제작 자료 중 표시된 것이 없습니다.', `${S1} > 교재 활용계획`, BASIS.apply, '쓰는 자료에 표시합니다.');
      if(F.material==null)un(A2,'matname','교재/자료명 칸을 읽지 못했습니다','교수학습자료 활용 여부와 서식을 확인하세요.',S1,BASIS.apply);
      else if (empty(F.material) && !(course && mb?.some((x) => x.on && /교수/.test(x.name)))) fix(A2, 'matname', '교재/자료명이 비어 있습니다', '', `${S1} > 교재 활용계획`, BASIS.apply, '교재나 자료 이름을 적습니다.');
      if(F.teacher==null)un(A2,'teacher','지도교사 확보 방안 칸을 읽지 못했습니다','서식과 원문을 확인하세요.',S1,BASIS.apply);
      else if (empty(F.teacher)) fix(A2, 'teacher', '지도교사 확보 방안이 비어 있습니다', '', `${S1} > 지도교사 확보방안`, BASIS.apply, '운영 방안을 적습니다.');
      else if ((F.teacher.match(/\([123]안\)/g) || []).length === 3) chk(A2, 'teacher', '지도교사 확보 방안 세 가지가 모두 남아 있습니다', '서식의 (1안)~(3안)을 고르지 않은 것으로 보입니다.', `${S1} > 지도교사 확보방안`, BASIS.form1, '실제로 운영할 방안만 남깁니다.');
      if (out.length === n2) ok(A2, 'ok2', '교재 구분·자료명과 지도교사 확보 방안이 있습니다');
    }

    /* 남은 예시 문구 */
    const all = dots(d.L.tables.flatMap((t) => t.cells.map((c) => c.text)).join('\n') + '\n' + d.L.paras.map((p) => p.text).join('\n'));
    const left = (course ? ['성격기술방법', '목표기술방법', '교수·학습방향기술요령', '평가방향기술요령', '핵심아이디어기술방법'] : LEFTOVER).filter((s) => all.includes(s));
    if (left.length) fix(A1, 'leftover', `서식의 설명이나 예시 문구가 ${left.length}곳 남아 있습니다`, left.slice(0, 4).map((s) => `“${s}…”`).join(' '), S2, BASIS.form2, '서식에 들어 있던 안내문과 예시를 지웁니다.');

    /* 2. 운영 시수 */
    const A3 = '운영 시수';
    if (d.form1) {
      const n0 = out.length;
      if ((F.semesters || []).length > 1) fix(A3, 'split', '하나의 활동·과목을 1·2학기에 나누어 운영합니다', `“${cut(F.target)}”`, `${S1} > 지도 대상/학기`, BASIS.sem, '한 학기 안에 운영하도록 고칩니다.');
      for (const pair of [['사회','도덕'],['과학','실과'],['음악','미술']]) if (pair.every(s=>info.subjects.includes(s)))
        chk(A1,'subjectGroup',pair.join('·')+' 교과군을 일괄 선택했는지 확인','실제 융합 내용과 서식의 복수 선택 허용 여부를 확인하세요.',S1+' > 편성 교과',BASIS.form1);
      if (H != null && H < STD.minHours) fix(A3, 'min', `운영 시수가 ${H}시간으로 10시간보다 적습니다 (${STD.minHours-H}시간 부족)`, '', `${S1} > 운영 시수`, BASIS.min, '10시간 이상으로 편성합니다.');
      if (H != null && grade) {
        const w = STD.weekHours[grade];
        if (H > w) chk(A3, 'week', `운영 시수 ${H}시간이 ${grade}학년 한 학기 기준(${w}시간)보다 많습니다`, '', `${S1} > 운영 시수`, BASIS.week, '총 수업 시간 수를 늘려 편성했는지 확인합니다.');
        else if (H < w && H >= STD.minHours) chk(A3, 'week', `운영 시수 ${H}시간이 ${grade}학년 한 학기 기준(${w}시간)보다 적습니다`, `같은 학기에 다른 활동이나 과목이 있으면 모두 더해 ${w}시간이 되는지 봅니다.`, `${S1} > 운영 시수`, BASIS.week, `나머지 ${w - H}시간을 채우는 다른 활동·과목 신청서를 함께 넣어 확인합니다.`);
      }
      const hs = [...nos(F.content || '').matchAll(/\((\d+)(?:차시|시간)\)/g)].map((m) => +m[1]);
      if (hs.length > 1 && H != null) { const s = hs.reduce((a, b) => a + b, 0); if (s !== H) Object.assign(fix(A3, 'contentsum', `내용에 적은 시간의 합(${s}시간)이 운영 시수(${H}시간)와 다릅니다`, hs.join(' + ') + ` = ${s}`, `${S1} > 내용`, BASIS.self, '단원별 시간을 맞춥니다.'), { alt: s, src: '내용의 시간 합' }); }
      if (out.length === n0 && H != null && grade && sem && Policy.hasName(name) && identity.year === STD.year && Policy.schoolKey(info)) ok(A3, 'ok3', `운영 시수 ${H}시간은 기준에 맞고, 한 학기에 운영합니다`);
    }

    /* 3. 내용 체계 */
    const A4 = '내용 체계와 성취기준';
    if (!course && d.needText === null) chk(A4, 'need', '‘필요성 및 목표’ 항목을 찾지 못했습니다', '', S2, BASIS.form2, '서식2에 있는지 확인합니다.');
    else if (!course && nos(d.needText).length < 60) chk(A4, 'need', '‘필요성 및 목표’가 비어 있거나 매우 짧습니다', '', `${S2} > 1. 필요성 및 목표`, BASIS.form2, '필요성과 목표를 적습니다.');
    if (!d.system) un(A4, 'system', '내용 체계 표를 찾지 못했습니다', '', `${S2} > 내용 체계`, BASIS.system, '직접 확인해 주세요.');
    else {
      if (!d.system.ideas.length) chk(A4, 'ideas', '핵심아이디어를 찾지 못했습니다', '', `${S2} > 내용 체계`, BASIS.system, '핵심아이디어를 적었는지 확인합니다.');
      const none = Object.entries(d.system.cats).filter(([, v]) => v === null || empty(v)).map(([k]) => k);
      if (none.length && d.system.aliases?.length) chk(A4,'categoryAlias','자체 범주에 기본 범주를 병기했는지 확인',d.system.aliases.join(' · '),S2+' > 내용 체계',BASIS.system,'지식·이해, 과정·기능, 가치·태도와의 대응을 확인하세요.');
      else if (none.length) fix(A4, 'cats', `내용 체계에 ${none.join(', ')} 범주의 내용 요소가 없습니다`, '', `${S2} > 내용 체계`, BASIS.system, '세 범주의 내용 요소를 모두 적습니다.');
      if (d.system.ideas.length && !none.length) ok(A4, 'ok4', `핵심아이디어 ${d.system.ideas.length}개와 세 범주의 내용 요소가 있습니다`);
    }

    /* 4. 성취기준 */
    const std = [], dupe = [];
    for (const s of d.standards) { const p = std.find((x) => x.code === s.code); if (!p) std.push(s); else if (!same(p.text, s.text)) dupe.push([p, s]); else dupe.push([p, s, true]); }
    const W3 = `${S2} > 성취기준`;
    if (!std.length) un(A4, 'std', '성취기준을 찾지 못했습니다', '[5국디설01-01]처럼 번호가 붙은 성취기준이 없습니다.', W3, BASIS.code, '번호가 있는지, 형식이 맞는지 직접 확인해 주세요.');
    else {
      const n0 = out.length;
      dupe.forEach(([a, b, eq]) => fix(A4, 'dupcode', `성취기준 번호 ${a.code}이 두 번 쓰였습니다`, eq ? '같은 성취기준이 두 번 적혀 있습니다.' : `“${cut(a.text, 30)}” / “${cut(b.text, 30)}”`, W3, BASIS.code, '번호를 차례대로 다시 붙입니다.'));
      const bad = [];
      for (const s of std) {
        const why = [];
        if (grade && s.grade !== grade) why.push(`첫 숫자가 ${s.grade}인데 지도 대상은 ${grade}학년`);
        if(!s.area)why.push('영역 번호 00 · 01부터 확인');
        if (s.letters.length === 1) why.push(term + '명 글자가 없어 기존 교과 성취기준 번호처럼 보임');
        else {
          const sub = SUBJECTS.find((x) => x[0] === s.letters[0]);
          if (!sub) why.push(`‘${s.letters[0]}’에 해당하는 편성 교과가 없음`);
          else if (F.subjects && F.subjects.length && !F.subjects.some((x) => x[0] === s.letters[0])) why.push(`‘${s.letters[0]}’(${sub})이 편성 교과(${F.subjects.join(', ')})와 다름`);
          if (s.letters.length > 4) why.push(term + '명 글자가 3자를 넘음');
          else if (s.letters.length === 2) why.push(term + '명 글자가 1자뿐임');
        }
        if (why.length) bad.push([s, why]);
      }
      const key = new Map(); bad.forEach(([s, w]) => { const k = w.join(' · '); key.set(k, (key.get(k) || []).concat(s.code)); });
      for (const [k, v] of key) (identity.kind==='existing'?chk:fix)(A4, 'code', identity.kind==='existing'?'기승인 성취기준 표기를 원안과 대조하세요':'성취기준 번호의 형식이 맞지 않습니다', `${v.join(', ')}: ${k}`, W3, BASIS.code, identity.kind==='existing'?'기승인 번호와 올해 서식4 예시를 대조하고 변경 필요 여부를 확인하세요.':grade && F.subjects && F.subjects.length ? `[${grade}${F.subjects[0][0]}○○01-01] 형식으로 고칩니다(○○은 ${term}명에서 딴 2~3자).` : '번호 형식을 맞춥니다.');
      const odd = name ? [...new Set(std.filter((s) => s.letters.length > 2 && !isSub(s.letters.slice(1), nos(name))).map((s) => s.letters.slice(1)))] : [];
      if (odd.length) chk(A4, 'codename', `번호의 ${term}명 글자 ‘${odd.join(', ')}’가 ${term}명 “${name}”에서 나온 글자가 아닙니다`, '', W3, BASIS.code, term + '명을 바꾸면서 번호를 고치지 않은 것인지 확인합니다.');
      const lets = [...new Set(std.map((s) => s.letters))]; if (lets.length > 1) {
        if (new Set(lets.map((l) => l.slice(1))).size > 1) fix(A4, 'codemix', '성취기준 번호의 ' + term + '명 글자가 서로 다릅니다', lets.join(', '), W3, BASIS.code, '같은 신청서에서는 같은 글자를 씁니다.');
        else chk(A4, 'codemix', '성취기준 번호의 교과 글자가 여러 가지입니다', lets.join(', '), W3, BASIS.code, '편성 교과가 여러 개라서 나눈 것인지 확인합니다.');
      }
      const byArea = {}; std.forEach((s) => (byArea[s.area] ||= []).push(s.no));
      const gap = Object.entries(byArea).filter(([, v]) => v.slice().sort((a, b) => a - b).some((n, i) => n !== i + 1)).map(([k]) => k);
      if (gap.length && (!dupe.length || Object.values(byArea).some(v=>[...new Set(v)].sort((a,b)=>a-b).some((n,j)=>n!==j+1)))) fix(A4, 'codeseq', '성취기준 번호가 차례대로 이어지지 않습니다', std.map((s) => s.code).join(', '), W3, BASIS.code, '01부터 차례대로 붙입니다.');
      std.filter((s) => !/다\.?$/.test(s.text)).forEach((s) => chk(A4, 'stdend', `성취기준 ${s.code}의 문장이 끝맺어지지 않았습니다`, `“…${s.text.slice(-24)}”`, W3, BASIS.std, '문장이 잘렸는지 확인합니다.'));
      if (out.length === n0) ok(A4, 'ok5', `성취기준 ${std.length}개의 번호가 형식에 맞고 겹치지 않습니다`, std.map((s) => s.code).join(', '));
      const messy = std.filter((s) => !s.tidy); if (messy.length && messy.length < std.length) chk(A4, 'codespace', '성취기준 번호의 띄어쓰기나 괄호가 서로 다릅니다', messy.map((s) => s.raw).join(', '), W3, BASIS.code, '표기를 통일합니다.');
    }
    for(const v of d.codeCandidates||[])un(A4,'codeUnread','해석하지 못한 성취기준 번호가 있습니다',v.text,v.location,BASIS.code,'번호와 괄호를 확인하세요.');
    const domains=d.system?.domains||[];
    if(domains.length){
      const missing=domains.filter(a=>!std.some(s=>s.area===a.no));
      const unknown=std.filter(s=>!domains.some(a=>s.area===a.no));
      if(missing.length)(d.codeCandidates?.length || !std.length?chk:fix)(A4,'domainMissing',
        missing.map(a=>'제'+a.no+'영역').join(', ')+' 성취기준 확인',missing.map(a=>a.name).join(' / '),W3,BASIS.std,'영역별 대응 기준을 확인하세요.');
      if(unknown.length)fix(A4,'domainUnknown','정의되지 않은 영역 번호',unknown.map(s=>s.code).join(' · '),W3,BASIS.code);
      if(!missing.length && !unknown.length)ok(A4,'domainOK',domains.length+'개 영역에 대응하는 기준이 있습니다');
    } else if(d.system?.domainState==='미인식')un(A4,'domainUnknown','내용 영역 머리글을 확인하세요','영역 수는 추정하지 않습니다.',W3,BASIS.std);
    const text = new Map(std.map((s) => [s.code, s.text]));

    /* 5. 단원 지도계획 */
    const A5 = '단원 지도계획', W4 = `${S2} > 단원 지도계획`;
    const U = d.unit, lesson=Criteria.lessons(U,H);
    if (!U || !U.rows.length) un(A5, 'unit', '단원 지도계획 표를 찾지 못했습니다', '차시와 학습 내용이 있는 표가 없습니다.', W4, BASIS.plan, '직접 확인해 주세요.');
    else {
      const n0 = out.length, R = U.rows.filter((r) => r.lesson);
      if (U.odd.length) un(A5, 'odd', `차시를 읽지 못한 줄이 ${U.odd.length}개 있습니다`, U.odd.slice(0, 4).map((r) => `“${r.lessonText || '빈칸'}” ${cut(r.topic, 16)}`).join(' / '), W4, BASIS.plan, '차시가 비었거나 다르게 적혔는지 확인합니다.');
      const {last:max,missing,duplicate:dup,outside,unique,den}=lesson;
      const miss=missing.filter(n=>n<=max);
      const summary='마지막 '+max+'차시 · 고유 '+unique+'개 · 기대 '+(H?'1~'+H:'미확인')+' · 분모 '+(den.join(', ')||'미표기');
      if(lesson.large.length) un(A5,'oddmax','1~500 범위를 벗어나 차시를 전개하지 않았습니다',lesson.large.map(r=>r.lessonText).join(', '),W4,BASIS.plan,'차시 번호를 확인하세요.');
      if(miss.length) (U.odd.length?chk:fix)(A5,'miss','지도계획에서 '+miss.join(', ')+(U.odd.length?'차시를 확인하지 못했습니다':'차시가 빠졌습니다'),summary,W4,BASIS.plan,miss.join(', ')+'차시 누락을 확인하세요.');
      if(dup.length) fix(A5,'dup','지도계획에서 '+dup.join(', ')+'차시가 겹칩니다',summary,W4,BASIS.plan,'차시 번호를 고칩니다.');
      for(const r of lesson.reverse)fix(A5,'rev','차시 범위가 거꾸로입니다 · '+r.lessonText,'',r.location,BASIS.plan,'번호를 고칩니다.');
      if (H!=null && max!==H && !lesson.large.length && R.length && !U.odd.length && !lesson.reverse.length)
        Object.assign(fix(A5,'total',`지도계획은 ${max}차시인데 운영 시수는 ${H}시간입니다`,
          summary+(outside.length?' · 초과 '+outside.join(', '):' · 끝 번호 확인 '+missing.filter(n=>n>max).join(', ')),W4+' / '+S1+' > 운영 시수',BASIS.self,'차시와 운영 시수를 맞춥니다.'),{alt:max,src:'지도계획'});
      const wrong=den.filter(n=>n!==(H??max));
      if(wrong.length)Object.assign(fix(A5,'den','전체 차시가 ‘/'+wrong.join(', /')+'’로 적힌 곳이 있습니다',summary,W4,BASIS.self,'분모를 확인하세요.'),{dens:wrong});
      for(const r of R) {
        const month=/(\d{1,2})월/.exec(r.timing||'');
        if(sem && month && semOf(+month[1])!==sem)chk(A5,'uterm','지도 시기와 운영 학기를 확인하세요',r.lessonText+' · '+r.timing,r.location,BASIS.sem);
      }
      R.filter((r) => empty(r.content)).forEach((r) => fix(A5, 'nocontent', `${span(r.lesson)}의 학습 내용이 비어 있습니다`, cut(r.topic), W4, BASIS.form6, '학습 내용을 적습니다.'));
      R.filter((r) => empty(r.topic) && !empty(r.content)).forEach((r) => chk(A5, 'notopic', `${span(r.lesson)}의 학습주제가 비어 있습니다`, cut(r.content), W4, BASIS.plan, '학습주제를 적습니다.'));
      if (std.length) {
        const used = new Set(R.flatMap((r) => r.codes.map((c) => c.code)));
        const lost = std.filter((s) => !used.has(s.code)), ghost = [...used].filter((c) => !text.has(c));
        if (!used.size) un(A5, 'ustd', '지도계획에서 성취기준 번호를 찾지 못했습니다', '', W4, BASIS.plan, '단원마다 성취기준이 적혀 있는지 확인합니다.');
        else if (lost.length) (d.codeCandidates?.length?chk:fix)(A5, 'ulost', `지도계획에서 다루지 않는 성취기준이 있습니다: ${lost.map((s) => s.code).join(', ')}`, '', W4, BASIS.plan, '해당 성취기준을 가르치는 차시를 넣거나 번호를 고칩니다.');
        if (ghost.length) fix(A5, 'ughost', `성취기준 목록에 없는 번호가 지도계획에 있습니다: ${ghost.join(', ')}`, '', W4, BASIS.self, '번호를 맞춥니다.');
        const cells = new Set();
        for (const r of R) if (r.stdCell && !cells.has(r.stdCell)) { cells.add(r.stdCell); diffText(r.std, r.codes, A5, W4+' · '+r.stdCell.location, '지도계획'); }
      }
      const dt = new Map(); R.forEach((r) => { const k = nos(r.content); if (k.length > 12) dt.set(k, (dt.get(k) || []).concat(r)); });
      for (const v of dt.values()) if (v.length > 1) chk(A5, 'samecontent', `${v.map((r) => span(r.lesson)).join(', ')}의 학습 내용이 똑같습니다`, `“${cut(v[0].content)}”`, W4, BASIS.form6, '복사한 뒤 고치지 않은 것인지 확인합니다.');
      if (out.length === n0 && std.length) ok(A5, 'ok6', `1~${max}차시가 빠짐없이 이어지고, 모든 성취기준을 다룹니다`);
    }
    function diffText(raw, cs, area, where, label) {
      cs.forEach((c, i) => {
        const s = flat(raw.slice(c.end, i + 1 < cs.length ? cs[i + 1].at : undefined).replace(/\(\s*\d+\s*(?:[~\-–]\s*\d+\s*)?차시\s*\)/g, ' ')), t = text.get(c.code);
        if (t && s && Criteria.canonical(s)!==Criteria.canonical(t)) Object.assign(fix(area, 'stdtext', `${c.code}의 문장이 성취기준 목록과 다릅니다`, `목록: “${firstDiff(t, s)}” / ${label}: “${firstDiff(s, t)}”`, where, BASIS.self, '성취기준 문장을 똑같이 맞춥니다.'), { code:c.code, originals:[t,s],sourceLabel:label });
      });
    }
    function firstDiff(a, b) { a = flat(a); const x = nos(a), y = nos(b); let i = 0; while (i < x.length && x[i] === y[i]) i++; let k = 0, j = 0; while (j < a.length && k < i) { if (a[j] !== ' ') k++; j++; } const s = Math.max(0, j - 10); return (s ? '…' : '') + a.slice(s, j + 22) + (j + 22 < a.length ? '…' : ''); }

    /* 6. 평가계획 */
    const A6 = '평가계획', W5 = `${S2} > 평가계획`, E = d.eval;
    const coverage=Criteria.evaluate(E||[],std,F.scale,course);
    if (!E || !E.length) un(A6, 'eval', '평가계획 표를 찾지 못했습니다', '성취기준과 성취수준이 있는 표가 없습니다.', W5, BASIS.evalp, '직접 확인해 주세요.');
    else {
      const n0 = out.length, tag = (e) => (e.codes[0] ? e.codes[0].code : e.when || '평가');
      if (std.length) {
        const cs = E.flatMap((e) => e.codes.map((c) => c.code)), used = new Set(cs);
        const lost = std.filter((s) => !used.has(s.code)), ghost = [...used].filter((c) => !text.has(c));
        if (lost.length) (course || d.codeCandidates?.length || E.some(e=>!e.codes.length) ? chk : fix)(A6, 'elost', `평가계획에 대응하지 않은 성취기준 · ${lost.map((s) => s.code).join(', ')}`, '', W5, BASIS.evalp, '평가계획에 넣거나 번호를 고칩니다.');
        if (ghost.length) fix(A6, 'eghost', `성취기준 목록에 없는 번호가 평가계획에 있습니다: ${ghost.join(', ')}`, '', W5, BASIS.self, '번호를 맞춥니다.');
        E.forEach((e) => { if (!e.codes.length) chk(A6, 'enocode', `성취기준 번호가 없는 평가가 있습니다`, cut(e.std), W5, BASIS.evalp, '번호를 적습니다.'); else diffText(e.std, e.codes, A6, W5+' · '+e.location, '평가계획'); });
      }
      for(const e of E){
        const extra=new Set(e.levels.map(l=>l.code).filter(k=>k && !e.codes.some(c=>c.code===k)));
        if(extra.size)chk(A6,'levelCode','평가 과제와 성취수준의 코드가 다릅니다',[...extra].join(', '),e.location,BASIS.evalp,'과제별 대응을 확인하세요.');
      }
      for(const g of coverage.groups){
        const loc=W5+' · '+g.location;
        if(g.ambiguous)chk(A6,'ambiguousLevel',g.code+' 통합 평가의 수준 대응 확인','여러 성취기준에 하나의 묶음만 확인됩니다.',loc,BASIS.evalp,'기준별 대응 근거를 확인하세요.');
        else if(!g.rows.length)un(A6,'elevel',g.code+' 성취수준을 읽지 못했습니다','',loc,BASIS.evalp,'원본의 단계와 진술을 확인하세요.');
        else if(g.issues.length || !g.required)(g.uncertain || !g.required?chk:fix)(A6,'elevel',
          g.code+' 성취수준 '+(g.issues.join(' / ')||'적용 단계 확인'),g.rows.map(r=>r.lv).join('·')+' · '+(g.required?.join('·')||'단계 미확인'),loc,BASIS.evalp,
          g.code+'의 성취수준 '+(g.issues.join('·')||'단계')+' 진술 확인');
        if(g.same.length)fix(A6,'esame',g.code+' 단계 간 성취수준 문장이 똑같습니다',cut(g.same[0].text),loc,BASIS.evalp,'수준 차이를 확인하세요.');
      }
      for (const e of E) {
        if (empty(e.method)) fix(A6, 'emethod', `${tag(e)}의 평가 방법이 비어 있습니다`, '', W5, BASIS.evalp, '평가 방법을 적습니다.');
        if (empty(e.when)) fix(A6, 'ewhen', `${tag(e)}의 평가 시기가 비어 있습니다`, '', W5, BASIS.evalp, '시기를 적습니다.');
        else if (e.month && sem && semOf(e.month) !== sem) fix(A6, 'esem', `${tag(e)}의 평가 시기(${e.month}월)가 운영 학기(${sem}학기) 밖입니다`, '', W5, BASIS.sem, '운영 학기 안의 시기로 고칩니다.');
        if (empty(e.how)) chk(A6, 'ehow', `${tag(e)}의 수업·평가 방법이 비어 있습니다`, '', W5, BASIS.evalp, '수업 방법과 연계의 주안점을 적습니다.');
      }
      const lv = []; E.forEach((e, i) => e.levels.forEach((l) => { if (nos(l.text).length > 10) lv.push([i, l, e]); }));
      const seen = new Set();
      lv.forEach(([i, l, e]) => lv.forEach(([j, m, f]) => { if (j > i && l.lv === m.lv && same(l.text, m.text) && !(e.codes[0] && f.codes[0] && e.codes[0].code === f.codes[0].code) && !seen.has(i + l.lv + j)) { seen.add(i + l.lv + j); chk(A6, 'ecopy', `${tag(e)}와 ${tag(f)}의 ${l.lv}수준 문장이 똑같습니다`, `“${cut(l.text)}”`, W5, BASIS.evalp, '각 성취기준에 맞는 문장인지 확인합니다.'); } }));
      const ord = E.filter((e) => e.month && sem).map((e) => [e, ((e.month + 12 - 3) % 12) * 10 + (e.week || 0)]);
      for (let i = 1; i < ord.length; i++) if (ord[i][1] < ord[i - 1][1]) { chk(A6, 'eorder', `평가 시기의 순서가 뒤바뀌었습니다: ${ord[i - 1][0].when} → ${ord[i][0].when}`, '', W5, BASIS.evalp, '지도 순서와 맞는지 확인합니다.'); break; }
      if (U && U.rows.length) {
        const R = U.rows.filter((r) => r.lesson);
        for (const e of E) if (e.lesson && e.codes.length) {
          const mine = R.filter((r) => r.codes.some((c) => e.codes.some((k) => k.code === c.code)));
          if (mine.length) {
            const ranges=mine.flatMap(r=>r.lesson.ranges);
            const a=Math.min(...ranges.map(r=>r[0])), b=Math.max(...ranges.map(r=>r[1]));
            if (e.lesson.from < a || e.lesson.to > b || !ranges.some(([start,end])=>start<=e.lesson.to && end>=e.lesson.from)) fix(A6, 'elesson', `${tag(e)}의 평가 차시(${span(e.lesson)})가 이 성취기준을 배우는 차시(${a}~${b}차시) 밖입니다`, '', W5, BASIS.self, '평가 차시를 고칩니다.');
          }
        }
        for(const e of E) if(e.month) for(const c of e.codes){
          const month=m=>m<3?m+12:m;
          const mine=R.filter(r=>r.codes.some(k=>k.code===c.code));
          const times=mine.map(r=>+( /(\d{1,2})월/.exec(r.timing||'')?.[1]||0));
          if(times.length && times.every(m=>m && month(m)>month(e.month)))chk(A6,'early',c.code+' 평가 시기가 지도 시기보다 앞섭니다',e.when+' / '+times.join(', ')+'월',e.location,BASIS.evalp,'수업과 평가 순서를 확인하세요.');
        }
        const marks = R.filter((r) => /평가/.test(r.note));
        if (marks.length && E.some((e) => e.lesson)) {
          const un1 = E.filter((e) => e.lesson && !marks.some((r) => r.lesson.ranges.some(([a,b])=>a<=e.lesson.to && b>=e.lesson.from)));
          if (un1.length) fix(A6, 'emark', '지도계획의 평가 표시와 평가계획의 차시가 다릅니다', `평가계획: ${un1.map((e) => span(e.lesson)).join(', ')} / 지도계획의 평가 표시: ${marks.map((r) => span(r.lesson)).join(', ')}`, W5, BASIS.self, '두 표의 차시를 맞춥니다.');
        }
      }
      if (out.length===n0 && std.length && coverage.matched===std.length) ok(A6,'ok7',
        '성취수준 대응 '+coverage.matched+'/'+std.length+' · '+coverage.statements+'개 진술',course?'과목별 평가 양식은 직접 확인하세요.':'');
    }

    /* 7. 편성표 */
    schedule();
    function schedule() {
      const A = '교육과정 편성표', S = d.schedule;
      if (!S) return un(A, 'sch', '교육과정 편성표가 이 파일에 없습니다', '붙임으로 따로 냈다면 그 파일도 확인해야 합니다.', SCH, BASIS.submit, '편성표를 함께 받아 확인합니다.');
      if (S.failed) return un(A, 'sch', '교육과정 편성표의 형식을 읽지 못했습니다', '지침의 편성표와 모양이 달라 숫자를 점검하지 못했습니다.', SCH, BASIS.range, '편성표의 시수를 직접 확인해 주세요.');
      const n0 = out.length;
      const B = S.blocks.find((b) => b.grade === grade && b.year === STD.year) || S.blocks.find((b) => b.grade === grade);
      if (grade && !B) fix(A, 'schgrade', `편성표에 ${grade}학년이 없습니다`, S.blocks.map((b) => `${b.grade}학년`).join(', '), SCH, BASIS.self, '지도 대상 학년의 편성표로 바꿉니다.');
      else if (B && B.year && B.year !== STD.year) fix(A, 'schyear', `편성표의 ${grade}학년이 ${B.year}학년도로 적혀 있습니다`, '', SCH, BASIS.self, `${STD.year}학년도로 고칩니다.`);
      const at = (r, b) => `${SCH} > ${b.grade}학년 ${r.name}`;
      const core = S.rows.filter((r) => ['subject', 'activity'].includes(r.kind));
      let read = 0;
      // 계산식을 모아 두었다가, 한 칸만 고치면 여러 식이 함께 맞는 칸(원인)을 찾는다
      const val = new Map(), eqs = [];
      const put = (key, v, name, where) => { val.set(key, { v, name, where }); return key; };
      const LAB = { base: '배당', d1: '1학기 증감', h1: '1학기', d2: '2학기 증감', h2: '2학기', total: '계' };
      const cel = (r, b, k) => put(`${r.r}|${b.grade}|${k}`, r.vals[b.grade][k], `${b.grade}학년 ${r.name.replace(/\s/g, '') === '소계' ? (r.kind === 'cSum' ? '창의적 체험활동 소계' : '교과 소계') : r.name} ‘${LAB[k]}’`, at(r, b));
      const eq = (terms, item) => eqs.push({ terms, item });
      for (const b of S.blocks) {
        for (const r of S.rows) {
          const v = r.vals[b.grade]; if (r.kind === 'creative') continue;
          if (v.h1 != null && v.h2 != null && v.total != null) { read++; const e = v.h1 + v.h2 !== v.total && fix(A, 'rowsum', `${b.grade}학년 ${r.name}: 학기 합이 맞지 않습니다`, `1학기 ${v.h1} + 2학기 ${v.h2} = ${v.h1 + v.h2}인데 ‘계’는 ${v.total}`, at(r, b), BASIS.self, '숫자를 다시 계산합니다.'); eq([[cel(r, b, 'h1'), 1], [cel(r, b, 'h2'), 1], [cel(r, b, 'total'), -1]], e); }
          if (r.kind === 'subject' && v.base != null && v.total != null && (v.d1 != null || v.d2 != null)) { const t = v.base + (v.d1 || 0) + (v.d2 || 0); const e = t !== v.total && fix(A, 'diffsum', `${b.grade}학년 ${r.name}: 증감 시수를 반영한 값이 다릅니다`, `배당 ${v.base}, 증감 ${(v.d1 || 0) + (v.d2 || 0)}이면 ${t}인데 ‘계’는 ${v.total}`, at(r, b), BASIS.self, '증감 시수나 편성 시수를 고칩니다.'); eq([...['base', 'd1', 'd2'].filter((k) => v[k] != null).map((k) => [cel(r, b, k), 1]), [cel(r, b, 'total'), -1]], e); }
          if (r.kind === 'subject' && v.base && v.total != null && v.base - v.total > v.base * 0.2) chk(A, 'over', `${b.grade}학년 ${r.name}: 한 과목에서 ${v.base - v.total}시간을 줄였습니다`, `${v.base} → ${v.total}`, at(r, b), BASIS.over, '성취기준을 모두 가르칠 수 있는지 확인합니다.');
          if (r.kind === 'activity' && v.h1 && v.h2 && b.grade === grade && (!name || same(r.name, name))) fix(A, 'actsplit', `“${r.name}”이 1·2학기에 모두 편성되어 있습니다`, `1학기 ${v.h1}시간, 2학기 ${v.h2}시간`, at(r, b), BASIS.sem, '한 학기에만 편성합니다.');
        }
        const sum = S.rows.find((r) => r.kind === 'sum');
        if (sum) for (const [k, lab] of [['h1', '1학기'], ['h2', '2학기'], ['total', '계']]) {
          const s = core.reduce((a, r) => a + (r.vals[b.grade][k] || 0), 0), t = sum.vals[b.grade][k];
          if (t == null || core.some(r=>r.kind==='subject' && r.vals[b.grade][k]==null)) continue; const e = s !== t && fix(A, 'colsum', `${b.grade}학년 교과 소계(${lab})가 맞지 않습니다`, `교과를 더하면 ${s}인데 소계는 ${t}`, `${SCH} > ${b.grade}학년 소계`, BASIS.self, '숫자를 다시 계산합니다.');
          eq([...core.filter((r) => r.vals[b.grade][k] != null).map((r) => [cel(r, b, k), 1]), [cel(sum, b, k), -1]], e);
        }
        const cs = S.rows.find((r) => r.kind === 'cSum'), gr = S.rows.find((r) => r.kind === 'grand');
        if (sum && cs && gr) for (const [k, lab] of [['h1', '1학기'], ['h2', '2학기'], ['total', '계']]) {
          const x = sum.vals[b.grade][k], y = cs.vals[b.grade][k], z = gr.vals[b.grade][k];
          if (x == null || y == null || z == null) continue; const e = x + y !== z && fix(A, 'grand', `${b.grade}학년 연간 수업 시간 수(${lab})가 맞지 않습니다`, `교과 ${x} + 창의적 체험활동 ${y} = ${x + y}인데 ${ro(z)} 적힘`, SCH, BASIS.self, '숫자를 다시 계산합니다.');
          eq([[cel(sum, b, k), 1], [cel(cs, b, k), 1], [cel(gr, b, k), -1]], e);
        }
      }
      if (!read) return un(A, 'sch', '편성표의 숫자를 읽지 못했습니다', '', SCH, BASIS.range, '직접 확인해 주세요.');
      // 학년군 합계와 증감 범위
      const gs = [...new Set(S.blocks.map((b) => b.grade))].sort(), bk = gs.join('') === '34' ? 34 : gs.join('') === '56' ? 56 : null;
      const years=S.blocks.slice().sort((a,b)=>a.grade-b.grade);
      if(bk && (!years[0].year || years[1].year!==years[0].year+1 || B && B.year!==identity.year))
        chk(A,'cohort','같은 학생 집단의 두 학년도를 확인하세요',years.map(b=>b.grade+'학년 '+(b.year||'미확인')).join(' / '),SCH,BASIS.range);
      else if (!bk) chk(A, 'band', '학년군(3~4, 5~6학년)이 함께 있는 편성표가 아닙니다', '20% 증감 범위는 학년군 합계로 판단하므로 자동으로 점검하지 못했습니다.', SCH, BASIS.range, '학년군 합계를 확인합니다.');
      else {
        const tot = {}; core.forEach((r) => { if (r.group) tot[r.group] = (tot[r.group] || 0) + S.blocks.reduce((a, b) => a + (r.vals[b.grade].total || 0), 0); });
        const lost = core.filter((r) => !r.group); if (lost.length) chk(A, 'nogroup', `“${lost.map((r) => r.name).join(', ')}”이 어느 교과(군)에 속하는지 알 수 없습니다`, '', SCH, BASIS.range, '편성 교과(군)를 확인합니다.');
        for (const host of ['음악', '미술']) {
          const rows = core.filter((r) => r.subject === host || r.host === host);
          if (!rows.some((r) => r.subject === host)) continue;
          const hours = rows.reduce((a, r) => a + S.blocks.reduce((s, b) => s + (r.vals[b.grade].total || 0), 0), 0);
          const unsure = core.some((r) => r.kind === 'activity' && r.group === '예술' && !r.host) ||
            rows.some((r) => S.blocks.some((b) => r.vals[b.grade].total == null));
          if (hours < STD.artHours) (unsure ? chk : fix)(A, 'art' + host, `${host}에서 확인된 시수가 ${hours}시간입니다`, `학년군 기준 ${STD.artHours}시간`, SCH, BASIS.arts, '이 교과에 편성한 학교자율시간을 포함해 확인하세요.');
        }
        const cre = S.rows.find((r) => r.kind === 'cSum'); if (cre) tot['창의적 체험활동'] = S.blocks.reduce((a, b) => a + (cre.vals[b.grade].total || 0), 0);
        for (const [g, [base, lo, hi]] of Object.entries(STD.band[bk])) {
          if(S.blocks.some(b=>S.rows.some(r=>(r.kind==='subject' && r.group===g || r.kind==='cSum' && g==='창의적 체험활동') &&
             [r.vals[b.grade].h1,r.vals[b.grade].h2].some(n=>n==null)))) {
            un(A,'nog',g+' 원 교과 시수에 미상값이 있습니다','숫자 0과 빈칸을 구분하세요.',SCH,BASIS.range);continue;
          }
          const t = tot[g]; if (t === undefined) { un(A, 'nog', `편성표에서 ${josa(g, '을', '를')} 읽지 못했습니다`, '', SCH, BASIS.range, '직접 확인해 주세요.'); continue; }
          const art = g === '체육' || g === '예술';
          if (t < lo) fix(A, 'range', art ? `${josa(g, '이', '가')} 기준 시수보다 ${base - t}시간 적습니다` : `${g} 합계 ${t}시간이 허용 범위(${lo}~${hi})보다 적습니다`, `${bk === 34 ? '3~4' : '5~6'}학년군 합계 ${t}시간, 기준 ${base}시간`, `${SCH} > ${g}`, art ? BASIS.arts : BASIS.range, '시수를 다시 배분합니다.');
          else if (t > hi) fix(A, 'range', `${g} 합계 ${t}시간이 허용 범위(${lo}~${hi})보다 많습니다`, `${bk === 34 ? '3~4' : '5~6'}학년군 합계 ${t}시간, 기준 ${base}시간`, `${SCH} > ${g}`, BASIS.range, '시수를 다시 배분합니다.');
          const cell = (g === '창의적 체험활동' ? [cre] : core.filter((r) => r.group === g)).filter((r) => r && r.groupTotal != null), cs = new Set(cell.map((r) => r.groupCell));
          if (cs.size !== 1) continue; const e = cell[0].groupTotal !== t && fix(A, 'bandsum', `${g}의 학년군 시수 합계가 맞지 않습니다`, `두 학년을 더하면 ${t}인데 ${ro(cell[0].groupTotal)} 적힘`, `${SCH} > ${g}`, BASIS.self, '합계를 고칩니다.');
          const rs = g === '창의적 체험활동' ? [cre] : core.filter((r) => r.group === g);
          eq([...rs.flatMap((r) => S.blocks.filter((b) => r.vals[b.grade].total != null).map((b) => [cel(r, b, 'total'), 1])), [put('G|' + g, cell[0].groupTotal, `${g} ‘학년군 합계’`, `${SCH} > ${g}`), -1]], e);
        }
      }
      roots(A, val, eqs);
      // 서식1과 비교
      if (B) {
        const annual=S.rows.find(r=>r.kind==='grand')?.vals[B.grade]?.total;
        if (annual && B.year===identity.year)info.annual=annual;
        const acts = core.filter((r) => r.kind === 'activity' && (r.vals[B.grade].h1 || r.vals[B.grade].h2));
        const matching=acts.filter(r=>name && same(r.name,name));
        const me=matching.length===1 ? matching[0] : null;
        const unread=core.find(r=>r.kind==='activity' && name && same(r.name,name) && sem && r.vals[B.grade]['h'+sem]==null && !r.vals[B.grade]['h'+(3-sem)]);
        if (unread) un(A,'acthours','해당 학기 시수를 읽지 못했습니다','원문 시수 칸에 숫자가 있는지 확인하세요.',unread.location,BASIS.self);
        else if (!acts.length) fix(A, 'noact', `편성표의 ${B.grade}학년에 학교자율시간이 편성되어 있지 않습니다`, '', SCH, BASIS.self, term + '과 시수를 편성표에 넣습니다.');
        else if (!me) chk(A, 'actname', matching.length?'편성표에 동명 활동이 여러 개 있습니다':`편성표에서 “${name}”을 찾지 못했습니다`, `편성표의 ${term} 목록: ${acts.map((r) => r.name).join(', ')}`, SCH, BASIS.self, '활동명을 맞춥니다.');
        else {
          const v = me.vals[B.grade];
          if (sem) {
            const h = v['h' + sem], o = v['h' + (3 - sem)];
            if (!h && o) fix(A, 'actsem', `편성표에는 ${3 - sem}학기에 편성되어 있습니다`, `신청서: ${sem}학기`, SCH, BASIS.self, '운영 학기를 맞춥니다.');
            else if (h==null)un(A,'acthours','해당 학기 시수를 읽지 못했습니다','0시간은 숫자 0으로 표시하세요.',me.location,BASIS.self);
            else if (H != null && h !== H) Object.assign(fix(A, 'acthours', `편성표의 시수(${h}시간)가 운영 시수(${H}시간)와 다릅니다`, '', SCH, BASIS.self, '시수를 맞춥니다.'), { alt: h, src: '편성표' });
          }
          if (me.host && F.subjects?.length && !F.subjects.includes(me.host)) fix(A,'acthost','편성표의 상위 교과 '+me.host+'와 신청서 '+F.subjects.join(', ')+'가 다릅니다',S1+' 편성 교과 / '+me.location,SCH,BASIS.self,'시수를 확보한 교과와 편성 교과를 구별하세요.');
          else if (F.subjects && F.subjects.length && me.group && !F.subjects.some((s) => GROUPS[s] === me.group)) fix(A, 'acthost', `편성표에는 ${me.group}에 넣었는데 편성 교과는 ${F.subjects.join(', ')}입니다`, '', SCH, BASIS.self, '편성 교과를 맞춥니다.');
        }
        const net = core.reduce((a, r) => { const v = r.vals[B.grade]; return a + (v.d1 || 0) + (v.d2 || 0); }, 0), cre = S.rows.find((r) => r.kind === 'cSum'), n2 = cre ? (cre.vals[B.grade].d1 || 0) + (cre.vals[B.grade].d2 || 0) : 0;
        if (core.some((r) => r.vals[B.grade].d1) && net + n2 !== 0) chk(A, 'net', `${B.grade}학년의 줄인 시수와 늘린 시수가 ${Math.abs(net + n2)}시간 차이 납니다`, `증감을 모두 더하면 ${net + n2 > 0 ? '+' : ''}${net + n2}시간`, SCH, BASIS.week, '학교 증배 운영인지, 계산 오류인지 확인합니다.');
        // 기타 특이사항에 적은 감축 시수와 비교
        const memo = {}; for (const m of dots(F.etc || '').matchAll(/(국어|사회|도덕|수학|과학|실과|체육|음악|미술|영어)[:(]?([-−△▲]\d+|\d+(?:시간)?감축)/g)) memo[m[1]] = -(+m[2].match(/\d+/)[0]);
        if (Object.keys(memo).length > 1) {
          const diff = [];
          for (const r of core) if (r.kind === 'subject') { const v = r.vals[B.grade], t = sem ? v['d' + sem] || 0 : (v.d1 || 0) + (v.d2 || 0), w = memo[r.subject] || 0; if (Math.min(t, 0) !== w) diff.push(`${r.subject}: 신청서 ${w}, 편성표 ${t}`); }
          if (diff.length) Object.assign(fix(A, 'memo', '기타 특이사항의 감축 시수가 편성표와 다릅니다', diff.join(' / '), `${S1} > 기타 특이사항`, BASIS.self, '두 곳의 감축 시수를 맞춥니다.'), { diff: diff.map((x) => x.split(':')[0]).join() });
        }
        // 편성표 아래 설명 글("국어 12, 사회 8 … 감축")과 비교
        for (const p of d.L.paras) {
          const s = dots(p.text), k = s.indexOf('감축'); if (p.table || k < 0) continue;
          const say = {}; for (const m of s.slice(0, k).matchAll(/(국어|사회|도덕|수학|과학|실과|체육|음악|미술|영어)[-−]?(\d+)(?=시간|,|·|및|와|과|\()/g)) say[m[1]] = +m[2];
          if (Object.keys(say).length < 2) continue;
          const diff = [];
          for (const r of core) if (r.kind === 'subject') { const v = r.vals[B.grade], t = -Math.min(sem ? v['d' + sem] || 0 : (v.d1 || 0) + (v.d2 || 0), 0), w = say[r.subject] || 0; if (t !== w) diff.push(`${r.subject}: 설명 ${w}시간, 편성표 ${t}시간`); }
          if (diff.length) Object.assign(fix(A, 'note', '편성표 설명 글의 감축 시수가 표와 다릅니다', diff.join(' / '), `${SCH} > 설명 글`, BASIS.self, '설명 글과 표의 감축 시수를 맞춥니다.'), { diff: diff.map((x) => x.split(':')[0]).join() });
        }
      }
      if (out.length === n0) ok(A, 'ok8', '시수 합계가 맞고, 20% 증감 범위와 체육·예술 기준을 지켰습니다');
    }

    /* 같은 원인에서 나온 지적을 하나로 묶는다. 묶인 지적은 kids에 그대로 남는다. */
    function bundle(kids, id, title, detail, where, basis, how) {
      const at = out.indexOf(kids[0]), lead = { level: 'fix', area: kids[0].area, id, title, detail, where, basis, how, kids };
      if(id==='stdmix')lead.code=kids[0].code;
      out[at] = lead; for (const k of kids.slice(1)) out.splice(out.indexOf(k), 1);
    }
    function roots(A, val, eqs) {
      const now = new Map([...val].map(([k, x]) => [k, x.v])), left = (e) => e.terms.reduce((a, [k, c]) => a + c * now.get(k), 0);
      const found = [], done = new Set();
      for (let n = 0; n < 12; n++) {
        const cand = new Map();
        for (const e of eqs) { const d = left(e); if (d) for (const [k, c] of e.terms) {
          const old = now.get(k), v = old - d / c; if ((v < 0 && !/\|d[12]$/.test(k)) || cand.has(k + '=' + v)) continue;
          const mine = eqs.filter((x) => x.terms.some((t) => t[0] === k)), bad = mine.filter(left);
          now.set(k, v); const good = bad.filter((x) => !left(x)), net = good.length - mine.filter((x) => left(x) && !bad.includes(x)).length; now.set(k, old);
          cand.set(k + '=' + v, { k, v, net, good });
        } }
        const all = [...cand.values()], top = all.filter((c) => c.net >= 2 && c.net === Math.max(...all.map((x) => x.net)));
        const best = top.find((c) => !top.some((x) => x !== c && x.good.some((g) => c.good.includes(g))));   // 원인이 둘로 갈리면 정하지 않는다
        if (!best) break;
        now.set(best.k, best.v); found.push(best);
      }
      if (eqs.some((e) => !e.item && left(e))) return;   // 맞던 식이 깨지는 추정은 쓰지 않는다
      for (const f of found) {
        const kids = f.good.map((e) => e.item).filter((i) => i && !done.has(i)); kids.forEach((i) => done.add(i)); if (!kids.length) continue;
        const c = val.get(f.k); if (now.get(f.k) !== f.v) continue;
        bundle(kids, 'cell', `편성표 숫자가 틀린 것 같습니다: ${c.name} ${c.v} → ${f.v}`, `이 칸을 ${ro(f.v)} 고치면 이 숫자가 들어간 다른 계산도 맞습니다.`, c.where, BASIS.self, `계획한 시수를 확인하고 ${c.v} → ${ro(f.v)} 고칩니다.`);
      }
    }
    function causes() {
      const get = (...ids) => out.filter((i) => ids.includes(i.id) && i.level === 'fix');
      const hs = get('contentsum', 'total', 'acthours');
      if (hs.length > 1 && new Set(hs.map((i) => i.alt)).size === 1) {
        const v = hs[0].alt, kids = [...hs, ...get('den').filter((i) => i.dens.length === 1 && i.dens[0] === v)];
        bundle(kids, 'hourmix', `운영 시수 ${H}시간이 문서의 다른 곳과 다릅니다`, `${hs.map((i) => i.src).join(', ')}에는 ${v}시간으로 되어 있습니다.`, `${S1} > 운영 시수`, BASIS.self, `${v}시간이 맞는지 확인하고 한쪽으로 맞춥니다.`);
      }
      for (const [ids, id, what, W] of [[['ulost', 'ughost'], 'ucodes', '지도계획', W4], [['elost', 'eghost'], 'ecodes', '평가계획', W5]]) {
        const k = get(...ids); if (k.length === 2) bundle(k, id, `${what}의 성취기준 번호가 목록과 다릅니다`, `번호를 잘못 적어 한쪽은 빠지고 한쪽은 남은 것으로 보입니다.`, W, BASIS.self, '성취기준 목록과 번호를 맞춥니다.');
      }
      for (const code of new Set(get('stdtext').map((i) => i.code))) {
        const k = get('stdtext').filter((i) => i.code === code);
        if (k.length > 1) bundle(k, 'stdmix', `${code}의 문장이 문서 안에서 서로 다릅니다`, k[0].detail, k[0].where, BASIS.self, '성취기준 목록, 지도계획, 평가계획의 문장을 똑같이 맞춥니다.');
      }
      const cuts = get('memo', 'note'); if (cuts.length > 1 && new Set(cuts.map((i) => i.diff)).size === 1) bundle(cuts, 'cutmix', '글로 적은 감축 시수가 편성표와 다릅니다', cuts[0].detail, `${S1} > 기타 특이사항, ${SCH} > 설명 글`, BASIS.self, '편성표와 글의 감축 시수를 맞춥니다.');
    }

    /* 8. 체크리스트 */
    const A8 = '체크리스트', C = d.checklist;
    if (!C) chk(A8, 'cl', '개설 체크리스트를 찾지 못했습니다', '', '체크리스트', BASIS.submit, '체크리스트를 함께 냈는지 확인합니다.');
    else {
      const blank = C.filter((c) => !c.mark), x = C.filter((c) => /^[xX×✕✗ⅹ]$/.test(c.mark));
      if (blank.length) fix(A8, 'clblank', `체크리스트의 검토 결과 ${blank.length}칸이 비어 있습니다`, blank.length === C.length ? '전부 비어 있음' : blank.slice(0, 3).map((c) => `“${cut(c.item, 24)}”`).join(' '), '체크리스트', BASIS.form6, '○ 또는 X를 적습니다.');
      if (x.length) chk(A8, 'clx', `체크리스트에 X로 표시한 항목이 ${x.length}개 있습니다`, x.map((c) => `“${cut(c.item, 30)}”`).join(' '), '체크리스트', BASIS.form6, '보완 계획을 확인합니다.');
      const other = C.filter((c) => c.mark && !/^[○◯〇OoＯ]$/.test(c.mark) && !x.includes(c));
      if (other.length || !C.length || C.reduce((n, c) => n + (c.span || 1), 0) !== (course ? 14 : 15)) chk(A8, 'clshape', '체크리스트의 항목 수와 표시를 확인하세요', `인식 ${C.length}개, ○·X 외 표시 ${other.length}개`, '체크리스트', BASIS.form6, '서식과 대조하여 누락된 항목이 있는지 확인하세요.');
      else if (!blank.length && !x.length) ok(A8, 'ok9', `체크리스트 ${C.length}칸이 모두 채워져 있습니다`);
    }
    causes();
    return {items:out,info,lesson,coverage,support:Criteria.support(d,F)};
  }

  const cross = (list,limits) => Policy.cross(list, STD, BASIS,limits);

  /* 지난 파일의 지적과 새 파일의 지적을 비교한다. 새 파일에서 그 부분을 읽지 못했으면 고쳐진 것으로 보지 않는다. */
  const MANY = new Set('cell rowsum diffsum colsum grand bandsum range over elevel esame ecopy emethod ewhen esem ehow elesson enocode stdtext stdmix stdend nocontent notopic samecontent rev dupcode code nog'.split(' '));
  function compare(prev, now) {
    const todo = (l) => l.filter((i) => ['fix', 'check', 'unread', 'hold'].includes(i.level) && i.area !== '여러 신청서 비교' && i.id !== 'blocking');
    // 학년과 성취기준 번호는 남기고, 바뀔 수 있는 숫자만 지운 이름
    const nameOf = (i) => i.id + '|' + (i.id === 'cell' ? i.title.replace(/ \d+ → \d+$/, '') : i.title.replace(/\[[^\]]*\]|\d학년|\d학기|\d+/g, (m) => (/^\d+$/.test(m) ? '#' : m)).replace(/#(, #)+/g, '#'));
    const parts = (i) => [i, ...(i.kids || [])];
    const same = (a, b) => {
      if (a.id === 'cell' && b.id === 'cell') return nameOf(a) === nameOf(b);
      return parts(a).some((x) => parts(b).some((y) => nameOf(x) === nameOf(y) || (x.id === y.id && !MANY.has(x.id))));
    };
    const P = todo(prev), N = todo(now), blind = new Set(N.filter((i) => i.level === 'unread').map((i) => i.area));
    const left = N.filter((n) => P.some((p) => same(p, n))), gone = P.filter((p) => !N.some((n) => same(p, n)));
    const unknown = gone.filter((p) => {
      if (p.area === '엑셀 대조') {
        const prefix = p.id.startsWith('summary') ? 'summary' : 'plan';
        return !now.some(i => i.area === p.area && i.id.startsWith(prefix) && i.level === 'pass' && i.where === p.where);
      }
      if (p.area === '자료 대조' || p.area === '취합') return true;
      return p.level !== 'unread' && blind.has(p.area);
    });
    return { fixed: gone.filter((p) => !unknown.includes(p)), unknown, left, was: P.length - gone.length, added: N.filter((n) => !left.includes(n)) };
  }

  /* 규칙으로 판단할 수 없어 검토자가 직접 보는 항목 */
  const HUMAN = [
    ['필요성과 목표', '왜 이 활동이 필요한지, 무엇을 기르려는지가 분명한가?', BASIS.form2],
    ['성취기준의 질', '학년 수준에 맞는가? 두 범주 이상(지식·이해, 과정·기능, 가치·태도)을 결합했는가?', BASIS.std],
    ['기존 교과와의 차이', '기존 교과 성취기준과 거의 같지는 않은가?', '지침 9쪽: 기존 성취기준과의 유사성 지양'],
    ['배운 뒤에 평가', '평가할 내용을 평가 시기 전에 가르치는가?', BASIS.evalp],
    ['감축 교과의 성취기준', '줄인 시수로도 해당 교과의 성취기준을 모두 가르칠 수 있는가?', '지침 6쪽: 감축된 시수로 성취기준 이수가 가능한지 점검'],
    ['교육의 중립성', '정치적·종교적으로 치우친 내용은 없는가?', BASIS.neutral],
    ['지식재산권', '다른 사람의 저작물을 베낀 내용은 없는가?', BASIS.neutral],
    ['헌법 가치', '헌법 이념과 가치에 어긋나는 내용은 없는가?', BASIS.neutral],
  ].map(([title, detail, basis], i) => ({ level: 'human', area: '직접 확인', id: 'h' + i, title, detail, basis, where: '', how: '' }));

  return { Criteria,check,hasSchool: Policy.hasSchool, cross, compare, HUMAN, STD, BASIS };
});
