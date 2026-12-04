# Evaluators (form "Track 2: WASM"): submission form text, 2026-12-01

**CORRECTION 2026-12-04 22:52 UTC (Dec 5 04:22 IST): 315 and 348 are no longer active or champion.** At 2026-12-04 20:17:06 UTC
the node changed its foundation model (`675c4647…` to `ec915083…`) and superseded every adapter built on the old one:
96 registrations in 68 families (ours: 315, 346, 348), none re-registered on the new foundation since. Both are now `activation_status: superseded`,
`is_champion: false`, reason `foundation_updated`, and the node scores FACT_CHECK and TEXT_SUMMARIZATION `via: generic`.
Every field below already says "was champion until the swap"; do not change it back to "active". Evidence:
[evidence/registry-2026-12-04/](evidence/registry-2026-12-04/README.md). Whether the organisers judge on the pre-swap
state is unknown (root GAPS G419).

Final submission window (root MEMORY, 2026-12-04): form from Dec 4 08:00 UTC, entries close Dec 8 08:00 UTC. Form:
`https://anjoman.ai/dashboard/submit` → Track 2: WASM. The form lists all 40 of our evaluator registrations. Before the
swap only 315 and 348 were active and canonical; **tick those two** (the entries with a node-recorded win). Status of all
40 read from `GET https://devnode.telegraphprotocol.com/api/wasm` 2026-12-01 ~18:45 UTC; the 315 and 348 rows re-read
2026-12-04 22:52 UTC:

| Reg | Family | Status | Node eval_score |
|---|---|---|---|
| **315** | TEXT_SUMMARIZATION | was canonical champion (activated 2026-11-29 23:58 UTC) until 2026-12-04 20:17 UTC; now superseded (`foundation_updated`) | 0.9565 |
| **348** | FACT_CHECK | was canonical champion (epoch 90) until 2026-12-04 20:17 UTC; now superseded (`foundation_updated`) | 0.7667 |
| 346 | SENTIMENT_ANALYSIS | superseded (foundation update, 2026-12-04 20:17:05 UTC; it had already lost the champion slot to 409 on 2026-12-01) | 0.8667 |
| 210 | CONTRACT_OBLIGATION_AUDIT | superseded 2026-11-27 18:42 UTC when an earlier foundation changed (`foundation_updated`) | 0.8276 |
| 253 (TEXT_SUMMARIZATION) | | superseded 2026-11-27 18:42 UTC, same earlier foundation change | 0.7391 |
| 139–144 | SSL_VERIFICATION, STOCK_PRICE, CURRENCY_EXCHANGE, WEATHER_CHECK, CRYPTO_PRICE, FX_NOW (comparators) | superseded 2026-11-27 | 1 |
| 527, 528 | QUESTION_ANSWERING, INVOICE_LEDGER_RECONCILE | rejected, `gave up after 3 failed evaluation attempts` (2026-12-01 23:56 UTC) | none |
| 520, 521, 332–334, 330, 331, 220, 47 | various | deregistered | 0 or none |
| other 18 | various | rejected (remote executor check failed, evaluation attempts exhausted, or lost the competition) | none |

