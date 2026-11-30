# Release 2026-11-30 — `d9e3f35`: audit answers spell out every finding; the two family judges run locally

| | |
|---|---|
| Build commit | `d9e3f35` (branch `PR/audit-judge-2026-11-30`) |
| Production | `https://miner-jn7gb0vyn-wukong4.vercel.app`, `dpl_A6uzbxJdDJSKbMRT95a626HaRE58` (promote answered 409, already current) |
| Rollback | `miner-osw9lf64o` (`9b44bed`) |
| Gates (2026-11-30 ~09:10–09:20 UTC) | unit 1128/1128; preflight 7/7 in one run; watch 6126 active |

## Change, `/contract-audit` only

- `answer` and `summary` give each finding's class, function, severity, cause and a one-sentence fix. The manifest
  already described `summary` that way; it held one sentence before.
- The model is told to write fixes as sentences; pasted code blocks are stripped.
- A successful audit leaves out `receipt`, `checked_at` and `confidence`, and `source` reads
  "language model (Groq)". `?detail=full` returns every field. Errors keep everything.
- Preview has no `GROQ_API_KEY`, so real model output was first checked in production.

## Local judge

Packages downloaded with the owner's yes from `mrnetwork0001/Truvian`; keccak256 matches the registered hashes
(`bf8e8926…` registry, `7a6eb73d…` audit). Applied to MiniCheck with the repo owner's `tg-eval/mc/train/score.py`
(`judge.py` here). Files and weights are not committed.

| Measure | Local | Published |
|---|---|---|
| Registry, our old answer shape | 0.43 | 0.41, 0.65, 0.66 (e83–85) |
| Registry, praman's answer | 0.80 | 0.91–0.93 |
| Audit, six contracts, old build | 0.36–0.40 | 0.034, 0.902 (e84, e85) |
| Audit, six contracts, this build, live replies | 0.73 | not yet scored |

## Not verified

- The network's questions and its exact rendering of an answer are not known. Local numbers are not predictions.
- No epoch has scored this build. One of the six contracts (a block-randomness lottery) scores near zero in every
  layout tried; cause not established.
- Scores move sharply with small field changes, so some of the gain may not carry to other questions.

## Registry: measured, not changed

A record holding only the company facts, a short receipt and the licence notice scored 0.76 on seven companies not
used to choose it, against 0.43 today. It needs `verdict`, `sources`, the register fields, parents and US-filer data
out of the default reply. The signed manifest says those are returned, so this waits for the owner.
