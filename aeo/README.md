# aeo/: measuring how AI assistants talk about Filmroom

Asks ChatGPT, Claude, Gemini and Perplexity the questions buyers ask (with each product's own web search on), saves every raw answer, and reports mentions, citations, recommendations, share of voice, competitors, the domains AI cites, and whether what it says about Filmroom is true.

Read the plan and how to interpret results in [docs/AEO.md](../docs/AEO.md).

```
npm install                      # only the Anthropic SDK
node run.mjs --dry-run           # see what would run, call nothing
node run.mjs --providers anthropic --limit 5
node report.mjs --save
```

- `prompts.json`: the questions (intent, persona, country, branded or not). Add real ones from testers and support emails.
- `competitors.json`: brands to track. Add products the report discovers.
- `truth.json`: the real prices and claims Filmroom does not make, used to check branded answers.
- `lib/analyze.mjs`: the counting rules (tested in `server/test/aeo.test.js`).
- `providers.mjs`: one function per AI product. Keys come from the environment (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `PERPLEXITY_API_KEY`) and are never saved.
- `results/*.jsonl`: raw answers (git-ignored). Re-analyse them any time without paying again.

Each answer costs real money and the numbers vary run to run, so start small, use `--repeat 2` or more for decisions, and compare runs with `node report.mjs --compare OLD NEW`.
