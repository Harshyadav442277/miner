# python -I ablate411.py <scored411.json> <out.json> : layouts of OUR chat answers under adapter 411
import sys, json, math, re
sys.path.insert(0, r"C:\Users\hyada\tg-eval\mc\train")
import common, torch
from score import Scorer

PKG = r"C:\Users\hyada\tg-eval\adapter-411\adapter-CHAT-c27d5b15.safetensors"
src, out_path = sys.argv[1], sys.argv[2]
s = Scorer(PKG, "cuda", torch.bfloat16)
sig = lambda x: 1 / (1 + math.exp(-x))
enc = lambda o: json.dumps(o, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
rows = [r for r in json.load(open(src, encoding="utf-8")) if r["miner"] == "livecert"]

def drop(*ks):
    return lambda r: {k: v for k, v in r.items() if k not in ks}

def keep(*ks):
    return lambda r: {k: v for k, v in r.items() if k in ks}

def strip_verdict(t):
    return re.sub(r"^(Likely|Unlikely|Uncertain)\s*[:.,-]\s*", "", t)

def a1(r):  # the shape of the top miner
    return {"answer": r["reply"], "brief": r["brief"], "checked_at": r["checked_at"], "confidence": 0.7, "found": True,
            "model": "groq:openai/gpt-oss-120b", "reason": r["reply"], "reply": r["reply"], **({"verdict": r["verdict"]} if "verdict" in r else {})}

def ans_reply(r):
    return {**{k: v for k, v in r.items() if k != "receipt"}, "answer": r["reply"]}

def noverdict_text(r):
    o = {k: v for k, v in r.items() if k != "receipt"}
    for k in ("answer", "brief", "reply", "reason"):
        if k in o:
            o[k] = strip_verdict(o[k])
    return o

L = {
    "as_served": lambda r: r,
    "-receipt": drop("receipt"),
    "-receipt-checked": drop("receipt", "checked_at"),
    "-receipt-reason": drop("receipt", "reason"),
    "-receipt-checked-reason": drop("receipt", "checked_at", "reason"),
    "keep answer,brief,reply,verdict": keep("answer", "brief", "reply", "verdict"),
    "answer=reply -receipt": ans_reply,
    "answer=reply keep ans,brief,reply,verdict": lambda r: keep("answer", "brief", "reply", "verdict")({**r, "answer": r["reply"]}),
    "a1 shape": a1,
    "-receipt, verdict word stripped from texts": noverdict_text,
}
res = {k: [] for k in L}
for r in rows:
    res_r = r["result"]
    if not res_r.get("reply"):
        continue
    for k, f in L.items():
        res[k].append(sig(s.score(r["q"], enc(f(res_r)))))
json.dump(res, open(out_path, "w"))
base = res["as_served"]
for k, v in res.items():
    better = sum(1 for a, b in zip(v, base) if a > b + 1e-9)
    print(f"{k:48s} mean {sum(v)/len(v):.3f}  better on {better}/{len(v)}  min {min(v):.3f}")
