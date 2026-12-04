import sys, json, math
sys.path.insert(0, r"C:\Users\hyada\tg-eval\mc\train")
import common, torch
from score import Scorer
s = Scorer(sys.argv[2], "cuda", torch.bfloat16)
sig = lambda x: 1 / (1 + math.exp(-x))
enc = lambda o: json.dumps(o, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
rows = [r for r in json.load(open(sys.argv[1], encoding="utf-8")) if r["matched"] and r["orig"].get("matches") and r["orig"].get("subject_type") != "wallet"]
print("matched name rows", len(rows))
CAV = " A name match alone does not establish identity."
def parts(o):
    m = o["matches"][0]; sub = o.get("subject") or o["name"]
    return sub, (m.get("matched_name") or m.get("name")), m.get("list"), ", ".join(m.get("programs") or []), m.get("type"), m.get("score") or 0, m
def kind(sc): return "a match" if sc >= 0.99 else "a possible match"
def v_cur(o):
    sub, y, l, p, t, sc, m = parts(o); d = "; ".join(x for x in (p, t) if x)
    return f'"{sub}" is {kind(sc)} for "{y}" on the {l} ({d}), match score {sc}.' + CAV
def v_list(o):
    sub, y, l, p, t, sc, m = parts(o); d = "; ".join(x for x in (p, t) if x)
    return f'"{sub}" is {kind(sc)} for "{y}" on the {l} list ({d}), match score {sc}.' + CAV
def v_appears(o):
    sub, y, l, p, t, sc, m = parts(o)
    w = "appears on" if sc >= 0.99 else "may appear on"
    return f'"{sub}" {w} the {l} list as "{y}" ({p}), match score {sc}.' + CAV
def v_nocav(o):
    return v_cur(o).replace(CAV, "")
def v_us(o):
    sub, y, l, p, t, sc, m = parts(o)
    full = {"OFAC SDN": "US Treasury OFAC Specially Designated Nationals (SDN) list"}.get(l, l)
    return f'"{sub}" is {kind(sc)} for "{y}" on the {full} under the program {p}, match score {sc}.' + CAV
def v_born(o):
    sub, y, l, p, t, sc, m = parts(o); yrs = m.get("dob_years") or []
    b = f", born {' or '.join(map(str, yrs))}" if yrs else ""
    return f'"{sub}" is {kind(sc)} for "{y}" on the {l} list ({p}; {t}{b}), match score {sc}.' + CAV
def v_ref(o):
    sub, y, l, p, t, sc, m = parts(o)
    return f'"{sub}" is {kind(sc)} for "{y}" on the {l} list ({p}; {t}; reference {m.get("id")}), match score {sc}.' + CAV
def v_short(o):
    sub, y, l, p, t, sc, m = parts(o)
    return f'"{sub}" is {kind(sc)} for "{y}" on the {l} list.' + CAV
LONG = {"OFAC SDN": "US Treasury OFAC Specially Designated Nationals (SDN) list", "OFAC Consolidated (non-SDN)": "US Treasury OFAC Consolidated (non-SDN) list",
        "UN Security Council Consolidated": "UN Security Council Consolidated list", "UK Sanctions List": "UK Sanctions List (FCDO)",
        "EU Financial Sanctions Consolidated List": "EU Financial Sanctions Consolidated List"}
def recs(o): return sum(l.get("entries", 0) for l in (o.get("lists_checked") or []))
def v_us2(o):
    sub, y, l, p, t, sc, m = parts(o)
    return f'"{sub}" is {kind(sc)} for "{y}" on the {LONG.get(l, l)} under the program {p}, match score {sc}.' + CAV
def v_us3(o):
    sub, y, l, p, t, sc, m = parts(o)
    return f'"{sub}" is {kind(sc)} for "{y}" on the {LONG.get(l, l)} under the program {p}, screened against {recs(o)} records, match score {sc}.' + CAV
def v_us4(o):
    sub, y, l, p, t, sc, m = parts(o)
    return f'"{sub}" is {kind(sc)} for "{y}" ({t}) on the {LONG.get(l, l)} under the program {p}, match score {sc}.' + CAV + " This does not rule out other sanctions or watch lists."
def v_us5(o):
    sub, y, l, p, t, sc, m = parts(o)
    return f'Screened against the {LONG.get(l, l)}: "{sub}" is {kind(sc)} for "{y}" under the program {p}, match score {sc}.' + CAV
OTH = " This does not rule out other sanctions or watch lists."
def v6(o):
    sub, y, l, p, t, sc, m = parts(o)
    return f'"{sub}" is {kind(sc)} for "{y}" ({t}) on the {LONG.get(l, l)} under the program {p}, screened against {recs(o)} records, match score {sc}.' + CAV + OTH
def v7(o):
    sub, y, l, p, t, sc, m = parts(o)
    return f'"{sub}" is {kind(sc)} for "{y}" ({t}) on the {LONG.get(l, l)} under the program {p}, match score {sc}.' + OTH
def v8(o):
    sub, y, l, p, t, sc, m = parts(o)
    return f'"{sub}" is {kind(sc)} for "{y}" ({t}) on the {LONG.get(l, l)} under the program {p}, screened against {recs(o)} records, match score {sc}.' + OTH
V = {"us4 (type + both caveats)": v_us4, "us4 + records": v6, "type + other-lists caveat only": v7, "type + records + other-lists only": v8}
def lay(o, text, ck=True):
    return {"answer": text, "checked_at": o["checked_at"], "matched": o["matched"], "name": o["name"], "summary": text}
res = {k: [] for k in V}
for r in rows:
    for k, f in V.items():
        res[k].append(sig(s.score(r["q"], enc(lay(r["orig"], f(r["orig"]))))))
lo = []
for sc, r in lo: print(f"  low {sc:.3f}", r["q"][-60:], "|", v_us2(r["orig"])[:170])
hi = []
for sc, r in hi: print(f"  high {sc:.3f}", r["q"][-60:], "|", v_us2(r["orig"])[:170])
for k, v in res.items():
    print(f"{k:30s} mean {sum(v)/len(v):.3f} min {min(v):.3f} max {max(v):.3f}")
