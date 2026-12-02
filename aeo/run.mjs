#!/usr/bin/env node
// Asks AI products the buyer questions in prompts.json and saves every raw answer (so you can re-analyse later without paying again).
//
//   node aeo/run.mjs --dry-run                                  # show what would run, call nothing
//   node aeo/run.mjs --providers anthropic --limit 5            # a small first try
//   node aeo/run.mjs --providers anthropic,openai,perplexity --intent best,vs --repeat 2
//   node aeo/run.mjs --country IN,US --branded false --concurrency 3
//
// Needs your own API keys in the environment (see providers.mjs). Real money is spent per answer, so start small. Results go to aeo/results/*.jsonl (git-ignored).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROVIDERS } from './providers.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith('--') ? [...a, [x.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : 'true']] : a), []));
const list = v => (v ? String(v).split(',').map(s => s.trim()).filter(Boolean) : null);
const prompts = JSON.parse(fs.readFileSync(path.join(here, 'prompts.json'), 'utf8'));
const wantProviders = (list(args.providers) || Object.keys(PROVIDERS)).filter(p => PROVIDERS[p]), intents = list(args.intent), countries = list(args.country);
const repeat = Number(args.repeat || 1), limit = Number(args.limit || 0), concurrency = Math.max(1, Number(args.concurrency || 2)), dry = args['dry-run'] === 'true';
let chosen = prompts.filter(p => (!intents || intents.includes(p.intent)) && (!countries || countries.includes(p.country)) && (args.branded === undefined || String(p.branded) === args.branded));
if (limit) chosen = chosen.slice(0, limit);
const providers = wantProviders.filter(p => process.env[PROVIDERS[p].key]), skipped = wantProviders.filter(p => !providers.includes(p));
const jobs = []; for (const prov of providers) for (const p of chosen) for (let i = 0; i < repeat; i++) jobs.push({ prov, p, run: i + 1 });

console.log(`${chosen.length} questions x ${providers.length} product(s) x ${repeat} run(s) = ${jobs.length} answers.`);
if (skipped.length) console.log(`Skipping ${skipped.join(', ')}: no ${skipped.map(s => PROVIDERS[s].key).join(' / ')} in the environment.`);
if (dry || !jobs.length) { for (const j of jobs.slice(0, 8)) console.log(`  [${j.prov}] (${j.p.country}) ${j.p.text}`); if (jobs.length > 8) console.log(`  ... and ${jobs.length - 8} more`); process.exit(0); }

const stamp = new Date().toISOString().slice(0, 10), out = path.join(here, 'results'); fs.mkdirSync(out, { recursive: true });
const files = Object.fromEntries(providers.map(p => [p, path.join(out, `${stamp}-${p}.jsonl`)]));
let done = 0, failed = 0, next = 0;
async function worker() {
  while (next < jobs.length) {
    const { prov, p, run } = jobs[next++]; let rec;
    try { const r = await PROVIDERS[prov].ask(p.text, { country: p.country }); rec = { ...r }; }
    catch (e) { rec = { text: '', urls: [], error: String(e && e.message || e).slice(0, 300) }; failed++; }
    fs.appendFileSync(files[prov], JSON.stringify({ ts: new Date().toISOString(), provider: prov, run, promptId: p.id, promptText: p.text, intent: p.intent, persona: p.persona, country: p.country, branded: p.branded, tags: p.tags, model: PROVIDERS[prov].model(), ...rec }) + '\n');
    done++; if (done % 5 === 0 || done === jobs.length) console.log(`  ${done}/${jobs.length} done${failed ? `, ${failed} failed` : ''}`);
  }
}
await Promise.all(Array.from({ length: concurrency }, worker));
console.log(`Saved to ${Object.values(files).map(f => path.relative(process.cwd(), f)).join(', ')}\nNext: node aeo/report.mjs`);
