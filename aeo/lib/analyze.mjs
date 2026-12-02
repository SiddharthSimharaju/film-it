// Turns raw AI answers into the numbers that matter for answer-engine optimisation. Pure functions, no network: tested in server/test/aeo.test.js.
//
// Definitions (kept separate on purpose, because they are different things):
//   mentioned    the answer names the brand anywhere
//   cited        one of the URLs the answer cites is on the brand's domain
//   recommended  the brand is actively suggested (see `recommendation`), not just listed in passing
//   position     where the brand appears among all tracked brands, by first appearance (1 = first)
//   share of voice   the brand's mentions divided by every tracked brand's mentions, across unbranded questions only

export const OUR = { name: 'Filmroom', aliases: ['filmroom.in', 'filmroom'], domain: 'filmroom.in' };

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordRe = a => new RegExp(`(?<![\\w])${esc(a)}(?![\\w])`, 'gi');

/** @returns {{count:number, first:number}} how often a brand (any alias) is named, and the index of its first mention (-1 if never) */
export function mentions(text, brand) {
  const names = [...new Set([brand.name, ...(brand.aliases || [])].map(x => x.toLowerCase()))].sort((x, y) => y.length - x.length);       // longest first, so "filmroom.in" is one mention, not two
  const re = new RegExp(`(?<![\\w])(?:${names.map(esc).join('|')})(?![\\w])`, 'gi'); let count = 0, first = -1;
  for (const m of text.matchAll(re)) { count++; if (first < 0) first = m.index; }
  return { count, first };
}

/** Tracked brands in the order they first appear. */
export function order(text, brands) {
  return brands.map(b => ({ b, ...mentions(text, b) })).filter(x => x.count > 0).sort((a, b) => a.first - b.first).map(x => x.b.name);
}
export function position(text, brands, ours = OUR) { const o = order(text, [ours, ...brands.filter(b => b.name !== ours.name)]), i = o.indexOf(ours.name); return i < 0 ? null : i + 1; }

/** "Recommended" = named in a sentence that actively suggests it, or, in a list, as one of the first two items, or, with no list, early in the answer. A passing mention is not a recommendation. */
export function recommendation(text, brand) {
  const m = mentions(text, brand); if (!m.count) return false;
  const sentences = text.split(/(?<=[.!?\n])\s+/), verb = /\b(best|top|recommend|try|go with|choose|pick|great (?:choice|option|way)|worth|good (?:choice|option)|ideal|perfect for|start with|favou?rite)\b/i;
  if (sentences.some(s => wordRe(brand.name).test(s) && verb.test(s))) return true;
  const items = text.split('\n').filter(l => /^\s*(?:[-*•]|\d+[.)])\s+/.test(l));
  if (items.length >= 2) return items.slice(0, 2).some(l => mentions(l, brand).count > 0);
  return m.first >= 0 && m.first < 200;
}

export const domainOf = u => { try { return new URL(u).hostname.replace(/^www\./, '').toLowerCase(); } catch { return null; } };
export const citationDomains = urls => [...new Set((urls || []).map(domainOf).filter(Boolean))];
export const isCited = (urls, domain = OUR.domain) => (urls || []).some(u => { const d = domainOf(u); return d === domain || (d && d.endsWith('.' + domain)); });

