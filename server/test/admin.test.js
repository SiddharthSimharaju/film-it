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
  assert.deepEqual(s.plans, { free: 3, monthly: 1, yearly: 1, lifetime: 1 });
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
  assert.deepEqual(userRow('1', { e: 'a@b.test', n: 'A', j: 1, l: 2, p: 'yearly', s: 'active', v: 1499 }), { id: '1', email: 'a@b.test', name: 'A', joined: 1, lastSignIn: 2, plan: 'yearly', status: 'active', paid: 1499 });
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
    const day = new Date(now + 5.5 * 3600000).toISOString().slice(0, 10).replace(/-/g, '');
    const out = { date: rep([[[day], [12, 9, 14, 30]]]), '': rep([[[], [12, 9, 14, 30, 0.61, 42.4]]]), eventName: rep([[['page_view'], [12, 40]], [['photo_added'], [6, 9]], [['purchase'], [1, 1]], [['sign_up'], [2, 2]]]),
      sessionDefaultChannelGroup: rep([[['Direct'], [10, 8]], [['Organic Social'], [4, 4]]]), country: rep([[['India'], [11]]]), deviceCategory: rep([[['mobile'], [9]], [['desktop'], [3]]]) }[d];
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
  assert.deepEqual([r.totals.visitors, r.totals.newVisitors, r.totals.sessions, r.totals.engagementPct, r.totals.avgSessionSec], [12, 9, 14, 61, 42]);
  assert.equal(r.series.length, 7); assert.equal(r.series[6].visitors, 12); assert.equal(r.series[0].visitors, 0);
  assert.deepEqual(r.funnel.map(f => f.people), [12, 6, 0, 0, 0, 0, 1]); assert.equal(r.events.sign_up, 2);
  assert.deepEqual(r.channels[0], { name: 'Direct', sessions: 10, visitors: 8 }); assert.equal(r.countries[0].name, 'India'); assert.equal(r.devices.length, 2);
});

test('ga: a Google error is reported, not thrown, and the access token is cached between calls', async () => {
  const bad = async (url) => String(url).includes('oauth2') ? new Response('{}', { status: 400 }) : new Response('{}');
  const r = await gaOverview({ GA_SERVICE_ACCOUNT: SA.replace('dash@', 'other@'), GA_PROPERTY_ID: '1' }, 7, { fetchImpl: bad, now }); assert.equal(r.connected, true); assert.match(r.error, /refused/);
  let n = 0; const f = async () => { n++; return new Response(JSON.stringify({ access_token: 'x', expires_in: 3600 })); };
  const sa = JSON.parse(SA); sa.client_email = 'cache@x.iam.gserviceaccount.com'; await accessToken(sa, { fetchImpl: f, now }); await accessToken(sa, { fetchImpl: f, now: now + 1000 }); assert.equal(n, 1);
});
