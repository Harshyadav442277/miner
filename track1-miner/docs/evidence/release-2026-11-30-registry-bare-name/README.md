# Release 2026-11-30 — `9b44bed`: a company asked by its bare name; epochs 80–83 read

| | |
|---|---|
| Build commit | `9b44bed` (branch `PR/miner-livecert-epoch-c887b7`) |
| Preview | `https://miner-bd2nv91ix-wukong4.vercel.app` |
| Production | `https://miner-osw9lf64o-wukong4.vercel.app`, `dpl_EUHAYJdcehv5FSWQmHPYQmwq6yRj` (promote answered 409, already current) |
| Rollback | `miner-k5xycueco` (`be96bac`, `dpl_FofoP2hTLoSeZwnHaYrcsPPtux38`) |

## Change

`/company-registry?company=Siemens&jurisdiction=DE` answered `not_found` (read from production 2026-11-30 ~01:40 UTC)
while GLEIF's own search for that name and country returned `Siemens Aktiengesellschaft`. The spelled-out legal form
counted as a second word of the name. It is now ignored when names are matched. No score effect is observed, and the
network's scoring question is not known to us.

## Gates (2026-11-30 01:45–01:55 UTC)

| Gate | Result |
|---|---|
| Unit tests | 1125/1125 |
| Preflight, one run | 5/7: param shapes, intent answers, hostile inputs, upstream health, no-regression (8 identical) passed |
| — unit + live suite | 1 failure, `news.test.js` "unanswerable topic" (upstream 429); passed alone |
| — verify-deploy | failed twice on p95 latency (7.7 s inside preflight; 11.0 s alone, `untrusted-root.badssl.com`); the third run passed, p95 295 ms, probably from cache |
| Fresh `/ssl-check` (01:58 UTC) | kernel.org 200 in 0.36 s; sqlite.org 200 in 0.47 s |
| CI on the pull request | `miner` pass, 39 s |
| Watch 6126 | endpoint ok 387 ms, activation active |

## What epochs 80–83 showed (read 2026-11-30 ~01:28 UTC; e83 was still scoring)

- `/miner-status?miner=livecert`: 44/44 `online`.
- Judged intents (generic adapter `2d70a848`), our non-zero mean: 0.133 in e72–78 (216 rows), 0.140 in e80–83
  (121 rows). Zeros 6 then 11. `be96bac` is kept.
- Epoch 80's eight zeros were all scored between 14:30:58 and 14:32:48 UTC on 2026-11-29. Our logged calls on those
  routes in the 40 minutes before all answered 200. Cause not established.
- Two family adapters are new: `SMART_CONTRACT_AUDIT` (`7a6eb73d`, e82) and `CORPORATE_REGISTRY_LOOKUP`
  (`bf8e8926`, e83). Top scores there are 0.90–0.94; other judged intents top out near 0.1–0.4.
- Company registry e83: ours 0.406 (rank 10 of 20), top 0.933. Cause not established.
- Smart contract audit e82, e83: no row for us. The archive shows no audit request between 22:52 UTC and the e83
  scoring at 01:09; e82's last was 19 minutes before its scoring.

## After the deploy (read 2026-11-30 01:58 UTC)

44/44 `online`. Five rows scored since 01:50 UTC (academic, wallet, transfer, IP, headlines), none with a
`failure_reason`. The newest archive artifact ends 01:30 UTC and holds no request served by this build.

**Rollback trigger:** a `failure_reason` or non-2xx on our rows after this build → promote `miner-k5xycueco`.

## Not verified

Any score change, and that the network ever asks the bare-name shape this fixes. The two family adapters were not run
locally; their packages are not in `tg-eval/champions`.
