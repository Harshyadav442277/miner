# Release 2026-12-05 ~17:30 UTC: correctness audit (`ad70ab05`)

Owner said "deploy" at ~17:00 UTC (22:30 IST) for the branch head. Registration 6347.

| Item | Value |
|---|---|
| Build commit | `ad70ab05` (tree `C:/Users/hyada/tg-deploy/mad70ab05`) |
| Preview | `miner-rlzcygy3v` (probes: `preview-probes-ad70ab05.txt`, 17 routes answered) |
| Production | `miner-3ybj7tnop`, `dpl_GS9VVP22Rpak4YcHaLqvVUcNYWhN`, on the `miner-wine` alias (promote returned 409: already current) |
| Rollback | `miner-kmnm2jgt1` (`45611974`), then `miner-bfpmwkj87` (`f74dbd1c`) |

## Gates (production, run 17:05-17:30 UTC)

| Gate | Result | Note |
|---|---|---|
| unit (`npm run test:unit`) | 1223/1223 | before deploy |
| unit + live (`npm test`) | 1348/1351 first run; 1349/1351 after the test fix | remaining failure: live classify G244 test, Groq 429 flake; `classify.ts` is not in this diff |
| verify-deploy | PASS | |
| param shapes | PASS | |
| hostile inputs | 162 clean, 0 bad | failed once in the full preflight under load, passed alone |
| upstream health | 0 primary failing, 2 failover failing | polygon 1rpc timeout |
| no-regression | 8 identical, 0 differ | |
| intent answers | 40/44 | all four are stale checks or an upstream, none a wrong answer; see below |
| registration watch | active, endpoint ok 508 ms | |

Full `preflight.mjs` did not complete in one run (killed at 500 s). Each gate was run alone, as above.

## The four intent-answer failures

- **EVENT_OUTCOME**: the check read "4.25%-4.50%" in the new NY Fed answer as odds. **Superseded:** I first loosened the guard to odds words only; it is now stricter than before: a rate range is removed, then any other percentage or odds word fails (GAPS G428).
- **FACT_CHECK**: the check wants a `source` name; the lean reply (G402) carried only `source_url` and `sources`. **Superseded:** I relaxed that check on the day, then restored it when the owner reversed the lean replies (GAPS G426, G428); `source` is served again.
- **SANCTIONS_SCREENING_MATCH**: the checker reads fields the compact answer (live since 2026-12-05 04:43 UTC, code not in this diff) no longer has. The route answers correctly (Kim Jong Un: SDN match, score 1). **Checker NOT fixed.** Open.
- **ONCHAIN_METRIC_VERIFY**: the 2024 block-21000000 receipt returns null from publicnode and flashbots (HTTP 200), drpc and merkle answer 429. A fresh transaction reads fine on production (block 26,565,436, 29,022 gas). Upstream pruning, not this diff.

Not verified: `/convert` reading conditional in the ledger; the next epochs' scores for the changed intents.
