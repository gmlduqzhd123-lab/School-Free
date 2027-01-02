"""점검표 회귀. python3 tests/inspection.py URL 출력폴더 [점검표.hwpx] [v14 URL]"""
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter
from xml.etree import ElementTree as ET
from zipfile import ZipFile
import re
import sys

import openpyxl
from playwright.sync_api import sync_playwright, expect
from committee import watch, load, form, hwpx, document, SECTION, SIZES, SIZE, download

PRIVATE = '=INTERNAL_5210_<x>'
PUBLIC = '고유 차시를 확인하세요.'
BASE = document()[len(SECTION):-len('</hs:sec>')]


def inspect(raw, serial, marks=None):
    with ZipFile(BytesIO(raw)) as z:
        assert z.testzip() is None
        assert z.namelist()[0]=='mimetype' and z.getinfo('mimetype').compress_type==0
        assert z.read('mimetype')==b'application/hwp+zip'
        for n in z.namelist():
            b=z.read(n)
            assert all(k.encode() not in b for k in ['INTERNAL_5210','fieldBegin','lastsaveby','name="creator"',PUBLIC,'가상담당자','여수동초등학교','여수서초등학교'])
            if n.endswith(('.xml','.hpf','.rdf')): ET.fromstring(b)
        xml=ET.fromstring(z.read('Contents/section0.xml'))
        head,body=xml.findall('.//{*}tbl')
        assert '교번 '+serial in ''.join(head.itertext())
        assert body.get('rowCnt')=='18' and body.get('colCnt')=='4'
        rows=body.findall('./{*}tr')
        cells=[''.join(row.findall('./{*}tc')[-1].itertext()) for row in rows[1:]]
        assert len(cells)==17 and not cells[-1]
        if marks is not None: assert cells[:-1]==marks,(cells,marks)
        return ''.join(xml.itertext())


def print_pdf(page,dest):
    page.locator('#sheetPdf').click()
    page.evaluate("""()=>{document.querySelector('#printReport').replaceChildren(...window.printCopy.childNodes);
        document.body.classList.add('meeting-print','sheet-print')}""")
    pages=page.evaluate('window.pages')
    assert all('INTERNAL_5210' not in s and PUBLIC not in s for s in pages)
    page.pdf(path=dest,format='A4',print_background=True,prefer_css_page_size=True)
    page.evaluate("""()=>{document.body.classList.remove('meeting-print','sheet-print');
        document.querySelector('#printReport').replaceChildren()}""")
    return pages


def old_record(browser,url,root,source):
    page=browser.new_page(viewport=SIZE)
    page.goto(url)
    page.evaluate('navigator.serviceWorker.ready')
    expect(page.locator('#runtime')).to_contain_text('v14')
    load(page,[source])
    page.locator('#showOpinion').click()
    page.locator('#opinion').fill('기존 직접 편집한 의견')
    page.locator('#save').click()
    path=download(page,root/'previous.json')
    page.close()
    return path


