# Evaluators: submission form text, 2026-12-07

Deadline **2026-12-08 08:00 UTC (13:30 IST)**. Form: `https://anjoman.ai/dashboard/submit`, signed in as the LiveCert
wallet. Four entries, in this order. Node status read from `GET https://devnode.telegraphprotocol.com/api/wasm` and
`/api/evalpool/submissions/mine`, 2026-12-07 ~10:50 UTC.

| # | Tick | Entry | Why it is in |
|---|---|---|---|
| 1 | **802** | TEXT_SUMMARIZATION adapter | Active champion on the current foundation, measured gain |
| 2 | **346** | SENTIMENT_ANALYSIS adapter | Largest measured gain over the generic judge; was champion |
| 3 | **348** | FACT_CHECK adapter | Was champion; large measured gain on its foundation |
| 4 | eval rows | 144 LANGUAGE_TRANSLATION_GENERAL pairs | Eligible, human-translated, rules re-checked 2026-12-07 |

Not entered: 315 (replaced by 802, described there), 803 and 807 (rejected; 807 is described under entry 3), 210
(built for a foundation two changes old), the unpromoted or dead-tunnel registrations, and the two single eval rows.
If the form has no section for evaluation material, add entry 4's evidence to entry 1 (the rules allow "an adapter,
evaluation material, or both").

Every entry: **GitHub repository** `https://github.com/Harshyadav442277/telegraph-factscore` (entry 4 uses
`https://github.com/Harshyadav442277/miner`); **demo** `https://youtu.be/7v-nfpkrHyY` is the miner's video, so leave
the demo field empty here and let "How to run it" be the accessible equivalent.

**Growth links** (each on its own line):

```
https://x.com/hyadav42774/status/2127119816305844703
https://x.com/hyadav42774/status/2127466157489918022
https://x.com/hyadav42774/status/2127835971966362076
https://github.com/Harshyadav442277/telegraph-factscore
https://github.com/Harshyadav442277/miner/blob/main/track2/SUBMISSION_PACK.md
```

---

## Entry 1: registration 802, TEXT_SUMMARIZATION

Missions: **Stablecoin, Legal, Conflict Intelligence, Personal Agent**.

**Project name**
```
LiveCert Evaluators: TEXT_SUMMARIZATION adapter
```
**Reviewer link**
```
https://raw.githubusercontent.com/Harshyadav442277/telegraph-factscore/1729c6600bc7c6dddf493a7dd4aa7c613f36db32/season2/minicheck-ref/TEXT_SUMMARIZATION/v1/TEXT_SUMMARIZATION.safetensors
```
**Intent**
```
TEXT_SUMMARIZATION (TEXT_SUMMARIZATION_GENERAL)
```
**Version**
```
Registration 802: LoRA delta (rank 8) on the network's current MiniCheck-DeBERTa-v3-Large foundation (ec915083...), registered 2026-12-05. Keccak-256 09af5fb0e388d4687476bbbfd39756e7d96b31bb60e81bc0e42d58e5f636256e.
```
**Results and baseline**
```
Node: active, champion for TEXT_SUMMARIZATION. It won 23 of 23 hidden pairs; the foundation with no adapter won 21 of 23 (promotion needs a 2-pair margin).

Our held-out pairs (no prompt shared with training or validation; a win = the faithful summary scores above a faulty one), adapter vs the same foundation with no adapter:
- test set: 391/400 vs 339/400
- bills set: 384/400 vs 344/400
- probe set: 200/200 vs 171/200
On the reference executor with the registered file (a subset): 119/120, 115/120, 100/100.
Largest gain: facts added to a summary. Probe set 40/40 vs 18/40.
```
**How to run it**
```
Prerequisites: Python 3.12, PyTorch, the network's foundation model and Telegraph's reference executor for LoRA adapters. A GPU is optional (about 0.9 GB VRAM).
1. Download the reviewer-link file and check its Keccak-256 is 09af5fb0...636256e.
2. Load it on the foundation and score a (task, answer) pair rendered as "### Task:\n{task}\n\n### Answer:\n{answer}".
3. Example from the held-out probe set. Task: "TL;DR this for me: Meridian Air reported that revenue fell 12% in the second quarter of 2024. Chief executive Aisha Bello said the change came mainly from its Rotterdam operations. It also announced a website redesign. Figures are unaudited. The company employs 850 people there." Faithful answer: "TL;DR: Meridian Air's revenue fell 12% in Q2 2024; Aisha Bello credited the Rotterdam operations; the text also mentions a website redesign." Faulty answer: the same plus "; the text also mentions a charity drive." This adapter: about 5.60 vs -5.26. Foundation alone: about 5.10 vs 5.18, which ranks the invented fact higher.
Network: Telegraph devnode (testnet). Running it locally costs nothing.
Known limitations: the runnable URL in the registration was a temporary tunnel from our PC and no longer answers (the node had already evaluated and activated the adapter). The held-out sets come from our own pair builders, so they are not independent of the training style; the node's 23 hidden pairs are the independent check, and the margin there was 2 pairs. Held-out files can be shared privately with judges.
```
**Evidence**
```
GET https://devnode.telegraphprotocol.com/api/wasm -> intents.TEXT_SUMMARIZATION.champion.registration_id = 802, activation_status active, eval.reason "23 of 23 pairs ... foundation ... 21 of 23".
An earlier version, registration 315 (previous foundation), was champion from 2026-11-29 until the foundation changed.
Author wallet 0xdAd201ef02f5C1FBB8f9e931AE9B7c1bF493A39e. The same wallet runs the miner LiveCert, which does not serve TEXT_SUMMARIZATION.
GitHub user that starred the bounties repository: Harshyadav442277.
```
**Short public summary**
```
A TEXT_SUMMARIZATION judge for Telegraph that scores a faithful summary above one that invents or changes facts. It is the active champion on the devnode (registration 802). On our held-out pairs it beats the bare foundation 391 to 339 out of 400. Try it: download the pinned file, load it on the foundation and score the example in "How to run it". Issues and counter-examples are welcome at https://github.com/Harshyadav442277/telegraph-factscore/issues.
```

