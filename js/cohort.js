// 신청서 한 건을 기준으로 연속된 학년도 두 개만 비교한다. 원자료의 추가 행을 합계에 한 번만 포함한다.
(function(root,factory){
  if(typeof module==='object' && module.exports) module.exports=factory(require('./criteria'),require('./extract'));
  else root.Cohort=factory(root.Criteria,root.Extract);
})(globalThis,function(Criteria,X){
  'use strict';
  const {STD}=Criteria;
  const subjects=band=>[...X.SUBJECTS.filter(k=>band===56||k!=='실과'),'창체'];
  const sum=values=>values.length && values.every(Number.isFinite)? values.reduce((a,b)=>a+b,0):null;
  function read(source,year,grade,sem,keys){
    const excel=source.type==='plan';
    const term=excel ? source.terms.find(t=>t.year===year && t.grade===grade && t.sem===sem):
      source.schedule?.blocks.find(b=>b.year===year && b.grade===grade);
    if(!term)return null;
    const rows=excel?source.rows:source.schedule.rows;
    const parts={};
    for(const k of keys){
      const original=rows.filter(r=>k==='창체'?(excel?r.subject==='창체':r.kind==='cSum'):r.subject===k);
      const activities=rows.filter(r=>(excel?!r.subject:r.kind==='activity') && r.host===k);
      const get=r=>excel?r.values?.[term.col]:r.vals[grade]['h'+sem];
      const base=sum(original.map(get));
      // 빈 활동 행은 미개설, 이름이 있고 그 학기에 숫자가 없는 경우 명시적인 타학기 배정만 허용.
      const values=activities.map(r=>{
        if(get(r)!=null)return get(r);
        if(excel?r.invalid?.includes(term.col):r.unread?.includes(grade+'-'+sem))return null;
        const other=excel?source.terms.filter(t=>t!==term).some(t=>r.values?.[t.col]>0):
          Object.values(r.vals).some(v=>v.h1>0||v.h2>0);
        return !r.name || other ? 0:null;
      });
      const unclear=!excel && rows.some(r=>r.kind==='activity' && !r.host && r.group===X.GROUPS[k] && get(r)>0);
      const flex=unclear?null:values.length?sum(values):0;
      const change=excel?null:sum(original.map(r=>r.vals[grade]['d'+sem]));
      parts[k]={base,flex,after:sum([base,flex]),before:base!=null && change!=null?base-change:null,
        at:[...original,...activities.filter(r=>get(r))].map(r=>excel ? term.col+r.row : (r.r+1)+'행 '+(term.sem[sem].hours+1)+'열').join('·')};
    }
    return {file:source.file,parts};
  }
  function compare(x,sources){
    if(!x.grade || !x.year || !STD.weekHours[x.grade])return null;
    const lower=x.grade%2?x.grade:x.grade-1, band=lower===3?34:56, keys=subjects(band);
    const blocks=sources.filter(s=>s && !s.example && (!s.school || s.school===x.school) &&
      (!s.district || s.district===x.district));
    const gaps=[],conflicts=[];
    const terms=[lower,lower+1].flatMap(grade=>[1,2].map(sem=>{
      const year=x.year+grade-x.grade;
      const name=year+'년 '+grade+'-'+sem+(year>x.year?' 계획':'');
      const data=blocks.map(s=>read(s,year,grade,sem,keys)).filter(Boolean);
      const parts={};
      for(const k of keys){
        const values=data.map(r=>r.parts[k]);
        // 한글·엑셀의 값이 다를 때 합치거나 임의로 한쪽을 고르지 않는다.
        const known=values.filter(v=>v.after!=null), choice=known[0] || values[0];
        const conflict=known.some(v=>v.base!==choice.base || v.flex!==choice.flex);
        if(conflict) conflicts.push(name+' '+k+' · '+data.map(d=>d.file+' '+d.parts[k].at+' '+(d.parts[k].after??'미상')).join(' / '));
        parts[k]=conflict?null:choice;
      }
      const total=sum(keys.map(k=>parts[k]?.after));
      if(total==null)gaps.push(name);
      return {grade,sem,year,name,parts,total,files:data.map(d=>d.file)};
    }));
    const rows=[];
    const row=(name,list,bounds)=>{
      const values=terms.map(t=>{
        const components=list.map(k=>t.parts[k]);
        const field=f=>sum(components.map(v=>v?.[f]));
        return {before:field('before'),base:field('base'),flex:field('flex'),after:field('after'),at:components.map(v=>v?.at).filter(Boolean).join(' / ')};
      });
      const total=sum(values.map(v=>v.after)),partial=values.reduce((s,v)=>s+(v.after??0),0);
      const outside=total!=null && bounds && (total<bounds[1] || total>bounds[2]);
      rows.push({name,values,total,partial,bounds,outside:!!outside});
    };
    for(const k of keys)row(k,[k],['음악','미술'].includes(k)?[136,STD.artHours,Infinity]:null);
    for(const [group,bounds] of Object.entries(STD.band[band])){
      const list=keys.filter(k=>k==='창체'?group==='창의적 체험활동':X.GROUPS[k]===group);
      if(list.length===1) {
        const r=rows.find(r=>r.name===list[0]); r.bounds=bounds;
        r.outside=r.total!=null && (r.total<bounds[1]||r.total>bounds[2]);
      } else row(group,list,bounds);
    }
    const target=band===34?1972:2176;
    row('학년군 합계',keys,[target,target,Infinity]);
    const annual=sum(terms.filter(t=>t.grade===x.grade).map(t=>t.total));
    return {terms,rows,gaps,conflicts,annual,band,outside:rows.filter(r=>r.outside)};
  }

  // 제목·서식만 같은 경우를 배제하고, 서로 다른 실제 수업의 대응을 찾는다.
  function content(doc){
    const real=s=>s && X.nos(s).length>=8 && !/기술방법|작성요령|학습 주제|학교자율시간 활동 계획서|예시|생태계의 구성 요소와 상호작용|생태계는 다양한 생물/.test(s);
    return {goal:doc.form1?.goal,ideas:doc.system?.ideas.join(' '),std:doc.standards?.map(i=>i.text).filter(real).join(' '),
      rows:(doc.unit?.rows||[]).filter(r=>real(r.content)).slice(0,80)};
  }
  function compareContent(a,b){
    const signals=['goal','ideas','std'].filter(k=>a[k]?.length>=10 && Criteria.match(a[k],b[k])>=0.78);
    if(!a.rows.length || !b.rows.length)return null;
    const hits=[],used=new Set();
    for(const x of a.rows){
      const y=b.rows.find(r=>!used.has(r) && Criteria.canonical(r.content)===Criteria.canonical(x.content) &&
        (!x.topic || !r.topic || Criteria.match(r.topic,x.topic)>=0.65));
      if(y){used.add(y); hits.push([x,y]);}
    }
    if(!hits.length || (signals.length<2 && (hits.length<2 || hits.length<Math.max(a.rows.length,b.rows.length)*0.6)))return null;
    return {signals,count:hits.length,examples:hits.slice(0,3)};
  }
  return {compare,content,compareContent};
});
