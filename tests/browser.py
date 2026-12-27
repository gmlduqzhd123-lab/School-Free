"""실행 중인 앱을 가상 HWPX와 XLSX로 점검한다. python3 tests/browser.py [주소]"""
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_DEFLATED
from xml.sax.saxutils import escape

import openpyxl
from playwright.sync_api import sync_playwright, expect
from regression import schedule

SECTION = '<hs:sec xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section">'


def hwpx(path, xml):
    with ZipFile(path, 'w') as z:
        z.writestr('mimetype', 'application/hwp+zip')
        z.writestr('Contents/section0.xml', SECTION + xml + '</hs:sec>', compress_type=ZIP_DEFLATED)
    return path


def form(path, school, hours, title='마을 탐구', kind='활동', year=2027, grade=4):
    rows = [('활동명', title)]
    if kind != '활동':
        rows = [('학교명(기관명)', school), ('설립 구분', '■ 공립'),
                ('과목명', '한글명: ' + title + ' 영문명: Village')]
    rows += [('편성 교과', '■ 체육'), ('지도 대상/학기', f'{grade}학년 1학기'),
             ('운영 시수', f'{hours}시간'), ('적용 기간', f'{year}학년도부터')]

    def p(text):
        return f'<hp:p><hp:run><hp:t>{escape(text)}</hp:t></hp:run></hp:p>'

    xml = p('활동 계획서' if kind == '활동' else f'고시 외 과목 {kind} 승인 신청서')
    xml += f'<hp:tbl rowCnt="{len(rows)}" colCnt="2">'
    for i, row in enumerate(rows):
        xml += '<hp:tr>'
        for j, s in enumerate(row):
            xml += f'<hp:tc><hp:subList>{p(s)}</hp:subList><hp:cellAddr rowAddr="{i}" colAddr="{j}"/></hp:tc>'
        xml += '</hp:tr>'
    return hwpx(path, xml + '</hp:tbl>' + (p(school + '장') if school else ''))


def plan(path):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = '3~4학년'
    ws['F3'], ws['H3'] = '2027학년도(3학년)', '2028학년도(4학년)'
    for k, name in enumerate(['국어', '사회', '도덕', '수학', '과학', '체육', '음악', '미술', '영어', '창의적 체험활동']):
        r = 5 + k * 2 if k < 9 else 24
        ws['C' + str(r)] = name
        for i, c in enumerate('FGHI'):
            ws[c + '4'] = f'{i % 2 + 1}학기'
            ws[c + str(r)] = [102, 51, 17, 68, 51, 51, 34, 34, 34, 51][k]
    ws['F15'], ws['C16'], ws['F16'] = 22, '숲길', 29
    ws['B26'] = '학년군별 총 수업 시간 수'
    wb.save(path)
    return path


