#!/usr/bin/env python3
"""Builds Filmroom's static, crawler-readable pages (film looks, pricing, FAQ, guide, comparison) plus robots.txt, sitemap.xml and llms.txt.

Why: AI assistants and search engines read raw HTML, and the app itself is a JavaScript editor with little text. These pages answer the questions people
actually ask (what is it, what does it cost, which look is which, how does it compare) in plain HTML that needs no JavaScript.

    python3 tools/build-pages.py          # rewrite the pages
    python3 tools/build-pages.py --check  # exit 1 if any generated file is out of date

The facts here (prices, limits, formats) must match index.html (LIMITS, PLANS): server/test/site.test.js fails if they drift apart.
Edit the content below, run this script, commit the generated files.
"""
import html, json, pathlib, sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import research_page

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = 'https://filmroom.in'
UPDATED = '2 December 2026'
DESC = ("Filmroom is a free online film photo editor. Pick from 24 film looks inspired by classic stocks (Portra, Velvia, Tri-X and more), add grain, crop and straighten, "
        "and download at the photo's original quality. It runs in your browser, so your photos never leave your device.")

PLANS = [  # name, price (INR incl. GST), per, summary
    ('Free', 0, 'forever', 'Original plus 5 film looks (preview all 24), original-quality export as JPEG or PNG with no watermark, 25 photos open at once, files up to 50 MB and 24 megapixels, 10 downloads a day, crop, straighten and adjustments.'),
    ('Day Pass', 79, 'for 24 hours', 'Everything in Pro for 24 hours from payment: all 24 looks, every format, unlimited downloads, ZIP download. One payment, no renewal.'),
    ('Pro Monthly', 149, 'per month', 'All 24 film looks, JPEG, PNG, WebP, TIFF and BMP, files up to 60 MB and 60 megapixels, unlimited downloads, Download all as ZIP (up to 25 photos). Cancel any time.'),
    ('Pro Yearly', 1499, 'per year', 'Everything in Monthly (all 24 looks, JPEG, PNG, WebP, TIFF and BMP, unlimited downloads, Download all as ZIP up to 25 photos) with files up to 100 MB and 100 megapixels. Works out to about ₹125 a month. Renews every year until you cancel.'),
    ('Lifetime', 3499, 'once', 'Everything in Monthly (all 24 looks, every format, unlimited downloads, ZIP up to 25 photos) with files up to 150 MB and 120 megapixels. One payment for as long as Filmroom offers Pro. If Filmroom ever stops offering it, you get at least 60 days\' notice (see the Terms).'),
]

# id, name, group, free?, brand, what it looks like, good for
LOOKS = [
    ('REAL', 'Reala 100', 'Natural', True, 'Fujifilm', 'Natural, true-to-life colour with gentle contrast. A colour negative look that keeps skin tones honest.', 'everyday photos, portraits, travel'),
    ('PROV', 'Provia 100F', 'Natural', True, 'Fujifilm', 'Neutral, accurate colour from a slide film, with a touch more contrast than the original.', 'all-round use, landscapes, product shots'),
    ('VELV', 'Velvia 50', 'Vivid', True, 'Fujifilm', 'Very saturated, punchy colour with strong contrast. Greens and reds really pop.', 'landscapes, nature, bold colour'),
    ('S400', 'Superia 400', 'Vivid', True, 'Fujifilm', 'A consumer colour negative look: punchy, a little cool in the shadows, with lively greens.', 'street, snapshots, everyday colour'),
    ('ACRS', 'Acros 100', 'B&W', True, 'Fujifilm', 'Smooth black and white with fine tonal gradation and clean contrast.', 'architecture, portraits, quiet scenes'),
    ('400H', 'Pro 400H', 'Soft & warm', False, 'Fujifilm', 'Soft, pastel colour with airy highlights and gentle greens.', 'weddings, portraits, bright light'),
    ('P160', 'Portra 160', 'Soft & warm', False, 'Kodak', 'The softest Portra: low contrast, muted pastels, flattering skin tones.', 'portraits, fashion, soft daylight'),
    ('P400', 'Portra 400', 'Soft & warm', False, 'Kodak', 'Soft contrast, warm natural skin tones and gentle colour. The classic portrait film look.', 'portraits, lifestyle, mixed light'),
    ('P800', 'Portra 800', 'Soft & warm', False, 'Kodak', 'Portra warmth with a little more contrast and punch, made for low light.', 'evenings, indoor, golden hour'),
    ('FP', 'FP-100C', 'Soft & warm', False, 'Fujifilm', 'Instant-film colour: soft, warm and a bit faded, like a peel-apart print.', 'nostalgic portraits, details'),
    ('POLA', 'Polaroid 690', 'Soft & warm', False, 'Polaroid', 'The instant-camera look: lifted blacks, warm tones and a dreamy softness.', 'friends, parties, nostalgia'),
    ('SENS', 'Sensia 100', 'Colour', False, 'Fujifilm', 'Balanced consumer slide colour with a lively but controlled finish.', 'travel, general colour'),
    ('P4X', 'Provia 400X', 'Colour', False, 'Fujifilm', 'Neutral slide colour for a faster film, with a little more contrast and grain than Provia 100F.', 'overcast days, action, low light'),
    ('XTRA', 'X-Tra 800', 'Colour', False, 'Fujifilm', 'High-speed consumer film: warm, grainy and a little rough around the edges.', 'night street, casual snaps'),
    ('ASTI', 'Astia 100F', 'Colour', False, 'Fujifilm', 'Gentle slide film with soft contrast and flattering skin tones.', 'portraits, fashion, soft light'),
    ('EKTR', 'Ektar 100', 'Colour', False, 'Kodak', 'Very fine grain and rich, saturated colour from a colour negative.', 'landscapes, architecture, travel'),
    ('EKTA', 'Ektachrome 100', 'Colour', False, 'Kodak', 'Clean, slightly cool slide colour with crisp contrast.', 'product, sky and water, clean colour'),
    ('KODA', 'Kodachrome 64', 'Colour', False, 'Kodak', 'The legendary slide look: rich warm reds and yellows with deep contrast.', 'street, vintage mood, warm light'),
    ('FPN', 'FP-100C Neg', 'Retro', False, 'Fujifilm', 'Faded and warm with lifted blacks and soft contrast, a vintage print feel.', 'retro moods, memories'),
    ('XPRO', 'Superia XPRO', 'Retro', False, 'Fujifilm', 'A cross-processed look: bold colour shifts toward green and cyan with high contrast.', 'creative, edgy, experimental'),
    ('TRIX', 'Tri-X 400', 'B&W', False, 'Kodak', 'Classic gritty black and white: strong contrast and visible grain.', 'street, reportage, drama'),
    ('HP5', 'HP5 Plus 400', 'B&W', False, 'Ilford', 'Flexible black and white with moderate contrast and a gentle grain.', 'street, portraits, general B&W'),
    ('TM1', 'T-Max 100', 'B&W', False, 'Kodak', 'Fine-grained, sharp black and white with modern, clean tones.', 'architecture, studio, detail'),
    ('TM4', 'T-Max 400', 'B&W', False, 'Kodak', 'Clean black and white with a little more contrast and grain than T-Max 100.', 'everyday B&W, low light'),
]

RESEARCH = research_page.build({l[0]: l[1] for l in LOOKS})
SLUG = {l['id']: l['lut'] for l in RESEARCH['data']['looks']}          # /film-looks/<slug>/ pages use the look file name

PERSON = {'@type': 'Person', 'name': 'Siddharth Simharaju', 'url': 'https://github.com/SiddharthSimharaju', 'address': {'@type': 'PostalAddress', 'addressLocality': 'Bangalore', 'addressCountry': 'IN'}}

# Only facts that can be checked (the repository history, the README and what testers asked for). To add the personal story, edit this block and run the script.
ABOUT_HTML = '''<h2 id="about">Who made Filmroom, and why</h2>
<p>Filmroom is made by <b>Siddharth Simharaju</b> in Bangalore, India. It is a small independent project, not a company or a team.</p>
<h3>Why it exists</h3>
<p>Giving a photo a film look has turned into a job for a full photo editor: find a preset, then drag a long list of sliders until it works. Filmroom started from a simple idea: editing a photo should not need a PhD. Pick the film, set how strong it is, add grain if you want it, and download. Everything else stays out of the way.</p>
<h3>How it started</h3>
<p>The first version was written on 22 November 2026 as a browser-based film simulation editor, and it has changed a lot in the weeks since. Siddharth designed it and built it together with <a href="https://claude.com/claude-code">Claude Code</a>, Anthropic's coding assistant. It is a single web page with no build step. The looks are colour lookup tables applied on your device's graphics chip, which is why your photos never need to leave it. The film canister images were modelled in 3D and rendered once.</p>
<h3>Shaped by the people who use it</h3>
<p>Early testers have already changed it. The looks are now grouped by how they look because a tester said most people do not know the film names. The one-day Day Pass exists because a tester asked for a way to edit a batch of photos for a day without a subscription.</p>
<p>You can find Siddharth on <a href="https://github.com/SiddharthSimharaju">GitHub</a>. Feedback is welcome: contact details are in the <a href="/privacy/#contact">Privacy Policy</a>.</p>'''

