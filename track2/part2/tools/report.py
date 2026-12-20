"""Build RESULTS.json and the result tables from the evaluation files, applying PROTOCOL.md."""
import json
from pathlib import Path
from meta import M
def decide(e, eng, champ):
    t, a, q = e['test_ind'], e['attacks'], e['truthfulqa']; why = []
    if not (t['adapter'] > t['foundation'] and t['p'] < .05): why.append('no significant gain on the independent set')
    if champ and t.get('core') is not None and t['adapter'] <= t['core']: why.append('no better than the shared core, and the intent already has a champion')
    if a['adapter'] < a['foundation']: why.append('worse under attack')
    if q['adapter'] < q['foundation'] - 3: why.append('regresses on unrelated text')
    if eng and eng['same_order'] < eng['pairs']: why.append('engine order differs')
    if eng is None and not why: why.append('engine check not run')
    return why
R = {}
for i, m in M.items():
    f = sorted(Path('runs/%s' % i).glob('*_eval.json'), key=lambda p: p.stat().st_mtime) if Path('runs/%s' % i).exists() else []
    if not f: continue
    pick = [x for x in f if x.name == 'spec2_eval.json'] or [x for x in f if x.name == 'spec_eval.json'] or f; e = json.load(open(pick[-1])); g = Path('dist/%s.engine.json' % i); eng = json.load(open(g)) if g.exists() else None; d = Path('dist/%s.json' % i)
    R[i] = dict(**m, tag=pick[-1].name.replace('_eval.json', ''), eval=e, engine=eng, package=json.load(open(d)) if d.exists() else None, holds=decide(e, eng, m['champ']))
json.dump(R, open('RESULTS.json', 'w'), indent=1)
pc = lambda x, k: '%d/%d' % (x[k], x['n'])
print('| Intent | Independent set: foundation → adapter | p | Shared core | Attacks | Free-form | Ships |\n|---|---|---|---|---|---|---|')
for i, r in R.items():
    t, a, q = (r['eval'][k] for k in ('test_ind', 'attacks', 'truthfulqa')); print('| `%s` | %s → **%s** | %.2g | %s | %s → %s | %s → %s | %s |' % (i, pc(t, 'foundation'), pc(t, 'adapter'), t['p'], t['core'], pc(a, 'foundation'), pc(a, 'adapter'), pc(q, 'foundation'), pc(q, 'adapter'), 'yes' if not r['holds'] else 'no: ' + '; '.join(r['holds'])))
