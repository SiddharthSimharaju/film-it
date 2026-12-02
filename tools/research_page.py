"""Builds the body of /research/film-looks-measured/ from research/film-looks-measured/data.json (made by tools/measure-looks.py).
Every number and every sentence about a number is computed here from the data, so the page cannot disagree with it."""
import html, json, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
e = html.escape
SITE = 'https://filmroom.in'
PATH = '/research/film-looks-measured/'
GROUP_COLOURS = {'Natural': '#7fd1b9', 'Vivid': '#ffb454', 'B&W': '#c9c9d8', 'Soft & warm': '#ff8fa3', 'Colour': '#8f9bff', 'Retro': '#e6c75a'}

def load():
    return json.loads((ROOT / 'research' / 'film-looks-measured' / 'data.json').read_text(encoding='utf-8'))

def sgn(v, d=1): return ('+' if v > 0 else '') + f'{v:.{d}f}'.rstrip('0').rstrip('.') if v is not None else '–'
def num(v, d=1): return '–' if v is None else (f'{v:.{d}f}')

# ---------------------------------------------------------------- charts
def scatter(points, xlabel, ylabel, title, xfmt=lambda v: f'{v:g}', yfmt=lambda v: f'{v:g}'):
    W, H, L, R, T, B = 720, 480, 56, 16, 16, 48
    xs = [p[0] for p in points]; ys = [p[1] for p in points]
    def rng(a):
        lo, hi = min(a), max(a); pad = (hi - lo) * 0.1 or 1; return lo - pad, hi + pad
    (x0, x1), (y0, y1) = rng(xs), rng(ys)
    X = lambda v: L + (v - x0) / (x1 - x0) * (W - L - R); Y = lambda v: T + (1 - (v - y0) / (y1 - y0)) * (H - T - B)
    def ticks(lo, hi, n=5):
        step = (hi - lo) / n; mag = 10 ** (len(str(int(abs(step)))) - 1) if abs(step) >= 1 else 1; best = min([1, 2, 5, 10, 0.5, 0.2, 0.1], key=lambda s: abs(s * (mag if s >= 1 else 1) - step)); st = best * (mag if best >= 1 else 1)
        t = (int(lo / st) - 1) * st; out = []
        while t <= hi:
            if lo <= t <= hi: out.append(round(t, 6))
            t += st
        return out
    sid = 'fig-' + ''.join(c if c.isalnum() else '-' for c in title.lower())[:40]
    o = [f'<svg class="chart" viewBox="0 0 {W} {H}" role="img" aria-labelledby="{sid}"><title id="{sid}">{e(title)}</title>']
    for t in ticks(x0, x1): o.append(f'<line x1="{X(t):.1f}" x2="{X(t):.1f}" y1="{T}" y2="{H - B}" stroke="rgba(255,255,255,.08)"/><text x="{X(t):.1f}" y="{H - B + 16}" text-anchor="middle" fill="#aab" font-size="11">{e(xfmt(t))}</text>')
    for t in ticks(y0, y1): o.append(f'<line x1="{L}" x2="{W - R}" y1="{Y(t):.1f}" y2="{Y(t):.1f}" stroke="rgba(255,255,255,.08)"/><text x="{L - 8}" y="{Y(t) + 4:.1f}" text-anchor="end" fill="#aab" font-size="11">{e(yfmt(t))}</text>')
    if x0 < 0 < x1: o.append(f'<line x1="{X(0):.1f}" x2="{X(0):.1f}" y1="{T}" y2="{H - B}" stroke="rgba(255,255,255,.3)"/>')
    if y0 < 0 < y1: o.append(f'<line x1="{L}" x2="{W - R}" y1="{Y(0):.1f}" y2="{Y(0):.1f}" stroke="rgba(255,255,255,.3)"/>')
    o.append(f'<text x="{(L + W - R) / 2:.0f}" y="{H - 8}" text-anchor="middle" fill="#ccd" font-size="12">{e(xlabel)}</text><text transform="translate(14 {(T + H - B) / 2:.0f}) rotate(-90)" text-anchor="middle" fill="#ccd" font-size="12">{e(ylabel)}</text>')
    placed = [(X(x) - 7, Y(y) - 7, X(x) + 7, Y(y) + 7) for x, y, _, _ in points]                  # the dots themselves are obstacles too
    for x, y, label, group in sorted(points, key=lambda p: (p[0], p[1])):
        cx, cy = X(x), Y(y); w = len(label) * 6.2 + 4
        for dx, dy, anc in [(9, 4, 'start'), (-9, 4, 'end'), (0, -10, 'middle'), (0, 20, 'middle'), (9, -9, 'start'), (-9, -9, 'end'), (9, 17, 'start'), (-9, 17, 'end'), (0, -24, 'middle'), (0, 34, 'middle'), (10, -22, 'start'), (-10, -22, 'end'), (10, 32, 'start'), (-10, 32, 'end')]:
            lx = cx + dx - (w if anc == 'end' else w / 2 if anc == 'middle' else 0); box = (lx, cy + dy - 11, lx + w, cy + dy + 3)
            if lx < 2 or lx + w > W - 2 or any(not (box[2] < b[0] or box[0] > b[2] or box[3] < b[1] or box[1] > b[3]) for b in placed): continue
            placed.append(box); o.append(f'<text x="{cx + dx:.1f}" y="{cy + dy:.1f}" text-anchor="{anc}" fill="#e6e8ff" font-size="11">{e(label)}</text>'); break
        o.append(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="5" fill="{GROUP_COLOURS.get(group, "#fff")}" stroke="#05052b" stroke-width="1"><title>{e(label)}: {e(xfmt(x))}, {e(yfmt(y))}</title></circle>')
    return ''.join(o) + '</svg>'

def bars(rows, title, fmt=lambda v: f'{v:g}'):
    W, rowh, L, R = 720, 22, 150, 56; H = len(rows) * rowh + 12; mx = max(abs(v) for _, v, _ in rows) or 1
    o = [f'<svg class="chart" viewBox="0 0 {W} {H}" role="img"><title>{e(title)}</title>']
    for i, (label, v, g) in enumerate(rows):
        y = 6 + i * rowh; w = abs(v) / mx * (W - L - R)
        o.append(f'<text x="{L - 8}" y="{y + 14}" text-anchor="end" fill="#e6e8ff" font-size="12">{e(label)}</text><rect x="{L}" y="{y + 3}" width="{w:.1f}" height="14" rx="3" fill="{GROUP_COLOURS.get(g, "#8f9bff")}"/><text x="{L + w + 6:.1f}" y="{y + 14}" fill="#aab" font-size="11">{e(fmt(v))}</text>')
    return ''.join(o) + '</svg>'

# ---------------------------------------------------------------- findings (all computed)
def build(names):
    d = load(); looks = d['looks']; by = {l['id']: l for l in looks}; nm = lambda i: names.get(i, by[i]['label'].title())
    colour = [l for l in looks if not l['mono']]; mono = [l for l in looks if l['mono']]
    top = lambda arr, key, n=3, rev=True: sorted(arr, key=lambda l: l[key], reverse=rev)[:n]
    j = lambda arr: ', '.join(nm(l['id']) for l in arr)
    dist = d['distance']
    pairs = sorted({tuple(sorted((a, b))): v for a, row in dist.items() for b, v in row.items()}.items(), key=lambda kv: kv[1])
    free = [l for l in looks if l['free'] and l['id'] != 'ORIG']; pro = [l for l in looks if not l['free']]
    keep_neutral = [l for l in looks if l['neutral_cast'] < 1.0]; keep_black = [l for l in looks if l['black_lift'] == 0]
    skin_close = sorted([l for l in colour if abs(l['skin_hue_deg']) <= 5], key=lambda l: abs(l['skin_hue_deg'])); skin_far = sorted([l for l in colour if abs(l['skin_hue_deg']) >= 15], key=lambda l: -abs(l['skin_hue_deg']))
    strongest = top(colour, 'strength', 2); subtle = top(colour, 'strength', 3, False); sat_hi = top(colour, 'saturation_pct'); sat_lo = top(colour, 'saturation_pct', 3, False)
    con_hi = top(looks, 'contrast_pct'); con_lo = top(looks, 'contrast_pct', 3, False); lift_hi = top(looks, 'black_lift', 3); warm = top(colour, 'warmth', 3); cool = top(colour, 'warmth', 3, False)
    nearest_pro = {}
    for f in free:
        o = min(pro, key=lambda p: dist[f['id']][p['id']]); nearest_pro[f['id']] = (o, dist[f['id']][o['id']])
    facts = [
        f'Of the {len(looks)} looks, {len(mono)} are black and white ({j(mono)}). Among the {len(colour)} colour looks, the biggest colour change is {nm(strongest[0]["id"])} ({num(strongest[0]["strength"])}), then {nm(strongest[1]["id"])} ({num(strongest[1]["strength"])}). The subtlest are {j(subtle)}.',
        f'Most saturating: {j(sat_hi)} ({", ".join(sgn(l["saturation_pct"]) + "%" for l in sat_hi)}). Most muted: {j(sat_lo)} ({", ".join(sgn(l["saturation_pct"]) + "%" for l in sat_lo)}).',
        f'Highest contrast: {j(con_hi)} ({", ".join(sgn(l["contrast_pct"]) + "%" for l in con_hi)}). Flattest: {j(con_lo)}.',
        f'{len(keep_black)} of {len(looks)} looks keep pure black pure black. The most faded blacks: {j(lift_hi)} (black becomes L* {", ".join(num(l["black_lift"]) for l in lift_hi)}).',
        f'{len(keep_neutral)} of {len(looks)} looks keep greys neutral (a cast under 1). The biggest exception is {nm(max(looks, key=lambda l: l["neutral_cast"])["id"])}, which tints greys the most (average cast {num(max(l["neutral_cast"] for l in looks))}).',
        f'Skin tones: {j(skin_close)} keep skin hue within 5 degrees. {j(skin_far)} rotate it by 15 degrees or more.',
        f'The most similar pair of looks is {nm(pairs[0][0][0])} and {nm(pairs[0][0][1])} (average colour difference {num(pairs[0][1])}), then {nm(pairs[1][0][0])} and {nm(pairs[1][0][1])} ({num(pairs[1][1])}).',
    ]
    findings = ''.join(f'<li>{e(t)}</li>' for t in facts)

    # tables
    hdr = ['Look', 'Group', 'Plan', 'Colour change', 'Saturation', 'Contrast', 'Black lift', 'Warmth', 'Skin hue', 'Foliage hue']
    def row(l):
        m = l['mono']
        return [f'<b>{e(nm(l["id"]))}</b>', e(l['group']), 'Free' if l['free'] else 'Pro', num(l['strength']), 'B&amp;W' if m else sgn(l['saturation_pct']) + '%', sgn(l['contrast_pct']) + '%', num(l['black_lift']), '–' if m else sgn(l['warmth']), '–' if m else sgn(l['skin_hue_deg']) + '°', '–' if m else sgn(l['foliage_hue_deg']) + '°']
    order = sorted([l for l in looks if l['id'] != 'ORIG'], key=lambda l: (l['group'] == 'B&W', l['group'], l['id']))
    table1 = '<table><thead><tr>' + ''.join(f'<th>{h}</th>' for h in hdr) + '</tr></thead><tbody>' + ''.join('<tr>' + ''.join(f'<td>{c}</td>' for c in row(l)) + '</tr>' for l in order) + '</tbody></table>'
    t2 = '<table><thead><tr><th>Free look</th><th>Closest Pro look</th><th>Average colour difference</th></tr></thead><tbody>' + ''.join(f'<tr><td><b>{e(nm(f["id"]))}</b></td><td>{e(nm(nearest_pro[f["id"]][0]["id"]))}</td><td>{num(nearest_pro[f["id"]][1])}</td></tr>' for f in free) + '</tbody></table>'
    t3 = '<table><thead><tr><th>Pair of looks</th><th>Average colour difference</th></tr></thead><tbody>' + ''.join(f'<tr><td>{e(nm(a))} and {e(nm(b))}</td><td>{num(v)}</td></tr>' for (a, b), v in pairs[:6]) + '</tbody></table>'

    fig1 = scatter([(l['warmth'], l['saturation_pct'], nm(l['id']), l['group']) for l in colour], 'Warmth: average shift toward yellow (+) or blue (−)', 'Saturation change (%)', 'Warmth against saturation for the colour looks', lambda v: sgn(v), lambda v: sgn(v) + '%')
    fig2 = scatter([(l['contrast_pct'], l['black_lift'], nm(l['id']), l['group']) for l in looks if l['id'] != 'ORIG'], 'Contrast change (%)', 'Black lift (L*, 0 = black stays black)', 'Contrast against faded blacks for all 24 looks', lambda v: sgn(v) + '%', lambda v: f'{v:g}')
    fig3 = bars([(nm(l['id']), l['strength'], l['group']) for l in sorted(colour, key=lambda l: -l['strength'])], 'Average colour change of each colour look')
    legend = '<p class="legend">' + ' '.join(f'<span><i style="background:{c}"></i>{e(g)}</span>' for g, c in GROUP_COLOURS.items()) + '</p>'

    body = f'''<div class="summary"><h2>Key findings</h2><ul>{findings}</ul></div>
<p>People pick film looks by name without knowing what they do. We measured it. For each of Filmroom's {len(looks)} looks we looked up what it turns a fixed set of {d["test_colours"]["palette"]} typical photographic colours into, and compared before and after in CIELAB, a colour space built to match how people see differences. Nothing here depends on a particular photo.</p>
<p>This measures <b>Filmroom's looks</b>, which approximate film stocks. It is not a measurement of the real films. The full method, the limits and the data are below, and you are welcome to quote and reuse them with credit.</p>

<h2 id="table">All looks, measured</h2>
{table1}
<p class="note">Colour change is the average CIELAB colour difference (ΔE76) over the test palette: higher means the look changes colours more. Saturation is the change in colour intensity (CIELAB chroma). Contrast is the change in steepness of the grey ramp. Black lift is the lightness (L*) pure black becomes. Warmth is the average shift toward yellow (+) or blue (−). Skin and foliage hue are the rotation of those colours in degrees. Black and white looks have no colour to measure, so those cells are blank.</p>

<h2 id="colour">Warmth and saturation</h2>
{legend}{fig1}
<p>Looks to the right push colours toward yellow, looks to the left toward blue. Looks higher up make colours more intense. Most colour looks sit close to the middle. {nm(strongest[0]["id"])} is the outlier by a long way.</p>

<h2 id="tone">Contrast and faded blacks</h2>
{fig2}
<p>Looks on the zero line keep true black, and several sit close together there, so every number is in the table above. Looks with a high black lift never reach true black, which is a big part of the faded, nostalgic feel. Looks further right have steeper contrast. Among the black and white looks, {nm(max(mono, key=lambda l: l["contrast_pct"])["id"])} has the steepest contrast and {nm(min(mono, key=lambda l: l["contrast_pct"])["id"])} the flattest.</p>

<h2 id="strength">How much each look changes the colours</h2>
{fig3}
<p>Black and white looks are left out of this chart, because removing colour is the biggest change possible. Their colour change is about {num(min(l["strength"] for l in mono))} to {num(max(l["strength"] for l in mono))}.</p>

<h2 id="similar">Which looks are alike?</h2>
<p>We also compared every look with every other by the average colour difference between their outputs. Small numbers mean the two looks are close, so you rarely need both.</p>
<h3>The most similar pairs</h3>{t3}
<h3>If you like a free look, try this Pro look next</h3>{t2}
<p>The film looks page groups the looks by this kind of similarity: <a href="/film-looks/">see the 24 looks explained</a>.</p>

<h2 id="method">Method</h2>
<ol><li><b>The looks.</b> Each look is a 3D colour look-up table stored as a 1728 × 1728 image (Hald level 12, 144 steps per channel). These are the same files the app loads. They come from the <a href="https://rawpedia.rawtherapee.com/Film_Simulation">RawTherapee Film Simulation Collection</a> (CC BY-SA 4.0).</li>
<li><b>The lookup.</b> For each test colour we read the look's output using the same table layout and trilinear interpolation as the app's shader. All measurements are at 100% look strength.</li>
<li><b>The test colours.</b> {d["test_colours"]["palette"]} typical photographic colours (12 hues × 3 saturations × 3 brightnesses), a {d["test_colours"]["grey_ramp"]}-step grey ramp, and named colours: three skin tones, sky and foliage. We left out the extreme corners of the RGB cube, because no look can make those more intense and they would dominate an average.</li>
<li><b>The comparison.</b> Input and output are converted from sRGB to CIELAB (D65) and compared. Contrast is the least-squares slope of output against input lightness for greys between L* 15 and 85, minus one.</li>
<li><b>Nearest looks.</b> The distance between two looks is the average ΔE76 between their outputs over the same palette.</li></ol>
<h2 id="limits">Limits</h2>
<ul><li>These are Filmroom's looks, which approximate film. A look can differ from the real stock, and real film also varies with exposure, development and scanning.</li>
<li>The test set is a fixed, sensible palette, not a photograph. Real photos weight colours differently, so a look can feel stronger or weaker on a given photo than the averages suggest.</li>
<li>Saturation here is CIELAB chroma, which also changes when a look changes brightness. Other definitions of saturation give a different order for some looks.</li>
<li>ΔE76 is a simple colour difference. More refined formulas exist and could shift small differences.</li>
<li>Grain and the app's adjustment sliders are not part of this measurement.</li></ul>

<h2 id="sources">Sources and references</h2>
<ul><li>The look tables: <a href="https://rawpedia.rawtherapee.com/Film_Simulation">RawTherapee Film Simulation Collection</a> by Pat David, Pavlov Dmitry and Michael Ezra, <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>.</li>
<li>The colour space used for all comparisons: <a href="https://en.wikipedia.org/wiki/CIELAB_color_space">CIELAB colour space</a> (CIE 1976).</li>
<li>The colour difference formula: <a href="https://en.wikipedia.org/wiki/Color_difference">colour difference (ΔE76)</a>.</li></ul>
<h2 id="data">Data and how to cite</h2>
<p>Download the data: <a href="{PATH}data.csv">CSV</a> · <a href="{PATH}data.json">JSON</a>. It is licensed <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>, like the tables it is derived from: please credit Filmroom and link to this page.</p>
<p><b>Cite as:</b> Simharaju, S. (2026). <i>How 24 film looks change a photo, measured.</i> Filmroom. {SITE}{PATH}</p>
<p><b>Reproduce it:</b> <code>python3 tools/measure-looks.py</code> in the <a href="https://github.com/SiddharthSimharaju/film-it">Filmroom repository</a> rewrites the data from the look files in a few seconds. A test fails if the published data ever stops matching them.</p>'''

    ld = [{'@context': 'https://schema.org', '@type': 'Dataset', 'name': 'How 24 film looks change a photo, measured', 'description': 'Measured colour, saturation, contrast, black lift, warmth and skin-tone hue changes of Filmroom\'s 24 film looks, with pairwise similarity.',
           'url': SITE + PATH, 'creator': {'@type': 'Person', 'name': 'Siddharth Simharaju', 'url': 'https://github.com/SiddharthSimharaju'}, 'license': 'https://creativecommons.org/licenses/by-sa/4.0/', 'isBasedOn': 'https://rawpedia.rawtherapee.com/Film_Simulation',
           'datePublished': '2026-12-02', 'keywords': ['film emulation', 'colour look-up table', 'film looks', 'saturation', 'contrast', 'CIELAB'],
           'variableMeasured': ['colour change (CIELAB dE76)', 'saturation change (%)', 'contrast change (%)', 'black lift (L*)', 'warmth (CIELAB b* shift)', 'skin hue rotation (degrees)'],
           'distribution': [{'@type': 'DataDownload', 'encodingFormat': 'text/csv', 'contentUrl': f'{SITE}{PATH}data.csv'}, {'@type': 'DataDownload', 'encodingFormat': 'application/json', 'contentUrl': f'{SITE}{PATH}data.json'}]},
          {'@context': 'https://schema.org', '@type': 'Article', 'headline': 'How 24 film looks change a photo, measured', 'author': {'@type': 'Person', 'name': 'Siddharth Simharaju', 'url': 'https://github.com/SiddharthSimharaju'}, 'datePublished': '2026-12-02', 'url': SITE + PATH, 'image': SITE + '/og.jpg'}]
    return {'body': body, 'jsonld': ld, 'facts': facts, 'data': d}
