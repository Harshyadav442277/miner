# LiveCert — Telegraph Hackathon Season II

A Telegraph miner and its evaluators, from wallet `0xdAd201ef02f5C1FBB8f9e931AE9B7c1bF493A39e`.
Required account: `hyadav42774@gmail.com`. Only this account and the LiveCert wallet above may
be used for this repo; see [AGENTS.md](AGENTS.md).
Season II (H2) runs from Nov 1 00:00 UTC on the Ethereum Sepolia testnet (V2). The rules page says Dec 1 23:59 UTC, but
the organisers' final announcement (Discord, 2026-12-04 01:15 IST, seen by the owner) opens the submission form on the Anjoman
dashboard (live at <https://anjoman.ai/dashboard/submit>) and closes entries, development included, Tue Dec 8 08:00 UTC. Rules, read
2026-10-29: [RULES_SEASON2.md](RULES_SEASON2.md). Protocol docs: <https://anjoman.ai/docs>.

| Track | What | Start here |
|---|---|---|
| **Miner** | LiveCert: 44 intents on 43 endpoints, registration **6126**, <https://miner-wine.vercel.app> | [Quick start](track1-miner/docs/QUICKSTART.md), then [`track1-miner/README.md`](track1-miner/README.md) |
| **Evaluators** | Two MiniCheck LoRA adapters, active and canonical on the devnode: **315** `TEXT_SUMMARIZATION` (node score 0.9565) and **348** `FACT_CHECK` (0.7667). Files, results and limits: [`telegraph-factscore`](https://github.com/Harshyadav442277/telegraph-factscore). This folder also holds 31 comparators for deterministic intents and the training recipes | [`track2/SUBMISSION_PACK.md`](track2/SUBMISSION_PACK.md), [`track2/README.md`](track2/README.md) |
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

On 2026-12-03 all 44 intents were tested against primary sources; 17 had a fault, and each is fixed, partly fixed or
listed in the Track 1 README. Still open: weather's model fallback, Base holder counts, SSL revocation, the wallet
`token` parameter, resale-barred sources for stocks and IP lookups, and two intents judged by evaluators we built.
Details: [Track 1 README](track1-miner/README.md#assumptions--limitations).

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
