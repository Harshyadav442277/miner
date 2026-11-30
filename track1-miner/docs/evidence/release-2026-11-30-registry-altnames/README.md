# Release 2026-11-30 — `d47c308`: registry finds names the network asks in other spellings

| | |
|---|---|
| Build commit | `d47c308` (branch `PR/minor-performance-investigation-d5cdbe`), on top of `d37b711` |
| Preview | `https://miner-g0i80b404-wukong4.vercel.app` (probes: `preview-probes.txt`) |
| Production | `https://miner-lhkfeonmh-wukong4.vercel.app`, `dpl_7kcYSmYv8dWFWSkZeRFQobPy6Qwm` (promote answered 409, already current) |
| Rollback | `miner-po8prpqot` (`d37b711`, `dpl_FErnfHNpokbckTwhjk1181jvkKEP`) |
| Deployed | 2026-11-30, before the 13:14 UTC watch check (18:44 IST) |

## What was found

Production before this release was `d37b711` (`miner-po8prpqot`, deployed 09:26 UTC by another session from the
unpushed branch `PR/audit-checked-at-2026-11-30`), not `d9e3f35` as MEMORY recorded. `d47c308` keeps that change.

The hosted request archive (run 46364374176, 2026-11-26 to 2026-11-30 11:31 UTC) shows `/company-registry` called
with a `jurisdiction` answered `not_found` 63 times and `found` 38 times; all 5 such calls after 09:26 UTC were
`not_found`. Calls without a jurisdiction were found 55 of 63 times. The Daemon feed shows the network's question
shapes, e.g. `{"company":"Kraken (Payward, Inc.)","jurisdiction":"United States"}`. Probing production with those:

| Asked | GLEIF holds | Production before | `d47c308` |
|---|---|---|---|
| Kraken (Payward, Inc.) / United States | PAYWARD, INC. | not_found | found PAYWARD, INC. |
| Maersk / DK | Maersk A/S | not_found | found Maersk A/S |
| NEXT P.L.C. / GB | NEXT PLC | not_found | found NEXT PLC |
| Huawei Technologies Co., Ltd. / CN | 华为技术有限公司 (other name: the English one) | not_found | found, answer leads with the English name |
| Garantex Europe OU / Estonia | nothing | not_found | not_found (competitors say the same) |

13 other network-asked companies answered the same before and after (`live-reg` run, 2026-11-30 ~12:30 UTC).

## Change, `/company-registry` only

- The fallback search also tries the name in brackets, the name before them, and a dotted legal form undotted.
- Short legal forms (A/S, ApS, AB, Oy, AS…) are dropped from registry name matching only; sanctions is unchanged.
- With nothing found, a GLEIF full-text search runs and keeps only records whose legal, other or transliterated name
  matches the asked name exactly.
- A legal name in a non-Latin script leads the answer with the Latin name GLEIF files beside it.

## Local judge (registry family adapter `bf8e8926…`, same harness as `release-2026-11-30-audit-judge/judge.py`)

Question rendered as the feed shows it; answer as the whole JSON reply, keys sorted.

| Company | Production before | `d47c308` (local server) |
|---|---|---|
| Kraken (Payward, Inc.) | 0.172 | 0.319 |
| Maersk | 0.331 | 0.683 |
| NEXT P.L.C. | 0.160 | 0.158 |
| Huawei Technologies Co., Ltd. | 0.201 | 0.913 |
| Coinbase Global, Inc. (unchanged path) | 0.299 | 0.300 |
| PRUDENTIAL P.L.C. (unchanged path) | 0.182 | 0.181 |

Local numbers are not predictions: the audit build measured 0.73 locally and the network scored it 0.14 in e86.

## Gates (2026-11-30, up to 13:14 UTC)

| Gate | Result | Note |
|---|---|---|
| Unit (build tree, `node --test`, live skipped) | 1135/1135 | before deploy |
| Unit + live suite | FAIL | only the paperfraud live test: OpenAlex answers 429 to this machine (known, GAPS 2026-11-29) |
| verify-deploy | FAIL, re-run FAIL | badssl hosts time out after ~11 s; a different host each run. A/B on the same hosts: the previous build returned `unreachable` once too, and `wrong.host` later answered `hostname_mismatch` on this build. `/ssl-check` code is unchanged |
| param shapes | PASS | |
| intent answers | 43/44, re-run 43/44 | failing intent moved: research outage wording, then ONCHAIN_METRIC (Blockscout did not answer) |
| hostile inputs | PASS | |
| upstream health | PASS | |
| no-regression | PASS (8 identical) | |
| watch 6126 | active, endpoint ok | `watch.txt` |

Not a clean 7/7. No failure is on the changed route, and each failing gate failed on a different upstream when re-run.

## Not verified

- No epoch has scored this build. Whether the network's registry questions include these spellings again is unknown.
- Found answers still score 0.16–0.30 locally under the family judge; the field trim that measured 0.76 (G390) is
  not part of this release.
