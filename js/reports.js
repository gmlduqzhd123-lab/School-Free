'use strict';
// 대조 근거, 취합 미리보기 및 인쇄. 다운로드 직전에 미리 본 신청서 목록을 그대로 사용한다.
function createReports({ el, docs, say }) {
  const dialog = document.querySelector('#modal'), printArea = document.querySelector('#printReport');
  const button = (name, click, className = '') => el('button', { type: 'button', className, on: { click } }, name);
  const hint = (text) => el('p', { className: 'hint' }, text);
  const close = () => dialog.close();
  dialog.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } });
  function show(title, ...kids) {
    dialog.replaceChildren(el('div', { className: 'dialogHead' }, el('h2', { id: 'modalTitle' }, title), button('닫기', close)), ...kids.flat().filter(Boolean));
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop=0;
  }
  dialog.addEventListener('close', () => { if (!dialog.open) dialog.replaceChildren(); });
  function download(blob, filename) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }
  function table(heads, rows) {
    return el('table', {}, el('thead', {}, el('tr', {}, heads.map((h) => el('th', { scope: 'col' }, h)))),
      el('tbody', {}, rows.map((row) => el('tr', {}, row.map((c,i) => el('td', { 'data-label':heads[i] }, c ?? '—'))))));
  }
  const schoolName = (d) => [d.res.info.district, d.res.info.school || '학교 미확인', !Flow.key(d) && d.file].filter(Boolean).join(' ');
  const termName = (x) => (x.grade || '?') + '학년 ' + (x.sem || '?') + '학기';
  const reviewHeads=['학교','학년·학기','유형','항목 ID','항목','관측값','위치','근거','처리 상태','조치','담당자','팀','협의','기한',
    '신청명','자동 점검','확인 근거','질의','회신 근거','결론','처리일','내부 메모','규칙','공동 범위','관할'];
  function decisions(list){
    const rows=[],shared=new Set();
    for(const d of list){
      const items=d.items.filter(i=>i.id!=='blocking');
      Sheets.internalRows(d).forEach((row,j)=>{
        const i=items[j], m=Sheets.mark(d,i), a=m?.decision;
        const scope=i.scope && [i.scope,i.id].join('|');
        // 공통 수치는 한 번만 세고 개별 확인·메모가 있으면 해당 신청의 기록도 보존한다.
        if(scope && shared.has(scope) && !m?.memo)return;
        if(scope)shared.add(scope);
        rows.push([...row,d.res.info.name,({pass:'통과',fix:'수정 필요',check:'확인 필요',human:'직접 확인',unread:'읽지 못함',hold:'판정 보류'})[i.level],
          a?.basis,a?.query,a?.reply,a?.result,a?.date,m?.memo,i.rule,scope?'같은 학기':'',d.res.info.district]);
      });
    }
    return rows;
  }
  function printMeeting(list, description) {
    printArea.replaceChildren(el('h1', {}, '학교자율시간 협의회 검토 종합표'),
      el('p', {}, description + ' · 총 ' + list.length + '건 · ' + new Date().toLocaleDateString('ko-KR')),
      el('p',{},Flow.summary(list)+(docs.agenda?.meeting?' · 최종 협의 '+docs.agenda.meeting.replace('T',' '):'')),hint('시수 판정은 학교 전체 기준입니다. 범위 밖 자료가 있으면 별도 소계를 표시합니다. 자료 없음은 미운영을 뜻하지 않습니다.'));
    for (const group of Flow.groups(list)) {
      const x = group[0].res.info, full = Flow.full(docs,group);
      const hours = [3, 4, 5, 6].map((g) => [g + '학년', Rules.STD.weekHours[g] + '시간',
        ...[1, 2].map((s) => {
          const term = Flow.scopedTerm(group,full,g,s);
          const detail=term.paths?.some(p=>p.path)?term.paths.map(p=>p.path+' '+p.total+'시간').join(' / '):term.total == null ? term.text : term.total + '시간 · ' + term.text;
          return [detail,term.note].filter(Boolean).join(' / ');
        })]);
      const detail = group.map((d) => {
        const i = d.res.info;
        const issues = Sheets.readiness(d);
        return [termName(i), i.name || d.file, i.hours, Flow.state(d)[0], Flow.progress(d)+' · '+Flow.assignee(d), issues.why.join(', ') || (issues.submit ? '제출 준비 완료':'검토용 가능')];
      });
      const levels = { hold: '판정 보류', fix: '수정 필요', unread: '읽지 못함', check: '확인 필요' };
      const concerns = group.map((d) => d.items.filter((i) => levels[i.level]).map((i) => '[' + levels[i.level] + '] ' + i.title));
      const shared = group.length > 1 ? concerns[0].filter((t) => concerns.every((c) => c.includes(t))) : [];
      const bullets = (title, items) => el('div', {}, el('h3', {}, title), el('ul', {}, items.map((t) => el('li', {}, t))));
      const article = el('article', {}, el('h2', {}, schoolName(group[0]) + ' · ' + (x.year ? x.year + '학년도' : '연도 미확인')),
        table(['학년', '학기 기준', '1학기', '2학기'], hours),
        table(['학년·학기', '활동·과목', '시수', '자동 판정', '검토 상태', '취합 여부·제외 사유'], detail),
        shared.length > 0 && bullets('공통 확인 사항', shared));
      group.forEach((d, j) => {
        const items = concerns[j].filter((i) => !shared.includes(i));
        if (items.length) article.append(bullets(termName(d.res.info) + ' · ' + (d.res.info.name || d.file), items));
      });
      const reviewRows=decisions(group).filter(row=>row[15]!=='통과' && row[15]!=='직접 확인' || row[8]!=='미확인');
      if(reviewRows.length)article.append(el('h3',{},'항목별 검토 기록 · 내부용'),
        table(['학년·유형','항목·관측','근거·위치','처리·협의','조치·담당'],reviewRows.map(r=>[
          [r[1],r[2],r[14]].join(' '),[r[4],r[5]].filter(Boolean).join(' · '),[r[7],r[6]].filter(Boolean).join(' · '),
          [r[15],r[8],r[12],r[16],r[18],r[19],r[20]].filter(Boolean).join(' · '),
          [r[9],r[10],r[11],r[13]].filter(Boolean).join(' · ')])));
      printArea.append(article);
    }
    document.body.classList.add('meeting-print');
    try { window.print(); } finally {
      document.body.classList.remove('meeting-print');
      printArea.replaceChildren();
    }
  }
  function outsideSelection(list, shown, range) {
    if (range !== 'selected') return '';
    const outside = list.filter(d => !shown.includes(d));
    return outside.length ? '필터 밖 ' + outside.length + '건도 선택했습니다. ' +
      [...new Set(outside.map(schoolName))].join(', ') : '';
  }
  function official(body, list, course, warning, draft = false) {
    const statusFor = d => Sheets.readiness(d);
    const eligible = list.filter(d => draft ? statusFor(d).ready : statusFor(d).submit);
    if (draft && !eligible.some(d=>!statusFor(d).submit)) return;
    const partial = eligible.some(d=>Sheets.scopeNote(d,eligible));
    const title = course ? '붙임3' : '붙임4';
    const panel = el('details', {className:'panel '+(draft?'draftForm':'official')},
      el('summary', {}, title + (draft?' 작성용 초안 · ':' 공식 양식 채우기 · ') + eligible.length + '건'),
      hint(draft ? '검토용 취합이 가능한 건으로 작성합니다. 제출 전 확인이 남은 초안은 배부하지 마세요.' :
        '검토 완료, 제출 전 절차 확인, 자동 지적 해소를 모두 충족한 건을 반영합니다. 제출·후속 기록은 나중에 입력하세요.'));
    if (draft) panel.append(el('ul',{},eligible.filter(d=>!statusFor(d).submit).map(d=>
      el('li',{},schoolName(d)+' · '+d.res.info.name+' — '+statusFor(d).reasons.join(', ')))));
    const skipped = list.filter(d=>!eligible.includes(d));
    if (skipped.length) panel.append(el('ul',{}, skipped.map(d=>el('li',{},schoolName(d)+' · '+(d.res.info.name || d.file)+' — '+Sheets.readiness(d).reasons.join(', ')))));
    if (eligible.length) {
      const input = el('input', {type:'file', accept:'.xlsx', 'aria-label':title + (draft?' 초안 작성용 원본':' 최종 원본')});
      const status = el('p',{role:'status',className:'hint'});
      const action = button(draft?'검토 초안 ZIP 받기':'학교·관할별 ZIP 받기', async () => {
        if (draft && !confirm('제출 준비 전 자료가 포함된 검토용 초안입니다. 작성할까요?')) return;
        if (warning && !confirm(warning + '\n이 범위로 작성할까요?')) return;
        if (partial && !confirm('같은 학기 신청서의 일부만 작성됩니다. 다른 범위나 붙임의 제출 대상도 확인했습니까?')) return;
        action.disabled = true;
        status.className = 'hint';
        try {
          const zip = await Templates.generate(input.files[0],eligible,course, n => {
            status.textContent = '양식 작성 중 · '+n+'번째 파일';
            return panel.isConnected && dialog.open;
          },draft);
          if (zip && panel.isConnected && dialog.open) {
            download(zip,(draft?'검토초안_':'')+Rules.STD.year+'_'+title+'_학교및관할별.zip');
            status.textContent = '저장 요청 완료 · 필요한 폴더에서 해당 학교 또는 관할 파일만 꺼내 확인하세요.';
          }
        } catch(e) { status.className='bad'; status.textContent = e.message; }
        finally { action.disabled = false; }
      });
      panel.append(hint('교육청이 배부한 2027학년도 '+title+' 최종 원본을 선택하세요. 예시 행을 비우고 학교별 8건, 교육지원청별 '+(course?48:132)+'건 단위로 나눕니다. 각 파일의 해당 탭만 채웁니다.'),
        !course && hint('교육지원청용의 구 표제(2024년)는 비웁니다. 학기 합계가 맞아도 원본 수식에서 한 행이 29시간 미만이면 ‘점검필요’로 표시됩니다.'),
        hint('현재 범위만 반영됩니다. 명단 외 학교와 수식·유효성 검사를 확인하세요. '+(course?'':'붙임4의 행별 29시간 미만 수식은 학기 합계가 맞아도 분할 활동을 표시할 수 있습니다.')),
        el('div',{className:'row'},input,action),status);
    }
    body.append(panel);
  }
  function preview({ course, shown, selected, direct, filters, office, current }) {
    const meeting = course == null;
    const title = meeting ? '협의회 종합표' : course ? '붙임3 과목 취합' : '붙임4 활동 취합';
    const ranges = el('div', { className: 'ranges', role: 'group', 'aria-label': '내보낼 범위' });
    const body = el('div', { className: 'previewBody' }), actions = el('div', { className: 'modalActions' });
    const filter = [filters.team, filters.district, filters.grade && filters.grade + '학년', filters.status, filters.query].filter(Boolean).join(' · ');
    const names = { filtered: '현재 필터', selected: '직접 선택', school: '현재 학교', all: '전체 신청서' };
    const scope = (range) => range === 'school' ?
      docs.filter((d) => Flow.key(d) && Flow.key(d) === Flow.key(current) && (meeting || (d.res.info.kind !== 'activity') === course)) :
      Flow.scope(docs, shown, selected, range, course);
    function display(range) {
      const list = scope(range), report = meeting ? null : Sheets.report(list, course);
      for (const b of ranges.children) b.setAttribute('aria-pressed', String(b.value === range));
      const districts = [...new Set(list.map((d) => d.res.info.district || '관할 미확인'))];
      const warning = outsideSelection(list,shown,range);
      const description = [names[range], range === 'filtered' && filter,
        districts.length && districts.join('·')].filter(Boolean).join(' / ');
      const count = report ? '취합 ' + report.count + '건 · 제외 ' + report.skipped + '건' : '인쇄 대상 ' + list.length + '건';
      body.replaceChildren(el('h3', {}, count), hint(description));
      if (warning) body.append(el('p',{className:'multi'},warning));
      if (districts.length > 1) body.append(el('p', { className: 'multi' }, '여러 관할이 포함되어 있습니다. 배부 전에 대상 학교를 확인하세요.'));
      if (list.length) {
        body.append(hint(Flow.summary(list)));
        const partial = Flow.groups(list).some(g=>Flow.full(docs,g).length>g.length);
        if (partial) body.append(hint('현재 학교의 일부 신청서가 범위 밖에 있습니다. 학기 판정은 학교 전체 기준이며 대상 목록에 표시된 신청서만 내보냅니다.'));
        const rows = list.map((d) => {
          const x = d.res.info, r = Sheets.readiness(d);
          const note = meeting ? Flow.state(d)[0] + ' · ' + Flow.progress(d) : r.ready ?
            '포함' + (r.issues.length ? ' · 검토 필요' : '') : '제외 · ' + r.why.join(', ');
          return [schoolName(d), (x.name || d.file) + ' · ' + termName(x), x.hours, [note,!meeting && Sheets.scopeNote(d,list)].filter(Boolean).join(' / ')];
        });
        body.append(el('div', { className: 'scroll', tabIndex: 0 },
          table(['관할·학교', '신청서', '시수', meeting ? '상태' : '취합 결과'], rows)));
      } else body.append(hint('대상 신청서가 없습니다. 필터나 선택 범위를 확인하세요.'));
      body.append(hint(meeting ? '인쇄 창에서 PDF로 저장할 수 있습니다. 종합표에는 자동 점검 결과와 검토 상태가 표시됩니다.' :
        report.count ? '학교용·교육지원청용은 포함 건만 담습니다. 검토 내역에는 위 범위의 제외 건과 사유도 담습니다. 제출용은 준비 완료 건만 반영합니다. 작성용 초안은 별도로 구분됩니다.' :
          '취합 가능한 행이 없어 검토 내역만 받을 수 있습니다.'));
      if (!meeting && list.length) {
        official(body,list,course,warning);
        official(body,list,course,warning,true);
      }
      const action = button(meeting ? '종합표 인쇄 / PDF 저장' : report.count ? report.count + '건 검토용 엑셀 받기' : '검토 내역만 받기', () => {
        if (warning && !confirm(warning + '\n이 범위로 내보낼까요?')) return;
        try {
          if (meeting) {
            close();
            printMeeting(list, description);
          } else {
            const book = report.count ? report.sheets : [report.sheets[2]];
            const suffix = report.count ? '_취합검토용' : '_검토내역';
            download(Xlsx.write(book), Rules.STD.year + '_' + (course ? '붙임3_과목' : '붙임4_활동') + '_' + names[range] + suffix + '.xlsx');
            close();
            say(description + ' · ' + count + ' · 검토 내역을 확인하세요.');
          }
        } catch { body.append(el('p', { role: 'alert', className: 'bad' }, '내보내지 못했습니다. 대상과 입력값을 확인한 뒤 다시 시도하세요.')); }
      }, 'main');
      action.disabled = !list.length;
      actions.replaceChildren(button('돌아가기', close), action);
      if(meeting && list.length) {
        const internal=button('내부 검토표 엑셀',()=>{
          if(warning && !confirm(warning+'\n이 범위로 내보낼까요?'))return;
          const book={name:'협의회 내부용',header:1,widths:reviewHeads.map((h,n)=>[4,5,6,7,9,16,17,18,19,21].includes(n)?44:18),
            rows:[reviewHeads,...decisions(list)]};
          download(Xlsx.write([book]),Rules.STD.year+'_협의회_내부용.xlsx');
          close();
        });
        internal.id='internalSheet';
        actions.insertBefore(internal,action);
      }
    }
    const rangesToUse = ['filtered', ...(office ? ['selected'] : []), ...(current && Flow.key(current) ? ['school'] : []), 'all'];
    for (const key of rangesToUse) {
      const btn = button(names[key] + ' ' + scope(key).length + '건', () => display(key));
      btn.value = key;
      ranges.append(btn);
    }
    display(office && direct ? 'selected' : 'filtered');
    show(title + ' · 대상 확인', ranges, body, actions);
  }

  // 판정에 사용한 텍스트를 원본 행 단위로 탐색한다. 읽지 못한 위치를 특정하지 않는다.
  function original(d, item, sheet, ref) {
    const raw = [], lookup = (s) => Extract.dots(s).toLowerCase();
    const push = (where, text) => {
      const value = Extract.flat(text);
      if (value) raw.push({ where, value, normalized: lookup(value) });
    };
    if (sheet?.type === 'plan') {
      for (const t of sheet.terms) push(t.col + '열', [t.year + '학년도', termName(t), '자율시간 ' + t.hours, ...t.activities.map((a) => [a.addr, a.host, a.name, a.hours].join(' '))].join(' · '));
      for (const r of sheet.rows) push(r.row + '행', r.host + ' ' + r.name + ' 합계 ' + r.sum);
    } else if (sheet?.type === 'summary') {
      for (const r of sheet.rows) push(r.row + '행', [r.district, r.school, r.name, termName(r), ...r.parts.flat()].join(' '));
    } else {
      const rawDoc = sheet?.doc || d.doc;
      if (sheet?.doc && d && (item?.id==='total' || item?.kids?.some(k=>k.id==='total'))) {
        const table = d.doc.form1?.table;
        const label = table?.cells.find(c=>c.key==='운영시수');
        if (label) push(d.file+' · 신청서 '+(label.row+1)+'행',
          table.cells.filter(c=>c.row===label.row).map(c=>c.text).join(' | '));
      }
      const tables = rawDoc.L.tables;
      for (const [j, t] of tables.entries()) {
        const rows = new Map();
        for (const c of t.cells) {
          if (!rows.has(c.row)) rows.set(c.row, []);
          if (c.text.trim()) rows.get(c.row).push(c.text);
        }
        for (const [i, cells] of rows) push('표 ' + (j + 1) + ' · ' + (i + 1) + '행', cells.join('  |  '));
      }
      for (const [j, p] of rawDoc.L.paras.entries()) if (!p.table) push('문단 ' + (j + 1), p.text);
    }
    const terms = { noSchool:'학교', school:'학교', noDistrict:'학교', noYear:'적용 기간', yearScope:'적용 기간',
      week:'운영 시수', xsum:'운영 시수', hours:'운영 시수', min:'운영 시수', split:'지도 대상', noTerm:'지도 대상',
      xname:'활동명', name:d?.res.info.kind==='activity'?'활동명':'과목명', teacher:'지도교사', matname:'교재/자료명',
      recv:'운영위원장', attach:'붙임', subject:'편성 교과', date:'년', grade:'지도 대상', sem:'학기' };
    const focus = item?.query || item?.code || Extract.codes(item?.title||'')[0]?.code || terms[item?.id] || (item?.id?.startsWith('f_') ? item.id.slice(2) : (item?.where || '').split(' > ').pop());
    // 실제 추출한 두 행을 함께 보여 준다. 별도 지도계획을 연결한 경우 출처도 구분한다.
    const mismatch = item?.id==='total' ? item : item?.kids?.find(k=>k.id==='total');
    const last = mismatch && (sheet?.doc || d.doc).unit?.rows.find(r=>r.lesson?.to===mismatch.alt);
    const important = [];
    if (mismatch) {
      // 표준 양식에서는 '지도 대상/학기'와 '운영 시수'가 같은 행에 있다.
      const form = raw.find(r=>r.value.split('|').some(c=>lookup(c)==='운영시수'));
      const row = last && raw.find(r=>r.value.split('|').some(c=>lookup(c)===lookup(last.lessonText)) &&
        (!last.topic || r.normalized.includes(lookup(last.topic))));
      if (form) important.push([form,d.doc.form1?.hoursText || '운영 시수']);
      if (row) important.push([row,last.lessonText]);
    } else if (focus) {
      const where=item?.where?.match(/표 \d+ · \d+행|문단 \d+/)?.[0];
      for (const r of raw) {
        if(r.where===where)important.unshift([r,focus]);
        else if(r.normalized.includes(lookup(focus)))important.push([r,focus]);
      }
    }
    const query = el('input', { type:'search', placeholder:'원문 전체에서 찾기', 'aria-label':'원문 검색' });
    const out = el('div', { className:'raw', tabIndex:0, 'aria-label':'원문 발췌' });
    const count = hint(''); count.setAttribute('role','status');
    function highlight(row, term) {
      const value = row.value, needle = lookup(term);
      if (!needle) return value;
      const offset=row.normalized.indexOf(needle);
      if (offset<0) return value;
      let start=0, end=0, length=0;
      for (;end<value.length && length<offset+needle.length;end++) {
        if (length===offset) start=end;
        length+=lookup(value[end]).length;
      }
      return [value.slice(0,start),el('mark',{},value.slice(start,end)),value.slice(end)];
    }
    const all = button('전체 보기',()=>{query.value='';search(false);});
    const match = button('관련 행',()=>{query.value='';search(true);});
    match.hidden=!important.length;
    function search(related=false) {
      const needle=lookup(query.value);
      const found=related && important.length ? important :
        raw.filter(r=>r.normalized.includes(needle)).map(r=>[r,query.value]);
      match.setAttribute('aria-pressed',String(related));
      all.setAttribute('aria-pressed',String(!needle && !related));
      count.textContent=(related?'관련 행 ':needle?'검색 결과 ':'전체 ')+found.length+'개 · 추출 순서와 원본 쪽 배치가 다를 수 있습니다.';
      out.replaceChildren(...found.map(([r,key])=>el('div',{className:key?'matched':''},
        el('b',{},r.where),el('p',{},highlight(r,key)))));
      if (!found.length) out.append(hint('검색 결과가 없습니다. 원본 파일에서 확인하세요.'));
      out.scrollTop=0;
    }
    query.oninput=()=>search();
    search(important.length>0);
    const filename=sheet ? sheet.file+' · '+sheet.name : d.file;
    const excerpt=el('section',{className:'excerpt'},
      el('div',{className:'sourceHead'},resultIcon('file',20),el('strong',{},'원문 발췌'),el('span',{},filename)),
      el('div',{className:'row sourceSearch'},query,match,all),count,out);
    show('원문과 근거',d && hint([d.res.info.school || '학교 미확인',d.res.info.name || d.file].join(' · ')),
      el('div',{className:'sourceGrid'+(ref?' split':'')},excerpt,ref));
    if (!ref) query.focus({preventScroll:true});
    else dialog.querySelector('.dialogHead button').focus({preventScroll:true});
  }
  return { preview, show, close, download, original, outsideSelection };
}
