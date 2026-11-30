# Release 2026-11-30 — `05ad74a`: chat and web search answer without judge-penalised metadata

| | |
|---|---|
| Build commit | `05ad74a`, on top of `07f3f6d` |
| Preview | `https://miner-9jncs0zjd-wukong4.vercel.app` |
| Production | `https://miner-ab8y57rz8-wukong4.vercel.app`, `dpl_4S14m4eFwQ5Cvd6ZgDTySVx6Bk48` (promote 409, already current), ~18:10 UTC |
| Rollback | `miner-cjwu8g73z` (`07f3f6d`) |
| Ask | Owner: "improve chat completion, sanctions screening, web general further" |

## Measured (generic judge `2d70a848`, node render template, keys sorted; `holdout.py`, `holdout-scores.txt`)

Layouts were chosen by single-key and greedy ablation on one set and checked on answers not used to choose them.

| Intent | Rows | As served | Shipped layout | Higher on |
|---|---|---|---|---|
| CHAT_COMPLETION | 182 held out | 0.174 | 0.211 (no `source`, `confidence`, licensing) | 158 |
| WEB_SEARCH | 30 fresh production answers | 0.149 | 0.178 (no licensing, `receipt`, `confidence`, `direct_answer`, `brief_basis`, `articles`) | 22 |
| SANCTIONS_SCREENING | 45 fresh | 0.153 | no change: every layout lower (≤ 0.150) | — |
| FACT_CHECK | 23 | 0.144 | no change: answer-led-by-reason 0.143, trims ≤ 0.144 | — |

Chat with `source` kept but licensing and confidence dropped measured 0.152, so `source` goes too; the receipt still
names the Groq call. The sanctions in-sample gain (0.125 → 0.177) did not hold on fresh rows.

## Gates (no full preflight: G397, an epoch may be scoring)

Unit 1141/1141 in the build tree. Production: chat answered Canberra (lean; `detail=full` has every field), web
search answered the Fed question with `sources`, audit answered, watch 6126 active (`watch.txt`). Error answers keep
every field (unit tests). No epoch has scored this build.
