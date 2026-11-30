// Reads Filmroom's traffic from the Google Analytics Data API for the owner dashboard (read-only).
// It signs in as a service account (GA_SERVICE_ACCOUNT, a Worker secret: the JSON key) that has been given Viewer access to the property.
// Nothing here is shown to visitors, and with no key set the dashboard simply says Google Analytics is not connected.
import { istDay } from './entitlement.js';

const TOKEN_URL = 'https://oauth2.googleapis.com/token', DATA = 'https://analyticsdata.googleapis.com/v1beta';
const DAY = 86400000;
const enc = s => new TextEncoder().encode(s);
const b64u = v => btoa(String.fromCharCode(...(typeof v === 'string' ? enc(v) : v))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const pemToDer = pem => Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), c => c.charCodeAt(0));

/** The funnel, in order. Counts are people (active users) who did the thing at least once. */
export const FUNNEL = [
  ['page_view', 'Visited'], ['photo_added', 'Added a photo'], ['photo_downloaded', 'Saved a photo'], ['paywall_shown', 'Hit a limit'],
  ['view_item_list', 'Viewed plans'], ['begin_checkout', 'Started checkout'], ['purchase', 'Paid'],
];
const EXTRA_EVENTS = ['sign_up', 'subscription_started', 'subscription_renewed', 'subscription_churned', 'refund'];

let cached = { tok: null, exp: 0, who: '' };
/** OAuth access token for the service account (a signed JWT exchanged at Google). Cached until shortly before it expires. */
export async function accessToken(sa, { fetchImpl = fetch, now = Date.now() } = {}) {
  if (cached.tok && cached.who === sa.client_email && cached.exp - 60000 > now) return cached.tok;
  const iat = Math.floor(now / 1000);
  const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' })), claims = b64u(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/analytics.readonly', aud: TOKEN_URL, iat, exp: iat + 3600 }));
  const key = await crypto.subtle.importKey('pkcs8', pemToDer(sa.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc(`${head}.${claims}`)));
  const r = await fetchImpl(TOKEN_URL, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claims}.${b64u(sig)}` }) });
  if (!r.ok) throw new Error('Google refused the service account key (' + r.status + ')');
  const j = await r.json(); cached = { tok: j.access_token, exp: now + (j.expires_in || 3600) * 1000, who: sa.client_email }; return cached.tok;
}

const rowsOf = rep => (rep.rows || []).map(r => [...r.dimensionValues.map(d => d.value), ...r.metricValues.map(m => Number(m.value))]);   // [dimension values..., metric values...]
const isoDay = s => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}`;

/** @returns {Promise<{connected:boolean, error?:string, ...}>} never throws */
export async function gaOverview(env, days = 30, { fetchImpl = fetch, now = Date.now() } = {}) {
  if (!env.GA_SERVICE_ACCOUNT || !env.GA_PROPERTY_ID) return { connected: false };
  let sa; try { sa = JSON.parse(env.GA_SERVICE_ACCOUNT); if (!sa.client_email || !sa.private_key) throw 0; } catch { return { connected: false, error: 'GA_SERVICE_ACCOUNT is not a valid service account key.' }; }
  try {
    const tok = await accessToken(sa, { fetchImpl, now });
    const range = [{ startDate: `${days - 1}daysAgo`, endDate: 'today' }];
    const run = body => fetchImpl(`${DATA}/properties/${encodeURIComponent(env.GA_PROPERTY_ID)}:runReport`, {
      method: 'POST', headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json' }, body: JSON.stringify({ dateRanges: range, ...body }),
    }).then(async r => { if (!r.ok) { const e = await r.json().catch(() => ({})); throw new Error((e.error && e.error.message) || 'Google Analytics said ' + r.status); } return r.json(); });
    const names = [...FUNNEL.map(f => f[0]), ...EXTRA_EVENTS], M = n => ({ name: n });
    const [daily, totals, events, channels, countries, devices] = await Promise.all([
      run({ dimensions: [M('date')], metrics: ['activeUsers', 'newUsers', 'sessions', 'screenPageViews'].map(M), orderBys: [{ dimension: { dimensionName: 'date' } }] }),
      run({ metrics: ['activeUsers', 'newUsers', 'sessions', 'screenPageViews', 'engagementRate', 'averageSessionDuration'].map(M) }),
      run({ dimensions: [M('eventName')], metrics: [M('activeUsers'), M('eventCount')], dimensionFilter: { filter: { fieldName: 'eventName', inListFilter: { values: names } } } }),
      run({ dimensions: [M('sessionDefaultChannelGroup')], metrics: ['sessions', 'activeUsers'].map(M), orderBys: [{ metric: { metricName: 'sessions' }, desc: true }], limit: 8 }),
      run({ dimensions: [M('country')], metrics: [M('activeUsers')], orderBys: [{ metric: { metricName: 'activeUsers' }, desc: true }], limit: 8 }),
      run({ dimensions: [M('deviceCategory')], metrics: [M('activeUsers')], orderBys: [{ metric: { metricName: 'activeUsers' }, desc: true }] }),
    ]);
    const byDay = new Map(rowsOf(daily).map(r => [isoDay(r[0]), { visitors: r[1], newVisitors: r[2], sessions: r[3], views: r[4] }]));
    const series = []; for (let i = days - 1; i >= 0; i--) { const day = istDay(now - i * DAY); series.push({ day, ...(byDay.get(day) || { visitors: 0, newVisitors: 0, sessions: 0, views: 0 }) }); }
    const t = (totals.rows && totals.rows[0] && totals.rows[0].metricValues.map(m => Number(m.value))) || [0, 0, 0, 0, 0, 0];
    const ev = new Map(rowsOf(events).map(r => [r[0], { people: r[1], count: r[2] }])), people = n => (ev.get(n) || { people: 0 }).people;
    return {
      connected: true,
      totals: { visitors: t[0], newVisitors: t[1], sessions: t[2], views: t[3], engagementPct: Math.round(t[4] * 1000) / 10, avgSessionSec: Math.round(t[5]) },
      series,
      funnel: FUNNEL.map(([name, label]) => ({ name, label, people: people(name) })),
      events: Object.fromEntries(EXTRA_EVENTS.map(n => [n, people(n)])),
      channels: rowsOf(channels).map(r => ({ name: r[0] || '(none)', sessions: r[1], visitors: r[2] })),
      countries: rowsOf(countries).map(r => ({ name: r[0] || '(unknown)', visitors: r[1] })),
      devices: rowsOf(devices).map(r => ({ name: r[0] || '(unknown)', visitors: r[1] })),
    };
  } catch (e) { return { connected: true, error: String(e && e.message || e).slice(0, 300) }; }
}
