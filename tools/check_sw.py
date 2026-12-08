#!/usr/bin/env python3
"""sw.js 캐시 목록 ↔ 실제 파일 검사, 그리고 ES 모듈 import 경로 검사.

사용: python3 tools/check_sw.py
종료코드 0 = 통과, 1 = 문제 발견
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
problems = []

# 1) sw.js ASSETS
sw = (ROOT / 'sw.js').read_text(encoding='utf-8')
m = re.search(r'const ASSETS = \[(.*?)\];', sw, re.S)
assets = re.findall(r"'([^']+)'", m.group(1)) if m else []
if not assets:
    problems.append('sw.js: ASSETS 목록을 찾지 못했습니다.')

for a in assets:
    if a == './':
        continue
    p = (ROOT / a.replace('./', '', 1)).resolve()
    if not p.exists():
        problems.append(f'sw.js: 없는 파일 {a}')

# index.html / css / js 실제 파일이 누락 없이 캐시되는지
needed = ['index.html', 'manifest.json', 'css/app.css']
needed += sorted(str(p.relative_to(ROOT)) for p in (ROOT / 'js').rglob('*.js'))
needed += sorted(str(p.relative_to(ROOT)) for p in (ROOT / 'assets/icons').glob('*.png'))
declared = {a.replace('./', '', 1) for a in assets}
for n in needed:
    if n not in declared:
        problems.append(f'sw.js: 캐시 목록에 빠짐 {n}')

# 2) import 경로
import_re = re.compile(r"(?:^|\n)\s*(?:import|export)[^;\n]*?from\s+['\"](\.[^'\"]+)['\"]")
for js in list((ROOT / 'js').rglob('*.js')):
    for m2 in import_re.finditer(js.read_text(encoding='utf-8')):
        target = (js.parent / m2.group(1)).resolve()
        if not target.exists():
            problems.append(f'{js.relative_to(ROOT)}: import 경로 없음 {m2.group(1)}')

# 3) manifest 아이콘 파일
man = json.loads((ROOT / 'manifest.json').read_text(encoding='utf-8'))
for ic in man.get('icons', []):
    p = (ROOT / ic['src'].replace('./', '', 1)).resolve()
    if not p.exists():
        problems.append(f"manifest.json: 없는 아이콘 {ic['src']}")

# 4) apple-touch-icon 180x180 실제 크기
try:
    from PIL import Image
    im = Image.open(ROOT / 'assets/icons/app-180.png')
    if im.size != (180, 180):
        problems.append(f'app-180.png 크기 {im.size} (180x180 필요)')
except Exception as e:  # pragma: no cover
    problems.append(f'아이콘 검사 실패: {e}')

if problems:
    print(f'❌ 문제 {len(problems)}건')
    for p in problems:
        print(' -', p)
    sys.exit(1)

print(f'✅ 통과 — 캐시 자산 {len(assets)}개, 모듈 import 모두 존재, 아이콘 정상')
