// Reads Filmroom's traffic from the Google Analytics Data API for the owner dashboard (read-only).
// It signs in as a service account (GA_SERVICE_ACCOUNT, a Worker secret: the JSON key) that has been given Viewer access to the property.
// Nothing here is shown to visitors, and with no key set the dashboard simply says Google Analytics is not connected.
import { istDay } from './entitlement.js';

const TOKEN_URL = 'https://oauth2.googleapis.com/token', DATA = 'https://analyticsdata.googleapis.com/v1beta';
const DAY = 86400000;
const enc = s => new TextEncoder().encode(s);
const b64u = v => btoa(String.fromCharCode(...(typeof v === 'string' ? enc(v) : v))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const pemToDer = pem => Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), c => c.charCodeAt(0));

/** Every event the dashboard reads, so one query returns them all. People = active users who did it at least once; count = how many times. */
export const EVENTS = [
  'page_view', 'photo_added', 'photo_downloaded', 'download_image', 'download_all', 'sign_up', 'paywall_shown', 'view_item_list', 'select_item', 'begin_checkout', 'purchase',
  'look_selected', 'crop_applied', 'adjustment_used', 'apply_look_to_all', 'compare_before_after', 'upload_rejected', 'install_clicked', 'app_installed',
  'checkout_returned', 'plan_change', 'subscription_started', 'subscription_renewed', 'subscription_churned', 'refund',
];
let cached = { tok: null, exp: 0, who: '' };
/** OAuth access token for the service account (a signed JWT exchanged at Google). Cached until shortly before it expires. */
export async function accessToken(sa, { fetchImpl = fetch, now = Date.now() } = {}) {
  if (cached.tok && cached.who === sa.client_email && cached.exp - 60000 > now) return cached.tok;
  const iat = Math.floor(now / 1000);
  const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' })), claims = b64u(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/analytics.readonly', aud: TOKEN_URL, iat, exp: iat + 3600 }));
  const key = await crypto.subtle.importKey('pkcs8', pemToDer(sa.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc(`${head}.${claims}`)));
  const r = await fetchImpl(TOKEN_URL, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claims}.${b64u(sig)}` }) });
  if (!r.ok) { const e = await r.json().catch(() => ({})); throw new Error('Google refused the service account key (' + r.status + (e.error_description ? ': ' + e.error_description : e.error ? ': ' + e.error : '') + ')'); }
  const j = await r.json(); cached = { tok: j.access_token, exp: now + (j.expires_in || 3600) * 1000, who: sa.client_email }; return cached.tok;
}

const rowsOf = rep => (rep.rows || []).map(r => [...(r.dimensionValues || []).map(d => d.value), ...(r.metricValues || []).map(m => Number(m.value))]);   // [dimension values..., metric values...]
const isoDay = s => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}`;

