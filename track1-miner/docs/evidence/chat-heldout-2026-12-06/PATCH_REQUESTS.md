# Patch requests for shared files (CHAT worker, 2026-12-06)

Nothing below is applied. Each needs the controller, one writer at a time.

## 1. `llm.ts` `phrase()`: a stalled first model leaves no time for the second (reliability, 15 points)

`phrase()` gives the first model `ask(model, r, key, left, ...)` with `left` = the whole remaining deadline (about 9-10 s for a `long`
request). A model that accepts the connection and never answers (not a 429, not a 5xx, not a 400) runs to the abort, and the loop's
next iteration finds `left < MIN_ATTEMPT_MS` (1,500 ms) and stops. Only 429, 5xx and 400 reach the next model.

Evidence: `llm-hang-probe.js` in this folder, run against the replica at head `ec73e753` (fetch stubbed to hang on the first call and
answer on the second):

```
{"result":null,"ms":9012,"calls":[{"model":"openai/gpt-oss-120b","at":1}]}
```

One call, no second model, `null` after 9.0 s, so `/chat` serves `upstream_unavailable` (honest, but a stalled 120b model costs every
chat and code-review in the window). Not seen on production in this audit (124 calls, 0 `upstream_unavailable`); this is a code
reading confirmed against a stub, not an observed outage. Status: UNVERIFIED on the real endpoint.

**Ready to apply: `llm-hang.patch` (a 4-line diff to `src/llm.ts`) and `llm-hang.test.ts.txt` (rename to `test/llm-hang.test.ts`).** Verified in the replica: the test FAILS on current
`llm.ts` (`actual: null, expected: '{"reply":"ok"}'`, 4,019 ms) and PASSES with the patch (2,436 ms, models tried: gpt-oss-120b then qwen3.8-27b); the full unit suite with both is 1278/1278.

Suggested change (same as the patch): cap the first attempt of a `long` request at about 60% of the remaining deadline when another model is
left to try, so a stall leaves room for one more attempt:

```ts
const share = r.long && i < MODELS.length - 1 ? Math.max(MIN_ATTEMPT_MS, Math.floor(left * 0.6)) : left;
const out = await ask(model, r, key, share, meter);
```

Failing test to add to `genai.test.ts` (hanging fetch on the first call, answer on the second; expects 2 calls and a non-null result
inside the deadline). The stub in `llm-hang-probe.js` is the skeleton.

Cost to weigh: a slow-but-working 120b answer (6-7 s) would be aborted at ~5.4 s. Decide with the p95 chat latency from the logs
(production probes in this audit: 0.26-3.0 s, median ~0.9 s, so the cap is not near the observed range).

## 2. `handler.ts` / `capture.ts`: chat messages are stored (privacy)

`/chat` takes free text that can contain personal data (the held-out set included a request about a named private person and a pasted email).
`handler.ts` calls `capture(record(asked.path, asked.params, status, body, ...))` for every request. I did not read `capture.ts`
(not my file) and do not know where the record goes or for how long. Request: the controller to state what is stored for `/chat`
and whether the `message` parameter is redacted. Status: UNVERIFIED, a question, not a finding.

## 3. `sources.ts` + a new source: DOI verification (below the release line)

The chat path now masks every DOI a model writes (`(DOI not verified)`), because a recalled DOI is often invented (held-out H05:
`10.1038/47484` does not resolve; `https://doi.org/api/handles/10.1038%2F47484` answers responseCode 100). A verified DOI would let
the reply keep real ones. That needs a new host (doi.org handle API) with its terms read, and a `sources.ts` entry. Terms not read:
not added.

## 4. `currentfacts.ts` (shared with `/answer` and `/web-search`): office questions in other shapes

`officePhrase` only reads "who is ..." and "current ...". The chat path now rewrites "who currently serves as / holds the office
of X" into "Who is the current X?" before the lookup (`chat-claims.ts officeQuestion`). If other routes should benefit, move that
rewrite into `officePhrase`. Optional.

## 5. Retrieval for current rates and results (below the line, new sources)

Held-out C02 and C03 (Fed funds range, ECB deposit rate) were answered "needs a live source". The primary pages were readable on
2026-12-06 (federalreserve.gov open-market page, ecb.europa.eu key rates page). A rates lookup would turn two honest non-answers into
answers. New hosts: terms not read. Not added.
