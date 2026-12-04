import sys, json, math
sys.path.insert(0, r"C:\Users\hyada\tg-eval\mc\train")
import common, torch
from score import Scorer
s = Scorer(sys.argv[2], "cuda", torch.bfloat16)
sig = lambda x: 1 / (1 + math.exp(-x))
enc = lambda o: json.dumps(o, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
rows = json.load(open(sys.argv[1], encoding="utf-8"))
res = {}
for r in rows:
    k = ("fresh/" if r["src"] == "fresh" else "feed/") + ("matched" if r["matched"] else "clear")
    res.setdefault(k, []).append((sig(s.score(r["q"], enc(r["result"]))), sig(s.score(r["q"], enc(r["orig"])))))
tot = []
for k, v in sorted(res.items()):
    tot += v
    print(f"{k:16s} n={len(v):3d} lean {sum(a for a,_ in v)/len(v):.3f} as-served {sum(b for _,b in v)/len(v):.3f} min lean {min(a for a,_ in v):.3f}")
print(f"ALL n={len(tot)} lean {sum(a for a,_ in tot)/len(tot):.3f} as-served {sum(b for _,b in tot)/len(tot):.3f} lean higher on {sum(1 for a,b in tot if a>b)}")
