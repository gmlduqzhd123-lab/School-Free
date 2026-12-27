"""파일 선택부터 학교별 인쇄 및 기기 기록 복구까지 검증한다. 실제 학교 신청서를 사용하지 않는다."""
import json
import shutil
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
from playwright.sync_api import sync_playwright, expect
from browser import form, hwpx, SECTION
from regression import document, p, schedule


def body(f):
    with ZipFile(f) as z:
        return z.read('Contents/section0.xml').decode()[len(SECTION):-len('</hs:sec>')]


def run(page, root, url):
    errors = []
    page.set_default_timeout(6000)
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.on('dialog',lambda d: d.accept())
    page.goto(url)
    page.evaluate('navigator.serviceWorker.ready.then(r=>r.active.state)')
    page.context.set_offline(True)
    page.reload()
    q=page.locator
    field=lambda name: q('#detail').get_by_label(name,exact=True)
    click=lambda sel: q(sel).click()
    modal=q('#modal')
    def load(*files):
        page.evaluate("window.previousStatus=document.querySelector('#status p')")
        with page.expect_file_chooser() as chooser:
            click('#drop strong')
        chooser.value.set_files(list(files))
        page.wait_for_function("""document.querySelector('#loading').hidden &&
        window.previousStatus !== document.querySelector('#status p')""")
        expect(q('#status .bad')).to_have_count(0)
    def edit(label,text):
        field(label).fill(text)
        field(label).press('Tab')
    def save(path):
        with page.expect_download() as dl:
            click('#modal .main')
        dl.value.save_as(path)
        return path
    def choose_link(label,contains):
        option=field(label).locator('option').filter(has_text=contains)
        field(label).select_option(value=option.get_attribute('value'))
    a=form(root/'첫째.hwpx','여수서초등학교',14,'숲 탐구')
    b=form(root/'둘째.hwpx','여수서초등학교',15,'바다 탐구')
    c=form(root/'셋째.hwpx','여수동초등학교',15,'숲 탐구')
    copy=root/'복사.hwpx'
    shutil.copyfile(a,copy)
    page.evaluate("window.print=()=>window.output=document.querySelector('#printReport').textContent")
    click('[data-mode=office]')
    load(a,copy)
    expect(q('.file')).to_have_count(1)
    expect(q('#status')).to_contain_text('동일 원본')
    assert 'undefined' not in q('#rail').inner_text()
    q('.noteField summary').first.click()
    q('.item input[type=text]').first.fill('이전 메모')
    click('#showOpinion')
    q('#opinion').fill('수정본으로 이어받을 의견')
    load(a)
    expect(q('#opinion')).to_have_value('수정본으로 이어받을 의견')
    updated=form(root/'수정.hwpx','여수서초등학교',29,'숲 탐구')
    load(updated)
    expect(q('.gauge')).to_contain_text('합계 보류')
    q('#status').get_by_text('수정본으로 바꾸기',exact=True).click()
    expect(q('.file')).to_have_count(1)
    expect(q('#opinion')).to_have_value('수정본으로 이어받을 의견')
    expect(field('검토 상태')).to_have_value('재검토')
    click('#letters')
    modal.get_by_label('문서 종류').select_option('compare')
    click('#modal .main')
    assert '14 → 29' in page.evaluate('window.output')
    q('.tabs button').filter(has_text='고칠 곳').click()
    expect(q('#detail input[placeholder="덧붙일 말"]').first).to_have_value('이전 메모')
    click('#status button')
    expect(q('.file')).to_have_count(2)
    click('#reset')
    # 시작하자마자 중단해도 이전 목록이 유지되어야 한다.
    page.evaluate("""() => {
      const box=document.querySelector('#loading');
      const watcher=new MutationObserver(()=>{
        if (!box.hidden) { document.querySelector('#cancelLoad').click(); watcher.disconnect(); }
      });
      watcher.observe(box,{attributes:true});
    }""")
    q('#file').set_input_files([a,b,c])
    expect(q('#status')).to_contain_text('중단')
    expect(q('.file')).to_have_count(0)
    load(hwpx(root/'여러학교.hwpx',body(a)+body(c)))
    expect(q('.file')).to_have_count(2)
    expect(q('.gauge')).not_to_contain_text('시수 충족')
    expect(q('#detail')).not_to_contain_text('다른 신청서와 같습니다')
    click('#reset')
    load(a,b,c)
    expect(q('.gauge')).to_contain_text('14 + 15 = 29')
    q('#search').fill('바다 탐구')
    q('#board summary').first.click()
    expect(q('.matrix')).to_contain_text('29시간 시수 충족')
    expect(q('#board')).to_contain_text('소계 15시간')
    click('#meeting')
    click('#modal .main')
    out=page.evaluate('window.output')
    assert '소계 15시간' in out and '29시간' in out and '여수동초' not in out
    q('#board summary').first.click()
    click('#clearFilters')
    q('.fileRow input').nth(1).check()
    click('#letters')
    expect(modal.get_by_label('출력 범위')).to_have_value('selected')
    modal.get_by_label('문서 종류').select_option('request')
    expect(q('.letter')).to_have_count(1)
    click('#modal .main')
    out=page.evaluate('window.output')
    assert '보완 요청서' in out and '바다 탐구' in out and '여수동초' not in out
    click('#clearFilters')
    q('.file').nth(0).click()
    click('#editBase')
    edit('운영 시수','16')
    q('.changes button').filter(has_text='운영 시수 원본 복원').click()
    expect(q('.gauge')).to_contain_text('14 + 15 = 29')
    q('#detail').get_by_text('목록에서 빼기',exact=True).click()
    click('#showOpinion')
    q('#opinion').fill('다른 신청서 편집 유지')
    click('#status button')
    expect(q('.file')).to_have_count(3)
    q('.file').nth(1).click()
    expect(q('#opinion')).to_have_value('다른 신청서 편집 유지')
    click('#reset')
    source=document()[len(SECTION):-len('</hs:sec>')]
    marker=p('학교자율시간 활동(디지털 글쓰기)')
    first,lesson=source.split(marker)
    check=lesson[lesson.rfind('<hp:tbl'):]
    materials=[hwpx(root/'신청.hwpx',first),
               hwpx(root/'수업.hwpx',marker+lesson[:lesson.rfind('<hp:tbl')].replace(schedule(),'')),
               hwpx(root/'점검.hwpx',check),hwpx(root/'배당.hwpx',schedule())]
    load(*materials)
    expect(q('.file')).to_have_count(1)
    click('.sources summary')
    choose_link('세부 지도계획·교육과정','수업.hwpx')
    choose_link('개설 체크리스트','점검.hwpx')
    choose_link('별도 편성표','배당.hwpx')
    for name in ['신청서','체크리스트','세부 계획','편성표']:
        expect(q('.bundle')).to_contain_text(name+' ✓')
    field('설립 구분').select_option('공립')
    field('교과용도서 활용 방안').select_option(index=1)
    edit('확보 시수 (교과·창체별 최대 10쌍)','사회 29')
    expect(q('.partTotal')).to_contain_text('배분 불일치')
    expect(q('#detail')).to_contain_text('한글 편성표의 감축 교과와 확보 시수가 다릅니다')
    expect(q('.sources summary')).to_contain_text('취합 제외')
    edit('확보 시수 (교과·창체별 최대 10쌍)','국어 12, 사회 8, 수학 4, 과학 5')
    expect(q('.sources summary')).to_contain_text('검토용 취합 가능')
    click('.record summary')
    edit('담당자','가상담당')
    edit('검토 차수','2')
    field('검토 상태').select_option('자료 보완 요청')
    expect(q('.auditTrail')).to_contain_text('보완 요청')
    click('#showOpinion')
    click('#phrases')
    modal.get_by_label('추가할 문구').fill('암호화 의견 예시')
    modal.get_by_text('목록에 추가',exact=True).click()
    q('.phrases .row').last.get_by_text('삽입').click()
    assert '암호화 의견 예시' in q('#opinion').input_value()
    key='검토 테스트 2027 임시 암호'
    def fill_password():
        modal.get_by_label('암호 (10자 이상)',exact=True).fill(key)
        modal.get_by_label('암호 확인',exact=True).fill(key)
    assert page.evaluate("localStorage.getItem('school-free:2027:backup:1')") is None
    click('#save')
    q('#encrypt').check()
    fill_password()
    path=save(root/'잠금.json')
    assert '가상담당' not in path.read_text() and '여수' not in path.read_text()
    q('#recordFile').set_input_files(path)
    modal.get_by_label('기록 암호').fill('잘못 쓴 암호')
    click('#modal .main')
    expect(modal).to_contain_text('암호가 맞지')
    modal.get_by_label('기록 암호').fill(key)
    click('#modal .main')
    expect(modal).to_contain_text('원본 일치 1건')
    click('#modal .main')
    click('#vault')
    fill_password()
    click('#modal .main')
    expect(q('#vault')).to_contain_text('임시 저장됨')
    click('#showOpinion')
    q('#opinion').fill('복구 대상 긴 문장')
    expect(q('#vault')).to_contain_text('임시 저장됨')
    local=page.evaluate("localStorage.getItem('school-free:2027:backup:1')")
    assert all(t not in local for t in ['가상담당','복구 대상','여수서초',key])
    page.reload()
    expect(q('#recovery')).to_be_visible()
    load(*materials)
    click('#recoveryManage')
    modal.get_by_text('임시 기록 복원',exact=True).click()
    modal.get_by_label('기록 암호').fill(key)
    click('#modal .main')
    expect(modal).to_contain_text('원본 일치 1건')
    expect(modal).not_to_contain_text('다시 선택해야')
    click('#modal .main')
    expect(q('#opinion')).to_have_value('복구 대상 긴 문장')
    click('.record summary')
    expect(field('담당자')).to_have_value('가상담당')
    expect(field('검토 차수')).to_have_value('2')
    click('#recoveryManage')
    modal.get_by_text('임시 기록 삭제',exact=True).click()
    assert page.evaluate("localStorage.getItem('school-free:2027:backup:1')") is None
    click('#diagnostic')
    diag=json.loads(save(root/'진단.json').read_text())
    assert diag['forms']==1 and all(type(v) in [bool,int] for k,v in diag.items() if k!='version')
    page.keyboard.press('Escape')
    page.evaluate("""s=>{const e=JSON.parse(s); e.expires=Date.now()-100;
      localStorage.setItem('school-free:2027:backup:1', JSON.stringify(e));
      window.dispatchEvent(new Event('pageshow'));}""",local)
    assert page.evaluate("localStorage.getItem('school-free:2027:backup:1')") is None
    page.set_viewport_size({'width':320,'height':568})
    click('#toggleList')
    for _ in range(10):
        page.keyboard.press('Shift+Tab')
        assert page.evaluate("!!document.activeElement.closest('#rail')")
    page.keyboard.press('Escape')
    click('#openop')
    page.keyboard.press('Tab')
    assert page.evaluate("!!document.activeElement.closest('#side')")
    page.keyboard.press('Escape')
    click('#moreTools')
    click('#exportActivity')
    for sel in ['#modal','.scroll','.previewBody']:
        assert q(sel).first.evaluate('e=>e.scrollWidth<=e.clientWidth+1'),sel
    assert not errors,errors
    print('통과 · 복수 신청서·첨부 연결, 부분 시수, 학교별 인쇄, 담당 이력, 암호화·임시 저장·복원·삭제, 진단, 좁은 화면과 키보드')


if __name__=='__main__':
    with TemporaryDirectory() as folder, sync_playwright() as pw:
        exe=Path('/usr/bin/chromium')
        browser=pw.chromium.launch(executable_path=str(exe) if exe.exists() else None)
        run(browser.new_page(viewport={'width':1366,'height':850}),Path(folder),
            sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:3000/')
        browser.close()
