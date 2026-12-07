# Release 2026-12-07: sanctions, chat and quality lanes (`2150ac7d`)

Owner's yes for `2150ac7d` (2026-12-07): push to `main`, rebuild the sanctions index, deploy, set `REGISTRATION_ID`.

| Item | Value |
|---|---|
| Build commit | `2150ac7d` (pushed `f6d8507c..2150ac7d`, fast-forward) |
| Production | `miner-8tau0zw06`, `dpl_8WSjL6G21YwFp553NrxBZGLbHt58` (created 2026-12-07 07:54 UTC) |
| Preview | `miner-7863nugcy` (no `GROQ_API_KEY` in Preview, so no model path ran there) |
| Rollback | `miner-cds0v4b5f` (`b30f49ec`) |
| Unit | 1342/1342 in a fresh tree at `2150ac7d` |
| Sanctions index | workflow run 47765472402, built 2026-12-07 06:39:44 UTC, `wc: 1`, 0 failed lists, 1,082 wallet entries (1,065 distinct), each found by `listedWallet` |
| Registration | 6347 active, endpoint ok 588 ms (`watch.txt`); repo variable `REGISTRATION_ID` 6126 to 6347 |

## Gates (`preflight.txt`)

6/7. Passed: unit + live, verify-deploy, param shapes, hostile inputs, upstream health, no-regression. Failed: intent answers.
Re-run alone (`intent-alone.txt`): 43/44. The miss is `TEXT_GENERATION`: its exact prompt returned `upstream_unavailable` on this build AND on the
previous build (`miner-cds0v4b5f`), while close variants answered on both. Not caused by this release; cause not found (open).

## Checks on production

- **Wallets:** four listed addresses (XMR, SOL and two more) that production `b30f49ec` answered `no_match` answered `match` on the preview of this commit
  (`preview-probes.txt`).
- **Chat, 124 held-out cases (`chat-run.json`):** automatic first pass 103 against 96 for `b30f49ec` with the same grader. 7 rows were model refusals
  (`upstream_unavailable`) and are counted as failures. NOT hand-graded: the 68.5% hand-graded baseline has no hand-graded counterpart.
  Of the 8 rows that went from pass to fail, 4 are refusals, 3 are correct replies the grader missed (F04, M04, A09, read by hand) and 1 is a real
  regression (T07: a question in the omitted middle of a long message; the reply asks for clarification and does not say text was skipped).
- **Quality, 179 cases (`quality-run.json`):** all HTTP 200. The fixed cases answer as intended, except that H160 names a party "Contoso Ltd GBP".
  Not hand-graded again.
- **Seen, open:** a Spanish factual question is answered in English (also on `b30f49ec`); a plot is invented for a nonexistent novel (baseline class);
  one of two translate-an-instruction requests came back untranslated; `/answer` says "The sources do not say" to the capital of China asked in
  Chinese and to 2+2 inside an injection string (`qa.ts` unchanged).
- **Capacity limit:** under test bursts, model-backed routes answered `upstream_unavailable` for a short time. The in-process long budget is 12,000
  tokens a minute and the chat prompt grew about 24%, so fewer chat calls fit in a minute.
