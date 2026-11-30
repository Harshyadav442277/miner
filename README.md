# LiveCert — Telegraph Hackathon Season II

A Telegraph miner and its evaluators, from wallet `0xdAd201ef02f5C1FBB8f9e931AE9B7c1bF493A39e`.
Required account: `hyadav42774@gmail.com`. Only this account and the LiveCert wallet above may
be used for this repo; see [AGENTS.md](AGENTS.md).
Season II (H2) runs Nov 1 00:00 UTC – Dec 1 23:59 UTC 2026, on the Ethereum Sepolia testnet (V2). Rules, read
2026-10-29: [RULES_SEASON2.md](RULES_SEASON2.md). Protocol docs: <https://anjoman.ai/docs>.

| Track | What | Start here |
|---|---|---|
| **Miner** | LiveCert: 44 intents on 43 endpoints, registration **6126**, <https://miner-wine.vercel.app> | [Quick start](track1-miner/docs/QUICKSTART.md), then [`track1-miner/README.md`](track1-miner/README.md) |
| **Evaluators** | Season II evaluators: 31 comparators that reproduce the network's reference rule for deterministic intents, and a reward-model adapter for LLM_OUTPUT_EVALUATION | [`track2/README.md`](track2/README.md) |
| **Apps & Agents** | Morse, a Telegram front end to the network (Season I), in its own repository | [`telegraph-morse`](https://github.com/Harshyadav442277/telegraph-morse) |

X: [`@hyadav42774`](https://x.com/hyadav42774)

## The miner in one paragraph

Season II apps may not call a miner directly: Telegraph routes each request to the highest-ranked
miner for its intent, so answer quality is how demand arrives. LiveCert's answers lead with the
answer, name the primary source it was read from, carry `checked_at`, and report an outage or a
limit as one instead of guessing. Each source's terms were read for commercial use; the ones still
open are listed in the [Track 1 README](track1-miner/README.md#sources-and-licences) and in
[GAPS.md](GAPS.md).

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
