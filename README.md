# LiveCert — Telegraph Hackathon Season II

A Telegraph miner and its evaluators, from wallet `0xdAd201ef02f5C1FBB8f9e931AE9B7c1bF493A39e`.
Required account: `hyadav42774@gmail.com`. Only this account and the LiveCert wallet above may
be used for this repo; see [AGENTS.md](AGENTS.md).

**Season II Part 2 closes 1 January 2027 at 23:59 UTC (2 January at 05:29 IST).** See the [current rules, scoring and evidence plan](RULES_SEASON2_PART2.md). Part 1 dates and strategy below are historical.

## Part 1 portfolio

| Track | What | Start here |
|---|---|---|
| **Miner** | LiveCert: 44 intents on 43 endpoints, registration **6347**, <https://miner-wine.vercel.app> | [Quick start](track1-miner/docs/QUICKSTART.md), then [`track1-miner/README.md`](track1-miner/README.md) |
| **Evaluators** | `TEXT_SUMMARIZATION` adapter **802**, champion on the devnode (2026-12-07); `SENTIMENT_ANALYSIS` 346 and `FACT_CHECK` 348, champions until superseded; 144 translation [evaluation pairs](track2/material/README.md). Files: [`telegraph-factscore`](https://github.com/Harshyadav442277/telegraph-factscore) | [`track2/SUBMISSION_PACK.md`](track2/SUBMISSION_PACK.md), [`track2/README.md`](track2/README.md) |
| **Apps & Agents** | Season II: Thesis, a tripwire for an investment thesis that buys evidence through Telegraph (testnet). Season I: Morse, a Telegram front end to the network | [`thesis`](https://github.com/Harshyadav442277/thesis), [`telegraph-morse`](https://github.com/Harshyadav442277/telegraph-morse) |

X: [`@hyadav42774`](https://x.com/hyadav42774)

## The miner in one paragraph

Season II apps may not call a miner directly: Telegraph routes each request to the highest-ranked
miner for its intent, so answer quality is how demand arrives. LiveCert's answers lead with the
answer, name the primary source it was read from, carry `checked_at`, and report an outage or a
limit as one instead of guessing. Each source's terms were read for commercial use; the ones still
open are listed in the [Track 1 README](track1-miner/README.md#sources-and-licences) and in
[GAPS.md](GAPS.md).

## Assumptions & Limitations

Testnet only; no paying production use is claimed. Open on 2026-12-07: weather's model fallback, the wallet `token`
parameter, model-backed routes answering "unavailable" under bursts, resale-barred sources for stocks and IP lookups,
and several intents that score near zero with the network's judges.
Details: [Track 1 README](track1-miner/README.md#assumptions--limitations) and [GAPS.md](GAPS.md).

## Where things are

| | |
|---|---|
| Plan and next actions | [track1-miner/docs/SEASON2_PLAN.md](track1-miner/docs/SEASON2_PLAN.md) |
| Calling the miner | [docs/INTEGRATE_LIVECERT.md](docs/INTEGRATE_LIVECERT.md) |
| Protocol facts, with sources and dates | [docs/TELEGRAPH_FACTS.md](docs/TELEGRAPH_FACTS.md) |
| Known gaps and limits | [GAPS.md](GAPS.md) |
| Session state | [MEMORY.md](MEMORY.md) · [TASKS.md](TASKS.md) |

Season I (Aug–Sep 2026) is judged and over. Its rank tables, submission briefs and calibration
experiments were removed from the tree on 2026-10-17/18 and remain in git history.