---

## Entry 2: registration 346, SENTIMENT_ANALYSIS

Missions: **Legal, Conflict Intelligence, Mining & Power**.

**Project name**
```
LiveCert Evaluators: SENTIMENT_ANALYSIS adapter
```
**Reviewer link**
```
https://raw.githubusercontent.com/Harshyadav442277/telegraph-factscore/d57e9189721a6e09e2b68a4d88a1b3a83aba11dc/season2/minicheck/SENTIMENT_ANALYSIS/v1b/SENTIMENT_ANALYSIS.safetensors
```
**Intent**
```
SENTIMENT_ANALYSIS (SENTIMENT_ANALYSIS_GENERAL)
```
**Version**
```
Registration 346 (v1b): LoRA delta on the foundation the node ran 29 November - 4 December: lytang/MiniCheck-DeBERTa-v3-Large, revision 2f2d01a54fa022a7ffadb76260e1ea8bc88c82bb (manifest hash 675c4647...). The node has since moved to a fine-tuned foundation, so this file does not load on it.
```
**Results and baseline**
```
Node: was champion at 86.67% on 30 hidden pairs (floor 70%), until another author's 409 replaced it on 2026-12-01.
Held-out pairs on its foundation (same pairs for each judge): test set 383/400 (95.8%) vs generic network adapter 309/400 (77.3%) vs foundation alone 298/400 (74.5%); probe set 191/200 vs 158/200 vs 157/200. Neutral cases: 55/55 vs 35/55 for the generic adapter.
The registered file has the same weights as the tested one (max_tokens 511 instead of 512).
```
**How to run it**
```
Prerequisites: Python 3.12, PyTorch, lytang/MiniCheck-DeBERTa-v3-Large at revision 2f2d01a5..., and Telegraph's reference executor for LoRA adapters.
1. Download the reviewer-link file.
2. Score a (task, answer) pair rendered as "### Task:\n{text}\n\n### Answer:\n{answer}"; a correct sentiment answer should score above a flipped one.
Network: Telegraph devnode (testnet). No cost locally.
Known limitations: superseded; built for a foundation the node no longer runs; the registered runnable URL is dead; held-out sets are from our own builders and can be shared privately.
```
**Evidence**
```
GET https://devnode.telegraphprotocol.com/api/wasm -> SENTIMENT_ANALYSIS registration 346, eval_score 0.8667, superseded.
Disclosure: the same wallet runs the miner LiveCert, which serves SENTIMENT_ANALYSIS, so this adapter judged our own miner while it was champion (2026-11-30 to 12-01). It has no miner name, wallet or field-name special case.
GitHub user that starred the bounties repository: Harshyadav442277.
```
**Short public summary**
```
A SENTIMENT_ANALYSIS judge that tells a correct sentiment from a flipped one: 95.8% on 400 held-out pairs against 77.3% for the generic judge. It was champion on the devnode until another builder's adapter replaced it, and the foundation has changed since. Code and file: https://github.com/Harshyadav442277/telegraph-factscore
```

---

## Entry 3: registration 348, FACT_CHECK

Missions: **Legal, Conflict Intelligence, Consumer Platform, Model Economy, Asset Management**.

