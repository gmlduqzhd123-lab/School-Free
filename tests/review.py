"""브라우저의 파일 선택·인쇄 본문과 저장 후 재개를 가상 시험 자료로 점검한다."""
import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from playwright.sync_api import sync_playwright, expect
from browser import SECTION, form, hwpx
from regression import document


def check(page, root, url, originals):
    errors, dialogs = [], []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    def answer(dlg):
        dialogs.append(dlg.message)
        dlg.accept()
    page.on('dialog', answer)
    page.set_default_timeout(6000)
    page.goto(url)
    q = page.locator
    modal = q('#modal')
    field = lambda name: q('#detail').get_by_label(name, exact=True)
    click = lambda sel: q(sel).click()
    close = lambda: page.keyboard.press('Escape')
    def load(*paths):
        page.evaluate("window.prev=document.querySelector('#status p')")
        with page.expect_file_chooser() as picked:
            click('#drop')
        picked.value.set_files(list(paths))
        page.wait_for_function("""document.querySelector('#loading').hidden &&
                              window.prev!==document.querySelector('#status p')""")
        expect(q('#status .bad')).to_have_count(0)
    def save(path, sel='#modal .main'):
        with page.expect_download() as dl:
            click(sel)
        dl.value.save_as(path)
        return path
    def restore(path):
        q('#recordFile').set_input_files(path)
        expect(modal).to_contain_text('원본 일치 1건')
        click('#modal .main')
    def letters(kind):
        click('#letters')
        modal.get_by_label('문서 종류').select_option(kind)
    def set_print():
        page.evaluate("window.print=()=>window.printed=document.querySelector('#printReport').innerText")
    def verify_print(included, excluded):
        click('#modal .main')
        text = page.evaluate('window.printed')
        assert included in text and all(w not in text for w in excluded),text

    a = form(root/'숲길.hwpx', '여수서초등학교', 14, '숲길 산책')
    b = form(root/'두번째.hwpx', '여수동초등학교', 15, '숲길 산책')
    c = form(root/'세번째.hwpx', '나주초등학교', 29, '동네')
    load(a, b, c)
    expect(q('.gauge')).not_to_contain_text('시수 충족')
    expect(q('.file').first).not_to_contain_text('false')
    for w,h in [(1366,768),(768,1024),(390,844),(320,568)]:
        page.set_viewport_size({'width':w,'height':h})
        page.evaluate('scrollTo(0,0)')
        expect(q('.spotlight .t')).to_be_in_viewport(ratio=1)
        assert page.evaluate('document.body.scrollWidth<=innerWidth')
        if w<=390:
            assert q('.spotlight .t').evaluate("el=>el.getBoundingClientRect().bottom <= document.querySelector('#mobilebar').getBoundingClientRect().top")
            click('#toggleList')
            assert q('#metrics').evaluate('e=>e.scrollWidth<=e.clientWidth+1')
            close()
    first = q('.spotlight .t').text_content()
    click('#nextIssueMobile')
    assert first != q('.spotlight .t').text_content()
    q('.spotNav button').first.click()
    expect(q('.spotlight .t')).to_have_text(first)
    click('.spotlight .refButton button')
    expect(modal).to_contain_text('원문과 근거')
    close()
    page.set_viewport_size({'width':1366,'height':850})
    q('.reviewFlags button').last.click()
    expect(q('.sources')).to_have_js_property('open',True)
    expect(q('.sources .readiness')).not_to_be_empty()
    click('.sources summary')
    click('[data-mode=office]')
    q('#progress').select_option('검토 중')
    q('.fileRow input').first.check()
    field('검토 상태').select_option('검토 완료')
    expect(q('#selectedCount')).to_have_text('1건 선택 · 필터 밖 1건')
    expect(q('.file')).to_have_count(2)
    page.set_viewport_size({'width':390,'height':844})
    expect(q('#mobileSelection')).to_be_in_viewport()
    click('#mobileSelection')
    expect(modal.get_by_label('출력 범위')).to_have_value('selected')
    expect(q('.letter')).to_have_count(1)
    expect(q('.letter summary')).to_contain_text('여수서초등학교')
    close()
    page.set_viewport_size({'width':1366,'height':850})
    set_print()
    card = q('.spotlight .item')
    card.get_by_label('의견서에 넣기').uncheck()
    card.locator('.noteField summary').first.click()
    card.locator('.noteField summary').last.click()
    card.get_by_label('내부 메모').fill('학교에 전달 금지')
    card.get_by_label('학교 전달 문구').fill('해당 항목을 수정하세요')
    assert '학교에 전달 금지' not in q('#opinion').input_value()
    letters('request')
    expect(q('.letter pre')).not_to_contain_text('학교에 전달 금지')
    expect(q('.letter pre')).not_to_contain_text('해당 항목을 수정하세요')
    verify_print('보완 요청서', ['학교에 전달 금지','해당 항목을 수정하세요','여수동초등학교','나주초등학교'])
    assert '필터 밖 1건' in dialogs[-1]
    card.get_by_label('보완 요청서에 문구 추가').check()
    letters('request')
    verify_print('해당 항목을 수정하세요', ['학교에 전달 금지'])
    card.get_by_label('의견서에 넣기').check()
    letters('opinion')
    verify_print('해당 항목을 수정하세요', ['학교에 전달 금지'])
    click('#clearFilters')
    q('.fileRow input').first.uncheck()
    for btn in ['#letters','#meeting','#exportActivity']:
        click(btn)
        expect(modal.locator('.main')).to_be_disabled()
        close()
    click('#clearSelection')
    field('검토 상태').select_option('자료 보완 요청')
    expect(q('.metric').filter(has_text='회신 대기')).to_contain_text('1')
    click('.assignment button.link')
    expect(field('검토 상태')).to_have_value('재검토')
    expect(q('.auditTrail')).to_contain_text('보완 회신 접수')
    print('통과 · 첫 지적, 모바일 통계, 필터 밖 선택, 배부 문구, 빈 선택, 회신 처리')

    click('#reset')
    base = document()[len(SECTION):-len('</hs:sec>')].replace('여수서초등학교','한빛가상초등학교')
    outside = hwpx(root/'명단외.hwpx',base)
    load(outside)
    q('.priority').get_by_text('명단 외 학교 직접 확인').click()
    click('.sources summary')
    field('설립 구분').select_option('공립')
    field('교과용도서 활용 방안').select_option(index=1)
    parts = field('확보 시수 (교과·창체별 최대 10쌍)')
    parts.fill('국어 12, 사회 8, 수학 4, 과학 5')
    parts.press('Tab')
    click('#exportActivity')
    expect(q('.official summary')).to_contain_text('0건')
    expect(q('.draftForm summary')).to_contain_text('1건')
    if originals:
        template=next(originals.rglob('*붙임4*xlsx'))
        click('.draftForm summary')
        q('.draftForm input').set_input_files(template)
        with ZipFile(save(root/'초안.zip','.draftForm button')) as book:
            assert all('검토초안_' in n for n in book.namelist())
    xlsx=save(root/'재대조.xlsx')
    load(xlsx)
    field('대조할 취합표').select_option(label='재대조.xlsx · 학교용')
    expect(q('.priority')).to_contain_text('4행')
    expect(q('.rowCheck')).to_contain_text('한빛가상초등학교')
    expect(q('.sources')).not_to_contain_text('4행의 취합 정보 가져오기')
    click('.rowCheck button')
    expect(q('.sources summary')).to_contain_text('검토용 취합 가능')
    expect(q('.sources')).to_contain_text('4행의 취합 정보 가져오기')
    click('.manual summary')
    for box in q('.before input').all():
        box.check()
    field('검토 상태').select_option('검토 완료')
    expect(q('.follow input')).not_to_be_checked()
    click('#exportActivity')
    expect(q('.official summary')).to_contain_text('1건')
    if originals:
        click('.official summary')
        q('.official input').set_input_files(template)
        with ZipFile(save(root/'공식.zip','.official button')) as book:
            assert len(book.namelist())==2 and all('검토초안' not in n for n in book.namelist())
    close()
    q('.follow input').check()
    expect(field('검토 상태')).to_have_value('검토 완료')
    click('#save')
    proof=save(root/'대조기록.json')
    click('#reset')
    load(outside,xlsx)
    restore(proof)
    expect(q('.sources summary')).to_contain_text('제출 준비 완료')
    print('통과 · 명단 외 취합표 재연결·저장·복원, 초안과 공식 양식, 제출 후 기록')

    click('#reset')
    updated = form(root/'수정.hwpx','여수서초등학교',29,'숲길 산책')
    load(a,updated)
    q('#status').get_by_text('수정본으로 바꾸기',exact=True).click()
    q('.tabs button').filter(has_text='직접 확인').click()
    q('.humanCheck input').first.check()
    expect(q('.humanProgress')).to_contain_text('남음 7건')
    click('#save')
    path=save(root/'검토기록.json')
    data=json.loads(path.read_text())
    assert 'blocks' not in path.read_text() and data['files'][0]['prev']['info']['hours']==14
    page.reload()
    set_print()
    load(updated)
    restore(path)
    expect(q('.changedFields')).to_contain_text('14')
    letters('compare')
    verify_print('14 → 29', ['학교에 전달 금지'])
    q('.tabs button').filter(has_text='직접 확인').click()
    expect(q('.humanCheck input').first).to_be_checked()
    expect(q('.humanProgress')).to_contain_text('남음 7건')
    click('#vault')
    for value in modal.locator('input[type=password]').all():
        value.fill('시험용 기록 보관 암호')
    click('#modal .main')
    expect(q('#vault')).to_contain_text('임시 저장됨')
    click('#showOpinion')
    q('#opinion').fill('비우기 직전 보존')
    click('#reset')
    modal.get_by_text('목록만 비우기',exact=True).click()
    expect(q('#recovery')).to_be_visible()
    click('#status button')
    expect(q('#vault')).to_contain_text('임시 저장 꺼짐')
    expect(q('#opinion')).to_have_value('비우기 직전 보존')
    page.reload()
    load(updated)
    click('#recoveryManage')
    modal.get_by_text('임시 기록 복원',exact=True).click()
    modal.get_by_label('기록 암호').fill('시험용 기록 보관 암호')
    click('#modal .main')
    click('#modal .main')
    expect(q('#opinion')).to_have_value('비우기 직전 보존')
    expect(q('.changedFields')).to_contain_text('14')
    assert not errors, errors
    print('통과 · 직접 확인 진행률, 수정 전후표 재개, 목록만 비우기, 최신 암호화 임시 기록 보존')


if __name__=='__main__':
    with TemporaryDirectory() as folder, sync_playwright() as pw:
        exe=Path('/usr/bin/chromium')
        browser=pw.chromium.launch(executable_path=str(exe) if exe.exists() else None)
        check(browser.new_page(viewport={'width':1366,'height':768}),Path(folder),
              sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:3000/',
              Path(sys.argv[2]) if len(sys.argv)>2 else None)
        browser.close()
