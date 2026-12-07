# Sanctions screening: held-out run, 2026-12-06

Worker SANCTIONS (route `/sanctions-screen`). Start head `f6d8507c`. Unit baseline at that head: 1244/1244 (replica `C:/Users/hyada/tg-deploy/sanctions-w`).

## Pre-registration (written before the first run)

`cases.json`: 168 HELDOUT cases and 6 DEV cases. Each case has its expected verdicts and the source it was checked against (raw list file and record id, or the OFAC recent-action page of the delisting). Expectations were derived from the raw files with `lookup.js` / `w*.js` helpers that contain no miner code.

sha256 of `cases.json` (LF line endings, as committed): `3691d8daf4588e8ad6338fa87b7155610dd9dfa16515acbd4836264392274a39`

The commit that adds this file precedes every run output in this folder. Lists as read: OFAC SDN/non-SDN published 2026-12-01 (read 2026-12-06 10:38 UTC), UN generated 2026-12-06 00:00 UTC, UK generated 2026-12-02, EU generated 2026-11-27.

Findings made before the cases were written (first verification, so those cases are DEV or were chosen knowing the defect; the pre-fix numbers below still count them):
1. SDN.CSV cuts the Remarks field at 1,000 characters; the rest is in SDN_COMMENTS.CSV. The miner never reads that file.

## Results (code at this worker's last commit; lists as of 2026-12-06 10:38 UTC; index rebuilt from the saved files with the fixed builder)

Pre-fix = `run-prefix.json` (code at f6d8507c, index built from the same files). Post-fix = `run-postfix.json`. Post-fix numbers are IN-SAMPLE for everything fixed after the run:
the pre-fix numbers are the held-out figures. The `cases.json` hash above is unchanged; DEV cases found later are in `cases-dev-added.json`.

| category | n | pre-fix ok / wrong+overconf | post-fix ok / wrong+overconf | hit recall pre -> post | clear precision pre -> post |
|---|---|---|---|---|---|
| individual | 14 | 14 / 0 | 14 / 0 | 14/14 -> 14/14 | |
| entity | 16 | 16 / 0 | 16 / 0 | 16/16 -> 16/16 | |
| vessel/aircraft | 8 | 7 / 1 | 7 / 1 | 5/6 -> 5/6 | 2/2 -> 2/2 |
| alias | 8 | 8 / 0 | 8 / 0 | 8/8 -> 8/8 | |
| delisted | 10 | 10 / 0 | 10 / 0 | 2/2 -> 2/2 | 8/8 -> 8/8 |
| common name | 7 | 1 / 6 overconfident | 6 / 1 overconfident | 6/6 -> 6/6 | |
| DOB | 6 | 6 / 0 | 6 / 0 | 6/6 -> 6/6 | |
| typo | 8 | 8 / 0 | 8 / 0 | 8/8 -> 8/8 | |
| order / titles | 11 | 8 / 3 wrong | 11 / 0 | 8/11 -> 11/11 | |
| partial (one word) | 4 | 0 / 4 wrong | 4 / 0 | 0/4 -> 4/4 | |
| script | 14 | 9 ok + 5 weak (unknown for a listed original-script name) / 0 | 14 / 0 | 5/10 -> 10/10; 4 unreadable stay `unknown` | |
| innocent | 22 | 21 / 1 overconfident (Petrobras possible) | 21 / 1 | | 21/22 -> 21/22, false match 0 |
| robust | 13 | 9 + 1 weak / 3 wrong | 10 + 1 weak / 2 wrong | 2/6 -> 3/6 | |
| wallet (incl. 6 DEV) | 33 | 11 / 22 wrong+overconf | 33 / 0 | 6/27 -> 27/27 | 5/5 -> 5/5 |
| **all** | **174** | **128 ok, 6 weak, 8 overconfident, 32 wrong** | **168 ok, 1 weak, 2 overconfident, 3 wrong** | | |

Remaining wrong/overconfident post-fix: ves-06 (IMO), rob-01 (injection extracts "not"), rob-13 (JSON in name), com-07 (single exact listing stays `match`), inn-11 (Petrobras, near match PETROPARS 0.931).
Every pre-fix wrong or overconfident case, with its output, is in `run-prefix.json` (`result` other than ok).

Recall check, `qualEval.js` on the 220-party sample (`qualeval-postfix.json`); earlier figures from `../sanctions-quality-2026-12-05/after-exhaustive.json`:
exact 100.0 (was 100.0), alias 100.0 (100.0), first_last 100 (100), lower_nopunct 95.2 (95.2), drop_middle 95.9 (95.9), typo_swap 98.9 (99.5: 2 misses of 182; one is the known
"OMSKIY-103" punctuation join, the other `Houmam JAZAI'RI` splits at the apostrophe; the sample is not identical because the UN/UK aliases changed, so this is not a same-input comparison),
innocent names: false `match` 0 of 87 (was 3), possible 8 (was 5), clear 79 (79). Wallet sweep: 1,082/1,082 listed addresses match with the right id, 0/1,082 mutants match.
Unit 1280/1280 (baseline 1244). Live suite not run. "Checked" = read from the raw file or OFAC page in this session (all but the cases marked `read` in `cases.json`).
