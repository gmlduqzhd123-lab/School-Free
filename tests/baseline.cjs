// 실행 위치에 관계없이 같은 가상의 신청서로 v13과 현재 판정기를 비교한다.
'use strict';
const {resolve}=require('node:path');
const {execFileSync}=require('node:child_process');
const base=resolve(process.argv[2]||resolve(__dirname,'..'));
const from=name=>require(resolve(base,'js',name));
const Q=from('rules'), S=from('sheets'), X=from('extract'), R=from('reader');
const input=execFileSync('python3',['-B','-c',`
from regression import document
from zipfile import ZipFile, ZIP_DEFLATED
from io import BytesIO
import sys
out=BytesIO()
with ZipFile(out,'w') as z:
    z.writestr('mimetype','application/hwp+zip')
    z.writestr('Contents/section0.xml',document(),compress_type=ZIP_DEFLATED)
sys.stdout.buffer.write(out.getvalue())
`],{cwd:__dirname});
(async()=>{
  const doc=await R.read(input);
  for(const [grade,hs] of [[5,[10,10,12]],[5,[9,11,12]],[4,[9,10,10]],[4,[10,10,10]],[5,[9,23]],[6,[8,8,8,8]]]){
    const info=hs.map((hours,i)=>({year:2027,grade,sem:1,district:'여수',school:'여수서초등학교',kind:'activity',name:'마을탐구'+i,hours}));
    const items=Q.cross(info)[0];
    const tasks=S.tasks({items,over:{},res:{info:info[0]}}).filter(s=>s.includes('NEIS'));
    console.log(JSON.stringify({grade,hs,items:items.map(i=>[i.id,i.level,i.clears]),tasks}));
  }
  for(const which of ['기준','C없음','16빠짐','분산','라벨중복']){
    const copy=structuredClone(doc), tables=copy.blocks.filter(b=>b.type==='table');
    const find=text=>tables.find(t=>t.cells.some(e=>e.blocks[0]?.text===text));
    const ev=find('성취수준'), u=find('1/29');
    if(which==='C없음')ev.cells=ev.cells.filter(e=>e.row!==3);
    if(which==='라벨중복')ev.cells.find(e=>e.blocks[0]?.text==='B').blocks[0].text='A';
    if(which==='16빠짐')u.cells=u.cells.filter(e=>e.row!==16);
    if(which==='분산'){
      u.cells=u.cells.filter(e=>e.row!==2 && e.row!==3);
      u.cells.find(e=>e.blocks[0]?.text==='1/29').blocks[0].text='1,3/29';
    }
    const y=Q.check(X.extract(copy));
    const messages=y.items.filter(i=>['평가계획','평가 계획','단원 지도계획'].includes(i.area)).map(i=>i.title);
    console.log(JSON.stringify({which,messages,unique:y.lesson?.unique,matched:y.coverage?.matched}));
  }
})();
