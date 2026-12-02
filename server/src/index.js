// Filmroom API (Cloudflare Worker). Owns identity, plans, billing and the Free daily download count.
// Browser -> this Worker (Authorization: Bearer <session>) -> Dodo Payments. Dodo -> /webhooks/dodo is the ONLY thing that grants a plan.
import * as dodo from './dodo.js';
import { googleKeys, verifyGoogleToken } from './google.js';
import { COUPONS, COUPON_RE, DAY_PASS_PAISE, PLANS, productIds } from './plans.js';
import { subFromDodo } from './entitlement.js';
import { processEvent } from './webhook.js';
import { CID_RE, sendGa } from './analytics.js';
import { isAdminEmail, summarize, userMeta, userRow } from './admin.js';
import { gaOverview } from './ga.js';
import { dodoOverview } from './dodo-stats.js';
import { adoption, buildFunnels } from './funnels.js';
export { Account } from './account.js';

const SESSION_TTL_S = 30 * 86400;
const MAX_BODY = 8192;

// ---------- small helpers ----------
const allowedOrigins = env => new Set(String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean));
function corsHeaders(req, env) {
  const o = req.headers.get('origin'), h = { vary: 'origin' };
  if (o && allowedOrigins(env).has(o)) Object.assign(h, { 'access-control-allow-origin': o, 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS', 'access-control-max-age': '86400', 'access-control-expose-headers': 'content-disposition' });
  return h;
}
const SEC = { 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' };
const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data, (k, v) => (v === Infinity ? null : v)), { status, headers: { 'content-type': 'application/json', ...SEC, ...extra } });
const fail = (status, error, message) => json({ error, message }, status);

async function readJson(req) {
  const text = await req.text();
  if (text.length > MAX_BODY) throw Object.assign(new Error('too large'), { status: 413 });
  if (!text) return {};
  try { const v = JSON.parse(text); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { throw Object.assign(new Error('bad json'), { status: 400 }); }
}
const sha256hex = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const newToken = () => 'fr_' + btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
// Test mode and live mode keep SEPARATE accounts: a purchase made with a test card must never grant Pro once the site is live (and live
// accounts start empty). Test-mode ids stay unprefixed, so nothing that already exists moves.
const accountFor = env => sub => env.ACCOUNT.get(env.ACCOUNT.idFromName(env.DODO_ENV === 'live_mode' ? `live:${sub}` : sub));
const clientIp = req => req.headers.get('cf-connecting-ip') || 'unknown';
async function limited(env, name, key) { const rl = env[name]; if (!rl) return false; const { success } = await rl.limit({ key }); return !success; }

// ---------- sessions: opaque random tokens, only their hash is stored, revocable, 30 days ----------
// Test and live mode have separate sessions too (like separate accounts): a login from test mode is simply not valid once the API is live.
const sessionKey = (env, h) => `${env.DODO_ENV === 'live_mode' ? 'live:' : ''}s:${h}`;
const indexKey = (env, sub, h = '') => `${env.DODO_ENV === 'live_mode' ? 'live:' : ''}u:${sub}:${h}`;
async function startSession(env, sub) {
  const token = newToken(), h = await sha256hex(token);
  await env.KV.put(sessionKey(env, h), sub, { expirationTtl: SESSION_TTL_S });
  await env.KV.put(indexKey(env, sub, h), '1', { expirationTtl: SESSION_TTL_S });     // per-user index, so "delete account" can revoke every session
  return token;
}
async function authenticate(req, env) {
  const m = /^Bearer (fr_[A-Za-z0-9_-]{40,50})$/.exec(req.headers.get('authorization') || ''); if (!m) return null;
  const h = await sha256hex(m[1]), sub = await env.KV.get(sessionKey(env, h)); return sub ? { sub, hash: h } : null;
}
async function endSessions(env, sub) {
  let cursor; do {
    const l = await env.KV.list({ prefix: indexKey(env, sub), cursor });
    await Promise.all(l.keys.flatMap(k => [env.KV.delete(k.name), env.KV.delete(sessionKey(env, k.name.split(':').pop()))]));
    cursor = l.list_complete ? undefined : l.cursor;
  } while (cursor);
}

// ---------- user registry (what the owner dashboard lists): one KV key per account, facts in its metadata ----------
const userPrefix = (env, mode = env.DODO_ENV) => `${mode === 'live_mode' ? 'live:' : ''}usr:`;
const userKey = (env, sub) => userPrefix(env) + sub;
/** Re-read one account and update its registry entry. A sign-in also stamps "last seen". Returns the account view. */
async function refreshUser(env, sub, signedIn = false, now = Date.now()) {
  const view = await accountFor(env)(sub).view(now); if (!view.profile) return view;
  const { metadata: old } = await env.KV.getWithMetadata(userKey(env, sub));
  const paid = view.invoices.filter(i => i.status === 'succeeded').reduce((n, i) => n + (Number(i.amount) || 0), 0);
  await env.KV.put(userKey(env, sub), '1', { metadata: userMeta(view, old, signedIn, now, paid) });
  return view;
}
async function listUsers(env, mode) {
  const prefix = userPrefix(env, mode), out = []; let cursor;
  do {
    const l = await env.KV.list({ prefix, cursor, limit: 1000 });
    for (const k of l.keys) if (k.metadata) out.push({ id: k.name.slice(prefix.length), ...k.metadata });
    cursor = l.list_complete ? undefined : l.cursor;
  } while (cursor && out.length < 20000);
  return out;
}

// Going live: everyone who signed up while payments were in test mode is the same person. Their account (email, name, join date) carries over; their TEST plan and TEST payments
// do not (a test card must never grant a live plan), so they start on Free and sign in once more. Runs for one account on its first sign-in, and for everyone from the dashboard.
async function seedFromTest(env, sub, meta) {
  if (env.DODO_ENV !== 'live_mode') return false;
  const acct = accountFor(env)(sub); if ((await acct.raw()).profile) return false;                 // already has a live account
  if (!meta) meta = (await env.KV.getWithMetadata(`usr:${sub}`)).metadata;                           // the test-mode registry entry
  if (!meta || !meta.e) return false;
  await acct.upsertProfile({ name: meta.n || meta.e, email: meta.e, picture: '' }, meta.j || Date.now());
  await env.KV.put(userKey(env, sub), '1', { metadata: { e: meta.e, n: meta.n || '', j: meta.j || Date.now(), l: meta.l || meta.j || Date.now(), p: 'free', s: 'none', v: 0 } });
  return true;
}

const dodoErr = e => e instanceof dodo.DodoError ? fail(502, 'payment_provider', 'The payment provider could not complete that. Please try again.') : fail(500, 'server', 'Something went wrong. Please try again.');

// ---------- routes ----------
const routes = {
  'GET /health': async (req, env) => json({ ok: true, mode: env.DODO_ENV || 'test_mode' }),

  'POST /auth/google': async (req, env) => {
    if (await limited(env, 'RL', 'auth:' + clientIp(req))) return fail(429, 'rate_limited', 'Too many attempts. Try again in a minute.');
    const { credential } = await readJson(req);
    const u = await verifyGoogleToken(credential, { aud: env.GOOGLE_CLIENT_ID, keys: await googleKeys() });
    if (!u) return fail(401, 'bad_token', 'Could not verify that Google sign-in.');
    const acct = accountFor(env)(u.sub);
    await seedFromTest(env, u.sub);
    await acct.upsertProfile({ name: u.name, email: u.email, picture: u.picture });
    const account = await refreshUser(env, u.sub, true);
    return json({ token: await startSession(env, u.sub), account });
  },

  'POST /auth/signout': async (req, env, a) => { await env.KV.delete(sessionKey(env, a.hash)); await env.KV.delete(indexKey(env, a.sub, a.hash)); return json({ ok: true }); },

  'GET /me': async (req, env, a) => json({ account: await accountFor(env)(a.sub).view() }),

  'DELETE /me': async (req, env, a) => {
    const acct = accountFor(env)(a.sub), v = await acct.view();
    if (v.hasSubscription && !v.canceled) return fail(409, 'active_subscription', 'Cancel your subscription first, then delete your account.');
    await acct.destroy(); await endSessions(env, a.sub); await env.KV.delete(userKey(env, a.sub));
    return json({ ok: true });
  },

  'POST /checkout': async (req, env, a) => {
    if (await limited(env, 'RL', 'co:' + a.sub)) return fail(429, 'rate_limited', 'Too many attempts. Try again in a minute.');
    const { plan, coupon } = await readJson(req);
    if (typeof plan !== 'string' || !Object.hasOwn(PLANS, plan)) return fail(400, 'bad_plan', 'Unknown plan.');
    const code = coupon == null || coupon === '' ? null : typeof coupon === 'string' ? coupon.trim() : '!';        // anything but a string is refused below
    if (code !== null && !COUPON_RE.test(code)) return fail(400, 'bad_coupon', "That coupon code isn't valid.");
    const productId = productIds(env)[plan]; if (!productId) return fail(500, 'not_configured', 'This plan is not available right now.');
    const acct = accountFor(env)(a.sub), v = await acct.view();
    if (v.plan === 'lifetime') return fail(409, 'already_lifetime', 'You already have Lifetime access.');
    if (plan === 'day' && v.plan !== 'free') return fail(409, 'already_pro', v.plan === 'day' ? 'Your Day Pass is still running.' : 'You already have Pro.');
    if (PLANS[plan].recurring && v.hasSubscription) return fail(409, 'already_subscribed', 'You already have a subscription. Cancel it first, then choose a new plan.');
    try {
      const s = await dodo.createCheckout(env, {
        product_cart: [{ product_id: productId, quantity: 1 }],
        customer: { email: v.profile.email, name: v.profile.name },
        metadata: { sub: a.sub, plan },
        ...(code ? { discount_codes: [code.toUpperCase()] } : {}),           // Dodo checks the code against the plan and refuses a wrong or unknown one
        return_url: `${env.SITE_URL}/?checkout=done`,
      });
      if (!s.checkout_url || !/^https:\/\/(test\.)?checkout\.dodopayments\.com\//.test(s.checkout_url)) return fail(502, 'payment_provider', 'The payment provider did not return a checkout page.');
      return json({ url: s.checkout_url });
    } catch (e) {
      console.error('checkout failed', e.status, e.body);
      if (code && e instanceof dodo.DodoError && (e.status === 404 || e.status === 422)) return fail(400, 'bad_coupon', plan === 'monthly' ? "That coupon code isn't valid." : "That coupon code doesn't apply to this plan.");
      return dodoErr(e);
    }
  },

  'POST /billing/cancel': (req, env, a) => setCancel(env, a, true),
  'POST /billing/resume': (req, env, a) => setCancel(env, a, false),

  'POST /billing/change-plan/preview': (req, env, a) => changePlan(req, env, a, true),
  'POST /billing/change-plan': (req, env, a) => changePlan(req, env, a, false),
  'POST /billing/change-plan/cancel': async (req, env, a) => {
    const acct = accountFor(env)(a.sub), rec = await acct.raw();
    if (!rec.sub || !rec.sub.scheduled) return fail(409, 'nothing_scheduled', 'There is no plan switch scheduled.');
    try {
      await dodo.cancelScheduledChange(env, rec.sub.id);
      await acct.setSub(subFromDodo(await dodo.getSubscription(env, rec.sub.id), rec.sub.plan));
      return json({ account: await acct.view() });
    } catch (e) { console.error('unschedule failed', e.status, e.body); return dodoErr(e); }
  },

  // The page calls this ONLY after the person accepted analytics (cid = their Google Analytics client id), or with cid null to forget it.
  // With a cid on file, subscription events (started, renewed, ended, refunded) are sent to Google Analytics for that visitor; without one, nothing is.
  'POST /analytics/link': async (req, env, a) => {
    const { cid } = await readJson(req);
    if (cid !== null && !(typeof cid === 'string' && CID_RE.test(cid))) return fail(400, 'bad_cid', 'Invalid analytics id.');
    await accountFor(env)(a.sub).setGa(cid);
    return json({ ok: true });
  },

  'POST /billing/portal': async (req, env, a) => {
    const rec = await accountFor(env)(a.sub).raw();
    if (!rec.customerId) return fail(404, 'no_customer', 'There is no billing profile yet. It is created with your first purchase.');
    try { const r = await dodo.portalLink(env, rec.customerId, env.SITE_URL); return json({ url: r.link }); } catch (e) { console.error('portal failed', e.status, e.body); return dodoErr(e); }
  },

  'POST /usage/download': async (req, env, a) => {
    const { n } = await readJson(req);
    return json(await accountFor(env)(a.sub).consumeDownloads(n));
  },
};

// Monthly <-> Yearly for someone who already subscribes. Dodo's rules: a LONGER plan (monthly -> yearly) starts now, charging the new price minus credit for the
// unused time; a SHORTER plan (yearly -> monthly) can only start at the next billing date, so it is scheduled and nothing is charged now.
async function changePlan(req, env, a, previewOnly) {
  if (await limited(env, 'RL', 'cp:' + a.sub)) return fail(429, 'rate_limited', 'Too many attempts. Try again in a minute.');
  const { plan: to } = await readJson(req);
  const acct = accountFor(env)(a.sub), rec = await acct.raw(), v = await acct.view();
  if (to !== 'monthly' && to !== 'yearly') return fail(400, 'bad_plan', 'You can switch between Monthly and Yearly here.');
  if (!v.hasSubscription || !rec.sub || rec.sub.status !== 'active') return fail(409, 'no_subscription', 'You do not have an active subscription to switch.');
  if (v.canceled) return fail(409, 'cancelling', 'Your subscription is set to end. Resume it first, then switch plans.');
  const from = rec.sub.plan; if (from === to) return fail(409, 'same_plan', 'You are already on that plan.');
  const upgrade = from === 'monthly';                        // monthly -> yearly
  const body = { product_id: productIds(env)[to], quantity: 1, cancel_scheduled_change_plan: true,
    ...(upgrade ? { proration_billing_mode: 'prorated_immediately', effective_at: 'immediately', on_payment_failure: 'prevent_change', return_url: `${env.SITE_URL}/?checkout=done` }
                : { proration_billing_mode: 'full_immediately', effective_at: 'next_billing_date' }) };
  if (!body.product_id) return fail(500, 'not_configured', 'This plan is not available right now.');
  try {
    if (previewOnly) {
      if (!upgrade) return json({ kind: 'downgrade', from, to, effectiveAt: v.renewsAt });
      const p = await dodo.previewChangePlan(env, rec.sub.id, body), sum = p.immediate_charge && p.immediate_charge.summary || {};
      return json({ kind: 'upgrade', from, to, chargeNow: Number(sum.total_amount) / 100, currency: String(sum.currency || 'INR'), nextBillingDate: p.new_plan && Date.parse(p.new_plan.next_billing_date) || null });
    }
    const r = await dodo.changePlan(env, rec.sub.id, body);
    if (!upgrade) { await acct.setSub(subFromDodo(await dodo.getSubscription(env, rec.sub.id), from)); return json({ kind: 'downgrade', account: await acct.view() }); }
    const link = r && r.payment_link;                         // the saved card needs an extra step (for example a bank check): send them to finish it
    return json({ kind: 'upgrade', url: typeof link === 'string' && /^https:\/\/([a-z0-9-]+\.)*dodopayments\.com\//.test(link) ? link : null });
  } catch (e) { console.error('change plan failed', e.status, e.body); return dodoErr(e); }
}

async function setCancel(env, a, on) {
  const acct = accountFor(env)(a.sub), rec = await acct.raw(), v = await acct.view();
  if (!v.hasSubscription || !rec.sub) return fail(409, 'no_subscription', 'You do not have a subscription.');
  try {
    await dodo.setCancelAtPeriodEnd(env, rec.sub.id, on);
    const fresh = await dodo.getSubscription(env, rec.sub.id);                       // store what Dodo says, not what we hope happened
    await acct.setSub(subFromDodo(fresh, rec.sub.plan));
    return json({ account: await acct.view() });
  } catch (e) { console.error('cancel failed', e.status, e.body); return dodoErr(e); }
}

const dynamicRoutes = [
  [/^GET \/billing\/invoice\/(pay_[A-Za-z0-9_-]{1,64})$/, async (req, env, a, m) => {
    if (!(await accountFor(env)(a.sub).ownsPayment(m[1]))) return fail(404, 'not_found', 'No such invoice.');       // only invoices of payments recorded for THIS account
    try {
      const r = await dodo.invoicePdf(env, m[1]);
      return new Response(r.body, { headers: { 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="filmroom-invoice-${m[1]}.pdf"`, ...SEC } });
    } catch (e) { console.error('invoice failed', e.status, e.body); return dodoErr(e); }
  }],
];

// ---------- webhook (public URL, authenticated by signature only) ----------
async function webhook(req, env) {
  const raw = await req.text();
  if (raw.length > 1_000_000) return fail(413, 'too_large', 'Too large.');
  if (!(await dodo.verifyWebhook(env.DODO_WEBHOOK_SECRET, raw, req.headers))) return fail(401, 'bad_signature', 'Invalid signature.');
  const id = req.headers.get('webhook-id');
  if (await env.KV.get(`e:${id}`)) return json({ ok: true, duplicate: true });                 // Dodo retries: handle each delivery once
  let event; try { event = JSON.parse(raw); } catch { return fail(400, 'bad_json', 'Invalid JSON.'); }
  try {
    const touched = new Set(), af = accountFor(env);
    const result = await processEvent(event, { env, kv: env.KV, api: dodo, accountFor: sub => { touched.add(sub); return af(sub); }, ga: sendGa });
    for (const sub of touched) { try { await refreshUser(env, sub); } catch (e) { console.error('registry refresh failed', e.message); } }   // never blocks a payment
    await env.KV.put(`e:${id}`, '1', { expirationTtl: 7 * 86400 });
    console.log('webhook', event.type, JSON.stringify(result));
    return json({ ok: true });
  } catch (e) { console.error('webhook failed', event && event.type, e.status || '', e.body || e.message); return fail(500, 'retry', 'Processing failed; please retry.'); }   // non-2xx makes Dodo retry
}

// ---------- owner dashboard (/admin on the site): a separate sign-in that only the ADMIN_EMAILS Google accounts can pass ----------
const ADMIN_TTL_S = 24 * 3600;
async function startAdminSession(env, email) {
  const token = newToken().replace(/^fr_/, 'fra_'), h = await sha256hex(token);
  await env.KV.put(`adm:${h}`, email, { expirationTtl: ADMIN_TTL_S }); return token;
}
async function adminAuthenticate(req, env) {
  const m = /^Bearer (fra_[A-Za-z0-9_-]{40,50})$/.exec(req.headers.get('authorization') || ''); if (!m) return null;
  const h = await sha256hex(m[1]), email = await env.KV.get(`adm:${h}`);
  return email && isAdminEmail(env, email) ? { email, hash: h } : null;                      // removed from ADMIN_EMAILS = locked out at once
}
// The dashboard can look at test data or live data. Accounts are kept apart by mode already. Dodo is asked with that mode's API key: the Worker's own key for the mode the site
// runs in, and an optional DODO_API_KEY_TEST / DODO_API_KEY_LIVE secret (scripts/dashboard-key.mjs) for the other one.
const pickMode = (url, env) => { const m = url.searchParams.get('mode'); return m === 'test_mode' || m === 'live_mode' ? m : (env.DODO_ENV === 'live_mode' ? 'live_mode' : 'test_mode'); };
function dodoEnvFor(env, mode) {
  if (mode === (env.DODO_ENV === 'live_mode' ? 'live_mode' : 'test_mode')) return env;
  const key = env[mode === 'live_mode' ? 'DODO_API_KEY_LIVE' : 'DODO_API_KEY_TEST'];
  return { ...env, DODO_ENV: mode, DODO_API_KEY: key || '' };
}
async function adminRoute(req, env, url) {
  const key = `${req.method} ${url.pathname}`, origin = req.headers.get('origin');
  if (origin && !allowedOrigins(env).has(origin)) return fail(403, 'bad_origin', 'Origin not allowed.');
  if (key === 'POST /admin/auth') {
    if (await limited(env, 'RL', 'adm:' + clientIp(req))) return fail(429, 'rate_limited', 'Too many attempts. Try again in a minute.');
    const { credential } = await readJson(req);
    const u = await verifyGoogleToken(credential, { aud: env.GOOGLE_CLIENT_ID, keys: await googleKeys() });
    if (!u) return fail(401, 'bad_token', 'Could not verify that Google sign-in.');
    if (!isAdminEmail(env, u.email)) { console.warn('admin sign-in refused for a Google account that is not on the allow-list'); return fail(403, 'not_admin', 'This Google account is not allowed to open the dashboard.'); }
    return json({ token: await startAdminSession(env, u.email), email: u.email, name: u.name, expiresInSeconds: ADMIN_TTL_S });
  }
  const adm = await adminAuthenticate(req, env); if (!adm) return fail(401, 'unauthorized', 'Please sign in again.');
  if (key === 'POST /admin/signout') { await env.KV.delete(`adm:${adm.hash}`); return json({ ok: true }); }
  if (key === 'GET /admin/overview') {
    const days = Math.min(365, Math.max(7, parseInt(url.searchParams.get('days'), 10) || 30)), now = Date.now(), mode = pickMode(url, env), siteMode = env.DODO_ENV === 'live_mode' ? 'live_mode' : 'test_mode';
    const denv = dodoEnvFor(env, mode), needsMigration = env.DODO_ENV === 'live_mode' && !(await env.KV.get('live:migrated'));
    const timed = async fn => { const t0 = Date.now(); const value = await fn(); return { value, ms: Date.now() - t0 }; };
    const [u, g, d] = await Promise.all([timed(() => listUsers(env, mode)), timed(() => gaOverview(env, days)), timed(() => dodoOverview(denv, days, now))]);
    const summary = summarize(u.value, now, days), ga = g.value, dodo = d.value;
    const src = (id, name, v, ms, okNote) => ({ id, name, ms, status: !v.connected ? 'off' : v.error ? 'error' : 'ok', note: !v.connected ? (v.note || v.error || 'Not connected') : v.error || okNote });
    if (!dodo.connected) dodo.note = mode === 'live_mode' ? 'No live Dodo key stored yet. It is set when you go live, or earlier with: node scripts/dashboard-key.mjs live' : 'No test Dodo key stored for the dashboard. Run: node scripts/dashboard-key.mjs test';
    const sources = [
      { id: 'accounts', name: 'Filmroom accounts', ms: u.ms, status: 'ok', note: u.value.length + ' accounts' },
      src('dodo', 'Dodo Payments', dodo, d.ms, dodo.counts ? `${dodo.counts.payments} payments, ${dodo.counts.subscriptions} subscriptions${dodo.truncated ? ' (first pages only)' : ''}` : ''),
      src('ga', 'Google Analytics', ga, g.ms, 'visitors and in-app events'),
    ];
    return json({ mode, siteMode, needsMigration, days, generatedAt: now, signedInAs: adm.email, ...summary, ga, dodo, sources, funnels: buildFunnels({ ga, dodo, summary }), adoption: adoption(ga) });
  }
  if (key === 'GET /admin/users') {
    const mode = pickMode(url, env), users = (await listUsers(env, mode)).map(u => userRow(u.id, u)).sort((a, b) => (b.joined || 0) - (a.joined || 0));
    return json({ mode, users });
  }
  // Makes sure the Day Pass product exists in Dodo for the mode the site runs in, and returns its id (to put in wrangler.jsonc as PRODUCT_DAY). Safe to call again.
  if (key === 'POST /admin/products') {
    try {
      const list = await dodo.listAll(env, '/products', {}, 5), found = list.items.find(p => p.metadata && p.metadata.plan === 'day');
      if (found) return json({ mode: env.DODO_ENV || 'test_mode', day: { status: 'exists', productId: found.product_id, price: found.price && found.price.price } });
      const made = await dodo.createProduct(env, { name: 'Filmroom Day Pass', description: 'All 24 film looks, original-size export, all formats and unlimited downloads for 24 hours. One payment, no renewal.', tax_category: 'digital_products', price: { type: 'one_time_price', currency: 'INR', price: DAY_PASS_PAISE, tax_inclusive: true }, metadata: { plan: 'day' } });
      return json({ mode: env.DODO_ENV || 'test_mode', day: { status: 'created', productId: made.product_id, price: DAY_PASS_PAISE } });
    } catch (e) { return fail(502, 'payment_provider', 'Dodo said ' + String(e.status || e.message)); }
  }
  // Gives (or, with plan "free", takes back) a complimentary plan to an account, found by its email: for testers and friends. It ends on its own after `days` and never touches billing.
  if (key === 'POST /admin/grant') {
    const { email, plan, days } = await readJson(req), want = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]{1,100}@[^\s@]{1,100}$/.test(want)) return fail(400, 'bad_email', 'Give the account email.');
    if (plan !== 'monthly' && plan !== 'yearly' && plan !== 'free') return fail(400, 'bad_plan', 'Plan must be monthly, yearly or free.');
    const d = Math.min(3650, Math.max(1, parseInt(days, 10) || 365)), me = (await listUsers(env, pickMode(url, env))).find(u => String(u.e || '').toLowerCase() === want);
    if (!me) return fail(404, 'not_found', 'No account with that email has signed in yet. Ask them to sign in once first.');
    const acct = accountFor(env)(me.id), until = Date.now() + d * 86400000;
    await acct.setComp(plan === 'free' ? null : plan, until);
    const v = await refreshUser(env, me.id);
    return json({ email: want, plan: v.plan, comp: v.comp, until: v.comp ? v.renewsAt : null, days: plan === 'free' ? 0 : d });
  }
  // Makes sure the coupons in plans.js (COUPONS) exist in Dodo for the mode the site runs in. Safe to call again: existing ones are left alone.
  if (key === 'POST /admin/coupons') {
    const out = [], ids = productIds(env);
    for (const c of COUPONS) {
      try { const d = await dodo.getDiscountByCode(env, c.code); out.push({ code: c.code, status: 'exists', discountId: d.discount_id, percent: d.amount / 100, cycles: d.subscription_cycles || null, restrictedTo: d.restricted_to, usedTimes: d.times_used }); continue; }
      catch (e) { if (!(e instanceof dodo.DodoError) || e.status !== 404) { out.push({ code: c.code, status: 'error', error: String(e.status || e.message) }); continue; } }
      try {
        const d = await dodo.createDiscount(env, { code: c.code, name: c.name, type: 'percentage', amount: c.percent * 100, subscription_cycles: c.cycles, restricted_to: c.plans.map(p => ids[p]).filter(Boolean), per_customer_usage_limit: c.perCustomer });
        out.push({ code: c.code, status: 'created', discountId: d.discount_id, percent: d.amount / 100, cycles: d.subscription_cycles || null, restrictedTo: d.restricted_to });
      } catch (e) { out.push({ code: c.code, status: 'error', error: String(e.status || e.message) }); }
    }
    return json({ mode: env.DODO_ENV || 'test_mode', coupons: out });
  }
  // After go-live: bring every test-mode sign-up over (see seedFromTest). Call again with `cursor` until `done`.
  if (key === 'POST /admin/migrate-test') {
    if (env.DODO_ENV !== 'live_mode') return json({ moved: 0, done: true, cursor: null });
    const { cursor } = await readJson(req), l = await env.KV.list({ prefix: 'usr:', cursor: typeof cursor === 'string' ? cursor : undefined, limit: 15 });
    let moved = 0; for (const k of l.keys) { try { if (k.metadata && await seedFromTest(env, k.name.slice(4), k.metadata)) moved++; } catch (e) { console.error('migrate', e.message); } }
    if (l.list_complete) await env.KV.put('live:migrated', String(Date.now()));
    return json({ moved, done: l.list_complete, cursor: l.list_complete ? null : l.cursor });
  }
  // Adds accounts that signed in before the registry existed (found through their session index). Call again with `cursor` until `done`.
  if (key === 'POST /admin/backfill') {
    const { cursor } = await readJson(req), prefix = `${pickMode(url, env) === 'live_mode' ? 'live:' : ''}u:`;
    const l = await env.KV.list({ prefix, cursor: typeof cursor === 'string' ? cursor : undefined, limit: 25 });
    const subs = [...new Set(l.keys.map(k => k.name.slice(prefix.length).split(':')[0]).filter(s => /^[A-Za-z0-9._-]{1,64}$/.test(s)))];
    if (pickMode(url, env) !== (env.DODO_ENV === 'live_mode' ? 'live_mode' : 'test_mode')) return json({ added: 0, done: true, cursor: null });     // accounts of the other mode are not reachable from this deployment
    let added = 0; for (const sub of subs) { try { if ((await refreshUser(env, sub)).profile) added++; } catch (e) { console.error('backfill', sub, e.message); } }
    return json({ added, done: l.list_complete, cursor: l.list_complete ? null : l.cursor });
  }
  return fail(404, 'not_found', 'Not found.');
}

// ---------- local development only: enabled by ENABLE_DEV_ROUTES=1 in server/.dev.vars, which is never deployed ----------
async function devRoutes(req, env, url) {
  if (url.pathname === '/dev/login' && req.method === 'POST') {
    const { sub = 'dev-user', email = 'dev@example.com', name = 'Dev User' } = await readJson(req);
    if (!/^[A-Za-z0-9._-]{1,64}$/.test(sub)) return fail(400, 'bad_sub', 'bad sub');
    const acct = accountFor(env)(sub); await acct.upsertProfile({ name: String(name).slice(0, 100), email: String(email).slice(0, 200), picture: '' });
    const account = await refreshUser(env, sub, true);
    return json({ token: await startSession(env, sub), account });
  }
  if (url.pathname === '/dev/admin-login' && req.method === 'POST') {       // same allow-list as the real sign-in, minus Google
    const { email } = await readJson(req); if (!isAdminEmail(env, email)) return fail(403, 'not_admin', 'Not allowed.');
    return json({ token: await startAdminSession(env, String(email).toLowerCase()) });
  }
  if (url.pathname === '/dev/reset' && req.method === 'POST') {            // wipe one test account (and its sessions) so each test starts clean
    const { sub = 'demo-google-user' } = await readJson(req);
    if (!/^[A-Za-z0-9._-]{1,64}$/.test(sub)) return fail(400, 'bad_sub', 'bad sub');
    await accountFor(env)(sub).destroy(); await endSessions(env, sub); await env.KV.delete(userKey(env, sub)); return json({ ok: true });
  }
  if (url.pathname === '/dev/grant' && req.method === 'POST') {
    const a = await authenticate(req, env); if (!a) return fail(401, 'unauthorized', 'Sign in first.');
    const { plan, nextBillingDate, cancelAtPeriodEnd = false, status = 'active' } = await readJson(req), acct = accountFor(env)(a.sub), now = Date.now();
    if (plan === 'lifetime') await acct.grantLifetime({ paymentId: 'pay_dev', at: now });
    else if (plan === 'monthly' || plan === 'yearly') await acct.setSub({ id: 'sub_dev', plan, status, nextBillingDate: Number.isFinite(nextBillingDate) ? nextBillingDate : now + 30 * 86400000, cancelAtPeriodEnd: !!cancelAtPeriodEnd, endsAt: null });
    else { await acct.revokeLifetime(); await acct.setSub(null); }
    if (PLANS[plan]) { await acct.setCustomer('cus_dev'); await acct.recordPayment({ id: 'pay_dev1', plan, amount: { monthly: 149, yearly: 1499, lifetime: 3499 }[plan], currency: 'INR', at: now, status: 'succeeded', subId: null }); }
    return json({ account: await refreshUser(env, a.sub) });
  }
  return null;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), cors = corsHeaders(req, env);
    const done = res => { for (const [k, v] of Object.entries(cors)) res.headers.set(k, v); return res; };
    try {
      if (req.method === 'OPTIONS') return done(new Response(null, { status: 204, headers: SEC }));
      if (req.method === 'POST' && url.pathname === '/webhooks/dodo') return await webhook(req, env);          // server-to-server: no CORS
      if ((req.method === 'GET' || req.method === 'HEAD') && url.pathname === '/webhooks/dodo') return json({ ok: true, message: 'Dodo Payments posts signed events to this address.' });   // so an address check or a browser visit looks healthy
      if (env.ENABLE_DEV_ROUTES === '1' && url.pathname.startsWith('/dev/')) { const r = await devRoutes(req, env, url); if (r) return done(r); }
      if (url.pathname.startsWith('/admin/')) return done(await adminRoute(req, env, url));
      const key = `${req.method} ${url.pathname}`;
      const open = key === 'GET /health' || key === 'POST /auth/google';
      let handler = routes[key], m = null;
      if (!handler) for (const [re, h] of dynamicRoutes) { m = re.exec(key); if (m) { handler = h; break; } }
      if (!handler) return done(fail(404, 'not_found', 'Not found.'));
      const origin = req.headers.get('origin');
      if (origin && !allowedOrigins(env).has(origin)) return done(fail(403, 'bad_origin', 'Origin not allowed.'));
      let a = null;
      if (!open) { a = await authenticate(req, env); if (!a) return done(fail(401, 'unauthorized', 'Please sign in again.')); }
      return done(await handler(req, env, a, m));
    } catch (e) {
      if (e && e.status) return done(fail(e.status, 'bad_request', e.message));
      console.error('unhandled', e && e.stack || e); return done(fail(500, 'server', 'Something went wrong.'));
    }
  },
};
