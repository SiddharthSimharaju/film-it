# Search scoreboard: SEO, AEO and GEO

One page that says where Filmroom stands on all three, what each one means, what is automated, and what only a person can do. Dated 2 December 2026.

| | What it is | Goal |
|---|---|---|
| **SEO** (search engine optimisation) | Ranking in Google and Bing result pages | Show up and get the click |
| **AEO** (answer engine optimisation) | Being the answer in ChatGPT, Gemini, Claude, Perplexity and AI Overviews | Be named and linked in the answer |
| **GEO** (generative engine optimisation) | Writing and structuring content so generative AI quotes and cites it | Be quoted, with the right facts |

They share a base: crawlable pages that answer real questions, correct facts, and other sites that point to you. SEO decides if you are found. AEO decides if an assistant can use you. GEO decides if it chooses to quote you. (If by "geo" you meant geographic or local targeting, tell me: Filmroom already prices in rupees and is made in India, and the measurement harness asks the same questions for six countries.)

## Why Filmroom did not appear in Gemini

On 2 December a test of "simple photo editing apps" in Gemini listed Snapseed, Google Photos, Canva, Adobe Express, VSCO, Pixlr and Photomator, not Filmroom. The causes, in order:

1. **Not indexed yet.** A search for `site:filmroom.in` finds nothing, and searching the name returns other sites. Gemini and AI Overviews answer from Google's index, ChatGPT search and Copilot lean on Bing, Perplexity uses its own crawler plus others. A page that is not indexed cannot be cited. The site is days old and was never submitted to Google or Bing.
2. **A very generic question.** "Simple photo editing apps" is a head term owned by large, well-linked brands. A new site will not displace them quickly, and Filmroom is a film-look tool, not a general editor. It should appear first for "free online film filter" and "Portra 400 look online". The new [simple photo editing apps guide](https://filmroom.in/guides/simple-photo-editing-apps/) gives it a fair place in answers to the generic question too.
3. **Models answering from memory.** When an assistant does not search, it answers from training data, which a site this new cannot be in for months or longer. No amount of optimisation changes that.

Nobody can guarantee a mention in any assistant. The honest goal is to be indexed everywhere, accurate, and the best page for the specific questions.

## The generic "editing pictures apps" question (ChatGPT, 3 December)

Asked "editing pictures apps", ChatGPT listed Snapseed, Lightroom, Picsart, Remini and Canva. Those are phone apps with app store listings, millions of reviews and years of "best apps" articles. Filmroom is a website for one job, so it will not displace them for that exact question soon. What was done, and what is realistic:

- **Done on the site:** the [simple photo editing apps guide](https://filmroom.in/guides/simple-photo-editing-apps/) now covers Picsart and Remini too, has a "pick by task" table and four answer-first FAQs ("best app for editing pictures", "easiest free app", "no download", "film look"). A new [/app/](https://filmroom.in/app/) page answers "photo editing app" searches honestly: a web app for iPhone, Android and desktop, installable from the browser, not in app stores. The home page title now says "photo editor". Two FAQs and `llms.txt` carry the same answers. Six generic prompts were added to `aeo/prompts.json` so the next measurement tracks them.
- **Realistic target:** be named for the narrower prompts first ("simple photo editor with film looks", "photo editing app that works in the browser", "free online film filter"), then widen.
- **What moves the generic list (needs you):** ChatGPT leans on app stores and on roundup articles. Publishing Filmroom to Google Play (a web app can be packaged with PWABuilder, one-time fee) and the Microsoft Store gives it a store listing; ask roundup authors and AlternativeTo / Product Hunt to include it. If Filmroom is ever listed in a store, edit `forbidden` in `aeo/truth.json` and the "not an App Store app" wording on the pages first.

## "Film photo editing apps" (ChatGPT, 3 December): the question Filmroom should win

ChatGPT answered "film photo editing apps" with VSCO, Lightroom, Dazz Cam, Huji Cam and Snapseed. This is Filmroom's own category, so it gets a dedicated page: [Best film photo editing apps](https://filmroom.in/guides/film-photo-editing-apps/). It compares all of them fairly (including what Filmroom does not do: date stamps, light leaks, a live camera), has a "pick by the look you want" table that sends stock-style looks (Portra, Velvia, Tri-X, Polaroid) to the matching look pages, and answers five questions in plain words. It is linked from the home page, the other guides, the compare page, `llms.txt` and the FAQ. Four matching prompts were added to `aeo/prompts.json`.

Honest gap: every app in that answer is on the App Store or Google Play, and assistants lean on store listings for "apps" questions. A store listing (Google Play via PWABuilder, Microsoft Store) and mentions in "best film apps" articles are what get a site into that list. Tell me if you want to go that way.

## Why the dashboard says "From AI assistants: 0" (6 December)

The dashboard's AI count is correct; there is nothing to count yet. In the last 30 days Filmroom had 112 visitors, mostly one spike on 27 to 28 November (the launch), and a web search for `site:filmroom.in` on 6 December still returned no filmroom.in pages. An assistant can only send people to a page it can find: ChatGPT search and Copilot use Bing, Gemini and AI Overviews use Google, Perplexity uses its own index plus others. Until the pages are indexed there is no path for an assistant to recommend Filmroom, however good the pages are. The fixes in order:

1. **Get indexed (you):** Google Search Console (verify, submit the sitemap, request indexing for the home page and the new pages), then Bing Webmaster Tools. This is the single biggest lever and nothing in the repo can do it for you.
2. **Get linked (you):** an unlinked new site is rarely crawled deeply. The GitHub repo now points at filmroom.in and carries topics. Add links from your X, LinkedIn and GitHub profiles, post on Reddit and Product Hunt, list on AlternativeTo.
3. **Pages that match what people type (done):** /free-online-film-filter/, /easy-photo-editor-online/, /vintage-photo-editor-online/, /black-and-white-photo-editor-online/, /film-filter-iphone-photos/, plus the app and apps-comparison guides. Each is built from the app's real facts and the measured data.

"Film editing" can also mean video editing. Filmroom edits photos only, so no page targets video editing; that would attract the wrong visitors.

## What feeds each assistant

| Assistant | Where its answers come from | What gets Filmroom in |
|---|---|---|
| Gemini, Google AI Overviews | Google's index | Search Console: verify the site, submit the sitemap, request indexing |
| ChatGPT search, Copilot | Bing's index, plus OpenAI's own crawlers | IndexNow (done) and Bing Webmaster Tools |
| Perplexity | Its own crawler plus search indexes | Being crawlable (done) and linked from indexed pages |
| Claude (with web search) | A web search backend | Being indexed widely, and linked from indexed pages |
| Any assistant, no search | Training data | Time, and a lasting reputation on other sites |

## Coverage

| Area | Status | Where it lives |
|---|---|---|
| **SEO** titles, descriptions, canonicals, one h1, sitemap, robots, 404, breadcrumbs, internal links, per-look pages | Done, tested | `tools/build-pages.py`, `server/test/site.test.js`, [SEO.md](SEO.md) |
| **SEO** submit to Google and Bing | **Needs you** | Search Console, Bing Webmaster Tools |
| **SEO** backlinks | **Needs you** | Listings, communities, roundup authors, profiles |
| **SEO** page speed | **Needs a number** | https://pagespeed.web.dev/ on the home page and one look page |
| **AEO** AI crawlers allowed, `llms.txt`, structured data, no-JavaScript content | Done, tested | `robots.txt`, `llms.txt`, JSON-LD on every page |
| **AEO** push to Bing and others | Done once, rerun after changes | `python3 tools/indexnow.py` |
| **AEO** measurement across assistants | Built, **needs your API keys** | [`aeo/`](../aeo/README.md), [AEO.md](AEO.md) |
| **AEO** AI referrals in the dashboard | Done | Owner dashboard → Acquisition |
| **GEO** answer-first writing: each page opens with a self-contained, quotable answer | Done, tested | The "lead" paragraph and "Quick answer" boxes |
| **GEO** quotable statistics from original data | Done | [Research](https://filmroom.in/research/film-looks-measured/), measured FAQ answers |
| **GEO** cited, checkable sources | Done on the research page | "Sources and references" |
| **GEO** tables and lists assistants can lift whole | Done | Pricing, compare, the roundup, look pages |
| **GEO** fresh dates | Done | Visible "Updated" date and `dateModified` on every page |
| **GEO** real mentions elsewhere (reviews, roundups, communities) | **Needs you** | The strongest signal, and not something a page can fake |

What GEO research found (an academic study from 2023): adding relevant statistics, quotations from credible sources and citations to sources made content more likely to appear in generative answers, and keyword stuffing did not. That is why the research page, the measured FAQ answers and the source list exist, and why nothing here is stuffed. Quotations are the one tactic not used: there are none to quote, and none will be invented.

## Do this next, in order

1. **Google Search Console:** verify `filmroom.in`, submit `https://filmroom.in/sitemap.xml`, and use URL Inspection → Request indexing on the home page, `/film-looks/` and one look page. This is the step that makes Gemini and AI Overviews able to find you.
2. **Bing Webmaster Tools:** verify the site (you can import it from Search Console) and submit the sitemap.
3. **Links:** list Filmroom on AlternativeTo and Product Hunt, point your X, GitHub and LinkedIn profiles at filmroom.in, and share the [research page](https://filmroom.in/research/film-looks-measured/) where photographers are, disclosing that you made it.
4. **Re-test in 2 to 4 weeks:** run `node aeo/run.mjs --providers anthropic --limit 5` (and the others with their keys), and ask the same questions by hand in Gemini and ChatGPT. Compare with `node aeo/report.mjs --compare OLD NEW`.

## Keeping it true

`python3 tools/build-pages.py` regenerates every page, `sitemap.xml`, `robots.txt` and `llms.txt`. `python3 tools/measure-looks.py` regenerates the research data. After publishing, `python3 tools/indexnow.py` tells Bing and the other IndexNow engines. `npm test` in `server/` fails if a page drifts from the app or loses a title, canonical, breadcrumb, structured-data block, answer-first lead, source list or a link.
