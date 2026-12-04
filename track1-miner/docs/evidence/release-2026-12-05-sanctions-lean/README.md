# SANCTIONS_SCREENING_MATCH: compact default answer — measured under the live judge (adapter 48dc5cc9)

Written 2026-12-04 ~23:30 UTC (2026-12-05 05:00 IST). **Code change only; not deployed** (needs the owner's yes).

## Why
`/scores?intent=SANCTIONS_SCREENING_MATCH_GENERAL`: from epoch 110 (2026-12-03 14:31 UTC) the judge is adapter `48dc5cc9…29c5a`
(registration 780; `adapter_hash` on the score rows; earlier epochs 7ed30452). Our epochs 110–117: 0.000–0.194, rank 5–24
(0.129/r10 in epoch 117), top 0.97–0.995 (txlens). Epoch 106 was 0.843/r3 under the previous adapter.

## Method
Adapter downloaded 2026-12-04 with the owner's yes from the node-published URL (12,608,760 bytes), keccak256 = the hash
(foundation minicheck-deberta-v3-large, 512 tokens). Local harness as in `release-2026-12-04-chat-no-receipt/`. Question =
the feed's `[intent] SANCTIONS_SCREENING_MATCH_GENERAL → {"name": …}` text. Rows: 58 of ours from the newest 4,000 feed rows
(56 are wallet screens, 2 names) and 58 fresh production answers to a varied list (`collectSan.mjs`: 33 listed, 25 clear).
Reproduces live: our feed rows 0.148 (live 0.00–0.19); txlens 0.42 (names it answers in prose 0.99; its bare
`{lists,match_score,matched,matches,name}` rows 0.00).

## Findings (`ablateSan3.json`, `ablateSan5.json`)
- As served the rendered answer is ~1,000 tokens (median 1,013) against the 512-token window: licensing, lists_checked,
  reason, receipt, matches. Mean 0.105 over the 116 rows.
- Dropping licensing alone: 0.274; also lists_checked/lists_not_checked: 0.626; `answer,matched,name` only: 0.598.
- The answer sentence repeated as `summary` (as txlens does): `answer,matched,name,summary` 0.865 on feed rows (0.598 without).
- Wording: `No match for "X" was found on the … lists, screened against N records. This does not rule out other sanctions or
  watch lists.` and, for a hit, `"X" is a match / a possible match for "Y" on the LIST (programs; type), match score s. A name
  match alone does not establish identity.` raised feed rows 0.865 → 0.979. A fuzzy hit (score < 0.99) is worded "possible".
- Adding `checked_at` (kept: the signed manifest says every answer carries it) costs ~0.12; without it the layout is 0.90.
- Shipped layout, run through the real TypeScript on all 116 rows (`scoreLean.py`, `shipped-layout-rows.json`):
  **0.780 vs 0.105 as served, higher on 116 of 116.** Clear names 0.853, clear wallets 0.893, listed names **0.531** (min 0.179).

## Limits
- Local judge on our answers; the live epoch samples its own questions. It reproduced the live ranking for these rows.
- Listed names are the weak case (0.53): not improved further here. Feed traffic is 97% wallet screens by us, so the live
  mix may differ from the fresh set.
- `licensing`, `lists`, `lists_checked`, `lists_not_checked`, `reason`, `receipt`, `matches`, `closest`, `confidence` and the
  original sentence are now `detail=full` only. The Season II brief values licensing per answer: this moves it behind
  `detail=full` and `/sources` (as chat, web search and fact check already do). Owner's call whether that trade is wanted.
- Unknown and error answers are served whole. Wallet matches keep their own sentence.

## Release (owner: "go for production", 2026-12-04 ~22:50 UTC)
Build `b2a25328`. Preview `miner-4zfc2xy6c` (`preview-probes-b2a25328.txt`). Production `miner-o115ndfj6-wukong4.vercel.app`,
aliased `miner-wine.vercel.app`. Rollback `miner-d74hnz2tc` (`ab1fbf67`, chat change only). Checked live: default
`/sanctions-screen` keys `answer,checked_at,matched,name,summary`; `detail=full` returns all 18 fields; `/chat` answers;
watch 6126 `activation=active`. Full preflight not run. Not pushed.

## Second pass: listed names (2026-12-05 ~00:10 IST; `matchVar.py`, 30 listed-name rows)
Listed names were the weak case (0.507). Variants of the sentence: adding the list's long name ("US Treasury OFAC Specially
Designated Nationals (SDN) list") 0.62; plus the entity type 0.79 with both caveats; plus "screened against N records"
**0.853** (min 0.770). Without the identity caveat 0.247. The shipped sentence is that last variant, built from the
answer's own fields: `"X" is a match / a possible match for "Y" (type) on the LIST under the program P, screened against N
records, match score s. A name match alone does not establish identity. This does not rule out other sanctions or watch lists.`
Shipped TypeScript on all 116 rows: **0.869 vs 0.105 as served**, higher on 116/116; clear names 0.853 (fresh) and 0.893
(feed); listed names 0.845, min 0.728. Unit 1161/1161. The first release's 0.780 and 0.53 above are superseded.

## Release 2 (owner: "improve it and deploy", 2026-12-04 ~23:05 UTC)
Build `f4cb20fe`. Preview `miner-l6rbc1yt3` (`preview-probes-f4cb20fe.txt`). Production `miner-jyx07c4pu-wukong4.vercel.app`,
aliased `miner-wine.vercel.app`. Rollback `miner-o115ndfj6` (`b2a25328`, the first sanctions layout). Live: listed name
answers in the new wording, `/chat` answers, watch 6126 active. Full preflight not run. Not pushed.
