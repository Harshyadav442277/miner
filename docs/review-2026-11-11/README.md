# Technical review — 11 November 2026

Scope: miner and evaluator quality only. Network rank is an observation, not proof
of correctness or a prediction of first place in the hackathon.

## Verified state

The public snapshot was collected at approximately 13:34 UTC (19:04 IST).
See [public-snapshot.json](public-snapshot.json) and [snapshot.py](snapshot.py).

- LiveCert's active registration is **5152**, with **43 intents** and the required
  owner/fee wallet `0xdAd201ef02f5C1FBB8f9e931AE9B7c1bF493A39e`.
  Registrations 4829, 5123 and 5135 are superseded.
- Epoch **2065** shows **29 scored intents, 10 top-three placements, four first
  places**. The other 14 declared intents have no score in this catalog snapshot;
  this does not establish they have never been scored.
- Public response receipts identify production as `miner-o6dy8wc6k-wukong4.vercel.app`.
  The matching release notes identify commit `b455022`.
- The newer source is branch `claude/n1-v2-ids`, in
  `C:/Users/hyada/tg-deploy/m-nonsdn`. The main checkout is older (`fc041f4`) and
  contains existing uncommitted evaluator work. It must not be reset to reconcile history.
- Under the required wallet, **no evaluator registration is active**. Six comparators
  await a published material snapshot, three comparators are superseded, and the
  sanctions adapter is deregistered. Its public validation result was 7/15.
- The newer miner source passed **977/977 unit tests before this review's fixes**.

| Intent | Latest rank | Score |
|---|---:|---:|
| Code review | 7 | 0.9998 |
| Chat completion | 5 | 0.9649 |
| Sanctions screening | 13 | 0.9879 |
| Fact check | 10 | 0.8245 |
| Academic search | 12 | 0.8576 |
| Event outcome | 13 | 0.0042 |
| Sentiment | 14 | 0.5065 |
| Weather forecast | 17 | 0.7511 |

Scores cannot be compared across different intents. A code-review score near one
does not excuse an approval bug, and one low event score does not prove every
event answer is wrong.

## Findings and implementation order

### 1. P1 — incomplete model output becomes a clean security review

In the newer `src/genai.ts`, `normaliseFindings(undefined)` and
`normaliseAuditFindings(undefined)` returned empty lists. Those lists then yielded
`Approve` and `No issues found`. A local stub returning only
`{"summary":"Unable to analyze the supplied code."}` reproduced both outcomes
at confidence 0.8. This is a response-validation defect; the reproduction does
not claim that a live model emitted this response during a real request.

**Implemented locally:** require a valid verdict and complete findings array
before normalisation. Reject malformed entries, unknown severities and overlong
finding lists rather than silently dropping evidence. Invalid model output
returns unknown with confidence zero. This does not independently verify the
truth of a syntactically valid model review.

### 2. P1 — silent truncation can approve unreviewed code

`reviewCode` and `auditContract` sliced source to 8,000 characters before calling
the model. A controlled input with a tail after that boundary demonstrated that
the model never received the tail, but the caller received `Approve` without a
coverage warning.

**Implemented locally:** reject inputs beyond the current limit before a model
call, explicitly stating that no code was reviewed. Exactly 8,000 characters is
still accepted. A later implementation can parse and review complete functions
with dependencies, track coverage and refuse a whole-file conclusion when any
part is unreviewed. Do not merely increase the limit without measuring accuracy
and latency.

Both fixes are in `C:/Users/hyada/tg-deploy/m-nonsdn/track1-miner/miner/`:
`src/genai.ts`, new `src/review-validation.ts`, and `test/genai.test.ts`.
**Validation: 980/980 unit tests pass**, including malformed model responses,
finding-list overflow, oversized input through both parameters, and exact-boundary
acceptance. **Not deployed or pushed.**

### 3. P1 — sanctions refresh is not scheduled on the default branch

The published metadata still says `built_at: 2026-11-09T00:03:08.574Z`.
The loader accepts it for 72 hours. It therefore expires **12 November at
05:33 IST**. The default-branch workflow URL returned 404 in this review.
After expiry, the loader falls back to direct downloads: this is a likely latency
and coverage regression, not a prediction that the entire miner stops responding.

Implement: land and verify the daily refresh workflow, alert before expiry,
retain a last-good index, expose per-source publication age, and recover the EU
source. Current index covers OFAC SDN, OFAC non-SDN, UN and UK; EU failed HTTP 500.
The live Sberbank probe returned a match in 1.7 seconds from this client.

