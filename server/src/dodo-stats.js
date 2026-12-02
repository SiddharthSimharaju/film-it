// Payment, subscription, refund and dispute numbers for the owner dashboard, read straight from Dodo Payments on every refresh.
// `summarizeDodo` is pure (unit-tested); `dodoOverview` only fetches. Money is in rupees (Dodo reports the smallest unit).
import { listAll } from './dodo.js';
import { planForProduct } from './plans.js';
import { istDay } from './entitlement.js';
import { PRICE } from './admin.js';

const DAY = 86400000, ms = v => { const t = v ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : 0; };
const rupees = v => Math.round(Number(v || 0)) / 100;
const FAILED = new Set(['failed', 'cancelled', 'requires_payment_method']);

/** @param {{payments:object[], subs:object[], refunds:object[], disputes:object[]}} d  raw list items from Dodo */
export function summarizeDodo(d, env, now = Date.now(), days = 30) {
  const since = now - days * DAY, start = istDay(now - (days - 1) * DAY);
  const byName = n => (/day pass/i.test(n || '') ? 'day' : /lifetime/i.test(n || '') ? 'lifetime' : /year|annual/i.test(n || '') ? 'yearly' : /month/i.test(n || '') ? 'monthly' : null);
  const planOf = o => planForProduct(env, o.product_id) || byName(o.product_name) || (o.metadata && o.metadata.plan) || 'other';
  const byDay = new Map(), kinds = { new: 0, renewal: 0, plan_change: 0, other: 0 }, byPlan = {};
  let revAll = 0, rev = 0, ok = 0, failed = 0, refundedAmt = 0, payers = new Set(), payersPeriod = new Set(), orders = 0;
  const renewed = new Set(), planBySub = new Map(d.subs.map(s => [s.subscription_id, planOf(s)]));     // a plan switch keeps the first checkout's metadata, so the subscription's own product is the truth
  for (const p of d.payments) {
    const at = ms(p.created_at), inWin = at >= since, cid = p.customer && p.customer.customer_id;
    if (p.status === 'succeeded') {
      const amt = rupees(p.total_amount); revAll += amt; if (cid) { payers.add(cid); if (p.charge_type === 'renewal') renewed.add(cid); }
      if (inWin) {
        rev += amt; ok++; orders++; if (cid) payersPeriod.add(cid);
        const day = istDay(at), row = byDay.get(day) || { revenue: 0, payments: 0 }; row.revenue += amt; row.payments++; byDay.set(day, row);
        const k = p.charge_type === 'new' ? 'new' : p.charge_type === 'renewal' ? 'renewal' : p.charge_type === 'plan_change' ? 'plan_change' : 'other'; kinds[k]++;
        const plan = planBySub.get(p.subscription_id) || (p.metadata && p.metadata.plan) || 'other'; byPlan[plan] = (byPlan[plan] || 0) + amt;
      }
    } else if (inWin && FAILED.has(p.status)) failed++;
  }
  const series = []; for (let i = days - 1; i >= 0; i--) { const day = istDay(now - i * DAY), r = byDay.get(day) || { revenue: 0, payments: 0 }; series.push({ day, revenue: Math.round(r.revenue * 100) / 100, payments: r.payments }); }
  const refundsInWin = d.refunds.filter(r => ms(r.created_at) >= since && (r.status === 'succeeded' || !r.status));
  for (const r of refundsInWin) refundedAmt += rupees(r.amount);
  const statuses = {}, subPlan = { monthly: 0, yearly: 0 }; let mrr = 0, cancelling = 0, churned = 0, newSubs = 0, atRisk = 0, upcoming = 0, upcomingN = 0;
  for (const s of d.subs) {
    statuses[s.status] = (statuses[s.status] || 0) + 1;
    const plan = planOf(s);
    if (s.status === 'active') {
      if (plan === 'monthly') { subPlan.monthly++; mrr += PRICE.monthly; } else if (plan === 'yearly') { subPlan.yearly++; mrr += PRICE.yearly / 12; }
      if (s.cancel_at_next_billing_date) cancelling++;
      const nb = ms(s.next_billing_date); if (nb && nb - now < 30 * DAY && nb > now && !s.cancel_at_next_billing_date) { upcomingN++; upcoming += PRICE[plan] || 0; }
    }
    if (s.status === 'on_hold' || s.status === 'past_due') atRisk++;
    if (ms(s.cancelled_at) >= since) churned++;
    if (ms(s.created_at) >= since) newSubs++;
  }
  const repeat = renewed.size;
  return {
    totals: {
      revenue: Math.round(rev * 100) / 100, revenueAll: Math.round(revAll * 100) / 100, payments: ok, failed,
      successRatePct: ok + failed ? Math.round((ok / (ok + failed)) * 1000) / 10 : null, avgOrder: orders ? Math.round((rev / orders) * 100) / 100 : 0,
      refunds: refundsInWin.length, refunded: Math.round(refundedAmt * 100) / 100,
      disputes: d.disputes.filter(x => ms(x.created_at) >= since).length, customers: payers.size, customersPeriod: payersPeriod.size, repeatCustomers: repeat,
      mrr: Math.round(mrr), activeSubs: statuses.active || 0, cancelling, churned, newSubs, atRisk, upcoming: Math.round(upcoming), upcomingN,
    },
    kinds, byPlan, statuses, subPlan, series, since: start,
  };
}

/** Fetches everything and summarizes. Never throws: a Dodo problem is reported in `error`. */
export async function dodoOverview(env, days = 30, now = Date.now(), list = listAll) {
  if (!env.DODO_API_KEY) return { connected: false };
  try {
    const gte = new Date(now - 400 * DAY).toISOString();
    const [pays, subs, refunds, disputes] = await Promise.all([
      list(env, '/payments', { created_at_gte: gte }, 6), list(env, '/subscriptions', {}, 4),
      list(env, '/refunds', { created_at_gte: gte }, 2).catch(() => ({ items: [] })), list(env, '/disputes', { created_at_gte: gte }, 1).catch(() => ({ items: [] })),
    ]);
    return { connected: true, truncated: pays.truncated || subs.truncated, counts: { payments: pays.items.length, subscriptions: subs.items.length },
      ...summarizeDodo({ payments: pays.items, subs: subs.items, refunds: refunds.items, disputes: disputes.items }, env, now, days) };
  } catch (e) { return { connected: true, error: 'Dodo said ' + String((e && e.status) || (e && e.message) || e).slice(0, 120) }; }
}
