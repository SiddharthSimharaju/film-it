import test from 'node:test';
import assert from 'node:assert/strict';
import { isAdminEmail, summarize, userMeta, userRow } from '../src/admin.js';
import { gaOverview, accessToken } from '../src/ga.js';

const DAY = 86400000, now = Date.parse('2026-11-30T06:00:00Z');
const u = (id, daysAgo, over = {}) => ({ id, e: id + '@x.test', n: id, j: now - daysAgo * DAY, l: now - daysAgo * DAY, p: 'free', s: 'none', v: 0, ...over });

test('admin: only emails in ADMIN_EMAILS pass; case and spaces do not matter; empty or missing means nobody', () => {
  const env = { ADMIN_EMAILS: ' Owner@Gmail.com , second@x.test ' };
  assert.equal(isAdminEmail(env, 'owner@gmail.com'), true); assert.equal(isAdminEmail(env, 'SECOND@x.test'), true);
  for (const bad of ['', 'other@x.test', 'owner@gmail.com.evil.test', 'xowner@gmail.com', null, undefined, 42, ['owner@gmail.com']]) assert.equal(isAdminEmail(env, bad), false, String(bad));
  assert.equal(isAdminEmail({}, 'owner@gmail.com'), false); assert.equal(isAdminEmail({ ADMIN_EMAILS: '' }, ''), false); assert.equal(isAdminEmail({ ADMIN_EMAILS: ',,' }, ''), false);
});

test('admin: userMeta keeps the last sign-in unless this refresh is a sign-in, and caps field lengths', () => {
  const view = { profile: { email: 'a@b.test', name: 'N'.repeat(300) }, joined: now - 5 * DAY, plan: 'monthly', status: 'active' };
  const m1 = userMeta(view, { l: now - DAY }, false, now, 149.004); assert.deepEqual([m1.l, m1.p, m1.v, m1.n.length], [now - DAY, 'monthly', 149, 100]);
  assert.equal(userMeta(view, { l: now - DAY }, true, now, 0).l, now);
  assert.equal(userMeta(view, null, false, now, 0).l, now - 5 * DAY, 'no earlier sign-in known: falls back to the join date');
});

test('admin: summarize counts users, plans, new and returning people, conversion, MRR and revenue', () => {
  const users = [u('a', 0), u('b', 1, { p: 'monthly', v: 149 }), u('c', 3, { p: 'yearly', v: 1499 }), u('d', 10, { p: 'lifetime', v: 3499 }), u('e', 40, { l: now - 2 * DAY }), u('f', 9)];
  const s = summarize(users, now, 30), t = s.totals;
  assert.deepEqual([t.users, t.paying, t.conversionPct], [6, 3, 50]);
  assert.deepEqual(s.plans, { free: 3, monthly: 1, yearly: 1, lifetime: 1, day: 0 });
  assert.equal(t.mrr, 149 + Math.round(1499 / 12)); assert.equal(t.revenue, 149 + 1499 + 3499);
  assert.deepEqual([t.newToday, t.new7, t.new30], [1, 3, 5]); assert.equal(t.active7, 4); assert.equal(t.active30, 6);
  assert.equal(t.weekOverWeekPct, 50, '3 joined this week vs 2 the week before');
});

test('admin: the daily series has one entry per day, zero-filled, with a running total that includes people from before the window', () => {
  const s = summarize([u('a', 0), u('b', 0), u('c', 2), u('old', 100)], now, 7);
  assert.equal(s.series.length, 7); assert.equal(s.series[6].signups, 2); assert.equal(s.series[4].signups, 1); assert.equal(s.series[5].signups, 0);
  assert.deepEqual([s.series[0].total, s.series[4].total, s.series[6].total], [1, 2, 4], 'the old user is in every running total');
  assert.equal(new Set(s.series.map(d => d.day)).size, 7);
});

test('admin: an empty registry and odd plan values do not break the summary', () => {
  const s = summarize([], now, 30); assert.deepEqual([s.totals.users, s.totals.conversionPct, s.totals.mrr, s.totals.weekOverWeekPct], [0, 0, 0, null]); assert.equal(s.series.length, 30);
  assert.equal(summarize([u('x', 1, { p: 'enterprise' })], now, 30).plans.free, 1);
  assert.equal(summarize([u('x', 1)], now, 99999).series.length, 365);
});

