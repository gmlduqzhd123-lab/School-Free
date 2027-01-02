// 배부본에서 확인한 수치와 담당자 판단이 필요한 협의 항목을 함께 관리한다.
(function(root,factory){
  if(typeof module==='object' && module.exports) module.exports=factory(require('./extract'));
  else root.Criteria=factory(root.Extract);
})(globalThis,function(X){
  'use strict';
  /* 기준값: 2027학년도 초등 학교자율시간 설계·운영 지침 */
  const STD = {
    year: 2027,
    weekHours: { 3: 29, 4: 29, 5: 32, 6: 32 },
    artHours: 136,
    minHours: 10, candidates:[2,3], limits:{open:null,neis:null},
    band: { // 학년군별 [기준, 최소, 최대]
      34: { '국어': [408, 327, 489], '사회/도덕': [272, 218, 326], '수학': [272, 218, 326], '과학/실과': [204, 164, 244], '체육': [204, 204, 244], '예술': [272, 272, 326], '영어': [136, 109, 163], '창의적 체험활동': [204, 164, 244] },
      56: { '국어': [408, 327, 489], '사회/도덕': [272, 218, 326], '수학': [272, 218, 326], '과학/실과': [340, 272, 408], '체육': [204, 204, 244], '예술': [272, 272, 326], '영어': [204, 164, 244], '창의적 체험활동': [204, 164, 244] },
    },
  };
  const BASIS = {
    name: '지침 6쪽·10쪽: 같은 학교·같은 학년도에 동일 활동명 개설 불가',
    min: '지침 10쪽: 활동당 최소 10시간 편성',
    max: '붙임1 4·10·11·25·26쪽 최대 3개와 27쪽 이후 NEIS 예시의 2개 표기 상충',
    week: '지침 5쪽: 학기별 1주 수업 시간 확보(3·4학년 29시간, 5·6학년 32시간)',
    sem: '지침 5쪽: 학기 단위로만 운영, 1·2학기 분산 운영 불가',
    range: '지침 6쪽: 교과(군)별·창의적 체험활동 20% 범위 안에서 증감',
    arts: '지침 6쪽: 체육·예술은 기준 수업 시수보다 감축 불가(학교자율시간 포함 총 시수가 기준 이상)',
    over: '지침 6쪽: 특정 과목의 시수가 지나치게 감축되지 않도록 유의',
    form1: '지침 15쪽 서식1', form2: '지침 16~18쪽 서식2', form6: '지침 25쪽 서식6 체크리스트',
    apply: '지침 10쪽: 신청서 포함 내용(활동명, 편성 교과(군), 지도 대상/운영 시수, 필요성, 목표, 내용, 교재 활용 계획, 지도교사 확보 방안)',
    material: '지침 10쪽: 교육청(학교) 개발 자료는 학교운영위원회 심의를 거쳐 사용',
    code: '지침 17쪽: 성취기준 번호 = 편성 학년 + 편성 교과 첫 글자 + 활동명 글자(2~3자) + 영역 순서 - 성취기준 순서',
    std: '지침 17쪽 성취기준 설계', system: '지침 16쪽 내용 체계', plan: '지침 17쪽 단원 지도계획', evalp: '지침 18쪽 평가계획',
    submit: '지침 10쪽: 활동 계획서, 활동 교육과정 문서(세부 지도계획안, 교육과정 편성표), 체크리스트 제출',
    neutral: '지침 25쪽 체크리스트: 교육의 중립성·지식재산권·헌법 가치',
    self: '문서 안에서 앞뒤 내용이 서로 맞아야 함',
  };
  const revision='전남-2027-협의-1';
  const refs=[
    ['R01','선택 교과·코드·수업 내용','직접','10·15·17','관련 교과 편성'],
    ['R02','교과군 일괄 체크','협의','15','융합 근거 확인'],
    ['R03','상위 교과 행','공식','6·10','편성 교과와 실제 행 대조'],
    ['R04','편성표','공식','10~14','신청서와 연결 자료'],
    ['R05','개별 최소','공식','4·10·11·25·26','활동·신설·기승인 각 '+STD.minHours+'시간'],
    ['R06','3·4학년 학기','공식','5','986 ÷ 34 = 29시간'],
    ['R07','5·6학년 학기','공식','5','1088 ÷ 34 = 32시간'],
    ['R08','학기','공식','5','하나의 활동·과목은 한 학기'],
    ['R09','학생 집단','협의','5~9','연속 학년도 네 학기'],
    ['R10','학년군','공식','5~9','1972·2176시간, 교과군별 범위와 체육·예술'],
    ['R11','출처 간 대조','기존 앱','5~9','원본·확보·편성·취합·지도'],
    ['OPEN','개설 수·NEIS','담당자','4·10·11·25~27','본문 3개와 NEIS 예시 2개 충돌, 시스템 등록 제한 없음 문구 병존'],
    ['R12','필요성·목표','직접','10·15~16','학교·지역 여건 연계'],
    ['R13','교재·교사','공식','10·15·19·24','유형별 확보 방안'],
    ['R14','핵심 아이디어','직접','16·20','일반화 수준'],
    ['R15','목표와 유사','협의','16·20','문구 유사 후보'],
    ['R16','영역과 범주','공식','16·20~21','표에 명시된 영역만 사용'],
    ['R17','자체 범주','협의','16·20','기본 범주 병기 확인'],
    ['R18','내용 요소','직접','16·20','범주 적합성'],
    ['R19','코드','공식','17·21','학년·교과 표지·약칭 2~3자·영역·순번'],
    ['R20','영역 포괄','협의','17·21','명시된 영역마다 한 개 이상'],
    ['R21','번호','기존 앱','17·21','영역 안에서 01부터 순서 확인'],
    ['R22','국가 기준·발달 수준','직접','9·17·21','버전 확인된 자료 없이는 직접 대조'],
    ['R23','차시 수','기존 앱','17','마지막 번호·고유 수·기대 범위 분리'],
    ['R24','차시 표기','기존 앱','17','연속·분산 및 분모'],
    ['R25','교수·평가 연계','직접','17~18·22~23','코드와 지도 시기'],
    ['R26','기준별 성취수준','협의','18·23','단계 집합 확인, 통합 평가 가능'],
    ['R27','코드·본문 대조','기존 앱','17~18·21~23','공백과 편집 줄바꿈 제외'],
    ['R28','교육 내용 유사','협의','6·10','같은 학교의 수업 근거'],
    ['R29','학년 간 위계','직접','6·9','4·5학년 포함'],
    ['R30','중립성·권리·용어','직접','25·26','여수 서식3, 도 서식6·7']
  ].map(([id,unit,kind,pages,value])=>({id,unit,kind,pages,value,year:STD.year,region:'전남·여수',
    types:id==='R06'?'3·4학년':id==='R07'?'5·6학년':'활동·신설·기승인',
    source:'전남 붙임1(2026.6.)',effective:'시행일·정정본 미확인',
    status:kind==='공식'?'배부본 확인':kind==='담당자'?'상충 · 회신 필요':'관련 쪽 참고 · 의무 미확정'}));
  const map={
    R01:'subject',R02:'subjectGroup',R03:'acthost planHost',R04:'planConflict sch planChanged planYear planName',
    R05:'min hours',R06:'week xsum ok3',R08:'split actsem actsplit esem uterm',R09:'cohort companionYear band',R10:'planRange range art음악 art미술 annual',
    R11:'summaryHours planHours planSum acthours parts hourmix contentsum',OPEN:'xmax neis',
    R12:'f_필요성 f_목표 need h0',R13:'mat matname teacher',R14:'ideas',R16:'system',R17:'cats categoryAlias',
    R19:'code codemix codename codespace codeUnread',R20:'domainOK domainMissing',R21:'domainUnknown codeseq dupcode',
    R22:'h1 h2',R23:'total miss',R24:'den odd rev oddmax dup',R25:'ughost ulost ucodes elesson emark h3 early',
    R26:'levelCode elost elevel esame eval ecopy ambiguousLevel ok7',R27:'stdmix stdtext eghost ecodes',R28:'similar',R29:'hierarchy',R30:'h5 h6 h7'
  };
  const index=new Map(refs.flatMap(r=>(map[r.id]||'').split(' ').filter(Boolean).map(id=>[id,r])));
  function reference(i,x){
    const row=index.get(i.id);
    return row?.id==='R06' && x.grade>4 ? refs.find(r=>r.id==='R07'):row;
  }
  const canonical=s=>X.dots(String(s||'').normalize('NFC')).replace(/^[·▪▫]+|[.]$/g,'');
  // 단원·평가에 적힌 각 코드 뒤의 진술을 같은 기준으로 대조한다.
  function statement(raw,codes,index){
    const content=raw.slice(codes[index].end,codes[index+1]?.at);
    return X.flat(content.replace(/\(\s*\d+\s*(?:[~\-–]\s*\d+\s*)?차시\s*\)/g,' '));
  }
  function match(a,b){
    a=canonical(a); b=canonical(b);
    if(!a || !b) return 0;
    if(a===b) return 1;
    const grams=s=>new Set(Array.from(s.slice(0,5000).matchAll(/(?=(...))/gu),m=>m[1]));
    const x=grams(a),y=grams(b);
    let common=0;
    for(const g of x)if(y.has(g))common++;
    return 2*common/Math.max(1,x.size+y.size);
  }
  function support(d,F){
    const ideas=d.system?.ideas||[], context=[];
    for(const [key,re] of [['가치·태도',/조사|비교|분석/],['과정·기능',/존중|내면화/]]){
      for(const line of (d.system?.cats[key]||'').split('\n')) if(re.test(line))
        context.push(key+' · '+line+' ('+d.system.locations[key]+')');
    }
    const typos=[];
    d.L.paras.forEach((p,n)=>{
      if(/([가-힣]{2,})\s+\1(?:\s|[.,]|$)|[가-힣]다다[.]|학교자율시긴|성취기쥰/.test(p.text))
        typos.push('문단 '+(n+1)+' · '+X.flat(p.text).slice(0,130));
    });
    return {ideas,goal:F.goal,need:F.need||d.needText,context,typos,
      ideaMatch:ideas.some(a=>match(a,F.goal)>=0.7),domains:d.system?.domains||[],state:d.system?.domainState,
      codes:[...new Set((d.standards||[]).map(c=>c.letters[0]))],
      topic:d.unit?.rows.find(r=>r.content||r.topic)?.content || d.unit?.rows[0]?.topic};
  }
  // 500차시를 넘는 범위는 전개하지 않는다. 누락된 차시를 임의 보간하지 않는다.
  function lessons(unit,hours){
    const counts=new Map(),invalid=[],large=[],reverse=[],den=new Set();
    for (const row of unit?.rows||[]){
      const l=row.lesson;
      if (!l){invalid.push(row);continue;}
      if(l.total!=null)den.add(l.total);
      for(const [a,b] of l.ranges||[[l.from,l.to]]){
        if(a>b){reverse.push(row);continue;}
        if(a<1 || b>500){large.push(row);continue;}
        for(let n=a;n<=b;n++)counts.set(n,1+(counts.get(n)||0));
      }
    }
    const last=Math.max(0,...counts.keys()), missing=[],duplicate=[],outside=[];
    for(let i=1;i<=Math.min(hours||last,500);i++)if(!counts.has(i))missing.push(i);
    for(const [n,k] of counts){if(k>1)duplicate.push(n);if(hours && n>hours)outside.push(n);}
    return {last,unique:counts.size,missing,duplicate,outside,invalid,large,reverse,den:[...den],expected:hours};
  }
  const labels={ABC:['A','B','C'],상중하:['상','중','하']};
  // 실제 읽은 표에서 확인되거나 검토자가 명시한 단계만 적용한다.
  function evaluate(entries,standards,scale,course){
    const observed=new Set(entries.flatMap(e=>e.levels.map(l=>l.lv)));
    const inferred=Object.values(labels).find(set=>set.every(k=>observed.has(k)) &&
      [...observed].every(k=>set.includes(k)));
    const required=scale==='?' ? null : labels[scale]||inferred;
    const tasks=new Set(), groups=[],covered=new Set();
    for(const e of entries){
      if(e.task)tasks.add(canonical(e.task));
      else if(e.how || e.method)tasks.add(canonical(e.how)+'|'+canonical(e.method));
      const keys=[...new Set(e.codes.map(c=>c.code))];
      for(const code of keys){
        const rows=e.levels.filter(l=>l.code?l.code===code:keys.length===1);
        const names=rows.map(l=>l.lv), valid=rows.filter(l=>canonical(l.text) && !/^[-·○()]+$/.test(canonical(l.text)));
        const ambiguous=keys.length>1 && !rows.length;
        const absent=required?.filter(k=>!names.includes(k))||[];
        const repeated=[...new Set(names.filter((n,j)=>names.indexOf(n)!==j))];
        const blank=rows.filter(l=>!valid.includes(l)).map(l=>l.lv);
        const extra=required?names.filter(n=>!required.includes(n)):[];
        const same=valid.filter((l,j)=>valid.slice(0,j).some(v=>canonical(v.text)===canonical(l.text)));
        const issues=[absent.length && '누락 '+absent.join('·'),repeated.length && '라벨 중복 '+repeated.join('·'),
          blank.length && '빈 진술 '+blank.join('·'), extra.length && '단계 확인 '+extra.join('·')].filter(Boolean);
        const ok=!!required && !ambiguous && !issues.length && !same.length;
        if(ok)covered.add(code);
        groups.push({code,rows,ambiguous,issues,same,ok,location:e.location,when:e.when,valid:new Set(valid.filter(l=>!required || required.includes(l.lv)).map(l=>l.lv)).size,
          uncertain:course && !scale,required});
      }
    }
    const missing=standards.filter(s=>!covered.has(s.code)).map(s=>s.code);
    return {matched:standards.length-missing.length,total:standards.length,missing,groups,required,
      bundles:groups.filter(g=>g.rows.length).length,statements:groups.reduce((s,g)=>s+g.valid,0),
      rows:entries.reduce((n,e)=>n+(e.rowCount||1),0),entries:entries.length,tasks:tasks.size,
      explicitTasks:entries.length>0 && entries.every(e=>e.task)};
  }
  return {STD,BASIS,revision,refs,reference,support,canonical,statement,match,lessons,evaluate};
});
