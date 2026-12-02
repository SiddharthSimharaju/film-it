#!/usr/bin/env python3
"""Tells search engines that use IndexNow (Bing, which feeds ChatGPT search and Copilot, plus Yandex, Naver, Seznam) that Filmroom's pages exist or changed.

    python3 tools/indexnow.py            # submit every URL in sitemap.xml
    python3 tools/indexnow.py --dry-run  # show what would be sent

The key is public by design: IndexNow checks that https://filmroom.in/<key>.txt contains the same key, which proves we own the site. Nothing private is sent, only page URLs.
Google does not use IndexNow. For Google (and so Gemini and AI Overviews) verify the site in Search Console and submit the sitemap there. See docs/AEO.md.
Run it after publishing new or changed pages.
"""
import json, pathlib, re, sys, urllib.request, urllib.error

ROOT = pathlib.Path(__file__).resolve().parent.parent
HOST = 'filmroom.in'
keys = [p.stem for p in ROOT.glob('*.txt') if re.fullmatch(r'[0-9a-f]{32}', p.stem) and p.read_text().strip() == p.stem]
assert len(keys) == 1, f'expected exactly one IndexNow key file in the repo root, found {keys}'
KEY = keys[0]
urls = re.findall(r'<loc>(.*?)</loc>', (ROOT / 'sitemap.xml').read_text(encoding='utf-8'))
body = {'host': HOST, 'key': KEY, 'keyLocation': f'https://{HOST}/{KEY}.txt', 'urlList': urls}

if '--dry-run' in sys.argv:
    print(f'{len(urls)} URLs, key file https://{HOST}/{KEY}.txt'); print('\n'.join(urls[:5]), '...'); sys.exit(0)

req = urllib.request.Request('https://api.indexnow.org/IndexNow', data=json.dumps(body).encode(), headers={'Content-Type': 'application/json; charset=utf-8'}, method='POST')
try:
    with urllib.request.urlopen(req, timeout=30) as r: print('IndexNow accepted:', r.status, f'({len(urls)} URLs)')
except urllib.error.HTTPError as e:
    print('IndexNow said', e.code, e.read().decode()[:200]); sys.exit(1)
