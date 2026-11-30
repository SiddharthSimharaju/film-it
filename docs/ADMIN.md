# Owner dashboard (`/admin`)

**Link:** https://filmroom.in/admin/

There is no password. You sign in with Google, and only the Google accounts listed in the Worker secret `ADMIN_EMAILS` get in. Anyone else who opens the page sees a sign-in button and is turned away by the server (`not_admin`), and sees no data: the page itself is only a shell, every number comes from `GET /admin/*` on the Worker, which needs an admin session.

What it shows, in six sections (the bar at the top jumps between them):

- **Overview:** visitors, people who tried it (added a photo), people who saved one, sign-ups, visitor-to-sign-up and visitor-to-paid conversion, paying customers, monthly recurring revenue, revenue, daily-to-monthly active users, plus sign-ups per day, total users, visitors against people using it, and the plan split.
- **Funnels:** Visitor to customer (visited, added a photo, saved a photo, signed up, paid), Upgrade path (hit a limit, viewed plans, picked a plan, started checkout, paid), Install as an app, Customer lifecycle (ever paid, active, paid more than once, set to cancel, cancelled), and what share of people who add a photo use each feature. Each step shows the share of the step before.
- **Revenue and subscriptions:** revenue (period and all-time), average order, payment success rate and failures, refunds, disputes, MRR, renewals due in 30 days, new, cancelled and at-risk subscriptions, repeat customers, revenue per day and by plan.
- **Product usage:** photos added and saved, people who added photos, photos per session and per person, the share of added photos that get saved, every film look ranked from most to least used (picked, people, saved, Free or Pro), the download format chosen, Pro looks tried by Free users, why people hit a limit, why uploads were refused, which sliders are used, and every tracked event (people and times).
- **Acquisition:** visitors per day, daily/weekly/monthly active people, new against returning, channels, sources, countries, devices.
- **People:** everyone who signed up (email, name, signed up, last seen, plan, paid), searchable, sortable, with **Download CSV**.

## Test and Live switch

The **Test | Live** switch in the header chooses which data you see. Accounts, sign-ups and the people list are kept apart by mode, and Dodo is asked with that mode's key. Your choice is remembered in the browser. The dashboard opens in the mode the site is running in.

- The site's own mode always works with no setup (it uses the Worker's main Dodo key).
- Live while the site is still in test mode: there is no live data yet, so everything is empty until you go live. To make the Dodo live side connect early, store the live key once: `cd server && node scripts/dashboard-key.mjs live` (hidden prompt, goes straight to Cloudflare, read-only use).
- After you run `go-live.mjs`, the main key becomes the live key. To keep the old test data visible, store the test key once: `node scripts/dashboard-key.mjs test`.
- Google Analytics is not split by test and live (it counts website visits), so it looks the same in both views.

## Everything is read live on every refresh

Pressing **Refresh** (and every 5 minutes while the tab is open) makes the Worker read all three sources again, so nothing here is a stored copy:

| Source | What is read | Exact? |
|---|---|---|
| Filmroom accounts (the sign-up registry) | who signed up, when, plan | exact |
| **Dodo Payments** (`/payments`, `/subscriptions`, `/refunds`, `/disputes`, using the Worker's own key, test or live to match the site) | revenue, payment health, subscriptions, MRR, churn, refunds | exact |
| **Google Analytics** (Data API, read-only service account) | visitors, in-app events, funnels, sources, countries, devices | lower bound: only people who accepted the analytics notice |

The **Data sources** card at the bottom and the dots in the header show each source's status (green ok, amber not connected, red error), what it returned and how long it took. If one source fails the rest still load.

## How it is protected

- Google sign-in is verified on the server (signature, audience, issuer, expiry, freshness), then the verified, lower-cased email must be in `ADMIN_EMAILS`. The admin session is a separate random token (`fra_…`, only its hash is stored in KV, valid 24 hours). A customer session cannot read admin data and an admin session is not a customer session.
- Removing an email from `ADMIN_EMAILS` locks that person out immediately, including existing sessions.
- The page is `noindex`, has its own strict content-security policy, and the API refuses other websites (CORS and origin check).
- The people list is personal data. Use it for running the account (support, billing); the Privacy Policy does not cover marketing email.

## Change who has access

```
cd server
printf '%s' 'you@gmail.com,second@gmail.com' | npx wrangler secret put ADMIN_EMAILS     # comma-separated; replaces the list
npx wrangler deploy
```

## Where the numbers come from

- **People, plans, revenue:** the Filmroom server (exact). Each account has a registry entry (`usr:<id>` in KV, facts in its metadata) updated at every sign-in and every Dodo webhook. People who signed in before the registry existed are added automatically each time you sign in to the dashboard (and by **Add earlier sign-ups** under the table). It finds them through their session index, so someone who has not signed in for 30 days is added the next time they sign in. The list is eventually consistent: new names can take up to a minute to appear. Revenue is the sum of succeeded payments; Dodo's dashboard remains the record for money.
- **Visitors, funnel, sources, countries:** Google Analytics (Data API). It only counts people who pressed OK on the analytics notice, so treat it as a lower bound.

## Connect Google Analytics (one command, about a minute)

Everything except Google Analytics works already. To switch it on, run this in your own terminal (the Filmroom Google login from `ga-login.sh` must exist):

```
bash server/scripts/ga-connect-dashboard.sh
```

It creates a service account `filmroom-dashboard` in the Filmroom Google Cloud project (no project roles), gives it the **Viewer** role on the Analytics property (read-only), and stores its key straight into the Worker secret `GA_SERVICE_ACCOUNT` (never written to a file or printed). Then press Refresh on the dashboard: the Google Analytics dot turns green. The property id (`GA_PROPERTY_ID`) is already in `wrangler.jsonc`, and the Analytics Data API is already enabled for the project.

Manual route, if you prefer the Cloud console: create the service account and a JSON key, add its email under Analytics, Admin, Property access management with the Viewer role, then `npx wrangler secret put GA_SERVICE_ACCOUNT < key.json` from `server/` and delete the file.

Exact photo counts and per-slider numbers need two small additions in Google Analytics (a custom metric **Photos** and a dimension **Adjustment control**). Run `python3 server/scripts/ga-setup.py` once more: it only adds what is missing. Until then the dashboard shows upload actions instead of photo counts. (The film look, format and reason dimensions were registered earlier.)

## Local development and tests

`ADMIN_EMAILS=admin@example.com` is in `server/test/dev.vars.example`. With `ENABLE_DEV_ROUTES=1`, `POST /dev/admin-login {"email":"admin@example.com"}` returns an admin token (the route does not exist in production); put it in the browser as `localStorage.filmroom_admin_token` on `http://localhost:8731/admin/`. Tests: `server/test/admin.test.js` (allow-list, numbers, Google Analytics reader, Dodo statistics, funnels) and the dashboard section at the end of `server/test/e2e-local.mjs`.
