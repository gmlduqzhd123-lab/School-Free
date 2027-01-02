// 참고1·2 편성표 및 붙임3·4 취합표. 편성 교과와 시수 확보 교과는 구분한다.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./xlsx'), require('./extract'), require('./rules'), require('./policy'));
  else root.Sheets = factory(root.Xlsx, root.Extract, root.Rules, root.Policy);
})(globalThis, function (Xlsx, X, Rules, Policy) {
  'use strict';
  const { col } = Xlsx, { nos, dots } = X, { STD } = Rules;
  const sources = [...X.SUBJECTS, '창체'];
  const number = (s) => /^\d{1,4}$/.test(s) ? Number(s) : null;
  const group = (s) => s === '창체' ? '창의적 체험활동' : X.GROUPS[s];
  function plan(sheet) {
    const get = (addr) => nos(sheet.values.get(addr));
    const terms = [], problems = [], totals = {}, rows = [];
    for (let k = 5; k <= 10; k++) {
      const header = get(col(k) + 3), grade = Number(/([3-6])학년(?!도)/.exec(header)?.[1]);
      if (!grade || get(col(k) + 4) !== '1학기' || get(col(k + 1) + 4) !== '2학기') continue;
      const year = Number(/(20\d\d)학년도/.exec(header)?.[1]);
      for (const sem of [1, 2]) terms.push({ year, grade, sem, col: col(k + sem - 1), hours: 0, total: 0, activities: [] });
    }
    const band = terms.map((t) => t.grade).filter((_, i) => i % 2 === 0).join('');
    if (!STD.band[band] || terms.length !== 4) return null;
    let host = '', missing = false, filled = false;
    for (let i = 5; i <= Math.min(200, sheet.last); i++) {
      const b = get('B' + i), c = get('C' + i);
      if (b.includes('총수업시간')) break;
      if (b === '소계') { host = ''; continue; }
      const subject = X.SUBJECTS.includes(c) ? c : /창의적체험활동/.test(b + c) ? '창체' : '';
      if (subject) host = subject;
      if (!host) continue;
      const g = group(host);
      totals[g] ??= 0;
      const row = { subject, host, name: c, row: i, values:{}, invalid:[], sum: 0, base: subject ? number(get('D' + i)) : null };
      for (const term of terms) {
        const addr = term.col + i, v = get(addr);
        row.values[term.col]=sheet.formulas.has(addr)?null:number(v);
        if (sheet.formulas.has(addr) || (v && v !== '-' && number(v) == null)) {
          row.invalid.push(term.col);
          problems.push(addr + '의 시수를 숫자로 확인하세요. 입력 칸 수식은 계산하지 않습니다.');
          missing = true;
          continue;
        }
        if (subject && row.values[term.col]==null) missing = true;
        const h = number(v) || 0;
        if (h) filled = true;
        term.total += h;
        totals[g] += h;
        row.sum += h;
        if (!subject && h) {
          term.hours += h;
          term.activities.push({ host, name: c, hours: h, addr });
        }
      }
      rows.push(row);
    }
    if (!rows.some((r) => r.subject === '국어') || !rows.some((r) => r.subject === '체육')) return null;
    const ranges = Object.entries(STD.band[band]).map(([name, [base, low, high]]) => {
      const total = totals[name];
      if (total == null) missing = true;
      return { name, base, low, high, total };
    });
    for (const subject of sources) {
      if (subject === '실과' && band === '34') continue;
      if (!rows.some((r) => r.subject === subject)) {
        missing = true;
        problems.push(subject + '의 원 교과 행을 찾을 수 없습니다.');
      }
    }
    if (terms.some((t) => !t.year)) problems.push('학년도 머리글을 확인하세요.');
    if (terms[0].year && terms[2].year !== terms[0].year + 1) problems.push('두 학년의 학년도가 이어지지 않습니다.');
    if (!filled || missing) problems.push('교과별 학기 시수가 비어 있거나 일부 숫자를 읽지 못했습니다. 0시간은 0으로 표시하세요.');
    if (!missing && filled && terms[0].year && terms[2].year===terms[0].year+1) {
      // 지침의 음악 135시간 예시처럼 예술 합계가 맞아도 한 교과가 부족할 수 있다.
      for (const host of ['음악', '미술']) {
        const sum = rows.filter((r) => r.host === host).reduce((a, r) => a + r.sum, 0);
        if (sum < STD.artHours) problems.push(`${host} ${sum}시간이 기준 ${STD.artHours}시간보다 적습니다. 해당 교과에 편성한 학교자율시간을 포함한 값입니다.`);
      }
      for (const r of ranges) if (r.total < r.low || r.total > r.high) problems.push(`${r.name} ${r.total}시간이 범위(${r.low}~${r.high}) 밖입니다. ${rows.filter((x) => group(x.host) === r.name && x.sum).map((x) => x.row + '행 ' + x.sum).join(' + ')}`);
      const base = band === '34' ? 1972 : 2176, sum = terms.reduce((a, t) => a + t.total, 0);
      if (sum < base) problems.push(`학년군 총 ${sum}시간이 기준 ${base}시간보다 적습니다.`);
      for (const t of terms) {
        const target = STD.weekHours[t.grade];
        if (t.hours && t.hours !== target) problems.push(`${t.col}열 ${t.grade}학년 ${t.sem}학기 합계 ${t.hours}시간 (기준 ${target}시간). 실제 연간 시수를 확인하세요.`);
      }
      for (const grade of new Set(terms.map((t) => t.grade))) {
        const pair = terms.filter((t) => t.grade === grade);
        if (pair[0].year === STD.year && !pair.some((t) => t.hours)) problems.push(`${grade}학년의 두 학기에 학교자율시간이 없습니다.`);
        const annual = pair[0].total + pair[1].total;
        if (annual !== STD.weekHours[grade] * 34) problems.push(`${grade}학년 연간 ${annual}시간입니다. 34주 기준 1주 수업 시간을 확인하세요.`);
      }
    }
    return { type: 'plan', name: sheet.name, example: terms.some(t => t.activities.some(a => /00초|△△|○○/.test(a.name))), terms, ranges, rows, problems, incomplete: missing || !filled };
  }

  function summary(sheet) {
    const get = (addr) => sheet.values.get(addr) || '';
    const head = [3, 6].find((i) => nos(get('D' + i)) === '학교명' && /^(활동|과목)명$/.test(nos(get('E' + i))) && /시수계/.test(nos(get('AA' + i))));
    if (!head) return null;
    const year = Number(/(20\d\d)학년도/.exec(nos(get('A' + (head - 2))))?.[1]);
    const course = get('E' + head).includes('과목'), rows = [], problems = [];
    for (let i = head + 1; i <= sheet.last; i++) {
      if (!['D', 'E', 'F', 'G', 'H'].some((k) => get(k + i))) continue;
      const school = nos(get('D' + i)), name = get('E' + i), district = nos(get('B' + i));
      const match = /^([3-6])학년([12])학기$/.exec(nos(get('F' + i)));
      const parts = [], issues = [];
      for (let k = 7; k <= 25; k += 2) {
        const subject = nos(get(col(k) + i)), addr = col(k + 1) + i, v = get(addr);
        if (!subject && !v && !sheet.formulas.has(addr)) continue;
        if (!sources.includes(subject) || !number(v) || sheet.formulas.has(addr)) issues.push(col(k) + i + '·' + addr + ' 교과/시수 확인');
        else parts.push([subject, number(v)]);
      }
      const hours = parts.reduce((a, p) => a + p[1], 0);
      const example = /우리마을생태지킴이/.test(nos(name)) && /\([가-힣]*[3-6]-[12]\)/.test(nos(name));
      if (example) issues.push('공식 양식 예시 후보 · 작성한 값으로 교체하세요');
      if (!school || !district || !match || !name || !year) issues.push('기본 정보 누락');
      if (!hours || hours < STD.minHours) issues.push('확보 시수 확인');
      if (number(get('AA' + i)) != null && hours !== number(get('AA' + i))) issues.push('AA' + i + ' 합계 불일치');
      if (issues.length) problems.push(i + '행 ' + issues.join(', '));
      rows.push({ example, school, name, district, year, grade: Number(match?.[1]), sem: Number(match?.[2]), parts, hours,
        establishment: get('C' + i), material: get('AB' + i), issues, row: i });
    }
    return { name: sheet.name, type: 'summary', course, year, rows, problems, example: rows.some(r=>r.example) };
  }
  async function load(buffer) {
    const result = [];
    for (const sheet of await Xlsx.read(buffer)) {
      const item = summary(sheet) || plan(sheet);
      if (item) result.push(item);
    }
    if (!result.length) throw new Error('참고1·2 시수 편성표 또는 붙임3·4 취합표의 머리글을 찾지 못했습니다.');
    return result;
  }

  const sameTitle = (a,b) => {
    const title = Policy.nameKey(a.name), other = Policy.nameKey(b.name);
    const prefix = nos(a.school).replace(/초등학교$/,'초') + '-';
    return title === other || other === prefix + title;
  };
  // 취합표에는 직접 확인 표시가 없다. 확인된 신청서와의 대조 후보만 찾고 학교 묶음에는 사용하지 않는다.
  const matches = (a,b) => !!Policy.schoolKey(a) && Policy.schoolKey(a) === Policy.proof(b) &&
    a.year === STD.year && !!a.grade && a.grade===b.grade && !!a.sem && a.sem===b.sem && Policy.hasName(a.name) && sameTitle(a,b);
  function rowProof(sheet,info,row) {
    if (Policy.districts(info.school).length) return '';
    return JSON.stringify([sheet.hash,sheet.name,row.row,Policy.schoolKey(info),info.grade,info.sem,info.kind,info.name]);
  }
  const counterpart = (sheet, info) => sheet.rows.filter((r) => matches(info, r) && (info.kind !== 'activity') === sheet.course);
  const byTerm = (s, x) => s.terms.find((t) => t.grade === x.grade && t.sem === x.sem && t.year === x.year);
  function distribute(parts) {
    const sums = new Map();
    for (const [subject,hours] of parts) sums.set(subject,(sums.get(subject)||0)+hours);
    return [...sums].sort(([a],[b])=>a.localeCompare(b)).map(p=>p.join(' ')).join(', ');
  }
  function compare(s, info, peers, over={}) {
    const items = [], area = '엑셀 대조';
    const add = (level, id, title, detail = '') => items.push({ level, id, area, title, detail, where: s.file + ' · ' + s.name, basis: '신청서와 엑셀 원본 입력값 대조' });
    if (!Policy.schoolKey(info) || !info.grade || !info.sem || !Policy.hasName(info.name) || !info.hours || info.year !== STD.year) {
      add('hold', 'sheetIdentity', '대조할 학교·학년도·학년·학기·이름·시수를 확인하세요.');
      return items;
    }
    if (s.type === 'summary') {
      const found = counterpart(s, info);
      const proof = found.length===1 && rowProof(s,info,found[0]);
      if (found.length !== 1) add('hold', 'summaryRow', '일치하는 취합표 행이 ' + found.length + '개입니다', '교육지원청·학교·학년도·학년·학기·구분·이름이 모두 일치하는 행 한 개가 필요합니다.');
      else if (proof && proof !== over.summaryProof) {
        add('hold','summaryConfirm','명단 외 학교의 취합표 '+found[0].row+'행을 확인하세요','자료 대조 및 취합 정보에서 원본 행을 확인한 뒤 연결하세요.');
      } else {
        const r = found[0], title = `${r.row}행 확보 시수 ${r.hours}시간 / 신청서 ${info.hours}시간`;
        const reasons = [...r.issues];
        const parts = parseParts(over.parts);
        if (parts?.length && distribute(r.parts)!==distribute(parts)) reasons.push('교과별 확보 시수 불일치 · 취합표 ' + distribute(r.parts) + ' / 입력 ' + distribute(parts));
        if (info.establishment && r.establishment!==info.establishment) reasons.push('설립 구분 불일치');
        if (over.materialUse && dots(over.materialUse)!==dots(r.material)) reasons.push('교재 활용 방안 불일치');
        add(reasons.length ? 'hold' : r.hours === info.hours ? 'pass' : 'fix', 'summaryHours', title, [...reasons, ...r.parts.map((p) => p.join(' '))].join(' · '));
      }
      return items;
    }
    const t = byTerm(s, info);
    if (!t) add('hold', 'planYear', '신청서와 같은 학년도·학년·학기가 편성표에 없습니다.');
    if (s.example) add('hold','planExample','편성표에 예시 학교명·활동명이 남아 있습니다.');
    if (s.problems.length) add(s.incomplete || s.problems.some(t=>/범위\(|기준 .*적습니다/.test(t)) ? 'hold' : 'check', 'planRange', '엑셀 편성표에서 확인할 부분이 있습니다', s.problems.join(' / '));
    if (!t || s.incomplete) return items;
    const relevant = peers.filter(p=>p.grade===info.grade && p.sem===info.sem && Policy.schoolKey(p)===Policy.schoolKey(info));
    const term=Policy.semester(relevant,STD);
    const total = relevant.reduce((a, p) => a + p.hours, 0);
    const cells = t.activities.map((a) => a.addr + ' ' + a.host + ' ' + a.hours + '시간').join(' + ');
    const complete = term.valid;
    if (!complete) add('hold', 'planSum', '같은 학기 신청서 중 이름 또는 시수가 비어 있습니다.');
    else if(term.paths.some(p=>p.path))add('check','planSum','선택 경로별 시수와 편성표의 개설 합계를 구분하세요',term.paths.map(p=>p.path+' '+p.total+'시간').join(' / ')+' · 편성표 '+t.hours+'시간');
    else if (total !== t.hours) add('check', 'planSum', `신청서 합계 ${total}시간과 편성표 ${t.hours}시간이 다릅니다`, cells || t.col + '열의 학교자율시간 칸을 확인하세요.');
    const exact = t.activities.filter(a=>sameTitle(info,a));
    const a = exact.length === 1 ? exact[0] : null;
    const other=s.terms.find(p=>p.year===info.year && p.grade===info.grade && p.sem!==info.sem && p.activities.some(v=>sameTitle(info,v)));
    if(other)add(a?'fix':'check',a?'actsplit':'actsem',a?'편성표 두 학기에 같은 이름이 있습니다':'편성표의 다른 학기에 같은 이름이 있습니다',other.col+'열 · 학기와 동명 여부 확인');
    if (!a) add('hold', 'planName', '편성표에서 같은 이름의 행을 하나로 특정할 수 없습니다', cells || '활동명과 교과 편성 위치를 확인하세요.');
    else if (a.hours !== info.hours) add('fix', 'planHours', `${a.addr}의 ${a.hours}시간과 신청서 ${info.hours}시간이 다릅니다`, cells);
    if (a && !info.subjects?.includes(a.host)) add('hold', 'planHost', `${a.addr}의 편성 교과(${a.host})를 확인하세요`, '신청서 ' + (info.subjects || []).join(', '));
    else if (a && !items.length) add('pass', 'planMatch', '편성 교과와 운영 시수, 학기 합계가 일치합니다', cells);
    return items;
  }
  function parseParts(text) {
    if (!text?.trim()) return [];
    const pairs = text.trim().split(/[,，;\n]+/).map((p) => /^([가-힣]+)[:：]?(\d{1,4})(?:시간)?$/.exec(nos(p)));
    if (pairs.length > 10 || pairs.some((m) => !m || !sources.includes(m[1]) || !+m[2])) return null;
    return pairs.map((m) => [m[1], +m[2]]);
  }
  // 원문에 감축 값이 명시된 경우에만 취합 후보를 제시한다.
  function suggestedParts(form, hours) {
    const list = [];
    for (const m of dots(form?.etc).matchAll(/(국어|사회|도덕|수학|과학|실과|체육|음악|미술|영어|창의적체험활동|창체)[:(]?(?:[-−△▲](\d+)|(\d+)(?:시간)?감축)/g)) {
      list.push([m[1] === '창의적체험활동' ? '창체' : m[1], Number(m[2] || m[3])]);
    }
    if (!hours || list.length > 10 || list.reduce((sum, p) => sum + p[1], 0) !== hours) return '';
    return list.map((p) => p.join(' ')).join(', ');
  }
  function stepsFor(d) {
    const list = Policy.stages(d.res.info.kind,d.over.book).before;
    if (d.items.some(i=>i.id==='neis' || i.id==='xmax')) list.push('개설 수·NEIS 담당자 확인');
    return list;
  }
  // 한글 편성표에서 같은 학기 활동이 한 건이고 감축 총량도 맞을 때만 개별 신청서에 귀속한다.
  function reductions(plan,info) {
    if (!plan?.rows || !info.grade || !info.sem || !plan.blocks.some(b=>b.grade===info.grade && b.year===info.year)) return null;
    const current=r=>r.vals[info.grade];
    const acts=plan.rows.filter(r=>r.kind==='activity' && current(r)?.['h'+info.sem]>0);
    if (acts.length!==1 || !sameTitle(info,acts[0]) || current(acts[0])['h'+info.sem]!==info.hours) return null;
    const parts=[];
    for (const row of plan.rows) {
      if (!['subject','cSum'].includes(row.kind)) continue;
      const diff=current(row)?.['d'+info.sem];
      if (diff<0) parts.push([row.kind==='cSum'?'창체':row.subject,-diff]);
    }
    return parts.reduce((sum,p)=>sum+p[1],0)===info.hours ? parts : null;
  }
  const markKey=i=>i.id+'|'+i.title+(i.instance?'|'+i.instance:'');
  const mark=(d,i)=>d.marks?.[markKey(i)];
  const pendingStates=['공동 협의','팀 검토','담당자 질의'];
  function disposition(d,i){
    const a=mark(d,i)?.decision;
    if(!a)return d.over.checked?.includes(i.id)?'직접 확인':'미확인';
    if(a.stamp!==i.stamp || a.state==='회신 완료' && ![a.reply,a.result,a.date].every(v=>v?.trim()))return '재확인';
    return a.state;
  }
  const joint=(d,i)=>pendingStates.includes(disposition(d,i));
  const resolved=(d,i)=>['직접 확인','해당 없음','회신 완료'].includes(disposition(d,i)) &&
    i.level==='check' && !!mark(d,i)?.decision?.basis?.trim() &&
    (i.id!=='neis' || disposition(d,i)==='회신 완료');
  function internalRows(d){
    const x=d.res.info;
    return d.items.filter(i=>i.id!=='blocking').map(i=>{
      const state=disposition(d,i);
      return [x.school,x.grade+'학년 '+x.sem+'학기',Policy.kinds[x.kind],i.id,i.title,
        i.id==='courseDup'?'전국 명칭 대조 필요':i.observation||i.detail,i.where,i.basis,state,i.how,d.over.reviewer,d.over.team,
        joint(d,i)?'공동 협의':state==='회신 완료'?'회신 완료':'',d.over.deadline];
    });
  }
  function checks(d) {
    const items=d.items.filter(i=>i.level==='human');
    const left=items.filter(i=>!d.over.checked?.includes(i.id));
    return {total:items.length,left,done:items.length-left.length};
  }
  function pending(d) {
    const tasks = stepsFor(d).filter(t=>!d.over.confirmed?.includes(t));
    if (d.res.info.kind === 'new' && !d.over.book) tasks.push('인정도서 신청 구분 확인');
    return tasks;
  }
  function critical(d) {
    const x=d.res.info, parts=parseParts(d.over.parts);
    const why=[];
    if (x.hours != null && x.hours < STD.minHours) why.push('최소 10시간 미달');
    if (x.grade <= 4 && (x.subjects?.includes('실과') || parts?.some(p=>p[0]==='실과'))) why.push('3~4학년 실과 시수 확인');
    for (const i of d.items) {
      if (resolved(d,i))continue;
      if (['fix','check'].includes(i.level) && ['split','actsplit','xname','xmax','summaryHours','planHours','planSum','acthours','actsem','schyear','actname','acthost','range','art음악','art미술','schgrade','noact','min','bookUse',
        'subject','hourmix','cutmix','memo','note','cell','rowsum','diffsum','colsum','grand','bandsum','total','contentsum'].includes(i.id)) why.push(i.title);
    }
    return [...new Set(why)];
  }
  // 화면의 취합 가능 건수, 미리보기와 내려받기에서 같은 기준을 쓴다.
  function readiness(d) {
    const x = d.res.info, parts = parseParts(d.over.parts);
    const total = parts?.reduce((a, p) => a + p[1], 0);
    const why = critical(d);
    if (!Policy.schoolKey(x)) why.push('학교 또는 관할 미확인');
    if (x.year !== STD.year) why.push('운영 학년도 확인');
    if (!x.grade || !x.sem || !Policy.hasName(x.name) || !x.hours) why.push('학년·학기·이름·시수 확인');
    if (d.items.some((i) => i.level === 'hold')) why.push('판정 보류');
    if (d.over.review === '자료 보완 요청') why.push('자료 보완 요청 중');
    if (!['공립','사립','국립'].includes(x.establishment)) why.push(x.establishment==='기관' ? '공식 취합 서식의 설립 구분 확인' : '설립 구분 누락');
    if (!d.over.materialUse) why.push('교재 활용 방안 누락');
    if (!total || total !== x.hours) why.push('확보 시수 누락 또는 불일치');
    const issues = d.items.filter((i) => ['hold','fix','unread','check'].includes(i.level) && !i.advisory && !resolved(d,i)).map((i) => i.title);
    const steps = pending(d);
    const later = Policy.stages(x.kind,d.over.book).after.filter(t=>!d.over.confirmed?.includes(t));
    const reasons = [...why];
    if(d.items.some(i=>joint(d,i)))reasons.push('공동 협의 미해결');
    if(d.items.some(i=>['보완','재확인'].includes(disposition(d,i))))reasons.push('항목별 보완·재확인 필요');
    if(x.path && (!d.over.pathBasis?.trim() || x.path==='?'))reasons.push('선택 이수 경로 근거 미확인');
    if(d.cohort?.gaps.length && d.cohort.terms.some(t=>t.files.length) && !d.items.some(i=>i.id==='cohort' && resolved(d,i)))reasons.push('학년군 미확인 학기');
    if(d.items.some(i=>i.id==='neis' && !resolved(d,i)))reasons.push('개설 수·NEIS 회신 근거 필요');
    if (issues.length) reasons.push('자동 지적 ' + issues.length + '건');
    if (steps.length) reasons.push('미확인 절차 ' + steps.length + '건');
    if (d.over.review !== '검토 완료') reasons.push('검토 미완료');
    if (!reasons.length && d.termSummary?.incomplete) reasons.push('같은 학기 다른 신청서 제출 준비 미완료');
    return {parts,total,why,issues,steps,later,reasons,ready: !why.length, submit: !reasons.length };
  }
  function subtotal(list,paths){
    const sum=group=>group.reduce((s,a)=>s+a.res.info.hours,0);
    if(!paths?.some(p=>p.path))return sum(list);
    return paths.map(p=>p.path+' '+sum(list.filter(a=>p.members.includes(a.res.info)))).join('시간 / ');
  }
  function scopeNote(d,list) {
    const t=d.termSummary, x=d.res.info;
    if (!t) return '';
    const included = list.filter(a=>Policy.schoolKey(a.res.info)===Policy.schoolKey(x) &&
      a.res.info.grade===x.grade && a.res.info.sem===x.sem && readiness(a).ready);
    if (included.length===t.count) return '';
    const sum=subtotal(included,t.paths);
    return '학교 학기 전체 '+(t.total==null?'합계 보류':t.total+'시간')+' · 이 파일 포함 '+included.length+'/'+t.count+'건, 소계 '+sum+'시간';
  }
  function report(docs, course) {
    const term = course ? '과목' : '활동', title = course ? '과목 승인 신청 요약서' : '활동 개설 결과';
    const head = ['연번', '청명', '구분', '학교명', term + '명', '적용 학년 학기',
      ...Array.from({ length: 10 }, (_, i) => ['교과/창체 ' + (i + 1), '시수' + (i + 1)]).flat(), '시수계', '교과용도서 활용 방안', '비고'];
    const rows = [[STD.year + '학년도 학교자율시간 ' + title + '(학교용)'], [], head];
    const review = [['파일', '청명', '학교명', '이름', '운영 학년도', '학년', '학기', '운영 시수', '상태', '확인할 내용', '신청 구분', '검토 상태', '제출 전 미확인 절차·서류', '확보 시수 입력값', '담당자', '검토일', '차수', '제출 준비', '검토 이력', '학기별 취합 범위', '제출·후속 미기록', '직접 확인 남은 항목','담당 팀','검토 기한','공동 협의 건수','내부 점검 항목 · 관측값 · 위치 · 근거 · 확인 · 조치','이수 경로','학년군 대조']];
    for (const d of docs) {
      const x = d.res.info;
      if ((x.kind !== 'activity') !== course) continue;
      const { parts, total, why, issues, steps, submit, reasons, later } = readiness(d);
      const status = why.length ? '취합 제외' : issues.length ? '검토 필요' : '직접 확인';
      review.push([d.file, x.district, x.school, x.name, x.year, x.grade, x.sem, x.hours, status, [...why, ...issues].join(' / ').slice(0, 32000),
        Policy.kinds[x.kind], d.over.review || '검토 중', steps.join(' / '), d.over.parts, d.over.reviewer, d.over.reviewDate, d.over.round,
        submit ? '완료' : reasons.join(' / '), (d.over.logs || []).join('\n').slice(-32000), scopeNote(d,docs), later.join(' / '), checks(d).left.map(i=>i.title).join(' / '),d.over.team,d.over.deadline,
        d.items.filter(i=>joint(d,i)).length,internalRows(d).map(r=>r.slice(3,10).filter(Boolean).join(' · ')).join('\n').slice(0,32000),
        x.path||'공통',d.cohort?.rows.map(r=>r.name+' '+(r.total??(r.values.some(v=>v.after!=null)?'부분합 '+r.partial:'미확인'))).join(' / ')]);
      if (why.length) continue;
      const row = [rows.length - 2, x.district, x.establishment, x.school, x.name, x.grade + '학년 ' + x.sem + '학기', ...parts.flat()];
      row[26] = total; row[27] = d.over.materialUse; row[28] = issues.length ? status : '';
      rows.push(row);
    }
    // 붙임4 교육지원청용은 6행 머리글, 붙임3은 3행 머리글이다.
    const officeHead = head.slice();
    if (!course) { officeHead[5] = '학기'; officeHead[28] = ''; }
    const office = [[STD.year + '학년도 학교자율시간 ' + title + '(교육지원청용)'], [], officeHead,
      ...rows.slice(3).map((row) => course ? row : row.slice(0, 28))];
    if (!course) office.unshift([], [], []);
    const widths = [8, 12, 10, 27, 32, 18, ...Array(20).fill(13), 12, 44, 18];
    return { count: rows.length - 3, skipped: review.length - 1 - (rows.length - 3), sheets: [
      { name: '학교용', rows, header: 3, widths },
      { name: '교육지원청용', rows: office, header: course ? 3 : 6, widths },
      { name: '검토 내역', rows: review, header: 1, widths: [35, 12, 25, 32, 16, 9, 9, 12, 15, 88, 22, 14, 62, 38, 18, 16, 10, 45, 78, 55, 62, 55, 16, 18, 14, 90, 12, 50] },
    ] };
  }
  return { subtotal, markKey, mark,disposition,joint,resolved,internalRows,checks, reductions, scopeNote, distribute, critical, tasks:stepsFor, pending, load, plan, summary, compare, counterpart, rowProof, byTerm, parseParts, suggestedParts, readiness, report };
});
