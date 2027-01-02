// 붙임1 4~14쪽. 입력이 불완전할 때는 파일을 묶거나 학기 합계를 통과시키지 않는다.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./schools.js'), require('./extract.js'));
  else root.Policy = factory(root.Schools, root.Extract);
})(globalThis, function (schools, extract) {
  'use strict';
  const { nos, dots } = extract;
  const kinds = { activity: '활동', new: '과목 신설', existing: '기승인 과목 사용' };
  const index = new Map();
  for (const [district, names] of Object.entries(schools)) for (const name of names) {
    if (!index.has(name)) index.set(name, []);
    index.get(name).push(district);
  }
  const districts = (school) => index.get(nos(school)) || [];
  const placeholder = (name) => /^(?:학교명?|활동명?|과목명?)?(?:미(?:정|확인|상|기재|입력|인식|등록|제출|작성|지정)|해당없(?:음)?|없음|불명|알수없음|예시|작성예시|unknown|null|undefined|n\/?a|[oO0ㅇ×Xx]+)(?:초등학교|초|학교)?$/i.test(nos(name).replace(/[().·-]/g, ''));
  const hasName = (name) => !!nos(name) && !placeholder(name) && !/^[-·.()○◯△□◇_?]+$/.test(nos(name));
  const hasSchool = ({school}) => hasName(school) && !/[○◯△□?]|^(?:초등학교|초|학교|학교명)$/.test(nos(school));
  const nameKey = (name) => dots(name).replace(/[.,·'"‘’“”「」]/g,'').toLowerCase();
  const proof = (x) => JSON.stringify([x.district, nos(x.school), x.year]);
  // 같은 학교의 기승인 과목은 다른 학기에 개설할 수 있다.
  const termKey = (x) => (!x.kind || x.kind === 'activity' ? 'activity' : 'course') + '|' + nameKey(x.name);
  function repeated(list) {
    return new Set(list.map(termKey)).size !== list.length;
  }
  function identify(d, f) {
    const school = nos(f.school === undefined ? d.school : f.school) || null;
    const matches = districts(school);
    const district = f.district !== undefined ? f.district : d.district || (matches.length === 1 ? matches[0] : null);
    return { school, district, schoolProof: f.schoolProof, year: f.year || null, kind: f.kind || (d.isSubjectForm ? 'new' : 'activity'), establishment: f.establishment || '' };
  }
  function schoolKey(info) {
    if (!hasSchool(info)) return null;
    const matches = districts(info.school);
    if (!Object.hasOwn(schools, info.district) || !info.year || (matches.length && !matches.includes(info.district))) return null;
    if (!matches.length && info.schoolProof !== proof(info)) return null;
    return proof(info);
  }
  function holds(info, d, year) {
    const items = [];
    const hold = (id, title, how) => items.push({ level: 'hold', area: '기본 정보', id, title, how });
    if (!hasSchool(info)) hold('noSchool', d.schoolConflict ? '학교명 칸과 서명란의 학교명이 다릅니다' : '학교명을 확인하지 못했습니다', '원본의 학교명을 확인하고 학교 칸에 입력하세요.');
    else if (!info.district) {
      const matches = districts(info.school);
      hold('noDistrict', matches.length > 1 ? '같은 이름의 학교가 있습니다 (' + matches.join('·') + ')' : '관할 교육지원청을 확인해 주세요', '이 학교의 교육지원청을 선택하세요.');
    } else if (!districts(info.school).length && info.year && !schoolKey(info)) {
      hold('outside', '붙임4 명단에 없는 학교입니다', '학교명 오타와 관할을 확인하세요. 신설교 등 명단 외 학교는 원본과 대조 후 직접 확인할 수 있습니다.');
    } else if (info.year && !schoolKey(info)) hold('districtConflict', '학교명과 교육지원청이 붙임4 목록과 다릅니다', '학교명과 관할을 확인하세요.');
    if (!info.year) hold('noYear', '운영 학년도를 확인하지 못했습니다', '작성일이 아닌 실제 운영 학년도를 입력하세요.');
    else if (info.year !== year) hold('yearScope', info.year + '학년도는 ' + year + '학년도 점검 대상이 아닙니다', '개별 점검은 참고용입니다. 해당 연도의 지침을 확인하세요.');
    if (!info.grade || !info.sem) hold('noTerm', '학년 또는 학기가 하나로 정해지지 않았습니다', '해당 학년과 학기를 확인하세요.');
    if (!info.hours || !hasName(info.name)) hold('identity', '이름이나 운영 시수가 불분명합니다', '활동·과목명과 양수인 운영 시수를 확인하세요.');
    return items;
  }
  // 공통분은 모든 이수 경로에 한 번씩만 넣는다. 개설 수와 학생 이수 수는 다른 값이다.
  function semester(list, STD, limits=STD.limits) {
    const x=list[0] || {}, target=STD.weekHours[x.grade], key=schoolKey(x);
    const count=list.length, below=list.filter(a=>a.hours>0 && a.hours<STD.minHours);
    const same=key && x.year===STD.year && target && [1,2].includes(x.sem) &&
      list.every(a=>schoolKey(a)===key && x.grade===a.grade && a.sem===x.sem);
    const unique=same && !repeated(list) && list.every(a=>hasName(a.name));
    const defined=unique && list.every(a=>a.path!=='?' && Number.isSafeInteger(a.hours) && a.hours>0);
    const groups=new Set(list.map(a=>a.path).filter(Boolean));
    if (!groups.size) groups.add('');
    const paths=defined ? [...groups].map(path=>{
      const members=list.filter(a=>!a.path || a.path===path);
      const total=members.reduce((sum,a)=>sum+a.hours,0);
      return {path,count:members.length,total,delta:total-target,members};
    }) : [];
    const total=paths.length && paths.every(p=>p.total===paths[0].total) ? paths[0].total : null;
    const annual=[...new Set(list.map(a=>a.annual).filter(n=>n && n!==target*34))];
    const reason=annual.map(n=>'연간 '+n+'시간 ÷ 34주 · 순증과 끝수 처리 근거 확인').join(' / ');
    const level=limit=>!unique || list.some(a=>a.path==='?')?'hold':limit!=null ?
      (count>limit?'fix':'pass') : count>Math.max(...STD.candidates)?'fix':count>Math.min(...STD.candidates)?'check':'pass';
    return {count,below,paths,target,total,delta:total==null ? null : total-target,reason,
      valid:!!defined,opening:level(limits.open),registration:level(limits.neis)};
  }

  function cross(list, STD, BASIS, limits=STD.limits) {
    const out = list.map(() => []), terms = new Map(), names = new Map(), courses = new Map();
    function group(map, key, i) {
      const k = JSON.stringify(key);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(i);
    }
    list.forEach((x, i) => {
      const school = schoolKey(x);
      if (!school || x.year !== STD.year) return;
      const name = nameKey(x.name);
      if (hasName(name) && x.kind === 'new') group(courses, [name], i);
      if (hasName(name) && (!x.kind || x.kind === 'activity')) group(names, [school, name], i);
      if (STD.weekHours[x.grade] && [1, 2].includes(x.sem)) group(terms, [school, x.grade, x.sem], i);
    });
    const area = '여러 신청서 비교';
    for (const ids of names.values()) if (ids.length > 1) for (const i of ids) {
      out[i].push({ level: 'fix', area, id: 'xname', title: `활동명 “${list[i].name}”이 다른 신청서와 같습니다`,
        detail: ids.filter((j) => j !== i).map((j) => list[j].file).join(', '), where: '서식1 활동명', basis: BASIS.name,
        how: '같은 학교의 같은 학년도에는 서로 다른 활동명을 씁니다. 수정본이나 중복 파일인지 먼저 확인하세요.' });
    }
    for (const ids of courses.values()) if (ids.length > 1) for (const i of ids) {
      out[i].push({level:'hold', area, id:'courseDup', title:'새로 신청한 과목명이 다른 신청서와 같습니다',
        detail: ids.filter(j => j !== i).map(j => list[j].file).join(', '), basis:'지침 6쪽', how:'수정본 여부와 전국 과목명 중복을 에듀넷에서 확인하세요.'});
    }
    for (const ids of terms.values()) {
      const forms=ids.map(i=>list[i]), {grade,sem}=forms[0], t=semester(forms,STD,limits);
      const prefix=grade+'학년 '+sem+'학기', scope=JSON.stringify([schoolKey(forms[0]),grade,sem]);
      const details=t.paths.map(p=>(p.path?'경로 '+p.path+' · ':'')+
        p.members.map(a=>a.name+' '+a.hours+'시간').join(' + ')+' = '+p.total+'시간 ('+(p.delta>0?'+':'')+p.delta+')');
      const uncertain=ids.some(i=>out[i].length) || !t.valid;
      const agree=t.delta===0 && !uncertain;
      const detail=uncertain ? '학교·이름·시수·중복 및 이수 경로 확인' : [...details,t.reason].filter(Boolean).join(' / ');
      for (const i of ids) {
        if (forms.length>1 || forms[0].path || t.reason) {
          const level=uncertain?'hold':agree && !t.reason?'pass':'check';
          out[i].push({level,area,id:'xsum',count:t.count,scope,observed:t.total,expected:t.target,delta:t.delta,
            title:prefix+(uncertain?' 합계를 판정할 수 없습니다'+(repeated(forms)?' · 중복 후보':''):t.total==null?' 이수 경로별 시수가 다릅니다':
              (t.paths.some(p=>p.path)?' 경로별 합계 ':' '+t.count+'개를 더하면 ')+t.total+'시간 · 기준 '+t.target+'시간'+(t.delta?' ('+(t.delta>0?'+':'')+t.delta+')':'')),
            detail,basis:BASIS.week,how:level==='pass'?'':'같은 학기 이수 경로와 34주 기준을 확인하세요.',
            clears:agree?'week':null});
        }
        if (t.opening==='fix') out[i].push({level:'fix',area,id:'xmax',scope,
          title:prefix+' 개설 '+t.count+'건 · '+(limits.open==null?'2개·3개 두 기준 모두 초과':'상한 '+limits.open+'개 초과'),
          detail,basis:BASIS.max,how:'수정본·선택 경로와 개설 수를 확인하세요.'});
        if (t.opening==='check' || t.registration==='check' || limits.neis!=null && t.registration==='fix') {
          out[i].push({level:t.registration==='fix'?'fix':'check',area,id:'neis',scope,
            title:prefix+' 개설 '+t.count+'건 · 개설 수·NEIS 담당자 확인',detail:
              '교육과정 '+(limits.open??'본문 3')+'개 / NEIS '+(limits.neis??'예시 2')+'개. 등록 가능 여부를 확인하세요.',
            basis:BASIS.max,how:'관할 부서의 회신을 기록하세요.'});
        }
      }
    }
    return out;
  }

  const bookCommon = ['교육감의 과목 신설 승인 확인', '학교인정도서추천위원회 심의 및 회의록 1부(자격을 갖춘 위원 3명 이상)', '학교운영위원회 심의 결과 사본 1부', '인정 신청서 1부', '심의본 6부', '해당 교과 교육과정 1부', '사용 필요성·사유 1부', '사용 계획서 1부', '자체검증결과서 1부와 검토 확인서', '인정수수료 입금 내역서 1부', '교육지원청 경유 및 학기 시작 3개월 전 신청 여부', '신청 기한 담당 부서 확인(붙임2의 9월·11월 안내 차이)'];
  const bookNew = ['집필진 이력서 1부', '집필진 대표 선임장 1부', '출판 약정서와 저작권 준수 서약서', '인정 취소 수용 확인서 1부', '예정가격 산출 내역서 1부 및 증빙', '집필진 자체 평가서 1부', '출판사 등록 증명서 1부', '인정도서 개발 계획서 1부와 과목명·도서명 일치'];
  // 학교가 먼저 확인하는 조건과 제출 뒤 기록할 단계는 분리한다.
  function stages(kind, book) {
    if (kind === 'activity') return {
      before:['교육공동체 의견 수렴', '활동 계획서·세부 지도계획안·편성표·체크리스트 준비', '교육지원청 컨설팅', '학교교육과정위원회 자문', '교수·학습자료 준비와 학교운영위원회 심의', '학교장 승인'],
      after:['붙임4 활동 개설 결과 제출']
    };
    if (kind === 'new') return {
      before:['교육공동체 의견 수렴', '전국 과목명 중복 여부 확인(에듀넷)', '새로운 성취기준 개발', '학교운영위원회 심의', '서식3·4·7 준비'],
      after:['붙임3 과목 신설 승인 신청 제출', '교육지원청 검토', '교육감 승인',
        ...(['develop','market'].includes(book) ? bookCommon : []), ...(book === 'develop' ? bookNew : [])]
    };
    return {
      before:['교육공동체 의견 수렴', '기승인 과목 및 NEIS 편제 가능 여부 확인', '원 교육과정·교재의 적합성 확인', '교육지원청 컨설팅', '학교교육과정위원회 자문', '학교운영위원회 심의와 학교장 승인', '서식4·5·7 준비'],
      after:['붙임3 과목 사용 결과 제출']
    };
  }
  function requirements(kind, book) {
    const {before, after} = stages(kind,book);
    return [...before,...after];
  }
  return { semester, kinds, districts, nameKey, proof, repeated, hasSchool, hasName, identify, schoolKey, holds, cross, stages, requirements };
});
