# MEMORY.md — Track 2 session continuity

**Read this first every Track 2 session.** Update at session end.

The Season I log (Aug 27–31: rank_answer slots, calibration, registration 1882) was cut on 2026-10-29. Its modules
and files were deleted on 2026-10-18/23 and its links no longer resolved: `git log -p -- track2/MEMORY.md`.
`claude/wasm-track-2-quality-e21db3` was merged into `codex/rank1-14-intents` on 2026-10-29.

---

## 2026-12-08 ~08:50 UTC: sentiment `m1` trained after the close; 42/45, one short of the bar; not registered

- Details and numbers: [adapter/sentiment/README.md](adapter/sentiment/README.md). Nothing published, served or signed.
- Next, only if a later round with published rules wants it: publish the file, add it to `extend_fc.ps1`, run
  `check_executor.py` (never poll the proxy from a script), then the owner registers.

## 2026-12-08 ~07:55 UTC: 1130 rejected 25/30 (foundation 25/30); owner wants 27/30 next time

- Entry for 1130 was signed at 06:56 UTC (201). Verdict 07:50 UTC. Nothing new can be judged before the 08:00 close.
- Node's 45 saved public sentiment pairs (eval only, with a repeat): foundation 38, `ftref` 40. Shared misses: 3 critic
  one-liners (one repeated), 1 tweet, 1 product review. `ftref` trained on Amazon reviews only.
- Proposed, not approved: add `stanfordnlp/sst2` train parquet (3,110,458 B) and `cardiffnlp/tweet_eval` sentiment train
  (3,781,982 B), licences unread, drop sentences found in the saved pairs; register only at 43/45 or better.

## 2026-12-08 ~06:55 UTC: server restarted again; signing page restarted

- The watchdog, front and tunnel had been dead since ~02:31 UTC (cause not read; the 10-minute watcher had failed
  and sent no alert). Restarted 06:54; sentiment and sanctions `check_executor.py` PASS through the proxy.
- 1130 pending, 15 ahead, none decided since 05:42 UTC: no verdict expected before 08:00. 1210 (sanctions n2b,
  registered 01:56 by the owner) pending.
- Signing page restarted (127.0.0.1:8787, from the `anjoman-submission-api-bcb806` worktree). It has a 1130 entry;
  `h2-submit-results.jsonl` shows no 201 for 1130 yet.

## 2026-12-07 ~18:20 UTC (23:50 IST): last evaluator = INVOICE_LEDGER_RECONCILE; server restored; entries close Dec 8 08:00 UTC

- The scoring server (watchdog, tunnel, front, backend) had been dead since ~11:20 UTC. Restored ~17:58 UTC
  (`tg-eval/mc/executor`: start `watchdog.ps1` detached, then `& extend_fc.ps1 -Phase start`). `check_executor.py` PASS
  through `runnable-proxy.vercel.app` for CHAT_COMPLETION (1056) and sanctions. The node called 1056 right after.
- This session owns the executor (agreed with the "Anjoman hackathon submission API" session, which is retraining
  SENTIMENT_ANALYSIS in `runs/SENTIMENT_ANALYSIS/ftref`).
- Training: `runs/INVOICE_LEDGER_RECONCILE_ft/ft1` on foundation `ec915083…`. Bare foundation on the node's 45 captured
  public pairs: 34/45 (eval only; training rows share no 8-word run with them).
- **01:35 UTC Dec 8 result: do not register invoices.** `ft1/step-475` (keccak `0xde3b07c7…c741`, never published or
  served): val 74.5% to 84.8% on our generator, but **33/45 against the bare foundation's 34/45** on the node's pairs.
- 1056 (chat) was rejected: 23/23 against the foundation's 22/23 (needs +2).
- The owner registered **1130** SENTIMENT_ANALYSIS (18:48 UTC), served by this PC (`check_executor.py` PASS 01:35 UTC).
  32 pending ahead, about 6 decided an hour, so a verdict around 06:30 UTC is likely, not certain. 1122 (another
  team, same intent) is ahead of it. Keep the PC on, awake and online until 1130 is decided.
