# Metrics (add a dated row every Friday)

Source notes: GA4 property 565936259 via `server/scripts/ga-growth.py` (needs the personal Google login), Dodo dashboard for money, Product Hunt page for launch numbers.

| Date | Visitors (7d) | Photo added | Downloads | Paywall shown | Checkouts | Payments | Notes |
|---|---|---|---|---|---|---|---|
| 2026-12-06 | 112 (30d total) | ? | ? | ? | ? | ? | From docs/SEARCH.md. Mostly the 27 to 28 Nov spike. Site not indexed yet. |
| 2026-12-11 (30d) | 130 | 64 people | 15 to 16 people | 11 people saw it | 1 person (3 events) | 0 | Login fixed, first real pull. See below. |

## Product Hunt (launched 2026-12-07)
As of 2026-12-11: 5 points, daily rank 53, weekly 385, monthly 712. Treat it as a small result, not a channel.

## Funnel to watch
page_view → photo_added → photo_downloaded → paywall_shown → view_item_list → begin_checkout → purchase. The biggest drop is where to work.

## First real pull: 30 days to 2026-12-11 (GA4, verified)
- **Visitors:** 130 (100 new). 90 from India, 6 from the US. Everything lands on `/`.
- **Where they came from (users):** X links (t.co) 55, direct 25, Instagram 19, Product Hunt 4, Google organic 1. So about three quarters of visitors came from posts on your own X and Instagram. The 1 Dec spike (70 visitors) was 35 from X, 17 direct, 12 Instagram, almost all in India.
- **Funnel:** 100 landed → 64 opened a photo (64%) → 15 saved a photo (23% of those) → 2 hit a paywall → 1 viewed plans → 1 person began checkout → 0 payments, 0 revenue.
- **Engagement is real:** 72 people picked a look, about 20 look clicks each; 49 used before/after compare.
- **Most-selected looks:** Provia 100F 165, Reala 100 164, Superia 400 161, Velvia 50 143, Acros 100 111, then Portra 400 76. The top five are the free looks, which also sit first on the shelf, so this partly reflects order.
- **Sign-ups:** 4.
- **Google organic:** 1 visitor. Not indexed yet.
- **Caveat:** GA only sees people who accepted analytics. The daily table in `ga-growth.py` shows 0 for Used and Saved, which contradicts the event totals above, so trust the 30-day funnel and events, and check that script's daily columns before relying on them.
