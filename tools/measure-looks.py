#!/usr/bin/env python3
"""Measures how each of Filmroom's film looks changes colour, and writes the data behind
"How 24 film looks change a photo, measured" (https://filmroom.in/research/film-looks-measured/).

    python3 tools/measure-looks.py          # write research/film-looks-measured/data.json and data.csv
    python3 tools/measure-looks.py --check  # exit 1 if the committed data no longer matches the look files

Method, in one paragraph: each look is a 3D colour look-up table stored as a 1728 x 1728 image (Hald level 12, 144 steps per channel), the same file the app
loads. For a fixed set of test colours we look up what the look turns each one into, exactly as the app's shader does (same table layout, trilinear
interpolation), convert both the input and the output from sRGB to CIELAB, and compare. Nothing is sampled from photos, so the result does not depend on any image.
Test colours: a palette of 108 typical photographic colours (12 hues x 3 saturations x 3 brightnesses, no extreme corners of the RGB cube that no look can intensify), a 17-step grey ramp,
and named "memory colours" (three skin tones, sky, foliage). All metrics are at 100% look strength.
This measures Filmroom's looks, which approximate film stocks; it says nothing directly about the real film.
Pure Python plus Pillow (to read PNGs): no other dependencies, deterministic, runs in seconds.
"""
import csv, itertools, json, math, pathlib, re, sys
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'research' / 'film-looks-measured'
N, W = 144, 1728
METHOD_VERSION = 1

# ---------------------------------------------------------------- what the app has
app = (ROOT / 'index.html').read_text(encoding='utf-8')
FILMS = [(m.group(1), m.group(2), m.group(3)) for m in re.finditer(r"^\s{2}\{ id:'(\w+)',\s*label:'([^']+)'.*?lut:'([\w-]+)'", app, re.M)]
FREE = set(json.loads(re.search(r"const FREE_LOOKS = (\[.*?\])", app).group(1).replace("'", '"')))
GROUPS = {}
for g in re.finditer(r"name:'([^']*)',\s*ids:\[([^\]]*)\]", app):
    for i in re.findall(r"'(\w+)'", g.group(2)): GROUPS[i] = g.group(1)
assert len(FILMS) == 24, len(FILMS)

# ---------------------------------------------------------------- colour maths
def lin(c):
    c /= 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
def lab(rgb):
    r, g, b = (lin(c) for c in rgb)
    x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047; y = 0.2126729 * r + 0.7151522 * g + 0.0721750 * b; z = (0.0193339 * r + 0.1191920 * g + 0.9503041 * b) / 1.08883
    f = lambda t: t ** (1 / 3) if t > 216 / 24389 else (24389 / 27 * t + 16) / 116
    return (116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z)))
chroma = lambda L: math.hypot(L[1], L[2])
hue = lambda L: math.degrees(math.atan2(L[2], L[1])) % 360
def dh(a, b):                                   # signed hue difference in degrees, -180..180
    d = (b - a + 180) % 360 - 180
    return d
dE = lambda p, q: math.dist(p, q)

