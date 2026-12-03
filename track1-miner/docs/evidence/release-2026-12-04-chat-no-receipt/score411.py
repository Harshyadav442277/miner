# python -I score411.py <chat-rows.json> <out.json> : score feed chat rows under adapter 411 in several renderings
import sys, json, math
sys.path.insert(0, r"C:\Users\hyada\tg-eval\mc\train")
import common, torch
from score import Scorer

PKG = r"C:\Users\hyada\tg-eval\adapter-411\adapter-CHAT-c27d5b15.safetensors"
rows_path, out_path = sys.argv[1], sys.argv[2]
s = Scorer(PKG, "cuda", torch.bfloat16)
sig = lambda x: 1 / (1 + math.exp(-x))
enc = lambda o: json.dumps(o, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
rows = json.load(open(rows_path, encoding="utf-8"))
out = []
for r in rows:
    res = (r.get("execution") or {}).get("result")
    q = (r.get("question") or {}).get("text") or ""
    if not isinstance(res, dict) or res.get("error") or not q:
        continue
    cand = {"full": enc(res)}
    for k in ("brief", "answer", "reply", "reason"):
        if isinstance(res.get(k), str) and res[k]:
            cand[k] = res[k]
    sc = {k: sig(s.score(q, v)) for k, v in cand.items()}
    out.append({"miner": r["routing"]["miner_slug"], "src": r["source"], "q": q, "scores": sc, "result": res})
json.dump(out, open(out_path, "w", encoding="utf-8"))
print("scored", len(out))