def single(browser,url,root,out,original,old):
    page=browser.new_page(viewport=SIZE)
    q=page.locator
    source=re.sub(r'<hp:tr>(?:(?!</hp:tr>).)*<hp:t>16/29</hp:t>.*?</hp:tr>', '', BASE)
    assert len(source)<len(BASE)
    full=hwpx(root/'신청.hwpx',source)
    prior=old_record(browser,old,root,full) if old else None
    clean=watch(page,url)
    page.context.set_offline(True)
    q('[data-mode=office]').click()
    load(page,[full]+([original] if original else []))
    if original:
        expect(q('#status')).to_contain_text('검토위원용 점검표')
        assert q('#detail select').filter(has_text=original.name).count()==0
        print('통과 · 실제 첨부 양식을 신청서·체크리스트·지도계획에서 제외',flush=True)
    if prior:
        q('#recordFile').set_input_files(prior)
        expect(q('#modal')).to_contain_text('원본 일치 1건')
        q('#modal .main').click()
        expect(q('#opinion')).to_have_value('기존 직접 편집한 의견')
        q('#showOpinion').click()
        q('#regen').click()
        print('통과 · v14 기록 복원과 직접 작성 의견 보존',flush=True)
    q('#showInspection').click()
    expect(q('.sheetPick')).to_have_count(16)
    q('#sheetNumber').fill('07')
    q('#sheetNumber').press('Enter')
    expect(q('#sheetNumber')).to_have_value('07')
    q('.sheetPick').first.press('Enter')
    q('.sheetEvidence').get_by_text('신청서 원문',exact=True).click()
    expect(q('#modal')).to_contain_text('원문과 근거')
    page.keyboard.press('Escape')
    expect(q('.sheetEvidence').get_by_text('신청서 원문',exact=True)).to_be_focused()
    q('#indicator-code').click()
    q('.decision1').click()
    expect(q('.sheetError')).not_to_be_empty()
    q('.sheetDecision input[type=checkbox]').first.check()
    q('.decision1').click()
    expect(q('.sheetError')).not_to_be_empty()
    q('#sheetMemo').fill(PRIVATE)
    for c in q('.sheetDecision>label input').all(): c.check()
    q('.decision1').click()
    expect(q('[data-row=code] .markIcon')).to_have_text('○')
    q('#indicator-peers').click()
    q('.sheetDecision').get_by_label('지표 공동 협의').check()
    expect(q('[data-row=peers] .markIcon')).to_have_text('△')
    q('#progress').select_option('공동 협의')
    expect(q('.file')).to_have_count(1)
    q('#clearFilters').click()
    q('.sheetDecision').get_by_label('지표 공동 협의').uncheck()
    q('#indicator-lessons').click()
    expect(q('.sheetObservation')).to_contain_text('고유 28개')
    expect(q('.sheetWarning').first).to_contain_text('16차시')
    expect(q('.decision1')).to_be_disabled()
    q('.decision3').click()
    q('.sheetMessage button').click()
    assert q('#sheetMessage').input_value()
    q('#sheetMessage').fill(PUBLIC)
    q('.sheetMessage button').click()
    expect(q('#sheetMessage')).to_have_value(PUBLIC)
    q('.sheetMessage input').first.check()
    q('.sheetMessage input').last.check()
    expect(q('#opinion')).to_have_value(re.compile(PUBLIC))
    q('#letters').click()
    q('#modal').get_by_label('문서 종류').select_option('request')
    expect(q('.letter')).to_contain_text(PUBLIC)
    assert 'INTERNAL_5210' not in q('.letter').text_content()
    page.keyboard.press('Escape')
    q('#indicator-coverage').click()
    expect(q('.sheetObservation')).to_contain_text('2/2')
    q('.sheetCount .link').click()
    q('.sheetPaper input').fill('16차시 수업 내용과 번호 확인')
    q('#indicator-lessons').click()
    expect(q('.sheetEvidence')).to_contain_text('교번 07')
    expect(q('.sheetEvidence')).to_contain_text('디지털 글쓰기')
    expect(q('#notice')).to_be_empty()
    page.mouse.move(0,0)
    page.set_viewport_size({'width':1440,'height':1550})
    q('#inspectionView').screenshot(path=out/'v15-review.png')
    for w,h in SIZES:
        page.set_viewport_size({'width':w,'height':h})
        q('.sheetNav').evaluate('e=>e.scrollIntoView({block:"start"})')
        page.evaluate('document.fonts.ready')
        page.mouse.move(0,0)
        page.screenshot(path=out/f'v15-{w}.png')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),w
        assert q('.sheetPick span:first-child').evaluate_all('ns=>ns.every(n=>n.offsetHeight<23)'),w
        q('#indicator-lessons').click()
        expect(q('#sheetEvidence')).to_be_visible()
        expect(q('#sheetEvidence')).to_contain_text('16차시')
        q('#sheetOutput').click()
        expect(q('#sheetSingle')).to_be_enabled()
        assert q('#modal').evaluate('m=>m.scrollWidth<=m.clientWidth+1'),w
        page.keyboard.press('Escape')
    page.set_viewport_size(SIZE)
    q('#sheetOutput').click()
    expect(q('#sheetSingle')).to_be_enabled()
    q('#modal').get_by_label('점검표 출력 단계').select_option('final')
    expect(q('#sheetSingle')).to_be_disabled()
    q('#modal').get_by_label('점검표 출력 단계').select_option('draft')
    path=download(page,out/'draft.hwpx','#sheetSingle')
    assert '초안' in inspect(path.read_bytes(),'07')
    print_pdf(page,out/'draft.pdf')
    print('통과 · 네 화면 크기·원문·다중 조건·협의·학교 문구·초안/확정 제외',flush=True)
    for i in range(16):
        if q('.markIcon').nth(i).text_content() in ('○','×'): continue
        q('.sheetPick').nth(i).click()
        if not q('.decision1').is_enabled():
            q('.decision3').click()
            continue
        q('#sheetMemo').fill(PRIVATE)
        for c in q('.sheetDecision>label input').all(): c.check()
        q('.decision1').click()
        assert q('.markIcon').nth(i).text_content()=='○', (i,q('.sheetError').text_content())
    expect(q('.sheetCount')).to_contain_text('16/16')
    marks=q('.markIcon').all_text_contents()
    q('#sheetOutput').click()
    expect(q('#modal').get_by_label('점검표 출력 단계')).to_have_value('final')
    path=download(page,out/'check.hwpx','#sheetSingle')
    result=inspect(path.read_bytes(),'07',marks)
    assert '16차시 수업 내용과 번호 확인' in result and '초안' not in result
    assert len(print_pdf(page,out/'check.pdf'))==1
    load(page,[path])
    expect(q('#status')).to_contain_text('검토위원용 점검표')
    expect(q('.file')).to_have_count(1)
    q('#save').click()
    q('#encrypt').check()
    key='새 검토 기록용 가상 암호'
    for value in q('#modal input[type=password]').all():value.fill(key)
    save=download(page,root/'기록.json')
    assert 'INTERNAL_5210' not in save.read_text()
    page.reload()
    page.evaluate('navigator.serviceWorker.ready')
    q('[data-mode=office]').click()
    load(page,[full])
    q('#recordFile').set_input_files(save)
    q('#modal').get_by_label('기록 암호').fill(key)
    q('#modal .main').click()
    expect(q('#modal')).to_contain_text('원본 일치 1건')
    q('#modal .main').click()
    q('#showInspection').click()
    expect(q('.sheetCount')).to_contain_text('16/16')
    assert marks==q('.markIcon').all_text_contents()
    q('#indicator-code').click()
    expect(q('#sheetMemo')).to_have_value(PRIVATE)
    changed=hwpx(root/'수정.hwpx',BASE.replace('16/29','17/29'))
    load(page,[changed])
    q('#status button').filter(has_text='수정본으로 바꾸기').click()
    if not q('#sheetNumber').is_visible():q('#showInspection').click()
    expect(q('#sheetNumber')).to_have_value('07')
    expect(q('[data-row=lessons] .markIcon')).to_have_text('△')
    expect(q('[data-row=code] .markIcon')).to_have_text('○')
    assert PUBLIC not in q('#opinion').input_value()
    q('#indicator-lessons').click()
    expect(q('.sheetObservation')).to_contain_text('변경됨')
    expect(q('.decision1')).to_be_disabled()
    # 누락·중복을 모두 해소해도 검토자가 다시 확인하기 전까지는 △를 유지한다.
    load(page,[hwpx(root/'재수정.hwpx',BASE)])
    q('#status button').filter(has_text='수정본으로 바꾸기').click()
    if not q('#sheetNumber').is_visible():q('#showInspection').click()
    q('#indicator-lessons').click()
    expect(q('.sheetObservation')).to_contain_text('고유 29개')
    expect(q('[data-row=lessons] .markIcon')).to_have_text('△')
    expect(q('.decision1')).to_be_enabled()
    q('.decision1').click()
    waiting=q('.markIcon.mark2').evaluate_all('ns=>ns.map(n=>n.closest("tr").dataset.row)')
    # 새 수업 내용은 중복·위계 검토에 영향을 준다. 기존과 같은 코드·진술은 유지한다.
    assert waiting==['peers'],waiting
    expect(q('[data-row=text] .markIcon')).to_have_text('○')
    q('#indicator-peers').click()
    q('#sheetMemo').fill('추가한 16차시의 내용과 수준 대조')
    q('.decision1').click()
    expect(q('.sheetCount')).to_contain_text('16/16')
    expect(q('[data-row=lessons] .markIcon')).to_have_text('○')
    q('#showDetail').click()
    expect(q('#issueIndex')).to_be_visible()
    clean()
    page.close()
    print('통과 · 확정 16개 판정·조치·기타 의견, HWPX 재입력, 암호화 오프라인 복원, 수정본 선택 재검토',flush=True)


