// 교육지원청용 점검표. 문서별 결과와 의견을 같은 기록에서 읽고, 출력 직전에 범위를 다시 보여 준다.
const CheckView=(()=>{
  'use strict';
  const I=Inspection;
  const $=s=>document.querySelector(s);
  const labels={'○':'적정','△':'확인 중','×':'보완','':'미검토'};
  const eligible=list=>list.filter(d=>d.inspection);
  const status=d=>d.serialConflict?'교번 중복':I.serial(d)||'미지정';
  function summary(list){
    const groups=Flow.groups(eligible(list).sort(I.sorted));
    return groups.map(group=>{
      const first=group[0], x=first.res.info;
      const s=I.totals(group.flatMap(d=>d.inspection.rows));
      return {first,values:[status(first),x.district||'미확인',x.school||'미확인',group.length,
        s.yes,s.wait,s.fix,s.blank,s.percent+'%',s.done+'/'+s.total]};
    });
  }
  const columns=['교번','관할','학교','활동','○ 적정','△ 확인 중','× 보완','미검토','진행률','확정'];
  function board(el,list,select){
    const rows=summary(list);
    return el('div',{className:'evidenceTable sheetBoard',tabIndex:0,role:'region','aria-label':'활동 점검표 학교별 진행률'},
      el('table',{},el('caption',{},'활동 개설 점검표 · 범위 안 ○와 ×만 확정으로 집계'),
        el('thead',{},el('tr',{},columns.map(h=>el('th',{scope:'col'},h)))),
        el('tbody',{},rows.map(({first,values})=>el('tr',{},values.map((v,i)=>el('td',{},
          i===2?el('button',{type:'button',className:'link',on:{click:()=>select(first)}},v):v)))))));
  }
  function workbook(list){
    const docs=eligible(list).sort(I.sorted);
    const overview=[columns,...summary(docs).map(item=>item.values)];
    const details=[['교번','관할','학교','학년','학기','활동명','담당 팀','담당자','번호','평가 지표','확인 방식','관측값','결과','상태','협의','내부 메모','전달 문구','의견서','보완 요청서','근거 번호','기타 의견']];
    for(const d of docs){
      const x=d.res.info;
      for(const r of d.inspection.rows){
        const m=r.saved;
        details.push([status(d),x.district,x.school,x.grade,x.sem,x.name,d.over.team,d.over.reviewer,
          r.no,CheckForm.titles[r.no-1],r.mode,r.text.slice(0,32000),r.mark,r.stale?'재확인':labels[r.mark],
          m.joint||r.pending?'협의 중':'',m.memo,m.message,m.send?'선택':'',m.request?'선택':'',r.refs.join(' '),r.no===16?I.reportNote(d):'']);
      }
    }
    return Xlsx.write([{name:'학교별 진행',header:1,widths:[12,13,25,10,11,13,11,11,11,11],rows:overview},
      {name:'점검표 내부용',header:1,widths:[10,13,23,9,9,26,12,14,9,66,12,48,9,12,13,40,45,11,15,19,28],rows:details}]);
  }
  function create({el,button,docs,desk,review,committee,reports,notify,render,renderOpinion,openOpinion,touch,remember}){
    let active=false;
    const positions=new WeakMap();
    const hint=t=>el('p',{className:'hint'},t);
    const box=(t,n)=>el('label',{},t,n);
    const field=(label,props)=>el('input',{'aria-label':label,...props});
    const refresh=()=>{I.refresh(docs,review);touch();render();};
    function preview(d){
      const {shown,selected,direct}=desk.range();
      const scopes={current:[d],school:Flow.full(docs,[d]),filtered:shown,
        selected:docs.filter(v=>selected.has(v.id)),all:docs,fix:docs.filter(v=>v.inspection?.stats.fix)};
      const names={current:'현재 활동',school:'현재 학교',filtered:'현재 필터',selected:'직접 선택',all:'전체',fix:'전체 중 보완 활동'};
      const range=el('select',{'aria-label':'점검표 출력 범위'},Object.keys(scopes).map(k=>new Option(names[k]+' '+scopes[k].length+'건',k)));
      range.value=direct?'selected':'current';
      const type=el('select',{'aria-label':'점검표 출력 단계'},new Option('확정본','final'),new Option('검토용 초안','draft'));
      if(!scopes[range.value].some(v=>!I.exclusions(v,true)))type.value='draft';
      const view=el('div',{className:'sheetPreview'}),actions=el('div',{className:'modalActions'});
      function display(){
        const list=scopes[range.value].slice().sort(I.sorted), final=type.value==='final';
        const reasons=list.map(v=>I.exclusions(v,final));
        const included=list.filter((v,i)=>!reasons[i]);
        const choices=eligible(list);
        const models=included.map(v=>CheckPrint.model(v,final,eligible(Flow.full(docs,[v])).sort(I.sorted).indexOf(v)+1));
        const warning=reports.outsideSelection(list,shown,range.value);
        const sample=el('div',{className:'sheetSample',tabIndex:0});
        const select=el('select',{'aria-label':'미리 볼 활동'},models.map((m,i)=>new Option(m.filename,String(i))));
        const draw=()=>sample.replaceChildren(...(models.length?[CheckPrint.page(el,models[+select.value])]:[]));
        select.onchange=draw;
        const rows=list.map((v,i)=>{
          const x=v.res.info;
          return el('tr',{},[status(v),together([x.district,x.school]),x.name||v.file,
            v.inspection?v.inspection.stats.done+'/16':'—',reasons[i]||'포함'].map(text=>el('td',{},text)));
        });
        const error=el('p',{className:'bad',role:'alert'});
        view.replaceChildren(el('h3',{},'점검표 '+models.length+'장 · '+Flow.groups(included).length+'교 · 제외 '+(list.length-models.length)+'건'),
          hint(final?'16개 판정이 끝난 활동만 내보냅니다. 학교의 개설 승인은 별도입니다.':
            '미검토·확인 중인 항목도 포함하는 초안입니다. 학교 배부 전 모든 판정을 마쳐 주세요.'),
          hint('○ 적정 · △ 확인 중 · × 보완 · 공란 미검토. 학교별로 폴더를 나누고, 활동별로 한 장씩 만듭니다.'),
          ...(warning?[el('p',{className:'multi'},warning)]:[]),
          el('details',{className:'sheetTargets',open:!!reasons.some(Boolean)},el('summary',{},'대상과 제외 사유 '+list.length+'건'),
            el('div',{className:'evidenceTable'},el('table',{},el('thead',{},el('tr',{},['교번','학교','활동','확정','출력'].map(t=>el('th',{},t)))),el('tbody',{},rows)))),
          ...(models.length?[box('미리 보기',select),sample]:[hint('대상이 없습니다. 교번과 출력 단계, 선택 범위를 확인하세요.')]),error);
        const out=(label,id,fn,enabled=models.length)=>{
          const b=button(label,async()=>{
            if(warning && !confirm(warning+'\n지정한 범위로 내보낼까요?'))return;
            b.disabled=true;
            try{await fn();}catch(e){error.textContent='출력 오류 · '+e.message;}
            finally{b.disabled=false;}
          },id==='sheetZip'?'main':'');
          b.id=id;b.disabled=!enabled;return b;
        };
        const single=out('미리 본 HWPX','sheetSingle',async()=>{
          const m=models[+select.value];reports.download(await CheckPrint.hwpx(m),m.filename);
        });
        actions.replaceChildren(
          out('내부 현황 엑셀','sheetExcel',()=>reports.download(workbook(choices),'활동_점검표_내부용.xlsx'),choices.length),
          out('인쇄 / PDF','sheetPdf',()=>{reports.close();CheckPrint.print(el,models);}),single,
          out('HWPX 일괄 ZIP','sheetZip',async()=>reports.download(await CheckPrint.bundle(models),'활동_점검표_'+(final?'확정':'초안')+'.zip')));
        draw();
      }
      range.onchange=type.onchange=display;
      reports.show('활동 개설 점검표 출력',el('div',{className:'row'},box('출력 범위',range),box('출력 단계',type)),
        hint('내부 현황 엑셀에는 선택한 범위의 활동 전체와 비공개 메모가 포함됩니다. 점검표에는 교번·활동 식별값·판정과 직접 쓴 기타 의견만 들어갑니다.'),view,actions);
      CheckPrint.ready().then(()=>{if(view.isConnected)display();}).catch(()=>{view.textContent='출력 서식을 열지 못했습니다. 새로고침한 뒤 다시 확인하세요.';});
    }
    const together=list=>list.filter(Boolean).join(' ')||'미확인';
    function menu(d,office){
      if(!office || !d.inspection)return null;
      const s=d.inspection.stats;
      const toggle=open=>{
        active=open;render();
        const node=$(open?'#inspectionView':'#showDetail');
        node?.focus({preventScroll:true});
        node?.scrollIntoView({block:'nearest'});
      };
      const check=button(['점검표 검토 ',el('b',{},s.done+'/16')],()=>toggle(true));
      check.id='showInspection';check.setAttribute('aria-pressed',String(active));
      const detail=button('상세 점검 결과',()=>toggle(false));detail.id='showDetail';
      detail.setAttribute('aria-pressed',String(!active));
      const source=button('원문 대조',()=>reports.original(d,{query:'활동명'}));
      const print=button([resultIcon('file',16),'점검표 출력'],()=>preview(d),'sheetOutput');
      print.id='sheetOutput';
      return el('div',{className:'sheetNav',role:'group','aria-label':'활동 검토 방식'},check,detail,source,button('검토 의견서',openOpinion),print);
    }
    function numberBox(d){
      const n=field('교번',{type:'text',inputMode:'numeric',maxLength:4,placeholder:'예 07',value:I.serial(d),id:'sheetNumber'});
      const apply=()=>{
        const error=I.assign(docs,d,n.value.trim());
        if(error){n.setCustomValidity(error);n.reportValidity();return;}
        Records.log(d,'학교 교번 변경');refresh();notify('같은 학교의 신청서에 교번을 적용했습니다.');
      };
      n.oninput=()=>n.setCustomValidity('');
      n.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();apply();}};
      return el('div',{className:'sheetNumber'},box('교번',n),button('적용',apply),
        button('명단으로 등록',()=>$('#coord').click(),'link'),
        d.serialConflict && el('strong',{className:'bad'},'교번 중복'));
    }
    function sheet(d){
      const {identity,rows,stats}=d.inspection;
      const index=positions.get(d)??Math.max(0,rows.findIndex(r=>r.mark==='△' || !r.mark));
      positions.set(d,index);
      const current=rows[index];
      const symbolButton=(_,j)=>{
        const r=rows[j];
        const on=j===index;
        const action=button([el('span',{},String(r.no).padStart(2,'0')),el('span',{},CheckForm.titles[j])],()=>move(j),'sheetPick');
        action.setAttribute('aria-pressed',String(on));action.id='indicator-'+r.id;
        action.setAttribute('aria-label',r.no+'번 '+CheckForm.titles[j]+' · '+(r.stale?'재확인':labels[r.mark]));
        const status=button(r.mark||'·',()=>move(j),'markIcon mark'+I.symbols.indexOf(r.mark));
        status.title=labels[r.mark];status.setAttribute('aria-label',r.no+'번 결과 '+labels[r.mark]);
        return [action,status];
      };
      const table=CheckPrint.table(el,{note:I.reportNote(d)},symbolButton);
      const note=field('기타 의견',{type:'text',value:I.reportNote(d),maxLength:24,disabled:!identity,placeholder:'마지막 빈 행 · 인쇄할 내용만 24자 이내'});
      note.oninput=()=>{
        I.setNote(d,note.value);touch();
      };
      table.querySelector('tbody tr:last-child .sheetCriteria').replaceChildren(note);
      table.querySelector('[aria-pressed=true]').closest('tr').classList.add('current');
      const auto=rows.filter(r=>r.auto && !r.mark && !r.stale && !r.saved.joint);
      const confirmAuto=button('자동 일치 '+auto.length+'건 확인',()=>{
        if(!confirm(auto.map(r=>r.no+'번 · '+r.text).join('\n')+'\n\n위 자료와 학교별 비교 범위를 확인했습니까? 선택한 '+auto.length+'개 지표를 ○로 확정합니다.'))return;
        const old=structuredClone(d.over.rubric||{}),key=Flow.key(d);
        for(const row of auto)I.store(d,row,{...row.saved,mark:'○'});
        const updated=structuredClone(d.over.rubric);
        remember('자동 일치 지표 확인',()=>{
          if(!docs.includes(d)||Flow.key(d)!==key)return false;
          for(const row of auto)if(JSON.stringify(d.over.rubric?.[row.id])===JSON.stringify(updated[row.id])){
            if(old[row.id])d.over.rubric[row.id]=old[row.id];else delete d.over.rubric[row.id];
          }
          return true;
        });
        Records.log(d,'점검표 자동 일치 '+auto.length+'건 직접 확인');
        refresh();
      },'link');
      confirmAuto.disabled=!auto.length;
      const count=el('div',{className:'sheetCount'},
        el('strong',{},'판정 '+stats.done+'/16'),el('progress',{value:stats.done,max:16,'aria-label':'점검표 확정 진행률'}),
        ...[['○ 적정',stats.yes,'pass'],['△ 확인 중',stats.wait,'check'],['× 보완',stats.fix,'fix'],['미검토',stats.blank,'human']].map(
          ([t,n,k])=>el('span',{className:'tag t-'+k},t+' '+n)),confirmAuto);
      const source=(title,s,key=current.source)=>button(title,()=>reports.original(d,{query:key},s),'link');
      const side=el('section',{className:'sheetEvidence',id:'sheetEvidence',tabIndex:-1,'aria-label':'선택 지표의 근거와 판정'});
      const jump=()=>{
        const node=$('#sheetEvidence');
        node?.focus({preventScroll:true});
        if(matchMedia('(max-width:1150px)').matches)node?.scrollIntoView({block:'start'});
        else $('.sheetTable tr.current')?.scrollIntoView({block:'nearest'});
      };
      function move(j){
        positions.set(d,(j+16)%16);
        render();
        jump();
      }
      function next(){
        const r=[...rows.slice(index+1),...rows.slice(0,index+1)].find(v=>!v.mark||v.mark==='△');
        if(!r)return notify('16개 지표를 모두 판정했습니다.');
        move(r.no-1);
      }
      const back=button('표로',()=>{const b=$('#indicator-'+current.id);b?.focus();b?.scrollIntoView({block:'center'});},'link');
      const sub=el('div',{className:'sheetStep'},el('b',{},current.no+' / 16 · '+current.mode),
        back,button('이전',()=>move(index-1)),button('다음',()=>move(index+1)),button('다음 미확인',next,'link'));
      const msg=el('p',{className:'sheetError',role:'alert'});
      const links=el('div',{className:'sheetLinks'},source('신청서 원문',null));
      for(const k of current.no>=8?['lesson']:['plan','companion','summary']){
        const v=review.linked(d,k);
        if(v)links.append(source(({plan:'편성표',companion:'학년군 대조표',lesson:'지도계획',summary:'취합표'})[k],v,d.res.info.name));
      }
      const compare=button('근거·연계표',()=>{
        const panel=$('#evidencePanel');panel.open=true;
        panel.scrollIntoView({block:'start'});panel.querySelector('summary').focus({preventScroll:true});
      },'link');
      links.append(compare);
      const evidence=el('details',{className:'sheetProof'},el('summary',{},'세부 근거와 검토 도움말'),
        current.detail && el('p',{},current.detail),el('p',{},current.help),
        current.refs.map(k=>{
          const ref=Criteria.refs.find(v=>v.id===k);
          return el('small',{},k+' · '+ref.unit+' · '+ref.kind+' · 지침 '+ref.pages+'쪽');
        }));
      const warnings=current.problems.map(i=>el('div',{className:'sheetWarning'},
        el('strong',{},i.title),i.where && el('small',{},i.where),i.detail && el('details',{},el('summary',{},'대조 내용'),el('p',{},i.detail)),
        button('지적 원문',()=>reports.original(d,i,review.linked(d,current.no>=8?'lesson':'plan')),'link'),
        button(Sheets.disposition(d,i)+' · 협의 기록',()=>committee.decision(d,i),'link')));
      const shortText=current.text.length>165?current.text.slice(0,165)+'…':current.text;
      if(shortText!==current.text)evidence.append(el('p',{},current.text));
      const saved=current.saved;
      const memo=el('textarea',{maxLength:2000,rows:2,value:saved.memo||'',placeholder:'직접 대조한 근거나 협의 내용',id:'sheetMemo'});
      const message=el('textarea',{maxLength:2000,rows:3,value:saved.message||'',placeholder:'학생·검토자 개인정보를 제외하세요.',id:'sheetMessage'});
      const send=field('점검표 의견서에 넣기',{type:'checkbox',checked:!!saved.send});
      const request=field('점검표 보완 요청서에 넣기',{type:'checkbox',checked:!!saved.request});
      const joint=field('지표 공동 협의',{type:'checkbox',checked:!!saved.joint});
      const checks=current.checks.map((t,j)=>field(t,{type:'checkbox',checked:!!saved.checked?.includes(j)}));
      const edit=(mark,options={})=>{
        const record={mark,checked:checks.flatMap((n,j)=>n.checked?[j]:[]),memo:memo.value,message:message.value,
          joint:joint.checked,send:mark==='×' && send.checked,request:mark==='×' && request.checked};
        const err=I.store(d,current,record);
        msg.textContent=err;
        if(err)return false;
        touch();
        if(options.live){
          Object.assign(current.saved,record);
          renderOpinion();return true;
        }
        Records.log(d,'점검표 '+current.no+'번 · '+(record.joint?'공동 협의':labels[mark]));
        refresh();jump();return true;
      };
      const live=()=>{
        let mark=current.mark;
        if(mark==='○' && (checks.some(n=>!n.checked) || current.needsReason && !memo.value.trim()))mark='△';
        if(!message.value.trim()){send.checked=false;request.checked=false;}
        edit(mark,{live:current.mark===mark});
      };
      for(const node of [memo,message,...checks])node.oninput=live;
      for(const node of [send,request])node.onchange=()=>{
        if(!message.value.trim()){
          node.checked=false;msg.textContent='학교 전달 문구를 입력하세요.';message.focus();return;
        }
        live();
      };
      joint.onchange=()=>edit('△');
      const buttons=I.symbols.slice(1).map((symbol,n)=>{
        const btn=button(symbol+' '+labels[symbol],()=>edit(symbol),'decision'+(n+1));
        btn.setAttribute('aria-pressed',String(current.mark===symbol));
        btn.disabled=!identity || (symbol!=='△' && joint.checked) || (symbol==='○' && !current.ready) || (symbol==='×' && current.pending);
        return btn;
      });
      const messageBox=el('details',{className:'sheetMessage',open:current.mark==='×'},
        el('summary',{},'학교 전달 문구'+(saved.send||saved.request?' · 선택됨':'')),
        button('문구 추천',()=>{
          if(message.value.trim())return notify('직접 작성한 문구를 유지했습니다.');
          message.value=current.suggestion.slice(0,2000);live();message.focus();
        },'link'),message,box('의견서에 넣기',send),box('보완 요청서에 넣기',request),
        hint('×로 확정한 문구만 선택한 문서에 들어갑니다. 직접 편집한 의견서는 유지됩니다.'));
      send.disabled=request.disabled=current.mark!=='×';
      const decision=el('fieldset',{className:'sheetDecision',disabled:!identity},
        ...checks.map((n,j)=>box(current.checks[j],n)),box('내부 메모'+(current.ready && current.needsReason?' · 적정 판정 시 필수':''),memo),
        el('div',{className:'sheetLinks'},box('공동 협의',joint),button('판정 지우기',()=>{joint.checked=false;edit('');},'link')),
        el('div',{className:'markChoices'},buttons),messageBox);
      const x=d.res.info;
      const context=el('div',{className:'sheetContext'},
        [I.serial(d)?'교번 '+I.serial(d):'',x.school,x.grade?x.grade+'학년':'',x.sem?x.sem+'학기':''].filter(Boolean).join(' · '),
        el('br'),el('b',{},x.name||'활동명 미확인'));
      side.append(sub,context,el('h3',{},current.area.replace('\n',' ')||I.spec.slice(0,index).reverse().find(s=>s.area).area.replace('\n',' ')),
        el('p',{className:'selectedIndicator'},CheckForm.titles[index]),
        el('div',{className:'sheetObservation'+(current.conflict?' error':current.reason?' review':'')},
          el('b',{},current.stale?'변경됨 · 이전 '+(current.previous||'미검토')+' 재확인':
            current.proposal?'점검 제안 · '+current.proposal+' '+labels[current.proposal]:'위원 직접 확인'),
          el('p',{},shortText),current.reason?hint(current.reason):''),
        links,evidence,...warnings,msg,decision);
      const mobile=$('#nextIssueMobile');
      mobile.textContent='다음 미확인';mobile.disabled=stats.done===16;mobile.onclick=next;
      return el('section',{className:'sheetView',id:'inspectionView',tabIndex:-1,'aria-label':'활동 개설 점검표'},
        el('div',{className:'sheetToolbar'},el('h2',{},'활동 개설 점검표'),numberBox(d)),count,
        !identity && hint('학교·관할·학년도·학년·학기·활동명을 확인하면 검토 기록을 남길 수 있습니다.'),
        el('div',{className:'sheetGrid'},el('section',{className:'sheetPaper'},table,
          hint('마지막 빈 행은 선택 사항이며 진행률에서 제외합니다. 기타 의견은 출력됩니다.')),side));
    }
    return {menu,sheet,isActive:()=>active,reset:()=>{active=false;}};
  }
  return {create,board,workbook};
})();