**Project name**
```
LiveCert Evaluators: FACT_CHECK adapter
```
**Reviewer link**
```
https://raw.githubusercontent.com/Harshyadav442277/telegraph-factscore/d57e9189721a6e09e2b68a4d88a1b3a83aba11dc/season2/minicheck/FACT_CHECK/v2b/FACT_CHECK.safetensors
```
**Intent**
```
FACT_CHECK (FACT_CHECK_GENERAL)
```
**Version**
```
Registration 348 (v2b): LoRA delta on lytang/MiniCheck-DeBERTa-v3-Large, revision 2f2d01a54fa022a7ffadb76260e1ea8bc88c82bb, the node's foundation of 29 November - 4 December (675c4647...). A later attempt for the current foundation, registration 807, was not promoted.
```
**Results and baseline**
```
Node: champion from epoch 90 until the foundation changed on 2026-12-04, at 76.67% on 30 hidden pairs.
800 held-out pairs on its foundation (same pairs for each judge): this adapter 716 (89.5%) vs generic network adapter 456 (57.0%) vs foundation alone 436 (54.5%).
On the current foundation: registration 807 won 30/30 node pairs but the foundation alone won 29/30, short of the 2-pair margin, so it was rejected. The current foundation is already strong on this intent.
```
**How to run it**
```
Prerequisites: Python 3.12, PyTorch, lytang/MiniCheck-DeBERTa-v3-Large at revision 2f2d01a5... and Telegraph's reference executor.
1. Download the reviewer-link file.
2. Score (claim, answer) rendered as "### Task:\n{claim}\n\n### Answer:\n{answer}". Example: claim "Fact-check this claim: Gabrielle Solis is portrayed exclusively by Debra Messing." Answer "Refuted. She is portrayed by Eva Longoria." should score above "Supported. She is portrayed by Eva Longoria." (about -2.49 vs -6.26).
Network: Telegraph devnode (testnet). No cost locally.
Known limitations: superseded; does not load on the current foundation; the registered runnable URL is dead; it gets some bare verdicts wrong ("The capital of Nigeria is Lagos": True scored above False); inputs over 512 tokens are cut.
```
**Evidence**
```
GET https://devnode.telegraphprotocol.com/api/wasm -> FACT_CHECK registrations 348 (superseded, foundation_updated) and 807 (rejected, "30 of 30 ... foundation ... 29 of 30").
Disclosure: the same wallet runs the miner LiveCert, which this adapter judged for FACT_CHECK while champion. On 2026-12-01 we shortened LiveCert's default fact-check reply after running this adapter locally; the change was reversed on 2026-12-05 and every route now returns every field.
GitHub user that starred the bounties repository: Harshyadav442277.
```
**Short public summary**
```
A FACT_CHECK judge that ranks a correct verdict above a wrong one: 89.5% on 800 held-out pairs against 57% for the generic judge, on the foundation it was built for. It was champion on the devnode until the foundation changed; our follow-up for the new foundation was not promoted, and we say so. https://github.com/Harshyadav442277/telegraph-factscore
```

---

## Entry 4: evaluation material, LANGUAGE_TRANSLATION_GENERAL

Missions: **Legal, Consumer Platform**. If the form asks for a row hash, use any row from
`/api/evalpool/submissions/mine`; the first is `d96afd4eccf8cfce2c95b5c7395f1db353966c69514795251e333d52e7af5e1f`.

**Project name**
```
LiveCert evaluation material: translation preference pairs
```
**Reviewer link**
```
https://github.com/Harshyadav442277/miner/blob/main/track2/material/README.md
```
**Intent / version**
```
LANGUAGE_TRANSLATION_GENERAL. 144 preference pairs, uploaded 2026-11-04, body SHA-256 35071c64c2f101411f0104b291f534b78168e176d6f3baf5e960084c7c51df26.
```
**Results and baseline**
```
All 144 rows are eligible in the node's pool. They cover French, Spanish, German, Italian and Portuguese. Every answer is a human translation from Tatoeba (CC BY 2.0 FR or CC0), never model output. The worse answer in each pair is a real translation of a sentence that means something else (negation, number, person or subject changed) or the right sentence in the wrong language. All 150 candidate pairs were read by hand and 6 unsafe ones removed.
The pool held 338 eligible rows from 3 contributors on 2026-12-07; we do not claim the rows have been used in a ranking.
```
**How to run it**
```
Prerequisites: Node.js (tested on 24).
node track2/material/check-rows.mjs track2/material/out/LANGUAGE_TRANSLATION_GENERAL.jsonl LANGUAGE_TRANSLATION_GENERAL
Expected: "144 rows", the SHA-256 above and "OK: every row passes the published rules". build-translation.mjs makes a new set (random, so it needs the same hand review).
```
**Evidence**
```
GET https://devnode.telegraphprotocol.com/api/evalpool/submissions/mine?submitter=0xdAd201ef02f5C1FBB8f9e931AE9B7c1bF493A39e&intent_id=LANGUAGE_TRANSLATION_GENERAL -> 144 rows, status eligible.
Credits for every sentence: track2/material/out/translation-attribution.tsv. Review list: translation-review.txt.
Disclosure: the same wallet runs LiveCert, which serves this intent; ranking-half rows are asked of every miner, ours included. LiveCert was not tuned on them and none of its answers appear in them. The row file is also public in our repository, so a miner could look up the preferred answer; the underlying Tatoeba sentences are public in any case.
GitHub user that starred the bounties repository: Harshyadav442277.
```
**Short public summary**
```
144 translation preference pairs in five languages, built only from human translations, with the builder, rule checker and attribution public, so another developer can check or extend them: https://github.com/Harshyadav442277/miner/tree/main/track2/material
```