test('admin: userRow maps registry metadata to a table row', () => {
  assert.deepEqual(userRow('1', { e: 'a@b.test', n: 'A', j: 1, l: 2, p: 'yearly', s: 'active', v: 1499 }), { id: '1', email: 'a@b.test', name: 'A', joined: 1, lastSignIn: 2, plan: 'yearly', status: 'active', paid: 1499, comp: false });
});

// ---------- Google Analytics reader ----------
const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const pem = '-----BEGIN PRIVATE KEY-----\n' + Buffer.from(await crypto.subtle.exportKey('pkcs8', kp.privateKey)).toString('base64').match(/.{1,64}/g).join('\n') + '\n-----END PRIVATE KEY-----\n';
const SA = JSON.stringify({ client_email: 'dash@proj.iam.gserviceaccount.com', private_key: pem });
const rep = (rows) => ({ rows: rows.map(([dims, mets]) => ({ dimensionValues: dims.map(value => ({ value })), metricValues: mets.map(value => ({ value: String(value) })) })) });
function fakeGoogle() {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), init });
    if (String(url).startsWith('https://oauth2.googleapis.com/token')) return new Response(JSON.stringify({ access_token: 'tok_1', expires_in: 3600 }));
    const b = JSON.parse(init.body), d = (b.dimensions || []).map(x => x.name).join();
    if (!d && b.metrics[0].name === 'customEvent:photos') return new Response(JSON.stringify(rep([[[], [30]]])));          // total photos added
    if (!d && b.metrics[0].name === 'sessions') return new Response(JSON.stringify(rep([[[], [5, 4]]])));                      // sessions with a photo_added
    const day = new Date(now + 5.5 * 3600000).toISOString().slice(0, 10).replace(/-/g, '');
    const out = { date: rep([[[day], [12, 9, 14, 30]]]), '': rep([[[], [12, 9, 14, 30, 0.61, 42.4, 3, 8, 20]]]),
      eventName: rep([[['page_view'], [12, 40]], [['photo_added'], [6, 9]], [['purchase'], [1, 1]], [['sign_up'], [2, 2]]]),
      'date,eventName': rep([[[day, 'photo_added'], [6]], [[day, 'sign_up'], [2]]]),
      sessionDefaultChannelGroup: rep([[['Direct'], [10, 8]], [['Organic Social'], [4, 4]]]), sessionSource: rep([[['chatgpt.com'], [3, 3]], [['perplexity'], [1, 1]]]), sessionSourceMedium: rep([[['(direct) / (none)'], [10, 8]]]),
      country: rep([[['India'], [11]]]), deviceCategory: rep([[['mobile'], [9]], [['desktop'], [3]]]), newVsReturning: rep([[['new'], [9, 10]], [['returning'], [3, 4]]]),
      'customEvent:look': rep([[['PROV'], [7, 4]], [['(not set)'], [1, 1]]]), 'customEvent:locked': rep([[['true'], [2]], [['false'], [5]]]), 'customEvent:control': rep([[['exposure'], [9, 3]]]), 'customEvent:format': rep([[['jpg'], [5]]]), 'customEvent:reason': rep([[['downloads'], [3, 2]]]) }[d];
    return new Response(JSON.stringify(out));
  };
  return { fetchImpl, calls };
};

test('ga: with no key the dashboard is told Google Analytics is not connected (nothing is fetched)', async () => {
  const { fetchImpl, calls } = fakeGoogle();
  assert.deepEqual(await gaOverview({}, 30, { fetchImpl, now }), { connected: false }); assert.equal(calls.length, 0);
  assert.equal((await gaOverview({ GA_SERVICE_ACCOUNT: 'not json', GA_PROPERTY_ID: '1' }, 30, { fetchImpl, now })).connected, false);
});

