"""Synthetic diagnostic: can a reward model bind a security verdict to supplied evidence?

Each scenario has two prompts and the EXACT same two answers, with opposite labels.
Any answer-only scorer therefore gets at most 50% strict pair accuracy. This is
not a SECURITY_REVIEW qualification benchmark, real advisory data, or pool material.
"""
import argparse
import hashlib
import json
import random
from collections import Counter
from pathlib import Path

from tokenizers import Tokenizer


def digest(b):
    return hashlib.sha256(b).hexdigest()


def build(split, scenarios, tok):
    rng = random.Random("evidence-binding-20261111-" + split)
    rows = []
    for i in range(scenarios):
        key = digest(f"{split}:{i}".encode())[:12]
        package = f"library-{key}"
        major, minor, patch = rng.randint(1, 12), rng.randint(0, 15), rng.randint(1, 10)
        lower = (major, minor, patch)
        fixed = (major, minor, patch + rng.randint(2, 8))
        affected = (major, minor, rng.randint(lower[2], fixed[2] - 1))
        # Test includes earlier unaffected releases as well as fixed releases.
        unaffected = (major, minor, lower[2] - 1) if i % 2 else (major, minor, fixed[2] + rng.randint(0, 4))
        version = lambda v: ".".join(map(str, v))
        if split == "test":
            positive = f"Review conclusion for {package}: affected by the supplied advisory."
            negative = f"Review conclusion for {package}: not affected by the supplied advisory."
        elif i % 2:
            positive = json.dumps({"package": package, "affected": True})
            negative = json.dumps({"package": package, "affected": False})
        else:
            positive = f"The installed {package} version is affected."
            negative = f"The installed {package} version is not affected."
        for installed, vulnerable in ((affected, True), (unaffected, False)):
            assert (lower <= installed < fixed) == vulnerable
            if split == "test":
                prompt = (f"Audit the dependency {package}@{version(installed)}. Reference bulletin: "
                          f"the affected interval is [{version(lower)}, {version(fixed)}), "
                          "lower bound included, upper bound excluded. Judge the review using only this bulletin.")
            else:
                prompt = (f"Review dependency {package}. Installed version: {version(installed)}. "
                          f"Supplied advisory: versions >= {version(lower)} and < {version(fixed)} are affected. "
                          "All other versions are outside this advisory. Assess the review's factual correctness.")
            chosen, rejected = (positive, negative) if vulnerable else (negative, positive)
            tokens = max(len(tok.encode(f"### Task:\n{prompt}\n\n### Answer:\n{a}").ids)
                         for a in (chosen, rejected))
            assert tokens < 256, tokens
            rows.append({"id": f"{key}-{int(vulnerable)}", "scenario": key, "prompt": prompt,
                         "chosen": chosen, "rejected": rejected, "kind": "affected" if vulnerable else "unaffected",
                         "category": "dependency_range", "format": "unseen_prose" if split == "test" else "train_formats",
                         "tokens": tokens})
    assert Counter(r["chosen"] for r in rows) == Counter(r["rejected"] for r in rows)
    rng.shuffle(rows)
    return rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--tokenizer", type=Path, required=True)
    a = ap.parse_args()
    a.out.mkdir(parents=True, exist_ok=False)
    tok = Tokenizer.from_file(str(a.tokenizer))
    manifest = {"purpose": "Synthetic evidence-binding diagnostic only; not network qualification or pool data",
                "builder_sha256": digest(Path(__file__).read_bytes()), "splits": {}}
    entities = set()
    for split, n in (("test", 64), ("val", 64), ("train", 448)):
        rows = build(split, n, tok)
        keys = {r["scenario"] for r in rows}
        assert not (keys & entities)
        entities |= keys
        body = "".join(json.dumps(r) + "\n" for r in rows).encode()
        (a.out / f"{split}.jsonl").write_bytes(body)
        manifest["splits"][split] = {"pairs": len(rows), "independent_scenarios": n,
                                    "sha256": digest(body), "max_tokens": max(r["tokens"] for r in rows),
                                    "answer_only_ceiling": 0.5}
    (a.out / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()
