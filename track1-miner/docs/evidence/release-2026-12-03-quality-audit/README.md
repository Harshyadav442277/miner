# Release 2026-12-03 — `433d513`: wrong answers found in the 44-intent quality audit

| | |
|---|---|
| Build commit | `433d513` (branch `PR/livecert-status-95b932`) |
| Preview | `https://miner-cmyihykwq-wukong4.vercel.app` (`preview-probes.txt`) |
| Production | `https://miner-qyfsb1caa-wukong4.vercel.app`, `dpl_ACcyGgXQPgWeJ6eenC8kLbrAH1SS`, ~15:20 UTC (promote answered 409, already current) |
| Rollback | `miner-ofy1mxx0x` (`82ec665`) |
| Decision | Owner, 2026-12-03 ~15:12 UTC: "promote" |
| YAML | Unchanged. Handler-only changes; no new parameter, route or intent, so no `updateMiner` |

## Change

Audit: two read-only agents tested all 44 intents against primary sources, 2026-12-03 14:34–14:57 UTC (GAPS G414).
Fixed: fact check serves only a deciding sentence as evidence and judges at temperature 0 (G400); SEC filings by CIK and
Form D; hex block numbers; lowercase or named tickers; Solana mints named as unsupported; OpenAlex referee reports left
out; QA no longer cites rejected hits; chat told not to state approvals, launches or prices from memory; an undated
Wikidata holder is not served as current; titled events skip the scoreboard; macro and url-scan outages say what was not
reached. A hedged METAR read was built and reverted: on a Vercel preview it fell back where the single read did not.

## Gates (2026-12-03 ~15:20–15:28 UTC)

| Gate | Result | Note |
|---|---|---|
| Unit (build tree, live skipped) | 1150/1150 | before deploy |
| Unit + live suite | FAIL | one live test: `classify.test` G244 case depends on Datamuse's live index; re-run alone, same failure. `classify.ts` is unchanged in this release |
| verify-deploy, param shapes, hostile inputs, upstream health, no-regression | PASS | |
| intent answers | FAIL, 2 | ONCHAIN_TX_LOOKUP: first mainnet tx answered `unknown` once; re-probed alone at ~15:25, `confirmed`, block 46147. FACT_CHECK: the check reads `source`, which the lean default has left out since `82ec665`; `detail=full` gives "Wikipedia", and the default reply is True with the Wikipedia URL and quoted sentence. The check, not the answer, is stale |
| Probes on production | pass | CIK D/A, hex block 1,146.64 ETH. Tokyo weather read the model value once (unchanged weather code, known AWC flake) |
| watch 6126 | active, endpoint ok | `watch.txt` |

## Not verified

- The model paths (chat prompt, fact-check judge, QA citations) on real traffic: unit tests only; preview has no Groq key.
- Any epoch score effect.