Source: [published index metadata](https://github.com/Harshyadav442277/miner/blob/sanctions-data/sanctions-index.meta.json).

### 4. P2 — a correct web answer loses its usable citations

The live UN Secretary-General query answered but returned `sources: []`.
`currentFact()` returns only a string, and `websearch.ts` spreads an empty source
list into the result. The timeless QA branch also does not propagate its source
objects. Return structured answer-and-source data from these branches, propagate
it, and test that each citation resolves to the evidence actually read.

### 5. P2 — missing weather fields reduce usable coverage

The live Chennai storm probe returned `peak_gust_kmh: null`; the London forecast
returned `precipitation_probability_pct: null`. Both used MET Norway successfully.
The current mapping cannot create values the provider path never supplies.
Implement a provider-aware extraction or a documented additional source, preserve
units and requested time windows, and leave unknown values unknown. Do not insert
zeros to satisfy schemas.

### 6. P2 — tests demonstrate implementation consistency more than unseen quality

Build a frozen, source-backed benchmark for the priority intents: sanctions,
web search, code review, fact check and event resolution. Capture unchanged
responses from LiveCert and relevant independent competitors before labelling.
Keep tuning data and a final untouched set separate by entity, time and task
template. Include upstream outages, ambiguous inputs, unsupported claims, clean
code, vulnerable code and intentionally misleading citations.

Report correctness, abstention rate, unsupported-claim rate, schema completeness,
per-intent p50/p95 latency, and error rate at a stated concurrency. The six live
probes in this review are diagnostics, not a benchmark or capacity measurement.

The historical World Cup query now answers Argentina with a Wikidata source.
Do not spend time fixing the old missing-winner example again. Investigate the
actual failure distribution behind the current event score.

## Evaluator findings

| Candidate | Measured evidence | Decision |
|---|---|---|
| URL Scan V1 | Fresh cohort: decision pairs 1/8, generic 8/8 | Rejected |
| URL Scan V2 | Synthetic test 80%; captured decision pairs 1/25, generic 24/25 | Rejected |
| URL Scan V3 | Newest captured-answer cohort 31/78 (39.7%); generic 51/78 (65.4%) | Rejected |
| Security Review V1 | Holdout 68%; answer-only bag-of-words 73% | Shortcut problem; not ready |
| Security Review V2 | Validation 60.5%, below its 65% training gate | Failed before export |
| LLM Output Evaluation | Older template test 96.88%; retained 100-pair replay 98%, but identity fields are null | Re-measure against current incumbent on independent data before claiming an advantage |

The newer URL Scan and Security Review results live in the repository's
`claude/url-scan-adapter` and `claude/security-review-adapter` worktrees, not the
main checkout's stale README. Training files are under `C:/Users/hyada/tg-eval/`.

URL Scan now has champion **294**, promoted November 10 with 29/29 in its recorded
round. That small hidden sample does not establish universal 100% accuracy.
Generic-only comparisons are no longer sufficient to estimate replacement.
Security Review's incumbent is **42**, recorded at approximately 71.4%.

The [official adapter documentation](https://anjoman.ai/docs/scoring/build-a-scoring-module)
requires shared-foundation execution, at least 70% overall, a two-percentage-point
advantage over the incumbent on the same competition sample, and applicable
per-child floors. An old score and a score on a different corpus cannot establish
that margin. Registration counts and comparator parity are not measurement gains.

## Training performed in this review

A bounded **SECURITY_REVIEW evidence-binding diagnostic** is running separately
from the rejected candidates. It uses 896 training pairs, 128 validation pairs
and 128 frozen test pairs. Each scenario has the same two candidate answers under
two evidence contexts with opposite labels; an answer-only scorer cannot exceed
50% strict pair accuracy. Package identifiers are disjoint across splits, and the
test changes both prompt and answer presentation.

The kit's dataset gate passed: length shortcut 50%, surface probe 49.5%, measured
held-out negative overlap zero. Maximum rendered length is 100 tokens, below the
256-token training limit. The node-compatible base, rank 8, two epochs, seed 42
and learning rate 0.0001 are fixed before results. This is synthetic dependency
range reasoning, not a full security-review benchmark or evidence of rank gain.

Final result and reproduction instructions will be recorded in
`track2/adapter/evidence_binding/README.md` when the run finishes.

## Recommended next technical work

1. Deploy the two review fixes through preview and existing release gates.
2. Restore scheduled sanctions freshness before the index expires.
3. Fix citation propagation and weather field coverage; verify on unseen inputs.
4. Establish the independent benchmark and exact-runtime evaluator comparison.
5. Train one evidence-grounded candidate that beats simple baselines and the
   current incumbent; expand only after the improvement survives format changes,
   truncation checks and unrelated answer styles.
6. Measure a real mission workflow's end-to-end result, cost and latency. A
   repeatable integration test provides stronger technical evidence than adding
   more nominal intents.

No account sign-in, wallet interaction, registration, upload, external message or
production deployment was performed by this review.
