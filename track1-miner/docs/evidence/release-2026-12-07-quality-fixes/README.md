# Release 2026-12-07 ~18:36 UTC (00:06 IST Dec 8): quality fixes

Owner: "Yes, release it", answering the question about `5e1504bb`.

| | |
|---|---|
| Build commit | `5e1504bb` (on `origin/main`; CI success) |
| Preview | `miner-d80y83azf-wukong4.vercel.app`, `dpl_C1JNRxkAW2wveHwKGZoiimbG158m` |
| Production | `miner-fsdp1gzw2-wukong4.vercel.app`, `dpl_8wJNEJopwBGxAXipSxAz6DZB1hYL` |
| Rollback | `miner-8tau0zw06-wukong4.vercel.app`, `dpl_8WSjL6G21YwFp553NrxBZGLbHt58` (`2150ac7d`) |

## Gates

| Gate | Result | Note |
|---|---|---|
| unit on the exact tree | 1360/1360 | fresh tree outside OneDrive, before the deploy |
| preflight | 6/7 | `preflight.txt`: unit+live, verify-deploy, param shapes, intent answers, hostile inputs, no-regression pass |
| upstream health | failed in preflight, passes alone | publicnode Ethereum RPC "fetch failed" once; alone 0 primary failing (`upstream-health-alone.txt`) |
| registration 6347 | active, endpoint ok | `watch.txt` |

## Behaviour

- `preview-probes.txt`: changed routes plus `/ssl-check` and `/health`, via `vercel curl`.
- `production-after.txt`: the five requests of `../quality-fixes-2026-12-07/production-2150ac7d-before.txt`. Packages
  nobody published now get no verdict, the JSON query screens the name, "GBP" is not a party, and the URL answer says the
  page was not read (its verdict is still "safe").

## Correction found during the preview

Held-out H179 ("3,000 characters in, one sentence out") was misgraded. Its `translation` field held 7,153 characters;
only `answer`, the first sentence of every reply (`envelope.ts`), was one sentence. The `incomplete_translation` guard in
this build therefore answers a failure that has not been observed. It cannot fire on a complete translation. The real
defect, a long translation whose `answer` is only its first sentence, is open (GAPS G472).
