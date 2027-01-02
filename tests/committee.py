"""협의 기록과 48교 가상 시험. python3 tests/committee.py 주소 출력폴더 v13폴더 [배부본폴더]"""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
import json
from pathlib import Path
import shutil
import sys
from tempfile import TemporaryDirectory
from threading import Thread
from time import perf_counter
from urllib.parse import unquote
from zipfile import ZipFile

import openpyxl
from playwright.sync_api import expect, sync_playwright
from browser import form, hwpx, SECTION
from regression import document, schedule

MARK='=PRIVATE_8172_<img src=x onerror=alert(1)>'
SECRET='INTERNAL_44739'
TITLE='가상 검증용'
SIZE={'width':1440,'height':900}
SIZES=[(1440,900),(768,1024),(1024,768),(390,844)]


def watch(page, url):
    page.set_default_timeout(10000)
    errors,requests,console=[],[],[]
    page.on('pageerror', lambda e: (errors.append(str(e)),print('pageerror',str(e),flush=True)))
    page.on('dialog', lambda d: d.accept())
    page.on('console', lambda m: console.append((m.type,m.text)))
    page.on('request',lambda r: requests.append((unquote(r.url), r.method)))
    page.goto(url)
    page.evaluate('navigator.serviceWorker.ready')
    page.evaluate("""window.print=()=>{
      const node=document.querySelector('#printReport');
      window.pages=Array.from(node.querySelectorAll('article'),a=>a.innerText);
      window.printCopy=node.cloneNode(true);
    }""")
    def clean():
        assert not errors,errors
        assert not [m for m in console if m[0]=='error'],console
        assert not [r for r in requests if not r[0].startswith(url) or r[1]!='GET'], requests
        keys=page.evaluate("""async()=>{let result=[];
        for(const name of await caches.keys()){
          const cache=await caches.open(name);
          for(const req of await cache.keys()){
            const type=(await cache.match(req)).headers.get('content-type')||'';
            if(/text|javascript/.test(type)){
              const text=await (await cache.match(req)).text();
              if(/PRIVATE_8172|INTERNAL_44739|가상 검증용/.test(text))throw Error('cache');
            }
            result.push(decodeURIComponent(req.url));
          }
        }return result}""")
        assert keys and 'school-free-v11' in page.evaluate('caches.keys()')
        for s in ['PRIVATE_8172',SECRET,TITLE,'.hwpx','.xlsx','가상원본주소']:
            assert s not in str([requests,keys,console,unquote(page.url)]),s
    return clean


def load(page,paths):
    page.evaluate("window.oldStatus=document.querySelector('#status p')")
    with page.expect_file_chooser() as pick:
        page.locator('#drop').click()
    pick.value.set_files(paths)
    page.wait_for_function("""document.querySelector('#loading').hidden &&
      window.oldStatus!==document.querySelector('#status p')""",timeout=45000)
    expect(page.locator('#status .bad')).to_have_count(0)


def download(page,path,sel='#modal .main'):
    with page.expect_download(timeout=45000) as dl:
        page.locator(sel).click()
    dl.value.save_as(path)
    return path


def pdf(page,out):
    page.locator('#modal .main').click()
    page.evaluate("""()=>{document.querySelector('#printReport').replaceChildren(...window.printCopy.childNodes);
      document.body.classList.add('meeting-print')}""")
    page.pdf(path=out,format='A4',print_background=True,prefer_css_page_size=True)
    page.evaluate("""()=>{document.body.classList.remove('meeting-print');
      document.querySelector('#printReport').replaceChildren()}""")
    return page.evaluate('window.pages')