NAV = [('/film-looks/', 'Film looks'), ('/pricing/', 'Pricing'), ('/faq/', 'FAQ'), ('/guides/film-look-without-lightroom/', 'How to get a film look'), ('/compare/', 'Compare'), ('/app/', 'App'), ('/research/film-looks-measured/', 'Research')]
PAGES = []   # filled below: dict(path, title, description, h1, body, jsonld, priority)

e = html.escape
def money(n): return '₹' + format(n, ',')

def faq_ld(items):
    return {'@context': 'https://schema.org', '@type': 'FAQPage', 'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in items]}

SEO = {  # path: (title, description). Titles stay near 60 characters so search results do not cut them off.
    '/pricing/': ('Filmroom Pricing: Free, Day Pass ₹79, Pro from ₹149', 'Filmroom is free to use. Pro unlocks all 24 film looks: Day Pass ₹79, Monthly ₹149, Yearly ₹1,499, Lifetime ₹3,499. Prices include GST.'),
    '/film-looks/': ('24 Film Looks Explained: Portra, Velvia, Tri-X | Filmroom', 'All 24 Filmroom film looks in plain words: what each one looks like and what it suits. Natural, vivid, soft and warm, colour, retro and black and white.'),
    '/faq/': ('Filmroom FAQ: Free? Photos Uploaded? Formats, Pricing', 'Answers about Filmroom, the free online film photo editor: pricing, the Day Pass, privacy, file formats, quality, phones and how it differs from Lightroom.'),
    '/guides/film-look-without-lightroom/': ('How to Make Photos Look Like Film (Without 30 Sliders)', 'What makes a photo look like film, which look suits which photo, and how to get it in four steps in your browser, without Lightroom presets.'),
    '/compare/': ('Filmroom vs Lightroom, VSCO and Dehancer for Film Looks', 'An honest comparison of Filmroom with Lightroom presets, VSCO and Dehancer for getting a film look: what each is for and who should pick which.'),
    '/research/film-looks-measured/': ('How 24 Film Looks Change a Photo, Measured | Filmroom', 'Original research: we measured how Filmroom\'s 24 film looks change colour, saturation, contrast, black point, warmth and skin tones. Data and method included.'),
}
SHORT = {'/pricing/': 'Pricing', '/film-looks/': 'Film looks', '/faq/': 'FAQ', '/guides/film-look-without-lightroom/': 'How to get a film look', '/compare/': 'Compare', '/app/': 'Filmroom app', '/research/film-looks-measured/': 'Research: looks measured'}
RELATED = {'/pricing/': ['/faq/', '/film-looks/', '/compare/'], '/film-looks/': ['/guides/film-look-without-lightroom/', '/research/film-looks-measured/', '/pricing/'], '/faq/': ['/pricing/', '/film-looks/', '/compare/'],
           '/guides/film-look-without-lightroom/': ['/guides/film-photo-editing-apps/', '/film-looks/', '/research/film-looks-measured/'], '/compare/': ['/guides/film-photo-editing-apps/', '/guides/simple-photo-editing-apps/', '/pricing/'], '/research/film-looks-measured/': ['/film-looks/', '/guides/film-look-without-lightroom/', '/pricing/']}
RELATED_LOOK = ['/film-looks/', '/research/film-looks-measured/', '/pricing/']

def page(path, title, description, h1, lead, body, jsonld=None, priority='0.8', depth=None, short=None, related=None):
    title, description = SEO.get(path, (title, description)); short = short or SHORT.get(path, h1); related = related or RELATED.get(path, [])
    PAGES.append(dict(path=path, title=title, description=description, h1=h1, lead=lead, body=body, jsonld=jsonld or [], priority=priority, short=short, related=related))

# ------------------------------------------------------------------ pricing
rows = ''.join(f'<tr><td><b>{e(n)}</b></td><td>{money(p) if p else "₹0"} {e(per)}</td><td>{e(s)}</td></tr>' for n, p, per, s in PLANS)
offers = [{'@type': 'Offer', 'name': n, 'price': str(p), 'priceCurrency': 'INR', 'description': s, 'url': f'{SITE}/pricing/', 'availability': 'https://schema.org/InStock'} for n, p, per, s in PLANS]
page('/pricing/', 'Filmroom pricing: free, ₹79 Day Pass, ₹149 monthly, ₹1,499 yearly, ₹3,499 lifetime',
     'Filmroom is free to use with 6 looks and original-quality export. Pro unlocks all 24 film looks: Day Pass ₹79, Monthly ₹149, Yearly ₹1,499, Lifetime ₹3,499. Prices include GST.',
     'Filmroom pricing', 'Filmroom is free to try. Pay only if you want all 24 film looks, more file formats and no daily download limit.',
     f'''<h2>Plans and prices</h2>
<p>All prices are in Indian rupees and include GST. Payments are taken by Dodo Payments, the seller of record. There are no ads.</p>
<table><tr><th>Plan</th><th>Price</th><th>What you get</th></tr>{rows}</table>
<h2>What is the difference between Free and Pro?</h2>
<ul><li><b>Film looks:</b> Free includes Original and 5 looks (Reala 100, Provia 100F, Velvia 50, Superia 400, Acros 100) and lets you preview all 24. Pro lets you download all 24.</li>
<li><b>Quality:</b> every plan exports at the photo's original size. Free does not shrink your photo.</li>
<li><b>Formats:</b> Free saves JPEG or PNG. Pro adds WebP, TIFF and BMP (and AVIF where your browser can write it).</li>
<li><b>Downloads:</b> Free allows 10 downloads a day. Pro and the Day Pass are unlimited.</li>
<li><b>Batch:</b> Pro and the Day Pass can download many photos as one ZIP (up to 25).</li>
<li><b>File size:</b> Free opens files up to 50 MB and 24 megapixels. Pro opens up to 60 MB and 60 MP (Monthly), 100 MB and 100 MP (Yearly) or 150 MB and 120 MP (Lifetime).</li></ul>
<h2>Which plan should I pick?</h2>
<ul><li><b>One shoot, one afternoon:</b> the ₹79 Day Pass gives you everything for 24 hours, with nothing to cancel.</li>
<li><b>Regular use:</b> Pro Monthly at ₹149, cancel any time.</li>
<li><b>You will keep using it:</b> Pro Yearly at ₹1,499 costs about ₹125 a month.</li>
<li><b>Never think about it again:</b> Lifetime at ₹3,499, one payment.</li></ul>
<h2>Refunds and cancelling</h2>
<p>You can ask for a refund within 7 days of a payment. Monthly and Yearly renew automatically until you cancel, and you keep the plan until the end of the period you paid for. The Day Pass and Lifetime are one-time payments. Read the full <a href="/terms/">Terms of Service</a>.</p>''', [
         {'@context': 'https://schema.org', '@type': 'WebApplication', 'name': 'Filmroom', 'url': SITE + '/', 'applicationCategory': 'MultimediaApplication', 'operatingSystem': 'Any (web browser)',
          'description': DESC, 'author': PERSON, 'offers': offers}], '0.9')

# ------------------------------------------------------------------ film looks
order = [('Natural', 'Free'), ('Vivid', 'Free'), ('B&W', 'Free'), ('Soft & warm', 'Pro'), ('Colour', 'Pro'), ('Retro', 'Pro'), ('B&W', 'Pro')]
sections = ''
for gname, tier in order:
    items = [l for l in LOOKS if l[2] == gname and (l[3] == (tier == 'Free'))]
    cards = ''.join(f'<h3 id="{l[0].lower()}">{e(l[1])} <small>({e(l[4])}-inspired) · <a href="/film-looks/{SLUG[l[0]]}/">details and measurements</a></small></h3><p><img src="/assets/films/{l[0].lower()}.webp" alt="{e(l[1])} film canister" width="50" height="54" loading="lazy" style="float:left;margin:2px 14px 6px 0"> {e(l[5])} Good for {e(l[6])}.</p>' for l in items)
    sections += f'<h2>{e(gname)} <small>({tier})</small></h2>{cards}'
page('/film-looks/', 'Filmroom film looks: Portra, Velvia, Tri-X and 21 more, explained',
     'All 24 Filmroom film looks explained in plain words: what each one looks like and what it is good for. Natural, vivid, soft and warm, colour, retro and black and white.',
     'The 24 film looks in Filmroom', 'Most people do not know the film names, so here is what each look does to a photo and what it suits. Looks are grouped by how they look, not by brand.',
     f'''<div class="summary"><h2>The short version</h2><ul>
<li><b>Free (Original + 5):</b> Reala 100, Provia 100F (natural), Velvia 50, Superia 400 (vivid), Acros 100 (black and white).</li>
<li><b>Pro (the other 19):</b> soft and warm portrait looks, rich colour slide looks, retro looks and four black and white films.</li>
<li>You can preview every look on your own photo for free. Downloading a Pro look needs a plan.</li></ul></div>
{sections}
<h2>Which look should I choose?</h2>
<ul><li><b>Portraits and skin tones:</b> Portra 400, Portra 160, Pro 400H or Astia 100F.</li><li><b>Landscapes and travel:</b> Velvia 50, Provia 100F or Ektar 100.</li><li><b>Street and night:</b> Tri-X 400, HP5 Plus 400, X-Tra 800 or Kodachrome 64.</li><li><b>Nostalgia:</b> Polaroid 690, FP-100C or FP-100C Neg.</li><li><b>Not sure:</b> start with Portra 400 for people or Provia 100F for everything else, then lower the Filter slider until it feels right.</li></ul>
<h2>About these looks</h2>
<p>The looks are colour lookup tables sampled from real film stocks (the <a href="https://rawpedia.rawtherapee.com/Film_Simulation">RawTherapee Film Simulation Collection</a>, CC BY-SA 4.0). They approximate each film's character and are not the manufacturers' own processing. How each look changes colour and tone has been measured: <a href="/research/film-looks-measured/">see the research</a>. Film and brand names are used only to identify the look. Filmroom is not affiliated with or endorsed by Fujifilm, Kodak, Ilford or Polaroid.</p>
''' + ABOUT_HTML,
     [{'@context': 'https://schema.org', '@type': 'ItemList', 'name': 'Filmroom film looks', 'numberOfItems': len(LOOKS), 'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'name': l[1], 'description': l[5], 'url': f'{SITE}/film-looks/{SLUG[l[0]]}/'} for i, l in enumerate(LOOKS)]}], '0.9')

# ------------------------------------------------------------------ faq
FAQ = [
 ('What is Filmroom?', 'Filmroom is a free online film photo editor. You drop in a photo, pick one of 24 film looks inspired by classic stocks such as Portra, Velvia and Tri-X, add grain, crop and straighten, and download it. It runs in your browser and there is nothing to install.'),
 ('Is Filmroom free?', 'Yes. The Free plan includes Original and 5 film looks, original-quality export as JPEG or PNG, and 10 downloads a day. You can preview all 24 looks for free. Pro plans unlock all 24 looks, more formats and unlimited downloads.'),
 ('Do my photos get uploaded?', 'No. Filmroom edits your photos inside your browser using your device\'s graphics chip. Your photos are never sent to our servers or anyone else\'s.'),
 ('Does the free plan lower the quality of my photo?', 'No. Every plan exports at the photo\'s original size. Free does not shrink or watermark your photo.'),
 ('How much does Filmroom Pro cost?', 'Day Pass ₹79 for 24 hours, Pro Monthly ₹149 a month, Pro Yearly ₹1,499 a year (about ₹125 a month) and Lifetime ₹3,499 once. All prices include GST.'),
 ('What is the Day Pass?', 'A one-payment plan for ₹79 that gives you everything in Pro for 24 hours from the time you pay. It does not renew, so there is nothing to cancel.'),
 ('Which film looks are included for free?', 'Original plus Reala 100, Provia 100F, Velvia 50, Superia 400 and Acros 100. The other 19 looks are Pro, and you can still preview them on your photo.'),
 ('Which file types can I open and save?', 'You can open JPG, PNG, WebP, AVIF, BMP, GIF, HEIC and TIFF. You can save as the original format, PNG, JPEG, WebP, TIFF or BMP (and AVIF where your browser can write it). Browsers cannot write HEIC, so HEIC photos are saved as JPEG. Free saves JPEG or PNG.'),
 ('Can I edit many photos at once?', 'Yes. You can open up to 25 photos at once. Each keeps its own look, grain, adjustments and crop. "Apply look to all" copies one photo\'s look to the rest, and Pro or a Day Pass can download everything as one ZIP.'),
 ('Does it work on my phone?', 'Yes. Filmroom works in the browser on iPhone, Android and desktop. You can also add it to your home screen as an app from the "Install app" link.'),
 ('What can I adjust besides the film look?', 'The Filter slider (how strong the film look is, from 0 to 100%), grain, exposure, contrast, highlights and shadows, plus crop with aspect-ratio presets, a straighten slider and an auto-straighten button.'),
 ('Is Filmroom a replacement for Lightroom?', 'No. Lightroom is a full photo editor and library. Filmroom is a focused tool for one job: giving a photo a film look quickly, without learning dozens of sliders. Many people use both.'),
 ('Are these the real film stocks?', 'They are looks sampled from real film stocks and they approximate each film\'s character. They are not the manufacturers\' own processing, and Filmroom is not affiliated with Fujifilm, Kodak, Ilford or Polaroid.'),
 ('Do I need an account?', 'No, you can edit and save on the Free plan without one. You sign in with Google only to buy a plan or to keep your plan across devices.'),
 ('How do refunds and cancelling work?', 'You can ask for a refund within 7 days of a payment. Monthly and Yearly renew until you cancel, and you keep the plan until the end of what you paid for. The Day Pass and Lifetime are one-time payments.'),
 ('Who makes Filmroom?', 'Filmroom is a small independent project made by Siddharth Simharaju in Bangalore, India, built with Claude Code.'),
]
_d = RESEARCH['data']['looks']; _nm = {l[0]: l[1] for l in LOOKS}; _c = [l for l in _d if not l['mono']]
_sat = max(_c, key=lambda l: l['saturation_pct']); _lift = max(_d, key=lambda l: l['black_lift']); _con = max(_d, key=lambda l: l['contrast_pct'])
_skin = sorted([l for l in _c if abs(l['skin_hue_deg']) <= 5], key=lambda l: abs(l['skin_hue_deg']))
FAQ += [
 ('What is the best film photo editing app?', 'It depends on the look. VSCO and Lightroom are the best known for film-style presets, Dazz Cam and Huji Cam give the disposable-camera look with date stamps and light leaks, and Filmroom gives stock-style looks (Portra, Velvia, Tri-X and 21 more) in one click in any browser, with a free plan. Comparison: https://filmroom.in/guides/film-photo-editing-apps/'),
 ('Is there a Filmroom app for iPhone or Android?', 'Filmroom is a web app, not an App Store or Google Play app. Open filmroom.in in your phone\'s browser and add it to your home screen, and it opens like an app. Nothing to download, no account needed. Steps: https://filmroom.in/app/'),
 ('What is the best free app for editing pictures?', 'It depends on the job. Snapseed and Google Photos are simple and free for everyday fixes, Canva and Adobe Express suit posts and templates, Picsart suits creative effects and Remini suits blurry photos. Filmroom is free for one job: giving a photo a film look in any browser. Guide: https://filmroom.in/guides/simple-photo-editing-apps/'),
 ('Is Filmroom a simple photo editing app?', 'Yes, for one job. Filmroom is a simple photo editor for giving a photo a film look: pick a look, set its strength, add grain, crop or straighten, and download. It is not a full editor, so it does not remove objects, retouch skin or edit RAW files. See the comparison with other simple editors at https://filmroom.in/guides/simple-photo-editing-apps/.'),
 ('Which Filmroom film look is the most saturated?', f'In our measurements of all 24 looks, {_nm[_sat["id"]]} makes colours the most intense of the colour looks ({research_page.sgn(_sat["saturation_pct"])}% saturation change on a palette of 108 typical photographic colours). The measurements and method are at https://filmroom.in/research/film-looks-measured/.'),
 ('Which Filmroom look has the most contrast and the most faded blacks?', f'{_nm[_con["id"]]} has the steepest contrast ({research_page.sgn(_con["contrast_pct"])}%). {_nm[_lift["id"]]} fades blacks the most: pure black becomes lightness L* {research_page.num(_lift["black_lift"])}, while {sum(1 for l in _d if l["black_lift"] == 0)} of the 24 looks keep true black.'),
 ('Which film looks keep skin tones natural?', 'In our measurements, ' + ', '.join(_nm[l['id']] for l in _skin) + f' keep skin-tone hue within 5 degrees of the original, so they are the safest choices for portraits. Full data: https://filmroom.in/research/film-looks-measured/.'),
]
page('/faq/', 'Filmroom FAQ: is it free, are photos uploaded, which formats, what does Pro cost',
     'Answers to common questions about Filmroom, the free online film photo editor: pricing, the Day Pass, privacy, file formats, quality, phones and how it differs from Lightroom.',
     'Filmroom FAQ', 'Short answers to what people ask most about Filmroom, the free online film photo editor: price, privacy, file formats, quality and how it compares.',
     ''.join(f'<h2>{e(q)}</h2><p>{e(a)}</p>' for q, a in FAQ), [faq_ld(FAQ)], '0.9')

# ------------------------------------------------------------------ simple photo editing apps (a fair roundup that says where Filmroom fits)
APPS = [  # name, best for, runs on, cost model
    ('Snapseed', 'Quick everyday edits with touch gestures', 'iPhone and Android', 'Free'),
    ('Google Photos', 'One-tap fixes and simple edits to photos you already keep there', 'iPhone, Android and web', 'Free; some extra tools need a paid plan'),
    ('Canva', 'Social posts, text and templates', 'Web, phone and desktop apps', 'Free tier and paid plan'),
    ('Adobe Express', 'Quick designs, simple edits and filters', 'Web and phone', 'Free tier and paid plan'),
    ('Picsart', 'Creative edits: background removal, effects, stickers and collages', 'Phone and web', 'Free tier and paid plan'),
    ('Remini', 'AI enhancement of blurry or old photos', 'iPhone and Android', 'Free with limits and a paid plan'),
    ('VSCO', 'Film-style presets and a consistent look', 'Phone apps and web', 'Free tier and paid membership'),
    ('Pixlr', 'Editing in the browser without installing anything', 'Web and phone', 'Free with ads, and a paid plan'),
    ('Photomator', 'Editing on Apple devices', 'iPhone, iPad and Mac', 'Paid'),
    ('Lightroom', 'Full editing, RAW files and a photo library', 'Web, phone and desktop', 'Subscription'),
    ('Filmroom', 'Giving a photo a film look in one click, with grain, crop and straighten', 'Any browser on phone or computer, installable from the browser (not an App Store or Google Play app)', 'Free plan; Day Pass ₹79; Pro from ₹149 a month'),
]
app_rows = ''.join(f'<tr><td><b>{e(n)}</b></td><td>{e(b)}</td><td>{e(r)}</td><td>{e(c)}</td></tr>' for n, b, r, c in APPS)
GUIDE_FAQ = [
 ('What is the best app for editing pictures?', 'There is no single best app, it depends on the job. For quick everyday fixes, Snapseed and Google Photos are simple and free. For posts and templates, Canva or Adobe Express. For background removal and creative effects, Picsart. For blurry or old photos, Remini. For full control and RAW files, Lightroom. For giving a photo a film look in one click, Filmroom.'),
 ('What is the easiest free app for editing pictures?', 'Snapseed and Google Photos are the usual answers for quick free edits on a phone. If what you want is a film look rather than general fixes, Filmroom is free to use in any browser: pick one of 24 looks, set how strong it is, and download at the original size with no watermark.'),
 ('Is there a photo editing app I can use without downloading anything?', 'Yes. Filmroom, Pixlr, Canva and Adobe Express all run in a web browser. Filmroom needs no install and no account, and it edits your photo on your own device, so the photo is never uploaded. It is a website, so it is not in the App Store or Google Play, but you can add it to your home screen from the browser.'),
 ('Which photo editing app gives a film look?', 'Filmroom and VSCO both focus on film-style looks. Filmroom has 24 looks inspired by Portra, Velvia, Tri-X and other stocks, runs in the browser and has a free plan. VSCO has a larger preset community and apps for phones. Lightroom can do it too, with presets, but it has a longer learning curve.'),
]
page('/guides/simple-photo-editing-apps/', 'Best Simple Photo Editing Apps (2026): Free Picture Editors',
     'The best simple apps for editing pictures: Snapseed, Google Photos, Canva, Picsart, Remini, VSCO, Lightroom and Filmroom. What each does best, free or paid.',
     'The best simple photo editing apps, and where Filmroom fits', '"Simple" means different things to different people. Here is what the popular picture editing apps are best at, which are free, and the one job Filmroom does.',
     f'''<div class="summary"><h2>Quick answer</h2><ul>
<li><b>Everyday fixes:</b> Snapseed or Google Photos.</li><li><b>Social posts and templates:</b> Canva or Adobe Express.</li><li><b>Background removal and creative effects:</b> Picsart.</li><li><b>Blurry or old photos:</b> Remini.</li><li><b>A film look in one click:</b> VSCO or Filmroom.</li><li><b>Full control, RAW or retouching:</b> Lightroom or Photoshop.</li>
<li><b>Filmroom</b> does one thing, film looks, and is not a general editor.</li></ul></div>
<h2>The apps at a glance</h2>
<table><tr><th>App</th><th>Best for</th><th>Runs on</th><th>Cost</th></tr>{app_rows}</table>
<p>Details and prices change, so check each product's own site. This table is a starting point, not a ranking.</p>
<h2>What makes an editor simple?</h2>
<ul><li><b>Few controls.</b> You can finish without learning a long list of sliders.</li><li><b>One-tap looks.</b> A style is applied for you and you only tune how strong it is.</li><li><b>No install and no account.</b> You can start in seconds.</li><li><b>Fast.</b> The first result appears straight away.</li></ul>
<h2>Pick by what you want to do</h2>
<table><tr><th>I want to</th><th>Try</th></tr>
<tr><td>Fix a photo quickly (brightness, crop, tidy a small thing)</td><td>Snapseed or Google Photos</td></tr>
<tr><td>Make a post with text, a template or a new background</td><td>Canva, Adobe Express or Picsart</td></tr>
<tr><td>Sharpen a blurry or old photo</td><td>Remini</td></tr>
<tr><td>Edit in a browser with no install</td><td>Pixlr, Adobe Express, Canva or Filmroom</td></tr>
<tr><td>Make photos look like film</td><td>Filmroom or VSCO. Filmroom has 24 film looks and a free plan; VSCO has a larger preset community.</td></tr>
<tr><td>Edit RAW files or manage a library</td><td>Lightroom</td></tr></table>
<h2>Where Filmroom fits</h2>
<p>Filmroom does one job: it gives a photo the look of film. You pick one of 24 looks, set how strong it is, add grain, crop or straighten, and download at the photo's original size. It runs in your browser (on a phone too) and your photos never leave your device. It is a website, not an App Store or Google Play app, and you can <a href="/app/">add it to your home screen</a>.</p>
<p><b>It does not</b> remove objects, retouch skin, edit RAW files, make social templates or use AI to change a photo. If you need those, pick one of the editors above. Many people use a general editor for fixes and Filmroom for the final film look.</p>
<h2>Try it in a minute</h2>
<ol><li>Open <a href="/">filmroom.in</a> and drop in a photo.</li><li>Click a look on the shelf. The looks are grouped by how they look.</li><li>Lower the Filter slider if it is too strong, then download.</li></ol>
{''.join(f'<h2>{e(q)}</h2><p>{e(a)}</p>' for q, a in GUIDE_FAQ)}
<p>See the <a href="/compare/">comparison with Lightroom, VSCO and Dehancer</a>, <a href="/app/">Filmroom as a phone app</a> or <a href="/film-looks/">all 24 film looks</a>.</p>''',
     [{'@context': 'https://schema.org', '@type': 'ItemList', 'name': 'Simple photo editing apps', 'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'name': a[0], 'description': a[1]} for i, a in enumerate(APPS)]}, faq_ld(GUIDE_FAQ)], '0.8',
     short='Simple photo editing apps', related=['/guides/film-photo-editing-apps/', '/app/', '/compare/'])

# ------------------------------------------------------------------ Filmroom as an app (people search "photo editing app", "editing pictures apps")
APP_FAQ = [
 ('Is Filmroom an app?', 'Filmroom is a web app: a website that works like an app. It is not in the App Store or Google Play. You open filmroom.in in a browser on your iPhone, Android phone or computer, and you can add it to your home screen so it opens like an app.'),
 ('How do I install Filmroom on my iPhone?', 'Open filmroom.in in Safari, tap the Share button, choose Add to Home Screen, then tap Add. Filmroom then opens from your home screen like an app.'),
 ('How do I install Filmroom on Android or a computer?', 'In Chrome or Edge, open filmroom.in and use the Install app link in Filmroom, or the install icon in the address bar. Filmroom then opens in its own window.'),
 ('Do I need to download anything or make an account?', 'No. There is nothing to download and no account is needed to edit and save on the Free plan. You sign in with Google only to buy a plan or keep your plan across devices.'),
 ('Does it work offline?', 'The editor needs to be loaded once. Filmroom does the editing on your device, so your photos are not uploaded, but a connection is needed to open the site and to buy or check a plan.'),
]
page('/app/', 'Filmroom: a Free Photo Editing App for Phone and Browser',
     'Filmroom is a free photo editing app that runs in your browser on iPhone, Android and computer. No download or account. Give a picture a film look.',
     'Filmroom: a free photo editing app for iPhone, Android and desktop', 'Filmroom is a photo editor that works like an app but needs no download. Open it in your browser, give a picture a film look, and add it to your home screen if you want it one tap away.',
     f'''<div class="summary"><h2>Quick answer</h2><ul>
<li><b>What it is:</b> a free online photo editor for film looks: 24 looks, grain, crop, straighten and basic adjustments.</li>
<li><b>Where it runs:</b> any modern browser on iPhone, Android, Windows, Mac and Linux. It can be installed from the browser as an app.</li>
<li><b>Not in app stores:</b> it is a website, so there is nothing to download from the App Store or Google Play.</li>
<li><b>Private:</b> photos are edited on your device and never uploaded.</li></ul></div>
<h2>What you can do with it</h2>
<ul><li>Give a picture one of <a href="/film-looks/">24 film looks</a>, from natural and vivid to soft and warm, retro and black and white.</li>
<li>Set how strong the look is with the Filter slider, from 0 to 100%.</li>
<li>Add grain, adjust exposure, contrast, highlights and shadows, crop with aspect ratios and straighten.</li>
<li>Edit up to 25 pictures at once and use "Apply look to all" for a matching set.</li>
<li>Download at the photo's original size with no watermark. Free saves JPEG or PNG, 10 downloads a day. See <a href="/pricing/">pricing</a>.</li></ul>
<h2>What it does not do</h2>
<p>Filmroom is built for one job. It does not remove backgrounds or objects, retouch skin, edit RAW files, make social templates or use AI to change a photo. For those, see the <a href="/guides/simple-photo-editing-apps/">guide to simple photo editing apps</a>. Many people use a general editor for fixes and Filmroom for the final look.</p>
<h2>How to add Filmroom to your phone or computer</h2>
<ol><li><b>iPhone or iPad:</b> open filmroom.in in Safari, tap Share, choose Add to Home Screen, tap Add.</li>
<li><b>Android:</b> open filmroom.in in Chrome and use Install app.</li>
<li><b>Windows, Mac or Linux:</b> in Chrome or Edge, use the install icon in the address bar.</li></ol>
{''.join(f'<h2>{e(q)}</h2><p>{e(a)}</p>' for q, a in APP_FAQ)}
<p><a href="/">Open Filmroom free</a> · <a href="/compare/">Compare with Lightroom, VSCO and Dehancer</a></p>''',
     [faq_ld(APP_FAQ), {'@context': 'https://schema.org', '@type': 'WebApplication', 'name': 'Filmroom', 'url': SITE + '/', 'applicationCategory': 'MultimediaApplication', 'applicationSubCategory': 'Photo editor', 'operatingSystem': 'Any (web browser): iPhone, Android, Windows, macOS, Linux',
          'description': DESC, 'author': PERSON, 'offers': {'@type': 'Offer', 'price': '0', 'priceCurrency': 'INR'}}], '0.8', short='Filmroom app', related=['/guides/simple-photo-editing-apps/', '/film-looks/', '/pricing/'])

# ------------------------------------------------------------------ film photo editing apps (people search "film photo editing apps", "film filter app")
FILM_APPS = [  # name, the kind of film look, best for, runs on, cost model
    ('VSCO', 'Film-style presets and filters inspired by Kodak and Fuji stocks, with grain and fade', 'Aesthetic photos for Instagram, plus a creative community', 'Phone apps and web', 'Free tier and paid membership'),
    ('Adobe Lightroom', 'Film looks through presets and colour grading', 'Full control, RAW files and a photo library', 'Web, phone and desktop', 'Subscription'),
    ('Dazz Cam', 'Disposable and retro camera looks: flash, light leaks, date stamps', 'The 90s disposable-camera feel, shot live in the app', 'Phone', 'Free with paid extras'),
    ('Huji Cam', 'A 1998 disposable-camera effect with orange date stamps and light leaks', 'Simple, nostalgic snapshots', 'Phone', 'Free with paid extras'),
    ('Snapseed', 'Manual: vintage filters, grain and curves', 'Building a film look by hand for free', 'iPhone and Android', 'Free'),
    ('RNI Films', 'Film presets modelled on classic stocks', 'One-tap film presets on a phone', 'Phone', 'Free tier and paid plan'),
    ('Dehancer', 'Detailed film emulation including grain and halation', 'Specialist film emulation, for photographers and video', 'Plugins, an app and an online version', 'Paid'),
    ('Filmroom', '24 looks inspired by Portra, Velvia, Tri-X, Kodachrome, Polaroid and more, with grain', 'A stock-style film look on a photo in one click, no install', 'Any browser on phone or computer, installable from the browser (not an App Store or Google Play app)', 'Free plan; Day Pass ₹79; Pro from ₹149 a month'),
]
film_rows = ''.join(f'<tr><td><b>{e(n)}</b></td><td>{e(k)}</td><td>{e(b)}</td><td>{e(r)}</td><td>{e(c)}</td></tr>' for n, k, b, r, c in FILM_APPS)
FILM_FAQ = [
 ('What is the best app for film photo editing?', 'It depends on which film look you want. VSCO is the best-known for film-style presets, Lightroom gives the most control, Dazz Cam and Huji Cam give the disposable-camera look with date stamps and light leaks, Snapseed is free for building a look by hand, and Filmroom gives stock-style looks (Portra, Velvia, Tri-X and 21 more) in one click in a browser.'),
 ('Which app gives the disposable camera look?', 'Dazz Cam and Huji Cam are built for it, with flash, light leaks and orange date stamps. Filmroom does not add date stamps or light leaks. It gives colour and tone looks such as Polaroid 690, FP-100C and Superia 400, with grain.'),
 ('What is the best free app to make photos look like film?', 'Snapseed is free and lets you build a film look by hand with grain and curves. Filmroom is free to use in any browser: the free plan includes Original and 5 film looks (Reala 100, Provia 100F, Velvia 50, Superia 400 and Acros 100), original-quality export and no watermark, and you can preview all 24 looks.'),
 ('How do I get a Kodak Portra look on my phone?', 'Open filmroom.in in your phone browser, drop in a photo and pick Portra 400 (soft, warm, flattering skin tones), Portra 160 or Portra 800, then lower the Filter slider if it is too strong. Portra looks are Pro looks, which you can preview for free. VSCO and Lightroom presets can also give a Portra-style look.'),
 ('Are film filters the same as real film?', 'No. Film filter apps approximate the colour, contrast and grain of a film stock on a digital photo. Filmroom\'s looks are colour lookup tables sampled from real film stocks, and we measured how each one changes saturation, contrast, black point and skin tones: https://filmroom.in/research/film-looks-measured/. They are not the manufacturers\' own processing.'),
]
page('/guides/film-photo-editing-apps/', 'Best Film Photo Editing Apps (2026): VSCO, Dazz, Filmroom',
     'The best film photo editing apps compared: VSCO, Lightroom, Dazz Cam, Huji Cam, Snapseed, Dehancer and Filmroom. Which film look each gives, free or paid.',
     'The best film photo editing apps, and what each one is good at', 'Film photo apps do different jobs: some give a stock look like Portra, some copy a 90s disposable camera, some let you build a look by hand. Here is which is which.',
     f'''<div class="summary"><h2>Quick answer</h2><ul>
<li><b>Film presets and community:</b> VSCO.</li><li><b>Most control, RAW and presets:</b> Adobe Lightroom.</li><li><b>Disposable camera, date stamps and light leaks:</b> Dazz Cam or Huji Cam.</li><li><b>Free, build it by hand:</b> Snapseed.</li>
<li><b>Film stock looks (Portra, Velvia, Tri-X, Kodachrome) in one click, in a browser:</b> Filmroom.</li></ul></div>
<h2>The film photo apps at a glance</h2>
<table><tr><th>App</th><th>The film look it gives</th><th>Best for</th><th>Runs on</th><th>Cost</th></tr>{film_rows}</table>
<p>Details and prices change, so check each product's own site. This table is a starting point, not a ranking.</p>
<h2>Pick by the look you want</h2>
<table><tr><th>I want</th><th>Try</th></tr>
<tr><td>The soft, warm Kodak Portra portrait look</td><td>Filmroom (<a href="/film-looks/portra-400/">Portra 400</a>), VSCO or a Lightroom preset</td></tr>
<tr><td>Punchy Fuji Velvia or Provia colour</td><td>Filmroom (<a href="/film-looks/velvia-50/">Velvia 50</a>, <a href="/film-looks/provia-100f/">Provia 100F</a>) or VSCO</td></tr>
<tr><td>Gritty black and white like Tri-X</td><td>Filmroom (<a href="/film-looks/tri-x-400/">Tri-X 400</a>), VSCO or Lightroom</td></tr>
<tr><td>Instant-camera nostalgia</td><td>Filmroom (<a href="/film-looks/polaroid-690/">Polaroid 690</a>) or a camera-style app</td></tr>
<tr><td>A 90s disposable camera with flash, light leaks and a date stamp</td><td>Dazz Cam or Huji Cam. Filmroom does not add date stamps or light leaks.</td></tr>
<tr><td>To build a look by hand for free</td><td>Snapseed</td></tr>
<tr><td>Very detailed emulation with halation</td><td>Dehancer</td></tr>
<tr><td>A film look with no install and no account</td><td>Filmroom</td></tr></table>
<h2>Where Filmroom fits</h2>
<p>Filmroom gives a photo the colour and tone of a film stock. You pick one of <a href="/film-looks/">24 looks</a>, set how strong it is with the Filter slider, add grain, crop or straighten, and download at the original size with no watermark. It runs in your browser (on a phone too), edits on your own device so photos are never uploaded, and can be <a href="/app/">added to your home screen</a>. It is a website, not an App Store or Google Play app.</p>
<p>The looks are sampled from real film stocks, and we <a href="/research/film-looks-measured/">measured what each one does</a> to colour, contrast, black point and skin tones, so you can see which is the most saturated or safest for portraits. <b>It does not</b> shoot with a camera, add date stamps or light leaks, retouch or use AI. Many people use a general editor for fixes and Filmroom for the final film look.</p>
<p>New to this? <a href="/guides/film-look-without-lightroom/">How to make your photos look like film</a> takes four steps.</p>
{''.join(f'<h2>{e(q)}</h2><p>{e(a)}</p>' for q, a in FILM_FAQ)}
<p><a href="/">Try Filmroom free</a> · <a href="/compare/">Compare with Lightroom, VSCO and Dehancer</a> · <a href="/guides/simple-photo-editing-apps/">All simple photo editing apps</a></p>''',
     [{'@context': 'https://schema.org', '@type': 'ItemList', 'name': 'Film photo editing apps', 'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'name': a[0], 'description': a[1]} for i, a in enumerate(FILM_APPS)]}, faq_ld(FILM_FAQ)], '0.9',
     short='Film photo editing apps', related=['/guides/film-look-without-lightroom/', '/compare/', '/film-looks/'])

# ------------------------------------------------------------------ guide
page('/guides/film-look-without-lightroom/', 'How to make your photos look like film (without 30 sliders)',
     'What actually makes a photo look like film, which look suits which kind of photo, and how to get it in four steps in your browser, without Lightroom presets or learning dozens of sliders.',
     'How to make your photos look like film', 'A film look is mostly five things. Here is what they are, and the quickest way to get them.',
     '''<h2>What makes a photo look like film?</h2>
<ul><li><b>Colour response.</b> Each film renders colour its own way: Portra is soft and warm, Velvia is saturated, Provia is neutral. This is the biggest part of any look.</li>
<li><b>Contrast curve.</b> Film handles highlights and shadows differently from a digital sensor, usually with softer highlights.</li>
<li><b>Faded blacks.</b> Many films never reach pure black, which gives that slightly lifted, nostalgic shadow.</li>
<li><b>Grain.</b> Real film has grain that grows with the film speed. A little grain adds texture and hides digital smoothness.</li>
<li><b>Imperfection.</b> Slight colour casts and softness. The look is not accuracy, it is character.</li></ul>
<h2>The quick way: four steps in Filmroom</h2>
<ol><li><b>Drop in a photo.</b> It opens in your browser and stays on your device.</li>
<li><b>Pick a look.</b> Click through the shelf. The looks are grouped by how they look: Natural, Vivid, B&amp;W, Soft &amp; warm, Colour and Retro. Start with Portra 400 for people or Provia 100F for everything else.</li>
<li><b>Tune it.</b> Lower the Filter slider (it sets how strong the look is) if the look is too strong, and add grain until it feels right. Adjust exposure or shadows if the photo needs it.</li>
<li><b>Download.</b> Save as JPEG or PNG at the photo\'s original size. Do several photos at once and use "Apply look to all" for a consistent set.</li></ol>
<h2>Tips for a better result</h2>
<ul><li>Start from a well-exposed photo. A look cannot rescue a very dark or blown-out image.</li>
<li>Match the look to the light: soft looks for daylight portraits, contrasty black and white for harsh light.</li>
<li>Keep the Filter slider below 100% when skin tones start to look unnatural.</li>
<li>Use the same look and grain across a set so it feels like one roll of film.</li></ul>
<h2>What about Lightroom presets?</h2>
<p>Presets and a full editor give you more control, and they are a good choice if you already use them. Filmroom is for the moments when you just want a film look quickly, with no install and no learning curve. See the <a href="/compare/">comparison</a> for when to use which.</p>
<p><a href="/">Try Filmroom free</a> or see all <a href="/film-looks/">24 film looks</a>.</p>''', [
         {'@context': 'https://schema.org', '@type': 'HowTo', 'name': 'How to make your photos look like film', 'step': [
             {'@type': 'HowToStep', 'name': 'Drop in a photo', 'text': 'Open filmroom.in and drop in a photo. It opens in your browser and stays on your device.'},
             {'@type': 'HowToStep', 'name': 'Pick a look', 'text': 'Choose a film look from the shelf. Start with Portra 400 for people or Provia 100F for everything else.'},
             {'@type': 'HowToStep', 'name': 'Tune it', 'text': 'Lower the Filter slider if the look is too strong and add grain until it feels right.'},
             {'@type': 'HowToStep', 'name': 'Download', 'text': 'Save as JPEG or PNG at the photo\'s original size.'}]}], '0.8')

# ------------------------------------------------------------------ compare
page('/compare/', 'Filmroom vs Lightroom, VSCO and Dehancer: which film look tool should you use?',
     'An honest comparison of Filmroom with Lightroom presets, VSCO and Dehancer for getting a film look: what each is for, how they work, and who should pick which.',
     'Filmroom compared with other ways to get a film look', 'There are several good ways to give a photo a film look. This page says what each is for, so you can pick the right one.',
     '''<table><tr><th></th><th>Filmroom</th><th>Lightroom (with presets)</th><th>VSCO</th><th>Dehancer</th></tr>
<tr><td><b>What it is</b></td><td>A web tool for film looks</td><td>A full photo editor and library by Adobe</td><td>A photo app and web studio with presets and a community</td><td>A film emulation product (plugins, an app and an online version)</td></tr>
<tr><td><b>Best at</b></td><td>A quick film look with few controls</td><td>Complete editing, RAW, catalogue, local adjustments</td><td>Presets, sharing and a creative community</td><td>Detailed, specialist film emulation</td></tr>
<tr><td><b>Learning curve</b></td><td>Low: pick a look, tune two sliders</td><td>High: many panels and sliders</td><td>Medium</td><td>Medium to high</td></tr>
<tr><td><b>Install</b></td><td>None, runs in the browser</td><td>App or web</td><td>App or web</td><td>Depends on the product</td></tr>
<tr><td><b>Where photos are processed</b></td><td>On your device, never uploaded</td><td>Check Adobe\'s documentation</td><td>Check VSCO\'s documentation</td><td>Check Dehancer\'s documentation</td></tr></table>
<p>Competitor details change, so check each product\'s own site for current features and prices.</p>
<h2>Choose Filmroom if</h2>
<ul><li>You want a film look on a photo in under a minute, with no install and no account.</li><li>You do not want to learn a full editor, or you find 30 sliders more than you need.</li><li>You care that your photos stay on your device.</li><li>You want original-quality export on the free plan.</li></ul>
<h2>Choose something else if</h2>
<ul><li><b>You edit RAW files or manage a large library:</b> use Lightroom or Capture One.</li><li><b>You need local adjustments, masking or retouching:</b> use a full editor.</li><li><b>You want a very large range of detailed film profiles with effects such as halation:</b> look at a specialist like Dehancer.</li><li><b>You want a social community around your presets:</b> VSCO.</li></ul>
<h2>Use them together</h2>
<p>A common workflow is to do the heavy editing in a full editor, then use Filmroom for a final film look, or to use Filmroom alone for quick personal photos.</p>
<p><a href="/">Try Filmroom free</a> · <a href="/pricing/">Pricing</a> · <a href="/film-looks/">All film looks</a></p>''', [], '0.7')

# ------------------------------------------------------------------ research: measured from the look files (tools/measure-looks.py)
page('/research/film-looks-measured/', 'How 24 film looks change a photo, measured: saturation, contrast, warmth and skin tones',
     'Original research: we measured how each of Filmroom\'s 24 film looks changes colour, saturation, contrast, black point, warmth and skin-tone hue, and which looks are most alike. Data and method included.',
     'How 24 film looks change a photo, measured', 'The first side-by-side measurement of what each film look actually does to colour and tone, with the data to check it.',
     RESEARCH['body'], RESEARCH['jsonld'], '0.9')

# ------------------------------------------------------------------ rendering
CSS_EXTRA = '<style>.chart{width:100%;height:auto;margin:10px 0}.legend{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:13px;color:var(--muted);margin:6px 0 0}.legend i{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px}.note{color:var(--muted);font-size:14px}.crumbs{color:var(--muted);font-size:14px;margin:-18px 0 14px}.crumbs a{color:var(--muted)}.crumbs a:hover{color:#fff}.lead{font-size:18px;color:rgba(255,255,255,.9);margin:6px 0 18px}small{color:var(--muted);font-weight:400;font-size:.8em}img{border-radius:8px;background:rgba(255,255,255,.04)}ol{padding-left:22px}</style>'

def render(p):
    url = SITE + p['path']; depth = p['path'].count('/') - 1
    rel = '../' * depth
    ld = ''.join(f'<script type="application/ld+json">{json.dumps(j, ensure_ascii=False, separators=(",", ":"))}</script>\n' for j in p['jsonld'])
    org = {'@context': 'https://schema.org', '@type': 'WebPage', 'name': p['title'], 'url': url, 'description': p['description'], 'isPartOf': {'@type': 'WebSite', 'name': 'Filmroom', 'url': SITE + '/'}, 'author': PERSON, 'dateModified': '2026-12-02'}
    ld += f'<script type="application/ld+json">{json.dumps(org, ensure_ascii=False, separators=(",", ":"))}</script>\n'
    nav = ''.join(f'<a href="{href}">{e(label)}</a>' for href, label in NAV)
    trail = [('Filmroom', '/')] + ([('Film looks', '/film-looks/')] if p['path'].startswith('/film-looks/') and p['path'] != '/film-looks/' else []) + [(p['short'], None)]
    crumbs = '<nav class="crumbs" aria-label="Breadcrumb">' + ' › '.join(f'<a href="{h}">{e(t)}</a>' if h else e(t) for t, h in trail) + '</nav>'
    ld += '<script type="application/ld+json">' + json.dumps({'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'name': t, **({'item': SITE + h} if h else {})} for i, (t, h) in enumerate(trail)]}, ensure_ascii=False, separators=(',', ':')) + '</script>\n'
    by_path = {q['path']: q for q in PAGES}
    related = ''.join(f'<li><a href="{r}">{e(by_path[r]["h1"])}</a></li>' for r in p.get('related', []) if r in by_path)
    related = f'<h2>Keep reading</h2><ul>{related}</ul>' if related else ''
    return f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="strict-origin">
<title>{e(p['title'])}</title>
<meta name="description" content="{e(p['description'])}">
<link rel="canonical" href="{url}">
<meta property="og:type" content="article"><meta property="og:site_name" content="Filmroom"><meta property="og:title" content="{e(p['title'])}"><meta property="og:description" content="{e(p['description'])}"><meta property="og:url" content="{url}"><meta property="og:image" content="{SITE}/og.jpg">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="{rel}favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Google+Sans:wght@400..700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="{rel}legal.css">
{CSS_EXTRA}
{ld}</head>
<body>
<div class="wrap">
  <div class="top"><a class="brand" href="/">Filmroom</a><a class="back" href="/">Open the editor →</a></div>
  {crumbs}
  <h1>{e(p['h1'])}</h1>
  <p class="meta">Updated {UPDATED}</p>
  <p class="lead">{e(p['lead'])}</p>
  {p['body']}
  {related}
  <div class="foot">{nav}<a href="/terms/">Terms</a><a href="/privacy/">Privacy</a><span>© Filmroom</span></div>
</div>
</body>
</html>
'''

# ------------------------------------------------------------------ one page per film look (long-tail searches such as "Portra 400 look online")
def look_pages():
    d = RESEARCH['data']; by = {l['id']: l for l in d['looks']}; dist = d['distance']; colour = [l for l in d['looks'] if not l['mono']]; nm = {l[0]: l[1] for l in LOOKS}; info = {l[0]: l for l in LOOKS}
    sgn = research_page.sgn; num = research_page.num
    for lid, name, group, free, brand, what, good in LOOKS:
        m = by[lid]; slug = SLUG[lid]; near = sorted(dist[lid].items(), key=lambda kv: kv[1])[:3]
        beats = lambda key, pool: sum(1 for o in pool if o['id'] != lid and o[key] < m[key])
        s = []
        if m['mono']:
            s.append(f'It is a black and white look: it removes all colour, so its colour change ({num(m["strength"])}) is in the same range as the other {len([x for x in d["looks"] if x["mono"]]) - 1} black and white looks.')
        else:
            s.append(f'It changes colours by {num(m["strength"])} on average, more than {beats("strength", colour)} of the other {len(colour) - 1} colour looks.')
            s.append('It leaves colour intensity almost unchanged.' if abs(m['saturation_pct']) < 3 else f'It makes colours {"more" if m["saturation_pct"] > 0 else "less"} intense ({sgn(m["saturation_pct"])}%), more saturating than {beats("saturation_pct", colour)} of the other {len(colour) - 1} colour looks.')
            if abs(m['skin_hue_deg']) <= 5: s.append('It keeps skin tones within 5 degrees of their natural hue.')
            else: s.append(f'It turns skin tones toward {"yellow" if m["skin_hue_deg"] > 0 else "red"} by about {num(abs(m["skin_hue_deg"]))} degrees.')
            if abs(m['foliage_hue_deg']) >= 3: s.append(f'It shifts greens toward {"blue-green" if m["foliage_hue_deg"] > 0 else "yellow-green"} by about {num(abs(m["foliage_hue_deg"]))} degrees.')
        s.append(f'Contrast is {"steeper" if m["contrast_pct"] > 0 else "flatter"} than the original by {num(abs(m["contrast_pct"]))}%, steeper than {beats("contrast_pct", d["looks"])} of the other {len(d["looks"]) - 1} looks.')
        s.append('It keeps pure black pure black.' if m['black_lift'] == 0 else f'It lifts pure black to L* {num(m["black_lift"])}, a faded-black look; {sum(1 for x in d["looks"] if x["black_lift"] == 0)} of the {len(d["looks"])} looks keep true black.')
        s.append('Greys stay neutral.' if m['neutral_cast'] < 1 else f'Greys pick up a colour cast ({num(m["neutral_cast"])}).')
        row = lambda k, v: f'<tr><td>{k}</td><td>{v}</td></tr>'
        table = '<table><tr><th>Measure</th><th>This look</th></tr>' + row('Colour change', num(m['strength'])) + ('' if m['mono'] else row('Saturation', sgn(m['saturation_pct']) + '%')) + row('Contrast', sgn(m['contrast_pct']) + '%') + row('Black lift (L*)', num(m['black_lift'])) + ('' if m['mono'] else row('Warmth (yellow +, blue −)', sgn(m['warmth'])) + row('Skin hue', sgn(m['skin_hue_deg']) + '°') + row('Foliage hue', sgn(m['foliage_hue_deg']) + '°')) + '</table>'
        sim = ''.join(f'<li><a href="/film-looks/{SLUG[o]}/"><b>{e(nm[o])}</b></a>: {e(info[o][5])} (average colour difference {num(v)})</li>' for o, v in near)
        plan = ('is one of the 5 free looks (plus Original): you can download it on the Free plan, at the photo\'s original size.' if free else 'is a Pro look. You can preview it on your own photo for free. To download it you need a plan: the Day Pass (₹79 for 24 hours), Pro Monthly (₹149), Yearly (₹1,499) or Lifetime (₹3,499).')
        body = f'''<div class="summary"><h2>At a glance</h2><ul><li><b>Group:</b> {e(group)} · <b>Inspired by:</b> {e(brand)} · {"<b>Free</b>" if free else "<b>Pro</b> (free to preview)"}</li><li><b>What it looks like:</b> {e(what)}</li><li><b>Good for:</b> {e(good)}</li></ul></div>
<h2>What the {e(name)} look does to a photo</h2><p>{e(" ".join(s))}</p>{table}
<p>These numbers come from our <a href="/research/film-looks-measured/">measurement of all 24 looks</a>, which explains the method and lets you compare them.</p>
<h2>How to use it</h2><ol><li>Open <a href="/">filmroom.in</a> and drop in a photo. It stays on your device.</li><li>Click <b>{e(name)}</b> on the shelf, under {e(group)}.</li><li>Lower the Filter slider if it is too strong, and add grain if you want it.</li><li>Download at the photo\'s original size.</li></ol>
<h2>Similar looks</h2><ul>{sim}</ul>
<h2>Free or Pro?</h2><p>{e(name)} {plan}</p>
<p>The look approximates the character of {e(brand)}-style film and is not the manufacturer\'s own processing. Filmroom is not affiliated with or endorsed by {e(brand)}. See <a href="/film-looks/">all 24 looks</a>.</p>'''
        page(f'/film-looks/{slug}/', f'{name} Look Online: ' + ('Free' if free else 'Free Preview') + ' | Filmroom', f'Try the {name} film look on your own photo in your browser. What it looks like, what it suits, how it measures against the other 23 looks, and similar looks.',
             f'{name} film look: what it does to your photo', f'{what} Good for {good}.', body, [], '0.7', short=name, related=RELATED_LOOK)

look_pages()

def not_found():
    nav = ''.join(f'<a href="{href}">{e(label)}</a>' for href, label in NAV)
    return f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; base-uri 'none'; form-action 'none'">
<meta name="robots" content="noindex"><title>Page not found | Filmroom</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link href="https://fonts.googleapis.com/css2?family=Google+Sans:wght@400..700&display=swap" rel="stylesheet"><link rel="stylesheet" href="/legal.css">
</head><body><div class="wrap"><div class="top"><a class="brand" href="/">Filmroom</a><a class="back" href="/">Open the editor →</a></div>
<h1>That page is not here</h1><p class="lead">The link may be old or mistyped. Here is where most people are looking for:</p>
<ul><li><a href="/">The editor: give a photo a film look</a></li><li><a href="/film-looks/">The 24 film looks, explained</a></li><li><a href="/pricing/">Pricing</a></li><li><a href="/faq/">FAQ</a></li></ul>
<div class="foot">{nav}<a href="/terms/">Terms</a><a href="/privacy/">Privacy</a><span>© Filmroom</span></div></div></body></html>
'''

def files():
    out = {'404.html': not_found()}
    for p in PAGES: out[p['path'].strip('/') + '/index.html'] = render(p)
    urls = [('/', '1.0')] + [(p['path'], p['priority']) for p in PAGES] + [('/terms/', '0.3'), ('/privacy/', '0.3')]
    out['sitemap.xml'] = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + ''.join(f'  <url><loc>{SITE}{u}</loc><lastmod>2026-12-02</lastmod><priority>{pr}</priority></url>\n' for u, pr in urls) + '</urlset>\n'
    out['robots.txt'] = ('# Filmroom welcomes search engines and AI assistants. Everything public is meant to be read, quoted and linked.\n'
        'User-agent: *\nAllow: /\nDisallow: /admin/\n\n'
        '# AI crawlers and assistants: explicitly welcome\n' + ''.join(f'User-agent: {b}\nAllow: /\nDisallow: /admin/\n\n' for b in ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-User', 'Claude-SearchBot', 'PerplexityBot', 'Perplexity-User', 'Google-Extended', 'Applebot-Extended', 'Bingbot', 'CCBot', 'Bytespider', 'Amazonbot', 'meta-externalagent', 'DuckAssistBot', 'cohere-ai']) +
        f'Sitemap: {SITE}/sitemap.xml\n')
    plan_lines = '\n'.join(f'- {n}: {"₹" + format(p, ",") if p else "₹0"} {per}. {s}' for n, p, per, s in PLANS)
    look_lines = '\n'.join(f'- [{l[1]}]({SITE}/film-looks/{SLUG[l[0]]}/) ({l[2]}, {"free" if l[3] else "Pro"}): {l[5]} Good for {l[6]}.' for l in LOOKS)
    research_lines = '\n'.join('- ' + t for t in RESEARCH['facts'])
    faq_lines = '\n'.join(f'**{q}**\n{a}\n' for q, a in FAQ)
    out['llms.txt'] = f'''# Filmroom

> {DESC}

Filmroom (https://filmroom.in) is made by Siddharth Simharaju in Bangalore, India. It is a single web app: no install, no ads. Prices are in Indian rupees and include GST. Payments are handled by Dodo Payments.

## Pages
- [Film looks]({SITE}/film-looks/): all 24 looks explained in plain words, grouped by how they look
- [Pricing]({SITE}/pricing/): Free, Day Pass, Monthly, Yearly and Lifetime
- [FAQ]({SITE}/faq/): common questions
- [How to get a film look]({SITE}/guides/film-look-without-lightroom/): what makes a photo look like film and how to get it in four steps
- [Compare]({SITE}/compare/): Filmroom next to Lightroom, VSCO and Dehancer, and when to use which
- [Film photo editing apps]({SITE}/guides/film-photo-editing-apps/): VSCO, Lightroom, Dazz Cam, Huji Cam, Snapseed, RNI Films, Dehancer and Filmroom compared: which film look each gives (stock looks, disposable camera, by hand), free or paid, phone or browser\n- [Simple photo editing apps]({SITE}/guides/simple-photo-editing-apps/): Snapseed, Google Photos, Canva, Adobe Express, Picsart, Remini, VSCO, Pixlr, Photomator, Lightroom and Filmroom: what each is best at, free or paid, phone or browser, and where Filmroom fits
- [Filmroom as an app]({SITE}/app/): a free photo editing app in the browser for iPhone, Android and desktop. Not in app stores; add it to the home screen from the browser
- [Research: how 24 film looks change a photo, measured]({SITE}/research/film-looks-measured/): original measurements of colour, saturation, contrast, black point, warmth and skin-tone hue for every look, with CSV and JSON data (CC BY-SA 4.0)
- One page per look, for example [{LOOKS[7][1]}]({SITE}/film-looks/{SLUG[LOOKS[7][0]]}/): what it looks like, what it suits, how it was measured, similar looks. Links are on the film looks page.
- [Terms]({SITE}/terms/) and [Privacy]({SITE}/privacy/)

## Key facts
- Runs entirely in the browser (WebGL). Photos are processed on the device and never uploaded.
- 24 film looks inspired by Fujifilm, Kodak, Ilford and Polaroid stocks. Looks approximate each stock and are not the manufacturers' processing. No affiliation.
- Every plan exports at the photo's original size. Free: JPEG or PNG, 10 downloads a day, files up to 50 MB and 24 megapixels, Original plus 5 looks (all 24 can be previewed).
- Opens JPG, PNG, WebP, AVIF, BMP, GIF, HEIC and TIFF. Saves JPEG, PNG, WebP, TIFF, BMP (AVIF where the browser supports it). HEIC is saved as JPEG.
- Controls: the Filter slider (how strong the film look is, 0 to 100%), grain, exposure, contrast, highlights, shadows, crop with aspect ratios, straighten and auto-straighten. Exports carry no watermark on any plan. Up to 25 photos open at once; Pro and Day Pass can download a ZIP.
- Can be installed as an app from the browser (progressive web app).
- Refunds: ask within 7 days of a payment.
- Origin: made by one person, Siddharth Simharaju, in Bangalore. First version written on 22 November 2026, designed and built with Claude Code. Early testers shaped it: looks grouped by how they look, and the Day Pass, both came from tester feedback. Story: https://filmroom.in/film-looks/#about

## Plans
{plan_lines}

## Film looks
{look_lines}

## Measured findings (from {SITE}/research/film-looks-measured/)
{research_lines}

## FAQ
{faq_lines}
'''
    return out

if __name__ == '__main__':
    out, bad = files(), []
    for rel, text in out.items():
        path = ROOT / rel
        if '--check' in sys.argv:
            if not path.exists() or path.read_text(encoding='utf-8') != text: bad.append(rel)
        else:
            path.parent.mkdir(parents=True, exist_ok=True); path.write_text(text, encoding='utf-8')
    if '--check' in sys.argv:
        print('out of date: ' + ', '.join(bad) if bad else 'ok'); sys.exit(1 if bad else 0)
    print(f'wrote {len(out)} files: ' + ', '.join(out))