test('ga: signs a valid RS256 token for the service account and turns the reports into numbers', async () => {
  const { fetchImpl, calls } = fakeGoogle(), r = await gaOverview({ GA_SERVICE_ACCOUNT: SA, GA_PROPERTY_ID: '123' }, 7, { fetchImpl, now });
  const tokenCall = calls.find(c => c.url.startsWith('https://oauth2.googleapis.com/token')), assertion = new URLSearchParams(tokenCall.init.body.toString()).get('assertion');
  const [h, c, sig] = assertion.split('.'), claims = JSON.parse(Buffer.from(c, 'base64url'));
  assert.equal(claims.iss, 'dash@proj.iam.gserviceaccount.com'); assert.equal(claims.scope, 'https://www.googleapis.com/auth/analytics.readonly'); assert.equal(JSON.parse(Buffer.from(h, 'base64url')).alg, 'RS256');
  assert.equal(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', kp.publicKey, Buffer.from(sig, 'base64url'), new TextEncoder().encode(h + '.' + c)), true, 'the JWT is signed with the key from the secret');
  assert.ok(calls.filter(x => x.url.includes('/properties/123:runReport')).every(x => x.init.headers.authorization === 'Bearer tok_1'));
  assert.equal(r.connected, true); assert.equal(r.error, undefined);
  assert.deepEqual([r.totals.visitors, r.totals.newVisitors, r.totals.sessions, r.totals.engagementPct, r.totals.avgSessionSec, r.totals.dau, r.totals.wau, r.totals.mau], [12, 9, 14, 61, 42, 3, 8, 20]);
  assert.equal(r.series.length, 7); assert.equal(r.series[6].visitors, 12); assert.equal(r.series[0].visitors, 0); assert.deepEqual([r.series[6].uploaders, r.series[6].signups, r.series[6].buyers], [6, 2, 0]);
  assert.deepEqual([r.events.page_view.people, r.events.photo_added.people, r.events.purchase.people, r.events.sign_up.count, r.events.begin_checkout.people], [12, 6, 1, 2, 0]);
  assert.deepEqual(r.channels[0], { name: 'Direct', sessions: 10, visitors: 8 }); assert.equal(r.countries[0].name, 'India'); assert.equal(r.devices.length, 2); assert.equal(r.sources[0].name, '(direct) / (none)');
  assert.deepEqual(r.visitorType.map(v => v.name), ['new', 'returning']); assert.deepEqual(r.looks, [{ id: 'PROV', picks: 7, people: 4, saved: 7 }], '(not set) is dropped; saved comes from the photo_downloaded report');
  assert.deepEqual([r.usage.photosAdded, r.usage.photosAddedExact, r.usage.uploadSessions, r.usage.photosPerSession, r.usage.photosPerPerson, r.usage.lockedPicks, r.usage.openPicks], [30, true, 5, 6, 5, 2, 5]); assert.deepEqual(r.usage.controls, [{ name: 'exposure', uses: 9, people: 3 }]);
  assert.deepEqual(r.formats, [{ name: 'jpg', downloads: 5 }]); assert.deepEqual(r.aiReferrals, [{ name: 'chatgpt.com', sessions: 3, visitors: 3 }, { name: 'perplexity', sessions: 1, visitors: 1 }]); assert.deepEqual(r.paywallReasons, [{ name: 'downloads', shown: 3, people: 2 }]);
});

test('ga: a Google error is reported, not thrown, and the access token is cached between calls', async () => {
  const bad = async (url) => String(url).includes('oauth2') ? new Response('{}', { status: 400 }) : new Response('{}');
  const r = await gaOverview({ GA_SERVICE_ACCOUNT: SA.replace('dash@', 'other@'), GA_PROPERTY_ID: '1' }, 7, { fetchImpl: bad, now }); assert.equal(r.connected, true); assert.match(r.error, /refused/);
  let n = 0; const f = async () => { n++; return new Response(JSON.stringify({ access_token: 'x', expires_in: 3600 })); };
  const sa = JSON.parse(SA); sa.client_email = 'cache@x.iam.gserviceaccount.com'; await accessToken(sa, { fetchImpl: f, now }); await accessToken(sa, { fetchImpl: f, now: now + 1000 }); assert.equal(n, 1);
});

test('ga: a report that fails (for example an unregistered custom dimension) leaves the rest of the dashboard working', async () => {
  const { fetchImpl } = fakeGoogle();
  const f = async (url, init) => (init && init.body && String(init.body).includes('customEvent:look') ? new Response('{"error":{"message":"bad dim"}}', { status: 400 }) : fetchImpl(url, init));
  const r = await gaOverview({ GA_SERVICE_ACCOUNT: SA, GA_PROPERTY_ID: '123' }, 7, { fetchImpl: f, now }); assert.equal(r.error, undefined); assert.deepEqual(r.looks, []); assert.equal(r.totals.visitors, 12);
});

// ---------- Dodo statistics ----------
import { summarizeDodo, dodoOverview } from '../src/dodo-stats.js';
import { buildFunnels, adoption } from '../src/funnels.js';
const ENV = { PRODUCT_MONTHLY: 'pdt_m', PRODUCT_YEARLY: 'pdt_y', PRODUCT_LIFETIME: 'pdt_l' };
const iso = d => new Date(now - d * DAY).toISOString();
const pay = (id, daysAgo, amt, over = {}) => ({ payment_id: id, status: 'succeeded', total_amount: amt * 100, currency: 'INR', created_at: iso(daysAgo), charge_type: 'new', customer: { customer_id: 'c_' + id }, metadata: { plan: 'monthly' }, ...over });
const sub = (id, status, product, over = {}) => ({ subscription_id: id, status, product_id: product, created_at: iso(5), next_billing_date: new Date(now + 10 * DAY).toISOString(), cancel_at_next_billing_date: false, cancelled_at: null, ...over });

test('dodo: summarizeDodo adds up revenue, payment health, refunds, subscriptions, MRR and churn', () => {
  const d = summarizeDodo({
    payments: [pay('a', 0, 149), pay('b', 2, 1499, { metadata: { plan: 'monthly' }, subscription_id: 's2' }), pay('b2', 3, 149, { customer: { customer_id: 'c_b' }, charge_type: 'renewal' }), pay('f', 1, 149, { status: 'failed' }), pay('old', 90, 3499, { metadata: { plan: 'lifetime' } })],
    subs: [sub('s1', 'active', 'pdt_m'), sub('s2', 'active', 'pdt_y', { cancel_at_next_billing_date: true }), sub('s3', 'on_hold', 'pdt_m'), sub('s4', 'cancelled', 'pdt_m', { cancelled_at: iso(4) })],
    refunds: [{ refund_id: 'r1', created_at: iso(1), amount: 14900, status: 'succeeded' }], disputes: [{ created_at: iso(2) }, { created_at: iso(200) }],
  }, ENV, now, 30), t = d.totals;
  assert.deepEqual([t.revenue, t.revenueAll, t.payments, t.failed, t.successRatePct], [149 + 1499 + 149, 149 + 1499 + 149 + 3499, 3, 1, 75]);
  assert.deepEqual([t.refunds, t.refunded, t.disputes], [1, 149, 1]); assert.deepEqual([t.customers, t.customersPeriod, t.repeatCustomers], [3, 2, 1]);
  assert.deepEqual([t.activeSubs, t.cancelling, t.atRisk, t.churned, t.newSubs], [2, 1, 1, 1, 4]); assert.equal(t.mrr, Math.round(149 + 1499 / 12));
  assert.deepEqual([t.upcomingN, t.upcoming], [1, 149]); assert.deepEqual(d.kinds, { new: 2, renewal: 1, plan_change: 0, other: 0 }); assert.equal(d.byPlan.yearly, 1499);
  assert.equal(d.series.length, 30); assert.equal(d.series[29].revenue, 149); assert.deepEqual(d.subPlan, { monthly: 1, yearly: 1 });
});
test('dodo: no data, and a Dodo failure, are reported without throwing', async () => {
  assert.equal(summarizeDodo({ payments: [], subs: [], refunds: [], disputes: [] }, ENV, now, 7).totals.successRatePct, null);
  assert.deepEqual(await dodoOverview({}, 7), { connected: false });
  const boom = async () => { throw Object.assign(new Error('x'), { status: 502 }); };
  const r = await dodoOverview({ DODO_API_KEY: 'k' }, 7, now, boom); assert.equal(r.connected, true); assert.match(r.error, /502/);
  const ok = await dodoOverview({ DODO_API_KEY: 'k', ...ENV }, 7, now, async (e, path) => ({ items: path === '/payments' ? [pay('a', 0, 149)] : [], truncated: false })); assert.deepEqual([ok.counts.payments, ok.totals.revenue], [1, 149]);
});
test('funnels: built from analytics, server sign-ups and Dodo payments; absent sources are left out, nothing divides by zero', () => {
  const ga = { events: Object.fromEntries(['page_view', 'photo_added', 'photo_downloaded', 'paywall_shown', 'view_item_list', 'select_item', 'begin_checkout', 'purchase', 'install_clicked', 'app_installed', 'look_selected'].map((n, i) => [n, { people: 100 - i * 10, count: 1 }])) };
  const summary = { series: [{ signups: 3 }, { signups: 2 }] }, dodo = { totals: { customersPeriod: 4, customers: 6, activeSubs: 3, repeatCustomers: 1, cancelling: 1, churned: 0 } };
  const f = Object.fromEntries(buildFunnels({ ga, dodo, summary }).map(x => [x.id, x]));
  assert.deepEqual(f.journey.steps.map(s => [s.label, s.people, s.src]), [['Visited', 100, 'ga'], ['Added a photo', 90, 'ga'], ['Saved a photo', 80, 'ga'], ['Signed up', 5, 'server'], ['Paid', 4, 'dodo']]);
  assert.deepEqual(f.upgrade.steps.at(-1), { label: 'Paid', people: 4, src: 'dodo' }); assert.equal(f.subscribers.steps[1].people, 3); assert.ok(f.install);
  const only = buildFunnels({ ga: { connected: false }, dodo: null, summary }); assert.deepEqual(only.map(x => x.id), ['journey']); assert.deepEqual(only[0].steps.map(s => s.label), ['Signed up', 'Paid']);
  assert.equal(adoption({ connected: false }), null); assert.equal(adoption({ events: {} }).items[0].pct, null); assert.equal(adoption(ga).items[0].pct, 100 * 0 + Math.round((ga.events.look_selected.people / 90) * 1000) / 10);
});

import { mergeLooks, usageOf } from '../src/ga.js';
test('ga: film looks are merged and ranked from most to least used; usage falls back to upload counts without the Photos metric', () => {
  const l = mergeLooks([['VELV', 5, 3], ['PROV', 9, 4], ['(not set)', 1, 1]], [['PROV', 6, 3], ['KODA', 2, 1]]);
  assert.deepEqual(l.map(x => [x.id, x.picks, x.saved]), [['PROV', 9, 6], ['VELV', 5, 0], ['KODA', 0, 2]]);
  const ev = new Map([['photo_added', { people: 4, count: 6 }], ['photo_downloaded', { people: 2, count: 8 }]]);
  const u = usageOf(ev, null, [[3, 4]], null, null, null);
  assert.deepEqual([u.photosAdded, u.photosAddedExact, u.uploadBatches, u.photosPerSession, u.batchesPerSession, u.photosSaved, u.savedPerPerson, u.lockedPicks], [null, false, 6, null, 2, 8, 4, 0]);
});

test('ga: reports without dimensions (Google leaves dimensionValues out) and empty reports do not crash the reader', async () => {
  const noDims = (rows) => ({ rows: rows.map(m => ({ metricValues: m.map(value => ({ value: String(value) })) })) });      // the real shape of a metrics-only report
  const { fetchImpl } = fakeGoogle();
  const f = async (url, init) => {
    if (init && init.body && !String(url).includes('oauth2')) { const b = JSON.parse(init.body), d = (b.dimensions || []).map(x => x.name).join(); if (!d && b.metrics[0].name === 'customEvent:photos') return new Response(JSON.stringify(noDims([[30]]))); if (!d && b.metrics[0].name === 'sessions') return new Response(JSON.stringify(noDims([[5, 4]]))); if (b.dimensions && b.dimensions[0].name === 'customEvent:control') return new Response('{}'); }
    return fetchImpl(url, init);
  };
  const r = await gaOverview({ GA_SERVICE_ACCOUNT: SA, GA_PROPERTY_ID: '123' }, 7, { fetchImpl: f, now });
  assert.equal(r.error, undefined); assert.deepEqual([r.usage.photosAdded, r.usage.uploadSessions, r.usage.photosPerSession], [30, 5, 6]); assert.deepEqual(r.usage.controls, []);
});

import { effective, newRecord } from '../src/entitlement.js';
test('comp: a complimentary plan gives that plan until its end date, then Free; Lifetime still wins; it is never a renewal', () => {
  const rec = { ...newRecord(), comp: { plan: 'yearly', until: now + 30 * DAY, at: now } };
  assert.deepEqual(effective(rec, now), { plan: 'yearly', renewsAt: now + 30 * DAY, canceled: false, status: 'comp' });
  assert.equal(effective(rec, now + 31 * DAY).plan, 'free');
  assert.equal(effective({ ...rec, lifetime: { paymentId: 'p', at: now } }, now).plan, 'lifetime');
  assert.equal(effective({ ...rec, comp: { plan: 'enterprise', until: now + DAY } }, now).plan, 'free', 'only monthly and yearly can be given');
  assert.equal(effective({ ...rec, comp: { plan: 'yearly', until: 'x' } }, now).plan, 'free');
});
test('comp: complimentary accounts show in the plan split but are not paying customers, MRR or revenue', () => {
  const s = summarize([u('a', 1, { p: 'yearly', c: 1 }), u('b', 1, { p: 'yearly', v: 1499 }), u('c', 1)], now, 30);
  assert.deepEqual([s.plans.yearly, s.totals.paying, s.totals.comped, s.totals.mrr, s.totals.revenue], [2, 1, 1, Math.round(1499 / 12), 1499]);
  assert.equal(s.recent.find(r => r.id === 'a').comp, true);
});

test('day pass: Pro for 24 hours from the payment, then Free; a subscription, Lifetime or a complimentary plan always wins; it never renews', () => {
  const rec = { ...newRecord(), pass: { paymentId: 'pay_1', at: now, until: now + DAY } };
  assert.deepEqual(effective(rec, now + 1000), { plan: 'day', renewsAt: now + DAY, canceled: false, status: 'pass' });
  assert.equal(effective(rec, now + DAY).plan, 'free'); assert.equal(effective(rec, now + 2 * DAY).plan, 'free');
  assert.equal(effective({ ...rec, lifetime: { paymentId: 'p', at: now } }, now + 1000).plan, 'lifetime');
  assert.equal(effective({ ...rec, sub: { id: 's', plan: 'yearly', status: 'active', nextBillingDate: now + 9 * DAY, cancelAtPeriodEnd: false } }, now + 1000).plan, 'yearly');
  assert.equal(effective({ ...rec, comp: { plan: 'monthly', until: now + 5 * DAY } }, now + 1000).plan, 'monthly');
  assert.equal(effective({ ...rec, pass: { paymentId: 'x', at: now, until: 'soon' } }, now + 1000).plan, 'free');
});
test('day pass: the dashboard counts a running pass in the plan split but not as a paying subscriber; an expired one is Free', () => {
  const s = summarize([u('a', 1, { p: 'day', x: now + 3600000, v: 79 }), u('b', 1, { p: 'day', x: now - 3600000, v: 79 }), u('c', 1, { p: 'monthly', v: 149 })], now, 30);
  assert.deepEqual([s.plans.day, s.plans.free, s.plans.monthly, s.totals.paying, s.totals.revenue, s.totals.mrr], [1, 1, 1, 1, 307, 149]);
});
test('day pass: the product is found by its Dodo product id, and by its name when ids belong to the other mode', () => {
  const env = { ...ENV, PRODUCT_DAY: 'pdt_d' };
  const d = summarizeDodo({ payments: [pay('p1', 0, 79, { metadata: { plan: 'day' } })], subs: [], refunds: [], disputes: [] }, env, now, 7); assert.equal(d.byPlan.day, 79);
});

import { AI_SOURCE_RE } from '../src/ga.js';
test('ga: the AI-referral filter matches the assistants people use and not ordinary sources', () => {
  const re = new RegExp(AI_SOURCE_RE, 'i');
  for (const hit of ['chatgpt.com', 'chat.openai.com', 'perplexity.ai', 'perplexity', 'claude.ai', 'gemini.google.com', 'copilot.microsoft.com', 'you.com', 'phind.com', 'meta.ai']) assert.ok(re.test(hit), hit);
  for (const miss of ['google', 'bing', 'twitter.com', 't.co', 'instagram', '(direct)', 'duckduckgo.com', 'reddit.com']) assert.ok(!re.test(miss), miss);
});
