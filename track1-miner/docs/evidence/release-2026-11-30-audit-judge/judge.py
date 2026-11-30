# usage: judge.py <package.safetensors> <cases.json> ; cases = [{"id","q","a"}] ; prints logit and sigmoid
import sys, json, math
sys.path.insert(0, r"C:\Users\hyada\tg-eval\mc\train")
import common, torch
from score import Scorer
s = Scorer(sys.argv[1], "cuda", torch.bfloat16)
out = []
for c in json.load(open(sys.argv[2], encoding="utf-8")):
    x = s.score(c["q"], c["a"])
    out.append({**c, "logit": x})
    print(f'{c["id"]:60s} {x:8.3f} {1/(1+math.exp(-x)):.3f}')
json.dump(out, open(sys.argv[2] + ".out", "w", encoding="utf-8"))
