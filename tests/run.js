/* 사용법: node tests/run.js <지적이 없어야 하는 신청서가 든 폴더>
 * 신청서는 공개 저장소에 올리지 않으므로, 시험할 파일의 폴더를 직접 알려 준다.
 * 1) 원본은 '수정 필요'가 0건  2) 오류를 넣은 사본은 모두 찾아냄  3) 표 모양만 바꾼 사본은 지적하지 않음 */
const fs = require('fs'), path = require('path');
const R = require('../js/reader.js'), X = require('../js/extract.js'), Q = require('../js/rules.js');
const dir = process.argv[2]; if (!dir) { console.log('신청서 폴더를 적어 주세요.'); process.exit(2); }
const nos = X.nos, clone = (o) => JSON.parse(JSON.stringify(o));
const run = (d, o) => { const r = Q.check(X.extract(d), o); r.tops = r.items; r.items = r.items.flatMap((i) => [i, ...(i.kids || [])]); return r; };
const tables = (d) => { const o = []; (function g(bs) { for (const b of bs) if (b.type === 'table') { o.push(b); b.cells.forEach((c) => g(c.blocks)); } })(d.blocks); return o; };
const ps = (bs) => bs.flatMap((b) => (b.type === 'p' ? [b] : b.cells.flatMap((c) => ps(c.blocks))));
const own = (c) => c.blocks.filter((b) => b.type === 'p').map((b) => b.text).join('\n');
const set = (c, s) => { c.blocks = [{ type: 'p', text: s }]; };
const find = (d, re) => { const t = tables(d).find((t) => t.cells.some((c) => re.test(nos(own(c))))); if (!t) throw Error('표 없음 ' + re); return t; };
const cell = (t, re, i = 0) => { const c = t.cells.filter((c) => re.test(nos(own(c))))[i]; if (!c) throw Error('칸 없음 ' + re); return c; };
const right = (t, re) => { const l = cell(t, re); return t.cells.find((c) => c.row === l.row && c.col === l.col + l.cs); };
const at = (t, r, c) => t.cells.find((x) => x.row === r && x.col === c);
const swap = (bs, a, b) => { let n = 0; ps(bs).forEach((p) => { if (p.text.includes(a)) { p.text = p.text.split(a).join(b); n++; } }); if (!n) throw Error('글자 없음 ' + a); };
const F1 = (d) => find(d, /^활동명$/), UN = (d) => tables(d).filter((t) => t.cells.some((c) => /^\d+(~\d+)?\/\d+$/.test(nos(own(c)))));
const EV = (d) => tables(d).filter((t) => t.cells.some((c) => nos(own(c)) === '성취수준')), SC = (d) => tables(d).find((t) => t.cols === 19);
const less = (d) => UN(d).flatMap((t) => t.cells.filter((c) => /^\d+(~\d+)?\/\d+$/.test(nos(own(c)))));
const std = (d) => tables(d).find((t) => t.cells.some((c) => /^3?\.?성취기준$/.test(nos(own(c)))) && t.cols === 2);
const row = (t, name) => cell(t, name).row;

