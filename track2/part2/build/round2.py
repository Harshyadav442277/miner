"""Second training round for families that missed the release rule. More varied training rows; the test rows are a new
draw (seed 77) that nobody had scored when this was written."""
from ops import *
if __name__ == '__main__':
    for i, tr, te in (('SLA_COMPLIANCE', sla(random.Random(31), 2700, 'train', share=True), sla(random.Random(77), 330, 'test')), ('SENSOR_TELEMETRY_VERIFY', sensor(random.Random(32), 2700, 'train', more=True), sensor(random.Random(77), 330, 'test'))):
        old = {json.loads(l)['prompt'] for l in open(OUT / i / 'test_ind.jsonl')}; print(i, write(i, tr, 'spec2', 2600), write(i, [r for r in te if r['prompt'] not in old], 'fresh_ind', 300))
