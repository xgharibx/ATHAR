# Usage: python tools/quran2/madina_layout.py public/data/quran2/madina-layout.json.gz
"""The layout of the Madina mushaf's 604 pages, kept in the app so the printed page opens with no connection:
for every word (and every ayah's end marker), its page, its line (1–15) and its glyph code in the page's own
font (QCF V2, the 1421 AH printing), from Quran.com's API v4 (mushaf 1). The words themselves stay the
section's Tanzil text; only where each one stands is taken. Written as
[[verse_key, [[position (0 for the end marker), line, code], …]], …] per page.

Each word is put on ITS OWN page (the word's page_number). The API's "by page" lists group whole ayahs by
another printing's pages (1405 AH), which breaks pages at different ayahs on 36 pages; grouping by those
lists put ayahs on the wrong page (fixed in 1.2.126). The checks at the end refuse a file where a page's
glyph codes do not run in order, or a word is missing or repeated."""
import gzip, json, sys, time, urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor

UA = {'User-Agent': 'Mozilla/5.0 (compatible; athar-build/1.0)'}


def fetch(p):
    url = f'https://api.quran.com/api/v4/verses/by_page/{p}?words=true&word_fields=code_v2,line_number,page_number&mushaf=1&per_page=50'
    for attempt in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                body = json.load(r)
            assert body['pagination']['total_pages'] == 1, p
            return body['verses']
        except Exception:
            if attempt == 4:
                raise
            time.sleep(2 ** attempt)


with ThreadPoolExecutor(6) as pool:
    lists = list(pool.map(fetch, range(1, 605)))

# Every word once, with its own page.
seen = {}
order = []
for verses in lists:
    for v in verses:
        s, a = map(int, v['verse_key'].split(':'))
        for w in v['words']:
            if w['char_type_name'] not in ('word', 'end'):
                continue
            key = (s, a, w['position'] if w['char_type_name'] == 'word' else 0)
            if key in seen:
                continue
            seen[key] = (w['page_number'], w['line_number'], w['code_v2'])
            order.append(key)
order.sort(key=lambda k: (k[0], k[1], k[2] or 10 ** 6))

pages = [[] for _ in range(604)]
for s, a, pos in order:
    page, line, code = seen[(s, a, pos)]
    out = pages[page - 1]
    key = f'{s}:{a}'
    if not out or out[-1][0] != key:
        out.append([key, []])
    out[-1][1].append([pos, line, code])

# The checks: 77,429 words and 6,236 end markers, each page's codes rising from U+FC41, lines in order.
assert len(order) == 77429 + 6236, len(order)
for i, page in enumerate(pages, 1):
    codes = [ord(c) for _, ws in page for _, _, code in ws for c in code if c != ' ']
    lines = [line for _, ws in page for _, line, _ in ws]
    assert codes and codes[0] == 0xFC41, i
    assert all(b > a for a, b in zip(codes, codes[1:])), i
    assert all(1 <= l <= 15 for l in lines) and all(b >= a for a, b in zip(lines, lines[1:])), i

raw = json.dumps(pages, ensure_ascii=False, separators=(',', ':')).encode()
with gzip.GzipFile(sys.argv[1], 'wb', compresslevel=9, mtime=0) as f:
    f.write(raw)
print('pages', len(pages), 'entries', sum(len(p) for p in pages), 'raw', len(raw))
