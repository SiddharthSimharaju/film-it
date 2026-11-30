// Lets the owner dashboard (filmroom.in/admin) read the OTHER Dodo mode with its Test / Live switch.
//     cd server && node scripts/dashboard-key.mjs live     # while the site is still in test mode: so you can look at live data (it will be empty until you go live)
//     cd server && node scripts/dashboard-key.mjs test     # after you go live: keeps the test data visible
// The site's own mode always uses the Worker's main key (DODO_API_KEY), so you only need this for the other mode. The key is typed at a hidden prompt and goes
// straight to Cloudflare as a Worker secret (DODO_API_KEY_LIVE or DODO_API_KEY_TEST): never on a command line, never in a file, never in chat.
// The dashboard only ever READS with it (lists of payments, subscriptions, refunds and disputes).
import readline from 'node:readline';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const mode = process.argv[2];
if (mode !== 'live' && mode !== 'test') { console.error('Usage: node scripts/dashboard-key.mjs live|test'); process.exit(1); }
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ask = q => new Promise(resolve => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  rl._writeToOutput = s => process.stdout.write(s.includes(q) || /^\r?\n$/.test(s) ? s : '*');
  rl.question(q, a => { rl.close(); resolve(a.trim()); });
});
console.log(`\nDodo ${mode.toUpperCase()} API key for the dashboard (Dodo dashboard, ${mode} mode, Developer, API Keys).`);
const key = await ask(`Paste the ${mode} API key (hidden): `);
if (key.length < 20) { console.error('\nThat does not look like an API key. Nothing was stored.'); process.exit(1); }
const r = spawnSync('npx', ['wrangler', 'secret', 'put', `DODO_API_KEY_${mode.toUpperCase()}`], { cwd: root, input: key, encoding: 'utf8' });
if (r.status !== 0) { console.error('\nCould not store it:', (r.stderr || '').slice(-300)); process.exit(1); }
console.log(`\nStored. Open https://filmroom.in/admin/, switch to ${mode === 'live' ? 'Live' : 'Test'} and press Refresh.`);
