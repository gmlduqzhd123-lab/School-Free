'use strict';
// 원본은 저장하지 않는다. 사용자가 선택한 경우에만 검토 기록을 암호화하여 기기에 보관한다.
const Vault = (() => {
  const format='School-Free/2027/locked-1', enc=new TextEncoder();
  const max=32*1024*1024;
  function encode(bytes) {
    const chunks=[];
    for (let i=0;i<bytes.length;i+=8192) chunks.push(String.fromCharCode(...bytes.subarray(i,i+8192)));
    return btoa(chunks.join(''));
  }
  const decode = text=>Uint8Array.from(atob(text),c=>c.charCodeAt(0));
  async function key(password,salt) {
    if (!globalThis.crypto?.subtle) throw Error('이 브라우저에서 암호화를 사용할 수 없습니다. HTTPS 연결을 확인하세요.');
    const secret=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey']);
    return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},secret,
      {name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  }
  async function setup(password) {
    if (password.trim().length<10) throw Error('암호를 10자 이상 입력하세요.');
    const salt=crypto.getRandomValues(new Uint8Array(16));
    return {salt:encode(salt), key:await key(password,salt)};
  }
  async function seal(text,secret) {
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv},secret.key,enc.encode(text));
    const data=JSON.stringify({format,salt:secret.salt,iv:encode(iv),cipher:encode(new Uint8Array(bytes))});
    if (data.length>max) throw Error('암호화 기록이 32MB를 넘습니다. 검토 대상을 나누어 저장하세요.');
    return data;
  }
  function locked(text) {
    try { return JSON.parse(text)?.format===format; } catch { return false; }
  }
  async function unseal(text,password) {
    try {
      const p=JSON.parse(text);
      if (p.format!==format || typeof p.cipher!=='string' || text.length>max) throw Error();
      const salt=decode(p.salt), iv=decode(p.iv);
      if (salt.length!==16 || iv.length!==12) throw Error();
      const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv},await key(password,salt),decode(p.cipher));
      return new TextDecoder().decode(plain);
    } catch { throw Error('암호가 맞지 않거나 기록이 손상되었습니다.'); }
  }
  return { setup,seal,locked,unseal,max };
})();

