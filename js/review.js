// 학교별 현황과 파일 대조 화면. 문서, 의견, 확인 기록은 이 탭의 메모리에서만 다룬다.
function createReview({ el, docs, sheets, reports, notify, recheck, removeSheet }) {
  const $ = (s) => document.querySelector(s);
  const button = (name, click, props = {}) => el('button', { type: 'button', ...props, on: { click } }, name);
  const hint = (s) => el('p', { className: 'hint' }, s);
  const panel = (title, ...kids) => el('details', { className: 'panel' }, el('summary', {}, title), ...kids);
  function table(heads, rows) {
    return el('div', { className: 'scroll', tabIndex: 0 }, el('table', {},
      el('thead', {}, el('tr', {}, heads.map((h) => el('th', { scope: 'col' }, h)))),
      el('tbody', {}, rows.map((row) => el('tr', {}, row.map((cell,i) => el('td', { 'data-label':heads[i] }, cell ?? '—')))))));
  }
  function choice(title, value, options, change, disabled = false) {
    const select = el('select', { 'aria-label': title, disabled, on: { change: (e) => change(e.target.value) } },
      options.map(([k, text]) => el('option', { value: k, selected: String(k) === String(value ?? '') }, text)));
    return el('label', {}, title, select);
  }
  const opts = (list) => list.map((name) => [name, name]);
  const offices = opts(Object.keys(Schools));
  $('#schoolNames').replaceChildren(...[...new Set(Object.values(Schools).flat())].sort().map((value) => el('option', { value })));
  function evidence() {
    const area = $('#evidence'), open = area.querySelector('details')?.open ?? !docs.length;
    area.replaceChildren();
    if (!sheets.length) return;
    const nodes = sheets.map((s) => {
      const label = s.file + ' · ' + s.name;
      const p = panel(label, button('자료 빼기', () => removeSheet(s), { className: 'remove' }));
      const connected = docs.filter(d => Records.links.some(k => d.over[k] === s.id));
      p.append(hint(connected.length ? '연결 · ' + connected.map(d=>d.res.info.school+' '+d.res.info.name).join(', ') :
        '연결 안 됨 · ' + (s.school || '학교 미확인') + ' · 신청서의 자료 대조에서 연결하세요.'));
      if (s.doc) p.append(button('첨부 원문',()=>reports.original(null,null,s)));
      if (s.example) p.append(hint('예시 또는 임시 명칭이 있는 자료입니다. 해당 행은 확인 전까지 실적에 반영하지 마세요.'));
      if (s.type === 'hwp') p.append(hint('별도 한글 편성표입니다. 해당 학교의 신청서에서 직접 연결하세요.'));
      if (s.type === 'plan') {
        p.append(table(['학년도', '학년·학기', '편성 시수', '자율시간', '편성 위치'], s.terms.map((t) => [
          t.year || '미확인', t.grade + '학년 ' + t.sem + '학기', t.total, t.hours, t.activities.map((a) => a.addr + ' ' + a.host + ' ' + a.hours).join(' · ')])),
        table(['교과군', '기준', '허용 범위', '편성 합계', '기준 대비'], s.ranges.map((r) =>
          [r.name, r.base, r.low + '~' + r.high, r.total, r.total == null ? '—' : r.total - r.base])),
        table(['원 교과', '기준 시수(D열)', '원 교과 시수', '감축 시수'], s.rows.filter((r) => r.subject).map((r) =>
          [r.host + ' (' + r.row + '행)', r.base, r.sum, r.base == null || s.incomplete ? '확인 필요' : Math.max(0, r.base - r.sum)])),
        hint('빈칸이 있으면 합계는 확인된 입력값의 소계입니다. 편성 교과별 기준 대비 증감은 활동을 포함합니다.'));
      }
      if (s.type === 'summary') p.append(hint(`${s.course ? '붙임3 과목' : '붙임4 활동'} · ${s.rows.length}행. 예시 행이 포함될 수 있어 신청서 수에 더하지 않습니다.`),
        table(['행', '교육지원청', '학교', '이름', '학년·학기', '확보 시수'], s.rows.slice(0, 30).map((r) => [r.row, r.district, r.school, r.name, r.grade + '-' + r.sem, r.hours])),
        s.rows.length > 30 ? hint('미리보기는 30행까지 표시합니다. 대조에는 모든 행을 씁니다.') : '');
      if (s.problems?.length) p.append(el('ul', {}, s.problems.slice(0, 40).map((t) => el('li', {}, t))), s.problems.length > 40 ? hint('전체 ' + s.problems.length + '건 중 40건 표시') : '');
      return p;
    });
    const box = panel('첨부 서류·편성표·취합표 ' + sheets.length + '개 자료', hint('신청서의 ‘자료 대조 및 취합 정보’에서 해당 자료를 연결하세요. 엑셀 수식은 실행하지 않습니다.'), ...nodes);
    box.open = open;
    area.append(box);
  }

  const source = (d, key) => sheets.find((s) => s.id === d.over[key]);
  const schoolKey = (d) => Policy.schoolKey(d.res.info);
  function conflict(d, s, key) {
    if (s.type === 'summary') return '';
    const x = d.res.info;
    if (s.conflict || s.school && s.school !== x.school || s.district && s.district !== x.district)
      return '첨부 문서의 학교 또는 관할이 일치하지 않습니다.';
    const users = docs.filter(a=>a!==d && a.over[key]===s.id);
    if(['companion','plan'].includes(key)){
      const alt=key==='plan'?'companion':'plan';
      if(d.over[alt]===s.id)return '이미 연결한 편성표입니다.';
      if(docs.some(a=>a.over[alt]===s.id && a.over[alt+'School']!==schoolKey(d)))return '다른 학교에 연결된 편성표입니다.';
    }
    if (users.some(a=>a.over[key+'School']!==schoolKey(d))) return '다른 학교에 연결된 자료입니다.';
    if (users.length && ['lesson','checklist'].includes(key)) return '다른 신청서에 연결된 서류입니다.';
    const title = s.doc?.title2;
    return key==='lesson' && title && Policy.nameKey(title)!==Policy.nameKey(x.name) ? '세부 계획안의 제목이 다릅니다.' : '';
  }
  function linked(d,key) {
    const s=source(d,key);
    return s && schoolKey(d) && d.over[key+'School']===schoolKey(d) && !conflict(d,s,key) ? s : null;
  }
  function assembled(d) {
    const lesson = linked(d,'lesson')?.doc, check = linked(d,'checklist')?.doc;
    const merged = {...d.doc};
    if (lesson) {
      for (const k of ['unit','eval','system','needText','standards','codeCandidates','title2','courseSections']) {
        if (lesson[k] != null && (!Array.isArray(lesson[k]) || lesson[k].length) && (k !== 'unit' || lesson.unit?.rows?.length)) merged[k] = lesson[k];
      }
      merged.L = {tables:[...d.doc.L.tables,...lesson.L.tables], paras:[...d.doc.L.paras,...lesson.L.paras],text:[d.doc.L.text,lesson.L.text].join('\n')};
    }
    if (check) merged.checklist = check.checklist;
    return merged;
  }
  function forgetImported(d) {
    const o = d.over;
    for (const [k,v] of Object.entries(o.imported || {})) if (o[k] === v) delete o[k];
    delete o.imported;
    delete o.summaryProof;
  }
  function change(d, key, value) {
    const o = d.over;
    const meta = ['reviewer','reviewDate','round','team','deadline'].includes(key);
    if (o.checked?.length && !meta && !['review','confirmed','summaryProof'].includes(key)) {
      const affected={plan:['h4'],companion:['h4'],lesson:['h0','h1','h2','h3'],material:['h6'],summary:['h4'],
        scale:['h3'],parts:['h4'],path:['h4'],pathBasis:['h4'],hours:['h0','h3','h4'],checklist:[]}[key];
      o.checked=affected?o.checked.filter(id=>!affected.includes(id)):[];
      Records.log(d,'검토 대상 변경 · 관련 항목 재확인');
    }
    if (!meta && key !== 'review' && o.review === '검토 완료') {
      o.review = '재검토';
      Records.log(d,'검토값 변경으로 재검토');
    }
    if (['school','district','year','kind','grades','semesters','name','book'].includes(key) && o.confirmed?.length) {
      delete o.confirmed;
      Records.log(d,'기본 정보 변경 · 절차와 서류 다시 확인');
      notify('기본 정보가 바뀌어 승인 절차와 제출 서류를 다시 확인해야 합니다.');
    }
    if (['school','district','year'].includes(key)) delete o.schoolProof;
    if (key === 'school') delete o.district;
    // 연결한 행에서 복사한 값은 다른 학교·신청서에 그대로 쓰지 않는다.
    if ((o.imported || o.summaryProof) && ['school', 'district', 'year', 'grades', 'semesters', 'kind', 'name', 'summary'].includes(key)) {
      forgetImported(d);
    }
    if (value === undefined) delete o[key]; else o[key] = value;
    if (meta || key === 'review') {
      if (key === 'review' && !o.reviewDate) o.reviewDate = new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
      Records.log(d,(meta ? '담당 정보 변경' : Flow.progress(d)) + (o.reviewDate ? ' · 검토일 '+o.reviewDate : ''));
    }
    recheck(d);
  }
  function revert(d,key) {
    const o=d.over;
    if (key==='kind') {
      delete o.book; delete o.confirmed; delete o.summary; delete o.materialUse;
    }
    change(d,key,undefined);
  }
  function check(d, family) {
    const extra = [];
    for (const key of Records.links) {
      const s = linked(d, key);
      if (!s && d.over[key]) extra.push({ level:'hold', area:'자료 대조', id:key+'Changed',
        title: ({companion:'학년군 대조표',plan:'편성표',summary:'취합표',lesson:'세부 지도계획',checklist:'체크리스트',material:'교수·학습자료'})[key] + ' · 대조 자료를 다시 선택하세요.',
        detail: source(d,key) && conflict(d,source(d,key),key) || '학교 정보나 연결 원본이 변경되었습니다.' });
      if (key==='companion')continue;
      if (s?.type === 'hwp') {
        if (s.conflict || s.school && s.school !== d.res.info.school || s.district && s.district !== d.res.info.district) {
          extra.push({ level: 'hold', area: '자료 대조', id: 'otherSchool', title: '별도 편성표의 학교명이나 관할이 일치하지 않습니다.' });
          continue;
        }
        const result = Rules.check({ ...d.doc, schedule: s.schedule, L:{...d.doc.L,paras:[...d.doc.L.paras,...s.doc.L.paras]} }, d.over);
        for (const item of result.items.filter((i) => i.area === '교육과정 편성표')) extra.push({ ...item, where: s.file + ' ' + (item.where || '') });
      } else if (s && (key === 'plan' || key === 'summary')) extra.push(...Sheets.compare(s, d.res.info, family.map((x) => x.res.info), d.over));
    }
    if (d.over.parts) {
      const parts = Sheets.parseParts(d.over.parts);
      const total = parts?.reduce((a, p) => a + p[1], 0);
      if (!parts || total !== d.res.info.hours) extra.push({ level: 'hold', area: '취합', id: 'parts', title: parts ? `확보 시수 합계 ${total}시간이 운영 시수와 다릅니다` : '확보 시수 형식을 확인하세요', how: '국어 10, 사회 10, 창체 9 형식으로 최대 10쌍을 입력하세요.' });
    }
    const x=d.res.info;
    const given=Sheets.parseParts(d.over.parts);
    const raw=Sheets.parseParts(Sheets.suggestedParts(d.doc.form1,x.hours));
    if (given?.length && raw?.length && Sheets.distribute(raw)!==Sheets.distribute(given)) extra.push({
      id:'partSources', level:'hold', area:'취합', title:'원문과 교과별 확보 시수가 다릅니다',
      detail:'기타 특이사항 ' + Sheets.distribute(raw) + ' / 입력 ' + Sheets.distribute(given)});
    if (given?.length) {
      const side=linked(d,'plan');
      for (const [ref,table] of [['신청서 편성표',d.doc.schedule],[side?.file,side?.schedule]]) {
        const parts=Sheets.reductions(table,x);
        if (parts && Sheets.distribute(parts)!==Sheets.distribute(given)) extra.push({
          id:'scheduleSources',level:'hold',area:'취합',title:'한글 편성표의 감축 교과와 확보 시수가 다릅니다',
          detail:ref+' '+Sheets.distribute(parts)+' / 입력 '+Sheets.distribute(given),where:ref});
      }
    }
    if (x.grade && x.grade <= 4 && (x.subjects?.includes('실과') || given?.some(([name])=>name==='실과'))) extra.push({
      id:'gradeSubject',level:'hold',area:'취합',title:'3~4학년 실과 편성과 확보 시수를 확인하세요.'});
    if (d.res.info.kind === 'new' && d.over.materialUse && d.over.book &&
        d.over.materialUse.startsWith('(2안)') !== ['develop', 'market'].includes(d.over.book)) {
      extra.push({ level: 'check', area: '취합', id: 'bookUse', title: '교과용도서 활용 방안과 인정도서 신청 구분을 함께 확인하세요.' });
    }
    return extra;
  }
  function fields(d) {
    const x = d.res.info, o = d.over, activity = x.kind === 'activity';
    const set = (k, v) => change(d, k, v);
    const basic = [
      choice('교육지원청', x.district, [['', '관할 선택'], ...offices], (v) => set('district', v || null)),
      choice('신청 구분', x.kind, Object.entries(Policy.kinds), (v) => {
        delete o.materialUse; delete o.book; delete o.confirmed; delete o.summary; set('kind', v);
      }),
      choice('검토 상태', o.review, [['', '검토 중'], ...opts(['자료 보완 요청', '재검토', '검토 완료'])], (v) => set('review', v))];
    const complete = basic[2].querySelector('option[value="검토 완료"]');
    complete.disabled = Flow.blocked(d);
    if (complete.disabled) complete.title = '기본 정보와 판정 보류 사유를 먼저 확인하세요.';
    const link = (key, title, choices) => {
      const current = linked(d, key), stale = !current && o[key];
      const options = [['', '연결 안 함'], ...choices.map((s) => [s.id, s.file + ' · ' + s.name])];
      if (stale) options.unshift(['stale', '다시 선택하세요']);
      const result = choice(title, stale ? 'stale' : current?.id, options, (v) => {
        if (v === 'stale') return;
        const s = choices.find(t=>t.id===+v);
        const previous = () => { result.querySelector('select').value = stale ? 'stale' : current?.id || ''; };
        if (s && conflict(d,s,key)) { previous(); return notify(conflict(d,s,key)); }
        if (s && key !== 'summary' && !s.school && !docs.some(a=>a.over[key]===s.id && linked(a,key))) {
          if (!confirm(s.file + ' · ' + s.name + '\n학교명이 확인되지 않았습니다. ' + x.district + ' ' + x.school + ' ' + x.year + '학년도 자료가 맞습니까?')) return previous();
        }
        o[key + 'School'] = schoolKey(d);
        set(key, +v || null);
      }, !schoolKey(d));
      const candidates = choices.filter(s=>!conflict(d,s,key) &&
        (s.school===x.school || s.file.includes(x.school) || (s.type==='summary' && Sheets.counterpart(s,x).length===1) ||
          (s.type==='plan' && Sheets.byTerm(s,x)?.activities.some(a=>Policy.nameKey(a.name)===Policy.nameKey(x.name))) ||
          (s.doc?.title2 && Policy.nameKey(s.doc.title2)===Policy.nameKey(x.name))));
      if (!current && schoolKey(d) && candidates.length === 1) {
        const pick = candidates[0];
        result.append(el('small', {className:'suggest'}, '연결 후보 · ' + pick.file + ' / ' + pick.name));
      }
      return result;
    };
    const input=(label,key,placeholder)=>el('label',{},label,el('input',{type:'text',maxLength:200,value:o[key]||'',placeholder,
      'aria-label':label,on:{change:e=>set(key,e.target.value.trim())}}));
    const usage = activity ? ['교과서 없이 교수.학습 자료 활용'] : ['(1안) 기존 개발 도서', '(2안) 고시 외 교과목 인정도서', '(3안) 교과서 없이 교수.학습 자료 활용'];
    const sources = panel('자료 대조 및 취합 정보',
      hint('학교와 관할, 운영 학년도를 확인한 뒤 이 신청서에 해당하는 자료만 고르세요. 학교명 없는 자료는 원본과 소속을 확인해야 합니다. 연결한 서류를 우선 점검합니다.'),
      el('div', { className: 'fields extra' },
        link('plan', '별도 편성표', sheets.filter((s) => ['plan','hwp'].includes(s.type))),
        link('companion','학년군 대조표 (전년·후속 계획)',sheets.filter(s=>['plan','hwp'].includes(s.type))),
        choice('미연결 편성표 상태',o.planState,[['','미확인'],...opts(['미제출','형식 미인식'])],v=>set('planState',v)),
        choice('성취수준 단계',o.scale,[['','문서에서 확인'],['ABC','A·B·C 확인'],['상중하','상·중·하 확인'],['?','적용 양식 미확인']],v=>set('scale',v)),
        link('summary', '대조할 취합표', sheets.filter((s) => s.type === 'summary' && s.course !== activity)),
        ...['lesson','checklist','material'].filter(k=>sheets.some(s=>s.type===k) || o[k]).map(k=>link(k,({lesson:'세부 지도계획·교육과정',checklist:'개설 체크리스트',material:'교수·학습자료'})[k],sheets.filter(s=>s.type===k))),
        input('선택 이수 경로','path','공통은 빈칸, 미상은 ?, 선택은 경로명'),
        input('경로 확인 근거','pathBasis','원본의 선택 조건 또는 회신'),
        choice('설립 구분', x.establishment, [['', '구분 선택'], ...opts(['공립', '사립', '국립', '기관'])], (v) => set('establishment', v)),
        choice('교과용도서 활용 방안', o.materialUse, [['', '방안 선택'], ...opts(usage)], (v) => set('materialUse', v)),
        el('label', { className: 'widefield' }, '확보 시수 (교과·창체별 최대 10쌍)', el('input', { type: 'text', value: o.parts || '', placeholder: '국어 10, 사회 10, 창체 9', on: { change: (e) => set('parts', e.target.value.trim()) } }))),
      hint('기본 정보, 설립 구분, 활용 방안, 확보 시수가 없거나 합계가 다르면 검토 내역에만 남습니다.'));
    const bundle = assembled(d);
    const present = [['신청서',d.doc.form1],['세부 계획',bundle.unit?.rows?.length || bundle.system],['편성표',d.doc.schedule || linked(d,'plan')],['체크리스트',bundle.checklist],['교수·학습자료',linked(d,'material')]];
    sources.querySelector('.fields').before(el('div',{className:'row bundle'},present.map(([name,found])=>el('span',{className:'tag '+(found?'t-pass':'t-human')},name+(found?' ✓':' 미확인')))));
    if (o.imported) sources.append(hint('취합 정보 출처 · ' + (linked(d,'summary')?.file || '재연결 필요') + ' · 원본 연결을 해제하면 가져온 값도 해제됩니다.'));
    const partInput = sources.querySelector('.widefield input');
    const total = el('div', { className: 'partTotal', role: 'status' });
    function sumParts() {
      const parts = Sheets.parseParts(partInput.value);
      const value = parts?.reduce((a, p) => a + p[1], 0);
      const diff = x.hours - value;
      total.textContent = !parts ? '교과와 숫자를 쉼표로 구분해 주세요.' :
        '확보 ' + value + '시간' + (!x.hours ? ' · 운영 시수 미확인' : ' / 운영 ' + x.hours + '시간 · ' + (diff ? Math.abs(diff) + (diff > 0 ? '시간 부족' : '시간 초과') : '시수계 일치'));
      const raw=Sheets.parseParts(Sheets.suggestedParts(d.doc.form1,x.hours));
      const conflict=parts && raw?.length && Sheets.distribute(parts)!==Sheets.distribute(raw);
      if (conflict) total.textContent+=' · 원문 교과별 배분 불일치';
      total.classList.toggle('matched', !!x.hours && diff === 0 && !conflict);
    }
    partInput.addEventListener('input', sumParts);
    sumParts();
    sources.querySelector('.fields').after(total);
    const suggestion = Sheets.suggestedParts(d.doc.form1, x.hours);
    if (suggestion && !o.parts) sources.append(button('기타 특이사항에서 가져오기 · ' + suggestion, () => set('parts', suggestion)));
    const s = linked(d, 'summary'), rows = s && Sheets.counterpart(s, x);
    const proof = rows?.length===1 && Sheets.rowProof(s,x,rows[0]);
    if (proof && proof!==o.summaryProof) {
      const r = rows[0];
      const text = [s.file,s.name,r.row+'행',r.district,r.school,r.year+'학년도',r.grade+'학년 '+r.sem+'학기',r.name,r.hours+'시간'].join(' · ');
      sources.append(el('div',{className:'rowCheck'},el('strong',{},'명단 외 학교 대조 후보'),hint(text),
        button('이 행을 직접 확인',()=>{
          if (confirm(text+'\n이 신청서와 같은 학교와 활동·과목이 맞습니까?')) set('summaryProof',proof);
        })));
    } else if (rows?.length === 1 && !rows[0].issues.length && rows[0].hours===x.hours) {
      const r = rows[0];
      sources.append(button(r.row + '행의 취합 정보 가져오기', () => {
        if ((o.parts || x.establishment || o.materialUse) && !confirm('현재 설립 구분과 확보 시수, 교재 활용 방안을 선택한 행의 값으로 바꾸시겠습니까?')) return;
        o.parts = r.parts.map((p) => p.join(' ')).join(', ');
        o.establishment = r.establishment;
        const materialUse = usage.find((v) => Extract.nos(v) === Extract.nos(r.material)) || '';
        o.imported = { parts: o.parts, establishment: o.establishment, materialUse };
        set('materialUse', materialUse);
      }));
    }
    const steps = Sheets.tasks(d), done = o.confirmed || [];
    const manual = panel(`승인 절차·제출 서류 (${steps.filter((t) => done.includes(t)).length}/${steps.length})`,
      hint('담당자가 직접 확인하는 항목입니다. 창을 닫기 전에 필요한 검토 기록을 저장하세요.'));
    if (x.kind === 'new') {
      manual.append(choice('인정도서 신청', o.book, [['', '선택하세요'], ['none', '미개발·신청 없음'], ['develop', '신규 개발'], ['market', '시중 유통 도서 인정 신청']], (v) => set('book', v)),
        hint('과목 신설은 학교에서 2026년 9월 11일까지, 교육지원청에서 9월 30일까지 신청합니다. 전국 과목명 중복은 에듀넷에서 직접 확인하세요.'));
      if (['develop', 'market'].includes(o.book)) manual.append(hint('과목 신설 승인 후 인정도서 심의를 신청합니다. 붙임2 신청 기간 표는 2026년 9월, 유의 사항은 11월 30일을 안내합니다. 실제 기한을 담당 부서에 확인하세요. 출판 약정서와 저작권 준수 서약서는 각 1부입니다.'));
    } else {
      if (activity) manual.append(hint('활동 체크리스트는 도교육청 지침의 서식6, 여수교육지원청 안내의 서식3입니다.'));
      manual.append(hint('2026년 10~12월 필수 컨설팅을 거쳐 개설 결과를 학교에서 2027년 2월 12일까지, 교육지원청에서 2월 19일까지 제출합니다.'));
    }
    manual.append(hint(Rules.BASIS.max+' · 개설 수와 실제 등록 가능 여부를 각각 확인하세요.'));
    const after = Policy.stages(x.kind,o.book).after;
    const checks = (list,follow) => el('div',{className:'checks '+(follow?'follow':'before')},list.map(t=>
      el('label',{},el('input',{type:'checkbox',checked:done.includes(t),on:{change:e=>{
        const next = e.target.checked ? [...done,t] : done.filter(v=>v!==t);
        if (!follow) return set('confirmed',next);
        // 사후 기록만 변경해도 검토 완료가 풀리면 결과 제출을 기록할 수 없다.
        o.confirmed=next;
        Records.log(d,t+(e.target.checked?' 기록':' 기록 해제'));
        recheck(d);
      }}}),t)));
    manual.append(el('h4',{},'제출 전 확인'),checks(steps,false),
      el('h4',{},'제출 및 후속 기록 · '+after.filter(t=>done.includes(t)).length+'/'+after.length),
      hint('실제로 처리한 뒤 체크하세요. 아래 항목은 양식 작성과 학교의 제출 준비 판정에서 제외됩니다.'),checks(after,true));
    const meta = (title,k,type,props) => el('label',{},title,el('input',{type,value:o[k] || '',...props,
      'aria-label':title, on:{change:e=>{
        const field=e.target;
        if (!field.checkValidity() || k==='round' && field.value && !/^[1-9][0-9]?$/.test(field.value)) {
          field.value=o[k] || ''; return notify(title+' 입력값을 확인하세요.');
        }
        set(k,field.value.trim());
      }}}));
    const record=panel('검토 이력 · '+Flow.assignee(d),
      el('div',{className:'fields extra'},meta('담당자','reviewer','text',{maxLength:60,autocomplete:'off'}),
        meta('담당 팀','team','text',{maxLength:60}),meta('검토 기한','deadline','date',{}),meta('검토일','reviewDate','date',{max:'9999-12-31'}),meta('검토 차수','round','number',{min:1,max:99})),
      hint('담당 정보와 검토 상태 변경을 최근 100건까지 기록합니다.'),
      el('ol',{className:'auditTrail'},(o.logs || []).slice().reverse().map(text=>el('li',{},text))));
    for (const [node, key] of [[sources, 'sources'], [manual, 'manual'], [record,'record']]) {
      // toggle 이벤트가 오기 전에 입력으로 화면이 다시 그려질 수 있다.
      node.dataset.panel = d.id + '-' + key;
      const previous = $('#detail [data-panel="' + node.dataset.panel + '"]');
      node.open = previous ? previous.open : !!d[key];
      node.classList.add(key);
      node.ontoggle = () => { if (node.isConnected) d[key] = node.open; };
    }
    return { basic, sources, manual, record };
  }
  return { revert, assembled, forgetImported, evidence, check, fields, linked, change };
}
