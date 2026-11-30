# Owner dashboard (`/admin`)

**Link:** https://filmroom.in/admin/

There is no password. You sign in with Google, and only the Google accounts listed in the Worker secret `ADMIN_EMAILS` get in. Anyone else who opens the page sees a sign-in button and is turned away by the server (`not_admin`), and sees no data: the page itself is only a shell, every number comes from `GET /admin/*` on the Worker, which needs an admin session.

What it shows: people signed up (total, today, week on week, 30 days, came back), paying customers and conversion, monthly recurring revenue, total paid, sign-ups per day, total users over time, plan split, a searchable people table (email, name, signed up, last seen, plan, paid) with **Download CSV**, and, once Google Analytics is connected, visitors per day, the drop-off funnel (visited → added a photo → saved → hit a limit → viewed plans → started checkout → paid), traffic sources, countries and devices.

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

## Connect Google Analytics (one time, ~5 minutes, personal Google account)

1. Google Cloud console (project `filmroom-app-4919`) → IAM & Admin → Service accounts → **Create** `filmroom-dashboard` (no roles needed). Open it → Keys → **Add key → JSON** and download it.
2. Google Analytics → Admin → Property access management → **+** → add the service account's email (`…@filmroom-app-4919.iam.gserviceaccount.com`) with the **Viewer** role.
3. Store the key as a Worker secret without printing it, then delete the downloaded file:
   ```
   cd server && npx wrangler secret put GA_SERVICE_ACCOUNT < ~/Downloads/the-key.json
   ```
   The property id (`GA_PROPERTY_ID`) is already in `wrangler.jsonc`. The Analytics Data API must be enabled for the project (it already is, for `ga-growth.py`).

Until then the dashboard works and shows "Google Analytics not connected" in the traffic cards.

## Local development and tests

`ADMIN_EMAILS=admin@example.com` is in `server/test/dev.vars.example`. With `ENABLE_DEV_ROUTES=1`, `POST /dev/admin-login {"email":"admin@example.com"}` returns an admin token (the route does not exist in production); put it in the browser as `localStorage.filmroom_admin_token` on `http://localhost:8731/admin/`. Tests: `server/test/admin.test.js` (allow-list, numbers, Google Analytics reader) and the dashboard section at the end of `server/test/e2e-local.mjs`.