const STOP = new Set(['the', 'a', 'an', 'and', 'or', 'for', 'with', 'best', 'free', 'paid', 'pros', 'cons', 'price', 'pricing', 'features', 'summary', 'overview', 'note', 'tip', 'tips', 'conclusion', 'options', 'option', 'tools', 'tool', 'apps', 'app', 'why', 'how', 'what', 'when', 'where', 'which', 'quick', 'verdict', 'recommendation', 'recommendations', 'good', 'great', 'ios', 'android', 'web', 'desktop', 'mobile', 'online', 'photo', 'photos', 'film', 'camera', 'editor', 'editing', 'filters', 'filter', 'presets', 'preset', 'looks', 'look', 'bottom', 'line', 'key', 'details', 'cost', 'available', 'platforms', 'platform']);
/** Product names that show up in an answer but are not tracked yet: bold names and list heads ("1. **Name**:" or "- Name:"). Candidates for the competitor list. */
export function discover(text, known = []) {
  const k = new Set(known.flatMap(b => [b.name, ...(b.aliases || [])]).map(s => s.toLowerCase())), found = new Map();
  const add = raw => {
    const n = raw.replace(/[*_`#:]+/g, '').replace(/\s*\(.*$/, '').replace(/\s+[-–—].*$/, '').trim();
    if (n.length < 3 || n.length > 40 || /^\d/.test(n) || !/^[A-Z0-9]/.test(n)) return;
    if (n.split(/\s+/).every(w => STOP.has(w.toLowerCase())) || STOP.has(n.toLowerCase())) return;
    if ([...k].some(x => n.toLowerCase() === x || n.toLowerCase().startsWith(x + ' '))) return;
    found.set(n, (found.get(n) || 0) + 1);
  };
  for (const m of text.matchAll(/\*\*([^*\n]{3,50})\*\*/g)) add(m[1]);
  for (const m of text.matchAll(/^\s*(?:[-*•]|\d+[.)])\s+([A-Z][^:\n–—-]{2,40})(?::|\s[–—-]\s)/gm)) add(m[1]);
  return [...found.keys()];
}

/** For questions that name the brand: wrong prices and claims we do not make. `truth.prices` are the real INR prices; `truth.forbidden` are regexes for features Filmroom does not have. */
export function checkBranded(text, truth) {
  const issues = [], sentences = text.split(/(?<=[.!?\n])\s+/).filter(s => /filmroom/i.test(s));
  for (const s of sentences) {
    for (const m of s.matchAll(/(?:₹|Rs\.?\s?|INR\s?)\s?([\d,]+(?:\.\d+)?)/gi)) { const n = Number(m[1].replace(/,/g, '')); if (!truth.prices.includes(n)) issues.push({ kind: 'price', detail: `says ₹${m[1]}`, sentence: s.trim().slice(0, 220) }); }
    for (const m of s.matchAll(/\$\s?([\d,]+(?:\.\d+)?)/g)) issues.push({ kind: 'price', detail: `says $${m[1]} (prices are in rupees)`, sentence: s.trim().slice(0, 220) });
    for (const f of truth.forbidden || []) if (new RegExp(f.re, 'i').test(s)) issues.push({ kind: 'claim', detail: f.why, sentence: s.trim().slice(0, 220) });
  }
  return issues;
}

/** One analysed record from one raw answer. `rec` = { provider, promptId, text, urls, branded, ... }. */
export function analyze(rec, brands, truth) {
  const text = rec.text || '', all = [OUR, ...brands];
  const per = Object.fromEntries(all.map(b => [b.name, mentions(text, b).count]));
  return {
    ...rec, mentioned: per[OUR.name] > 0, cited: isCited(rec.urls), recommended: recommendation(text, OUR), position: position(text, brands), brandMentions: per,
    anyTracked: all.some(b => per[b.name] > 0), anyRecommended: all.some(b => recommendation(text, b)), domains: citationDomains(rec.urls),
    discovered: rec.branded ? [] : discover(text, all), issues: rec.branded ? checkBranded(text, truth) : [],
  };
}

const rate = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : null);
const avg = a => (a.length ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 10) / 10 : null);

/** Aggregates analysed records. Branded questions are kept OUT of the discovery numbers: asking an AI about your own name tells you nothing about being found. */
export function summarize(rows) {
  const disc = rows.filter(r => !r.branded && !r.error), branded = rows.filter(r => r.branded && !r.error);
  const by = key => { const m = new Map(); for (const r of disc) { const k = r[key] || '(none)'; (m.get(k) || m.set(k, []).get(k)).push(r); } return m; };
  const metrics = rs => ({ answers: rs.length, mentionRate: rate(rs.filter(r => r.mentioned).length, rs.length), citedRate: rate(rs.filter(r => r.cited).length, rs.length), recommendedRate: rate(rs.filter(r => r.recommended).length, rs.length), avgPosition: avg(rs.map(r => r.position).filter(Boolean)) });
  const totals = {}; for (const r of disc) for (const [n, c] of Object.entries(r.brandMentions)) totals[n] = (totals[n] || 0) + c;
  const sum = Object.values(totals).reduce((a, b) => a + b, 0), sov = Object.entries(totals).map(([name, mentions]) => ({ name, mentions, sharePct: rate(mentions, sum) })).sort((a, b) => b.mentions - a.mentions);
  const dom = new Map(); for (const r of disc) for (const d of r.domains) dom.set(d, (dom.get(d) || 0) + 1);
  const found = new Map(); for (const r of disc) for (const d of r.discovered) found.set(d, (found.get(d) || 0) + 1);
  return {
    overall: metrics(disc), byProvider: Object.fromEntries([...by('provider')].map(([k, v]) => [k, metrics(v)])), byIntent: Object.fromEntries([...by('intent')].map(([k, v]) => [k, metrics(v)])),
    byCountry: Object.fromEntries([...by('country')].map(([k, v]) => [k, metrics(v)])), byPersona: Object.fromEntries([...by('persona')].map(([k, v]) => [k, metrics(v)])),
    shareOfVoice: sov, topDomains: [...dom].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([domain, answers]) => ({ domain, answers })),
    discovered: [...found].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([name, answers]) => ({ name, answers })),
    nobodyRecommended: disc.filter(r => !r.anyRecommended).map(r => ({ promptId: r.promptId, provider: r.provider, text: r.promptText })),
    branded: { answers: branded.length, withIssues: branded.filter(r => r.issues.length).length, issues: branded.flatMap(r => r.issues.map(i => ({ provider: r.provider, promptId: r.promptId, ...i }))) },
    errors: rows.filter(r => r.error).length,
  };
}