def measure(page,folder,kind):
    for w,h in SIZES:
        page.set_viewport_size({'width':w,'height':h})
        page.wait_for_timeout(120)
        if kind=='modal':
            page.locator('#modal .main').scroll_into_view_if_needed()
        else:
            page.locator('#evidencePanel').evaluate("e=>e.scrollIntoView({block:'start'})")
        page.wait_for_timeout(100)
        data=page.evaluate("""kind=>{
          const doc=document.documentElement;
          const visible=e=>{if(!e||e.getClientRects().length===0)return true;const r=e.getBoundingClientRect();
            return r.bottom<=innerHeight+1 && r.top>=0 && e.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))};
          const tables=[...document.querySelectorAll('.evidenceTable')].filter(t=>t.clientWidth);
          return [doc.scrollWidth-doc.clientWidth, tables.filter(t=>t.scrollWidth>t.clientWidth).length,
            tables.every(t=>t.scrollWidth===t.clientWidth || getComputedStyle(t).overflowX==='auto'),
            visible(document.querySelector(kind==='modal'?'#modal .main':'#mobilebar:not([hidden]) button')),
            kind!=='modal'||document.querySelector('#modal').scrollWidth<=document.querySelector('#modal').clientWidth+1]
        }""",kind)
        page.screenshot(path=folder/f'{kind}-{w}x{h}.png')
        print(kind,w,h,'본문 넘침·스크롤 표·표/버튼/모달 확인',data,flush=True)
        assert data[0]<=1 and all(data[2:]),data
    page.set_viewport_size(SIZE)
    expect(page.locator('#evidencePanel')).to_have_js_property('open',True)


def decide(page,state):
    q=page.locator
    q('.spotlight .caseReview').click()
    modal=q('#modal')
    f=lambda label:modal.get_by_label(label,exact=True)
    f('검토 처리 상태').select_option(state)
    f('확인 근거·사유').fill(SECRET)
    f('내부 메모').fill(MARK)
    if state=='담당자 질의':
        f('질의 내용').fill('가상 질의')
    if state=='회신 완료':
        q('#modal .main').click()
        expect(modal).to_contain_text('처리일이 필요')
        f('회신 근거').fill('가상 회신')
        f('처리 결론').fill('검토 근거 확인')
        f('처리일').fill('2026-12-29')
    q('#modal .main').click()
    expect(q('.spotlight .caseReview')).to_contain_text(state)


def check_distributed(page,url,originals):
    clean=watch(page,url)
    docs=[next(originals.rglob(f'*{tag}*hwp')) for tag in ('붙임1','붙임2','활동 개설 관련 서식')]
    books=[next(originals.rglob(f'*{tag}*xlsx')) for tag in ('참고1','참고2','붙임3','붙임4')]
    with page.expect_file_chooser() as pick:
        page.locator('#drop').click()
    pick.value.set_files(docs+books)
    page.wait_for_function("""document.querySelector('#loading').hidden &&
        document.querySelector('#status').textContent.length>0""",timeout=40000)
    report=page.locator('#status').inner_text()
    print('배부 원본',report.count('안내 문서입니다'),report.count('미작성 서식입니다'),page.locator('#reviewCount').inner_text(),flush=True)
    assert report.count('안내 문서입니다')==2 and '미작성 서식입니다' in report
    assert not page.locator('.file').count()
    parts=page.locator('#evidence').text_content()
    for book in books:
        assert book.name in parts,book.name
    assert '2026' in parts and '2027' in parts and '2028' in parts
    clean()
    print('통과 · HWP 지침 2개 및 여수 미작성 서식 구분, 배부 XLSX 4종 읽기',flush=True)


