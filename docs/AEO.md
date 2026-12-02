# Answer-engine optimisation (AEO) for Filmroom

The goal: when someone asks ChatGPT, Claude, Gemini, Perplexity or Google "how do I make my photos look like film?", Filmroom is in the answer, with the right facts, and a link.

This page is the working plan: what was done, what is built to measure it, and what only a person can do. Dated 2 December 2026.

## Where we started (baseline)

Searches for the questions buyers ask ("free online film filter for photos", "make photos look like film without Lightroom", "Portra 400 look online") returned, and so would be quoted by AI answers:

- **Tools:** Dehancer (a browser film emulator with a free daily allowance, plus apps and plugins), VSCO, RNI Films, GAMMA 35mm, Filmborn, Afterlight, FIMO, mood.camera, Film Emulator (a free web app), Cloudinary's free retro tools, Adobe Express.
- **Domains that get cited:** vsco.co (its "learn" pages), dehancer.com, digitalcameraworld.com, shopmoment.com, picfair.com, getimg.ai (blog), dev.to, digitaltrends.com, expertreviews.co.uk, thenextweb.com, apps.apple.com, editthispic.com, cloudinary.com.
- **Filmroom:** not mentioned anywhere. It had no crawlable text beyond the editor itself, a title that said only "Filmroom", and no pricing or look descriptions a crawler could read.
- **What the winners have in common:** plain-language guides ("how to make your photos look like film"), explainers of film stocks by name, comparison tables, and listings in "best apps" roundups.

## What was done

