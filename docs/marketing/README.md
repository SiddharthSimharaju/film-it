# Filmroom marketing workspace

Plain notes that any AI session (or a person) can read before doing marketing work for Filmroom. The idea comes from an article on treating marketing as a small system: keep what you know written down, record your decisions, and review results every week. Keep these files short and true.

Rules for every file here:
- **Verified** means it came from the repo, the dashboard or a real conversation. **Hypothesis** means it is a guess to test. Never write a guess as a fact, and never invent customer quotes or numbers.
- Update `metrics.md` and `experiments.md` every Friday. Update the rest when something changes.

| File | What it holds |
|---|---|
| [product.md](product.md) | What Filmroom does, what it costs, what it does not do |
| [customers.md](customers.md) | Who it is for (mostly hypotheses so far) |
| [positioning.md](positioning.md) | How we describe it and why it is different |
| [market.md](market.md) | Alternatives and where the audience hangs out |
| [brand.md](brand.md) | Voice and look |
| [metrics.md](metrics.md) | Numbers, with dates |
| [experiments.md](experiments.md) | What we tried, what happened, what is next |
| [decisions.md](decisions.md) | Marketing decisions and the reason for each |

## Weekly review (Friday, 20 minutes)
1. Pull the numbers: `python3 server/scripts/ga-growth.py --by day` (needs the Analytics login, see `docs/ANALYTICS.md`), the Dodo dashboard for revenue, and Search Console for impressions once it is set up.
2. Write them into `metrics.md` with the date.
3. In `experiments.md`, mark last week's experiment as worked, did not work or inconclusive, with one line on why.
4. Pick one experiment for next week: one channel, one metric, one sentence on what would count as success.
5. If you rejected or changed an idea, add a line to `decisions.md`.

Prompt to give an assistant for step 3 to 4:
> Read docs/marketing/. Compare this week's numbers with last week's. Separate what we know from what we are guessing. Tell me which experiment worked, which did not, and what is still unclear. Suggest one experiment for next week with the metric and the success bar. Do not change positioning or strategy files without asking me.
