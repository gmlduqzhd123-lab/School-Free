"""가상 자료로 취합 범위, 기록 복원, 키보드, 모바일과 인쇄 동작을 확인한다."""
import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import openpyxl
from playwright.sync_api import sync_playwright, expect
from browser import form, plan


def check(page, root):
    page.set_default_timeout(4500)
    page.on('dialog', lambda dialog: dialog.accept())
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:3000/')
    page.evaluate('navigator.serviceWorker.ready.then(r => r.active.state)')
    page.context.set_offline(True)
    page.reload()
    q = page.locator
    detail = q('#detail')
    modal = q('#modal')
    field = lambda name: detail.get_by_label(name, exact=True)

    def load(*files):
        with page.expect_file_chooser() as select:
            q('#drop strong').click()
        select.value.set_files(list(files))
        page.wait_for_function("""!document.querySelector('#status').textContent.includes('읽는 중')
                                 && document.querySelector('#status').textContent.length""")
        expect(q('#status .bad')).to_have_count(0)

    def save(name):
        with page.expect_download() as dl:
            modal.locator('.main').click()
        dl.value.save_as(root / name)
        return root / name

    def fill(name, value):
        field(name).fill(value)
        field(name).press('Tab')

    def prepare():
        detail.locator('.sources summary').click()
        field('설립 구분').select_option(label='공립')
        field('교과용도서 활용 방안').select_option(label='교과서 없이 교수.학습 자료 활용')
        source = '확보 시수 (교과·창체별 최대 10쌍)'
        field(source).fill('국어 10, 사회 10')
        expect(q('.partTotal')).to_contain_text('9시간 부족')
        fill(source, '국어 10, 사회 10, 창체 9')
        expect(q('.partTotal')).to_contain_text('일치')

    def preview():
        q('#exportActivity').click()
        expect(modal).to_be_visible()
        expect(q('.ranges [aria-pressed=true]')).to_contain_text('현재 필터' if q('#selectedCount').inner_text().startswith('0건') else '직접 선택')

    def restore(path):
        q('#recordFile').set_input_files(path)
        expect(modal).to_be_visible()

    expect(q('[data-mode=school]')).to_have_attribute('aria-pressed', 'true')
    q('#home').press('Enter')
    expect(q('#file')).to_be_focused()
    expect(q('#notice')).to_contain_text('첫 화면')
    expect(q('#resumeBar')).to_be_hidden()
    q('[data-mode=office]').click()
    a = form(root / '가.hwpx', '', 14)
    b = form(root / '나.hwpx', '', 15, '바다 탐구')
    load(a, b)
    assert q('.priority').bounding_box()['y'] < 768
    q('.priority .locate').click()
    expect(field('학교')).to_be_focused()
    expect(field('검토 상태').locator('[value="검토 완료"]')).to_have_js_property('disabled', True)
    expect(q('.gauge')).to_contain_text('개별 시수')
    expect(q('.gauge')).to_contain_text('합계 보류')
    preview()
    empty = openpyxl.load_workbook(save('exclusions.xlsx'))
    assert empty.sheetnames == ['검토 내역']
    assert empty.active.max_row == 3
    fill('학교', '동강초등학교')
    expect(field('교육지원청')).to_be_focused()
    field('교육지원청').select_option(label='나주')
    expect(field('검토 상태').locator('[value="검토 완료"]')).to_have_js_property('disabled', False)
    detail.get_by_role('button', name='다음 보류 건 →').click()
    expect(detail.locator('.docName')).to_have_text('나.hwpx')
    fill('학교', '동강초등학교')
    field('교육지원청').select_option(label='나주')
    expect(q('.gauge')).to_contain_text('14 + 15 = 29')
    detail.get_by_text('원문 보기', exact=True).click()
    modal.get_by_label('원문 검색').fill('15시간')
    expect(modal.locator('.raw')).to_contain_text('운영 시수')
    page.keyboard.press('Escape')
    field('교육지원청').select_option(label='고흥')
    expect(q('.gauge')).to_contain_text('14시간 부족')
    q('#reset').click()

    a = form(root / '여수.hwpx', '여수서초등학교', 29, '숲길', grade=3)
    b = form(root / '나주.hwpx', '동강초등학교', 29, '다른학교용자료')
    sheet = plan(root / '시수.xlsx')
    load(sheet)
    q('.brand').click()
    expect(q('#reviewCount')).to_contain_text('대조 자료 1개')
    expect(q('#evidence')).to_be_hidden()
    q('#resumeReview').click()
    expect(q('#evidence')).to_be_visible()
    expect(q('#work')).to_be_hidden()
    q('.year').click()
    expect(q('#drop b')).to_have_text('파일 추가')
    load(a, b)
    expect(q('#resumeBar')).to_be_hidden()
    expect(detail).not_to_contain_text('false')
    prepare()
    field('별도 편성표').select_option(label='시수.xlsx · 3~4학년')
    field('검토 상태').select_option(label='검토 완료')
    q('.noteField summary').first.click()
    q('.item input[type=text]').first.fill('확인 메모')
    q('#showOpinion').click()
    q('#opinion').fill('의견서 초안')
    q('.file').nth(1).click()
    field('교육지원청').select_option(label='나주')
    prepare()
    q('#search').fill('숲길')
    expect(q('.file')).to_have_count(1)
    expect(detail.locator('.docName')).to_have_text('여수.hwpx')
    q('#grade').select_option(label='3학년')
    q('#district').select_option(label='여수')
    q('#progress').select_option(label='검토 완료')
    q('#selectAll').check()
    q('#home h1').click()
    expect(q('#welcome')).to_be_visible()
    expect(q('#work')).to_be_hidden()
    expect(q('#metrics')).to_be_hidden()
    expect(q('#reviewCount')).to_contain_text('신청서 2건 · 대조 자료 1개')
    expect(q('#resumeReview')).to_be_focused()
    page.keyboard.press('Enter')
    expect(q('#search')).to_have_value('숲길')
    expect(q('#selectedCount')).to_have_text('1건 선택')
    expect(q('#opinion')).to_have_value('의견서 초안')
    expect(q('.item input[type=text]').first).to_have_value('확인 메모')
    q('#clearFilters').click()
    expect(q('#notice')).to_contain_text('초기화했습니다')
    for selector in ('#search', '#grade', '#district', '#progress'):
        expect(q(selector)).to_have_value('')
    expect(q('#selectedCount')).to_have_text('1건 선택')
    q('#clearSelection').click()
    expect(q('#selectedCount')).to_have_text('0건 선택')
    expect(q('.file')).to_have_count(2)
    q('#clearFilters').click()
    expect(q('#notice')).to_contain_text('이미 전체 2건')
    expect(q('#opinion')).to_have_value('의견서 초안')
    q('#search').fill('없는키워드')
    expect(q('.file')).to_have_count(0)
    expect(detail).to_contain_text('표시할 신청서가 없습니다')
    detail.get_by_text('목록 전체 보기').click()
    expect(q('.file')).to_have_count(2)
    q('#home').press('Enter')
    q('#clearReview').click()
    expect(q('#resumeBar')).to_be_hidden()
    expect(q('#work')).to_be_hidden()
    q('#status button').click()
    expect(q('.file')).to_have_count(2)
    expect(q('#opinion')).to_have_value('의견서 초안')
    expect(q('#evidence')).to_be_visible()
    expect(detail).not_to_contain_text('false')
    q('#grade').select_option(label='3학년')
    expect(q('.file')).to_have_count(1)
    q('#grade').select_option('')
    q('#district').select_option(label='여수')
    expect(q('.file')).to_have_count(1)
    preview()
    expect(modal).not_to_contain_text('다른학교용자료')
    book = openpyxl.load_workbook(save('filtered.xlsx'))
    assert book.sheetnames == ['학교용', '교육지원청용', '검토 내역']
    for ws, base in zip(book, [3, 6, 1]):
        assert ws.max_row == base + 1
        assert ws.cell(base + 1, 2).value == '여수'
        assert '다른학교용자료' not in str(list(ws.values))
    preview()
    modal.locator('[value="all"]').click()
    expect(modal).to_contain_text('여러 관할')
    assert openpyxl.load_workbook(save('all.xlsx'))['학교용'].max_row == 5
    q('#district').select_option('')
    q('.fileRow input').nth(1).check()
    preview()
    modal.locator('[value="selected"]').click()
    book = openpyxl.load_workbook(save('chosen.xlsx'))
    assert book['학교용']['B4'].value == '나주'
    assert book['검토 내역'].max_row == 2
    q('#district').select_option(label='여수')
    page.evaluate("""window.print = () => {
        window.testPrint = document.querySelector('#printReport').innerText;
        window.printControls = getComputedStyle(document.querySelector('#mobilebar')).display;
    }""")
    q('#meeting').click()
    expect(modal.locator('.ranges [aria-pressed=true]')).to_contain_text('직접 선택')
    expect(modal).to_contain_text('필터 밖 1건')
    modal.locator('[value="filtered"]').click()
    page.set_viewport_size({'width': 794, 'height': 1123})
    page.emulate_media(media='print')
    modal.locator('.main').evaluate('button => button.click()')
    content = page.evaluate('window.testPrint')
    assert '여수서초등학교' in content and '다른학교용자료' not in content and '29시간' in content
    assert page.evaluate('window.printControls') == 'none'
    page.emulate_media(media='screen')
    page.set_viewport_size({'width': 1366, 'height': 768})
    q('#save').click()
    path = save('notes.json')
    record = json.loads(path.read_text())
    assert len(record['files']) == 2
    assert 'blocks' not in record['files'][0]
    # 창을 새로 연 경우에도 원본을 먼저 대조한 뒤에만 검토 기록을 적용한다.
    page.reload()
    q('[data-mode=office]').click()
    q('#resumeReview').press('Enter')
    expect(modal).to_contain_text('원본 신청서')
    with page.expect_file_chooser() as originals:
        modal.get_by_role('button', name='원본 선택').click()
    originals.value.set_files([a, b, sheet])
    with page.expect_file_chooser() as saved:
        modal.get_by_role('button', name='기록 불러오기').click()
    saved.value.set_files(path)
    expect(modal).to_contain_text('원본 일치 2건')
    modal.locator('.main').click()
    expect(q('#opinion')).to_have_value('의견서 초안')
    expect(q('.item input[type=text]').first).to_have_value('확인 메모')
    expect(field('설립 구분')).to_have_value('공립')
    expect(field('별도 편성표').locator('option:checked')).to_contain_text('시수.xlsx')
    expect(field('검토 상태')).to_have_value('검토 완료')
    q('#status button').click()
    expect(q('#opinion')).not_to_have_value('의견서 초안')
    q('#reset').click()
    load(a)
    restore(path)
    expect(modal).to_contain_text('연결 원본')
    modal.locator('.main').click()
    expect(field('검토 상태')).to_have_value('재검토')
    expect(q('.priority')).to_contain_text('대조 자료')
    q('#reset').click()
    load(form(a, '여수동초등학교', 29, '숲길', grade=3))
    restore(path)
    expect(modal.locator('.main')).to_be_disabled()
    expect(modal).to_contain_text('원본 일치 0건')
    page.keyboard.press('Escape')
    bad = root / 'bad.json'
    bad.write_text('{"files":[]}')
    q('#recordFile').set_input_files(bad)
    expect(q('#status .bad')).to_contain_text('검토 기록 파일')
    q('#reset').click()
    page.set_viewport_size({'width': 390, 'height': 844})
    load(form(a, '', 14), b)
    assert q('.priority').bounding_box()['y'] < 780
    q('#moreTools').click()
    expect(q('#save')).to_be_visible()
    q('#moreTools').click()
    q('#toggleList').click()
    expect(q('#rail')).to_be_visible()
    q('#search').fill('나주.hwpx')
    expect(q('.file')).to_have_count(1)
    q('#clearFilters').click()
    expect(q('#notice')).to_be_in_viewport()
    expect(q('.file')).to_have_count(2)
    q('.file').nth(1).click()
    expect(q('#rail')).to_be_hidden()
    q('.brand').click()
    expect(q('#mobilebar')).to_be_hidden()
    expect(q('#resumeReview')).to_be_in_viewport()
    q('#resumeReview').click()
    expect(detail.locator('.docName')).to_have_text('나주.hwpx')
    q('#prevMobile').click()
    expect(q('.gauge')).to_contain_text('14 / 29')
    q('#openop').click()
    expect(q('#opinion')).to_be_visible()
    page.keyboard.press('Escape')
    expect(q('#opinion')).to_be_hidden()
    assert not errors, errors
    print('통과 · 첫 화면·검토 이어가기, 필터 초기화, 비우기·되돌리기, 상태 분리, 초점, 원문 검색, 범위별 엑셀 세 시트, 협의회 출력, 원본 일치·변경·누락과 복원, 모바일 조작')


if __name__ == '__main__':
    with TemporaryDirectory() as folder, sync_playwright() as pw:
        chromium = Path('/usr/bin/chromium')
        browser = pw.chromium.launch(executable_path=str(chromium) if chromium.exists() else None)
        check(browser.new_page(viewport={'width': 1366, 'height': 768}), Path(folder))
        browser.close()