def run(page, tmp):
    page.set_default_timeout(4000)
    page.on('dialog', lambda dialog: dialog.accept())
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:3000/')
    page.evaluate('navigator.serviceWorker.ready.then(r => r.active.state)')
    page.context.set_offline(True)
    page.reload()
    expect(page.locator('#drop')).to_be_visible()
    files = page.locator('.file')
    detail = page.locator('#detail')

    def load(*paths):
        with page.expect_file_chooser() as fc:
            page.locator('#drop strong').click()
        fc.value.set_files(list(paths))
        page.wait_for_function("!document.querySelector('#status').textContent.includes('읽는 중') && document.querySelector('#status').textContent.length")
        expect(page.locator('#status .bad')).to_have_count(0)

    def tab(name):
        if not page.locator('#issueIndex').is_visible():
            page.locator('#reviewSwitch button').first.click()
        page.locator('.tabs button').filter(has_text=name).click()

    def edit(name, value):
        field = detail.get_by_label(name, exact=True)
        if not field.is_visible():
            detail.locator('#editBase').click()
        field.fill(value)
        field.press('Tab')
        expect(field).to_have_value(value)

    def select(name, value):
        field = detail.get_by_label(name, exact=True)
        if not field.is_visible():
            detail.locator('#editBase').click()
        field.select_option(label=value)

    def reset():
        page.locator('#reset').click()
        expect(page.locator('#work')).to_be_hidden()

    def export(name):
        path = tmp / (name + '.xlsx')
        page.locator('.exports button').filter(has_text=name).click()
        with page.expect_download() as download:
            page.locator('#modal .main').click()
        download.value.save_as(path)
        book = openpyxl.load_workbook(path)
        assert book.sheetnames == ['학교용', '교육지원청용', '검토 내역']
        return path, book['학교용']

    load(form(tmp / '가.hwpx', '', 14), form(tmp / '나.hwpx', '○○초등학교', 15))
    for i, h in enumerate((14, 15)):
        files.nth(i).click()
        expect(detail).to_contain_text(f'운영 시수 {h}시간이 4학년 한 학기 기준')
        expect(detail).not_to_contain_text('다른 신청서와 같습니다')
        edit('학교', '동강초등학교')
        select('교육지원청', ['나주', '고흥'][i])
    page.locator('#showOpinion').click()
    expect(page.locator('#opinion')).to_be_visible()
    expect(page.locator('#scope')).to_be_hidden()
    select('교육지원청', '나주')
    expect(detail).to_contain_text('다른 신청서와 같습니다')
    expect(page.locator('#scope')).to_be_visible()
    tab('판정 보류')
    expect(detail).to_contain_text('중복 후보')
    edit('활동명', '바다 탐구')
    tab('통과')
    expect(detail).to_contain_text('더하면 29시간')
    edit('운영 학년도', '2026')
    expect(detail).not_to_contain_text('더하면 29시간')
    edit('운영 학년도', '2027')
    edit('운영 시수', '')
    tab('수정 필요')
    expect(detail).to_contain_text('운영 시수가 비어 있습니다')
    files.first.click()
    edit('운영 시수', '29')
    tab('판정 보류')
    expect(detail).to_contain_text('합계를 판정할 수 없습니다')
    expect(detail).not_to_contain_text('null시간')
    reset()
    load(form(tmp / '신설.hwpx', '여수서초등학교', 29, '=가상과목', '신설'))
    expect(detail.get_by_label('과목명', exact=True)).to_have_value('=가상과목')
    expect(detail.get_by_label('신청 구분', exact=True)).to_have_value('new')
    detail.get_by_text('승인 절차·제출 서류', exact=False).first.click()
    select('인정도서 신청', '신규 개발')
    expect(detail).to_contain_text('출판 약정서')
    detail.get_by_label('출판 약정서와 저작권 준수 서약서').check()
    expect(detail.get_by_label('출판 약정서와 저작권 준수 서약서')).to_be_checked()
    detail.get_by_text('자료 대조 및 취합 정보').click()
    select('교과용도서 활용 방안', '(2안) 고시 외 교과목 인정도서')
    edit('확보 시수 (교과·창체별 최대 10쌍)', '국어 10, 사회 10, 창체 9')
    _, ws = export('붙임3')
    assert ws['E4'].value == '=가상과목' and ws['E4'].data_type == 's'
    assert ws['AA4'].value == 29 and ws['D4'].value == '여수서초등학교'
    reset()
    a = form(tmp / '활동.hwpx', '여수서초등학교', 29, '숲길', grade=3)
    load(a, plan(tmp / '참고.xlsx'))
    detail.get_by_text('자료 대조 및 취합 정보').click()
    select('별도 편성표', '참고.xlsx · 3~4학년')
    tab('통과')
    expect(detail).to_contain_text('편성 교과와 운영 시수, 학기 합계가 일치합니다')
    select('설립 구분', '공립')
    select('교과용도서 활용 방안', '교과서 없이 교수.학습 자료 활용')
    edit('확보 시수 (교과·창체별 최대 10쌍)', '체육 29')
    path, ws = export('붙임4')
    assert [ws[k + '4'].value for k in ['B', 'C', 'D', 'E', 'F', 'G', 'H', 'AA']] == [
        '여수', '공립', '여수서초등학교', '숲길', '3학년 1학기', '체육', 29, 29]
    assert ws.parent['교육지원청용']['E7'].value == '숲길'
    load(path)
    select('대조할 취합표', '붙임4.xlsx · 학교용')
    expect(detail).to_contain_text('4행 확보 시수 29시간 / 신청서 29시간')
    page.locator('[data-mode=office]').click()
    page.locator('#board summary').first.click()
    page.locator('#district').select_option(label='여수')
    expect(page.locator('#board')).to_contain_text('미제출 후보 47곳')
    expect(page.locator('#board')).to_contain_text('4·5·6학년')
    for w in (390, 810, 1440):
        page.set_viewport_size({'width': w, 'height': 940})
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    load(a)
    expect(files).to_have_count(1)
    expect(page.locator('#status')).to_contain_text('동일 원본')
    expect(detail.get_by_label('설립 구분', exact=True)).to_have_value('공립')
    detail.get_by_role('button', name='4행의 취합 정보 가져오기').click()
    edit('학교', '여수동초등학교')
    tab('통과')
    expect(detail).not_to_contain_text('편성 교과와 운영 시수, 학기 합계가 일치합니다')
    expect(detail).not_to_contain_text('4행 확보 시수 29시간')
    expect(detail.get_by_label('설립 구분', exact=True)).to_have_value('')
    tab('판정 보류')
    expect(detail).to_contain_text('대조 자료를 다시 선택하세요')
    select('별도 편성표', '연결 안 함')
    select('대조할 취합표', '연결 안 함')
    expect(detail).not_to_contain_text('대조 자료를 다시 선택하세요')
    reset()
    load(form(tmp / '개설.hwpx', '여수서초등학교', 29, '디지털 글쓰기', '개설', grade=3),
         hwpx(tmp / '편성표.hwpx', schedule()))
    expect(files).to_have_count(1)
    expect(detail.get_by_label('신청 구분', exact=True)).to_have_value('existing')
    edit('편성 교과', '국어')
    detail.get_by_text('자료 대조 및 취합 정보').click()
    select('별도 편성표', '편성표.hwpx · 한글 편성표')
    tab('통과')
    expect(detail).to_contain_text('체육·예술 기준을 지켰습니다')
    edit('학년', '4')
    tab('수정 필요')
    expect(detail).to_contain_text('편성표의 4학년이 2028학년도')
    reset()
    assert not errors, errors
    print('통과 · 오프라인 파일 선택, 학교 분리, 판정 보류, 과목·인정도서, 시수 대조, 엑셀 왕복, 현황, 화면 폭, 수정본·되돌리기')


if __name__ == '__main__':
    with TemporaryDirectory() as directory, sync_playwright() as pw:
        chromium = Path('/usr/bin/chromium')
        browser = pw.chromium.launch(executable_path=str(chromium) if chromium.exists() else None)
        run(browser.new_page(viewport={'width': 1440, 'height': 940}), Path(directory))
        browser.close()
