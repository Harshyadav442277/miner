"""Paired comparison on held-out sets: bare foundation, shared core, specialised adapter.
  python evalrun.py <INTENT> <tag> [--n 300] [--att 50] [--core core]   Scores of the foundation and core are cached."""
import argparse, hashlib, json, torch
from math import comb
from score import *; from attack import attacks
ap = argparse.ArgumentParser(); ap.add_argument('intent'); ap.add_argument('tag'); ap.add_argument('--n', type=int, default=300); ap.add_argument('--att', type=int, default=50); ap.add_argument('--core', default='runs/CORE/core.pt'); ap.add_argument('--fp32', action='store_true'); ap.add_argument('--fresh', action='store_true'); a = ap.parse_args()
def mcnemar(f, b): n = f + b; return 1.0 if n == 0 else min(1.0, 2 * sum(comb(n, i) for i in range(0, min(f, b) + 1)) / 2 ** n)
ck = torch.load('runs/%s/%s.pt' % (a.intent, a.tag)); dt = torch.float32 if a.fp32 else torch.bfloat16; d = Path('data/%s' % a.intent); sets = {}
for p in sorted(d.glob('test_*.jsonl')):
    r = load(p, a.n)
    if r: sets[p.stem] = r
src = d / 'test_ind.jsonl'
if a.fresh: src = d / 'fresh_ind.jsonl'; sets = {'test_ind': load(src, a.n)}   # a retrain is judged on rows drawn after the first result
sets['attacks'] = attacks(load(src), a.att); sets['truthfulqa'] = load('data/truthfulqa.jsonl'); m = None; Path('cache').mkdir(exist_ok=True)
LOW = {}
@torch.no_grad()
def score_shared(rows, key, first):
    """Layers below the first LoRA layer are frozen and identical for all three judges, so they run once."""
    m.eval(); ids = encode(rows); out = torch.zeros(len(ids))
    if key not in LOW: LOW[key] = []; low = LOW[key]; [low.append((b, *(lambda x, k: (k, m(x, k, stop=first).to(torch.bfloat16 if not a.fp32 else torch.float32)))(*pad(ids, b)))) for b in batches(ids)]
    for b, k, h in LOW[key]: out[b] = m(k, k, start=first, hidden=h.float()).float()
    return out.view(-1, 2)
def judged(name, rows, state, first):
    """state None = bare foundation"""
    global m
    h0 = hashlib.sha256(json.dumps(rows).encode()).hexdigest(); h = hashlib.sha256((name + str(a.fp32) + json.dumps(rows)).encode()).hexdigest()[:20]; f = Path('cache/%s.pt' % h)
    if f.exists() and name != 'adapter': return torch.load(f)
    if m is None: m = Fast(dt, first_lora=first); m.f0 = {k: v.detach().clone() for k, v in m.state_dict().items()}
    m.load_state_dict(state if state else m.f0); m.use_lora = state is not None; s = score_shared(rows, h0, first)
    if name != 'adapter': torch.save(s, f)
    return s
core = torch.load(a.core) if Path(a.core).exists() and a.intent != 'CORE' else None; res = {}; first = ck['args']['first']
for k, r in sets.items():
    b = judged('foundation', r, None, first); c = judged('core' + hashlib.sha256(open(a.core, 'rb').read()).hexdigest()[:8], r, core['state'], first) if core and k.startswith('test') else None; s = judged('adapter', r, ck['state'], first)
    w = lambda x: x[:, 0] > x[:, 1]; w0, w1 = w(b), w(s); fixed, broke = int((~w0 & w1).sum()), int((w0 & ~w1).sum()); k0, k1 = report(r, b)[2], report(r, s)[2]
    res[k] = dict(n=len(r), foundation=int(w0.sum()), core=int(w(c).sum()) if c is not None else None, adapter=int(w1.sum()), fixed=fixed, broke=broke, p=mcnemar(fixed, broke), kinds={x: [k0[x], k1[x]] for x in k1})
    if c is not None: res[k]['core_fixed'], res[k]['core_broke'] = int((~w(c) & w1).sum()), int((w(c) & ~w1).sum())
    print('%-26s %-13s n=%d foundation %d core %s adapter %d (%.1f%% -> %.1f%%) fixed %d broke %d p=%.2g' % (a.intent, k, len(r), w0.sum(), res[k]['core'], w1.sum(), 100 * w0.float().mean(), 100 * w1.float().mean(), fixed, broke, res[k]['p'])); print('    ', res[k]['kinds'], flush=True)
json.dump(res, open('runs/%s/%s_eval%s.json' % (a.intent, a.tag, '_fp32' if a.fp32 else ''), 'w'), indent=1)
