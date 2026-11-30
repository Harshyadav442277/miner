# python holdout.py : fixed candidate layouts per intent on rows not used to choose them (generic judge)
import sys, json, math, random
sys.path.insert(0, r"C:\Users\hyada\tg-eval\mc\train")
import common, torch
from score import Scorer

PKG = r"C:\Users\hyada\tg-eval\mc\train\generic\adapter-GENERIC-2d70a84881dd.safetensors"
s = Scorer(PKG, "cuda", torch.bfloat16)
sig = lambda x: 1 / (1 + math.exp(-x))
enc = lambda o: json.dumps(o, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
load = lambda p: [r for r in json.load(open(p, encoding="utf-8")) if isinstance(r["result"], dict) and not r["result"].get("error")]

chat = [r for r in load("rows.json") if r["miner"] == "livecert" and r["intent"] == "CHAT_COMPLETION_GENERAL"]
random.Random(7).shuffle(chat)
sets = {
    "CHAT (held out)": (chat[80:], {
        "as_is": set(), "-source": {"source"}, "-source-lic": {"source", "licensing"},
        "-source-lic-conf": {"source", "licensing", "confidence"},
        "-source-lic-conf-reason": {"source", "licensing", "confidence", "reason"},
        "-source-lic-conf-reason-receipt": {"source", "licensing", "confidence", "reason", "receipt"},
    }),
    "SANCTIONS (fresh)": (load("san-rows.json"), {
        "as_is": set(), "-lic": {"licensing"}, "-lic-receipt": {"licensing", "receipt"},
        "-lic-receipt-listschk": {"licensing", "receipt", "lists_checked"},
        "-lic-receipt-listschk-closest-dob-conf": {"licensing", "receipt", "lists_checked", "closest", "dob_year", "confidence"},
        "-lic-receipt-answer": {"licensing", "receipt", "answer"},
    }),
    "WEB (fresh)": (load("web-rows.json"), {
        "as_is": set(), "-lic": {"licensing"}, "-lic-receipt": {"licensing", "receipt"},
        "-lic-receipt-conf": {"licensing", "receipt", "confidence"},
        "-lic-receipt-conf-dup": {"licensing", "receipt", "confidence", "direct_answer", "brief_basis"},
        "-lic-receipt-conf-dup-articles": {"licensing", "receipt", "confidence", "direct_answer", "brief_basis", "articles"},
        "-lic-receipt-conf-dup-reason": {"licensing", "receipt", "confidence", "direct_answer", "brief_basis", "reason"},
    }),
}
for name, (rows, cands) in sets.items():
    print(f"{name} n={len(rows)}")
    base = None
    for cn, drop in cands.items():
        xs = [sig(s.score(r["q"], enc({k: v for k, v in r["result"].items() if k not in drop}))) for r in rows]
        m = sum(xs) / len(xs)
        base = m if base is None else base
        wins = sum(1 for r, x in zip(rows, xs) if x > sig(s.score(r["q"], enc(r["result"])))) if cn != "as_is" else 0
        print(f"   {cn:42s} {m:.4f}  {m - base:+.4f}  better on {wins}/{len(rows)}")