def check_school(page,url,root,out,originals):
    clean=watch(page,url)
    q=page.locator
    field=lambda s:q('#detail').get_by_label(s,exact=True)
    raw=document()[len(SECTION):-len('</hs:sec>')]
    complete=hwpx(root/'가상원본주소.hwpx',raw)
    load(page,[complete])
    q('#evidencePanel summary').first.click()
    expect(q('#evidencePanel')).to_contain_text('대응 2/2')
    expect(q('#evidencePanel')).to_contain_text('2028년 4-2 계획')
    q('#evidencePanel details').first.locator('summary').click()
    expect(q('#evidencePanel')).to_contain_text('1972')
    measure(page,out,'school')
    ref=q('#evidencePanel button').filter(has_text='3국디글01-01').first
    ref.press('Enter')
    expect(q('#modal .raw')).to_contain_text('3국디글')
    page.keyboard.press('Escape')
    expect(ref).to_be_focused()
    q('.tabs button').filter(has_text='직접 확인').click()
    decide(page,'공동 협의')
    q('.spotlight .caseReview').click()
    measure(page,out,'modal')
    page.keyboard.press('Escape')
    decide(page,'회신 완료')
    q('.spotlight .nextUnchecked').click()
    expect(q('.spotlight .caseReview')).to_contain_text('미확인')
    q('.spotlight').get_by_text('전달 문구 추천').click()
    expect(q('.spotlight .noteField').last.locator('input[type=text]')).not_to_have_value('')
    q('.spotlight .notes').get_by_label('의견서에 넣기').check()
    q('.sources summary').click()
    field('설립 구분').select_option('공립')
    field('교과용도서 활용 방안').select_option(index=1)
    parts=field('확보 시수 (교과·창체별 최대 10쌍)')
    parts.fill('국어 12, 사회 8, 수학 4, 과학 5')
    parts.press('Tab')
    q('.manual summary').click()
    for box in q('.before input').all():
        box.check()
    field('검토 상태').select_option('검토 완료')
    q('#letters').click()
    pages=pdf(page,out/'school.pdf')
    assert len(pages)==1 and '검토자 의견' in pages[0] and SECRET not in pages[0] and 'PRIVATE_8172' not in pages[0]
    q('#exportActivity').click()
    expect(q('.official summary')).to_contain_text('1건')
    if originals:
        q('.official summary').click()
        q('.official input').set_input_files(next(originals.rglob('*붙임4*xlsx')))
        with ZipFile(download(page,root/'공식.zip','.official button')) as z:
            assert len(z.namelist())==2
            for name in z.namelist():
                data=z.read(name)
                with ZipFile(BytesIO(data)) as x:
                    raw_xml=b''.join(x.read(key) for key in x.namelist())
                    assert b'PRIVATE_8172' not in raw_xml and SECRET.encode() not in raw_xml
                    assert '디지털 글쓰기'.encode() in raw_xml
        print('통과 · 붙임4 공식 ZIP 두 파일 전체 XML 비공개 표식 검사')
    page.keyboard.press('Escape')
    q('#save').click()
    state=download(page,root/'학교기록.json')
    page.reload()
    load(page,[complete])
    q('#recordFile').set_input_files(state)
    q('#modal .main').click()
    q('.tabs button').filter(has_text='직접 확인').click()
    expect(q('.spotlight .caseReview')).to_contain_text('회신 완료')
    q('#reset').click()
    missing=hwpx(root/'결손.hwpx',raw.replace(schedule(),'').replace('16/29','17/29').replace('>C<','>A<',1))
    load(page,[missing])
    q('#evidencePanel summary').first.click()
    expect(q('#evidencePanel')).to_contain_text('고유 28개')
    expect(q('#evidencePanel')).to_contain_text('라벨 중복')
    q('.sources summary').click()
    field('미연결 편성표 상태').select_option('미제출')
    expect(q('#detail')).to_contain_text('편성표 미제출 확인')
    field('미연결 편성표 상태').select_option('형식 미인식')
    expect(q('#detail')).to_contain_text('첨부한 편성표의 형식을 읽지 못했습니다')
    load(page,[hwpx(root/'정상표.hwpx',schedule()),hwpx(root/'오류표.hwpx',schedule().replace('>29<','>30<'))])
    field('별도 편성표').select_option(index=1)
    expect(q('#evidencePanel')).to_contain_text('정상표.hwpx')
    field('별도 편성표').select_option(index=2)
    expect(q('#evidencePanel')).to_contain_text('오류표.hwpx')
    field('별도 편성표').select_option(index=0)
    expect(q('#detail')).to_contain_text('첨부한 편성표의 형식을 읽지 못했습니다')
    clean()
    print('통과 · 학교용 원문·판정·저장·회신·인쇄·편성표 변경과 해제',flush=True)


