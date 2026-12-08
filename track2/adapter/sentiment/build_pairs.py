"""Sentiment pairs from three domains: movie-critic lines (SST-2), tweets (TweetEval) and product reviews.

    python -I build_pairs.py <sst2.parquet> <tweets.parquet> <amazon_train_ref.jsonl> <exclude.json> <out_dir>

A pair is two answers to one task that differ only in the label. The task may carry a Reference section that is
right, says nothing useful, or is wrong, so the text itself has to be read. <exclude.json> is a list of strings
(the node's saved test texts): any source sentence sharing a 6-word run with them is dropped and never trained on.
Licences: SST-2 lists "unknown"; TweetEval sentiment is CC BY 3.0 under Twitter's terms.
"""
import json
import random
import re
import sys
from pathlib import Path

import pyarrow.parquet as pq

LABELS = ("negative", "neutral", "positive")
MOVIE = ['What is the sentiment of this film critic\'s line?\n"{t}"',
         "Label the tone of the following sentence about a film as positive or negative: {t}",
         'Decide whether this excerpt from a review is favourable or unfavourable: "{t}"',
         "Sentiment of the line below?\n{t}"]
TWEET = ["How does the author of this post feel: positive, negative or neutral?\n{t}",
         'Give the sentiment of this tweet: "{t}"',
         "Read the message and name its sentiment.\n{t}"]
USELESS = ["Evaluative.", "A short opinion.", "Judge the tone from the text.", "Descriptive.",
           "State the sentiment and justify it.", "Opinion piece."]


def grams(text, n):
    words = re.findall(r"[a-z0-9]+", text.lower())
    return {" ".join(words[i:i + n]) for i in range(len(words) - n + 1)}


def answers(label, other, text, rng):
    """The same answer written with the right label and with a wrong one."""
    frag = " ".join(text.split()[:7])
    score = {"positive": 0.8, "neutral": 0.0, "negative": -0.8}
    quoted = json.dumps(frag + "...")[1:-1]
    styles = [
        lambda l: '{"sentiment":"%s","reason":"The text \\"%s\\" is %s in tone."}' % (l, quoted, l),
        lambda l: '{"sentiment":"%s","score":%s,"reason":"Judged from the wording of \\"%s\\"."}'
        % (l.capitalize(), score[l], quoted),
        lambda l: '{"label":"%s","confidence":0.9}' % l,
        lambda l: "Sentiment: %s." % l,
        lambda l: l.capitalize(),
        lambda l: 'This reads as %s, going by "%s...".' % (l, frag),
    ]
    style = rng.choice(styles)
    return style(label), style(other)


def reference(label, rng):
    roll = rng.random()
    if roll < 0.35:
        return None
    if roll < 0.65:
        return rng.choice([label.capitalize(), "The sentiment is %s." % label])
    if roll < 0.90:
        return rng.choice(USELESS)
    return rng.choice([l for l in LABELS if l != label]).capitalize()


def row(text, label, templates, source, rng):
    wrong = [l for l in LABELS if l != label]
    if label != "neutral":
        other = ("negative" if label == "positive" else "positive") if rng.random() < 0.8 else "neutral"
    else:
        other = rng.choice(wrong)
    chosen, rejected = answers(label, other, text, rng)
    prompt = rng.choice(templates).format(t=text)
    ref = reference(label, rng)
    if ref is not None:
        prompt += "\n\n### Reference:\n" + ref
    return {"prompt": prompt, "chosen": chosen, "rejected": rejected, "label": label, "source": source}


def amazon_row(r, rng):
    """An existing product-review pair, with its reference kept for most rows and dropped for the rest."""
    prompt = r["prompt"]
    if rng.random() >= 0.35:
        prompt += "\n\n### Reference:\n" + r["reference"]
    return {"prompt": prompt, "chosen": r["chosen"], "rejected": r["rejected"],
            "label": str(r.get("label", "")).lower(), "source": "amazon"}


def main():
    sst_path, tweet_path, amazon_path, exclude_path, out = sys.argv[1:6]
    banned = set()
    for text in json.loads(Path(exclude_path).read_text(encoding="utf-8")):
        banned |= grams(text, 6)
    rng = random.Random(11)

    def load(path, column, names, min_words):
        table = pq.read_table(path).to_pydict()
        seen, kept, dropped = set(), [], 0
        for text, label in zip(table[column], table["label"]):
            text = " ".join(text.split())
            if len(text.split()) < min_words or text.lower() in seen or label not in names:
                continue
            seen.add(text.lower())
            if grams(text, 6) & banned:
                dropped += 1
                continue
            kept.append((text, names[label]))
        rng.shuffle(kept)
        print(Path(path).parent.name, "usable", len(kept), "dropped for overlap with the saved pairs", dropped)
        return kept

    sst = load(sst_path, "sentence", {0: "negative", 1: "positive"}, 9)
    tweets = load(tweet_path, "text", {0: "negative", 1: "neutral", 2: "positive"}, 7)
    by_label = {l: [t for t in tweets if t[1] == l] for l in LABELS}
    tweets = by_label["positive"][:700] + by_label["negative"][:700] + by_label["neutral"][:400]
    rng.shuffle(tweets)

    def split(pool, train_n, val_n, test_n):
        """Held-out lines share no 5-word run with a training line (SST-2 repeats phrases)."""
        train, used = pool[:train_n], set()
        for text, _ in train:
            used |= grams(text, 5)
        rest = [p for p in pool[train_n:] if not grams(p[0], 5) & used]
        return train, rest[:val_n], rest[val_n:val_n + test_n]

    amazon = [json.loads(x) for x in open(amazon_path, encoding="utf-8") if x.strip()]
    rng.shuffle(amazon)
    parts = {"train": [], "val": [], "test_sst": [], "test_tweet": []}
    for source, pool, templates, sizes in (("sst2", sst, MOVIE, (2000, 100, 300)),
                                           ("tweet", tweets, TWEET, (1200, 100, 300))):
        train, val, test = split(pool, *sizes)
        parts["train"] += [row(t, l, templates, source, rng) for t, l in train]
        parts["val"] += [row(t, l, templates, source, rng) for t, l in val]
        parts["test_sst" if source == "sst2" else "test_tweet"] = [row(t, l, templates, source, rng) for t, l in test]
    parts["train"] += [amazon_row(r, rng) for r in amazon[:1200]]
    parts["val"] += [amazon_row(r, rng) for r in amazon[1200:1300]]
    rng.shuffle(parts["train"])
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    for name, rows in parts.items():
        (out / (name + ".jsonl")).write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows),
                                              encoding="utf-8")
        print(name, len(rows))


if __name__ == "__main__":
    main()
