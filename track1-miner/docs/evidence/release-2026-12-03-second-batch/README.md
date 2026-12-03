# Release 2026-12-03 — `dd0e643`: second batch of audit fixes, and main (#72, #84) merged in

| | |
|---|---|
| Build commit | `dd0e643` (branch `PR/livecert-status-95b932`, includes `origin/main` at `0661af6`) |
| Preview | `https://miner-adscdp5zt-wukong4.vercel.app` (`preview-probes.txt`, 13 routes) |
| Production | `https://miner-b55rbxzk7-wukong4.vercel.app`, `dpl_8ifDFgKbFnseyJgvQsC3yYVgabjx`, ~19:35 UTC (promote answered 409, already current) |
| Rollback | `miner-qyfsb1caa` (`433d513`) |
| Decision | Owner, 2026-12-03: "fix everything… make everything ready in high quality state"; "maximise the chances of winning" |
| YAML | Unchanged; no `updateMiner` |

## Change (GAPS G415 and the 2026-12-03 entries)

- Chat and research read an approved drug from openFDA Drugs@FDA (CC0, terms read 2026-12-03; `src/fda.ts`).
- Research looks up an NCT id first; it no longer says "No decision has been recorded" without checking.
- Technical research drops filler words from its search (post-quantum cryptography now cites its article).
- Extraction answers requested fields that are absent as absent (`verdict: not_found`).
- Weather: with no station observation, the model temperature is read for the current minute between hourly steps.
- From main: #72, a routed event question is searched without its Polymarket venue note.

## Gates (2026-12-03 ~19:35–19:42 UTC)

| Gate | Result | Note |
|---|---|---|
| Unit (build tree, live skipped) | 1154/1154 | before deploy |
| Unit + live suite | FAIL | the same live `classify.test` G244 case as the `433d513` release (Datamuse's live index); `classify.ts` unchanged |
| verify-deploy, param shapes, hostile inputs, upstream health, no-regression | PASS | |
| intent answers | FAIL, 1 | FACT_CHECK: the check reads `source`, left out of the lean default since `82ec665` (`detail=full` has it); same as the last release |
| Production probes | pass | extraction absent fields, CIK D/A, Tokyo by METAR (14 °C, Haneda) |
| watch 6126 | active, endpoint ok 349 ms | `watch.txt` |

## Not verified

- Chat and research replies with the FDA fact on real traffic (preview has no Groq key). The belantamab research probe on
  preview did not show the FDA line in its lead sentence; the full reason was not read.
- Any epoch score effect.
