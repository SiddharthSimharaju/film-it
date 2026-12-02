// Dodo Payments: a tiny REST client and Standard Webhooks signature verification (no SDK, so nothing extra to bundle or audit).
export const dodoBase = env => env.DODO_BASE || (env.DODO_ENV === 'live_mode' ? 'https://live.dodopayments.com' : 'https://test.dodopayments.com');

export class DodoError extends Error { constructor(status, body) { super(`Dodo ${status}`); this.status = status; this.body = body; } }

async function call(env, method, path, body, raw = false) {
  const r = await fetch(dodoBase(env) + path, {
    method, headers: { authorization: `Bearer ${env.DODO_API_KEY}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw new DodoError(r.status, (await r.text().catch(() => '')).slice(0, 500));
  return raw ? r : r.json();
}

export const createCheckout = (env, body) => call(env, 'POST', '/checkouts', body);
export const getSubscription = (env, id) => call(env, 'GET', `/subscriptions/${encodeURIComponent(id)}`);
export const getPayment = (env, id) => call(env, 'GET', `/payments/${encodeURIComponent(id)}`);
export const setCancelAtPeriodEnd = (env, id, on) => call(env, 'PATCH', `/subscriptions/${encodeURIComponent(id)}`, { cancel_at_next_billing_date: !!on });
export const previewChangePlan = (env, id, body) => call(env, 'POST', `/subscriptions/${encodeURIComponent(id)}/change-plan/preview`, body);
export const changePlan = (env, id, body) => call(env, 'POST', `/subscriptions/${encodeURIComponent(id)}/change-plan`, body);
export const cancelScheduledChange = (env, id) => call(env, 'DELETE', `/subscriptions/${encodeURIComponent(id)}/change-plan/scheduled`, null, true);
export const portalLink = (env, customerId, returnUrl) => call(env, 'POST', `/customers/${encodeURIComponent(customerId)}/customer-portal/session`, returnUrl ? { return_url: returnUrl } : undefined);
export const invoicePdf = (env, paymentId) => call(env, 'GET', `/invoices/payments/${encodeURIComponent(paymentId)}`, null, true);

// ---- Standard Webhooks (https://www.standardwebhooks.com): HMAC-SHA256 over `${id}.${timestamp}.${rawBody}` ----
const b64ToBytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const TOLERANCE_S = 300;

/** True only if the request was signed with our webhook secret and is recent. `rawBody` must be the exact bytes received, as text. */
export async function verifyWebhook(secret, rawBody, headers, now = Date.now()) {
  try {
    const id = headers.get('webhook-id'), ts = headers.get('webhook-timestamp'), sigs = headers.get('webhook-signature');
    if (!secret || !id || !ts || !sigs) return false;
    if (!/^\d{1,12}$/.test(ts) || Math.abs(now / 1000 - Number(ts)) > TOLERANCE_S) return false;      // replay protection
    const key = await crypto.subtle.importKey('raw', b64ToBytes(secret.replace(/^whsec_/, '')), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    const data = new TextEncoder().encode(`${id}.${ts}.${rawBody}`);
    for (const part of sigs.split(' ')) {
      const [ver, sig] = part.split(',');
      if (ver !== 'v1' || !sig) continue;
      let bytes; try { bytes = b64ToBytes(sig); } catch { continue; }
      if (await crypto.subtle.verify('HMAC', key, bytes, data)) return true;                          // verify() compares in constant time
    }
    return false;
  } catch { return false; }
}

/** Read-only paging through one of Dodo's list endpoints (newest first, 100 per page). Used by the owner dashboard. */
export async function listAll(env, path, params = {}, maxPages = 5) {
  const out = []; let truncated = false;
  for (let page = 0; page < maxPages; page++) {
    const q = new URLSearchParams({ page_size: '100', page_number: String(page), ...params });
    const r = await call(env, 'GET', `${path}?${q}`);
    const items = Array.isArray(r) ? r : (r && r.items) || [];
    out.push(...items);
    if (items.length < 100) return { items: out, truncated };
  }
  return { items: out, truncated: true };
}

export const getDiscountByCode = (env, code) => call(env, 'GET', `/discounts/code/${encodeURIComponent(code)}`);
export const createDiscount = (env, body) => call(env, 'POST', '/discounts', body);
export const createProduct = (env, body) => call(env, 'POST', '/products', body);