**Known problems:** both registered runnable URLs (`*.trycloudflare.com` quick tunnels from the owner's PC) did not
answer at 18:45 UTC; they are fixed in the registrations. The public repo's `main` README is Season II (since 2026-12-04) but still
called 315 and 348 "active, canonical champion"; a correction is prepared, not pushed (root MEMORY, 2026-12-04 22:52 UTC).

Held-out numbers: `C:\Users\hyada\tg-eval\mc\train\logs\score_<FAMILY>_{base,generic,trained_r1}.log` and
`runs\FACT_CHECK\v2\log.jsonl`. The registered TEXT_SUMMARIZATION file is byte-identical to `runs\TEXT_SUMMARIZATION\r1\pkg`
(sha256 `b2741f59…`). FACT_CHECK v2b = v2 weights repackaged with max_tokens 511; v2b itself was not re-measured.

---

## Registration 315: TEXT_SUMMARIZATION

Missions: **Stablecoin, Legal, Conflict Intelligence, Personal Agent** (the missions whose site examples use the
intent, `track1-miner/docs/evidence/track1-diagnosis-2026-11-17/missions/matrix.json`). Video: leave empty.

**Project name**
```
LiveCert Evaluators: TEXT_SUMMARIZATION adapter
```
**GitHub repository**
```
https://github.com/Harshyadav442277/telegraph-factscore
```
**Working or reviewer-access link**
```
https://raw.githubusercontent.com/Harshyadav442277/telegraph-factscore/605332925335259ff22d4f5bf41c4e2456af6162/season2/minicheck/TEXT_SUMMARIZATION/v1/TEXT_SUMMARIZATION.safetensors
```
**Intent**
```
TEXT_SUMMARIZATION (TEXT_SUMMARIZATION_GENERAL)
```
**Adapter or material version**
```
Adapter v1, registration 315. LoRA delta on the network's MiniCheck-DeBERTa-v3-Large foundation, 512 tokens. File: season2/minicheck/TEXT_SUMMARIZATION/v1/TEXT_SUMMARIZATION.safetensors at commit 605332925335259ff22d4f5bf41c4e2456af6162. Registered hash f4ba6e692c35c30bcda37c2c54fa40ef8dbc3d4e0b9a95d9c3039de1728fd284.
```
**Results and baseline**
```
Node: canonical champion for TEXT_SUMMARIZATION from activation (2026-11-29 23:58 UTC) until 2026-12-04 20:17 UTC, eval_score 0.9565 (win rate on 23 hidden pairs; floor 70%; promoted as the first Canonical for the intent). Superseded at 20:17 UTC Dec 4 when the node changed its foundation model (reason foundation_updated; every adapter of every author was superseded, none re-registered yet). Not re-evaluated on the new foundation.

Our held-out pairs (never used in training; a win = the faithful summary scores above a faulty one). Same pairs for each judge:
- heldout_ts_v2_test, 400 pairs: this adapter 96.0% | generic network adapter 82.5% | bare foundation 81.25%
- heldout_ts_v2_bills_test, 400 pairs: 91.75% | 88.5% | 87.0%
- heldout_ts_v2_probe, 200 pairs: 100% | 84.5% | 84.0%
Largest gain: summaries that miss the main point. 52/52 vs 12/52 (generic) on the test set, 37/37 vs 7/37 on the probe set. Other fault types covered: added facts, flipped direction, wrong entity, wrong figure, wrong bill number or name.
```
**How to run it**
```
Prerequisites: Python 3.12, PyTorch, the MiniCheck-DeBERTa-v3-Large foundation this adapter was built on (foundation.json SHA-256 675c4647469e021e184631ad5bf2b68ca518fcdc192100eee439a420a757300c; the node has since moved to ec915083f2861de46875bfafee1a9c93070d81d71a91cb22689a4adb4705b726), and Telegraph's reference executor for LoRA adapters. A GPU is optional (about 0.9 GB VRAM).
1. Download the adapter: https://raw.githubusercontent.com/Harshyadav442277/telegraph-factscore/605332925335259ff22d4f5bf41c4e2456af6162/season2/minicheck/TEXT_SUMMARIZATION/v1/TEXT_SUMMARIZATION.safetensors and check its Keccak-256 equals f4ba6e69…28fd284.
2. Load it on the foundation with the reference executor and score a (source, summary) pair. Input is rendered as "### Task:\n{source}\n\n### Answer:\n{summary}", truncated to 512 tokens.
3. Example (a held-out pair, run 2026-12-01 on CPU fp32). Source: "TL;DR this for me: The city of Rotterdam will raise parking fees by 8% from 2026. The company did not comment on market rumours. The council also approved a charity drive. The contract for the new meters went to Meridian Air. Council member Aisha Bello said the change affects about 2400 permit holders." Faithful answer: "Summary:
- Rotterdam will raise parking fees by 8% from 2026.
- About 2400 permit holders are affected, and Meridian Air supplies the new meters.
- The text also mentions a charity drive." Wrong answer: the same with "raise" changed to "cut". Expected scores: about 4.68 and -3.39.
Network: Telegraph devnode (testnet). Cost: no fee to run locally.
Known limitations: the runnable URL in the registration was a temporary Cloudflare tunnel and no longer answers; the node had already evaluated and activated the adapter. Inputs over 512 tokens are cut, so faults late in a long source can be missed. Apart from the example above, the held-out pairs are not public; they can be shared privately with judges.
```
**Evidence**
```
GET https://devnode.telegraphprotocol.com/api/wasm (read 2026-12-01 ~18:45 UTC) -> intents.TEXT_SUMMARIZATION.champion.registration_id = 315, activation_status active, eval_score 0.95652175. Registered 2026-11-29 19:00 UTC, activated 23:58 UTC.
Re-read 2026-12-04 22:52 UTC -> registration 315 activation_status superseded, is_champion false, champion null, rejection_reason "foundation_updated: built for foundation 675c4647…, this node runs ec915083…", updated_at 2026-12-04T20:17:06Z. Its eval block still records the promotion (first_canonical, 95.65% on 23 pairs, epoch 81). Snapshot: EVIDENCE_URL (commit-pinned link to track2/evidence/registry-2026-12-04/ in the miner repo; fill in once the branch is on GitHub).
Author wallet 0xdAd201ef02f5C1FBB8f9e931AE9B7c1bF493A39e (the same wallet operates Track 1 miner LiveCert; it does not serve TEXT_SUMMARIZATION).
The registered file is byte-identical to the package the held-out results above were measured on (sha256 b2741f59897f13fd…).
```
**Short public summary**
```
A TEXT_SUMMARIZATION evaluator for Telegraph: a LoRA adapter on the network's MiniCheck foundation that ranks a faithful summary above one that adds facts, flips a direction, swaps an entity or figure, or misses the main point. It was the canonical judge for TEXT_SUMMARIZATION on the devnode (registration 315, node score 0.9565) until the node changed its foundation model on 2026-12-04 and superseded every adapter. On our held-out pairs it is right 96% of the time vs 82.5% for the generic adapter, and it catches missed main points 52/52 vs 12/52. The adapter file is public and pinned: https://github.com/Harshyadav442277/telegraph-factscore
```
**Growth links (public X posts, all tagging @Telegraphprotoc; dates from the posts, read 2026-12-01 ~19:15 UTC)**
```
2026-11-29: https://x.com/hyadav42774/status/2127119816305844703 (foundation switch, two new evaluators registered)
2026-11-30: https://x.com/hyadav42774/status/2127466157489918022 (TEXT_SUMMARIZATION canonical, 95.65% on 23 hidden pairs)
2026-12-01: https://x.com/hyadav42774/status/2127835971966362076 (315 and 348 live canonical, held-out results and repo)
```

---

## Registration 348: FACT_CHECK

Missions: **Legal, Conflict Intelligence, Consumer Platform, Model Economy, Asset Management**.

**Project name**
```
LiveCert Evaluators: FACT_CHECK adapter
```
**GitHub repository**
```
https://github.com/Harshyadav442277/telegraph-factscore
```
**Working or reviewer-access link**
```
https://raw.githubusercontent.com/Harshyadav442277/telegraph-factscore/d57e9189721a6e09e2b68a4d88a1b3a83aba11dc/season2/minicheck/FACT_CHECK/v2b/FACT_CHECK.safetensors
```
**Intent**
```
FACT_CHECK (FACT_CHECK_GENERAL)
```
**Adapter or material version**
```
Adapter v2b, registration 348: v2 weights repackaged with max_tokens 511. LoRA delta on the MiniCheck-DeBERTa-v3-Large foundation. File: season2/minicheck/FACT_CHECK/v2b/FACT_CHECK.safetensors at commit d57e9189721a6e09e2b68a4d88a1b3a83aba11dc. Registered hash 2bc9942359bf835e0efdb8ad9596f65afb259da808f6fb9849290d7c0f13d3d4.
```
**Results and baseline**
```
Node: canonical champion for FACT_CHECK from epoch 90 until 2026-12-04 20:17 UTC, eval_score 0.7667 (win rate on 30 hidden pairs; floor 70%; promoted as the first Canonical for the intent). Superseded at 20:17 UTC Dec 4 when the node changed its foundation model (reason foundation_updated; every adapter of every author was superseded, none re-registered yet). Not re-evaluated on the new foundation.

Our held-out pairs (heldout_fact_check_v1_test, 800 pairs never used in training; a win = the correct verdict scores above a wrong one). Same pairs for each judge:
- this adapter (v2 weights) 89.5% (716/800) | generic network adapter 57.0% (456/800) | bare foundation 54.5% (436/800)
The v2b repackage (max_tokens 511) was not re-measured separately.
```
**How to run it**
```
Prerequisites: Python 3.12, PyTorch, the MiniCheck-DeBERTa-v3-Large foundation this adapter was built on (foundation.json SHA-256 675c4647469e021e184631ad5bf2b68ca518fcdc192100eee439a420a757300c; the node has since moved to ec915083f2861de46875bfafee1a9c93070d81d71a91cb22689a4adb4705b726), and Telegraph's reference executor for LoRA adapters. A GPU is optional (about 0.9 GB VRAM).
1. Download the adapter: https://raw.githubusercontent.com/Harshyadav442277/telegraph-factscore/d57e9189721a6e09e2b68a4d88a1b3a83aba11dc/season2/minicheck/FACT_CHECK/v2b/FACT_CHECK.safetensors and check its Keccak-256 equals 2bc99423…0f13d3d4.
2. Load it on the foundation with the reference executor and score a (claim, answer) pair rendered as "### Task:\n{claim}\n\n### Answer:\n{answer JSON, keys sorted}", truncated to 512 tokens.
3. Example (a held-out pair, run 2026-12-01 on CPU fp32). Claim: "Fact-check this claim: Gabrielle Solis is portrayed exclusively by Debra Messing." Right answer: "Refuted. She is portrayed by Eva Longoria. [Wikipedia: Gabrielle Solis]". Wrong answer: "Supported. She is portrayed by Eva Longoria. [Wikipedia: Gabrielle Solis]". Expected scores: about -2.49 and -6.26.
Network: Telegraph devnode (testnet). Cost: no fee to run locally.
Known limitations: the runnable URL in the registration was a temporary Cloudflare tunnel and no longer answers; the node had already evaluated and activated the adapter. Answers over 512 tokens are cut. It gets some bare verdicts wrong: for "The capital of Nigeria is Lagos" it scored {"verdict": "True"} (-2.88) above {"verdict": "False"} (-4.07); the generic adapter got that pair right. Long metadata fields lower scores, so a verdict buried after them can be scored down. Apart from the example above, the held-out pairs are not public; they can be shared privately with judges.
```

**Evidence**
```
GET https://devnode.telegraphprotocol.com/api/wasm (read 2026-12-01 ~18:45 UTC) -> intents.FACT_CHECK.champion.registration_id = 348, activation_status active, eval_score 0.76666665. Registered 2026-11-30 18:09 UTC, activated 20:28 UTC. GET /engine/v1/intents/FACT_CHECK_GENERAL -> evaluation.adapter.registration_id 348.
Re-read 2026-12-04 22:52 UTC -> registration 348 activation_status superseded, is_champion false, champion null, rejection_reason "foundation_updated: built for foundation 675c4647…, this node runs ec915083…", updated_at 2026-12-04T20:17:06Z; /engine/v1/intents/FACT_CHECK_GENERAL -> evaluation.via "generic". Its eval block still records the promotion (first_canonical, 76.67% on 30 pairs, epoch 88). Snapshot: EVIDENCE_URL (commit-pinned link to track2/evidence/registry-2026-12-04/ in the miner repo; fill in once the branch is on GitHub).

Disclosure: the author wallet 0xdAd201ef02f5C1FBB8f9e931AE9B7c1bF493A39e also operates Track 1 miner LiveCert (registration 6126), which this adapter judges for FACT_CHECK. The adapter has no miner slug, wallet or field-name special case. On 2026-12-01 we changed LiveCert's default fact-check reply after running this adapter locally; that is disclosed in the LiveCert miner submission.

Earlier canonical adapters from the same wallet: SENTIMENT_ANALYSIS 346 (node score 0.8667, canonical from epoch 90 until superseded by another author's 409 on 2026-12-01 08:20 UTC) and CONTRACT_OBLIGATION_AUDIT 210 (node score 0.8276, canonical until the foundation model changed).
```
**Short public summary**
```
A FACT_CHECK evaluator for Telegraph: a LoRA adapter on the network's MiniCheck foundation that ranks a correct fact-check verdict above a wrong one. It was the canonical judge for FACT_CHECK on the devnode (registration 348, node score 0.7667) until the node changed its foundation model on 2026-12-04 and superseded every adapter. On 800 held-out pairs it is right 89.5% of the time vs 57% for the generic adapter and 54.5% for the bare foundation. The same team runs a Track 1 miner that this judge scores; that overlap is disclosed in full. The adapter file is public and pinned: https://github.com/Harshyadav442277/telegraph-factscore
```
**Growth links (public X posts, all tagging @Telegraphprotoc; dates from the posts, read 2026-12-01 ~19:15 UTC)**
```
2026-11-29: https://x.com/hyadav42774/status/2127119816305844703 (foundation switch, two new evaluators registered)
2026-11-30: https://x.com/hyadav42774/status/2127466157489918022 (TEXT_SUMMARIZATION canonical, 95.65% on 23 hidden pairs)
2026-12-01: https://x.com/hyadav42774/status/2127835971966362076 (315 and 348 live canonical, held-out results and repo)
```

---

## Evaluator X post (posted 2026-12-01 18:43 UTC, link above; text kept for reference)

```
Two of my evaluator adapters are now the live canonical judges on @Telegraphprotoc devnode:

TEXT_SUMMARIZATION (reg 315): node score 0.957, 96% on held-out pairs vs 82.5% generic
FACT_CHECK (reg 348): 0.767, 89.5% vs 57%

Files: github.com/Harshyadav442277/telegraph-factscore
```
A six-post thread version was given in the 2026-12-01 session; the facts are the ones above plus the disclosure and
the 512-token limit.
