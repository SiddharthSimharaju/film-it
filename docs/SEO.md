# SEO for Filmroom

Search engine optimisation: getting filmroom.in to show up in Google and Bing for the things people search. It works hand in hand with [AEO](AEO.md) (getting into AI answers): most of the work is the same, and both start from pages that answer real questions in plain HTML.

Dated 2 December 2026. Expect weeks to months for results: a new site has to be found, crawled, trusted and linked to before it ranks.

## What was checked on the live site

| Check | Result |
|---|---|
| http → https | 301 redirect, good |
| www → apex (`www.filmroom.in` → `filmroom.in`) | 301 redirect, good (one canonical host) |
| Unknown URL | Returns a real 404 (and now shows a helpful custom page that is kept out of search) |
| HTTPS, HTTP/2 | Yes |
| robots.txt, sitemap.xml | Present, sitemap lists every public page |
| Titles, descriptions, canonicals, one h1 per page | Done on every page, and tested |
| App page weight | About 200 KB of HTML before compression; the 24 look tables load only when needed |
| PageSpeed / Core Web Vitals | **Not measured.** Google's free PageSpeed service refused the request (shared quota used up). Run https://pagespeed.web.dev/ on `https://filmroom.in/` and `https://filmroom.in/film-looks/` yourself, or give me a key. |

## What was done

- **A page per search intent**, in plain HTML that needs no JavaScript: [film looks](https://filmroom.in/film-looks/), [pricing](https://filmroom.in/pricing/), [FAQ](https://filmroom.in/faq/), a [how-to guide](https://filmroom.in/guides/film-look-without-lightroom/), a [comparison](https://filmroom.in/compare/) and [original research](https://filmroom.in/research/film-looks-measured/).
- **One page for each of the 24 looks** (`/film-looks/portra-400/` and so on), because people search a film by name ("Portra 400 look online"). Each page has its own measured numbers, three similar looks, and whether it is free. They are linked from the hub and the sitemap.
- **Titles near 60 characters and descriptions near 155**, written the way people search, so results are not cut off. A test enforces the length.
- **A real h1 on the app page.** Before, the only heading was hidden inside a no-JavaScript block, so a page with JavaScript on had none. The FILMROOM logo is now the h1, with the same look.
- **Breadcrumbs** (visible, and as structured data) and a **"Keep reading"** block on every page, so related pages link to each other and crawlers can follow the structure.
- **Structured data:** application, offers, FAQ, how-to, dataset, article, breadcrumbs.
- **A custom 404 page** with links back to the useful pages, marked `noindex`.
- **Tests** (`server/test/site.test.js`) fail if a title is too long, a link breaks, a canonical is wrong, a page lacks breadcrumbs or a look page loses its numbers.

## Which page is for which search

I do not have search volumes (that needs a paid tool, or Google Search Console after the site has been indexed for a few weeks). This map is by intent, from the questions found in the AEO baseline.

| What people search | Page |
|---|---|
| free online film filter, film look editor online | Home, [film looks](https://filmroom.in/film-looks/) |
| make photos look like film, film look without Lightroom | [Guide](https://filmroom.in/guides/film-look-without-lightroom/) |
| Portra 400 / Velvia / Tri-X / Kodachrome look online | The page for that look, e.g. `/film-looks/portra-400/` |
| which film look for portraits, landscapes, street | [Film looks](https://filmroom.in/film-looks/) ("Which look should I choose?") |
| Portra vs Velvia, how film looks differ | [Research](https://filmroom.in/research/film-looks-measured/) |
| Lightroom / VSCO / Dehancer alternative | [Comparison](https://filmroom.in/compare/) |
| film editor price, lifetime, one-day pass | [Pricing](https://filmroom.in/pricing/) |
| is Filmroom free / safe / does it upload photos | [FAQ](https://filmroom.in/faq/) |

## What only you can do

1. **Google Search Console and Bing Webmaster Tools.** Verify `filmroom.in`, submit `https://filmroom.in/sitemap.xml`, and use URL Inspection on the home page and one look page to request indexing. This is the single biggest accelerator, and it also gives you the real search queries after a few weeks.
2. **Backlinks.** Links from other sites are still the strongest ranking signal. Honest ways: a listing on AlternativeTo and Product Hunt; a post or comment on photography communities where you disclose you made it; reaching out to the authors of "free film filter" roundups with the [measured research](https://filmroom.in/research/film-looks-measured/) as something worth linking; your X, GitHub and LinkedIn profiles pointing to filmroom.in.
3. **Branded search.** Make sure "Filmroom" links to filmroom.in on every profile you control. Other products share the name "Film Room" (for example sports video analysis), so a consistent description and links help search engines tell them apart.
4. **Speed.** Run PageSpeed on the two URLs above. If the app page scores poorly on mobile, tell me the numbers and I will work on it.

## Things I chose not to do

- **No hidden text or keyword stuffing.** It is against the guidelines and gets sites penalised.
- **No buying links or mass directory submissions.**
- **No fake reviews or ratings markup.** There are no reviews yet, so none are claimed.
- **I left the app's "no pinch-zoom" setting alone.** Search engines do not rank on it, but accessibility tools flag it, and it was a deliberate choice for the photo viewer.

## Measuring it

- **Search Console → Performance:** impressions, clicks and queries once pages are indexed.
- **The owner dashboard → Acquisition → Channels:** the "Organic Search" channel shows visits from search. AI-assistant visits have their own card.
- Check again in 4 to 6 weeks, then monthly. Keep the pages true with `python3 tools/build-pages.py` and `npm test` in `server/`.
