# Release 2026-12-05/06: quality first (`c799c31c`, then `b30f49ec`)

Owner: "improve and deploy, qualitywise" after instructing that the objective is the best provider by Telegraph's rubric, not leaderboard points (GAPS G426-G432).

| Item | Value |
|---|---|
| First release | `c799c31c`, production `miner-pokiih6re` (`dpl_Djb8dGQuJHq21TMzgYNWHh9qDXiy`), preview `miner-13u8vqwas` |
| Current production | `b30f49ec`, `miner-cds0v4b5f` (`dpl_8NxT8vfcVzhChYpWyhzATwqKro49`), preview `miner-rdnrlkhgb` |
| Rollback | `miner-pokiih6re`, then `miner-3ybj7tnop` (`ad70ab05`, trimmed replies) |
| Unit | 1241/1241 at `c799c31c`, 1244/1244 at `b30f49ec` |

## Preflight, run to completion for the first time

| Gate | `c799c31c` | `b30f49ec` |
|---|---|---|
| unit + live suite | FAIL | FAIL |
| verify-deploy | PASS | PASS |
| param shapes | PASS | PASS |
| intent answers | FAIL (42/44; 43/44 alone) | **PASS** |
| hostile inputs | PASS | PASS |
| upstream health | PASS | PASS |
| no-regression (8 identical, 0 differ) | PASS | PASS |

The unit + live failure in both runs is `paperfraud.test.ts` (a generic title is not matched to a different work; the routed question reaches an answer): OpenAlex answers
HTTP 429 to this laptop (checked 2026-12-06 ~00:30 UTC), so those tests see an outage. They passed in the live run before the audit and no changed code is on their path. Not re-run
from another network, so this is explained, not proven.

The `c799c31c` intent failures were old-block receipts the free RPC nodes return null for; `b30f49ec` reads Blockscout's index for them (`blockscout-receipt.ts`) and no longer calls a mined
transaction absent. Registration 6347 active, endpoint ok 472 ms (`watch-c799c31c.txt`).

Held-out audit on production: `../quality-audit-2026-12-05/unseen-production-c799c31c.json` (75 queries, all HTTP 200).
