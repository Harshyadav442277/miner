# Held-out quality audit, 2026-12-06 (QUALITY worker)

Target: production `miner-wine.vercel.app` = `b30f49ec` (`dpl_8NxT8vfcVzhChYpWyhzATwqKro49`). Before the first run, `heldout-quality.mjs` is committed with its expectations and sources.

## Pre-registration (written before any run)

| Item | Value |
|---|---|
| Cases file | `track1-miner/tools/heldout-quality.mjs` |
| sha256 | `d28d3ad6664ee787c925af32017efcc6c8b269cbcdbff1e60ca6e8140401c81e` (computed 2026-12-06 10:51:54 UTC, before the first run; the commit timestamp is the proof) |
| Cases | 179 new (H001-H179), over 41 routes (all except sanctions and chat) |
| DEV vs held-out | 41 of the 179 have their exact query, or a distinguishing id or host, already in a tracked test, source file, tool or evidence file (text search of the repository, `overlap-check.mjs`). They are listed in `DEV_IDS` in the cases file and are reported as DEV. **138 are held-out.** The 75 queries of `tools/unseen-audit.mjs` are DEV by decision of the brief; they are re-run unchanged for comparison. |
| Expected results and sources | In each case (`expect`, `source`). Stable facts were read from the primary source before the run: NVD (6 CVEs), OFAC `sdn.csv` (4 addresses), Blockscout (blocks, one transaction, one USDC transfer), GLEIF (3 names); values and read times in `references-prep.json`. Live values (prices, FX, gas, balances, supply, weather, DNS, TLS, RDAP, EDGAR, ONS, BLS) are compared with a named independent reference the runner reads in the same second as the call (`reference` in each result). |
| Not independent | A reference from the same upstream the miner uses is noted per case when graded. |
| Grading | By hand, after the run, against the source named in the case. "checked" = a source URL was read in this session at the stated time; "read" = judged from recall only. Telegraph evaluators and adapters are not consulted. |
| Environment | Laptop on a residential network; Groq-backed routes were not reachable except through production. |

Results and grades follow in this folder after the runs (`heldout-*.json`, `GRADES.md`).
