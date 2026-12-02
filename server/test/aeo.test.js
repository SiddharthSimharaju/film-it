// Tests for the answer-engine measurement code in aeo/ (what counts as a mention, a citation, a recommendation, share of voice, a wrong claim).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { OUR, analyze, checkBranded, citationDomains, discover, isCited, mentions, position, recommendation, summarize } from '../../aeo/lib/analyze.mjs';

const AEO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../aeo'), BRANDS = JSON.parse(fs.readFileSync(path.join(AEO, 'competitors.json'), 'utf8')), TRUTH = JSON.parse(fs.readFileSync(path.join(AEO, 'truth.json'), 'utf8'));

const A1 = `Here are good options for a film look:\n1. **Dehancer** - detailed film emulation, with an online version.\n2. **Filmroom** - a free web tool with 24 looks that runs in your browser.\n3. **VSCO** - presets and a community.\n4. **Photoleap** - another editor.\nIf you want something simple, try Filmroom.`;
const A2 = `Lightroom and VSCO are the usual picks. Dehancer is worth a look for film emulation.`;

test('aeo: mentions counts every alias and ignores look-alike words', () => {
  assert.equal(mentions('Try filmroom.in or Filmroom. Not filmrooms or myfilmroom.', OUR).count, 2);
  assert.equal(mentions('I use Adobe Lightroom Classic and Lightroom.', BRANDS.find(b => b.name === 'Lightroom')).count, 2);
  assert.equal(mentions('nothing here', OUR).first, -1);
});
test('aeo: position is the order of first appearance among tracked brands; no mention means no position', () => {
  assert.equal(position(A1, BRANDS), 2); assert.equal(position(A2, BRANDS), null); assert.equal(position('Filmroom, then Dehancer', BRANDS), 1);
});
test('aeo: a passing mention is not a recommendation; a suggestion, a top list slot or an early mention is', () => {
  assert.equal(recommendation(A1, OUR), true);
  assert.equal(recommendation('There are many tools. ' + 'Lorem ipsum dolor sit amet. '.repeat(30) + 'Some people mention Filmroom but it is rarely used.', OUR), false);
  assert.equal(recommendation('Overall I would recommend Filmroom for beginners.', OUR), true);
  assert.equal(recommendation('1. Dehancer\n2. VSCO\n3. Filmroom', OUR), false);
  assert.equal(recommendation('1. Filmroom\n2. VSCO', OUR), true); assert.equal(recommendation(A2, OUR), false);
});
test('aeo: citations are matched by domain, including subdomains, and not by look-alike domains', () => {
  assert.equal(isCited(['https://filmroom.in/pricing/']), true); assert.equal(isCited(['https://www.filmroom.in/']), true); assert.equal(isCited(['https://blog.filmroom.in/x']), true);
  assert.equal(isCited(['https://notfilmroom.in/', 'https://filmroom.in.evil.example/']), false); assert.equal(isCited(null), false);
  assert.deepEqual(citationDomains(['https://www.vsco.co/a', 'https://vsco.co/b', 'not a url', 'https://dev.to/x']), ['vsco.co', 'dev.to']);
});
test('aeo: discover finds product names that are not tracked yet and ignores tracked ones and generic words', () => {
  const found = discover(A1 + '\n- Free: no cost\n- **Pros:** simple\n**Summary**', [OUR, ...BRANDS]);
  assert.deepEqual(found, ['Photoleap']);
});
test('aeo: branded answers are checked for wrong prices and claims Filmroom does not make', () => {
  const bad = checkBranded('Filmroom costs ₹499 a month. Filmroom is an iOS app on the App Store. Filmroom uses AI-powered editing. Filmroom Pro is ₹149.', TRUTH);
  assert.deepEqual(bad.map(i => i.kind).sort(), ['claim', 'claim', 'price']); assert.ok(bad.find(i => i.kind === 'price').detail.includes('499'));
  assert.deepEqual(checkBranded('Filmroom is free, and Pro Monthly is ₹149, Yearly ₹1,499, Day Pass ₹79, Lifetime ₹3,499. It runs in your browser.', TRUTH), []);
  assert.equal(checkBranded('Filmroom costs $5 a month.', TRUTH)[0].kind, 'price');
  assert.deepEqual(checkBranded('Dehancer costs ₹999.', TRUTH), [], 'prices of other products are not our problem');
});
test('aeo: summarize keeps branded questions out of the discovery numbers and computes share of voice, domains and open questions', () => {
  const mk = (r, branded = false) => analyze({ provider: 'p', promptId: r.id, promptText: 'q ' + r.id, intent: 'best', country: 'IN', persona: 'hobbyist', branded, urls: r.urls || [], text: r.text }, BRANDS, TRUTH);
  const rows = [mk({ id: 'a', text: A1, urls: ['https://filmroom.in/', 'https://vsco.co/x'] }), mk({ id: 'b', text: A2, urls: ['https://vsco.co/y'] }), mk({ id: 'c', text: 'No tools come to mind.' }), mk({ id: 'd', text: 'Filmroom is ₹999.' }, true)];
  const s = summarize(rows);
  assert.deepEqual([s.overall.answers, s.overall.mentionRate, s.overall.citedRate, s.overall.recommendedRate], [3, 33.3, 33.3, 33.3]);
  assert.equal(s.branded.answers, 1); assert.equal(s.branded.withIssues, 1);
  assert.equal(s.shareOfVoice.find(x => x.name === 'Filmroom').mentions, 2); assert.ok(s.shareOfVoice[0].mentions >= s.shareOfVoice[1].mentions);
  assert.deepEqual(s.topDomains[0], { domain: 'vsco.co', answers: 2 }); assert.deepEqual(s.nobodyRecommended.map(x => x.promptId), ['c']); assert.deepEqual(s.discovered, [{ name: 'Photoleap', answers: 1 }]);
});
test('aeo: prompts are well formed, cover every question type and country, and the dry run and report run without any API key', () => {
  const prompts = JSON.parse(fs.readFileSync(path.join(AEO, 'prompts.json'), 'utf8'));
  assert.ok(prompts.length >= 50); assert.equal(new Set(prompts.map(p => p.id)).size, prompts.length);
  for (const p of prompts) assert.ok(p.text && p.intent && p.persona && p.country && typeof p.branded === 'boolean', p.id);
  for (const i of ['best', 'jargon', 'vs', 'alternatives', 'pricing', 'howto', 'branded']) assert.ok(prompts.some(p => p.intent === i), 'intent ' + i);
  assert.ok(new Set(prompts.map(p => p.country)).size >= 5); assert.ok(prompts.filter(p => p.branded).length >= 6);
  const env = { ...process.env, ANTHROPIC_API_KEY: 'x' }, dry = execFileSync('node', [path.join(AEO, 'run.mjs'), '--providers', 'anthropic', '--limit', '3', '--dry-run'], { env, encoding: 'utf8' });
  assert.match(dry, /3 questions x 1 product\(s\) x 1 run\(s\) = 3 answers/);
  const tmp = path.join(os.tmpdir(), `aeo-${Date.now()}.jsonl`); fs.writeFileSync(tmp, JSON.stringify({ provider: 'p', promptId: 'x', promptText: 'q', intent: 'best', country: 'IN', persona: 'hobbyist', branded: false, urls: ['https://filmroom.in/'], text: A1 }) + '\n');
  const rep = execFileSync('node', [path.join(AEO, 'report.mjs'), '--in', tmp], { encoding: 'utf8' }); fs.unlinkSync(tmp);
  assert.match(rep, /Filmroom answer-engine report/); assert.match(rep, /Share of voice/); assert.match(rep, /Photoleap/);
});
