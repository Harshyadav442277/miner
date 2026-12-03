# CHAT_COMPLETION: the receipt is left to `detail=full` — measured under the live judge (adapter 411)

Written 2026-12-03 ~22:00 UTC (03:30 IST Dec 4). **Code change only; not deployed** (needs the owner's yes via `release-miner`).

## Why

`GET /engine/v1/intents/CHAT_COMPLETION_GENERAL` (read 2026-12-03 21:40 UTC): judge = Evaluator adapter registration 411,
hash `c27d5b15…5b05`, active since 2026-12-01 08:08 UTC. Our chat scores under it (`/scores?intent=CHAT_COMPLETION_GENERAL`,
epochs 94–110): 0.04–0.92, rank 3–11, against rank 1 at 0.96–0.99 (a1-preflight, chat-hn-best). Epoch 92 (rank 5, 0.155) still carries `adapter_hash` 2d70a848 (the generic judge) and epoch 94 is the first with c27d5b15; in
epochs 86–92 we were rank 1–5 at 0.15–0.22 (the Nov 30 lean release was measured on the generic judge, not this one).

## Method

- Adapter downloaded 2026-12-03 ~21:50 UTC with the owner's yes, from the URL the node publishes
  (`https://tga1.zkasuran.dev/_pkg/c27d5b15….safetensors`, 12,608,752 bytes) to `C:\Users\hyada\tg-eval\adapter-411\`.
  **keccak256 of the file = the registered hash** (sha256 is `5706147907…`; the registry uses keccak, `tg-eval/mc/train/hashes.py`).
  Header: class judgment, foundation `minicheck-deberta-v3-large`, max_tokens 512, rank 16, intent CHAT_COMPLETION. Never executed.
- Scored with the local harness (`tg-eval/mc/train/score.py` Scorer, sigmoid of logit[1]−logit[0]), question = the feed's
  `question.text`, answer = the result JSON with sorted keys (the rendering of `holdout.py`, Nov 30).
- Rows: the newest 2,500 rows of `GET /daemon/api/questions` (read 03:10 IST), 134 chat rows, 130 with a result.

## Check that the local judge is the live one

| Miner | rows | local, whole result JSON | live epochs 94–110 |
|---|---|---|---|
| a1-preflight (rank 1 in epoch 110) | 25 | 0.974 | 0.970 (epoch 110); top 0.96–0.99 in epochs 94–110 |
| txlens | 7 | 0.804 | 0.672 (epoch 110) |
| livecert (ours, as served) | 97 | 0.680 | 0.04–0.92 over epochs 94–110; 0.660 in epoch 110 |

Scoring `brief`, `answer` or `reply` alone gives 0.01–0.34 (ours 0.02, 0.02 and 0.14 on average; a1-preflight 0.01–0.07), far from
the live scores, while the whole JSON matches them, so the judge reads the whole JSON.

## Result (our 97 answers; `ablate411.json`, `ablate411.py`)

| Layout | mean | higher than as served | min |
|---|---|---|---|
| as served (with `receipt`) | 0.680 | — | 0.154 |
| **without `receipt`** | **0.997** | **97 / 97** | 0.980 |
| without `receipt`, `checked_at` | 0.998 | 97 / 97 | 0.998 |
| without `receipt`, `reason` | 0.403 | 24 / 97 | 0.002 |
| only `answer`, `brief`, `reply`, `verdict` | 0.623 | 47 / 97 | 0.002 |
| a1-preflight's shape (answer = reply, `confidence`, `found`, `model`) | 0.994 | 97 / 97 | 0.978 |
| `answer` = `reply`, no receipt | 0.997 | 97 / 97 | 0.987 |
| without `receipt`, verdict word stripped from the texts | 0.996 | 97 / 97 | 0.973 |

`tokcheck.py`: not truncation. As served the rendered answer is 380–709 tokens (13 of 97 over the 512 limit); those under 450
tokens score 0.630 as served and 0.996 without the receipt. Without it every row is 204–373 tokens.

Shipped: drop `receipt` only (`src/envelope.ts`, `/chat` lean). `reason` stays (dropping it takes 0.997 to 0.403). `answer`=`reply`
and `checked_at` removal add nothing measurable (0.997 → 0.998), so they are not changed.

## Limits — read before relying on this

- Local judge on our own feed answers; the live epoch score uses its own sample of questions and an unpublished rendering
  step. The local numbers reproduce the live ranking, which is the only check that the rendering matches. A live epoch after
  a release is the real test; none exists yet.
- The 97 rows are forecast-style questions (HN stories, trial updates, FDA approvals; 2 user rows). Long non-forecast replies
  were not tested: **the Groq key in `.env.local` returned HTTP 401 on 2026-12-03 ~21:51 UTC** (whether the key was rotated is unconfirmed, G23),
  so no fresh model answers could be generated. A 150-word reply with `reason` = `reply` is ~+120 tokens, so it stays near 500.
- **Epochs 98 and 104 are not explained.** Our rows there read 0.060 (rank 11) and 0.036 (rank 9) with no `failure_reason` and the
  same adapter; the lowest local as-served row is 0.154, so removing the receipt is not shown to cover them.
- `detail=full` still returns the receipt; answers with `error` keep it. The README and the submission pack say "most routes
  carry a receipt": chat's default answer no longer does (web search, fact check and contract audit already did not).
- Other judged intents may carry the same penalty under their own adapters; not measured here.

## Release (owner: "Deploy", 2026-12-03 ~22:08 UTC)

Build `ab1fbf67`. Preview `miner-k7eopfhsb-wukong4.vercel.app` (`preview-probes-ab1fbf67.txt`; chat answers `upstream_unavailable` there, no Groq key).
Production `miner-d74hnz2tc-wukong4.vercel.app`, aliased `miner-wine.vercel.app` ~22:11 UTC. Rollback `miner-qfsdod2ek` (`d2edea2`).
Checked on production: `/chat` default keys `answer,brief,checked_at,reason,reply[,verdict]` (no receipt); `detail=full` adds
`confidence,licensing,receipt,source`; watch 6126 `activation=active`. Full preflight was not run.
