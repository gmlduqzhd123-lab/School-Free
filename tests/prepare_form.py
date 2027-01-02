"""배부된 빈 활동 개설 점검표를 배포 가능한 양식으로 변환한다. 개인 자료에는 사용하지 않는다."""
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import re, sys, io, base64, json, hashlib
from xml.etree import ElementTree as ET

def prepare(path):
    raw=Path(path).read_bytes()
    if hashlib.sha256(raw).hexdigest()!='6b6d17cdeabf113bf0e3bee5688814052574868c3eb8447bbbaaa00fe88aa929':
        raise ValueError('검증한 빈 서식과 다릅니다. 입력 자료와 개인정보 유무를 먼저 검토하세요.')
    z=ZipFile(io.BytesIO(raw))
    files={k:z.read(k) for k in ('mimetype','version.xml','BinData/image1.jpg','Contents/header.xml',
        'Contents/section0.xml','settings.xml','META-INF/container.rdf','Contents/content.hpf',
        'META-INF/container.xml','META-INF/manifest.xml')}
    hpf=re.sub(r'<opf:meta .*?</opf:metadata>', '</opf:metadata>',files['Contents/content.hpf'].decode())
    # 원본 그림의 촬영·편집 부가 정보만 제외한다.
    jpg=files['BinData/image1.jpg']
    pos=2
    while jpg[pos]==255 and jpg[pos+1] in range(224,240):
        end=pos+2+int.from_bytes(jpg[pos+2:pos+4],'big')
        if jpg[pos+1]==224:
            pos=end
        else:
            jpg=jpg[:pos]+jpg[end:]
    files['BinData/image1.jpg']=jpg
    files['Contents/content.hpf']=re.sub(r' hashkey="[^"]*"','',hpf).encode()
    key='Contents/section0.xml'
    s=files[key].decode()
    s,n=re.subn(r'<hp:ctrl><hp:fieldBegin [^>]*type="MEMO".*?</hp:fieldBegin></hp:ctrl>','',s,flags=re.S)
    assert n==6
    s=re.sub(r'<hp:ctrl><hp:fieldEnd [^>]+/></hp:ctrl>','',s)
    assert 'fieldBegin' not in s and 'fieldEnd' not in s
    # 교번 4자리도 원래 너비 안에 들어오게 한다.
    header=files['Contents/header.xml'].decode().replace('<hh:charPr id="12" height="1700"', '<hh:charPr id="12" height="1150"')
    # 제목 오른쪽 활동 식별 문구가 원본의 화살표와 겹치지 않게 별도 8pt 글자 모양을 쓴다.
    style=re.search(r'<hh:charPr id="18".*?</hh:charPr>',header)[0]
    label=style.replace('id="18" height="1100"','id="33" height="800"')
    assert 'id="33"' in label and '<hh:charProperties itemCnt="33">' in header
    header=header.replace('<hh:charProperties itemCnt="33">','<hh:charProperties itemCnt="34">')
    header=header.replace('</hh:charProperties>',label+'</hh:charProperties>')
    files['Contents/header.xml']=header.encode()
    doc=ET.fromstring(s)
    table=doc.findall('.//{*}tbl')[1]
    titles=[]
    heights=[]
    for idx,tr in enumerate(table.findall('./{*}tr')):
        cells=tr.findall('./{*}tc')
        heights.append(round(int(cells[-1].find('{*}cellSz').get('height'))*25.4/7200,2))
        if idx==0:continue
        assert not any(t.text for t in cells[-1].findall('.//{*}t'))
        parts=[' '.join(''.join(t.text or '' for t in p.findall('.//{*}t')).split()) for p in cells[-2].findall('.//{*}p')]
        titles.append('\n'.join(parts))
    assert len(titles)==17 and not titles.pop()
    def insert(m):
        tc=m[0]
        c,r=map(int,re.search('<hp:cellAddr colAddr="(\\d+)" rowAddr="(\\d+)"',tc).groups())
        if c==3 and 1<=r<=16:
            return re.sub(r'<hp:run charPrIDRef="\d+"/>','<hp:run charPrIDRef="18"><hp:t>{{r%d}}</hp:t></hp:run>'%r,tc)
        if c==2 and r==17:return tc.replace('<hp:t> </hp:t>','<hp:t>{{note}}</hp:t>')
        if c==0 and r==0:return tc.replace('교번 </hp:t>','교번 {{serial}}</hp:t>')
        if c==1 and r==0:return tc.replace('개설 점검표</hp:t></hp:run>',
            '개설 점검표</hp:t></hp:run><hp:run charPrIDRef="33"><hp:t>  {{label}}</hp:t></hp:run>')
        return tc
    s=re.sub(r'<hp:tc .*?</hp:tc>',insert,s,flags=re.S)
    assert len(re.findall(r'{{\w+}}',s))==19
    files[key]=s.encode()
    for name,content in files.items():
        if name.endswith(('.xml','.hpf','.rdf')):ET.fromstring(content)
    bio=io.BytesIO()
    with ZipFile(bio,'w') as archive:
        for name,content in files.items():
            archive.writestr(ZipInfo(name),content,compress_type=0 if name=='mimetype' else ZIP_DEFLATED)
    template=base64.b64encode(bio.getvalue()).decode('ascii')
    return ("// tests/prepare_form.py 생성 · 메모 및 문서 속성을 제거한 출력 전용 서식\n"
        "const CheckForm={\n  titles:"+json.dumps(titles,ensure_ascii=False,indent=4)+",\n  heights:"+json.dumps(heights)+
        ",\n  data:'"+template+"'\n};\nif(typeof module==='object' && module.exports)module.exports=CheckForm;\n")

if __name__=='__main__':
    sys.stdout.write(prepare(sys.argv[1]))
