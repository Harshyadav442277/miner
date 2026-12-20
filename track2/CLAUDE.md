# CLAUDE.md — track2 (WASM evaluators) operating rules

**Season II Part 2 closes 1 January 2027 at 23:59 UTC (2 January at 05:29 IST).** See the [current rules, scoring and evidence plan](../RULES_SEASON2_PART2.md). Part 1 dates and strategy below are historical.

**Goal (Season II Evaluators track):** scorers that measure an intent's answers better than the incumbent —
by what an answer asserts, not by how it is worded — so stronger measurement replaces weaker. Rules:
[../RULES_SEASON2.md](../RULES_SEASON2.md) (re-read 2026-10-31; deadline Dec 1 23:59 UTC). Protocol V2:
safetensors LoRA-delta adapters on a shared Foundation Model for judgment/hybrid families, comparator modules for
deterministic ones (not needed for scoring), registered per family with a runnable endpoint; evaluation material
uploaded to the pool; see [README.md](README.md). Goal file:
[../WINNING.md](../WINNING.md). Nothing here may break the miner in `../track1-miner`, which shares this repo.

## Docs — read at session start

- [README.md](README.md) — what is here, and where the Season II work lives.
- [MEMORY.md](MEMORY.md) — session state. [GAPS.md](GAPS.md) — open gaps.
- [ARCHITECTURE.md](ARCHITECTURE.md) — Season II design decisions. Conform, or update it before deviating.

## Hard rules

1. Wallet, signing and secrets rules inherit from the root [CLAUDE.md](../CLAUDE.md) unchanged.
2. **No miner fingerprints in any scorer.** A scorer encodes general intent correctness — no slug, wallet,
   field-name, schema or phrasing match that favours (or disfavours) `livecert`. Evaluation material must
   show our own miner's answer style scored DOWN when factually wrong.
3. **Measure before claiming.** Every validity or "better than the incumbent" claim is measured as the node
   computes it (ARCHITECTURE A2). Never hand-write a candidate answer while reading its ground truth.
4. **No calibration wrappers.** A monotone map on someone else's binary changes no ordering and improves
   nothing; Season I proved it wins slots, which is why it is not quality.
5. Boring, explicit code. Files under ~300 lines. Commit messages describe the change and nothing else.