def sample(px, rgb):                            # trilinear lookup, like the GPU does
    f = [v / 255 * (N - 1) for v in rgb]; lo = [min(int(x), N - 2) for x in f]; t = [x - l for x, l in zip(f, lo)]; out = [0.0, 0.0, 0.0]
    for dr, dg, db in itertools.product((0, 1), repeat=3):
        w = (t[0] if dr else 1 - t[0]) * (t[1] if dg else 1 - t[1]) * (t[2] if db else 1 - t[2])
        if not w: continue
        i = (lo[0] + dr) + (lo[1] + dg) * N + (lo[2] + db) * N * N; c = px[i % W, i // W]
        out[0] += w * c[0]; out[1] += w * c[1]; out[2] += w * c[2]
    return out

import colorsys
CUBE = [tuple(round(c * 255) for c in colorsys.hsv_to_rgb(h / 12, s, v)) for h in range(12) for s in (0.25, 0.5, 0.75) for v in (0.35, 0.6, 0.85)]   # 108 typical photographic colours
RAMP = [min(255, i * 16) for i in range(17)]                           # 17 greys, 0..255
MEMORY = {'skin_light': (235, 190, 160), 'skin_mid': (200, 140, 105), 'skin_dark': (140, 90, 65), 'sky': (110, 160, 220), 'foliage': (70, 130, 60)}
CUBE_LAB = [lab(c) for c in CUBE]; RAMP_LAB = [lab((v, v, v)) for v in RAMP]; MEM_LAB = {k: lab(v) for k, v in MEMORY.items()}
r1 = lambda v: round(v + 0.0, 1)
mean = lambda a: sum(a) / len(a)

def measure(name):
    px = Image.open(ROOT / 'luts' / f'{name}.png').convert('RGB').load()
    cube = [lab(sample(px, c)) for c in CUBE]; ramp = [lab(sample(px, (v, v, v))) for v in RAMP]; mem = {k: lab(sample(px, MEMORY[k])) for k in MEMORY}
    sat_idx = [i for i, L in enumerate(CUBE_LAB) if chroma(L) >= 10]                    # colours that have some colour to change
    sat = (sum(chroma(cube[i]) for i in sat_idx) / sum(chroma(CUBE_LAB[i]) for i in sat_idx) - 1) * 100
    mid = [i for i, L in enumerate(RAMP_LAB) if 15 <= L[0] <= 85]; xs = [RAMP_LAB[i][0] for i in mid]; ys = [ramp[i][0] for i in mid]; mx, my = mean(xs), mean(ys)
    slope = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / sum((x - mx) ** 2 for x in xs)
    skin = ['skin_light', 'skin_mid', 'skin_dark']
    m = {
        'strength': r1(mean([dE(a, b) for a, b in zip(CUBE_LAB, cube)])),                        # average colour change over the 216 test colours, in CIELAB units (dE76)
        'saturation_pct': r1(sat),                                                               # change in colour intensity (CIELAB chroma) of the test colours that have colour
        'contrast_pct': r1((slope - 1) * 100),                                                   # change in the steepness of the grey ramp between L* 15 and 85
        'black_lift': r1(ramp[0][0]),                                                            # L* that pure black becomes (0 = stays black; higher = faded blacks)
        'white_drop': r1(100 - ramp[-1][0]),                                                     # how far pure white falls below L* 100
        'midtone_shift': r1(sample_l(px, 128) - lab((128, 128, 128))[0]),                        # change in brightness of a mid grey
        'warmth': r1(mean([b[2] - a[2] for a, b in zip(CUBE_LAB, cube)])),                      # average shift along CIELAB b* over all test colours: + toward yellow, - toward blue
        'tint': r1(mean([b[1] - a[1] for a, b in zip(CUBE_LAB, cube)])),                        # average shift along CIELAB a*: + toward magenta, - toward green
        'neutral_cast': r1(mean([chroma(L) for L in ramp[1:-1]])),                              # how much colour greys pick up (0 = greys stay grey)
        'skin_shift': r1(mean([dE(MEM_LAB[k], mem[k]) for k in skin])),                         # average colour change of the three skin tones
        'skin_hue_deg': r1(mean([dh(hue(MEM_LAB[k]), hue(mem[k])) for k in skin])),            # average hue rotation of skin tones (+ toward yellow/green, - toward red)
        'foliage_hue_deg': r1(dh(hue(MEM_LAB['foliage']), hue(mem['foliage']))),
        'sky_hue_deg': r1(dh(hue(MEM_LAB['sky']), hue(mem['sky']))),
        'mono': mean([chroma(L) for L in cube]) < 3,                                             # black and white: almost no colour left
    }
    if m['mono']:
        for k in ('warmth', 'tint', 'skin_hue_deg', 'foliage_hue_deg', 'sky_hue_deg', 'skin_shift'): m[k] = None
    return m, cube

def sample_l(px, v): return lab(sample(px, (v, v, v)))[0]

def main():
    looks, outs = [], {}
    for fid, label, lut in FILMS:
        m, cube = measure(lut); outs[fid] = cube
        looks.append({'id': fid, 'lut': lut, 'label': label, 'free': fid in FREE, 'group': GROUPS.get(fid, ''), **m})
    ids = [l['id'] for l in looks]
    dist = {a: {b: r1(mean([dE(p, q) for p, q in zip(outs[a], outs[b])])) for b in ids if b != a} for a in ids}     # how different two looks are: average colour difference of their outputs
    data = {'title': 'How 24 film looks change a photo, measured', 'method_version': METHOD_VERSION, 'colour_space': 'sRGB input, CIELAB (D65) analysis', 'test_colours': {'palette': len(CUBE), 'grey_ramp': len(RAMP), 'memory': list(MEMORY)},
            'looks': looks, 'distance': dist}
    return data

def csv_text(d):
    cols = ['id', 'label', 'group', 'free', 'strength', 'saturation_pct', 'contrast_pct', 'black_lift', 'white_drop', 'midtone_shift', 'warmth', 'tint', 'neutral_cast', 'skin_shift', 'skin_hue_deg', 'foliage_hue_deg', 'sky_hue_deg', 'mono']
    import io
    s = io.StringIO(); w = csv.writer(s, lineterminator='\n'); w.writerow(cols)
    for l in d['looks']: w.writerow([l[c] for c in cols])
    return s.getvalue()

if __name__ == '__main__':
    d = main(); js = json.dumps(d, indent=1, ensure_ascii=False) + '\n'; cs = csv_text(d)
    files = {OUT / 'data.json': js, OUT / 'data.csv': cs}
    if '--check' in sys.argv:
        bad = [p.name for p, t in files.items() if not p.exists() or p.read_text(encoding='utf-8') != t]
        print('out of date: ' + ', '.join(bad) if bad else 'ok'); sys.exit(1 if bad else 0)
    OUT.mkdir(parents=True, exist_ok=True)
    for p, t in files.items(): p.write_text(t, encoding='utf-8')
    print('wrote', ', '.join(str(p.relative_to(ROOT)) for p in files))
    for l in sorted(d['looks'], key=lambda l: -l['strength']): print(f"{l['id']:<5}{l['label']:<18} strength {l['strength']:>5} sat {l['saturation_pct']:>6}% contrast {l['contrast_pct']:>6}% lift {l['black_lift']:>4} warmth {str(l['warmth']):>5} neutral {l['neutral_cast']:>4} skin_hue {str(l['skin_hue_deg']):>5} fol {str(l['foliage_hue_deg']):>5}")
