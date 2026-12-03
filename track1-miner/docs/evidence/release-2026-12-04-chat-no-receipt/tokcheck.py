# python -I tokcheck.py <scored411.json> : rendered token counts and scores, as served vs without receipt
import sys, json, math
sys.path.insert(0, r"C:\Users\hyada\tg-eval\mc\train")
import common
from score import Scorer
import torch

PKG = r"C:\Users\hyada\tg-eval\adapter-411\adapter-CHAT-c27d5b15.safetensors"
s = Scorer(PKG, "cuda", torch.bfloat16)
sig = lambda x: 1 / (1 + math.exp(-x))
enc = lambda o: json.dumps(o, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
rows = [r for r in json.load(open(sys.argv[1], encoding="utf-8")) if r["miner"] == "livecert" and r["result"].get("reply")]
n = lambda q, a: len(s.tok(common.kit.render(q, a))["input_ids"])
print("render sample:", common.kit.render("Q?", "{\"a\":1}")[:200].replace("\n", "\\n"))
tab = []
for r in rows:
    res = r["result"]
    full, lean = enc(res), enc({k: v for k, v in res.items() if k != "receipt"})
    tab.append((n(r["q"], full), n(r["q"], lean), r["scores"]["full"], sig(s.score(r["q"], lean)), len(res.get("receipt", {}).get("upstream", []))))
over = sum(1 for t in tab if t[0] > 512)
print("as served tokens min/med/max", min(t[0] for t in tab), sorted(t[0] for t in tab)[len(tab) // 2], max(t[0] for t in tab), "over 512:", over, "of", len(tab))
print("lean tokens min/med/max", min(t[1] for t in tab), sorted(t[1] for t in tab)[len(tab) // 2], max(t[1] for t in tab))
for lo, hi in ((0, 450), (450, 512), (512, 9999)):
    g = [t for t in tab if lo <= t[0] < hi]
    if g:
        print(f"as-served tokens [{lo},{hi}) n={len(g)} served score {sum(t[2] for t in g)/len(g):.3f} lean score {sum(t[3] for t in g)/len(g):.3f}")
print("upstream reads per receipt:", sorted(set(t[4] for t in tab)))