- **Outage 20:00:57 to 01:34:01 UTC (5.5 h), correcting the first note of 14 min:** Wi-Fi `VIT` disconnected at 20:00
  and the PC rejoined (`G-VIT`) at 01:32 (Windows WLAN events 8003/8001). It stayed awake; the tunnel could not resolve
  `api.trycloudflare.com`. 1130 was not reached in that time. Its registered file, runnable URL and hash match ours.
- ~01:39 to 01:48 UTC: `runnable-proxy` answered 403 (`X-Vercel-Mitigated: challenge`, seen from outside too). Cause:
  this session's watcher used `read -t N <> <(:)`, which returns at once in Git Bash, and hit the URL in a tight loop.
  Never poll the proxy from a script; use `sleep` in background scripts. Cleared by itself; nothing was changed.
- 01:51 UTC: sanctions `n2b` (same weights as n2, keccak `0x35f5915b…c8ac8`) served; `check_executor.py` PASS through
  the proxy. Advice to the owner: do not register it (no verdict before 08:00, leans "listed", would grade our miner).
- 1130's entry text is on the signing page (http://127.0.0.1:8787, the other session's).
- Next: if 1130 is active before 08:00 UTC, the owner adds it to the Evaluator entry; if not, change nothing.

## 2026-12-01 ~19:10 UTC — pack checked; not yet submitted as far as this session knows

