# Evidence-binding diagnostic — 11 November 2026

This is a bounded local training experiment for SECURITY_REVIEW, not a proposed
registration. It asks whether the reward model can compare an installed version
against a supplied affected-version interval, rather than preferring the wording
of a review independently of the input.

All advisories and package names are synthetic. No evaluation-pool rows, miner
answers, real user code or protected ranking questions are used. Each scenario
contributes two prompts with the **same answer pair and opposite preferences**.
Any fixed answer-only ordering is therefore correct on at most half the pairs.
Pairs within a scenario are correlated; 128 pairs represent 64 scenarios, not
128 independent observations.

The generator verifies interval membership using Python tuple comparison,
balances chosen/rejected answer strings exactly, checks split identifiers, and
rejects any example reaching the token limit. Train and validation use one set
of presentations; test uses another prompt and answer presentation. This limited
synthetic distribution cannot establish general security-review quality.

## Fixed run

- Data: `C:/Users/hyada/tg-eval/pairs/evidence_binding_20261111/`.
- Train: 896 pairs / 448 scenarios. Validation: 128 / 64. Test: 128 / 64.
- Model: the existing node-compatible `C:/Users/hyada/tg-eval/base-node`.
- LoRA rank 8, alpha 32, two epochs, learning rate 0.0001, seed 42.
- Maximum length 256; actual generated inputs at most 100 tokens.
- Batch 1, accumulation 8, evaluation batch 1, gradient checkpointing enabled.
- Kit dataset gate: PASS; length shortcut 50%, surface probe 49.5%, held-out
  negative overlap 0%. Test is not passed to training.
- Output: `C:/Users/hyada/tg-eval/runs-v2/SECURITY_REVIEW_binding_20261111/`.
- Full log: `C:/Users/hyada/tg-eval/train_evidence_binding_20261111.log`.

The run used the existing shared GPU lock exclusively and offline model files.
It does not change the existing rejected URL Scan/Security Review candidates.

## Reproduce

Use the `tg-eval` Python environment, the existing pinned kit and a **new output
directory**. The builder refuses an existing dataset directory. From this folder:

```powershell
& C:/Users/hyada/tg-eval/.venv/Scripts/python.exe build_pairs.py --out C:/Users/hyada/tg-eval/pairs/evidence_binding_replay --tokenizer C:/Users/hyada/tg-eval/foundation/tokenizer.json
```

From `C:/Users/hyada/tg-eval/kit-v2`, with `HF_HOME` pointing to its existing cache
and `HF_HUB_OFFLINE=1`, acquire `C:/Users/hyada/tg-eval/GPU.lock` exclusively and run:

```powershell
& C:/Users/hyada/tg-eval/.venv/Scripts/python.exe -m float_runtime.train_adapter --intent SECURITY_REVIEW --data C:/Users/hyada/tg-eval/pairs/evidence_binding_replay/train.jsonl --val-data C:/Users/hyada/tg-eval/pairs/evidence_binding_replay/val.jsonl --base-model C:/Users/hyada/tg-eval/base-node --out C:/Users/hyada/tg-eval/runs-v2/SECURITY_REVIEW_binding_replay --max-length 256 --batch-size 1 --grad-accum 8 --eval-batch 1 --epochs 2 --lr 0.0001
```

Release only the lock owned by that run. Read `result.json`, not merely the
process exit code: the installed kit also has a known final-message NameError
after successful runs. Do not export a failed checkpoint as a qualified adapter.

## Interpretation

The purpose is to test an input-dependent learning hypothesis cheaply before a
larger training investment. A pass would still require unrelated real advisory
and code examples, independent labels, exact node execution, an incumbent
comparison and a durable runnable host. A failure warrants investigating the
training objective, numeric reasoning and context use; it does not prove all
ModernBERT evaluators are incapable of learning evidence-dependent tasks.
