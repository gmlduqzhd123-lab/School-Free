// 서식에 내보낼 수 있는 값만 명시한다. 검토자의 내부 기록은 출력 데이터에 넣지 않는다.
(function(root,make){
  if(typeof module==='object' && module.exports)module.exports=make(require('./inspection'),require('./checkform'),require('./reader'),require('./xlsx'));
  else root.CheckPrint=make(root.Inspection,CheckForm,root.HwpReader,root.Xlsx);
})(globalThis,function(I,form,Reader,Zip){
  'use strict';
  const clean=v=>String(v||'').replace(/[\u0000-\u001f\u007f-\u009f\ufffe\uffff]/g,' ').trim();
  const esc=v=>clean(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const file=v=>Array.from(clean(v).replace(/[\\/:*?"<>|.]/g,'_')).slice(0,45).join('')||'활동';
  const name='학교자율시간 활동 개설 점검표';
  let template,art;
  async function load(){
    const z=await Reader.openZip(Uint8Array.from(atob(form.data),c=>c.charCodeAt(0)));
    const files={};
    for(const n of z.names)files[n]=await z.bytes(n,500000);
    files['Contents/section0.xml']=new TextDecoder().decode(files['Contents/section0.xml']);
    art='url(data:image/jpeg;base64,'+btoa(String.fromCharCode(...files['BinData/image1.jpg']))+')';
    return files;
  }
  const ready=()=>template ||= load();
  function model(d,final,position){
    const reason=I.exclusions(d,final);
    if(reason)throw Error(reason);
    const x=d.res.info, serial=I.serial(d), note=clean(I.reportNote(d));
    const activity=clean(x.name);
    const seq=String(position).padStart(2,'0');
    const term=(final?'':'[초안] ')+x.grade+'-'+x.sem;
    const label=term+'·'+seq+' '+Array.from(activity).slice(0,7).join('');
    const marks=d.inspection.rows.map(r=>r.mark);
    const folder=serial+'_'+file(x.school);
    const filename=folder+'_'+term+'_'+seq+'_'+file(activity)+'_점검표.hwpx';
    return {serial,label,note,marks,folder,filename};
  }
  async function hwpx(m){
    const files={...await ready()}, k='Contents/section0.xml';
    const values={label:m.label,serial:m.serial,note:m.note};
    m.marks.forEach((v,j)=>values['r'+(j+1)]=v);
    files[k]=files[k].replace(/\{\{(\w+)\}\}/g,(_,v)=>esc(values[v]));
    files['Preview/PrvText.txt']=['교번 '+m.serial+'  '+name+'  '+m.label,
      ...form.titles.map((s,j)=>s+'  '+m.marks[j]),m.note].join('\r\n');
    return Zip.archive(files,'application/hwp+zip');
  }
  async function bundle(models){
    const entries={};
    for(const m of models){
      const key=m.folder+'/'+m.filename;
      if(Object.hasOwn(entries,key))throw Error('중복 파일명입니다. 교번과 활동을 확인하세요.');
      entries[key]=new Uint8Array(await (await hwpx(m)).arrayBuffer());
    }
    return Zip.archive(entries,'application/zip');
  }
  function table(el,models,draw){
    const head=el('tr',{},['구분','영역','평가 지표','검토\n결과'].map(t=>el('th',{scope:'col'},t)));
    const rows=I.spec.map((r,j)=>{
      const group=j===0||j===7||j===15;
      const span=({2:4,9:2,11:2,13:2,15:2})[j]||1;
      const pair=draw?draw(r,j):[form.titles[j],models.marks[j]];
      return el('tr',{'data-row':r.id},
        group && el('td',{rowSpan:j===0?7:j===7?8:2,className:'sheetGroup'},r.group),
        r.area && el('td',{rowSpan:span,className:'sheetArea'},r.area),
        el('td',{className:'sheetCriteria'},pair[0]),el('td',{className:'sheetMark'},pair[1]));
    });
    rows.push(el('tr',{},el('td',{className:'sheetCriteria'},models.note),el('td',{})));
    [head,...rows].forEach((r,j)=>r.style.setProperty('--paper-row',form.heights[j]+'mm'));
    return el('table',{className:'sheetTable','aria-label':name},
      el('colgroup',{},[8.4,14.9,69.3,7.4].map(w=>el('col',{style:'width:'+w+'%'}))),
      el('thead',{},head),el('tbody',{},rows));
  }
  function page(el,m){
    const title=el('div',{className:'sheetBanner'},el('b',{},'교번 '+m.serial),
      el('strong',{},name),el('span',{},m.label));
    title.style.backgroundImage=art;
    return el('article',{className:'sheetPage'},title,table(el,m));
  }
  function print(el,models){
    const target=document.querySelector('#printReport');
    target.replaceChildren(...models.map(m=>page(el,m)));
    document.body.classList.add('meeting-print','sheet-print');
    try{window.print();}finally{
      document.body.classList.remove('meeting-print','sheet-print');target.replaceChildren();
    }
  }
  return {ready,model,hwpx,bundle,table,page,print};
});
