// What can be bought. The Dodo product ids live in wrangler.jsonc ([vars]) so test mode and live mode can differ.
export const PLANS = {
  monthly:  { name: 'Pro Monthly', recurring: true },
  yearly:   { name: 'Pro Yearly',  recurring: true },
  lifetime: { name: 'Lifetime',    recurring: false },
  day:      { name: 'Day Pass',    recurring: false },      // one payment, Pro for 24 hours, no renewal
};
export const DAY_PASS_MS = 24 * 3600000;

export const FREE_DAILY_DOWNLOADS = 10;   // keep in step with LIMITS.free.downloadsPerDay in index.html

export const productIds = env => ({ monthly: env.PRODUCT_MONTHLY, yearly: env.PRODUCT_YEARLY, lifetime: env.PRODUCT_LIFETIME, day: env.PRODUCT_DAY });

export function planForProduct(env, productId) {
  if (typeof productId !== 'string' || !productId) return null;
  for (const [plan, id] of Object.entries(productIds(env))) if (id && id === productId) return plan;
  return null;
}

// Coupons we run. They are created in Dodo (POST /admin/coupons, or the dashboard); at checkout Dodo itself decides whether a code is valid for the plan,
// so this list is only what the owner endpoint makes sure exists. `percent` is of the first `cycles` billing cycles; `plans` are the plans it applies to.
export const COUPONS = [
  { code: 'FREEMONTH', name: 'Tester: first month free', percent: 100, cycles: 1, plans: ['monthly'], perCustomer: 1 },
];
export const COUPON_RE = /^[A-Za-z0-9_-]{3,40}$/;
export const DAY_PASS_PAISE = 7900;                // ₹79 including GST: keep in step with PLANS.day in index.html and PRICE.day in admin.js
