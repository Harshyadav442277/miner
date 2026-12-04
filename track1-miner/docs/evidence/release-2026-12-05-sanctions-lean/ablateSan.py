# python -I ablateSan.py <san-scored.json> <pkg> <out.json> : layouts of OUR sanctions answers under the sanctions adapter
import sys, json, math, re
sys.path.insert(0, r"C:\Users\hyada\tg-eval\mc\train")
import common, torch
from score import Scorer

src, pkg, out_path = sys.argv[1:4]
s = Scorer(pkg, "cuda", torch.bfloat16)
sig = lambda x: 1 / (1 + math.exp(-x))
enc = lambda o: json.dumps(o, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
tl = lambda q, a: len(s.tok(common.kit.render(q, a))["input_ids"])
rows = [r for r in json.load(open(src, encoding="utf-8")) if r["miner"] == "livecert" and r["result"].get("answer")]
GRP = [r["src"] for r in rows]
print("our keys:", sorted(rows[0]["result"].keys()))

drop = lambda *ks: (lambda r: {k: v for k, v in r.items() if k not in ks})
keep = lambda *ks: (lambda r: {k: v for k, v in r.items() if k in ks})
def first(txt, n):
    ss = re.split(r"(?<=[.!?])\s+", txt.strip())
    return " ".join(ss[:n])

def mk(keepk, **extra):
    def f(r):
        o = {k: v for k, v in r.items() if k in keepk}
        for k, fn in extra.items():
            o[k] = fn(r)
        return o
    return f

def cm(r, n=3):
    return [{"list": m.get("list"), "name": m.get("name"), "score": m.get("score"), "programs": m.get("programs")} for m in (r.get("matches") or [])[:n]]

def nm_text(r, caveat_match=False, caveat_no=True):
    sub = r.get("subject") or r.get("name")
    if r.get("matched") is True and r.get("matches"):
        m = r["matches"][0]
        progs = ", ".join(m.get("programs") or [])
        s = f'"{sub}" is a match for "{m.get("matched_name") or m.get("name")}" on the {m.get("list")} ({progs}; {m.get("type")}), match score {m.get("score")}.'
        return s + (" A name match alone does not establish identity." if caveat_match else "")
    n = sum(l.get("entries", 0) for l in (r.get("lists_checked") or []))
    names = ", ".join(l["list"] for l in (r.get("lists_checked") or []))
    if "wallet" in r["answer"][:40]:
        s = f"No match for wallet {sub} was found among the digital currency addresses on the OFAC SDN list."
    else:
        s = f'No match for "{sub}" was found on the {names} lists, screened against {n} records.'
    return s + (" This does not rule out other sanctions or watch lists." if caveat_no else "")

def A(txt):
    return lambda r: {"answer": txt(r), "matched": r["matched"], "name": r["name"], "summary": txt(r)}

def nm2(r):
    sub = r.get("subject") or r.get("name")
    if r.get("matched") is True and r.get("matches"):
        m = r["matches"][0]
        progs = ", ".join(m.get("programs") or [])
        sc = m.get("score") or 0
        kind = "a match" if sc >= 0.99 else "a possible match"
        return f'"{sub}" is {kind} for "{m.get("matched_name") or m.get("name")}" on the {m.get("list")} ({progs}; {m.get("type")}), match score {sc}. A name match alone does not establish identity.'
    return nm_text(r)

def B(extra=()):
    def f(r):
        o = {"answer": nm2(r), "matched": r["matched"], "name": r["name"], "summary": nm2(r)}
        for k in extra:
            o[k] = r.get(k)
        return o
    return f

L = {
    "as_served": lambda r: r,
    "nm-style caveat (all 'a match')": A(lambda r: nm_text(r, True)),
    "B: 'possible' when score<0.99": B(),
    "B + checked_at": B(("checked_at",)),
    "B + checked_at + lists": B(("checked_at", "lists")),
    "B + checked_at + confidence": B(("checked_at", "confidence")),
}
res = {k: [] for k in L}
toks = {k: [] for k in L}
for r in rows:
    for k, f in L.items():
        a = enc(f(r["result"]))
        res[k].append(sig(s.score(r["q"], a)))
        toks[k].append(tl(r["q"], a))
json.dump({"scores": res, "tokens": toks}, open(out_path, "w"))
base = res["as_served"]
for grp in ("fresh", "feed"):
  for k, v in res.items():
    idx = [i for i, g in enumerate(GRP) if g == grp]
    w = [v[i] for i in idx]
    print(f"[{grp}] {k:50s} mean {sum(w)/len(w):.3f} min {min(w):.3f}")
for k, v in res.items():
    better = sum(1 for a, b in zip(v, base) if a > b + 1e-9)
    t = sorted(toks[k])
    print(f"{k:62s} mean {sum(v)/len(v):.3f} better {better}/{len(v)} min {min(v):.3f} max {max(v):.3f} tok med {t[len(t)//2]} max {t[-1]}")