/** Sessions whose source is an AI assistant or AI search product (ChatGPT adds utm_source=chatgpt.com to the links it shows). */
export const AI_SOURCE_RE = 'chatgpt|openai|perplexity|claude\\.ai|anthropic|gemini|bard|copilot|you\\.com|phind|deepseek|grok|meta\\.ai|poe\\.com|kagi|duckassist|mistral|qwen';
const clean = rows => (rows || []).filter(r => r[0] && r[0] !== '(not set)');
/** Per film look: times picked, people who picked it, times a photo was saved with it. Sorted most to least used. */
export function mergeLooks(picked, saved) {
  const by = new Map();
  for (const r of clean(picked)) by.set(r[0], { id: r[0], picks: r[1], people: r[2], saved: 0 });
  for (const r of clean(saved)) { const x = by.get(r[0]) || { id: r[0], picks: 0, people: 0, saved: 0 }; x.saved = r[1]; by.set(r[0], x); }
  return [...by.values()].sort((a, b) => b.picks - a.picks || b.saved - a.saved);
}
/** Photos and sessions, from the events and the optional Photos custom metric. */
export function usageOf(ev, photosRows, sessRows, lockedRows, rejectRows, controlRows) {
  const e = n => (ev.get(n) || { people: 0, count: 0 }), exact = !!(photosRows && photosRows[0] && photosRows[0][0] > 0);
  const added = exact ? photosRows[0][0] : null, batches = e('photo_added').count, sess = sessRows && sessRows[0] ? sessRows[0][0] : null, uploaders = e('photo_added').people;
  const lk = Object.fromEntries((lockedRows || []).map(r => [String(r[0]).toLowerCase(), r[1]]));
  return {
    photosAdded: added, photosAddedExact: exact, uploadBatches: batches, uploadSessions: sess, uploaders,
    photosPerSession: exact && sess ? Math.round((added / sess) * 10) / 10 : null, batchesPerSession: sess ? Math.round((batches / sess) * 10) / 10 : null,
    photosPerPerson: exact && uploaders ? Math.round((added / uploaders) * 10) / 10 : null, photosPerBatch: exact && batches ? Math.round((added / batches) * 10) / 10 : null,
    photosSaved: e('photo_downloaded').count, savedPerPerson: e('photo_downloaded').people ? Math.round((e('photo_downloaded').count / e('photo_downloaded').people) * 10) / 10 : null,
    lockedPicks: lk.true || 0, openPicks: lk.false || 0,
    rejects: clean(rejectRows).map(r => ({ name: r[0], count: r[1] })), controls: clean(controlRows).map(r => ({ name: r[0], uses: r[1], people: r[2] })),
  };
}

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
    const M = n => ({ name: n }), top = (metric, limit) => ({ orderBys: [{ metric: { metricName: metric }, desc: true }], limit });
    const evFilter = values => ({ filter: { fieldName: 'eventName', inListFilter: { values } } });
    const soft = p => p.catch(() => null);                      // a report that fails (for example a custom dimension that is not registered) must not hide the rest
    const [daily, totals, events, dailyEv, channels, sources, countries, devices, visitorType, looks, formats, reasons, looksSaved, lockedPicks, rejects, controls, photosSum, uploadSessions, aiRef] = await Promise.all([
      run({ dimensions: [M('date')], metrics: ['activeUsers', 'newUsers', 'sessions', 'screenPageViews'].map(M), orderBys: [{ dimension: { dimensionName: 'date' } }] }),
      run({ metrics: ['activeUsers', 'newUsers', 'sessions', 'screenPageViews', 'engagementRate', 'averageSessionDuration', 'active1DayUsers', 'active7DayUsers', 'active28DayUsers'].map(M) }),
      run({ dimensions: [M('eventName')], metrics: [M('activeUsers'), M('eventCount')], dimensionFilter: evFilter(EVENTS), limit: 100 }),
      run({ dimensions: [M('date'), M('eventName')], metrics: [M('activeUsers')], dimensionFilter: evFilter(['photo_added', 'photo_downloaded', 'sign_up', 'purchase']), limit: 1000 }),
      run({ dimensions: [M('sessionDefaultChannelGroup')], metrics: ['sessions', 'activeUsers'].map(M), ...top('sessions', 8) }),
      soft(run({ dimensions: [M('sessionSourceMedium')], metrics: ['sessions', 'activeUsers'].map(M), ...top('sessions', 10) })),
      run({ dimensions: [M('country')], metrics: [M('activeUsers')], ...top('activeUsers', 8) }),
      run({ dimensions: [M('deviceCategory')], metrics: [M('activeUsers')], ...top('activeUsers', 5) }),
      soft(run({ dimensions: [M('newVsReturning')], metrics: ['activeUsers', 'sessions'].map(M) })),
      soft(run({ dimensions: [M('customEvent:look')], metrics: [M('eventCount'), M('activeUsers')], dimensionFilter: evFilter(['look_selected']), ...top('eventCount', 10) })),
      soft(run({ dimensions: [M('customEvent:format')], metrics: [M('eventCount')], dimensionFilter: evFilter(['photo_downloaded']), ...top('eventCount', 6) })),
      soft(run({ dimensions: [M('customEvent:reason')], metrics: [M('eventCount'), M('activeUsers')], dimensionFilter: evFilter(['paywall_shown']), ...top('eventCount', 8) })),
      soft(run({ dimensions: [M('customEvent:look')], metrics: [M('eventCount'), M('activeUsers')], dimensionFilter: evFilter(['photo_downloaded']), ...top('eventCount', 40) })),
      soft(run({ dimensions: [M('customEvent:locked')], metrics: [M('eventCount')], dimensionFilter: evFilter(['look_selected']) })),
      soft(run({ dimensions: [M('customEvent:reason')], metrics: [M('eventCount')], dimensionFilter: evFilter(['upload_rejected']), ...top('eventCount', 8) })),
      soft(run({ dimensions: [M('customEvent:control')], metrics: [M('eventCount'), M('activeUsers')], dimensionFilter: evFilter(['adjustment_used']), ...top('eventCount', 10) })),
      soft(run({ metrics: [M('customEvent:photos')], dimensionFilter: evFilter(['photo_added']) })),           // needs the Photos custom metric (ga-setup.py); without it the dashboard counts upload actions instead
      soft(run({ metrics: [M('sessions'), M('activeUsers')], dimensionFilter: evFilter(['photo_added']) })),
      soft(run({ dimensions: [M('sessionSource')], metrics: ['sessions', 'activeUsers'].map(M), dimensionFilter: { filter: { fieldName: 'sessionSource', stringFilter: { matchType: 'PARTIAL_REGEXP', value: AI_SOURCE_RE, caseSensitive: false } } }, ...top('sessions', 15) })),
    ]);
    const byDay = new Map(rowsOf(daily).map(r => [isoDay(r[0]), { visitors: r[1], newVisitors: r[2], sessions: r[3], views: r[4] }]));
    const evDay = new Map(); for (const r of rowsOf(dailyEv)) { const k = isoDay(r[0]); (evDay.get(k) || evDay.set(k, {}).get(k))[r[1]] = r[2]; }
    const series = []; for (let i = days - 1; i >= 0; i--) {
      const day = istDay(now - i * DAY), e = evDay.get(day) || {};
      series.push({ day, ...(byDay.get(day) || { visitors: 0, newVisitors: 0, sessions: 0, views: 0 }), uploaders: e.photo_added || 0, downloaders: e.photo_downloaded || 0, signups: e.sign_up || 0, buyers: e.purchase || 0 });
    }
    const t = (totals.rows && totals.rows[0] && totals.rows[0].metricValues.map(m => Number(m.value))) || [];
    const ev = new Map(rowsOf(events).map(r => [r[0], { people: r[1], count: r[2] }]));
    const rows = rep => (rep ? rowsOf(rep) : null);
    return {
      connected: true,
      totals: { visitors: t[0] || 0, newVisitors: t[1] || 0, sessions: t[2] || 0, views: t[3] || 0, engagementPct: Math.round((t[4] || 0) * 1000) / 10, avgSessionSec: Math.round(t[5] || 0), dau: t[6] || 0, wau: t[7] || 0, mau: t[8] || 0 },
      series,
      events: Object.fromEntries(EVENTS.map(n => { const e = ev.get(n) || { people: 0, count: 0 }; return [n, e]; })),
      channels: rowsOf(channels).map(r => ({ name: r[0] || '(none)', sessions: r[1], visitors: r[2] })),
      sources: (rows(sources) || []).map(r => ({ name: r[0] || '(none)', sessions: r[1], visitors: r[2] })),
      countries: rowsOf(countries).map(r => ({ name: r[0] || '(unknown)', visitors: r[1] })),
      devices: rowsOf(devices).map(r => ({ name: r[0] || '(unknown)', visitors: r[1] })),
      visitorType: (rows(visitorType) || []).map(r => ({ name: r[0], visitors: r[1], sessions: r[2] })),
      looks: mergeLooks(rows(looks), rows(looksSaved)),
      formats: clean(rows(formats)).map(r => ({ name: r[0], downloads: r[1] })),
      aiReferrals: (rows(aiRef) || []).map(r => ({ name: r[0], sessions: r[1], visitors: r[2] })),
      usage: usageOf(ev, rows(photosSum), rows(uploadSessions), rows(lockedPicks), rows(rejects), rows(controls)),
      paywallReasons: (rows(reasons) || []).filter(r => r[0] && r[0] !== '(not set)').map(r => ({ name: r[0], shown: r[1], people: r[2] })),
    };
  } catch (e) { return { connected: true, error: String(e && e.message || e).slice(0, 300) }; }
}