def check_semester(page,url,root,out):
    clean=watch(page,url)
    q=page.locator
    field=lambda name:q('#detail').get_by_label(name,exact=True)
    files=[form(root/f'학기{n}.hwpx','여수서초등학교',h,TITLE+str(n),grade=5)
           for n,h in enumerate([9,11,12])]
    load(page,files)
    expect(q('.termFormula')).to_contain_text('9 + 11 + 12 = 32')
    expect(q('#detail')).to_contain_text('1시간 부족')
    item=q('.issueLine').filter(has_text='개설 수·NEIS')
    item.click()
    decide(page,'담당자 질의')
    q('.file').nth(1).click()
    item.click()
    expect(q('.spotlight .caseReview')).to_contain_text('담당자 질의')
    decide(page,'회신 완료')
    q('#evidencePanel summary').first.click()
    q('#evidencePanel').evaluate("el=>el.scrollIntoView()")
    page.screenshot(path=out/'neis.png')
    q('#reset').click()
    files=[form(root/f'선택{n}.hwpx','여수서초등학교',h,TITLE+str(n),grade=5)
           for n,h in enumerate([10,22,22])]
    load(page,files)
    for pos,path in [(1,'?'),(2,'해양'),(1,'산림')]:
        q('.file').nth(pos).click()
        if not q('.sources').evaluate('e=>e.open'):
            q('.sources summary').click()
        field('선택 이수 경로').fill(path)
        field('선택 이수 경로').press('Tab')
        if path=='?':
            expect(q('#detail')).to_contain_text('합산 보류')
        else:
            field('경로 확인 근거').fill('가상 선택 조사')
            field('경로 확인 근거').press('Tab')
    q('#evidencePanel summary').first.click()
    expect(q('#evidencePanel')).to_contain_text('산림 · 학생별 2건 · 10 + 22 = 32시간')
    expect(q('#evidencePanel')).to_contain_text('해양 · 학생별 2건 · 10 + 22 = 32시간')
    expect(q('#detail')).not_to_contain_text('54시간')
    q('#evidencePanel').evaluate("el=>el.scrollIntoView()")
    page.screenshot(path=out/'paths.png')
    q('#reset').click()
    body=document()[len(SECTION):-len('</hs:sec>')]
    bad=body.replace('여러 매체에서 찾은 정보의 출처를 비교한다. (14차시)','여러 매체에서 찾은 정보의 출처를 비교하지 않는다. (14차시)')
    assert bad!=body
    load(page,[hwpx(root/'부정어.hwpx',bad)])
    line=q('.issueLine').filter(has_text='문장이 성취기준 목록과 다릅니다')
    if line.get_attribute('aria-expanded')=='false':
        line.click()
    q('.spotlight .refButton button').click()
    expect(q('#modal .sourceDiff')).to_have_count(2)
    expect(q('#modal .sourceDiff').last).to_contain_text('비교하지 않는다')
    expect(q('#modal .sourceDiff mark')).to_have_count(2)
    page.screenshot(path=out/'differences.png')
    page.keyboard.press('Escape')
    q('#reset').click()
    group=[hwpx(root/f'위계{g}.hwpx',body.replace('디지털 글쓰기','생태'+str(g))
              .replace('3학년 1학기',str(g)+'학년 1학기')) for g in (4,5)]
    load(page,group)
    q('#evidencePanel summary').first.click()
    expect(q('#evidencePanel')).to_contain_text('일치 후보 1건')
    expect(q('#evidencePanel')).to_contain_text('5학년 생태5')
    clean()
    print('통과 · T02·03 학기 공통 회신, 선택 경로 보류·분리, T09 부정어 대조, T10 학년 간 수업 후보',flush=True)


