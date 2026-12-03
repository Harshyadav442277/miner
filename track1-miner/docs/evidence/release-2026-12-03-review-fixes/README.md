# Release 2026-12-03 — `d2edea2`: fixes from a code review of the day's changes

| | |
|---|---|
| Build commit | `d2edea2` (branch `PR/livecert-status-95b932`) |
| Preview | `https://miner-bopl00mt8-wukong4.vercel.app` (`preview-probes.txt`) |
| Production | `https://miner-qfsdod2ek-wukong4.vercel.app`, `dpl_JCw2XDHi5sfGyj4rgxYsAr5zDgAa`, ~19:50 UTC (promote answered 409, already current) |
| Rollback | `miner-b55rbxzk7` (`dd0e643`); before it `miner-qyfsb1caa` (`433d513`) |
| Decision | Owner, 2026-12-03: "maximise the chances of winning … if code quality needs to be improved then spawn agent" |
| YAML | Unchanged; no `updateMiner` |

## Change

A read-only review agent checked `82ec665..dd0e643` and found five bugs introduced that day, all fixed here:

- A dated league question ("Did Manchester City win in the Premier League on 2026-11-29?") was treated as a titled
  event and skipped the scoreboard; it now reads ESPN's game (preview: "No: … drew 2–2").
- Extraction said requested fields were absent when the model simply had not answered; absence is now claimed only
  after a model reply.
- The FDA fact broke ties by API order (KEYTRUDA QLEX for "Keytruda"); ties now go to the exact brand, then the first
  approval.
- The FDA fact claimed a company had no approved application without searching sponsors; that clause is removed.
- An approval question about a new use ("…approved for Alzheimer's") received the product's first approval as fact;
  such questions now get no fact.
- Also: the chat model call is bounded so the FDA lookup cannot push it past the route watchdog; a Tron address is no
  longer called a Solana mint. Research now finds the drug in the question's subject (belantamab: BLENREP, approved
  2025-10-23, on preview).

## Gates (2026-12-03 ~19:50–19:56 UTC)

| Gate | Result | Note |
|---|---|---|
| Unit (build tree, live skipped) | 1157/1157 | before deploy |
| Unit + live suite | FAIL | the same live `classify.test` G244 case as the two earlier releases today |
| verify-deploy, param shapes, hostile inputs, upstream health, no-regression | PASS | |
| intent answers | FAIL, 2 | FACT_CHECK: the stale `source` check, as before. ONCHAIN_METRIC_VERIFY: the receipt of tx `0x24e2…8913` answered `not_found` (cached). Two of three public RPCs return `null` for that receipt (pruned); asked fresh three times, this build and `433d513` both answered `verified`. No on-chain code changed in this release |
| watch 6126 | active, endpoint ok 346 ms | `watch.txt` |
