// Checks what happens at go-live: everyone who signed up in TEST mode is carried over to LIVE (email, name, join date) without any test plan or payment.
//   1. cd server && rm -rf .wrangler/state && npx wrangler dev --port 8787          (test mode, clean)   then   node test/e2e-local.mjs      (creates the test-mode sign-ups)
//   2. stop that Worker, then start it again IN LIVE MODE on the same saved state:   npx wrangler dev --port 8787 --var DODO_ENV:live_mode
//   3. node test/e2e-live-migration.mjs
import assert from 'node:assert/strict';

const API = 'http://localhost:8787', ORIGIN = 'http://localhost:8731';
const call = async (path, { token, method = 'GET', json } = {}) => {
  const r = await fetch(API + path, { method, headers: { origin: ORIGIN, ...(token ? { authorization: 'Bearer ' + token } : {}), ...(json ? { 'content-type': 'application/json' } : {}) }, body: json ? JSON.stringify(json) : undefined });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
let n = 0; const ok = m => console.log(`ok ${++n} - ${m}`);

try {
  assert.equal((await call('/health')).body.mode, 'live_mode', 'start the Worker with --var DODO_ENV:live_mode'); ok('the Worker is in live mode');
  const adm = (await (await fetch(API + '/dev/admin-login', { method: 'POST', body: JSON.stringify({ email: 'admin@example.com' }) })).json()).token;
  let ov = (await call('/admin/overview?days=7', { token: adm })).body;
  assert.equal(ov.siteMode, 'live_mode'); assert.equal(ov.mode, 'live_mode'); assert.equal(ov.totals.users, 0); assert.equal(ov.needsMigration, true); ok('right after go-live the live list is empty and the dashboard knows the test sign-ups still have to come over');

  let cursor = null, moved = 0, pages = 0;
  do { const r = (await call('/admin/migrate-test', { token: adm, method: 'POST', json: { cursor } })).body; moved += r.moved; cursor = r.done ? null : r.cursor; pages++; } while (cursor && pages < 50);
  assert.ok(moved >= 5, 'moved ' + moved); ok(`${moved} test-mode sign-ups were carried over`);

  const users = (await call('/admin/users', { token: adm })).body.users, by = Object.fromEntries(users.map(u => [u.id, u]));
  assert.equal(users.length, moved); assert.ok(by.buyer1 && by.buyer2 && by.signer, 'the same people are listed');
  assert.equal(by.buyer1.email, 'buyer1@example.com'); assert.ok(by.buyer1.joined > 0 && by.buyer1.joined <= Date.now()); ok('the same people are listed, with their email and join date');
  assert.ok(users.every(u => u.plan === 'free' && u.paid === 0 && u.status === 'none')); ok('nobody keeps a test plan or test payment: they all start on Free');
  ov = (await call('/admin/overview?days=7', { token: adm })).body; assert.equal(ov.needsMigration, false); assert.equal(ov.totals.users, moved); assert.equal(ov.totals.paying, 0); ok('the dashboard stops asking for the migration and counts them as live users');
  assert.equal((await call('/admin/migrate-test', { token: adm, method: 'POST', json: {} })).body.moved, 0); ok('running it again moves nobody twice');

  const login = async (sub, email) => (await (await fetch(API + '/dev/login', { method: 'POST', body: JSON.stringify({ sub, email, name: sub }) })).json()).token;
  const t = await login('buyer1', 'buyer1@example.com'), me = (await call('/me', { token: t })).body.account;
  assert.equal(me.plan, 'free'); assert.equal(me.joined, by.buyer1.joined); assert.equal(me.invoices.length, 0); ok('signing in again gives the same person a Free live account with their original join date and no test invoices');
  const fresh = await login('brand-new-live-user', 'new@example.com'); assert.equal((await call('/me', { token: fresh })).body.account.plan, 'free');
  assert.equal((await call('/admin/users', { token: adm })).body.users.length, moved + 1); ok('a person who signs up after go-live is added as usual');
  console.log(`\n${n} checks passed`);
} catch (e) { console.error('\nFAILED:', e.message, '\n', e.stack.split('\n').slice(0, 4).join('\n')); process.exitCode = 1; }