def check_office(page,url,root,out):
    clean=watch(page,url)
    q=page.locator
    modal=q('#modal')
    field=lambda s:q('#detail').get_by_label(s,exact=True)
    q('[data-mode=office]').click()
    names=page.evaluate("Schools['여수'].slice(0,48)")
    assert len(set(names))==48
    # 학교명은 공개 드롭다운 대조용이며 모든 값과 배정은 생성한 시험 자료이다.
    files=[form(root/f'검증용{i}_{h}.hwpx',school,h,f'{TITLE} {i} {h}시간')
           for i,school in enumerate(names) for h in (14,15)]
    start=perf_counter()
    load(page,files)
    expect(q('#board summary')).to_contain_text('48곳 / 신청서 96건')
    print('T11 96건 선택·읽기·점검·첫 표시',round(perf_counter()-start,3),flush=True)
    expect(q('.termFormula')).to_contain_text('14 + 15 = 29')
    q('#coord').click()
    roster='\n'.join(f"여수,{name},{'A' if n<24 else 'B'},검증팀원{n},2026-12-29" for n,name in enumerate(names))
    modal.get_by_label('대상 명단').fill(roster)
    modal.get_by_label('최종 협의 일정').fill('2026-12-30T13:30')
    expect(modal).to_contain_text('일치 48교 / 신청서 96건')
    q('#modal .main').click()
    start=perf_counter()
    q('#teamFilter').select_option('A')
    expect(q('#board summary')).to_contain_text('24곳 / 신청서 48건')
    print('T11 팀 필터',round(perf_counter()-start,3),flush=True)
    q('#progress').select_option('검토 중')
    q('.fileRow input').first.check()
    field('검토 상태').select_option('재검토')
    expect(q('#selectedCount')).to_contain_text('필터 밖 1건')
    q('.fileRow input').nth(1).check()
    q('#teamFilter').select_option('B')
    expect(q('#selectedCount')).to_contain_text('필터 밖 2건')
    expect(q('#board summary')).to_contain_text('24곳 / 신청서 48건')
    q('#clearFilters').click()
    q('.file').first.click()
    q('.spotlight .refButton button').click()
    expect(modal).to_contain_text('원문 발췌')
    page.keyboard.press('Escape')
    q('.sources summary').click()
    field('설립 구분').select_option('공립')
    field('교과용도서 활용 방안').select_option(index=1)
    parts=field('확보 시수 (교과·창체별 최대 10쌍)')
    parts.fill('국어 14')
    parts.press('Tab')
    expect(q('.partTotal')).to_contain_text('시수계 일치')
    q('.spotlight .notes').get_by_label('의견서에 넣기').check()
    decide(page,'공동 협의')
    q('#progress').select_option('공동 협의')
    expect(q('.file')).to_have_count(1)
    expect(q('.termFormula')).to_contain_text('29')
    q('#board summary').click()
    expect(q('#board .group')).to_contain_text('소계 14시간')
    q('#board summary').click()
    q('#clearFilters').click()
    q('.file').first.click()
    for state in ('팀 검토','담당자 질의','회신 완료'):
        decide(page,state)
    q('#evidencePanel summary').first.click()
    measure(page,out,'office')
    q('#letters').click()
    expect(q('.letter')).to_have_count(2)
    modal.get_by_label('문서 종류').select_option('request')
    pages=pdf(page,out/'requests.pdf')
    assert len(pages)==2
    for i,content in enumerate(pages):
        assert names[i] in content and not any(other in content for other in names if other!=names[i])
        assert not any(s in content for s in [SECRET,'PRIVATE_8172','검증팀원','가상 회신'])
    q('#letters').click()
    modal.get_by_label('문서 종류').select_option('opinion')
    pages=pdf(page,out/'opinions.pdf')
    for i,content in enumerate(pages):
        assert names[i] in content and names[1-i] not in content
        assert not any(s in content for s in [SECRET,'PRIVATE_8172','검증팀원','가상 회신'])
    q('#exportActivity').click()
    expect(modal).to_contain_text('취합 1건 · 제외 1건')
    path=download(page,root/'대조.xlsx')
    with ZipFile(path) as z:
        xml=b''.join(z.read(k) for k in z.namelist())
        assert b'PRIVATE_8172' not in xml and SECRET.encode() not in xml and names[2].encode() not in xml
    book=openpyxl.load_workbook(path)
    assert book['학교용']['D4'].value==names[0] and book['학교용']['AA4'].value==14
    assert book['검토 내역']['I3'].value=='취합 제외' and '누락' in book['검토 내역']['J3'].value
    for sheet in ('학교용','교육지원청용'):
        assert names[1].encode() not in xml_sheet(book,sheet) and b'PRIVATE_8172' not in xml_sheet(book,sheet)
    q('#exportActivity').click()
    q('.ranges [value=school]').click()
    with ZipFile(download(page,root/'한학교.xlsx')) as z:
        xml=b''.join(z.read(k) for k in z.namelist())
        assert names[0].encode() in xml and all(s.encode() not in xml for s in names[1:])
        assert b'PRIVATE_8172' not in xml and SECRET.encode() not in xml
    q('#meeting').click()
    pages=pdf(page,out/'meeting.pdf')
    assert len(pages)==2 and '소계 14시간' in pages[0] and '회신 완료' in pages[0]
    assert names[1] not in pages[0] and names[0] not in pages[1]
    q('#clearSelection').click()
    start=perf_counter()
    q('#meeting').click()
    path=download(page,root/'내부.xlsx','#internalSheet')
    print('T11 96건 내부 검토표 생성·다운로드',round(perf_counter()-start,3),flush=True)
    internal=openpyxl.load_workbook(path,read_only=True).active
    values=list(internal.rows)
    assert len({r[0].value for r in values[1:]})==48
    assert any(r[21].value==MARK and r[21].data_type!='f' and r[8].value=='회신 완료' for r in values[1:])
    assert len([r for r in values[1:] if r[3].value=='xsum'])==48
    q('#save').click()
    save=download(page,root/'가상기록.json')
    data=json.loads(save.read_text())
    assert len(data['files'])==96 and data['agenda']['roster']==roster
    assert MARK in save.read_text()
    page.reload()
    load(page,files)
    q('#recordFile').set_input_files(save)
    expect(modal).to_contain_text('원본 일치 96건')
    q('#modal .main').click()
    if not q('#coord').is_visible():
        q('[data-mode=office]').click()
    q('#coord').click()
    expect(modal.get_by_label('대상 명단')).to_have_value(roster)
    page.keyboard.press('Escape')
    q('.file').first.click()
    q('.spotlight .caseReview').click()
    expect(modal.get_by_label('내부 메모',exact=True)).to_have_value(MARK)
    assert not modal.locator('img').count()
    page.keyboard.press('Escape')
    clean()
    print('통과 · T11 48교 96건, 팀별 24교, 회신·내부 엑셀·학교별 쪽·저장 복원',flush=True)


