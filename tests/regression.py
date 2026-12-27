"""학교 자료 없이 기존 tests/run.js를 실행하는 가상의 3학년 국어 활동 문서."""
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from xml.sax.saxutils import escape
from zipfile import ZipFile, ZIP_DEFLATED


def p(text):
    return '<hp:p><hp:run><hp:t>' + escape(str(text)) + '</hp:t></hp:run></hp:p>'


def table(rows, width=None):
    width = width or max(len(row) for row in rows)
    body = [f'<hp:tbl rowCnt="{len(rows)}" colCnt="{width}">']
    for r, row in enumerate(rows):
        body.append('<hp:tr>')
        for c, cell in enumerate(row):
            if cell is None:
                continue
            text, rs, cs = cell if isinstance(cell, tuple) else (cell, 1, 1)
            paras = ''.join(p(line) for line in str(text).split('\n'))
            body.append(f'<hp:tc><hp:subList>{paras}</hp:subList><hp:cellAddr colAddr="{c}" rowAddr="{r}"/>'
                        f'<hp:cellSpan rowSpan="{rs}" colSpan="{cs}"/></hp:tc>')
        body.append('</hp:tr>')
    return ''.join(body) + '</hp:tbl>'


def schedule():
    fields = ['학년 시수 배당', '1학기 증감', '1학기 편성 시수', '2학기 증감', '2학기 편성 시수', '계']
    head = [None] * 19
    head[5], head[11] = ('3학년(2027학년도)', 1, 6), ('4학년(2028학년도)', 1, 6)
    rows = [head, [None] * 5 + fields * 2]
    for name, base, diff in [('국어', 204, -12), ('디지털 글쓰기', 0, 29), ('사회', 102, -8), ('도덕', 34, 0),
                             ('수학', 136, -4), ('과학', 102, -5), ('체육', 102, 0), ('음악', 68, 0),
                             ('미술', 68, 0), ('영어', 68, 0), ('소계', 884, 0), ('창체 소계', 102, 0),
                             ('연간 수업 시간 수', 986, 0)]:
        half = base // 2
        labels = [None, '창의적 체험활동' if name == '창체 소계' else None,
                  '소계' if name == '창체 소계' else name, None, None]
        rows.append(labels + [base, diff, half + diff, 0, half, base + diff, base, 0, half, 0, half, base])
    return table(rows)


def document():
    goal = '다양한 정보를 비교하고 읽는 사람을 배려하는 글을 쓴다.'
    parts = ['<hs:sec xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section">']
    parts.append(table([
        ['활동명', '디지털 글쓰기'],
        [('편성 교과(군)', 2, 2), None, '■ 국어', '□ 수학'], [None, None, '□ 과학'],
        ['지도 대상/학기', '3학년 1학기', '운영 시수', '29시간'],
        ['개설 필요성', '학생이 디지털 환경에서 신뢰할 수 있는 정보를 판별하는 능력을 키워야 한다.'],
        ['목표', goal], ['내용', '자료의 출처 비교(14시간), 독자를 고려한 글쓰기(15시간)'],
        ['구분', '□ 기존 개발 도서', '■ 교수학습자료(자체 제작)'], ['교재/자료명', '마을 소식지'],
        ['지도교사 확보방안', '담임교사'], ['적용 기간', '2027학년도부터'],
        ['기타 특이사항', '국어 -12, 사회 -8, 수학 -4, 과학 -5'],
    ], width=9))
    parts.extend(map(p, ['붙임 1. 디지털 글쓰기 활동 세부 지도계획안 1부.', '2. 3학년 교육과정 편성표 1부.',
                         '2026년 11월 1일', '교육지원청: 여수', '여수서초등학교장', '여수서초등학교운영위원장 귀하',
                         '학교자율시간 활동(디지털 글쓰기)', '1. 필요성 및 목표',
                         '· 일상에서 접하는 정보의 출처를 확인하고 온라인에서 지역 소식을 제대로 전달하는 경험이 필요하다.' + goal,
                         '2. 내용 체계']))
    parts.append(table([['핵심 아이디어'], [goal], ['범주', '내용 요소'], ['지식·이해', '자료의 출처'],
                        ['과정·기능', '정보 비교하기'], ['가치·태도', '독자를 배려하기']]))
    std = [['[3국디글01-01]', '여러 매체에서 찾은 정보의 출처를 비교한다.'],
           ['[3국디글01-02]', '독자를 고려하여 마을 소식을 소개하는 글을 쓴다.']]
    parts.append(table([['3. 성취기준'], *std]))
    unit = [['단원명', '성취기준', '차시', '학습 주제', '학습 내용', '비고']]
    for n in range(1, 30):
        code, content = std[int(n > 14)]
        unit.append(['마을 신문', code + ' ' + content[:10] + '\n' + content[10:], f'{n}/29',
                     f'소식 {n}', f'{n}번 기사 자료를 조사하여 신문에 소개하기', ''])
    parts.append(table(unit))
    evaluation = [['시기', '성취기준', '수업·평가 방법', ('성취수준', 1, 2), None, '방법']]
    for i, (code, content) in enumerate(std):
        evaluation.append([['4월 1주', '6월 1주'][i], (f'{code} {content} ({14 if not i else 29}차시)', 3, 1),
                           '마을 신문 쓰기', 'A', f'{i+1}단원의 내용을 스스로 설명한다.', '서술형'])
        evaluation.extend([[None, None, None, 'B', f'{i+1}단원의 내용을 정리한다.'],
                           [None, None, None, 'C', f'{i+1}단원의 내용을 도움을 받아 정리한다.']])
    parts.extend([table(evaluation), schedule(), p('국어 12, 사회 8, 수학 4, 과학 5시간 감축'),
                  table([['구분', '영역', '평가 지표', '검토 결과']] + [['자체 검토', '계획', f'지표 {n}', '○'] for n in range(15)]),
                  '</hs:sec>'])
    return ''.join(parts)


if __name__ == '__main__':
    with TemporaryDirectory() as folder:
        with ZipFile(Path(folder) / '가상3학년.hwpx', 'w') as z:
            z.writestr('mimetype', 'application/hwp+zip')
            z.writestr('Contents/section0.xml', document(), compress_type=ZIP_DEFLATED)
            # 잘린 파일 시험을 위해 원본은 5000바이트보다 길어야 한다.
            z.writestr('Preview/PrvText.txt', '가상 시험 문서\n' * 250)
        subprocess.run(['node', str(Path(__file__).with_name('run.js')), folder], check=True)
