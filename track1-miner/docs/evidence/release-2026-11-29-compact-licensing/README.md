# Release 2026-11-29 — `be96bac`: compact licensing in answers, under the new 512-token judge

| | |
|---|---|
| Build commit | `be96bac` (branch `PR/improve-2026-11-29`) |
| Production | `https://miner-k5xycueco-wukong4.vercel.app`, `dpl_FofoP2hTLoSeZwnHaYrcsPPtux38` (promote answered 409, already current) |
| Rollback | `miner-l3q8rjayi` (`0fb2186`, `dpl_6RCxUvogrPrmU5VcsB7HepwBna7q`) |

## What changed on the network (read 2026-11-29 ~13:00 UTC)

- **New judge.** anjoman.ai/docs/scoring/current-models (updated 2026-11-28): the evaluator foundation is
  MiniCheck-DeBERTa-v3-Large, **512-token maximum**. Every judged intent now shows one adapter hash, `2d70a848…`.
  From epoch ~68, top scores on judged intents fell from ~1.0 to 0.1–0.4 for every miner (`scores-since-0fb2186.txt`).
- **Rank is not the epoch score.** In 10 of 12 sampled epochs, rank 1 was not the top score (e.g. CHAT e76: rank 1
  scored 0.078, we scored 0.1025 at rank 3). The docs say ranking uses "current evaluation results and availability".
- **Disqualification since 2026-11-27.** anjoman.ai/docs/miners/requalify-miner: no usable answer (a timeout or any
  non-2xx) in 2 epochs in a row disqualifies an intent until the owner calls `requalifyMiner`. Checked
  `/miner-status?miner=livecert`: **44/44 online**; our last 100 scoring rows have no `failure_reason`.
- **Our answers are not reshaped.** The Daemon feed's `result` for our rows is our whole JSON, keys sorted
  alphabetically; for txlens the node reduced one to the intent's fields. The licensing block (up to ~180 tokens)
  therefore sat ahead of scored fields: a sanctions answer's `matched` began near token 520 (estimate, 3.6 chars/token).

## Change

`be96bac`: answers carry `licensing: {endpoint_status, ledger, notices?, not_called?}`. The per-source list is
in `/sources`; every attribution notice is kept. Sanctions answer ~936 → ~794 tokens (preview). That this raises a
score is **not observed**.

## Gates (2026-11-29 13:30–13:45 UTC)

| Gate | Result |
|---|---|
| Unit tests | 1124/1124 |
| Preflight | 6/7. The unit+live suite failed on two `paperfraud` live tests: OpenAlex answers 429 to this machine (`curl` at 13:47 UTC). Production read OpenAlex normally at the same time (paper fraud and `/papers` answered). |
| Watch 6126 | endpoint ok 391 ms, activation active |
