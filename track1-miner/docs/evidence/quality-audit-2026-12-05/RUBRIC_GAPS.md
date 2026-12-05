# Where LiveCert still lacks quality, by Telegraph's Miner rubric (2026-12-05)

Rubric: `RULES_SEASON2.md` §06, re-read 2026-11-05 (weights) and checked again for this review against that file; the live rules page was not re-fetched in this
session. Evidence: `unseen-production-ad70ab05.json` (54 queries) and `unseen-more-production-ad70ab05.json` (21), both run against production `miner-3ybj7tnop` on
2026-12-05 ~17:40 UTC and read by hand; a local run of the new build is `unseen-local-new.json` (no Groq key locally, so model-written replies there are not representative).
"Checked" below means compared with a primary source or an independent API in this session; "read" means I judged the reply against what I know and could not check it.

## Quality, 35 points (minimum 24): independently evaluated intelligence quality

What a reviewer trying new inputs will find, from 75 held-out queries:

| Finding | State |
|---|---|
| **Checked against a primary source in this session:** CVE-2021-44228 (NVD API: 10.0 CRITICAL), US unemployment (BLS API: November 2026, 4.0), Assad and Rosneft sanctions entries and programmes (Treasury's SDN.CSV, list dated 2026-12-01), block 21,000,000 gas 13,952,884 (Blockscout), the Japanese Toyota Motor Corporation record exists in GLEIF under its other name (GLEIF API) | Right |
| **Read only** (consistent with what I know; not compared with a second source): SSL verdicts on badssl hosts, token supply, translation, code review, the contract-audit reentrancy fix, prompt-injection refusal, honest not-found on invented companies, CVEs and transfers, Tornado Cash not listed (OFAC delisted it in 2025), ECB rates | Plausible |
| 10 wrong or non-answers (G427) | Fixed in code with tests; production still has them until the next release |
| `/papers` answered "Several papers ... are listed above." as its `answer` | Fixed in code (`refersElsewhere`); not yet on production |
| `/security-review` "Insecure" for the npm package lodash with no version, from model recall (no OSV/NVD read behind the verdict) | **Open.** A package-level verdict needs a version and an advisory read; as served it is an unverifiable overclaim |
| `/research-synthesis` found no study for "does vitamin D prevent fractures" (a heavily studied question), then asserted "modestly reduces fractures" from memory (large trials in community adults found no benefit) | **Open.** Retrieval gap plus an uncalibrated recalled claim; the label "general knowledge" is there but the claim is too confident |
| `/macro` UK inflation is World Bank annual 2025, not a current monthly print | **Open.** Freshness gap; labelled as annual, so honest but stale |
| `/company-registry` "active" is GLEIF's self-reported entity status (Lehman Brothers Holdings reads active) | Mitigated: `lei_registration_status` and the `not_in_sources` limit are served again; not a legal good-standing check |
| `/event-outcome`, `/web-search`, `/research`, `/fact-check` rely on a recalled-knowledge fallback or search ranking that can still pick a wrong article | Spot-fixed (stale market, widget pages, irrelevant citation); the class remains. Needs a wider held-out set, not just the failures found |
| 18 routes had no held-out query before this audit; 21 were added and run | All read by hand; only block gas was compared with a second source |

Not measured anywhere: the live scores of the changed intents after this release. The judge scores on six routes are expected to fall (accepted).

## Reliability, availability and capacity, 15 points

- Availability evidence is **18 days old**: 99.76% of 1,653 calls, 45 sweeps, 2026-11-17 (`track1-diagnosis-2026-11-17/`). Capacity: 10 callers for 60 s, 1,691 requests, 0 errors, same date. Both predate 44 intents, the model-backed routes and every release since. **Gap: refresh both before submission.**
- 75 of 75 held-out requests returned HTTP 200 (p50 566 ms, p90 1,535 ms, max 4,404 ms on `/web-search`). Not a capacity test.
- Dependencies that can fail a call: Groq (model-backed routes answer `upstream_unavailable` without it, honestly), Google News RSS, public RPCs (drpc and merkle returned 429 in the gate run), ECB's API took 3.7 s from this laptop and timed out once on a cold call.
- The full preflight has never completed in a single run this week (timed out at 500 s on 2026-12-05); every gate passed or was explained when run alone.

## Coverage, 10 points (verified Intent coverage and application enablement)

- 44 intents active on registration 6347 (checked 2026-12-05 via `/api/miners/6347`). The coverage points reward "useful capabilities, especially ones needed by the 15 missions"; the intent-to-mission mapping is inference (GAPS G376).
- **The miner form still ticks the superseded registration 6126.** Owner action; a reviewer scoring from the form sees a superseded id.

## Consumption, 10 points (verified H2 mission application consumption)

- Documented: 882 routed requests over 4 dates, $8.78 testnet (SUBMISSION_PACK). Related-party use does not earn independent-user points, and none of this is attributed to an independent app. **Not re-measured in this session.**

## Cost, latency and serving economics, 5 points

- Latency measured above. Cost per call: model-backed routes spend Groq quota; no per-call cost figure is recorded for this review.

## Integration and documentation, 5 points

- `/openapi.json`, QUICKSTART, INTEGRATE_LIVECERT exist. The signed manifest's prose still describes the old trimmed defaults ("detail=full adds ...") and so understates what is served; two declared fields are never served: `aggregate_price` on `/crypto-price`, and `evidence`, `not_checked`, `flagged_hosts`, `scam_markers` on `/fraud-check` for a message or scenario input (it returns `red_flags` and `signals`). Fixing the manifest needs an `updateMiner` signature and creates a new registration id; fixing the code to serve them is possible.
- The SUBMISSION_PACK's X-post lines are **placeholders** (`<X post 2026-11-26: ...>`) with no URLs, and its test count (1150/1150 at 433d513) is stale.

## Growth, 20 points

- The pack lists a demo video and five X posts that are placeholders, not links. "Posting alone does not earn all 20 points": a public explanation, a tutorial, three original dated updates, sharing beyond the team and an independent developer acting are each scored. **Nothing in this session verifies any of them.** Owner to supply the URLs.

## Commercial usability (the owner's stated objective, not a separate rubric line)

- **Ten sources whose terms bar paid resale are called in production** with `LICENCE_GATE` off (GAPS G429): Yahoo Finance, CoinGecko/GeckoTerminal, CoinPaprika, Coinbase, Nasdaq, Google News RSS, Manifold, ip-api.com, ipwho.is, IPinfo. Allowed in Season II (testnet payments, owner's decision 2026-11-07); a paying business could not resell those answers. The answer's `licensing` block says so per call, and is served by default again.
- Thirteen further sources have terms not yet read.
