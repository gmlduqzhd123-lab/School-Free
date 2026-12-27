"""실제 파일 선택 UI로 결과 요약·원문 대조·교육지원청용 선택을 오프라인에서 확인한다."""
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright
from browser import form, hwpx, SECTION
from regression import document, p, schedule


def check(page, root, url):
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.on('dialog', lambda dialog: dialog.accept())
    page.set_default_timeout(5000)
    page.goto(url)
    page.evaluate('navigator.serviceWorker.ready.then(r=>r.active.state)')
    page.context.set_offline(True)
    page.reload()
    q = page.locator
    modal = q('#modal')

    def load(*files):
        with page.expect_file_chooser() as chooser:
            q('#drop').click()
        chooser.value.set_files(list(files))
        expect(q('.issueLine').first).to_be_visible()
        expect(q('#status .bad')).to_have_count(0)

    def mismatch():
        row = q('.issueLine').filter(has_text='운영 시수 28시간').first
        if row.get_attribute('aria-expanded') != 'true':
            row.click()
        q('.spotlight .refButton button').click()
        expect(q('.pair b')).to_have_text(['28시간', '29차시'])
        expect(q('.raw mark')).to_have_text(['28시간', '29/29'])

    source = document()[len(SECTION):-len('</hs:sec>')].replace('>29시간<', '>28시간<', 1)
    load(hwpx(root/'신청서.hwpx', source), form(root/'다른학교.hwpx', '여수동초등학교', 15))
    expect(q('.resultMeta')).to_contain_text('여수서초등학교')
    expect(q('.resultStats [data-level=human]')).to_contain_text('0/8')
    expect(q('.gauge')).not_to_contain_text('43시간')
    q('.resultStats [data-level=pass]').click()
    expect(q('.issueLine .t-pass').first).to_be_visible()
    expect(q('.notes')).to_have_count(0)
    q('#reviewSwitch [data-level=todo]').click()
    mismatch()
    q('.sourceSearch').get_by_text('전체 보기').click()
    assert q('.raw>div').count() > 30
    q('.sourceSearch input').fill('운영시수')
    expect(q('.raw mark')).to_have_text(['운영 시수'])
    q('.sourceSearch').get_by_text('관련 행').click()
    expect(q('.raw mark')).to_have_text(['28시간', '29/29'])
    for width in [1440, 1024, 930, 768, 390, 320]:
        page.set_viewport_size({'width': width, 'height': 800})
        assert modal.evaluate('e=>e.scrollWidth<=e.clientWidth+1'), width
        assert q('.raw').evaluate('e=>e.scrollWidth<=e.clientWidth+1'), width
    modal.get_by_label('학교 전달 문구').fill('공개할 시수 확인 의견')
    modal.get_by_label('보완 요청서에 문구 추가').check()
    q('.noteTabs').get_by_text('내부 메모').click()
    modal.get_by_label('내부 메모').fill('비공개 메모')
    q('.compareNav [aria-label="다음 항목"]').click()
    expect(q('.compareBody h3')).not_to_contain_text('운영 시수 28시간')
    expect(modal.get_by_label('학교 전달 문구')).to_have_value('')
    q('.compareNav [aria-label="이전 항목"]').click()
    expect(modal.get_by_label('학교 전달 문구')).to_have_value('공개할 시수 확인 의견')
    expect(modal.get_by_label('보완 요청서에 문구 추가')).to_be_checked()
    q('.noteTabs').get_by_text('내부 메모').click()
    expect(modal.get_by_label('내부 메모')).to_have_value('비공개 메모')
    modal.get_by_label('의견서에 넣기').uncheck()
    page.keyboard.press('Escape')
    expect(q('.spotlight .refButton button')).to_be_focused()
    expect(q('.spotlight .notes>.act input')).not_to_be_checked()
    assert '공개할 시수 확인 의견' not in q('#opinion').input_value()
    q('.mobileTerm').click()
    expect(q('.gauge')).to_be_in_viewport()
    q('#openop').click()
    page.keyboard.press('Escape')
    expect(q('#openop')).to_be_focused()
    page.set_viewport_size({'width': 768, 'height': 900})
    expect(q('#mobilebar')).to_be_hidden()
    q('.tabletAction').last.click()
    expect(q('#opinion')).to_be_visible()
    q('#closeop').click()
    expect(q('.tabletAction').last).to_be_focused()
    page.set_viewport_size({'width': 1440, 'height': 900})
    q('[data-mode=office]').click()
    expect(q('.resultStats')).to_have_count(0)
    expect(q('.resultArt')).to_have_attribute('src', 'icons/plane.svg')
    assert q('.resultArt').evaluate('img=>img.decode().then(()=>img.naturalWidth>0)')
    with page.expect_file_chooser() as chooser:
        q('#addApplication').click()
    assert chooser.value.is_multiple()
    chooser.value.set_files([])
    q('.fileRow input').nth(1).check()
    q('#reviewSwitch [data-level=fix]').click()
    row = q('.issueRow').filter(has_text='운영 시수 28시간').first
    expect(row.locator('.pickCell input')).not_to_be_checked()
    row.locator('.pickCell input').check()
    assert '공개할 시수 확인 의견' in q('#opinion').input_value()
    assert '비공개 메모' not in q('#opinion').input_value()
    expect(q('#selectedCount')).to_contain_text('1건 선택')
    expect(q('#scopeList')).to_contain_text('여수동초등학교')
    expect(q('#scopeList')).not_to_contain_text('여수서초등학교')
    q('#returnToTable').click()
    expect(q('.compareTable thead')).to_be_visible()
    q('.file').first.click()
    expect(q('.compareTable thead')).not_to_be_visible()
    expect(q('.fileRow input').nth(1)).to_be_checked()

    # 별도 첨부를 연결해도 원래 신청서의 시수 행과 첨부의 지도계획 행을 구별한다.
    q('#reset').click()
    marker = p('학교자율시간 활동(디지털 글쓰기)')
    first, lesson = source.split(marker)
    load(hwpx(root/'첫장.hwpx', first),
         hwpx(root/'별도수업.hwpx', marker + lesson[:lesson.rfind('<hp:tbl')].replace(schedule(), '')))
    q('.sources summary').click()
    link = q('#detail').get_by_label('세부 지도계획·교육과정', exact=True)
    link.select_option(value=link.locator('option').filter(has_text='별도수업.hwpx').get_attribute('value'))
    mismatch()
    expect(q('.sourceHead')).to_contain_text('별도수업.hwpx')
    expect(q('.raw b').first).to_contain_text('첫장.hwpx')
    q('.compareNav [aria-label="다음 항목"]').click()
    title = q('.compareBody h3').inner_text()
    page.keyboard.press('Escape')
    expect(q('.spotlight .issueLine')).to_contain_text(title)
    assert not errors, errors
    print('통과 · 결과 분류, 시수·차시 대조, 첨부 출처, 문구·메모 분리, 의견서와 학교 선택, 원문 이동과 폭')


if __name__ == '__main__':
    with TemporaryDirectory() as tmp, sync_playwright() as pw:
        exe = Path('/usr/bin/chromium')
        browser = pw.chromium.launch(executable_path=str(exe) if exe.exists() else None)
        check(browser.new_page(viewport={'width': 1440, 'height': 900}), Path(tmp),
              sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:3000/')
        browser.close()