function createVault({el,docs,sheets,reports,snapshot,restore,notify,onDownload,version}) {
  const $=s=>document.querySelector(s);
  const storage='school-free:2027:backup:1', day=86400000;
  const button=(name,click,className='')=>el('button',{type:'button',className,on:{click}},name);
  const hint=text=>el('p',{className:'hint'},text);
  let session=null, timer, expiration, revision=0, message='', unavailable=false;
  const stamp=t=>new Date(t).toLocaleString('ko-KR');
  const password=(title,newKey=false)=>el('label',{},title,el('input',{type:'password',autocomplete:newKey?'new-password':'current-password',maxLength:256,'aria-label':title}));
  function pair() {
    const first=password('암호 (10자 이상)',true),again=password('암호 확인',true);
    return {box:el('div',{className:'fields extra'},first,again),value:()=>{
      if (first.lastChild.value!==again.lastChild.value) throw Error('두 암호가 다릅니다.');
      return first.lastChild.value;
    }};
  }
  function read() {
    try {
      const raw=localStorage.getItem(storage);
      if (!raw) return null;
      const entry=JSON.parse(raw);
      if (!Number.isFinite(entry.expires) || entry.expires<=Date.now()) {
        localStorage.removeItem(storage);
        return null;
      }
      if (!Number.isFinite(entry.time) || typeof entry.data!=='string' || !Vault.locked(entry.data)) throw Error();
      return entry;
    } catch { unavailable=true; return null; }
  }
  function stop() {
    session=null; clearTimeout(timer); revision++;
  }
  function refresh() {
    clearTimeout(expiration);
    const entry=read();
    if (entry) expiration=setTimeout(()=>{
      if (session && session.expires<=Date.now()) { stop(); message='임시 저장 기한 만료'; }
      refresh();
    },Math.min(7*day,Math.max(100,entry.expires-Date.now()+30)));
    $('#vault').textContent=message || (session?'임시 저장 켜짐':entry?'임시 저장 꺼짐 · 관리':'임시 저장 설정');
    $('#recovery').hidden=!entry || !!session;
    $('#recoveryText').textContent=entry?'암호화된 임시 기록이 있습니다. 원본을 먼저 여세요. '+stamp(entry.time)+' 저장 · '+stamp(entry.expires)+' 만료':'';
  }
  function erase() {
    stop();
    try { localStorage.removeItem(storage); unavailable=false; message=''; }
    catch { message='임시 기록 삭제 실패'; unavailable=true; }
    refresh();
  }
  async function write(id) {
    const s=session;
    if (!s || id!==revision || !docs.length) return;
    try {
      const data=await Vault.seal(snapshot(),s.secret);
      if (id!==revision || s!==session) return;
      const entry=read();
      if (Date.now()>=s.expires || unavailable || (entry?.owner || null)!==s.previous) {
        stop(); message='임시 저장 중단 · 기존 기록 확인'; refresh(); return;
      }
      const time=Date.now();
      localStorage.setItem(storage,JSON.stringify({data,time,owner:s.owner,expires:s.expires}));
      s.previous=s.owner;
      message='임시 저장됨 · '+new Date(time).toLocaleTimeString('ko-KR');
    } catch {
      if (s!==session || id!==revision) return;
      stop(); message='임시 저장 실패 · 파일로 저장하세요';
      notify('기기 저장 공간과 권한을 확인하세요. 검토 기록을 내려받아 보관하세요.');
    }
    refresh();
    return session===s;
  }
  // 목록 비우기는 암호화 기록을 지우지 않는다. 새 목록이 이전 기록을 덮지 않도록 자동 저장은 끈다.
  function pause() {
    stop();
    message='';
    refresh();
  }
  function beforeClear(clear) {
    if (!session) return clear();
    const submit=button('목록만 비우기',async()=>{
      submit.disabled=true;
      const saved=await schedule(true);
      if (!submit.isConnected || !$('#modal').open) return;
      if (!saved) {
        reports.close();
        notify('최신 임시 저장을 확인하지 못해 목록을 유지했습니다. 검토 기록을 파일로 저장하세요.');
        return;
      }
      reports.close();
      pause();
      clear();
    },'main');
    reports.show('검토 목록 비우기',
      el('p',{},'이 브라우저에 암호화된 임시 기록을 남기고 자동 저장을 끕니다.'),
      hint('되돌리기로 목록을 복구한 뒤에는 임시 저장을 다시 켜세요. 임시 기록을 삭제하려면 ‘복원·삭제’에서 별도로 지우세요.'),
      el('div',{className:'modalActions'},button('취소',reports.close),submit));
  }
  function schedule(immediate=false) {
    revision++;
    clearTimeout(timer);
    if (!session) return;
    if (!docs.length) { pause(); return; }
    const id=revision;
    $('#vault').textContent='임시 저장 중…';
    if (immediate) return write(id);
    timer=setTimeout(()=>write(id),600);
  }
  function unlock(text) {
    if (!Vault.locked(text)) return restore(text);
    const pw=password('기록 암호'), error=el('p',{role:'alert',className:'bad'});
    const go=button('암호 풀기', async()=>{
      go.disabled=true;
      try {
        const plain=await Vault.unseal(text,pw.lastChild.value);
        if (go.isConnected && $('#modal').open) restore(plain);
      } catch(e) { error.textContent=e.message; }
      finally { go.disabled=false; }
    },'main');
    pw.lastChild.onkeydown=e=>{if(e.key==='Enter') go.click();};
    reports.show('암호화된 기록 열기',hint('암호를 푼 뒤 같은 원본인지 대조합니다.'),pw,error,
      el('div',{className:'modalActions'},button('취소',reports.close),go));
    pw.lastChild.focus();
  }
  function settings() {
    const entry=read(), controls=el('div',{className:'row'});
    const status=el('p',{role:'alert',className:'bad'});
    if (entry) controls.append(button('임시 기록 복원',()=>{
      if (!docs.length) { reports.close(); $('#file').focus(); return notify('같은 신청서와 첨부 원본을 먼저 선택하세요.'); }
      if (entry.expires<=Date.now()) { refresh(); return settings(); }
      unlock(entry.data);
    }));
    if (entry || unavailable) controls.append(button('임시 기록 삭제',()=>{
      if (!confirm('이 기기의 암호화된 임시 기록을 삭제하고 임시 저장을 끌까요? 열린 검토 내용은 유지됩니다.')) return;
      erase(); reports.close(); notify(unavailable?'임시 기록을 지우지 못했습니다. 브라우저 권한을 확인하세요.':'임시 기록을 삭제했습니다.');
    }));
    if (session) controls.append(button('자동 저장 끄기',()=>{stop();message='';refresh();settings();}));
    const p=pair();
    const days=el('select',{'aria-label':'보관 기간'},el('option',{value:'1'},'1일'),el('option',{value:'7'},'7일'));
    const start=button('암호화 임시 저장 켜기',async()=>{
      start.disabled=true;
      try {
        if (entry && !confirm('이 기기의 기존 임시 기록을 현재 검토 기록으로 교체할까요?')) return;
        const secret=await Vault.setup(p.value());
        if (!start.isConnected || !$('#modal').open) return;
        const expires=Date.now()+Number(days.value)*day;
        session={secret,expires,owner:crypto.randomUUID(),previous:entry?.owner || null};
        await schedule(true);
        if (start.isConnected && $('#modal').open) { reports.close(); notify(message); }
      } catch(e) { status.textContent=e.message; }
      finally { start.disabled=false; }
    },'main');
    const enable=docs.length && !session && !unavailable;
    reports.show('이 기기의 임시 기록',
      hint('기본은 꺼짐입니다. 켜면 모든 신청서의 검토 기록을 암호화해 이 브라우저에 한 벌만 저장합니다. 원본 파일과 암호는 저장하지 않습니다. 공용 기기에서는 사용 후 삭제하세요.'),
      entry && el('p',{},stamp(entry.time)+' 저장 · '+stamp(entry.expires)+' 만료'),controls,
      unavailable && hint('저장 공간을 읽지 못했습니다. 브라우저 설정을 확인하고 파일로 저장하세요.'),
      !docs.length && hint('신청서를 먼저 열어야 임시 저장을 켤 수 있습니다.'),
      enable ? [hint('이 창에서만 자동 저장됩니다. 암호를 잊으면 복구할 수 없습니다.'),p.box,el('label',{},'보관 기간',days)] : '',
      hint('만료 시 또는 만료 이후 앱을 다시 열 때 삭제합니다. 브라우저 데이터 삭제 시 사라지며 창을 닫기 직전의 변경은 저장되지 않을 수 있습니다.'),
      status,el('div',{className:'modalActions'},button('닫기',reports.close),enable?start:null));
  }
  function save() {
    const p=pair(), check=el('input',{type:'checkbox',id:'encrypt'});
    p.box.hidden=true;
    check.onchange=()=>{p.box.hidden=!check.checked; if (check.checked) p.box.querySelector('input').focus();};
    const warning=el('p',{role:'alert',className:'bad'});
    const save=button('전체 기록 저장',async()=>{
      save.disabled=true;
      const rev=revision, encrypted=check.checked;
      try {
        const text=snapshot();
        const payload=encrypted ? await Vault.seal(text,await Vault.setup(p.value())) : text;
        if (!save.isConnected || !$('#modal').open) return;
        const blob=new Blob([payload],{type:'application/json'});
        if (blob.size>Vault.max) throw Error('검토 기록의 크기가 32MB를 넘습니다. 대상을 나누어 저장하세요.');
        reports.download(blob,'학교자율시간_검토기록_'+(encrypted?'암호화_':'')+new Date().toISOString().slice(0,10)+'.json');
        reports.close(); onDownload(rev===revision);
      } catch (e) { warning.textContent=e.message; }
      finally {save.disabled=false;}
    },'main');
    reports.show('이 기기에 검토 기록 저장',
      el('p',{},'필터와 관계없이 신청서 '+docs.length+'건 전체의 파일명, 보정값, 내부 메모, 전달 문구, 검토 이력, 의견서와 확인 기록을 JSON 파일로 저장합니다.'),
      hint('직전 수정본의 비교 요약과 항목별 메모도 포함됩니다. 원본 본문과 최근 작업의 되돌리기 목록은 저장되지 않습니다. 같은 최신 원본을 먼저 연 뒤 기록을 불러오세요.'),
      el('label',{className:'row'},check,'암호화하여 저장'),p.box,
      hint('선택하지 않으면 학교명과 의견 등을 누구나 읽을 수 있습니다. 암호를 잊으면 복구할 수 없습니다.'),
      warning,el('div',{className:'modalActions'},button('취소',reports.close),save));
  }
  function runtime() {
    $('#runtime').textContent=version+' · '+(navigator.onLine?'온라인':'오프라인')+' · '+(navigator.serviceWorker?.controller?'오프라인 설치됨':'오프라인 준비 확인 필요');
  }
  $('#diagnostic').onclick=()=>{
    const data={version,online:navigator.onLine,offlineReady:!!navigator.serviceWorker?.controller,
      crypto:!!globalThis.crypto?.subtle, deflate:typeof DecompressionStream==='function',
      forms:docs.length,attachments:sheets.length,held:docs.filter(Flow.blocked).length,
      excluded:docs.filter(d=>!Sheets.readiness(d).ready).length};
    reports.show('앱 상태와 진단 정보',el('p',{},$('#runtime').textContent),
      hint('파일명, 학교명, 원문, 의견과 개인정보를 제외한 다음 항목만 저장합니다. 외부로 보내지 않습니다.'),
      el('pre',{className:'diagnostics'},JSON.stringify(data,null,2)),
      button('진단 정보 저장',()=>reports.download(new Blob([JSON.stringify(data)],{type:'application/json'}),'학교자율시간_진단.json'),'main'));
  };
  $('#vault').onclick=$('#recoveryManage').onclick=settings;
  window.addEventListener('storage',e=>{
    if (e.key!==storage && e.key!==null) return;
    if (session) { stop(); message='다른 창에서 기록 변경 · 임시 저장 중단'; }
    refresh();
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden && session) schedule(true);});
  window.addEventListener('pagehide',()=>{if(session) schedule(true);});
  window.addEventListener('online',runtime);window.addEventListener('offline',runtime);
  navigator.serviceWorker?.addEventListener('controllerchange',runtime);
  window.addEventListener('pageshow',refresh);
  refresh();runtime();
  return {save,unlock,schedule,beforeClear};
}