def xml_sheet(book,name):
    return str(list(book[name].values)).encode()


class Static(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass


def upgrade(browser,root,previous):
    # 같은 주소의 실제 v13으로 기록한 뒤 서비스 워커를 갱신한다.
    folder=root/'site'
    target=folder/'School-Free'
    def install(path):
        target.mkdir(parents=True,exist_ok=True)
        for sub in ('js','icons','fonts'):
            shutil.copytree(path/sub,target/sub,dirs_exist_ok=True)
        for item in path.iterdir():
            if item.suffix in ('.html','.css','.js','.webmanifest','.svg'):
                shutil.copyfile(item,target/item.name)
    install(previous)
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Static,directory=folder)) as server:
        Thread(target=server.serve_forever,daemon=True).start()
        url=f'http://127.0.0.1:{server.server_port}/School-Free/'
        page=browser.new_page(viewport=SIZE)
        clean=watch(page,url)
        q=page.locator
        field=lambda s:q('#detail').get_by_label(s,exact=True)
        expect(q('#runtime')).to_contain_text('v13')
        assert 'school-free-v10' in page.evaluate('caches.keys()')
        page.evaluate("caches.open('other-app')")
        path=form(root/'가상원본주소.hwpx','여수서초등학교',14,TITLE)
        load(page,[path])
        q('.record summary').click()
        field('담당자').fill('가상 담당')
        field('담당자').press('Tab')
        q('.tabs button').filter(has_text='직접 확인').click()
        q('.humanCheck input').check()
        q('.noteField summary').first.click()
        q('.spotlight .item').get_by_label('내부 메모').fill(MARK)
        q('#showOpinion').click()
        q('#opinion').fill('v13 직접 작성한 의견')
        q('#save').click()
        state=download(page,root/'이전기록.json')
        assert not json.loads(state.read_text()).get('policy')
        key='이전 기록 복원 시험 1234'
        q('#save').click()
        q('#encrypt').check()
        for value in q('#modal input[type=password]').all():
            value.fill(key)
        locked=download(page,root/'이전암호화.json')
        assert 'PRIVATE_8172' not in locked.read_text() and '가상 담당' not in locked.read_text()
        q('#opinion').fill('갱신 직전 미저장 의견')
        install(Path(__file__).resolve().parents[1])
        page.evaluate("""async()=>{navigator.serviceWorker.oncontrollerchange=()=>window.upgraded=true;
          await (await navigator.serviceWorker.ready).update()}""")
        page.wait_for_function('window.upgraded')
        expect(q('#opinion')).to_have_value('갱신 직전 미저장 의견')
        page.evaluate("""async()=>{const sw=(await navigator.serviceWorker.ready).active;
          if(sw.state!=='activated')await new Promise(resolve=>sw.addEventListener('statechange',()=>{
            if(sw.state==='activated')resolve();
          }))}""")
        assert set(page.evaluate('caches.keys()'))=={'school-free-v11','other-app'},page.evaluate('caches.keys()')
        page.reload()
        expect(q('#runtime')).to_contain_text('v14')
        page.context.set_offline(True)
        page.reload()
        expect(q('#runtime')).to_contain_text('오프라인')
        assert page.evaluate("typeof Cohort.compare==='function'&&typeof createCommittee==='function'")
        load(page,[path])
        def restore(record):
            q('#recordFile').set_input_files(record)
            expect(q('#modal')).to_contain_text('원본 일치 1건')
            q('#modal .main').click()
        restore(state)
        expect(q('#opinion')).to_have_value('v13 직접 작성한 의견')
        q('#status button').click()
        expect(q('#opinion')).not_to_have_value('v13 직접 작성한 의견')
        q('#recordFile').set_input_files(locked)
        q('#modal').get_by_label('기록 암호').fill(key)
        q('#modal .main').click()
        expect(q('#modal')).to_contain_text('원본 일치 1건')
        q('#modal .main').click()
        q('.record summary').click()
        expect(field('담당자')).to_have_value('가상 담당')
        q('.tabs button').filter(has_text='직접 확인').click()
        expect(q('.humanCheck input')).to_be_checked()
        q('.spotlight .caseReview').click()
        expect(q('#modal').get_by_label('내부 메모',exact=True)).to_have_value(MARK)
        page.keyboard.press('Escape')
        decide(page,'직접 확인')
        field('검토 상태').select_option('검토 완료')
        q('#save').click()
        altered=download(page,root/'정책.json')
        data=json.loads(altered.read_text())
        data['policy']='구 기준'
        altered.write_text(json.dumps(data,ensure_ascii=False))
        restore(altered)
        expect(field('검토 상태')).to_have_value('재검토')
        update=form(root/'수정본.hwpx','여수서초등학교',29,TITLE)
        load(page,[update])
        q('.basicLinks').get_by_text('이 파일을 수정본으로 적용').click()
        expect(q('.changedFields')).to_contain_text('14')
        expect(q('#opinion')).to_have_value('v13 직접 작성한 의견')
        q('.tabs button').filter(has_text='직접 확인').click()
        expect(q('.humanCheck input')).not_to_be_checked()
        expect(q('.spotlight .caseReview')).to_contain_text('재확인')
        clean()
        page.close()
        server.shutdown()
    print('통과 · T12 v13 → v14, 미저장 편집 보호·오프라인, 구기록·정책·수정본 재판정',flush=True)


if __name__=='__main__':
    url=sys.argv[1]
    out=Path(sys.argv[2])
    out.mkdir(parents=True,exist_ok=True)
    with TemporaryDirectory() as folder, sync_playwright() as pw:
        chromium=Path('/usr/bin/chromium')
        b=pw.chromium.launch(executable_path=str(chromium) if chromium.exists() else None)
        print('Chromium',b.version,flush=True)
        root=Path(folder)
        if len(sys.argv)>4:
            sources=b.new_page(viewport=SIZE)
            check_distributed(sources,url,Path(sys.argv[4]))
            sources.close()
        school=b.new_page(viewport=SIZE)
        check_school(school,url,root,out,Path(sys.argv[4]) if len(sys.argv)>4 else None)
        school.close()
        semester=b.new_page(viewport=SIZE)
        check_semester(semester,url,root,out)
        semester.close()
        office=b.new_page(viewport=SIZE)
        check_office(office,url,root,out)
        office.close()
        upgrade(b,root,Path(sys.argv[3]))
        b.close()