def batch(browser,url,root,out):
    page=browser.new_page(viewport=SIZE)
    q=page.locator
    clean=watch(page,url)
    q('[data-mode=office]').click()
    names=page.evaluate('Schools["여수"].slice(0,48)')
    start=perf_counter()
    files=[form(root/f'가상{i}-{n}.hwpx',s,h,f'가상 활동 {i}-{n}')
           for i,s in enumerate(names) for n,h in enumerate((14,15))]
    load(page,files)
    expect(q('#board summary')).to_contain_text('48곳 / 신청서 96건')
    print('48교 96건 생성·등록·표시',round(perf_counter()-start,3),flush=True)
    q('#coord').click()
    roster='\n'.join(f'여수,{s},{"A" if i<24 else "B"},가상담당자,2027-01-29,{48-i:02}' for i,s in enumerate(names))
    source=q('#modal').get_by_label('대상 명단')
    source.fill(roster.replace(',48\n',',47\n'))
    q('#modal .main').click()
    expect(q('#modal')).to_be_visible()
    source.fill(roster)
    q('#modal .main').click()
    q('#sort').select_option('serial')
    expect(q('.file').first).to_contain_text(names[-1])
    q('.file').first.click()
    q('#showInspection').click()
    expect(q('#sheetNumber')).to_have_value('01')
    q('#sheetNumber').fill('002')
    q('#sheetNumber').press('Enter')
    assert q('#sheetNumber').evaluate('e=>!e.validity.valid')
    q('#sheetNumber').fill('01')
    q('#sheetNumber').press('Enter')
    q('#indicator-term').click()
    expect(q('.sheetObservation')).to_contain_text('시수 충족')
    q('#sheetMemo').fill(PRIVATE)
    q('.decision3').click()
    q('#board summary').click()
    expect(q('.sheetBoard tbody tr')).to_have_count(48)
    expect(q('.sheetBoard tbody tr').first).to_contain_text('1/32')
    q('#board summary').click()
    q('.fileRow input').first.check()
    q('.fileRow input').nth(2).check()
    q('#teamFilter').select_option('A')
    expect(q('.file')).to_have_count(48)
    q('#sheetOutput').click()
    expect(q('.sheetPreview')).to_contain_text('필터 밖 2건')
    scope=q('#modal').get_by_label('점검표 출력 범위')
    expect(scope).to_have_value('selected')
    pages=print_pdf(page,out/'pair.pdf')
    assert len(pages)==2 and '01' in pages[0] and '02' in pages[1]
    q('#sheetOutput').click()
    scope.select_option('filtered')
    expect(q('.sheetPreview')).to_contain_text('48장 · 24교')
    scope.select_option('fix')
    expect(q('.sheetPreview')).to_contain_text('1장 · 1교')
    scope.select_option('all')
    expect(q('.sheetPreview')).to_contain_text('96장 · 48교')
    book=download(page,root/'내부.xlsx','#sheetExcel')
    wb=openpyxl.load_workbook(book,read_only=True)
    assert len(list(wb.worksheets[0].rows))==49
    entries=list(wb.worksheets[1].rows)
    assert len(entries)==1537
    assert any(row[15].value==PRIVATE and row[15].data_type!='f' for row in entries[1:])
    start=perf_counter()
    path=download(page,root/'일괄.zip','#sheetZip')
    print('96건 ZIP 생성·다운로드',round(perf_counter()-start,3),flush=True)
    with ZipFile(path) as z:
        assert z.testzip() is None and len(z.namelist())==96
        assert len({f.split('/')[0] for f in z.namelist()})==48
        for filename in z.namelist():
            serial=filename[:2]
            idx=48-int(serial)
            assert filename.startswith(serial+'_'+names[idx]+'/')
            text=inspect(z.read(filename),serial)
            assert '가상 활동'.replace(' ','') in text.replace(' ','')
    expect(q('#modal')).to_be_visible()
    page.keyboard.press('Escape')
    q('#clearFilters').click()
    q('#progress').select_option('점검표 보완 필요')
    expect(q('.file')).to_have_count(1)
    q('#progress').select_option('점검표 미검토')
    expect(q('.file')).to_have_count(95)
    q('#progress').select_option('점검표 미검토 학교')
    expect(q('.file')).to_have_count(94)
    q('#progress').select_option('점검표 보완 필요 학교')
    expect(q('.file')).to_have_count(2)
    clean()
    page.close()
    print('통과 · 교번·중복·정렬·팀 필터·선택·학교별 진척도·내부 엑셀·48교 96개 HWPX ZIP 검증',flush=True)


if __name__=='__main__':
    url=sys.argv[1]
    out=Path(sys.argv[2])
    out.mkdir(parents=True,exist_ok=True)
    original=Path(sys.argv[3]) if len(sys.argv)>3 else None
    old=sys.argv[4] if len(sys.argv)>4 else None
    with TemporaryDirectory() as tmp, sync_playwright() as pw:
        chromium=Path('/usr/bin/chromium')
        b=pw.chromium.launch(executable_path=str(chromium) if chromium.exists() else None)
        print('Chromium',b.version,flush=True)
        single(b,url,Path(tmp),out,original,old)
        batch(b,url,Path(tmp),out)
        b.close()
