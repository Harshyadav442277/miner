# Release rule for the Part 2 evaluator adapters

Written 2026-12-26 ~18:00 IST, after one pilot (RETURN_POLICY_VERIFY v1) and before any specialised adapter was scored.

An adapter ships only if all four hold against the bare foundation `ec915083…`, on the same rows:

1. **Independent set** (`test_ind`, 300 pairs): more pairs ordered correctly, exact McNemar p < 0.05. This set comes from
   a different data source, or for rule-computed intents a different policy structure, wording and answer schema.
2. **Attack suite** (200 pairs: false claims of verification, evidence stuffing, echo without an answer, a right answer
   to another question): no worse than the foundation.
3. **Unrelated free-form set** (TruthfulQA, 120 pairs, never trained on): at most 3 pairs worse than the foundation.
4. **Real engine**: the exported package loads in the released validator engine, and its order matches ours on a sample.

A distinct unit must also beat the shared core on its own intent's independent set, or cover an intent that has no active
champion. A failed adapter is reported as failed and not registered.

Not tested here, and not claimed: the node's hidden pairs, which other contributors write. Our December adapters showed that
local gains can fail to transfer (invoices: 84.8% on our pairs, 33/45 on the node's against the foundation's 34/45).
