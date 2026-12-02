#!/usr/bin/env node
// Reads saved answers and prints the AEO report in Markdown.
//
//   node aeo/report.mjs                          # every file in aeo/results
//   node aeo/report.mjs --in aeo/results/2026-12-02-anthropic.jsonl
//   node aeo/report.mjs --compare OLD.jsonl NEW.jsonl      # what changed between two runs
//   node aeo/report.mjs --save                   # also writes aeo/reports/<date>.md
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyze, summarize } from './lib/analyze.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), argv = process.argv.slice(2);
const brands = JSON.parse(fs.readFileSync(path.join(here, 'competitors.json'), 'utf8')), truth = JSON.parse(fs.readFileSync(path.join(here, 'truth.json'), 'utf8'));
const flag = n => argv.includes('--' + n), val = n => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : null; };
const load = files => files.flatMap(f => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)));
const rows = files => load(files).map(r => analyze(r, brands, truth));
const pct = v => (v == null ? '–' : v + '%');
const table = (head, body) => `| ${head.join(' | ')} |\n|${head.map(() => '---').join('|')}|\n${body.map(r => `| ${r.join(' | ')} |`).join('\n')}\n`;
const metricRows = obj => Object.entries(obj).map(([k, m]) => [k, m.answers, pct(m.mentionRate), pct(m.citedRate), pct(m.recommendedRate), m.avgPosition ?? '–']);
const MH = ['', 'answers', 'mentioned', 'cited', 'recommended', 'avg position'];

function report(files) {
  const s = summarize(rows(files)), o = s.overall;
  let md = `# Filmroom answer-engine report\n\nFiles: ${files.map(f => path.basename(f)).join(', ')}\n\nUnbranded questions only (asking an AI about your own name says nothing about being found). **Mentioned** = named anywhere. **Cited** = filmroom.in is among its sources. **Recommended** = actively suggested, not just listed.\n\n`;
  md += `## Overall\n${table(MH, [['all products', o.answers, pct(o.mentionRate), pct(o.citedRate), pct(o.recommendedRate), o.avgPosition ?? '–']])}\n`;
  md += `## By product\n${table(MH, metricRows(s.byProvider))}\n## By question type\n${table(MH, metricRows(s.byIntent))}\n## By country\n${table(MH, metricRows(s.byCountry))}\n## By persona\n${table(MH, metricRows(s.byPersona))}\n`;
  md += `## Share of voice\n${table(['brand', 'mentions', 'share'], s.shareOfVoice.slice(0, 15).map(x => [x.name, x.mentions, pct(x.sharePct)]))}\n`;
  md += `## Domains AI cites most (who wins the sources)\n${table(['domain', 'answers citing it'], s.topDomains.map(d => [d.domain, d.answers]))}\n`;
  md += `## Products that keep appearing but are not tracked yet (add the real ones to competitors.json)\n${s.discovered.length ? table(['name', 'answers'], s.discovered.map(d => [d.name, d.answers])) : 'None found.\n'}\n`;
  md += `## Questions where nobody is recommended (open space)\n${s.nobodyRecommended.length ? [...new Map(s.nobodyRecommended.map(x => [x.promptId, x])).values()].slice(0, 25).map(x => `- ${x.text}`).join('\n') + '\n' : 'None.\n'}\n`;
  md += `## Branded questions: is what AI says about Filmroom true?\n${s.branded.answers} answers, ${s.branded.withIssues} with a problem.\n${s.branded.issues.length ? table(['product', 'question', 'problem', 'what it said'], s.branded.issues.slice(0, 30).map(i => [i.provider, i.promptId, i.detail, i.sentence.replace(/\|/g, '/')])) : ''}\n`;
  if (s.errors) md += `\n${s.errors} answers failed (see the files for the error).\n`;
  return { md, s };
}

if (flag('compare')) {
  const [a, b] = [val('compare'), argv[argv.indexOf('--compare') + 2]], A = summarize(rows([a])), B = summarize(rows([b])), d = (x, y) => (x == null || y == null ? '–' : (y - x > 0 ? '+' : '') + Math.round((y - x) * 10) / 10);
  console.log(`# What changed\n\n${path.basename(a)} → ${path.basename(b)}\n\n` + table(['metric', 'before', 'after', 'change'], [['mentioned', pct(A.overall.mentionRate), pct(B.overall.mentionRate), d(A.overall.mentionRate, B.overall.mentionRate)], ['cited', pct(A.overall.citedRate), pct(B.overall.citedRate), d(A.overall.citedRate, B.overall.citedRate)], ['recommended', pct(A.overall.recommendedRate), pct(B.overall.recommendedRate), d(A.overall.recommendedRate, B.overall.recommendedRate)]]));
  process.exit(0);
}
const dir = path.join(here, 'results'), files = val('in') ? [val('in')] : (fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.jsonl')).map(f => path.join(dir, f)) : []);
if (!files.length) { console.log('No answers saved yet. Run: node aeo/run.mjs --dry-run, then a small real run.'); process.exit(0); }
const { md } = report(files); console.log(md);
if (flag('save')) { const o = path.join(here, 'reports'); fs.mkdirSync(o, { recursive: true }); fs.writeFileSync(path.join(o, new Date().toISOString().slice(0, 10) + '.md'), md); }
