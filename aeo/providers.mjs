// One function per AI product: ask(promptText, { country }) -> { text, urls, model }.
// Each uses the product's own web search, because that is what real users get (an answer with sources), not a model answering from memory.
// Keys come from the environment and are never written anywhere:  ANTHROPIC_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY, PERPLEXITY_API_KEY.
// Models can be changed with AEO_ANTHROPIC_MODEL, AEO_OPENAI_MODEL, AEO_GEMINI_MODEL, AEO_PERPLEXITY_MODEL.
// Only the Anthropic one has been written against the current documentation; the others are small, plain HTTP calls that you should try once with --limit 2 before a big run.

const post = async (url, headers, body) => {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const t = await r.text(); if (!r.ok) throw new Error(`${r.status} ${t.slice(0, 300)}`); return JSON.parse(t);
};
const countryName = { IN: 'India', US: 'United States', GB: 'United Kingdom', DE: 'Germany', AU: 'Australia', BR: 'Brazil' };

export const PROVIDERS = {
  anthropic: {
    key: 'ANTHROPIC_API_KEY',
    model: () => process.env.AEO_ANTHROPIC_MODEL || 'claude-opus-5-5',
    async ask(prompt, { country } = {}) {
      const { default: Anthropic } = await import('@anthropic-ai/sdk'), client = new Anthropic(), model = PROVIDERS.anthropic.model();
      const tool = { type: 'web_search_20260209', name: 'web_search', max_uses: 3, ...(country ? { user_location: { type: 'approximate', country } } : {}) };
      let messages = [{ role: 'user', content: prompt }], text = '', urls = [];
      for (let turn = 0; turn < 4; turn++) {                                              // a long web search can pause the turn: carry on until it ends
        const body = { model, max_tokens: 4096, tools: [tool], messages, output_config: { effort: 'low' } };
        let res; try { res = await client.beta.messages.create({ ...body, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }); }       // refusals fall back to another model on the server
        catch (e) { if (e && e.status === 400 && /fallback/i.test(String(e.message))) res = await client.messages.create(body); else throw e; }
        if (res.stop_reason === 'refusal') return { text: '', urls: [], model, error: 'refused' };
        for (const b of res.content) {
          if (b.type === 'text') { text += b.text; for (const c of b.citations || []) if (c.url) urls.push(c.url); }
          else if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) for (const r of b.content) if (r.url) urls.push(r.url);        // an error result is an object, not a list
        }
        if (res.stop_reason !== 'pause_turn') break;
        messages = [...messages, { role: 'assistant', content: res.content }];
      }
      return { text, urls: [...new Set(urls)], model };
    },
  },
  openai: {
    key: 'OPENAI_API_KEY',
    model: () => process.env.AEO_OPENAI_MODEL || 'gpt-5',
    async ask(prompt, { country } = {}) {
      const model = PROVIDERS.openai.model();
      const r = await post('https://api.openai.com/v1/responses', { authorization: `Bearer ${process.env.OPENAI_API_KEY}` }, { model, input: prompt, tools: [{ type: 'web_search', ...(country ? { user_location: { type: 'approximate', country } } : {}) }] });
      let text = '', urls = [];
      for (const item of r.output || []) if (item.type === 'message') for (const c of item.content || []) { if (c.type === 'output_text') { text += c.text; for (const a of c.annotations || []) if (a.type === 'url_citation' && a.url) urls.push(a.url); } }
      return { text, urls: [...new Set(urls)], model };
    },
  },
  gemini: {
    key: 'GEMINI_API_KEY',
    model: () => process.env.AEO_GEMINI_MODEL || 'gemini-2.5-flash',
    async ask(prompt, { country } = {}) {
      const model = PROVIDERS.gemini.model(), q = country && countryName[country] ? `${prompt}\n(I am in ${countryName[country]}.)` : prompt;
      const r = await post(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`, {}, { contents: [{ parts: [{ text: q }] }], tools: [{ google_search: {} }] });
      const c = (r.candidates || [])[0] || {}, text = ((c.content || {}).parts || []).map(p => p.text || '').join('');
      const urls = ((c.groundingMetadata || {}).groundingChunks || []).map(g => g.web && g.web.uri).filter(Boolean);       // these are redirect links: the page title is the real domain
      const titles = ((c.groundingMetadata || {}).groundingChunks || []).map(g => g.web && g.web.title).filter(t => t && /\./.test(t)).map(t => `https://${t.replace(/^https?:\/\//, '')}`);
      return { text, urls: [...new Set([...titles, ...urls])], model };
    },
  },
  perplexity: {
    key: 'PERPLEXITY_API_KEY',
    model: () => process.env.AEO_PERPLEXITY_MODEL || 'sonar',
    async ask(prompt, { country } = {}) {
      const model = PROVIDERS.perplexity.model();
      const r = await post('https://api.perplexity.ai/chat/completions', { authorization: `Bearer ${process.env.PERPLEXITY_API_KEY}` }, { model, messages: [{ role: 'user', content: prompt }], ...(country ? { web_search_options: { user_location: { country } } } : {}) });
      const text = (((r.choices || [])[0] || {}).message || {}).content || '', urls = [...(r.citations || []), ...(r.search_results || []).map(s => s.url)].filter(Boolean);
      return { text, urls: [...new Set(urls)], model };
    },
  },
};
