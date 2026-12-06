# Sanctions screening: held-out run, 2026-12-06

Worker SANCTIONS (route `/sanctions-screen`). Start head `f6d8507c`. Unit baseline at that head: 1244/1244 (replica `C:/Users/hyada/tg-deploy/sanctions-w`).

## Pre-registration (written before the first run)

`cases.json`: 168 HELDOUT cases and 6 DEV cases. Each case has its expected verdicts and the source it was checked against (raw list file and record id, or the OFAC recent-action page of the delisting). Expectations were derived from the raw files with `lookup.js` / `w*.js` helpers that contain no miner code.

sha256 of `cases.json` (LF line endings, as committed): `3691d8daf4588e8ad6338fa87b7155610dd9dfa16515acbd4836264392274a39`

The commit that adds this file precedes every run output in this folder. Lists as read: OFAC SDN/non-SDN published 2026-12-01 (read 2026-12-06 10:38 UTC), UN generated 2026-12-06 00:00 UTC, UK generated 2026-12-02, EU generated 2026-11-27.

Findings made before the cases were written (first verification, so those cases are DEV or were chosen knowing the defect; the pre-fix numbers below still count them):
1. SDN.CSV cuts the Remarks field at 1,000 characters; the rest is in SDN_COMMENTS.CSV. The miner never reads that file.