- Branch `PR/evaluator-submission-552e2c` (`8a37ef6` + this note, pushed; contains PR #84). 315 and 348 re-read active
  champions 19:03 UTC; both files' Keccak-256 match. GAPS G416, G417.
- Next: the owner signs in at anjoman.ai/dashboard/submit (Track 2: WASM), pastes the pack, ticks 315 and 348 only,
  and submits before 23:59 UTC. The built-in browser was signed out; nothing was entered or sent.

## CURRENT — 2026-12-01 ~18:50 UTC · TWO CANONICAL ADAPTERS; SUBMISSION TEXT READY

- Season II adapter work lives outside this folder: `C:\Users\hyada\tg-eval` (training `mc\train`, hosting repo
  `hosting-minicheck` = github.com/Harshyadav442277/telegraph-factscore, branch `hosting/minicheck-v1`).
- `/api/wasm` (2026-12-01 ~18:45 UTC): 40 registrations from our wallet. Active champions: **315 TEXT_SUMMARIZATION
  (0.9565)** and **348 FACT_CHECK (0.7667)**. 346 SENTIMENT superseded by 409 at 08:20 UTC; 210 COA superseded by the
  foundation change; 527/528 pending material; the rest rejected or deregistered.
- Form text: [SUBMISSION_PACK.md](SUBMISSION_PACK.md). Runnable tunnels down (root GAPS G408); repo README stale (G409).
- The blocks below are history (pre-MiniCheck).

## 2026-10-31 18:45 UTC · COMPARATOR REGISTRATION WITHDRAWN; ADAPTER FORMAT CHANGED

- **Withdrawn:** the CRYPTO_PRICE comparator registration. FX_NOW is scored with no registered comparator; CRYPTO_PRICE_USD
  is blocked by its intent definition ("price_usd has no decimals"). Root GAPS G237 killed, G235 revised.
- **Adapter format changed (G34):** safetensors LoRA deltas on a shared Foundation Model; full-model `.wasm` refused.
  Our PEFT checkpoints exist, so no retraining. Blocked on Telegraph publishing `foundation.json` and the reference
  executor.
- **Available now without either:** evaluation material for intents LiveCert serves (signed upload, no gas). TASKS.
- Nothing signed or registered. The endpoint `livecert-comparator.vercel.app` stays up.

## 2026-10-31 · CRYPTO_PRICE COMPARATOR READY FOR REGISTRATION (withdrawn the same evening, above)

Owner: "Yes, pick a family" (an evaluator so LiveCert can be ranked; root GAPS G235, G237).

- **Picked CRYPTO_PRICE** (deterministic): 5 ranking-half truth sources, RelTol 1% spec, LiveCert serves
  CRYPTO_PRICE_USD from a licensed source. The evaluator is the existing comparator; comparators are still the V2
  format for deterministic families.
- **Built and deployed** the V2 runnable endpoint, [runnable/](runnable/): `https://livecert-comparator.vercel.app/<FAMILY>/runnable`
  (Vercel project `livecert-comparator`, wukong4; deploy copy `C:\Users\hyada\tg-deploy\runnable`). Serves
  CRYPTO_PRICE and WEATHER_CHECK from the exact hosted bytes.
- **Verified:** tests 6/6 (BigInt reference port, ~40k cases per family, twice; two mutants caught); live
  600/600 per family equal to the local scorer; hosted keccak equals the manifest; reference rule unchanged at kit
  HEAD `5fa5d68b`.
- **Blocked on the owner:** the wallet has 0 Sepolia ETH and 0 MACHINA. Runbook: [SIGN_S2.md](SIGN_S2.md), top.
- **Not verified:** that a live comparator makes the family scored (G237 is a hypothesis from one family).

## 2026-10-29 · V2 IS LIVE; THE EVALUATOR WORK MUST BE RE-CHECKED AGAINST IT

- **V2 docs (anjoman.ai/docs, updated 2026-10-27):**
  - Only float model adapters in WASM are accepted. "The older formats are refused."
  - `registerWasm(hash, url, prefix, feeAddress, runnableUrl)`, registered per family, with a runnable endpoint.
- **Devnode `/api/wasm`, 2026-10-29:** 7 families. Registration ids restarted, and 1882 is gone. Its Season I
  artifact, `calibration/dist/text_authenticity_v2.wasm`, was deleted from the tree the same day.
- **State carried from 2026-10-25 (below):**
  - Nothing is registered or signed.
  - The comparators and recipe are public in `telegraph-factscore` `season2-evaluators`.
  - The adapter package was never pushed.
  - Local kit and runs (~5 GB) are in `C:\Users\hyada\tg-eval\`; delete them only on the owner's say-so.
- **Next:** read `/docs/scoring/build-a-scoring-module`, `train-a-scoring-adapter` and `contribute-evaluation-data`
  on anjoman.ai. Then decide whether the comparators (`comparator/`) and the adapter (`adapter/`) port to V2, before
  any registration (G33). Deadline: Dec 1 23:59 UTC ([../RULES_SEASON2.md](../RULES_SEASON2.md)).

## 2026-10-25 · WASM WORK STOPPED: THE ORGANISERS SAY THE CURRENT WASM SYSTEM IS DEPRECATED IN DAYS

**What was said.** Ahmed Ali (Telegraph), on Discord, relayed by the operator in a screenshot: "i'd hold off on that
for now, as the current wasm system will be deprecated in couple of days". The operator: "no need to work on wasm".

**State left behind:**

- Nothing is registered or signed.
- **Public:** `telegraph-factscore` branch `season2-evaluators` at `2825b06`. It holds the comparators and the
  training recipe, with no adapter package.
- **Never pushed:**
  - adapter commit `d82ff64`, in `C:\Users\hyada\tg-eval\factscore`;
  - release `s2-evaluators-v1`, which was never created.
- **Why the last push failed:** `gh`'s active account had become `0xsaroj001`, and git uses `gh` as its login helper.
- **Local only, in `C:\Users\hyada\tg-eval\`:**
  - the kit and venv;
  - FEVER and the pairs;
  - both adapter runs, about 5 GB including two 1.2 GB packages;
  - `base-node`;
  - the built tools.
- **Delete `tg-eval` only on the operator's say-so.**

**What carries forward**, whatever replaces the WASM system:

- the pair generators (FEVER hard negatives, data gate passed);
- G32: the kit converts a different ModernBERT from the one it trains. The organisers have not been told.
- the exactness and fidelity checking approach.

**Next action:** none on WASM. Re-read the evaluator docs when the organisers announce the replacement.

## 2026-10-22 17:40Z · ADAPTER RETRAINED AND VERIFIED · RELEASE COMMIT d82ff64 AWAITS THE OPERATOR'S PUSH

- **Adapter.** Retrained in the node's architecture.
  - It scores 96.6% as the node computes it, and `verify_wide` PASS with Pearson 1.00000.
  - The package is `tg-eval/runs/LLM_OUTPUT_EVALUATION_node/LLM_OUTPUT_EVALUATION.wasm`, keccak
    `0x76f78441…88d02f77`.
- **Release clone.** The adapter is committed at `d82ff64`, on top of the pushed `2825b06`.
  - The operator runs step 1b of [SIGN_S2.md](SIGN_S2.md): `git push`, then `gh release create`, in PowerShell.
  - After that, hash the release-asset URL with `cmptool.exe hash`. The check is whether the hash matches row 1 and
    whether the URL follows GitHub's redirect.
- **Still blocked on devnode** for any registration.
- **Not yet done:** telling the organisers about G32 (the kit converts a different ModernBERT from the one it
  trains). That needs an operator-approved message.

## 2026-10-22 16:40Z · COMPARATORS PUBLISHED AND HOSTED-HASH VERIFIED · ADAPTER RETRAINING

- **Published.** The operator pushed `telegraph-factscore` branch `season2-evaluators` at `2825b06`. It holds the
  comparators, their check and the training recipe, with no adapter package. All 31 hosted comparator URLs were
  re-hashed at 16:38 UTC: 31 of 31 match [SIGN_S2.md](SIGN_S2.md) rows 2–32.
- **Not registered.** Devnode `/api/evalpool/status` still returned 404 at 16:36 UTC.
- **Adapter.** The first package `0xe54abbfe…` is withdrawn: it scores 81.0% as the node runs it (G32).
  - The retrain against `tg-eval/base-node`, which uses the node's architecture, restarted at 22:05 IST. Its log is
    `tg-eval/train_loe_node2.log`. The first retrain attempt died mid-epoch with exit 4; the cause is unknown.
  - Next: `eval_deployed.py` on the retrained adapter. Then convert with `--base base-node`, adapterbuild,
    `verify_wide`, a second release commit plus `gh release`, and row 1 of the sign list.

## 2026-10-22 ~08:00Z · 32 WASMs BUILT · RELEASE PREPARED, NOT PUSHED · WAITING ON DEVNODE

- **LLM_OUTPUT_EVALUATION adapter:**
  - 96.9% on 800 held-out test pairs.
  - The package is 1,205,363,765 bytes, keccak `0xe54abbfe…b067ed89`. Two builds are identical and the kit's
    node-load check passed.
  - Recipe: [adapter/llm_output_eval/](adapter/llm_output_eval/README.md).
  - Built files live in `C:\Users\hyada\tg-eval\runs\LLM_OUTPUT_EVALUATION\`.
- **Comparators:** 31, one per mission-bought deterministic intent. They score 234,848 cases exactly through the
  node's runtime. See [comparator/](comparator/README.md).
- **Release prepared** in `C:\Users\hyada\tg-eval\factscore`:
  - branch `season2-evaluators`, commit `421e071`, 53 files under `season2/`;
  - **not pushed**;
  - the operator approved preparing it and asked to see the commands first.
- **Sign list:** [SIGN_S2.md](SIGN_S2.md), with 32 rows. Every row's keccak was re-hashed from the release files.
  Nothing has been signed.
- **Blocked on:**
  - devnode switching: `/api/evalpool/status` still returned 404 at 07:45 UTC;
  - the operator's push;
  - `verify_wide`, the packaged adapter running in the node runtime. It was restarted at 13:11 IST with a live log
    in `tg-eval/verify_wide2.log`. The first overnight run was killed: the laptop slept and its output was
    buffered.
- **Tool:** `C:\Users\hyada\tg-eval\cmptool.exe hash <url|file>` prints keccak256, following redirects.

## 2026-10-21 ~09:00Z · FACT_CHECK PAIRS BUILT AND PASSING · THE KIT REFUSES TO PACKAGE FACT_CHECK

The operator chose the FACT_CHECK wide adapter. What happened:

- **Kit set up outside OneDrive** in `C:\Users\hyada\tg-eval\`.
  - `kit/` is `telegraph-wasm-baseline` at `feature/v2-integration` `992f2650`.
  - `.venv` is Python 3.12, with torch cu126 installing.
  - `adapterbuild.exe` was built with Go 1.26.3.
  - `data/fever_gold/` holds FEVER, and `pairs/fact_check_v1/` holds the output.
- **Pairs built and the data gate passed:** 6000/800/800, split by article, 50/50 labels. Generator and numbers are
  in [adapter/fact_check/](adapter/fact_check/README.md).
- **Blocker, G29:** `adapterbuild` refuses FACT_CHECK and WEB_SEARCH. The kit only classifies the 31 judgment and
  hybrid intents added on 2026-09-08. Proposed instead: LLM_OUTPUT_EVALUATION (judgment, 7 missions, packageable).
  The question for the organisers is in G29.
- **VRAM test passed (G28.3):** 0.74 GiB peak at batch 8, about 35 minutes for 3 epochs of 6,000 pairs.
  - The venv's torch is `2.14.1+cu126`. uv timed out twice on the 2.4 GB wheel, so it was fetched with
    resumable `curl -4` into `tg-eval/wheels/` and installed from there.
  - Set `HF_HOME=C:\Users\hyada\tg-eval\hf` so the model cache stays off OneDrive.
- **Next action:** the operator chooses between moving the method to LLM_OUTPUT_EVALUATION and waiting for the
  organisers' answer on FACT_CHECK. Nothing has been trained, uploaded or registered.

## 2026-10-21 ~07:00Z · SEASON I SCORERS CANNOT BE UPLOADED ANY MORE · WAITING ON THE OPERATOR'S PATH CHOICE

The operator asked for "more WASM, high quality, win Track 2 again". The checks below change that request.

- **We placed 2nd in Season I Track 2.** zkasuran was 1st and BangDropID 3rd (`/winners`, read today). "Again"
  is therefore not accurate.
- **Our scorer kind is retired.** The docs updated today say `rank_answer` modules are rejected on registration,
  so nothing in `scorer/` and none of the Season I recipes can be uploaded.
- **Season II modules come in two kinds.** Deterministic intents take an exact-rule comparator, a few KB.
  Judgment and hybrid intents take a ModernBERT reward-model package of about 1.2 GB, which competes on a hidden
  evaluation pool of 200 pairs and needs a 70% win rate to become the first canonical module.
- **Devnode has not switched yet.** Full facts are in
  [../docs/TELEGRAPH_FACTS.md](../docs/TELEGRAPH_FACTS.md), and the open questions are in [GAPS.md](GAPS.md) G28.
- **The open ground is large.** 61 of the 76 intents the Season II missions buy have no scorer of any kind. The
  biggest judgment targets are WEB_SEARCH 15, FACT_CHECK 14, TASK_EXECUTION_QUALITY 10 and LLM_OUTPUT_EVALUATION 7.
- **The carry-over idea** is the Season I thesis, grade what an answer asserts and not its wording. In Season II
  it becomes training data: preference pairs whose rejected answer is plausible and about as long, but wrong in a
  figure, an entity, a date or a verdict. The kit's data checks require exactly that.
- **Next action:** get the operator's choice of path, then start with the adapter kit's `--check-data` and a
  VRAM test on the RTX 3050 (4 GB).
- **Nothing was registered, uploaded or signed this session.**

---