| Your checklist | Status |
|---|---|
| Content works without JavaScript | **Done.** Static pages for [film looks](https://filmroom.in/film-looks/), [pricing](https://filmroom.in/pricing/), [FAQ](https://filmroom.in/faq/), a [how-to guide](https://filmroom.in/guides/film-look-without-lightroom/) and a [comparison](https://filmroom.in/compare/). The app page has a plain-text fallback and structured data. |
| Pricing and limits readable by crawlers | **Done.** The pricing page and `llms.txt` list every plan and limit. `server/test/site.test.js` fails if they ever differ from the app. |
| Consistent company description everywhere | **Done.** One sentence, used in the page description, structured data, `llms.txt`, README and manifest. A test enforces it. |
| robots.txt and blocked crawlers | **Done.** `robots.txt` explicitly allows GPTBot, OAI-SearchBot, ChatGPT-User, ClaudeBot, Claude-User, Claude-SearchBot, PerplexityBot, Google-Extended, Applebot-Extended and others, and hides only `/admin/`. Nothing sits in front of the site that could block them (it is served straight from GitHub Pages). |
| Indexing, canonicals, dead URLs | **Done for our pages.** `sitemap.xml`, a canonical tag on every page, and a test that checks every internal link. Still needs Search Console (below). |
| Pages built around buyer questions | **Started.** The five pages above answer the questions found in the baseline. More to write (see "Next content"). |
| Honest competitor comparison | **Done.** `/compare/` says what each tool is for and when to pick another one. |
| Disambiguate from other "Filmroom" things | **Partly.** "Filmroom (filmroom.in)" is used consistently and `llms.txt` says what it is. The branded prompts below check whether AI mixes it up with something else. |
| Track AI referrals and sign-ups | **Done for visits.** The owner dashboard (Acquisition) now shows sessions from ChatGPT, Perplexity, Claude, Gemini, Copilot and similar. |
| Run hundreds of questions across AI products, track mentions / citations / recommendations separately, position, share of voice, discover competitors, find questions where nobody is recommended, save every cited URL, find dominant domains, check branded answers for wrong prices and made-up features, vary by country, rerun | **Built, not run yet.** See [`aeo/`](../aeo/README.md): 58 buyer questions (by persona, country and intent, with branded ones kept out of the discovery score), runners for Claude, ChatGPT, Gemini and Perplexity with web search, and a report. It needs your API keys and spends real money per answer, so I did not run it. |

## What only a person can do (in order of payoff)

1. **Google Search Console and Bing Webmaster Tools.** Verify `filmroom.in`, submit `https://filmroom.in/sitemap.xml`, and check "Pages" for anything not indexed. Bing matters because ChatGPT search and Copilot lean on it. (Verification needs your Google and Microsoft logins.)
2. **Get listed where AI looks.** Create honest listings on AlternativeTo, Product Hunt, and the "free film emulation" and "Lightroom alternative" categories of the directories AI already cites. Use the canonical description from `llms.txt` word for word.
3. **Get into the roundups AI quotes.** The baseline shows which articles dominate. Write to their authors with something worth adding (below). Do not send mass mail; a short personal note to a handful of authors beats 100 cold emails.
4. **Reddit and YouTube.** Answer real questions in photography communities with useful help, and mention Filmroom only where it truly fits and the community allows it. Disclose that you made it. Never astroturf.
5. **Real buyer questions.** `aeo/prompts.json` was written from the search baseline, not from real people. Add the exact words your testers, support emails and sales or DM conversations use. Real wording beats anything invented.
6. **Run the measurement** (below), read the report, then fix the biggest gap first.

## Measuring it

```
cd aeo && npm install
export ANTHROPIC_API_KEY=...          # and/or OPENAI_API_KEY, GEMINI_API_KEY, PERPLEXITY_API_KEY
node run.mjs --dry-run                # see what would run
node run.mjs --providers anthropic --limit 5     # a small first try
node run.mjs --providers anthropic,openai,perplexity --repeat 2
node report.mjs --save                # the report
node report.mjs --compare OLD.jsonl NEW.jsonl    # what changed
```

How to read it:

- **Mentioned** is being named. **Cited** is filmroom.in appearing among the sources. **Recommended** is being actively suggested. Track all three: being cited without being recommended means a page is used as a source but the answer picks someone else.
- **Position** and **share of voice** compare you with every tracked competitor. The report also lists products it finds that are not on the tracked list yet: add real ones to `competitors.json`.
- **Questions where nobody is recommended** are open space. Write a page for each.
- **Branded questions** (asking about Filmroom by name) are kept out of the discovery score. They are checked against `truth.json` for wrong prices and claims we do not make, such as an App Store app, AI editing, watermarks or uploads. Each problem shows the exact sentence, so you can trace it to a source and get that source fixed.
- **Countries:** the same question is asked for India, the US, the UK, Germany, Australia and Brazil. Answers change by country.

Limits to be honest about:

- API answers with web search are close to, but not the same as, what the consumer apps show (they add memory, personalisation and their own prompts). Once a month, run the same 10 questions by hand in each consumer app in a private window and compare with the API numbers.
- Google AI Overviews has no API. Use a rank-tracking service (DataForSEO, SerpAPI) if you want it measured.
- Only the Claude runner was written against current documentation. Try the others with `--limit 2` first.
- Rerun roughly monthly, and after any big change to the pages or when a model is updated. Use `--compare` to see the effect.

## Next content (highest value first)

1. **One page per look** ("Kodak Portra 400 look online, free") for the long tail, each with a before and after.
2. **Original research.** The looks were measured (average colour shift, saturation, contrast and warmth for each of the 24). Publishing that as "how 24 film looks change a photo, measured" gives other sites something to cite, and AI quotes original data.
3. **Pairwise comparisons** (Filmroom vs Dehancer, vs VSCO) once the competitor facts are checked against their sites on the day you publish.
4. **A changelog page**, kept current, so AI always finds the latest features and prices.
5. **Before-and-after image galleries** with descriptive file names and alt text.

## Crawler logs

GitHub Pages gives no server logs, so you cannot see AI bot visits directly. What you can see now is the result: AI referrals in the dashboard. If you want bot-level logs, put the site behind Cloudflare (free plan) by moving the domain's nameservers there; that is a DNS change on your side. Until then, check access any time with `curl -A "GPTBot" -I https://filmroom.in/`.

## Keeping it true

`python3 tools/build-pages.py` regenerates the pages, `robots.txt`, `sitemap.xml` and `llms.txt` from one source. When prices, limits or looks change in `index.html`, run it and commit. `npm test` in `server/` fails if the pages and the app disagree.
