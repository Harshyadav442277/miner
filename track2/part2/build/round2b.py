"""Fresh test rows for the two families that did not beat the shared core in round one."""
from ops import *
import codegen as c
old = {json.loads(l)['prompt'] for l in open(OUT / 'INVOICE_LEDGER_RECONCILE/test_ind.jsonl')}
print(write('INVOICE_LEDGER_RECONCILE', [r for r in invoice(random.Random(77), 330, 'test') if r['prompt'] not in old], 'fresh_ind', 300))
old = {json.loads(l)['prompt'] for f in ('test_ind', 'test_quixbugs') for l in open(OUT / ('CODE_PATCH_VERIFY/%s.jsonl' % f))}; r = random.Random(77); x = c.candidates(c.humaneval(), r, 5); r.shuffle(x)
print(write('CODE_PATCH_VERIFY', [p for p in c.patch_rows(x, r, 'test') if p['prompt'] not in old], 'fresh_ind', 300))
