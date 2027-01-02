"""가상 HWPX로 검토 화면의 이동, 시수 표시, 메모와 출력 대상 분리를 확인한다."""
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright
from browser import form


def check(page, root, url):
    q = page.locator
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.set_default_timeout(5000)
    page.goto(url)
    page.evaluate("navigator.serviceWorker.ready.then(r=>r.active.state)")
    page.context.set_offline(True)
    page.reload()

    def resize(width, height):
        page.set_viewport_size({'width': width, 'height': height})
        page.evaluate("() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))")
        page.evaluate('scrollTo(0,0)')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), width

    def unobscured(selector):
        assert q(selector).evaluate("""e=>{
            const r=e.getBoundingClientRect();
            return r.top>=0 && r.bottom<=innerHeight &&
                [r.top+6,r.bottom-6].every(y=>e.contains(document.elementFromPoint(r.x+r.width/2,y)));
        }"""), (selector, q(selector).bounding_box())

    # 취소 직후 다시 여는 동안에도 Chromium의 파일 선택 이벤트를 계속 관찰한다.
    # 일회성 리스너만 쓰면 두 번째 창을 가로채기 전에 헤드리스 브라우저가 취소할 수 있다.
    dialogs = []
    page.on('filechooser', lambda event: dialogs.append(event))

    def open_files(*files):
        q('#file').focus()
        with page.expect_file_chooser() as dialog:
            page.keyboard.press('Enter')
        assert dialogs == [chooser.value, dialog.value]
        assert dialog.value.is_multiple() and dialog.value.element.get_attribute('id') == 'file'
        dialog.value.set_files(list(files))
        expect(q('.file')).to_have_count(len(files))
        expect(q('#status .bad')).to_have_count(0)

    a = form(root/'하나.hwpx','여수서초등학교',14,'숲길 산책')
    b = form(root/'둘.hwpx','여수서초등학교',15,'반딧불 여행')
    c = form(root/'셋.hwpx','여수동초등학교',29,'마을 탐구')
    # 네트워크 없이도 시안의 글꼴과 그림이 로드되고 두 단추를 바로 쓸 수 있어야 한다.
    assert page.evaluate("document.fonts.load('795 36px Pretendard', '신청서').then(f=>f.length>0)")
    assert q('.folder img').evaluate('img=>img.complete && img.naturalWidth>0')
    for w,h in [(1440,900),(1024,768),(831,768),(768,1024),(390,844),(320,568)]:
        resize(w,h)
        for mode, title in [('office','여러 학교'), ('school','신청서를 선택해')]:
            q('[data-mode='+mode+']').click()
            expect(q('#modeTitle')).to_contain_text(title)
            unobscured('#drop b')
            unobscured('#resumeReview')
            expect(q('#drop')).to_have_css('background-color','rgb(38, 86, 235)')
    q('#quickGuide').press('Enter')
    expect(q('#modal')).to_contain_text('원문 대조')
    page.keyboard.press('Escape')
    expect(q('#quickGuide')).to_be_focused()
    with page.expect_file_chooser() as chooser:
        q('.folder img').click()
    assert chooser.value.is_multiple()
    chooser.value.set_files([])
    expect(q('#welcome')).to_be_visible()
    resize(390,844)
    open_files(a,b,c)
    expect(q('#mobilebar button:visible')).to_have_count(3)
    unobscured('.spotlight .refButton button')
    expect(q('.reviewFlags')).to_contain_text('이 활동 14시간')
    expect(q('.reviewFlags')).to_contain_text('학기 29/29시간')
    expect(q('.gauge')).to_contain_text('14 + 15 = 29')
    q('#nextIssueMobile').click()
    expect(q('.docName')).to_have_text('하나.hwpx')
    expect(q('.spotNav b')).to_contain_text('2 / 16')
    q('#nextMobile').click()
    expect(q('.docName')).to_have_text('둘.hwpx')
    q('#prevMobile').click()
    expect(q('.spotNav b')).to_contain_text('2 / 16')
    q('.indexJump').click()
    expect(q('.issueLine').nth(1)).to_be_focused()
    q('.issueLine').nth(5).press('Enter')
    expect(q('.spotNav b')).to_contain_text('6 / 16')
    expect(q('.spotlight')).to_be_focused()

    resize(1366,768)
    expect(q('.issueLine')).to_have_count(16)
    expect(q('.spotlight')).to_have_count(1)
    expect(q('.notes input[type=text]:visible')).to_have_count(0)
    q('.noteField summary').first.press('Enter')
    q('.noteField input[type=text]').first.fill('비공개 협의 내용')
    q('.noteField summary').last.click()
    q('.noteField input[type=text]').last.fill('계획을 확인하세요')
    q('.notes').get_by_label('의견서에 넣기').check()
    q('.notes').get_by_label('보완 요청서에 문구 추가').check()
    q('.spotNav .nextIssue').click()
    expect(q('.notes input[type=text]:visible')).to_have_count(0)
    q('.issueLine').nth(5).click()
    expect(q('.noteField input[type=text]').first).to_have_value('비공개 협의 내용')
    expect(q('.notes').get_by_label('보완 요청서에 문구 추가')).to_be_checked()
    q('.spotlight .refButton button').press('Enter')
    expect(q('#modal')).to_be_visible()
    page.keyboard.press('Escape')
    expect(q('.spotlight .refButton button')).to_be_focused()
    q('#showOpinion').click()
    expect(q('#opinion')).to_be_visible()
    assert '비공개 협의 내용' not in q('#opinion').input_value()
    assert '계획을 확인하세요' in q('#opinion').input_value()
    q('#opinion').fill('숲길 산책 검토 초안')
    q('#reviewSwitch button').first.click()
    expect(q('.spotNav b')).to_contain_text('6 / 16')
    q('#showOpinion').click()
    expect(q('#opinion')).to_have_value('숲길 산책 검토 초안')
    q('#reviewSwitch button').first.click()

    q('[data-mode=office]').click()
    expect(q('.compareTable tbody tr')).to_have_count(3)
    q('.fileRow input').first.check()
    q('.file').nth(1).press('Enter')
    expect(q('#reading')).to_contain_text('반딧불 여행')
    expect(q('#scopeList')).to_contain_text('숲길 산책')
    expect(q('#scopeList')).not_to_contain_text('반딧불 여행')
    q('#returnToTable').click()
    expect(q('.file').nth(1)).to_be_focused()
    q('#search').fill('마을')
    expect(q('#scopeName')).to_contain_text('필터 밖 1건')
    expect(q('#scopeList')).to_contain_text('여수서초등학교')
    assert 'false' not in q('#selectionBar').inner_text()
    q('#inspectSelection').click()
    expect(q('.letterSummary')).to_contain_text('여수서초등학교')
    expect(q('.letterSummary')).not_to_contain_text('여수동초등학교')
    page.evaluate("window.print=()=>window.out=document.querySelector('#printReport').innerText")
    page.once('dialog', lambda dialog: dialog.accept())
    q('#modal .main').click()
    printed=page.evaluate('window.out')
    assert '숲길 산책 검토 초안' in printed
    assert all(t not in printed for t in ('비공개 협의 내용','마을 탐구','반딧불 여행'))
    q('#clearFilters').click()
    q('.file').first.click()
    for w,h in [(1440,900),(1251,800),(1250,800),(1100,768),(1024,768),(768,1024),
                (761,650),(760,650),(683,384),(412,915),(390,844),(360,640),(320,568)]:
        resize(w,h)
        if w > 760:
            expect(q('.compareTable')).to_be_visible()
            for selector in ('#files','#selectionBar','#returnBar'):
                assert q(selector).evaluate('e=>e.scrollWidth<=e.clientWidth+1'), (w,selector)
        else:
            expect(q('#mobilebar button:visible')).to_have_count(3)
            unobscured('#mobileSelection')
            if h >= 844:
                unobscured('.spotlight .refButton button')
            q('#toggleList').click()
            assert q('#rail').evaluate('e=>e.scrollWidth<=e.clientWidth+1'), w
            page.keyboard.press('Escape')
    q('.spotlight .refButton button').click()
    expect(q('#modal')).to_contain_text('원문과 근거')
    page.keyboard.press('Escape')
    q('#openop').click()
    expect(q('#opinion')).to_have_value('숲길 산책 검토 초안')
    assert q('#side').evaluate("e=>getComputedStyle(e).backgroundColor==='rgb(255, 255, 255)'")
    page.keyboard.press('Escape')
    assert not errors, errors
    print('통과 · 오프라인 키보드 파일 선택, 모바일 이동·가림, 지적 16개, 메모·초안, 비교표 선택 및 인쇄, 13개 화면 크기')


if __name__ == '__main__':
    with TemporaryDirectory() as tmp, sync_playwright() as pw:
        exe = Path('/usr/bin/chromium')
        browser = pw.chromium.launch(executable_path=str(exe) if exe.exists() else None)
        check(browser.new_page(),Path(tmp),sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:3000/')
        browser.close()