// [설명, 기대하는 규칙 id, 문서를 망가뜨리는 함수]
const BREAK = [
  ['활동명 비움', 'name', (d) => set(right(F1(d), /^활동명$/), '')],
  ['편성 교과 표시 없음', 'subject', (d) => F1(d).cells.forEach((c) => { if (c.row < 3) c.blocks.forEach((p) => (p.text = p.text.replace('■', '□'))); })],
  ['학년 비움', 'grade', (d) => set(right(F1(d), /^지도대상/), '(   학년) / ( 1 학기)')],
  ['운영 시수 비움', 'hours', (d) => set(right(F1(d), /^운영시수$/), '  시간')],
  ['시수 8시간', 'min', (d) => set(right(F1(d), /^운영시수$/), '8시간')],
  ['1·2학기 분산', 'split', (d) => { const c = right(F1(d), /^지도대상/); set(c, own(c).replace(/\d(\s*학기)/, '1,2$1')); }],
  ['필요성 비움', 'f_필요성', (d) => set(right(F1(d), /^개설필요성$/), '')],
  ['교재 구분 표시 없음', 'mat', (d) => F1(d).cells.forEach((c) => { if (c.row >= 7 && c.row < 9) c.blocks.forEach((p) => (p.text = p.text.replace('■', '□'))); })],
  ['지도교사 방안 비움', 'teacher', (d) => set(right(F1(d), /^지도교사/), '')],
  ['날짜 비움', 'date', (d) => { const p = ps(d.blocks).find((p) => /^\s*2026년/.test(p.text)); p.text = '     년     월     일'; }],
  ['교육지원청장 귀하', 'recv', (d) => swap(d.blocks, '학교운영위원장', '교육지원청교육장')],
  ['서식2 활동명 다름', 'title2', (d) => { const p = ps(d.blocks).find((p) => /^학교자율시간활동\(/.test(nos(p.text))); p.text = '학교자율시간 활동(생태시민)'; }],
  ['예시 문구 남음', 'leftover', (d) => ps(d.blocks).find((p) => /^·/.test(p.text.trim())).text = '· 생태계의 상호 연결성과 생태 문제의 파급 효과를 이해한다.'],
  ['내용의 시간 합 틀림', 'contentsum', (d) => { const c = right(F1(d), /^내용$/); const s = own(c); set(c, s.replace(/\((\d+)시간\)/, (m, n) => `(${+n + 1}시간)`)); }],
  ['범주 하나 비움', 'cats', (d) => { const t = find(d, /^핵심아이디어$/), c = cell(t, /가치·태도/); set(at(t, c.row, 1), ''); }],
  ['성취기준 번호 중복', 'dupcode', (d) => { const t = std(d), a = t.cells.filter((c) => /^\[/.test(nos(own(c)))); set(a[1], own(a[0])); }],
  ['성취기준 학년 틀림', 'code', (d) => ps(d.blocks).forEach((p) => (p.text = p.text.replace(/\[\s*[3-6](\s*국)/g, '[2$1')))],
  ['교과 글자 틀림', 'code', (d) => ps(d.blocks).forEach((p) => (p.text = p.text.replace(/\[(\d)국/g, '[$1과')))],
  ['기존 교과 번호를 그대로 씀', 'code', (d) => ps(d.blocks).forEach((p) => (p.text = p.text.replace(/\[(\d)국[가-힣]+(\d\d-\d\d)\]/g, '[$1국$2]')))],
  ['차시 하나 빠짐', 'miss', (d) => { const c = less(d)[2]; const t = UN(d).find((t) => t.cells.includes(c)); t.cells = t.cells.filter((x) => x === c ? false : true); set(at(t, c.row, 4), own(at(t, c.row, 4))); }],
  ['차시 겹침', 'dup', (d) => { const a = less(d); set(a[3], own(a[2])); }],
  ['전체 차시 표기 틀림', 'den', (d) => { const c = less(d)[1]; set(c, own(c).replace(/\/\s*\d+/, '/30')); }],
  ['운영 시수와 차시 수 다름', 'total', (d) => set(right(F1(d), /^운영시수$/), '20시간')],
  ['학습 내용 비움', 'nocontent', (d) => { const c = less(d)[1], t = UN(d).find((t) => t.cells.includes(c)); set(at(t, c.row, 4), ''); }],
  ['지도계획 성취기준 문장 다름', 'stdtext', (d) => { const c = UN(d)[0].cells.find((c) => /^\[/.test(nos(own(c)))); c.blocks[c.blocks.length - 1].text = '말할 수 없다.'; }],
  ['평가에서 성취기준 하나 뺌', 'elost', (d) => { const t = EV(d)[0], c = t.cells.find((c) => /^\[/.test(nos(own(c)))), m = /\[.*?\]/.exec(own(c))[0]; c.blocks.forEach((p) => (p.text = p.text.replace(m, m.replace(/\d\]$/, '9]')))); }],
  ['A와 B 수준 똑같음', 'esame', (d) => { const t = EV(d)[0], a = cell(t, /^A$/), b = cell(t, /^B$/); set(at(t, b.row, 4), own(at(t, a.row, 4))); }],
  ['C 수준 비움', 'elevel', (d) => { const t = EV(d)[0], a = cell(t, /^C$/); set(at(t, a.row, 4), ''); }],
  ['평가 방법 비움', 'emethod', (d) => { const t = EV(d)[0], a = cell(t, /^A$/); set(at(t, a.row, 5), ''); }],
  ['평가 시기 2학기', 'esem', (d) => { const t = EV(d)[0], a = cell(t, /^A$/); set(at(t, a.row, 0), '10월 1주'); }],
  ['배우는 차시 밖에서 평가', 'elesson', (d) => { const t = EV(d)[0], c = t.cells.find((c) => /차시\)/.test(own(c))); c.blocks.forEach((p) => (p.text = p.text.replace(/\([\d~]+차시\)/, '(28~29차시)'))); }],
  ['국어 과다 감축(범위 밖)', 'range', (d) => { const t = SC(d), r = row(t, /^국어$/) ; for (const k of [10, 16]) set(at(t, r, k), '130'); }],
  ['체육 기준 미달', 'range', (d) => { const t = SC(d), r = cell(t, /^체육$/).row; set(at(t, r, 10), '90'); }],
  ['학기 합 틀림', 'rowsum', (d) => { const t = SC(d), r = cell(t, /^수학$/).row; set(at(t, r, 7), '60'); }],
  ['교과 소계 틀림', 'colsum', (d) => { const t = SC(d), c = t.cells.filter((c) => /^소계$/.test(nos(own(c))))[0]; set(at(t, c.row, 10), '880'); }],
  ['편성표 활동 시수 다름', 'acthours', (d) => { const t = SC(d), c = t.cells.find((c) => c.col === 2 && /^디지털/.test(nos(own(c)))); for (const k of [7, 13]) { const x = at(t, c.row, k); if (/\d/.test(own(x))) set(x, '25'); } }],
  ['기타의 감축 시수 다름', 'memo', (d) => { const c = right(F1(d), /^기타/); set(c, own(c).replace(/사회\s*-8/, '사회 -6')); }],
  ['편성표 설명 글의 감축 시수 다름', 'note', (d) => swap(d.blocks, '사회 8, ', '')],
  ['체크리스트 비움', 'clblank', (d) => { const t = find(d, /^평가지표$/); set(at(t, 1, 3), ''); set(at(t, 2, 3), ''); }],
];
// 표 모양만 다르고 내용은 맞는 경우. '수정 필요'가 나오면 안 된다.
const VARY = [
  ['차시를 “1~2차시”로 씀', (d) => less(d).forEach((c) => set(c, nos(own(c)).replace(/\/\d+/, '차시')))],
  ['차시를 “1-2/29”로 씀', (d) => less(d).forEach((c) => set(c, nos(own(c)).replace('~', '-')))],
  ['차시 칸에 시수만 적음', (d) => less(d).forEach((c) => { const m = /^(\d+)(?:~(\d+))?/.exec(nos(own(c))); set(c, String((+m[2] || +m[1]) - m[1] + 1)); })],
  ['편성 교과를 한 칸에 씀', (d) => { const t = F1(d), l = cell(t, /^편성교과/); t.cells = t.cells.filter((c) => !(c.row >= l.row && c.row < l.row + l.rs && c.col >= 2)); t.cells.push({ row: l.row, col: 2, rs: 2, cs: 7, blocks: [{ type: 'p', text: '☑ 국어  ☐ 사회  ☐ 도덕  ☐ 수학  ☐ 과학' }, { type: 'p', text: '☐ 실과  ☐ 체육  ☐ 음악  ☐ 미술  ☐ 영어' }] }); }],
  ['수준을 상·중·하로 씀', (d) => EV(d).forEach((t) => t.cells.forEach((c) => { const k = { A: '상', B: '중', C: '하' }[nos(own(c))]; if (k) set(c, k); }))],
  ['성취기준 번호에 띄어쓰기', (d) => ps(d.blocks).forEach((p) => (p.text = p.text.replace(/\[(\d)국([가-힣]+)(\d\d)-/g, '[$1국$2 $3-')))],
  ['비고 칸 없음', (d) => UN(d).forEach((t) => { t.cells = t.cells.filter((c) => !(c.col === 5 && c.cs === 1)); t.cols = 5; t.cells.forEach((c) => { if (c.col + c.cs > 5) c.cs = 5 - c.col; }); })],
  ['학년·학기를 “4학년 1학기”로 씀', (d) => { const c = right(F1(d), /^지도대상/), m = nos(own(c)).match(/\d/g); set(c, `${m[0]}학년 ${m[1]}학기`); }],
  ['가운뎃점 모양이 다름', (d) => ps(d.blocks).forEach((p) => (p.text = p.text.replace(/·/g, 'ㆍ')))],
];

(async () => {
  let fail = 0, n = 0; const files = fs.readdirSync(dir).filter((f) => /\.hwpx?$/i.test(f)), docs = [];
  if (!files.length) { console.error('폴더에 한글 신청서가 없습니다. 가상 자료 시험은 python3 tests/regression.py로 실행하세요.'); process.exit(2); }
  for (const f of files) {
    const t = process.hrtime.bigint(), d = await R.read(fs.readFileSync(path.join(dir, f))), r = run(d), ms = Number(process.hrtime.bigint() - t) / 1e6;
    const bad = r.items.filter((i) => i.level === 'fix' || i.level === 'unread'); n++; if (bad.length) fail++;
    console.log(`${bad.length ? '실패' : '통과'}  원본 ${f} (${ms.toFixed(0)}ms)`, bad.map((i) => i.title).join(' / ')); docs.push([f, d]);
  }
  for (const [name, id, brk] of BREAK) {
    const miss = [];
    for (const [f, d] of docs) { const c = clone(d); n++; try { brk(c); if (!run(c).items.some((i) => i.id === id && (i.level === 'fix' || i.level === 'check' && id === 'teacher'))) miss.push(f.match(/\d(?=학년)/)); } catch (e) { miss.push(f.match(/\d(?=학년)/) + ':' + e.message); } }
    if (miss.length) fail += miss.length; console.log(`${miss.length ? '실패' : '통과'}  오류 찾기: ${name}${miss.length ? ' → 놓침 ' + miss.join(', ') : ''}`);
  }
  for (const [name, fn] of VARY) {
    const bad = [];
    for (const [f, d] of docs) { const c = clone(d); n++; try { fn(c); const b = run(c).items.filter((i) => i.level === 'fix' || i.level === 'unread'); if (b.length) bad.push(f.match(/\d(?=학년)/) + ': ' + b.map((i) => i.title + ' ' + i.detail).join(' / ').slice(0, 200)); } catch (e) { bad.push(e.message); } }
    if (bad.length) fail += bad.length; console.log(`${bad.length ? '실패' : '통과'}  모양만 다름: ${name}${bad.length ? '\n      ' + bad.join('\n      ') : ''}`);
  }
  // 원인 묶기: 틀린 칸 하나는 지적 하나로 묶이고, 원래 값을 되찾아야 한다
  const G = (d, r, k, v) => { const c = at(SC(d), r, k), o = nos(own(c)); set(c, String(v)); return o; };
  const ONE = [
    ['체육 계', 'cell', (d) => G(d, cell(SC(d), /^체육$/).row, 10, 90)], ['수학 1학기', 'cell', (d) => G(d, cell(SC(d), /^수학$/).row, 7, 60)],
    ['영어 계(뒤 학년)', 'cell', (d) => G(d, cell(SC(d), /^영어$/).row, 16, 80)], ['연간 2학기', 'cell', (d) => G(d, cell(SC(d), /^연간수업/).row, 9, 480)],
    ['운영 시수', 'hourmix', (d) => { set(right(F1(d), /^운영시수$/), '20시간'); }]];
  for (const [name, id, brk] of ONE) for (const [f, d] of docs) {
    const c = clone(d), old = brk(c), T = run(c).tops.filter((i) => i.level === 'fix' && i.id !== 'range'); n++;
    const okay = T.length === 1 && T[0].id === id && (!old || T[0].title.endsWith('→ ' + old.replace(',', '')));
    if (!okay) fail++; console.log(`${okay ? '통과' : '실패'}  한 묶음: ${name} ${f.match(/\d(?=학년)/)}학년${okay ? '' : ' ' + T.map((i) => i.id + ' ' + i.title).join(' / ')}`);
  }
  // 지난 결과와 비교
  const cmp = (a, b) => { const r = Q.compare(run(a).tops, run(b).tops); return ['fixed', 'left', 'added', 'unknown'].map((k) => r[k].length).join(); };
  for (const [name, id, brk] of BREAK) {
    const miss = [];
    for (const [f, d] of docs) {
      const c = clone(d); brk(c); n++; const k = run(c).tops.filter((i) => ['fix', 'check', 'unread', 'hold'].includes(i.level)).length, base = run(d).tops.filter((i) => i.level === 'check').length;
      const a = cmp(c, d), b = cmp(c, c), e = cmp(d, c); if (base) continue;
      if (a !== `${k},0,0,0` || b !== `0,${k},0,0` || e !== `0,0,${k},0`) miss.push(`${f.match(/\d(?=학년)/)}: ${a} / ${b} / ${e} (${k})`);
    }
    if (miss.length) fail += miss.length; console.log(`${miss.length ? '실패' : '통과'}  비교: ${name}${miss.length ? ' ' + miss.join(' ; ') : ''}`);
  }
  const D0 = docs[0][1], mk = (...f) => { const c = clone(D0); f.forEach((g) => g(c)); return c; };
  const pe = (v) => (d) => G(d, cell(SC(d), /^수학$/).row, 10, v), en = (d) => G(d, cell(SC(d), /^영어$/).row, 16, 80), cutS = (d) => { const t = SC(d); (function g(bs) { for (let i = bs.length - 1; i >= 0; i--) { if (bs[i] === t) bs.splice(i, 1); else if (bs[i].type === 'table') bs[i].cells.forEach((c) => g(c.blocks)); } })(d.blocks); };
  const miss = (...ns) => (d) => ns.forEach((k) => { const c = less(d)[k], t = UN(d).find((t) => t.cells.includes(c)); t.cells = t.cells.filter((x) => x !== c); });
  for (const [name, a, b, want] of [['값만 바뀌면 남음', mk(pe(130)), mk(pe(131)), '0,1,0,0'], ['다른 칸이 틀리면 고쳐짐과 새로 생김', mk(pe(131)), mk(en), '1,0,1,0'], ['빠진 차시를 일부만 고침', mk(miss(2, 5)), mk(miss(6)), '0,1,0,0'], ['편성표를 빼면 확인 못 함', mk(pe(131)), mk(cutS), '0,0,1,1']]) {
    const r = cmp(a, b); n++; if (r !== want) fail++; console.log(`${r === want ? '통과' : '실패'}  비교: ${name} ${r === want ? '' : r + ' 기대 ' + want}`);
  }
  // 여러 신청서 비교
  const info = (a) => Object.assign({ district: '여수', year: 2027, school: '여수서초등학교', name: '가', grade: 3, sem: 1, hours: 29, file: 'x' }, a);
  const cr = (l) => Q.cross(l.map(info)).flat().map((i) => i.id + i.level).join(',');
  for (const [name, l, want, no] of [['같은 활동명', [{}, { grade: 4 }], 'xnamefix'], ['학교가 다르면 같은 이름 가능', [{}, { school: '여수동초등학교', grade: 4 }], null, 'xname'], ['두 활동의 합 29', [{ hours: 12 }, { name: '나', hours: 17 }], 'xsumpass'], ['두 활동의 합 부족', [{ hours: 12 }, { name: '나', hours: 10 }], 'xsumcheck'], ['한 학기 4개', [{}, { name: '나' }, { name: '다' }, { name: '라' }], 'xmaxfix']]) {
    const r = cr(l), ok = (!want || r.includes(want)) && (!no || !r.includes(no)); n++; if (!ok) fail++; console.log(`${ok ? '통과' : '실패'}  함께 비교: ${name}`);
  }
  // 손상되거나 다른 파일
  for (const [name, b] of [['빈 파일', new Uint8Array(0)], ['글자 파일', new TextEncoder().encode('안녕하세요')], ['잘린 한글 파일', new Uint8Array(fs.readFileSync(path.join(dir, files[0]))).subarray(0, 5000)]]) {
    n++; try { await R.read(b); fail++; console.log('실패  열리면 안 됨: ' + name); } catch (e) { console.log(`통과  ${name}: ${e.message}`); }
  }
  console.log(`\n시험 ${n}개 중 실패 ${fail}개`); process.exit(fail ? 1 : 0);
})();
