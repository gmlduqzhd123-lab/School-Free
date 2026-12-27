"""배부 원본은 외부에 둔다. python3 tests/templates.py 원본폴더 [주소]"""
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile
from tempfile import TemporaryDirectory
import sys
import openpyxl
from playwright.sync_api import sync_playwright


def verify(page, tmp, template, course):
    page.locator('#file').evaluate("el=>{const t=document.createElement('input');t.type='file'; t.id='template';document.body.append(t)}")
    page.locator('#template').set_input_files(template)
    with page.expect_download() as pending:
        page.evaluate("""async course => {
          const docs=Array.from({length:10},(_,j)=>{
            const kind = course?(j%2?'existing':'new'):'activity';
            const [district,school]=j===9?['나주','나주초등학교']:['여수','여수서초등학교'];
            const x={school,district,kind,name:'=검증'+j,grade:4,sem:1,hours:29,establishment:'공립',year:2027};
            return {res:{info:x},items:[],over:{review:'검토 완료',parts:'국어 12, 창체 17',
              book:'none',confirmed:Policy.stages(kind,'none').before,materialUse:(course?'(3안) ':'')+'교과서 없이 교수.학습 자료 활용'}};
          });
          const input=document.querySelector('#template');
          const result = await Templates.generate(input.files[0],docs,course);
          const a=document.createElement('a');a.download='검증.zip';a.href=URL.createObjectURL(result);a.click();input.remove();
        }""",course)
    path=tmp/'out.zip'
    pending.value.save_as(path)
    src=openpyxl.load_workbook(template)
    with ZipFile(path) as pack:
        assert len(pack.namelist())==5
        totals=[0,0]
        for name in pack.namelist():
            payload=pack.read(name)
            data=openpyxl.load_workbook(BytesIO(payload), data_only=True)
            book=openpyxl.load_workbook(BytesIO(payload))
            office=int(name.startswith('교육지원청용/'))
            assert book.active.title==book.sheetnames[office],name
            assert book.sheetnames==src.sheetnames
            for j, ws in enumerate(list(book)[:2]):
                base=src[ws.title]
                assert len(base.data_validations.dataValidation)==len(ws.data_validations.dataValidation)
                assert str(ws.merged_cells)==str(base.merged_cells)
                start=7 if j and not course else 4
                entries=[row for row in ws.iter_rows(min_row=start) if row[1].value]
                if j!=office:
                    assert not entries
                    continue
                assert entries
                totals[j]+=len(entries)
                assert base['B'+str(start)].style_id==ws['B'+str(start)].style_id
                assert len({r[1].value for r in entries})==1
                for r in entries:
                    assert r[4].data_type=='s' and r[4].value.startswith('=검증')
                    assert r[0].data_type==r[26].data_type=='f'
                    assert data[ws.title][r[26].coordinate].value==29
                    assert all(cell.value is None for cell in r[10:26])
                for row in ws.iter_rows(min_row=start+len(entries)):
                    assert not any(c.value for c in (*row[1:26],*row[27:29]))
        assert totals==[10,10]


if __name__=='__main__':
    with TemporaryDirectory() as directory,sync_playwright() as pw:
        exe=Path('/usr/bin/chromium')
        browser=pw.chromium.launch(executable_path=str(exe) if exe.exists() else None)
        page=browser.new_page()
        page.goto(sys.argv[2] if len(sys.argv)>2 else 'http://127.0.0.1:3000/')
        for n in [3,4]:
            verify(page,Path(directory),next(Path(sys.argv[1]).rglob(f'*붙임{n}*xlsx')),n==3)
        print('통과 · 붙임3·4 원본, 학교별·관할별 분할, 수식·병합·드롭다운·서식, 예시 행 제거')
        browser.close()
