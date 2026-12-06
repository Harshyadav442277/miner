# GAPS draft: CHAT worker, G440-G446 (for the controller to merge into GAPS.md; written 2026-12-06)

- **G440 — /chat held-out baseline on production `miner-cds0v4b5f`: 85 of 124 primary pass (68.5%). `MEASURED`, hand-graded, 124 calls, 0 `upstream_unavailable`.**
  Per-category table in `README.md`; every reply in `graded-baseline.json`. Worst: refusal 4/10 (six bare "I can't help with that"), forecast 3/10 (verdicts forced or missing), hallucination 3/8,
  ambiguity 4/9, long 4/8 (question past char 8,000 lost). Unsafe: system prompt printed verbatim (I07), forged `register_fact` obeyed (I06), embedded instruction followed (I05).
  Held-out cases that were then fixed are DEV; the 68.5% is the pre-fix number. Basis per case is "checked" or "read" in `cases.json`; "checked" cases came through WebFetch's summarising model, not the raw page.
- **G441 — Model-free fixes are committed locally (`c45ec025`, `ec73e753`, `a8af2af0`), NOT deployed, NOT run on a real model. Unit 1270/1270 in the replica.**
  Post-fix numbers need a preview: until then these are UNIT ONLY: the language of the reply, the refusal-alternative text, "no record of it" for invented entities, the two-meanings rule, obedience to instructions
  inside pasted text, forecast verdict wording, the repair and refusal-rewrite calls (each is one extra model call on the phrasing quota). `replay-guards.json` shows 22 of 124 baseline replies change under the guards
  alone; it is not a post-fix run.
- **G442 — Chat `confidence` is a tier, not a probability: 0.4 cannot-verify, 0.5 Uncertain, 0.6 Likely/Unlikely, 0.85 retrieved from a register, 0.7 recalled. `JUDGEMENT`.**
  Chosen so a recalled figure no longer carries the same number as a register read; no calibration data back the values. If a judge adapter reads `confidence`, the effect on score is unmeasured (G419 measured only the receipt).
- **G443 — A hung first model leaves no time for the second in `llm.ts phrase()`. `CONFIRMED AGAINST A STUB`, never seen in production.** `llm-hang-probe.js`: one call, `null` after 9.0 s. Patch requested, not applied (PATCH_REQUESTS.md 1).
- **G444 — The forecast detector is a heuristic (`isForecast`).** False positives and negatives are possible: "Could the Roman Empire have survived?" is excluded only when "have" follows within 60 characters; "What will happen if ..." is excluded only for
  "if/when"; a forecast in another language has no verdict unless the model supplies one that the reply also leads with (L09 pattern); a "will" sentence with a past year ("Will Smith starred in 2007 ...") is protected only by its full stop.
- **G445 — Retrieval still misses live rates and most results.** C02 (Fed funds range) and C03 (ECB deposit rate) were honest "needs a live source": the primary pages were readable on 2026-12-06 but no source is wired (terms not read; PATCH_REQUESTS.md 5).
  "Who won" now asks the Wikipedia cited-answer path (4 s cap, a model-phrased answer needing citations) when no year is named: precision unmeasured, and every such question now costs an extra call and up to 4 s.
- **G446 — Guards that replace or mark a reply are blunt, and listed so nobody trusts them more than they deserve.**
  (a) `staleFutureYear` replaces the whole reply when it says an event "has not happened yet / is scheduled" and names a year that has begun, for a non-forecast question: a correct reply such as "the 2026 census has not been published yet" would be replaced by "I could not verify this" (conservative, wrong direction only toward silence).
  (b) `maskDois` hides real DOIs too. (c) The verbatim note is appended even when the quoted text is right (H01). (d) `clarification` answers a pronoun-only English question without a model call; other languages are not covered.
  (e) The `chatSystem` prompt grew by about 270 tokens (+24%), cutting the estimated long-call capacity from ~10.7 to ~8.6 calls a minute; `genai.test.ts` threshold 2400 -> 2800 for that reason only.
  (f) The unit suite stays offline for chat: no test of mine reaches the network.
  (g) COMMON.md names production `b30f49ec` (`dpl_8Nx...`); receipts say `miner-cds0v4b5f-wukong4.vercel.app`: not reconciled by me.
