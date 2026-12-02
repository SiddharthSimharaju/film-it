// Owner-only dashboard logic. Pure functions (no I/O), unit-tested in test/admin.test.js.
//
// The user registry: one KV key per account (`usr:<id>`), with the facts the dashboard needs kept in the key's METADATA, so a single
// list call returns everyone without opening every account. Fields: e email, n name, j joined (ms), l last sign-in (ms), p plan, s status, v paid so far (INR).
import { istDay } from './entitlement.js';

const DAY = 86400000;
export const PRICE = { monthly: 149, yearly: 1499, lifetime: 3499, day: 79 };   // INR incl. GST: keep in step with the README table

/** The only people who can open the dashboard: ADMIN_EMAILS, a comma-separated Worker secret. Empty or missing means nobody. */
export const adminEmails = env => new Set(String(env.ADMIN_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean));
export const isAdminEmail = (env, email) => typeof email === 'string' && adminEmails(env).has(email.trim().toLowerCase());

/** Registry metadata for one account, from its public view. `old` keeps the last sign-in when this refresh is not a sign-in. */
export function userMeta(view, old, signedIn, now, paid) {
  const p = view.profile || {};
  return {
    e: String(p.email || '').slice(0, 200), n: String(p.name || '').slice(0, 100),
    j: view.joined || now, l: signedIn ? now : (old && old.l) || view.joined || now,
    p: view.plan || 'free', s: view.status || 'none', v: Math.round((Number(paid) || 0) * 100) / 100, ...(view.comp ? { c: 1 } : {}), ...(view.plan === 'day' ? { x: view.renewsAt } : {}),
  };
}

/** Rows for the people table and the CSV. */
export const userRow = (id, m) => ({ id, email: m.e || '', name: m.n || '', joined: m.j || null, lastSignIn: m.l || null, plan: m.p || 'free', status: m.s || 'none', paid: m.v || 0, comp: !!m.c });

const pct = (a, b) => (b > 0 ? Math.round(((a - b) / b) * 1000) / 10 : null);

/** Headline numbers and the sign-ups-per-day series. `users` = [{id, e, n, j, l, p, s, v}]. Days are India days, like the rest of the app. */
export function summarize(users, now = Date.now(), days = 30) {
  days = Math.min(365, Math.max(1, Math.floor(days) || 30));
  const plans = { free: 0, monthly: 0, yearly: 0, lifetime: 0, day: 0 }, perDay = new Map();
  let comped = 0, revenue = 0, new1 = 0, new7 = 0, prev7 = 0, new30 = 0, active7 = 0, active30 = 0;
  const today = istDay(now);
  for (const u of users) {
    const live = u.p === 'day' ? (u.x > now ? 'day' : 'free') : u.p;                       // a Day Pass only counts while it is running
    plans[Object.hasOwn(plans, live) ? live : 'free']++; if (u.c) comped++;                  // a complimentary plan shows in the plan split but is not a paying customer
    revenue += u.v || 0;
    const age = now - (u.j || 0), seen = now - (u.l || 0), d = istDay(u.j || 0);
    perDay.set(d, (perDay.get(d) || 0) + 1);
    if (d === today) new1++;
    if (age < 7 * DAY) new7++; else if (age < 14 * DAY) prev7++;
    if (age < 30 * DAY) new30++;
    if (seen < 7 * DAY) active7++;
    if (seen < 30 * DAY) active30++;
  }
  const first = istDay(now - (days - 1) * DAY);
  let running = 0; for (const [d, n] of perDay) if (d < first) running += n;            // everyone who joined before the chart starts
  const series = [];
  for (let i = days - 1; i >= 0; i--) { const day = istDay(now - i * DAY), n = perDay.get(day) || 0; running += n; series.push({ day, signups: n, total: running }); }
  const paying = plans.monthly + plans.yearly + plans.lifetime - comped,         // a Day Pass is not a subscriber: its money shows in revenue, not in "paying now"
 paidPlans = (k) => users.filter(u => u.p === k && !u.c).length;
  return {
    totals: {
      users: users.length, paying, comped, conversionPct: users.length ? Math.round((paying / users.length) * 1000) / 10 : 0,
      mrr: Math.round(paidPlans('monthly') * PRICE.monthly + (paidPlans('yearly') * PRICE.yearly) / 12), revenue: Math.round(revenue * 100) / 100,
      newToday: new1, new7, new30, weekOverWeekPct: pct(new7, prev7), active7, active30,
    },
    plans, series,
    recent: [...users].sort((a, b) => (b.j || 0) - (a.j || 0)).slice(0, 8).map(u => userRow(u.id, u)),
  };
}
