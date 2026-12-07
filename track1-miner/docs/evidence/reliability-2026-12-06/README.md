# Reliability evidence, 2026-12-06/07 (QUALITY worker)

Target: production `miner-wine.vercel.app` = `b30f49ec`. Our own direct calls: availability and capacity evidence only, never use or demand.

| Record | File | Result |
|---|---|---|
| Capacity, ALONE (no held-out run at the time), `/ssl-check` (non-model, no rate-limited upstream), 10 callers, 60 s, 2026-12-06 10:41:43 UTC | `capacity-ssl-c10-60s.json` | 2,020 requests, 0 errors, 33.67 requests/s; p50 252 ms, p90 313 ms, p99 839 ms, max 10,207 ms; 509 uncached (p50 281, p90 559, p99 4,237). Previous (2026-11-16): 1,691 requests, 0 errors, p50 301, p99 1,385. Same command and route |
| Availability, GitHub-runner sweeps since 2026-11-17 | `availability-figures.md` section B | 52 sweeps, 2,236/2,236 calls answered (100.00%), 52/52 sweeps with all 43 routes up; p50 312 ms, p95 2,853 ms |
| Availability, laptop sweeps every 30 min from 2026-12-06 10:39 UTC | `availability-figures.md` section A | see that file for the final count; every call answered so far; p50 514 ms, p95 4,769 ms |
| All GitHub history since 2026-11-04 | `availability-gh-history.md` | 97 sweeps, 3,885/3,889 calls (99.90%); the four failures predate 2026-11-17 |

Caveats, stated rather than rounded off:
- **The uptime workflow is not every 30 minutes.** GitHub ran it about 2 to 3 times a day (7 runs between 2026-11-27 and 2026-12-06); "52 sweeps in 19 days" is the real density. The 30-minute record is the laptop loop.
- **Single vantage, residential network.** A sleep gap is "no observation", not downtime: the loop died 2026-12-06 18:01 UTC and was restarted 2026-12-07 03:39 UTC; there is also a 52-minute gap at 14:39 to 15:31.
- Per-route p50/p95 with n are in `availability-figures.md`; the window spans many deployments, not only `b30f49ec`.
- Not tested: capacity on a model-backed route (shares Groq quota with validators' liveness checks, by design), and any concurrency above 10.
- The model routes took p95 up to 4.8 s from the laptop (translate, papers, research); the slowest laptop call is in the figures file.
- Repository variable `REGISTRATION_ID` is stale (6126, not 6347): the sweep job does not use it; the `check` job (manual dispatch only) does.
- The laptop sweep at 2026-12-07 03:41 UTC shows 3 failed calls (`/classify`, `/research-synthesis`, `/fact-check`, status 0, `TypeError` = the fetch itself failed). The unit and live suites were running on the same machine and the laptop's network was degraded (see G456): count these as "no observation", not miner downtime. `availability-figures.md` keeps them in the raw counts.
